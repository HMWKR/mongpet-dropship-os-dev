/**
 * Candidate Tags API (R17-2 P2-15, 송민호 2026-05-24).
 *
 * **gap-analysis P2-15** — 후보 그룹/태그 cross-cutting 분류.
 *
 * 운영자가 후보를 자유 라벨링 ("겨울 시즌"/"프리미엄"/"광고 후보" 등) → 카테고리 외 큐레이션.
 * 워크스페이스 단위 unique name — 동일 이름 중복 생성 차단 (운영 혼선 회피).
 *
 * **라우트 (6종)**:
 *   GET    /tags                                : 워크스페이스 목록 + autocomplete query
 *   POST   /tags                                : 신규 (OPERATOR 이상)
 *   PATCH  /tags/:id                            : rename / color 변경 (OPERATOR 이상)
 *   DELETE /tags/:id                            : 삭제 (OPERATOR 이상, assignments cascade)
 *   POST   /candidates/:id/tags                 : 후보에 태그 일괄 부여 (OPERATOR 이상)
 *   DELETE /candidates/:id/tags/:tagId          : 후보에서 태그 1건 해제 (OPERATOR 이상)
 *
 * **보안**:
 *   - 전 라우트 authenticate.
 *   - 워크스페이스 격리 (SEC-01) — findFirst { workspaceId } / candidate 사전 검증 (run.workspaceId).
 *   - 생성 시 workspaceId 는 JWT 고정 (SEC-02, body 위조 무시).
 *   - assignedBy 는 JWT 의 userId 고정 (감사 책임 추적).
 *   - RBAC: OPERATOR 이상 (VIEWER 는 읽기만).
 *
 * **자기합리화 회피** (사용자 명세):
 *   - "전 사용자 공유 태그" 차단 — workspace 격리 엄수.
 *   - "VIEWER 도 태그 부여 가능" 차단 — 운영 행위는 OPERATOR 이상.
 *   - "DELETE 시 cascade 없이 hard error" 차단 — assignments 자동 정리 (FK CASCADE) 정합.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

// RBAC 매트릭스 — 일반 운영자 (OWNER/ADMIN/OPERATOR) 가 태그 관리/부여.
const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// 상수 정책.
const MAX_NAME_LENGTH = 50;
const MAX_ASSIGN_COUNT = 20; // 한 번에 부여 가능한 태그 수 상한.

// hex 컬러 정규식 — #RRGGBB 형식 (대소문자 허용).
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

// ─── Zod 스키마 ─────────────────────────────────────────────────────────────

const listQuerySchema = z.object({
  /** 이름 부분 검색 (autocomplete) — ILIKE %query%. */
  query: z.string().max(MAX_NAME_LENGTH).optional(),
});

const createSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  color: z.string().regex(HEX_COLOR_REGEX, '#RRGGBB 형식이 아닙니다').optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
  color: z.string().regex(HEX_COLOR_REGEX, '#RRGGBB 형식이 아닙니다').optional(),
});

const assignSchema = z.object({
  tagIds: z.array(z.string().uuid()).min(1).max(MAX_ASSIGN_COUNT),
});

const idParam = z.object({ id: z.string().uuid() });
const candidateTagParam = z.object({
  id: z.string().uuid(),
  tagId: z.string().uuid(),
});

// ─── 라우트 ─────────────────────────────────────────────────────────────────

/**
 * Tag CRUD 라우트 — `prefix: '/api/candidate-tags'`.
 */
export async function candidateTagsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET /candidate-tags — 워크스페이스 태그 목록 (autocomplete query 지원)
  //
  // **응답**: { items: CandidateTag[] } — 페이지네이션 없이 전체 반환 (워크스페이스당 수십 개 예상).
  //   자기합리화 회피: "페이지네이션 추가" 차단 — 1 워크스페이스 = 1 운영자 묶음 규모상 over-engineering.
  //   수백 개 도달 시 별 PR 의제.
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리가 올바르지 않습니다'));
    const { query } = q.data;
    const items = await prisma.candidateTag.findMany({
      where: {
        workspaceId: request.authUser!.workspaceId, // SEC-01
        ...(query ? { name: { contains: query, mode: 'insensitive' as const } } : {}),
      },
      orderBy: { name: 'asc' },
    });
    return sendSuccess(reply, { items });
  });

  // POST /candidate-tags — 신규 태그 생성 (OPERATOR 이상)
  //
  // **고유성**: @@unique([workspaceId, name]) DB 단계 강제 — 중복 시 P2002 → 409 매핑.
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) {
      const firstIssue = b.error.issues[0];
      const fieldPath = firstIssue?.path?.join('.') ?? 'body';
      const msg = firstIssue?.message ?? '본문이 올바르지 않습니다';
      return reply.status(400).send(fail('VALIDATION_ERROR', `필드 "${fieldPath}" 오류: ${msg}`));
    }
    try {
      const created = await prisma.candidateTag.create({
        data: {
          workspaceId: request.authUser!.workspaceId, // SEC-02
          name: b.data.name,
          ...(b.data.color !== undefined ? { color: b.data.color } : {}),
        },
      });
      return sendCreated(reply, created);
    } catch (err) {
      // P2002 unique 위반 → 409. 그 외는 글로벌 핸들러로.
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: string }).code === 'P2002'
      ) {
        return reply.status(409).send(fail('CONFLICT', '동일한 이름의 태그가 이미 있습니다'));
      }
      throw err;
    }
  });

  // PATCH /candidate-tags/:id — rename / color 변경 (OPERATOR 이상)
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));

    // SEC-01 — workspace 검증 (없으면 404).
    const owned = await prisma.candidateTag.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', '태그를 찾을 수 없습니다'));

    // 변경 본문이 비어있으면 no-op fail-fast.
    if (b.data.name === undefined && b.data.color === undefined) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '변경할 필드가 없습니다'));
    }

    try {
      const updated = await prisma.candidateTag.update({
        where: { id: p.data.id },
        data: {
          ...(b.data.name !== undefined ? { name: b.data.name } : {}),
          ...(b.data.color !== undefined ? { color: b.data.color } : {}),
        },
      });
      return sendSuccess(reply, updated);
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: string }).code === 'P2002'
      ) {
        return reply.status(409).send(fail('CONFLICT', '동일한 이름의 태그가 이미 있습니다'));
      }
      throw err;
    }
  });

  // DELETE /candidate-tags/:id — 삭제 (OPERATOR 이상)
  //
  // **cascade**: 마이그레이션의 FK ON DELETE CASCADE 가 assignments 자동 정리 (race-safe).
  fastify.delete('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

    // SEC-01 — workspace 검증.
    const owned = await prisma.candidateTag.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', '태그를 찾을 수 없습니다'));

    await prisma.candidateTag.delete({ where: { id: p.data.id } });
    return reply.status(204).send();
  });
}

/**
 * Candidate-Tag 부여/해제 라우트 — `prefix: '/api/candidates'` 하위로 등록.
 *
 * candidates.ts 와 분리하여 라우트 책임 분리 (tags 도메인은 candidate-tags.ts 에 집중).
 */
export async function candidateTagAssignmentRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // POST /candidates/:id/tags — 태그 일괄 부여 (OPERATOR 이상)
  //
  // **body**: { tagIds: string[] } — 최대 20개.
  // **idempotency**: 동일 (candidateId, tagId) 중복 부여 시 PK 위반 → skipDuplicates 패턴으로 무시.
  // **태그 workspace 검증**: tagIds 가 모두 호출자 workspace 소속인지 사전 검증 (cross-workspace 차단).
  fastify.post(
    '/:id/tags',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = assignSchema.safeParse(request.body);
      if (!b.success) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', 'tagIds 배열이 올바르지 않습니다 (1~20개)'));
      }
      const workspaceId = request.authUser!.workspaceId;
      const userId = request.authUser!.userId;

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // 태그 workspace 검증 — tagIds 가 모두 호출자 workspace 소속인지 확인.
      // 자기합리화 회피: "tagIds 그대로 createMany" 차단 — cross-workspace 태그 부여 가능.
      const tags = await prisma.candidateTag.findMany({
        where: { id: { in: b.data.tagIds }, workspaceId },
        select: { id: true },
      });
      if (tags.length !== b.data.tagIds.length) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '존재하지 않는 태그가 포함되었습니다'));
      }

      // 일괄 createMany + skipDuplicates — 동일 (candidateId, tagId) 중복은 무시.
      // 응답에는 *현재 부여된 전체 태그 목록* 을 반환 (idempotent UX).
      await prisma.candidateTagAssignment.createMany({
        data: tags.map((t) => ({
          candidateId: p.data.id,
          tagId: t.id,
          assignedBy: userId,
        })),
        skipDuplicates: true,
      });

      const assignments = await prisma.candidateTagAssignment.findMany({
        where: { candidateId: p.data.id },
        include: { tag: true },
        orderBy: { createdAt: 'desc' },
      });
      return sendSuccess(reply, { candidateId: p.data.id, assignments });
    },
  );

  // DELETE /candidates/:id/tags/:tagId — 태그 1건 해제 (OPERATOR 이상)
  fastify.delete(
    '/:id/tags/:tagId',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = candidateTagParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const workspaceId = request.authUser!.workspaceId;

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // 부여 이력 존재 확인 (없으면 404).
      const assignment = await prisma.candidateTagAssignment.findUnique({
        where: { candidateId_tagId: { candidateId: p.data.id, tagId: p.data.tagId } },
      });
      if (!assignment) {
        return reply.status(404).send(fail('NOT_FOUND', '부여된 태그를 찾을 수 없습니다'));
      }

      await prisma.candidateTagAssignment.delete({
        where: { candidateId_tagId: { candidateId: p.data.id, tagId: p.data.tagId } },
      });
      return reply.status(204).send();
    },
  );
}
