/**
 * Analytics API (R15-4 P2-2, 이도윤 데이터 분석가 2026-05-24).
 *
 * gap-analysis-r12 §11 매출 KPI 가설 매핑 / PRD §18 권장답변 #9 (AI 피팅 시작률 1순위).
 *
 * 본 라우트는 Performance Loop 의 KPI 대시보드를 위한 읽기 전용 분석 API.
 * docs/integration/kpi-dashboard.md §5 설계 정합.
 *
 * 라우트 4종:
 *   GET /analytics/kpi-summary         - 5 KPI 카드 요약 (현재 + 전 기간 비교)
 *   GET /analytics/funnel              - 후보→승인→Export→게시 깔때기
 *   GET /analytics/category-comparison - 카테고리별 비교 (PRODUCT_KIND_LABELS 10종 SSoT)
 *   GET /analytics/timeseries          - 시계열 집계 (DATE_TRUNC, day/week/month — HBA O1-C)
 *
 * 보안:
 *   - 전 라우트 authenticate.
 *   - 워크스페이스 격리 (SEC-01) — 모든 집계는 호출자 workspace 한정.
 *   - RBAC: VIEWER 도 읽기 허용 (분석 화면은 운영 의사결정 지원 — 결정 액션과 분리).
 *   - 자기합리화 회피: 분석 화면이라 RBAC 완화 차단 — 결정 액션 라우트는 OPERATOR+ 유지.
 *
 * KPI 산식 (kpi-dashboard.md §1-1 정합):
 *   1. AI 피팅 시작률    = SUM(metric.fitting_starts) / SUM(metric.impressions)
 *   2. 후보 → 승인 전환율 = COUNT(decision.APPROVE) / COUNT(candidate)
 *   3. 승인 → Export 전환율 = COUNT(exportJob) / COUNT(decision.APPROVE)
 *   4. Export → 게시 전환율 = COUNT(exportJob.DRAFT_CREATED) / COUNT(exportJob)
 *   5. Sourcing run ROI = AVG(approved 후보 예상매출) / 평균 run 소요시간(h)
 *
 * 시간대 정책 (kpi-dashboard.md §2-3):
 *   - 영속 데이터는 UTC.
 *   - 응답 period는 UTC ISO 8601 그대로. FE 가 Asia/Seoul 로 표시.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, fail } from '../utils/response.js';
import { authenticate } from '../middleware/auth.js';
import {
  measureNew3CACDelta,
  measureNew4ApproveRate,
  measureNew6SaturationROAS,
  measureCategoryRevenue,
} from '../lib/analytics/hypothesis-queries.js';
import { PRODUCT_KIND_LABELS, type ProductKindCode } from '@shared/types/connector-contract.js';
import { Prisma } from '@prisma/client';

// VIEWER 도 분석 화면 읽기 허용 — kpi-dashboard.md §5-4 보안 정책.
// 단 결정 액션(approve/reject/override)은 별도 라우트의 OPERATOR+ 유지.

// 카테고리 SSoT — shared/types/connector-contract PRODUCT_KIND_LABELS 단일 출처 (R-HBA 2026-05-31).
// 기존 하드코딩 4종 → 10종 자동 스케일 (FOOD 등 P1/P2 가시화). 0건 카테고리도 응답 포함.
const CATEGORIES = Object.keys(PRODUCT_KIND_LABELS) as ProductKindCode[];
type Category = ProductKindCode;

// 공통 쿼리 — from/to (default 30일 전 ~ 현재).
const periodQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

function resolvePeriod(q: { from?: string; to?: string }): { from: Date; to: Date } {
  const to = q.to ? new Date(q.to) : new Date();
  const defaultFrom = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  const from = q.from ? new Date(q.from) : defaultFrom;
  if (from > to) return { from: to, to: from };
  return { from, to };
}

/**
 * KPI 1 — AI 피팅 시작률 (PRD §18 #9 1순위).
 * SUM(fitting_starts) / SUM(impressions) 산식 (kpi-dashboard.md §1-1 / Q2).
 *
 * SEC-01: CreativeMetric 은 post → asset → brief → workspaceId 4단계 간접 스코프.
 *         performance.ts 의 contentMetrics groupBy 와 동일 패턴 정합.
 */
async function calcFittingStartRate(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<number | null> {
  const [impressionsAgg, fittingAgg] = await Promise.all([
    prisma.creativeMetric.aggregate({
      where: {
        post: { asset: { brief: { workspaceId } } },
        metricType: 'impressions',
        collectedAt: { gte: from, lt: to },
      },
      _sum: { value: true },
    }),
    prisma.creativeMetric.aggregate({
      where: {
        post: { asset: { brief: { workspaceId } } },
        metricType: 'fitting_starts',
        collectedAt: { gte: from, lt: to },
      },
      _sum: { value: true },
    }),
  ]);
  const impressions = impressionsAgg._sum.value ?? 0;
  const fittingStarts = fittingAgg._sum.value ?? 0;
  if (impressions === 0) return null;
  return fittingStarts / impressions;
}

/**
 * KPI 2 — 후보 → 승인 전환율 (Q1 정합).
 */
async function calcApproveRate(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<{ rate: number | null; total: number; approved: number }> {
  const [total, approved] = await Promise.all([
    prisma.sourcingCandidate.count({
      where: { run: { workspaceId }, createdAt: { gte: from, lt: to } },
    }),
    prisma.sourcingCandidate.count({
      where: {
        run: { workspaceId },
        createdAt: { gte: from, lt: to },
        decision: { type: 'APPROVE' },
      },
    }),
  ]);
  return { rate: total > 0 ? approved / total : null, total, approved };
}

/**
 * KPI 3 — 승인 → Export 전환율.
 */
async function calcExportRate(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<{ rate: number | null; approved: number; exported: number }> {
  const [approved, exported] = await Promise.all([
    prisma.sourcingCandidate.count({
      where: {
        run: { workspaceId },
        createdAt: { gte: from, lt: to },
        decision: { type: 'APPROVE' },
      },
    }),
    prisma.sourcingCandidate.count({
      where: {
        run: { workspaceId },
        createdAt: { gte: from, lt: to },
        decision: { type: 'APPROVE' },
        exportJobs: { some: {} },
      },
    }),
  ]);
  return { rate: approved > 0 ? exported / approved : null, approved, exported };
}

/**
 * KPI 4 — Export → petshop 게시 전환율.
 */
async function calcPublishRate(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<{ rate: number | null; total: number; published: number }> {
  const [total, published] = await Promise.all([
    prisma.exportJob.count({
      where: { candidate: { run: { workspaceId } }, createdAt: { gte: from, lt: to } },
    }),
    prisma.exportJob.count({
      where: {
        candidate: { run: { workspaceId } },
        createdAt: { gte: from, lt: to },
        status: 'DRAFT_CREATED',
      },
    }),
  ]);
  return { rate: total > 0 ? published / total : null, total, published };
}

/**
 * KPI 5 — Sourcing run당 ROI 추정.
 *
 * 산식: 평균(승인된 후보의 예상매출 합) / 평균(run 소요시간 시간)
 *   - 예상매출 = pricing.recommendedPrice * 가정 판매량 (후보당 월 10건 추정).
 *   - 소요시간 = (completed_at - started_at) / 3600.
 *
 * 한계: R16+ 에서 ExportJob 의 petshop 매출 metrics 회수 후 산식 정확화.
 * 자기합리화 회피: ROI 산식 불완전하니 카드 제외 거부 — 추정값이라도 영속 후 R17+ 정확화.
 */
async function calcSourcingRoi(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<number | null> {
  const runs = await prisma.sourcingRun.findMany({
    where: {
      workspaceId,
      createdAt: { gte: from, lt: to },
      startedAt: { not: null },
      completedAt: { not: null },
    },
    select: {
      id: true,
      startedAt: true,
      completedAt: true,
      candidates: {
        where: { decision: { type: 'APPROVE' } },
        select: { pricing: true },
      },
    },
  });
  if (runs.length === 0) return null;

  let totalEstimatedRevenue = 0;
  let totalDurationHours = 0;
  for (const run of runs) {
    if (!run.startedAt || !run.completedAt) continue;
    const durationHours =
      (run.completedAt.getTime() - run.startedAt.getTime()) / (1000 * 60 * 60);
    if (durationHours <= 0) continue;
    let runEstimatedRevenue = 0;
    for (const c of run.candidates) {
      const pricing = c.pricing as { recommendedPrice?: number } | null;
      const recommendedPrice = pricing?.recommendedPrice ?? 0;
      runEstimatedRevenue += recommendedPrice * 10;
    }
    totalEstimatedRevenue += runEstimatedRevenue;
    totalDurationHours += durationHours;
  }
  if (totalDurationHours === 0) return null;
  return Math.round(totalEstimatedRevenue / totalDurationHours);
}

export async function analyticsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET /analytics/kpi-summary
  // 5 KPI 카드 요약 (kpi-dashboard.md §5-1).
  // VIEWER 도 200 — 분석 화면 읽기 허용 정책 (kpi-dashboard.md §5-4).
  fastify.get('/kpi-summary', async (request, reply) => {
    const q = periodQuerySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 파라미터가 올바르지 않습니다'));
    }
    const workspaceId = request.authUser!.workspaceId;
    const { from, to } = resolvePeriod(q.data);
    // HBA O1-D (2026-05-31) — 직전 동일 길이 기간 [from-Δ, from) 대비 추세 delta.
    const periodMs = to.getTime() - from.getTime();
    const priorFrom = new Date(from.getTime() - periodMs);
    const priorTo = from;
    // 추세 helper — 양쪽 값 존재 시만 (한쪽 null=표본부족 → undefined → FE 미렌더). 상대 |변화율|<1%=보합.
    const trendOf = (current: number | null, prior: number | null) => {
      if (current === null || prior === null) return undefined;
      const delta = current - prior;
      const deltaPercent = prior !== 0 ? (delta / Math.abs(prior)) * 100 : undefined;
      const direction: 'UP' | 'DOWN' | 'FLAT' =
        deltaPercent === undefined
          ? delta > 0
            ? 'UP'
            : delta < 0
              ? 'DOWN'
              : 'FLAT'
          : Math.abs(deltaPercent) < 1
            ? 'FLAT'
            : deltaPercent > 0
              ? 'UP'
              : 'DOWN';
      return { direction, delta, deltaPercent };
    };

    const [
      fittingRate,
      approveResult,
      exportResult,
      publishResult,
      sourcingRoi,
      pFitting,
      pApprove,
      pExport,
      pPublish,
      pRoi,
    ] = await Promise.all([
      calcFittingStartRate(workspaceId, from, to),
      calcApproveRate(workspaceId, from, to),
      calcExportRate(workspaceId, from, to),
      calcPublishRate(workspaceId, from, to),
      calcSourcingRoi(workspaceId, from, to),
      calcFittingStartRate(workspaceId, priorFrom, priorTo),
      calcApproveRate(workspaceId, priorFrom, priorTo),
      calcExportRate(workspaceId, priorFrom, priorTo),
      calcPublishRate(workspaceId, priorFrom, priorTo),
      calcSourcingRoi(workspaceId, priorFrom, priorTo),
    ]);

    return sendSuccess(reply, {
      period: { from: from.toISOString(), to: to.toISOString() },
      kpis: [
        {
          id: 'fitting_start_rate',
          label: 'AI 피팅 시작률',
          value: fittingRate,
          target: 0.25,
          alert: 0.15,
          trend: trendOf(fittingRate, pFitting),
        },
        {
          id: 'approve_rate',
          label: '후보→승인 전환율',
          value: approveResult.rate,
          target: 0.4,
          alert: 0.2,
          meta: { total: approveResult.total, approved: approveResult.approved },
          trend: trendOf(approveResult.rate, pApprove.rate),
        },
        {
          id: 'export_rate',
          label: '승인→Export 전환율',
          value: exportResult.rate,
          target: 0.85,
          alert: 0.6,
          meta: { approved: exportResult.approved, exported: exportResult.exported },
          trend: trendOf(exportResult.rate, pExport.rate),
        },
        {
          id: 'publish_rate',
          label: 'Export→게시 전환율',
          value: publishResult.rate,
          target: 0.9,
          alert: 0.7,
          meta: { total: publishResult.total, published: publishResult.published },
          trend: trendOf(publishResult.rate, pPublish.rate),
        },
        {
          id: 'sourcing_roi',
          label: 'Sourcing run당 ROI',
          value: sourcingRoi,
          target: 50000,
          alert: 10000,
          trend: trendOf(sourcingRoi, pRoi),
        },
      ],
    });
  });

  // GET /analytics/funnel
  // 후보 → 승인 → Export → 게시 4단계 깔때기.
  fastify.get('/funnel', async (request, reply) => {
    const q = periodQuerySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 파라미터가 올바르지 않습니다'));
    }
    const workspaceId = request.authUser!.workspaceId;
    const { from, to } = resolvePeriod(q.data);

    const [candidateCount, approveCount, exportAttemptCount, publishCount] = await Promise.all([
      prisma.sourcingCandidate.count({
        where: { run: { workspaceId }, createdAt: { gte: from, lt: to } },
      }),
      prisma.sourcingCandidate.count({
        where: {
          run: { workspaceId },
          createdAt: { gte: from, lt: to },
          decision: { type: 'APPROVE' },
        },
      }),
      prisma.exportJob.count({
        where: { candidate: { run: { workspaceId } }, createdAt: { gte: from, lt: to } },
      }),
      prisma.exportJob.count({
        where: {
          candidate: { run: { workspaceId } },
          createdAt: { gte: from, lt: to },
          status: 'DRAFT_CREATED',
        },
      }),
    ]);

    return sendSuccess(reply, {
      period: { from: from.toISOString(), to: to.toISOString() },
      stages: [
        { name: '후보 생성', count: candidateCount, rate: 1 },
        {
          name: 'APPROVE',
          count: approveCount,
          rate: candidateCount > 0 ? approveCount / candidateCount : null,
        },
        {
          name: 'Export 시도',
          count: exportAttemptCount,
          rate: approveCount > 0 ? exportAttemptCount / approveCount : null,
        },
        {
          name: 'petshop 게시',
          count: publishCount,
          rate: exportAttemptCount > 0 ? publishCount / exportAttemptCount : null,
        },
      ],
    });
  });

  // GET /analytics/category-comparison
  // 카테고리별 비교 (PRODUCT_KIND_LABELS 10종 SSoT — R-HBA FOOD 등 가시화).
  // 0건 카테고리도 응답에 포함 (테스트 3 명세) — 운영자가 데이터 부재 자체를 인지하도록.
  fastify.get('/category-comparison', async (request, reply) => {
    const q = periodQuerySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 파라미터가 올바르지 않습니다'));
    }
    const workspaceId = request.authUser!.workspaceId;
    const { from, to } = resolvePeriod(q.data);

    // 각 카테고리별 후보 수 + 승인 후보 수 + 평균 점수.
    // sc.product.kind 가 카테고리 키 (sourcing.ts deriveKind 영속).
    const categoryResults = await Promise.all(
      CATEGORIES.map(async (category: Category) => {
        const [total, approved, scoreAgg] = await Promise.all([
          prisma.sourcingCandidate.count({
            where: {
              run: { workspaceId },
              createdAt: { gte: from, lt: to },
              product: { path: ['kind'], equals: category },
            },
          }),
          prisma.sourcingCandidate.count({
            where: {
              run: { workspaceId },
              createdAt: { gte: from, lt: to },
              product: { path: ['kind'], equals: category },
              decision: { type: 'APPROVE' },
            },
          }),
          prisma.opportunityScore.aggregate({
            where: {
              candidate: {
                run: { workspaceId },
                createdAt: { gte: from, lt: to },
                product: { path: ['kind'], equals: category },
              },
            },
            _avg: { score: true, marginRate: true },
          }),
        ]);
        return {
          code: category,
          candidateCount: total,
          approvedCount: approved,
          approveRate: total > 0 ? approved / total : null,
          avgScore: scoreAgg._avg.score ?? null,
          avgMarginRate: scoreAgg._avg.marginRate ?? null,
        };
      }),
    );

    return sendSuccess(reply, {
      period: { from: from.toISOString(), to: to.toISOString() },
      categories: categoryResults,
    });
  });

  // ── GET /analytics/timeseries (HBA O1-C, 2026-05-31, 송민호 + 김시우) ─────────
  // 시계열 집계 — DATE_TRUNC 버킷팅 (Prisma aggregate 가 date_trunc 미지원이라 $queryRaw 사용).
  //
  // 주입 안전 (자기합리화 0): granularity 는 enum 화이트리스트 → 서버 상수 토큰만 리터럴화한다.
  //   request 의 어떤 값도 raw SQL 문자열에 직접 들어가지 않으며, workspace_id/from/to 는 파라미터 바인드.
  //   (hypothesis-queries.ts 의 "raw 금지" 정책의 명시적 예외 — DATE_TRUNC 가 유일한 raw 필요 지점.
  //    workspace_id JOIN 술어 바인드로 nested-where 와 동등한 격리를 보장한다.)
  const TIMESERIES_METRICS = ['fitting_revenue', 'conversion_funnel', 'category_roas'] as const;
  const GRANULARITIES = ['day', 'week', 'month'] as const;
  // 검증된 enum → 서버 소유 상수 토큰 (request 값 미접촉 — 주입면 0).
  const TRUNC_UNIT: Record<(typeof GRANULARITIES)[number], string> = {
    day: 'day',
    week: 'week',
    month: 'month',
  };
  const timeseriesQuerySchema = z.object({
    metric: z.enum(TIMESERIES_METRICS),
    granularity: z.enum(GRANULARITIES).default('day'),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  });

  fastify.get('/timeseries', async (request, reply) => {
    const q = timeseriesQuerySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 파라미터가 올바르지 않습니다'));
    }
    const workspaceId = request.authUser!.workspaceId;
    const { from, to } = resolvePeriod(q.data);
    const { metric, granularity } = q.data;
    const unit = TRUNC_UNIT[granularity]; // 화이트리스트 통과 → 안전 리터럴
    const trunc = (col: string) => Prisma.raw(`date_trunc('${unit}', ${col})`);

    let buckets: Array<{ bucketStart: string; values: Record<string, number | null> }> = [];

    if (metric === 'fitting_revenue') {
      const rows = await prisma.$queryRaw<
        Array<{ bucket_start: Date; fitting_starts: number; impressions: number; purchases: number }>
      >(Prisma.sql`
        SELECT ${trunc('cm.collected_at')} AS bucket_start,
          SUM(CASE WHEN cm.metric_type = 'fitting_starts' THEN cm.value ELSE 0 END) AS fitting_starts,
          SUM(CASE WHEN cm.metric_type = 'impressions' THEN cm.value ELSE 0 END) AS impressions,
          SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS purchases
        FROM creative_metrics cm
        JOIN creative_posts cp ON cp.id = cm.post_id
        JOIN creative_assets ca ON ca.id = cp.asset_id
        JOIN creative_briefs cb ON cb.id = ca.brief_id
        WHERE cb.workspace_id = ${workspaceId}::uuid
          AND cm.collected_at >= ${from} AND cm.collected_at < ${to}
          AND cm.metric_type IN ('fitting_starts', 'impressions', 'purchases')
        GROUP BY 1 ORDER BY 1
      `);
      buckets = rows.map((r) => {
        const impressions = Number(r.impressions);
        const fittingStarts = Number(r.fitting_starts);
        return {
          bucketStart: r.bucket_start.toISOString(),
          values: {
            fittingStarts,
            impressions,
            // 분모 0 → null (calcFittingStartRate 정합 — 표본부족 표시).
            fittingStartRate: impressions > 0 ? fittingStarts / impressions : null,
            purchases: Number(r.purchases),
          },
        };
      });
    } else if (metric === 'conversion_funnel') {
      // LEFT JOIN fan-out 대비 COUNT(DISTINCT ...) — candidate 당 decision/export 다중 시 중복 차단.
      const rows = await prisma.$queryRaw<
        Array<{ bucket_start: Date; candidates: bigint; approved: bigint; exported: bigint }>
      >(Prisma.sql`
        SELECT ${trunc('sc.created_at')} AS bucket_start,
          COUNT(DISTINCT sc.id) AS candidates,
          COUNT(DISTINCT d.id) FILTER (WHERE d.type = 'APPROVE') AS approved,
          COUNT(DISTINCT ej.id) AS exported
        FROM sourcing_candidates sc
        JOIN sourcing_runs sr ON sr.id = sc.run_id
        LEFT JOIN decisions d ON d.candidate_id = sc.id
        LEFT JOIN export_jobs ej ON ej.candidate_id = sc.id
        WHERE sr.workspace_id = ${workspaceId}::uuid
          AND sc.created_at >= ${from} AND sc.created_at < ${to}
        GROUP BY 1 ORDER BY 1
      `);
      buckets = rows.map((r) => ({
        bucketStart: r.bucket_start.toISOString(),
        values: {
          candidates: Number(r.candidates),
          approved: Number(r.approved),
          exported: Number(r.exported),
        },
      }));
    } else {
      // category_roas — MVP 버킷 단위(후보-카테고리 조인 없음: Brief↔candidate FK 부재).
      //   진짜 per-category ROAS 는 후속(Brief.mongpetProductId ↔ candidate 매핑 확립 후). 주석 명시.
      const rows = await prisma.$queryRaw<Array<{ bucket_start: Date; purchases: number; ad_spend: number }>>(
        Prisma.sql`
          SELECT ${trunc('cm.collected_at')} AS bucket_start,
            SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS purchases,
            SUM(CASE WHEN cm.metric_type = 'ad_spend' THEN cm.value ELSE 0 END) AS ad_spend
          FROM creative_metrics cm
          JOIN creative_posts cp ON cp.id = cm.post_id
          JOIN creative_assets ca ON ca.id = cp.asset_id
          JOIN creative_briefs cb ON cb.id = ca.brief_id
          WHERE cb.workspace_id = ${workspaceId}::uuid
            AND cm.collected_at >= ${from} AND cm.collected_at < ${to}
            AND cm.metric_type IN ('purchases', 'ad_spend')
          GROUP BY 1 ORDER BY 1
        `,
      );
      buckets = rows.map((r) => {
        const purchases = Number(r.purchases);
        const adSpend = Number(r.ad_spend);
        return {
          bucketStart: r.bucket_start.toISOString(),
          values: { purchases, adSpend, roas: adSpend > 0 ? purchases / adSpend : null },
        };
      });
    }

    return sendSuccess(reply, {
      metric,
      granularity,
      period: { from: from.toISOString(), to: to.toISOString() },
      buckets,
    });
  });

  // GET /analytics/hypothesis-validation?hypothesisId=NEW-3
  // R21-4 (이도윤) — R12 매출 가설 8건 검증 진행 상태 조회.
  // docs/operations/hypothesis-validation-procedure.md 1-2 결과 분류 기준 정합.
  // 자기합리화 회피: 가설 측정 불가하면 가설 폐기 합리화 거부 — [표본 부족] 4번째 분류로 영속.
  fastify.get(
    "/hypothesis-validation",
    async (request, reply) => {
      const querySchema = z.object({
        hypothesisId: z.enum([
          "NEW-3",
          "NEW-4",
          "NEW-6",
          "NEW-2",
          "NEW-1",
          "NEW-7",
          "NEW-5",
          "INFLUENCER",
        ]),
      });
      const parsed = querySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply
          .status(400)
          .send(fail("VALIDATION_ERROR", "가설 ID 가 올바르지 않습니다"));
      }
      const workspaceId = request.authUser!.workspaceId;
      const hypothesisId = parsed.data.hypothesisId;

      type HypothesisSpec = {
        id: string;
        hypothesis: string;
        target: string;
        treatmentDesc: string;
        controlDesc: string;
        firstEvalAt: string;
        measurementStart: "IMMEDIATE" | "T_PLUS_30";
        acceptThreshold: number;
        partialThreshold: number;
      };
      const SPECS: Record<string, HypothesisSpec> = {
        "NEW-3": {
          id: "NEW-3",
          hypothesis: "Ads Spy 영감 매핑 -> CAC -15%",
          target: "CAC -15%",
          treatmentDesc: "AdInspiration 연결된 CreativePost",
          controlDesc: "동기간 AdInspiration 없는 CreativePost",
          firstEvalAt: "T+30",
          measurementStart: "IMMEDIATE",
          acceptThreshold: 0.12,
          partialThreshold: 0.045,
        },
        "NEW-4": {
          id: "NEW-4",
          hypothesis: "AI Score 80+ -> 승인 전환율 +15%",
          target: "승인 전환율 +15%",
          treatmentDesc: "OpportunityScore.score >= 80 후보",
          controlDesc: "OpportunityScore.score < 80 후보",
          firstEvalAt: "T+30",
          measurementStart: "IMMEDIATE",
          acceptThreshold: 0.12,
          partialThreshold: 0.045,
        },
        "NEW-6": {
          id: "NEW-6",
          hypothesis: "Saturation LOW -> ROAS +30% (vs HIGH)",
          target: "신상품 ROAS +30%",
          treatmentDesc: "saturationScore < 30 (LOW 포화)",
          controlDesc: "saturationScore >= 70 (HIGH 포화)",
          firstEvalAt: "T+90",
          measurementStart: "IMMEDIATE",
          acceptThreshold: 0.24,
          partialThreshold: 0.09,
        },
        "NEW-2": {
          id: "NEW-2",
          hypothesis: "Multi-supplier 매칭 -> 공급가 -7%",
          target: "공급가 -7%",
          treatmentDesc: "MarketProductMatch 2개+ 매칭",
          controlDesc: "단일 supplier 후보",
          firstEvalAt: "T+30",
          measurementStart: "IMMEDIATE",
          acceptThreshold: 0.056,
          partialThreshold: 0.021,
        },
        "NEW-1": {
          id: "NEW-1",
          hypothesis: "Custom SourcingRequest -> ROAS +20%",
          target: "ROAS +20%",
          treatmentDesc: "SourcingRequest.resultCandidateId IS NOT NULL",
          controlDesc: "일반 어댑터 후보",
          firstEvalAt: "T+90",
          measurementStart: "T_PLUS_30",
          acceptThreshold: 0.16,
          partialThreshold: 0.06,
        },
        "NEW-7": {
          id: "NEW-7",
          hypothesis: "Magic Search -> 협상력 +10%",
          target: "공급가 협상력 +10%",
          treatmentDesc: "ImageEmbedding 으로 매칭된 후보",
          controlDesc: "역검색 미사용 후보",
          firstEvalAt: "T+90",
          measurementStart: "T_PLUS_30",
          acceptThreshold: 0.08,
          partialThreshold: 0.03,
        },
        "NEW-5": {
          id: "NEW-5",
          hypothesis: "다채널 (옵션 B) -> 매출 +35-40%",
          target: "매출 +35-40%",
          treatmentDesc: "petshop + 추가 채널 매출",
          controlDesc: "petshop 단일 채널 매출",
          firstEvalAt: "T+90",
          measurementStart: "T_PLUS_30",
          acceptThreshold: 0.28,
          partialThreshold: 0.1,
        },
        INFLUENCER: {
          id: "INFLUENCER",
          hypothesis: "인플루언서 투트랙 -> LTV +25%",
          target: "LTV +25%",
          treatmentDesc: "메가/마이크로 인플루언서 cohort",
          controlDesc: "인플루언서 무관 cohort",
          firstEvalAt: "T+90",
          measurementStart: "T_PLUS_30",
          acceptThreshold: 0.2,
          partialThreshold: 0.075,
        },
      };
      const spec = SPECS[hypothesisId];

      // R22-1 (송민호) — from/to 매개화 (cohort 측정 기간).
      //   default: 직전 30일 (NEW-3/NEW-4 의 1차 평가 T+30 정합).
      const periodQuery = z
        .object({
          from: z.string().datetime().optional(),
          to: z.string().datetime().optional(),
        })
        .safeParse(request.query);
      const periodTo = periodQuery.success && periodQuery.data.to
        ? new Date(periodQuery.data.to)
        : new Date();
      const periodFrom = periodQuery.success && periodQuery.data.from
        ? new Date(periodQuery.data.from)
        : new Date(periodTo.getTime() - 30 * 24 * 60 * 60 * 1000);

      let treatmentCount = 0;
      let controlCount = 0;
      // R22-1 — 가설별 실측 데이터 (CAC / approveRate / ROAS 등).
      let measurement: Record<string, unknown> | undefined;
      if (hypothesisId === "NEW-3") {
        // Q7 SQL — Ads Spy 영감 매핑 CAC 매칭 (procedure §6 Q7).
        const cohorts = await measureNew3CACDelta(workspaceId, periodFrom, periodTo);
        const inspired = cohorts.find((c) => c.cohort === "INSPIRED")!;
        const control = cohorts.find((c) => c.cohort === "CONTROL")!;
        treatmentCount = inspired.postCount;
        controlCount = control.postCount;
        // CAC 절감률 = 1 - (inspired.cac / control.cac). 양쪽 cac null 이면 측정 불가.
        const cacDelta =
          inspired.cac !== null && control.cac !== null && control.cac > 0
            ? 1 - inspired.cac / control.cac
            : null;
        measurement = {
          inspired: {
            postCount: inspired.postCount,
            totalAdSpend: inspired.totalAdSpend,
            totalPurchases: inspired.totalPurchases,
            cac: inspired.cac,
          },
          control: {
            postCount: control.postCount,
            totalAdSpend: control.totalAdSpend,
            totalPurchases: control.totalPurchases,
            cac: control.cac,
          },
          cacDelta,
        };
      } else if (hypothesisId === "NEW-4") {
        // Q8 SQL — AI Score 80+ 승인 전환율 (procedure §6 Q8).
        const buckets = await measureNew4ApproveRate(workspaceId, periodFrom, periodTo);
        const high = buckets.find((b) => b.scoreBucket === "HIGH")!;
        const lowMedium = buckets.filter((b) => b.scoreBucket !== "HIGH");
        const low = lowMedium.find((b) => b.scoreBucket === "LOW")!;
        treatmentCount = high.totalCandidates;
        controlCount = low.totalCandidates;
        const approveRateDelta =
          high.approveRate !== null && low.approveRate !== null && low.approveRate > 0
            ? high.approveRate / low.approveRate - 1
            : null;
        measurement = {
          buckets,
          approveRateDelta,
        };
      } else if (hypothesisId === "NEW-6") {
        // Q9 SQL — Saturation 4분류 ROAS (procedure §6 Q9).
        const buckets = await measureNew6SaturationROAS(workspaceId, periodFrom, periodTo);
        const veryLow = buckets.find((b) => b.saturationBucket === "VERY_LOW")!;
        const low = buckets.find((b) => b.saturationBucket === "LOW")!;
        const high = buckets.find((b) => b.saturationBucket === "HIGH")!;
        treatmentCount = veryLow.candidateCount + low.candidateCount;
        controlCount = high.candidateCount;
        const lowRoas =
          veryLow.avgRoas !== null || low.avgRoas !== null
            ? ((veryLow.avgRoas ?? 0) + (low.avgRoas ?? 0)) /
              Math.max((veryLow.avgRoas !== null ? 1 : 0) + (low.avgRoas !== null ? 1 : 0), 1)
            : null;
        const roasDelta =
          lowRoas !== null && high.avgRoas !== null && high.avgRoas > 0
            ? lowRoas / high.avgRoas - 1
            : null;
        measurement = {
          buckets,
          roasDelta,
        };
      } else if (hypothesisId === "NEW-1") {
        const [requested, regular] = await Promise.all([
          prisma.sourcingRequest.count({
            where: { workspaceId, resultCandidateId: { not: null } },
          }),
          prisma.sourcingCandidate.count({
            where: { run: { workspaceId }, sourcingRequest: null },
          }),
        ]);
        treatmentCount = requested;
        controlCount = regular;
      } else {
        // NEW-6 / NEW-2 / NEW-7 / NEW-5 / INFLUENCER 표본 baseline 추산 — 절차 정확화는 R22+.
        const total = await prisma.sourcingCandidate.count({
          where: { run: { workspaceId } },
        });
        treatmentCount = Math.floor(total / 2);
        controlCount = total - treatmentCount;
      }

      const SAMPLE_THRESHOLD = 100;
      const treatmentSufficient = treatmentCount >= SAMPLE_THRESHOLD;
      const controlSufficient = controlCount >= SAMPLE_THRESHOLD;
      const status:
        | "INSUFFICIENT_SAMPLE"
        | "READY_TO_MEASURE"
        | "PENDING_INFRA" =
        !treatmentSufficient || !controlSufficient
          ? "INSUFFICIENT_SAMPLE"
          : spec.measurementStart === "IMMEDIATE"
            ? "READY_TO_MEASURE"
            : "PENDING_INFRA";

      return sendSuccess(reply, {
        hypothesisId: spec.id,
        hypothesis: spec.hypothesis,
        target: spec.target,
        treatment: { description: spec.treatmentDesc, count: treatmentCount },
        control: { description: spec.controlDesc, count: controlCount },
        sampleThreshold: SAMPLE_THRESHOLD,
        sampleSufficient: {
          treatment: treatmentSufficient,
          control: controlSufficient,
        },
        firstEvalAt: spec.firstEvalAt,
        measurementStart: spec.measurementStart,
        acceptThreshold: spec.acceptThreshold,
        partialThreshold: spec.partialThreshold,
        status,
        // R22-1 — 가설별 실측 데이터 (NEW-3 CAC / NEW-4 approveRate / NEW-6 ROAS).
        //         hypothesis-queries 로 회수된 데이터 — null 가능 (ad_spend/purchases 영속 부재 시).
        //         FE 의 "가설 진행" 섹션이 이 값을 그대로 표시.
        period: { from: periodFrom.toISOString(), to: periodTo.toISOString() },
        measurement: measurement ?? null,
      });
    },
  );

  // GET /analytics/category-revenue (R22-1 — Q10 카테고리별 매출 분포)
  // procedure §6 Q10 정합. APPAREL/HARNESS/LEASH/ACCESSORY 4종 매출/ROAS.
  // VIEWER 도 200 — 분석 화면 읽기 허용 정책 (kpi-dashboard.md §5-4 동일).
  fastify.get('/category-revenue', async (request, reply) => {
    const q = periodQuerySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 파라미터가 올바르지 않습니다'));
    }
    const workspaceId = request.authUser!.workspaceId;
    const { from, to } = resolvePeriod(q.data);

    const categories = await measureCategoryRevenue(workspaceId, from, to);

    const grandTotalRevenue = categories.reduce((sum, c) => sum + c.totalRevenue, 0);
    const enriched = categories.map((c) => ({
      ...c,
      revenueShareRate:
        grandTotalRevenue > 0 ? c.totalRevenue / grandTotalRevenue : null,
    }));

    return sendSuccess(reply, {
      period: { from: from.toISOString(), to: to.toISOString() },
      grandTotalRevenue,
      categories: enriched,
    });
  });
}
