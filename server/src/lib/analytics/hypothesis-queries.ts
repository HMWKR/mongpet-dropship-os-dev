/**
 * Hypothesis Validation Queries — R22-1 (송민호 BE, 2026-05-24).
 *
 * docs/operations/hypothesis-validation-procedure.md §6 SQL Q7~Q10 의 BE 통합.
 *
 * **위상**:
 *   R21-4 이도윤이 작성한 매출 가설 8건 측정 절차 SQL Q7~Q10 을 Prisma 함수로 영속.
 *   analytics.ts /hypothesis-validation 라우트가 본 함수를 호출하여 실데이터 회수.
 *
 * **자기합리화 회피**:
 *   - "SQL 그대로 raw 호출이 더 빠름" 차단 — Prisma aggregate/groupBy 로 명시 함수화하여
 *     테스트 가능성 (mock 주입) + 워크스페이스 격리 (SEC-01) 강제. raw SQL 은 prisma extends
 *     의 workspace 가드를 우회하므로 보안 정합 불가.
 *   - "표본 부족이면 측정 보류" 차단 — n < 100 이어도 cohort count 와 ratio 는 반환 (BE 라우트가
 *     INSUFFICIENT_SAMPLE 분류). 측정 데이터 자체를 숨기지 않음.
 *
 * **함수 4종 매핑** (procedure §6):
 *   - measureNew3CACDelta  : Q7 (Ads Spy 영감 -> CAC 매칭) — AdInspiration treatment vs control
 *   - measureNew4ApproveRate: Q8 (AI Score 80+ 승인 전환율) — score 80+ vs 80-
 *   - measureNew6SaturationROAS: Q9 (Saturation 4분류 ROAS) — LOW vs HIGH
 *   - measureCategoryRevenue: Q10 (카테고리별 매출 분포) — 4 카테고리 매출 share
 *
 * **CreativeMetric.metric_type 전제**:
 *   - 'ad_spend' 와 'purchases' 가 ingest 되어 영속되어야 함 (R22-1 A 작업).
 *   - 영속 없으면 cohort 의 cac / roas 가 null 로 반환 (호출자가 INSUFFICIENT_SAMPLE 처리).
 */
import { rlsPrisma as prisma } from '../prisma-rls.js';

// ─── 결과 타입 (BE 라우트가 그대로 응답 envelope 에 사용) ─────────────────────

export interface CACCohortResult {
  /** 'INSPIRED' (AdInspiration 연결) vs 'CONTROL' (미연결). */
  cohort: 'INSPIRED' | 'CONTROL';
  postCount: number;
  totalAdSpend: number;
  totalPurchases: number;
  /** CAC = ad_spend / purchases. purchases 0 시 null. */
  cac: number | null;
}

export interface ApproveRateBucketResult {
  /** OpportunityScore.score 기준 — HIGH (>=80) / MEDIUM (60~79) / LOW (<60). */
  scoreBucket: 'HIGH' | 'MEDIUM' | 'LOW';
  totalCandidates: number;
  approved: number;
  pending: number;
  /** approved / (approved + rejected). decision 부재면 0 으로 분모 처리. */
  approveRate: number | null;
  avgScore: number | null;
}

export interface SaturationROASResult {
  /** OpportunityScore.breakdown.saturationScore 기준. */
  saturationBucket: 'VERY_LOW' | 'LOW' | 'MEDIUM' | 'HIGH';
  candidateCount: number;
  /** AVG(purchases / ad_spend) — ad_spend 0 인 후보 제외. */
  avgRoas: number | null;
  /** ad_spend 있는 후보만 카운트 (avgRoas 분모와 일치). */
  withAdSpendCount: number;
}

export interface CategoryRevenueResult {
  category: 'APPAREL' | 'HARNESS' | 'LEASH' | 'ACCESSORY';
  candidateCount: number;
  totalRevenue: number;
  totalAdSpend: number;
  /** revenue / ad_spend — ad_spend 0 시 null. */
  categoryRoas: number | null;
  /** 응답 후 BE 가 합산 후 share 계산. */
  totalImpressions: number;
}

// ─── 공통 유틸 ────────────────────────────────────────────────────────────────

/** CreativeMetric workspace 4단계 간접 스코프 — analytics.ts 와 동일 패턴 (SEC-01). */
function workspaceScopedMetricWhere(workspaceId: string) {
  return { post: { asset: { brief: { workspaceId } } } };
}

/** post 의 metric 합산 ({ ad_spend, purchases, impressions }). */
async function sumPostMetrics(
  postIds: string[],
): Promise<{ adSpend: number; purchases: number; impressions: number }> {
  if (postIds.length === 0) {
    return { adSpend: 0, purchases: 0, impressions: 0 };
  }
  // groupBy 단일 호출로 3 metric_type 동시 집계 (N+1 회피).
  const grouped = await prisma.creativeMetric.groupBy({
    by: ['metricType'],
    where: {
      postId: { in: postIds },
      metricType: { in: ['ad_spend', 'purchases', 'impressions'] },
    },
    _sum: { value: true },
  });
  let adSpend = 0;
  let purchases = 0;
  let impressions = 0;
  for (const g of grouped) {
    const v = g._sum.value ?? 0;
    if (g.metricType === 'ad_spend') adSpend = v;
    else if (g.metricType === 'purchases') purchases = v;
    else if (g.metricType === 'impressions') impressions = v;
  }
  return { adSpend, purchases, impressions };
}

// ─── Q7. NEW-3 — Ads Spy 영감 매핑 CAC 매칭 ──────────────────────────────────

/**
 * 처치군(AdInspiration 연결) vs 대조군 CAC 비교.
 *
 * 처치군 정의 (procedure §2-1):
 *   - AdInspiration.targetType IN ('creative_asset','creative_brief') 일 때 해당 brief/asset 의 post 들.
 *   - targetType='candidate' 는 후보 단계 영감이라 post 가 없으므로 본 측정 대상 외.
 *
 * 대조군: 동기간 brief/asset 에 AdInspiration 이 0건인 모든 post.
 */
export async function measureNew3CACDelta(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<CACCohortResult[]> {
  // 1) workspace 내 기간 모든 post 식별 (asset + brief workspace 격리).
  const allPosts = await prisma.creativePost.findMany({
    where: {
      asset: { brief: { workspaceId } },
      createdAt: { gte: from, lt: to },
    },
    select: {
      id: true,
      assetId: true,
      asset: { select: { briefId: true } },
    },
  });

  if (allPosts.length === 0) {
    return [
      { cohort: 'INSPIRED', postCount: 0, totalAdSpend: 0, totalPurchases: 0, cac: null },
      { cohort: 'CONTROL', postCount: 0, totalAdSpend: 0, totalPurchases: 0, cac: null },
    ];
  }

  // 2) 영감 매핑된 (assetId 또는 briefId) 식별.
  //    AdInspiration.targetType='creative_asset' 또는 'creative_brief' 만 본 측정 대상.
  const assetIds = [...new Set(allPosts.map((p) => p.assetId))];
  const briefIds = [...new Set(allPosts.map((p) => p.asset.briefId))];

  const [inspiredAssets, inspiredBriefs] = await Promise.all([
    prisma.adInspiration.findMany({
      where: {
        targetType: 'creative_asset',
        targetId: { in: assetIds },
        adSnapshot: { workspaceId },
      },
      select: { targetId: true },
    }),
    prisma.adInspiration.findMany({
      where: {
        targetType: 'creative_brief',
        targetId: { in: briefIds },
        adSnapshot: { workspaceId },
      },
      select: { targetId: true },
    }),
  ]);

  const inspiredAssetIds = new Set(inspiredAssets.map((a) => a.targetId));
  const inspiredBriefIds = new Set(inspiredBriefs.map((b) => b.targetId));

  // 3) post 별 cohort 분류.
  const inspiredPostIds: string[] = [];
  const controlPostIds: string[] = [];
  for (const p of allPosts) {
    if (inspiredAssetIds.has(p.assetId) || inspiredBriefIds.has(p.asset.briefId)) {
      inspiredPostIds.push(p.id);
    } else {
      controlPostIds.push(p.id);
    }
  }

  // 4) cohort 별 metrics 합산.
  const [inspiredMetrics, controlMetrics] = await Promise.all([
    sumPostMetrics(inspiredPostIds),
    sumPostMetrics(controlPostIds),
  ]);

  function buildCohort(
    cohort: 'INSPIRED' | 'CONTROL',
    postIds: string[],
    m: { adSpend: number; purchases: number },
  ): CACCohortResult {
    return {
      cohort,
      postCount: postIds.length,
      totalAdSpend: m.adSpend,
      totalPurchases: m.purchases,
      cac: m.purchases > 0 ? m.adSpend / m.purchases : null,
    };
  }

  return [
    buildCohort('INSPIRED', inspiredPostIds, inspiredMetrics),
    buildCohort('CONTROL', controlPostIds, controlMetrics),
  ];
}

// ─── Q8. NEW-4 — AI Score 80+ 승인 전환율 ────────────────────────────────────

/**
 * OpportunityScore 80+/60-79/<60 3개 버킷별 승인 전환율.
 *
 * 분모: decision 결정된 후보 (APPROVE+REJECT). 분자: APPROVE.
 * pending (decision null) 은 별도 카운트만 (분모 제외 — 결정 보류 후보가 승인율 왜곡 회피).
 */
export async function measureNew4ApproveRate(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<ApproveRateBucketResult[]> {
  const buckets: Array<{
    name: 'HIGH' | 'MEDIUM' | 'LOW';
    gte: number;
    lt: number;
  }> = [
    { name: 'HIGH', gte: 80, lt: 101 },
    { name: 'MEDIUM', gte: 60, lt: 80 },
    { name: 'LOW', gte: -1, lt: 60 },
  ];

  const results: ApproveRateBucketResult[] = [];
  for (const b of buckets) {
    const scoreFilter = { score: { gte: b.gte, lt: b.lt } };
    const candidateScope = {
      run: { workspaceId },
      createdAt: { gte: from, lt: to },
    };
    const [total, approved, rejected, pending, scoreAgg] = await Promise.all([
      // 전체 후보 (score 버킷)
      prisma.opportunityScore.count({
        where: { ...scoreFilter, candidate: candidateScope },
      }),
      // approved
      prisma.opportunityScore.count({
        where: {
          ...scoreFilter,
          candidate: { ...candidateScope, decision: { type: 'APPROVE' } },
        },
      }),
      // rejected — 분모에 포함
      prisma.opportunityScore.count({
        where: {
          ...scoreFilter,
          candidate: { ...candidateScope, decision: { type: 'REJECT' } },
        },
      }),
      // pending (decision 부재)
      prisma.opportunityScore.count({
        where: {
          ...scoreFilter,
          candidate: { ...candidateScope, decision: null },
        },
      }),
      prisma.opportunityScore.aggregate({
        where: { ...scoreFilter, candidate: candidateScope },
        _avg: { score: true },
      }),
    ]);
    const decided = approved + rejected;
    results.push({
      scoreBucket: b.name,
      totalCandidates: total,
      approved,
      pending,
      approveRate: decided > 0 ? approved / decided : null,
      avgScore: scoreAgg._avg.score ?? null,
    });
  }
  return results;
}

// ─── Q9. NEW-6 — Saturation 4분류 ROAS ───────────────────────────────────────

/**
 * Saturation 4분류(VERY_LOW/LOW/MEDIUM/HIGH) 별 평균 ROAS.
 *
 * 산식 (procedure §4-2 / Q9):
 *   ROAS_per_candidate = SUM(post.purchases) / SUM(post.ad_spend)
 *   bucket_avg_roas = AVG(ROAS_per_candidate)  (ad_spend 0 인 후보 제외)
 *
 * 본 함수는 후보 단위 ROAS 산출 → 버킷 분류 → 평균 산출. 단일 SQL 로 묶지 않은 이유:
 *   - JSONB ->> 'saturationScore' 추출 + post.purchases / post.ad_spend 가 NULL 분기 복잡.
 *   - Prisma groupBy 가 JSONB 경로 키를 by 로 지원 안 함 — 후보 단위 fetch 후 in-memory 분류.
 *   - candidate 수 100~10,000 규모 (운영 워크스페이스) 에서 충분히 메모리 처리 가능.
 */
export async function measureNew6SaturationROAS(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<SaturationROASResult[]> {
  // 1) 후보 + score breakdown + 해당 후보의 ExportJob -> mongpetDraftId -> CreativeBrief -> Asset -> Post
  //    체인이 너무 깊어 단일 쿼리 비용이 큼 → 두 단계로 분리.
  //    Step 1: 후보 + saturationScore + 매핑된 brief id 식별 (export_jobs.mongpetDraftId === creative_briefs.mongpetProductId)
  //    Step 2: 식별된 brief 들의 post metrics 합산.
  const candidates = await prisma.sourcingCandidate.findMany({
    where: {
      run: { workspaceId },
      createdAt: { gte: from, lt: to },
      decision: { type: 'APPROVE' },
      score: { isNot: null },
      exportJobs: { some: { status: 'DRAFT_CREATED' } },
    },
    select: {
      id: true,
      score: { select: { breakdown: true } },
      exportJobs: {
        where: { status: 'DRAFT_CREATED' },
        select: { mongpetDraftId: true },
        take: 1,
      },
    },
  });

  type Bucket = SaturationROASResult['saturationBucket'];
  function bucketOf(score: number): Bucket {
    if (score < 25) return 'VERY_LOW';
    if (score < 50) return 'LOW';
    if (score < 75) return 'MEDIUM';
    return 'HIGH';
  }

  // 후보별 (bucket, brief mongpetProductId) 매핑.
  const bucketAssignments: Array<{ bucket: Bucket; mongpetDraftId: string }> = [];
  for (const c of candidates) {
    const breakdown = c.score?.breakdown as { saturationScore?: number } | null;
    const satScore = breakdown?.saturationScore;
    if (typeof satScore !== 'number') continue;
    const draftId = c.exportJobs[0]?.mongpetDraftId;
    if (!draftId) continue;
    bucketAssignments.push({ bucket: bucketOf(satScore), mongpetDraftId: draftId });
  }

  if (bucketAssignments.length === 0) {
    return (['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH'] as const).map((b) => ({
      saturationBucket: b,
      candidateCount: 0,
      avgRoas: null,
      withAdSpendCount: 0,
    }));
  }

  // 2) brief mongpetProductId -> post ids 매핑.
  const draftIds = [...new Set(bucketAssignments.map((a) => a.mongpetDraftId))];
  const briefs = await prisma.creativeBrief.findMany({
    where: { workspaceId, mongpetProductId: { in: draftIds } },
    select: { mongpetProductId: true, assets: { select: { posts: { select: { id: true } } } } },
  });
  const draftToPostIds = new Map<string, string[]>();
  for (const b of briefs) {
    if (!b.mongpetProductId) continue;
    const postIds = b.assets.flatMap((a) => a.posts.map((p) => p.id));
    draftToPostIds.set(b.mongpetProductId, postIds);
  }

  // 3) post 별 metrics 합산 (한 번에).
  const allPostIds = [...new Set([...draftToPostIds.values()].flat())];
  if (allPostIds.length === 0) {
    return (['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH'] as const).map((b) => ({
      saturationBucket: b,
      candidateCount: bucketAssignments.filter((a) => a.bucket === b).length,
      avgRoas: null,
      withAdSpendCount: 0,
    }));
  }
  const grouped = await prisma.creativeMetric.groupBy({
    by: ['postId', 'metricType'],
    where: {
      postId: { in: allPostIds },
      metricType: { in: ['ad_spend', 'purchases'] },
    },
    _sum: { value: true },
  });
  const postMetrics = new Map<string, { adSpend: number; purchases: number }>();
  for (const g of grouped) {
    const m = postMetrics.get(g.postId) ?? { adSpend: 0, purchases: 0 };
    const v = g._sum.value ?? 0;
    if (g.metricType === 'ad_spend') m.adSpend = v;
    else if (g.metricType === 'purchases') m.purchases = v;
    postMetrics.set(g.postId, m);
  }

  // 4) 버킷별 후보 ROAS 평균 산출.
  const bucketStats = new Map<
    Bucket,
    { candidateCount: number; roasSum: number; withAdSpendCount: number }
  >();
  for (const a of bucketAssignments) {
    const cur = bucketStats.get(a.bucket) ?? {
      candidateCount: 0,
      roasSum: 0,
      withAdSpendCount: 0,
    };
    cur.candidateCount += 1;
    const postIds = draftToPostIds.get(a.mongpetDraftId) ?? [];
    let candAdSpend = 0;
    let candPurchases = 0;
    for (const pid of postIds) {
      const pm = postMetrics.get(pid);
      if (!pm) continue;
      candAdSpend += pm.adSpend;
      candPurchases += pm.purchases;
    }
    if (candAdSpend > 0) {
      cur.roasSum += candPurchases / candAdSpend;
      cur.withAdSpendCount += 1;
    }
    bucketStats.set(a.bucket, cur);
  }

  return (['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH'] as const).map((b) => {
    const s = bucketStats.get(b) ?? { candidateCount: 0, roasSum: 0, withAdSpendCount: 0 };
    return {
      saturationBucket: b,
      candidateCount: s.candidateCount,
      avgRoas: s.withAdSpendCount > 0 ? s.roasSum / s.withAdSpendCount : null,
      withAdSpendCount: s.withAdSpendCount,
    };
  });
}

// ─── Q10. 카테고리별 매출 분포 ────────────────────────────────────────────────

/**
 * 4 카테고리(APPAREL/HARNESS/LEASH/ACCESSORY) 별 매출 + ad_spend + 노출.
 *
 * 매핑 체인:
 *   sourcing_candidates.product->>'kind' = category
 *   → export_jobs(DRAFT_CREATED).mongpetDraftId = creative_briefs.mongpetProductId
 *   → creative_assets.briefId = brief.id
 *   → creative_posts.assetId = asset.id
 *   → creative_metrics.postId IN ('purchases','ad_spend','impressions')
 */
export async function measureCategoryRevenue(
  workspaceId: string,
  from: Date,
  to: Date,
): Promise<CategoryRevenueResult[]> {
  const CATEGORIES = ['APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY'] as const;

  // 4 카테고리 병렬 처리.
  const results = await Promise.all(
    CATEGORIES.map(async (category) => {
      // 1) 카테고리 후보 + draft id 매핑.
      const candidates = await prisma.sourcingCandidate.findMany({
        where: {
          run: { workspaceId },
          createdAt: { gte: from, lt: to },
          product: { path: ['kind'], equals: category },
          decision: { type: 'APPROVE' },
          exportJobs: { some: { status: 'DRAFT_CREATED' } },
        },
        select: {
          id: true,
          exportJobs: {
            where: { status: 'DRAFT_CREATED' },
            select: { mongpetDraftId: true },
            take: 1,
          },
        },
      });

      const draftIds = candidates
        .map((c) => c.exportJobs[0]?.mongpetDraftId)
        .filter((d): d is string => Boolean(d));

      if (draftIds.length === 0) {
        return {
          category,
          candidateCount: candidates.length,
          totalRevenue: 0,
          totalAdSpend: 0,
          categoryRoas: null,
          totalImpressions: 0,
        };
      }

      // 2) draft -> post ids 매핑.
      const briefs = await prisma.creativeBrief.findMany({
        where: { workspaceId, mongpetProductId: { in: [...new Set(draftIds)] } },
        select: { assets: { select: { posts: { select: { id: true } } } } },
      });
      const postIds = briefs.flatMap((b) =>
        b.assets.flatMap((a) => a.posts.map((p) => p.id)),
      );

      // 3) metrics 합산.
      const m = await sumPostMetrics(postIds);

      return {
        category,
        candidateCount: candidates.length,
        totalRevenue: m.purchases,
        totalAdSpend: m.adSpend,
        categoryRoas: m.adSpend > 0 ? m.purchases / m.adSpend : null,
        totalImpressions: m.impressions,
      };
    }),
  );

  return results;
}

// ─── workspaceScopedMetricWhere 는 외부에서도 import 가능하게 export ──────────
// (테스트가 SEC-01 단언 시 사용)
export { workspaceScopedMetricWhere };
