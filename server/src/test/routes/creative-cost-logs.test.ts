/**
 * CreativeCostLog 뷰어 통합테스트 (GET 전용 + summary 집계).
 *
 * 회귀 가드: GET 목록/상세/summary + SEC-01 + APPROVER 전용(OPERATOR/VIEWER 차단) + 날짜 필터 정확성.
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

const LOG_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const BASE = '/api/creative/cost-logs';

describe('CreativeCostLog — GET 전용 뷰어 + APPROVER 가드', () => {
  it('GET / (OWNER) — 200 + SEC-01 where.workspaceId + provider 필터', async () => {
    prismaMock.creativeCostLog.findMany.mockResolvedValue([
      { id: LOG_ID, workspaceId: WS_A, provider: 'openai', costUsd: 0.05, tokens: 1200 },
    ]);
    prismaMock.creativeCostLog.count.mockResolvedValue(1);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?provider=openai`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items[0].provider).toBe('openai');
    expect(prismaMock.creativeCostLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A, provider: 'openai' } }),
    );
  });

  it('GET / + since/until → where.createdAt = { gte, lt(next-day) }', async () => {
    prismaMock.creativeCostLog.findMany.mockResolvedValue([]);
    prismaMock.creativeCostLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026-05-01&until=2026-05-31`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeCostLog.findMany.mock.calls[0][0] as {
      where: { createdAt?: { gte: Date; lt: Date } };
    };
    expect(callArg.where.createdAt?.gte.toISOString()).toBe('2026-05-01T00:00:00.000Z');
    // until=2026-05-31 → 다음날 자정 미만
    expect(callArg.where.createdAt?.lt.toISOString()).toBe('2026-06-01T00:00:00.000Z');
  });

  it('GET / + since > until → 400 VALIDATION_ERROR (fail-fast)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026-05-31&until=2026-05-01`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.creativeCostLog.findMany).not.toHaveBeenCalled();
  });

  it('GET /summary — provider 별 합계 + 전체 합계 계산', async () => {
    prismaMock.creativeCostLog.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { costUsd: 12.5, tokens: 250000 }, _count: { _all: 30 } },
      { provider: 'fal-ai', _sum: { costUsd: 4.2, tokens: null }, _count: { _all: 8 } },
    ] as unknown as never);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/summary?since=2026-05-01&until=2026-05-31`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as {
      totalCostUsd: number;
      totalTokens: number;
      byProvider: Array<{ provider: string; costUsd: number; tokens: number; count: number }>;
    };
    expect(body.totalCostUsd).toBeCloseTo(16.7, 5);
    expect(body.totalTokens).toBe(250000);
    expect(body.byProvider.length).toBe(2);
    expect(body.byProvider[0]).toEqual({ provider: 'openai', costUsd: 12.5, tokens: 250000, count: 30 });
    expect(body.byProvider[1]).toEqual({ provider: 'fal-ai', costUsd: 4.2, tokens: 0, count: 8 });
  });

  it('GET /:id — 200 + SEC-01 where.workspaceId 단언', async () => {
    prismaMock.creativeCostLog.findFirst.mockResolvedValue({ id: LOG_ID, workspaceId: WS_A, provider: 'openai' });
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${LOG_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeCostLog.findFirst.mock.calls[0][0] as { where: { workspaceId: string } };
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('OPERATOR GET / → 403 (APPROVER 전용 — 비용 민감 지표)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.creativeCostLog.findMany).not.toHaveBeenCalled();
  });

  it('VIEWER GET /summary → 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/summary`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.creativeCostLog.groupBy).not.toHaveBeenCalled();
  });

  it('POST 미지원 — 시스템 자동 작성 전용 (404 라우트 없음)', async () => {
    // POST 핸들러를 의도적으로 등록하지 않음 — 404 또는 405. Fastify 는 미등록 메서드를 404 로 응답.
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: { provider: 'openai', costUsd: 1.0 },
    });
    expect([404, 405]).toContain(res.statusCode);
  });
});
