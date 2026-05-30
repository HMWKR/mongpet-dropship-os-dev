/**
 * MongPet Connector 계약 타입 (SSoT) — petshop ↔ CIG OS 공유
 *
 * petshop `docs/integration/external-connector-contract.md` (schemaVersion 2026-05-22) 1:1 정합.
 * Export Package = petshop ImportRequest item. 두 리포 drift 방지를 위한 단일 정의.
 *
 * BE(server) + FE(src) 양쪽에서 import (@shared/types/connector-contract).
 */

/**
 * 현재 권장 schemaVersion (신규 발번 — `X-MongPet-Schema-Version` 헤더 기본값).
 *
 * R30 plan steady-booping-sutton 사용자 결정 옵션 C 적용 (2026-05-25):
 *   - 신규 발번 = '2026-06-15' (R23-NEW-5 channelVariants 정식 지원).
 *   - SUPPORTED_SCHEMA_VERSIONS 배열로 deprecated 30일 윈도우 병행 (petshop-mirror-2026-05-24.ts 패턴 정합).
 *   - '2026-05-22' 는 deprecated 영역으로 일시 수용 (petshop 측 channelVariants 인지 못해도 forward-compatible).
 *   - petshop ImportRequest 측이 channelVariants 정식 인지 후 양측 동시 변경 — 합의 시점에 '2026-05-22' 제거.
 *
 * ⚠ CR-fix #4 (2026-05-26) — 배포 조율 의제:
 *   본 상수가 outbound `X-MongPet-Schema-Version` / `body.schemaVersion` 기본값이라
 *   real petshop production 이 아직 SUPPORTED_SCHEMA_VERSIONS 도입 전이면 dry-run/create-draft 가 400 SCHEMA_VERSION_UNSUPPORTED 반환.
 *   배포 전 점검:
 *     1. petshop staging 에 `2026-06-15` 헤더 호출 → 200 OK 확인 (실 endpoint 또는 contract-test PR 합의).
 *     2. 미배포 상태면 `MONGPET_SCHEMA_VERSION` env override 로 일시 '2026-05-22' 송신 + petshop 갱신 후 env 제거.
 *     3. docs/integration/external-connector-contract.md 의 §7.3 합의 시점 인용 유지.
 */
export const MONGPET_SCHEMA_VERSION = '2026-06-15';

/**
 * 수용 가능 schemaVersion 배열 (deprecated 30일 윈도우 병행).
 *
 * petshop ImportGateway / CIG OS connector 양쪽이 본 배열을 검증 룰의 SSoT 로 사용.
 * 외부가 선언한 `schemaVersion` 이 배열에 포함되지 않으면 SCHEMA_VERSION_UNSUPPORTED 에러로 거부.
 *
 * 갱신 정책:
 *   - 신규 schemaVersion 발번 시 배열 *앞* 에 추가 (가장 최신을 0번 인덱스).
 *   - deprecated 30일 경과 시 배열 *뒤* 에서 제거.
 *   - petshop 사본 SSoT (`petshop-mirror-2026-05-24.ts`) 와 양측 동시 갱신.
 */
export const SUPPORTED_SCHEMA_VERSIONS = ['2026-06-15', '2026-05-22'] as const;
export type SupportedSchemaVersion = (typeof SUPPORTED_SCHEMA_VERSIONS)[number];

// ─── Channel Variants (R23-NEW-5 옵션 B — petshop이 다채널 발행 책임) ───
//
// 채널별 발행 변형 — 카피/이미지/UTM/가격/정책 5축의 SSoT.
// 18-lock #10 (장기적으로 범용 Sourcing Engine + MongPet Connector 구조 유지) + #21 (amendments 의제) 정합.
//
// 운영 의도:
//   - CIG OS 운영자가 후보 승인 시 채널별 변형을 *선택적* 으로 제공 (3 채널 모두/일부/없음).
//   - petshop 이 ImportRequest 수신 시 channelVariants 키별로 채널 어댑터 (CoupangApi/SmartstoreApi/GmarketApi)
//     분기 발행. 미설정 채널은 default 발행만 (회귀 안전).
//   - feeRate 는 채널 수수료 정합 — 권장 판매가 산정에 직접 반영 (shared/lib/channel-fees.ts SSoT 와 동기).
//
// **자기합리화 회피**: "FE 가 채널별 데이터를 모두 한 번에 채우지 않을 수 있으므로 channelVariants 자체를 optional"
// 차단 — 운영자가 *발행할 채널만* 채워도 정합. ChannelVariants 객체 자체는 선택적, 그 안의 키도 선택적.

export type SalesChannelCode = 'coupang' | 'smartstore' | 'gmarket';

/**
 * 채널별 발행 변형 — 카피/이미지/UTM/가격/정책 5축.
 *
 * 각 키는 채널 어댑터가 요구하는 형식으로 운영자/AI 가 사전 가공.
 * petshop 이 본 데이터를 받아 채널 발행 시 그대로 사용 (재가공 X).
 *
 * 5축 분리 이유:
 *   - copy/images: SEO/CTR 최적화 (채널별 노출 알고리즘 상이).
 *   - utm: 성과 트래킹 (Performance Loop 의 channel 분리 측정 정합).
 *   - pricing: 채널 수수료 보정 후 권장가 (자사몰 ↔ 외부 채널 마진율 통일).
 *   - policy: 광고 허용 여부 (SKU Ad Eligibility Gate 의 채널별 판정 정합).
 */
export interface ChannelVariantPayload {
  /** 채널 SEO/검색 최적화 카피 (쿠팡: 키워드 헤드라인, 스마트스토어: 검색어, G마켓: 헤드라인). */
  copy: string;
  /** 채널별 이미지 URL 배열. 빈 배열 허용 (메인 이미지 fallback). */
  images: string[];
  /** 채널별 UTM 파라미터 (utm_source/utm_medium/utm_campaign 결합 문자열 또는 ?key=val&… 쿼리). */
  utm: string;
  /** 채널 수수료 정합 가격 정책. feeRate 는 0 ≤ x < 1 (실수). */
  pricing: { feeRate: number };
  /** 발행 정책 — allowAds=false 면 광고 노출 차단 (SKU Ad Eligibility Gate 의 채널 분기). */
  policy: { allowAds: boolean };
}

/**
 * 3 채널 발행 변형 컨테이너. 각 채널 키는 선택적 — 운영자가 발행할 채널만 채움.
 *
 * 예) `{ coupang: {...}, smartstore: {...} }` 만 채우면 G마켓은 default 발행 (channelVariants 무관).
 * 빈 객체 `{}` 도 허용 (회귀: 모든 채널 default 발행, channelVariants 미설정과 동일).
 */
export interface ChannelVariants {
  coupang?: ChannelVariantPayload;
  smartstore?: ChannelVariantPayload;
  gmarket?: ChannelVariantPayload;
}

/**
 * 채널별 수수료율 SSoT — `shared/lib/channel-fees.ts` 의 CHANNEL_FEES (의류 카테고리) 와 동기.
 *
 * 출처: R22-1/R22-4 사용자 합의 (의류 기준).
 *   - coupang 7.8% (의류) = CHANNEL_FEES.COUPANG.apparel
 *   - smartstore 5.85% (의류) = CHANNEL_FEES.NAVER.apparel
 *   - gmarket 7% (default) = CHANNEL_FEES.GMARKET.default
 *
 * 본 상수는 petshop ↔ CIG OS 양측 ChannelVariantPayload.pricing.feeRate 의 *권장 기본값* 만 제공.
 * 실 운영에서 카테고리/프로모션별 조정은 ChannelVariantPayload.pricing.feeRate 에 명시 (override).
 *
 * **자기합리화 회피**: "channel-fees.ts 의 ChannelCode 와 통합" 차단 — petshop 계약은 lowercase
 * (coupang/smartstore/gmarket), FE/BE 의 ChannelCode 는 UPPER (COUPANG/NAVER/GMARKET) 로 사용처가 다름.
 * 두 표기는 channel-fees 의 변환 헬퍼 (별 PR 의제) 로 매핑.
 */
export const CHANNEL_FEE_RATES: Record<SalesChannelCode, number> = {
  coupang: 0.078,
  smartstore: 0.0585,
  gmarket: 0.07,
} as const;

export type SourcePlatformCode = 'DOMEGGOOK' | 'OWNERCLAN' | 'ONCH' | 'DIRECT' | 'OTHER';

/**
 * ProductKindCode — R37 (송민호 + 황지원 + 박소연, 2026-05-26) 펫 종합 도메인 10 카테고리 확장.
 *
 * 18-lock #1 변경 (사용자 명시 옵션 a, 2026-05-26): "펫 의류 중심" → "펫 종합".
 *   PRD §18 #1 본문 동기 갱신 + CLAUDE.md "핵심 모듈" 정합.
 *
 * 카테고리 매트릭스 (한국 펫 시장 정합, 사장 명시 결정):
 *   - P0 (기존 4): APPAREL(의류) / HARNESS(하네스) / LEASH(리드줄) / ACCESSORY(악세서리)
 *   - P1 (신규 3): FOOD(사료) / TREAT(간식) / CARE(케어용품)
 *   - P2 (신규 3): HOUSE(하우스) / HEALTH(헬스) / TOY(장난감)
 *
 * petshop SSoT 정합 의제: petshop 측 ProductKindCode 확장 별 PR 영속 (R29 사용자 명시
 *   "petshop 이 SSoT" 정합 — CIG OS 측 우선 확장 + petshop 동기 의제).
 *   현 단계 CIG OS 측 dry-run/create-draft 시 신규 카테고리 (FOOD/TREAT/CARE/HOUSE/HEALTH/TOY)
 *   는 petshop 측에서 UNKNOWN 카테고리로 reject 가능성 — Phase D 시점 petshop 합의 후 활성 권장.
 */
export type ProductKindCode =
  | 'APPAREL'
  | 'HARNESS'
  | 'LEASH'
  | 'ACCESSORY'
  | 'FOOD'
  | 'TREAT'
  | 'CARE'
  | 'HOUSE'
  | 'HEALTH'
  | 'TOY';

/**
 * R37 (송민호 + 김하은 + 황지원) — 펫 종합 카테고리 라벨 매핑 SSoT.
 *
 * FE FilterBar / new-run-form / candidate-card 모두 본 SSoT 참조하여 한국어 라벨 표시.
 * 새 카테고리 추가 시 본 SSoT 단일 변경으로 광역 cover.
 */
export const PRODUCT_KIND_LABELS: Record<ProductKindCode, string> = {
  APPAREL: '의류',
  HARNESS: '하네스',
  LEASH: '리드줄',
  ACCESSORY: '악세서리',
  FOOD: '사료',
  TREAT: '간식',
  CARE: '케어용품',
  HOUSE: '하우스',
  HEALTH: '헬스',
  TOY: '장난감',
} as const;

/**
 * R37 (송민호 + 황지원) — 카테고리 우선순위 매핑 (사장 명시 결정).
 *
 * P0: 18-lock 변경 전 기존 4 (의류 중심), petshop 영속 정합.
 * P1/P2: R37 신규 6 — petshop SSoT 합의 후 활성.
 */
export const PRODUCT_KIND_TIER: Record<ProductKindCode, 'P0' | 'P1' | 'P2'> = {
  APPAREL: 'P0',
  HARNESS: 'P0',
  LEASH: 'P0',
  ACCESSORY: 'P0',
  FOOD: 'P1',
  TREAT: 'P1',
  CARE: 'P1',
  HOUSE: 'P2',
  HEALTH: 'P2',
  TOY: 'P2',
} as const;

export type SourcingConfidence = 'LOW' | 'MEDIUM' | 'HIGH';

/**
 * SpeciesCode — R41-C (송민호 be-api-developer, 2026-05-27) 강아지/고양이/혼합 분기 영역.
 *
 * **출처**: 도매꾹 `mode=getCategoryList` 라이브 회수 — 반려동물 23 카테고리에서
 * 강아지/고양이 별 카테고리 코드 분리 영속 (예: 13_04_04 강아지사료 ↔ 13_04_10 고양이사료).
 *
 * **매핑 영역 (domeggook.ts PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE)**:
 *   - DOG (default): 13_04_04 강아지사료 / 13_04_01 강아지간식 / 13_04_05 강아지장난감 ...
 *   - CAT: 13_04_10 고양이사료 / 13_04_07 고양이간식 / 13_04_11 고양이장난감 ...
 *   - BOTH: ca 파라미터 부재 + kw enrichment 만 영속 (도매꾹 single category 영속 제약)
 *
 * **enrichKeywordWithPetPrefix 정합**: species=DOG → "강아지 X" / species=CAT → "고양이 X" / species=BOTH → "반려 X"
 *
 * **default 정책**: DOG — 18-lock #1 펫 종합 영역 중 강아지 영역 우선 (R37 정합).
 */
export type SpeciesCode = 'DOG' | 'CAT' | 'BOTH';

export const SPECIES_LABELS: Record<SpeciesCode, string> = {
  DOG: '강아지',
  CAT: '고양이',
  BOTH: '반려',
} as const;

// ─── Inbound: Export Package (petshop POST /api/admin/import/product-drafts item) ───

export interface ExportPackageSizeChartRow {
  label: string;
  neck?: number;
  chest?: number;
  back?: number;
  weightKgMin?: number;
  weightKgMax?: number;
}

/**
 * 사이즈표 SSoT — petshop ExportPackageItem.sizeChart 의 NonNull 본문 타입.
 *
 * CR-fix MEGA-4 (frontend-review 2026-05-26, fe-lead) — 본 라운드까지 컴포넌트별 흩어져있던
 * `SizeChartView` (size-chart-editor.tsx) / 인라인 단언 (candidates/[id]/page.tsx) / use-candidates
 * `SizeChartInput` 을 본 SSoT 로 통합. petshop 정합 1:1 mirror 유지.
 *
 * candidate.product.sizeChart 영속 JSONB 가 본 타입과 형상 일치 (sourcing.ts buildSizeChart 정합).
 * BE 응답 shape 변경 시 본 타입만 갱신 → FE 컴파일러가 모든 사용처 회귀 감지.
 */
export interface SizeChart {
  unit: string;
  rows: ExportPackageSizeChartRow[];
  sourceConfidence?: number;
}

export interface ExportPackageItem {
  /** 외부 결정 ID (idempotency 보조). CIG OS Decision/ExportJob 식별. */
  externalDecisionId: string;
  /** 원본 스냅샷 해시 (중복 검사). */
  sourceSnapshotHash?: string;
  source: {
    platform: SourcePlatformCode;
    /** 공급사 외부 SKU 코드 (petshop SupplierMapping 키). */
    supplierSkuCode: string;
    supplierExternalKey?: string;
    sourceProductId?: string;
    sourceProductUrl?: string;
  };
  product: {
    title: string;
    subtitle?: string;
    /** ["DOG","APPAREL","WINTER"] — petshop이 Category 매핑. */
    categoryPath: string[];
    kind: ProductKindCode;
    descriptionMarkdown?: string;
    tags?: string[];
  };
  images?: {
    mainImageUrl?: string;
    detailImageUrls?: string[];
    usageMemo?: string;
  };
  options?: Array<{
    externalOptionId?: string;
    color?: string;
    size?: string;
    supplyPrice?: number;
    stock?: number;
  }>;
  pricing: {
    supplyPrice: number;
    shippingFee?: number;
    recommendedSalePrice: number;
    minAllowedSalePrice?: number;
    expectedMarginAmount?: number;
    expectedMarginRate?: number;
  };
  /** 펫 의류(APPAREL/HARNESS)는 petshop이 사이즈표 필수 요구. */
  sizeChart?: SizeChart;
  compliance?: {
    kcRequired?: boolean;
    kcNumber?: string | null;
    dualLabelRequired?: boolean;
    material?: string;
    manufacturer?: string;
    countryOfOrigin?: string;
    /**
     * P2 (2026-05-29) 카테고리 가변 상품정보제공고시 항목 (petshop compliance_notice JSONB 정합).
     *   - **사료/간식(FOOD/TREAT)**: 「사료관리법」+「사료 등의 기준 및 규격」(2026-01-01) 반려동물 사료 표시기준 —
     *     expiryGuide(유통기한)/ingredientName(원료명)/feedingTarget(급여대상)/petFoodType(사료유형)/
     *     distributorInfo(유통전문판매업체 상호·주소·전화). 도매 raw 데이터엔 통상 부재 → 운영자 보완 후 export.
     *   누락 시 petshop §15c FEED_LABELING_INCOMPLETE WARNING → draft ACTION_REQUIRED.
     */
    complianceNotice?: Record<string, unknown> | null;
  };
  /** CIG OS 소싱 판단 메타 (petshop 감사 기록). */
  sourcingDecision?: {
    score?: number;
    confidence?: SourcingConfidence;
    approvedBy?: string;
    approvedAt?: string;
    recommendationReasons?: string[];
    riskReasons?: string[];
  };
  /**
   * R23-NEW-5: 채널별 발행 변형. petshop 이 받아 채널 어댑터 분기 발행 시 사용.
   *
   * 선택적 — 미설정 시 petshop 은 default 발행만 (회귀 0).
   * 일부 채널만 채우는 케이스도 정합 (예: `{ coupang: {...} }` → 쿠팡만 변형, 나머지 default).
   *
   * **schemaVersion 정합**: 본 필드는 schemaVersion `2026-05-22` 에서는 *forward-compatible* —
   * petshop 이 인지하지 못해도 무시 (Zod `passthrough` 또는 `strip` 모드). 정식 인지는 2026-06-15
   * 갱신 의제 (별 PR, petshop 측 동시 변경).
   */
  channelVariants?: ChannelVariants;
}

export interface ImportRequest {
  schemaVersion: string;
  items: ExportPackageItem[];
}

export type ImportItemStatus = 'VALIDATED' | 'DRAFTED' | 'SKIPPED_DUPLICATE' | 'REJECTED';

export interface ImportItemError {
  stage: string;
  code: string;
  severity: 'BLOCKER' | 'WARNING' | 'INFO';
  message: string;
}

export interface ImportResult {
  result: 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED';
  jobId: string;
  mode: 'DRY_RUN' | 'COMMIT';
  summary: { received: number; accepted: number; rejected: number };
  items: Array<{
    externalDecisionId: string;
    status: ImportItemStatus;
    productDraftId?: string | null;
    duplicateOfProductId?: string | null;
    errors?: ImportItemError[];
  }>;
}

// ─── Outbound: Connector Read (petshop GET /api/connector/*) ───

export interface ConnectorProduct {
  id: string;
  name: string;
  description?: string | null;
  detailContentMd?: string | null;
  category: string;
  kind: string;
  basePrice: number;
  isSubscribable: boolean;
  kcCertStatus: string;
  updatedAt: string;
  images: Array<{ imageUrl: string; imageType: string; sortOrder: number; colorName?: string | null }>;
  colors: Array<{ name: string; hexCode: string; isAvailable: boolean }>;
  curation: Array<{ markType: string; curatorNote: string }>;
}

export interface MetricsOverview {
  period: { from: string; to: string };
  fittingStarts: number | null;
  fittingCompletionRate: number | null;
  petRegistrations: number | null;
  addToCart: number | null;
  purchases: number | null;
  conversionRate: number | null;
  returnRate: number | null;
  returnReasonDistribution: Record<string, number | '<5'>;
}

// ─── 공통 응답 (petshop 표준) ───

export interface MongPetEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

export interface PaginatedData<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
