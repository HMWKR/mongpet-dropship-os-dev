/**
 * Mock 광고 spy 어댑터 단위 테스트 — R13-2 NEW-3.
 *
 * 검증 범위 (10 케이스):
 *   1. source = mock 식별자
 *   2. 풀 크기 20 (5 채널 × 4 광고)
 *   3. 결정적 출력 — 동일 query → 동일 결과
 *   4. source 필터 (FACEBOOK 만)
 *   5. category 필터 (APPAREL)
 *   6. newOnly 필터 (30% 비율 검증)
 *   7. minDaysActive 필터
 *   8. keyword 필터 (advertiser 매칭)
 *   9. limit clamp (max 100)
 *   10. velocity DESC 정렬 + 결정적 메트릭 범위
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MockAdsSpyAdapter } from '../../lib/ads-spy/mock.js';

describe('MockAdsSpyAdapter', () => {
  let adapter: MockAdsSpyAdapter;

  beforeEach(() => {
    adapter = new MockAdsSpyAdapter();
  });

  it('source = mock 식별자', () => {
    expect(adapter.source).toBe('mock');
  });

  it('필터 없음 → 풀 크기 20 (5 채널 × 4 광고)', async () => {
    const ads = await adapter.fetchAds({ limit: 100 });
    expect(ads.length).toBe(20);
    // 5 채널 모두 등장
    const channels = new Set(ads.map((a) => a.source));
    expect(channels.size).toBe(5);
  });

  it('결정적 출력 — 동일 query → 동일 externalAdId 순서', async () => {
    const a1 = await adapter.fetchAds({ limit: 20 });
    const a2 = await adapter.fetchAds({ limit: 20 });
    expect(a1.map((x) => x.externalAdId)).toEqual(a2.map((x) => x.externalAdId));
    expect(a1.map((x) => x.metrics.velocityScore)).toEqual(
      a2.map((x) => x.metrics.velocityScore),
    );
  });

  it('source=FACEBOOK 필터 → FACEBOOK 만 반환 (4건)', async () => {
    const ads = await adapter.fetchAds({ source: 'FACEBOOK', limit: 100 });
    expect(ads.length).toBe(4);
    for (const ad of ads) {
      expect(ad.source).toBe('FACEBOOK');
    }
  });

  it('category=APPAREL 필터 → categoryPath 에 APPAREL 포함만', async () => {
    const ads = await adapter.fetchAds({ category: 'APPAREL', limit: 100 });
    expect(ads.length).toBeGreaterThan(0);
    for (const ad of ads) {
      const upper = ad.categoryPath.map((p) => p.toUpperCase()).join('/');
      expect(upper).toContain('APPAREL');
    }
  });

  it('newOnly=true → 풀의 ~30% (idx % 7 < 2 → 6/20)', async () => {
    const ads = await adapter.fetchAds({ newOnly: true, limit: 100 });
    // idx 0,1,7,8,14,15 → 6건 신규
    expect(ads.length).toBe(6);
    for (const ad of ads) {
      expect(ad.metrics.isNewEntry).toBe(true);
    }
  });

  it('minDaysActive=30 필터 → activeDays >= 30 만', async () => {
    const ads = await adapter.fetchAds({ minDaysActive: 30, limit: 100 });
    for (const ad of ads) {
      expect(ad.metrics.activeDays).toBeGreaterThanOrEqual(30);
    }
  });

  it('keyword 필터 (advertiser 부분 매칭) — 빈 결과도 정상', async () => {
    // mock advertiser 풀에 '멍펫스튜디오' 존재
    const ads = await adapter.fetchAds({ keyword: '멍펫', limit: 100 });
    expect(ads.length).toBeGreaterThan(0);
    for (const ad of ads) {
      const hit =
        ad.copy.includes('멍펫') || ad.advertiserName.includes('멍펫');
      expect(hit).toBe(true);
    }
    // 매치 0 인 키워드 → 빈 배열
    const none = await adapter.fetchAds({ keyword: 'zzzzzzz-no-match', limit: 100 });
    expect(none.length).toBe(0);
  });

  it('limit clamp — limit=200 → 최대 100, limit=-5 → 최소 1', async () => {
    const big = await adapter.fetchAds({ limit: 200 });
    // 풀이 20 이므로 어차피 20 이지만, clamp 동작 자체는 limit 인자 검증
    expect(big.length).toBeLessThanOrEqual(100);
    expect(big.length).toBeLessThanOrEqual(20);
    const tiny = await adapter.fetchAds({ limit: -5 });
    expect(tiny.length).toBeGreaterThanOrEqual(1);
  });

  it('velocity DESC 정렬 + 메트릭 모두 결정적 범위', async () => {
    const ads = await adapter.fetchAds({ limit: 100 });
    // velocity 내림차순
    for (let i = 1; i < ads.length; i += 1) {
      expect(ads[i - 1]!.metrics.velocityScore).toBeGreaterThanOrEqual(
        ads[i]!.metrics.velocityScore,
      );
    }
    for (const ad of ads) {
      // velocityScore 범위 0.2 ~ 0.95
      expect(ad.metrics.velocityScore).toBeGreaterThanOrEqual(0.2);
      expect(ad.metrics.velocityScore).toBeLessThanOrEqual(0.95);
      // engagementRate 범위 0.01 ~ 0.12
      expect(ad.metrics.engagementRate!).toBeGreaterThanOrEqual(0.01);
      expect(ad.metrics.engagementRate!).toBeLessThanOrEqual(0.12);
      // activeDays 범위 1 ~ 90
      expect(ad.metrics.activeDays).toBeGreaterThanOrEqual(1);
      expect(ad.metrics.activeDays).toBeLessThanOrEqual(90);
      // categoryPath 비어있지 않음
      expect(ad.categoryPath.length).toBeGreaterThan(0);
    }
  });
});
