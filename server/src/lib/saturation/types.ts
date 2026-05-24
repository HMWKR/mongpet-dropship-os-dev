/**
 * Saturation Score 어댑터 공용 타입 — 시장 포화도 점수 데이터 소스 추상화.
 *
 * **R14-4 NEW-6 (2026-05-24, 김태훈)** — gap-analysis R12-Research NEW-6 P1.
 *   Sell The Trend NEXUS / Ecomhunt 벤치마크. 시장 포화도 점수 — 후보가 너무 경쟁 많으면 ROAS 낮음,
 *   신상품은 ROAS 높음. 신상품 ROAS +30% (사용자 명세) — 운영자가 *경쟁 적은 신상 카테고리* 우선 진입.
 *
 * **competitionCount 와의 차이 (자기합리화 회피)**:
 *   - competitionCount (R11-4) — 단순 매치 수만 측정. 20 개 이상이면 0점, 적으면 가점.
 *   - saturationScore (NEW-6) — *시장 구조* 측정. HHI (시장 점유율 집중도) + 신규 진입 셀러 / 가격 분포 표준편차.
 *     동일 매치 수라도 ① 대기업 2~3 곳 독점 (HHI 높음) → 신규 진입 어려움 (saturation 높음).
 *     ② 영세 셀러 분산 (HHI 낮음) → 신규 진입 용이 (saturation 낮음).
 *   - 두 지표 *모두 점수에 반영* — competitionCount 는 매치 *밀도*, saturationScore 는 시장 *구조*.
 *
 * ⚠️ 실 API(네이버 쇼핑 검색 / Sell The Trend / Ecomhunt)는 토큰·약관·호출 제한 별도 검증.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터는 인터페이스 + 호출 골격(TODO 표식)만 마련.
 */

/** 어댑터 식별자 — DB 영속 시 `OpportunityScore.saturationSource` 컬럼 매핑(향후 PR). */
export type SaturationSource = 'naver-shopping' | 'sell-the-trend' | 'ecomhunt' | 'mock';

/**
 * 진입 전략 라벨 — 사용자 명세 4 라벨 (변경 시 사용자 명시 필요).
 *
 * 산출 기준 (사용자 명세 그대로 — 임의 판단 금지):
 *   - NEW         : saturationScore 0~30 (신상 — ROAS +30% 가설 적용 대상)
 *   - NICHE       : saturationScore 30~50 (틈새 — 추천 진입)
 *   - COMPETITIVE : saturationScore 50~75 (경쟁 — 차별화 콘텐츠 필요)
 *   - AVOID       : saturationScore 75~100 (포화 — 진입 회피, confidence LOW 강제)
 */
export type EntryStrategy = 'NEW' | 'NICHE' | 'COMPETITIVE' | 'AVOID';

/**
 * Saturation 어댑터 입력 — 키워드 + 카테고리 + (선택) 시드 이미지.
 *
 * 정합 규약:
 *   - keyword 공백 trim 후 빈 문자열이면 어댑터가 null 또는 'AVOID' 의 graceful degrade 선택.
 *   - imageUrl 은 향후 이미지 기반 매칭 측정용 (현 mock 미사용).
 */
export interface SaturationInput {
  /** 시장 조사 키워드 (예: "강아지 패딩", "반려견 하네스"). */
  keyword: string;
  /** 카테고리 경로 (예: "DOG/APPAREL/WINTER"). 시즌성 보정용. */
  category: string;
  /** 선택 — 시드 이미지 URL (이미지 기반 시장 분석 향후 의제). */
  imageUrl?: string;
}

/**
 * Saturation 측정 결과.
 *
 * 정합 규약:
 *   - saturationScore [0, 100] — 0=신상, 100=완전 포화. 사용자 명세 임계 4 라벨 매핑.
 *   - competitorCount: 동일 키워드 상위 N개 셀러 수 (N=40 권장, 어댑터 자유).
 *   - newEntrantsLast6m: 최근 6개월 신규 진입 셀러 수. 신상 카테고리 판단 핵심 자료.
 *   - hhi: 시장 점유율 집중도 (0~10000, sum of squared market share *10000).
 *     - HHI < 1500: 비집중 (영세 분산).
 *     - 1500~2500: 보통 집중.
 *     - 2500+: 고집중 (대기업 독과점).
 *   - priceStdDev: 가격대 분포 표준편차 — 낮으면 표준화된 상품(차별화 어려움), 높으면 가격 차별화 가능.
 *   - strategy: 사용자 명세 4 라벨 (NEW/NICHE/COMPETITIVE/AVOID).
 *   - collectedAt: 어댑터 호출 시각.
 */
export interface SaturationResult {
  /** 시장 포화도 점수 [0, 100] — 0=신상, 100=완전 포화. */
  saturationScore: number;
  /** 동일 키워드 검색 상위 N개 셀러 수 (N=40 권장). */
  competitorCount: number;
  /** 최근 6개월 신규 진입 셀러 수. */
  newEntrantsLast6m: number;
  /** 시장 점유율 분포 (Herfindahl-Hirschman Index). 옵셔널 — 실 어댑터에서 산출. */
  hhi?: number;
  /** 가격대 분포 표준편차 (KRW). 옵셔널 — 실 어댑터에서 산출. */
  priceStdDev?: number;
  /** 추천 진입 전략 — 사용자 명세 4 라벨. */
  strategy: EntryStrategy;
  /** 어댑터 호출 시각 — 캐시 신선도 + 영속 시 timestamp. */
  collectedAt: Date;
}

/**
 * Saturation 어댑터 인터페이스 — 모든 데이터 소스가 구현해야 하는 공통 계약.
 *
 * 사용 패턴:
 *   ```typescript
 *   const adapter: SaturationAdapter = getSaturationAdapter();
 *   const result = await adapter.calculate({ keyword: '강아지 패딩', category: 'DOG/APPAREL/WINTER' });
 *   scoreInput.saturationScore = result.saturationScore;
 *   if (result.strategy === 'AVOID') {
 *     // confidence LOW 강제 — opportunity-score.ts 의 enrichment 통합.
 *   }
 *   ```
 */
export interface SaturationAdapter {
  readonly source: SaturationSource;

  /**
   * 키워드의 시장 포화도 측정.
   *
   * @param input 키워드 + 카테고리 + (선택) 시드 이미지
   * @returns 포화도 결과 또는 null (데이터 없음/API 실패 시 — fail-safe)
   *
   * 정합 규약: 절대 throw 하지 않는다. 외부 API 실패는 null 반환 → 호출자가 fallback.
   */
  calculate(input: SaturationInput): Promise<SaturationResult | null>;
}

/** 어댑터 동작 모드 — env `SATURATION_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type SaturationAdapterMode = 'mock' | 'live';

/**
 * saturationScore → strategy 매핑 — 사용자 명세 임계 그대로.
 *
 * 본 함수가 strategy 산출의 SSoT. 어댑터 구현체가 strategy 를 직접 산출하지 않고 본 함수에 위임.
 */
export function classifyStrategy(saturationScore: number): EntryStrategy {
  if (saturationScore < 30) return 'NEW';
  if (saturationScore < 50) return 'NICHE';
  if (saturationScore < 75) return 'COMPETITIVE';
  return 'AVOID';
}
