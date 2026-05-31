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
 * **본 어댑터 scope 외 (petshop 담당)**:
 *   - `dispatch` (주문 생성) / `tracking` (배송 추적) — petshop production 책임.
 *
 * **JWT 인증 흐름**:
 *   1. service ('ownerclan') + userType ('seller') + username + password 로 `/auth` POST
 *   2. 응답 본문 = JWT 토큰 문자열 (직접 또는 `{ token: ... }` 형식 — sandbox 호출 시 확정)
 *   3. 토큰 + 만료시간을 in-memory 캐시
 *   4. GraphQL 요청마다 `Authorization: Bearer ${jwt}` 헤더 부착
 *   5. JWT exp 만료 시 자동 재발급
 *
 * **응답 schema 확정**: sandbox 호출 1건 시 실 응답 capture → Zod 스키마 확정 (별도 PR 작업).
 * 본 구현 방침 = loose schema (any cast) + 매핑 의도 명시.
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

/**
 * 오너클랜 GraphQL Item 타입 — 실 introspection 정합 (R29 Phase 2.7.11, 2026-05-25).
 *
 * **확정 fields** (introspection 회수, 2026-05-25 01:54):
 *   - `key: ID!` / `name: String` / `price: Float` / `fixedPrice: Float`
 *   - `images: [String!]!` (URL 문자열 배열, subfield 없음)
 *   - `category: Category!` (name 필드 회수)
 *   - `content: HTML!` (description 필드 — HTML 본문)
 *   - `shippingFee: Int!` / `options: [Option!]!` / `status: ItemStatus!`
 *   - `searchKeywords: [String!]!` / `metadata: JSON`
 *
 * **부재 필드** (이전 OwnerclanAdapter 추정 필드, 실 schema 부재):
 *   - mainImage / description / descriptionRights / copyrightStatus / manufacturer / country
 *   - supplier 필드 = vendor 필드 가능성 (추가 introspection 의제)
 *   - 권리 메타 = 부재 → UNKNOWN fail-safe (18 lock #4 유지)
 */
interface OwnerclanCategory {
  name?: string;
  pid?: string; // parent id 추정
  key?: string;
}

interface OwnerclanItemOption {
  // Option type schema = 추가 introspection 의제, 본 타입 loose
  price?: number;
  quantity?: number;
  optionAttributes?: Array<{ name?: string; value?: string }>;
}

interface OwnerclanItem {
  key?: string;
  name?: string;
  price?: number;
  fixedPrice?: number;
  images?: string[];
  category?: OwnerclanCategory;
  content?: string; // HTML 본문 (description 필드)
  shippingFee?: number;
  options?: OwnerclanItemOption[];
  status?: string;
  searchKeywords?: string[];
  metadata?: Record<string, unknown> | null;
}

/** allItems edges (cursor pagination, 실 schema 정합). */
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

/**
 * fetch 호출 timeout 임계 — R29 Phase 2.7.13 결함 #4 근본 해소 (송민호, 2026-05-25):
 *   - getJwt /auth 호출: 인증 응답 ~400ms (실 측정 기준) → buffer ×25 = 10초
 *   - graphqlFetch 호출: search ~28초 (실 측정) + getProduct ~570ms → 60초 default
 *   - 의도: 무한 hang 구간 차단 (이전 Phase 2.7.13 에서 BE 4-6분 지연 = adapter timeout 부재 = 사실상 무한 대기)
 */
const FETCH_TIMEOUT_AUTH_MS = 10_000;
const FETCH_TIMEOUT_GRAPHQL_MS = 60_000;

/**
 * `allItems` query — 실 schema 정합 (introspection 확정):
 *   - `search: String` (keyword 인자 아님), first/last/after/before cursor pagination
 *   - minPrice/maxPrice/category/status/sortBy/dateFrom/dateTo 등 풍부한 filter
 *
 * **D-Z-CIG-055 fix (2026-05-26, Z-1 CRITICAL)** — options 필드 추가.
 *   이전: options 필드 query 부재 → 81/81 candidate `options: []` → petshop APPAREL schema reject.
 *   fix : `options { price quantity optionAttributes { name value } }` 회수 — 색상/사이즈 추출 가능.
 *   `OwnerclanItemOption` interface 정합 (loose schema — 실 sandbox 응답 시 미세 조정 의제).
 */
/**
 * R41-J Phase 5 (송민호 be-api-developer, 2026-05-27) — ProductKindCode 10 → OWNERCLAN 카테고리 key SSoT (DOG default).
 *
 * **출처**: OWNERCLAN `category(50000155)` descendants 라이브 회수 (2026-05-27 02:13 KST).
 *   - 스크립트: `server/scripts/fetch-ownerclan-pet-categories.ts` 라이브 조회
 *   - root: `50000155` 생활/건강 > 반려동물
 */
const PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY: Record<string, string> = {
  APPAREL: '50006728', // 패션용품 (라이브 조회 100% 정합)
  HARNESS: '50000155', // R41-J Phase 16: 50006749 야외>가슴줄 0건 → root fallback (카탈로그 부재)
  LEASH: '50000155', // R41-J Phase 16: 50006751 야외>리드줄 0건 → root fallback
  ACCESSORY: '50000155', // R41-J Phase 16: 50007165 패션>헤어핀 0건 → root fallback
  FOOD: '50006630', // 강아지 사료 (라이브 100%)
  TREAT: '50006636', // 강아지 간식 (라이브 100%)
  CARE: '50006646', // 강아지 배변용품
  HOUSE: '50006724', // 리빙용품
  HEALTH: '50000155', // 반려동물 root (HEALTH 전용 카테고리 부재 → root fallback)
  TOY: '50006673', // 강아지 장난감/훈련
};

/**
 * R41-J Phase 9 (송민호, 2026-05-27) — species 별 OWNERCLAN 카테고리 key SSoT.
 *
 * **출처**: `category(50000155)` descendants 라이브 조회 (2026-05-27 02:23 KST).
 *   - 스크립트: `server/scripts/fetch-ownerclan-cat-categories.ts`
 *
 * **CAT 전용 카테고리 분리됨 (5/10)**: FOOD/TREAT/CARE/HOUSE/TOY 는 고양이 전용 카테고리 분리됨 → CAT key 사용.
 * **CAT 전용 카테고리 X (5/10)**: HEALTH/APPAREL/HARNESS/LEASH/ACCESSORY = DOG/공통 카테고리로 fallback.
 *
 * BOTH 인 경우 = DOG/CAT 어느 쪽도 확정 X → buildItemsVariables 에서 category 부재 (kw enrichment 의존).
 */
const PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY: Record<
  'DOG' | 'CAT',
  Record<string, string>
> = {
  DOG: PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY,
  CAT: {
    APPAREL: '50006728', // 패션용품 (공통, DOG fallback — 라이브 100%)
    HARNESS: '50000155', // R41-J Phase 16: DOG 와 동일 root fallback (카탈로그 부재)
    LEASH: '50000155', // R41-J Phase 16: DOG 와 동일 root fallback (카탈로그 부재)
    ACCESSORY: '50000155', // R41-J Phase 16: DOG 와 동일 root fallback (카탈로그 부재)
    FOOD: '50006678', // 고양이 사료
    TREAT: '50006684', // 고양이 간식
    CARE: '50006694', // 고양이 배변용품
    HOUSE: '50006724', // 리빙용품 (R41-J Phase 13: 캣타워 50006717 카탈로그 0건 → 공통 카테고리 fallback)
    HEALTH: '50000155', // 반려동물 root (CAT HEALTH 전용 카테고리 X)
    TOY: '50006718', // 고양이 장난감
  },
};

export { PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY, PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY };

/** R-HBA (2026-05-31) — exact-N cursor 페이지네이션 상수. limit 을 채울 때까지 endCursor 로 순회. */
const OWNERCLAN_PAGE_SIZE = 100; // 페이지당 first
const OWNERCLAN_MAX_PAGES = 8; // 안전 상한 (최대 800 raw)

const ITEMS_QUERY = `
  query AllItems($search: String, $first: Int!, $after: String, $category: String) {
    allItems(search: $search, first: $first, after: $after, category: $category) {
      edges {
        node {
          key
          name
          price
          fixedPrice
          images
          category { name }
          content
          shippingFee
          status
          options {
            price
            quantity
            optionAttributes { name value }
          }
        }
        cursor
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`.trim();

/**
 * `item` query — 실 schema 정합 (단건 조회).
 *   - `key: ID!` required, `currency: Currency` + `lang: Language` optional (default 사용)
 *
 * **D-Z-CIG-055 fix (2026-05-26, Z-1 CRITICAL)** — ITEMS_QUERY 와 동일하게 options 추가.
 *   multi-supplier.ts 의 옵션 enrichment fallback 호출 시에도 options 정상 회수.
 */
const ITEM_QUERY = `
  query GetItem($key: ID!) {
    item(key: $key) {
      key
      name
      price
      fixedPrice
      images
      category { name }
      content
      shippingFee
      status
      searchKeywords
      metadata
      options {
        price
        quantity
        optionAttributes { name value }
      }
    }
  }
`.trim();

export class OwnerclanAdapter extends BaseWholesaleSourcingAdapter {
  public readonly platform: SourcePlatformCode = 'OWNERCLAN';

  private jwtCache: JwtCache | null = null;

  constructor(credentials: AdapterCredentials, log: FastifyBaseLogger) {
    // petshop 사본 정합 (정정 2026-05-21): JWT only — API key 발급 X.
    if (!credentials.username || !credentials.password) {
      throw new Error(
        'OwnerclanAdapter: WHOLESALE_OWNERCLAN_USERNAME/PASSWORD 누락 (JWT 인증 필수 — factory 검증 누락)',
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

    // petshop 사본 정합: JWT only — username/password → /auth POST → token 발급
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
      signal: AbortSignal.timeout(FETCH_TIMEOUT_AUTH_MS),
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

  /**
   * GraphQL endpoint URL — petshop 사본 정합 (`{baseUrl}/v1/graphql`).
   * baseUrl 자체에 `/v1/graphql` 포함 X (사장 .env 단순화).
   */
  private getGraphqlUrl(): string {
    return `${this.credentials.baseUrl.replace(/\/$/, '')}/v1/graphql`;
  }

  private async graphqlFetch<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const token = await this.getJwt();
    const response = await fetch(this.getGraphqlUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_GRAPHQL_MS),
    });

    this.updateRateLimit(response);

    if (!response.ok) {
      // 4xx/5xx 응답 본문 회수 → GraphQL validation error 내용 진단 가능
      const errBody = await response.text().catch(() => '<body parse fail>');
      const err = new Error(
        `[OWNERCLAN] GraphQL HTTP ${response.status}: ${response.statusText} — body: ${errBody.slice(0, 500)}`,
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
    // R41-J Phase 5+9 (송민호, 2026-05-27): categoryPath[0] + species → OWNERCLAN category key 매핑.
    //   ProductKindCode (APPAREL/HARNESS/LEASH/ACCESSORY/FOOD/TREAT/CARE/HOUSE/HEALTH/TOY) 존재 시
    //   species (DOG default / CAT / BOTH) 기준으로 → PRODUCT_KIND_BY_SPECIES 조회.
    //   - DOG/CAT: species 별 매핑 사용 (FOOD: DOG=50006630 강아지사료 / CAT=50006678 고양이사료)
    //   - BOTH: category 부재 (kw enrichment 의존)
    let categoryKey: string | null = null;
    if (query.categoryPath && query.categoryPath.length > 0) {
      const kind = query.categoryPath[0];
      const species = query.species ?? 'DOG';
      if (species !== 'BOTH') {
        categoryKey = PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY[species][kind] ?? null;
      }
    }

    // R-HBA (2026-05-31) — exact-N cursor 페이지네이션. limit 을 채울 때까지 pageInfo.endCursor 로 순회.
    //   페이지가 비거나 hasNextPage=false/endCursor 부재면 소진으로 간주하고 종료(무한루프 차단).
    const limit = query.limit ?? 50;
    const acc: WholesaleRawProduct[] = [];
    let after: string | null = null;

    for (let page = 0; page < OWNERCLAN_MAX_PAGES && acc.length < limit; page += 1) {
      // 명시 타입 annotation — 루프 내 after↔data 추론 사이클(TS7022) 차단.
      const data: OwnerclanItemsResponse = await this.graphqlFetch<OwnerclanItemsResponse>(
        ITEMS_QUERY,
        {
          search: query.keyword ?? null,
          first: Math.min(limit - acc.length, OWNERCLAN_PAGE_SIZE),
          after,
          category: categoryKey,
        },
      );

      const edges = data.allItems?.edges ?? [];
      for (const edge of edges) {
        if (edge.node) acc.push(this.mapItemToProduct(edge.node));
      }

      const pageInfo = data.allItems?.pageInfo;
      if (edges.length === 0 || !pageInfo?.hasNextPage || !pageInfo.endCursor) break;
      after = pageInfo.endCursor ?? null;
    }

    return acc.slice(0, limit);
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
      // 가벼운 GraphQL ping — `__typename` 호출 (인증 없이 endpoint 가동만 확인).
      const response = await fetch(this.getGraphqlUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ __typename }' }),
        signal: AbortSignal.timeout(5_000),
      });
      // R41-J (송민호, 2026-05-27): 200/400/401/403/429 모두 endpoint 가동 신호.
      //   200 = 정상 / 400 = GraphQL validation / 401 = auth missing / 403 = rate limit·IP throttle /
      //   429 = Too Many Requests. 503/504 = endpoint 비가동.
      //   라이브 검증 (R41-J §17): try1=401 / try2=403 / try3=403 확인 → 403 이어도 endpoint 정상.
      return [200, 400, 401, 403, 429].includes(response.status);
    } catch {
      return false;
    }
  }

  // ─── 응답 매핑 ─────────────────────────────────────────────────────────────

  /**
   * Ownerclan Item → WholesaleRawProduct (실 schema 정합, R29 Phase 2.7.11).
   *
   * **이미지**: `images: [String!]!` (URL 문자열 배열). images[0] = mainImage.
   *
   * **description**: `content: HTML!` (HTML 본문). markdown 변환 = 별 의제 (turndown 등).
   *   본 구현 방침 = HTML 그대로 보존 (react-markdown + rehype-sanitize 가 안전 처리).
   *
   * **권리 매핑** (18 lock #4):
   *   - 오너클랜 Item type 에 권리 fields 부재 → 모두 UNKNOWN (fail-safe 광고 차단)
   *   - 실 schema 추가 introspection 시 갱신 의제 (vendor 필드 권리 메타 가능성)
   *
   * **옵션 매핑** (loose schema — Option type 별 introspection 의제):
   *   - 본 구현 방침 = 옵션 부재 처리만 (실 fields 회수 후 갱신).
   *
   * **부재 필드 (실 schema 부재 → undefined fail-safe)**:
   *   - manufacturer / country / supplier / minOrderQty / kcNumber
   *   - metadata (JSON) 안에 일부 가능성 — 별도 조사 의제
   */
  private mapItemToProduct(item: OwnerclanItem): WholesaleRawProduct {
    const sourceProductId = String(item.key ?? '');
    // D-Z-CIG-053 fix (2026-05-26, Z-8 HIGH) — 오너클랜 sourceUrl 형식 정정.
    //   이전: `https://ownerclan.com/V2/product/item.html?prodCode=${key}` → errorPage.php 리다이렉트 (페어 walk 검증).
    //   fix : V2 mall 표준 URL 형식 (`https://ownerclan.com/V2/item/${key}` 추정).
    //   주의: 사장 환경에서 실 sandbox/production URL 클릭 후 도달 페이지 검증 필요.
    //         미도달 시 ownerclan 공식 docs URL 패턴 재확정 (env override 가능 의제).
    //   env override: `WHOLESALE_OWNERCLAN_PRODUCT_URL_TEMPLATE` (예: `https://ownerclan.com/V2/item/{id}`).
    const urlTemplate =
      process.env.WHOLESALE_OWNERCLAN_PRODUCT_URL_TEMPLATE ?? 'https://ownerclan.com/V2/item/{id}';
    const sourceUrl = urlTemplate.replace('{id}', sourceProductId);

    // 가격 = price (Float, 정수 변환). fixedPrice = 소비자 준수 가격 (별도, 본 매핑 supplyPrice 대상 X).
    const supplyPrice = typeof item.price === 'number' ? Math.round(item.price) : 0;

    // 이미지 = [String!]! 직접 사용. images[0] = 메인.
    const imageUrls: string[] = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
    const mainImageUrl = imageUrls[0] ?? '';

    // 카테고리 경로 = category.name 단일 (parent 필드 = 추가 introspection 의제)
    const categoryPath: string[] = item.category?.name ? [String(item.category.name)] : [];

    // 옵션 매핑 = loose schema (Option introspection 미완)
    const options = Array.isArray(item.options)
      ? item.options.map((opt) => ({
          color: opt.optionAttributes?.find((a) => a.name === '색상' || a.name === '컬러')?.value,
          size: opt.optionAttributes?.find((a) => a.name === '사이즈' || a.name === '크기')?.value,
          supplyPrice: opt.price ?? supplyPrice,
          stock: opt.quantity ?? 0,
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
      // 18 lock #4: 권리 fields 부재 → UNKNOWN (fail-safe 광고 차단)
      imageRightsStatus: 'UNKNOWN',
      descriptionRightsStatus: 'UNKNOWN',
      // content = HTML 본문 (react-markdown + rehype-sanitize 가 안전 처리)
      description: item.content ?? undefined,
      options,
      // 실 schema 부재 필드 (vendor 필드 가능성, 추가 introspection 의제)
      manufacturer: undefined,
      countryOfOrigin: undefined,
      kcNumber: null,
      supplierLocation: undefined,
      supplierVerified: undefined,
      supplierRating: undefined,
      minOrderQty: undefined,
      isMock: false,
    };
  }
}

// R29 Phase 2.7.11 (송민호, 2026-05-25): mapRightsStatus 헬퍼 제거.
// 실 introspection 결과 = 권리 fields 부재 확정 → 모두 UNKNOWN fail-safe. 정규화 헬퍼 불요.
// 향후 vendor 필드 introspection 시 권리 메타 발견 → 본 헬퍼 복구 의제.
