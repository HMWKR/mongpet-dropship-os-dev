/**
 * Ads Spy 라우트 통합테스트 — R13-2 NEW-3.
 *
 * 회귀 가드 (8 케이스):
 *   1. GET / — OPERATOR 200 + SEC-01 + 페이지네이션
 *   2. GET / + source=FACEBOOK 필터 → where.source 단언
 *   3. GET / + newOnly=true → where.metrics path 단언
 *   4. GET / + VIEWER 403 (OPERATOR 미만 차단)
 *   5. POST /sync OWNER → upsert N건 + aiScore 자동 계산
 *   6. POST /sync OPERATOR → 403 (APPROVER 전용)
 *   7. POST /:id/inspire OPERATOR → 201 created + AdInspiration 데이터 단언
 *   8. POST /:id/inspire 본문 invalid (targetType=garbage) → 400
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
const TARGET_ID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const BASE = '/api/admin/ads-spy';

describe('Ads Spy — GET 큐 + POST sync + POST inspire', () => {
  it('GET / (OPERATOR) — 200 + SEC-01 workspace 스코프 + 페이지네이션', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([
      { id: AD_ID, workspaceId: WS_A, source: 'FACEBOOK', externalAdId: 'x1' },
    ]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(1);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?page=1&limit=10`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { workspaceId: string };
    };
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('GET / + source=FACEBOOK → where.source = FACEBOOK', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?source=FACEBOOK`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { source?: string };
    };
    expect(callArg.where.source).toBe('FACEBOOK');
  });

  it('GET / + newOnly=true → where.metrics path/equals 단언', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?newOnly=true`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { metrics?: { path?: string[]; equals?: unknown } };
    };
    expect(callArg.where.metrics?.path).toEqual(['isNewEntry']);
    expect(callArg.where.metrics?.equals).toBe(true);
  });

  it('VIEWER GET / → 403 (OPERATOR 이상만)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.externalAdSnapshot.findMany).not.toHaveBeenCalled();
  });

  it('POST /sync (OWNER) — Mock 어댑터 20건 upsert + aiScore 자동 계산', async () => {
    // mock upsert 가 데이터를 그대로 반환
    prismaMock.externalAdSnapshot.upsert.mockImplementation((args: { create: unknown }) => {
      return Promise.resolve({
        id: AD_ID,
        ...(args.create as Record<string, unknown>),
      });
    });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/sync`,
      headers: authHeader(app, claimsA.OWNER),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as {
      synced: number;
      items: Array<{ aiScore: number }>;
    };
    // Mock pool 20건 그대로 upsert
    expect(body.synced).toBe(20);
    expect(body.items.length).toBe(20);
    // 모든 광고에 aiScore [0, 100] 정수
    for (const it of body.items) {
      expect(it.aiScore).toBeGreaterThanOrEqual(0);
      expect(it.aiScore).toBeLessThanOrEqual(100);
      expect(Number.isInteger(it.aiScore)).toBe(true);
    }
    // workspaceId 가 upsert.create.workspaceId 에 SEC-01 정합
    const firstUpsertArg = prismaMock.externalAdSnapshot.upsert.mock.calls[0][0] as {
      create: { workspaceId: string };
    };
    expect(firstUpsertArg.create.workspaceId).toBe(WS_A);
  });

  it('POST /sync OPERATOR → 403 (APPROVER 전용 — 외부 호출 비용 행위)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/sync`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.externalAdSnapshot.upsert).not.toHaveBeenCalled();
  });

  it('POST /:id/inspire (OPERATOR) — 201 + similarity default 1.0 + reason 영속', async () => {
    prismaMock.externalAdSnapshot.findFirst.mockResolvedValue({
      id: AD_ID,
      workspaceId: WS_A,
    });
    const INSPIRATION_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
    prismaMock.adInspiration.create.mockResolvedValue({
      id: INSPIRATION_ID,
      adSnapshotId: AD_ID,
      targetType: 'creative_brief',
      targetId: TARGET_ID,
      similarity: 1.0,
      reason: '겨울 패딩 광고 카피 영감',
    });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${AD_ID}/inspire`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        targetType: 'creative_brief',
        targetId: TARGET_ID,
        reason: '겨울 패딩 광고 카피 영감',
      },
    });
    expect(res.statusCode).toBe(201);
    const createArg = prismaMock.adInspiration.create.mock.calls[0][0] as {
      data: { similarity: number; targetType: string };
    };
    expect(createArg.data.similarity).toBe(1.0);
    expect(createArg.data.targetType).toBe('creative_brief');
  });

  it('POST /:id/inspire targetType=invalid → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${AD_ID}/inspire`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        targetType: 'garbage_type', // 허용: candidate/creative_asset/creative_brief 만
        targetId: TARGET_ID,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.adInspiration.create).not.toHaveBeenCalled();
  });
});

// ─── R15-3 (송민호) — minAiScore 서버측 필터 ────────────────────────────────────
describe('Ads Spy — minAiScore 서버측 필터 (R15-3)', () => {
  it('GET / + minAiScore=60 → where.aiScore.gte=60 (서버측 필터)', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?minAiScore=60`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { aiScore?: { gte?: number } };
    };
    expect(callArg.where.aiScore).toEqual({ gte: 60 });
  });

  it('GET / minAiScore 미설정 → where 에 aiScore 키 부재 (회귀 안전)', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    expect('aiScore' in callArg.where).toBe(false);
  });

  it('GET / + minAiScore=0 → where.aiScore.gte=0 (boundary 0 명시)', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?minAiScore=0`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { aiScore?: { gte?: number } };
    };
    expect(callArg.where.aiScore).toEqual({ gte: 0 });
  });

  it('GET / + minAiScore=100 → where.aiScore.gte=100 (boundary 100 정합)', async () => {
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?minAiScore=100`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { aiScore?: { gte?: number } };
    };
    expect(callArg.where.aiScore).toEqual({ gte: 100 });
  });

  it('GET / + minAiScore=101 → 400 VALIDATION_ERROR (max 100 초과)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?minAiScore=101`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.externalAdSnapshot.findMany).not.toHaveBeenCalled();
  });
});
