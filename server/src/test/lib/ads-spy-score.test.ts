/**
 * AI Success Score 단위 테스트 — R13-2 NEW-4 일부 통합.
 *
 * 검증 범위 (5 케이스):
 *   1. 가중치 합 100 (불변식)
 *   2. 만점 시나리오 — 모든 시그널 최대 + 펫 카테고리 + new
 *   3. 비펫 카테고리 → categoryFit 부분점수 5
 *   4. activeDays < 7 → 0점 가산 (조기 종료 광고 차단)
 *   5. 결손값 fail-safe (engagement undefined → 0 가산, 다른 가중치만 합산)
 */
import { describe, it, expect } from 'vitest';
import { calculateAiScore, SCORE_WEIGHTS } from '../../lib/ads-spy/score.js';
import type { ExternalAd } from '../../lib/ads-spy/types.js';

const baseAd: ExternalAd = {
  source: 'FACEBOOK',
  externalAdId: 'mock-FACEBOOK-0',
  advertiserName: '멍펫스튜디오',
  copy: '신상 펫 패딩',
  imageUrl: 'https://image.example.test/main.jpg',
  ctaText: '지금 구매',
  landingUrl: 'https://example.test/ad',
  firstSeen: new Date('2026-05-01T00:00:00Z'),
  lastSeen: new Date('2026-05-23T00:00:00Z'),
  metrics: {
    impressionsEstimate: 100000,
    engagementRate: 0.05,
    activeDays: 30,
    isNewEntry: false,
    velocityScore: 0.7,
  },
  categoryPath: ['DOG', 'APPAREL'],
};

describe('calculateAiScore — AI Success Score 정합', () => {
  it('가중치 합 = 100 (불변식 — velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10)', () => {
    const sum =
      SCORE_WEIGHTS.velocity +
      SCORE_WEIGHTS.engagement +
      SCORE_WEIGHTS.activeDays +
      SCORE_WEIGHTS.categoryFit +
      SCORE_WEIGHTS.newEntry;
    expect(sum).toBe(100);
  });

  it('만점 시나리오 — 모든 시그널 최대 + 펫 카테고리 + new → 100', () => {
    const ad: ExternalAd = {
      ...baseAd,
      metrics: {
        impressionsEstimate: 500000,
        engagementRate: 0.12, // 만점
        activeDays: 90,        // 만점
        isNewEntry: true,      // +10
        velocityScore: 1.0,    // 만점 (30)
      },
      categoryPath: ['DOG', 'HARNESS'], // 펫 매칭 → +15
    };
    const score = calculateAiScore(ad);
    // 30 + 25 + 20 + 15 + 10 = 100
    expect(score).toBe(100);
  });

  it('비펫 카테고리 → categoryFit 부분점수 5 (완전 0 회피)', () => {
    const ad: ExternalAd = {
      ...baseAd,
      categoryPath: ['ELECTRONICS', 'PHONE'],
      metrics: {
        ...baseAd.metrics,
        velocityScore: 0, // 0점
        engagementRate: 0, // 0점
        activeDays: 0,    // 0점
        isNewEntry: false, // 0점
      },
    };
    const score = calculateAiScore(ad);
    // categoryFit 부분점수 5 만 남음
    expect(score).toBe(5);
  });

  it('activeDays < 7 → 0점 가산 (조기 종료/노이즈 광고 차단)', () => {
    const ad: ExternalAd = {
      ...baseAd,
      metrics: {
        ...baseAd.metrics,
        activeDays: 3, // 7일 미만
        velocityScore: 0,
        engagementRate: 0,
        isNewEntry: false,
      },
      categoryPath: ['DOG', 'APPAREL'], // categoryFit 15
    };
    const score = calculateAiScore(ad);
    // categoryFit 15 만 남음 (activeDays 0점, 다른 시그널 0점)
    expect(score).toBe(15);
  });

  it('결손값 fail-safe — engagement undefined 시 0 가산 (다른 가중치만 합산)', () => {
    const ad: ExternalAd = {
      ...baseAd,
      metrics: {
        // engagementRate 누락 (undefined)
        impressionsEstimate: undefined,
        activeDays: 90, // 만점 20
        isNewEntry: true, // +10
        velocityScore: 1.0, // 만점 30
      },
      categoryPath: ['DOG', 'APPAREL'], // +15
    };
    const score = calculateAiScore(ad);
    // 30 + 0(engagement) + 20 + 15 + 10 = 75
    expect(score).toBe(75);
  });
});
