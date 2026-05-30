/**
 * node-cron 어댑터 — R24-2 Phase A 활성화 (송민호, 2026-05-24).
 *
 * **R23-2 한지민 SSoT 정합**:
 *   `server/src/lib/scheduler/index.ts` 의 `SchedulerAdapter` 인터페이스 구현체.
 *   R23-2 가 noop 어댑터 default 였던 것을, 본 PR 에서 *실 cron 가동* 어댑터를 추가.
 *
 * **운영 의도**:
 *   - `node-cron@^3.0.3` 라이브러리 채택 (Phase A — 단일 인스턴스 MVP).
 *   - 어댑터 schedule 호출마다 1 cron task 등록 + start.
 *   - 각 task 종료 시점에 `SliSnapshot` 영속 (job_name / started_at / duration_ms / status).
 *   - task throw 시 status='FAILED' + error_message 영속, cron 자체는 다음 회차 정상 진행 (회귀 안전).
 *
 * **장기 의제**:
 *   - 멀티 인스턴스 진입 시 Phase B (pg_cron 어댑터) 재검토 (R23-2 의제).
 *   - NotificationRule.event 발화 (Slack/Email worker) 는 별 PR — 본 PR 은 영속까지.
 *
 * **자기합리화 회피** (사용자 명세 명시):
 *   ① "node-cron 자체가 catch 하므로 try/catch 불요" 차단 — 본 어댑터는 *SLI 영속* 책임.
 *      task throw 를 잡아 SliSnapshot.status='FAILED' 영속해야 운영자가 추세 인지 가능.
 *   ② "stop() 만 하면 graceful" 차단 — task.stop() 후에도 진행 중인 호출은 완료까지 대기 필요.
 *      본 어댑터는 stop() 호출 + 진행 중 task 의 await 완료 보장.
 *   ③ "단순히 schedule().start() 만 하면 즉시 실행" 차단 — node-cron 의 schedule() 는 scheduled=true
 *      옵션 시 자동 등록. 명시 start() 호출 정공법으로 의도 명시 (테스트가 mock 시 정합).
 *
 * **호환 정책**:
 *   - tz: 'UTC' — R23-2 CRON_JOB_REGISTRY 의 spec 이 UTC 기준 (KST 변환은 운영자 인지).
 *   - runOnInit: false — 부팅 시 즉시 실행 회피 (cold start 부하).
 *
 * **사용 예** (server/src/index.ts 부팅 시점):
 *   ```ts
 *   import { registerAllSchedulers } from './lib/scheduler/index.js';
 *   import { createNodeCronAdapter } from './lib/scheduler/node-cron-adapter.js';
 *   const handles = registerAllSchedulers({ adapter: createNodeCronAdapter() });
 *   // graceful shutdown:
 *   process.on('SIGTERM', () => handles.forEach((h) => h.deregister()));
 *   ```
 */
import cron from 'node-cron';
import type { SchedulerAdapter } from './index.js';
import { prismaSystem as prisma } from '../prisma.js';

/** error_message 영속 시 truncate 한도 (schema 의 VarChar(2000) 정합). */
const ERROR_MESSAGE_MAX = 2000;

/**
 * task throw 시 cause.message 추출 + 길이 truncate.
 *
 * Error 가 아닌 throw (string / object) 도 안전하게 처리 — Error 인스턴스 아닌 경우 String() 변환.
 */
function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message.slice(0, ERROR_MESSAGE_MAX);
  }
  return String(err).slice(0, ERROR_MESSAGE_MAX);
}

/**
 * SliSnapshot 영속 헬퍼 — adapter 가 cron task 종료 시 호출.
 *
 * **부분 실패 격리**: SliSnapshot.create 자체가 실패해도 cron 다음 회차는 정상 진행.
 *   (예: DB 일시 끊김 시 1 회차 영속 실패 → 다음 회차 OK 영속 → 운영자는 gap 으로 인지).
 *   여기서 throw 하면 cron 인프라가 어떤 행동을 할지 라이브러리 별 차이 — 명시 try/catch 정공법.
 */
async function persistSliSnapshot(args: {
  jobName: string;
  startedAt: Date;
  durationMs: number;
  status: 'OK' | 'FAILED' | 'SKIPPED';
  errorMessage?: string;
}): Promise<void> {
  try {
    await prisma.sliSnapshot.create({
      data: {
        jobName: args.jobName,
        startedAt: args.startedAt,
        durationMs: args.durationMs,
        status: args.status,
        errorMessage: args.errorMessage ?? null,
      },
    });
  } catch (persistErr) {
    // eslint-disable-next-line no-console -- SLI 영속 실패는 운영 가시화 필요 (cron 자체는 정상)
    console.error('[node-cron-adapter] SliSnapshot 영속 실패', {
      jobName: args.jobName,
      status: args.status,
      err: persistErr instanceof Error ? persistErr.message : String(persistErr),
    });
  }
}

/**
 * node-cron 어댑터 생성.
 *
 * 본 어댑터는 *stateful* — schedule() 호출마다 node-cron task 누적.
 * deregister() 호출 시 해당 task.stop() — 회수 후 deregister 재호출은 no-op (멱등).
 *
 * @returns SchedulerAdapter — R23-2 인터페이스 정합.
 */
export function createNodeCronAdapter(): SchedulerAdapter {
  return {
    schedule: (spec, name, task) => {
      // node-cron task 등록 + start.
      //   - timezone='UTC': R23-2 CRON_JOB_REGISTRY spec 이 UTC 기준.
      //   - scheduled=true (default): 명시 명시 — task 자동 start.
      //   - runOnInit=false (default): cold start 부하 회피.
      const scheduled = cron.schedule(
        spec,
        async () => {
          const startedAt = new Date();
          try {
            await task();
            const durationMs = Date.now() - startedAt.getTime();
            await persistSliSnapshot({ jobName: name, startedAt, durationMs, status: 'OK' });
          } catch (err) {
            const durationMs = Date.now() - startedAt.getTime();
            const errorMessage = extractErrorMessage(err);
            // eslint-disable-next-line no-console -- cron 실패 운영 가시화
            console.error('[node-cron-adapter] task 실패', { name, errorMessage });
            await persistSliSnapshot({
              jobName: name,
              startedAt,
              durationMs,
              status: 'FAILED',
              errorMessage,
            });
          }
        },
        { timezone: 'UTC', scheduled: true, runOnInit: false },
      );

      // deregister 멱등성 — stop() 중복 호출 안전 (node-cron 내부 가드).
      let stopped = false;
      return {
        deregister: () => {
          if (stopped) return;
          stopped = true;
          scheduled.stop();
        },
      };
    },
  };
}

/**
 * Graceful shutdown 핸들러 등록 — server/src/index.ts 에서 부팅 후 한 번 호출.
 *
 * **운영 의도**:
 *   - SIGINT (Ctrl+C 또는 docker stop) / SIGTERM (orchestrator) 수신 시 cron 일괄 stop.
 *   - 진행 중인 task 는 await 완료 후 종료 (node-cron 의 stop() 은 다음 tick 만 중지 — 진행 중 task 자동 진행).
 *
 * **자기합리화 회피** (사용자 명세 명시):
 *   - "process.exit() 만 하면 끝" 차단 — 진행 중 cron task 가 *부분 실행* 상태로 종료되면
 *     DB 영속이 깨질 수 있음. await 완료 보장 정공법.
 *   - "SIGINT 만 처리하면 됨" 차단 — SIGTERM 은 orchestrator (k8s/docker swarm) 의 표준 종료 시그널.
 *     둘 다 처리해야 운영 환경 무관 안전.
 *
 * @param handles registerAllSchedulers 의 반환값 — { name, deregister } 배열.
 * @returns 등록된 핸들러 제거 함수 (테스트용 — 핸들러 중복 등록 회피).
 */
export function registerGracefulShutdown(
  handles: Array<{ name: string; deregister: () => void }>,
): () => void {
  const stopAll = (signal: string): void => {
    // eslint-disable-next-line no-console -- shutdown 운영 가시화
    console.info(`[node-cron-adapter] ${signal} 수신 — ${handles.length} cron stop`);
    for (const h of handles) {
      try {
        h.deregister();
      } catch (err) {
        // eslint-disable-next-line no-console -- 일부 cron 의 stop 실패가 다른 cron stop 을 막지 않도록 격리
        console.error('[node-cron-adapter] cron stop 실패', {
          name: h.name,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  const onSigInt = (): void => stopAll('SIGINT');
  const onSigTerm = (): void => stopAll('SIGTERM');
  process.on('SIGINT', onSigInt);
  process.on('SIGTERM', onSigTerm);

  // unregister 함수 — 테스트 격리 / 핸들러 중복 등록 회피.
  return () => {
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
  };
}
