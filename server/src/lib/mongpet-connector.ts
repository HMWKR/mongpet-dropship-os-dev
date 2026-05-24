/**
 * MongPet Connector 클라이언트 — CIG OS → petshop(MongPet Select) HMAC 호출
 *
 * petshop `docs/integration/external-connector-contract.md` (schemaVersion 2026-05-22) 계약.
 *   canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` hex, HMAC-SHA256.
 *   헤더 6종: Authorization Bearer / X-MongPet-Source / X-MongPet-Idempotency-Key /
 *            X-MongPet-Schema-Version / X-MongPet-Timestamp / X-MongPet-Signature
 *
 * Inbound(보내기): dryRun → createDrafts (petshop Import Gateway)
 * Outbound(가져오기): getProducts / getMetricsOverview (petshop Connector Read)
 */
import crypto from 'node:crypto';
import {
  MONGPET_SCHEMA_VERSION,
  type ExportPackageItem,
  type ImportResult,
  type ConnectorProduct,
  type MetricsOverview,
  type MongPetEnvelope,
  type PaginatedData,
} from '@shared/types/connector-contract.js';

export interface ConnectorConfig {
  /** petshop base URL. dev http://localhost:4000 / 운영 https://api.mongpet.net */
  baseUrl: string;
  /** X-MongPet-Source (예: mongpet-cig-os) */
  sourceCode: string;
  /** Bearer 토큰 (petshop ExternalSourcingProject 발급) */
  bearerToken: string;
  /** HMAC 서명 시크릿 (petshop 발급, KMS 복호화 평문) */
  hmacSecret: string;
  schemaVersion?: string;
}

export class ConnectorError extends Error {
  constructor(
    public httpStatus: number,
    public code: string,
    message: string,
  ) {
    super(`[${httpStatus} ${code}] ${message}`);
    this.name = 'ConnectorError';
  }
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

/** 계약 §1.3 canonical 서명. */
function signRequest(params: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  rawBody: string;
}): string {
  const bodyHash = sha256Hex(params.rawBody);
  const canonical = `${params.timestamp}.${params.method.toUpperCase()}.${params.path}.${bodyHash}`;
  return crypto.createHmac('sha256', params.secret).update(canonical).digest('hex');
}

export class MongPetConnectorClient {
  private readonly cfg: Required<ConnectorConfig>;

  constructor(cfg: ConnectorConfig) {
    this.cfg = { schemaVersion: MONGPET_SCHEMA_VERSION, ...cfg };
  }

  /** 헤더 6종 + HMAC 서명 자동 생성 (계약 §1.2/§1.3). */
  private async request<T>(opts: {
    method: 'GET' | 'POST';
    path: string;
    query?: Record<string, string | number | undefined>;
    body?: unknown;
    idempotencyKey?: string;
  }): Promise<T> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const rawBody = opts.body === undefined ? '' : JSON.stringify(opts.body);
    const signature = signRequest({
      secret: this.cfg.hmacSecret,
      timestamp,
      method: opts.method,
      path: opts.path, // 쿼리 제외 경로로 서명
      rawBody,
    });

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.cfg.bearerToken}`,
      'X-MongPet-Source': this.cfg.sourceCode,
      'X-MongPet-Schema-Version': this.cfg.schemaVersion,
      'X-MongPet-Timestamp': timestamp,
      'X-MongPet-Signature': signature,
    };
    if (opts.idempotencyKey) headers['X-MongPet-Idempotency-Key'] = opts.idempotencyKey;
    if (rawBody) headers['Content-Type'] = 'application/json';

    const qs = opts.query
      ? '?' +
        new URLSearchParams(
          Object.entries(opts.query).filter(([, v]) => v !== undefined) as [string, string][],
        ).toString()
      : '';

    const res = await fetch(`${this.cfg.baseUrl}${opts.path}${qs}`, {
      method: opts.method,
      headers,
      body: rawBody || undefined,
    });

    const json = (await res.json()) as MongPetEnvelope<T>;
    if (!res.ok || !json.success) {
      throw new ConnectorError(
        res.status,
        json.error?.code ?? 'UNKNOWN',
        json.error?.message ?? 'connector request failed',
      );
    }
    return json.data as T;
  }

  // ── Inbound: 상품 후보 보내기 ──────────────────────────────────────────────

  /**
   * dry-run: 18단계 검증만 (영속 X). commit 전 항상 호출 권장.
   *
   * R23-NEW-5: items[].channelVariants 선택적 — petshop 이 다채널 발행 시 사용.
   *   미설정 시 petshop default 발행만 (회귀 0). 본 클라이언트는 ExportPackageItem 그대로 직렬화하므로
   *   채널 변형 필드는 자동 통합 — body 빌더 변경 0.
   */
  dryRun(items: ExportPackageItem[]): Promise<ImportResult> {
    return this.request<ImportResult>({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body: { schemaVersion: this.cfg.schemaVersion, items },
    });
  }

  /**
   * create-draft: ProductDraft 생성 (commit). idempotencyKey 필수.
   *
   * R23-NEW-5: items[].channelVariants 선택적 — petshop 이 다채널 발행 시 사용.
   *   schemaVersion `2026-05-22` 시점에는 forward-compatible (petshop 미인지 시 strip).
   *   2026-06-15 갱신 의제 (별 PR, petshop 측 동시 변경 후 변경).
   */
  createDrafts(items: ExportPackageItem[], idempotencyKey: string): Promise<ImportResult> {
    return this.request<ImportResult>({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body: { schemaVersion: this.cfg.schemaVersion, items },
      idempotencyKey,
    });
  }

  // ── Outbound: 게시 상품 + 성과 가져오기 ─────────────────────────────────────

  getProducts(params: { page?: number; limit?: number; updatedSince?: string } = {}): Promise<
    PaginatedData<ConnectorProduct>
  > {
    return this.request<PaginatedData<ConnectorProduct>>({
      method: 'GET',
      path: '/api/connector/products',
      query: params,
    });
  }

  getProduct(id: string): Promise<ConnectorProduct> {
    return this.request<ConnectorProduct>({
      method: 'GET',
      path: `/api/connector/products/${id}`,
    });
  }

  getMetricsOverview(from: string, to: string): Promise<MetricsOverview> {
    return this.request<MetricsOverview>({
      method: 'GET',
      path: '/api/connector/metrics/overview',
      query: { from, to },
    });
  }

  /**
   * petshop 상품 단위 metrics 회수 (R22-1 — 송민호, 2026-05-24).
   *
   * 운영 의도: hypothesis-validation 가설 8건 측정의 ad_spend / purchases / impressions 원천.
   *   - petshop ProductMetricsSnapshot (광고비/구매수/노출/장바구니 등) 을 product 단위로 회수.
   *   - puller (lib/sync/petshop-metrics-puller.ts) 가 매 1시간 호출 → CreativeMetric 영속.
   *
   * 계약: petshop 측 신규 endpoint `GET /api/connector/metrics/products/:productId` (협의 진행).
   *   응답 envelope = ProductMetricsSnapshot (period + metric values).
   *   미구현 petshop 인스턴스 호출 시 502 ConnectorError — puller 가 skip 처리.
   */
  getProductMetrics(productId: string, from: string, to: string): Promise<ProductMetricsSnapshot> {
    return this.request<ProductMetricsSnapshot>({
      method: 'GET',
      path: `/api/connector/metrics/products/${productId}`,
      query: { from, to },
    });
  }
}

/** petshop 상품 단위 metrics snapshot — R22-1 신규. */
export interface ProductMetricsSnapshot {
  productId: string;
  period: { from: string; to: string };
  /** 광고비 (KRW). null = 측정 없음/비공개. */
  adSpend: number | null;
  /** 구매 수 (건). */
  purchases: number | null;
  /** 노출 (회). */
  impressions: number | null;
  /** 장바구니 추가 (건). */
  addToCart: number | null;
  /** 클릭 (회). */
  clicks: number | null;
}

/** env 기반 기본 클라이언트 팩토리 (ConnectorCredential DB 우선, fallback env). */
export function createMongPetConnectorFromEnv(): MongPetConnectorClient {
  return new MongPetConnectorClient({
    baseUrl: process.env.MONGPET_BASE_URL ?? 'http://localhost:4000',
    sourceCode: process.env.MONGPET_SOURCE_CODE ?? 'mongpet-cig-os',
    bearerToken: process.env.MONGPET_TOKEN ?? '',
    hmacSecret: process.env.MONGPET_HMAC_SECRET ?? '',
    schemaVersion: process.env.MONGPET_SCHEMA_VERSION ?? MONGPET_SCHEMA_VERSION,
  });
}
