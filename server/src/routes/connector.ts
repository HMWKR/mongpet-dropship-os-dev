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
import type { FastifyInstance, FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { createMongPetConnectorFromEnv, ConnectorError } from '../lib/mongpet-connector.js';
import { checkSkuAdEligibility } from '../lib/guardrail.js';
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
  // P4-③ 광고 적격성 게이트 입력 (18 lock #4) — sourcing.ts:755 fail-safe 기본값 'UNKNOWN' 영속.
  //   export 게이트는 'CLEAR' 만 통과(UNKNOWN/UNCLEAR 차단) → 권리 미확인 SKU petshop 유입 차단.
  imageRightsStatus?: 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';
  descriptionRightsStatus?: 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';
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
  /**
   * Stage 4-2 (R30 plan, 2026-05-25) — 사이즈표 영역.
   *   sourcing.ts createCandidateFromProduct 가 SupplierSizeMapping 자동 매핑 + 영속.
   *   Stage 4-4 PATCH /api/candidates/:id/size-chart 가 수동 오버라이드.
   *   buildSizeChart 가 본 영역 우선 사용 (없으면 options.size 라벨 only fallback).
   */
  sizeChart?: {
    unit: string;
    rows: Array<{
      label: string;
      chest?: number;
      neck?: number;
      back?: number;
      weightKgMin?: number;
      weightKgMax?: number;
    }>;
    sourceConfidence?: number;
  };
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
  /** P2 사료/카테고리 가변 고시 항목 (사료 표시기준 등). petshop §15c 게이트 입력. */
  complianceNotice?: Record<string, unknown> | null;
}

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

/**
 * P4-③ export 광고 적격성 차단 결과 — 권리/KC 미확인 candidate 가 dry-run/create-draft 에서 제외된 사유.
 * 운영자가 응답으로 차단 사유를 회수하여 권리 확인/KC 입력 후 재시도 가능.
 */
interface ExportBlocked {
  blockedCandidateId: string;
  blockers: Array<{ code: string; message: string }>;
}
/** buildExportPackage 반환이 차단 결과인지 판별 (null=미발견 / ExportPackageItem=정상 / ExportBlocked=차단). */
function isExportBlocked(r: ExportPackageItem | ExportBlocked | null): r is ExportBlocked {
  return r !== null && 'blockedCandidateId' in r;
}

/**
 * Stage 4-2 (R30 plan, 2026-05-25) — sizeChart 영역 정합.
 *
 * 우선순위:
 *   1. product.sizeChart (sourcing.ts SupplierSizeMapping 자동 매핑 또는 Stage 4-4 PATCH 수동 오버라이드 영역).
 *   2. fallback — options 의 size 라벨 only (chest 미설정 → petfit BLOCKER 가능 — 운영자 수동 입력 의제).
 *
 * 자기합리화 0: "label only fallback 으로 충분" 회피 → petfit pipeline:494-499 chest 필수, label only 영역은 BLOCKER.
 *   운영자 SupplierSizeMapping 등록 (Stage 4-3) 또는 candidate 수동 오버라이드 (Stage 4-4) 가 진정한 해소.
 */
function buildSizeChart(
  product: CandidateProductJson,
  // CR-fix #14 (2026-05-26) — log 주입으로 unit fallback 시 silent 차단.
  ctx?: { log?: FastifyBaseLogger; candidateId?: string },
): ExportPackageItem['sizeChart'] {
  // 1순위 — product.sizeChart (자동 매핑 또는 수동 오버라이드 영속분)
  if (product.sizeChart && Array.isArray(product.sizeChart.rows) && product.sizeChart.rows.length > 0) {
    // F10 (R30 code-review max, 2026-05-26) — legacy / 손상된 JSONB 에 unit 누락 / 빈 문자열 시 'cm' fallback.
    //   기존 fallback 경로 (라벨 only, 라인 105) 가 unconditional 'cm' 영속했던 컨벤션 정합 — undefined 미전송.
    const unitRaw = product.sizeChart.unit;
    const hasValidUnit = typeof unitRaw === 'string' && unitRaw.trim().length > 0;
    if (!hasValidUnit) {
      // CR-fix #14 (2026-05-26) — silent 'cm' fallback 가시화.
      //   chest 값이 inch 로 입력됐는데 unit 만 손실되면 'cm' 로 잘못 송신 가능 → 운영자에게 점검 권고.
      ctx?.log?.warn(
        {
          candidateId: ctx.candidateId,
          rowCount: product.sizeChart.rows.length,
          originalUnit: unitRaw ?? null,
        },
        'sizeChart unit 누락/빈 문자열 — cm fallback 적용 (upstream 데이터 점검 권장)',
      );
    }
    return {
      unit: hasValidUnit ? unitRaw! : 'cm',
      rows: product.sizeChart.rows.map((r) => ({
        label: r.label,
        ...(typeof r.chest === 'number' ? { chest: r.chest } : {}),
        ...(typeof r.neck === 'number' ? { neck: r.neck } : {}),
        ...(typeof r.back === 'number' ? { back: r.back } : {}),
        ...(typeof r.weightKgMin === 'number' ? { weightKgMin: r.weightKgMin } : {}),
        ...(typeof r.weightKgMax === 'number' ? { weightKgMax: r.weightKgMax } : {}),
      })),
      sourceConfidence: product.sizeChart.sourceConfidence ?? 0.8,
    };
  }
  // 2순위 — options 의 size 라벨 only (chest 미설정, petfit BLOCKER 가능)
  const sizes = Array.from(new Set((product.options ?? []).map((o) => o.size).filter((s): s is string => Boolean(s))));
  if (sizes.length === 0) return undefined;
  // P1 감사 (2026-05-29) — label-only fallback (chest 없음) 을 명시 경고. petshop SIZE_AXIS_INSUFFICIENT 전에
  //   OS 단에서 조기 가시화 → 운영자가 SupplierSizeMapping 등록 또는 candidate size-chart PATCH 로 보완 유도.
  ctx?.log?.warn(
    { candidateId: ctx.candidateId, sizes },
    'sizeChart label-only fallback (chest 미설정) — petshop 의류/하네스 export 시 SIZE_AXIS_INSUFFICIENT 위험. SupplierSizeMapping 등록 권장.',
  );
  const rows: ExportPackageSizeChartRow[] = sizes.map((label) => ({ label }));
  return { unit: 'cm', rows, sourceConfidence: 0.5 };
}

/** Candidate → petshop Export Package item 변환. 타 workspace candidate 면 null (SEC-01). */
async function buildExportPackage(
  candidateId: string,
  workspaceId: string,
  // CR-fix #14 (2026-05-26) — buildSizeChart fallback log 가시화를 위한 log 전달 통로.
  log?: FastifyBaseLogger,
): Promise<ExportPackageItem | ExportBlocked | null> {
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

  // ─── P4-③ 광고 적격성 게이트 (도메인 적합성 감사 §6.2 — NOT GATED 결함 fix) ───────
  //   권리 미확인(imageRights/descriptionRights !== 'CLEAR', fail-safe 'UNKNOWN' 포함) 또는 KC 미확인 SKU 를
  //   petshop ProductDraft 까지 보내던 게이트 부재를 차단. checkSkuAdEligibility(순수함수) 단일 통제점.
  //   - 인벤토리/공급사 신호는 미게이트(true): 재고 신선도는 ① price-sync 가 담당, 도매꾹 list stock=0 불신뢰(LIVE-2).
  //   - 'CLEAR' 만 통과 → sourcing.ts:755 fail-safe(silent CLEAR 회피) 설계 정합.
  const eligibility = checkSkuAdEligibility({
    imageRightsOk:
      product.imageRightsStatus === 'CLEAR' && product.descriptionRightsStatus === 'CLEAR',
    kcOk: Boolean(compliance?.kcNumber),
    inventoryOk: true,
    supplierOk: true,
  });
  if (eligibility.status === 'FAIL') {
    log?.warn(
      { candidateId: candidate.id, blockers: eligibility.details },
      '[connector] export 광고 적격성 차단 — 권리/KC 미확인 SKU 제외',
    );
    return { blockedCandidateId: candidate.id, blockers: eligibility.details };
  }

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
    sizeChart: buildSizeChart(product, { log, candidateId }),
    compliance: compliance
      ? {
          kcNumber: compliance.kcNumber ?? null,
          material: compliance.material,
          manufacturer: compliance.manufacturer,
          countryOfOrigin: compliance.countryOfOrigin,
          // P2 사료 표시 등 카테고리 가변 고시 항목 passthrough (petshop §15c 게이트 입력).
          ...(compliance.complianceNotice != null ? { complianceNotice: compliance.complianceNotice } : {}),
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
      const blocked: ExportBlocked[] = [];
      for (const id of body.data.candidateIds) {
        const pkg = await buildExportPackage(id, workspaceId, request.log);
        if (pkg === null) continue;
        if (isExportBlocked(pkg)) { blocked.push(pkg); continue; } // P4-③ 권리/KC 미확인 제외
        items.push(pkg);
      }
      if (items.length === 0) {
        // P4-③ 전부 차단(적격 0) — 미발견은 404, 적격성 미달은 422 + 사유 회수.
        if (blocked.length > 0) {
          return reply.status(422).send(fail('AD_INELIGIBLE', `광고 적격성 미달 — 권리/KC 미확인 ${blocked.length}건 export 차단`));
        }
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      const connector = createMongPetConnectorFromEnv();
      try {
        const result = await connector.dryRun(items);
        // P4-③ 부분 차단 시 blocked 사유 회수 (운영자가 권리/KC 보완 후 재시도).
        return sendSuccess(reply, { ...result, blocked: blocked.map((b) => ({ candidateId: b.blockedCandidateId, blockers: b.blockers })) });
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
      const blocked: ExportBlocked[] = [];
      for (const id of body.data.candidateIds) {
        const pkg = await buildExportPackage(id, workspaceId, request.log);
        if (pkg === null) continue;
        if (isExportBlocked(pkg)) { blocked.push(pkg); continue; } // P4-③ 권리/KC 미확인 제외
        items.push(pkg);
      }
      if (items.length === 0) {
        // P4-③ 전부 차단 — 적격성 미달은 422 + 사유, 미발견은 404.
        if (blocked.length > 0) {
          return reply.status(422).send(fail('AD_INELIGIBLE', `광고 적격성 미달 — 권리/KC 미확인 ${blocked.length}건 export 차단`));
        }
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      // ─── D-Z-CIG-051 fix (2026-05-26, Z-2 CRITICAL) — idempotency TTL ─────
      //
      // **근본 원인 (검증됨)**:
      //   - 이전 idempotencyKey = sha256(sorted candidateIds) — 시간/supplier 상태 차원 0.
      //   - 동일 candidates 재시도 시 영구 cache 반환 → supplier 상태 변경(PENDING→ACTIVE)에도
      //     이전 FAILED 결과 그대로 반환 → 재처리 차단 → 운영자 새 candidate 회수 의무 (운영 부담 ↑).
      //
      // **fix 전략 (옵션 A — 단순 시간 윈도우)**:
      //   - idempotencyKey 생성 시 1시간 단위 timestamp 추가 → 매시 자동 invalidate.
      //   - 환경변수 `CONNECTOR_IDEMPOTENCY_WINDOW_MS` (default 3600000=1h) — 운영 튜닝 가능.
      //   - supplier 상태 변경 시 즉시 invalidate 가 필요한 경우 운영자 명시적 trigger
      //     (예: 새 windowBucket 진입 또는 별 invalidate API — 별 PR 영역).
      //
      // **선택 이유**:
      //   - ExportJob.expireAt 컬럼 추가 (옵션 B) 는 마이그레이션 SQL + Prisma generate 필요.
      //     R21-1 정책 (validate 금지) 정합 manual 마이그레이션 필요 — 본 사이클 범위 외.
      //   - 시간 윈도우는 schema 변경 0 + 즉시 효과 + 충분히 안전 (1시간이면 supplier 상태 변경 대응 가능).
      const IDEMPOTENCY_WINDOW_MS = Number(
        process.env.CONNECTOR_IDEMPOTENCY_WINDOW_MS ?? 3_600_000,
      );
      const windowBucket = Math.floor(Date.now() / IDEMPOTENCY_WINDOW_MS);
      const idempotencyKey = crypto
        .createHash('sha256')
        .update([...body.data.candidateIds].sort().join(',') + `:${windowBucket}`)
        .digest('hex');

      // candidate별 ExportJob 생성 (DRAFT_CREATED 전 CREATED)
      const connector = createMongPetConnectorFromEnv();
      try {
        const result = await connector.createDrafts(items, idempotencyKey);
        // 결과를 candidate별 ExportJob 으로 영속 + candidate status=EXPORTED
        for (const item of result.items) {
          // 거부/검증 결과 영속 — petshop per-item errors 를 mongpetResult(JSONB)+errorMessage 로 기록.
          //   (이전: create/update 모두 사유 미기록 → DRY_RUN_FAILED 가 깜깜이. DB 3건 NULL 확인됨.)
          //   update 도 mongpetJobId/result 갱신(이전엔 jobId stale — 멱등 윈도우 재진입 추적성 결함).
          const itemErrorMsg = item.errors?.length
            ? item.errors.map((e) => `[${e.severity}/${e.code}] ${e.message}`).join('; ')
            : null;
          const itemResult = { jobId: result.jobId, ...item } as object;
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
              mongpetResult: itemResult,
              errorMessage: itemErrorMsg,
            },
            update: {
              status: item.status === 'DRAFTED' ? 'DRAFT_CREATED' : 'DRY_RUN_FAILED',
              mongpetJobId: result.jobId,
              mongpetDraftId: item.productDraftId ?? null,
              mongpetResult: itemResult,
              errorMessage: itemErrorMsg,
            },
          });
          if (item.status === 'DRAFTED') {
            await prisma.sourcingCandidate.update({
              where: { id: item.externalDecisionId },
              data: { status: 'EXPORTED' },
            });
          }
        }
        // P4-③ 부분 차단 시 blocked 사유 회수 (운영자가 권리/KC 보완 후 재시도).
        return sendCreated(reply, { ...result, blocked: blocked.map((b) => ({ candidateId: b.blockedCandidateId, blockers: b.blockers })) });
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
