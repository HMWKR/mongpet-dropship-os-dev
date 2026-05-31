/**
 * 도매매(Domeggook) Live 어댑터 — R29 Phase 2.7.5 (송민호 be-api-developer, 2026-05-25).
 *
 * **공식 docs**: https://docs.channel.io/domeggook_api/ko/categories/Open-API-a96ad3e0
 *   - `mode=getItemList` (상품리스트, search) — `ver=4.1` 권장
 *   - `mode=getItemView` (상품상세정보, getProduct) — `ver=4.5` 권장
 *
 * **endpoint**: `GET https://domeggook.com/ssl/api/?ver=...&mode=...&aid={API_KEY}&om=json&...`
 *
 * **auth**: URL `aid` 파라미터 (쿼리 인증) — header 인증 X.
 *
 * **market**: `dome` (도매꾹) / `supply` (도매매). MongPet CIG OS = 펫 의류 = `supply` 기본.
 *
 * **응답 매핑**:
 *   getItemList → list.item[] → WholesaleRawProduct[]
 *   getItemView → basis + price + qty + deli + thumb + desc + seller + detail + category → WholesaleRawProduct
 *
 * **핵심 권리 매핑** (18 lock #4):
 *   - `desc.license.usable === true` → `imageRightsStatus: 'CLEAR'`
 *   - `desc.license.usable === false` → `imageRightsStatus: 'UNCLEAR'`
 *   - 부재 → `imageRightsStatus: 'UNKNOWN'` (fail-safe 광고 차단)
 *
 * **수량별차등 가격** (`price.supply: "1+3800|20+3500"`):
 *   - 가장 작은 수량 단위 가격 추출 (첫 토큰) — 운영자 시작 단가.
 */
import type { FastifyBaseLogger } from 'fastify';
import type { ProductKindCode, SourcePlatformCode } from '@shared/types/connector-contract.js';
import { BaseWholesaleSourcingAdapter } from './base-adapter.js';
import type {
  AdapterCredentials,
  ImageRightsStatus,
  WholesaleRawOption,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './types.js';

/**
 * R41-B (송민호 be-api-developer, 2026-05-27) — ProductKindCode 10 → 도매꾹 카테고리 코드 SSoT.
 *
 * **출처**: 도매꾹 `mode=getCategoryList` ver=1.0 라이브 회수 (488KB / 5,037 카테고리 / 펫 147 / `13_04_*` 23종).
 *   - 출력: `docs/decisions/2026-05-27-r39-toss-domeggook-ownerclan-audit.md` §11.2 (반려동물 23 카테고리).
 *
 * **강아지 default 정책 (R41-B 정착)**: 본 상수는 DOG 기준 기본 매핑 — 하위 호환.
 *
 * **R41-A buildListUrl 연동**: categoryPath[0] 존재 시 `ca` 파라미터 자동 설정 → keyword 단독 보다 정확도 ↑.
 */
const PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE: Record<ProductKindCode, string> = {
  APPAREL: '13_04_19_00_00', // 패션용품
  HARNESS: '13_04_18_00_00', // 이동장/외출용품
  LEASH: '13_04_18_00_00', // 이동장/외출용품 (별도 보완: 13_04_17 야외용품)
  ACCESSORY: '13_04_19_00_00', // 패션용품
  FOOD: '13_04_04_00_00', // 강아지사료
  TREAT: '13_04_01_00_00', // 강아지간식
  CARE: '13_04_14_00_00', // 미용/목욕 (별도 보완: 13_04_03 배변용품)
  HOUSE: '13_04_13_00_00', // 리빙용품
  HEALTH: '13_04_02_00_00', // 강아지건강/관리용품
  TOY: '13_04_05_00_00', // 강아지장난감/훈련
};

/**
 * R41-C (송민호 be-api-developer, 2026-05-27) — species 분기 카테고리 코드 SSoT.
 *
 * **출처**: 도매꾹 라이브 카테고리 트리 23 반려동물 중 강아지/고양이 별도 매핑 (§11.2).
 *
 * **species 별 매핑**:
 *   - DOG: 13_04_04 사료 / 13_04_01 간식 / 13_04_05 장난감/훈련 / 13_04_02 건강·관리 / 13_04_03 배변
 *   - CAT: 13_04_10 사료 / 13_04_07 간식 / 13_04_11 장난감 / 13_04_08 건강·관리 / 13_04_09 배변
 *   - 공통 (강아지/고양이 분리 부재): 13_04_19 패션 / 13_04_18 이동장/외출 / 13_04_14 미용·목욕 / 13_04_13 리빙
 *   - CAT 전용: 13_04_12 캣타워 (HOUSE 를 CAT 매핑 시 사용)
 *
 * **BOTH 정책**: 본 매핑 부재 → buildListUrl 에서 ca 파라미터 생략 + keyword 단독 사용 (도매꾹 single category 제약).
 */
const PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE: Record<
  'DOG' | 'CAT',
  Record<ProductKindCode, string>
> = {
  DOG: {
    APPAREL: '13_04_19_00_00', // 패션용품 (공통)
    HARNESS: '13_04_18_00_00', // 이동장/외출용품 (공통)
    LEASH: '13_04_18_00_00', // 이동장/외출용품 (공통)
    ACCESSORY: '13_04_19_00_00', // 패션용품 (공통)
    FOOD: '13_04_04_00_00', // 강아지사료
    TREAT: '13_04_01_00_00', // 강아지간식
    CARE: '13_04_14_00_00', // 미용/목욕 (공통, 별도 13_04_03 강아지배변용품)
    HOUSE: '13_04_13_00_00', // 리빙용품 (공통)
    HEALTH: '13_04_02_00_00', // 강아지건강/관리용품
    TOY: '13_04_05_00_00', // 강아지장난감/훈련
  },
  CAT: {
    APPAREL: '13_04_19_00_00', // 패션용품 (공통)
    HARNESS: '13_04_18_00_00', // 이동장/외출용품 (공통)
    LEASH: '13_04_18_00_00', // 이동장/외출용품 (공통)
    ACCESSORY: '13_04_19_00_00', // 패션용품 (공통)
    FOOD: '13_04_10_00_00', // 고양이사료
    TREAT: '13_04_07_00_00', // 고양이간식
    CARE: '13_04_14_00_00', // 미용/목욕 (공통, 별도 13_04_09 고양이배변용품)
    HOUSE: '13_04_12_00_00', // 고양이캣타워 (CAT 전용)
    HEALTH: '13_04_08_00_00', // 고양이건강/관리용품
    TOY: '13_04_11_00_00', // 고양이장난감
  },
};

export { PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE, PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE };

/**
 * 도매꾹/도매매 시장 코드 — `dome` (도매꾹, B2C 포함) / `supply` (도매매, B2B 위주).
 * CIG OS 펫 의류 sourcing = `supply` default. env `DOMEGGOOK_MARKET` 으로 override 가능.
 */
type DomeggookMarket = 'dome' | 'supply';

const DEFAULT_MARKET: DomeggookMarket = (process.env.DOMEGGOOK_MARKET as DomeggookMarket) ?? 'supply';

/** API 버전 SSoT — getItemList=4.1 / getItemView=4.5 (공식 docs 권장). */
const VER_LIST = '4.1';
const VER_VIEW = '4.5';

/** 응답 형식 — `json` 고정 (xml 미사용). */
const OM = 'json';

/** 페이지당 상품 출력 — default 50 (max 200). limit 미지정 시 default. */
const DEFAULT_LIMIT = 50;

/** R-HBA (2026-05-31) — exact-N 내부 페이지네이션. limit>200 시 pg 증가로 누적. */
const DOMEGGOOK_PAGE_SIZE = 200; // 도매꾹 sz 최대
const DOMEGGOOK_MAX_PAGES = 8; // 안전 상한 (최대 1600 raw)

/** 정렬 — `se` 검색어 사용시 정확도 / `rd` 미사용시 도매꾹 랭킹. */
const DEFAULT_SORT_WITH_KEYWORD = 'se';
const DEFAULT_SORT_NO_KEYWORD = 'rd';

/**
 * 도매꾹 어댑터 — `BaseWholesaleSourcingAdapter` 상속 + Circuit Breaker + Retry + Rate Limit.
 */
export class DomeggookAdapter extends BaseWholesaleSourcingAdapter {
  public readonly platform: SourcePlatformCode = 'DOMEGGOOK';

  constructor(credentials: AdapterCredentials, log: FastifyBaseLogger) {
    if (!credentials.apiKey) {
      throw new Error('DomeggookAdapter: apiKey 누락 (factory 검증 누락)');
    }
    super(credentials, log);
  }

  // ─── search ───────────────────────────────────────────────────────────────────

  protected async executeSearch(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    // R-HBA (2026-05-31) — exact-N 내부 페이지네이션. 도매꾹 sz 는 페이지당 최대 200 이므로
    //   limit 이 200 초과면 pg 를 증가시키며 누적한다. sourceProductId dedup 으로 중복/‘pg 무시’ 방어:
    //   한 페이지가 신규 0건이거나 PAGE_SIZE 미만이면 소진으로 간주하고 종료(무한루프 차단).
    const limit = query.limit ?? DEFAULT_LIMIT;
    const seen = new Set<string>();
    const acc: WholesaleRawProduct[] = [];

    for (let pg = 1; pg <= DOMEGGOOK_MAX_PAGES && acc.length < limit; pg += 1) {
      const url = this.buildListUrl({ ...query, limit: DOMEGGOOK_PAGE_SIZE }, pg);
      const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30_000) });
      this.updateRateLimit(response);

      if (!response.ok) {
        // 첫 페이지 실패 = 검색 실패(circuit breaker 대상). 이후 페이지 실패 = 누적분 보존 후 종료.
        if (pg === 1) {
          const err = new Error(
            `[DOMEGGOOK] search HTTP ${response.status}: ${response.statusText}`,
          ) as Error & { status: number };
          err.status = response.status;
          throw err;
        }
        break;
      }

      const body = (await this.safeParseBody(response)) as DomeggookListResponse | null;
      if (!body || typeof body !== 'object') {
        if (pg === 1) throw new Error('[DOMEGGOOK] search: 응답 body parse 실패');
        break;
      }

      // 도매꾹 응답 envelope: { domeggook: { header, list: { item: [...] } } } 또는 직접 { header, list }
      const root = body.domeggook ?? body;
      const items = root.list?.item ?? [];
      const itemsArray = Array.isArray(items) ? items : [items];

      let added = 0;
      for (const item of itemsArray) {
        const product = this.mapListItemToProduct(item);
        if (product.sourceProductId && !seen.has(product.sourceProductId)) {
          seen.add(product.sourceProductId);
          acc.push(product);
          added += 1;
        }
      }
      // 소진(페이지 부족) 또는 pg 무시(신규 0건) → 종료.
      if (itemsArray.length < DOMEGGOOK_PAGE_SIZE || added === 0) break;
    }

    return acc.slice(0, limit);
  }

  // ─── getProduct ───────────────────────────────────────────────────────────────

  protected async executeGetProduct(
    sourceProductId: string,
  ): Promise<WholesaleRawProduct | null> {
    const url = this.buildViewUrl(sourceProductId);
    const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30_000) });

    this.updateRateLimit(response);

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      const err = new Error(
        `[DOMEGGOOK] getProduct HTTP ${response.status}: ${response.statusText}`,
      ) as Error & { status: number };
      err.status = response.status;
      throw err;
    }

    const body = (await this.safeParseBody(response)) as DomeggookViewResponse | null;
    if (!body || typeof body !== 'object') {
      throw new Error('[DOMEGGOOK] getProduct: 응답 body parse 실패');
    }

    const root = body.domeggook ?? body;
    if (!root.basis) {
      return null;
    }

    return this.mapViewToProduct(root);
  }

  protected async executeHealthCheck(): Promise<boolean> {
    // 도매꾹은 별도 health endpoint X — getItemList sz=1 으로 가벼운 호출.
    const url = this.buildListUrl({ limit: 1 });
    const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(5_000) });
    return response.ok;
  }

  // ─── URL 빌더 ────────────────────────────────────────────────────────────────

  private buildListUrl(query: WholesaleSearchQuery, page?: number): string {
    const params = new URLSearchParams({
      ver: VER_LIST,
      mode: 'getItemList',
      aid: this.credentials.apiKey ?? '',
      market: DEFAULT_MARKET,
      om: OM,
      sz: String(query.limit ?? DEFAULT_LIMIT),
      so: query.keyword ? DEFAULT_SORT_WITH_KEYWORD : DEFAULT_SORT_NO_KEYWORD,
    });

    if (query.keyword) params.set('kw', query.keyword);
    if (query.minSupplyPrice !== undefined) params.set('mnp', String(query.minSupplyPrice));
    if (query.maxSupplyPrice !== undefined) params.set('mxp', String(query.maxSupplyPrice));
    // R-HBA (2026-05-31) — exact-N 페이지네이션. pg 2+ 에서만 설정(1 은 default).
    if (page && page > 1) params.set('pg', String(page));

    // R41-A (송민호, 2026-05-27): categoryPath[0] → 도매꾹 ca 파라미터 설정.
    // R41-C (송민호, 2026-05-27): species 정보 존재 시 PRODUCT_KIND_BY_SPECIES 매핑 우선 사용.
    // R41-H (송민호, 2026-05-27): HARNESS/LEASH 는 ca 생략 + kw enrichment 만 적용하는 정책.
    //   라이브 검증 (R41-G §16): 도매꾹 13_04_18 (이동장/외출용품) 카탈로그 수량 부족 (HARNESS 10 / LEASH 1).
    //   대조: kw-only HARNESS=2,785 / LEASH=2,286 건 (펫 전용 키워드로 안전하게 회수).
    //   따라서 ca 를 설정하면 카탈로그가 부족하고, kw enrichment 가 더 정합적이다.
    //
    //   - DOG/CAT 인 경우 species 별 매핑 사용 (13_04_04 강아지사료 vs 13_04_10 고양이사료).
    //   - HARNESS/LEASH 는 ca 생략 + kw enrichment (R41-H 정책).
    //   - BOTH 인 경우 ca 생략 (도매꾹 single category 제약) + kw enrichment 만 사용.
    //   - species 부재 시 DOG default 사용 (PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE 사용).
    if (query.categoryPath && query.categoryPath.length > 0) {
      const kind = query.categoryPath[0] as ProductKindCode;
      const species = query.species ?? 'DOG';
      // R41-H: HARNESS/LEASH 는 ca 생략 (카탈로그 부족 때문).
      const SKIP_CA_KINDS: ProductKindCode[] = ['HARNESS', 'LEASH'];
      const shouldSkipCa = SKIP_CA_KINDS.includes(kind);
      if (species !== 'BOTH' && !shouldSkipCa) {
        const caCode = PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE[species][kind];
        if (caCode) params.set('ca', caCode);
      }
    }

    return `${this.credentials.baseUrl}?${params.toString()}`;
  }

  private buildViewUrl(sourceProductId: string): string {
    const params = new URLSearchParams({
      ver: VER_VIEW,
      mode: 'getItemView',
      aid: this.credentials.apiKey ?? '',
      no: sourceProductId,
      om: OM,
    });
    return `${this.credentials.baseUrl}?${params.toString()}`;
  }

  // ─── 응답 매핑 ────────────────────────────────────────────────────────────────

  /**
   * getItemList 응답 item → WholesaleRawProduct.
   *
   * 주의: list 응답은 상세 정보 부족 (basis/price/desc 등 없음). 권리 메타·소재 등은 UNKNOWN/undefined.
   * 운영자가 후보 상세 진입 시 getProduct 가 풍부한 메타 회수.
   */
  private mapListItemToProduct(item: DomeggookListItem): WholesaleRawProduct {
    const sourceProductId = String(item.no);
    const sourceUrl =
      item.url ?? `https://domeggook.com/main/product/product.php?no=${sourceProductId}`;

    return {
      platform: 'DOMEGGOOK',
      sourceProductId,
      sourceSkuCode: `DG-${sourceProductId}`,
      sourceProductUrl: sourceUrl,
      sourceUrl,
      title: String(item.title ?? ''),
      categoryPath: [],
      supplyPrice: Number(item.price ?? 0),
      shippingFee: parseDomeggookShippingFee(item.deli?.fee, item.deli?.who),
      mainImageUrl: String(item.thumb ?? ''),
      detailImageUrls: item.thumb ? [String(item.thumb)] : [],
      imageUrls: item.thumb ? [String(item.thumb)] : [],
      imageRightsStatus: 'UNKNOWN', // list 응답에 권리 메타 부재 — getProduct 후 확정
      descriptionRightsStatus: 'UNKNOWN',
      options: [],
      isMock: false,
    };
  }

  /**
   * getItemView 응답 → WholesaleRawProduct.
   *
   * **수량별차등 가격 파싱**: `"1+3800|20+3500"` → 첫 토큰 `1+3800` 의 3800 (시작 단위 가격).
   */
  private mapViewToProduct(view: DomeggookViewRoot): WholesaleRawProduct {
    const basis = view.basis ?? {};
    const price = view.price ?? {};
    const qty = view.qty ?? {};
    const deli = view.deli ?? {};
    const thumb = view.thumb ?? {};
    const desc = view.desc ?? {};
    const seller = view.seller ?? {};
    const detail = view.detail ?? {};
    const category = view.category ?? {};

    const sourceProductId = String(basis.no ?? '');
    const sourceUrl = `https://domeggook.com/main/product/product.php?no=${sourceProductId}`;

    // 도매매 (supply) 우선, 부재 시 도매꾹 (dome).
    const supplyPriceRaw = price.supply ?? price.dome ?? 0;
    const supplyPrice = parseTieredPrice(supplyPriceRaw);

    // 이미지: thumb.original > thumb.large > thumb.small.
    const mainImageUrl = String(thumb.original ?? thumb.large ?? thumb.small ?? '');
    const imageUrls = mainImageUrl ? [mainImageUrl] : [];

    // 권리 매핑 (18 lock #4).
    const imageRightsStatus: ImageRightsStatus =
      desc.license?.usable === true
        ? 'CLEAR'
        : desc.license?.usable === false
          ? 'UNCLEAR'
          : 'UNKNOWN';

    // 옵션 파싱 — selectOpt JSON 문자열.
    const options = parseSelectOpt(view.selectOpt, supplyPrice);

    // 카테고리 경로 — parents[].name + current.name.
    const categoryPath: string[] = [];
    const parents = category.parents?.elem;
    if (Array.isArray(parents)) {
      for (const p of parents) {
        if (p.name) categoryPath.push(String(p.name));
      }
    }
    if (category.current?.name) categoryPath.push(String(category.current.name));

    return {
      platform: 'DOMEGGOOK',
      sourceProductId,
      sourceSkuCode: detail.itemCustomCode ? String(detail.itemCustomCode) : `DG-${sourceProductId}`,
      sourceProductUrl: sourceUrl,
      sourceUrl,
      title: String(basis.title ?? ''),
      categoryPath,
      supplyPrice,
      shippingFee: Number(deli.dome?.fee ?? 0),
      mainImageUrl,
      detailImageUrls: imageUrls,
      imageUrls,
      imageRightsStatus,
      descriptionRightsStatus: 'UNKNOWN', // 도매꾹 별 표기 부재 — UNKNOWN fail-safe
      description: typeof desc.contents?.item === 'string' ? desc.contents.item : undefined,
      options,
      material: detail.weight ? String(detail.weight) : undefined,
      manufacturer: detail.manufacturer ? String(detail.manufacturer) : undefined,
      countryOfOrigin: detail.country ? String(detail.country) : undefined,
      kcNumber: detail.safetyCert?.no ? String(detail.safetyCert.no) : null,
      supplierLocation: seller.company?.addr ? String(seller.company.addr) : undefined,
      shippingDays: parseShippingDays(deli),
      minOrderQty: qty.domeMoq ? Number(qty.domeMoq) : undefined,
      supplierVerified: seller.good === true,
      supplierRating:
        typeof seller.score?.avg === 'number' ? Math.round(seller.score.avg / 20 * 10) / 10 : undefined,
      isMock: false,
    };
  }
}

// ─── 헬퍼 파서 ────────────────────────────────────────────────────────────────

/**
 * 수량별차등 가격 파싱 — `"1+3800|20+3500|50+3300"` → 3800.
 *
 * 단일 숫자 (`3800`) → 그대로. 빈/잘못된 입력 → 0.
 */
function parseTieredPrice(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return 0;
  // 첫 토큰 `1+3800` 의 `+3800` 추출.
  const first = raw.split('|')[0];
  const plus = first.indexOf('+');
  if (plus < 0) {
    const n = Number(first);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(first.slice(plus + 1));
  return Number.isFinite(n) ? n : 0;
}

/**
 * 배송비 파싱 — list 응답 `deli.fee` 문자열 + `who` 부담주체.
 *
 * `who === 'S'` (무료) → 0, 그 외 → fee 문자열 → 숫자.
 */
function parseDomeggookShippingFee(fee: unknown, who: unknown): number {
  if (who === 'S') return 0;
  if (typeof fee === 'number') return fee;
  if (typeof fee === 'string') {
    const n = Number(fee);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * `selectOpt` JSON 문자열 → WholesaleRawOption[].
 *
 * 예시: `{"opt":[{"id":1,"name":"색상","val":["빨강","파랑"]},{"id":2,"name":"사이즈","val":["S","M","L"]}]}`
 * → color × size cartesian product.
 *
 * 파싱 실패 또는 빈 입력 → [].
 */
function parseSelectOpt(raw: unknown, basePrice: number): WholesaleRawOption[] {
  if (typeof raw !== 'string' || raw.length === 0) return [];
  try {
    const parsed = JSON.parse(raw) as { opt?: Array<{ id?: number; name?: string; val?: string[] }> };
    const opt = parsed.opt;
    if (!Array.isArray(opt)) return [];

    const colorOpt = opt.find((o) => o.name === '색상' || o.name === '컬러');
    const sizeOpt = opt.find((o) => o.name === '사이즈' || o.name === '크기');

    const colors = Array.isArray(colorOpt?.val) ? colorOpt.val : [undefined];
    const sizes = Array.isArray(sizeOpt?.val) ? sizeOpt.val : [undefined];

    const options: WholesaleRawOption[] = [];
    for (const color of colors) {
      for (const size of sizes) {
        if (!color && !size) continue;
        options.push({
          color: color ? String(color) : undefined,
          size: size ? String(size) : undefined,
          supplyPrice: basePrice,
          stock: 0, // list 응답에 stock 부재 — 0 default
        });
      }
    }
    return options;
  } catch {
    return [];
  }
}

/**
 * 배송 영업일 추정 — getItemView `deli` 객체.
 *
 * `deli.fromOversea === true` → 해외직배송 5~14일.
 * 그 외 → 국내 1~3일 (도매꾹/도매매 default).
 */
function parseShippingDays(deli: DomeggookView_Deli): { min: number; max: number } | undefined {
  if (deli.fromOversea === true) {
    return { min: 5, max: 14 };
  }
  // sendAvg 평균 영업일 → min/max 추정.
  if (typeof deli.sendAvg === 'number' && deli.sendAvg > 0) {
    return { min: Math.max(1, Math.floor(deli.sendAvg)), max: Math.max(3, Math.ceil(deli.sendAvg + 1)) };
  }
  return { min: 1, max: 3 };
}

// ─── 응답 타입 (loose schema — 도매꾹 docs 기반 + Zod 검증 추후 의제) ────────

interface DomeggookListResponse {
  domeggook?: DomeggookListRoot;
  header?: DomeggookListRoot['header'];
  list?: DomeggookListRoot['list'];
}
interface DomeggookListRoot {
  header?: {
    numberOfItems?: number;
    currentPage?: number;
    numberOfPages?: number;
  };
  list?: {
    item?: DomeggookListItem | DomeggookListItem[];
  };
}
interface DomeggookListItem {
  no?: number | string;
  title?: string;
  price?: number;
  thumb?: string;
  url?: string;
  deli?: { who?: string; fee?: string | number };
}

interface DomeggookViewResponse {
  domeggook?: DomeggookViewRoot;
  basis?: DomeggookViewRoot['basis'];
  price?: DomeggookViewRoot['price'];
}
interface DomeggookViewRoot {
  basis?: { no?: number | string; title?: string; status?: string };
  price?: { dome?: unknown; supply?: unknown };
  qty?: { domeMoq?: number; inventory?: number };
  deli?: DomeggookView_Deli;
  thumb?: { small?: string; large?: string; original?: string };
  desc?: { license?: { usable?: boolean }; contents?: { item?: string } };
  seller?: {
    good?: boolean;
    score?: { avg?: number; cnt?: number };
    company?: { name?: string; addr?: string };
  };
  detail?: {
    weight?: string;
    manufacturer?: string;
    country?: string;
    itemCustomCode?: string;
    safetyCert?: { no?: string };
  };
  category?: {
    parents?: { elem?: Array<{ name?: string; code?: string }> };
    current?: { name?: string; code?: string };
  };
  selectOpt?: string;
}
interface DomeggookView_Deli {
  fromOversea?: boolean;
  sendAvg?: number;
  dome?: { fee?: number };
}
