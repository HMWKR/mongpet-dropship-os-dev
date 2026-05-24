/**
 * 오너클랜(Ownerclan) Live 어댑터 — R29 Phase 2.7.6 (송민호 be-api-developer, 2026-05-25).
 *
 * **공식 docs**: https://docs.ownerclan.com/ (오너클랜 OpenAPI 가이드)
 *   - GraphQL endpoint: `POST https://api.ownerclan.com` (production) / `https://api-sandbox.ownerclan.com` (sandbox)
 *   - 인증 endpoint: `POST https://auth.ownerclan.com/auth` / `https://auth-sandbox.ownerclan.com/auth`
 *   - JWT Bearer 토큰 (응답 본문 = 토큰 문자열, 12~24시간 유효)
 *
 * **본 어댑터 scope (CIG OS sourcing only)**:
 *   - `search(query)` — GraphQL `allItems(keyword, first, after)` (cursor pagination)
 *   - `getProduct(id)` — GraphQL `item(key: ID!)` (단건 조회)
 *
 * **본 어댑터 scope 외 (petshop 영역)**:
 *   - `dispatch` (주문 생성) / `tracking` (배송 추적) — petshop production 책임.
 *
 * **JWT 인증 흐름**:
 *   1. service ('ownerclan') + userType ('seller') + username + password 로 `/auth` POST
 *   2. 응답 본문 = JWT 토큰 문자열 (직접 또는 `{ token: ... }` 형식 — sandbox 호출 시 확정)
 *   3. 토큰 + 만료시간을 in-memory 캐시
 *   4. GraphQL 요청마다 `Authorization: Bearer ${jwt}` 헤더 부착
 *   5. JWT exp 만료 시 자동 재발급
 *
 * **응답 schema 확정**: sandbox 호출 1건 시 실 응답 capture → Zod 스키마 확정 (별 PR 영역).
 * 본 구현 영속 = loose schema (any cast) + 매핑 의도 명시.
 *
 * **권리 매핑** (18 lock #4 + R10 Phase 1):
 *   - imageRightsStatus: raw.images[].rights / raw.copyrightStatus → CLEAR/UNCLEAR/UNKNOWN
 *   - descriptionRightsStatus: raw.descriptionRights → 별 차원
 *   - 필드 부재 → UNKNOWN (fail-safe 광고 차단)
 */
import type { FastifyBaseLogger } from 'fastify';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import { BaseWholesaleSourcingAdapter } from './base-adapter.js';
import type {
  AdapterCredentials,
  ImageRightsStatus,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './types.js';

/** GraphQL 응답 envelope. */
interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; path?: string[]; extensions?: Record<string, unknown> }>;
}

/** JWT 인증 응답 (sandbox 호출 시 schema 확정). */
interface AuthResponse {
  /** 토큰 문자열 — 응답 본문 자체일 수도 있고, { token } 또는 { jwt } 형식일 수도. */
  token?: string;
  jwt?: string;
  /** 만료 epoch milliseconds (or seconds — sandbox 확정). */
  expiresAt?: number;
}

/** JWT 캐시 entry. */
interface JwtCache {
  token: string;
  /** epoch milliseconds. */
  expiresAt: number;
}

/** 오너클랜 GraphQL Item 응답 (loose schema — sandbox 호출 시 확정). */
interface OwnerclanItem {
  key?: string;
  name?: string;
  price?: number | { wholesale?: number; supply?: number };
  images?: Array<{ url?: string; rights?: string }>;
  mainImage?: { url?: string };
  description?: string;
  descriptionMarkdown?: string;
  descriptionRights?: string;
  copyrightStatus?: string;
  options?: Array<{
    color?: string;
    size?: string;
    price?: number;
    stock?: number;
  }>;
  category?: { path?: string[]; name?: string };
  manufacturer?: string;
  country?: string;
  supplier?: {
    name?: string;
    address?: string;
    rating?: number;
    verified?: boolean;
  };
  shippingFee?: number;
  minOrderQuantity?: number;
}

/** allItems edges (cursor pagination). */
interface OwnerclanItemsResponse {
  allItems?: {
    edges?: Array<{ node?: OwnerclanItem; cursor?: string }>;
    pageInfo?: { hasNextPage?: boolean; endCursor?: string };
  };
}

interface OwnerclanItemResponse {
  item?: OwnerclanItem;
}

/** JWT 만료 임계 — 만료 60초 전 미리 재발급 (race condition 회피). */
const JWT_REFRESH_BUFFER_MS = 60_000;

/** allItems GraphQL query — pagination 지원. */
const ITEMS_QUERY = `
  query AllItems($keyword: String, $first: Int!, $after: String) {
    allItems(keyword: $keyword, first: $first, after: $after) {
      edges {
        node {
          key
          name
          price
          mainImage { url }
          images { url rights }
          description
          descriptionRights
          copyrightStatus
          category { path name }
          manufacturer
          country
          supplier { name address rating verified }
          shippingFee
        }
        cursor
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`.trim();

/** item GraphQL query — 단건 조회. */
const ITEM_QUERY = `
  query GetItem($key: ID!) {
    item(key: $key) {
      key
      name
      price
      mainImage { url }
      images { url rights }
      description
      descriptionMarkdown
      descriptionRights
      copyrightStatus
      options { color size price stock }
      category { path name }
      manufacturer
      country
      supplier { name address rating verified }
      shippingFee
      minOrderQuantity
    }
  }
`.trim();

export class OwnerclanAdapter extends BaseWholesaleSourcingAdapter {
  public readonly platform: SourcePlatformCode = 'OWNERCLAN';

  private jwtCache: JwtCache | null = null;

  constructor(credentials: AdapterCredentials, log: FastifyBaseLogger) {
    if (!credentials.apiKey && !credentials.username) {
      throw new Error(
        'OwnerclanAdapter: apiKey 또는 username 누락 (factory 검증 누락 — JWT 인증은 username/password 필요)',
      );
    }
    super(credentials, log);
  }

  // ─── JWT 인증 ──────────────────────────────────────────────────────────────

  /**
   * JWT 발급 또는 캐시된 토큰 반환.
   *
   * 만료 60초 전부터 강제 재발급 (race condition 회피).
   * 캐시 가용 + 만료 전 → 캐시 반환.
   */
  private async getJwt(): Promise<string> {
    const now = Date.now();
    if (this.jwtCache && this.jwtCache.expiresAt > now + JWT_REFRESH_BUFFER_MS) {
      return this.jwtCache.token;
    }

    // apiKey 가 있으면 placeholder 모드 (사용자 발급 단순 토큰 — production GraphQL 가정)
    if (this.credentials.apiKey && !this.credentials.username) {
      this.jwtCache = {
        token: this.credentials.apiKey,
        expiresAt: now + 23 * 60 * 60 * 1000, // 23h
      };
      return this.jwtCache.token;
    }

    // username/password 정합 — 실 /auth 호출
    const authUrl = this.credentials.authUrl;
    if (!authUrl) {
      throw new Error('[OWNERCLAN] authUrl 누락 (factory 갱신 누락)');
    }

    const authResponse = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: this.credentials.service ?? 'ownerclan',
        userType: this.credentials.userType ?? 'seller',
        username: this.credentials.username,
        password: this.credentials.password,
      }),
    });

    if (!authResponse.ok) {
      const err = new Error(
        `[OWNERCLAN] /auth HTTP ${authResponse.status}: ${authResponse.statusText}`,
      ) as Error & { status: number };
      err.status = authResponse.status;
      throw err;
    }

    const contentType = authResponse.headers.get('content-type') ?? '';
    let token: string;
    let expiresAt: number = now + 23 * 60 * 60 * 1000; // default 23h

    if (contentType.includes('application/json')) {
      const body = (await authResponse.json()) as AuthResponse;
      token = body.token ?? body.jwt ?? '';
      if (body.expiresAt) {
        // sandbox 확정 시 단위 결정 — milliseconds 우선 가정 (1조 이상이면 seconds)
        expiresAt = body.expiresAt > 9_999_999_999 ? body.expiresAt : body.expiresAt * 1000;
      }
    } else {
      // 응답 본문 자체가 토큰 문자열
      token = (await authResponse.text()).trim();
    }

    if (!token) {
      throw new Error('[OWNERCLAN] /auth 응답에서 JWT 토큰 추출 실패 — schema 확정 필요');
    }

    this.jwtCache = { token, expiresAt };
    return token;
  }

  // ─── GraphQL 호출 헬퍼 ─────────────────────────────────────────────────────

  private async graphqlFetch<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const token = await this.getJwt();
    const response = await fetch(this.credentials.baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    this.updateRateLimit(response);

    if (!response.ok) {
      const err = new Error(
        `[OWNERCLAN] GraphQL HTTP ${response.status}: ${response.statusText}`,
      ) as Error & { status: number };
      err.status = response.status;
      throw err;
    }

    const body = (await this.safeParseBody(response)) as GraphQLResponse<T> | null;
    if (!body) {
      throw new Error('[OWNERCLAN] GraphQL 응답 body parse 실패');
    }
    if (body.errors && body.errors.length > 0) {
      throw new Error(
        `[OWNERCLAN] GraphQL errors: ${body.errors.map((e) => e.message).join('; ')}`,
      );
    }
    if (!body.data) {
      throw new Error('[OWNERCLAN] GraphQL 응답에 data 부재');
    }
    return body.data;
  }

  // ─── search ────────────────────────────────────────────────────────────────

  protected async executeSearch(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    const data = await this.graphqlFetch<OwnerclanItemsResponse>(ITEMS_QUERY, {
      keyword: query.keyword ?? null,
      first: query.limit ?? 50,
      after: null,
    });

    const edges = data.allItems?.edges ?? [];
    return edges
      .map((edge) => edge.node)
      .filter((node): node is OwnerclanItem => !!node)
      .map((node) => this.mapItemToProduct(node));
  }

  // ─── getProduct ────────────────────────────────────────────────────────────

  protected async executeGetProduct(sourceProductId: string): Promise<WholesaleRawProduct | null> {
    const data = await this.graphqlFetch<OwnerclanItemResponse>(ITEM_QUERY, {
      key: sourceProductId,
    });

    if (!data.item) {
      return null;
    }
    return this.mapItemToProduct(data.item);
  }

  protected async executeHealthCheck(): Promise<boolean> {
    try {
      // 가벼운 GraphQL ping — `__typename` 호출.
      const response = await fetch(this.credentials.baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ __typename }' }),
        signal: AbortSignal.timeout(5_000),
      });
      // 200 또는 401 (인증 X) 둘 다 endpoint 가동 신호.
      return response.status === 200 || response.status === 401;
    } catch {
      return false;
    }
  }

  // ─── 응답 매핑 ─────────────────────────────────────────────────────────────

  /**
   * Ownerclan Item → WholesaleRawProduct.
   *
   * **권리 매핑** (18 lock #4):
   *   - imageRightsStatus: images[0].rights / copyrightStatus → CLEAR/UNCLEAR/UNKNOWN
   *   - descriptionRightsStatus: descriptionRights → 별 차원
   *   - 필드 부재 → UNKNOWN (fail-safe)
   *
   * **price 정규화**: number / { wholesale } / { supply } 셋 다 호환.
   */
  private mapItemToProduct(item: OwnerclanItem): WholesaleRawProduct {
    const sourceProductId = String(item.key ?? '');
    const sourceUrl = `https://ownerclan.com/V2/product/item.html?prodCode=${sourceProductId}`;

    // price 정규화
    let supplyPrice = 0;
    if (typeof item.price === 'number') {
      supplyPrice = item.price;
    } else if (typeof item.price === 'object' && item.price !== null) {
      supplyPrice = item.price.wholesale ?? item.price.supply ?? 0;
    }

    // 이미지 정규화 — mainImage.url 우선, images[] 합본
    const imageUrls: string[] = [];
    if (item.mainImage?.url) imageUrls.push(item.mainImage.url);
    if (Array.isArray(item.images)) {
      for (const img of item.images) {
        if (img.url && !imageUrls.includes(img.url)) imageUrls.push(img.url);
      }
    }
    const mainImageUrl = imageUrls[0] ?? '';

    // 권리 매핑
    const imageRightsStatus = mapRightsStatus(
      item.images?.[0]?.rights ?? item.copyrightStatus,
    );
    const descriptionRightsStatus = mapRightsStatus(item.descriptionRights);

    // 카테고리 경로
    const categoryPath: string[] = Array.isArray(item.category?.path)
      ? item.category!.path.map(String)
      : item.category?.name
        ? [String(item.category.name)]
        : [];

    // 옵션 매핑
    const options = Array.isArray(item.options)
      ? item.options.map((opt) => ({
          color: opt.color,
          size: opt.size,
          supplyPrice: opt.price ?? supplyPrice,
          stock: opt.stock ?? 0,
        }))
      : [];

    return {
      platform: 'OWNERCLAN',
      sourceProductId,
      sourceSkuCode: `OC-${sourceProductId}`,
      sourceProductUrl: sourceUrl,
      sourceUrl,
      title: String(item.name ?? ''),
      categoryPath,
      supplyPrice,
      shippingFee: item.shippingFee ?? 0,
      mainImageUrl,
      detailImageUrls: imageUrls,
      imageUrls,
      imageRightsStatus,
      descriptionRightsStatus,
      description: item.descriptionMarkdown ?? item.description ?? undefined,
      options,
      manufacturer: item.manufacturer,
      countryOfOrigin: item.country,
      kcNumber: null,
      supplierLocation: item.supplier?.address,
      supplierVerified: item.supplier?.verified,
      supplierRating: item.supplier?.rating,
      minOrderQty: item.minOrderQuantity,
      isMock: false,
    };
  }
}

/**
 * 권리 status 정규화 — 다양한 표기를 ImageRightsStatus 로.
 *
 * 'CLEAR' / 'clear' / 'usable' / 'allowed' / 'ok' / true → CLEAR
 * 'UNCLEAR' / 'unclear' / 'restricted' / 'forbidden' / false → UNCLEAR
 * 부재 또는 unknown → UNKNOWN (fail-safe)
 */
function mapRightsStatus(raw: unknown): ImageRightsStatus {
  if (raw === true) return 'CLEAR';
  if (raw === false) return 'UNCLEAR';
  if (typeof raw !== 'string') return 'UNKNOWN';
  const norm = raw.toLowerCase().trim();
  if (['clear', 'usable', 'allowed', 'ok', 'true', 'yes'].includes(norm)) return 'CLEAR';
  if (['unclear', 'restricted', 'forbidden', 'no', 'false', 'denied'].includes(norm)) return 'UNCLEAR';
  return 'UNKNOWN';
}
