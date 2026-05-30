/**
 * Ads Spy 새 광고 진입 + engagement velocity 시계열 통합테스트 — R23-3 NEW-10/NEW-11 (송민호, 2026-05-24).
 *
 * gap-analysis-r12 §9-B NEW-9 (Dropispy `new this week`) + NEW-13 (Niche Scraper engagement velocity).
 *
 * 회귀 가드:
 *   NEW-10 (3 케이스):
 *     1. GET /new-entries default days=7 → where.firstSeenAt.gte ~ now-7d + SEC-01
 *     2. GET /new-entries?days=14&minAiScore=70&source=FACEBOOK → 복합 필터 단언
 *     3. GET /new-entries?days=31 → 400 VALIDATION_ERROR (max 30 boundary)
 *   NEW-11 (4 케이스):
 *     4. POST /:id/engagement-history (OWNER) → 201 upsert + date 정규화 (UTC 일자)
 *     5. POST /:id/engagement-history OPERATOR → 403 (APPROVER 전용)
 *     6. POST /:id/engagement-history 다른 워크스페이스 광고 → 404 NOT_FOUND (SEC-01)
 *     7. GET /:id/engagement-history?days=30 → 200 + 시계열 + SEC-01
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp, claimsA, authHeader, WS_A } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const AD_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const BASE = '/api/admin/ads-spy';

// ─── NEW-10 새 광고 진입 감지 ─────────────────────────────────────────────────
describe('Ads Spy — GET /new-entries (R23-3 NEW-10)', () => {
  it('default days=7 → where.firstSeenAt.gte ~ now-7d + SEC-01 workspace + isActive=true', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([
      {
        id: AD_ID,
        workspaceId: WS_A,
        source: 'FACEBOOK',
        externalAdId: 'mock-FACEBOOK-0',
        firstSeenAt: new Date(),
        aiScore: 75,
      },
    ]);

    const before = Date.now();
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/new-entries`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as { items: unknown[]; count: number; days: number };
    expect(body.days).toBe(7);
    expect(body.count).toBe(1);

    const findArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: {
        workspaceId: string;
        isActive: boolean;
        firstSeenAt: { gte: Date };
      };
    };
    expect(findArg.where.workspaceId).toBe(WS_A);
    expect(findArg.where.isActive).toBe(true);
    // cutoff = now - 7d → before - 7d 이상 + before 미만.
    const cutoffMs = findArg.where.firstSeenAt.gte.getTime();
    const expectedMs = before - 7 * 24 * 60 * 60 * 1000;
    expect(cutoffMs).toBeGreaterThanOrEqual(expectedMs - 2000);
    expect(cutoffMs).toBeLessThanOrEqual(expectedMs + 2000);
  });

  it('days=14 + minAiScore=70 + source=FACEBOOK 복합 필터 → where 단언', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/new-entries?days=14&minAiScore=70&source=FACEBOOK&limit=50`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);

    const findArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: {
        source?: string;
        aiScore?: { gte: number };
      };
      take?: number;
    };
    expect(findArg.where.source).toBe('FACEBOOK');
    expect(findArg.where.aiScore).toEqual({ gte: 70 });
    expect(findArg.take).toBe(50);
  });

  it('days=31 → 400 VALIDATION_ERROR (max 30 boundary)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/new-entries?days=31`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.externalAdSnapshot.findMany).not.toHaveBeenCalled();
  });
});

// ─── NEW-11 engagement velocity 시계열 ─────────────────────────────────────────
describe('Ads Spy — engagement-history (R23-3 NEW-11)', () => {
  it('POST /:id/engagement-history (OWNER) → 201 upsert + date UTC 정규화', async () => {
    prismaMock.externalAdSnapshot.findFirst.mockResolvedValue({ id: AD_ID });
    prismaMock.adEngagementHistory.upsert.mockResolvedValue({
      id: 'eee10000-0000-0000-0000-000000000001',
      adSnapshotId: AD_ID,
      date: new Date(Date.UTC(2026, 4, 24)),
      impressions: 12345,
      engagementRate: 0.08,
      velocityScore: 0.7,
      collectedAt: new Date(),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${AD_ID}/engagement-history`,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        date: '2026-05-24',
        impressions: 12345,
        engagementRate: 0.08,
        velocityScore: 0.7,
      },
    });
    expect(res.statusCode).toBe(201);

    // upsert key 정합 — (adSnapshotId, date) + date 가 UTC 자정.
    const upsertArg = prismaMock.adEngagementHistory.upsert.mock.calls[0][0] as {
      where: { adSnapshotId_date: { adSnapshotId: string; date: Date } };
      create: { impressions: number; engagementRate: number; velocityScore: number };
    };
    expect(upsertArg.where.adSnapshotId_date.adSnapshotId).toBe(AD_ID);
    expect(upsertArg.where.adSnapshotId_date.date.toISOString()).toBe('2026-05-24T00:00:00.000Z');
    expect(upsertArg.create.impressions).toBe(12345);
    expect(upsertArg.create.engagementRate).toBe(0.08);
    expect(upsertArg.create.velocityScore).toBe(0.7);
  });

  it('POST /:id/engagement-history OPERATOR → 403 (APPROVER 전용)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${AD_ID}/engagement-history`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { date: '2026-05-24', impressions: 1000 },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.adEngagementHistory.upsert).not.toHaveBeenCalled();
  });

  it('POST /:id/engagement-history 다른 워크스페이스 광고 → 404 NOT_FOUND (SEC-01)', async () => {
    prismaMock.externalAdSnapshot.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${AD_ID}/engagement-history`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { date: '2026-05-24', impressions: 1000 },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    expect(prismaMock.adEngagementHistory.upsert).not.toHaveBeenCalled();
  });

  it('GET /:id/engagement-history?days=30 → 200 + 시계열 + SEC-01', async () => {
    prismaMock.externalAdSnapshot.findFirst.mockResolvedValue({ id: AD_ID });
    prismaMock.adEngagementHistory.findMany.mockResolvedValue([
      {
        id: 'h1',
        adSnapshotId: AD_ID,
        date: new Date(Date.UTC(2026, 4, 24)),
        impressions: 10000,
        engagementRate: 0.05,
        velocityScore: 0.6,
        collectedAt: new Date(),
      },
      {
        id: 'h2',
        adSnapshotId: AD_ID,
        date: new Date(Date.UTC(2026, 4, 23)),
        impressions: 8500,
        engagementRate: 0.045,
        velocityScore: 0.55,
        collectedAt: new Date(),
      },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${AD_ID}/engagement-history?days=30`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as {
      adSnapshotId: string;
      days: number;
      items: unknown[];
      count: number;
    };
    expect(body.adSnapshotId).toBe(AD_ID);
    expect(body.days).toBe(30);
    expect(body.count).toBe(2);

    // SEC-01 단언: snapshot 조회 시 workspaceId 호출자 WS_A.
    const findFirstArg = prismaMock.externalAdSnapshot.findFirst.mock.calls[0][0] as {
      where: { id: string; workspaceId: string };
    };
    expect(findFirstArg.where.workspaceId).toBe(WS_A);

    // 시계열 조회 단언: adSnapshotId + date.gte + orderBy date DESC.
    const histFindArg = prismaMock.adEngagementHistory.findMany.mock.calls[0][0] as {
      where: { adSnapshotId: string; date: { gte: Date } };
      orderBy: { date: 'asc' | 'desc' };
    };
    expect(histFindArg.where.adSnapshotId).toBe(AD_ID);
    expect(histFindArg.orderBy.date).toBe('desc');
  });
});
