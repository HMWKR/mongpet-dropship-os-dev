/**
 * ChannelAccount CRUD (PRD §14 Creative — ChannelAccount).
 *
 * Instagram/Threads/Blog/MANUAL_EXPORT 등 발행 채널의 자격증명(API 키, OAuth 토큰) 보유.
 * **민감 자산** — 외부 자격증명 누출 시 ① 광고 게시 위장 ② 계정 탈취 ③ 18 lock #6(MVP 수동 Export) 우회.
 * 따라서 쓰기(POST/PATCH/DELETE) 전부 APPROVER_ROLES(OWNER/ADMIN) 전용 — OPERATOR 차단.
 * 읽기는 OPERATOR/VIEWER 까지 허용하되 응답에서 `credentials` 필드는 마스킹(아래 §masking 참조).
 *
 * 보안 정책:
 *  - 전 라우트 authenticate (preHandler hook).
 *  - 쓰기(POST/PATCH/DELETE): requireRole(APPROVER_ROLES) — OPERATOR/VIEWER 차단.
 *  - SEC-01: 단건 접근 findFirst 로 workspace 스코프 검증, 없으면 404.
 *  - SEC-02: 생성 시 body.workspaceId 무시 — JWT authUser.workspaceId 고정.
 *  - SEC-03: Prisma 예외 전역 setErrorHandler 일반화.
 *  - SEC-credentials: GET 응답에서 credentials 객체는 키 이름만 노출, 값은 '[REDACTED]' 로 대체.
 *    근거: 운영자(OPERATOR)·뷰어(VIEWER)도 어떤 채널이 등록되어 있는지는 봐야 하나 토큰 평문 노출은
 *    조직 내부 lateral movement 차단. APPROVER 도 GET 응답에서는 마스킹된 값만 — 평문은 DB·env 만에서.
 *
 * 18-lock #6 정합: MVP 수동 Export 단계에서 channel 자격증명은 채워두기만 하고 isActive=false 가 기본.
 * Instagram/Threads API 자동 발행 도입 시점에 APPROVER 가 명시적으로 isActive=true 전환.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

const booleanQueryParam = z.enum(['true', 'false']).transform((v) => v === 'true');

// ChannelType prisma enum 그대로 사용. 신규 enum 추가 시 본 zod literal 도 동기화.
const channelTypeSchema = z.enum(['INSTAGRAM', 'THREADS', 'BLOG', 'MANUAL_EXPORT']);

const createSchema = z.object({
  type: channelTypeSchema,
  name: z.string().min(1).max(200),
  credentials: z.record(z.unknown()).default({}),
  isActive: z.boolean().optional(),
});
const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  type: channelTypeSchema.optional(),
  isActive: booleanQueryParam.optional(),
});
const idParam = z.object({ id: z.string().uuid() });

/**
 * GET 응답 마스킹 — credentials JSONB 의 값은 모두 '[REDACTED]', 키만 노출.
 * 평문은 DB 에만(향후 column-level encryption 도입 시 추가 보호).
 * null/undefined/비객체는 그대로 통과(타입 안전성).
 */
function maskCredentials<T extends { credentials?: unknown }>(account: T): T {
  if (account?.credentials && typeof account.credentials === 'object' && !Array.isArray(account.credentials)) {
    const masked: Record<string, string> = {};
    for (const key of Object.keys(account.credentials as Record<string, unknown>)) {
      masked[key] = '[REDACTED]';
    }
    return { ...account, credentials: masked };
  }
  return account;
}

export async function channelAccountsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (APPROVER_ROLES — 외부 자격증명 보유)
  fastify.post('/', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'channel-account 형식 오류'));
    const created = await prisma.channelAccount.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02
        type: b.data.type,
        name: b.data.name,
        credentials: b.data.credentials as Prisma.InputJsonValue,
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendCreated(reply, maskCredentials(created));
  });

  // GET / — 목록 (workspace 스코프 + type/isActive 필터, credentials 마스킹)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, type, isActive } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(type !== undefined ? { type } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.channelAccount.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.channelAccount.count({ where }),
    ]);
    return sendPaginated(reply, items.map(maskCredentials), total, page, limit);
  });

  // GET /:id — 상세 (credentials 마스킹)
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const account = await prisma.channelAccount.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!account) return reply.status(404).send(fail('NOT_FOUND', 'channel-account 없음'));
    return sendSuccess(reply, maskCredentials(account));
  });

  // PATCH /:id — 수정 (APPROVER)
  fastify.patch('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'channel-account 형식 오류'));
    const owned = await prisma.channelAccount.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'channel-account 없음'));
    const updated = await prisma.channelAccount.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.type !== undefined ? { type: b.data.type } : {}),
        ...(b.data.name !== undefined ? { name: b.data.name } : {}),
        ...(b.data.credentials !== undefined ? { credentials: b.data.credentials as Prisma.InputJsonValue } : {}),
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendSuccess(reply, maskCredentials(updated));
  });

  // DELETE /:id — 삭제 (APPROVER)
  // CreativePost.channelId 는 SetNull 관계 — 삭제 시 게시 이력은 보존, 채널 link 만 끊김.
  fastify.delete('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const owned = await prisma.channelAccount.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'channel-account 없음'));
    await prisma.channelAccount.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });
}
