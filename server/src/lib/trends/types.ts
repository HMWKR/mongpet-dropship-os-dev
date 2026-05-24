/**
 * 트렌드 어댑터 공용 타입 — 키워드 검색량/시즌성/모멘텀 데이터 소스 추상화.
 *
 * **R11-4 P1-6 (2026-05-24, 김태훈)** — gap-analysis-2026-05-24 §3 카테고리 4 "트렌드·시즌성"
 * 외부 평균 보유율 91% vs MongPet `TrendSignal` 모델만 있고 어댑터 X.
 * → `OpportunityScore.trendScore` 가 사실상 항상 undefined → 0.5 중립으로 입력되어 점수 신뢰도 저하.
 *
 * 본 파일은 어댑터 구현 분리(mock/naver-datalab/itemscout/pandarank)에 앞서 데이터 모델을 한 곳에
 * 모은 SSoT 다. 새 어댑터도 본 인터페이스를 그대로 구현하여 `opportunity-score.ts` enrichment 로직
 * 무수정 재사용 가능하게 한다.
 *
 * ⚠️ 실 API(네이버 데이터랩/아이템스카우트/판다랭크)는 토큰 발급·약관·호출 제한 별도 검증 필요.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터는 인터페이스 + 호출 골격(TODO 표식)만 마련.
 */

/** 어댑터 식별자 — DB 영속 시 `TrendSignal.source` 컬럼 매핑 (향후 PR). */
export type TrendSource = 'naver-datalab' | 'itemscout' | 'pandarank' | 'mock';

/**
 * 단일 키워드의 트렌드 결과 — fetchTrend 가 반환하는 정규화 데이터.
 *
 * 정합 규약:
 *   - trendScore / momentum / seasonality 모두 [0, 1] 정규화 (clamp 책임은 어댑터 구현체).
 *   - monthly.length === 12 권장 (지난 12개월). 데이터 부족 시 빈 배열도 허용.
 *   - seasonality >= 0.5 일 때만 nextPeakMonth 의미있음 (그 외엔 undefined 권장).
 */
export interface TrendResult {
  /** 조회 키워드 (어댑터가 정규화한 형태 — 공백 trim, 소문자 등). */
  keyword: string;
  /**
   * 정규화 트렌드 점수 0~1 (1 = 최고 인기).
   * 절대 검색량을 카테고리 평균/최대로 나눈 상대 점수 — 어댑터 구현체 책임.
   */
  trendScore: number;
  /**
   * 모멘텀 점수 0~1 (1 = 급상승).
   * 최근 4주 평균 / 직전 4주 평균 비율 기반 권장 — 어댑터 자유.
   */
  momentum: number;
  /**
   * 월별 검색량 (지난 12개월).
   * month 포맷: "YYYY-MM" (예: "2026-05"). 빈 배열 허용 (데이터 부족 시).
   */
  monthly: Array<{ month: string; volume: number }>;
  /**
   * 시즌성 점수 0~1.
   *   - 0~0.3: 평탄 (사계절 균등).
   *   - 0.3~0.7: 약한 계절성.
   *   - 0.7~1.0: 강한 계절성 (특정 시즌 피크).
   *
   * 계산 권장: stddev(monthly.volume) / mean(monthly.volume) 정규화.
   */
  seasonality: number;
  /**
   * 다음 시즌 피크 진입 시점 (YYYY-MM-DD). seasonality >= 0.5 일 때만 채움.
   *
   * 운영 의도: 펫 의류 가을·겨울 피크 진입 8주 전 소싱 의제 트리거.
   * 예: 2026-05 시점에서 패딩 seasonality=0.85 → nextPeakMonth="2026-10-01".
   */
  nextPeakMonth?: string;
  /** 어댑터가 데이터를 수집한 시각 — 캐시 신선도 판단 + 영속 시 timestamp. */
  collectedAt: Date;
}

/**
 * 트렌드 어댑터 인터페이스 — 모든 데이터 소스가 구현해야 하는 공통 계약.
 *
 * 사용 패턴:
 *   ```typescript
 *   const adapter: TrendAdapter = getTrendAdapter(); // factory
 *   const result = await adapter.fetchTrend('강아지 패딩', 'DOG/APPAREL');
 *   if (result) {
 *     scoreInput.trendScore = result.trendScore; // OpportunityScore 입력 풍부화
 *   }
 *   ```
 */
export interface TrendAdapter {
  readonly source: TrendSource;

  /**
   * 키워드의 트렌드 데이터 조회.
   *
   * @param keyword 검색 키워드 (예: "강아지 패딩", "반려견 하네스")
   * @param category 선택적 카테고리 컨텍스트 (예: "DOG/APPAREL/WINTER") — 시즌성 보정용
   * @returns 트렌드 결과 또는 null (데이터 없음/API 실패 시 — fail-safe)
   *
   * 정합 규약: 절대 throw 하지 않는다. 외부 API 실패는 null 반환 → 호출자가 fallback (0.5 중립).
   */
  fetchTrend(keyword: string, category?: string): Promise<TrendResult | null>;
}

/** 어댑터 동작 모드 — env `TREND_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type TrendAdapterMode = 'mock' | 'live';
