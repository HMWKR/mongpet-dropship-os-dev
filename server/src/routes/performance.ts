/**
 * Performance Loop (PRD §16.4 / Flow 3) — petshop 성과 → 소싱/콘텐츠 피드백.
 *
 * POST /performance/sync : petshop Connector metrics pull → 피드백 분석 + AuditLog
 * GET  /performance/overview : CIG OS 콘텐츠 성과(CreativeMetric) + petshop 신호 종합
 *
 * "콘텐츠 성과/판매·반품 → 소싱 점수·광고 가능성 판단으로 환류" (PRD §19).
 * petshop metrics pull 은 ExternalSourcingProject 토큰 의존(환경) — 미발급 시 502.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { createMongPetConnectorFromEnv, ConnectorError } from '../lib/mongpet-connector.js';
import type { MetricsOverview } from '@shared/types/connector-contract.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

/** petshop 성과 → 소싱/콘텐츠 개선 신호 (Learning Loop 핵심). */
function analyzeFeedback(metrics: MetricsOverview): { signals: string[] } {
  const signals: string[] = [];
  if (metrics.returnRate !== null && metrics.returnRate > 0.2) {
    signals.push(`반품률 ${(metrics.returnRate * 100).toFixed(1)}% (>20%) — 소싱 품질/사이즈 재검토 권고`);
  }
  const mismatch = metrics.returnReasonDistribution?.AI_FITTING_MISMATCH;
  if (typeof mismatch === 'number' && mismatch > 0) {
    signals.push(`AI 피팅 불일치 반품 ${mismatch}건 — 사이즈표/피팅 데이터 정확도 개선 (소싱 sizeChart 신뢰도 하향)`);
  }
  if (metrics.fittingCompletionRate !== null && metrics.fittingCompletionRate < 0.5) {
    signals.push(`피팅 완료율 ${(metrics.fittingCompletionRate * 100).toFixed(1)}% (<50%) — 콘텐츠의 피팅 유도 강화`);
  }
  if (metrics.conversionRate !== null && metrics.conversionRate < 0.02) {
    signals.push(`전환율 ${(metrics.conversionRate * 100).toFixed(2)}% (<2%) — 광고 소재/타겟 재검토`);
  }
  if (signals.length === 0) signals.push('주요 임계 위반 없음 — 현 소싱/콘텐츠 전략 유지');
  return { signals };
}

export async function performanceRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST /performance/sync — petshop metrics pull + 피드백 분석
  fastify.post('/sync', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const body = z
      .object({ from: z.string().min(1), to: z.string().min(1) })
      .safeParse(request.body);
    if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'from/to 필요'));

    const connector = createMongPetConnectorFromEnv();
    try {
      const metrics = await connector.getMetricsOverview(body.data.from, body.data.to);
      const feedback = analyzeFeedback(metrics);
      await prisma.auditLog.create({
        data: {
          workspaceId: request.authUser!.workspaceId,
          actorUserId: request.authUser!.userId,
          action: 'PERFORMANCE_SYNC',
          targetType: 'metrics',
          metadata: { metrics, feedback } as unknown as Prisma.InputJsonValue,
        },
      });
      return sendSuccess(reply, { metrics, feedback });
    } catch (err) {
      if (err instanceof ConnectorError) {
        return reply.status(502).send(fail('CONNECTOR_ERROR', `petshop 성과 pull 실패: ${err.message}`));
      }
      request.log.error({ err }, 'performance sync 실패');
      return reply.status(500).send(fail('INTERNAL', '성과 동기화 중 오류'));
    }
  });

  // GET /performance/overview — CIG OS 콘텐츠 성과 종합 (SEC-01 — workspace 스코프)
  fastify.get('/overview', async (request, reply) => {
    const workspaceId = request.authUser!.workspaceId;
    const [contentMetrics, lastSync] = await Promise.all([
      // CreativeMetric 은 post.asset.brief.workspaceId 로 간접 스코프
      prisma.creativeMetric.groupBy({
        by: ['metricType'],
        where: { post: { asset: { brief: { workspaceId } } } },
        _sum: { value: true },
        _count: { _all: true },
      }),
      // AuditLog 는 workspaceId 직접 필드 (sync 시 JWT workspaceId 로 기록)
      prisma.auditLog.findFirst({
        where: { action: 'PERFORMANCE_SYNC', workspaceId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return sendSuccess(reply, {
      contentMetrics: contentMetrics.map((g) => ({
        metricType: g.metricType,
        totalValue: g._sum.value ?? 0,
        count: g._count._all,
      })),
      lastPetshopSync: lastSync
        ? { at: lastSync.createdAt, data: lastSync.metadata }
        : null,
    });
  });
}
