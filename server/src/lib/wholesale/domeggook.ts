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
 * **강아지 default 정책 (R41-C 별 species 분기 의제)**:
 *   - 본 매핑은 강아지 카테고리 우선 영속 — 고양이 별 카테고리는 R41-C 에서 species: 'DOG'|'CAT'|'BOTH' 분기 영속.
 *   - enrichKeywordWithPetPrefix 의 "강아지 ${X}" prefix 정합 (sourcing.ts).
 *
 * **R41-A buildListUrl 영속**: categoryPath[0] 영속 시 `ca` 파라미터 자동 영속 → keyword 단독 보다 정확도 ↑.
 */
const PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE: Record<ProductKindCode, string> = {
  APPAREL: '13_04_19_00_00', // 패션용품
  HARNESS: '13_04_18_00_00', // 이동장/외출용품
  LEASH: '13_04_18_00_00', // 이동장/외출용품 (별 영역 보완: 13_04_17 야외용품)
  ACCESSORY: '13_04_19_00_00', // 패션용품
  FOOD: '13_04_04_00_00', // 강아지사료
  TREAT: '13_04_01_00_00', // 강아지간식
  CARE: '13_04_14_00_00', // 미용/목욕 (별 영역 보완: 13_04_03 배변용품)
  HOUSE: '13_04_13_00_00', // 리빙용품
  HEALTH: '13_04_02_00_00', // 강아지건강/관리용품
  TOY: '13_04_05_00_00', // 강아지장난감/훈련
};

export { PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE };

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
    const url = this.buildListUrl(query);
    const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30_000) });

    this.updateRateLimit(response);

    if (!response.ok) {
      const err = new Error(
        `[DOMEGGOOK] search HTTP ${response.status}: ${response.statusText}`,
      ) as Error & { status: number };
      err.status = response.status;
      throw err;
    }

    const body = (await this.safeParseBody(response)) as DomeggookListResponse | null;
    if (!body || typeof body !== 'object') {
      throw new Error('[DOMEGGOOK] search: 응답 body parse 실패');
    }

    // 도매꾹 응답 envelope: { domeggook: { header, list: { item: [...] } } } 또는 직접 { header, list }
    const root = body.domeggook ?? body;
    const items = root.list?.item ?? [];
    const itemsArray = Array.isArray(items) ? items : [items];

    return itemsArray.map((item) => this.mapListItemToProduct(item));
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
    // 도매꾹은 별 health endpoint X — getItemList sz=1 으로 가벼운 호출.
    const url = this.buildListUrl({ limit: 1 });
    const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(5_000) });
    return response.ok;
  }

  // ─── URL 빌더 ────────────────────────────────────────────────────────────────

  private buildListUrl(query: WholesaleSearchQuery): string {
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

    // R41-A (송민호, 2026-05-27): categoryPath[0] → 도매꾹 ca 파라미터 영속.
    // ProductKindCode (APPAREL/HARNESS/LEASH/ACCESSORY/FOOD/TREAT/CARE/HOUSE/HEALTH/TOY) 영역 시
    // PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE 매핑 영속. 부재 (free-form path) 시 무시.
    // 정확도 영향: ca + kw 결합 검색 = keyword 단독 대비 펫 정합 ↑ (R41-D 라이브 검증 의제).
    if (query.categoryPath && query.categoryPath.length > 0) {
      const kind = query.categoryPath[0] as ProductKindCode;
      const caCode = PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE[kind];
      if (caCode) params.set('ca', caCode);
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

// ─── 응답 타입 (loose schema — 도매꾹 docs 영속 + Zod 검증 추후 의제) ────────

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
