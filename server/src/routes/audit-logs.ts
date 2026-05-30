/**
 * AuditLog 뷰어 (PRD §14 Shared — AuditLog).
 *
 * 감사 추적은 운영자 의사결정·연동 이벤트의 사후 검증 자산이다. 본 라우트는 **읽기 전용 뷰어**다
 * (생성은 각 도메인 핸들러가 자율적으로 prisma.auditLog.create 호출 — 예: performance.ts PERFORMANCE_SYNC,
 * candidates.ts 결정 액션 등).
 *
 * 보안 정책 — **GET 들 전체 APPROVER 전용**:
 *  - 전 라우트 authenticate (preHandler hook).
 *  - GET 들에 requireRole(APPROVER_ROLES) 적용 — **OPERATOR/VIEWER 차단**.
 *    근거: 감사 로그는 ① 다른 사용자의 행적(actorUserId 별 필터)을 노출 ② PERFORMANCE_SYNC 등
 *    metadata 에 petshop 매출/반품률 등 민감 운영 지표 포함 ③ 운영 의사결정 정정·해명 자료라
 *    Owner/Admin 만 열람해야 한다. brand-guides DELETE(APPROVER 전용) 보다 강한 기준 —
 *    brand-guide 는 운영자가 만들고 수정도 하는 자산이지만, 감사 로그는 운영자가 만든 흔적을
 *    상급자가 검토하는 자산이라 등급 분리가 정합.
 *  - SEC-01: 목록/상세 모두 workspaceId 스코프 (where 또는 findFirst). 타 workspace 자원은 404.
 *  - SEC-03: Prisma 예외는 전역 setErrorHandler 가 일반화.
 *
 * 필터:
 *  - type   : action 정확 일치(VARCHAR 100, 예: PERFORMANCE_SYNC, CANDIDATE_APPROVED 등).
 *  - userId : actorUserId 정확 일치 (특정 사용자의 행적 추적).
 *  - since  : YYYY-MM-DD → createdAt >= since 00:00:00Z.
 *  - until  : YYYY-MM-DD → createdAt <  (until + 1일) 00:00:00Z (포함 의미가 자연스럽도록).
 *
 * orderBy createdAt desc + (workspaceId, createdAt desc) 인덱스로 효율적.
 *
 * 18-lock 직접 영향 없음(읽기 자산). 다만 PRD §18 #10("범용 Sourcing Engine + Connector 구조 유지")의
 * 사후 추적 가능성을 책임지는 핵심 자산이라 RBAC 등급은 보수적으로.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

// 감사 로그 뷰어는 운영 의사결정·민감 지표가 포함되어 OPERATOR/VIEWER 차단.
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

// YYYY-MM-DD 만 허용 (시각 부분 없음) — 클라이언트가 timezone 을 직접 다루지 않도록 단순화.
// since 는 그날 00:00 UTC 부터, until 은 그 다음 날 00:00 UTC 미만(즉 그날까지 포함).
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식');

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  type: z.string().min(1).max(100).optional(),
  userId: z.string().uuid().optional(),
  since: dateOnly.optional(),
  until: dateOnly.optional(),
});
const idParam = z.object({ id: z.string().uuid() });

/** YYYY-MM-DD → UTC 자정 Date. 잘못된 날짜(예: 2026-02-31)는 NaN — 호출자가 검증. */
function parseDateOnlyUtc(input: string): Date {
  return new Date(`${input}T00:00:00.000Z`);
}

/** until 의 "그날까지 포함" 시맨틱 — 다음날 자정 미만. */
function nextDayUtc(input: string): Date {
  const d = parseDateOnlyUtc(input);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

export async function auditLogsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET / — 목록 (APPROVER 전용, workspace 스코프 + 페이지네이션 + type/userId/since/until 필터)
  fastify.get('/', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, type, userId, since, until } = q.data;

    // since/until 의 실제 유효 날짜성 검증 (정규식 통과해도 2026-02-31 같은 경우 NaN).
    // since > until 도 차단 — 비어있는 결과 대신 명시적 400 으로 사용자 실수 fail-fast.
    let createdAtFilter: { gte?: Date; lt?: Date } | undefined;
    if (since !== undefined || until !== undefined) {
      createdAtFilter = {};
      if (since !== undefined) {
        const d = parseDateOnlyUtc(since);
        if (Number.isNaN(d.getTime())) {
          return reply.status(400).send(fail('VALIDATION_ERROR', 'since 가 유효한 날짜가 아닙니다'));
        }
        createdAtFilter.gte = d;
      }
      if (until !== undefined) {
        const d = nextDayUtc(until);
        if (Number.isNaN(d.getTime())) {
          return reply.status(400).send(fail('VALIDATION_ERROR', 'until 이 유효한 날짜가 아닙니다'));
        }
        createdAtFilter.lt = d;
      }
      if (createdAtFilter.gte && createdAtFilter.lt && createdAtFilter.gte >= createdAtFilter.lt) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', 'since 가 until 보다 같거나 늦습니다'));
      }
    }

    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(type !== undefined ? { action: type } : {}),
      ...(userId !== undefined ? { actorUserId: userId } : {}),
      ...(createdAtFilter !== undefined ? { createdAt: createdAtFilter } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 상세 (APPROVER 전용, workspace 스코프, 없으면 404 — 존재 비노출)
  fastify.get('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const log = await prisma.auditLog.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!log) return reply.status(404).send(fail('NOT_FOUND', '감사 로그 없음'));
    return sendSuccess(reply, log);
  });
}
