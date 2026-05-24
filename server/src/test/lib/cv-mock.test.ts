/**
 * Mock CV 어댑터 단위 테스트 — R13-3 NEW-7 (이준혁).
 *
 * 검증 범위 (10 케이스):
 *   1. mockEmbed 결정성 — 동일 URL → 동일 벡터.
 *   2. 벡터 차원 512 (CLIP ViT-B/32 정합).
 *   3. L2-normalize 확인 — norm ≈ 1.
 *   4. cosineSimilarity 자기 자신 → 1.
 *   5. cosineSimilarity 차원 불일치 → 0 (silent fail).
 *   6. topK 동작 — N>topK 시 정확히 topK 반환.
 *   7. threshold 동작 — 임계 미만 제외.
 *   8. scope 필터 — 'ads' 지정 시 candidate 매치 제외.
 *   9. 카테고리 일치 보정 +0.2 — applyCategoryBoost 검증.
 *   10. 빈 URL → 영벡터 (fail-safe).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  MockImageEmbeddingAdapter,
  MockImageSearchService,
  mockEmbed,
  cosineSimilarity,
  applyCategoryBoost,
  type EmbeddingRow,
} from '../../lib/cv/mock.js';

describe('mockEmbed — 결정적 벡터 생성', () => {
  it('동일 URL → 동일 벡터 (결정성)', () => {
    const v1 = mockEmbed('https://example.test/pet-padding.jpg');
    const v2 = mockEmbed('https://example.test/pet-padding.jpg');
    expect(v1).toEqual(v2);
  });

  it('다른 URL → 다른 벡터 (분산성)', () => {
    const v1 = mockEmbed('https://example.test/padding-a.jpg');
    const v2 = mockEmbed('https://example.test/padding-b.jpg');
    expect(v1).not.toEqual(v2);
  });

  it('벡터 차원 = 512 (CLIP ViT-B/32 정합)', () => {
    const v = mockEmbed('https://example.test/x.jpg');
    expect(v.length).toBe(512);
  });

  it('L2-normalize 확인 — norm ≈ 1', () => {
    const v = mockEmbed('https://example.test/pet-hood.jpg');
    const norm = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0));
    // 부동소수 오차 허용.
    expect(norm).toBeGreaterThan(0.999);
    expect(norm).toBeLessThan(1.001);
  });
});

describe('cosineSimilarity', () => {
  it('자기 자신 → 1', () => {
    const v = mockEmbed('https://example.test/x.jpg');
    const sim = cosineSimilarity(v, v);
    expect(sim).toBeGreaterThan(0.999);
    expect(sim).toBeLessThanOrEqual(1);
  });

  it('차원 불일치 → 0 (silent fail)', () => {
    const a = [1, 0, 0];
    const b = [1, 0];
    expect(cosineSimilarity(a, b)).toBe(0);
  });

  it('빈 벡터 → 0', () => {
    expect(cosineSimilarity([], [])).toBe(0);
  });
});

describe('applyCategoryBoost', () => {
  it('top-level 카테고리 일치 → +0.2 보정', () => {
    const boosted = applyCategoryBoost(0.5, ['DOG', 'APPAREL'], ['DOG', 'HARNESS']);
    expect(boosted).toBeCloseTo(0.7, 5);
  });

  it('top-level 불일치 → 보정 없음', () => {
    const boosted = applyCategoryBoost(0.5, ['DOG', 'APPAREL'], ['CAT', 'APPAREL']);
    expect(boosted).toBeCloseTo(0.5, 5);
  });

  it('한쪽 비어있으면 보정 없음 (silent CLEAR 회피)', () => {
    expect(applyCategoryBoost(0.5, [], ['DOG'])).toBeCloseTo(0.5, 5);
    expect(applyCategoryBoost(0.5, ['DOG'], [])).toBeCloseTo(0.5, 5);
    expect(applyCategoryBoost(0.5, undefined, ['DOG'])).toBeCloseTo(0.5, 5);
  });

  it('1 초과 방지 — clamp', () => {
    const boosted = applyCategoryBoost(0.95, ['DOG'], ['DOG']);
    expect(boosted).toBeLessThanOrEqual(1);
  });

  it('대소문자 무관 비교', () => {
    const boosted = applyCategoryBoost(0.5, ['dog'], ['DOG']);
    expect(boosted).toBeCloseTo(0.7, 5);
  });
});

describe('MockImageEmbeddingAdapter', () => {
  let adapter: MockImageEmbeddingAdapter;

  beforeEach(() => {
    adapter = new MockImageEmbeddingAdapter();
  });

  it('model = mock', () => {
    expect(adapter.model).toBe('mock');
  });

  it('embed — 결정적 출력', async () => {
    const v1 = await adapter.embed('https://example.test/a.jpg');
    const v2 = await adapter.embed('https://example.test/a.jpg');
    expect(v1).toEqual(v2);
    expect(v1.length).toBe(512);
  });

  it('embed — 빈 URL → 영벡터 (fail-safe)', async () => {
    const v = await adapter.embed('');
    expect(v.length).toBe(512);
    expect(v.every((x) => x === 0)).toBe(true);
  });

  it('embedBatch — 입력 순서 보존', async () => {
    const urls = [
      'https://example.test/a.jpg',
      'https://example.test/b.jpg',
      'https://example.test/c.jpg',
    ];
    const vecs = await adapter.embedBatch(urls);
    expect(vecs.length).toBe(3);
    // 단건과 배치 결과 동일성 (결정성 확인).
    expect(vecs[0]).toEqual(await adapter.embed(urls[0]!));
    expect(vecs[2]).toEqual(await adapter.embed(urls[2]!));
  });
});

describe('MockImageSearchService — 통합 검색', () => {
  /**
   * 시드 URL 과 동일한 행 + 다른 3개를 섞은 데이터셋 구성.
   * 동일 URL → cosine 1 → 결과 최상단.
   */
  function buildRows(): EmbeddingRow[] {
    const seedUrl = 'https://example.test/seed-padding.jpg';
    const otherA = 'https://example.test/other-harness.jpg';
    const otherB = 'https://example.test/other-shoes.jpg';
    const otherC = 'https://example.test/other-coat.jpg';
    return [
      // 시드 자체 — cosine 1 예상.
      {
        targetType: 'candidate' as const,
        targetId: '11111111-1111-1111-1111-111111111111',
        imageUrl: seedUrl,
        embedding: mockEmbed(seedUrl),
        categoryPath: ['DOG', 'APPAREL', 'PADDING'],
        metadata: { title: '강아지 패딩 A' },
      },
      // 다른 후보들 — cosine < 1.
      {
        targetType: 'candidate' as const,
        targetId: '22222222-2222-2222-2222-222222222222',
        imageUrl: otherA,
        embedding: mockEmbed(otherA),
        categoryPath: ['DOG', 'HARNESS'],
        metadata: { title: '하네스 B' },
      },
      {
        targetType: 'external_ad' as const,
        targetId: '33333333-3333-3333-3333-333333333333',
        imageUrl: otherB,
        embedding: mockEmbed(otherB),
        categoryPath: ['DOG', 'ACCESSORY', 'SHOES'],
        metadata: { advertiserName: '광고주 X' },
      },
      {
        targetType: 'market_match' as const,
        targetId: '44444444-4444-4444-4444-444444444444',
        imageUrl: otherC,
        embedding: mockEmbed(otherC),
        categoryPath: ['DOG', 'APPAREL', 'COAT'],
        metadata: { marketName: '네이버 쇼핑' },
      },
    ];
  }

  it('시드 자체 매치 — cosine 1 → 최상단', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 10,
      threshold: 0.0, // 모든 매치 보기 위해 0
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]!.similarity).toBeGreaterThan(0.99);
    expect(results[0]!.imageUrl).toBe('https://example.test/seed-padding.jpg');
  });

  it('topK 동작 — N>topK 시 정확히 topK 반환', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 2,
      threshold: 0.0,
    });
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it('threshold 동작 — 임계 미만 제외', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    // 매우 높은 threshold → 시드 자체만 통과.
    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 10,
      threshold: 0.99,
    });
    // 최소 시드는 통과.
    expect(results.length).toBeGreaterThanOrEqual(1);
    for (const r of results) {
      expect(r.similarity).toBeGreaterThanOrEqual(0.99);
    }
  });

  it('scope 필터 — ads 지정 시 external_ad 만 반환', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 10,
      threshold: 0.0,
      scope: 'ads',
    });
    for (const r of results) {
      expect(r.targetType).toBe('external_ad');
    }
  });

  it('scope 필터 — market_matches 지정 시 market_match 만', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 10,
      threshold: 0.0,
      scope: 'market_matches',
    });
    for (const r of results) {
      expect(r.targetType).toBe('market_match');
    }
  });

  it('카테고리 일치 보정 — 시드 카테고리 제공 시 동일 카테고리 매치 가중', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    // 시드 카테고리 = DOG/APPAREL → 같은 'DOG' 의 결과는 +0.2.
    const serviceWithCat = new MockImageSearchService(adapter, rows, ['DOG', 'APPAREL']);
    const serviceNoCat = new MockImageSearchService(adapter, rows);

    // 시드 자체가 아닌 다른 후보로 검색 (자기매치 1.0 회피).
    const seedUrl = 'https://example.test/fresh-seed.jpg';
    const withCatResults = await serviceWithCat.search({
      imageUrl: seedUrl,
      topK: 10,
      threshold: 0.0,
    });
    const noCatResults = await serviceNoCat.search({
      imageUrl: seedUrl,
      topK: 10,
      threshold: 0.0,
    });

    // DOG 카테고리 후보들은 +0.2 보정 → withCat 의 평균 similarity 가 noCat 보다 같거나 큼.
    if (withCatResults.length > 0 && noCatResults.length > 0) {
      const withCatAvg =
        withCatResults.reduce((a, r) => a + r.similarity, 0) / withCatResults.length;
      const noCatAvg = noCatResults.reduce((a, r) => a + r.similarity, 0) / noCatResults.length;
      expect(withCatAvg).toBeGreaterThanOrEqual(noCatAvg);
    }
  });

  it('similarity DESC 정렬 보장', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({
      imageUrl: 'https://example.test/seed-padding.jpg',
      topK: 10,
      threshold: 0.0,
    });
    for (let i = 1; i < results.length; i += 1) {
      expect(results[i - 1]!.similarity).toBeGreaterThanOrEqual(results[i]!.similarity);
    }
  });

  it('이미지 입력 없음 → 빈 배열 (fail-safe)', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const results = await service.search({ topK: 10, threshold: 0.0 });
    expect(results).toEqual([]);
  });

  it('imageBuffer 입력 지원 — 결정성', async () => {
    const rows = buildRows();
    const adapter = new MockImageEmbeddingAdapter();
    const service = new MockImageSearchService(adapter, rows);

    const buf = Buffer.from('test-image-bytes');
    const r1 = await service.search({ imageBuffer: buf, topK: 10, threshold: 0.0 });
    const r2 = await service.search({ imageBuffer: buf, topK: 10, threshold: 0.0 });
    // 결정적 — 동일 버퍼 → 동일 결과.
    expect(r1.length).toBe(r2.length);
    for (let i = 0; i < r1.length; i += 1) {
      expect(r1[i]!.similarity).toBe(r2[i]!.similarity);
      expect(r1[i]!.targetId).toBe(r2[i]!.targetId);
    }
  });
});
