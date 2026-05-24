/**
 * MongPet Connector route (PRD §15.2) — CIG OS → petshop Export.
 *
 * POST /export/mongpet/dry-run    : Candidate → Export Package → petshop dry-run(검증)
 * POST /export/mongpet/create-draft: ExportJob 생성 + petshop create-draft(commit)
 * GET  /export/jobs / :id          : Export 작업 조회
 *
 * "외부 승인 ≠ MongPet 게시" — create-draft 는 petshop ProductDraft 까지만. 게시는 petshop 운영자.
 */
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { createMongPetConnectorFromEnv, ConnectorError } from '../lib/mongpet-connector.js';
import type {
  ExportPackageItem,
  ExportPackageSizeChartRow,
  ProductKindCode,
  SourcingConfidence,
} from '@shared/types/connector-contract.js';

// ─── candidate JSONB 형상 (sourcing.ts createCandidateFromProduct 와 정합) ───
interface CandidateProductJson {
  title: string;
  categoryPath: string[];
  kind: ProductKindCode;
  images?: { mainImageUrl?: string; detailImageUrls?: string[] };
  options?: Array<{ color?: string; size?: string; supplyPrice?: number; stock?: number }>;
  /**
   * R26 Phase A4 — 다채널 발행 변형 (선택적). 운영자가 후보 승인 시 1~3 채널 메타데이터 입력.
   * 미설정/빈 객체 → petshop default 발행 (기존 동작 회귀 0).
   *
   * 타입을 `unknown` 으로 받는 이유 (Phase A4 발견 결함):
   *   shared/types `ChannelVariantPayload` (문자열형) ↔ petshop mock validateChannelVariants (객체형)
   *   불일치 결함 미해소 — 양 SSoT 합의 전까지 route 는 raw JSONB 그대로 전달 (passthrough).
   *   합의 후 ChannelVariants 타입으로 좁힘 (별 PR).
   */
  channelVariants?: unknown;
}
interface CandidatePricingJson {
  supplyPrice: number;
  shippingFee: number;
  recommendedSalePrice: number;
  targetMarginRate: number;
}
interface CandidateComplianceJson {
  kcNumber?: string | null;
  material?: string;
  manufacturer?: string;
  countryOfOrigin?: string;
}

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

/** options 의 size 들을 사이즈표 rows 로 (펫 의류 — petshop APPAREL/HARNESS 필수). */
function buildSizeChart(options?: CandidateProductJson['options']): ExportPackageItem['sizeChart'] {
  const sizes = Array.from(new Set((options ?? []).map((o) => o.size).filter((s): s is string => Boolean(s))));
  if (sizes.length === 0) return undefined;
  const rows: ExportPackageSizeChartRow[] = sizes.map((label) => ({ label }));
  return { unit: 'cm', rows, sourceConfidence: 0.5 };
}

/** Candidate → petshop Export Package item 변환. 타 workspace candidate 면 null (SEC-01). */
async function buildExportPackage(
  candidateId: string,
  workspaceId: string,
): Promise<ExportPackageItem | null> {
  const candidate = await prisma.sourcingCandidate.findFirst({
    where: { id: candidateId, run: { workspaceId } },
    include: { snapshot: true, score: true, decision: true },
  });
  if (!candidate) return null;

  const product = candidate.product as unknown as CandidateProductJson;
  const pricing = candidate.pricing as unknown as CandidatePricingJson;
  const compliance = candidate.compliance
    ? (candidate.compliance as unknown as CandidateComplianceJson)
    : null;

  return {
    externalDecisionId: candidate.id,
    sourceSnapshotHash: candidate.snapshot.snapshotHash,
    source: {
      platform: candidate.snapshot.platform,
      supplierSkuCode: candidate.snapshot.sourceSkuCode,
      sourceProductId: candidate.snapshot.sourceProductId,
    },
    product: {
      title: product.title,
      categoryPath: product.categoryPath,
      kind: product.kind,
    },
    images: product.images,
    options: product.options,
    pricing: {
      supplyPrice: pricing.supplyPrice,
      shippingFee: pricing.shippingFee,
      recommendedSalePrice: pricing.recommendedSalePrice,
      expectedMarginRate: pricing.targetMarginRate,
    },
    sizeChart: buildSizeChart(product.options),
    compliance: compliance
      ? {
          kcNumber: compliance.kcNumber ?? null,
          material: compliance.material,
          manufacturer: compliance.manufacturer,
          countryOfOrigin: compliance.countryOfOrigin,
        }
      : undefined,
    sourcingDecision: {
      score: candidate.score?.score,
      confidence: (candidate.score?.confidence as SourcingConfidence | undefined) ?? undefined,
      approvedBy: candidate.decision?.userId,
      approvedAt: candidate.decision?.decidedAt.toISOString(),
    },
    // R26 Phase A4 — candidate.product.channelVariants → ExportPackageItem.channelVariants 전달.
    // 운영자가 발행할 채널만 채운 경우(부분 매핑) 그대로 보존. 미설정 → 키 자체 omit (회귀 0).
    // 빈 객체 `{}` 도 그대로 통과 — petshop mock 검증에서 검증 skip (의도된 회귀 정합).
    // 타입은 unknown 으로 passthrough — shared/types ↔ mock 5축 형식 불일치 결함 미해소 (별 PR).
    ...(product.channelVariants !== undefined
      ? { channelVariants: product.channelVariants as ExportPackageItem['channelVariants'] }
      : {}),
  };
}

const exportBodySchema = z.object({ candidateIds: z.array(z.string().uuid()).min(1).max(50) });
const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export async function connectorRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST /export/mongpet/dry-run — petshop 18단계 검증(영속 X)
  fastify.post(
    '/mongpet/dry-run',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const body = exportBodySchema.safeParse(request.body);
      if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'candidateIds 필요'));

      const workspaceId = request.authUser!.workspaceId; // SEC-01 — 타 workspace candidate 제외
      const items: ExportPackageItem[] = [];
      for (const id of body.data.candidateIds) {
        const pkg = await buildExportPackage(id, workspaceId);
        if (pkg) items.push(pkg);
      }
      if (items.length === 0) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      const connector = createMongPetConnectorFromEnv();
      try {
        const result = await connector.dryRun(items);
        return sendSuccess(reply, result);
      } catch (err) {
        if (err instanceof ConnectorError) {
          return reply.status(502).send(fail('CONNECTOR_ERROR', err.message));
        }
        request.log.error({ err }, 'dry-run 실패');
        return reply.status(500).send(fail('INTERNAL', 'dry-run 처리 중 오류'));
      }
    },
  );

  // POST /export/mongpet/create-draft — ExportJob 생성 + petshop ProductDraft 생성(commit)
  fastify.post(
    '/mongpet/create-draft',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const body = exportBodySchema.safeParse(request.body);
      if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'candidateIds 필요'));

      const workspaceId = request.authUser!.workspaceId; // SEC-01 — 타 workspace candidate 제외
      const items: ExportPackageItem[] = [];
      for (const id of body.data.candidateIds) {
        const pkg = await buildExportPackage(id, workspaceId);
        if (pkg) items.push(pkg);
      }
      if (items.length === 0) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // idempotencyKey = 정렬된 candidateIds 해시 (재전송 안전)
      const idempotencyKey = crypto
        .createHash('sha256')
        .update([...body.data.candidateIds].sort().join(','))
        .digest('hex');

      // candidate별 ExportJob 생성 (DRAFT_CREATED 전 CREATED)
      const connector = createMongPetConnectorFromEnv();
      try {
        const result = await connector.createDrafts(items, idempotencyKey);
        // 결과를 candidate별 ExportJob 으로 영속 + candidate status=EXPORTED
        for (const item of result.items) {
          await prisma.exportJob.upsert({
            where: { idempotencyKey: `${idempotencyKey}:${item.externalDecisionId}` },
            create: {
              candidateId: item.externalDecisionId,
              channel: 'MONGPET',
              status: item.status === 'DRAFTED' ? 'DRAFT_CREATED' : 'DRY_RUN_FAILED',
              exportPackage: (items.find((i) => i.externalDecisionId === item.externalDecisionId) ?? {}) as object,
              idempotencyKey: `${idempotencyKey}:${item.externalDecisionId}`,
              mongpetJobId: result.jobId,
              mongpetDraftId: item.productDraftId ?? null,
            },
            update: {
              status: item.status === 'DRAFTED' ? 'DRAFT_CREATED' : 'DRY_RUN_FAILED',
              mongpetDraftId: item.productDraftId ?? null,
            },
          });
          if (item.status === 'DRAFTED') {
            await prisma.sourcingCandidate.update({
              where: { id: item.externalDecisionId },
              data: { status: 'EXPORTED' },
            });
          }
        }
        return sendCreated(reply, result);
      } catch (err) {
        if (err instanceof ConnectorError) {
          return reply.status(502).send(fail('CONNECTOR_ERROR', err.message));
        }
        request.log.error({ err }, 'create-draft 실패');
        return reply.status(500).send(fail('INTERNAL', 'create-draft 처리 중 오류'));
      }
    },
  );

  // GET /export/jobs — Export 작업 목록 (SEC-01 — candidate.run.workspaceId 스코프)
  fastify.get('/jobs', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit } = q.data;
    const where = { candidate: { run: { workspaceId: request.authUser!.workspaceId } } };
    const [items, total] = await Promise.all([
      prisma.exportJob.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.exportJob.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /export/jobs/:id (SEC-01 — 타 workspace job 은 404)
  fastify.get('/jobs/:id', async (request, reply) => {
    const p = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const job = await prisma.exportJob.findFirst({
      where: { id: p.data.id, candidate: { run: { workspaceId: request.authUser!.workspaceId } } },
    });
    if (!job) return reply.status(404).send(fail('NOT_FOUND', 'Export 작업을 찾을 수 없습니다'));
    return sendSuccess(reply, job);
  });
}
