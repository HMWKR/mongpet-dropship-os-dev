/**
 * computeOpportunityScore × saturation 통합 테스트 — R14-4 NEW-6.
 *
 * 검증 범위 (5 케이스):
 *   ① saturationScore 명시 → breakdown.saturationScore + strategy 채워짐.
 *   ② entryStrategy='AVOID' → confidence 강제 LOW (점수 무관).
 *   ③ saturationScore=85 → 자동 strategy='AVOID' → confidence LOW.
 *   ④ saturationScore 미설정 → breakdown.saturationScore = undefined (회귀 안전).
 *   ⑤ enrichment 비동기 — SaturationAdapter 호출 후 saturationScore 자동 채움.
 *
 * **자기합리화 회피**: "saturation 영향 점수만 보면 OK" 차단 — AVOID 시 confidence LOW 강제로
 *   운영자 UI 가 *경고* 시각화. classifyStrategy SSoT 일치도 단언.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  computeOpportunityScore,
  computeOpportunityScoreWithEnrichment,
} from '../../lib/opportunity-score.js';
import type { TrendAdapter } from '../../lib/trends/types.js';
import type { CompetitionAdapter } from '../../lib/competition/types.js';
import type { SaturationAdapter } from '../../lib/saturation/types.js';

describe('computeOpportunityScore × saturation (R14-4 NEW-6)', () => {
  // ── ① saturationScore 명시 → breakdown 노출 ────────────────────────────
  it('① saturationScore 명시 → breakdown.saturationScore + strategy 채워짐', () => {
    const r = computeOpportunityScore({
      marginRate: 0.4,
      hasSizeChart: true,
      channel: 'OWN',
      saturationScore: 25, // NEW 범위
    });
    expect(r.breakdown.saturationScore).toBe(25);
    expect(r.breakdown.strategy).toBe('NEW');
  });

  // ── ② entryStrategy AVOID → confidence LOW 강제 ─────────────────────────
  it('② entryStrategy=AVOID 명시 → confidence 강제 LOW (점수 높아도)', () => {
    const r = computeOpportunityScore({
      marginRate: 0.5, // 마진 만점 가까이
      trendScore: 0.9, // 트렌드 만점
      competitionCount: 1, // 경쟁 거의 0
      hasSizeChart: true,
      hasKcInfo: true,
      channel: 'OWN',
      entryStrategy: 'AVOID', // AVOID 강제
    });
    // 점수 자체는 높을 것이나 confidence 는 LOW
    expect(r.score).toBeGreaterThan(80);
    expect(r.confidence).toBe('LOW');
    expect(r.breakdown.strategy).toBe('AVOID');
  });

  // ── ③ saturationScore=85 → 자동 AVOID → confidence LOW ─────────────────
  it('③ saturationScore=85 → 자동 strategy=AVOID → confidence LOW', () => {
    const r = computeOpportunityScore({
      marginRate: 0.4,
      trendScore: 0.7,
      competitionCount: 3,
      hasSizeChart: true,
      hasKcInfo: true,
      channel: 'OWN',
      saturationScore: 85, // AVOID 범위 (75+)
    });
    expect(r.breakdown.strategy).toBe('AVOID');
    expect(r.confidence).toBe('LOW');
    // saturationScore breakdown 에 노출
    expect(r.breakdown.saturationScore).toBe(85);
  });

  // ── ④ saturationScore 미설정 → undefined 영속 (회귀 안전) ───────────────
  it('④ saturationScore 미설정 → breakdown.saturationScore/strategy 모두 undefined', () => {
    const r = computeOpportunityScore({
      marginRate: 0.4,
      trendScore: 0.5,
      hasSizeChart: true,
      channel: 'OWN',
    });
    expect(r.breakdown.saturationScore).toBeUndefined();
    expect(r.breakdown.strategy).toBeUndefined();
    // confidence 는 정상 산출 (LOW 강제 X)
    expect(r.confidence).not.toBe('LOW'); // 트렌드 + 사이즈 = 2 → MEDIUM
  });

  // ── ⑤ enrichment 비동기 — SaturationAdapter 호출 후 자동 채움 ──────────
  it('⑤ enrichment — SaturationAdapter 호출 후 saturationScore 자동 채움', async () => {
    const stubTrend: TrendAdapter = {
      source: 'mock',
      fetchTrend: vi.fn().mockResolvedValue({
        keyword: '강아지 패딩',
        trendScore: 0.7,
        momentum: 0.6,
        monthly: [],
        seasonality: 0.6,
        collectedAt: new Date(),
      }),
    };
    const stubCompetition: CompetitionAdapter = {
      source: 'mock',
      findMatches: vi.fn().mockResolvedValue([{ marketName: 'A', matchUrl: '', price: 1, similarity: 0.9 }]),
    };
    const stubSaturation: SaturationAdapter = {
      source: 'mock',
      calculate: vi.fn().mockResolvedValue({
        saturationScore: 70,
        competitorCount: 50,
        newEntrantsLast6m: 5,
        hhi: 5500,
        priceStdDev: 4000,
        strategy: 'COMPETITIVE',
        collectedAt: new Date(),
      }),
    };

    const r = await computeOpportunityScoreWithEnrichment(
      { marginRate: 0.4, hasSizeChart: true, channel: 'OWN' },
      { keyword: '강아지 패딩', categoryPath: ['DOG', 'APPAREL'] },
      { trend: stubTrend, competition: stubCompetition, saturation: stubSaturation },
    );

    // saturation 어댑터가 호출되었고 결과가 enrichment + breakdown 에 반영
    expect(stubSaturation.calculate).toHaveBeenCalled();
    expect(r.enrichment.saturationUsed).toBe(true);
    expect(r.enrichment.competitorCount).toBe(50);
    expect(r.enrichment.hhi).toBe(5500);
    expect(r.enrichment.saturationSource).toBe('mock');
    expect(r.breakdown.saturationScore).toBe(70);
    expect(r.breakdown.strategy).toBe('COMPETITIVE');
  });

  // ── 보너스: SaturationAdapter 미주입 → 회귀 안전 (기존 호출자) ─────────
  it('⑥ enrichment — saturation 어댑터 미주입 → 회귀 안전', async () => {
    const stubTrend: TrendAdapter = {
      source: 'mock',
      fetchTrend: vi.fn().mockResolvedValue(null), // 빈 결과 → trendScore undefined
    };
    const stubCompetition: CompetitionAdapter = {
      source: 'mock',
      findMatches: vi.fn().mockResolvedValue([]),
    };

    const r = await computeOpportunityScoreWithEnrichment(
      { marginRate: 0.4, hasSizeChart: true, channel: 'OWN' },
      { keyword: '강아지 패딩', categoryPath: ['DOG', 'APPAREL'] },
      { trend: stubTrend, competition: stubCompetition },
    );

    // saturation 미주입 → saturationUsed false, breakdown.saturationScore undefined
    expect(r.enrichment.saturationUsed).toBe(false);
    expect(r.breakdown.saturationScore).toBeUndefined();
    expect(r.breakdown.strategy).toBeUndefined();
  });

  // ── 보너스: SaturationAdapter throw → fail-safe (점수 계산 진행) ────
  it('⑦ enrichment — saturation 어댑터 throw → catch 흡수 + 점수 계산 진행', async () => {
    const stubTrend: TrendAdapter = {
      source: 'mock',
      fetchTrend: vi.fn().mockResolvedValue(null),
    };
    const stubCompetition: CompetitionAdapter = {
      source: 'mock',
      findMatches: vi.fn().mockResolvedValue([]),
    };
    const failingSaturation: SaturationAdapter = {
      source: 'mock',
      calculate: vi.fn().mockRejectedValue(new Error('네이버 API 장애')),
    };

    const r = await computeOpportunityScoreWithEnrichment(
      { marginRate: 0.4, hasSizeChart: true, channel: 'OWN' },
      { keyword: '강아지 패딩', categoryPath: ['DOG', 'APPAREL'] },
      { trend: stubTrend, competition: stubCompetition, saturation: failingSaturation },
    );

    // 어댑터 throw 흡수 → saturationUsed false 유지
    expect(r.enrichment.saturationUsed).toBe(false);
    expect(r.breakdown.saturationScore).toBeUndefined();
    // 점수 계산은 정상 진행
    expect(r.score).toBeGreaterThan(0);
  });
});
