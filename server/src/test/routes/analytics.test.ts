/**
 * Analytics 라우트 통합테스트 — R15-4 P2-2 (이도윤 데이터 분석가 2026-05-24).
 *
 * docs/integration/kpi-dashboard.md §6 단위 테스트 4 케이스 정합.
 *
 * 회귀 가드 (4 케이스):
 *   1. GET /kpi-summary OPERATOR + WS_A → 5 KPI 모두 반환 + workspaceId 격리
 *   2. GET /funnel 기간 매개화 → Prisma where.createdAt.gte 정확 전파
 *   3. GET /category-comparison 0건 카테고리도 10종(SSoT) 모두 응답
 *   4. VIEWER 토큰 3개 라우트 모두 200 (읽기 허용 정책)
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

const BASE = '/api/analytics';

describe('GET /api/analytics/kpi-summary — 5 KPI 카드 요약', () => {
  it('1. OPERATOR + WS_A → 5 KPI 모두 반환 + workspaceId SEC-01 격리', async () => {
    // KPI 1 (AI 피팅 시작률): impressions=1000, fitting_starts=234 → 23.4%
    // O1-D (2026-05-31) — kpi-summary 가 직전 기간 trend 도 계산 → aggregate 4회(현재 2 + 직전 2).
    prismaMock.creativeMetric.aggregate
      .mockResolvedValueOnce({ _sum: { value: 1000 } }) // 현재 impressions
      .mockResolvedValueOnce({ _sum: { value: 234 } }) // 현재 fitting_starts
      .mockResolvedValueOnce({ _sum: { value: 0 } }) // 직전 impressions (trend)
      .mockResolvedValueOnce({ _sum: { value: 0 } }); // 직전 fitting_starts (trend)

    // KPI 2 (후보 → 승인): total=100, approved=41 → 41%
    // KPI 3 (승인 → Export): approved=41, exported=36 → 87.8%
    // KPI 4 (Export → 게시): total=36, published=33 → 91.7%
    // count 순서: candidate.total, candidate.approved, candidate.approved (export #3 1st), exported, exportJob.total, exportJob.published
    prismaMock.sourcingCandidate.count
      .mockResolvedValueOnce(100) // KPI 2 total
      .mockResolvedValueOnce(41) // KPI 2 approved
      .mockResolvedValueOnce(41) // KPI 3 approved
      .mockResolvedValueOnce(36) // KPI 3 exported
      .mockResolvedValueOnce(0) // 직전: KPI2 total (trend)
      .mockResolvedValueOnce(0) // 직전: KPI2 approved
      .mockResolvedValueOnce(0) // 직전: KPI3 approved
      .mockResolvedValueOnce(0); // 직전: KPI3 exported
    prismaMock.exportJob.count
      .mockResolvedValueOnce(36) // KPI 4 total
      .mockResolvedValueOnce(33) // KPI 4 published
      .mockResolvedValueOnce(0) // 직전: KPI4 total (trend)
      .mockResolvedValueOnce(0); // 직전: KPI4 published

    // KPI 5 (ROI): runs 2건 — 각 1시간, 후보 5건 × ₩10,000 × 10 = ₩500,000 → ₩500,000/h
    prismaMock.sourcingRun.findMany.mockResolvedValue([
      {
        id: 'run-1',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        completedAt: new Date('2026-01-01T01:00:00Z'),
        candidates: [
          { pricing: { recommendedPrice: 10000 } },
          { pricing: { recommendedPrice: 10000 } },
          { pricing: { recommendedPrice: 10000 } },
          { pricing: { recommendedPrice: 10000 } },
          { pricing: { recommendedPrice: 10000 } },
        ],
      },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/kpi-summary`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.kpis).toHaveLength(5);

    const ids = body.data.kpis.map((k: { id: string }) => k.id);
    expect(ids).toEqual([
      'fitting_start_rate',
      'approve_rate',
      'export_rate',
      'publish_rate',
      'sourcing_roi',
    ]);

    // KPI 값 검증
    expect(body.data.kpis[0].value).toBeCloseTo(0.234, 3);
    expect(body.data.kpis[1].value).toBeCloseTo(0.41, 2);
    expect(body.data.kpis[2].value).toBeCloseTo(0.8780, 3);
    expect(body.data.kpis[3].value).toBeCloseTo(0.9167, 3);
    expect(body.data.kpis[4].value).toBe(500000);

    // SEC-01 — 모든 호출에 workspaceId WS_A 단언
    const impressionsCall = prismaMock.creativeMetric.aggregate.mock.calls[0][0] as {
      where: { post: { asset: { brief: { workspaceId: string } } } };
    };
    expect(impressionsCall.where.post.asset.brief.workspaceId).toBe(WS_A);

    const candidateCall = prismaMock.sourcingCandidate.count.mock.calls[0][0] as {
      where: { run: { workspaceId: string } };
    };
    expect(candidateCall.where.run.workspaceId).toBe(WS_A);

    const exportCall = prismaMock.exportJob.count.mock.calls[0][0] as {
      where: { candidate: { run: { workspaceId: string } } };
    };
    expect(exportCall.where.candidate.run.workspaceId).toBe(WS_A);

    const runCall = prismaMock.sourcingRun.findMany.mock.calls[0][0] as {
      where: { workspaceId: string };
    };
    expect(runCall.where.workspaceId).toBe(WS_A);
  });
});

describe('GET /api/analytics/funnel — 4단계 깔때기', () => {
  it('2. 기간 매개화 → Prisma where.createdAt.gte/lt 정확 전파', async () => {
    prismaMock.sourcingCandidate.count
      .mockResolvedValueOnce(1245) // 후보 생성
      .mockResolvedValueOnce(513); // APPROVE
    prismaMock.exportJob.count
      .mockResolvedValueOnce(448) // Export 시도
      .mockResolvedValueOnce(413); // petshop 게시

    const from = '2026-04-01T00:00:00Z';
    const to = '2026-05-01T00:00:00Z';

    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/funnel?from=${from}&to=${to}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.stages).toHaveLength(4);
    expect(body.data.stages[0].count).toBe(1245);
    expect(body.data.stages[1].count).toBe(513);
    expect(body.data.stages[2].count).toBe(448);
    expect(body.data.stages[3].count).toBe(413);

    // 1단계 rate=1 고정. 2단계: 513/1245=0.412...
    expect(body.data.stages[1].rate).toBeCloseTo(0.412, 3);

    // period 정확 반환
    expect(body.data.period.from).toBe(new Date(from).toISOString());
    expect(body.data.period.to).toBe(new Date(to).toISOString());

    // Prisma 호출 인자 — createdAt 매개화 전파
    const candidateCall = prismaMock.sourcingCandidate.count.mock.calls[0][0] as {
      where: { createdAt: { gte: Date; lt: Date } };
    };
    expect(candidateCall.where.createdAt.gte).toEqual(new Date(from));
    expect(candidateCall.where.createdAt.lt).toEqual(new Date(to));

    const exportCall = prismaMock.exportJob.count.mock.calls[0][0] as {
      where: { createdAt: { gte: Date; lt: Date } };
    };
    expect(exportCall.where.createdAt.gte).toEqual(new Date(from));
    expect(exportCall.where.createdAt.lt).toEqual(new Date(to));
  });
});

describe('GET /api/analytics/category-comparison — 10종 카테고리 (R-HBA SSoT)', () => {
  it('3. 0건 카테고리 (ACCESSORY/신규 6종) 도 응답에 10종 모두 포함', async () => {
    // 카테고리 10종 — PRODUCT_KIND_LABELS SSoT 순서 (APPAREL..TOY).
    // 앞 4종만 명시 mock, 신규 6종(FOOD..TOY)은 default 0건/null.
    // 1: APPAREL total=624, approved=282, avg
    // 2: HARNESS total=312, approved=124, avg
    // 3: LEASH total=189, approved=72, avg
    // 4: ACCESSORY total=0, approved=0, avg=null
    prismaMock.sourcingCandidate.count
      .mockResolvedValue(0) // 신규 6종(FOOD..TOY) 기본 0건
      .mockResolvedValueOnce(624) // APPAREL total
      .mockResolvedValueOnce(282) // APPAREL approved
      .mockResolvedValueOnce(312) // HARNESS total
      .mockResolvedValueOnce(124) // HARNESS approved
      .mockResolvedValueOnce(189) // LEASH total
      .mockResolvedValueOnce(72) // LEASH approved
      .mockResolvedValueOnce(0) // ACCESSORY total — 0건!
      .mockResolvedValueOnce(0); // ACCESSORY approved — 0건!
    prismaMock.opportunityScore.aggregate
      .mockResolvedValue({ _avg: { score: null, marginRate: null } }) // 신규 6종 기본 null
      .mockResolvedValueOnce({ _avg: { score: 72.3, marginRate: 0.42 } })
      .mockResolvedValueOnce({ _avg: { score: 65.1, marginRate: 0.38 } })
      .mockResolvedValueOnce({ _avg: { score: 58.7, marginRate: 0.35 } })
      .mockResolvedValueOnce({ _avg: { score: null, marginRate: null } }); // ACCESSORY null

    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/category-comparison`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    // 10종 모두 응답 — 0건 카테고리(ACCESSORY + 신규 6종)도 포함 (FOOD 가시화 회귀 가드)
    expect(body.data.categories).toHaveLength(10);
    const codes = body.data.categories.map((c: { code: string }) => c.code);
    expect(codes).toEqual([
      'APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY',
      'FOOD', 'TREAT', 'CARE', 'HOUSE', 'HEALTH', 'TOY',
    ]);

    // APPAREL: 282/624 = 0.452
    expect(body.data.categories[0].candidateCount).toBe(624);
    expect(body.data.categories[0].approveRate).toBeCloseTo(0.452, 3);

    // ACCESSORY 0건 — approveRate=null, avgScore=null (0/0 합리화 차단)
    expect(body.data.categories[3].candidateCount).toBe(0);
    expect(body.data.categories[3].approveRate).toBeNull();
    expect(body.data.categories[3].avgScore).toBeNull();
    expect(body.data.categories[3].avgMarginRate).toBeNull();

    // FOOD (신규 가시화) — 0건이라도 응답에 존재 (R-HBA: 이전엔 비가시)
    const food = body.data.categories.find((c: { code: string }) => c.code === 'FOOD');
    expect(food).toBeDefined();
    expect(food.candidateCount).toBe(0);
    expect(food.approveRate).toBeNull();
  });
});

describe('VIEWER 읽기 허용 정책 (kpi-dashboard.md §5-4)', () => {
  it('4. VIEWER 토큰 → 3개 라우트 모두 200 (분석 화면은 모든 운영자 읽기 가능)', async () => {
    // KPI Summary 호출 — 모든 mock 0으로 기본값
    prismaMock.creativeMetric.aggregate.mockResolvedValue({ _sum: { value: 0 } });
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    prismaMock.exportJob.count.mockResolvedValue(0);
    prismaMock.sourcingRun.findMany.mockResolvedValue([]);
    prismaMock.opportunityScore.aggregate.mockResolvedValue({
      _avg: { score: null, marginRate: null },
    });

    const headers = authHeader(app, claimsA.VIEWER);

    const [r1, r2, r3] = await Promise.all([
      app.inject({ method: 'GET', url: `${BASE}/kpi-summary`, headers }),
      app.inject({ method: 'GET', url: `${BASE}/funnel`, headers }),
      app.inject({ method: 'GET', url: `${BASE}/category-comparison`, headers }),
    ]);

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r3.statusCode).toBe(200);

    // VIEWER 도 KPI 카드 5개 받음
    expect(r1.json().data.kpis).toHaveLength(5);
    expect(r2.json().data.stages).toHaveLength(4);
    expect(r3.json().data.categories).toHaveLength(10);
  });

  it('인증 없음 (토큰 미부착) → 401 — VIEWER 정책이 인증을 우회하지 않음', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/kpi-summary` });
    expect(res.statusCode).toBe(401);
  });
});

// R21-4 (이도윤) — GET /api/analytics/hypothesis-validation
// docs/operations/hypothesis-validation-procedure.md §1-2 결과 분류 기준 정합.
describe("GET /api/analytics/hypothesis-validation — 가설 8건 진행 상태", () => {
  it("5. NEW-3 + 표본 충분(>=100) → READY_TO_MEASURE 상태 + 실측 CAC 데이터", async () => {
    // R22-1 갱신 — measureNew3CACDelta 호출 (cohort post 단위 측정).
    // 250 posts: 120 inspired (asset 매핑) + 130 control.
    const inspiredPosts = Array.from({ length: 120 }, (_, i) => ({
      id: `p-i-${i}`,
      assetId: 'a-inspired',
      asset: { briefId: 'b-inspired' },
    }));
    const controlPosts = Array.from({ length: 130 }, (_, i) => ({
      id: `p-c-${i}`,
      assetId: `a-control-${i}`,
      asset: { briefId: `b-control-${i}` },
    }));
    prismaMock.creativePost.findMany.mockResolvedValueOnce([...inspiredPosts, ...controlPosts]);

    // adInspiration.findMany 2회 (asset 영감 + brief 영감)
    prismaMock.adInspiration.findMany
      .mockResolvedValueOnce([{ targetId: 'a-inspired' }]) // asset 매핑
      .mockResolvedValueOnce([]); // brief 매핑 없음

    // creativeMetric.groupBy 2회 (INSPIRED + CONTROL)
    prismaMock.creativeMetric.groupBy
      .mockResolvedValueOnce([
        { metricType: 'ad_spend', _sum: { value: 24000 } },
        { metricType: 'purchases', _sum: { value: 120 } },
        { metricType: 'impressions', _sum: { value: 100000 } },
      ])
      .mockResolvedValueOnce([
        { metricType: 'ad_spend', _sum: { value: 30000 } },
        { metricType: 'purchases', _sum: { value: 100 } },
        { metricType: 'impressions', _sum: { value: 80000 } },
      ]);

    const res = await app.inject({
      method: "GET",
      url: `${BASE}/hypothesis-validation?hypothesisId=NEW-3`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.hypothesisId).toBe("NEW-3");
    expect(body.data.treatment.count).toBe(120);
    expect(body.data.control.count).toBe(130);
    expect(body.data.sampleThreshold).toBe(100);
    expect(body.data.sampleSufficient.treatment).toBe(true);
    expect(body.data.sampleSufficient.control).toBe(true);
    expect(body.data.firstEvalAt).toBe("T+30");
    expect(body.data.measurementStart).toBe("IMMEDIATE");
    expect(body.data.status).toBe("READY_TO_MEASURE");
    expect(body.data.acceptThreshold).toBeCloseTo(0.12, 3);
    // R22-1 — 실측 CAC 데이터 보강 검증
    expect(body.data.measurement).toBeDefined();
    expect(body.data.measurement.inspired.cac).toBe(200); // 24000 / 120
    expect(body.data.measurement.control.cac).toBe(300); // 30000 / 100
    // CAC 절감률 = 1 - (200/300) = 0.3333
    expect(body.data.measurement.cacDelta).toBeCloseTo(0.3333, 3);
  });

  it("6. NEW-4 + 표본 부족(<100) → INSUFFICIENT_SAMPLE 상태", async () => {
    // R22-1 갱신 — measureNew4ApproveRate 호출 (3 버킷 × 5 호출 = 15회 count + 3회 aggregate).
    // HIGH score: total=45 (< 100 → insufficient), LOW: total=80
    // 각 버킷 5 count 호출 순서 (count는 5번씩 호출): total, approved, rejected, pending, (aggregate 별도)
    // HIGH 버킷: total=45, approved=20, rejected=10, pending=15
    // MEDIUM 버킷: total=60, approved=18, rejected=12, pending=30
    // LOW 버킷: total=80, approved=20, rejected=20, pending=40
    prismaMock.opportunityScore.count
      .mockResolvedValueOnce(45) // HIGH total
      .mockResolvedValueOnce(20) // HIGH approved
      .mockResolvedValueOnce(10) // HIGH rejected
      .mockResolvedValueOnce(15) // HIGH pending
      .mockResolvedValueOnce(60) // MEDIUM total
      .mockResolvedValueOnce(18) // MEDIUM approved
      .mockResolvedValueOnce(12) // MEDIUM rejected
      .mockResolvedValueOnce(30) // MEDIUM pending
      .mockResolvedValueOnce(80) // LOW total
      .mockResolvedValueOnce(20) // LOW approved
      .mockResolvedValueOnce(20) // LOW rejected
      .mockResolvedValueOnce(40); // LOW pending
    prismaMock.opportunityScore.aggregate.mockResolvedValue({
      _avg: { score: 70 },
    });

    const res = await app.inject({
      method: "GET",
      url: `${BASE}/hypothesis-validation?hypothesisId=NEW-4`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    // HIGH=45, LOW=80 — 양쪽 < 100 → INSUFFICIENT_SAMPLE
    expect(body.data.status).toBe("INSUFFICIENT_SAMPLE");
    expect(body.data.sampleSufficient.treatment).toBe(false);
    expect(body.data.sampleSufficient.control).toBe(false);
    expect(body.data.treatment.count).toBe(45); // HIGH total
    expect(body.data.control.count).toBe(80); // LOW total
  });

  it("7. NEW-5 + 측정 시작 인프라 대기 → PENDING_INFRA 상태", async () => {
    // NEW-5 는 default branch 사용, total/2 분리
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(300); // total

    const res = await app.inject({
      method: "GET",
      url: `${BASE}/hypothesis-validation?hypothesisId=NEW-5`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.hypothesisId).toBe("NEW-5");
    expect(body.data.treatment.count).toBe(150);
    expect(body.data.control.count).toBe(150);
    expect(body.data.measurementStart).toBe("T_PLUS_30");
    expect(body.data.status).toBe("PENDING_INFRA");
  });

  it("8. 알 수 없는 hypothesisId → 400 VALIDATION_ERROR", async () => {
    const res = await app.inject({
      method: "GET",
      url: `${BASE}/hypothesis-validation?hypothesisId=UNKNOWN`,
      headers: authHeader(app, claimsA.OPERATOR),
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });
});

describe('GET /api/analytics/timeseries — HBA O1-C 시계열', () => {
  it('fitting_revenue → 200 + 버킷 매핑 + 비율 계산 (impressions=0 → rate null)', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([
      { bucket_start: new Date('2026-05-01T00:00:00Z'), fitting_starts: 80, impressions: 1000, purchases: 5 },
      { bucket_start: new Date('2026-05-02T00:00:00Z'), fitting_starts: 0, impressions: 0, purchases: 0 },
    ]);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/timeseries?metric=fitting_revenue&granularity=day`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.metric).toBe('fitting_revenue');
    expect(body.data.granularity).toBe('day');
    expect(body.data.buckets).toHaveLength(2);
    expect(body.data.buckets[0].values.fittingStartRate).toBeCloseTo(0.08, 4);
    expect(body.data.buckets[0].values.impressions).toBe(1000);
    // 분모 0 → null (0/0 합리화 차단).
    expect(body.data.buckets[1].values.fittingStartRate).toBeNull();
  });

  it('conversion_funnel → bigint COUNT 을 number 로 강제 변환', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([
      { bucket_start: new Date('2026-05-04T00:00:00Z'), candidates: 7n, approved: 5n, exported: 0n },
    ]);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/timeseries?metric=conversion_funnel&granularity=week`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const b0 = res.json().data.buckets[0];
    expect(b0.values.candidates).toBe(7);
    expect(b0.values.approved).toBe(5);
    expect(b0.values.exported).toBe(0);
  });

  it('잘못된 granularity → 400 + raw SQL 미실행 (enum 화이트리스트 — 주입면 0)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/timeseries?metric=fitting_revenue&granularity=daily`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    // request 값이 raw SQL 에 닿기 전 Zod 가 차단 → $queryRaw 호출 0.
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it('VIEWER 도 200 (읽기 허용 정책)', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([]);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/timeseries?metric=category_roas&granularity=month`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.buckets).toEqual([]);
  });
});
