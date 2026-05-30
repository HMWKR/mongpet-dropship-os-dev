/**
 * AuditLog 뷰어 통합테스트 (fastify.inject + prisma mock).
 *
 * 회귀 가드:
 *  - RBAC (감사 자산 — APPROVER 전용):
 *      * OWNER/ADMIN → GET 목록/상세 200
 *      * OPERATOR    → 403 + findMany/findFirst 미호출 (핸들러 진입 전 차단)
 *      * VIEWER      → 403 + findMany/findFirst 미호출
 *      * 무인증      → 401 (전 라우트 authenticate hook)
 *  - SEC-01: 목록 findMany.where 에 workspaceId 스코프, 상세 findFirst.where 에 id+workspaceId,
 *            타 workspace 자원은 상세 404 (존재 비노출). workspace B 토큰은 B 로 스코프.
 *  - 필터:
 *      * ?type=PERFORMANCE_SYNC → where.action = 'PERFORMANCE_SYNC'
 *      * ?userId=<uuid>         → where.actorUserId = uuid
 *      * ?since=YYYY-MM-DD      → where.createdAt.gte = since 00:00 UTC
 *      * ?until=YYYY-MM-DD      → where.createdAt.lt  = (until+1) 00:00 UTC (그날까지 포함)
 *      * since+until 조합       → gte/lt 동시
 *      * since > until          → 400
 *      * 잘못된 형식(2026/05/23) → 400
 *  - 페이지네이션: 표준 envelope (items/total/page/limit/totalPages) + skip/take.
 *
 * (brand-guides.test.ts / auth.test.ts 와 동일 호이스트 패턴.)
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

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const LOG_ID = '88888888-8888-8888-8888-888888888888';
const OTHER_USER = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const BASE = '/api/admin/audit-logs';

// ─── 기본 목록/상세 (OWNER/ADMIN) ───────────────────────────────────────────
describe('AuditLog 뷰어 — 기본 목록/상세 (OWNER/ADMIN)', () => {
  it('GET / (OWNER) — 200 + 표준 페이지네이션 envelope + workspace 스코프 where', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([
      { id: LOG_ID, workspaceId: WS_A, action: 'PERFORMANCE_SYNC', targetType: 'metrics', createdAt: new Date('2026-05-20T03:00:00Z') },
    ]);
    prismaMock.auditLog.count.mockResolvedValue(1);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?page=1&limit=20`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.items.length).toBe(1);
    expect(body.data.total).toBe(1);
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(20);
    expect(body.data.totalPages).toBe(1);
    // SEC-01: where 에 workspaceId 만 (필터 없으므로)
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
      orderBy: { createdAt: string };
      skip: number;
      take: number;
    };
    expect(callArg.where).toEqual({ workspaceId: WS_A });
    expect(callArg.orderBy).toEqual({ createdAt: 'desc' });
    expect(callArg.skip).toBe(0);
    expect(callArg.take).toBe(20);
  });

  it('GET / (ADMIN) — 200 (APPROVER 통과)', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.ADMIN),
    });
    expect(res.statusCode).toBe(200);
  });

  it('GET /:id (OWNER) — 200 + findFirst where 에 id+workspaceId 스코프', async () => {
    prismaMock.auditLog.findFirst.mockResolvedValue({
      id: LOG_ID,
      workspaceId: WS_A,
      action: 'PERFORMANCE_SYNC',
      targetType: 'metrics',
      metadata: { metrics: { returnRate: 0.1 } },
      createdAt: new Date('2026-05-20T03:00:00Z'),
    });
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${LOG_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(LOG_ID);
    expect(prismaMock.auditLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: LOG_ID, workspaceId: WS_A } }),
    );
  });

  it('GET /:id — 페이지네이션 skip 계산 정합 (page=3, limit=10 → skip=20)', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?page=3&limit=10`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as { skip: number; take: number };
    expect(callArg.skip).toBe(20);
    expect(callArg.take).toBe(10);
  });
});

// ─── SEC-01 workspace 격리 ────────────────────────────────────────────────
describe('AuditLog 뷰어 — SEC-01 workspace 격리', () => {
  it('GET /:id — 타 workspace 자원은 404 (mock null) + where.workspaceId = A', async () => {
    prismaMock.auditLog.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${LOG_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const callArg = prismaMock.auditLog.findFirst.mock.calls[0][0] as { where: { workspaceId: string } };
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('GET / (workspace B 토큰) — findMany where 가 B 로 스코프 (타 workspace 데이터 안 보임)', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_B } }),
    );
    expect(prismaMock.auditLog.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_B } }),
    );
  });
});

// ─── RBAC (APPROVER 전용) ─────────────────────────────────────────────────
describe('AuditLog 뷰어 — RBAC (APPROVER 전용)', () => {
  it('OPERATOR GET / → 403 + findMany 미호출 (핸들러 진입 전 차단)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.count).not.toHaveBeenCalled();
  });

  it('OPERATOR GET /:id → 403 + findFirst 미호출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${LOG_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.auditLog.findFirst).not.toHaveBeenCalled();
  });

  it('VIEWER GET / → 403 + findMany 미호출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('VIEWER GET /:id → 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${LOG_ID}`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.auditLog.findFirst).not.toHaveBeenCalled();
  });

  it('무인증 GET / → 401', async () => {
    const res = await app.inject({ method: 'GET', url: BASE });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('무인증 GET /:id → 401', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/${LOG_ID}` });
    expect(res.statusCode).toBe(401);
  });
});

// ─── 필터 (type / userId / since / until) ─────────────────────────────────
describe('AuditLog 뷰어 — 필터', () => {
  it('?type=PERFORMANCE_SYNC → where.action = PERFORMANCE_SYNC', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?type=PERFORMANCE_SYNC`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(callArg.where).toEqual({ workspaceId: WS_A, action: 'PERFORMANCE_SYNC' });
  });

  it('?userId=<uuid> → where.actorUserId = uuid', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?userId=${OTHER_USER}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(callArg.where).toEqual({ workspaceId: WS_A, actorUserId: OTHER_USER });
  });

  it('?userId=not-a-uuid → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?userId=not-a-uuid`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('?since=2026-05-01 → where.createdAt.gte = 2026-05-01 00:00 UTC', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026-05-01`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; createdAt?: { gte?: Date; lt?: Date } };
    };
    expect(callArg.where.createdAt?.gte).toEqual(new Date('2026-05-01T00:00:00.000Z'));
    expect(callArg.where.createdAt?.lt).toBeUndefined();
  });

  it('?until=2026-05-20 → where.createdAt.lt = 2026-05-21 00:00 UTC (그날까지 포함)', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?until=2026-05-20`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as {
      where: { createdAt?: { gte?: Date; lt?: Date } };
    };
    expect(callArg.where.createdAt?.lt).toEqual(new Date('2026-05-21T00:00:00.000Z'));
    expect(callArg.where.createdAt?.gte).toBeUndefined();
  });

  it('?since=2026-05-01&until=2026-05-20 → gte + lt 동시', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026-05-01&until=2026-05-20`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as {
      where: { createdAt?: { gte?: Date; lt?: Date } };
    };
    expect(callArg.where.createdAt?.gte).toEqual(new Date('2026-05-01T00:00:00.000Z'));
    expect(callArg.where.createdAt?.lt).toEqual(new Date('2026-05-21T00:00:00.000Z'));
  });

  it('?since=2026-05-20&until=2026-05-01 (역전) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026-05-20&until=2026-05-01`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('?since=2026/05/01 (잘못된 형식) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?since=2026/05/01`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('복합 필터 (type+userId+since+until) — where 4종 모두 적용', async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([]);
    prismaMock.auditLog.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?type=PERFORMANCE_SYNC&userId=${OTHER_USER}&since=2026-05-01&until=2026-05-20`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.auditLog.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(callArg.where).toEqual({
      workspaceId: WS_A,
      action: 'PERFORMANCE_SYNC',
      actorUserId: OTHER_USER,
      createdAt: {
        gte: new Date('2026-05-01T00:00:00.000Z'),
        lt: new Date('2026-05-21T00:00:00.000Z'),
      },
    });
  });

  it('?limit=200 (max 초과) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?limit=200`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.auditLog.findMany).not.toHaveBeenCalled();
  });
});

// ─── 검증 (잘못된 ID 등) ─────────────────────────────────────────────────
describe('AuditLog 뷰어 — 검증', () => {
  it('GET /:id 잘못된 UUID → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/not-a-uuid`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.auditLog.findFirst).not.toHaveBeenCalled();
  });
});
