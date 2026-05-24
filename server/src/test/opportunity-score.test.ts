/**
 * Opportunity Score 단위 테스트 — Module A scoring (점진 검증).
 *
 * **R12 (2026-05-24, 송민호)** — 채널 수수료 통합 후 기존 입력 시그니처 호환성:
 *   - 본 테스트는 *순수 마진 정규화 (수수료 0 가정)* 시맨틱 회귀 가드라 channel='OWN' (자사몰, 수수료 0%)
 *     명시 — default 채널(NAVER 5.85%) 변경 없이 본 라운드 시점의 *수식 회귀* 만 가드.
 *   - 채널 수수료 영향 검증은 별도 `lib/opportunity-score-channel-fee.test.ts` 가 담당 (R12 신규).
 */
import { describe, it, expect } from 'vitest';
import { computeOpportunityScore } from '../lib/opportunity-score.js';

describe('computeOpportunityScore', () => {
  it('마진 50% + 트렌드 높음 + 경쟁 적음 + 사이즈 + KC → 고점수 HIGH', () => {
    const r = computeOpportunityScore({
      marginRate: 0.5,
      trendScore: 0.8,
      competitionCount: 2,
      hasSizeChart: true,
      hasKcInfo: true,
      channel: 'OWN', // R12 — 자사몰(수수료 0) 가정으로 기존 시맨틱 보존
    });
    expect(r.score).toBeGreaterThan(80);
    expect(r.confidence).toBe('HIGH');
    expect(r.marginRate).toBe(0.5);
  });

  it('마진 0 + 데이터 부족 → 저점수 LOW', () => {
    const r = computeOpportunityScore({ marginRate: 0, hasSizeChart: false, channel: 'OWN' });
    expect(r.score).toBeLessThan(30);
    expect(r.confidence).toBe('LOW');
    expect(r.breakdown.margin).toBe(0);
    expect(r.breakdown.sizeChart).toBe(0);
  });

  it('마진 정규화: 50%가 만점(40) — 자사몰(수수료 0) 기준', () => {
    const full = computeOpportunityScore({ marginRate: 0.5, hasSizeChart: false, channel: 'OWN' });
    expect(full.breakdown.margin).toBe(40);
    const half = computeOpportunityScore({ marginRate: 0.25, hasSizeChart: false, channel: 'OWN' });
    expect(half.breakdown.margin).toBe(20);
    // 50% 초과는 만점 유지 (clamp)
    const over = computeOpportunityScore({ marginRate: 1.0, hasSizeChart: false, channel: 'OWN' });
    expect(over.breakdown.margin).toBe(40);
  });

  it('사이즈표 보유 시 sizeChart 15, 없으면 0', () => {
    const withChart = computeOpportunityScore({ marginRate: 0.4, hasSizeChart: true, channel: 'OWN' });
    expect(withChart.breakdown.sizeChart).toBe(15);
    const without = computeOpportunityScore({ marginRate: 0.4, hasSizeChart: false, channel: 'OWN' });
    expect(without.breakdown.sizeChart).toBe(0);
  });

  it('데이터 없는 경쟁은 중립(10)', () => {
    const r = computeOpportunityScore({ marginRate: 0.4, hasSizeChart: false, channel: 'OWN' });
    expect(r.breakdown.competition).toBe(10);
  });

  it('confidence: 데이터 2개 MEDIUM, 3개+ HIGH, <2 LOW', () => {
    expect(computeOpportunityScore({ marginRate: 0.4, hasSizeChart: false, channel: 'OWN' }).confidence).toBe('LOW');
    expect(
      computeOpportunityScore({ marginRate: 0.4, trendScore: 0.5, hasSizeChart: true, channel: 'OWN' }).confidence,
    ).toBe('MEDIUM');
    expect(
      computeOpportunityScore({
        marginRate: 0.4,
        trendScore: 0.5,
        competitionCount: 3,
        hasSizeChart: true,
        channel: 'OWN',
      }).confidence,
    ).toBe('HIGH');
  });

  it('음수 marginRate → throw', () => {
    expect(() => computeOpportunityScore({ marginRate: -0.1, hasSizeChart: false })).toThrow();
  });

  it('breakdown 합 = score (4 가중치 합산, feeRate/effectiveMarginRate 는 메타라 제외)', () => {
    const r = computeOpportunityScore({
      marginRate: 0.4,
      trendScore: 0.6,
      competitionCount: 5,
      hasSizeChart: true,
      channel: 'OWN',
    });
    // R12 — breakdown 에 feeRate / effectiveMarginRate 추가됐으나 *부분 점수* 합은 4 가중치만 (40/25/20/15)
    const sum =
      r.breakdown.margin + r.breakdown.trend + r.breakdown.competition + r.breakdown.sizeChart;
    expect(sum).toBe(r.score);
  });
});
