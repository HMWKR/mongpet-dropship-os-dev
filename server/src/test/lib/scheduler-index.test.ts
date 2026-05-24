/**
 * ETL 통합 스케줄러 SSoT — 단위 테스트 (R23-2 한지민, 2026-05-24).
 *
 * 회귀 가드 5축:
 *   (1) SCHEDULER_ENABLED 미설정 → registerAllSchedulers 빈 배열 반환 (회귀 가드)
 *   (2) SCHEDULER_ENABLED=true + noop 어댑터 → 4개 cron 핸들 반환
 *   (3) CRON_JOB_REGISTRY — 4 job 메타데이터 SSoT (이름/spec/카테고리)
 *   (4) 어댑터 schedule 호출 — 4 cron 각각 정확한 spec/name 전달
 *   (5) getRegisteredJobs — SCHEDULER_ENABLED 무관, 항상 4건 반환 (운영 모니터링)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// candidate-ranking + deadline + metrics-pull 함수 mock — 실 호출 회피.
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
  registerAllSchedulers,
  isSchedulerEnabled,
  getRegisteredJobs,
  CRON_JOB_REGISTRY,
  createNoopSchedulerAdapter,
  type SchedulerAdapter,
} from '../../lib/scheduler/index.js';

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('isSchedulerEnabled — ENV 게이트', () => {
  it("(1) SCHEDULER_ENABLED 미설정 → false (회귀 안전 기본)", () => {
    delete process.env.SCHEDULER_ENABLED;
    expect(isSchedulerEnabled()).toBe(false);
  });

  it("(1) SCHEDULER_ENABLED='true' → true (정확히 'true' 만)", () => {
    process.env.SCHEDULER_ENABLED = 'true';
    expect(isSchedulerEnabled()).toBe(true);
  });

  it("(1) SCHEDULER_ENABLED='1'/'yes' → false (오인 회피)", () => {
    process.env.SCHEDULER_ENABLED = '1';
    expect(isSchedulerEnabled()).toBe(false);
    process.env.SCHEDULER_ENABLED = 'yes';
    expect(isSchedulerEnabled()).toBe(false);
    process.env.SCHEDULER_ENABLED = 'TRUE';
    expect(isSchedulerEnabled()).toBe(false);
  });
});

describe('registerAllSchedulers — SCHEDULER_ENABLED 게이트', () => {
  it('(1) SCHEDULER_ENABLED 미설정 → 빈 배열 반환 (cron 등록 0, 회귀 가드)', () => {
    delete process.env.SCHEDULER_ENABLED;
    const handles = registerAllSchedulers();
    expect(handles).toEqual([]);
  });

  it('(2) SCHEDULER_ENABLED=true + noop 어댑터 → 4 cron 핸들 반환', () => {
    process.env.SCHEDULER_ENABLED = 'true';
    const handles = registerAllSchedulers();
    expect(handles).toHaveLength(4);
    expect(handles.map((h) => h.name)).toEqual([
      'price-sync-hourly',
      'candidate-ranking-daily',
      'sourcing-request-deadline',
      'petshop-metrics-pull-hourly',
    ]);
    // deregister 함수 호출 가능 — graceful shutdown 보장
    handles.forEach((h) => expect(typeof h.deregister).toBe('function'));
  });
});

describe('CRON_JOB_REGISTRY — 4 job 메타데이터 SSoT', () => {
  it('(3) 4 job 정의 — name/spec/category 정합', () => {
    expect(CRON_JOB_REGISTRY).toHaveLength(4);
    const byName = Object.fromEntries(CRON_JOB_REGISTRY.map((m) => [m.name, m] as const));

    // price-sync — 매시 0분
    expect(byName['price-sync-hourly']?.spec).toBe('0 * * * *');
    expect(byName['price-sync-hourly']?.category).toBe('price-sync');
    expect(byName['price-sync-hourly']?.idempotent).toBe(true);

    // candidate-ranking — 매일 UTC 00:00
    expect(byName['candidate-ranking-daily']?.spec).toBe('0 0 * * *');
    expect(byName['candidate-ranking-daily']?.category).toBe('ranking');

    // deadline — 매일 UTC 00:00
    expect(byName['sourcing-request-deadline']?.spec).toBe('0 0 * * *');
    expect(byName['sourcing-request-deadline']?.category).toBe('deadline');

    // metrics-pull — 매시 5분 (petshop 집계 지연 흡수)
    expect(byName['petshop-metrics-pull-hourly']?.spec).toBe('5 * * * *');
    expect(byName['petshop-metrics-pull-hourly']?.category).toBe('metrics-pull');
  });

  it('(3) notifyOnFailureEvent — 4 job 모두 NotificationRule.event 매핑 정의', () => {
    for (const meta of CRON_JOB_REGISTRY) {
      expect(meta.notifyOnFailureEvent).toMatch(/_FAILED$/);
      expect(meta.retry.maxAttempts).toBeGreaterThanOrEqual(2);
      expect(meta.retry.backoffMs).toBeGreaterThan(0);
    }
  });
});

describe('SchedulerAdapter 호출 — 4 cron 등록 인자', () => {
  it('(4) 어댑터 schedule 4회 호출 — 정확한 (spec, name) 전달', () => {
    process.env.SCHEDULER_ENABLED = 'true';
    const scheduleMock = vi.fn().mockReturnValue({ deregister: vi.fn() });
    const adapter: SchedulerAdapter = { schedule: scheduleMock };

    registerAllSchedulers({ adapter });
    expect(scheduleMock).toHaveBeenCalledTimes(4);

    const calls = scheduleMock.mock.calls;
    // 등록 순서: price → ranking → deadline → metrics-pull
    expect(calls[0]?.[0]).toBe('0 * * * *');
    expect(calls[0]?.[1]).toBe('price-sync-hourly');
    expect(calls[1]?.[0]).toBe('0 0 * * *');
    expect(calls[1]?.[1]).toBe('candidate-ranking-daily');
    expect(calls[2]?.[0]).toBe('0 0 * * *');
    expect(calls[2]?.[1]).toBe('sourcing-request-deadline');
    expect(calls[3]?.[0]).toBe('5 * * * *');
    expect(calls[3]?.[1]).toBe('petshop-metrics-pull-hourly');
  });

  it('(4) task 함수 — 호출 시 정상 종료 (mock 함수 실 invoke 안전)', async () => {
    process.env.SCHEDULER_ENABLED = 'true';
    const capturedTasks: Array<() => Promise<void>> = [];
    const adapter: SchedulerAdapter = {
      schedule: (_spec, _name, task) => {
        capturedTasks.push(task);
        return { deregister: vi.fn() };
      },
    };

    registerAllSchedulers({ adapter });
    expect(capturedTasks).toHaveLength(4);

    // 각 task 호출 — mock 된 runDailyRankingSnapshot / runDeadlineCheck / runMetricsPull 발화
    for (const task of capturedTasks) {
      await expect(task()).resolves.toBeUndefined();
    }
  });
});

describe('getRegisteredJobs — 운영 모니터링', () => {
  it('(5) SCHEDULER_ENABLED 무관, 항상 4 job 메타데이터 반환', () => {
    delete process.env.SCHEDULER_ENABLED;
    expect(getRegisteredJobs()).toHaveLength(4);

    process.env.SCHEDULER_ENABLED = 'true';
    expect(getRegisteredJobs()).toHaveLength(4);
  });
});

describe('createNoopSchedulerAdapter — 본 PR 단계 기본 어댑터', () => {
  it('(2) noop 어댑터 — schedule 호출 시 task 미실행 (실 cron 0)', () => {
    const adapter = createNoopSchedulerAdapter();
    const task = vi.fn().mockResolvedValue(undefined);
    const handle = adapter.schedule('* * * * *', 'test-job', task);
    // noop — task 호출 안 함
    expect(task).not.toHaveBeenCalled();
    // deregister 함수 존재
    expect(typeof handle.deregister).toBe('function');
    handle.deregister();
  });
});
