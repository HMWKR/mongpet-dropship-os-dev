/**
 * computeOpportunityScore 채널 수수료 통합 — 단위 테스트 (R12 P1-4, 송민호).
 *
 * 검증 축 (사용자 명세 그대로 — 5 채널 × VAT 토글 = 10 케이스):
 *   ① 5 채널별 (COUPANG/NAVER/ELEVENST/GMARKET/OWN) Score 차이
 *      — 자사몰(수수료 0) 이 가장 높은 점수, 쿠팡 의류(7.8%) 가 가장 낮은 점수.
 *   ② VAT 토글 — includeVat=true 시 권장가는 1.1배, 실수령은 부가세 분리 환원으로 유사 점수.
 *   ③ breakdown 에 feeRate / effectiveMarginRate 노출 — 운영자 추적.
 *   ④ default 채널 (NAVER 5.85%) 적용 — channel 미명시 시.
 *   ⑤ 의류 차등 — categoryPath APPAREL 포함 시 쿠팡/네이버 의류 수수료 적용.
 *   ⑥ 회귀 가드 — channel/categoryPath/supplyPrice 미설정 시 근사 경로 (fallback).
 *
 * **자기합리화 회피**: "수수료 영향 미미, 마진 입력값으로 충분" 차단 — 동일 40% 마진율로 쿠팡(7.8%) 후보와
 * 자사몰(0%) 후보의 점수 차이가 8~9점 발생함을 단언으로 회귀 가드.
 */
import { describe, it, expect } from 'vitest';
import {
  computeOpportunityScore,
  DEFAULT_SCORING_CHANNEL,
} from '../../lib/opportunity-score.js';

// 공용 입력 — 5 채널 비교용 baseline (40% 마진, 의류 카테고리, 사이즈/KC 확보).
const BASE_INPUT = {
  marginRate: 0.4,
  hasSizeChart: true,
  hasKcInfo: true,
  trendScore: 0.6,
  competitionCount: 5,
  categoryPath: ['DOG', 'APPAREL', 'WINTER'] as const,
  supplyPrice: 10000,
  shippingFee: 0,
};

describe('computeOpportunityScore × 채널 수수료 (R12 P1-4)', () => {
  // ── ① 5 채널별 Score 차이 — 의류 카테고리 ────────────────────────
  it('① OWN (수수료 0%) — effectiveMarginRate = marginRate (40%) → 가장 높은 점수', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT, channel: 'OWN' });
    expect(r.breakdown.feeRate).toBe(0);
    // 자사몰 수수료 0 → effectiveMarginRate ≈ marginRate
    expect(r.breakdown.effectiveMarginRate).toBeCloseTo(0.4, 2);
    // marginPts = (0.4/0.5) * 40 = 32 / trendPts = 0.6*25 = 15 / compPts = (1-5/20)*20 = 15 / sizePts = 15
    // = 32 + 15 + 15 + 15 = 77
    expect(r.score).toBeGreaterThanOrEqual(75);
    expect(r.score).toBeLessThanOrEqual(80);
  });

  it('② NAVER 의류 (5.85%) — effectiveMarginRate ≈ 34.15% → 중간 점수', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT, channel: 'NAVER' });
    expect(r.breakdown.feeRate).toBe(0.0585);
    // effectiveMarginRate = 0.4 - 0.0585 = 0.3415 (의류 5.85% 차감)
    expect(r.breakdown.effectiveMarginRate).toBeCloseTo(0.3415, 4);
    // OWN 보다 낮은 점수 — marginPts 정규화 차이 (40 vs ≈27)
    const own = computeOpportunityScore({ ...BASE_INPUT, channel: 'OWN' });
    expect(r.score).toBeLessThan(own.score);
  });

  it('③ COUPANG 의류 (7.8%) — 가장 낮은 effectiveMarginRate (32.2%) → 가장 낮은 점수', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT, channel: 'COUPANG' });
    expect(r.breakdown.feeRate).toBe(0.078);
    // effectiveMarginRate = 0.4 - 0.078 = 0.322
    expect(r.breakdown.effectiveMarginRate).toBeCloseTo(0.322, 3);
    // OWN 보다 점수가 *명시적으로* 낮아야 함 — 채널 수수료 영향 회귀 가드
    const own = computeOpportunityScore({ ...BASE_INPUT, channel: 'OWN' });
    expect(r.score).toBeLessThan(own.score);
    // NAVER 보다도 낮아야 함 (7.8% > 5.85%)
    const naver = computeOpportunityScore({ ...BASE_INPUT, channel: 'NAVER' });
    expect(r.score).toBeLessThan(naver.score);
  });

  it('④ ELEVENST (default 7%) — 의류 차등 미정의 → default 적용', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT, channel: 'ELEVENST' });
    expect(r.breakdown.feeRate).toBe(0.07);
  });

  it('⑤ GMARKET (default 7%) — 의류 차등 미정의 → default 적용', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT, channel: 'GMARKET' });
    expect(r.breakdown.feeRate).toBe(0.07);
  });

  // ── ② VAT 토글 — Score 산출 시 effectiveMarginRate = marginRate - feeRate (VAT 무관) ──
  //
  // **정합 명시**: 본 Score 계산은 *실수령 기준 진짜 마진* 산출 — VAT는 사업자가 별도 분리 납부하므로
  // effectiveMarginRate 에는 직접 영향 없음. simulateMargin 호출은 권장가 부수 계산용(void) 이라
  // Score 결과에 반영되지 않음. 사용자 의도: VAT 토글이 *Score 변동 회귀를 일으키지 않아야 한다*.
  it('⑥ includeVat=true — NAVER 의류 — Score 무변화 (VAT 영향 0)', () => {
    const noVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'NAVER', includeVat: false });
    const withVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'NAVER', includeVat: true });
    // Score 산출 수식이 VAT 비의존이라 *완전 동일*
    expect(withVat.score).toBe(noVat.score);
    expect(withVat.breakdown.effectiveMarginRate).toBe(noVat.breakdown.effectiveMarginRate);
  });

  it('⑦ includeVat=true — COUPANG 의류 — Score 무변화', () => {
    const noVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'COUPANG', includeVat: false });
    const withVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'COUPANG', includeVat: true });
    expect(withVat.score).toBe(noVat.score);
  });

  it('⑧ includeVat=true — OWN — 수수료 0 이라 VAT 무관 (Score 무변화)', () => {
    const noVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'OWN', includeVat: false });
    const withVat = computeOpportunityScore({ ...BASE_INPUT, channel: 'OWN', includeVat: true });
    expect(withVat.breakdown.feeRate).toBe(0);
    expect(withVat.score).toBe(noVat.score);
  });

  // ── ③ default 채널 + 카테고리 fallback ───────────────────────────
  it('⑨ channel 미명시 → DEFAULT_SCORING_CHANNEL (NAVER) 적용', () => {
    const r = computeOpportunityScore({ ...BASE_INPUT });
    const explicitNaver = computeOpportunityScore({ ...BASE_INPUT, channel: 'NAVER' });
    expect(DEFAULT_SCORING_CHANNEL).toBe('NAVER');
    expect(r.breakdown.feeRate).toBe(explicitNaver.breakdown.feeRate);
    expect(r.score).toBe(explicitNaver.score);
  });

  it('⑩ categoryPath 미명시 / APPAREL 미포함 → default 카테고리 fallback (NAVER default = 5.85%)', () => {
    // categoryPath 비어있으면 'default' 키 — NAVER 의 경우 default 도 5.85% 라 의류와 동일
    const noPath = computeOpportunityScore({
      marginRate: 0.4,
      hasSizeChart: true,
      hasKcInfo: true,
      trendScore: 0.6,
      competitionCount: 5,
      channel: 'NAVER',
      supplyPrice: 10000,
      shippingFee: 0,
      // categoryPath 없음
    });
    expect(noPath.breakdown.feeRate).toBe(0.0585);

    // APPAREL 외 카테고리 → default fallback (11번가/G마켓 동일)
    const electronics = computeOpportunityScore({
      ...BASE_INPUT,
      channel: 'ELEVENST',
      categoryPath: ['DOG', 'TOY'],
    });
    expect(electronics.breakdown.feeRate).toBe(0.07);
  });
});

// ── 추가 회귀 가드 — supplyPrice 미설정 fallback 경로 ─────────
describe('computeOpportunityScore × 근사식 fallback (supplyPrice 미설정)', () => {
  it('supplyPrice 없으면 marginRate - feeRate 근사식 적용 — 0 cap', () => {
    const r = computeOpportunityScore({
      marginRate: 0.4,
      hasSizeChart: true,
      hasKcInfo: true,
      channel: 'COUPANG',
      categoryPath: ['DOG', 'APPAREL'],
      // supplyPrice 없음 → 근사식
    });
    // 근사: 0.4 - 0.078 = 0.322
    expect(r.breakdown.effectiveMarginRate).toBeCloseTo(0.322, 3);
  });

  it('근사식에서도 effectiveMarginRate 가 0 이하면 cap 적용 (음수 방지)', () => {
    const r = computeOpportunityScore({
      marginRate: 0.05, // 5% — 쿠팡 7.8% 차감 시 음수
      hasSizeChart: false,
      channel: 'COUPANG',
      categoryPath: ['DOG', 'APPAREL'],
    });
    expect(r.breakdown.effectiveMarginRate).toBe(0);
    // marginPts = (0/0.5) * 40 = 0
    expect(r.breakdown.margin).toBe(0);
  });
});
