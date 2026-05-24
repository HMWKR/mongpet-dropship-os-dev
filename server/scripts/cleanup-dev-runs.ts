/**
 * Cleanup Script — DEV-DATA-ACCUMULATION (박지훈 R6 의제) 해소용 SourcingRun 정리.
 *
 * 배경:
 *   메인 walk + E2E + 수동 dev 작업으로 ~200 sourcing run 이 OWNER workspace 에 누적되어
 *   /sourcing 페이지 페이지네이션 노이즈 + 운영 화면 가독성 저하. seed tag 기반 자동 정리
 *   (오승현 의제) 외에 *과거 누적분* 을 일괄 정리하는 별도 스크립트가 필요.
 *
 * 정책 (자기합리화 0 — hard delete 영향 정직 분석):
 *   1. 대상 workspace: OWNER workspace (DEV_OWNER_WORKSPACE_ID 또는 --workspace 인자).
 *      다른 workspace 영향 0 — 명시적 단일 workspace 한정 (cross-tenant 차단).
 *   2. 대상 status: SUCCEEDED + FAILED + CANCELLED + PARTIAL (완료 상태 4종).
 *      RUNNING/PENDING 제외 — 활성 run 보호 (DELETE endpoint 가드 3 정합).
 *   3. 보존 가드:
 *      (a) 가장 최근 KEEP_RECENT 개 run 보존 (createdAt desc 상위 N개) — 운영자가
 *          최신 작업 결과를 즉시 참조 가능하게 (default 5).
 *      (b) EXPORTED candidate ≥1 보유 run 은 무조건 보존 — petshop 으로 export 된
 *          후보는 감사 추적 대상 (DELETE endpoint 가드 4 정합).
 *          ExportJob.candidateId FK Restrict 로 DB 차원에서도 차단되지만 본 가드가
 *          application 단계에서 사전 거부 → P2003 raw 노출 회피.
 *   4. Cascade: schema onDelete:Cascade 가 SourcingCandidate/Snapshot/OpportunityScore/
 *      RiskSignal/MarketProductMatch/TrendSignal/Decision/WatchlistItem 자동 정리.
 *      Snapshot 은 SourcingRun 직속 Cascade (candidate→snapshot Restrict 아닌, run→snapshot Cascade).
 *
 * hard delete 영향 정직 분석:
 *   - 사라지는 자산: 정리 대상 run + 그 cascade 자원 전부 (감사 추적 X).
 *   - 다른 spec/audit 추적 영향:
 *     * AuditLog: 본 스크립트는 AuditLog 작성 안 함 (대량 정리라 매 row 영속 시 노이즈).
 *       대신 stdout 로그에 정리 범위 (workspace/총 row/대상 수) 출력 — 운영자 수동 기록.
 *       *trade-off*: 정상 사용자 DELETE endpoint 는 SOURCING_RUN_DELETED AuditLog 영속
 *       하지만 본 cleanup 은 시드 정리 용도라 자동 작성 X — 운영 dev 정리 vs 사용자 행위
 *       구분 명시. 만약 사용자 행위로 보일 위험이 있으면 --audit 플래그로 옵션 작성 가능.
 *     * E2E seed tag 정리 (오승현 afterEach): 본 스크립트와 직교 — 본 스크립트는 과거 누적분,
 *       seed cleanup 은 매 테스트 실행 직후. 두 메커니즘 충돌 0 (대상 run 이 겹쳐도 멱등).
 *     * 다른 spec: SourcingRun 만 정리 — CreativeBrief/Asset/Post 등 다른 도메인 자원
 *       영향 0. workspace 다른 자산 0.
 *     * Performance Loop / Decision 이력: 본 cleanup 대상 run 의 Decision 도 cascade 로
 *       사라짐 (Decision.candidateId Cascade). 만약 정리된 run 의 Decision 에 기반한 분석이
 *       있었다면 그 데이터가 사라진다 — 그러나 dev 환경 시드 분석은 일회성이고, 운영
 *       감사 추적은 EXPORTED candidate 보유 run 보존 가드(3.b)로 보호.
 *
 * 안전:
 *   - --dry-run 으로 대상 SELECT 만 출력, 실 DELETE 미실행.
 *   - --batch-size N 으로 일괄 처리 (default 50, 트랜잭션 size 제한).
 *   - confirm 단계: --yes 미지정 시 stdin 으로 운영자 명시 승인 요구.
 *
 * 실행:
 *   npm run cleanup:dev-runs                       — 기본 (workspace=DEV_OWNER, keep=5, dry-run)
 *   npm run cleanup:dev-runs -- --execute --yes    — 실 DELETE 실행
 *   npm run cleanup:dev-runs -- --keep-recent 10   — 최근 10개 보존
 *   npm run cleanup:dev-runs -- --workspace <UUID> — 다른 workspace 지정
 */
import { PrismaClient } from '@prisma/client';
import readline from 'node:readline/promises';

// OWNER workspace ID (실 DB 확인 결과 — _probe-workspaces.ts 출력 정합).
// 실 운영 OWNER workspace 만 한정. 다른 workspace 가 추가되면 --workspace 인자로 명시.
const DEFAULT_OWNER_WORKSPACE = '48928ace-3363-42b9-9f90-2623b179c49d';

// 완료 상태 4종 — 활성(RUNNING/PENDING) 은 정리 대상에서 제외 (DELETE endpoint 가드 3 정합).
const FINAL_STATUSES = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'PARTIAL'] as const;

// 정리 옵션 — 매직넘버 회피 + 운영자가 인자로 오버라이드.
const DEFAULT_KEEP_RECENT = 5;
const DEFAULT_BATCH_SIZE = 50;

interface Options {
  workspaceId: string;
  keepRecent: number;
  batchSize: number;
  dryRun: boolean;
  yes: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    workspaceId: process.env.DEV_OWNER_WORKSPACE_ID ?? DEFAULT_OWNER_WORKSPACE,
    keepRecent: DEFAULT_KEEP_RECENT,
    batchSize: DEFAULT_BATCH_SIZE,
    dryRun: true, // 기본 dry-run — --execute 명시해야 실 DELETE
    yes: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--execute') opts.dryRun = false;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yes') opts.yes = true;
    else if (a === '--workspace') opts.workspaceId = argv[++i] ?? opts.workspaceId;
    else if (a === '--keep-recent') opts.keepRecent = Number(argv[++i] ?? DEFAULT_KEEP_RECENT);
    else if (a === '--batch-size') opts.batchSize = Number(argv[++i] ?? DEFAULT_BATCH_SIZE);
  }
  if (!Number.isInteger(opts.keepRecent) || opts.keepRecent < 0) {
    throw new Error(`--keep-recent 는 0 이상 정수: ${opts.keepRecent}`);
  }
  if (!Number.isInteger(opts.batchSize) || opts.batchSize < 1) {
    throw new Error(`--batch-size 는 1 이상 정수: ${opts.batchSize}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  console.log('─── cleanup-dev-runs ────────────────────────────────');
  console.log(`  workspace   : ${opts.workspaceId}`);
  console.log(`  keepRecent  : ${opts.keepRecent} (최근 N 개 보존)`);
  console.log(`  batchSize   : ${opts.batchSize}`);
  console.log(`  mode        : ${opts.dryRun ? 'DRY-RUN (SELECT만)' : 'EXECUTE (실 DELETE)'}`);
  console.log('─────────────────────────────────────────────────────');

  try {
    // 1. workspace 전체 run 카운트.
    const totalRuns = await prisma.sourcingRun.count({
      where: { workspaceId: opts.workspaceId },
    });
    console.log(`\n[1] workspace 총 SourcingRun: ${totalRuns} 건`);

    if (totalRuns === 0) {
      console.log('   정리 대상 0 — 종료.');
      return;
    }

    // 2. 보존 대상: 최근 N개 (createdAt desc 상위) — id 만 추출.
    const recentKept = await prisma.sourcingRun.findMany({
      where: { workspaceId: opts.workspaceId },
      orderBy: { createdAt: 'desc' },
      take: opts.keepRecent,
      select: { id: true },
    });
    const keptIds = new Set(recentKept.map((r) => r.id));
    console.log(`[2] 최근 ${opts.keepRecent} 개 보존: ${keptIds.size} 건`);

    // 3. 정리 후보 — 완료 상태 + 보존 제외.
    //    EXPORTED candidate 보유 run 은 다음 단계에서 추가 필터.
    const candidates = await prisma.sourcingRun.findMany({
      where: {
        workspaceId: opts.workspaceId,
        status: { in: FINAL_STATUSES as unknown as string[] },
        NOT: { id: { in: [...keptIds] } },
      },
      orderBy: { createdAt: 'asc' }, // 가장 오래된 것부터
      select: { id: true, status: true, createdAt: true },
    });
    console.log(`[3] 완료 상태 + 비보존 후보: ${candidates.length} 건`);

    // 4. EXPORTED candidate 보유 run 식별 (보존 가드 3.b).
    //    한번에 일괄 조회 — 후보 run id 들의 EXPORTED candidate 수 집계.
    const exportedGroups = await prisma.sourcingCandidate.groupBy({
      by: ['runId'],
      where: {
        runId: { in: candidates.map((c) => c.id) },
        status: 'EXPORTED',
      },
      _count: { _all: true },
    });
    const runsWithExported = new Set(exportedGroups.map((g) => g.runId));
    console.log(`[4] EXPORTED candidate 보유 (보존 추가): ${runsWithExported.size} 건`);

    // 5. 최종 정리 대상 = candidates - runsWithExported.
    const toDelete = candidates.filter((c) => !runsWithExported.has(c.id));
    console.log(`\n[5] 최종 정리 대상: ${toDelete.length} 건`);
    if (toDelete.length === 0) {
      console.log('   대상 0 — 종료.');
      return;
    }

    // 미리보기 — 가장 오래된 5건과 가장 최근 5건만 (대량 출력 회피).
    const previewHead = toDelete.slice(0, 5);
    const previewTail = toDelete.slice(-5);
    console.log('   미리보기 (가장 오래된 ≤5):');
    for (const r of previewHead) {
      console.log(`     ${r.createdAt.toISOString()} | ${r.status} | ${r.id}`);
    }
    if (toDelete.length > 10) {
      console.log(`     ... (중간 ${toDelete.length - 10} 건 생략) ...`);
      console.log('   미리보기 (정리 대상 중 가장 최근 ≤5):');
      for (const r of previewTail) {
        console.log(`     ${r.createdAt.toISOString()} | ${r.status} | ${r.id}`);
      }
    }

    if (opts.dryRun) {
      console.log('\n[DRY-RUN] 실 DELETE 미실행. --execute 로 실제 정리.');
      return;
    }

    // 6. 실 DELETE — confirm 단계 (--yes 없으면 stdin 승인 요구).
    if (!opts.yes) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(
        `\n  ${toDelete.length} 건을 정말로 hard delete 합니까? (yes/no): `,
      );
      rl.close();
      if (answer.trim().toLowerCase() !== 'yes') {
        console.log('  취소.');
        return;
      }
    }

    // 7. 일괄 정리 — batch size 분할 (트랜잭션/네트워크 부하 분산).
    //    schema cascade 가 자동 — candidate/score/risk/match/trend/decision/watchlist/snapshot 자동.
    console.log(`\n[7] DELETE 진행 — batch ${opts.batchSize}`);
    let deleted = 0;
    for (let i = 0; i < toDelete.length; i += opts.batchSize) {
      const batch = toDelete.slice(i, i + opts.batchSize);
      const result = await prisma.sourcingRun.deleteMany({
        where: { id: { in: batch.map((r) => r.id) } },
      });
      deleted += result.count;
      console.log(`   batch ${Math.floor(i / opts.batchSize) + 1}: ${result.count} 건 (누적 ${deleted}/${toDelete.length})`);
    }

    // 8. 정리 후 카운트.
    const remaining = await prisma.sourcingRun.count({
      where: { workspaceId: opts.workspaceId },
    });
    console.log(`\n[8] 정리 완료. 잔여 SourcingRun: ${remaining} 건 (이전: ${totalRuns}, 삭제: ${deleted})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('cleanup-dev-runs 실패:', err);
  process.exit(1);
});
