/**
 * 후보 일간 순위 스냅샷 cron (R16-2 P2-10, 송민호).
 *
 * **운영 의도**:
 *   매일 0시 (UTC) 활성 후보 score+status 스냅샷 → CandidateRankingHistory 영속.
 *   운영자가 "이 후보가 며칠 동안 상위권 유지" / "어제 5위 → 오늘 12위 급락" 같은 트렌드 인지.
 *
 * **활성 후보 정의** (스냅샷 대상):
 *   status IN ('NEW', 'REVIEWING', 'APPROVED', 'HOLD', 'WATCHLIST')
 *   REJECTED / EXPORTED 는 *결정 종결* — 일간 추적 불요.
 *
 * **rank 계산**:
 *   워크스페이스 내 *전체 활성 후보* score desc 정렬 → 1, 2, 3, ... 순위 부여.
 *   동점 처리: createdAt asc tiebreaker (오래된 후보가 더 높은 rank).
 *
 * **멱등성**:
 *   @@unique([candidateId, date]) DB 제약 — 동일 일자 재실행 시 P2002 → 본 로직은
 *   upsert (workspaceId 그룹 단위 trans) 로 자동 갱신. 부분 실패는 다음 회차에서 재시도.
 *
 * **자기합리화 회피**:
 *   - "cron 등록까지 본 PR" 차단 — cron 라이브러리 결정 (node-cron / Bull / Supabase Edge Function)
 *     은 별 PR 의제 (price-sync-scheduler / sourcing-request-deadline-scheduler 정합).
 *     본 PR 은 *함수 본체 + 테스트 가능 골격* 만.
 */
import type { CandidateStatus, OpportunityScore } from '@prisma/client';
import { prismaSystem as prisma } from './prisma.js';

export interface RankingSnapshotResult {
  workspaceId: string;
  date: string; // ISO YYYY-MM-DD
  totalCandidates: number;
  snapshotted: number;
  skipped: number;
  errors: number;
}

/** 활성 후보 상태 — REJECTED/EXPORTED 제외 (결정 종결 후보는 추적 불요). */
const ACTIVE_CANDIDATE_STATUSES: CandidateStatus[] = [
  'NEW',
  'REVIEWING',
  'APPROVED',
  'HOLD',
  'WATCHLIST',
];

/**
 * date-only UTC 변환 — 시간 부분 0 으로 정규화.
 * 동일 일자 멱등성 보장 (cron 이 00:00:01 에 실행되든 00:59:59 에 실행되든 같은 date 키).
 */
function toDateOnlyUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * 단일 워크스페이스 일간 순위 스냅샷.
 *
 * @param workspaceId 대상 워크스페이스
 * @param now         현재 시각 (default: new Date()) — 테스트용 주입
 * @param source      스냅샷 출처 (default: 'daily_cron')
 */
export async function snapshotWorkspaceRanking(
  workspaceId: string,
  now: Date = new Date(),
  source: 'daily_cron' | 'manual' | 'backfill' = 'daily_cron',
): Promise<RankingSnapshotResult> {
  const dateOnly = toDateOnlyUtc(now);

  // 활성 후보 + score 조인 — workspace 격리.
  // 타입: include score → score?: OpportunityScore. null 가능 (1:1 옵셔널).
  const candidates = (await prisma.sourcingCandidate.findMany({
    where: {
      run: { workspaceId },
      status: { in: ACTIVE_CANDIDATE_STATUSES },
    },
    include: { score: true },
    orderBy: [
      { score: { score: 'desc' } },
      { createdAt: 'asc' }, // tiebreaker — 오래된 후보가 우선
    ],
  })) as Array<{
    id: string;
    status: CandidateStatus;
    createdAt: Date;
    score: OpportunityScore | null;
  }>;

  let snapshotted = 0;
  let skipped = 0;
  let errors = 0;

  // 순위 부여 — score 없는 후보는 skip (스냅샷 안 함, 자기합리화 회피:
  // "score 없으면 0으로 처리" 차단 — 잘못된 데이터 영속 회피).
  let rank = 0;
  for (const c of candidates) {
    if (!c.score) {
      skipped += 1;
      continue;
    }
    rank += 1;
    try {
      // 멱등 — @@unique([candidateId, date]) 활용.
      await prisma.candidateRankingHistory.upsert({
        where: { candidateId_date: { candidateId: c.id, date: dateOnly } },
        create: {
          candidateId: c.id,
          date: dateOnly,
          rank,
          score: c.score.score,
          status: c.status,
          source,
        },
        update: {
          rank,
          score: c.score.score,
          status: c.status,
          source,
        },
      });
      snapshotted += 1;
    } catch (err) {
      errors += 1;
      // 부분 실패는 다음 회차 재시도 — 한 후보 실패가 전체 차단 안 함.
      // 로깅은 cron 등록 단계 (별 PR) 에서 winston/pino 통합.
      // eslint-disable-next-line no-console -- cron skeleton 단계, 정식 로깅은 후속 PR
      console.error('[ranking-snapshot] candidate failed', { candidateId: c.id, err });
    }
  }

  return {
    workspaceId,
    date: dateOnly.toISOString().slice(0, 10),
    totalCandidates: candidates.length,
    snapshotted,
    skipped,
    errors,
  };
}

/**
 * 전 워크스페이스 일간 순위 스냅샷 — cron 진입점.
 *
 * 호출 패턴:
 *   - 매일 0시 (UTC) cron 트리거
 *   - 전 워크스페이스 순회 → snapshotWorkspaceRanking 호출
 *   - 결과 배열 반환 (운영 모니터링 자료)
 *
 * **자기합리화 회피**:
 *   - "전 워크스페이스 일괄 트랜잭션" 차단 — 워크스페이스별 개별 함수 호출이라 부분 실패 분리.
 *     한 워크스페이스 실패가 다른 워크스페이스 차단 안 함.
 */
export async function runDailyRankingSnapshot(
  now: Date = new Date(),
): Promise<RankingSnapshotResult[]> {
  // 활성 워크스페이스 식별 — workspace 모델의 isActive 필터.
  // (현재 schema 의 Workspace 모델 활성/비활성 필드 미정의 시 전수 순회 — 인사이트 후속 의제).
  const workspaces = await prisma.workspace.findMany({
    select: { id: true },
  });

  const results: RankingSnapshotResult[] = [];
  for (const ws of workspaces) {
    try {
      const result = await snapshotWorkspaceRanking(ws.id, now);
      results.push(result);
    } catch (err) {
      // 워크스페이스 단위 실패 격리 — 다음 워크스페이스로 진행.
      // eslint-disable-next-line no-console -- cron skeleton 단계
      console.error('[ranking-snapshot] workspace failed', { workspaceId: ws.id, err });
      results.push({
        workspaceId: ws.id,
        date: toDateOnlyUtc(now).toISOString().slice(0, 10),
        totalCandidates: 0,
        snapshotted: 0,
        skipped: 0,
        errors: 1,
      });
    }
  }
  return results;
}
