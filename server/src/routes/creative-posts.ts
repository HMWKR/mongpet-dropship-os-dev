/**
 * Creative Posts + Metrics (PRD §15.3) — 발행 + 성과 (Module B / Performance Loop 입력).
 *
 * posts: schedule/publish/export (MVP 수동 Export — 18 lock #6) + status
 * metrics: overview(집계) / import(수동 성과 입력) — petshop Connector pull(sync)은 Turn 6 Performance
 *
 * 발행은 APPROVED 자산만 (QA/approval 게이트 통과).
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const idParam = z.object({ id: z.string().uuid() });

const scheduleSchema = z.object({
  assetId: z.string().uuid(),
  channelId: z.string().uuid().optional(),
  scheduledAt: z.coerce.date().optional(),
  utm: z.record(z.unknown()).default({}),
});
const importMetricSchema = z.object({
  postId: z.string().uuid(),
  metrics: z.array(z.object({ metricType: z.string().min(1), value: z.number(), source: z.string().default('manual') })).min(1),
});
const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export async function creativePostsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST /posts/schedule — 발행 예약 (APPROVED 자산만)
  fastify.post('/posts/schedule', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = scheduleSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'schedule 형식 오류'));
    // SEC-01 — asset 이 호출자 workspace 소속(brief.workspaceId)인지 검증
    const asset = await prisma.creativeAsset.findFirst({
      where: { id: b.data.assetId, brief: { workspaceId: request.authUser!.workspaceId } },
    });
    if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));
    if (asset.status !== 'APPROVED') {
      return reply.status(409).send(fail('NOT_APPROVED', '승인된(APPROVED) 콘텐츠만 발행할 수 있습니다'));
    }
    const post = await prisma.creativePost.create({
      data: {
        assetId: b.data.assetId,
        channelId: b.data.channelId,
        status: b.data.scheduledAt ? 'SCHEDULED' : 'DRAFT',
        utm: b.data.utm as Prisma.InputJsonValue,
        scheduledAt: b.data.scheduledAt,
      },
    });
    // 자산 상태 SCHEDULED 반영
    await prisma.creativeAsset.update({ where: { id: asset.id }, data: { status: 'SCHEDULED' } });
    return sendCreated(reply, post);
  });

  // POST /posts/:id/publish — MVP 수동/mock 발행 (실제 SNS API는 환경·약관 의제)
  fastify.post('/posts/:id/publish', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const body = z.object({ externalUrl: z.string().url().optional() }).safeParse(request.body ?? {});
    if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
    // SEC-01 — post 가 호출자 workspace 소속(asset.brief.workspaceId)인지 검증
    const post = await prisma.creativePost.findFirst({
      where: { id: p.data.id, asset: { brief: { workspaceId: request.authUser!.workspaceId } } },
    });
    if (!post) return reply.status(404).send(fail('NOT_FOUND', 'post 없음'));
    const updated = await prisma.creativePost.update({
      where: { id: p.data.id },
      data: { status: 'PUBLISHED', publishedAt: new Date(), externalUrl: body.data.externalUrl },
    });
    await prisma.creativeAsset.update({ where: { id: post.assetId }, data: { status: 'PUBLISHED' } });
    return sendSuccess(reply, updated);
  });

  // POST /posts/:id/export — 수동 내보내기 (18 lock #6 MVP)
  fastify.post('/posts/:id/export', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — post 가 호출자 workspace 소속인지 검증
    const post = await prisma.creativePost.findFirst({
      where: { id: p.data.id, asset: { brief: { workspaceId: request.authUser!.workspaceId } } },
    });
    if (!post) return reply.status(404).send(fail('NOT_FOUND', 'post 없음'));
    const updated = await prisma.creativePost.update({ where: { id: p.data.id }, data: { status: 'EXPORTED' } });
    return sendSuccess(reply, updated);
  });

  // GET /posts/:id/status
  fastify.get('/posts/:id/status', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — post 가 호출자 workspace 소속인지 검증
    const post = await prisma.creativePost.findFirst({
      where: { id: p.data.id, asset: { brief: { workspaceId: request.authUser!.workspaceId } } },
      include: { metrics: true },
    });
    if (!post) return reply.status(404).send(fail('NOT_FOUND', 'post 없음'));
    return sendSuccess(reply, { id: post.id, status: post.status, publishedAt: post.publishedAt, metricCount: post.metrics.length });
  });

  // GET /metrics/overview — CreativeMetric 집계 (metricType별 합/건수)
  fastify.get('/metrics/overview', async (request, reply) => {
    // SEC-01 — 호출자 workspace 의 post 에 속한 metric 만 집계 (post.asset.brief.workspaceId)
    const grouped = await prisma.creativeMetric.groupBy({
      by: ['metricType'],
      where: { post: { asset: { brief: { workspaceId: request.authUser!.workspaceId } } } },
      _sum: { value: true },
      _count: { _all: true },
    });
    const overview = grouped.map((g) => ({
      metricType: g.metricType,
      totalValue: g._sum.value ?? 0,
      count: g._count._all,
    }));
    return sendSuccess(reply, { metrics: overview });
  });

  // POST /metrics/import — 수동 성과 입력
  fastify.post('/metrics/import', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = importMetricSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'metrics 형식 오류'));
    // SEC-01 — post 가 호출자 workspace 소속인지 검증
    const post = await prisma.creativePost.findFirst({
      where: { id: b.data.postId, asset: { brief: { workspaceId: request.authUser!.workspaceId } } },
    });
    if (!post) return reply.status(404).send(fail('NOT_FOUND', 'post 없음'));
    await prisma.creativeMetric.createMany({
      data: b.data.metrics.map((m) => ({ postId: b.data.postId, metricType: m.metricType, value: m.value, source: m.source })),
    });
    return sendCreated(reply, { imported: b.data.metrics.length });
  });

  // GET /posts — 목록
  fastify.get('/posts', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit } = q.data;
    // SEC-01 — 호출자 workspace 의 post 만 (asset.brief.workspaceId)
    const where = { asset: { brief: { workspaceId: request.authUser!.workspaceId } } };
    const [items, total] = await Promise.all([
      prisma.creativePost.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.creativePost.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });
}
