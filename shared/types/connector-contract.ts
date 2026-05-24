/**
 * MongPet Connector 계약 타입 (SSoT) — petshop ↔ CIG OS 공유
 *
 * petshop `docs/integration/external-connector-contract.md` (schemaVersion 2026-05-22) 1:1 정합.
 * Export Package = petshop ImportRequest item. 두 리포 drift 방지를 위한 단일 정의.
 *
 * BE(server) + FE(src) 양쪽에서 import (@shared/types/connector-contract).
 */

export const MONGPET_SCHEMA_VERSION = '2026-05-22';
// R23-NEW-5 도입 시 2026-06-15 갱신 권고 (의제, 별 PR — petshop 측 동시 변경 후 변경).
//   본 turn 에서는 channelVariants 필드만 *선택적* 추가 — 미설정 시 petshop default 발행 (회귀 0).
//   schemaVersion 갱신은 petshop ImportRequest 측이 channelVariants 정식 인지 후 양측 동시 변경.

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
export type ProductKindCode = 'APPAREL' | 'HARNESS' | 'LEASH' | 'ACCESSORY';
export type SourcingConfidence = 'LOW' | 'MEDIUM' | 'HIGH';

// ─── Inbound: Export Package (petshop POST /api/admin/import/product-drafts item) ───

export interface ExportPackageSizeChartRow {
  label: string;
  neck?: number;
  chest?: number;
  back?: number;
  weightKgMin?: number;
  weightKgMax?: number;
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
  sizeChart?: {
    unit: string;
    rows: ExportPackageSizeChartRow[];
    sourceConfidence?: number;
  };
  compliance?: {
    kcRequired?: boolean;
    kcNumber?: string | null;
    dualLabelRequired?: boolean;
    material?: string;
    manufacturer?: string;
    countryOfOrigin?: string;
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
