/**
 * Candidate-level AI Success Score — R16-3 (NEW-4 후보 수준 확장).
 *
 * **한서윤 (생성AI 엔지니어), 2026-05-24** — gap-analysis R15 NEW-4.
 *
 * R13-2 에서 `ads-spy/score.ts` 가 *외부 광고* 한 건의 성공 가능성 [0,100] 을 산출했다.
 * 본 모듈은 *후보(SourcingCandidate)* 한 건의 성공 가능성 [0,100] 을 산출한다 —
 * Opportunity / Saturation / Trend / Competition / AdSpyMatch / Rights 6가지 시그널 종합.
 *
 * ## 가중치 SSoT (합 100, 불변식)
 *
 * | 시그널        | 가중치 | 근거 |
 * |---|---:|---|
 * | opportunity   | 35    | OpportunityScore.score (마진+트렌드+경쟁+사이즈) — 1차 신뢰 자원 |
 * | saturation    | 20    | R14-4 NEW-6 시장 구조 (HHI/신규진입/가격분포) — 진입 의사결정 보조 |
 * | trend         | 15    | R11-4 P1-6 트렌드 점수 + 모멘텀 — 시즌 진입 8주 전 시드 |
 * | competition   | 10    | R11-4 P1-7 경쟁 상품 수 — 시장 *밀도* (saturation 과 별도 차원) |
 * | adSpyMatch    | 10    | R13-2 NEW-3 매칭 광고 aiScore 평균 — 검증된 광고 영감 가산 |
 * | rights        | 10    | image + description 모두 CLEAR 시 보너스 — 광고 가능 SKU 가드 |
 * | **합**        | **100** | 가중치 합 검증은 단위 테스트로 강제 |
 *
 * ## 분류 라벨 (사용자 명세 4단계)
 *
 * - **Winning**     (≥80) : 즉시 광고/콘텐츠 생성 권장 — 단, saturation in [NEW, NICHE] + rights both CLEAR 충족.
 * - **Promising**   (≥60) : 검수 추천 — 일부 시그널 약하나 진입 여지.
 * - **Watch**       (≥40) : 워치리스트 추가 — 시그널 보강 후 재검토.
 * - **Avoid**       (<40 또는 saturation AVOID) : 진입 회피 — 자동 hold 권장.
 *
 * ## fail-safe 정책
 *
 * - 시그널 결손(undefined) → 해당 가중치 비례 부분점수 (보수적 — 중립 0.5 가산 X).
 * - saturation.strategy === 'AVOID' → 분류 자동 'Avoid' 강제 (점수 무관, R14-4 정합).
 * - rights 가 image+description 둘 다 CLEAR 가 아니면 보너스 0 (만점 10 → 0).
 *
 * ## 자기합리화 회피 (Iron Law of Findings)
 *
 * - "opportunity score 만 보면 됨" 차단 — saturation/adSpy 가 *직교* 시그널이라 함께 봐야 진입 의사결정.
 * - "rights 는 후처리에서 거름" 차단 — 본 score 의 *Winning 필터* 가 rights CLEAR 강제하여 자동 광고 가드.
 * - "AVOID 도 점수 높으면 진입 OK" 차단 — 사용자 명세 그대로 AVOID 분류 자동.
 */

/**
 * 가중치 SSoT — 변경 시 점수 분포 전체 영향. 사용자 명시 변경 필요.
 *
 * 가중치 합 100 검증은 단위 테스트에서 강제 (changeset 제로화 가드).
 */
export const CANDIDATE_SCORE_WEIGHTS = {
  opportunity: 35,
  saturation: 20,
  trend: 15,
  competition: 10,
  adSpyMatch: 10,
  rights: 10,
} as const;

/** 분류 임계값 SSoT (변경 시 사용자 명시 필요). */
export const CLASSIFICATION_THRESHOLDS = {
  /** Winning 최소 점수 + saturation strategy in [NEW, NICHE] + rights both CLEAR 추가 충족 필요. */
  WINNING_MIN: 80,
  /** Promising 최소 점수 (점수만 충족). */
  PROMISING_MIN: 60,
  /** Watch 최소 점수 (점수만 충족). */
  WATCH_MIN: 40,
} as const;

/** 분류 라벨 SSoT — 운영자 UI 큐 분기 시드. */
export type CandidateClassification = 'WINNING' | 'PROMISING' | 'WATCH' | 'AVOID';

/** Saturation 진입 전략 (R14-4 NEW-6 정합). */
export type SaturationStrategyLabel = 'NEW' | 'NICHE' | 'COMPETITIVE' | 'AVOID';

/** 권리 메타 라벨 (R10 Phase 1, 송민호 SSoT 정합). */
export type RightsStatus = 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';

/**
 * 후보 AI Success Score 입력 — 종합 6 시그널.
 *
 * 정합 규약:
 *   - 모든 필드 optional — 결손 시 해당 가중치 0 가산 (보수적).
 *   - opportunityScore: OpportunityScore.score (이미 [0,100] 정수 — 그대로 가중치 적용).
 *   - saturationScore: R14-4 NEW-6 시장 포화도 [0,100] — 신상이 높은 점수가 되도록 *반전* 처리 (100-saturationScore).
 *   - trendScore: R11-4 P1-6 [0,1] — momentum 가산 시 평균 사용.
 *   - momentum: trendScore 와 별도 [0,1] — 둘 다 있으면 평균.
 *   - competitionCount: R11-4 P1-7 경쟁 매치 수 — 20+ = 0점, 0 = 만점.
 *   - matchedAdAiScores: R13-2 NEW-3 매칭 광고 aiScore 배열 — 평균 사용 (0건 = 0점).
 *   - imageRightsStatus / descriptionRightsStatus: 둘 다 'CLEAR' 일 때만 만점 (10), 외 0.
 */
export interface CandidateAiSuccessInput {
  /** OpportunityScore.score [0, 100] (마진+트렌드+경쟁+사이즈 종합). */
  opportunityScore?: number;
  /** R14-4 NEW-6 시장 포화도 [0, 100] — 0=신상=만점, 100=완전포화=0점. */
  saturationScore?: number;
  /** R14-4 NEW-6 진입 전략 — 'AVOID' 시 분류 자동 'Avoid' 강제. */
  saturationStrategy?: SaturationStrategyLabel;
  /** R11-4 P1-6 트렌드 점수 [0, 1] — 1=최고인기. */
  trendScore?: number;
  /** R11-4 P1-6 모멘텀 [0, 1] — 1=급상승 (선택). 둘 다 있으면 평균. */
  momentum?: number;
  /** R11-4 P1-7 경쟁 매치 수 — 20+ = 0점, 0 = 만점. */
  competitionCount?: number;
  /**
   * R13-2 NEW-3 매칭 광고 aiScore [0,100] 배열 — 평균 사용.
   * 0건 = 0점 (매치 없음 = 가산 X — 영감 자료 부재).
   */
  matchedAdAiScores?: number[];
  /** R10 권리 메타 — 이미지 사용권 (CLEAR/UNCLEAR/UNKNOWN). */
  imageRightsStatus?: RightsStatus;
  /** R10 권리 메타 — 상세설명 사용권 (CLEAR/UNCLEAR/UNKNOWN). */
  descriptionRightsStatus?: RightsStatus;
}

/**
 * 부분 점수 breakdown — 운영자 UI 게이지 시드 + 감사 추적.
 *
 * 각 필드는 *부분 점수* (가중치 만점 대비 실제 산출치). 합 = total.
 */
export interface CandidateAiSuccessBreakdown {
  opportunity: number;
  saturation: number;
  trend: number;
  competition: number;
  adSpyMatch: number;
  rights: number;
}

/**
 * 후보 AI Success Score 결과.
 *
 * - aiSuccessScore: 부분 점수 합 [0, 100] 정수.
 * - classification: 점수 + saturation/rights 조합 SSoT 분류 4 라벨.
 * - winningEligible: Winning 큐 자동 편입 자격 (점수 80+ + saturation NEW/NICHE + rights both CLEAR).
 *   - classification === 'WINNING' 와 동치이지만 UI/큐 분기 편의 위해 분리 노출.
 * - reason: 분류 근거 (운영자 UI 툴팁) — 자기합리화 회피 위해 임의 강등/승격 표식 시 인용.
 */
export interface CandidateAiSuccessResult {
  aiSuccessScore: number;
  classification: CandidateClassification;
  winningEligible: boolean;
  breakdown: CandidateAiSuccessBreakdown;
  reason: string;
}

/** [0, 1] clamp. */
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** 평균 (빈 배열 = 0). */
function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * 후보 AI Success Score 산출 — 0~100 정수 + 분류.
 *
 * 6 시그널 가중치 합 100 — 결손은 *해당 가중치 0 가산* (중립 0.5 가산 X, 보수적).
 *
 * **Winning 자격** (모두 충족 시):
 *   1. aiSuccessScore >= 80
 *   2. saturationStrategy in ['NEW', 'NICHE']
 *   3. imageRightsStatus === 'CLEAR' && descriptionRightsStatus === 'CLEAR'
 *
 * **Avoid 강제 분류** (어느 하나라도 충족 시):
 *   - saturationStrategy === 'AVOID' (점수 무관, R14-4 정합)
 *   - aiSuccessScore < 40
 */
export function calculateCandidateAiSuccessScore(
  input: CandidateAiSuccessInput,
): CandidateAiSuccessResult {
  // ── 1. opportunity (35점) — [0, 100] → 0~35 ─────────────────────────────
  // OpportunityScore.score 가 이미 [0, 100] 정수 (마진+트렌드+경쟁+사이즈 종합).
  // 그대로 가중치 비율 적용. 결손 시 0 가산 (보수적 — 신뢰 자료 부재 = 추정 X).
  let opportunityPts = 0;
  if (
    typeof input.opportunityScore === 'number' &&
    Number.isFinite(input.opportunityScore)
  ) {
    const normalized = clamp01(input.opportunityScore / 100);
    opportunityPts = normalized * CANDIDATE_SCORE_WEIGHTS.opportunity;
  }

  // ── 2. saturation (20점) — 신상=만점 (반전 정규화) ──────────────────────
  // saturationScore 0=신상=만점 20, 100=완전포화=0점.
  // (100 - saturationScore) / 100 비율로 정규화.
  // strategy 'AVOID' 시 분류는 강제 'Avoid' 하지만 점수 계산은 원래 비율 유지 — 점수와 분류 분리 정합.
  let saturationPts = 0;
  if (
    typeof input.saturationScore === 'number' &&
    Number.isFinite(input.saturationScore)
  ) {
    const normalized = clamp01((100 - input.saturationScore) / 100);
    saturationPts = normalized * CANDIDATE_SCORE_WEIGHTS.saturation;
  }

  // ── 3. trend (15점) — trendScore + momentum 평균 ────────────────────────
  // 둘 다 있으면 평균, 한쪽만 있으면 그 값, 둘 다 없으면 0 가산.
  // 자기합리화 회피: "momentum 만 있어도 trend 채워졌으니 0.5 중립" 차단 — momentum 단독 가산도 정합.
  let trendPts = 0;
  const trendComponents: number[] = [];
  if (typeof input.trendScore === 'number' && Number.isFinite(input.trendScore)) {
    trendComponents.push(clamp01(input.trendScore));
  }
  if (typeof input.momentum === 'number' && Number.isFinite(input.momentum)) {
    trendComponents.push(clamp01(input.momentum));
  }
  if (trendComponents.length > 0) {
    trendPts = mean(trendComponents) * CANDIDATE_SCORE_WEIGHTS.trend;
  }

  // ── 4. competition (10점) — 20+ = 0점, 0 = 만점 ──────────────────────────
  // R11-4 정합 동일 정규화 (competitionCount / 20). 결손 시 0 가산 (자료 부재).
  let competitionPts = 0;
  if (
    typeof input.competitionCount === 'number' &&
    Number.isFinite(input.competitionCount)
  ) {
    const normalized = clamp01(1 - input.competitionCount / 20);
    competitionPts = normalized * CANDIDATE_SCORE_WEIGHTS.competition;
  }

  // ── 5. adSpyMatch (10점) — 매칭 광고 평균 aiScore / 100 ──────────────────
  // 매칭 광고 0건 = 0점 (영감 자료 부재). N건 평균 [0, 100] → / 100 비율.
  let adSpyPts = 0;
  if (Array.isArray(input.matchedAdAiScores) && input.matchedAdAiScores.length > 0) {
    // NaN/Infinity 가드 — fail-safe.
    const valid = input.matchedAdAiScores.filter(
      (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (valid.length > 0) {
      const avg = mean(valid);
      const normalized = clamp01(avg / 100);
      adSpyPts = normalized * CANDIDATE_SCORE_WEIGHTS.adSpyMatch;
    }
  }

  // ── 6. rights (10점) — image + description 모두 CLEAR 시 만점 ───────────
  // 자기합리화 회피: "image 만 CLEAR 면 부분 점수 5 정도" 차단 — 사용자 명세 그대로 둘 다 CLEAR 필수.
  // 광고 가능 SKU 가드 (18 lock #4 정합) — 부분 점수는 분류 모호도 증가.
  let rightsPts = 0;
  if (
    input.imageRightsStatus === 'CLEAR' &&
    input.descriptionRightsStatus === 'CLEAR'
  ) {
    rightsPts = CANDIDATE_SCORE_WEIGHTS.rights;
  }

  // ── 합산 — 정수 [0, 100] clamp ───────────────────────────────────────────
  const totalRaw =
    opportunityPts + saturationPts + trendPts + competitionPts + adSpyPts + rightsPts;
  const aiSuccessScore = Math.max(0, Math.min(100, Math.round(totalRaw)));

  // ── 분류 — 점수 + saturation/rights 종합 ────────────────────────────────
  // **Avoid 강제** (점수 무관):
  //   - saturationStrategy === 'AVOID' (R14-4 정합)
  // **Winning 자격** (모두 충족):
  //   - aiSuccessScore >= 80
  //   - saturationStrategy in ['NEW', 'NICHE']
  //   - imageRightsStatus === 'CLEAR' && descriptionRightsStatus === 'CLEAR'
  // 외 점수 임계로 Promising/Watch 분류.
  const rightsBothClear =
    input.imageRightsStatus === 'CLEAR' && input.descriptionRightsStatus === 'CLEAR';
  const saturationFavorable =
    input.saturationStrategy === 'NEW' || input.saturationStrategy === 'NICHE';

  let classification: CandidateClassification;
  let winningEligible = false;
  let reason: string;

  if (input.saturationStrategy === 'AVOID') {
    // AVOID 분류 자동 — 점수 무관 (R14-4 사용자 명세).
    classification = 'AVOID';
    reason = 'saturation=AVOID 강제 분류 (시장 포화 — 진입 회피 권장)';
  } else if (aiSuccessScore < CLASSIFICATION_THRESHOLDS.WATCH_MIN) {
    classification = 'AVOID';
    reason = `aiSuccessScore=${aiSuccessScore} < ${CLASSIFICATION_THRESHOLDS.WATCH_MIN} (저점수)`;
  } else if (
    aiSuccessScore >= CLASSIFICATION_THRESHOLDS.WINNING_MIN &&
    saturationFavorable &&
    rightsBothClear
  ) {
    classification = 'WINNING';
    winningEligible = true;
    reason = `Winning 자격 충족 (점수=${aiSuccessScore} ≥ 80 + saturation=${input.saturationStrategy} + rights 둘 다 CLEAR)`;
  } else if (aiSuccessScore >= CLASSIFICATION_THRESHOLDS.PROMISING_MIN) {
    // 80+ 이지만 saturation/rights 미충족 시 Promising 강등 (자기합리화 회피).
    classification = 'PROMISING';
    if (aiSuccessScore >= CLASSIFICATION_THRESHOLDS.WINNING_MIN) {
      // Winning 점수지만 Winning 자격 부족 — 분류 라벨에 명시.
      const missing: string[] = [];
      if (!saturationFavorable) missing.push(`saturation=${input.saturationStrategy ?? 'undefined'} (NEW/NICHE 필요)`);
      if (!rightsBothClear) missing.push('rights 둘 다 CLEAR 필요');
      reason = `점수=${aiSuccessScore} ≥ 80 이나 Winning 미자격: ${missing.join(', ')}`;
    } else {
      reason = `aiSuccessScore=${aiSuccessScore} ≥ ${CLASSIFICATION_THRESHOLDS.PROMISING_MIN} (검수 추천)`;
    }
  } else {
    classification = 'WATCH';
    reason = `aiSuccessScore=${aiSuccessScore} ≥ ${CLASSIFICATION_THRESHOLDS.WATCH_MIN} (워치리스트 후보)`;
  }

  return {
    aiSuccessScore,
    classification,
    winningEligible,
    breakdown: {
      opportunity: Math.round(opportunityPts),
      saturation: Math.round(saturationPts),
      trend: Math.round(trendPts),
      competition: Math.round(competitionPts),
      adSpyMatch: Math.round(adSpyPts),
      rights: Math.round(rightsPts),
    },
    reason,
  };
}
