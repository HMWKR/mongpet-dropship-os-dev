/**
 * Sourcing run — 자동 ImageEmbedding 인덱싱 통합 회귀 가드 (R16-4, 이준혁).
 *
 * 검증 매트릭스:
 *   1. AUTO_INDEX_EMBEDDINGS=true → 후보 생성 후 imageEmbedding.upsert 호출됨 (BG job 완료 후)
 *   2. AUTO_INDEX_EMBEDDINGS=false / 미설정 → imageEmbedding.upsert 호출 0회 (회귀 안전)
 *
 * BG job (setImmediate) 동작 보장 검증 — sourcing 응답 후 setImmediate 큐 비우기.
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
let originalEnv: string | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  originalEnv = process.env.AUTO_INDEX_EMBEDDINGS;
  app = await buildTestApp();
});

afterEach(async () => {
  await app.close();
  if (originalEnv === undefined) {
    delete process.env.AUTO_INDEX_EMBEDDINGS;
  } else {
    process.env.AUTO_INDEX_EMBEDDINGS = originalEnv;
  }
});

/**
 * setImmediate 큐 비우기 — BG job 완료 대기.
 *
 * sourcing run 응답이 반환되어도 setImmediate 의 인덱싱 job 은 다음 tick 에 실행.
 * 테스트는 그 tick 까지 대기해야 imageEmbedding.upsert 단언 가능.
 *
 * 단일 setImmediate await — node 단일 매크로태스크 사이클.
 * BG job 자체가 또 다른 await 를 포함하면 다음 tick 까지 더 기다려야 하지만
 * autoIndexCandidate 는 prisma upsert mock 이 즉시 resolve → 단일 tick 충분.
 */
async function drainBackgroundJobs(): Promise<void> {
  // 두 번 setImmediate 대기 — BG job 내부의 await prisma.upsert resolve 완료 보장.
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('Sourcing run — AUTO_INDEX_EMBEDDINGS 분기 (R16-4)', () => {
  beforeEach(() => {
    prismaMock.sourcingRun.create.mockResolvedValue({
      id: 'run-auto-1',
      workspaceId: WS_A,
      status: 'RUNNING',
    });
    prismaMock.sourcingRun.update.mockResolvedValue({
      id: 'run-auto-1',
      workspaceId: WS_A,
      status: 'SUCCEEDED',
    });
    prismaMock.wholesaleSkuSnapshot.create.mockImplementation(async (args: unknown) => ({
      id: `snap-${(args as { data: { sourceProductId: string } }).data.sourceProductId}`,
    }));
    prismaMock.sourcingCandidate.create.mockImplementation(async (args: unknown) => ({
      id: `cand-${(args as { data: { snapshotId: string } }).data.snapshotId}`,
    }));
    prismaMock.opportunityScore.create.mockResolvedValue(undefined);
    prismaMock.imageEmbedding.upsert.mockResolvedValue({ id: 'emb-x' });
  });

  it('AUTO_INDEX_EMBEDDINGS=true → BG job 후 imageEmbedding.upsert ≥ 1회 호출', async () => {
    process.env.AUTO_INDEX_EMBEDDINGS = 'true';

    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        searchIntent: { keyword: '강아지 패딩' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK'],
      },
    });
    expect(res.statusCode).toBe(201);

    // BG job 완료 대기.
    await drainBackgroundJobs();

    // 후보당 mainImageUrl 1장+ 자동 인덱싱 — mock 도매매 fixture 5건 × 평균 3장 ≈ 15 호출.
    expect(prismaMock.imageEmbedding.upsert).toHaveBeenCalled();
    expect(prismaMock.imageEmbedding.upsert.mock.calls.length).toBeGreaterThanOrEqual(1);

    // upsert 호출 인자 검증 — targetType='candidate' + workspaceId 정합.
    const firstCall = prismaMock.imageEmbedding.upsert.mock.calls[0]![0] as {
      where: { targetType_targetId_imageUrl: { targetType: string } };
      create: { workspaceId: string; targetType: string; model: string };
    };
    expect(firstCall.where.targetType_targetId_imageUrl.targetType).toBe('candidate');
    expect(firstCall.create.workspaceId).toBe(WS_A);
    expect(firstCall.create.model).toBe('mock');
  });

  it('AUTO_INDEX_EMBEDDINGS=false → imageEmbedding.upsert 0회 (회귀 안전)', async () => {
    process.env.AUTO_INDEX_EMBEDDINGS = 'false';

    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        searchIntent: { keyword: '강아지 패딩' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK'],
      },
    });
    expect(res.statusCode).toBe(201);

    await drainBackgroundJobs();
    expect(prismaMock.imageEmbedding.upsert).not.toHaveBeenCalled();
  });

  it('AUTO_INDEX_EMBEDDINGS 미설정 → imageEmbedding.upsert 0회 (default OFF)', async () => {
    delete process.env.AUTO_INDEX_EMBEDDINGS;

    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        searchIntent: { keyword: '하네스' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK'],
      },
    });
    expect(res.statusCode).toBe(201);

    await drainBackgroundJobs();
    expect(prismaMock.imageEmbedding.upsert).not.toHaveBeenCalled();
  });
});
