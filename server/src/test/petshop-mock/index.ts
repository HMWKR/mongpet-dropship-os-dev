/**
 * petshop Mock 서버 — CIG OS Connector 성공경로 E2E 검증 전용.
 *
 * 목적: 실제 petshop(MongPet Select) 4000 미가동/토큰 미발급 상태에서도
 *      Connector(dry-run/create-draft)의 HMAC 서명·계약 정합·idempotency 흐름을
 *      종단 간 검증한다. 이 mock 은 **production petshop 계약(schemaVersion 2026-05-22)** 을
 *      1:1 재현하므로, 향후 실 petshop 토큰 발급 시 클라이언트 코드 변경 0 으로 교체 가능하다.
 *
 * 검증 항목 (계약 §1.2 / §1.3):
 *   - 6 헤더 존재(Authorization Bearer / X-MongPet-Source / X-MongPet-Schema-Version /
 *     X-MongPet-Timestamp / X-MongPet-Signature / [X-MongPet-Idempotency-Key on commit])
 *   - HMAC-SHA256 canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` 일치 (timingSafeEqual)
 *   - schemaVersion === '2026-05-22' (body + header 일치)
 *   - ImportRequest 본문 Zod 검증 (items 1+)
 *
 * 응답:
 *   - dry-run 성공  → 200 + ImportResult(mode=DRY_RUN, items[].status='VALIDATED')
 *   - create-draft 성공 → 200 + ImportResult(mode=COMMIT, items[].status='DRAFTED', productDraftId)
 *   - 서명/시각 mismatch → 401 'INVALID_SIGNATURE'
 *   - 헤더 누락 → 401 'AUTH_REQUIRED'
 *   - schemaVersion mismatch → 400 'SCHEMA_VERSION_MISMATCH'
 *   - body 검증 실패 → 400 'VALIDATION_ERROR'
 *
 * idempotency: 동일 X-MongPet-Idempotency-Key 재요청 시 동일 응답 반환(in-memory Map).
 *
 * ─── R26 Phase A3 — channelVariants 확장 (임채원 DB 엔지니어) ───
 *
 * 목적: NEW-5 옵션 B (다채널 메타데이터 위임) 의 ProductDraft.channelVariants 검증을
 *      실 petshop 미가동 상태에서도 회귀 가능하게 mock 측에서 정합 시뮬레이션한다.
 *
 * 검증 룰 (사용자 명시 — petshop 실 응답 정합, 별 PR 합의 후 확정):
 *   - 채널 키 화이트리스트: 'coupang' / 'smartstore' / 'gmarket' 만 허용
 *     - 다른 키 (예: 'naverpay' / 'eleven_st' 등) 등장 시 REJECTED + UNKNOWN_CHANNEL_KEY
 *   - 각 채널 payload 의 5축 필수 (R26 Phase A1 송민호 SSoT 정합 갱신 — 2026-05-24):
 *     ① copy   — string (비공백) 필수. 채널 헤드라인 / 검색어 SEO 텍스트.
 *     ② images — string[] 필수 (배열). 빈 배열 허용 (메인 이미지 fallback). 각 항목은 URL 문자열.
 *     ③ utm    — string (비공백) 필수. UTM 쿼리 결합 문자열 (utm_source=…&utm_medium=…&utm_campaign=…).
 *     ④ pricing — { feeRate: number ∈ [0, 0.2] } 필수. feeRate 범위 강제.
 *     ⑤ policy — { allowAds: boolean } 필수. SKU Ad Eligibility Gate 채널 분기.
 *   - feeRate 0.078 (COUPANG) / 0.0585 (NAVER/smartstore) / 0.07 (GMARKET) 통과 — Phase A1/A2 정합
 *   - 위반 1건 이상이면 해당 item.status='REJECTED' + errors[]에 채널·코드·메시지 누적
 *
 * 응답 확장 (channelVariants 있을 때만):
 *   - 통과: items[].channelVariantsValid = true (VALIDATED/DRAFTED 유지)
 *   - 위반: items[].channelVariantsValid = false + status='REJECTED' + errors[]
 *   - channelVariants 미설정: channelVariantsValid 키 자체 omit (회귀 동작 정합)
 *
 * 비고: petshop 실 응답 (별 PR 예정) 의 schemaVersion 갱신 의제는 본 mock 이 SSoT 가
 *      *아니다* — petshop schema 변경 합의 후 본 mock 도 동기 갱신. 현 시점은
 *      schemaVersion '2026-05-22' 유지 + channelVariants 검증 룰만 mock 우선 적용.
 */
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MONGPET_SCHEMA_VERSION, type ImportResult } from '@shared/types/connector-contract.js';

export interface PetshopMockConfig {
  /** HMAC 서명 시크릿 — CIG OS Connector 클라이언트가 동일 값을 사용해야 함. */
  hmacSecret: string;
  /** Bearer 토큰 (Authorization 헤더 단순 매칭, scope 없음). */
  bearerToken: string;
  /** 허용 source code (X-MongPet-Source 검증). 기본 'mongpet-cig-os'. */
  sourceCode?: string;
  /** 타임스탬프 허용 skew(초). 기본 300초(5분) — 계약 §1.3 권장값. */
  maxSkewSeconds?: number;
  /** 로깅 활성화. 기본 false(테스트 stderr 노이즈 제거). */
  enableLogger?: boolean;
}

/** HMAC 서명 재계산 (클라이언트 signRequest 와 동일 알고리즘). */
function recomputeSignature(params: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  rawBody: string;
}): string {
  const bodyHash = crypto.createHash('sha256').update(params.rawBody).digest('hex');
  const canonical = `${params.timestamp}.${params.method.toUpperCase()}.${params.path}.${bodyHash}`;
  return crypto.createHmac('sha256', params.secret).update(canonical).digest('hex');
}

/** timingSafeEqual — 두 hex 문자열 비교 (길이 다르면 false). */
function safeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

const itemSchema = z
  .object({
    externalDecisionId: z.string().min(1),
    source: z.object({
      platform: z.string(),
      supplierSkuCode: z.string(),
    }),
    product: z.object({
      title: z.string().min(1),
      categoryPath: z.array(z.string()),
      kind: z.string(),
    }),
    pricing: z.object({
      supplyPrice: z.number(),
      recommendedSalePrice: z.number(),
    }),
  })
  .passthrough(); // 추가 필드(images/options/sizeChart/compliance/sourcingDecision/channelVariants) 허용

const importRequestSchema = z.object({
  schemaVersion: z.string(),
  items: z.array(itemSchema).min(1).max(100),
});

// ─── R26 Phase A3 — channelVariants 검증 (사용자 명시 SSoT) ─────────────────
//
// 화이트리스트: petshop 실 응답 정합 (별 PR 합의 후 확정). NEW-5 ADR 옵션 B 1순위 3 채널.
// 다른 키 (naverpay/eleven_st/kakao_gift 등) 등장 시 RECT EJECT — 다음 schemaVersion bump 까지 차단.
const ALLOWED_CHANNEL_KEYS = ['coupang', 'smartstore', 'gmarket'] as const;
type AllowedChannelKey = (typeof ALLOWED_CHANNEL_KEYS)[number];

/** mock 검증 오류 — items[].errors[] 에 누적되는 SSoT 형태. */
interface ChannelVariantError {
  /** 운영자/cron 파싱 용 안정적 코드. */
  code:
    | 'UNKNOWN_CHANNEL_KEY'
    | 'COPY_MISSING'
    | 'COPY_INVALID'
    | 'IMAGES_MISSING'
    | 'UTM_MISSING'
    | 'PRICING_MISSING'
    | 'PRICING_FEE_RATE_OUT_OF_RANGE'
    | 'POLICY_MISSING';
  message: string;
  /** 위반 채널 키 — UNKNOWN_CHANNEL_KEY 시 화이트리스트 외 원본 키, 그 외는 'coupang'/'smartstore'/'gmarket'. */
  channel?: string;
}

/**
 * channelVariants 단일 item 검증.
 *
 * 입력: item.channelVariants (any JSON — Zod passthrough 통과). undefined/null 이면 검증 skip.
 * 반환: { valid, errors }.
 *   - valid=true 이면 errors=[] 보장.
 *   - valid=false 이면 errors.length≥1. status='REJECTED' 분기 트리거.
 *
 * 자기합리화 회피: "feeRate undefined 면 너그럽게" 차단 — pricing 객체 자체가 5축 필수이므로
 *               feeRate 누락은 PRICING_MISSING (정상 경로의 정합 결함).
 */
function validateChannelVariants(channelVariants: unknown): {
  valid: boolean;
  errors: ChannelVariantError[];
} {
  const errors: ChannelVariantError[] = [];

  // 객체 타입 보장 — 배열/string/number 등 거부.
  if (
    channelVariants === null ||
    typeof channelVariants !== 'object' ||
    Array.isArray(channelVariants)
  ) {
    return {
      valid: false,
      errors: [
        {
          code: 'UNKNOWN_CHANNEL_KEY',
          message: 'channelVariants must be an object map of channel → payload',
        },
      ],
    };
  }

  const cv = channelVariants as Record<string, unknown>;
  const keys = Object.keys(cv);

  // 빈 객체 — 검증 skip (channelVariants 미설정 동등 의미 — 회귀 가드).
  if (keys.length === 0) {
    return { valid: true, errors: [] };
  }

  for (const key of keys) {
    // ── 화이트리스트 검증 ──
    if (!(ALLOWED_CHANNEL_KEYS as readonly string[]).includes(key)) {
      errors.push({
        code: 'UNKNOWN_CHANNEL_KEY',
        message: `channel key '${key}' is not allowed. allowed: ${ALLOWED_CHANNEL_KEYS.join('/')}`,
        channel: key,
      });
      continue; // 다른 채널 검증으로 진행 — 모든 위반 노출 (운영자 일괄 수정 도움).
    }

    const ch = key as AllowedChannelKey;
    const payload = cv[key];
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      errors.push({
        code: 'COPY_MISSING',
        message: `${ch} payload must be an object`,
        channel: ch,
      });
      continue;
    }
    const p = payload as Record<string, unknown>;

    // ── 5축 ① copy (R26 Phase A1 SSoT 정합 — string 비공백) ──
    if (typeof p.copy !== 'string' || (p.copy as string).trim().length === 0) {
      errors.push({
        code: 'COPY_INVALID',
        message: `${ch}.copy must be a non-empty string`,
        channel: ch,
      });
    }

    // ── 5축 ② images (string[] — 빈 배열 허용, 각 항목은 URL 문자열) ──
    if (!Array.isArray(p.images)) {
      errors.push({
        code: 'IMAGES_MISSING',
        message: `${ch}.images must be an array of URL strings`,
        channel: ch,
      });
    } else {
      const invalidImg = (p.images as unknown[]).find(
        (u) => typeof u !== 'string' || (u as string).trim().length === 0,
      );
      if (invalidImg !== undefined) {
        errors.push({
          code: 'IMAGES_MISSING',
          message: `${ch}.images contains non-string or empty value`,
          channel: ch,
        });
      }
    }

    // ── 5축 ③ utm (string 비공백) ──
    if (typeof p.utm !== 'string' || (p.utm as string).trim().length === 0) {
      errors.push({
        code: 'UTM_MISSING',
        message: `${ch}.utm must be a non-empty string`,
        channel: ch,
      });
    }

    // ── 5축 ④ pricing ──
    const pricing = p.pricing as Record<string, unknown> | undefined;
    if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing)) {
      errors.push({
        code: 'PRICING_MISSING',
        message: `${ch}.pricing required`,
        channel: ch,
      });
    } else {
      const feeRate = pricing.feeRate;
      if (typeof feeRate !== 'number' || Number.isNaN(feeRate)) {
        errors.push({
          code: 'PRICING_MISSING',
          message: `${ch}.pricing.feeRate (number) required`,
          channel: ch,
        });
      } else if (feeRate < 0 || feeRate > 0.2) {
        // 0~20% 범위 — Phase A1/A2 통과값 0.078/0.0585/0.07 모두 정상.
        // 음수 또는 20% 초과는 채널 정책 비정합 (입력 오류 가능성 高).
        errors.push({
          code: 'PRICING_FEE_RATE_OUT_OF_RANGE',
          message: `${ch}.pricing.feeRate ${feeRate} out of range [0, 0.2]`,
          channel: ch,
        });
      }
    }

    // ── 5축 ⑤ policy (R26 Phase A1 SSoT 정합 — { allowAds: boolean }) ──
    const policy = p.policy as Record<string, unknown> | undefined;
    if (
      !policy ||
      typeof policy !== 'object' ||
      Array.isArray(policy) ||
      typeof policy.allowAds !== 'boolean'
    ) {
      errors.push({
        code: 'POLICY_MISSING',
        message: `${ch}.policy.allowAds (boolean) required`,
        channel: ch,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * petshop Mock 서버 인스턴스 구성. **listen 안 함** — 호출측에서 `await app.listen(...)`.
 * 테스트는 이 인스턴스에 `app.inject` 또는 같은 프로세스에서 listen 후 fetch.
 */
export async function buildPetshopMock(cfg: PetshopMockConfig): Promise<FastifyInstance> {
  const sourceCode = cfg.sourceCode ?? 'mongpet-cig-os';
  const maxSkew = cfg.maxSkewSeconds ?? 300;

  const app = Fastify({ logger: cfg.enableLogger ?? false });

  // raw body 보존 — HMAC 재계산에 필수(JSON.stringify 라운드트립 시 키 순서·공백 차이로 해시 불일치).
  // contentTypeParser 로 string 보존 → done(null, parsed). request.rawBody 에도 보관.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const raw = (body as string) ?? '';
    (req as unknown as { rawBody: string }).rawBody = raw;
    if (raw === '') {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      (err as Error & { statusCode?: number }).statusCode = 400;
      done(err as Error, undefined);
    }
  });

  // idempotency 캐시(in-memory) — 동일 key 재요청 시 첫 응답 그대로 반환.
  const idempotencyCache = new Map<string, ImportResult>();

  // R26 Phase A3 — ProductDraft channelVariants in-memory 영속 시뮬레이션 (commit 경로).
  // 실 petshop 의 ProductDraft.channelVariants JSONB 컬럼 정합 — 회귀 가드 용도.
  // 키: productDraftId, 값: 통과한 channelVariants 객체.
  const draftChannelVariantsStore = new Map<string, unknown>();

  /** 공통 HMAC + 헤더 검증. 통과 시 null, 실패 시 { status, code, message }. */
  function verifyAuth(
    request: import('fastify').FastifyRequest,
    method: 'POST',
    path: string,
    requireIdempotency: boolean,
  ): { status: number; code: string; message: string } | null {
    const h = request.headers;
    const authz = (h.authorization ?? '') as string;
    const source = (h['x-mongpet-source'] ?? '') as string;
    const schemaVer = (h['x-mongpet-schema-version'] ?? '') as string;
    const ts = (h['x-mongpet-timestamp'] ?? '') as string;
    const sig = (h['x-mongpet-signature'] ?? '') as string;
    const idem = (h['x-mongpet-idempotency-key'] ?? '') as string;

    if (!authz.startsWith('Bearer ') || authz.slice(7) !== cfg.bearerToken) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'invalid bearer token' };
    }
    if (source !== sourceCode) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'invalid source code' };
    }
    if (schemaVer !== MONGPET_SCHEMA_VERSION) {
      return {
        status: 400,
        code: 'SCHEMA_VERSION_MISMATCH',
        message: `expected ${MONGPET_SCHEMA_VERSION}, got ${schemaVer}`,
      };
    }
    if (!ts || !sig) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'missing timestamp or signature' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkew) {
      return { status: 401, code: 'INVALID_SIGNATURE', message: 'timestamp skew too large' };
    }
    if (requireIdempotency && !idem) {
      return { status: 400, code: 'IDEMPOTENCY_REQUIRED', message: 'X-MongPet-Idempotency-Key required' };
    }

    const rawBody = (request as unknown as { rawBody?: string }).rawBody ?? '';
    const expected = recomputeSignature({
      secret: cfg.hmacSecret,
      timestamp: ts,
      method,
      path,
      rawBody,
    });
    if (!safeHexEqual(expected, sig)) {
      return { status: 401, code: 'INVALID_SIGNATURE', message: 'HMAC mismatch' };
    }
    return null;
  }

  /**
   * ImportResult 빌더 — mode 별로 status / draftId 결정 + R26 channelVariants 검증 통합.
   *
   * channelVariants 정책:
   *   - item.channelVariants 미설정 → 검증 skip, channelVariantsValid 키 omit (회귀 가드).
   *   - 통과 → status='VALIDATED'/'DRAFTED' 유지 + channelVariantsValid=true + commit 시 store 영속.
   *   - 위반 → status='REJECTED' + channelVariantsValid=false + errors[]에 채널·코드 누적.
   *
   * 자기합리화 회피: "VALIDATED 가 곧 channelVariantsValid 동의어" 차단 — 두 개념 분리.
   *   VALIDATED 는 base ImportRequest item 정합 (R10 baseline), channelVariantsValid 는 R26 다채널 메타.
   */
  function buildResult(
    mode: 'DRY_RUN' | 'COMMIT',
    items: Array<{ externalDecisionId: string; channelVariants?: unknown }>,
  ): ImportResult {
    const jobId = `mockjob_${crypto.randomBytes(8).toString('hex')}`;
    let rejectedCount = 0;
    const resultItems = items.map((it) => {
      const hasChannelVariants = it.channelVariants !== undefined && it.channelVariants !== null;
      // base item.errors[]에 누적 — ImportItemError stage/code/severity/message 4축 SSoT.
      const baseErrors: Array<{
        stage: string;
        code: string;
        severity: 'BLOCKER' | 'WARNING' | 'INFO';
        message: string;
      }> = [];
      let channelVariantsValid: boolean | undefined = undefined;
      const productDraftIdSeed = crypto.randomBytes(6).toString('hex');

      if (hasChannelVariants) {
        const v = validateChannelVariants(it.channelVariants);
        channelVariantsValid = v.valid;
        for (const err of v.errors) {
          baseErrors.push({
            stage: 'CHANNEL_VARIANTS_VALIDATION',
            code: err.code,
            severity: 'BLOCKER',
            message: err.channel ? `[${err.channel}] ${err.message}` : err.message,
          });
        }
      }

      // status 결정 — channelVariants 위반 시 REJECTED, 통과 또는 미설정 시 mode 기본값.
      let status: 'VALIDATED' | 'DRAFTED' | 'REJECTED';
      let productDraftId: string | null;
      if (channelVariantsValid === false) {
        status = 'REJECTED';
        productDraftId = null;
        rejectedCount += 1;
      } else {
        status = mode === 'DRY_RUN' ? 'VALIDATED' : 'DRAFTED';
        productDraftId = mode === 'COMMIT' ? `draft_${productDraftIdSeed}` : null;
        // commit + channelVariants 통과 시 in-memory 영속 (실 petshop ProductDraft 시뮬).
        if (mode === 'COMMIT' && productDraftId && channelVariantsValid === true) {
          draftChannelVariantsStore.set(productDraftId, it.channelVariants);
        }
      }

      // channelVariantsValid 는 channelVariants 가 명시된 경우에만 노출 — 회귀 가드.
      const itemOut: ImportResult['items'][number] & { channelVariantsValid?: boolean } = {
        externalDecisionId: it.externalDecisionId,
        status,
        productDraftId,
        duplicateOfProductId: null,
        errors: baseErrors,
      };
      if (channelVariantsValid !== undefined) {
        itemOut.channelVariantsValid = channelVariantsValid;
      }
      return itemOut;
    });

    return {
      result: rejectedCount === 0 ? 'SUCCESS' : rejectedCount === items.length ? 'FAILED' : 'PARTIAL_SUCCESS',
      jobId,
      mode,
      summary: {
        received: items.length,
        accepted: items.length - rejectedCount,
        rejected: rejectedCount,
      },
      items: resultItems,
    };
  }

  // ─── POST /api/admin/import/product-drafts/dry-run ──────────────────────────
  app.post('/api/admin/import/product-drafts/dry-run', async (request, reply) => {
    const authErr = verifyAuth(request, 'POST', '/api/admin/import/product-drafts/dry-run', false);
    if (authErr) {
      return reply.status(authErr.status).send({
        success: false,
        error: { code: authErr.code, message: authErr.message },
      });
    }
    const parsed = importRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'invalid ImportRequest' },
      });
    }
    if (parsed.data.schemaVersion !== MONGPET_SCHEMA_VERSION) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'SCHEMA_VERSION_MISMATCH',
          message: `body schemaVersion ${parsed.data.schemaVersion} ≠ ${MONGPET_SCHEMA_VERSION}`,
        },
      });
    }
    // R26 — passthrough 통과한 channelVariants 를 buildResult 에 직접 전달.
    const itemsWithChannelVariants = parsed.data.items.map((it) => ({
      externalDecisionId: it.externalDecisionId,
      channelVariants: (it as unknown as Record<string, unknown>).channelVariants,
    }));
    const result = buildResult('DRY_RUN', itemsWithChannelVariants);
    return reply.status(200).send({ success: true, data: result });
  });

  // ─── POST /api/admin/import/product-drafts (commit) ─────────────────────────
  app.post('/api/admin/import/product-drafts', async (request, reply) => {
    const authErr = verifyAuth(request, 'POST', '/api/admin/import/product-drafts', true);
    if (authErr) {
      return reply.status(authErr.status).send({
        success: false,
        error: { code: authErr.code, message: authErr.message },
      });
    }
    const idem = request.headers['x-mongpet-idempotency-key'] as string;
    // idempotency 재요청 → 캐시된 동일 응답.
    const cached = idempotencyCache.get(idem);
    if (cached) {
      return reply.status(200).send({ success: true, data: cached });
    }

    const parsed = importRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'invalid ImportRequest' },
      });
    }
    if (parsed.data.schemaVersion !== MONGPET_SCHEMA_VERSION) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'SCHEMA_VERSION_MISMATCH',
          message: `body schemaVersion ${parsed.data.schemaVersion} ≠ ${MONGPET_SCHEMA_VERSION}`,
        },
      });
    }
    // R26 — passthrough 통과한 channelVariants 를 buildResult 에 직접 전달.
    // commit 경로 — 통과한 channelVariants 는 draftChannelVariantsStore 에 영속 시뮬.
    const itemsWithChannelVariants = parsed.data.items.map((it) => ({
      externalDecisionId: it.externalDecisionId,
      channelVariants: (it as unknown as Record<string, unknown>).channelVariants,
    }));
    const result = buildResult('COMMIT', itemsWithChannelVariants);
    idempotencyCache.set(idem, result);
    return reply.status(200).send({ success: true, data: result });
  });

  // R26 — 테스트가 ProductDraft channelVariants 영속 시뮬레이션을 검증할 수 있도록 store 노출.
  // 라이프사이클: buildPetshopMock 인스턴스별 1 store. app.close() 시 GC 정합.
  (app as unknown as { _draftChannelVariantsStore: Map<string, unknown> })._draftChannelVariantsStore =
    draftChannelVariantsStore;

  await app.ready();
  return app;
}

/**
 * 테스트 헬퍼 — buildPetshopMock 인스턴스에서 channelVariants 영속 store 접근.
 * commit 경로 통과 시 productDraftId 키로 영속된 channelVariants 확인 용도.
 */
export function getDraftChannelVariantsStore(app: FastifyInstance): Map<string, unknown> {
  const store = (app as unknown as { _draftChannelVariantsStore?: Map<string, unknown> })
    ._draftChannelVariantsStore;
  if (!store) {
    throw new Error('petshop-mock: _draftChannelVariantsStore not initialized — buildPetshopMock 미경유');
  }
  return store;
}

/**
 * 테스트 외부에서도 사용 가능한 manual run 헬퍼 (개발자가 curl 로 점검할 때).
 * dev 시 `tsx server/src/test/petshop-mock/run.ts` 로 기동.
 */
export async function startPetshopMockStandalone(opts: {
  port: number;
  hmacSecret: string;
  bearerToken: string;
}): Promise<FastifyInstance> {
  const app = await buildPetshopMock({
    hmacSecret: opts.hmacSecret,
    bearerToken: opts.bearerToken,
    enableLogger: true,
  });
  await app.listen({ port: opts.port, host: '127.0.0.1' });
  return app;
}
