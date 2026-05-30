/**
 * CreativeCostLog 뷰어 (PRD §14 Creative — CreativeCostLog).
 *
 * AI 생성 API 비용 추적 — provider/costUsd/tokens 등을 **시스템(creative.ts /generate 핸들러)**이
 * 비동기 생성 직후 자동 작성한다. 운영자가 수동 입력하는 자산이 아니므로 **POST/PATCH/DELETE 미구현**.
 * 본 라우트는 **읽기 + 집계 전용**:
 *  - GET /          : 목록(workspace 스코프 + provider/since/until/assetRef 필터)
 *  - GET /:id       : 상세
 *  - GET /summary   : provider 별 비용/토큰 합계 + 기간 합계 (운영 비용 대시보드)
 *
 * 보안 정책:
 *  - 전 라우트 authenticate.
 *  - 비용 자산은 운영 민감 지표(원가 노출) — GET 들 **APPROVER 전용** (audit-logs 와 동일 등급).
 *    OPERATOR 가 비용을 보고 가격 결정에 영향 줄 위험이 있어 등급 분리.
 *  - SEC-01 표준.
 *
 * 자동 작성 통합 의제 (별도 후속):
 *  - creative.ts /generate 가 외부 AI 호출 직후 `prisma.creativeCostLog.create({ data: {
 *      workspaceId, assetRef: asset.id, provider, costUsd, tokens } })` 를 호출.
 *  - 본 라우트에는 그 통합을 수행하지 않음(다른 PR 의제). 본 PR 은 뷰어 + 집계만.
 *
 * 18-lock 직접 영향 없음(운영 가시성 자산).
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

// YYYY-MM-DD 만 — audit-logs.ts 와 동일 단순화(클라가 timezone 직접 안 다룸).
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식');

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  provider: z.string().min(1).max(50).optional(),
  assetRef: z.string().min(1).max(200).optional(),
  since: dateOnly.optional(),
  until: dateOnly.optional(),
});

const summaryQuerySchema = z.object({
  since: dateOnly.optional(),
  until: dateOnly.optional(),
});

const idParam = z.object({ id: z.string().uuid() });

function parseDateOnlyUtc(input: string): Date {
  return new Date(`${input}T00:00:00.000Z`);
}
function nextDayUtc(input: string): Date {
  const d = parseDateOnlyUtc(input);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

/**
 * since/until 검증 + Prisma createdAt 필터 생성 (audit-logs.ts 와 동일 시맨틱 — 다음날 자정 미만).
 * 검증 실패 시 reply 즉시 400 반환 (호출자 측에서 return 처리).
 */
function buildCreatedAtFilter(
  since: string | undefined,
  until: string | undefined,
): { ok: true; filter?: { gte?: Date; lt?: Date } } | { ok: false; message: string } {
  if (since === undefined && until === undefined) return { ok: true };
  const filter: { gte?: Date; lt?: Date } = {};
  if (since !== undefined) {
    const d = parseDateOnlyUtc(since);
    if (Number.isNaN(d.getTime())) return { ok: false, message: 'since 가 유효한 날짜가 아닙니다' };
    filter.gte = d;
  }
  if (until !== undefined) {
    const d = nextDayUtc(until);
    if (Number.isNaN(d.getTime())) return { ok: false, message: 'until 이 유효한 날짜가 아닙니다' };
    filter.lt = d;
  }
  if (filter.gte && filter.lt && filter.gte >= filter.lt) {
    return { ok: false, message: 'since 가 until 보다 같거나 늦습니다' };
  }
  return { ok: true, filter };
}

export async function creativeCostLogsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET / — 목록 (APPROVER 전용)
  fastify.get('/', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, provider, assetRef, since, until } = q.data;

    const dateFilter = buildCreatedAtFilter(since, until);
    if (!dateFilter.ok) return reply.status(400).send(fail('VALIDATION_ERROR', dateFilter.message));

    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(provider !== undefined ? { provider } : {}),
      ...(assetRef !== undefined ? { assetRef } : {}),
      ...(dateFilter.filter !== undefined ? { createdAt: dateFilter.filter } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.creativeCostLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.creativeCostLog.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /summary — provider 별 합계 (APPROVER 전용 — 비용 대시보드)
  // 응답: { totalCostUsd, totalTokens, byProvider: [{ provider, costUsd, tokens, count }] }
  fastify.get('/summary', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const q = summaryQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const dateFilter = buildCreatedAtFilter(q.data.since, q.data.until);
    if (!dateFilter.ok) return reply.status(400).send(fail('VALIDATION_ERROR', dateFilter.message));

    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(dateFilter.filter !== undefined ? { createdAt: dateFilter.filter } : {}),
    };

    // groupBy provider — 합계 + 카운트
    const byProvider = await prisma.creativeCostLog.groupBy({
      by: ['provider'],
      where,
      _sum: { costUsd: true, tokens: true },
      _count: { _all: true },
    });

    // 전체 합계 (groupBy 결과 reduce — 별도 aggregate 호출보다 round-trip 1회 절약)
    type GroupRow = {
      provider: string;
      _sum: { costUsd: number | null; tokens: number | null };
      _count: { _all: number };
    };
    const rows = (byProvider as unknown as GroupRow[]) ?? [];
    const totalCostUsd = rows.reduce((acc, r) => acc + (r._sum.costUsd ?? 0), 0);
    const totalTokens = rows.reduce((acc, r) => acc + (r._sum.tokens ?? 0), 0);

    return sendSuccess(reply, {
      totalCostUsd,
      totalTokens,
      byProvider: rows.map((r) => ({
        provider: r.provider,
        costUsd: r._sum.costUsd ?? 0,
        tokens: r._sum.tokens ?? 0,
        count: r._count._all,
      })),
    });
  });

  // GET /:id — 상세 (APPROVER 전용)
  fastify.get('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const log = await prisma.creativeCostLog.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!log) return reply.status(404).send(fail('NOT_FOUND', 'cost-log 없음'));
    return sendSuccess(reply, log);
  });
}
