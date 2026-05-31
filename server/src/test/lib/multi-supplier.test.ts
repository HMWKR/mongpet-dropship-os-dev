/**
 * Multi-supplier 통합 검색 단위 테스트 — R14-4 NEW-2.
 *
 * 검증 범위 (8 케이스):
 *   1. 빈 결과 — 키워드 없으면 빈 배열.
 *   2. 그룹화 (title) — Levenshtein 0.8+ 매칭 → 동일 그룹.
 *   3. 최저가 선별 — 그룹 내 supplyPrice 최저 → product (primary).
 *   4. alternativeSuppliers — primary 외 나머지 영속.
 *   5. 가격 통계 — min/max/avg/median 정확 산출.
 *   6. SKU 중복 제거 — sourceSkuCode 정확 매칭.
 *   7. 매칭 안 됨 — 다른 카테고리 상품은 별개 그룹.
 *   8. 일부 플랫폼 실패 — Promise.allSettled 흡수, 나머지 그대로 진행.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  multiSupplierSearch,
  __internal,
  type ImageSimilarityProbe,
} from '../../lib/wholesale/multi-supplier.js';
import type { WholesaleAdapter, WholesaleRawProduct } from '../../lib/wholesale/types.js';

// factory 를 vi.mock 으로 우회 — multiSupplierSearch 가 getWholesaleAdapter 호출 시 우리 stub 어댑터 반환.
vi.mock('../../lib/wholesale/factory.js', () => {
  return {
    getWholesaleAdapter: vi.fn(),
    getWholesaleAdapterMode: vi.fn(() => 'mock'),
  };
});

import { getWholesaleAdapter } from '../../lib/wholesale/factory.js';

const mockedGetWholesaleAdapter = vi.mocked(getWholesaleAdapter);

/** Helper — 테스트 fixture 빌더. 최소 필드만 채움 (어댑터가 검증). */
function buildProduct(overrides: Partial<WholesaleRawProduct>): WholesaleRawProduct {
  return {
    platform: 'DOMEGGOOK',
    sourceProductId: 'p-1',
    sourceSkuCode: 'SKU-001',
    sourceProductUrl: 'https://example.test/p/1',
    sourceUrl: 'https://example.test/p/1',
    title: '강아지 패딩 코트',
    categoryPath: ['DOG', 'APPAREL', 'WINTER'],
    supplyPrice: 10000,
    shippingFee: 2500,
    mainImageUrl: 'data:image/svg+xml;base64,abc',
    detailImageUrls: [],
    imageUrls: ['data:image/svg+xml;base64,abc'],
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'CLEAR',
    options: [{ size: 'S', supplyPrice: 10000, stock: 10 }],
    isMock: true,
    ...overrides,
  };
}

/** Helper — stub 어댑터 빌더. */
function stubAdapter(platform: 'DOMEGGOOK' | 'OWNERCLAN', products: WholesaleRawProduct[]): WholesaleAdapter {
  return {
    platform,
    search: vi.fn().mockResolvedValue(products),
    getProduct: vi.fn().mockResolvedValue(null),
  };
}

describe('multiSupplierSearch — R14-4 NEW-2', () => {
  beforeEach(() => {
    mockedGetWholesaleAdapter.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('1) 모든 어댑터 빈 결과 → 빈 배열', async () => {
    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', []))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', []));

    const result = await multiSupplierSearch({ keyword: '강아지' });
    expect(result).toEqual([]);
  });

  it('2) title 모드 — 유사 title → 동일 그룹 (Levenshtein 0.8+)', async () => {
    // 동일 의미, 공백 차이만 있는 두 title — 정규화 후 1.0 일치
    const dgProduct = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'dg-1',
      sourceSkuCode: 'DG-001',
      title: '강아지 패딩 코트 겨울방한',
      supplyPrice: 12000,
    });
    const ocProduct = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      sourceSkuCode: 'OC-001',
      title: '강아지 패딩 코트 겨울 방한', // 공백 1개 차이
      supplyPrice: 8000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [dgProduct]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [ocProduct]));

    const result = await multiSupplierSearch({
      keyword: '패딩',
      deduplicateBy: 'title',
    });

    expect(result).toHaveLength(1); // 두 상품이 같은 그룹
    expect(result[0]!.alternativeSuppliers).toHaveLength(1);
  });

  it('3) 최저가 선별 — 그룹 내 supplyPrice 최저 → primary', async () => {
    const dgExpensive = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'dg-1',
      sourceSkuCode: 'DG-001',
      title: '강아지 패딩 코트',
      supplyPrice: 12000,
    });
    const ocCheap = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      sourceSkuCode: 'OC-001',
      title: '강아지 패딩 코트',
      supplyPrice: 8000, // 최저가
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [dgExpensive]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [ocCheap]));

    const result = await multiSupplierSearch({ keyword: '패딩' });
    expect(result).toHaveLength(1);
    expect(result[0]!.product.platform).toBe('OWNERCLAN');
    expect(result[0]!.cheapestSupplyPrice).toBe(8000);
    expect(result[0]!.cheapestPlatform).toBe('OWNERCLAN');
  });

  it('4) alternativeSuppliers — primary 외 나머지 영속', async () => {
    const cheap = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      sourceSkuCode: 'OC-001',
      title: '강아지 패딩 코트',
      supplyPrice: 8000,
    });
    const expensive = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'dg-1',
      sourceSkuCode: 'DG-001',
      title: '강아지 패딩 코트',
      supplyPrice: 15000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [expensive]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [cheap]));

    const result = await multiSupplierSearch({ keyword: '패딩' });
    expect(result[0]!.alternativeSuppliers).toHaveLength(1);
    expect(result[0]!.alternativeSuppliers[0]!.platform).toBe('DOMEGGOOK');
    expect(result[0]!.alternativeSuppliers[0]!.supplyPrice).toBe(15000);
    expect(result[0]!.alternativeSuppliers[0]!.matchSimilarity).toBeGreaterThan(0.8);
  });

  it('5) 가격 통계 — min/max/avg/median 정확 산출', async () => {
    // 가격 3개: 8000, 12000, 15000
    const p1 = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'p1',
      sourceSkuCode: 'S1',
      title: '강아지 패딩',
      supplyPrice: 15000,
    });
    const p2 = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'p2',
      sourceSkuCode: 'S2',
      title: '강아지 패딩',
      supplyPrice: 12000,
    });
    const p3 = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'p3',
      sourceSkuCode: 'S3',
      title: '강아지 패딩',
      supplyPrice: 8000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [p1, p2]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [p3]));

    const result = await multiSupplierSearch({ keyword: '패딩' });
    expect(result).toHaveLength(1);
    const stats = result[0]!.priceStats;
    expect(stats.min).toBe(8000);
    expect(stats.max).toBe(15000);
    expect(stats.avg).toBe(Math.round((8000 + 12000 + 15000) / 3)); // 11667
    expect(stats.median).toBe(12000); // 정렬: [8000, 12000, 15000] 중앙
  });

  it('6) sku 모드 — sourceSkuCode 정확 매칭만 동일 그룹', async () => {
    const a = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'a',
      sourceSkuCode: 'SAME-SKU',
      title: '강아지 패딩',
      supplyPrice: 10000,
    });
    const b = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'b',
      sourceSkuCode: 'SAME-SKU', // 같은 SKU
      title: '완전히 다른 상품',
      supplyPrice: 8000,
    });
    const c = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'c',
      sourceSkuCode: 'DIFFERENT-SKU',
      title: '강아지 패딩', // 같은 title 이지만 SKU 다름
      supplyPrice: 9000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [a]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [b, c]));

    const result = await multiSupplierSearch({
      keyword: '패딩',
      deduplicateBy: 'sku',
    });
    // SKU 'SAME-SKU' 그룹 1 + SKU 'DIFFERENT-SKU' 단독 그룹 1
    expect(result).toHaveLength(2);
  });

  it('7) 매칭 안 됨 — 다른 title → 별개 그룹', async () => {
    const padding = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'p1',
      sourceSkuCode: 'S1',
      title: '강아지 패딩 코트',
      supplyPrice: 10000,
    });
    const harness = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'p2',
      sourceSkuCode: 'S2',
      title: '반려견 하네스 가슴줄',
      supplyPrice: 5000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [padding]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [harness]));

    const result = await multiSupplierSearch({ keyword: '강아지' });
    expect(result).toHaveLength(2); // 별개 그룹
    expect(result[0]!.alternativeSuppliers).toHaveLength(0);
    expect(result[1]!.alternativeSuppliers).toHaveLength(0);
  });

  it('8) 일부 플랫폼 어댑터 실패 — Promise.allSettled 흡수, 나머지 진행', async () => {
    const failingAdapter: WholesaleAdapter = {
      platform: 'DOMEGGOOK',
      search: vi.fn().mockRejectedValue(new Error('도매매 API 장애')),
      getProduct: vi.fn().mockResolvedValue(null),
    };
    const okProduct = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      title: '강아지 패딩',
      supplyPrice: 8000,
    });

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(failingAdapter)
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [okProduct]));

    const result = await multiSupplierSearch({ keyword: '패딩' });
    // 도매매 실패 흡수, 오너클랜 1건 처리
    expect(result).toHaveLength(1);
    expect(result[0]!.product.platform).toBe('OWNERCLAN');
  });

  // ── image_similarity 보너스 케이스 ──
  it('9) image_similarity 모드 — probe 주입 후 cosine 0.85+ 동일 그룹', async () => {
    const a = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'a',
      sourceSkuCode: 'S-A',
      title: '강아지 패딩 코트', // 같은 title (예: 동일 상품 의심)
      mainImageUrl: 'https://example.test/a.png',
      supplyPrice: 10000,
    });
    const b = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'b',
      sourceSkuCode: 'S-B',
      title: '전혀 다른 표기 패딩 외투', // title 은 다름 (Levenshtein 안 묶임)
      mainImageUrl: 'https://example.test/b.png',
      supplyPrice: 7000,
    });

    const probe: ImageSimilarityProbe = {
      similarity: vi.fn().mockResolvedValue(0.92), // 두 이미지 cosine 0.92
    };

    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', [a]))
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', [b]));

    const result = await multiSupplierSearch(
      {
        keyword: '패딩',
        deduplicateBy: 'image_similarity',
      },
      probe,
    );

    expect(result).toHaveLength(1); // 이미지 유사도로 묶임
    expect(probe.similarity).toHaveBeenCalled();
  });

  // ── Levenshtein 내부 검증 (helper) ──
  it('10) Levenshtein 정규화 유사도 — 동일 string = 1.0, 완전 다름 = 0', () => {
    expect(__internal.levenshteinSimilarity('강아지 패딩', '강아지 패딩')).toBe(1);
    expect(__internal.levenshteinSimilarity('A', 'B')).toBe(0);
    expect(__internal.levenshteinSimilarity('', '')).toBe(1);
    // 공백 정규화 — 1.0
    expect(__internal.levenshteinSimilarity('강아지  패딩', '강아지 패딩')).toBeCloseTo(1, 2);
  });

  it('11) priceStats — 짝수 개 median (두 중앙값 평균)', () => {
    // 4개: [1000, 2000, 3000, 4000] → median = (2000 + 3000) / 2 = 2500
    const stats = __internal.priceStats([1000, 2000, 3000, 4000]);
    expect(stats.median).toBe(2500);
    expect(stats.avg).toBe(2500);
    expect(stats.min).toBe(1000);
    expect(stats.max).toBe(4000);
  });

  it('12) priceStats — 빈 배열 → 0,0,0,0', () => {
    const stats = __internal.priceStats([]);
    expect(stats).toEqual({ min: 0, max: 0, avg: 0, median: 0 });
  });

  // ── R-HBA (2026-05-31) — categoryPath enrichment 머지 (전 카테고리 분류 근본 fix) ──
  it('13) 도매꾹 빈 categoryPath + options=[] → getProduct 머지로 categoryPath 승격 (FOOD 분류 가능)', async () => {
    const listProduct = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'dg-food-1',
      sourceSkuCode: 'DG-FOOD-1',
      title: '강아지 사료 연어',
      categoryPath: [], // 도매꾹 getItemList 는 category 미제공
      options: [], // options=[] → enrichment 트리거
    });
    const enriched = buildProduct({
      platform: 'DOMEGGOOK',
      sourceProductId: 'dg-food-1',
      sourceSkuCode: 'DG-FOOD-1',
      title: '강아지 사료 연어',
      categoryPath: ['반려동물용품', '강아지사료'], // getItemView 가 실제 category 반환
      options: [{ size: 'EA', supplyPrice: 10000, stock: 5 }],
    });
    const adapter = stubAdapter('DOMEGGOOK', [listProduct]);
    adapter.getProduct = vi.fn().mockResolvedValue(enriched);
    mockedGetWholesaleAdapter
      .mockReturnValueOnce(adapter)
      .mockReturnValueOnce(stubAdapter('OWNERCLAN', []));

    const result = await multiSupplierSearch({ keyword: '사료' });
    expect(result).toHaveLength(1);
    // 머지로 categoryPath 승격 → deriveKind 가 '사료' → FOOD 분류 가능 (이전엔 [] → ACCESSORY default).
    expect(result[0]!.product.categoryPath).toEqual(['반려동물용품', '강아지사료']);
    expect(adapter.getProduct).toHaveBeenCalledWith('dg-food-1');
  });

  it('14) getProduct categoryPath 빈값 → 기존 categoryPath 유지 (승격만, 악화 방지)', async () => {
    const listProduct = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      sourceSkuCode: 'OC-1',
      title: '강아지 하네스',
      categoryPath: ['강아지', '하네스'], // 오너클랜 list 는 category 채움
      options: [], // options=[] → enrichment 트리거
    });
    const enrichedNoCat = buildProduct({
      platform: 'OWNERCLAN',
      sourceProductId: 'oc-1',
      sourceSkuCode: 'OC-1',
      title: '강아지 하네스',
      categoryPath: [], // getProduct 가 category 못 줌
      options: [{ size: 'M', supplyPrice: 9000, stock: 3 }],
    });
    const adapter = stubAdapter('OWNERCLAN', [listProduct]);
    adapter.getProduct = vi.fn().mockResolvedValue(enrichedNoCat);
    mockedGetWholesaleAdapter
      .mockReturnValueOnce(stubAdapter('DOMEGGOOK', []))
      .mockReturnValueOnce(adapter);

    const result = await multiSupplierSearch({ keyword: '하네스' });
    expect(result).toHaveLength(1);
    // 빈 enriched.categoryPath 는 무시 → 기존 list categoryPath 유지.
    expect(result[0]!.product.categoryPath).toEqual(['강아지', '하네스']);
  });
});
