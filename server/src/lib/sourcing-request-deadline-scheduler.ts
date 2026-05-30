/**
 * Sourcing Request Deadline Scheduler — R14 NEW-1 후속 (송민호, 2026-05-24).
 *
 * **목적**: SourcingRequest.deadline 임박(D-1) 또는 초과(D+0) 시점에:
 *   ① 임박 (D-1)  : 운영자에게 NotificationRule.event='REQUEST_DEADLINE_NEAR' 발효.
 *   ② 초과 (D+0)  : status PENDING/QUOTED → EXPIRED 자동 전이 + AuditLog 영속.
 *
 * **본 PR 단계** (skeleton):
 *   - 함수 시그니처 + 단일 실행 (`runDeadlineCheck`) 구현.
 *   - cron 등록은 별도 PR (Node cron / Bull queue / Supabase Edge Function 결정 의제).
 *
 * **장기 의제**:
 *   - price-sync-scheduler 가 도입되면 동일 cron 인프라 공유 (cron 라이브러리 결정 후).
 *   - NotificationRule 실제 발효(이메일/슬랙)는 별도 worker — 본 skeleton 은 AuditLog 영속까지.
 *
 * **자기합리화 회피**: "cron 은 별 PR" 로 미루지 않고 *함수 본체* 는 본 PR 에서 작성.
 *   향후 cron 등록만 추가하면 즉시 작동. 함수 자체는 라이브 검증 가능 (수동 호출).
 *
 * **사용 예** (수동 라이브 검증):
 *   ```ts
 *   import { runDeadlineCheck } from './lib/sourcing-request-deadline-scheduler.js';
 *   const result = await runDeadlineCheck();
 *   console.log(`임박 N=${result.nearCount}, 만료 N=${result.expiredCount}`);
 *   ```
 */
import { Prisma } from '@prisma/client';
import { prismaSystem as prisma } from './prisma.js';

export interface DeadlineCheckResult {
  /** D-1 임박 요청 수 (NEW_QUOTE_RECEIVED 알림 트리거). */
  nearCount: number;
  /** D+0 만료 요청 수 (EXPIRED 자동 전이). */
  expiredCount: number;
}

/**
 * SourcingRequest deadline 점검 — D-1 임박 + D+0 만료 양쪽 처리.
 *
 * 호출 시점 정책:
 *   - cron 등록 시: 매일 09:00 (운영 시작 시각).
 *   - 수동 호출: 운영자 또는 라이브 검증.
 *
 * 트랜잭션 정책:
 *   - 임박/만료 후보를 한 번 fetch 후 각 후보별 update + AuditLog 를 *개별 트랜잭션*.
 *   - 단일 트랜잭션 안에 일괄 처리 시 대량 처리(예: 100건+) 시 트랜잭션 시간 길어짐 → 분리.
 *   - 부분 실패는 다음 회차 cron 에서 재시도(멱등 — 이미 EXPIRED 면 다시 EXPIRED 안 됨).
 */
export async function runDeadlineCheck(): Promise<DeadlineCheckResult> {
  const now = new Date();
  // D-1 임박: 현재 + 24h 안에 deadline 도달 (즉, deadline in [now, now+24h]).
  const oneDayAhead = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // ─── 1) D+0 만료 처리 — deadline 이 과거 시점 + status 가 PENDING/QUOTED ───
  const expiredCandidates = await prisma.sourcingRequest.findMany({
    where: {
      deadline: { lt: now },
      status: { in: ['PENDING', 'QUOTED'] },
    },
    select: { id: true, workspaceId: true, status: true },
  });
  let expiredCount = 0;
  for (const req of expiredCandidates) {
    await prisma.$transaction([
      prisma.sourcingRequest.update({
        where: { id: req.id },
        data: { status: 'EXPIRED' },
      }),
      prisma.auditLog.create({
        data: {
          workspaceId: req.workspaceId,
          actorUserId: null,
          action: 'SOURCING_REQUEST_EXPIRED',
          targetType: 'sourcing_request',
          targetId: req.id,
          metadata: {
            requestId: req.id,
            previousStatus: req.status,
            expiredAt: now.toISOString(),
            // cron 자동 처리 표식.
            source: 'deadline_scheduler',
          } as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);
    expiredCount += 1;
  }

  // ─── 2) D-1 임박 알림 — deadline 이 (now, now+24h] + status PENDING/QUOTED ───
  // 단순 카운트 + AuditLog 영속(실 알림 발효는 별도 worker).
  // 본 PR 은 *알림 후보 식별* + 영속까지. NotificationRule 매핑은 metadata.notificationEvent.
  const nearCandidates = await prisma.sourcingRequest.findMany({
    where: {
      deadline: { gte: now, lte: oneDayAhead },
      status: { in: ['PENDING', 'QUOTED'] },
    },
    select: { id: true, workspaceId: true, deadline: true, status: true },
  });
  let nearCount = 0;
  for (const req of nearCandidates) {
    await prisma.auditLog.create({
      data: {
        workspaceId: req.workspaceId,
        actorUserId: null,
        action: 'SOURCING_REQUEST_DEADLINE_NEAR',
        targetType: 'sourcing_request',
        targetId: req.id,
        metadata: {
          requestId: req.id,
          deadline: req.deadline?.toISOString() ?? null,
          status: req.status,
          notificationEvent: 'REQUEST_DEADLINE_NEAR',
          source: 'deadline_scheduler',
        } as unknown as Prisma.InputJsonValue,
      },
    });
    nearCount += 1;
  }

  return { nearCount, expiredCount };
}
