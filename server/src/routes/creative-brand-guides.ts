/**
 * Brand Guides CRUD (PRD §14 Creative — CreativeBrandGuide).
 *
 * 톤·금칙어·해시태그·브랜드 키워드 등 콘텐츠 생성 시 일관성을 강제하기 위한 정보 자산.
 * CreativeBrief.brandGuideId 가 SetNull 관계로 참조하므로, 삭제 시 brief 는 보존(가이드 link만 끊김).
 *
 * 보안 정책 (creative.ts briefs CRUD 와 동일 패턴):
 *  - 전 라우트 authenticate (preHandler hook).
 *  - 쓰기(POST/PATCH): requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *  - 삭제(DELETE):     requireRole(APPROVER_ROLES) — 정보 자산 일관성(브리프 dangling 참조 영향) 보호.
 *  - SEC-01: 단건 접근은 findFirst 로 workspace 스코프 검증 → 없으면 404 (존재 비노출).
 *  - SEC-02: 생성 시 body.workspaceId 무시 — request.authUser.workspaceId 고정 주입.
 *  - SEC-03: Prisma 예외(P2025/P2002/P2003) 는 전역 setErrorHandler 가 일반화.
 *
 * 18-lock 직접 영향 없음(정보 자산). brand-guide 자체가 게시·광고 게이트는 아님.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

// workspaceId 는 body 에서 받지 않는다 (SEC-02 — JWT authUser.workspaceId 고정).
// guide 는 톤/금지문구/해시태그/색상 등 자유 형식 — 운영 정책 변경에 유연하도록 JSONB(record).
const createSchema = z.object({
  name: z.string().min(1).max(200),
  guide: z.record(z.unknown()).default({}),
  isActive: z.boolean().optional(),
});
const updateSchema = createSchema.partial();

// 쿼리스트링 boolean — `z.coerce.boolean()` 사용 금지 (Boolean(value) 시맨틱이라
// 비어있지 않은 문자열은 모두 truthy → `?isActive=false` 가 true 로 강제됨, Medium 결함 사례).
// enum('true','false') + transform 으로 ① 허용값 self-documenting ② 잘못된 값(yes/1/0 등)은
// 자동 400 VALIDATION_ERROR(silent ignore 금지 정책). 빈 값(`?isActive=`) 도 enum 실패 → 400.
// 향후 다른 라우트에서 boolean 쿼리 추가 시 동일 패턴 재사용(YAGNI — 사용처 ≥2 가 되면 헬퍼 추출).
const booleanQueryParam = z.enum(['true', 'false']).transform((v) => v === 'true');

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  isActive: booleanQueryParam.optional(),
});
const idParam = z.object({ id: z.string().uuid() });

export async function brandGuidesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (OPERATOR_ROLES)
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'brand-guide 형식 오류'));
    const created = await prisma.creativeBrandGuide.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02 — JWT 고정 (body 무시)
        name: b.data.name,
        guide: b.data.guide as Prisma.InputJsonValue,
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendCreated(reply, created);
  });

  // GET / — 목록 (workspace 스코프 + 페이지네이션 + isActive 필터)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, isActive } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(isActive !== undefined ? { isActive } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.creativeBrandGuide.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.creativeBrandGuide.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 상세 (workspace 스코프, 없으면 404)
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — 타 workspace 자원은 404 (존재 비노출)
    const guide = await prisma.creativeBrandGuide.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!guide) return reply.status(404).send(fail('NOT_FOUND', 'brand-guide 없음'));
    return sendSuccess(reply, guide);
  });

  // PATCH /:id — 수정 (OPERATOR_ROLES, 소유검증 선행 → update)
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'brand-guide 형식 오류'));
    // SEC-01 — 타 workspace 자원 수정 차단 (소유 검증 후 update)
    const owned = await prisma.creativeBrandGuide.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'brand-guide 없음'));
    const updated = await prisma.creativeBrandGuide.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.name !== undefined ? { name: b.data.name } : {}),
        ...(b.data.guide !== undefined ? { guide: b.data.guide as Prisma.InputJsonValue } : {}),
        ...(b.data.isActive !== undefined ? { isActive: b.data.isActive } : {}),
      },
    });
    return sendSuccess(reply, updated);
  });

  // DELETE /:id — 삭제 (APPROVER_ROLES — 자산 일관성, briefs.brandGuideId SetNull)
  fastify.delete('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — 타 workspace 자원 삭제 차단 (소유 검증 후 delete)
    const owned = await prisma.creativeBrandGuide.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'brand-guide 없음'));
    await prisma.creativeBrandGuide.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });
}
