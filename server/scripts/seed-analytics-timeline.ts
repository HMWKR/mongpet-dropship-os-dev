/**
 * Analytics Timeline Seed — R-HBA O1-C 언블록 (김시우 데이터리드 + 송민호 BE, 2026-05-31).
 *
 * **목적**: O1-C 시계열 차트(/api/analytics/timeseries) 와 #1 피팅률 KPI 가 라이브에서
 *   빈 차트/null 이 되지 않도록 dev workspace 에 30일치 타임라인 데이터를 시드한다.
 *   ("code≠live" rigor — 신규 BE SQL 집계는 데이터가 있어야 라이브 검증 가능.)
 *
 * **데이터 형상** (-30..0 일 backdate):
 *   - SourcingRun 1 (status=SUCCEEDED, searchIntent.seedTag) + WholesaleSkuSnapshot N
 *   - SourcingCandidate 30 (product.kind 믹스에 FOOD 포함 → 카테고리 10종 가시화 검증) + OpportunityScore
 *   - Decision 21 (70% 결정, ~71% APPROVE) — 퍼널/category-comparison 검증
 *   - CreativeBrief→Asset→Post 체인 5 (spec.seedTag) + CreativeMetric 180 (30일 × 6 타입)
 *   - metricType 리터럴은 analytics.ts / admin-metrics-ingest.ts 와 정확 일치(소문자 snake_case):
 *     impressions / fitting_starts / clicks / purchases / shares / ad_spend
 *     → 피팅률 ≈ fitting_starts/impressions ≈ 0.08
 *
 * **멱등성**: seedTag('analytics-timeline-seed') 로 표식한 기존 run/brief 를 선삭제(cascade) 후 재삽입.
 *   재실행 시 카운트 불변. `--clean-only` 플래그는 시드 데이터만 삭제하고 종료.
 *
 * **안전**: NODE_ENV==='production' 이면 즉시 거부. dev workspace(48928ace…) 한정.
 *   생성 row 는 dev Supabase 에만 — 본 스크립트(생성기)만 커밋, 데이터는 미커밋.
 *
 * **실행**:
 *   npm run seed:analytics-timeline              — 시드 (멱등)
 *   npm run seed:analytics-timeline -- --clean-only  — 시드 데이터 삭제만
 */
import { PrismaClient, type Prisma } from '@prisma/client';
import crypto from 'node:crypto';

const SEED_TAG = 'analytics-timeline-seed';
const DEFAULT_WORKSPACE = '48928ace-3363-42b9-9f90-2623b179c49d';
const DAY_MS = 24 * 60 * 60 * 1000;

// 카테고리 믹스 — FOOD 포함(카테고리 4→10 가시화 검증). ProductKindCode 정합.
const CATEGORY_MIX = [
  'APPAREL', 'APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY',
  'FOOD', 'FOOD', 'TREAT', 'CARE', 'TOY',
] as const;
const PLATFORMS = ['DOMEGGOOK', 'OWNERCLAN'] as const;
// metricType 6종 — analytics.ts(:81,89) + admin-metrics-ingest.ts(:43-53) 소문자 snake_case 정확 일치.
const METRIC_TYPES = ['impressions', 'fitting_starts', 'clicks', 'purchases', 'shares', 'ad_spend'] as const;

const CANDIDATE_COUNT = 30;
const DECISION_COUNT = 21; // 70% 결정
const APPROVE_COUNT = 15; // ≈71% of 21
const HOLD_COUNT = 4;
const POST_COUNT = 5;
const METRIC_DAYS = 30;
const FITTING_START_RATE = 0.08; // 목표 피팅률

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * DAY_MS);
}
function sha(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

/** seedTag 로 표식한 기존 시드 데이터 삭제 (cascade). 멱등 보장 + --clean-only 재사용. */
async function cleanSeed(prisma: PrismaClient, workspaceId: string): Promise<{ runs: number; briefs: number }> {
  const oldRuns = await prisma.sourcingRun.findMany({
    where: { workspaceId, searchIntent: { path: ['seedTag'], equals: SEED_TAG } },
    select: { id: true },
  });
  if (oldRuns.length > 0) {
    await prisma.sourcingRun.deleteMany({ where: { id: { in: oldRuns.map((r) => r.id) } } });
  }
  const oldBriefs = await prisma.creativeBrief.findMany({
    where: { workspaceId, spec: { path: ['seedTag'], equals: SEED_TAG } },
    select: { id: true },
  });
  if (oldBriefs.length > 0) {
    await prisma.creativeBrief.deleteMany({ where: { id: { in: oldBriefs.map((b) => b.id) } } });
  }
  return { runs: oldRuns.length, briefs: oldBriefs.length };
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.error('🚫 production 환경에서는 실행 거부 (analytics-timeline-seed)');
    process.exit(1);
  }
  const cleanOnly = process.argv.slice(2).includes('--clean-only');
  const workspaceId = process.env.DEV_OWNER_WORKSPACE_ID ?? DEFAULT_WORKSPACE;
  const prisma = new PrismaClient();

  console.log('─── seed-analytics-timeline ─────────────────────────');
  console.log(`  workspace : ${workspaceId}`);
  console.log(`  mode      : ${cleanOnly ? 'CLEAN-ONLY (삭제만)' : 'SEED (멱등 재삽입)'}`);
  console.log('─────────────────────────────────────────────────────');

  try {
    // OWNER 유저 (Decision.userId FK).
    const user = await prisma.user.findFirst({ where: { workspaceId }, select: { id: true } });
    if (!user) {
      console.error(`workspace ${workspaceId} 에 User 가 없습니다 — DEV_OWNER_WORKSPACE_ID 확인 필요.`);
      process.exit(1);
    }

    // 1) 멱등 — 기존 seedTag 데이터 삭제.
    const cleaned = await cleanSeed(prisma, workspaceId);
    console.log(`[clean] runs=${cleaned.runs} briefs=${cleaned.briefs} (cascade 정리)`);
    if (cleanOnly) {
      console.log('[clean-only] 시드 데이터 삭제 완료 — 종료.');
      return;
    }

    // 2) SourcingRun + Snapshot + Candidate + OpportunityScore (-30..-1 일).
    const run = await prisma.sourcingRun.create({
      data: {
        workspaceId,
        status: 'SUCCEEDED',
        searchIntent: { seedTag: SEED_TAG, keyword: '펫 종합' } as Prisma.InputJsonValue,
        totalCandidates: CANDIDATE_COUNT,
        startedAt: daysAgo(30),
        completedAt: daysAgo(30),
        createdAt: daysAgo(30),
      },
    });

    const candidateIds: string[] = [];
    for (let i = 0; i < CANDIDATE_COUNT; i++) {
      const createdAt = daysAgo(30 - i); // -30..-1 분산
      const kind = CATEGORY_MIX[i % CATEGORY_MIX.length];
      const platform = PLATFORMS[i % PLATFORMS.length];
      const supplyPrice = 8000 + (i % 5) * 1000;
      const snapshot = await prisma.wholesaleSkuSnapshot.create({
        data: {
          runId: run.id,
          platform,
          sourceSkuCode: `SEED-SKU-${i}`,
          sourceProductId: `SEED-PID-${i}`,
          rawData: {} as Prisma.InputJsonValue,
          snapshotHash: sha(`${SEED_TAG}-${i}`),
          isMock: true,
          createdAt,
        },
      });
      const candidate = await prisma.sourcingCandidate.create({
        data: {
          runId: run.id,
          snapshotId: snapshot.id,
          status: 'NEW',
          product: {
            kind,
            platform,
            title: `시드 상품 ${i} (${kind})`,
            categoryPath: [kind],
            imageRightsStatus: 'UNKNOWN',
          } as Prisma.InputJsonValue,
          pricing: {
            supplyPrice,
            shippingFee: 3000,
            recommendedSalePrice: supplyPrice * 2,
            recommendedPrice: supplyPrice * 2, // ROI 계산(calcSourcingRoi) 정합
            targetMarginRate: 0.4,
          } as Prisma.InputJsonValue,
          createdAt,
        },
      });
      candidateIds.push(candidate.id);
      await prisma.opportunityScore.create({
        data: {
          candidateId: candidate.id,
          score: 50 + (i % 50),
          confidence: 'MEDIUM',
          marginRate: 0.35 + (i % 10) / 100,
          breakdown: {} as Prisma.InputJsonValue,
          createdAt,
        },
      });
    }

    // 3) Decision 21건 — 70% 결정, 71% APPROVE / 19% HOLD / 10% REJECT.
    let approve = 0;
    for (let i = 0; i < DECISION_COUNT; i++) {
      const type = i < APPROVE_COUNT ? 'APPROVE' : i < APPROVE_COUNT + HOLD_COUNT ? 'HOLD' : 'REJECT';
      if (type === 'APPROVE') approve++;
      const decidedAt = daysAgo(28 - i); // 후보 생성 이후
      await prisma.decision.create({
        data: { candidateId: candidateIds[i]!, userId: user.id, type, reason: `시드 ${type}`, decidedAt },
      });
      const status = type === 'APPROVE' ? 'APPROVED' : type === 'HOLD' ? 'HOLD' : 'REJECTED';
      await prisma.sourcingCandidate.update({ where: { id: candidateIds[i]! }, data: { status } });
    }

    // 4) CreativeBrief→Asset→Post 체인 5개 (spec.seedTag).
    const postIds: string[] = [];
    for (let i = 0; i < POST_COUNT; i++) {
      const brief = await prisma.creativeBrief.create({
        data: {
          workspaceId,
          title: `시드 브리프 ${i}`,
          spec: { seedTag: SEED_TAG } as Prisma.InputJsonValue,
          status: 'DRAFT',
          createdAt: daysAgo(22 - i),
        },
      });
      const asset = await prisma.creativeAsset.create({
        data: {
          briefId: brief.id,
          type: 'FEED_AD',
          status: 'PUBLISHED',
          content: {} as Prisma.InputJsonValue,
          aiDisclosed: true,
          createdAt: daysAgo(21 - i),
        },
      });
      const post = await prisma.creativePost.create({
        data: {
          assetId: asset.id,
          status: 'PUBLISHED',
          utm: {} as Prisma.InputJsonValue,
          publishedAt: daysAgo(20 - i),
          createdAt: daysAgo(20 - i),
        },
      });
      postIds.push(post.id);
    }

    // 5) CreativeMetric 180 (30일 × 6 타입). 피팅률 ≈ 0.08.
    const metricRows: Prisma.CreativeMetricCreateManyInput[] = [];
    for (let d = 0; d < METRIC_DAYS; d++) {
      const collectedAt = daysAgo(METRIC_DAYS - d);
      const postId = postIds[d % POST_COUNT]!;
      const impressions = 1000 + (d % 7) * 100;
      const valueByType: Record<(typeof METRIC_TYPES)[number], number> = {
        impressions,
        fitting_starts: Math.round(impressions * FITTING_START_RATE),
        clicks: 30 + (d % 10) * 5,
        purchases: 2 + (d % 3),
        shares: 5 + (d % 4),
        ad_spend: 10000 + (d % 5) * 2000,
      };
      for (const metricType of METRIC_TYPES) {
        metricRows.push({ postId, metricType, value: valueByType[metricType], source: 'manual', collectedAt });
      }
    }
    const created = await prisma.creativeMetric.createMany({ data: metricRows });

    console.log(
      `[seed] run=1 candidates=${CANDIDATE_COUNT} decisions=${DECISION_COUNT}(approve=${approve}) ` +
        `posts=${POST_COUNT} metrics=${created.count}`,
    );
    console.log('완료 — 재실행 시 seedTag 선삭제(멱등). 영구 삭제: --clean-only.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('seed-analytics-timeline 실패:', err);
  process.exit(1);
});
