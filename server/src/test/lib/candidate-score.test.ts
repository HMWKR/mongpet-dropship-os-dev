/**
 * Candidate-level AI Success Score 단위 테스트 — R16-3 NEW-4 후보 수준 확장.
 *
 * **한서윤 (생성AI 엔지니어), 2026-05-24**.
 *
 * 검증 범위 (10 케이스):
 *   ① 가중치 합 = 100 (불변식 — opportunity 35 + saturation 20 + trend 15 + competition 10 + adSpy 10 + rights 10)
 *   ② 만점 시나리오 — 모든 시그널 최대 + saturation NEW + rights both CLEAR → 100 + WINNING + winningEligible
 *   ③ 결손 시그널 — opportunityScore 만 채우고 나머지 undefined → opportunity 부분 점수만 합산 + WATCH/PROMISING/AVOID 임계
 *   ④ saturation AVOID 강제 분류 — 점수 높아도 classification='AVOID' (사용자 명세)
 *   ⑤ saturation 반전 — saturationScore=0 (신상) → 20점 만점 / saturationScore=100 (포화) → 0점
 *   ⑥ rights 부분 CLEAR — image만 CLEAR + desc UNCLEAR → rights 보너스 0
 *   ⑦ trend 평균 — trendScore=0.6 + momentum=0.8 → 평균 0.7 × 15 = 10.5 ≈ 11
 *   ⑧ adSpyMatch 평균 — 매칭 광고 3건 평균 [80, 60, 100] → 평균 80 × 10/100 = 8
 *   ⑨ 80+ 점수 + rights 미충족 → Winning 미자격, PROMISING 강등 + reason에 "rights 둘 다 CLEAR 필요" 명시
 *   ⑩ 결손 모두 — 빈 입력 → 0점 + classification='AVOID' (저점수 < 40)
 *
 * **자기합리화 회피**: "가중치 합 검증 굳이 안 해도 됨" 차단 — 가중치 SSoT 변경 회귀 가드 필수.
 *   "AVOID 도 점수만 보면 OK" 차단 — 사용자 명세 분류 자동 강제.
 *   "rights 부분 CLEAR 면 5점 부분 인정" 차단 — 사용자 명세 둘 다 필요 (광고 가능 SKU 가드).
 */
import { describe, it, expect } from 'vitest';
import {
  calculateCandidateAiSuccessScore,
  CANDIDATE_SCORE_WEIGHTS,
  CLASSIFICATION_THRESHOLDS,
  type CandidateAiSuccessInput,
} from '../../lib/ai-success/candidate-score.js';

describe('calculateCandidateAiSuccessScore — R16-3 NEW-4 후보 수준', () => {
  // ── ① 가중치 합 100 (불변식) ─────────────────────────────────────────────
  it('① 가중치 합 = 100 (opportunity 35 + saturation 20 + trend 15 + competition 10 + adSpy 10 + rights 10)', () => {
    const sum =
      CANDIDATE_SCORE_WEIGHTS.opportunity +
      CANDIDATE_SCORE_WEIGHTS.saturation +
      CANDIDATE_SCORE_WEIGHTS.trend +
      CANDIDATE_SCORE_WEIGHTS.competition +
      CANDIDATE_SCORE_WEIGHTS.adSpyMatch +
      CANDIDATE_SCORE_WEIGHTS.rights;
    expect(sum).toBe(100);

    // 임계값 SSoT 도 정합 — Winning > Promising > Watch.
    expect(CLASSIFICATION_THRESHOLDS.WINNING_MIN).toBeGreaterThan(CLASSIFICATION_THRESHOLDS.PROMISING_MIN);
    expect(CLASSIFICATION_THRESHOLDS.PROMISING_MIN).toBeGreaterThan(CLASSIFICATION_THRESHOLDS.WATCH_MIN);
  });

  // ── ② 만점 시나리오 — 모든 시그널 최대 ───────────────────────────────────
  it('② 만점 — 모든 시그널 최대 + saturation NEW + rights both CLEAR → 100 + WINNING', () => {
    const input: CandidateAiSuccessInput = {
      opportunityScore: 100, // → 35점
      saturationScore: 0, // 신상 → 20점
      saturationStrategy: 'NEW',
      trendScore: 1.0, // → 15점
      momentum: 1.0,
      competitionCount: 0, // → 10점
      matchedAdAiScores: [100, 100], // 평균 100 → 10점
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    };
    const r = calculateCandidateAiSuccessScore(input);
    expect(r.aiSuccessScore).toBe(100);
    expect(r.classification).toBe('WINNING');
    expect(r.winningEligible).toBe(true);
    expect(r.breakdown.opportunity).toBe(35);
    expect(r.breakdown.saturation).toBe(20);
    expect(r.breakdown.trend).toBe(15);
    expect(r.breakdown.competition).toBe(10);
    expect(r.breakdown.adSpyMatch).toBe(10);
    expect(r.breakdown.rights).toBe(10);
    expect(r.reason).toContain('Winning');
  });

  // ── ③ 결손 시그널 — opportunityScore 만 ──────────────────────────────────
  it('③ opportunityScore=60 만 채움 + 나머지 결손 → opportunity 부분 점수만 (21점 ≈ WATCH 미달, AVOID)', () => {
    const input: CandidateAiSuccessInput = {
      opportunityScore: 60,
      // 나머지 undefined (saturation/trend/competition/adSpy/rights 모두 0 가산).
    };
    const r = calculateCandidateAiSuccessScore(input);
    // 60/100 × 35 = 21
    expect(r.aiSuccessScore).toBe(21);
    expect(r.breakdown.opportunity).toBe(21);
    expect(r.breakdown.saturation).toBe(0);
    expect(r.breakdown.trend).toBe(0);
    expect(r.breakdown.competition).toBe(0);
    expect(r.breakdown.adSpyMatch).toBe(0);
    expect(r.breakdown.rights).toBe(0);
    // 21 < WATCH_MIN(40) → AVOID 자동 분류.
    expect(r.classification).toBe('AVOID');
    expect(r.winningEligible).toBe(false);
  });

  // ── ④ saturation AVOID 강제 ──────────────────────────────────────────────
  it('④ saturationStrategy=AVOID → 점수 무관 classification=AVOID 강제', () => {
    const input: CandidateAiSuccessInput = {
      opportunityScore: 100,
      saturationScore: 80, // AVOID 범위 (R14-4 정합)
      saturationStrategy: 'AVOID',
      trendScore: 0.9,
      momentum: 0.9,
      competitionCount: 0,
      matchedAdAiScores: [90],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    };
    const r = calculateCandidateAiSuccessScore(input);
    // 점수는 그래도 높을 것이나 분류는 AVOID 강제.
    expect(r.aiSuccessScore).toBeGreaterThanOrEqual(60);
    expect(r.classification).toBe('AVOID');
    expect(r.winningEligible).toBe(false);
    expect(r.reason).toContain('AVOID');
  });

  // ── ⑤ saturation 반전 — 신상=만점 / 포화=0 ──────────────────────────────
  it('⑤ saturationScore 반전 — 0 (신상) → 20점 / 100 (포화) → 0점', () => {
    const baseInput: Partial<CandidateAiSuccessInput> = {
      opportunityScore: 0,
      saturationStrategy: 'NEW', // AVOID 강제 회피 (점수 차원 검증)
    };
    const newR = calculateCandidateAiSuccessScore({
      ...baseInput,
      saturationScore: 0,
    });
    expect(newR.breakdown.saturation).toBe(20);

    const saturatedR = calculateCandidateAiSuccessScore({
      ...baseInput,
      saturationScore: 100,
    });
    expect(saturatedR.breakdown.saturation).toBe(0);

    // 중간 값 50 → 10점.
    const midR = calculateCandidateAiSuccessScore({
      ...baseInput,
      saturationScore: 50,
    });
    expect(midR.breakdown.saturation).toBe(10);
  });

  // ── ⑥ rights 부분 CLEAR — image만 CLEAR → 보너스 0 ──────────────────────
  it('⑥ rights image만 CLEAR + desc UNCLEAR → rights 보너스 0 (광고 가능 SKU 가드)', () => {
    const input: CandidateAiSuccessInput = {
      opportunityScore: 80,
      saturationScore: 20,
      saturationStrategy: 'NEW',
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'UNCLEAR',
    };
    const r = calculateCandidateAiSuccessScore(input);
    expect(r.breakdown.rights).toBe(0);
    // Winning 미자격 (rights 둘 다 CLEAR 필요).
    expect(r.winningEligible).toBe(false);
    expect(r.classification).not.toBe('WINNING');
  });

  // ── ⑦ trend 평균 — trendScore + momentum ─────────────────────────────────
  it('⑦ trendScore=0.6 + momentum=0.8 → 평균 0.7 × 15 ≈ 11', () => {
    const input: CandidateAiSuccessInput = {
      trendScore: 0.6,
      momentum: 0.8,
    };
    const r = calculateCandidateAiSuccessScore(input);
    // (0.6 + 0.8) / 2 = 0.7 → 0.7 × 15 = 10.5 → round = 11.
    expect(r.breakdown.trend).toBe(11);

    // momentum 만 있어도 가산 (자기합리화 회피).
    const onlyMomentum = calculateCandidateAiSuccessScore({ momentum: 0.5 });
    expect(onlyMomentum.breakdown.trend).toBe(8); // 0.5 × 15 = 7.5 → 8

    // trendScore 만 있어도 가산.
    const onlyTrend = calculateCandidateAiSuccessScore({ trendScore: 1.0 });
    expect(onlyTrend.breakdown.trend).toBe(15);
  });

  // ── ⑧ adSpyMatch 평균 ────────────────────────────────────────────────────
  it('⑧ matchedAdAiScores=[80,60,100] → 평균 80 × 0.1 = 8 점', () => {
    const input: CandidateAiSuccessInput = {
      matchedAdAiScores: [80, 60, 100],
    };
    const r = calculateCandidateAiSuccessScore(input);
    // 평균 = (80+60+100)/3 = 80 → 80/100 × 10 = 8.
    expect(r.breakdown.adSpyMatch).toBe(8);

    // 빈 배열 = 0점 (영감 자료 부재).
    const emptyR = calculateCandidateAiSuccessScore({ matchedAdAiScores: [] });
    expect(emptyR.breakdown.adSpyMatch).toBe(0);

    // NaN/Infinity 가드.
    const withInvalid = calculateCandidateAiSuccessScore({
      matchedAdAiScores: [50, NaN, Infinity, 70],
    });
    // 유효 = [50, 70] → 평균 60 → 6점.
    expect(withInvalid.breakdown.adSpyMatch).toBe(6);
  });

  // ── ⑨ 80+ 점수 + rights 미충족 → PROMISING 강등 + reason 명시 ───────────
  it('⑨ 80+ 점수 + rights 미충족 → PROMISING 강등 + reason="rights 둘 다 CLEAR 필요"', () => {
    const input: CandidateAiSuccessInput = {
      opportunityScore: 100, // 35점
      saturationScore: 10, // 18점
      saturationStrategy: 'NEW',
      trendScore: 1.0,
      momentum: 1.0, // 15점
      competitionCount: 0, // 10점
      matchedAdAiScores: [90], // 9점
      // rights 미설정 → 0점 (둘 다 CLEAR 필요).
    };
    const r = calculateCandidateAiSuccessScore(input);
    // 35 + 18 + 15 + 10 + 9 + 0 = 87 ≥ 80 → Winning 점수 충족.
    expect(r.aiSuccessScore).toBeGreaterThanOrEqual(CLASSIFICATION_THRESHOLDS.WINNING_MIN);
    // 그러나 rights 미충족 → Winning 미자격 → PROMISING 강등.
    expect(r.classification).toBe('PROMISING');
    expect(r.winningEligible).toBe(false);
    expect(r.reason).toContain('rights 둘 다 CLEAR 필요');
  });

  // ── ⑩ 빈 입력 → 0점 + AVOID ──────────────────────────────────────────────
  it('⑩ 결손 모두 (빈 입력) → 0점 + classification=AVOID (저점수)', () => {
    const r = calculateCandidateAiSuccessScore({});
    expect(r.aiSuccessScore).toBe(0);
    expect(r.classification).toBe('AVOID');
    expect(r.winningEligible).toBe(false);
    expect(r.breakdown.opportunity).toBe(0);
    expect(r.breakdown.saturation).toBe(0);
    expect(r.breakdown.trend).toBe(0);
    expect(r.breakdown.competition).toBe(0);
    expect(r.breakdown.adSpyMatch).toBe(0);
    expect(r.breakdown.rights).toBe(0);
  });
});
