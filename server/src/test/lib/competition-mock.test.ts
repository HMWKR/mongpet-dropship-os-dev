/**
 * Mock 경쟁 매칭 어댑터 단위 테스트 — R11-4 P1-7.
 *
 * 검증 범위:
 *   1. 매치 수 3~5건 결정적.
 *   2. 가격 분포 — 카테고리 기준가 ± 30%.
 *   3. 유사도 [0.4, 0.95] 범위.
 *   4. similarity DESC 정렬 보장.
 *   5. 첫 매치 유사도 >= 0.85 (가장 유사한 매치 우선).
 *   6. 결정적 출력 — 동일 입력 → 동일 매치 배열.
 *   7. 빈 title → 빈 배열 (fail-safe).
 *   8. 카테고리별 기준가 — 패딩/코트 (고가) > 하네스 (중가) > 액세서리 (저가).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MockCompetitionAdapter } from '../../lib/competition/mock.js';

describe('MockCompetitionAdapter', () => {
  let adapter: MockCompetitionAdapter;

  beforeEach(() => {
    adapter = new MockCompetitionAdapter();
  });

  it('source = mock', () => {
    expect(adapter.source).toBe('mock');
  });

  it('매치 수 3~5건 결정적', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩 코트',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
    });
    expect(matches.length).toBeGreaterThanOrEqual(3);
    expect(matches.length).toBeLessThanOrEqual(5);
  });

  it('가격 분포 — 패딩 기준가 25,000원 ± 30% (17,500 ~ 32,500)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩 코트',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
    });
    for (const m of matches) {
      expect(m.price).toBeGreaterThanOrEqual(17500);
      expect(m.price).toBeLessThanOrEqual(32500);
    }
  });

  it('가격 분포 — 액세서리 기준가 5,000원 ± 30% (3,500 ~ 6,500)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 반다나',
      categoryPath: ['DOG', 'ACCESSORY', 'BANDANA'],
    });
    for (const m of matches) {
      expect(m.price).toBeGreaterThanOrEqual(3500);
      expect(m.price).toBeLessThanOrEqual(6500);
    }
  });

  it('카테고리 기준가 — 패딩 > 하네스 > 액세서리', async () => {
    const padding = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
    });
    const harness = await adapter.findMatches({
      title: '강아지 하네스',
      categoryPath: ['DOG', 'HARNESS'],
    });
    const accessory = await adapter.findMatches({
      title: '강아지 반다나',
      categoryPath: ['DOG', 'ACCESSORY', 'BANDANA'],
    });
    // 평균 가격 비교
    const avg = (arr: typeof padding) =>
      arr.reduce((a, b) => a + b.price, 0) / arr.length;
    expect(avg(padding)).toBeGreaterThan(avg(harness));
    expect(avg(harness)).toBeGreaterThan(avg(accessory));
  });

  it('유사도 [0.4, 0.95] 범위', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    for (const m of matches) {
      expect(m.similarity).toBeGreaterThanOrEqual(0.4);
      expect(m.similarity).toBeLessThanOrEqual(0.95);
    }
  });

  it('similarity DESC 정렬 보장', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 우비',
      categoryPath: ['DOG', 'APPAREL', 'RAINWEAR'],
    });
    for (let i = 1; i < matches.length; i += 1) {
      expect(matches[i]!.similarity).toBeLessThanOrEqual(matches[i - 1]!.similarity);
    }
  });

  it('첫 매치 유사도 >= 0.85 (가장 유사한 매치 우선)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    expect(matches[0]!.similarity).toBeGreaterThanOrEqual(0.85);
  });

  it('결정적 출력 — 동일 입력 → 동일 매치 배열', async () => {
    const m1 = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    const m2 = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    expect(m1.length).toBe(m2.length);
    for (let i = 0; i < m1.length; i += 1) {
      expect(m1[i]!.price).toBe(m2[i]!.price);
      expect(m1[i]!.similarity).toBe(m2[i]!.similarity);
      expect(m1[i]!.matchUrl).toBe(m2[i]!.matchUrl);
    }
  });

  it('빈 title → 빈 배열 (fail-safe)', async () => {
    expect(await adapter.findMatches({ title: '', categoryPath: ['DOG'] })).toEqual([]);
    expect(await adapter.findMatches({ title: '   ', categoryPath: ['DOG'] })).toEqual([]);
  });

  it('marketName 다양화 — 최소 2개 시장 (3~5건이므로 2~5개 분포)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    const markets = new Set(matches.map((m) => m.marketName));
    expect(markets.size).toBeGreaterThanOrEqual(2);
  });

  it('matchUrl 은 *.test TLD (실 도메인 오인 회피, wholesale mock 정합)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    for (const m of matches) {
      expect(m.matchUrl).toMatch(/\.example\.test\//);
    }
  });

  it('imageUrl 채움 — 모든 매치', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    for (const m of matches) {
      expect(m.imageUrl).toBeDefined();
      expect(m.imageUrl).toMatch(/^https:\/\//);
    }
  });

  it('price 정수 (소수점 X)', async () => {
    const matches = await adapter.findMatches({
      title: '강아지 패딩',
      categoryPath: ['DOG', 'APPAREL'],
    });
    for (const m of matches) {
      expect(Number.isInteger(m.price)).toBe(true);
    }
  });
});
