/**
 * CIG OS FE 타입 — BE Zod 스키마 / Prisma 모델과 정합 (server/src/routes/*.ts 기준).
 *
 * 추측 금지: 각 타입은 해당 라우트의 응답 형상에서 직접 도출.
 * petshop 공유 계약은 @shared/types/connector-contract 재사용.
 */
import type {
  ProductKindCode,
  SizeChart,
  SourcePlatformCode,
  SourcingConfidence,
} from '@shared/types/connector-contract';

// CR-fix MEGA-4 (frontend-review 2026-05-26, fe-lead) — petshop SSoT 1:1 mirror 재export.
//   FE 컴포넌트가 별도 별칭 타입 생성하지 않고 본 모듈만 import.
export type { SizeChart, SourcePlatformCode };

// ─── 공통 ────────────────────────────────────────────────────────────────────

/** sendPaginated 응답 (api.get 언래핑 후 data 형상). */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ─── 인증 (auth.ts) ───────────────────────────────────────────────────────────

export type UserRole = 'OWNER' | 'ADMIN' | 'OPERATOR' | 'VIEWER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  workspaceId: string;
}

/** POST /api/auth/login 응답. */
export interface LoginResult {
  token: string;
  user: AuthUser;
}

// ─── 소싱 (sourcing.ts) ─────────────────────────────────────────────────────────

export type SourcingRunStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface SourcingRun {
  id: string;
  workspaceId: string;
  status: SourcingRunStatus;
  searchIntent: { keyword?: string; categoryPath?: string[] } & Record<string, unknown>;
  businessConditions: {
    targetMarginRate?: number;
    minSupplyPrice?: number;
    maxSupplyPrice?: number;
  } & Record<string, unknown>;
  marketScope: Record<string, unknown>;
  totalCandidates: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** POST /api/sourcing-runs 요청 본문 (createRunSchema 정합). */
export interface CreateSourcingRunInput {
  workspaceId: string;
  /**
   * Z-19 fix (2026-05-26) — D-Z-CIG-020 결과 개수 (limit) 신규.
   *   default 50, max 200 (BE schema 정합).
   */
  searchIntent: {
    keyword?: string;
    categoryPath?: string[];
    limit?: number;
    /**
     * R41-C (송민호, 2026-05-27) — species 분기 (강아지/고양이/혼합).
     * - DOG (default): 도매꾹 강아지 카테고리 (13_04_04 사료 등) + "강아지" prefix.
     * - CAT: 고양이 카테고리 (13_04_10 사료 등) + "고양이" prefix.
     * - BOTH: ca 부재 + "반려" prefix (도매꾹 single category 제약).
     */
    species?: 'DOG' | 'CAT' | 'BOTH';
    /**
     * 소싱-시점 권리/판매 URL 사전 필터 4종 (사장 2026-05-31). createRunSchema.searchIntent 정합.
     * true 인 것만 전송(BE 미설정=false). 도매 API 미제공으로 description/copy 는 현재 0건.
     */
    requireImageRights?: boolean;
    requireDescriptionRights?: boolean;
    requireCopyRights?: boolean;
    requireSourceUrl?: boolean;
  };
  businessConditions: {
    targetMarginRate?: number;
    minSupplyPrice?: number;
    maxSupplyPrice?: number;
  };
  platforms?: Array<'DOMEGGOOK' | 'OWNERCLAN'>;
  /**
   * R37 Phase A (송민호 + 황지원, 2026-05-27) — F3 dedupe 옵션.
   *
   * - false (default): 시각 배지로 운영자 수동 결정 (F3 시각 배지)
   * - true: 신규 sourcing 시 이전 sourceProductId 매칭 후보 자동 제외 (workspace 전역)
   */
  dedupe?: boolean;
}

/**
 * R37 Phase B (김하은 + 황지원, 2026-05-27) — /sourcing FilterBar 16 차원 정합 (실 7 차원).
 *
 * /candidates CandidateFilter 패턴 정합 — URL query string ↔ state 동기.
 * BE listQuerySchema (sourcing.ts) 와 1:1 정합.
 */
export interface SourcingRunFilter {
  page?: number;
  limit?: number;
  // F1-1 키워드 (searchIntent.keyword JSONB ILIKE)
  keyword?: string;
  // F1-2 상태 (multi-select, comma-separated)
  status?: SourcingRunStatus[];
  // F1-3 도매 플랫폼 (multi-select)
  platforms?: Array<'DOMEGGOOK' | 'OWNERCLAN'>;
  // F1-4 카테고리 (단일, ProductKindCode 10 종)
  category?: string;
  // F1-5 후보 수 범위
  totalCandidatesMin?: number;
  totalCandidatesMax?: number;
  // F1-6 생성일 범위 (ISO 8601 datetime)
  dateFrom?: string;
  dateTo?: string;
  // F1-7 정렬 (6 옵션 — BE sortBy 정합)
  sortBy?:
    | 'createdAt_desc'
    | 'createdAt_asc'
    | 'totalCandidates_desc'
    | 'totalCandidates_asc'
    | 'keyword_asc'
    | 'category_asc';
}

/** GET /api/sourcing-runs/:id/summary 응답. */
export interface SourcingRunSummary {
  runId: string;
  status: SourcingRunStatus;
  candidateCount: number;
  avgScore: number;
  statusDistribution: Record<string, number>;
}

// ─── 후보 (candidates.ts) ────────────────────────────────────────────────────────

export type CandidateStatus =
  | 'NEW'
  | 'REVIEWING'
  | 'APPROVED'
  | 'HOLD'
  | 'REJECTED'
  | 'WATCHLIST'
  | 'EXPORTED';

/**
 * 이미지/카피 권리 상태 — 18 lock #4 (권리 불명확 SKU 광고 금지) 정합.
 *
 * - `CLEAR`   : 권리 확인됨 (도매처 약관·계약서 검증 완료) → 광고 게시 가능.
 * - `UNCLEAR` : 권리 불명확 (이미지 출처/사용범위 미확인) → SkuAdEligibility Gate 차단.
 * - `UNKNOWN` : 아예 미확인 (도매 API 메타 미제공) → 운영자 수동 검증 필요.
 *
 * BE 송민호 wholesale-adapter 타입 + SourcingCandidate.product JSONB 영속 키와 1:1.
 */
export type ImageRightsStatus = 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';

/**
 * 공급자 위치 — R12 P1-14 신규.
 * - KR: 한국 (위탁 셀러, 빠른 배송 1~3일)
 * - CN: 중국 (도매·해외 사입, 5~14일)
 * - OTHER: 그 외 (일본/베트남 등) — UI 는 OTHER 칩으로 표시
 *
 * BE 송민호 wholesale-adapter 가 supplier.location 으로 emit. 미제공(legacy) 시 undefined 가능.
 */
export type SupplierLocation = 'KR' | 'CN' | 'OTHER';

/**
 * 공급자 검증 메타 — R12 P1-14 신규.
 *
 * BE 송민호 R12-BE 와 1:1 — `SourcingCandidate.product.supplier` JSONB 영속.
 * 모든 필드 optional (BE 미롤아웃 동안 legacy 데이터 호환).
 */
export interface SupplierMeta {
  /** 공급자명 (도매매 셀러명 등). */
  name?: string;
  /** 위치 (한국/중국/그 외). 미제공 시 undefined. */
  location?: SupplierLocation;
  /** 예상 배송일 (영업일 기준). 위탁 1~3일, 사입 5~14일. */
  shippingDays?: number;
  /** MOQ (Minimum Order Quantity). 위탁=1, 사입=10+. */
  moq?: number;
  /** 공급자 검증 여부 — BE 가 약관·이력으로 판정. 광고 게이트의 보조 신호. */
  verified?: boolean;
  /** 평점 0~5 (소수 1자리). 도매처 누적 만족도 또는 자체 운영 평가. */
  rating?: number;
}

export interface CandidateProduct {
  title: string;
  categoryPath: string[];
  kind: ProductKindCode;
  /** @deprecated 송민호 BE 추가 후 `imageUrls` 우선. 레거시 product JSONB 호환 위해 보존. */
  images?: { mainImageUrl?: string; detailImageUrls?: string[] };
  /** 신규 — 메인+상세 이미지 평탄 배열 (BE 가 mainImageUrl + detailImageUrls 통합 emit). */
  imageUrls?: string[];
  /** 신규 — 메인 이미지 한 장(목록 썸네일용 — 신규 R10 Phase 2 FE 필드). 없으면 imageUrls[0] fallback. */
  mainImageUrl?: string;
  /** 신규 — 원본 도매 상세페이지 URL (도매매/오너클랜). 운영자가 실물 검증 시 외부 새 탭으로 진입. */
  sourceUrl?: string;
  /** 신규 — 이미지 권리 상태. 미제공(BE 미롤아웃·legacy) 시 'UNKNOWN' 으로 가정. */
  imageRightsStatus?: ImageRightsStatus;
  /**
   * 신규 R29 Phase 2 (이서현 fe-lead, 2026-05-24) — 상품 설명 본문 (markdown 형식).
   *
   * petshop `ExportPackageItem.product.descriptionMarkdown?` (`shared/types/connector-contract.ts:123`) 정합.
   * 도매 어댑터 description 매핑 (mock fixture 영속, 실 어댑터 TODO).
   * 미제공(legacy / BE 미롤아웃) 시 undefined — FE 가 placeholder 또는 미렌더.
   *
   * 자기합리화 회피: plain text 가 아닌 markdown — 도매처 description 의 HTML/markdown 혼재 표준 정합.
   * `react-markdown` + `rehype-sanitize` 가 XSS 보호 후 렌더 (Phase 2.4 candidate detail page 통합).
   *
   * 권리 status (`descriptionRightsStatus`) 와 별도 차원 — 본문 존재 ↔ 광고 사용 권리 분리.
   */
  description?: string;
  /**
   * 신규 R10 — 상세설명(카피) 권리 상태. 이미지 권리와 별도 차원.
   * 18 lock #4 의 광고 카피 생성 검증 — descriptionRightsStatus !== 'CLEAR' → SkuAdEligibility FAIL.
   * 미제공(legacy) 시 'UNKNOWN' 가정 — fail-safe.
   */
  descriptionRightsStatus?: ImageRightsStatus;
  /** 도매 플랫폼 출처 (DOMEGGOOK/OWNERCLAN). R10 신규 — 후보 목록 필터·테이블 분기. */
  platform?: 'DOMEGGOOK' | 'OWNERCLAN';
  options?: Array<{ color?: string; size?: string; supplyPrice?: number; stock?: number }>;
  /**
   * 공급자 검증 메타 — R12 P1-14 신규 (김하은).
   * 후보 상세 SupplierMetaPanel + 후보 목록 FilterBar 영역 7~8 의 데이터 소스.
   */
  supplier?: SupplierMeta;
  /**
   * R14-4 NEW-2 — 그룹 내 나머지 공급자 (primary 제외).
   *
   * BE multi-supplier 검색이 동일/유사 상품을 여러 도매에서 발견하면 최저가가 primary,
   * 나머지가 본 배열로 candidate.product JSONB 에 영속. UI 의 "다른 도매처 N건 더보기"
   * 모달이 본 배열을 표시. 빈 배열 가능 (그룹 1개일 때).
   */
  alternativeSuppliers?: AlternativeSupplier[];
  /**
   * R14-4 NEW-2 — 그룹 내 가격 통계 (primary + alternatives 모두 포함).
   *
   * 운영자가 "이 상품의 시장 가격 분포" 한눈에 인지 — 최저가 채택 의사결정 보조.
   * 단일 공급자 그룹이면 min=max=avg=median 모두 동일.
   */
  priceStats?: PriceStats;
  /** R14-4 NEW-2 — 최저가 공급자 플랫폼 (편의 표면, = primary.platform). */
  cheapestPlatform?: 'DOMEGGOOK' | 'OWNERCLAN' | 'DIRECT' | string;
  /**
   * 사이즈표 (R30 Stage 4-2 자동 매핑 또는 Stage 4-4 PATCH 수동 오버라이드 영속분).
   *
   * CR-fix MEGA-4 (frontend-review 2026-05-26, fe-lead) — candidates/[id]/page.tsx 의
   * 인라인 타입 단언 (`(product as { sizeChart?: ... })`) 을 정식 필드로 흡수하여 strict 가드 복원.
   * petshop ExportPackageItem.sizeChart 형상 1:1 mirror (SizeChart SSoT) — BE drift 시 컴파일러 감지.
   *
   * `null` = 운영자가 PATCH /size-chart 로 명시 제거 (BE candidates.ts:1129 정합).
   * `undefined` = legacy 또는 SupplierSizeMapping 매칭 0건 — SizeChartEditor amber 안내 표시.
   */
  sizeChart?: SizeChart | null;
}

/**
 * R14-4 NEW-2 — 대체 공급자 정보 (BE `AlternativeSupplier` 와 1:1).
 *
 * candidate.product.alternativeSuppliers 배열의 원소.
 * matchSimilarity 는 title(Levenshtein 정규화) / sku(1.0) / image_similarity(cosine) 등 매칭 방식에 따라.
 */
export interface AlternativeSupplier {
  platform: 'DOMEGGOOK' | 'OWNERCLAN' | 'DIRECT' | string;
  sourceProductId: string;
  sourceSkuCode: string;
  sourceUrl: string;
  supplyPrice: number;
  shippingFee: number;
  shippingDays?: { min: number; max: number };
  supplierRating?: number;
  /** 매칭 시 산출된 유사도 (0~1). sku 모드는 1.0 고정. */
  matchSimilarity: number;
}

/** R14-4 NEW-2 — 가격 통계 (그룹 내 모든 공급자 가격 분포). */
export interface PriceStats {
  min: number;
  max: number;
  avg: number;
  median: number;
}

/**
 * R14-4 NEW-6 — 시장 진입 전략 라벨 (BE `EntryStrategy` 와 1:1).
 *
 * saturationScore 임계 매핑 (사용자 명세):
 *   - NEW         : 0~30  (신상, ROAS +30% 가설)
 *   - NICHE       : 30~50 (틈새, 추천 진입)
 *   - COMPETITIVE : 50~75 (경쟁, 차별화 콘텐츠 필요)
 *   - AVOID       : 75~100 (포화, 진입 회피 + confidence LOW 강제)
 */
export type EntryStrategy = 'NEW' | 'NICHE' | 'COMPETITIVE' | 'AVOID';

export interface CandidatePricing {
  supplyPrice: number;
  shippingFee: number;
  recommendedSalePrice: number;
  targetMarginRate: number;
}

export interface CandidateCompliance {
  kcNumber?: string | null;
  material?: string;
  manufacturer?: string;
  countryOfOrigin?: string;
}

/**
 * OpportunityScore.breakdown 의 R14-4 NEW-6 saturation 키 (옵셔널).
 *
 * BE `computeOpportunityScore` 가 saturation 관련 메타를 breakdown 에 묶어 영속.
 * 미제공 시 (어댑터 미주입 등) 모든 키 undefined — UI 가 부재 시 게이지 비활성.
 */
export interface OpportunityBreakdownSaturation {
  /** 0~100, 0=신상, 100=완전 포화. */
  saturationScore?: number;
  /** 4 라벨 (NEW/NICHE/COMPETITIVE/AVOID). */
  strategy?: EntryStrategy;
  /** Herfindahl-Hirschman Index (0~10000). */
  hhi?: number;
  /** 동일 키워드 상위 셀러 수. */
  competitorCount?: number;
  /** 최근 6개월 신규 진입 셀러 수. */
  newEntrantsLast6m?: number;
  /** 가격대 표준편차 (KRW). */
  priceStdDev?: number;
}

export interface OpportunityScore {
  id: string;
  candidateId: string;
  score: number;
  confidence: SourcingConfidence | string;
  marginRate: number;
  /**
   * 점수 산출 breakdown — BE 자유 JSONB.
   *
   * R14-4 NEW-6 키 명시 (그 외 키는 BE 자율):
   *   - saturationScore / strategy / hhi / competitorCount / newEntrantsLast6m / priceStdDev
   */
  breakdown: Record<string, unknown> & OpportunityBreakdownSaturation;
}

export interface RiskSignal {
  id: string;
  candidateId: string;
  type: string;
  severity: string;
  message: string;
}

/**
 * 시장 상품 매칭 — Prisma `MarketProductMatch` 모델 1:1.
 *
 * BE 가 후보 단위로 emit (R11-4 P1-7 김태훈 CompetitionAdapter mock 결과).
 * 0~5건 가능 — 빈 배열도 자연 (어댑터 미주입 / 신규 카테고리).
 *
 * R17-3 (이서현, 2026-05-24): CompetitionPriceChart 시각화의 데이터 소스.
 *   - marketName : 시장 이름 ("네이버 쇼핑" / "쿠팡" 등) — 카드 라벨 + 정렬 보조
 *   - matchUrl   : 외부 상세 페이지 — 운영자가 실물 검증 시 새 탭 진입
 *   - price      : 시장 판매가 (KRW 정수) — 5 bin 히스토그램 + min/median/avg/max 계산
 *   - similarity : 유사도 0~1 — 카드 정렬 키 (DESC) + 백분율 표시
 *   - imageUrl   : 썸네일 (선택) — 외부 호스트 onError fallback (next/image 화이트리스트 회피)
 *
 * R11-4 mock 어댑터(`server/src/lib/competition/mock.ts`) 가 어떤 mock fixture run 에서도
 * 결정적으로 3~5건을 반환하나, 현 BE 라우트는 어댑터를 호출해 영속하는 단계는 별 PR.
 * FE 는 빈 배열을 안전하게 처리 (CompetitionPriceChart placeholder).
 */
export interface MarketProductMatch {
  id: string;
  candidateId: string;
  /** 시장 이름 ("네이버 쇼핑" / "쿠팡" / "11번가" 등) — BE Prisma `marketName` 컬럼. */
  marketName: string;
  /** 시장 상품 상세 URL — 외부 새 탭 진입. BE Prisma `matchUrl` (nullable). */
  matchUrl?: string | null;
  /** 시장 판매가 (KRW 정수). BE Prisma `price` 컬럼. */
  price: number;
  /** 유사도 0~1 (1=동일 상품). BE Prisma `similarity` 컬럼 default 0. */
  similarity: number;
  /** 메인 이미지 URL (선택) — FE 썸네일. mock 어댑터는 항상 채움. */
  imageUrl?: string;
  /** 매칭된 시장 상품 제목 (선택) — UI 보조 라벨. */
  matchedTitle?: string;
  /** 어댑터 소스 식별자 (선택) — 'naver-shopping' / 'mock' 등. UI 미표시. */
  source?: string;
}

/**
 * 트렌드 신호 — R12 P1-8 시즌성 표시 + R17-3 P2-9 키워드 검색량 그래프 확장.
 *
 * BE 측 두 가지 데이터 형식 호환:
 *   - Prisma `TrendSignal` 모델: id/candidateId/keyword/score/source (영속 행).
 *   - R11-4 TrendAdapter 어댑터 결과 `TrendResult` 추가 메타 (영속 안 됨, response enrich):
 *     monthlyVolume / monthly / momentum / seasonalityScore / peakMonths / nextPeakMonth
 *
 * 모든 확장 필드 optional — BE 미롤아웃 동안 SeasonalityIndicator/KeywordVolumeChart 가
 * placeholder ("트렌드 데이터 미수집"). 자기합리화 0: BE adapter 결과를 영속 안하는 단계의
 * 보수적 처리.
 */
export interface TrendSignal {
  id: string;
  candidateId: string;
  keyword?: string;
  score?: number;
  /**
   * 1월~12월 검색량 배열 (12 원소). FE 친화 (`SeasonalityIndicator` 가 사용).
   * BE 가 number[] 그대로 emit 하지 않는다면 `monthly` 에서 자동 변환.
   */
  monthlyVolume?: number[];
  /**
   * R17-3 신규 — BE TrendAdapter `TrendResult.monthly` 원형 보존 형식.
   * 각 원소: `{ month: 'YYYY-MM', volume: number }` (지난 12개월, 시간순).
   * KeywordVolumeChart 가 이 형식을 우선 사용 (실 월 라벨 정확성).
   */
  monthly?: Array<{ month: string; volume: number }>;
  /**
   * R17-3 신규 — 모멘텀 점수 0~1. 최근 4주 평균 / 직전 4주 평균 비율 기반.
   * 0.6+ → 상승(rising) / 0.4~0.6 → 보합(stable) / 미만 → 하락(falling).
   */
  momentum?: number;
  /**
   * R17-3 신규 — 시즌성 점수 0~1 (BE `TrendResult.seasonality` 와 동일 의미).
   * 게이지 표시: 0~0.3 평탄 / 0.3~0.7 약 / 0.7~1 강.
   * 기존 `seasonality` (문자열 라벨) 과 분리 — 수치 vs 카테고리.
   */
  seasonalityScore?: number;
  /** 시즌성 피크 월 (1~12 정수). */
  peakMonths?: number[];
  /**
   * 다음 도래 피크.
   * - R12 P1-8 호환: number (1~12 월).
   * - R17-3 신규 (BE `TrendResult.nextPeakMonth`): 'YYYY-MM-DD' ISO date string.
   * 두 형식 모두 KeywordVolumeChart 에서 안전하게 파싱 (typeof 분기).
   */
  nextPeakMonth?: number | string;
  /** 시즌성 카테고리 분류 — 'WINTER'(겨울), 'SUMMER'(여름), 'YEAR_ROUND'(연중) 등 BE 자율. */
  seasonality?: string;
}

export type DecisionType = 'APPROVE' | 'HOLD' | 'REJECT' | 'WATCHLIST';

export interface Decision {
  id: string;
  candidateId: string;
  userId: string;
  type: DecisionType;
  reason: string | null;
  decidedAt: string;
}

/** 목록 항목 (include: { score }). */
export interface SourcingCandidate {
  id: string;
  runId: string;
  snapshotId: string;
  status: CandidateStatus;
  product: CandidateProduct;
  pricing: CandidatePricing;
  compliance: CandidateCompliance | null;
  score: OpportunityScore | null;
  createdAt: string;
  updatedAt: string;
  /**
   * R38-C (송민호 + 김하은 + 황지원, 2026-05-27) — F3 dedup 시각 배지 metadata.
   *
   * BE candidates list 응답에서만 영속 (단건/상세 응답에는 X).
   * 값: 같은 workspace 의 다른 sourcingRun 에 같은 sourceProductId 가 있는 candidate 카운트.
   *   - 0 (또는 undefined): 신규 등장
   *   - >0: 이전 sourcing N회 등장 — 시각 배지 표시
   */
  prevSourcingCount?: number;
}

/** 상세 (include: score/risks/marketMatches/trends/decision/watchlistItem). */
export interface SourcingCandidateDetail extends SourcingCandidate {
  risks: RiskSignal[];
  marketMatches: MarketProductMatch[];
  trends: TrendSignal[];
  decision: Decision | null;
  watchlistItem: { id: string; candidateId: string; note: string | null } | null;
}

/**
 * 후보 목록 정렬 키 — BE listQuerySchema 의 sortBy 와 1:1.
 * - createdAt : 기본(최신순)
 * - score     : OpportunityScore.score
 * - supplyPrice / marginRate / status : pricing/score 또는 status 컬럼
 */
export type CandidateSortBy = 'createdAt' | 'score' | 'supplyPrice' | 'marginRate' | 'status';
export type SortDir = 'asc' | 'desc';

/**
 * 후보 목록 필터 — R10 Phase 2 FE 16 필드 확장 (사용자 명시 "다축 필터링" + "상세설명 권리 필터").
 *
 * BE 송민호의 listQuerySchema 와 1:1 매핑 (Phase 2-BE 동시 진행). 모든 필드 optional —
 * 빈 값은 buildListQuery 에서 URLSearchParams 송신 0 (BE default 적용).
 *
 * 16 필드 그룹:
 *   1. 식별/페이지: runId / page / limit
 *   2. 검색: keyword (debounce 300ms 클라이언트 처리)
 *   3. 상태: status (CandidateStatus 8값)
 *   4. 권리: imageRightsStatus / descriptionRightsStatus (각각 CLEAR/UNCLEAR/UNKNOWN)
 *   5. 플랫폼: platform (DOMEGGOOK/OWNERCLAN)
 *   6. 가격 범위: minSupplyPrice / maxSupplyPrice
 *   7. 수치 임계: minMarginRate (0~1) / minScore (0~100)
 *   8. 카테고리: categoryPath (다중, BE 측에서 OR 매치)
 *   9. 부울 플래그: hasImages / hasKc
 *   10. 정렬: sortBy / sortDir
 */
export interface CandidateFilter {
  // 식별/페이지
  runId?: string;
  page?: number;
  limit?: number;
  // 검색
  keyword?: string;
  // 상태
  status?: CandidateStatus;
  // 권리 메타 (18 lock #4 표면)
  imageRightsStatus?: ImageRightsStatus;
  descriptionRightsStatus?: ImageRightsStatus;
  // 카피(광고 문구) 사용권 — 사장 ③ (2026-05-31). image/desc 와 별도 차원.
  copyRightsStatus?: ImageRightsStatus;
  // 플랫폼
  platform?: 'DOMEGGOOK' | 'OWNERCLAN';
  // 가격 범위 (원)
  minSupplyPrice?: number;
  maxSupplyPrice?: number;
  // 수치 임계
  minMarginRate?: number;
  minScore?: number;
  // 카테고리 (다중 선택)
  categoryPath?: string[];
  // 부울 플래그
  hasImages?: boolean;
  hasKc?: boolean;
  // 실제 판매/소스 URL(도매처 상세페이지) 보유 — 사장 ④ (2026-05-31)
  hasSourceUrl?: boolean;
  // 정렬
  sortBy?: CandidateSortBy;
  sortDir?: SortDir;
  // ─── R12 P1-14 — 공급자 메타 필터 (R14-1 BE 키 표준 통일) ─────────────
  // R14-1 (오승현, 2026-05-24): BE listQuerySchema 키를 SSoT 로 채택 — URL-KEY-CONSISTENCY-BE-FE 해소.
  //   변경: verifiedOnly → supplierVerified, minRating → minSupplierRating, minShippingDays 신규 추가.
  /** 공급자 위치 (KR/CN/OTHER). 미설정=전체. BE 키 동일. */
  supplierLocation?: SupplierLocation;
  /** 최소 배송일 (영업일). R14-1 신규 — BE minShippingDays 정합. */
  minShippingDays?: number;
  /** 최대 배송일 (영업일). 위탁/사입 분기 보조. BE 키 동일. */
  maxShippingDays?: number;
  /** MOQ 토글 — 위탁(=1) 만, 사입(>=10) 만, 둘 다는 미설정. FE 추상화 — BE 의 minMoq/maxMoq 로 매핑. */
  moqMode?: 'CONSIGNMENT' | 'BULK';
  /** 검증 셀러만 (true 시 supplierVerified=true 송신). R14-1 BE 키 supplierVerified. */
  supplierVerified?: boolean;
  /** 최소 평점 (0~5). 0 이면 미설정. R14-1 BE 키 minSupplierRating. */
  minSupplierRating?: number;
  // ─── R12 P1-10 — 데이터 완성도 칩 (송민호 R12-BE 정합) ─────────────────
  /** 경쟁 상품 매칭(MarketProductMatch) 있는 후보만. */
  hasMarketMatches?: boolean;
  /** 트렌드 신호(TrendSignal) 있는 후보만. */
  hasTrendSignals?: boolean;
  /** 옵션(options) 있는 후보만. */
  hasOptions?: boolean;
  // ─── R17-1 — 태그 필터 (R17-2 송민호 BE 병렬) ─────────────────────────
  /**
   * 태그 다중 (BE 가 OR 또는 AND 정책 결정 — R17-2 BE 도래 후 확정).
   * 운영자가 "핸드픽" 또는 "고마진" 태그 부여한 후보만 격리 검수.
   * BE 미도래 시 URL 송신 0 (응답 영향 0).
   */
  tags?: string[];
}

// ─── R12 P1-9 — 권리 검수 큐 (rights-review.ts, 송민호 R12-BE 병렬) ──────────────

/**
 * 권리 검수 큐 행 — UNCLEAR/UNKNOWN 후보 + 운영자 검수 메타.
 *
 * BE `GET /admin/rights-review?status=UNCLEAR&page=1&limit=20` 응답 items 형상.
 * SourcingCandidate 의 부분집합 + 검수 헬퍼 필드.
 */
export interface RightsReviewItem {
  id: string;
  candidateId: string;
  product: CandidateProduct;
  imageRightsStatus: ImageRightsStatus;
  descriptionRightsStatus: ImageRightsStatus;
  /** 어느 권리(image/description/둘 다)가 UNCLEAR/UNKNOWN 인지. */
  unclearTarget: 'image' | 'description' | 'both';
  /** 생성일(검수 큐 진입 시점). */
  enqueuedAt: string;
}

/** 권리 검수 큐 필터. */
export interface RightsReviewListQuery {
  /** UNCLEAR / UNKNOWN / undefined(둘 다) — BE 가 status 미지정 시 둘 다 반환. */
  status?: 'UNCLEAR' | 'UNKNOWN';
  page?: number;
  limit?: number;
}

/** 단건/일괄 권리 클리어 입력. */
export interface RightsApproveInput {
  /** 검수 사유 (필수, BE 가드 — 빈 문자열 차단). */
  reason: string;
  /** 어느 권리를 CLEAR 로 승격할지. */
  target: 'image' | 'description' | 'both';
}

/** 일괄 승격 입력. */
export interface RightsBatchApproveInput extends RightsApproveInput {
  candidateIds: string[];
}

// ─── Connector / Export (connector.ts) ───────────────────────────────────────────

export type ExportJobStatus =
  | 'CREATED'
  | 'DRY_RUN_OK'
  | 'DRY_RUN_FAILED'
  | 'DRAFT_CREATED'
  | 'PARTIAL'
  | 'FAILED';

export interface ExportJob {
  id: string;
  candidateId: string;
  channel: string;
  status: ExportJobStatus | string;
  mongpetJobId: string | null;
  mongpetDraftId: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * D-Z-CIG-048 fix (2026-05-26, Z-9 HIGH) — Connector 실패 row drill-down 표시 영역.
   *   BE prisma.exportJob.findMany 가 모든 field 반환 — exportPackage 는 JSONB.
   *   FE drill-down panel 이 JSON.stringify 로 직접 표시 (loose `unknown` — 형상 추정 없음).
   */
  exportPackage?: unknown;
}

// ─── Creative (creative.ts / creative-posts.ts) ──────────────────────────────────

export type CreativeAssetType =
  | 'CAROUSEL'
  | 'FEED_AD'
  | 'FITTING_CARD'
  | 'THREADS'
  | 'BLOG'
  | 'MOTION_REEL';

/** generate URL 세그먼트 (ASSET_TYPE_MAP 키). */
export type CreativeAssetTypeKey =
  | 'carousel'
  | 'feed-ad'
  | 'fitting-card'
  | 'threads'
  | 'blog'
  | 'motion-reel';

export type CreativeAssetStatus =
  | 'DRAFT'
  | 'GENERATED'
  | 'QA_PASSED'
  | 'QA_FAILED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'EXPORTED';

export type GuardStatus = 'PASS' | 'WARN' | 'FAIL';

export interface CreativeBrief {
  id: string;
  workspaceId: string;
  title: string;
  spec: Record<string, unknown>;
  mongpetProductId: string | null;
  brandGuideId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBriefInput {
  workspaceId: string;
  title: string;
  spec?: Record<string, unknown>;
  mongpetProductId?: string;
  brandGuideId?: string;
}

export interface CreativeComplianceCheck {
  id: string;
  assetId: string;
  guardType: string;
  status: GuardStatus;
  details: Array<{ code: string; message: string }>;
}

export interface CreativeAsset {
  id: string;
  briefId: string;
  type: CreativeAssetType;
  status: CreativeAssetStatus;
  content: Record<string, unknown>;
  aiDisclosed: boolean;
  createdAt: string;
  updatedAt: string;
  complianceChecks?: CreativeComplianceCheck[];
  adEligibility?: unknown;
}

/** POST /api/creative/generate/:type 응답. */
export interface GenerateResult {
  job: { id: string; briefId: string; assetType: CreativeAssetType; status: string };
  asset: CreativeAsset;
}

/** POST /api/creative/assets/:id/qa 응답. */
export interface QaResult {
  overall: GuardStatus;
  checks: Array<{
    guardType: string;
    status: GuardStatus;
    details: Array<{ code: string; message: string }>;
  }>;
  asset: CreativeAsset;
}

export type ApprovalDecision = 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED';

export interface ApprovalInput {
  note?: string;
  isOverride?: boolean;
}

// ─── Posts / Metrics (creative-posts.ts) ─────────────────────────────────────────

export type CreativePostStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'EXPORTED'
  | 'FAILED';

export interface CreativePost {
  id: string;
  assetId: string;
  channelId: string | null;
  status: CreativePostStatus | string;
  utm: Record<string, unknown>;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MetricOverviewItem {
  metricType: string;
  totalValue: number;
  count: number;
}

/** GET /api/creative/metrics/overview 응답. */
export interface CreativeMetricsOverview {
  metrics: MetricOverviewItem[];
}

// ─── Performance (performance.ts) ───────────────────────────────────────────────

/** GET /api/performance/overview 응답. */
export interface PerformanceOverview {
  contentMetrics: MetricOverviewItem[];
  lastPetshopSync: { at: string; data: unknown } | null;
}

/** POST /api/performance/sync 응답 (analyzeFeedback + petshop MetricsOverview). */
export interface PerformanceSyncResult {
  metrics: Record<string, unknown>;
  feedback: { signals: string[] };
}

export interface PerformanceSyncInput {
  from: string;
  to: string;
}

// ─── 감사 로그 (audit-logs.ts) ────────────────────────────────────────────────

/**
 * GET /api/admin/audit-logs 응답 행 — Prisma `AuditLog` 모델 1:1.
 *
 * - `action`           : VARCHAR(100). 예: PERFORMANCE_SYNC, CANDIDATE_APPROVED 등 (BE 자율 정의).
 * - `targetType` / `targetId` : 대상 자원 (e.g. "candidate" / uuid). targetId 는 null 가능.
 * - `actorUserId`      : 행위자 user id (null 가능 — 시스템 액션 등).
 * - `metadata`         : 자유 JSONB — PERFORMANCE_SYNC 의 매출/반품 등 민감 운영 지표 포함.
 *
 * 보안: 본 응답은 BE 가 APPROVER_ROLES(OWNER/ADMIN) 만 허용 — FE 도 동일 등급으로 노출 제한.
 */
export interface AuditLogRow {
  id: string;
  workspaceId: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

/** GET /api/admin/audit-logs 쿼리 — BE `listQuerySchema` 와 1:1. since/until 은 YYYY-MM-DD. */
export interface AuditLogListQuery {
  page?: number;
  limit?: number;
  /** action 정확 일치. 예: PERFORMANCE_SYNC. */
  type?: string;
  /** actorUserId 정확 일치 (UUID). */
  userId?: string;
  /** YYYY-MM-DD (포함). */
  since?: string;
  /** YYYY-MM-DD (포함 — BE 가 다음날 00:00Z 미만으로 변환). */
  until?: string;
}

// ─── R13/R14 NEW-3 — Ads Spy (ads-spy.ts) ──────────────────────────────────────

/**
 * Ads Spy 외부 광고 채널 — Prisma `AdSource` enum 정합.
 *
 * BE 가 5개 채널 mock 광고를 자체 spy 큐로 영속. 운영자가 카드 그리드에서 영감을 얻고
 * Creative Brief / Candidate / Asset 으로 `AdInspiration` 매핑.
 */
export type AdChannel = 'FACEBOOK' | 'INSTAGRAM' | 'THREADS' | 'TIKTOK' | 'PINTEREST';

/**
 * AdInspiration 매핑 대상 타입 — application 무결성 (FK 없음).
 *
 * - candidate       : SourcingCandidate 와 매핑 (광고 → 후보 영감)
 * - creative_brief  : CreativeBrief 와 매핑 (광고 → 브리프 영감)
 * - creative_asset  : CreativeAsset 과 매핑 (광고 → 자산 영감)
 */
export type AdInspirationTargetType = 'candidate' | 'creative_brief' | 'creative_asset';

/**
 * ExternalAdSnapshot.metrics JSONB — BE `ExternalAd.metrics` 정합.
 *
 * R14 BE Mock 어댑터는 5개 모두 emit (activeDays / isNewEntry / velocityScore 는 반드시).
 */
export interface ExternalAdMetrics {
  impressionsEstimate?: number;
  engagementRate?: number;
  activeDays: number;
  isNewEntry: boolean;
  velocityScore: number;
}

/** ExternalAdSnapshot.payload JSONB — BE `ExternalAd.payload` 정합 (광고 카드 본문). */
export interface ExternalAdPayload {
  copy: string;
  imageUrl: string;
  videoUrl?: string | null;
  ctaText: string;
  landingUrl: string;
}

/**
 * GET /api/admin/ads-spy 응답 items — Prisma `ExternalAdSnapshot` 모델 1:1.
 *
 * AI Success Score = velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10 (총 100).
 * `aiScore` null 인 경우 BE sync 가 한 번도 호출되지 않은 legacy 시드 — UI '—' 표시.
 */
export interface ExternalAdSnapshot {
  id: string;
  workspaceId: string;
  source: AdChannel;
  externalAdId: string;
  advertiserName: string;
  payload: ExternalAdPayload;
  metrics: ExternalAdMetrics;
  aiScore: number | null;
  categoryPath: string[];
  isActive: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Ads Spy 큐 목록 쿼리 — BE `listQuerySchema` 와 1:1.
 *
 * - source        : 채널 단일 선택 (FB/IG/THREADS/TT/PT)
 * - keyword       : advertiserName contains (insensitive)
 * - category      : categoryPath 배열에 has (PG text[])
 * - newOnly       : metrics.isNewEntry === true (last 7 days)
 * - minDaysActive : metrics.activeDays 하한
 */
export interface AdsSpyListQuery {
  page?: number;
  limit?: number;
  source?: AdChannel;
  keyword?: string;
  category?: string;
  newOnly?: boolean;
  minDaysActive?: number;
  /**
   * **R24-1** — Engagement Velocity 정렬 (BE sortBy=velocity 통합 의제, 김하은 송민호 협의).
   *
   * 현 BE 는 sortBy 미지원 — FE 가 송신해도 무시되며 (isActive DESC, firstSeenAt DESC) 기본 정렬 유지.
   * BE 가 향후 R24+ 에서 `sortBy=velocity` 지원 시 자동 반영 (FE 코드 변경 0).
   * FE 측 클라이언트 정렬은 별도 state(sortBy) 로 처리 — 현재 페이지 내 정렬만 적용.
   */
  sortBy?: 'default' | 'velocity_desc' | 'velocity_asc' | 'ai_score_desc';
}

/**
 * POST /api/admin/ads-spy/sync 입력 — BE `syncBody` 와 1:1.
 *
 * 모두 optional — 가장 광범위 sync default. limit 미설정 시 어댑터별 default(50).
 */
export interface AdsSpySyncInput {
  source?: AdChannel;
  category?: string;
  keyword?: string;
  newOnly?: boolean;
  minDaysActive?: number;
  limit?: number;
}

/** POST /api/admin/ads-spy/sync 응답 — synced 개수 + 갱신 결과 요약. */
export interface AdsSpySyncResult {
  synced: number;
  items: Array<{ id: string; source: AdChannel; externalAdId: string; aiScore: number }>;
}

/**
 * POST /api/admin/ads-spy/:id/inspire 입력 — BE `inspireBody` 와 1:1.
 *
 * `reason` 운영자 메모 또는 AI 추론 근거. `similarity` 미설정 시 BE default 1.0 (수동).
 */
export interface AdInspireInput {
  targetType: AdInspirationTargetType;
  targetId: string;
  reason?: string;
  similarity?: number;
}

/** AdInspiration 응답 — Prisma 모델. */
export interface AdInspiration {
  id: string;
  adSnapshotId: string;
  targetType: AdInspirationTargetType;
  targetId: string;
  similarity: number;
  reason: string | null;
  createdAt: string;
}

// ─── R23-3 NEW-9 — AI Creative Finder (creative-finder.ts, 송민호) ──────────────

/**
 * 매칭된 광고 한 건 — BE `MatchedAd` (server/src/lib/creative-finder/types.ts) 와 1:1.
 *
 * similarity: 후보 ↔ 광고 유사도 0~1 (펫 의류 카테고리 매칭 + velocityScore 기반).
 * aiScore: 0~100 AI Success Score (BE `calculateAiScore` 가중 합 산식).
 */
export interface CreativeFinderMatchedAd {
  adSnapshotId: string;
  source: AdChannel;
  advertiserName: string | null;
  copy: string;
  imageUrl: string;
  aiScore: number;
  similarity: number;
}

/** POST /api/admin/creative-finder/recommend 입력 — BE `recommendBodySchema` 와 1:1. */
export interface CreativeFinderRecommendInput {
  candidateId: string;
  /** 채널 필터 — 미지정 시 전 채널 후보. */
  channels?: AdChannel[];
}

/**
 * POST /api/admin/creative-finder/recommend 응답 — BE `CreativeFinderResult` 와 1:1.
 *
 * matchedAds: 매칭된 광고 N건 (similarity DESC, Top-5).
 * suggestedCopy: AI 추천 카피 시안 (한국어, 1-2 문장).
 * suggestedHashtags: 추천 해시태그 5-8개.
 * rationale: 추천 근거 (왜 이 광고들이 매칭됐는지 설명).
 */
export interface CreativeFinderRecommendResult {
  matchedAds: CreativeFinderMatchedAd[];
  suggestedCopy: string;
  suggestedHashtags: string[];
  rationale: string;
}

// ─── R23-3 NEW-10/NEW-11 — Ads Spy 확장 (ads-spy.ts, 송민호) ────────────────────

/**
 * GET /api/admin/ads-spy/new-entries 쿼리 — BE `newEntriesQuerySchema` 와 1:1.
 *
 * - days        : 최근 N일 (default 7, max 30)
 * - minAiScore  : aiScore >= 임계 (영감 가치 있는 광고만, optional)
 * - source      : 채널 단일 필터 (optional)
 * - limit       : 결과 상한 (default 20, max 100)
 */
export interface AdsSpyNewEntriesQuery {
  days?: number;
  minAiScore?: number;
  source?: AdChannel;
  limit?: number;
}

/** GET /api/admin/ads-spy/new-entries 응답 — `firstSeenAt DESC` 정렬 큐. */
export interface AdsSpyNewEntriesResult {
  items: ExternalAdSnapshot[];
  count: number;
  days: number;
  cutoff: string;
}

/**
 * GET /api/admin/ads-spy/:id/engagement-history 응답 단일 행 — Prisma `AdEngagementHistory` 와 1:1.
 *
 * - date            : UTC date (시각 정보 없음, 동일 광고 + 동일 날짜 unique)
 * - impressions     : 추정 노출 수 (nullable)
 * - engagementRate  : 0~1 (likes+comments+shares / impressions, nullable)
 * - velocityScore   : 0~1 (Niche Scraper `engagement velocity` 정합, nullable)
 * - collectedAt     : 실제 cron 수집 시각 (감사용)
 */
export interface AdEngagementHistoryRow {
  id: string;
  adSnapshotId: string;
  date: string;
  impressions: number | null;
  engagementRate: number | null;
  velocityScore: number | null;
  collectedAt: string;
}

/** GET /api/admin/ads-spy/:id/engagement-history 응답 envelope. */
export interface AdEngagementHistoryResult {
  adSnapshotId: string;
  days: number;
  items: AdEngagementHistoryRow[];
  count: number;
}

// ─── R13/R14 NEW-7 — Magic Search (image-search.ts) ────────────────────────────

/**
 * 이미지 검색 대상 타입 — Prisma `ImageEmbedding.targetType` 정합.
 *
 * - candidate    : SourcingCandidate 의 이미지 (도매상품 cross-platform 매칭)
 * - external_ad  : ExternalAdSnapshot 의 이미지 (광고 spy 이미지 매칭)
 * - market_match : MarketProductMatch 의 이미지 (네이버/쿠팡 등 경쟁 상품 매칭)
 */
export type ImageSearchTargetType = 'candidate' | 'external_ad' | 'market_match';

/**
 * 이미지 검색 범위 — BE `searchBodySchema.scope` 와 1:1.
 *
 * 'all' (default) 시 전체. 단일 scope 도래 시 BE 가 DB 단에서 targetType 필터.
 */
export type ImageSearchScope = 'all' | 'candidates' | 'ads' | 'market_matches';

/**
 * POST /api/admin/image-search 입력 — BE `searchBodySchema` 와 1:1.
 *
 * `imageUrl` XOR `candidateId` 중 하나 필수 — 둘 다 null 또는 둘 다 set 이면 400.
 */
export interface ImageSearchInput {
  imageUrl?: string;
  candidateId?: string;
  topK?: number;
  threshold?: number;
  scope?: ImageSearchScope;
}

/**
 * 이미지 검색 결과 단일 행 — BE `SearchResult` 와 1:1.
 *
 * `similarity` ∈ [0, 1] (1=동일). UI 는 소수 3자리 표시 + 백분율 게이지.
 */
export interface ImageSearchResultRow {
  targetType: ImageSearchTargetType;
  targetId: string;
  imageUrl: string;
  similarity: number;
  metadata?: Record<string, unknown>;
}

/** POST /api/admin/image-search 응답 — 결과 배열 + 시드 이미지 + count. */
export interface ImageSearchResponse {
  results: ImageSearchResultRow[];
  seedImageUrl: string;
  count: number;
}

/** POST /api/admin/image-search/index-candidate/:id 응답. */
export interface ImageIndexCandidateResult {
  indexed: number;
  candidateId: string;
}

// ─── R14 NEW-1 — Custom Sourcing Request (sourcing-requests.ts) ──────────────────

/**
 * Custom Sourcing Request — shared/types/sourcing-request 의 SSoT 재export.
 *
 * 본 모듈은 FE 측 사용 편의를 위한 facade — 실제 정의는 shared/types/sourcing-request.ts.
 * BE/FE 양쪽이 동일 타입을 사용하여 drift 차단.
 */
export type {
  SourcingRequest,
  SourcingRequestStatus,
  SourcingRequestAttachment,
  SourcingRequestQuote,
  CreateSourcingRequestPayload,
  UpdateSourcingRequestPayload,
  AddQuotePayload,
  AcceptQuotePayload,
  RejectRequestPayload,
  SourcingRequestEvent,
} from '@shared/types/sourcing-request';

/** SourcingRequest 목록 쿼리 — BE listQuerySchema 와 1:1. */
export interface SourcingRequestListQuery {
  page?: number;
  limit?: number;
  status?:
    | 'PENDING'
    | 'QUOTED'
    | 'ACCEPTED'
    | 'CONVERTED'
    | 'REJECTED_ALL'
    | 'EXPIRED'
    | 'CANCELLED';
}

/** accept-quote 응답 — Candidate 자동 생성 트랜잭션 결과. */
export interface AcceptQuoteResult {
  request: import('@shared/types/sourcing-request').SourcingRequest;
  candidateId: string;
  runId: string;
}

// ─── R15-2 — Image Search Upload (multipart) ─────────────────────────────────

/**
 * POST /api/admin/image-search/upload (multipart/form-data) 응답.
 *
 * R15-2 이준혁 BE 완성 (2026-05-24). FE Dropzone 활성화 경로 (R16-1 김하은).
 *
 * 본 응답은 일반 `/image-search` 와 동일한 results 배열 + 업로드 메타(filename/mime/size) 추가.
 * UI 는 results 를 동일 ResultsPanel 로 표시 + 시드 이미지 자리는 업로드 미리보기로 대체.
 */
export interface ImageSearchUploadResponse {
  results: ImageSearchResultRow[];
  uploadedFilename: string;
  uploadedMime: string;
  uploadedSize: number;
  count: number;
}

// ─── R15-4 / R16-1 — Analytics (analytics.ts, 이도윤 BE) ─────────────────────

/**
 * 분석 기간 — BE 모든 응답에 포함 (UTC ISO 8601 그대로).
 * FE 가 Asia/Seoul 변환하여 표시. default 30일 전 ~ 현재.
 */
export interface AnalyticsPeriod {
  from: string;
  to: string;
}

/**
 * KPI 카드 식별자 5종 — kpi-dashboard.md §1-1 + BE analytics.ts /kpi-summary 응답 정합.
 *
 * - fitting_start_rate : AI 피팅 시작률 (PRD §18 #9 1순위)
 * - approve_rate       : 후보 → 승인 전환율
 * - export_rate        : 승인 → Export 전환율
 * - publish_rate       : Export → petshop 게시 전환율
 * - sourcing_roi       : Sourcing run 당 ROI (KRW/hour)
 */
export type KpiId =
  | 'fitting_start_rate'
  | 'approve_rate'
  | 'export_rate'
  | 'publish_rate'
  | 'sourcing_roi';

/**
 * KPI 카드 1행 — BE /kpi-summary kpis[] 1:1.
 *
 * - `value` null 가능 (분모 0 — 표본 부족). FE 는 'N/A' 표시.
 * - `target`/`alert` 임계 (kpi-dashboard.md §1-1) — value 와 비교하여 색상 분기:
 *     value >= target → success (목표 달성)
 *     value >= alert  → warning (목표 미달, 경보 위)
 *     value <  alert  → danger  (경보 임계 미달)
 *     value === null  → neutral (표본 부족)
 * - sourcing_roi 는 KRW 절대값, 그 외 4종은 비율(0~1). FE 가 적절히 포맷.
 * - `meta` 는 KPI 별 부가 카운트 (approveRate 의 total/approved 등) — 카드 보조 텍스트로 표시.
 */
export interface KpiCard {
  id: KpiId | string;
  label: string;
  value: number | null;
  target: number;
  alert: number;
  meta?: Record<string, number>;
  /** HBA O1-D — vs 이전 동일 기간 추세 (양쪽 값 존재 시만, 한쪽 표본부족이면 undefined). */
  trend?: {
    direction: 'UP' | 'DOWN' | 'FLAT';
    delta: number;
    deltaPercent?: number;
  };
}

/** GET /api/analytics/kpi-summary 응답. */
export interface KpiSummaryResponse {
  period: AnalyticsPeriod;
  kpis: KpiCard[];
}

/**
 * 깔때기 단계 — BE /funnel stages[] 1:1.
 *
 * 4단계 (후보 → APPROVE → Export → 게시) 각각의 count + 비율(직전 단계 대비).
 * 첫 단계의 rate 는 1 (기준점). 그 다음 rate 는 직전 count 대비 비율.
 */
export interface FunnelStage {
  name: string;
  count: number;
  rate: number | null;
}

/** GET /api/analytics/funnel 응답. */
export interface FunnelResponse {
  period: AnalyticsPeriod;
  stages: FunnelStage[];
}

/**
 * 카테고리별 비교 1행 — BE /category-comparison categories[] 1:1.
 *
 * 4 카테고리(APPAREL/HARNESS/LEASH/ACCESSORY) 모두 응답 포함 (0건 카테고리도 0으로 emit).
 * 운영자가 데이터 부재 자체를 인지하도록 명시 — kpi-dashboard.md §6 테스트 #3.
 */
export interface CategoryComparisonRow {
  code: 'APPAREL' | 'HARNESS' | 'LEASH' | 'ACCESSORY' | string;
  candidateCount: number;
  approvedCount: number;
  approveRate: number | null;
  avgScore: number | null;
  avgMarginRate: number | null;
}

/** GET /api/analytics/category-comparison 응답. */
export interface CategoryComparisonResponse {
  period: AnalyticsPeriod;
  categories: CategoryComparisonRow[];
}

/** 분석 API 공통 쿼리 — from/to (ISO 8601). 미설정 시 BE default 30일 전 ~ 현재. */
export interface AnalyticsPeriodQuery {
  from?: string;
  to?: string;
}

// ─── HBA O1-C — 시계열 (GET /api/analytics/timeseries) ───────────────────────

/** 시계열 metric 종류 — BE /timeseries 정합. */
export type TimeseriesMetric = 'fitting_revenue' | 'conversion_funnel' | 'category_roas';
/** 시계열 granularity — day/week/month (kpi-dashboard.md §2-2). */
export type Granularity = 'day' | 'week' | 'month';
/** 시계열 1 버킷 — bucketStart(ISO UTC) + metric 별 values(분모 0 시 null). */
export interface TimeseriesBucket {
  bucketStart: string;
  values: Record<string, number | null>;
}
/** GET /api/analytics/timeseries 응답. */
export interface TimeseriesResponse {
  metric: TimeseriesMetric;
  granularity: Granularity;
  period: AnalyticsPeriod;
  buckets: TimeseriesBucket[];
}

// ─── R22-2 — 가설 8건 검증 진행 (이도윤 R21-4 BE 정합) ─────────────────────────

/**
 * R12 매출 가설 8건 ID — BE z.enum 정합
 * (server/src/routes/analytics.ts L414-423).
 *
 * - NEW-1: Custom SourcingRequest → ROAS +20% (T+90, T_PLUS_30 측정)
 * - NEW-2: Multi-supplier 매칭 → 공급가 -7% (T+30, 즉시)
 * - NEW-3: Ads Spy 영감 매핑 → CAC -15% (T+30, 즉시)
 * - NEW-4: AI Score 80+ → 승인 전환율 +15% (T+30, 즉시)
 * - NEW-5: 다채널 (옵션 B) → 매출 +35-40% (T+90, T_PLUS_30 측정)
 * - NEW-6: Saturation LOW → ROAS +30% (T+90, 즉시)
 * - NEW-7: Magic Search → 협상력 +10% (T+90, T_PLUS_30 측정)
 * - INFLUENCER: 인플루언서 투트랙 → LTV +25% (T+90, T_PLUS_30 측정)
 */
export type HypothesisId =
  | 'NEW-1'
  | 'NEW-2'
  | 'NEW-3'
  | 'NEW-4'
  | 'NEW-5'
  | 'NEW-6'
  | 'NEW-7'
  | 'INFLUENCER';

/**
 * 가설 검증 진행 상태 — BE 3분기 + FE 표본 부족 강조 정합.
 *
 * - READY_TO_MEASURE   : treatment/control 양 표본 >=100 + measurementStart=IMMEDIATE → 즉시 측정 가능
 * - INSUFFICIENT_SAMPLE: 표본 부족 (treatment 또는 control <100) → 누적 가속 조치
 * - PENDING_INFRA      : 표본 충분이지만 measurementStart=T_PLUS_30 → 인프라/시간 누적 대기
 */
export type HypothesisStatus =
  | 'READY_TO_MEASURE'
  | 'INSUFFICIENT_SAMPLE'
  | 'PENDING_INFRA';

/**
 * 1차 평가 시점 — BE firstEvalAt 정합.
 *
 * - T+30: 도입 후 30일 후 1차 평가 (NEW-2/3/4)
 * - T+90: 도입 후 90일 후 1차 평가 (NEW-1/5/6/7/INFLUENCER)
 */
export type HypothesisEvalAt = 'T+30' | 'T+90';

/** 측정 시작 시점 — BE measurementStart 정합. */
export type HypothesisMeasurementStart = 'IMMEDIATE' | 'T_PLUS_30';

/**
 * 가설 검증 진행 응답 — BE `GET /api/analytics/hypothesis-validation?hypothesisId=` 응답 1:1.
 * (server/src/routes/analytics.ts L594-610)
 *
 * - acceptThreshold: 검증 완료 기준 효과 크기 (예: 0.12 = 12% 차이 — NEW-3 의 CAC -15% 의 80%)
 * - partialThreshold: 부분 적중 기준 효과 크기 (예: 0.045 = 4.5% 차이)
 * - sampleThreshold: 100건 (BE 고정 — n>=100 통계적 유의성 임계 정합)
 * - sampleSufficient: treatment/control 각각 100건 이상인지 boolean
 */
export interface HypothesisValidationResponse {
  hypothesisId: HypothesisId;
  hypothesis: string;
  target: string;
  treatment: { description: string; count: number };
  control: { description: string; count: number };
  sampleThreshold: number;
  sampleSufficient: { treatment: boolean; control: boolean };
  firstEvalAt: HypothesisEvalAt;
  measurementStart: HypothesisMeasurementStart;
  acceptThreshold: number;
  partialThreshold: number;
  status: HypothesisStatus;
}

// ─── R17 — Winning Products + Ranking History + Tags (한서윤/송민호 BE) ─────

/**
 * Winning 카테고리 — BE `/candidates/winning?category=` 와 1:1.
 *
 * 펫 의류 4분류 (PRD §1.1) — UI 탭에서 "전체 + 4분류" 5개 노출.
 * '전체' 는 query 송신 0 (BE default 전체 카테고리 반환).
 */
export type WinningCategory = 'APPAREL' | 'HARNESS' | 'LEASH' | 'ACCESSORY';

/**
 * AI 성공 분류 — OpportunityScore.breakdown.aiSuccessClassification.
 *
 * - WINNING     : aiSuccessScore ≥ 80 + saturation NEW/NICHE + 권리 CLEAR/CLEAR (Winning 큐 진입).
 * - PROMISING   : aiSuccessScore 60~79 (유망 — 운영자 검토 대상).
 * - COMPETITIVE : aiSuccessScore 40~59 (경쟁 — 차별화 콘텐츠 필요).
 * - AVOID       : aiSuccessScore < 40 (회피 — confidence LOW 강제).
 *
 * 사용자 명시 4분류 (R17-1): NEW/NICHE/COMPETITIVE/AVOID — Winning 페이지는 saturation strategy 와 정합.
 * 분류 칼럼은 EntryStrategy (NEW/NICHE/COMPETITIVE/AVOID) 와 같은 의미적 카테고리 사용 — 운영자 멘탈 모델 통일.
 */
export type AiSuccessClassification = 'WINNING' | 'PROMISING' | 'COMPETITIVE' | 'AVOID';

/**
 * Winning 응답 1행 — BE `GET /api/candidates/winning` items[].
 *
 * SourcingCandidate 와 동일 형상 (score include) + breakdown.aiSuccessScore / aiSuccessClassification
 * 가 후처리 필터 통과 보장된 상태.
 */
export type WinningCandidate = SourcingCandidate;

/** GET /api/candidates/winning 응답. */
export interface WinningCandidatesResponse {
  items: WinningCandidate[];
  total: number;
  days: number;
  limit: number;
  category: WinningCategory | null;
}

/** Winning 큐 쿼리 — UI 토글 (7/30 days) + 카테고리. */
export interface WinningCandidatesQuery {
  days?: number;
  limit?: number;
  category?: WinningCategory;
}

/**
 * 순위 시계열 1행 — BE `GET /candidates/:id/ranking-history` items[].
 *
 * BE 응답 형상 (송민호 R16-2):
 *   { date, rank, score, status, source, createdAt }
 *
 * - date    : ISO 8601 일자 자정 (UTC) — 날짜 키.
 * - rank    : 일간 순위 (1=최고). null 가능 (그 날 미산정).
 * - score   : OpportunityScore.score 시점 스냅샷.
 * - status  : 시점 후보 상태 스냅샷.
 * - source  : 산정 어댑터 명 (예: 'sourcing_run', 'manual').
 */
export interface RankingHistoryItem {
  date: string;
  rank: number | null;
  score: number;
  status: CandidateStatus | string;
  source: string;
  createdAt: string;
}

/** GET /api/candidates/:id/ranking-history 응답. */
export interface RankingHistoryResponse {
  candidateId: string;
  days: number;
  items: RankingHistoryItem[];
}

/**
 * 후보 태그 — R17-2 송민호 BE.
 *
 * 운영자가 후보에 자유 라벨 부여 ("핸드픽", "고마진", "여름시즌" 등) — 그룹화·필터·집계 보조.
 *
 * **BE 컨트랙트 [R18-2 검증됨]** — server/src/routes/candidate-tags.ts:
 *   - `CandidateTag` 모델: { id, workspaceId, name, color }
 *   - `CandidateTagAssignment` 조인: { candidateId, tagId, assignedBy, createdAt }
 *
 *   라우트 (6종):
 *     GET    /api/candidate-tags                   → { items: CandidateTag[] } (워크스페이스 풀)
 *     POST   /api/candidate-tags { name, color? }  → 201 CandidateTag
 *     PATCH  /api/candidate-tags/:id { name?, color? }
 *     DELETE /api/candidate-tags/:id               → 204
 *     POST   /api/candidates/:id/tags { tagIds }   → { candidateId, assignments: TagAssignment[] }
 *     DELETE /api/candidates/:id/tags/:tagId       → 204
 *
 * 자기합리화 0: R17-1 의 `tags: string[]` 단순 모델은 BE 모델(객체 + workspace unique name + color)
 * 와 mismatch. R18-2 에서 BE SSoT 로 갱신.
 */
export interface CandidateTag {
  id: string;
  workspaceId: string;
  name: string;
  /** hex 컬러 #RRGGBB. 기본 회색 #6B7280. */
  color: string;
  createdAt?: string;
}

/** 후보-태그 부여 조인 (BE include: { tag: true }). */
export interface CandidateTagAssignment {
  candidateId: string;
  tagId: string;
  assignedBy: string;
  createdAt: string;
  tag: CandidateTag;
}

/** GET /api/candidate-tags 응답. */
export interface CandidateTagListResponse {
  items: CandidateTag[];
}

/** POST /api/candidates/:id/tags 응답 — 현재 부여된 전체 태그 목록 (idempotent UX). */
export interface CandidateTagAssignmentsResponse {
  candidateId: string;
  assignments: CandidateTagAssignment[];
}

/**
 * R18-2 P2-16 — 후보 댓글 스레드 (송민호 BE 후속).
 *
 * **BE 컨트랙트** — server/src/routes/candidates.ts:
 *   GET    /api/candidates/:id/comments               → { candidateId, items: CandidateComment[] }
 *   POST   /api/candidates/:id/comments { body }       → 201 CandidateComment
 *   PATCH  /api/candidates/:id/comments/:cid { body }  → 200 CandidateComment
 *   DELETE /api/candidates/:id/comments/:cid           → 204 (soft delete)
 *
 * **soft delete**: row 보존 + deletedAt 갱신. 응답에서 body 마스킹 ("[삭제된 댓글]") — 스레드 컨텍스트 유지.
 *
 * 본인 검증: PATCH/DELETE 는 comment.userId === authUser.userId 만 허용.
 *
 * body 한도: 5000자.
 */
export interface CandidateComment {
  id: string;
  candidateId: string;
  userId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  /** soft delete 표시 — null 이면 활성. BE 가 마스킹된 body 와 함께 emit. */
  deletedAt: string | null;
}

/** GET /api/candidates/:id/comments 응답. */
export interface CandidateCommentsResponse {
  candidateId: string;
  items: CandidateComment[];
}

// ─── R18-4 P2-6 — Watermark Detection (watermark-detect.ts, 이준혁 BE) ──────────

/**
 * 워터마크 감지 영역 1건 — BE `WatermarkDetectionResult.detectedRegions` JSONB 배열 원소.
 *
 * **모델 식별자 인용** (server/src/lib/cv/watermark-types.ts):
 *   x/y/width/height: 0~1 범위 정규화 좌표 (이미지 크기에 무관).
 *   FE overlay 는 `style={{ left: x*100+'%', top: y*100+'%', width: width*100+'%', height: height*100+'%' }}`.
 *
 * type 분기:
 *   - TEXT  : 텍스트 워터마크 (예: '© 도매매', 'OWNERCLAN').
 *   - LOGO  : 로고/엠블럼 워터마크.
 *   - STAMP : 직인/도장 워터마크.
 *   - OTHER : 그 외 (모델별 자유 식별자).
 *
 * text 필드는 TEXT 타입에서 OCR 결과 — UI tooltip 표시. 다른 타입은 undefined.
 */
export interface WatermarkDetectionRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'TEXT' | 'LOGO' | 'STAMP' | 'OTHER' | string;
  text?: string;
}

/**
 * 워터마크 감지 결과 1건 — BE Prisma `WatermarkDetectionResult` 모델 1:1.
 *
 * **18 lock #4 자동 가드**: hasWatermark=true 시 BE 가 candidate.product.imageRightsStatus 'UNCLEAR' 강제.
 */
export interface WatermarkDetectionResult {
  id: string;
  candidateId: string;
  imageUrl: string;
  hasWatermark: boolean;
  /** 신뢰도 0~1. 0.7+ 신뢰 가능 / 0.3~0.7 운영자 재확인 / <0.3 노이즈. */
  confidence: number;
  detectedRegions: WatermarkDetectionRegion[];
  /** 감지 모델 식별자 ('mock' / 'opencv-hough' / 'tesseract-ocr' / 'aws-rekognition' 등). */
  model: string;
  createdAt: string;
}

/** POST /api/admin/watermark-detect 입력 — BE `detectBodySchema` 와 1:1. */
export interface WatermarkDetectInput {
  imageUrl: string;
  candidateId?: string;
}

/** POST /api/admin/watermark-detect 응답 — 단일 감지 결과 + 운영 가이드. */
export interface WatermarkDetectResponse {
  hasWatermark: boolean;
  confidence: number;
  detectedRegions: WatermarkDetectionRegion[];
  model: string;
  candidateId: string | null;
  /** 운영자 UX 가이드 — 감지 시 'REVIEW' / 미감지 시 'OK'. */
  rightsAction: 'REVIEW' | 'OK';
}

/** GET /api/admin/watermark-detect?candidateId= 응답 — 후보의 전체 감지 결과 + 요약. */
export interface WatermarkDetectionListResponse {
  candidateId: string;
  results: WatermarkDetectionResult[];
  summary: {
    total: number;
    detected: number;
    /** 감지된 이미지 비율 0~1 (소수 3자리 반올림). */
    ratio: number;
  };
}

// ─── R18-4 P2-7 — Rights Evidence (rights-evidence.ts, 이준혁 BE) ───────────────

/**
 * 라이선스 증빙 자료 타입 — BE Prisma `RightsEvidenceType` enum 1:1.
 *
 * - LICENSE_AGREEMENT   : 도매처와 체결한 공식 라이선스 계약서 (PDF/스캔). 가장 강력한 증빙.
 * - SUPPLIER_PERMISSION : 도매처가 서면(이메일/메신저 캡처)으로 사용 허가 명시한 자료.
 * - OWN_PHOTO           : 운영자/MongPet 이 직접 촬영한 자사 이미지 (저작권 자체 보유).
 * - OTHER               : 위 3종 외 (퍼블릭 도메인 / CC0 / 라이센스 구매 영수증 등).
 */
export type RightsEvidenceType =
  | 'LICENSE_AGREEMENT'
  | 'SUPPLIER_PERMISSION'
  | 'OWN_PHOTO'
  | 'OTHER';

/**
 * 라이선스 증빙 자료 1건 — BE Prisma `RightsEvidence` 모델 1:1.
 *
 * **soft delete**: deletedAt 영속 (row 보존, list default 제외). OWNER 만 삭제 가능.
 */
export interface RightsEvidence {
  id: string;
  candidateId: string;
  type: RightsEvidenceType;
  /** S3 또는 외부 URL — 분쟁 시 즉시 제출 가능한 archive. */
  fileUrl: string;
  /** 업로드 운영자 ID (User 삭제 시 Restrict 보존). */
  uploadedBy: string;
  notes: string | null;
  createdAt: string;
  deletedAt: string | null;
}

/** POST /api/admin/rights-evidence 입력 — BE `createBodySchema` 와 1:1. */
export interface RightsEvidenceCreateInput {
  candidateId: string;
  type: RightsEvidenceType;
  fileUrl: string;
  notes?: string;
}

/** GET /api/admin/rights-evidence 쿼리. */
export interface RightsEvidenceListQuery {
  candidateId: string;
  page?: number;
  limit?: number;
  includeDeleted?: boolean;
  type?: RightsEvidenceType;
}

// ─── R20-4 / R21-3 — Presigned URL (송민호 BE 라이브 정합) ─────────────────────

/**
 * R20-4 송민호 BE — S3/Storage presigned URL 발급 응답.
 *
 * **상태**: BE 라이브 활성화 — `/api/admin/rights-evidence/presigned-url` 정식 라우트.
 *
 * **응답 형식** (server/src/routes/rights-evidence.ts:177 정합):
 *   `{ uploadUrl, fileKey, expiresIn, headers? }`
 *   - `uploadUrl` : FE 가 PUT 으로 직접 업로드할 presigned URL.
 *   - `fileKey`   : Storage 내부 파일 키 — POST /rights-evidence 의 fileUrl 후처리 시 활용 가능.
 *   - `expiresIn` : 만료 시간 (초). default 600 (10분), max 3600 (1시간).
 *   - `headers?`  : FE 가 PUT 호출 시 명시할 헤더 (현 mock 은 Content-Type 만, Supabase live 시 토큰 등 추가).
 *
 * **fileUrl** : R20-4 BE 는 `fileUrl` 도 함께 emit (백워드 컴팻). FE 는 명세상 `fileKey` 우선 사용 가능.
 */
export interface RightsEvidencePresignedUrlResponse {
  uploadUrl: string;
  fileKey: string;
  /** 만료 시간 (초). 일반적으로 600(10분) 또는 3600(1시간). */
  expiresIn: number;
  /** PUT 호출 시 명시 헤더 (Content-Type 등). 어댑터별 상이. */
  headers?: Record<string, string>;
  /** BE 백워드 컴팻 — POST /rights-evidence 의 fileUrl 필드 후처리에 사용 가능. */
  fileUrl?: string;
}

/**
 * POST /api/admin/rights-evidence/presigned-url 입력 — R20-4 BE 정식 시그니처.
 *
 * **변경**: R19-3 단계 `{ filename, contentType, size }` → R20-4 `{ fileName, mimeType, candidateId }`.
 *   - candidateId 필수 — BE SEC-01 (presign 발급 자체가 행위 → workspace 검증).
 *   - size 제거 — Storage 어댑터가 PUT 시 자동 검출 (BE multipart 한도와 별 차원).
 *   - expiresIn 옵셔널 — default 600, max 3600.
 */
export interface RightsEvidencePresignedUrlInput {
  candidateId: string;
  fileName: string;
  mimeType: string;
  /** 만료 시간 (초). 옵셔널 — default 600, max 3600. */
  expiresIn?: number;
}

// ─── R19-3 P2 — Wholesale Directory (송민호 BE 라이브 정합) ─────────────────────

/**
 * 도매 디렉토리 항목 — Prisma `WholesaleDirectoryEntry` 모델 정합.
 *
 * **gap-analysis R12 (김나현)** 후속 — 셀러나우 벤치마크. 국내/해외 도매 사이트 800+ 메타 archive.
 * 어댑터로 잡히지 않는 신규 도매처를 디렉토리 검색 → Custom Sourcing Request 발송.
 */
export interface WholesaleDirectoryEntry {
  id: string;
  /** null = 전역 (모든 워크스페이스 공통), uuid = 워크스페이스 사설. */
  workspaceId: string | null;
  name: string;
  /** 카테고리 hierarchy — string[][] (각 hierarchy 최대 5단계, 최대 10 hierarchy). */
  categoryPath: string[][];
  /** ISO 3166-1 alpha-2 국가 코드 (KR/CN/US/JP/...). */
  countryCode: string;
  website: string;
  phone?: string | null;
  /** 검증 완료 timestamp (null = 미검증). */
  verifiedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/wholesale-directory 쿼리. */
export interface WholesaleDirectoryListQuery {
  /** 카테고리 부분 매칭 (JSONB hierarchy 의 임의 위치). */
  category?: string;
  /** ISO 3166-1 alpha-2 (대문자 2자). */
  country?: string;
  page?: number;
  limit?: number;
  /** verifiedAt != null 만 노출. */
  verifiedOnly?: boolean;
}

/** POST /api/admin/wholesale-directory 입력 — Owner only. */
export interface WholesaleDirectoryCreateInput {
  name: string;
  categoryPath: string[][];
  countryCode: string;
  website: string;
  phone?: string;
  verified?: boolean;
  metadata?: Record<string, unknown>;
}
