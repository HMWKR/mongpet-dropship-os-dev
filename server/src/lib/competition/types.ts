/**
 * 경쟁 상품 매칭 어댑터 공용 타입 — 시장 상품 비교 데이터 소스 추상화.
 *
 * **R11-4 P1-7 (2026-05-24, 김태훈)** — gap-analysis-2026-05-24 §3 카테고리 5 "경쟁·노출 분석"
 * 외부 평균 보유율 78% vs MongPet `MarketProductMatch` 모델만 있고 어댑터 X.
 * → `OpportunityScore.competitionCount` 가 사실상 항상 undefined → 중립 10점 입력되어 점수 신뢰도 저하.
 *
 * 본 파일은 어댑터 구현 분리(mock/naver-shopping/coupang/pandarank)에 앞서 데이터 모델 SSoT.
 *
 * ⚠️ 실 API(네이버 쇼핑 검색/쿠팡 파트너스/판다랭크)는 토큰·약관·호출 제한 별도 검증.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터는 인터페이스 + 호출 골격(TODO 표식)만 마련.
 */

/** 어댑터 식별자 — DB 영속 시 `MarketProductMatch.source` 컬럼 매핑 (향후 PR). */
export type CompetitionSource = 'naver-shopping' | 'coupang' | 'pandarank' | 'mock';

/**
 * 단일 시장 상품 매치 — findMatches 가 반환하는 배열 원소.
 *
 * 정합 규약:
 *   - similarity ∈ [0, 1] (1 = 완전 동일 상품).
 *   - price 는 KRW 정수 (소수점 X).
 *   - matchUrl 은 클릭 가능한 상세 페이지 URL.
 */
export interface MarketMatch {
  /** 시장 이름 (예: "네이버 쇼핑", "쿠팡", "11번가") — UI 표시 + 출처 추적. */
  marketName: string;
  /** 시장 상품 상세 URL — 운영자가 후보 검증 시 직접 확인. */
  matchUrl: string;
  /** 시장 판매 가격 (KRW 정수). */
  price: number;
  /**
   * 유사도 점수 0~1 (1 = 동일 상품).
   *
   * 산정 권장:
   *   - 0.9~1.0: 동일 상품 (제조사·모델명 일치)
   *   - 0.7~0.9: 매우 유사 (동일 카테고리 + 유사 외형/사이즈)
   *   - 0.4~0.7: 유사 (동일 카테고리, 다른 외형)
   *   - <0.4: 약간 관련 — 일반적으로 매칭 제외 권장
   */
  similarity: number;
  /** 메인 이미지 URL — UI 썸네일 표시 (선택). */
  imageUrl?: string;
}

/**
 * 어댑터 입력 — 후보 상품 정보로 시장 매치 검색.
 */
export interface CompetitionSearchInput {
  /** 후보 상품 제목 — 키워드 검색 또는 텍스트 유사도 베이스. */
  title: string;
  /** 카테고리 경로 (예: ["DOG", "APPAREL", "WINTER"]) — 매칭 정확도 향상. */
  categoryPath: string[];
  /** 후보 메인 이미지 URL — 이미지 유사도 가능 시 활용 (실 어댑터 향후). */
  imageUrl?: string;
}

/**
 * 경쟁 상품 매칭 어댑터 인터페이스.
 *
 * 사용 패턴:
 *   ```typescript
 *   const adapter: CompetitionAdapter = getCompetitionAdapter();
 *   const matches = await adapter.findMatches({ title, categoryPath });
 *   scoreInput.competitionCount = matches.length;
 *   ```
 */
export interface CompetitionAdapter {
  readonly source: CompetitionSource;

  /**
   * 시장 매치 검색.
   *
   * @param input 후보 상품 정보
   * @returns 매치 배열 (0건 = 시장에 동일/유사 상품 없음 → 경쟁 적음 = 가점)
   *
   * 정합 규약: 절대 throw 하지 않는다. 실패 시 빈 배열 반환 (fail-safe).
   * similarity DESC 정렬 권장 (가장 유사한 순).
   */
  findMatches(input: CompetitionSearchInput): Promise<MarketMatch[]>;
}

/** 어댑터 동작 모드 — env `COMPETITION_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type CompetitionAdapterMode = 'mock' | 'live';
