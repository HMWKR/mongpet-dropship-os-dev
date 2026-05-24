/**
 * MongPet Connector 계약 타입 (SSoT) — petshop production ↔ CIG OS 양 시스템 공유
 *
 * 본 파일은 외부 시스템 **CIG OS** (`mongpet-dropship-os-dev/shared/types/connector-contract.ts`,
 * 255 LOC) 의 1:1 mirror. petshop production 측 필수 영역만 선별하여 ~120 LOC 로 정리.
 *
 * **드리프트 0 의무 (사장 결정 lock 2026-05-24, 옵션 α — 컴파일 타임 자동 검증)**:
 *   - 본 SSoT 가 변경되면 CIG OS 측 동일 정의도 동기 변경 의무 (양 측 1:1).
 *   - schemas.ts + pipeline/19-channel-variants.ts + import-channel-variants*.test.ts 가
 *     본 SSoT 만 import → TypeScript compiler 가 4 위치 정합 자동 검증.
 *   - 1 위치 변경 시 다른 3 위치 컴파일 에러 즉시 발견.
 *
 * **schemaVersion 정책 lock (사장 결정 2026-05-24, 옵션 C — deprecated 30일 윈도우 병행)**:
 *   - 현재 `'2026-06-15'` 신규 발번 + `'2026-05-22'` D+30 (2026-07-15) 까지 deprecated 수용.
 *   - 운영자 D+30 시점 SUPPORTED_SCHEMA_VERSIONS 에서 '2026-05-22' 수동 제거 의무.
 *   - 상세: docs/integration/external-connector-contract.md §7.3 + §9
 *
 * **R23 NEW-5 옵션 B 채택** (3채널 동시 발행 — petshop 발행 위임 + CIG OS 채널별 메타데이터 생성):
 *   - 채널 화이트리스트: coupang / smartstore / gmarket (R29 합의 — 11번가·kakao_gift 미포함)
 *   - 5축: copy / images / utm / pricing / policy (R29 단순화 합의)
 *
 * @see mongpet-dropship-os-dev/shared/types/connector-contract.ts (CIG OS 측 255 LOC SSoT)
 * @see docs/integration/external-connector-contract.md (외부 통합 계약서, schemaVersion 정책)
 * @see docs/integration/audit-log-action-conventions.md (양 시스템 AuditLog 컨벤션 SSoT)
 * @see server/src/routes/admin/import/pipeline/19-channel-variants.ts (8 에러 코드 검증)
 * @see server/src/routes/admin/import/schemas.ts (Zod 1차 게이트)
 */

// ─── 스키마 버전 정책 (사장 결정 C — deprecated 30일 윈도우 병행, 2026-05-24) ─────────

/** 현재 권장 schemaVersion (신규 발번 — `X-MongPet-Schema-Version` 헤더 기본값). */
export const MONGPET_SCHEMA_VERSION = '2026-06-15' as const;

/**
 * 수용 가능 schemaVersion 배열 (deprecated 30일 윈도우 병행).
 *
 * - `'2026-05-22'`: deprecated, D+30 (2026-07-15) 까지 수용. 이후 수동 제거.
 * - `'2026-06-15'`: 신규 발번, R23 channelVariants 정식 인지 버전.
 *
 * D+30 시점 운영자는 본 배열에서 `'2026-05-22'` 를 수동 제거 + connector-contract.md §9
 * 변경이력 갱신. owner-environment-actions.md §15 v1.6 등재.
 */
export const SUPPORTED_SCHEMA_VERSIONS = ['2026-05-22', '2026-06-15'] as const;

/** deprecated 차단 D-day 매트릭스 (의제 1 = C 정합 30일 윈도우). */
export const SCHEMA_VERSION_DEPRECATION_DATES: Record<string, string> = {
  '2026-05-22': '2026-07-15',
};

export type SupportedSchemaVersion = (typeof SUPPORTED_SCHEMA_VERSIONS)[number];

// ─── Channel Variants (R23 NEW-5 옵션 B — petshop 다채널 발행 위임) ──────────────────

/**
 * 3채널 화이트리스트 union — R29 합의 단순화 (5채널 → 3채널).
 * 11번가·kakao_gift 는 본 시점 미포함 (향후 확장 의제).
 */
export type SalesChannelCode = 'coupang' | 'smartstore' | 'gmarket';

/**
 * 채널별 발행 변형 — 카피/이미지/UTM/가격/정책 5축 (R29 합의 단순화).
 *
 * 각 키는 채널 어댑터(petshop 발행 시) 가 그대로 사용. CIG OS 가 사전 가공하여 제공.
 * petshop 검증: pipeline/19-channel-variants.ts 의 8 에러 코드 (UNKNOWN_CHANNEL_KEY 외).
 *
 * 5축 분리 이유:
 *   - copy/images: 채널별 SEO/CTR 최적화 (노출 알고리즘 상이)
 *   - utm: Performance Loop 트래킹 origin SSoT
 *   - pricing.feeRate: 채널 수수료 정합 (자사몰 ↔ 외부 채널 마진율 통일)
 *   - policy.allowAds: SKU Ad Eligibility Gate 채널 분기
 */
export interface ChannelVariantPayload {
  /** 채널 SEO/검색 최적화 카피 (쿠팡: 키워드 헤드라인 / 스마트스토어: 검색어 / G마켓: 헤드라인). */
  copy: string;
  /** 채널별 이미지 URL 배열. 빈 배열 허용 (메인 이미지 fallback). */
  images: string[];
  /** 채널별 UTM 파라미터 (utm_source/utm_medium/utm_campaign 결합 또는 쿼리스트링). */
  utm: string;
  /** 채널 수수료 정합 가격 정책. feeRate 는 [0, 0.2] 범위. */
  pricing: { feeRate: number };
  /** 발행 정책 — allowAds=false 면 광고 노출 차단. */
  policy: { allowAds: boolean };
}

/**
 * 3채널 발행 변형 컨테이너. 각 채널 키는 선택적 — 운영자가 발행할 채널만 채움.
 *
 * 예) `{ coupang: {...}, smartstore: {...} }` 만 채우면 G마켓은 default 발행.
 * 빈 객체 `{}` 도 허용 (회귀: channelVariants 미설정 동등 의미).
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
 * 본 상수는 양 측 ChannelVariantPayload.pricing.feeRate 의 *권장 기본값* 만 제공.
 * 실 운영에서 카테고리/프로모션별 조정은 ChannelVariantPayload.pricing.feeRate 에 명시 (override).
 */
export const CHANNEL_FEE_RATES: Record<SalesChannelCode, number> = {
  coupang: 0.078,
  smartstore: 0.0585,
  gmarket: 0.07,
} as const;

/** feeRate 허용 범위 (Phase A1 SSoT — 0 ~ 20% 채널 수수료). pipeline/19 PRICING_FEE_RATE_OUT_OF_RANGE 대조. */
export const FEE_RATE_MIN = 0;
export const FEE_RATE_MAX = 0.2;

// ─── 소싱 메타 enum ──────────────────────────────────────────────────────────────

/** SourcePlatform 단계(4) 입력 — 도매 출처 플랫폼. */
export type SourcePlatformCode = 'DOMEGGOOK' | 'OWNERCLAN' | 'ONCH' | 'DIRECT' | 'OTHER';

/** 상품 종류 enum (마이그 075 + L14 확장 의제). */
export type ProductKindCode = 'APPAREL' | 'HARNESS' | 'LEASH' | 'ACCESSORY';

/** 외부 소싱 판단 신뢰도 (sourcingDecision.confidence). */
export type SourcingConfidence = 'LOW' | 'MEDIUM' | 'HIGH';

// ─── Inbound: Export Package (CIG OS → petshop POST /api/admin/import/product-drafts) ─

/** sizeChart row (펫 의류 4축 weakest-axis 대상). */
export interface ExportPackageSizeChartRow {
  label: string;
  neck?: number;
  chest?: number;
  back?: number;
  weightKgMin?: number;
  weightKgMax?: number;
}

/** Export Package item 1건 (계약 §2.3 items[] 요소). */
export interface ExportPackageItem {
  /** 외부 결정 ID (idempotency 보조) — CIG OS Decision/ExportJob 식별. */
  externalDecisionId: string;
  /** 원본 스냅샷 해시 (Duplicate 단계 보조). */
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
    /** petshop Category 매핑 경로. */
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
  /** 펫 의류(APPAREL/HARNESS) 필수 (SizeChart 단계 12 검증). */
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
   * R23 NEW-5 옵션 B: 채널별 발행 변형. petshop 이 받아 채널 어댑터 분기 발행 시 사용.
   *
   * 선택적 — 미설정 시 default 발행만 (회귀 0).
   * 일부 채널만 채우는 케이스도 정합 (예: `{ coupang: {...} }` → 쿠팡만 변형, 나머지 default).
   *
   * schemaVersion `'2026-05-22'` (deprecated) 에서는 forward-compatible — petshop 인지 못해도
   * Zod passthrough/strip 으로 무시. 정식 인지는 `'2026-06-15'` 이상.
   */
  channelVariants?: ChannelVariants;
}

/** Import Request 전체 body (계약 §2.3). */
export interface ImportRequest {
  /** 외부가 선언한 schemaVersion. SUPPORTED_SCHEMA_VERSIONS 에 포함되지 않으면 SCHEMA_VERSION_UNSUPPORTED. */
  schemaVersion: string;
  items: ExportPackageItem[];
}

/** Import Item 처리 결과 상태. */
export type ImportItemStatus = 'VALIDATED' | 'DRAFTED' | 'SKIPPED_DUPLICATE' | 'REJECTED';

/** Import Item 에러 (계약 §3 18+1=19단계 에러 코드 사전). */
export interface ImportItemError {
  stage: string;
  code: string;
  severity: 'BLOCKER' | 'WARNING' | 'INFO';
  message: string;
}

/** Import Request 집계 결과. */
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

// ─── 공통 응답 envelope (petshop 표준) ────────────────────────────────────────────

export interface MongPetEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}
