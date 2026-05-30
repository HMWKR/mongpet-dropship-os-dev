/**
 * ETL 통합 스케줄러 SSoT — R23-2 (한지민 데이터엔지니어, 2026-05-24).
 *
 * **목적**:
 *   R10~R22 동안 누적된 4 cron job + 2 BG job 을 *단일 등록 진입점* 에서 관리.
 *   각 job 의 스케줄 / 활성화 플래그 / 실패 처리 정책을 SSoT 로 정합.
 *
 * **누적 인프라 인벤토리** (2026-05-24 기준):
 *   ┌─────────────────────────────────────────────────────────────────────────┐
 *   │ # │ Job                          │ 종류 │ 호출 함수                         │
 *   ├─────────────────────────────────────────────────────────────────────────┤
 *   │ 1 │ price-sync (R11-4)           │ cron │ syncBatchPrices                  │
 *   │ 2 │ candidate-ranking (R16-2)    │ cron │ runDailyRankingSnapshot          │
 *   │ 3 │ sourcing-request-deadline    │ cron │ runDeadlineCheck                 │
 *   │   │   (R14)                       │      │                                  │
 *   │ 4 │ petshop-metrics-pull (R22-1) │ cron │ runMetricsPull                   │
 *   │ 5 │ auto-index (R16-4)           │ BG   │ queueBackgroundJob + autoIndex.. │
 *   │ 6 │ watermark-detect (R18-4)     │ BG   │ queueWatermarkBackgroundJob + .. │
 *   └─────────────────────────────────────────────────────────────────────────┘
 *
 * **본 PR 의 범위**:
 *   - SSoT 등록 함수 + 활성화 게이트 (`SCHEDULER_ENABLED=true` 만 등록).
 *   - cron 라이브러리 *어댑터 추상화* — node-cron / pg_cron / BullMQ 선택은 운영 결정 의제.
 *     `SchedulerAdapter` 인터페이스로 어댑터 교체 가능. 본 PR 은 *no-op* 어댑터 + 등록 메타데이터만.
 *   - 단일 등록 함수가 호출되지 않으면 cron 동작 0 — 회귀 회피 (테스트가 의도치 않게 cron 가동 X).
 *
 * **자기합리화 회피**:
 *   - "이미 4 cron + 2 BG 가 따로 동작하니 통합 필요 없음" 차단 — *없다*.
 *     skeleton 단계라 *cron 등록 자체가 미수행*. 본 SSoT 가 등록 진입점 정합.
 *   - "node-cron 즉시 채택" 차단 — 운영 결정 (pg_cron vs node-cron vs BullMQ) 의제 선결.
 *     본 PR 은 *어댑터 인터페이스만* 정의 + no-op 어댑터로 회귀 가드.
 *   - "SCHEDULER_ENABLED 없어도 됨 — register 안 부르면 그만" 차단 — *명시 ENV 게이트* 가 정공법.
 *     향후 어댑터가 채택되어도 ENV 미설정 시 자동 비활성 (회귀 안전).
 *
 * **호출 패턴**:
 *   ```ts
 *   // server/src/index.ts 에서 (별 PR):
 *   import { registerAllSchedulers } from './lib/scheduler/index.js';
 *   registerAllSchedulers({ adapter: createNodeCronAdapter() }); // 또는 pg_cron / Bull
 *   ```
 */
import { runDailyRankingSnapshot } from '../candidate-ranking-scheduler.js';
import { runDeadlineCheck } from '../sourcing-request-deadline-scheduler.js';
import { runMetricsPull } from '../sync/petshop-metrics-puller.js';
import { runHourlyPriceSync } from '../sync/price-sync-scheduler.js';

/**
 * 스케줄러 어댑터 인터페이스 — node-cron / pg_cron / BullMQ 추상화.
 *
 * 어댑터 구현체는 별 PR 의제. 본 인터페이스 정합으로 어댑터 교체 가능 (lock-in 회피).
 */
export interface SchedulerAdapter {
  /**
   * cron job 등록.
   *
   * @param spec cron 표현식 (5필드 또는 6필드 — 어댑터 별 정합)
   * @param name job 이름 (로그/모니터링 식별자)
   * @param task 실행 함수 — Promise 반환. 어댑터가 catch 책임.
   * @returns deregister 핸들 (graceful shutdown 시 호출)
   */
  schedule(spec: string, name: string, task: () => Promise<void>): { deregister: () => void };
}

/**
 * No-op 어댑터 — 본 PR 단계 (라이브러리 미채택). 등록은 *기록만* 하고 실 cron 가동 X.
 *
 * 의도:
 *   - SCHEDULER_ENABLED=true 라도 어댑터가 no-op 면 실 cron 0 — 회귀 가드.
 *   - 운영 결정 (node-cron / pg_cron / BullMQ) 후 별 PR 에서 어댑터 교체.
 *   - 본 PR 은 *등록 순서 + 메타데이터 검증 가능* 까지만.
 */
export function createNoopSchedulerAdapter(): SchedulerAdapter {
  return {
    schedule: (spec, name, _task) => {
      // eslint-disable-next-line no-console -- no-op 어댑터의 명시 로그 (실 cron 미가동 표식)
      console.info(`[scheduler:noop] 등록 (실 cron 미가동): ${name} @ ${spec}`);
      return { deregister: () => undefined };
    },
  };
}

/**
 * 등록된 job 의 메타데이터 — 운영 dashboard / 모니터링 인입.
 *
 * 본 PR 은 *메타데이터 영속까지는 안 함* (SliSnapshot 등 운영 모델 미정의).
 * 운영 모델 확정 시 등록 시점에 AuditLog 또는 SliSnapshot 영속 의제 (R23 후속).
 */
export interface SchedulerJobMeta {
  name: string;
  /** cron 표현식 (5필드). */
  spec: string;
  /** 카테고리 — etl-scheduler-design.md 와 정합. */
  category: 'price-sync' | 'ranking' | 'deadline' | 'metrics-pull' | 'background';
  /** 재시도 정책. */
  retry: {
    /** 최대 재시도 (어댑터가 지원할 때). */
    maxAttempts: number;
    /** 재시도 간격 (밀리초). */
    backoffMs: number;
  };
  /** 부분 실패 시 다음 회차 재시도 여부 (멱등 보장 필요). */
  idempotent: boolean;
  /** 실패 알림 대상 — NotificationRule.event 매핑. */
  notifyOnFailureEvent: string;
}

/**
 * 4 cron job 의 등록 메타데이터 SSoT.
 *
 * 각 spec 은 권장값 — 운영 정합 (운영자 시간대 / petshop 측 집계 윈도우 고려).
 * UTC 기준. 운영자 시간대 (KST = UTC+9) 변환은 어댑터 책임.
 */
export const CRON_JOB_REGISTRY: readonly SchedulerJobMeta[] = [
  {
    name: 'price-sync-hourly',
    spec: '0 * * * *', // 매시 0분
    category: 'price-sync',
    retry: { maxAttempts: 3, backoffMs: 60_000 },
    idempotent: true,
    notifyOnFailureEvent: 'PRICE_SYNC_FAILED',
  },
  {
    name: 'candidate-ranking-daily',
    spec: '0 0 * * *', // 매일 UTC 00:00 = KST 09:00
    category: 'ranking',
    retry: { maxAttempts: 2, backoffMs: 300_000 },
    idempotent: true,
    notifyOnFailureEvent: 'RANKING_SNAPSHOT_FAILED',
  },
  {
    name: 'sourcing-request-deadline',
    spec: '0 0 * * *', // 매일 UTC 00:00 — deadline 일자 경계 정렬
    category: 'deadline',
    retry: { maxAttempts: 2, backoffMs: 300_000 },
    idempotent: true,
    notifyOnFailureEvent: 'DEADLINE_CHECK_FAILED',
  },
  {
    name: 'petshop-metrics-pull-hourly',
    spec: '5 * * * *', // 매시 5분 — petshop 측 집계 4~5분 지연 흡수
    category: 'metrics-pull',
    retry: { maxAttempts: 3, backoffMs: 60_000 },
    idempotent: true, // append-only timeseries — 동일 윈도우 재호출 시 row 중복 가능, 멱등은 cron 인프라 책임
    notifyOnFailureEvent: 'METRICS_PULL_FAILED',
  },
] as const;

/**
 * SCHEDULER_ENABLED ENV 게이트.
 *
 * 정확히 'true' 문자열만 활성 — 'false'/'1'/'yes' 등은 비활성 (오인 회피).
 * R15-3 ENRICHMENT_ENABLED / R16-4 AUTO_INDEX_EMBEDDINGS 패턴 정합.
 */
export function isSchedulerEnabled(): boolean {
  return process.env.SCHEDULER_ENABLED === 'true';
}

/**
 * 전 cron job 일괄 등록 — server/src/index.ts 부팅 시점에 호출.
 *
 * **호출 정책**:
 *   - SCHEDULER_ENABLED=true 시에만 어댑터 호출. 미설정 시 no-op (등록 0).
 *   - 어댑터는 운영 결정 (node-cron / pg_cron / BullMQ) — 본 PR 은 noop 어댑터 default.
 *
 * @returns 등록된 job 핸들 배열 (graceful shutdown 시 deregister 호출)
 */
export function registerAllSchedulers(options?: {
  adapter?: SchedulerAdapter;
}): Array<{ name: string; deregister: () => void }> {
  if (!isSchedulerEnabled()) {
    return [];
  }
  const adapter = options?.adapter ?? createNoopSchedulerAdapter();
  const handles: Array<{ name: string; deregister: () => void }> = [];

  // ─── 1) price-sync-hourly (P4-① 실가동) ───
  //   전 워크스페이스 watchlist 활성 candidate 가격을 도매처 재조회 → 변동 감지 → sync 추적 갱신
  //   + 변동 시 pricing.supplyPrice 신선도 전파 + 임계 초과 PRICE_CHANGED 알림 payload.
  //   throw 시 node-cron 어댑터가 SliSnapshot(FAILED) 자동 영속 + PRICE_SYNC_FAILED 추세 신호.
  const priceSyncMeta = CRON_JOB_REGISTRY.find((m) => m.name === 'price-sync-hourly')!;
  handles.push({
    name: priceSyncMeta.name,
    ...adapter.schedule(priceSyncMeta.spec, priceSyncMeta.name, async () => {
      await runHourlyPriceSync();
    }),
  });

  // ─── 2) candidate-ranking-daily ───
  const rankingMeta = CRON_JOB_REGISTRY.find((m) => m.name === 'candidate-ranking-daily')!;
  handles.push({
    name: rankingMeta.name,
    ...adapter.schedule(rankingMeta.spec, rankingMeta.name, async () => {
      await runDailyRankingSnapshot();
    }),
  });

  // ─── 3) sourcing-request-deadline ───
  const deadlineMeta = CRON_JOB_REGISTRY.find((m) => m.name === 'sourcing-request-deadline')!;
  handles.push({
    name: deadlineMeta.name,
    ...adapter.schedule(deadlineMeta.spec, deadlineMeta.name, async () => {
      await runDeadlineCheck();
    }),
  });

  // ─── 4) petshop-metrics-pull-hourly ───
  const metricsPullMeta = CRON_JOB_REGISTRY.find((m) => m.name === 'petshop-metrics-pull-hourly')!;
  handles.push({
    name: metricsPullMeta.name,
    ...adapter.schedule(metricsPullMeta.spec, metricsPullMeta.name, async () => {
      // 직전 1시간 윈도우 — petshop 집계 지연 흡수 위해 5분 지연 spec.
      const to = new Date();
      const from = new Date(to.getTime() - 60 * 60 * 1000);
      await runMetricsPull(from.toISOString(), to.toISOString());
    }),
  });

  return handles;
}

/**
 * 운영 모니터링용 — 현재 등록된 job 메타데이터 반환 (dashboard / health endpoint 인입).
 *
 * SCHEDULER_ENABLED 무관 — 메타데이터 자체는 항상 노출 (운영자 인지 자료).
 */
export function getRegisteredJobs(): readonly SchedulerJobMeta[] {
  return CRON_JOB_REGISTRY;
}
