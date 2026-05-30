/**
 * CreativeExperiment CRUD 통합테스트.
 *
 * 회귀 가드: CRUD + SEC-01/02 + RBAC + hasWinner 필터 + winnerAssetId null 명시 vs 미지정 구분.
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

import { buildTestApp, claimsA, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const EXP_ID = '55555555-5555-5555-5555-555555555555';
const WINNER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const BASE = '/api/creative/experiments';

describe('CreativeExperiment — CRUD + 보안', () => {
  it('POST / (OPERATOR) — 201 + SEC-02 (body workspaceId 위조 무시)', async () => {
    prismaMock.creativeExperiment.create.mockResolvedValue({
      id: EXP_ID,
      workspaceId: WS_A,
      name: 'thumbnail A/B',
      variants: [{ assetId: 'a1' }, { assetId: 'a2' }],
      winnerAssetId: null,
    });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        workspaceId: WS_B, // 위조
        name: 'thumbnail A/B',
        variants: [{ assetId: 'a1' }, { assetId: 'a2' }],
      },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.creativeExperiment.create.mock.calls[0][0] as { data: { workspaceId: string } };
    expect(arg.data.workspaceId).toBe(WS_A);
  });

  it('GET /?hasWinner=true → where.winnerAssetId = { not: null }', async () => {
    prismaMock.creativeExperiment.findMany.mockResolvedValue([]);
    prismaMock.creativeExperiment.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?hasWinner=true`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeExperiment.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; winnerAssetId?: { not: null } | null };
    };
    expect(callArg.where.workspaceId).toBe(WS_A);
    expect(callArg.where.winnerAssetId).toEqual({ not: null });
  });

  it('GET /?hasWinner=false → where.winnerAssetId === null', async () => {
    prismaMock.creativeExperiment.findMany.mockResolvedValue([]);
    prismaMock.creativeExperiment.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?hasWinner=false`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeExperiment.findMany.mock.calls[0][0] as {
      where: { winnerAssetId?: { not: null } | null };
    };
    expect(callArg.where.winnerAssetId).toBeNull();
  });

  it('PATCH /:id — winnerAssetId 명시 → update.data.winnerAssetId 설정', async () => {
    prismaMock.creativeExperiment.findFirst.mockResolvedValue({ id: EXP_ID });
    prismaMock.creativeExperiment.update.mockResolvedValue({
      id: EXP_ID,
      workspaceId: WS_A,
      winnerAssetId: WINNER_ID,
    });
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${EXP_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { winnerAssetId: WINNER_ID },
    });
    expect(res.statusCode).toBe(200);
    const arg = prismaMock.creativeExperiment.update.mock.calls[0][0] as { data: { winnerAssetId?: string | null } };
    expect(arg.data.winnerAssetId).toBe(WINNER_ID);
  });

  it('PATCH /:id — winnerAssetId: null 명시 → update 에 null 전달 (우승자 해제)', async () => {
    prismaMock.creativeExperiment.findFirst.mockResolvedValue({ id: EXP_ID });
    prismaMock.creativeExperiment.update.mockResolvedValue({ id: EXP_ID, workspaceId: WS_A, winnerAssetId: null });
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${EXP_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { winnerAssetId: null },
    });
    expect(res.statusCode).toBe(200);
    const arg = prismaMock.creativeExperiment.update.mock.calls[0][0] as { data: { winnerAssetId?: string | null } };
    expect(arg.data.winnerAssetId).toBeNull();
  });

  it('DELETE /:id (OPERATOR) — 200 (FK 없음, OPERATOR 허용)', async () => {
    prismaMock.creativeExperiment.findFirst.mockResolvedValue({ id: EXP_ID });
    prismaMock.creativeExperiment.delete.mockResolvedValue({ id: EXP_ID });
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${EXP_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
  });

  it('VIEWER POST → 403, GET → 200', async () => {
    const post = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { name: 'x' },
    });
    expect(post.statusCode).toBe(403);
    expect(prismaMock.creativeExperiment.create).not.toHaveBeenCalled();

    prismaMock.creativeExperiment.findMany.mockResolvedValue([]);
    prismaMock.creativeExperiment.count.mockResolvedValue(0);
    const get = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(get.statusCode).toBe(200);
  });

  it('PATCH winnerAssetId 가 UUID 가 아니면 → 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${EXP_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { winnerAssetId: 'not-a-uuid' },
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.creativeExperiment.update).not.toHaveBeenCalled();
  });
});
