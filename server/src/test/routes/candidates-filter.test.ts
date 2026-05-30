/**
 * Candidates listQuerySchema 16필드 확장 — 통합테스트 (R10 Phase 2-BE).
 *
 * 검증 축 6개 (사용자 명세):
 *   ① imageRightsStatus=CLEAR  → where.AND 에 product path 필터 + 결과 product.imageRightsStatus 검증
 *   ② descriptionRightsStatus=CLEAR → 동일 패턴
 *   ③ allRightsClear=true → image && desc 둘 다 CLEAR (AND 두 필터)
 *   ④ keyword='후드' → product.title string_contains
 *   ⑤ sortBy=score, sortDir=desc → orderBy: { score: { score: 'desc' } }
 *   ⑥ minSupplyPrice=5000 & maxSupplyPrice=20000 → 후처리 필터 (페이지 단위)
 *
 * 추가 회귀 가드:
 *   - workspace 스코프 유지 (SEC-01 — run.workspaceId 간접 필터)
 *   - 잘못된 enum 값 → 400 + 필드명 노출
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

// ─── 공용 fixture — 8개 mock 후보 (mock.ts 5분포 + R11-2 공급자 메타 6필드 정합) ──
// R11-2 신규 — supplierMeta 6필드 채움. mock.ts 분포(한국/서울 4·한국/부산 2·China/Yiwu 1·China/Guangzhou 1).
const FIXTURE_CANDIDATES = [
  {
    id: 'c-1',
    runId: 'r-1',
    status: 'NEW',
    product: {
      title: '강아지 패딩 코트',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
      imageUrls: ['a.jpg', 'b.jpg'],
      supplierMeta: {
        supplierLocation: '한국/서울',
        shippingDays: { min: 1, max: 3 },
        minOrderQty: 1,
        supplierVerified: true,
        supplierRating: 4.8,
        priceHistoryHash: 'h1',
      },
    },
    pricing: { supplyPrice: 8500, shippingFee: 2500, recommendedSalePrice: 15400, targetMarginRate: 0.4 },
    compliance: { kcNumber: 'KC-001' },
    score: { score: 85, marginRate: 0.4, confidence: 'HIGH' },
    snapshot: { platform: 'DOMEGGOOK' },
  },
  {
    id: 'c-2',
    runId: 'r-1',
    status: 'NEW',
    product: {
      title: '반려견 하네스 후드',
      categoryPath: ['DOG', 'HARNESS'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'UNCLEAR',
      imageUrls: ['c.jpg'],
      supplierMeta: {
        supplierLocation: '한국/서울',
        shippingDays: { min: 1, max: 3 },
        minOrderQty: 1,
        supplierVerified: true,
        supplierRating: 4.5,
        priceHistoryHash: 'h2',
      },
    },
    pricing: { supplyPrice: 5200, shippingFee: 2500, recommendedSalePrice: 10780, targetMarginRate: 0.4 },
    compliance: { kcNumber: null },
    score: { score: 60, marginRate: 0.4, confidence: 'MEDIUM' },
    snapshot: { platform: 'DOMEGGOOK' },
  },
  {
    id: 'c-3',
    runId: 'r-1',
    status: 'NEW',
    product: {
      title: '강아지 우비 후드 레인코트',
      categoryPath: ['DOG', 'APPAREL', 'RAINWEAR'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
      imageUrls: ['d.jpg', 'e.jpg', 'f.jpg'],
      supplierMeta: {
        supplierLocation: '한국/서울',
        shippingDays: { min: 1, max: 3 },
        minOrderQty: 10, // 사입
        supplierVerified: true,
        supplierRating: 4.2,
        priceHistoryHash: 'h3',
      },
    },
    pricing: { supplyPrice: 4800, shippingFee: 2500, recommendedSalePrice: 10220, targetMarginRate: 0.4 },
    compliance: { kcNumber: null },
    score: { score: 72, marginRate: 0.4, confidence: 'MEDIUM' },
    snapshot: { platform: 'DOMEGGOOK' },
  },
  {
    id: 'c-4',
    runId: 'r-1',
    status: 'NEW',
    product: {
      title: '강아지 신발 부츠',
      categoryPath: ['DOG', 'ACCESSORY', 'SHOES'],
      imageRightsStatus: 'UNKNOWN',
      descriptionRightsStatus: 'UNKNOWN',
      imageUrls: [],
      supplierMeta: {
        supplierLocation: '한국/부산',
        shippingDays: { min: 1, max: 3 },
        minOrderQty: 1, // 위탁
        supplierVerified: false, // 미검증
        supplierRating: 3.1,
        priceHistoryHash: 'h4',
      },
    },
    pricing: { supplyPrice: 3500, shippingFee: 2500, recommendedSalePrice: 8400, targetMarginRate: 0.4 },
    compliance: { kcNumber: null },
    score: { score: 40, marginRate: 0.4, confidence: 'LOW' },
    snapshot: { platform: 'OWNERCLAN' },
  },
  {
    id: 'c-5',
    runId: 'r-1',
    status: 'NEW',
    product: {
      title: '강아지 니트 스웨터',
      categoryPath: ['DOG', 'APPAREL', 'KNIT'],
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
      imageUrls: ['g.jpg', 'h.jpg'],
      supplierMeta: {
        supplierLocation: 'China/Yiwu',
        shippingDays: { min: 5, max: 14 }, // 해외 직배
        minOrderQty: 50, // 대량
        supplierVerified: false, // 미검증
        supplierRating: 3.8,
        priceHistoryHash: 'h5',
      },
    },
    pricing: { supplyPrice: 25000, shippingFee: 3000, recommendedSalePrice: 39200, targetMarginRate: 0.4 },
    compliance: { kcNumber: 'KC-005' },
    score: { score: 90, marginRate: 0.4, confidence: 'HIGH' },
    snapshot: { platform: 'OWNERCLAN' },
  },
];

/** mock 결과 헬퍼 — findMany 가 인자(where) 에 맞게 필터해서 반환하도록 시뮬레이션. */
function mockFindManyEcho(items: typeof FIXTURE_CANDIDATES) {
  prismaMock.sourcingCandidate.findMany.mockResolvedValue(items as never);
  prismaMock.sourcingCandidate.count.mockResolvedValue(items.length);
}

// ─── ① imageRightsStatus=CLEAR ──────────────────────────────────────────────
describe('R10 — imageRightsStatus 필터', () => {
  it('imageRightsStatus=CLEAR — where.AND 에 path 필터 + 결과 모두 CLEAR', async () => {
    const clearOnly = FIXTURE_CANDIDATES.filter((c) => c.product.imageRightsStatus === 'CLEAR');
    mockFindManyEcho(clearOnly);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?imageRightsStatus=CLEAR',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    // 회귀 가드 — where.AND 에 image rights path 필터 포함
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; equals: string } }> };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const productFilters = findManyArg.where.AND!.filter((c) => c.product?.path?.[0] === 'imageRightsStatus');
    expect(productFilters.length).toBe(1);
    expect(productFilters[0].product?.equals).toBe('CLEAR');

    // 결과 envelope — 모든 항목이 CLEAR
    const body = res.json();
    expect(body.success).toBe(true);
    for (const item of body.data.items) {
      expect(item.product.imageRightsStatus).toBe('CLEAR');
    }
  });
});

// ─── ② descriptionRightsStatus=CLEAR ────────────────────────────────────────
describe('R10 — descriptionRightsStatus 필터 (사용자 명세 핵심)', () => {
  it('descriptionRightsStatus=CLEAR — where.AND 에 path 필터 + 결과 모두 desc=CLEAR', async () => {
    const descClearOnly = FIXTURE_CANDIDATES.filter(
      (c) => c.product.descriptionRightsStatus === 'CLEAR',
    );
    mockFindManyEcho(descClearOnly);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?descriptionRightsStatus=CLEAR',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; equals: string } }> };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const descFilters = findManyArg.where.AND!.filter(
      (c) => c.product?.path?.[0] === 'descriptionRightsStatus',
    );
    expect(descFilters.length).toBe(1);
    expect(descFilters[0].product?.equals).toBe('CLEAR');

    for (const item of res.json().data.items) {
      expect(item.product.descriptionRightsStatus).toBe('CLEAR');
    }
  });
});

// ─── ③ allRightsClear=true ──────────────────────────────────────────────────
describe('R10 — allRightsClear 통합 필터', () => {
  it('allRightsClear=true → image && desc 둘 다 CLEAR (AND 두 필터)', async () => {
    const bothClear = FIXTURE_CANDIDATES.filter(
      (c) =>
        c.product.imageRightsStatus === 'CLEAR' && c.product.descriptionRightsStatus === 'CLEAR',
    );
    mockFindManyEcho(bothClear);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?allRightsClear=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; equals: string } }> };
    };
    // image + desc 두 필터 모두 AND 에 포함
    const imageFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'imageRightsStatus',
    );
    const descFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'descriptionRightsStatus',
    );
    expect(imageFilter?.product?.equals).toBe('CLEAR');
    expect(descFilter?.product?.equals).toBe('CLEAR');

    // 결과 모두 둘 다 CLEAR
    for (const item of res.json().data.items) {
      expect(item.product.imageRightsStatus).toBe('CLEAR');
      expect(item.product.descriptionRightsStatus).toBe('CLEAR');
    }
  });
});

// ─── ④ keyword='후드' ───────────────────────────────────────────────────────
describe('R10 — keyword 검색 필터', () => {
  it("keyword='후드' → product.title string_contains 필터 + 결과 title.includes('후드')", async () => {
    const hoodie = FIXTURE_CANDIDATES.filter((c) => c.product.title.includes('후드'));
    mockFindManyEcho(hoodie);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?keyword=' + encodeURIComponent('후드'),
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; string_contains: string } }> };
    };
    const titleFilter = findManyArg.where.AND!.find((c) => c.product?.path?.[0] === 'title');
    expect(titleFilter?.product?.string_contains).toBe('후드');

    for (const item of res.json().data.items) {
      expect(item.product.title).toContain('후드');
    }
  });
});

// ─── ⑤ sortBy=score, sortDir=desc ──────────────────────────────────────────
describe('R10 — 정렬 (sortBy/sortDir)', () => {
  it('sortBy=score, sortDir=desc → orderBy: { score: { score: "desc" } } + 결과 점수 내림차순', async () => {
    // 점수 내림차순 정렬된 fixture (mock 이 정렬 결과만 반환).
    const sortedByScore = [...FIXTURE_CANDIDATES].sort((a, b) => b.score.score - a.score.score);
    mockFindManyEcho(sortedByScore);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?sortBy=score&sortDir=desc',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      orderBy: { score?: { score?: string } };
    };
    // 관계 정렬 — score 관계의 score 필드 desc
    expect(findManyArg.orderBy).toEqual({ score: { score: 'desc' } });

    // 결과가 점수 내림차순
    const items = res.json().data.items as Array<{ score: { score: number } }>;
    for (let i = 1; i < items.length; i++) {
      expect(items[i].score.score).toBeLessThanOrEqual(items[i - 1].score.score);
    }
  });
});

// ─── ⑥ 가격 범위 (후처리 필터) ───────────────────────────────────────────────
describe('R10 — 가격 범위 후처리 필터 (Prisma JsonFilter 숫자 비교 미지원 → client-side)', () => {
  it('minSupplyPrice=5000 & maxSupplyPrice=20000 → 페이지 단위 후처리로 범위 내만 반환', async () => {
    // mock 은 전체 fixture 반환 (Prisma 가 JSON 숫자 범위 필터를 못 거니까).
    mockFindManyEcho(FIXTURE_CANDIDATES);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?minSupplyPrice=5000&maxSupplyPrice=20000',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    // 결과 — 가격 범위 후처리 결과만 (c-1: 8500, c-2: 5200 → 2건)
    // c-3 (4800 < 5000), c-4 (3500 < 5000), c-5 (25000 > 20000) 제외.
    const items = res.json().data.items as Array<{ pricing: { supplyPrice: number } }>;
    expect(items.length).toBe(2);
    for (const item of items) {
      expect(item.pricing.supplyPrice).toBeGreaterThanOrEqual(5000);
      expect(item.pricing.supplyPrice).toBeLessThanOrEqual(20000);
    }
    // 정확 후보 id 단언 (회귀 가드)
    const ids = (items as Array<{ id: string; pricing: { supplyPrice: number } }>).map((i) => i.id);
    expect(ids).toContain('c-1');
    expect(ids).toContain('c-2');
  });
});

// ─── 추가 회귀 가드 — workspace 스코프 + 잘못된 enum ──────────────────────────
describe('R10 — workspace 격리 + 입력 검증', () => {
  it('SEC-01 — 모든 필터 누적 시에도 run.workspaceId 스코프 유지', async () => {
    mockFindManyEcho([]);
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?imageRightsStatus=CLEAR&descriptionRightsStatus=CLEAR&sortBy=score',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { run?: { workspaceId: string } };
    };
    expect(findManyArg.where.run?.workspaceId).toBe(WS_A);
  });

  it('잘못된 imageRightsStatus 값 → 400 + 필드명 노출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?imageRightsStatus=BOGUS',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    // 메시지에 필드명 노출 (사용자 명세 — q.error.issues[0].message 활용)
    expect(body.error.message).toContain('imageRightsStatus');
  });
});

// ─── R11-2 — 공급자 메타 필터 6종 (gap-analysis §5-B P1-1/P1-2) ─────────────
//
// 검증 축 (사용자 명세 그대로):
//   ① supplierLocation='한국' → 결과 모두 한국 위치 (partial match string_contains)
//   ② minShippingDays=5 → 후처리 — 5일 이상만 (해외 직배 격리)
//   ③ minMoq=10 → 후처리 — 사입+대량 분포만 (위탁 제외)
//   ④ supplierVerified=true → DB path 필터 — 검증 셀러만
//   ⑤ minSupplierRating=4 → 후처리 — 평점 4 이상만
//   ⑥ 복합 — 한국 + 빠른배송(maxShippingDays=3) + 검증 셀러 → 교차 검증
//
// **fixture 분포 (회상)**:
//   c-1: 한국/서울, 1~3일, MOQ=1, verified=true, rating=4.8
//   c-2: 한국/서울, 1~3일, MOQ=1, verified=true, rating=4.5
//   c-3: 한국/서울, 1~3일, MOQ=10, verified=true, rating=4.2
//   c-4: 한국/부산, 1~3일, MOQ=1, verified=false, rating=3.1
//   c-5: China/Yiwu, 5~14일, MOQ=50, verified=false, rating=3.8

describe('R11-2 — 공급자 메타 필터 (gap-analysis §5-B P1-1/P1-2)', () => {
  it('① supplierLocation="한국" → partial match string_contains + 결과 모두 한국 위치', async () => {
    const koreanOnly = FIXTURE_CANDIDATES.filter((c) =>
      c.product.supplierMeta.supplierLocation.startsWith('한국'),
    );
    mockFindManyEcho(koreanOnly);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?supplierLocation=' + encodeURIComponent('한국'),
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    // 회귀 가드 — where.AND 에 supplierMeta.supplierLocation path + string_contains 필터
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { AND?: Array<{ product?: { path: string[]; string_contains?: string; equals?: unknown } }> };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const locFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'supplierMeta' && c.product?.path?.[1] === 'supplierLocation',
    );
    expect(locFilter?.product?.string_contains).toBe('한국');

    // 결과 모두 한국 위치
    const body = res.json();
    expect(body.success).toBe(true);
    for (const item of body.data.items) {
      expect(item.product.supplierMeta.supplierLocation).toContain('한국');
    }
  });

  it('② minShippingDays=5 → 후처리로 5일 이상만 (해외 직배 격리, c-5만)', async () => {
    // 후처리 필터라 mock 은 fixture 전체 반환.
    mockFindManyEcho(FIXTURE_CANDIDATES);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?minShippingDays=5',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{
      id: string;
      product: { supplierMeta: { shippingDays: { min: number } } };
    }>;
    // c-5 (5~14일) 만 통과. c-1~c-4 는 모두 1~3일.
    expect(items.length).toBe(1);
    expect(items[0].id).toBe('c-5');
    expect(items[0].product.supplierMeta.shippingDays.min).toBeGreaterThanOrEqual(5);
  });

  it('③ minMoq=10 → 후처리로 사입+대량 분포만 (c-3=10, c-5=50)', async () => {
    mockFindManyEcho(FIXTURE_CANDIDATES);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?minMoq=10',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{
      id: string;
      product: { supplierMeta: { minOrderQty: number } };
    }>;
    // c-3 (MOQ=10) + c-5 (MOQ=50). c-1/c-2/c-4 는 MOQ=1 (위탁) 제외.
    expect(items.length).toBe(2);
    const ids = items.map((i) => i.id).sort();
    expect(ids).toEqual(['c-3', 'c-5']);
    for (const item of items) {
      expect(item.product.supplierMeta.minOrderQty).toBeGreaterThanOrEqual(10);
    }
  });

  it('④ supplierVerified=true → DB path 필터 + 결과 모두 검증 셀러', async () => {
    const verifiedOnly = FIXTURE_CANDIDATES.filter(
      (c) => c.product.supplierMeta.supplierVerified === true,
    );
    mockFindManyEcho(verifiedOnly);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?supplierVerified=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    // 회귀 가드 — where.AND 에 supplierMeta.supplierVerified path + equals 필터
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: {
        AND?: Array<{ product?: { path: string[]; equals?: unknown; string_contains?: string } }>;
      };
    };
    expect(findManyArg.where.AND).toBeDefined();
    const verFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'supplierMeta' && c.product?.path?.[1] === 'supplierVerified',
    );
    expect(verFilter?.product?.equals).toBe(true);

    // 결과 모두 검증 셀러
    const items = res.json().data.items as Array<{
      product: { supplierMeta: { supplierVerified: boolean } };
    }>;
    for (const item of items) {
      expect(item.product.supplierMeta.supplierVerified).toBe(true);
    }
  });

  it('⑤ minSupplierRating=4 → 후처리로 평점 4 이상만 (c-1/c-2/c-3)', async () => {
    mockFindManyEcho(FIXTURE_CANDIDATES);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?minSupplierRating=4',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{
      id: string;
      product: { supplierMeta: { supplierRating: number } };
    }>;
    // c-1=4.8, c-2=4.5, c-3=4.2 → 3건. c-4=3.1, c-5=3.8 제외.
    expect(items.length).toBe(3);
    const ids = items.map((i) => i.id).sort();
    expect(ids).toEqual(['c-1', 'c-2', 'c-3']);
    for (const item of items) {
      expect(item.product.supplierMeta.supplierRating).toBeGreaterThanOrEqual(4);
    }
  });

  it('⑥ 복합 — supplierLocation="한국" + maxShippingDays=3 + supplierVerified=true → 교차 검증', async () => {
    // DB 단계 필터 — 한국 + verified 인 후보만 mock 반환 (c-1, c-2, c-3).
    // 후처리 — maxShippingDays=3 가드 (모두 1~3일이라 통과). 결과 3건.
    const filtered = FIXTURE_CANDIDATES.filter(
      (c) =>
        c.product.supplierMeta.supplierLocation.startsWith('한국') &&
        c.product.supplierMeta.supplierVerified === true,
    );
    mockFindManyEcho(filtered);

    const res = await app.inject({
      method: 'GET',
      url:
        '/api/candidates?supplierLocation=' +
        encodeURIComponent('한국') +
        '&maxShippingDays=3&supplierVerified=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    // 회귀 가드 — DB AND 에 2개 path 필터 (location + verified) 모두 포함
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: {
        AND?: Array<{
          product?: { path: string[]; equals?: unknown; string_contains?: string };
        }>;
      };
    };
    const locFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'supplierMeta' && c.product?.path?.[1] === 'supplierLocation',
    );
    const verFilter = findManyArg.where.AND!.find(
      (c) => c.product?.path?.[0] === 'supplierMeta' && c.product?.path?.[1] === 'supplierVerified',
    );
    expect(locFilter?.product?.string_contains).toBe('한국');
    expect(verFilter?.product?.equals).toBe(true);

    // 결과 — 한국+빠른배송+검증 동시 충족 (c-1/c-2/c-3, 모두 1~3일)
    const items = res.json().data.items as Array<{
      id: string;
      product: {
        supplierMeta: {
          supplierLocation: string;
          shippingDays: { max: number };
          supplierVerified: boolean;
        };
      };
    }>;
    expect(items.length).toBe(3);
    for (const item of items) {
      expect(item.product.supplierMeta.supplierLocation).toContain('한국');
      expect(item.product.supplierMeta.shippingDays.max).toBeLessThanOrEqual(3);
      expect(item.product.supplierMeta.supplierVerified).toBe(true);
    }
  });
});

// ─── R12 — 데이터 완성도 필터 3종 (gap-analysis P1-10) ─────────────────────
//
// 검증 축 (사용자 명세 — 25 listQuerySchema 신규 3필드):
//   ① hasMarketMatches=true  → where.marketMatches.some 관계 필터 (DB 단계)
//   ② hasTrendSignals=true   → where.trends.some 관계 필터 (DB 단계)
//   ③ hasOptions=true        → 후처리로 product.options.length > 0 격리
//
// **자기합리화 회피**: confidence(LOW/MEDIUM/HIGH)는 *몇 개 데이터가 있는지* 만 보여줘서
//   어떤 차원이 비어있는지 격리할 수 없음. P1-10 필터가 그 격리 기능.

describe('R12 — 데이터 완성도 필터 (gap-analysis P1-10)', () => {
  it('① hasMarketMatches=true → where.marketMatches.some 관계 필터 적용', async () => {
    mockFindManyEcho([]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?hasMarketMatches=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { marketMatches?: { some?: Record<string, unknown>; none?: Record<string, unknown> } };
    };
    expect(findManyArg.where.marketMatches?.some).toEqual({});
    expect(findManyArg.where.marketMatches?.none).toBeUndefined();
  });

  it('① hasMarketMatches=false → where.marketMatches.none 관계 필터 적용 (0건 후보 격리)', async () => {
    mockFindManyEcho([]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?hasMarketMatches=false',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { marketMatches?: { some?: unknown; none?: unknown } };
    };
    expect(findManyArg.where.marketMatches?.none).toEqual({});
  });

  it('② hasTrendSignals=true → where.trends.some 관계 필터 적용', async () => {
    mockFindManyEcho([]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?hasTrendSignals=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { trends?: { some?: unknown; none?: unknown } };
    };
    expect(findManyArg.where.trends?.some).toEqual({});
  });

  it('③ hasOptions=true → 후처리로 product.options.length > 0 후보만', async () => {
    // fixture 에 options 필드 일부만 추가하여 후처리 검증.
    const withOptions = [
      { ...FIXTURE_CANDIDATES[0], product: { ...FIXTURE_CANDIDATES[0].product, options: [{ size: 'S' }, { size: 'M' }] } },
      { ...FIXTURE_CANDIDATES[1], product: { ...FIXTURE_CANDIDATES[1].product, options: [] } }, // 빈 옵션
      { ...FIXTURE_CANDIDATES[2], product: { ...FIXTURE_CANDIDATES[2].product, options: [{ color: 'red' }] } },
      { ...FIXTURE_CANDIDATES[3], product: { ...FIXTURE_CANDIDATES[3].product /* options 미설정 */ } },
      { ...FIXTURE_CANDIDATES[4], product: { ...FIXTURE_CANDIDATES[4].product, options: [{ size: 'L', color: 'blue' }] } },
    ];
    mockFindManyEcho(withOptions);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?hasOptions=true',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{ id: string; product: { options?: unknown[] } }>;
    // c-1, c-3, c-5 만 통과 (options 1+). c-2 빈 배열, c-4 미설정 제외.
    expect(items.length).toBe(3);
    const ids = items.map((i) => i.id).sort();
    expect(ids).toEqual(['c-1', 'c-3', 'c-5']);
  });

  it('③ hasOptions=false → 후처리로 options 빈/미설정 후보만', async () => {
    const withOptions = [
      { ...FIXTURE_CANDIDATES[0], product: { ...FIXTURE_CANDIDATES[0].product, options: [{ size: 'S' }] } }, // 제외
      { ...FIXTURE_CANDIDATES[1], product: { ...FIXTURE_CANDIDATES[1].product, options: [] } },
      { ...FIXTURE_CANDIDATES[2], product: { ...FIXTURE_CANDIDATES[2].product /* options 미설정 */ } },
    ];
    mockFindManyEcho(withOptions);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates?hasOptions=false',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{ id: string }>;
    // c-2 빈 배열 + c-3 미설정 통과. c-1 제외.
    expect(items.length).toBe(2);
    const ids = items.map((i) => i.id).sort();
    expect(ids).toEqual(['c-2', 'c-3']);
  });
});
