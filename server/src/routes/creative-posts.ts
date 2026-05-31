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
import { checkUgcConsent, isUgcApplicable } from '../lib/guardrail.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const idParam = z.object({ id: z.string().uuid() });

// 발행 게이트 — override(Owner/Admin + 사유) 시에만 Guardrail FAIL 자산 발행 (18 lock #8).
const publishBodySchema = z.object({
  externalUrl: z.string().url().optional(),
  isOverride: z.boolean().default(false),
  overrideReason: z.string().max(1000).optional(),
});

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

  // POST /posts/:id/publish — 발행 게이트 통과 시에만 PUBLISHED (서버 강제, 18 lock #6/#8).
  //   (1) 승인 게이트: APPROVED/SCHEDULED 자산만 (외부 승인 ≠ 게시 불변식).
  //   (2) UGC 동의 재검증: usesUgc 자산은 발행 시점에 동의 유효성 재확인(시간 의존 가드).
  //   (3) Guardrail FAIL 게이트: 저장된 GuardResult FAIL 은 Owner/Admin override(사유+로그)로만 발행.
  fastify.post('/posts/:id/publish', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const body = publishBodySchema.safeParse(request.body ?? {});
    if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
    const { externalUrl, isOverride, overrideReason } = body.data;
    const authUser = request.authUser!;

    // SEC-01 — post 가 호출자 workspace 소속인지 검증 + 게이트용 asset 상태/brief.spec 포함.
    const post = await prisma.creativePost.findFirst({
      where: { id: p.data.id, asset: { brief: { workspaceId: authUser.workspaceId } } },
      select: {
        id: true,
        assetId: true,
        asset: { select: { status: true, brief: { select: { spec: true } } } },
      },
    });
    if (!post) return reply.status(404).send(fail('NOT_FOUND', 'post 없음'));

    // (1) 승인 게이트 — schedule 게이트와 정합. SCHEDULED 는 정상 예약발행 경로라 허용.
    if (post.asset.status !== 'APPROVED' && post.asset.status !== 'SCHEDULED') {
      return reply.status(409).send(fail('NOT_APPROVED', '승인된(APPROVED) 콘텐츠만 발행할 수 있습니다'));
    }

    // (2) UGC 동의 재검증 — usesUgc 자산만 (assetRef = asset.id 규약). 동의는 만료될 수 있어 발행 시점이 결정적.
    if (isUgcApplicable(post.asset.brief.spec)) {
      const consent = await prisma.ugcUsageConsent.findFirst({
        where: { workspaceId: authUser.workspaceId, assetRef: post.assetId },
        orderBy: { grantedAt: 'desc' },
        select: { expiresAt: true },
      });
      const ugc = checkUgcConsent({ hasConsent: !!consent, expiresAt: consent?.expiresAt ?? null });
      if (ugc.status === 'FAIL') {
        return reply
          .status(409)
          .send(fail('UGC_CONSENT_INVALID', ugc.details[0]?.message ?? 'UGC 사용 동의가 유효하지 않습니다'));
      }
    }

    // (3) Guardrail FAIL 게이트 — 저장된 최신 FAIL 은 override 로만 발행.
    const failing = await prisma.guardResult.findFirst({
      where: { targetType: 'creative_asset', targetId: post.assetId, status: 'FAIL' },
      orderBy: { createdAt: 'desc' },
      select: { guardType: true },
    });
    if (failing) {
      if (!isOverride) {
        return reply
          .status(409)
          .send(fail('GUARDRAIL_FAILED', 'Guardrail 검사에 실패한 콘텐츠는 override 로만 발행할 수 있습니다'));
      }
      if (authUser.role !== 'OWNER' && authUser.role !== 'ADMIN') {
        return reply.status(403).send(fail('OVERRIDE_FORBIDDEN', 'override 는 Owner/Admin 만 가능합니다'));
      }
      if (!overrideReason) {
        return reply.status(400).send(fail('OVERRIDE_REASON_REQUIRED', 'override 사유가 필요합니다'));
      }
    }

    // (4) 발행 원자화 — post/asset PUBLISHED + (override 시) OverrideLog + AuditLog.
    const ops: Prisma.PrismaPromise<unknown>[] = [
      prisma.creativePost.update({
        where: { id: p.data.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), externalUrl },
      }),
      prisma.creativeAsset.update({ where: { id: post.assetId }, data: { status: 'PUBLISHED' } }),
    ];
    if (failing && isOverride) {
      ops.push(
        prisma.overrideLog.create({
          data: {
            userId: authUser.userId,
            targetType: 'creative_asset',
            targetId: post.assetId,
            guardType: failing.guardType,
            reason: overrideReason!,
          },
        }),
        prisma.auditLog.create({
          data: {
            workspaceId: authUser.workspaceId,
            actorUserId: authUser.userId,
            action: 'CREATIVE_PUBLISH_OVERRIDE',
            targetType: 'creative_post',
            targetId: post.id,
            metadata: {
              assetId: post.assetId,
              guardType: failing.guardType,
              reason: overrideReason,
            } as Prisma.InputJsonValue,
          },
        }),
      );
    }
    const [updated] = await prisma.$transaction(ops);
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
