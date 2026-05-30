/**
 * NotificationRule CRUD 통합테스트 (brand-guides.test.ts 동일 호이스트 패턴).
 *
 * 회귀 가드: 기본 CRUD + SEC-01 격리 + SEC-02 위조 무시 + RBAC + 검증.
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

const RULE_ID = '88888888-8888-8888-8888-888888888888';
const BASE = '/api/notification-rules';

describe('NotificationRule — CRUD + 보안', () => {
  it('POST / — 201 + SEC-02 (body workspaceId 무시 → JWT WS_A)', async () => {
    prismaMock.notificationRule.create.mockResolvedValue({
      id: RULE_ID,
      workspaceId: WS_A,
      event: 'EXPORT_FAILED',
      channel: 'slack',
      config: {},
      isActive: true,
    });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        // 위조 시도 — 핸들러가 무시해야 함
        workspaceId: WS_B,
        event: 'EXPORT_FAILED',
        channel: 'slack',
        config: { url: 'https://hooks.slack.com/xxx' },
      },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.notificationRule.create.mock.calls[0][0] as { data: { workspaceId: string; event: string } };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.event).toBe('EXPORT_FAILED');
  });

  it('GET / — 200 + SEC-01 (where.workspaceId 스코프) + event 필터', async () => {
    prismaMock.notificationRule.findMany.mockResolvedValue([]);
    prismaMock.notificationRule.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?event=QA_FAILED`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.notificationRule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A, event: 'QA_FAILED' } }),
    );
  });

  it('GET /:id — 타 workspace 자원은 404 (mock null, where.workspaceId 단언)', async () => {
    prismaMock.notificationRule.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${RULE_ID}`,
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(404);
    const callArg = prismaMock.notificationRule.findFirst.mock.calls[0][0] as { where: { workspaceId: string } };
    expect(callArg.where.workspaceId).toBe(WS_B);
  });

  it('PATCH /:id — 200 + 소유검증 선행 → update', async () => {
    prismaMock.notificationRule.findFirst.mockResolvedValue({ id: RULE_ID });
    prismaMock.notificationRule.update.mockResolvedValue({ id: RULE_ID, workspaceId: WS_A, isActive: false });
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${RULE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { isActive: false },
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.notificationRule.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: RULE_ID } }),
    );
  });

  it('DELETE /:id — OPERATOR 통과 (FK 없음, OPERATOR 허용)', async () => {
    prismaMock.notificationRule.findFirst.mockResolvedValue({ id: RULE_ID });
    prismaMock.notificationRule.delete.mockResolvedValue({ id: RULE_ID });
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${RULE_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ deleted: true });
  });

  it('VIEWER POST/PATCH/DELETE → 403 + 쓰기 미호출', async () => {
    const post = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { event: 'x', channel: 'y' },
    });
    expect(post.statusCode).toBe(403);
    expect(prismaMock.notificationRule.create).not.toHaveBeenCalled();

    const patch = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${RULE_ID}`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { isActive: false },
    });
    expect(patch.statusCode).toBe(403);

    const del = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${RULE_ID}`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(del.statusCode).toBe(403);
  });

  it('POST / 누락 event → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: { channel: 'slack' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.notificationRule.create).not.toHaveBeenCalled();
  });

  it('무인증 GET / → 401 (preHandler authenticate)', async () => {
    const res = await app.inject({ method: 'GET', url: BASE });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});
