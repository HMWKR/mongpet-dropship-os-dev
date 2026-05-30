/**
 * R38-B (박지훈 + 송민호, 2026-05-27) — R37 listQuerySchema 7 차원 + 6 정렬 + dedupe 단위 회귀.
 *
 * 검증 영역:
 *  - listQuerySchema 7 차원 + 6 sortBy 옵션 — 각 케이스별 prisma where/orderBy 정확 빌드
 *  - JSONB filter 동적 결합 (keyword string_contains / platforms array_contains OR / category array_contains)
 *  - GET /sourcing-runs 응답 sendPaginated 정합
 *
 * dedupe 분기는 multiSupplierSearch + sourcingCandidate.findMany 모킹 후 별 spec 으로 영속 의제 (본 파일은 listQuery 영역).
 *
 * 패턴: sourcing-delete.test.ts 와 동일 — vi.hoisted prisma mock + buildTestApp.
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
  // 기본: 빈 결과
  prismaMock.sourcingRun.findMany.mockResolvedValue([]);
  prismaMock.sourcingRun.count.mockResolvedValue(0);
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const URL = '/api/sourcing-runs';

describe('R37 listQuerySchema — 페이지네이션 default', () => {
  it('필터 없음 → workspaceId 만 where + createdAt desc orderBy + page=1/limit=20', async () => {
    const res = await app.inject({
      method: 'GET',
      url: URL,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.sourcingRun.findMany).toHaveBeenCalledTimes(1);
    const call = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!;
    expect(call.where).toEqual({ workspaceId: WS_A });
    expect(call.orderBy).toEqual({ createdAt: 'desc' });
    expect(call.skip).toBe(0);
    expect(call.take).toBe(20);
  });
});

describe('R37 listQuerySchema — F1-2 status array', () => {
  it('status=RUNNING,SUCCEEDED → where.status.in 배열', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?status=RUNNING,SUCCEEDED`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      status?: { in?: string[] };
    };
    expect(where.status?.in).toEqual(['RUNNING', 'SUCCEEDED']);
  });
});

describe('R37 listQuerySchema — F1-5 totalCandidates 범위', () => {
  it('totalCandidatesMin=10&totalCandidatesMax=100 → gte/lte', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?totalCandidatesMin=10&totalCandidatesMax=100`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      totalCandidates?: { gte?: number; lte?: number };
    };
    expect(where.totalCandidates?.gte).toBe(10);
    expect(where.totalCandidates?.lte).toBe(100);
  });

  it('min 만 → gte 만 (lte undefined)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?totalCandidatesMin=5`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      totalCandidates?: { gte?: number; lte?: number };
    };
    expect(where.totalCandidates?.gte).toBe(5);
    expect(where.totalCandidates?.lte).toBeUndefined();
  });
});

describe('R37 listQuerySchema — F1-6 date 범위', () => {
  it('dateFrom + dateTo → createdAt.gte/lte Date 객체', async () => {
    const from = '2026-05-01T00:00:00.000Z';
    const to = '2026-05-27T23:59:59.000Z';
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?dateFrom=${from}&dateTo=${to}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      createdAt?: { gte?: Date; lte?: Date };
    };
    expect(where.createdAt?.gte).toBeInstanceOf(Date);
    expect(where.createdAt?.lte).toBeInstanceOf(Date);
    expect(where.createdAt?.gte?.toISOString()).toBe(from);
  });
});

describe('R37 listQuerySchema — F1-1 keyword JSONB ILIKE', () => {
  it('keyword=강아지 → searchIntent JSONB path keyword string_contains', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?keyword=${encodeURIComponent('강아지')}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      AND?: Array<{ searchIntent?: { path?: string[]; string_contains?: string } }>;
    };
    expect(where.AND).toBeDefined();
    expect(where.AND?.[0]?.searchIntent).toEqual({
      path: ['keyword'],
      string_contains: '강아지',
    });
  });
});

describe('R37 listQuerySchema — F1-3 platforms JSONB array_contains OR', () => {
  it('platforms=DOMEGGOOK,OWNERCLAN → OR 2 array_contains', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?platforms=DOMEGGOOK,OWNERCLAN`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      AND?: Array<{ OR?: Array<{ searchIntent?: { path?: string[]; array_contains?: string } }> }>;
    };
    // platforms 는 jsonbAnd[0] 또는 [1] 위치 (keyword 없으면 [0])
    const orClause = where.AND?.find((c) => c.OR !== undefined)?.OR;
    expect(orClause).toHaveLength(2);
    expect(orClause?.[0]?.searchIntent).toEqual({
      path: ['platforms'],
      array_contains: 'DOMEGGOOK',
    });
    expect(orClause?.[1]?.searchIntent).toEqual({
      path: ['platforms'],
      array_contains: 'OWNERCLAN',
    });
  });
});

describe('R37 listQuerySchema — F1-4 category', () => {
  it('category=FOOD → searchIntent JSONB categoryPath array_contains', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?category=FOOD`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      AND?: Array<{ searchIntent?: { path?: string[]; array_contains?: string } }>;
    };
    const catClause = where.AND?.find((c) => c.searchIntent?.path?.[0] === 'categoryPath');
    expect(catClause?.searchIntent).toEqual({
      path: ['categoryPath'],
      array_contains: 'FOOD',
    });
  });
});

describe('R37 listQuerySchema — F1-7 sortBy 6 옵션', () => {
  it.each([
    ['createdAt_desc', { createdAt: 'desc' }],
    ['createdAt_asc', { createdAt: 'asc' }],
    ['totalCandidates_desc', { totalCandidates: 'desc' }],
    ['totalCandidates_asc', { totalCandidates: 'asc' }],
    ['keyword_asc', { createdAt: 'desc' }], // JSONB Prisma 미지원 → createdAt fallback
    ['category_asc', { createdAt: 'desc' }], // JSONB Prisma 미지원 → createdAt fallback
  ])('sortBy=%s → orderBy %o', async (sortBy, expectedOrderBy) => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?sortBy=${sortBy}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const orderBy = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.orderBy;
    expect(orderBy).toEqual(expectedOrderBy);
  });
});

describe('R37 listQuerySchema — 페이지네이션 + 정렬 결합', () => {
  it('page=2&limit=50&sortBy=totalCandidates_desc → skip 50 take 50 totalCandidates desc', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?page=2&limit=50&sortBy=totalCandidates_desc`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const call = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!;
    expect(call.skip).toBe(50);
    expect(call.take).toBe(50);
    expect(call.orderBy).toEqual({ totalCandidates: 'desc' });
  });
});

describe('R37 listQuerySchema — 잘못된 query VALIDATION_ERROR', () => {
  it('totalCandidatesMin=-1 → 400 (z.coerce.number().int().nonnegative())', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?totalCandidatesMin=-1`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingRun.findMany).not.toHaveBeenCalled();
  });

  it('sortBy=invalid → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?sortBy=invalid_option`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingRun.findMany).not.toHaveBeenCalled();
  });

  it('dateFrom=invalid-date → 400 (z.string().datetime())', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?dateFrom=not-a-date`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});

describe('R37 listQuerySchema — SEC-01 workspace 스코프 영속', () => {
  it('workspaceA 토큰 + 필터 → where.workspaceId=WS_A 고정', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${URL}?keyword=test&status=RUNNING`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const where = prismaMock.sourcingRun.findMany.mock.calls[0]![0]!.where as {
      workspaceId?: string;
    };
    expect(where.workspaceId).toBe(WS_A);
  });
});
