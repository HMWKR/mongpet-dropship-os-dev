/**
 * CreativeExperiment CRUD (PRD §14 Creative — CreativeExperiment).
 *
 * A/B 실험 — 콘텐츠 변형(variants) 비교 후 winnerAssetId 결정. 콘텐츠 의사결정 자산이지만
 * 게시 결정·자격증명 보유가 아니므로 OPERATOR 가 CRUD 수행 가능. winnerAssetId 결정도 OPERATOR
 * (실험 결과 해석은 콘텐츠 운영자 영역).
 *
 * 보안 정책 (brand-guide 와 동일 패턴, DELETE 도 OPERATOR — 다른 모델 FK 0):
 *  - 전 라우트 authenticate.
 *  - 쓰기(POST/PATCH/DELETE): requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *  - SEC-01/02/03 표준.
 *
 * winnerAssetId 가 같은 workspace 의 CreativeAsset 인지는 prisma 의 FK 가 검증하는 게 아니라
 * (schema 에 relation 미정의) 운영자 책임. 향후 cross-workspace 위조 우려 시 핸들러에 별도 검증 추가.
 *
 * 18-lock 직접 영향 없음 (실험 자체는 의사결정 보조).
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// variants 는 자유 형식 배열(변형 정의 + 결과 누적). schema 강제 0 — 도메인 진화 흡수.
const createSchema = z.object({
  name: z.string().min(1).max(200),
  variants: z.array(z.unknown()).default([]),
  winnerAssetId: z.string().uuid().nullable().optional(),
});
const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  // hasWinner=true 면 winnerAssetId IS NOT NULL, false 면 IS NULL. (boolean 쿼리 파라미터 표준 패턴)
  hasWinner: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
const idParam = z.object({ id: z.string().uuid() });

export async function creativeExperimentsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (OPERATOR_ROLES)
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'experiment 형식 오류'));
    const created = await prisma.creativeExperiment.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02
        name: b.data.name,
        variants: b.data.variants as Prisma.InputJsonValue,
        ...(b.data.winnerAssetId !== undefined ? { winnerAssetId: b.data.winnerAssetId } : {}),
      },
    });
    return sendCreated(reply, created);
  });

  // GET / — 목록
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, hasWinner } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(hasWinner === true ? { winnerAssetId: { not: null } } : {}),
      ...(hasWinner === false ? { winnerAssetId: null } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.creativeExperiment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.creativeExperiment.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 상세
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const exp = await prisma.creativeExperiment.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!exp) return reply.status(404).send(fail('NOT_FOUND', 'experiment 없음'));
    return sendSuccess(reply, exp);
  });

  // PATCH /:id — 수정
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'experiment 형식 오류'));
    const owned = await prisma.creativeExperiment.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'experiment 없음'));
    const updated = await prisma.creativeExperiment.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.name !== undefined ? { name: b.data.name } : {}),
        ...(b.data.variants !== undefined ? { variants: b.data.variants as Prisma.InputJsonValue } : {}),
        // winnerAssetId 는 null 명시(우승자 해제)와 undefined(미변경) 구분
        ...(b.data.winnerAssetId !== undefined ? { winnerAssetId: b.data.winnerAssetId } : {}),
      },
    });
    return sendSuccess(reply, updated);
  });

  // DELETE /:id — 삭제 (OPERATOR — FK 없음, 의사결정 자료 보존 필요시 별도 archive)
  fastify.delete('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const owned = await prisma.creativeExperiment.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'experiment 없음'));
    await prisma.creativeExperiment.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });
}
