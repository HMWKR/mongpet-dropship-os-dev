/**
 * Winning Products 큐레이션 통합 테스트 — R16-3 P2-11.
 *
 * **한서윤 (생성AI 엔지니어), 2026-05-24**.
 *
 * 검증 범위 (6 케이스):
 *   ① 200 + Winning 자격 모두 충족만 반환 (aiSuccessScore ≥ 80 + classification 'WINNING' + rights both CLEAR)
 *   ② days/limit 기본값 (days=7, limit=20) → where.createdAt + take 검증
 *   ③ 카테고리 필터 — category=APPAREL → product.categoryPath array_contains [APPAREL] AND 추가
 *   ④ 권리 미충족 (image=CLEAR, desc=UNCLEAR) 후보는 1차 DB 필터에서 배제 — where.AND 권리 path 필터 검증
 *   ⑤ aiSuccessScore < 80 후보는 후처리에서 배제 (DB findMany 반환 5건 중 2건만 80+)
 *   ⑥ workspace 스코프 (SEC-01) — run.workspaceId 유지 + 잘못된 category 값 → 400
 *
 * **자기합리화 회피**:
 *   - "Mock fixture 1건 winning 만 단언" 차단 — 5+ 케이스로 분류 경계 검증.
 *   - "권리 미충족 후보가 응답에 우연히 없음" 차단 — where 단언 + 후처리 단언 분리.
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

// ─── 공용 fixture — 5건 (다양한 winning 자격 분포) ─────────────────────────
const FIXTURE_WINNING = [
  // c-1: 완전 자격 충족 — 점수 90 + WINNING + rights both CLEAR + saturation NEW.
  {
    id: 'c-1',
    runId: 'r-1',
    status: 'NEW',
    createdAt: new Date('2026-05-24T00:00:00Z'),
    product: {
      title: '강아지 신상 패딩',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    score: {
      score: 90,
      confidence: 'HIGH',
      marginRate: 0.4,
      breakdown: {
        aiSuccessScore: 92,
        aiSuccessClassification: 'WINNING',
        strategy: 'NEW',
        saturationScore: 15,
      },
    },
    snapshot: { platform: 'DOMEGGOOK' },
  },
  // c-2: 자격 충족 — 점수 85 + WINNING + rights + saturation NICHE.
  {
    id: 'c-2',
    runId: 'r-1',
    status: 'NEW',
    createdAt: new Date('2026-05-23T00:00:00Z'),
    product: {
      title: '반려견 니체 하네스',
      categoryPath: ['DOG', 'HARNESS'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    score: {
      score: 85,
      confidence: 'HIGH',
      marginRate: 0.45,
      breakdown: {
        aiSuccessScore: 85,
        aiSuccessClassification: 'WINNING',
        strategy: 'NICHE',
        saturationScore: 40,
      },
    },
    snapshot: { platform: 'OWNERCLAN' },
  },
  // c-3: aiSuccessScore=78 (80 미만) — 후처리에서 배제.
  {
    id: 'c-3',
    runId: 'r-1',
    status: 'NEW',
    createdAt: new Date('2026-05-23T00:00:00Z'),
    product: {
      title: '강아지 우비',
      categoryPath: ['DOG', 'APPAREL', 'RAINWEAR'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    score: {
      score: 70,
      confidence: 'MEDIUM',
      marginRate: 0.4,
      breakdown: {
        aiSuccessScore: 78, // < 80 후처리 배제.
        aiSuccessClassification: 'PROMISING',
        strategy: 'NICHE',
        saturationScore: 35,
      },
    },
    snapshot: { platform: 'DOMEGGOOK' },
  },
  // c-4: classification 'PROMISING' (분류 미충족) — 점수 85 인데 분류 PROMISING (예: rights 미충족 강등 시뮬).
  {
    id: 'c-4',
    runId: 'r-1',
    status: 'NEW',
    createdAt: new Date('2026-05-22T00:00:00Z'),
    product: {
      title: '강아지 니트 스웨터',
      categoryPath: ['DOG', 'APPAREL', 'KNIT'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    score: {
      score: 80,
      confidence: 'HIGH',
      marginRate: 0.4,
      breakdown: {
        aiSuccessScore: 85,
        aiSuccessClassification: 'PROMISING', // 분류 미충족 후처리 배제.
        strategy: 'COMPETITIVE',
        saturationScore: 60,
      },
    },
    snapshot: { platform: 'OWNERCLAN' },
  },
  // c-5: 액세서리 카테고리 — WINNING 자격 충족.
  {
    id: 'c-5',
    runId: 'r-1',
    status: 'NEW',
    createdAt: new Date('2026-05-24T00:00:00Z'),
    product: {
      title: '강아지 신상 모자',
      categoryPath: ['DOG', 'ACCESSORY', 'HAT'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    score: {
      score: 88,
      confidence: 'HIGH',
      marginRate: 0.5,
      breakdown: {
        aiSuccessScore: 90,
        aiSuccessClassification: 'WINNING',
        strategy: 'NEW',
        saturationScore: 10,
      },
    },
    snapshot: { platform: 'DOMEGGOOK' },
  },
];

/** mock findMany 헬퍼 — fixture 그대로 반환. */
function mockFindManyEcho(items: typeof FIXTURE_WINNING) {
  prismaMock.sourcingCandidate.findMany.mockResolvedValue(items as never);
  prismaMock.sourcingCandidate.count.mockResolvedValue(items.length);
}

// ─── ① 200 + Winning 자격 모두 충족만 반환 ────────────────────────────────
describe('R16-3 P2-11 — Winning Products 큐레이션', () => {
  it('① 200 + Winning 자격 (aiSuccessScore ≥ 80 + classification WINNING) 만 반환', async () => {
    mockFindManyEcho(FIXTURE_WINNING);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    const items = body.data.items as Array<{ id: string; score: { breakdown: { aiSuccessScore: number; aiSuccessClassification: string } } }>;
    // c-1, c-2, c-5 만 winning 자격 (c-3 aiScore < 80, c-4 classification != WINNING).
    const ids = items.map((i) => i.id);
    expect(ids).toContain('c-1');
    expect(ids).toContain('c-2');
    expect(ids).toContain('c-5');
    expect(ids).not.toContain('c-3'); // aiSuccessScore < 80
    expect(ids).not.toContain('c-4'); // classification != WINNING
    expect(items.length).toBe(3);
    // 모든 items 가 자격 충족.
    for (const item of items) {
      expect(item.score.breakdown.aiSuccessScore).toBeGreaterThanOrEqual(80);
      expect(item.score.breakdown.aiSuccessClassification).toBe('WINNING');
    }
  });

  // ── ② days/limit 기본값 ──────────────────────────────────────────────────
  it('② days=7, limit=20 기본값 → where.createdAt gte (7일 전) + take 60 (over-fetch limit×3)', async () => {
    mockFindManyEcho(FIXTURE_WINNING);

    const before = Date.now();
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning',
      headers: authHeader(app, claimsA.OWNER),
    });
    const after = Date.now();
    expect(res.statusCode).toBe(200);

    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { createdAt?: { gte: Date }; score?: { score?: { gte: number } } };
      take: number;
    };
    expect(findManyArg.where.createdAt?.gte).toBeInstanceOf(Date);
    const sinceMs = findManyArg.where.createdAt!.gte.getTime();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(sinceMs).toBeGreaterThanOrEqual(before - sevenDaysMs - 1000);
    expect(sinceMs).toBeLessThanOrEqual(after - sevenDaysMs + 1000);
    // score.score ≥ 60 (1차 필터).
    expect(findManyArg.where.score?.score?.gte).toBe(60);
    // take = limit(20) × 3 = 60.
    expect(findManyArg.take).toBe(60);
  });

  // ── ③ category=APPAREL 필터 ───────────────────────────────────────────────
  it('③ category=APPAREL → where.AND 에 categoryPath array_contains [APPAREL] 추가', async () => {
    mockFindManyEcho(FIXTURE_WINNING);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning?category=APPAREL',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);

    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; array_contains?: unknown; equals?: unknown } }> };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const categoryFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'categoryPath',
    );
    expect(categoryFilter).toBeDefined();
    expect(categoryFilter!.product?.array_contains).toEqual(['APPAREL']);
  });

  // ── ④ 권리 둘 다 CLEAR DB 필터 검증 ───────────────────────────────────────
  it('④ 권리 필터 — where.AND 에 imageRightsStatus=CLEAR + descriptionRightsStatus=CLEAR 두 필터', async () => {
    mockFindManyEcho(FIXTURE_WINNING);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);

    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; equals: string } }> };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const imageFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'imageRightsStatus',
    );
    const descFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'descriptionRightsStatus',
    );
    expect(imageFilter?.product?.equals).toBe('CLEAR');
    expect(descFilter?.product?.equals).toBe('CLEAR');
  });

  // ── ⑤ aiSuccessScore < 80 후보 후처리 배제 ────────────────────────────────
  it('⑤ aiSuccessScore < 80 / classification != WINNING 후보는 후처리에서 배제', async () => {
    // c-3 (aiScore 78 PROMISING), c-4 (aiScore 85 PROMISING) — 둘 다 배제.
    const onlyEdgeCases = [FIXTURE_WINNING[2], FIXTURE_WINNING[3]];
    mockFindManyEcho(onlyEdgeCases);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.items.length).toBe(0); // 둘 다 후처리 배제.
    expect(body.data.total).toBe(0);
  });

  // ── ⑥ workspace 스코프 + 잘못된 category ─────────────────────────────────
  it('⑥ SEC-01 workspace 스코프 유지 + 잘못된 category 값 → 400', async () => {
    mockFindManyEcho([]);
    const okRes = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(okRes.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { run?: { workspaceId: string } };
    };
    expect(findManyArg.where.run?.workspaceId).toBe(WS_A);

    // 잘못된 category 값 (enum 외) → 400.
    const badRes = await app.inject({
      method: 'GET',
      url: '/api/candidates/winning?category=BOGUS',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(badRes.statusCode).toBe(400);
    const badBody = badRes.json();
    expect(badBody.success).toBe(false);
    expect(badBody.error.code).toBe('VALIDATION_ERROR');
    expect(badBody.error.message).toContain('category');
  });
});
