/**
 * node-cron 어댑터 단위 테스트 (R24-2 송민호, 2026-05-24).
 *
 * **회귀 가드 8축**:
 *   (1) node-cron mock — schedule() 호출 → cron.schedule 정확한 인자 (spec/fn/options) 전달
 *   (2) task 정상 종료 → SliSnapshot.create(status='OK') 영속
 *   (3) task throw → SliSnapshot.create(status='FAILED', errorMessage) 영속 + cron 진행
 *   (4) registerAllSchedulers + createNodeCronAdapter — 4 cron 등록 검증
 *   (5) deregister() — node-cron task.stop() 호출 + 멱등성 (중복 호출 안전)
 *   (6) Graceful shutdown — SIGINT/SIGTERM 핸들러 등록 + 4 cron stop
 *   (7) extractErrorMessage — Error/non-Error/long string truncate 처리
 *   (8) SliSnapshot 영속 실패 → cron 자체는 정상 진행 (격리)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// ─── 의존성 mock ───────────────────────────────────────────────────────────
// vi.hoisted() — vitest hoisting 정책상 vi.mock factory 안에서 외부 변수 참조 시 사용.
const { mockScheduledTask, mockCronSchedule, mockSliSnapshotCreate } = vi.hoisted(() => ({
  mockScheduledTask: { stop: vi.fn(), start: vi.fn(), now: vi.fn(), on: vi.fn(), emit: vi.fn() },
  mockCronSchedule: vi.fn(),
  mockSliSnapshotCreate: vi.fn(),
}));

// node-cron mock — cron.schedule 호출 가로채기.
vi.mock('node-cron', () => ({
  default: { schedule: mockCronSchedule },
  schedule: mockCronSchedule,
}));

// prisma mock — sliSnapshot.create 호출 가로채기.
vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    sliSnapshot: { create: mockSliSnapshotCreate },
  },
  // node-cron-adapter 는 시스템 경로라 prismaSystem 을 import (RLS 통합 2026-05-31) — 동일 mock 제공.
  prismaSystem: {
    sliSnapshot: { create: mockSliSnapshotCreate },
  },
}));

// scheduler/index.ts 내부 cron job 함수 mock (registerAllSchedulers 가 import 함).
vi.mock('../../lib/candidate-ranking-scheduler.js', () => ({
  runDailyRankingSnapshot: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../lib/sourcing-request-deadline-scheduler.js', () => ({
  runDeadlineCheck: vi.fn().mockResolvedValue({ nearCount: 0, expiredCount: 0 }),
}));
vi.mock('../../lib/sync/petshop-metrics-puller.js', () => ({
  runMetricsPull: vi.fn().mockResolvedValue([]),
}));

import {
  createNodeCronAdapter,
  registerGracefulShutdown,
} from '../../lib/scheduler/node-cron-adapter.js';
import { registerAllSchedulers } from '../../lib/scheduler/index.js';

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  // 매 테스트마다 mockCronSchedule 의 기본 반환값을 재설정 (clearAllMocks 가 implementation 도 초기화).
  mockCronSchedule.mockReturnValue(mockScheduledTask);
  mockSliSnapshotCreate.mockResolvedValue({ id: 'uuid-mock' });
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('(1) createNodeCronAdapter — node-cron.schedule 인자 전달', () => {
  it('schedule 호출 → cron.schedule(spec, fn, options) 정확한 인자 전달', () => {
    const adapter = createNodeCronAdapter();
    const task = vi.fn().mockResolvedValue(undefined);

    adapter.schedule('0 * * * *', 'test-job', task);

    expect(mockCronSchedule).toHaveBeenCalledTimes(1);
    expect(mockCronSchedule.mock.calls[0]?.[0]).toBe('0 * * * *');
    expect(typeof mockCronSchedule.mock.calls[0]?.[1]).toBe('function');
    // options: timezone=UTC, scheduled=true, runOnInit=false
    const opts = mockCronSchedule.mock.calls[0]?.[2];
    expect(opts).toMatchObject({ timezone: 'UTC', scheduled: true, runOnInit: false });
  });
});

describe('(2) task 정상 종료 — SliSnapshot.create(status=OK)', () => {
  it('cron tick 시 task 호출 + SliSnapshot 영속 (OK)', async () => {
    const adapter = createNodeCronAdapter();
    const task = vi.fn().mockResolvedValue(undefined);

    adapter.schedule('0 * * * *', 'test-ok', task);

    // node-cron 에 전달된 wrapper 함수 직접 호출 → task() 발화 + SliSnapshot.create.
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;
    await wrapper();

    expect(task).toHaveBeenCalledTimes(1);
    expect(mockSliSnapshotCreate).toHaveBeenCalledTimes(1);
    const args = mockSliSnapshotCreate.mock.calls[0]?.[0];
    expect(args).toMatchObject({
      data: expect.objectContaining({
        jobName: 'test-ok',
        status: 'OK',
        errorMessage: null,
      }),
    });
    // durationMs 가 number 이고 0 이상
    expect(typeof args?.data?.durationMs).toBe('number');
    expect(args?.data?.durationMs).toBeGreaterThanOrEqual(0);
    // startedAt 이 Date
    expect(args?.data?.startedAt).toBeInstanceOf(Date);
  });
});

describe('(3) task throw — SliSnapshot.create(status=FAILED, errorMessage)', () => {
  it('task 가 throw → status=FAILED + errorMessage 영속 + cron 진행 (re-throw 안 함)', async () => {
    const adapter = createNodeCronAdapter();
    const task = vi.fn().mockRejectedValue(new Error('boom — 의도적 throw'));

    adapter.schedule('0 * * * *', 'test-fail', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;

    // wrapper 자체는 throw 하지 않아야 함 (cron 진행 보장)
    await expect(wrapper()).resolves.toBeUndefined();

    expect(mockSliSnapshotCreate).toHaveBeenCalledTimes(1);
    const args = mockSliSnapshotCreate.mock.calls[0]?.[0];
    expect(args?.data?.status).toBe('FAILED');
    expect(args?.data?.errorMessage).toBe('boom — 의도적 throw');
  });

  it('Error 가 아닌 throw (string) — String() 변환 후 영속', async () => {
    const adapter = createNodeCronAdapter();
    // 임의 string throw — 어댑터의 extractErrorMessage 가 String() 변환.
    const task = vi.fn().mockRejectedValue('non-Error throw payload');

    adapter.schedule('0 * * * *', 'test-string-throw', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;
    await wrapper();

    expect(mockSliSnapshotCreate).toHaveBeenCalledTimes(1);
    const args = mockSliSnapshotCreate.mock.calls[0]?.[0];
    expect(args?.data?.status).toBe('FAILED');
    expect(args?.data?.errorMessage).toBe('non-Error throw payload');
  });

  it('긴 error 메시지 — 2000자 truncate (SliSnapshot.errorMessage VarChar(2000) 정합)', async () => {
    const adapter = createNodeCronAdapter();
    const longMessage = 'x'.repeat(3000);
    const task = vi.fn().mockRejectedValue(new Error(longMessage));

    adapter.schedule('0 * * * *', 'test-long-err', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;
    await wrapper();

    const args = mockSliSnapshotCreate.mock.calls[0]?.[0];
    expect(args?.data?.errorMessage.length).toBe(2000);
  });
});

describe('(4) registerAllSchedulers + createNodeCronAdapter — 4 cron 등록 검증', () => {
  it('SCHEDULER_ENABLED=true + node-cron 어댑터 → cron.schedule 4회 호출', () => {
    process.env.SCHEDULER_ENABLED = 'true';
    const adapter = createNodeCronAdapter();

    const handles = registerAllSchedulers({ adapter });

    expect(handles).toHaveLength(4);
    expect(mockCronSchedule).toHaveBeenCalledTimes(4);

    // 4 cron 등록 spec/name 검증 (R23-2 SSoT 정합)
    const calls = mockCronSchedule.mock.calls;
    expect(calls[0]?.[0]).toBe('0 * * * *'); // price-sync-hourly
    expect(calls[1]?.[0]).toBe('0 0 * * *'); // candidate-ranking-daily
    expect(calls[2]?.[0]).toBe('0 0 * * *'); // sourcing-request-deadline
    expect(calls[3]?.[0]).toBe('5 * * * *'); // petshop-metrics-pull-hourly

    expect(handles.map((h) => h.name)).toEqual([
      'price-sync-hourly',
      'candidate-ranking-daily',
      'sourcing-request-deadline',
      'petshop-metrics-pull-hourly',
    ]);
  });
});

describe('(5) deregister — task.stop() 호출 + 멱등성', () => {
  it('deregister() → cron task.stop() 1회 호출, 중복 호출 시 추가 호출 없음', () => {
    const adapter = createNodeCronAdapter();
    const handle = adapter.schedule('* * * * *', 'test-deregister', vi.fn().mockResolvedValue(undefined));

    expect(mockScheduledTask.stop).not.toHaveBeenCalled();

    handle.deregister();
    expect(mockScheduledTask.stop).toHaveBeenCalledTimes(1);

    // 멱등성: 두 번째 호출은 no-op (회귀 안전).
    handle.deregister();
    expect(mockScheduledTask.stop).toHaveBeenCalledTimes(1);
  });
});

describe('(6) registerGracefulShutdown — SIGINT/SIGTERM 핸들러', () => {
  it('SIGINT/SIGTERM 핸들러 등록 + 4 cron stop 호출 가능', () => {
    const handle1 = { name: 'job-a', deregister: vi.fn() };
    const handle2 = { name: 'job-b', deregister: vi.fn() };
    const handle3 = { name: 'job-c', deregister: vi.fn() };
    const handle4 = { name: 'job-d', deregister: vi.fn() };

    const cleanup = registerGracefulShutdown([handle1, handle2, handle3, handle4]);

    // SIGINT 발화 시뮬레이션 — Node 의 process.emit('SIGINT') 호출.
    process.emit('SIGINT');

    expect(handle1.deregister).toHaveBeenCalledTimes(1);
    expect(handle2.deregister).toHaveBeenCalledTimes(1);
    expect(handle3.deregister).toHaveBeenCalledTimes(1);
    expect(handle4.deregister).toHaveBeenCalledTimes(1);

    // 핸들러 정리 (테스트 격리)
    cleanup();
  });

  it('일부 deregister 실패 시에도 나머지 cron stop 진행 (격리)', () => {
    const handle1 = {
      name: 'fail-job',
      deregister: vi.fn().mockImplementation(() => {
        throw new Error('stop failed');
      }),
    };
    const handle2 = { name: 'ok-job', deregister: vi.fn() };

    const cleanup = registerGracefulShutdown([handle1, handle2]);
    process.emit('SIGTERM');

    expect(handle1.deregister).toHaveBeenCalledTimes(1);
    // handle1 throw 에도 handle2 는 진행되어야 함
    expect(handle2.deregister).toHaveBeenCalledTimes(1);

    cleanup();
  });
});

describe('(7) extractErrorMessage — 다양한 throw 형태', () => {
  it('Error 인스턴스 — message 추출', async () => {
    const adapter = createNodeCronAdapter();
    const task = vi.fn().mockRejectedValue(new Error('typed error'));
    adapter.schedule('* * * * *', 'extract-1', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;
    await wrapper();
    expect(mockSliSnapshotCreate.mock.calls[0]?.[0]?.data?.errorMessage).toBe('typed error');
  });

  it('null throw — String(null) = "null"', async () => {
    const adapter = createNodeCronAdapter();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const task = vi.fn().mockRejectedValue(null as any);
    adapter.schedule('* * * * *', 'extract-null', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;
    await wrapper();
    expect(mockSliSnapshotCreate.mock.calls[0]?.[0]?.data?.errorMessage).toBe('null');
  });
});

describe('(8) SliSnapshot 영속 실패 — cron 자체는 정상 진행', () => {
  it('prisma.sliSnapshot.create throw → wrapper resolve (cron 다음 회차 가능)', async () => {
    mockSliSnapshotCreate.mockRejectedValueOnce(new Error('DB temporarily unavailable'));
    const adapter = createNodeCronAdapter();
    const task = vi.fn().mockResolvedValue(undefined);

    adapter.schedule('* * * * *', 'persist-fail', task);
    const wrapper = mockCronSchedule.mock.calls[0]?.[1] as () => Promise<void>;

    // wrapper 자체는 resolve (cron 격리)
    await expect(wrapper()).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    expect(mockSliSnapshotCreate).toHaveBeenCalledTimes(1);
  });
});
