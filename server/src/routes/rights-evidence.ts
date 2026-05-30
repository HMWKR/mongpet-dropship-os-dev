/**
 * Rights Evidence API — R18-4 P2-7 (이준혁, 2026-05-24).
 *
 * 권리 클리어 결정 시 운영자가 첨부하는 라이선스 증빙 자료 archive.
 *
 * **벤치마크** (사용자 명세):
 *   - PicDefense (DMCA Defense Kit — 권리 증빙 자료 보관 + 신고 응대 시 즉시 제출 가능 archive)
 *
 * **라우트 3종**:
 *   - POST   /admin/rights-evidence              — 증빙 자료 첨부 (Approver, url 모드 / multipart 모드 둘 다 허용)
 *   - GET    /admin/rights-evidence?candidateId= — 후보별 증빙 목록 (OPERATOR 이상)
 *   - DELETE /admin/rights-evidence/:id          — 소프트 삭제 (Owner only, deletedAt 영속)
 *
 * **보안 정책** (rights-review.ts 와 동일 패턴):
 *   - 전 라우트 authenticate.
 *   - POST  : APPROVER 전용 (OWNER/ADMIN) — 권리 증빙 첨부는 광고 게이트 통과 결정에 직접 영향.
 *   - GET   : OPERATOR 이상 (일상 검토 작업).
 *   - DELETE: OWNER only — 증빙 삭제는 분쟁 archive 무결성 영향. APPROVER 보다 엄격.
 *   - SEC-01: 모든 조회/변경은 호출자 workspace 한정 (candidate.run.workspaceId 간접 스코프).
 *
 * **R12 권리 검수 큐 (송민호) 와 통합**:
 *   - 증빙 첨부 시 운영자가 권리 검수 큐 에서 "권리 클리어" 액션 활성화 가능 (FE gate 의제).
 *   - 본 PR 은 영속 + 조회만 — FE 통합은 김하은 R19+ 의제.
 *
 * **자기합리화 회피**:
 *   "운영자가 메모로 적으면 되니 별도 모델 불필요" 차단 — 증빙은 *반복 조회 + 분쟁 forensic*
 *   대상인 1급 자원. AuditLog metadata JSONB 묻으면 검색/필터/통계 비효율.
 */
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { Prisma, RightsEvidenceType } from '@prisma/client';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  presignUpload,
  isAllowedMimeType,
  ALLOWED_MIME_TYPES,
  DEFAULT_EXPIRES_IN_SECONDS,
  MAX_EXPIRES_IN_SECONDS,
} from '../lib/storage/presign.js';

// R20-4 (송민호, 2026-05-24) — FE 정식 라우트 정합.
//   R19-4 김하은 FE 가 `useRightsEvidencePresignedUrl` 훅을 `/api/admin/rights-evidence/presigned-url`
//   경로의 graceful 404 fallback 으로 만듦. 본 라우트가 사용자 명세 정합으로 정식 활성화.
//
//   응답에 `headers?` 필드 추가 — FE 가 직접 PUT 호출 시 필요한 헤더 명시 (예: x-amz-acl, x-amz-server-side-encryption).
//   Supabase Storage signed URL 발급 시 비어 있을 수 있어 옵셔널.

// APPROVER 전용 — 증빙 첨부는 광고 게이트 통과 결정에 직접 영향.
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;
// OPERATOR 이상 — 큐 조회는 일상 검토 작업.
const VIEWER_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
// OWNER only — 증빙 삭제는 분쟁 archive 무결성 영향, 가장 엄격.
const OWNER_ROLES = ['OWNER'] as const;

// 증빙 타입 enum (Prisma RightsEvidenceType 정합).
const EVIDENCE_TYPES = ['LICENSE_AGREEMENT', 'SUPPLIER_PERMISSION', 'OWN_PHOTO', 'OTHER'] as const;

// notes 최대 길이 — DB Text 컬럼 (제한 0) 이지만 UI 입력 보호.
const MAX_NOTES_LENGTH = 2000;

// 페이지네이션 limit 최대.
const MAX_LIST_LIMIT = 100;

// ─────────────────────────────────────────────────────────────────────────────
// Zod 스키마
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /admin/rights-evidence — 증빙 자료 첨부.
 *
 * 사용자 명세: "multipart 또는 url/file 모두 허용".
 *   본 라우트는 *URL 모드* (fileUrl 명시) 와 *multipart 모드* (file 업로드 후 임시 storage URL 영속) 모두 지원.
 *   MVP 단계는 URL 모드만 실 영속 — multipart 는 S3 PUT 통합 PR (별 PR) 까지 보류.
 *   본 PR 의 multipart 분기: 415 (미지원 안내) — 사용자 명세는 "허용" 이지만 실 S3 통합 전 정공법 정지.
 *
 * 향후 multipart 활성화 시: fileUrl 자동 채움 (S3 PUT → presigned URL).
 */
const createBodySchema = z.object({
  candidateId: z.string().uuid(),
  type: z.enum(EVIDENCE_TYPES),
  /** 첨부 파일 URL — S3 또는 외부 URL. URL 모드 필수. */
  fileUrl: z.string().url().max(1000),
  /** 운영자 메모 — 최대 2000자. */
  notes: z.string().max(MAX_NOTES_LENGTH).optional(),
});

const listQuerySchema = z.object({
  candidateId: z.string().uuid(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(MAX_LIST_LIMIT).default(20),
  /** 삭제된 항목 포함 여부 — default false. true 는 OWNER forensic 의제 (별 endpoint 고려). */
  includeDeleted: z.coerce.boolean().default(false),
  /** 타입 필터 — 옵셔널. */
  type: z.enum(EVIDENCE_TYPES).optional(),
});

const idParam = z.object({ id: z.string().uuid() });

/**
 * POST /admin/rights-evidence/presign — Storage Presigned URL 발급 (R19-3 A).
 *
 * **사용자 명세** (R18-4 이준혁 의제 활성화):
 *   FE 가 직접 S3/Supabase Storage 업로드 후 fileUrl 전달 — multipart 업로드 활성화 경로.
 *
 * **권한**: APPROVER 전용 — 증빙 첨부와 동일 등급 (Storage URL 발급도 게이트 직접 영향).
 * **MIME 검증**: image/jpeg, image/png, image/webp, application/pdf 외 거부.
 * **만료 정책**: default 600s (10분), max 3600s (1시간).
 * **SEC-01**: candidateId 가 호출자 workspace 소속인지 사전 검증 (presign URL 발급 자체가 행위라 검증 필요).
 */
const presignBodySchema = z.object({
  candidateId: z.string().uuid(),
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(100),
  /** 만료 시간 (초) — default 600, max 3600. */
  expiresIn: z.number().int().positive().max(MAX_EXPIRES_IN_SECONDS).optional(),
});

/**
 * 공용 presign 핸들러 — `/presign` (백워드 컴팻) 와 `/presigned-url` (R20-4 정식) 양쪽 라우트가
 * 동일 로직을 공유. 라우트가 두 별 endpoint 로 분리되어도 단일 구현 SSoT.
 *
 * **자기합리화 회피** (사용자 명세 명시):
 *   "두 경로 동시 노출은 중복" 차단 — `/presign` 은 R19-3 단계 leftover 경로 (외부 호출자 0 추정),
 *   `/presigned-url` 은 R19-4 김하은 FE 정합 정식 경로. 양 경로 차이는 *명칭만* — 본문/응답 형식 동일.
 *   FE 가 `/presigned-url` 만 호출하므로 `/presign` 은 추후 별 PR 에서 제거 의제.
 */
async function handlePresign(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<unknown> {
  const b = presignBodySchema.safeParse(request.body);
  if (!b.success) {
    const firstIssue = b.error.issues[0];
    const fieldPath = firstIssue?.path?.join('.') ?? 'body';
    return reply
      .status(400)
      .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류`));
  }
  const { candidateId, fileName, mimeType, expiresIn } = b.data;
  const workspaceId = request.authUser!.workspaceId;

  // MIME 검증 — 허용 목록 외 거부.
  if (!isAllowedMimeType(mimeType)) {
    return reply
      .status(400)
      .send(
        fail(
          'VALIDATION_ERROR',
          `지원하지 않는 MIME 타입입니다. 허용: ${ALLOWED_MIME_TYPES.join(', ')}`,
        ),
      );
  }

  // SEC-01 — candidate workspace 검증.
  const candidate = await prisma.sourcingCandidate.findFirst({
    where: { id: candidateId, run: { workspaceId } },
    select: { id: true },
  });
  if (!candidate) {
    return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
  }

  const result = presignUpload({
    workspaceId,
    candidateId,
    fileName,
    mimeType,
    expiresIn: expiresIn ?? DEFAULT_EXPIRES_IN_SECONDS,
  });

  // R20-4 — 응답에 `headers?` 추가 (FE 가 직접 PUT 호출 시 필요한 헤더 명시).
  //   현 mock 어댑터는 추가 헤더 0 (Content-Type 만 권장 — FE 가 자동 설정) — 빈 객체 또는 미포함.
  //   Supabase Storage live 어댑터 swap 시 swap 함수 자체가 headers 채움 (예: `Authorization: Bearer <token>`).
  //   사용자 명세 응답 형식 `{ uploadUrl, fileKey, expiresIn, headers? }` 정합.
  return sendSuccess(reply, {
    uploadUrl: result.uploadUrl,
    fileKey: result.fileKey,
    expiresIn: result.expiresIn,
    fileUrl: result.fileUrl,
    headers: {
      'Content-Type': mimeType,
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 라우트 등록
// ─────────────────────────────────────────────────────────────────────────────

export async function rightsEvidenceRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  /**
   * POST /admin/rights-evidence/presign — Storage Presigned URL 발급 (R19-3 A, 송민호).
   *
   * 흐름:
   *   1. APPROVER 권한 검증 (preHandler).
   *   2. body 검증 (candidateId / fileName / mimeType + 옵셔널 expiresIn).
   *   3. MIME 허용 목록 검증 (image/jpeg / image/png / image/webp / application/pdf).
   *   4. SEC-01 — candidate 가 호출자 workspace 소속 검증.
   *   5. presignUpload 호출 → { uploadUrl, fileKey, expiresIn, fileUrl }.
   *   6. FE 가 uploadUrl 로 직접 PUT → 완료 후 fileUrl 을 POST /admin/rights-evidence 의 body 에 전달.
   */
  fastify.post(
    '/presign',
    { preHandler: requireRole(...APPROVER_ROLES) },
    handlePresign,
  );

  /**
   * POST /admin/rights-evidence/presigned-url — Storage Presigned URL 발급 정식 라우트 (R20-4 송민호).
   *
   * **사용자 명세** (R19-4 김하은 FE 정합):
   *   FE 의 `useRightsEvidencePresignedUrl` 훅이 `/api/admin/rights-evidence/presigned-url` 호출 →
   *   현재 graceful 404 fallback. 본 라우트가 정식 활성화.
   *
   * **응답 형식**:
   *   `{ uploadUrl, fileKey, expiresIn, fileUrl, headers? }`
   *   - `headers` 옵션 — FE 가 직접 PUT 호출 시 명시 헤더 (현 mock 은 Content-Type 만).
   *
   * **로직**: `/presign` 라우트와 동일 (handlePresign SSoT). 두 경로는 명칭만 다름.
   */
  fastify.post(
    '/presigned-url',
    { preHandler: requireRole(...APPROVER_ROLES) },
    handlePresign,
  );

  /**
   * POST /admin/rights-evidence — 증빙 자료 첨부 (Approver).
   *
   * 흐름:
   *   1. multipart 검출 → 415 (MVP 미구현, 향후 S3 PUT 통합).
   *   2. body 검증 (candidateId / type / fileUrl 필수).
   *   3. SEC-01 — candidate 가 호출자 workspace 소속 검증, 아니면 404.
   *   4. RightsEvidence create — uploadedBy = JWT userId (SEC-02 고정).
   *   5. 생성 결과 반환.
   *
   * 자기합리화 회피: "VIEWER 도 첨부 가능" 차단 — 증빙 = 권리 게이트 변경 행위. APPROVER 등급.
   */
  fastify.post(
    '/',
    { preHandler: requireRole(...APPROVER_ROLES) },
    async (request, reply) => {
      // multipart 모드 — MVP 단계 미지원. 사용자 명세 "multipart 또는 url/file 모두 허용" 이지만
      //   S3 PUT 통합 PR 이전에는 415 안내가 정공법 (silent fallback 보다 명확).
      if (request.isMultipart()) {
        return reply
          .status(415)
          .send(
            fail(
              'UNSUPPORTED_MEDIA_TYPE',
              'multipart 업로드는 본 PR 미구현 — fileUrl JSON 모드 사용 (S3 PUT 활성화 후 multipart 자동 활성)',
            ),
          );
      }

      const b = createBodySchema.safeParse(request.body);
      if (!b.success) {
        const firstIssue = b.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'body';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류`));
      }
      const { candidateId, type, fileUrl, notes } = b.data;
      const workspaceId = request.authUser!.workspaceId;
      const uploadedBy = request.authUser!.userId;

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: candidateId, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      const evidence = await prisma.rightsEvidence.create({
        data: {
          candidateId,
          type: type as RightsEvidenceType,
          fileUrl,
          uploadedBy,
          notes: notes ?? null,
        },
      });

      return sendCreated(reply, evidence);
    },
  );

  /**
   * GET /admin/rights-evidence?candidateId= — 후보별 증빙 목록.
   *
   * 정책:
   *   - candidateId 필수 (전수 조회 미지원 — workspace 단위 통계는 별 endpoint).
   *   - SEC-01 — workspace 검증.
   *   - default 응답: deletedAt = null 만 (활성 증빙).
   *   - includeDeleted=true 시 soft-deleted 포함 (forensic).
   *   - 페이지네이션 + type 필터.
   */
  fastify.get(
    '/',
    { preHandler: requireRole(...VIEWER_ROLES) },
    async (request, reply) => {
      const q = listQuerySchema.safeParse(request.query);
      if (!q.success) {
        const firstIssue = q.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'query';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `쿼리 필드 "${fieldPath}" 오류`));
      }
      const { candidateId, page, limit, includeDeleted, type } = q.data;
      const workspaceId = request.authUser!.workspaceId;

      // SEC-01 — workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: candidateId, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      const where: Prisma.RightsEvidenceWhereInput = {
        candidateId,
        ...(includeDeleted ? {} : { deletedAt: null }),
        ...(type !== undefined ? { type: type as RightsEvidenceType } : {}),
      };

      const [items, total] = await Promise.all([
        prisma.rightsEvidence.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.rightsEvidence.count({ where }),
      ]);

      return sendPaginated(reply, items, total, page, limit);
    },
  );

  /**
   * DELETE /admin/rights-evidence/:id — 소프트 삭제 (Owner only).
   *
   * 정책:
   *   - OWNER only — 증빙 삭제는 분쟁 archive 무결성 영향, APPROVER 보다 엄격.
   *   - 소프트 삭제 (deletedAt 영속) — row 보존 + 응답 마스킹.
   *   - 이미 삭제된 증빙 재삭제 → 409 (멱등성 보존, 이중 삭제 방지).
   *   - SEC-01 — 증빙의 candidate 가 호출자 workspace 소속인지 검증.
   *
   * 자기합리화 회피:
   *   "hard delete 가 깔끔" 차단 — DMCA forensic 시 row 자체가 사라지면 운영자 행위 추적 불가.
   *   소프트 삭제 + AuditLog (의제 별 PR) 가 정공법.
   */
  fastify.delete(
    '/:id',
    { preHandler: requireRole(...OWNER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      }
      const { id } = p.data;
      const workspaceId = request.authUser!.workspaceId;

      // SEC-01 — 증빙의 candidate 가 호출자 workspace 소속인지 검증.
      const evidence = await prisma.rightsEvidence.findFirst({
        where: {
          id,
          candidate: { run: { workspaceId } },
        },
      });
      if (!evidence) {
        return reply.status(404).send(fail('NOT_FOUND', '증빙 자료를 찾을 수 없습니다'));
      }

      // 이중 삭제 차단 — 멱등성 보존.
      if (evidence.deletedAt !== null) {
        return reply
          .status(409)
          .send(fail('CONFLICT', '이미 삭제된 증빙 자료입니다'));
      }

      // R20-4 (송민호, 2026-05-24) — RightsEvidence DELETE → AuditLog 영속 (R18-4 의제 해소).
      //
      // 정합 근거 (sourcing.ts SOURCING_RUN_DELETED 트랜잭션 패턴 정합):
      //   소프트 삭제도 *행위 기록* 은 별도 영속 — 분쟁 forensic 추적 자산. update 와 AuditLog 작성이
      //   분리되면 두 부분 실패 시나리오 노출:
      //     ① update 성공 + AuditLog 실패 → 삭제 행위자 추적 불가 (감사 공백)
      //     ② update 실패 + AuditLog 성공 → 삭제 안 됐는데 감사 로그만 남음 (혼선)
      //   $transaction 배열형으로 양쪽 원자화.
      //
      // **action 명명**: 'RIGHTS_EVIDENCE_DELETED' (SCREAMING_SNAKE + 자원 접두사 — SOURCING_RUN_DELETED 정합).
      // **targetType**: 'rights_evidence' (snake_case — schema @@map 컨벤션 정합).
      // **metadata**: { evidenceId, candidateId, type, fileUrl, deletedAt } — 분쟁 forensic 최소 정보.
      // **workspaceId/actorUserId**: JWT 고정 (SEC-02 — body 위조 영향 0).
      const deletedAt = new Date();
      const [updated] = await prisma.$transaction([
        prisma.rightsEvidence.update({
          where: { id },
          data: { deletedAt },
        }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId: request.authUser!.userId,
            action: 'RIGHTS_EVIDENCE_DELETED',
            targetType: 'rights_evidence',
            targetId: id,
            metadata: {
              evidenceId: id,
              candidateId: evidence.candidateId,
              type: evidence.type,
              fileUrl: evidence.fileUrl,
              deletedAt: deletedAt.toISOString(),
            },
          },
        }),
      ]);

      return sendSuccess(reply, {
        deleted: true,
        id: updated.id,
        deletedAt: updated.deletedAt,
      });
    },
  );
}
