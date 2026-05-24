/**
 * Workspace 격리 통합테스트 (SEC-01 / SEC-02) — fastify.inject + prisma mock.
 *
 * SEC-01: workspace A 토큰으로 :id 단건 조회 시, prisma where 에 호출자 workspaceId 가
 *         스코프로 들어가 타 workspace 리소스는 404 (존재 비노출). prisma mock 이 null 을
 *         반환하도록 두고, where 인자 단언으로 스코프 적용을 증명한다.
 * SEC-02: run/brief 생성 시 body 의 workspaceId 위조를 무시하고 authUser.workspaceId 를
 *         쓰는지 prisma.create 호출 인자 단언으로 확인.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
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

const RUN_ID = '44444444-4444-4444-4444-444444444444';
const CAND_ID = '55555555-5555-5555-5555-555555555555';
const BRIEF_ID = '66666666-6666-6666-6666-666666666666';

describe('SEC-01 — 타 workspace 리소스 :id 조회는 404 (스코프 where)', () => {
  it('GET /api/sourcing-runs/:id — B 소속 run 은 A 토큰에 404 + where 에 A workspaceId', async () => {
    // mock 이 (스코프 무시하면) 무엇이든 반환하더라도, 라우트는 workspaceId 조건을 where 에
    // 넣어 findFirst 하므로 실제로는 null 이 와야 정상. mock 을 null 로 두고 where 단언.
    prismaMock.sourcingRun.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `/api/sourcing-runs/${RUN_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    expect(prismaMock.sourcingRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: RUN_ID, workspaceId: WS_A } }),
    );
  });

  it('SEC-01 정밀 — mock 이 B 소속 run 을 반환해도 where 가 A 로 스코프됨을 단언', async () => {
    // 만약 라우트가 workspaceId 스코프를 빠뜨렸다면(회귀), where 인자에 workspaceId 가 없을 것.
    // 이 단언이 회귀를 컴파일/CI 단계에서 선제 포착한다.
    prismaMock.sourcingRun.findFirst.mockResolvedValue({
      id: RUN_ID,
      workspaceId: WS_B, // 타 workspace 데이터
      status: 'SUCCEEDED',
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/sourcing-runs/${RUN_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    // mock 이 반환했으므로 200 이지만, 핵심은 where 스코프 단언(회귀 가드).
    expect(prismaMock.sourcingRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ workspaceId: WS_A }) }),
    );
    // where 에 호출자 workspaceId 가 반드시 포함(스코프 누락 회귀 차단).
    const callArg = prismaMock.sourcingRun.findFirst.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(callArg.where.workspaceId).toBe(WS_A);
    expect(res.statusCode).toBe(200);
  });

  it('GET /api/candidates/:id — 간접 스코프(run.workspaceId)에 A 포함', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.sourcingCandidate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CAND_ID, run: { workspaceId: WS_A } },
      }),
    );
  });

  it('GET /api/creative/briefs/:id — 타 workspace brief 404 + where 스코프', async () => {
    prismaMock.creativeBrief.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `/api/creative/briefs/${BRIEF_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativeBrief.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: BRIEF_ID, workspaceId: WS_A }) }),
    );
  });
});

describe('SEC-02 — 생성 시 body workspaceId 위조 무시, JWT authUser.workspaceId 사용', () => {
  it('POST /api/sourcing-runs — body 에 위조 workspaceId 넣어도 create 는 A 사용', async () => {
    prismaMock.sourcingRun.create.mockResolvedValue({ id: RUN_ID, workspaceId: WS_A, status: 'RUNNING' });
    prismaMock.sourcingRun.update.mockResolvedValue({ id: RUN_ID, workspaceId: WS_A, status: 'SUCCEEDED' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        // 스키마에 없는 위조 필드 — passthrough 로 통과해도 핸들러가 무시해야 함.
        workspaceId: WS_B,
        searchIntent: { keyword: '강아지옷' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK'],
      },
    });

    expect(res.statusCode).toBe(201);
    // create 의 data.workspaceId 는 위조값(B)이 아니라 JWT 의 A 여야 함.
    const createArg = prismaMock.sourcingRun.create.mock.calls[0][0] as { data: { workspaceId: string } };
    expect(createArg.data.workspaceId).toBe(WS_A);
    expect(createArg.data.workspaceId).not.toBe(WS_B);
  });

  it('POST /api/creative/briefs — body workspaceId 위조 무시, A 로 생성', async () => {
    prismaMock.creativeBrief.create.mockResolvedValue({ id: BRIEF_ID, workspaceId: WS_A });
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        // 스키마에 없는 위조 필드 — 핸들러가 무시해야 함.
        workspaceId: WS_B,
        title: '브리프',
      },
    });
    expect(res.statusCode).toBe(201);
    const createArg = prismaMock.creativeBrief.create.mock.calls[0][0] as { data: { workspaceId: string } };
    expect(createArg.data.workspaceId).toBe(WS_A);
  });
});
