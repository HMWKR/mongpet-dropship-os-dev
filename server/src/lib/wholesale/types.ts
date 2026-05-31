/**
 * 도매 어댑터 공용 타입 — DOMEGGOOK/OWNERCLAN/Mock 어댑터가 공유하는 인터페이스.
 *
 * 본 파일은 어댑터 구현 분리(mock/domeggook/ownerclan)에 앞서 데이터 모델을 한 곳에 모은
 * SSoT 다. 새 어댑터(예: 향후 알리바바·1688·로켓그로스)도 본 타입을 그대로 구현하여
 * sourcing.ts 라우트 코드를 무수정 재사용 가능하게 한다.
 *
 * ⚠️ PRD §18 / 금지사항 #5: 실제 도매 API(도매매/오너클랜)는 계정·약관·호출제한 별도 검증.
 *   MVP 는 `WHOLESALE_ADAPTER_MODE=mock` 만 지원. live 어댑터는 본 인터페이스 구현 + 실 API 호출
 *   골격을 마련해두고, 실 호출은 사용자가 토큰 발급 후 별도 PR.
 */
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';

export interface WholesaleRawOption {
  color?: string;
  size?: string;
  supplyPrice: number;
  stock: number;
}

/**
 * 이미지 권리 상태 — 18 lock #4 ("권리 불명확 SKU 광고 금지") 표면 강화 필드.
 *
 * - `CLEAR`   : 권리 명확 (도매처가 이미지/카피 사용권 보유 또는 명시적 라이선스).
 *                Creative Studio 가 그대로 광고 게시 가능.
 * - `UNCLEAR` : 권리 불명확 (도매처 표기 모호, 출처 추적 불가).
 *                SkuAdEligibility Gate 가 publish 차단해야 한다(IMAGE_RIGHTS_UNCLEAR).
 * - `UNKNOWN` : 조사 미완료 (어댑터가 권리 메타를 수집 못한 경우의 fallback).
 *                Mock 어댑터 fixture 의 일부와 실 어댑터 응답에 권리 필드가 없을 때 기본값.
 *                UNCLEAR 와 동일하게 광고 차단 — silent PASS 회피.
 *
 * 향후 별도 PR 의제: `SkuAdEligibility.imageRightsOk` 산출 시 본 enum 을 매핑:
 *   imageRightsOk = (imageRightsStatus === 'CLEAR')
 *   → UNCLEAR/UNKNOWN 은 자동 false → IMAGE_RIGHTS_UNCLEAR FAIL.
 */
export type ImageRightsStatus = 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';

export interface WholesaleRawProduct {
  platform: SourcePlatformCode;
  sourceProductId: string;
  sourceSkuCode: string;
  /**
   * 원본 도매처 상세 페이지 URL — 운영자가 후보 검증 시 도매매/오너클랜 사이트에서 직접 확인 가능.
   * 사용자 요구사항 ("진짜 실제 상품을 우리가 여기서 소싱한 다음 검증") 의 핵심 채널.
   * 어댑터 구현체는 반드시 채워야 한다 (mock 도 포함) — 빈 문자열은 silent 무시 정책.
   *
   * @deprecated `sourceProductUrl` 은 신규 코드에서 `sourceUrl` 로 통일 (의미 동치).
   *              backwards-compat 으로 어댑터는 양쪽을 동시에 채울 수 있음.
   */
  sourceProductUrl?: string;
  /** 원본 도매처 상세 페이지 URL — sourceProductUrl 의 정규화 이름. 신규 코드 표준. */
  sourceUrl: string;
  title: string;
  categoryPath: string[];
  supplyPrice: number;
  shippingFee: number;
  /**
   * 메인 이미지 1장 (대표 썸네일). 어댑터는 항상 채워야 한다.
   * 운영자 후보 검증 첫 시각 신호.
   */
  mainImageUrl: string;
  /**
   * 상세 페이지 이미지들 (mainImageUrl 외 추가 컷). 도매매/오너클랜은 보통 3~10장.
   *
   * @deprecated `detailImageUrls` 은 의미 모호 — 신규 코드는 `imageUrls` 사용.
   *              어댑터는 양쪽 동시 채움 권장 (mock 은 동일 배열, live 어댑터는 매핑 시 sync).
   */
  detailImageUrls: string[];
  /**
   * 후보 상품의 *모든* 이미지 URL (main 포함, 다중) — 운영자 후보 상세 페이지 갤러리용.
   * 사용자 요구사항: "상품 이미지(여러 장) 시각 확인". 신규 표준 필드.
   *
   * 정합 규약:
   *   - imageUrls[0] === mainImageUrl 권장 (UI 가 첫 장을 대표로 표시).
   *   - imageUrls.length >= 1 보장 (메인 1장은 최소).
   *   - detailImageUrls 와 *중복 허용* — 두 필드의 의미가 다르고 후속 PR 에서 분리 의제.
   *   - 어댑터는 양쪽 채울 책임 (mock 도 동일).
   */
  imageUrls: string[];
  /**
   * 이미지/카피 권리 명확성 — 18 lock #4 ("권리 불명확 SKU 광고 금지") 표면.
   * 사용자 요구사항: "권리 메타 (이미지/카피 권리 명확성)".
   *
   * 어댑터별 매핑 의도:
   *   - 도매매: 상품 상세 페이지의 "이미지 사용권" 표기 (있음/없음/불명) → CLEAR/UNCLEAR/UNKNOWN.
   *   - 오너클랜: API 응답의 `imageRights` 필드 (스키마 확정 시) → 동일 매핑.
   *   - Mock fixture: CLEAR/UNCLEAR/UNKNOWN 다양화 — 18 lock #4 검증 시뮬레이션.
   *
   * 미상정 시 UNKNOWN (silent CLEAR 회피 — fail-safe 광고 차단).
   */
  imageRightsStatus: ImageRightsStatus;
  /**
   * 도매처 상세설명(HTML/텍스트) 사용권 명확성 — imageRightsStatus 와 별도 차원.
   * 18 lock #4 운영 강화 (2026-05-24, 임채원 R10 Phase 1 신설).
   *
   * **이미지 권리와 별도 차원인 이유**:
   *   한국 도매 도메인(도매매/오너클랜) 표준에서 "이미지 사용권" 과 "상세설명 사용권" 은 별도 표기.
   *   - 이미지는 권리 명확하나 상세설명(긴 HTML 본문/스펙표) 은 도매처가 카피라이트 보유하지 않은 케이스 빈번
   *     (예: 제조사 원본 텍스트를 도매처가 단순 전재 — 도매처가 사용권 보유 X).
   *   - 따라서 광고/상세 페이지 카피 생성 시 두 권리를 *별도 검증* 해야 한다.
   *
   * **운영 흐름 (사용자 요구사항)**:
   *   "상세설명 이미지 사용 여부의 사용허용이 되어 있는것들로만으로도 볼 수 있는 필터" →
   *   candidates GET 의 filter 파라미터 ?descriptionRightsStatus=CLEAR 로 운영자가 즉시 격리 가능.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: 상품 상세 페이지의 "상세설명 사용권/카피라이트" 별도 표기 (이미지 사용권과 분리)
   *     → CLEAR/UNCLEAR/UNKNOWN. 실 API 응답 필드명은 토큰 발급 후 별도 PR 에서 확정.
   *   - 오너클랜: API 응답의 `descriptionRights` 또는 `copyrightStatus` 필드(추정) → 동일 매핑.
   *   - Mock fixture: 5분포 적용 (CLEAR+CLEAR 40% / CLEAR+UNCLEAR 20% / UNCLEAR+CLEAR 15% /
   *     UNCLEAR+UNCLEAR 15% / 양쪽 UNKNOWN 10%) — 18 lock #4 게이트 fail/pass 양립 시드.
   *
   * 미상정 시 UNKNOWN (silent CLEAR 회피 — fail-safe 광고 차단). imageRightsStatus 와 동일 fail-safe 정책.
   *
   * **향후 별도 PR 의제 (SkuAdEligibility Gate 통합)**:
   *   `SkuAdEligibility.descriptionRightsOk = (descriptionRightsStatus === 'CLEAR')` 매핑 →
   *   UNCLEAR/UNKNOWN 자동 false → DESCRIPTION_RIGHTS_UNCLEAR FAIL.
   */
  descriptionRightsStatus: ImageRightsStatus;
  /**
   * 마케팅 카피(광고 문구) 사용권 명확성 — 이미지/상세설명 권리와 별도 차원 (사장 요청 2026-05-31).
   * 한국 도매(도매매/오너클랜) API 는 카피 사용권을 *제공하지 않음* → 기본 UNKNOWN(fail-safe).
   *   확정은 운영자 rights-review 수동 검수 경로 (silent CLEAR 위조 금지 — 18 lock #4 권리 불명확 광고 금지).
   * optional — 미설정 어댑터/픽스처 호환. 영속 시 createCandidateFromProduct 가 'UNKNOWN' 기본 적용.
   */
  copyRightsStatus?: ImageRightsStatus;
  /**
   * 상품 상세 설명 (markdown 형식) — R29 Phase 2.5 (송민호 be-api-developer, 2026-05-24).
   *
   * **목적**: 운영자가 후보 상세 페이지에서 도매처의 풍부한 상품 설명(특징/사이즈/소재/주의사항)을
   * 시각 검증. petshop `ExportPackageItem.product.descriptionMarkdown?` (shared/types/connector-contract.ts:123)
   * 와 1:1 정합 — Connector dry-run 시 그대로 export 가능.
   *
   * **markdown 형식 선택 이유** (사용자 결정, plan Step 16 D3=b 정합):
   *   - 도매매·오너클랜의 실 상세 페이지가 HTML/markdown 혼재 표준 — plain string 으로 손실 우려.
   *   - FE `react-markdown` + `rehype-sanitize` 가 XSS 보호 후 안전 렌더.
   *   - petshop 측 키 이름이 `descriptionMarkdown` — 양 시스템 drift 0 보장.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: 상품 상세 페이지의 본문 HTML/텍스트 → markdown 변환 (TODO 영역, 실 API 토큰 발급 후).
   *   - 오너클랜: API 응답의 `description` 또는 `detailMarkdown` 필드 (추정) → 동일 매핑.
   *   - Mock fixture: 한국어 markdown 5~8줄 (h2 + 단락 + ul + strong/em) — 운영자 라이브 검증 시드.
   *
   * **권리 정합**: 본 필드 영속 + `descriptionRightsStatus` 별도 차원 — 본문 *존재* 와 *광고 사용권* 분리.
   * UNCLEAR/UNKNOWN 시 SkuAdEligibility Gate 가 광고 차단 (18 lock #4 정합).
   *
   * 필수 아님 (`?`) — 어댑터 미설정/legacy fixture 호환. 미설정 시 FE 가 description section 미렌더 (placeholder 0).
   */
  description?: string;
  options: WholesaleRawOption[];
  material?: string;
  manufacturer?: string;
  countryOfOrigin?: string;
  kcNumber?: string | null;
  /**
   * 공급자(도매처) 소재지 — 운영자가 배송 리드타임/통관 의제 사전 추정 가능.
   * 형식 권장: "{국가}/{도시}" (예: "한국/서울", "한국/부산", "China/Yiwu", "China/Guangzhou").
   *
   * **R11-2 P1-1 (2026-05-24, 송민호)** — gap-analysis §5-B 공급자 메타 6필드 신규.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: `seller.businessAddress` 또는 셀러허브 등록 소재지 → "한국/{시도}" 매핑.
   *   - 오너클랜: API 응답의 `supplier.location` (V2 mall 추정) → 동일 패턴.
   *   - Mock fixture: 한국/서울 50% / 한국/부산 25% / China/Yiwu 15% / China/Guangzhou 10% 분포.
   *
   * 필수 아님 — 미설정 시 운영자가 "확인 필요" 배지 표시.
   */
  supplierLocation?: string;
  /**
   * 출고/배송 영업일 (min/max 범위) — 운영자가 광고 페이지 "배송 예상" 표기 + 마진 시뮬레이션 시 기회비용 추정.
   *
   * **R11-2 P1-1 신규** — gap-analysis §5-B.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: 상품 페이지의 "배송 영업일" 표기 (예: "1~3일") → `{ min:1, max:3 }`.
   *             국내 도매처는 보통 1~3일 → 한국 fixture 기본값.
   *   - 오너클랜: API 응답의 `shippingDays` (출고일 + 배송일 합산) → 동일 매핑.
   *             국내 동일 1~3일, 해외(중국) 직배 5~14일 일반적.
   *   - Mock fixture: supplierLocation 기준 — 한국 `{min:1,max:3}`, China `{min:5,max:14}`.
   *
   * 정합 규약: `shippingDays.min <= shippingDays.max` (어댑터 단언 — 빈값/역전 시 정합 X).
   */
  shippingDays?: { min: number; max: number };
  /**
   * 최소 주문 수량 (MOQ — Minimum Order Quantity).
   *
   * **R11-2 P1-2 신규** — gap-analysis §5-B 마진 시뮬레이션 + 필터.
   *
   * **운영 시맨틱**:
   *   - 위탁(드롭십) : MOQ = 1 (개별 주문 단위 발주).
   *   - 사입(매절)  : MOQ = 10+ (보통 10/20/50 단위 — 도매처별 정책).
   *   - 대량 도매   : MOQ = 50+ (소량 거래 거부 — 대형 셀러 한정).
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: `product.minOrderQty` 또는 상세 페이지의 "최소 주문 수량" 표기 → 정수 그대로.
   *   - 오너클랜: API 응답의 `moq` (V2 mall) → 동일 매핑.
   *   - Mock fixture: 위탁 60%(=1) + 사입 30%(=10) + 대량 10%(=50) 분포.
   *
   * 필수 아님 — 미설정 시 어댑터 정책 책임(보통 도매매 위탁은 1로 추정).
   */
  minOrderQty?: number;
  /**
   * 공급자(셀러) 인증 여부 — 도매매 "셀러허브 인증" 등급 또는 오너클랜 "공식 셀러" 등록 매핑.
   *
   * **R11-2 P1-1 신규** — gap-analysis §5-B.
   *
   * **운영 시맨틱**:
   *   - `true` : 도매처가 운영 가이드(약관·품질·반품 정책)를 통과한 검증 셀러.
   *               운영자가 사용권 위반/품질 이슈 가능성 낮다 판단 가능.
   *   - `false`: 미검증 셀러 — 운영자가 추가 검증 절차(이미지 권리 메타·KC 인증 등) 필수.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: `seller.verifiedLevel` (NONE/BASIC/PREMIUM) → BASIC 이상은 true.
   *   - 오너클랜: API 응답의 `supplier.verified` (boolean 추정) → 그대로.
   *   - Mock fixture: 75% true / 25% false 분포 (실 도매처 평균 인증율 추정).
   *
   * fail-safe: 미설정 시 false 추정 (silent true 회피 — 운영 검증 의무 부여).
   */
  supplierVerified?: boolean;
  /**
   * 공급자 평점 (0~5, 소수점 1자리 권장) — 운영자가 안정성/신뢰도 추정 자료.
   *
   * **R11-2 P1-1 신규** — gap-analysis §5-B.
   *
   * **운영 시맨틱**:
   *   - 5.0~4.5: 우수 — 즉시 거래 가능 신뢰 등급.
   *   - 4.5~3.5: 양호 — 일반 거래 등급.
   *   - 3.5~2.5: 보통 — 추가 검증 권장.
   *   - 2.5 이하: 주의 — 거래 회피 또는 운영자 직접 검증 필수.
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매: `seller.rating` (구매자 리뷰 평균) → 그대로.
   *   - 오너클랜: API 응답의 `supplier.score` (5점 만점 추정) → 동일.
   *   - Mock fixture: 0~5 다양화 (평균 4.2 — 실 도매처 평균 추정).
   *
   * 필수 아님 — 미설정 시 운영자가 "평점 정보 없음" 배지 표시.
   */
  supplierRating?: number;
  /**
   * 최근 7일 가격 변동 추적용 해시 — sha256(JSON.stringify(price history array)).
   *
   * **R11-2 P1-1 신규** — gap-analysis §5-B 자동 sync 의제 시드.
   *
   * **운영 시맨틱**:
   *   본 필드는 *현 단계 추적 표식*. 동일 sourceProductId 의 가격 추적 데이터(별도 PriceHistory 모델 또는
   *   JSONB 컬럼)와 매칭하는 lookup 키 역할. 해시 자체로는 가격 정보 노출 X — 변경 여부만 추적.
   *
   *   - 최근 7일 가격 배열을 sha256 한 hex(64자) → 어댑터가 매 sync 마다 계산.
   *   - 직전 해시와 동일 → 가격 변동 0 → 운영자 알림 의제 불요.
   *   - 직전 해시와 다름 → 가격 변동 감지 → 운영자에게 알림(별도 PR — 자동 sync 의제).
   *
   * **어댑터별 매핑 의도**:
   *   - 도매매/오너클랜: API 의 가격 변동 이력 endpoint 호출 후 7일 가격 배열 추출 → sha256.
   *     실 API 미구현 단계는 어댑터 책임 미정(NOT_IMPLEMENTED 단계).
   *   - Mock fixture: sourceSkuCode 기반 결정적 해시 (변경 시뮬레이션은 별도 의제).
   *
   * 필수 아님 — 미설정 시 가격 추적 기능 자체 미동작 (graceful degradation).
   */
  priceHistoryHash?: string;
  /** mock 데이터 여부 — 실제 API 미검증 표식 (WholesaleSkuSnapshot.isMock 정합, 금지사항 #5). */
  isMock: boolean;
}

export interface WholesaleSearchQuery {
  keyword?: string;
  categoryPath?: string[];
  /**
   * R41-C (송민호, 2026-05-27) — species 영역 (강아지/고양이/혼합).
   * - DOG (default): 도매꾹 강아지 카테고리 (13_04_04 사료 등).
   * - CAT: 도매꾹 고양이 카테고리 (13_04_10 사료 등).
   * - BOTH: ca 부재 + 키워드 영역만 영속 (도매꾹 single category 영속 제약).
   */
  species?: 'DOG' | 'CAT' | 'BOTH';
  minSupplyPrice?: number;
  maxSupplyPrice?: number;
  limit?: number;
}

export interface WholesaleAdapter {
  readonly platform: SourcePlatformCode;
  search(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]>;
  getProduct(sourceProductId: string): Promise<WholesaleRawProduct | null>;
  /**
   * 헬스체크 — Circuit Breaker 정합 (R29 Phase 2.7).
   * 라이브 어댑터: 도매꾹 ping / 오너클랜 GraphQL trivial query.
   * mock 어댑터: 항상 true.
   */
  healthCheck?(): Promise<boolean>;
  /**
   * Circuit Breaker 상태 (R29 Phase 2.7) — `/api/admin/wholesale/health` 엔드포인트 base.
   * mock 어댑터는 항상 'CLOSED'.
   */
  getCircuitState?(): CircuitState;
}

/** 어댑터 동작 모드 — env `WHOLESALE_ADAPTER_MODE` 로 라우팅. */
export type WholesaleAdapterMode = 'mock' | 'live';

// ─── R29 Phase 2.7 (송민호 be-api-developer, 2026-05-25) ───
// petshop 사본 base-adapter 인프라 정합 영역. CIG OS = sourcing only (발주 X) 정합.
// 발주 도메인 타입 (DispatchInput/Result/TrackingResult) 은 미포함 — scope creep 회피.

/**
 * Circuit Breaker 상태 — 어댑터별 5분/3건 임계 (L35 정합).
 *
 * - CLOSED: 정상 작동.
 * - HALF_OPEN: 1건 probe (CIRCUIT_OPEN 30분 만료 후).
 * - OPEN: 5분/3건 임계 초과 → 30분 차단.
 */
export type CircuitState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

/**
 * 어댑터 인증 정보 — `.env` 평문 또는 KMS 복호화 후 메모리 보유.
 *
 * **CIG OS Phase 2.7 결정 (사장님 결정 영역, 2.7.4)**:
 *   - .env 직접: `apiKey` = 평문 (Phase 2.7 default).
 *   - KMS: 별 plan 의제 — petshop 사본 utils/kms.ts 패턴 포팅 시 활용.
 *
 * 로그 마스킹 의무 — apiKey 노출 절대 금지 (R-rigor §3).
 */
export interface AdapterCredentials {
  platform: SourcePlatformCode;
  /** API 키 또는 인증 토큰 평문 — 로그 마스킹 의무. */
  apiKey?: string;
  /** API base URL — env override 가능. */
  baseUrl: string;
  /** Rate limit (req/min) — 응답 헤더 또는 default. */
  rateLimit?: number;
  /** 인증 방식 — 도매꾹 `query` (URL ?aid=) / 오너클랜 `jwt` (Authorization Bearer). */
  authType: 'query' | 'jwt' | 'bearer' | 'none';
  /** JWT auth URL (오너클랜 sandbox/production). */
  authUrl?: string;
  /** JWT username (오너클랜). */
  username?: string;
  /** JWT password (오너클랜) — 로그 마스킹 의무. */
  password?: string;
  /** JWT service (오너클랜) — `'ownerclan'`. */
  service?: string;
  /** JWT userType (오너클랜) — `'seller'`. */
  userType?: string;
}

/**
 * Circuit Breaker 임계 초과 시 throw — 운영자 alert 신호.
 */
export class CircuitOpenError extends Error {
  constructor(
    public readonly platform: SourcePlatformCode,
    public readonly openedAt: Date,
    public readonly retryAfterMs: number,
  ) {
    super(
      `[${platform}] Circuit OPEN — 5분/3건 임계 초과. ${Math.ceil(retryAfterMs / 1000)}초 후 retry 가능.`,
    );
    this.name = 'CircuitOpenError';
  }
}

/**
 * 어댑터 환경변수 SSoT — **petshop 사본 정합** (사장 환경 P0 O4-A/O4-B, 2026-05-21).
 *
 * **env prefix 통일 (R29 Phase 2.7.11, 2026-05-25)**:
 *   petshop 사본 = `WHOLESALE_*` prefix → CIG OS 도 동일 prefix 정합 (drift 0, 사장 .env 양쪽 호환).
 *
 * **사장 환경 영속 (.env)** — petshop 사본 정합:
 *   WHOLESALE_ADAPTER_MODE                       (mock | live)
 *   WHOLESALE_DOMEGGOOK_API_KEY                  (도매꾹 Open API 키, Bearer)
 *   WHOLESALE_DOMEGGOOK_API_BASE_URL             (비우면 default 적용)
 *   WHOLESALE_OWNERCLAN_API_BASE_URL             (production 단일, sandbox baseUrl = 별 의제)
 *   WHOLESALE_OWNERCLAN_AUTH_URL_SANDBOX         (JWT 인증, sandbox)
 *   WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION      (JWT 인증, production)
 *   WHOLESALE_OWNERCLAN_USERNAME                 (셀러 ID)
 *   WHOLESALE_OWNERCLAN_PASSWORD                 (셀러 PW, 로그 마스킹 의무)
 *   WHOLESALE_OWNERCLAN_USER_TYPE                (default 'seller')
 *   WHOLESALE_OWNERCLAN_SERVICE                  (default 'ownerclan')
 *   WHOLESALE_OWNERCLAN_AUTH_MODE                (sandbox | production)
 *
 * **오너클랜 인증 정정 (2026-05-21)**: JWT (ID/PW + /auth → token) only. API key 발급 없음.
 */
export const ADAPTER_ENV = {
  /**
   * 도매꾹 search/getProduct endpoint base.
   * 도매꾹 공식 docs Open API §상품리스트/상품상세정보 정독본 정합.
   * 도매매 (`market=supply`) 와 도매꾹 (`market=dome`) 공용 base URL.
   */
  DOMEGGOOK_BASE_URL:
    process.env.WHOLESALE_DOMEGGOOK_API_BASE_URL ?? 'https://domeggook.com/ssl/api/',
  /**
   * 오너클랜 GraphQL endpoint — petshop 사본 정합 = production 단일 baseUrl.
   * sandbox 시점 별 endpoint 갱신 = 별 의제 (T-30~T-7 검증 단계).
   */
  OWNERCLAN_BASE_URL:
    process.env.WHOLESALE_OWNERCLAN_API_BASE_URL ?? 'https://api.ownerclan.com',
  /**
   * 오너클랜 JWT auth URL — sandbox vs production env 분기.
   * petshop 사본 .env 영속 영역 (사장 직접 영속).
   */
  OWNERCLAN_AUTH_URL_SANDBOX:
    process.env.WHOLESALE_OWNERCLAN_AUTH_URL_SANDBOX ?? 'https://auth-sandbox.ownerclan.com/auth',
  OWNERCLAN_AUTH_URL_PRODUCTION:
    process.env.WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION ?? 'https://auth.ownerclan.com/auth',
  /** Phase 1: 'sandbox' (T-30~T-7 검증, default) / Phase 2 LAUNCH 후: 'production' 전환. */
  OWNERCLAN_AUTH_MODE: (process.env.WHOLESALE_OWNERCLAN_AUTH_MODE ?? 'sandbox') as
    | 'sandbox'
    | 'production',
  /** JWT 인증 요청 본문 — petshop 사본 영속 default. */
  OWNERCLAN_USER_TYPE: process.env.WHOLESALE_OWNERCLAN_USER_TYPE ?? 'seller',
  OWNERCLAN_SERVICE: process.env.WHOLESALE_OWNERCLAN_SERVICE ?? 'ownerclan',

  /** Circuit Breaker — 30분 차단 (5분/3건 임계 초과 시). */
  CIRCUIT_OPEN_DURATION_MS:
    Number(process.env.WHOLESALE_CIRCUIT_OPEN_DURATION_MINUTES ?? 30) * 60 * 1000,
  /** Circuit Breaker — 임계 3건. */
  FAILOVER_THRESHOLD_FAILURES: Number(process.env.WHOLESALE_FAILOVER_THRESHOLD_FAILURES ?? 3),
  /** Circuit Breaker — 5분 윈도우. */
  FAILOVER_THRESHOLD_TIMEOUT_MS: Number(
    process.env.WHOLESALE_FAILOVER_THRESHOLD_TIMEOUT_MS ?? 300_000,
  ),

  /** 어댑터 모드 SSoT — mock (default) vs live. */
  ADAPTER_MODE: (process.env.WHOLESALE_ADAPTER_MODE ?? 'mock') as WholesaleAdapterMode,
} as const;
