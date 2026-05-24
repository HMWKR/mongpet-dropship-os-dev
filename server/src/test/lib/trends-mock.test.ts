/**
 * Mock 트렌드 어댑터 단위 테스트 — R11-4 P1-6.
 *
 * 검증 범위:
 *   1. 펫 의류 시즌성 — 후드/패딩 → 가을·겨울 피크 → seasonality 강함 + nextPeakMonth 채워짐.
 *   2. 하네스 → 봄·여름 피크 → seasonality 강함 + 다른 nextPeakMonth.
 *   3. 사계절 키워드 (신발/액세서리) → seasonality 약함 → nextPeakMonth undefined.
 *   4. 결정적 출력 — 동일 입력 → 동일 trendScore/momentum/monthly.
 *   5. 빈 키워드 → null (fail-safe).
 *   6. monthly.length === 12.
 *   7. 모든 점수 [0, 1] clamp.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MockTrendAdapter } from '../../lib/trends/mock.js';
import type { TrendResult } from '../../lib/trends/types.js';

describe('MockTrendAdapter', () => {
  let adapter: MockTrendAdapter;

  beforeEach(() => {
    adapter = new MockTrendAdapter();
  });

  it('source = mock', () => {
    expect(adapter.source).toBe('mock');
  });

  it('패딩 키워드 → 강한 시즌성 (가을·겨울 피크) + nextPeakMonth 채움', async () => {
    const r = await adapter.fetchTrend('강아지 패딩 코트', 'DOG/APPAREL/WINTER');
    expect(r).not.toBeNull();
    const result = r as TrendResult;
    expect(result.seasonality).toBeGreaterThan(0.4);
    expect(result.nextPeakMonth).toBeDefined();
    // YYYY-MM-DD 형식 검증
    expect(result.nextPeakMonth).toMatch(/^\d{4}-\d{2}-01$/);
    // 가을·겨울 피크 — 다음 피크는 9~12월 또는 1월 중 하나
    const peakMonth = parseInt(result.nextPeakMonth!.slice(5, 7), 10);
    expect([9, 10, 11, 12, 1]).toContain(peakMonth);
  });

  it('하네스 키워드 → 봄·여름 피크 (4~7월)', async () => {
    const r = await adapter.fetchTrend('반려견 하네스', 'DOG/HARNESS');
    expect(r).not.toBeNull();
    const result = r as TrendResult;
    expect(result.seasonality).toBeGreaterThan(0.4);
    expect(result.nextPeakMonth).toBeDefined();
    const peakMonth = parseInt(result.nextPeakMonth!.slice(5, 7), 10);
    expect([4, 5, 6, 7]).toContain(peakMonth);
  });

  it('사계절 키워드 (신발) → 약한 시즌성 → nextPeakMonth undefined', async () => {
    const r = await adapter.fetchTrend('강아지 신발', 'DOG/ACCESSORY/SHOES');
    expect(r).not.toBeNull();
    const result = r as TrendResult;
    expect(result.seasonality).toBeLessThan(0.5);
    expect(result.nextPeakMonth).toBeUndefined();
  });

  it('결정적 출력 — 동일 입력 → 동일 trendScore/momentum/monthly.length', async () => {
    const r1 = await adapter.fetchTrend('강아지 패딩', 'DOG/APPAREL');
    const r2 = await adapter.fetchTrend('강아지 패딩', 'DOG/APPAREL');
    expect(r1!.trendScore).toBe(r2!.trendScore);
    expect(r1!.momentum).toBe(r2!.momentum);
    expect(r1!.seasonality).toBe(r2!.seasonality);
    expect(r1!.monthly.length).toBe(r2!.monthly.length);
    // 월별 volume 도 결정적
    for (let i = 0; i < r1!.monthly.length; i += 1) {
      expect(r1!.monthly[i]!.volume).toBe(r2!.monthly[i]!.volume);
    }
  });

  it('빈 키워드 → null (fail-safe)', async () => {
    expect(await adapter.fetchTrend('')).toBeNull();
    expect(await adapter.fetchTrend('   ')).toBeNull();
  });

  it('monthly.length === 12 (지난 12개월)', async () => {
    const r = await adapter.fetchTrend('강아지 패딩');
    expect(r!.monthly.length).toBe(12);
    // 모든 month 가 YYYY-MM 형식
    for (const m of r!.monthly) {
      expect(m.month).toMatch(/^\d{4}-\d{2}$/);
      expect(m.volume).toBeGreaterThanOrEqual(0);
    }
  });

  it('모든 정규화 점수가 [0, 1] 범위', async () => {
    const r = await adapter.fetchTrend('강아지 우비');
    expect(r!.trendScore).toBeGreaterThanOrEqual(0);
    expect(r!.trendScore).toBeLessThanOrEqual(1);
    expect(r!.momentum).toBeGreaterThanOrEqual(0.3);
    expect(r!.momentum).toBeLessThanOrEqual(0.9);
    expect(r!.seasonality).toBeGreaterThanOrEqual(0);
    expect(r!.seasonality).toBeLessThanOrEqual(1);
  });

  it('throw 안 함 — 특수문자/이모지 키워드도 정상 처리', async () => {
    await expect(adapter.fetchTrend('🐕 강아지 패딩 ⭐')).resolves.not.toBeNull();
    await expect(adapter.fetchTrend('!@#$%^&*()')).resolves.not.toBeNull();
  });

  it('카테고리 미지정 → 키워드만으로 시즌성 추론', async () => {
    const r = await adapter.fetchTrend('강아지 패딩');
    expect(r).not.toBeNull();
    expect(r!.seasonality).toBeGreaterThan(0.4);
  });

  it('collectedAt 은 호출 시점 (다른 모든 필드는 결정적, collectedAt 만 변화)', async () => {
    const r1 = await adapter.fetchTrend('강아지 패딩');
    await new Promise((res) => setTimeout(res, 5));
    const r2 = await adapter.fetchTrend('강아지 패딩');
    expect(r2!.collectedAt.getTime()).toBeGreaterThanOrEqual(r1!.collectedAt.getTime());
  });
});
