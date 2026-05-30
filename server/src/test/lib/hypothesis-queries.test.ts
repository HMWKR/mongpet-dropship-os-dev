/**
 * Hypothesis Queries 단위 테스트 — R22-1 (송민호 BE, 2026-05-24).
 *
 * 회귀 가드 (2 케이스):
 *   5. measureNew3CACDelta — INSPIRED vs CONTROL cohort 분리 + CAC 산식
 *   6. measureCategoryRevenue — 4 카테고리 share 및 ROAS null 분기
 *
 * procedure §6 Q7/Q10 정합.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import {
  measureNew3CACDelta,
  measureCategoryRevenue,
} from '../../lib/analytics/hypothesis-queries.js';

beforeEach(() => {
  vi.clearAllMocks();
});

const WS_A = '11111111-1111-1111-1111-111111111111';
const FROM = new Date('2026-04-01T00:00:00Z');
const TO = new Date('2026-05-01T00:00:00Z');

describe('measureNew3CACDelta — Q7 Ads Spy 영감 CAC 매칭', () => {
  it('5. INSPIRED 2 post (광고비 1000, 구매 5) + CONTROL 3 post (광고비 600, 구매 2) → 양쪽 CAC + delta', async () => {
    // 1) all posts — 5건 (asset/brief 매핑 포함)
    prismaMock.creativePost.findMany.mockResolvedValue([
      { id: 'p1', assetId: 'a1', asset: { briefId: 'b1' } },
      { id: 'p2', assetId: 'a1', asset: { briefId: 'b1' } },
      { id: 'p3', assetId: 'a2', asset: { briefId: 'b2' } },
      { id: 'p4', assetId: 'a3', asset: { briefId: 'b3' } },
      { id: 'p5', assetId: 'a4', asset: { briefId: 'b4' } },
    ]);

    // 2) AdInspiration — asset a1 inspired (brief b1 의 post p1, p2)
    prismaMock.adInspiration.findMany
      .mockResolvedValueOnce([{ targetId: 'a1' }]) // asset 영감
      .mockResolvedValueOnce([]); // brief 영감

    // 3) groupBy metrics — INSPIRED 호출 1회 (p1, p2), CONTROL 호출 1회 (p3, p4, p5)
    //    실제 sumPostMetrics 가 호출하는 groupBy 는 cohort별 1회씩 — 호출 순서 INSPIRED 먼저.
    prismaMock.creativeMetric.groupBy
      .mockResolvedValueOnce([
        { metricType: 'ad_spend', _sum: { value: 1000 } },
        { metricType: 'purchases', _sum: { value: 5 } },
        { metricType: 'impressions', _sum: { value: 8000 } },
      ])
      .mockResolvedValueOnce([
        { metricType: 'ad_spend', _sum: { value: 600 } },
        { metricType: 'purchases', _sum: { value: 2 } },
        { metricType: 'impressions', _sum: { value: 3000 } },
      ]);

    const result = await measureNew3CACDelta(WS_A, FROM, TO);

    expect(result).toHaveLength(2);
    const inspired = result.find((r) => r.cohort === 'INSPIRED')!;
    const control = result.find((r) => r.cohort === 'CONTROL')!;
    expect(inspired.postCount).toBe(2); // p1, p2
    expect(control.postCount).toBe(3); // p3, p4, p5
    expect(inspired.totalAdSpend).toBe(1000);
    expect(inspired.totalPurchases).toBe(5);
    expect(inspired.cac).toBe(200); // 1000 / 5
    expect(control.totalAdSpend).toBe(600);
    expect(control.totalPurchases).toBe(2);
    expect(control.cac).toBe(300); // 600 / 2

    // SEC-01 — workspaceId 4단계 간접 스코프 단언 (creativePost.findMany)
    const findManyArg = prismaMock.creativePost.findMany.mock.calls[0]![0] as {
      where: { asset: { brief: { workspaceId: string } } };
    };
    expect(findManyArg.where.asset.brief.workspaceId).toBe(WS_A);

    // AdInspiration scope — adSnapshot.workspaceId
    const adInspArg = prismaMock.adInspiration.findMany.mock.calls[0]![0] as {
      where: { adSnapshot: { workspaceId: string } };
    };
    expect(adInspArg.where.adSnapshot.workspaceId).toBe(WS_A);
  });
});

describe('measureCategoryRevenue — Q10 카테고리별 매출', () => {
  it('6. 4 카테고리 응답 + ad_spend 0 인 카테고리는 categoryRoas null', async () => {
    // findMany sourcingCandidate — 4 카테고리 순회로 4회 호출.
    // APPAREL 2 후보 (draft1, draft2), HARNESS 1 후보 (draft3), LEASH 0건, ACCESSORY 1 후보 (draft4)
    prismaMock.sourcingCandidate.findMany
      .mockResolvedValueOnce([
        { id: 'c1', exportJobs: [{ mongpetDraftId: 'draft1' }] },
        { id: 'c2', exportJobs: [{ mongpetDraftId: 'draft2' }] },
      ])
      .mockResolvedValueOnce([
        { id: 'c3', exportJobs: [{ mongpetDraftId: 'draft3' }] },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'c4', exportJobs: [{ mongpetDraftId: 'draft4' }] },
      ]);

    // creativeBrief.findMany — 카테고리별 draft -> post 매핑. LEASH 는 호출 0회 (draftIds 0).
    prismaMock.creativeBrief.findMany
      .mockResolvedValueOnce([
        // APPAREL brief 2개 — 각 1 asset 1 post
        { assets: [{ posts: [{ id: 'post1' }] }] },
        { assets: [{ posts: [{ id: 'post2' }] }] },
      ])
      .mockResolvedValueOnce([
        // HARNESS brief 1개
        { assets: [{ posts: [{ id: 'post3' }] }] },
      ])
      .mockResolvedValueOnce([
        // ACCESSORY brief 1개 — ad_spend 0 → categoryRoas null 검증
        { assets: [{ posts: [{ id: 'post4' }] }] },
      ]);

    // groupBy metrics — 3 카테고리 호출 (LEASH 는 호출 0회).
    prismaMock.creativeMetric.groupBy
      .mockResolvedValueOnce([
        // APPAREL — revenue 50000, ad_spend 10000, impressions 100000
        { metricType: 'purchases', _sum: { value: 50000 } },
        { metricType: 'ad_spend', _sum: { value: 10000 } },
        { metricType: 'impressions', _sum: { value: 100000 } },
      ])
      .mockResolvedValueOnce([
        // HARNESS — revenue 20000, ad_spend 4000
        { metricType: 'purchases', _sum: { value: 20000 } },
        { metricType: 'ad_spend', _sum: { value: 4000 } },
        { metricType: 'impressions', _sum: { value: 50000 } },
      ])
      .mockResolvedValueOnce([
        // ACCESSORY — revenue 5000, ad_spend 0 → ROAS null
        { metricType: 'purchases', _sum: { value: 5000 } },
        { metricType: 'ad_spend', _sum: { value: 0 } },
        { metricType: 'impressions', _sum: { value: 10000 } },
      ]);

    const result = await measureCategoryRevenue(WS_A, FROM, TO);

    expect(result).toHaveLength(4);
    expect(result[0]!.category).toBe('APPAREL');
    expect(result[0]!.candidateCount).toBe(2);
    expect(result[0]!.totalRevenue).toBe(50000);
    expect(result[0]!.totalAdSpend).toBe(10000);
    expect(result[0]!.categoryRoas).toBe(5); // 50000 / 10000

    expect(result[1]!.category).toBe('HARNESS');
    expect(result[1]!.candidateCount).toBe(1);
    expect(result[1]!.categoryRoas).toBe(5); // 20000 / 4000

    expect(result[2]!.category).toBe('LEASH');
    expect(result[2]!.candidateCount).toBe(0);
    expect(result[2]!.totalRevenue).toBe(0);
    expect(result[2]!.categoryRoas).toBeNull();

    expect(result[3]!.category).toBe('ACCESSORY');
    expect(result[3]!.candidateCount).toBe(1);
    expect(result[3]!.totalAdSpend).toBe(0);
    // ad_spend 0 → categoryRoas null (분모 0 합리화 차단)
    expect(result[3]!.categoryRoas).toBeNull();

    // SEC-01 — sourcingCandidate.findMany scope
    const candArg = prismaMock.sourcingCandidate.findMany.mock.calls[0]![0] as {
      where: { run: { workspaceId: string }; product: { equals: string } };
    };
    expect(candArg.where.run.workspaceId).toBe(WS_A);
    expect(candArg.where.product.equals).toBe('APPAREL');
  });
});
