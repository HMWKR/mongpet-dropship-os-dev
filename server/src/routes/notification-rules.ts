/**
 * NotificationRule CRUD (PRD §14 Shared — NotificationRule).
 *
 * 운영 알림 규칙 — Export 실패, Watchlist 알림, QA FAIL 등 이벤트 → 채널(이메일/슬랙/webhook) 매핑.
 * 운영자가 자유롭게 추가/수정/비활성화하는 운영 자산이라 CRUD 등급은 OPERATOR.
 * 자산 일관성 영향(다른 모델 참조 없음, FK 0) 으로 DELETE 도 OPERATOR 허용 — brand-guide 와 차이점.
 *
 * 보안 정책 (creative-brand-guides.ts 와 동일 패턴):
 *  - 전 라우트 authenticate (preHandler hook).
 *  - 쓰기(POST/PATCH/DELETE): requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *  - SEC-01: 단건 접근은 findFirst 로 workspace 스코프 검증 → 없으면 404.
 *  - SEC-02: 생성 시 body.workspaceId 무시 — request.authUser.workspaceId 고정.
 *  - SEC-03: Prisma 예외 전역 setErrorHandler 일반화.
 *
 * 18-lock 직접 영향 없음(운영 보조 자산).
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// 쿼리스트링 boolean — `z.coerce.boolean` 금지 정합(brand-guides 인사이트).
const booleanQueryParam = z.enum(['true', 'false']).transform((v) => v === 'true');

const createSchema = z.object({
  event: z.string().min(1).max(100),
  channel: z.string().min(1).max(50),
  config: z.record(z.unknown()).default({}),
  isActive: z.boolean().optional(),
});
const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  event: z.string().min(1).max(100).optional(),
  channel: z.string().min(1).max(50).optional(),
  isActive: booleanQueryParam.optional(),
});
const idParam = z.object({ id: z.string().uuid() });

export async function notificationRulesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (OPERATOR_ROLES)
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'notification-rule 형식 오류'));
    const created = await prisma.notificationRule.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02
        event: b.data.event,
        channel: b.data.channel,
        config: b.data.config as Prisma.InputJsonValue,
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendCreated(reply, created);
  });

  // GET / — 목록 (workspace 스코프 + 필터)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, event, channel, isActive } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(event !== undefined ? { event } : {}),
      ...(channel !== undefined ? { channel } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.notificationRule.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notificationRule.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 상세
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const rule = await prisma.notificationRule.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!rule) return reply.status(404).send(fail('NOT_FOUND', 'notification-rule 없음'));
    return sendSuccess(reply, rule);
  });

  // PATCH /:id — 수정
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'notification-rule 형식 오류'));
    const owned = await prisma.notificationRule.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'notification-rule 없음'));
    const updated = await prisma.notificationRule.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.event !== undefined ? { event: b.data.event } : {}),
        ...(b.data.channel !== undefined ? { channel: b.data.channel } : {}),
        ...(b.data.config !== undefined ? { config: b.data.config as Prisma.InputJsonValue } : {}),
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendSuccess(reply, updated);
  });

  // DELETE /:id — 삭제 (OPERATOR 허용 — 운영 보조 자산, 다른 모델 참조 없음)
  fastify.delete('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const owned = await prisma.notificationRule.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'notification-rule 없음'));
    await prisma.notificationRule.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });
}
