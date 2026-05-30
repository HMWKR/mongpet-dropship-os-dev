/**
 * UgcUsageConsent CRUD (PRD §14 Creative — UgcUsageConsent).
 *
 * UGC(User-Generated Content) — 고객/반려견 사진의 사용 동의 기록. **18 lock #4(권리 불명확 SKU 광고 금지)**
 * 의 핵심 검증 자산. consent JSONB 에 출처/범위/만료 정보 보관, assetRef 는 광고 자산 식별자(VARCHAR),
 * grantedAt(동의 시점) + expiresAt(동의 만료) 로 광고 게시 시점에 유효성 검증.
 *
 * 보안/RBAC 정책:
 *  - 전 라우트 authenticate.
 *  - 쓰기(POST/PATCH): requireRole(OPERATOR_ROLES) — 운영자가 동의서 접수/업데이트.
 *  - DELETE: APPROVER_ROLES — 동의 기록은 법적 증빙(우리가 권리를 가졌다는 증거)이라
 *    삭제는 강한 등급 + AuditLog 와 함께 신중히. brand-guide DELETE(APPROVER) 와 동일 등급.
 *  - SEC-01/02/03 표준.
 *
 * 18-lock #4 연관 흐름:
 *  1) 외부 도매 또는 UGC 출처 → /api/ugc-usage-consents POST 로 동의 등록(assetRef + consent + expiresAt).
 *  2) SkuAdEligibility Gate 가 광고 게시 직전 expiresAt 미만/null=무기한 검증 + consent 범위 매칭.
 *  3) AI 표시(lock #5) 와는 별개 — UGC 는 실제 인간/동물 사진 권리, AI 표시는 생성 이미지의 합성 고지.
 *
 * 만료 검증 헬퍼 (`isConsentValid`) — 광고 게이트가 import 해서 활용. 본 라우트 자체는 기록 자산.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

const isoDateTime = z.string().datetime({ offset: true });

const createSchema = z.object({
  consent: z.record(z.unknown()).default({}),
  assetRef: z.string().min(1).max(200).nullable().optional(),
  grantedAt: isoDateTime.optional(), // 기본은 prisma default(now())
  expiresAt: isoDateTime.nullable().optional(),
});
const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  assetRef: z.string().min(1).max(200).optional(),
  // 광고 게이트 친화 필터 — onlyValid=true 면 expiresAt > 지금 OR expiresAt IS NULL.
  onlyValid: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
const idParam = z.object({ id: z.string().uuid() });

export async function ugcUsageConsentsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (OPERATOR_ROLES)
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'ugc-consent 형식 오류'));
    const created = await prisma.ugcUsageConsent.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02
        consent: b.data.consent as Prisma.InputJsonValue,
        ...(b.data.assetRef !== undefined ? { assetRef: b.data.assetRef } : {}),
        ...(b.data.grantedAt !== undefined ? { grantedAt: new Date(b.data.grantedAt) } : {}),
        ...(b.data.expiresAt !== undefined
          ? { expiresAt: b.data.expiresAt === null ? null : new Date(b.data.expiresAt) }
          : {}),
      },
    });
    return sendCreated(reply, created);
  });

  // GET / — 목록 (workspace 스코프 + assetRef 정확일치 + onlyValid 필터)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, assetRef, onlyValid } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(assetRef !== undefined ? { assetRef } : {}),
      // onlyValid=true → 만료시각이 지금보다 미래이거나 NULL(무기한)
      ...(onlyValid === true
        ? { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
        : {}),
      // onlyValid=false → 만료된 것만(expiresAt <= 지금)
      ...(onlyValid === false ? { expiresAt: { lte: new Date() } } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.ugcUsageConsent.findMany({
        where,
        orderBy: { grantedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.ugcUsageConsent.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 상세
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const consent = await prisma.ugcUsageConsent.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!consent) return reply.status(404).send(fail('NOT_FOUND', 'ugc-consent 없음'));
    return sendSuccess(reply, consent);
  });

  // PATCH /:id — 수정 (OPERATOR)
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'ugc-consent 형식 오류'));
    const owned = await prisma.ugcUsageConsent.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'ugc-consent 없음'));
    const updated = await prisma.ugcUsageConsent.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.consent !== undefined ? { consent: b.data.consent as Prisma.InputJsonValue } : {}),
        ...(b.data.assetRef !== undefined ? { assetRef: b.data.assetRef } : {}),
        ...(b.data.grantedAt !== undefined ? { grantedAt: new Date(b.data.grantedAt) } : {}),
        ...(b.data.expiresAt !== undefined
          ? { expiresAt: b.data.expiresAt === null ? null : new Date(b.data.expiresAt) }
          : {}),
      },
    });
    return sendSuccess(reply, updated);
  });

  // DELETE /:id — 삭제 (APPROVER — 법적 증빙 자산)
  fastify.delete('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const owned = await prisma.ugcUsageConsent.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'ugc-consent 없음'));
    await prisma.ugcUsageConsent.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });
}
