/**
 * Candidate Ranking Scheduler — 단위 테스트 (R16-2 P2-10, 송민호).
 *
 * 회귀 가드 4축:
 *   (1) snapshotWorkspaceRanking — 활성 후보만 스냅샷 (REJECTED/EXPORTED 제외)
 *   (2) rank 부여 — score desc + createdAt asc tiebreaker
 *   (3) 멱등성 — 동일 일자 재실행 시 upsert (update 분기 호출)
 *   (4) runDailyRankingSnapshot — 전 워크스페이스 순회 + 부분 실패 격리
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import {
  snapshotWorkspaceRanking,
  runDailyRankingSnapshot,
} from '../../lib/candidate-ranking-scheduler.js';

beforeEach(() => {
  vi.clearAllMocks();
});

const WS_A = '11111111-1111-1111-1111-111111111111';

describe('snapshotWorkspaceRanking (R16-2 P2-10)', () => {
  it('(1) 활성 후보만 스냅샷 — findMany where.status IN (NEW,REVIEWING,APPROVED,HOLD,WATCHLIST)', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
      { id: 'c2', status: 'APPROVED', createdAt: new Date('2026-05-02'), score: { score: 80 } },
    ]);
    prismaMock.candidateRankingHistory.upsert.mockResolvedValue(undefined);

    const result = await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T05:30:00Z'));

    expect(result.snapshotted).toBe(2);
    expect(result.skipped).toBe(0);
    expect(result.errors).toBe(0);

    // findMany 의 where.status.in 검증
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0]![0] as {
      where: { status: { in: string[] }; run: { workspaceId: string } };
    };
    expect(findManyArg.where.status.in).toEqual([
      'NEW',
      'REVIEWING',
      'APPROVED',
      'HOLD',
      'WATCHLIST',
    ]);
    // workspace 격리 (run.workspaceId)
    expect(findManyArg.where.run.workspaceId).toBe(WS_A);
  });

  it('(2) rank 부여 — score desc + createdAt asc 정렬 + upsert data.rank 순차 증가', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
      { id: 'c2', status: 'NEW', createdAt: new Date('2026-05-02'), score: { score: 80 } },
      { id: 'c3', status: 'NEW', createdAt: new Date('2026-05-03'), score: { score: 70 } },
    ]);
    prismaMock.candidateRankingHistory.upsert.mockResolvedValue(undefined);

    await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T00:00:00Z'));

    const calls = prismaMock.candidateRankingHistory.upsert.mock.calls;
    expect(calls).toHaveLength(3);
    // rank=1 → c1 (score=90 최고)
    expect((calls[0]![0] as { create: { rank: number; candidateId: string } }).create.rank).toBe(1);
    expect((calls[0]![0] as { create: { candidateId: string } }).create.candidateId).toBe('c1');
    // rank=2 → c2 (score=80)
    expect((calls[1]![0] as { create: { rank: number; candidateId: string } }).create.rank).toBe(2);
    expect((calls[1]![0] as { create: { candidateId: string } }).create.candidateId).toBe('c2');
    // rank=3 → c3 (score=70)
    expect((calls[2]![0] as { create: { rank: number } }).create.rank).toBe(3);
  });

  it('(3) score 없는 후보 → skip (snapshotted 카운트 미포함)', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
      { id: 'c2', status: 'NEW', createdAt: new Date('2026-05-02'), score: null },
    ]);
    prismaMock.candidateRankingHistory.upsert.mockResolvedValue(undefined);

    const result = await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T00:00:00Z'));

    expect(result.snapshotted).toBe(1);
    expect(result.skipped).toBe(1);
    expect(prismaMock.candidateRankingHistory.upsert).toHaveBeenCalledTimes(1);
  });

  it('(4) 멱등성 — date 가 UTC 0시 정규화 (cron 이 0:30 / 23:59 어느 시각이든 동일 키)', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
    ]);
    prismaMock.candidateRankingHistory.upsert.mockResolvedValue(undefined);

    // 다른 시각으로 두번 호출 — 동일 date 키여야 함.
    await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T00:30:00Z'));
    await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T23:59:00Z'));

    const calls = prismaMock.candidateRankingHistory.upsert.mock.calls;
    const date1 = (calls[0]![0] as { where: { candidateId_date: { date: Date } } }).where
      .candidateId_date.date;
    const date2 = (calls[1]![0] as { where: { candidateId_date: { date: Date } } }).where
      .candidateId_date.date;
    expect(date1.toISOString()).toBe(date2.toISOString());
    expect(date1.toISOString()).toBe('2026-05-24T00:00:00.000Z');
  });

  it('(5) upsert throw → errors 카운트 +1, 다른 후보 진행 계속', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
      { id: 'c2', status: 'NEW', createdAt: new Date('2026-05-02'), score: { score: 80 } },
    ]);
    // 첫 호출만 throw, 두번째 통과
    prismaMock.candidateRankingHistory.upsert
      .mockRejectedValueOnce(new Error('DB write failed'))
      .mockResolvedValueOnce(undefined);

    // console.error 노이즈 차단
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await snapshotWorkspaceRanking(WS_A, new Date('2026-05-24T00:00:00Z'));

    expect(result.errors).toBe(1);
    expect(result.snapshotted).toBe(1);
    expect(prismaMock.candidateRankingHistory.upsert).toHaveBeenCalledTimes(2);

    errSpy.mockRestore();
  });
});

describe('runDailyRankingSnapshot — 전 워크스페이스 순회', () => {
  it('(6) 전 워크스페이스 순회 + 결과 배열 반환', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([
      { id: WS_A },
      { id: '22222222-2222-2222-2222-222222222222' },
    ]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'c1', status: 'NEW', createdAt: new Date('2026-05-01'), score: { score: 90 } },
    ]);
    prismaMock.candidateRankingHistory.upsert.mockResolvedValue(undefined);

    const results = await runDailyRankingSnapshot(new Date('2026-05-24T00:00:00Z'));

    expect(results).toHaveLength(2);
    expect(results[0]!.workspaceId).toBe(WS_A);
    expect(results[0]!.snapshotted).toBe(1);
    expect(results[1]!.workspaceId).toBe('22222222-2222-2222-2222-222222222222');
    // 워크스페이스 2개 → findMany 2회 호출 (workspace 격리 분리)
    expect(prismaMock.sourcingCandidate.findMany).toHaveBeenCalledTimes(2);
  });

  it('(7) 한 워크스페이스 실패 → 다른 워크스페이스 진행 계속 (격리)', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([
      { id: WS_A },
      { id: '22222222-2222-2222-2222-222222222222' },
    ]);
    // 첫 호출 throw, 두번째 통과
    prismaMock.sourcingCandidate.findMany
      .mockRejectedValueOnce(new Error('first workspace failed'))
      .mockResolvedValueOnce([]);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const results = await runDailyRankingSnapshot(new Date('2026-05-24T00:00:00Z'));

    expect(results).toHaveLength(2);
    expect(results[0]!.errors).toBe(1);
    expect(results[0]!.snapshotted).toBe(0);
    expect(results[1]!.errors).toBe(0); // 두번째 워크스페이스 정상

    errSpy.mockRestore();
  });
});
