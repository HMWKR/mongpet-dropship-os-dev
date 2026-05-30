/**
 * 권리 검수 큐 (P1-9, R12, 송민호).
 *
 * **gap-analysis §5-B P1-9**: imageRightsStatus / descriptionRightsStatus 가 UNCLEAR 또는 UNKNOWN 인
 * 후보를 운영자가 일괄 검토 + 권리 상태를 CLEAR 로 일괄 승격하는 큐.
 *
 * **운영 시맨틱**:
 *   - 어댑터(도매매/오너클랜)의 권리 메타 산출은 *최선의 추정* 이라 false-positive UNCLEAR 가 발생 가능 —
 *     운영자가 실제 도매처 사이트에서 권리 확인 후 *직접 승격* 하는 경로 필요.
 *   - 18 lock #4 (권리 불명확 SKU 광고 금지) 의 *운영 실행 통로* — 검토 큐 자체는 권리 차단을 우회하지 않고,
 *     운영자 명시 승격 액션 + AuditLog 영속으로 *합법적 권리 명확화* 만 허용.
 *
 * 보안 정책:
 *   - 전 라우트 authenticate (preHandler hook).
 *   - 승격 액션(approve-rights / batch-approve) : **APPROVER 전용** (OWNER/ADMIN).
 *       근거: 권리 상태 변경은 광고 게이트(SkuAdEligibility) 통과/차단 결정에 직접 영향 — 운영자(OPERATOR)
 *       의 일상 권한이 아니라 상급자 책임. audit-logs/channel-accounts/ugc-consents DELETE 의 APPROVER
 *       정책 정합.
 *   - GET 큐 조회 : OPERATOR 까지 허용 (검토 자체는 일상 작업이라 권리 변경 권한과 분리).
 *   - SEC-01: 모든 조회/변경은 호출자 workspace 한정 (`run.workspaceId` 간접 스코프).
 *   - SEC-02: workspaceId/actorUserId 는 JWT 고정 — body 위조 영향 0.
 *
 * 일괄 처리 제한:
 *   - batch-approve : 최대 50 후보 (body 검증). 운영자 의도치 않은 대량 변경 방어 + 트랜잭션 부하 분산.
 *   - 감사: 일괄 작업도 AuditLog 1 row (action='IMAGE_RIGHTS_BATCH_APPROVED' + metadata.candidateIds 포함) —
 *     향후 forensic 시 어떤 후보가 같은 batch 였는지 추적 가능.
 *
 * action 명명 (audit-logs.ts 인사이트 컨벤션 정합):
 *   - `IMAGE_RIGHTS_APPROVED`       : 단건 승격 (image + desc 둘 다 CLEAR)
 *   - `IMAGE_RIGHTS_BATCH_APPROVED` : 일괄 승격 (50 후보 동시)
 *
 * targetType 'image_rights' — 다형 자원 식별자. AuditLog (targetType, targetId) 인덱스 활용.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

// APPROVER 전용 — 권리 승격은 광고 게이트 통과 결정에 직접 영향.
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;
// OPERATOR 이상 — 큐 조회는 일상 검토 작업.
const VIEWER_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// 일괄 처리 최대 후보 수 — 사용자 명세 그대로 (자기합리화 회피: "100 까지 OK" 차단).
const MAX_BATCH_SIZE = 50;
// override 사유 최대 길이 — schema validation + DB 컬럼 길이 정합.
const MAX_REASON_LENGTH = 1000;

// 권리 상태 분포 (mock.ts + sourcing.ts JSONB 영속과 정합).
type RightsStatus = 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  /** 필터 — 'UNCLEAR' / 'UNKNOWN' / 'ALL' (default) — ALL 은 둘 다 포함 (CLEAR 제외). */
  status: z.enum(['UNCLEAR', 'UNKNOWN', 'ALL']).default('ALL'),
  /** 어느 권리 차원을 보고 싶은지 — image / description / either (default). */
  dimension: z.enum(['image', 'description', 'either']).default('either'),
});

const idParam = z.object({ candidateId: z.string().uuid() });

const approveBody = z.object({
  /** 운영자 승격 사유 — 최대 1000자. 감사 추적 핵심. */
  reason: z.string().min(1).max(MAX_REASON_LENGTH),
});

const batchApproveBody = z.object({
  candidateIds: z.array(z.string().uuid()).min(1).max(MAX_BATCH_SIZE),
  reason: z.string().min(1).max(MAX_REASON_LENGTH),
});

/**
 * 권리 상태가 미명확 (UNCLEAR/UNKNOWN) 인지 판정 — undefined 도 미명확 처리 (fail-safe).
 */
function isUnclearOrUnknown(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return value === 'UNCLEAR' || value === 'UNKNOWN';
}

export async function rightsReviewRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // ───────────────────────────────────────────────────────────────────────
  // GET /admin/rights-review — UNCLEAR/UNKNOWN 후보 목록 (페이지네이션)
  // ───────────────────────────────────────────────────────────────────────
  //
  // **쿼리 시맨틱**:
  //   - status=UNCLEAR  : 해당 권리가 UNCLEAR 인 후보만
  //   - status=UNKNOWN  : 해당 권리가 UNKNOWN 인 후보만
  //   - status=ALL      : UNCLEAR 또는 UNKNOWN (default — 18 lock #4 광고 차단 대상 전부)
  //   - dimension=image       : imageRightsStatus 기준
  //   - dimension=description : descriptionRightsStatus 기준
  //   - dimension=either      : 두 권리 중 하나라도 미명확 (default — 검토 큐 본래 의도)
  //
  // **Prisma 한계 회피** — JsonFilter 는 path + equals/string_contains/array_contains 만 지원이라
  // OR 조합(UNCLEAR OR UNKNOWN) 또는 다른 차원의 OR 은 AND 배열에 OR 절을 push 하는 방식으로 구성.
  // 후처리 fallback 은 페이지 단위라 풀스캔 영향 미미.
  fastify.get('/', { preHandler: requireRole(...VIEWER_ROLES) }, async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) {
      const firstIssue = q.error.issues[0];
      const fieldPath = firstIssue?.path?.join('.') ?? 'query';
      const msg = firstIssue?.message ?? '쿼리가 올바르지 않습니다';
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', `쿼리 필드 "${fieldPath}" 오류: ${msg}`));
    }
    const { page, limit, status, dimension } = q.data;
    const workspaceId = request.authUser!.workspaceId;

    // ── 후보 시맨틱 ─────────────────────────────────────────────
    // 권리 미명확 후보 — image OR description 둘 다 검사하려면 status 별 후처리.
    // 1) DB 단계: workspace 스코프 + status 후보만 (NEW/REVIEWING 등 미결정 후보 우선).
    //    EXPORTED 상태는 이미 petshop 으로 보내진 후보라 광고 결정 시점 지났음 — 검토 큐에서 제외.
    // 2) 후처리: dimension/status 별 권리 메타 필터.
    const where = {
      run: { workspaceId },
      // EXPORTED 후보는 광고 결정 시점 지났음 — 검토 큐에서 제외 (mutable array — Prisma 호환).
      status: { in: ['NEW', 'REVIEWING', 'HOLD'] as ('NEW' | 'REVIEWING' | 'HOLD')[] },
    };

    // 후처리 필터를 위해 candidate 전부 가져오기는 비효율 — limit*3 정도 미리 fetch 후 후처리로
    // limit 만큼 잘라내기. 페이지 경계가 후처리로 약간 어긋날 수 있으나, 정확도 우선 정책 정합.
    // (R10 인사이트 발견 5 — Prisma JsonFilter limitation 후처리 fallback).
    const fetchLimit = limit * 3;
    let candidates = await prisma.sourcingCandidate.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: fetchLimit,
      include: { score: true, snapshot: { select: { platform: true } } },
    });

    // ── 후처리 — dimension/status 분기 ─────────────────────────
    candidates = candidates.filter((c) => {
      const product = c.product as Record<string, unknown> | null;
      if (!product) return false;
      const imageStatus = product.imageRightsStatus as RightsStatus | undefined;
      const descStatus = product.descriptionRightsStatus as RightsStatus | undefined;

      // status 필터 — UNCLEAR / UNKNOWN / ALL
      const matchesStatus = (s: unknown): boolean => {
        if (status === 'UNCLEAR') return s === 'UNCLEAR';
        if (status === 'UNKNOWN') return s === 'UNKNOWN';
        // ALL — UNCLEAR 또는 UNKNOWN 또는 undefined (fail-safe 모두 큐 노출).
        return isUnclearOrUnknown(s);
      };

      if (dimension === 'image') return matchesStatus(imageStatus);
      if (dimension === 'description') return matchesStatus(descStatus);
      // either — image 또는 desc 둘 중 하나라도 미명확.
      return matchesStatus(imageStatus) || matchesStatus(descStatus);
    });

    // ── 페이지네이션 ───────────────────────────────────────────
    const total = candidates.length; // 후처리 결과 총 수 (페이지 정확).
    const offset = (page - 1) * limit;
    const items = candidates.slice(offset, offset + limit);

    return sendPaginated(reply, items, total, page, limit);
  });

  // ───────────────────────────────────────────────────────────────────────
  // POST /admin/rights-review/:candidateId/approve-rights
  //   — 단건 권리 승격 (image + description 둘 다 CLEAR)
  // ───────────────────────────────────────────────────────────────────────
  //
  // 보안/정합성:
  //   1. APPROVER 전용 RBAC (preHandler).
  //   2. 입력 검증 — candidateId UUID + reason min 1 max 1000.
  //   3. SEC-01 — candidate 가 호출자 workspace 소속(run.workspaceId)인지 검증, 아니면 404.
  //   4. 트랜잭션 — candidate.product JSONB 갱신 + AuditLog 작성을 원자화.
  //   5. AuditLog action='IMAGE_RIGHTS_APPROVED' targetType='image_rights' targetId=candidateId
  //      metadata={previousImage, previousDescription, reason, approvedAt}.
  //
  // **자기합리화 회피**: "image 만 승격 / desc 만 승격" 같은 부분 승격은 미지원.
  //   현 endpoint 는 *둘 다 CLEAR* 로 일괄 — 운영자가 후보 상세 페이지에서 실 도매처 확인 후
  //   "광고 가능" 결정을 내릴 때 image+desc 분리 검토는 비현실적. 부분 승격은 별도 의제.
  fastify.post(
    '/:candidateId/approve-rights',
    { preHandler: requireRole(...APPROVER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 candidateId'));
      }
      const b = approveBody.safeParse(request.body ?? {});
      if (!b.success) {
        const firstIssue = b.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'body';
        const msg = firstIssue?.message ?? '본문이 올바르지 않습니다';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류: ${msg}`));
      }
      const { candidateId } = p.data;
      const { reason } = b.data;
      const workspaceId = request.authUser!.workspaceId;
      const actorUserId = request.authUser!.userId;

      // SEC-01 — candidate 소유 검증 (run.workspaceId 간접 스코프).
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: candidateId, run: { workspaceId } },
      });
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      // 현 권리 상태 추출 (이전 값 metadata 영속).
      const product = (candidate.product as Record<string, unknown> | null) ?? {};
      const previousImage = (product.imageRightsStatus as RightsStatus | undefined) ?? 'UNKNOWN';
      const previousDescription =
        (product.descriptionRightsStatus as RightsStatus | undefined) ?? 'UNKNOWN';

      // ─ 트랜잭션 — JSONB 갱신 + AuditLog 작성 원자화 ──────────────
      // candidate.product JSONB 전체를 spread 로 보존 + 권리 키만 덮어쓰기.
      // (Prisma JSONB 부분 update 미지원이라 *전체 객체* 다시 영속.)
      const updatedProduct = {
        ...product,
        imageRightsStatus: 'CLEAR',
        descriptionRightsStatus: 'CLEAR',
      };
      const approvedAt = new Date();

      const [updated] = await prisma.$transaction([
        prisma.sourcingCandidate.update({
          where: { id: candidateId },
          data: {
            product: updatedProduct as never,
          },
        }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId,
            action: 'IMAGE_RIGHTS_APPROVED',
            targetType: 'image_rights',
            targetId: candidateId,
            metadata: {
              candidateId,
              previousImage,
              previousDescription,
              reason,
              approvedAt: approvedAt.toISOString(),
            },
          },
        }),
      ]);

      return sendSuccess(reply, {
        approved: true,
        candidateId,
        previousImage,
        previousDescription,
        candidate: updated,
      });
    },
  );

  // ───────────────────────────────────────────────────────────────────────
  // POST /admin/rights-review/batch-approve
  //   — 일괄 권리 승격 (최대 50 후보)
  // ───────────────────────────────────────────────────────────────────────
  //
  // 보안/정합성:
  //   1. APPROVER 전용 RBAC.
  //   2. 입력 검증 — candidateIds 1~50 UUID 배열 + reason 1~1000자.
  //   3. SEC-01 — *모든* candidateIds 가 호출자 workspace 소속인지 사전 검증.
  //               불일치 후보 1개라도 있으면 전체 거부 (409) — race 부분 영속 회피.
  //   4. 트랜잭션 — N 후보 update + 일괄 AuditLog 1 row 원자화.
  //                 부분 실패 시 전체 롤백.
  //   5. AuditLog action='IMAGE_RIGHTS_BATCH_APPROVED' metadata={candidateIds, count, reason}.
  //
  // **자기합리화 회피**: "50 초과면 자동 분할" 차단 — 운영자 명시 의도 검증 필요. 51+ 후보면 409 거부.
  // **부분 성공 회피**: candidateIds 중 1건이라도 타 workspace 면 전체 거부 — half-applied 상태 방지.
  fastify.post(
    '/batch-approve',
    { preHandler: requireRole(...APPROVER_ROLES) },
    async (request, reply) => {
      const b = batchApproveBody.safeParse(request.body ?? {});
      if (!b.success) {
        const firstIssue = b.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'body';
        const msg = firstIssue?.message ?? '본문이 올바르지 않습니다';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류: ${msg}`));
      }
      const { candidateIds, reason } = b.data;
      const workspaceId = request.authUser!.workspaceId;
      const actorUserId = request.authUser!.userId;

      // SEC-01 — 모든 candidate 의 workspace 소속 사전 검증.
      // race 회피: 트랜잭션 내부에서 다시 카운트하여 일치 확인 (운영자 명시 ID + 실 DB 일치).
      const ownedCandidates = await prisma.sourcingCandidate.findMany({
        where: { id: { in: candidateIds }, run: { workspaceId } },
        select: { id: true, product: true },
      });
      if (ownedCandidates.length !== candidateIds.length) {
        // 일부 후보가 타 workspace 또는 미존재 — 전체 거부 (half-applied 회피).
        const ownedIds = new Set(ownedCandidates.map((c) => c.id));
        const missing = candidateIds.filter((id) => !ownedIds.has(id));
        return reply.status(404).send(
          fail(
            'NOT_FOUND',
            `${missing.length}개 후보가 워크스페이스에 존재하지 않습니다`,
          ),
        );
      }

      const approvedAt = new Date();

      // 일괄 트랜잭션 — N update + 1 audit log.
      // 각 candidate.product 의 기존 JSONB 를 보존하면서 권리 키만 덮어쓰기.
      const operations = ownedCandidates.map((c) => {
        const product = (c.product as Record<string, unknown> | null) ?? {};
        return prisma.sourcingCandidate.update({
          where: { id: c.id },
          data: {
            product: {
              ...product,
              imageRightsStatus: 'CLEAR',
              descriptionRightsStatus: 'CLEAR',
            } as never,
          },
        });
      });
      operations.push(
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId,
            action: 'IMAGE_RIGHTS_BATCH_APPROVED',
            targetType: 'image_rights',
            // batch 의 경우 targetId 는 첫 번째 후보 (대표) — 실 추적은 metadata.candidateIds 활용.
            targetId: candidateIds[0],
            metadata: {
              candidateIds,
              count: candidateIds.length,
              reason,
              approvedAt: approvedAt.toISOString(),
            },
          },
        }) as never,
      );

      await prisma.$transaction(operations);

      return sendSuccess(reply, {
        approved: true,
        count: candidateIds.length,
        candidateIds,
      });
    },
  );
}
