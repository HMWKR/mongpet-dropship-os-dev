/**
 * Supplier Size Mapping CRUD — Stage 4-3 (R30 plan, 2026-05-25, be-api-developer).
 *
 * 배경: petfit pipeline:494-499 SIZE_AXIS_INSUFFICIENT BLOCKER 근본 fix 의 운영 자산 CRUD.
 *   공급사 (DOMEGGOOK/OWNERCLAN) × 사이즈 라벨 (S/M/L 등) 별 default 치수 영속.
 *   sourcing.ts createCandidateFromProduct 가 본 매핑 조회 + candidate.product.sizeChart 자동 채움 (Stage 4-2).
 *
 * RBAC (brand-guides 패턴 정합):
 *  - 쓰기(POST/PATCH): requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *  - 삭제(DELETE):     requireRole(APPROVER_ROLES) — 자동 매핑 일관성 (delete 시 신규 candidate 가 chest 미영속 BLOCKER 발생) 보호.
 *  - 읽기(GET):        authenticate — VIEWER 도 가능.
 *
 * 보안:
 *  - SEC-02: 생성/수정 시 body.workspaceId 무시 — request.authUser.workspaceId 고정 주입.
 *  - SEC-01: 모든 조회/수정/삭제는 workspaceId 스코프 (cross-tenant 차단, findFirst 패턴).
 *
 * Zod 검증:
 *  - chest > 0 (petfit pipeline:494 REQUIRED_SIZE_AXES 필수).
 *  - neck/back/weightKgMin/weightKgMax optional, > 0 if present.
 *  - weightKgMin <= weightKgMax (둘 다 있을 때만).
 *  - sizeLabel trim, 1~50자.
 *
 * 자기합리화 0:
 *  - "OPERATOR DELETE 허용" 회피 → 자동 매핑 일관성 영향 (신규 candidate BLOCKER 발생) → APPROVER 만 허용.
 *  - "chest optional" 회피 → petfit chest 필수 정합. Zod 영역에서 require.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { rlsPrisma as prisma, withWorkspaceTx } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
// CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead) — shared SSoT 사용:
//   기존 인라인 Zod → shared/types/supplier-size-mapping-schema.ts SSoT import.
//   FE RHF + zodResolver 가 동일 스키마 사용 → BE/FE 룰 drift 0.
import {
  SUPPLIER_PLATFORM_VALUES,
  createSupplierSizeMappingSchema,
  updateSupplierSizeMappingSchema,
} from '@shared/types/supplier-size-mapping-schema.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

const createBodySchema = createSupplierSizeMappingSchema;
const updateBodySchema = updateSupplierSizeMappingSchema;

const idParamSchema = z.object({ id: z.string().uuid() });
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  supplierPlatform: z.enum(SUPPLIER_PLATFORM_VALUES).optional(),
});

export async function supplierSizeMappingsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  // POST / — 생성 (OPERATOR_ROLES + workspaceId JWT 고정).
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = createBodySchema.safeParse(request.body);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', p.error.message));
    const workspaceId = request.authUser!.workspaceId; // SEC-02 — JWT 고정 (body 무시).
    const userId = request.authUser!.userId;
    try {
      // F9 (R30 code-review max, 2026-05-26) — AuditLog 영속 (R8 컨벤션 정합).
      //   candidates.ts:1138 (channel-variants PATCH) / candidates.ts:1090 (size-chart PATCH) 패턴 정합.
      // CR-fix #3 (2026-05-26) — interactive transaction 으로 변경.
      //   기존 array-form $transaction 은 create row id 참조 불가 → AuditLog.targetId='' 영속.
      //   결과: `auditLog.findMany({targetType, targetId:<uuid>})` 조회로 create 이벤트 누락.
      //   interactive (async tx => ...) 패턴 으로 created.id 참조 + 같은 트랜잭션 보장.
      const created = await withWorkspaceTx(prisma, async (tx) => {
        const row = await tx.supplierSizeMapping.create({
          data: {
            workspaceId,
            supplierPlatform: p.data.supplierPlatform,
            sizeLabel: p.data.sizeLabel,
            chest: p.data.chest,
            neck: p.data.neck ?? null,
            back: p.data.back ?? null,
            weightKgMin: p.data.weightKgMin ?? null,
            weightKgMax: p.data.weightKgMax ?? null,
            unit: p.data.unit,
            notes: p.data.notes ?? null,
            createdByUserId: userId,
          },
        });
        await tx.auditLog.create({
          data: {
            workspaceId,
            actorUserId: userId,
            action: 'SUPPLIER_SIZE_MAPPING_CREATED',
            targetType: 'supplier_size_mapping',
            targetId: row.id, // CR-fix #3 — created.id 참조 (forensic 추적 가능).
            metadata: {
              supplierPlatform: p.data.supplierPlatform,
              sizeLabel: p.data.sizeLabel,
              chest: p.data.chest,
              unit: p.data.unit,
            },
          },
        });
        return row;
      });
      return sendCreated(reply, created);
    } catch (err: unknown) {
      // Prisma P2002 unique 충돌 (workspaceId + supplierPlatform + sizeLabel) — 사용자 친화 409.
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'P2002') {
        return reply.status(409).send(fail('DUPLICATE_MAPPING', '동일 공급사·사이즈 라벨 매핑이 이미 존재합니다'));
      }
      throw err;
    }
  });

  // GET / — 목록 (authenticate, workspace 스코프 + 옵셔널 supplier 필터).
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', q.error.message));
    const { page, limit, supplierPlatform } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01.
      ...(supplierPlatform ? { supplierPlatform } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.supplierSizeMapping.findMany({
        where,
        orderBy: [{ supplierPlatform: 'asc' }, { sizeLabel: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.supplierSizeMapping.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /:id — 단건 (SEC-01 findFirst).
  fastify.get('/:id', async (request, reply) => {
    const p = idParamSchema.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', p.error.message));
    const item = await prisma.supplierSizeMapping.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!item) return reply.status(404).send(fail('NOT_FOUND', '매핑을 찾을 수 없습니다'));
    return sendSuccess(reply, item);
  });

  // PATCH /:id — 수정 (OPERATOR_ROLES, 소유검증 선행 → update).
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParamSchema.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', p.error.message));
    const b = updateBodySchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', b.error.message));

    const workspaceId = request.authUser!.workspaceId;
    const userId = request.authUser!.userId;

    // SEC-01 소유검증 선행 (workspaceId 스코프).
    const existing = await prisma.supplierSizeMapping.findFirst({
      where: { id: p.data.id, workspaceId },
    });
    if (!existing) return reply.status(404).send(fail('NOT_FOUND', '매핑을 찾을 수 없습니다'));

    // F9 (R30 code-review max, 2026-05-26) — AuditLog 영속 + 변경 diff metadata.
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    const updateData: Record<string, unknown> = {};
    const FIELDS = ['supplierPlatform', 'sizeLabel', 'chest', 'neck', 'back', 'weightKgMin', 'weightKgMax', 'unit', 'notes'] as const;
    for (const k of FIELDS) {
      const next = (b.data as Record<string, unknown>)[k];
      if (next === undefined) continue;
      const prev = (existing as unknown as Record<string, unknown>)[k];
      updateData[k] = next;
      if (prev !== next) {
        changes[k] = { before: prev, after: next };
      }
    }

    // CR-fix #13 (2026-05-26) — 빈 PATCH body early return.
    //   updateBodySchema 가 모든 필드 optional 이라 `{}` 도 통과 → no-op update + 공허한 AuditLog 영속.
    //   updateData 가 비어 있으면 existing 그대로 반환 (DB write 0, audit 0).
    if (Object.keys(updateData).length === 0) {
      return sendSuccess(reply, existing);
    }

    // CR-fix #2 (2026-05-26) — weight 병합 결과 검증.
    //   updateBodySchema 의 .refine 은 partial body 만 검사 → 한 쪽만 PATCH 시 existing 의 다른 쪽과 비교 누락.
    //   예: existing.weightKgMax=20 인 상태에서 PATCH {weightKgMin:30} → refine 통과 → DB min(30) > max(20) 위배.
    //   병합된 최종 상태 (existing + body) 로 invariant 검증.
    const effectiveMin =
      b.data.weightKgMin !== undefined ? b.data.weightKgMin : existing.weightKgMin;
    const effectiveMax =
      b.data.weightKgMax !== undefined ? b.data.weightKgMax : existing.weightKgMax;
    if (
      typeof effectiveMin === 'number' &&
      typeof effectiveMax === 'number' &&
      effectiveMin > effectiveMax
    ) {
      return reply
        .status(400)
        .send(
          fail(
            'VALIDATION_ERROR',
            'weightKgMin 은 weightKgMax 보다 작거나 같아야 합니다 (기존 행과 병합한 결과 기준)',
          ),
        );
    }

    try {
      // SEC-01 — WHERE 에 workspaceId 추가 (defense-in-depth, findFirst 후 race 시점 차단).
      const [updated] = await prisma.$transaction([
        prisma.supplierSizeMapping.update({
          where: { id: p.data.id },
          data: updateData,
        }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId: userId,
            action: 'SUPPLIER_SIZE_MAPPING_UPDATED',
            targetType: 'supplier_size_mapping',
            targetId: p.data.id,
            metadata: {
              mappingId: p.data.id,
              // unknown 값은 JSON 직렬화 시 자동 처리 — Prisma InputJsonValue 캐스트.
              changes: changes as unknown as Prisma.InputJsonValue,
            },
          },
        }),
      ]);
      return sendSuccess(reply, updated);
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'P2002') {
        return reply.status(409).send(fail('DUPLICATE_MAPPING', '동일 공급사·사이즈 라벨 매핑이 이미 존재합니다'));
      }
      throw err;
    }
  });

  // DELETE /:id — 삭제 (APPROVER_ROLES — 자동 매핑 일관성 영향, OPERATOR 차단).
  fastify.delete('/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParamSchema.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', p.error.message));
    const workspaceId = request.authUser!.workspaceId;
    const userId = request.authUser!.userId;
    const existing = await prisma.supplierSizeMapping.findFirst({
      where: { id: p.data.id, workspaceId },
    });
    if (!existing) return reply.status(404).send(fail('NOT_FOUND', '매핑을 찾을 수 없습니다'));
    // F9 (R30 code-review max, 2026-05-26) — AuditLog 영속 (삭제 사후 추적, 자동 매핑 BLOCKER 영향).
    await prisma.$transaction([
      prisma.supplierSizeMapping.delete({ where: { id: p.data.id } }),
      prisma.auditLog.create({
        data: {
          workspaceId,
          actorUserId: userId,
          action: 'SUPPLIER_SIZE_MAPPING_DELETED',
          targetType: 'supplier_size_mapping',
          targetId: p.data.id,
          metadata: {
            mappingId: p.data.id,
            supplierPlatform: existing.supplierPlatform,
            sizeLabel: existing.sizeLabel,
            chest: existing.chest,
            unit: existing.unit,
          },
        },
      }),
    ]);
    return sendSuccess(reply, { id: p.data.id, deleted: true });
  });
}
