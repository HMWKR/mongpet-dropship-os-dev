/**
 * Candidates — ranking-history endpoint (R16-2 P2-10, 송민호).
 *
 * 회귀 가드:
 *   (1) OPERATOR GET → 200 + items 배열 + workspace 격리 단언
 *   (2) days 쿼리 파라미터 정합 (default 30, max 365)
 *   (3) days=400 (max 초과) → 400 VALIDATION_ERROR
 *   (4) SEC-01 — 타 workspace candidate → 404
 *   (5) 무인증 → 401 (auth-sweep 자동 커버, 본 테스트는 핸들러 진입 후 동작 검증)
 *   (6) 잘못된 UUID → 400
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
const CAND_A = '33333333-3333-3333-3333-333333333333';
const CAND_OTHER = '44444444-4444-4444-4444-444444444444';

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

describe('GET /api/candidates/:id/ranking-history', () => {
  it('(1) OPERATOR GET → 200 + items + workspace 격리 단언', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateRankingHistory.findMany.mockResolvedValue([
      {
        date: new Date('2026-05-23T00:00:00Z'),
        rank: 5,
        score: 78,
        status: 'NEW',
        source: 'daily_cron',
        createdAt: new Date('2026-05-23T00:00:01Z'),
      },
      {
        date: new Date('2026-05-22T00:00:00Z'),
        rank: 3,
        score: 82,
        status: 'NEW',
        source: 'daily_cron',
        createdAt: new Date('2026-05-22T00:00:01Z'),
      },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/ranking-history`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      success: boolean;
      data: { candidateId: string; days: number; items: Array<Record<string, unknown>> };
    };
    expect(body.success).toBe(true);
    expect(body.data.candidateId).toBe(CAND_A);
    expect(body.data.days).toBe(30);
    expect(body.data.items.length).toBe(2);
    // 시계열 순서 (date desc 정렬)
    expect((body.data.items[0]!.date as string).slice(0, 10)).toBe('2026-05-23');
    expect((body.data.items[1]!.date as string).slice(0, 10)).toBe('2026-05-22');

    // SEC-01 — findFirst 의 where 가 workspace 스코프 (run.workspaceId)
    expect(prismaMock.sourcingCandidate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: CAND_A,
          run: { workspaceId: WS_A },
        }),
      }),
    );
  });

  it('(2) days 파라미터 명시 → since 계산 + items 필터', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateRankingHistory.findMany.mockResolvedValue([]);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/ranking-history?days=7`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);

    const body = res.json() as { data: { days: number } };
    expect(body.data.days).toBe(7);

    // findMany 의 where.date.gte 가 (now - 7일) UTC 0시 정합
    const findManyArg = prismaMock.candidateRankingHistory.findMany.mock.calls[0]![0] as {
      where: { date: { gte: Date } };
    };
    const since = findManyArg.where.date.gte;
    const expected = new Date();
    expected.setUTCDate(expected.getUTCDate() - 7);
    expected.setUTCHours(0, 0, 0, 0);
    // ms 단위 비교는 fragile (실행 시간 차) → 일 단위 비교.
    expect(since.toISOString().slice(0, 10)).toBe(expected.toISOString().slice(0, 10));
  });

  it('(3) days=400 (max 초과) → 400 VALIDATION_ERROR + findMany 미호출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/ranking-history?days=400`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);

    const body = res.json() as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.candidateRankingHistory.findMany).not.toHaveBeenCalled();
  });

  it('(4) SEC-01 — 타 workspace candidate (findFirst 가 null) → 404', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_OTHER}/ranking-history`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(404);

    const body = res.json() as { success: boolean; error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');

    // findMany 미호출 (가드 통과 차단)
    expect(prismaMock.candidateRankingHistory.findMany).not.toHaveBeenCalled();
  });

  it('(5) VIEWER 도 읽기 허용 (인증된 모든 role) → 200', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateRankingHistory.findMany.mockResolvedValue([]);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/ranking-history`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
  });

  it('(6) 잘못된 UUID → 400 + findFirst 미호출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/not-a-uuid/ranking-history',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });
});
