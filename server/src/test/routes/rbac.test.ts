/**
 * RBAC 통합테스트 (fastify.inject + prisma mock) — requireRole 회귀 고정.
 *
 * VIEWER 토큰: 쓰기 액션(sourcing POST / candidate approve / brief POST / performance sync) → 403,
 *             읽기(sourcing GET / candidates GET / briefs GET) → 200.
 * OPERATOR 토큰: 동일 쓰기 액션이 RBAC 게이트는 통과(403 아님)함을 대조 확인.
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

const CANDIDATE_ID = '33333333-3333-3333-3333-333333333333';

describe('RBAC — VIEWER 쓰기 액션 차단 (403 FORBIDDEN)', () => {
  it('POST /api/sourcing-runs → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { searchIntent: { keyword: 'x' }, businessConditions: {} },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 가 핸들러 진입 전 차단하므로 prisma 쓰기는 호출되지 않아야 함.
    expect(prismaMock.sourcingRun.create).not.toHaveBeenCalled();
  });

  it('POST /api/candidates/:id/approve → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CANDIDATE_ID}/approve`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: {},
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('POST /api/creative/briefs → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { title: '브리프' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.creativeBrief.create).not.toHaveBeenCalled();
  });

  it('POST /api/performance/sync → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { from: '2026-01-01', to: '2026-01-31' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });
});

describe('RBAC — VIEWER 읽기 액션 허용 (200)', () => {
  it('GET /api/sourcing-runs → 200', async () => {
    prismaMock.sourcingRun.findMany.mockResolvedValue([]);
    prismaMock.sourcingRun.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
    // SEC-01 — 조회 where 가 VIEWER 의 workspace 로 스코프됨.
    expect(prismaMock.sourcingRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A } }),
    );
  });

  it('GET /api/candidates → 200', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([]);
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates',
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
  });

  it('GET /api/creative/briefs → 200', async () => {
    prismaMock.creativeBrief.findMany.mockResolvedValue([]);
    prismaMock.creativeBrief.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
  });
});

describe('RBAC — OPERATOR 는 쓰기 RBAC 게이트 통과 (대조)', () => {
  it('POST /api/creative/briefs (OPERATOR) → 403 아님 (RBAC 통과 → 201)', async () => {
    prismaMock.creativeBrief.create.mockResolvedValue({ id: 'brief-1', title: '브리프' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { title: '브리프' },
    });
    expect(res.statusCode).not.toBe(403);
    expect(res.statusCode).toBe(201);
    expect(prismaMock.creativeBrief.create).toHaveBeenCalled();
  });

  it('POST /api/sourcing-runs (VALIDATION 통과 시 RBAC 통과 — OPERATOR 잘못된 body → 400)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {}, // searchIntent/businessConditions 누락 → VALIDATION_ERROR (403 아님)
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});
