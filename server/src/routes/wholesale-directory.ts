/**
 * Wholesale Directory API — R19-3 P2 (송민호, 2026-05-24).
 *
 * **gap-analysis R12 (김나현)** — 셀러나우 벤치마크. 국내/해외 도매 사이트 800+ 메타 archive.
 *
 * 운영자가 도매 어댑터로 잡히지 않는 카테고리/소재지의 신규 도매처를 *디렉토리 검색* 으로 발견 →
 * Custom Sourcing Request (R14 NEW-1) 발송 → 견적 → 후보 진입 alt-channel.
 *
 * **라우트 (2종)**:
 *   - GET  /wholesale-directory          : 디렉토리 검색 (OPERATOR 이상)
 *   - POST /admin/wholesale-directory    : 항목 추가 (Owner only)
 *
 * **보안 정책**:
 *   - 전 라우트 authenticate.
 *   - GET   : OPERATOR 이상 — 일상 검색 작업. 전역(workspaceId NULL) + 워크스페이스 사설 양립.
 *   - POST  : Owner only — 시드 무결성 보호. workspaceId 는 항상 JWT 고정 (전역 등록 차단).
 *   - SEC-01: 워크스페이스 사설 항목은 호출자 workspace 한정 (전역은 모든 워크스페이스 공통 노출).
 *
 * **자기합리화 회피**:
 *   "OPERATOR 가 전역 추가 가능" 차단 — 800+ 시드 디렉토리 무결성은 Owner 검증 영역.
 *   "단일 categoryPath String 필드로 충분" 차단 — cross-category 도매처 표현 불가.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';

// RBAC 매트릭스.
const VIEWER_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const OWNER_ROLES = ['OWNER'] as const;

// 상수 정책.
const MAX_NAME_LENGTH = 200;
const MAX_WEBSITE_LENGTH = 500;
const MAX_PHONE_LENGTH = 200;
const MAX_LIST_LIMIT = 100;
const MAX_CATEGORY_DEPTH = 5;
const MAX_CATEGORY_PATHS = 10;

// ─────────────────────────────────────────────────────────────────────────────
// Zod 스키마
// ─────────────────────────────────────────────────────────────────────────────

const listQuerySchema = z.object({
  /** 카테고리 부분 매칭 — categoryPath JSONB 의 임의 위치에 포함되면 매칭. */
  category: z.string().min(1).max(100).optional(),
  /** ISO 3166-1 alpha-2 국가 코드 (KR/CN/US/...). */
  country: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/, '대문자 2자 국가 코드')
    .optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(MAX_LIST_LIMIT).default(20),
  /** 검증 완료 항목만 노출 옵션. */
  verifiedOnly: z.coerce.boolean().default(false),
});

const createBodySchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  /** 카테고리 hierarchy — string[][] 형식, 각 hierarchy 최대 5단계. */
  categoryPath: z
    .array(z.array(z.string().min(1).max(100)).max(MAX_CATEGORY_DEPTH))
    .max(MAX_CATEGORY_PATHS)
    .default([]),
  countryCode: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/, '대문자 2자 국가 코드'),
  website: z.string().url().max(MAX_WEBSITE_LENGTH),
  phone: z.string().max(MAX_PHONE_LENGTH).optional(),
  /** 운영자가 즉시 검증 완료 표기 시 (default false = 미검증). */
  verified: z.boolean().default(false),
  metadata: z.record(z.unknown()).default({}),
});

// ─────────────────────────────────────────────────────────────────────────────
// 라우트 등록
// ─────────────────────────────────────────────────────────────────────────────

export async function wholesaleDirectoryRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  /**
   * GET /wholesale-directory — 디렉토리 검색.
   *
   * 정책:
   *   - 전역(workspaceId NULL) + 워크스페이스 사설(workspaceId=JWT) 양립 OR 매칭.
   *   - category / country / verifiedOnly 선택 필터.
   *   - 페이지네이션 + count.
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
      const { category, country, page, limit, verifiedOnly } = q.data;
      const workspaceId = request.authUser!.workspaceId;

      // SEC-01 — 전역(NULL) + 워크스페이스 사설 양립.
      const where: Prisma.WholesaleDirectoryEntryWhereInput = {
        OR: [{ workspaceId: null }, { workspaceId }],
        ...(country !== undefined ? { countryCode: country } : {}),
        ...(verifiedOnly ? { verifiedAt: { not: null } } : {}),
      };

      const [allItems, total] = await Promise.all([
        prisma.wholesaleDirectoryEntry.findMany({
          where,
          orderBy: [{ verifiedAt: 'desc' }, { createdAt: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.wholesaleDirectoryEntry.count({ where }),
      ]);

      // category 필터 — JSONB hierarchy 부분 매칭 (Prisma JsonFilter 한계 → 후처리).
      //   categoryPath: [["펫의류","강아지옷"]] 에서 "강아지옷" 검색 시 매칭.
      //   자기합리화 회피: "DB string_contains 만으로 충분" 차단 — JSONB 다중 hierarchy 의미 보존 필요.
      const items = category !== undefined
        ? (allItems as Array<{ categoryPath: unknown }>).filter((entry) => {
            const paths = entry.categoryPath;
            if (!Array.isArray(paths)) return false;
            return paths.some(
              (hierarchy) =>
                Array.isArray(hierarchy) &&
                hierarchy.some((segment) => typeof segment === 'string' && segment.includes(category)),
            );
          })
        : allItems;

      return sendPaginated(reply, items, total, page, limit);
    },
  );

  /**
   * POST /admin/wholesale-directory — 항목 추가 (Owner only).
   *
   * 정책:
   *   - workspaceId 항상 JWT 고정 — 전역(NULL) 추가 차단 (시드 무결성 보호).
   *   - verified=true 시 verifiedAt=now() 영속.
   */
  fastify.post(
    '/',
    { preHandler: requireRole(...OWNER_ROLES) },
    async (request, reply) => {
      const b = createBodySchema.safeParse(request.body);
      if (!b.success) {
        const firstIssue = b.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'body';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류`));
      }
      const { name, categoryPath, countryCode, website, phone, verified, metadata } = b.data;
      const workspaceId = request.authUser!.workspaceId;

      const created = await prisma.wholesaleDirectoryEntry.create({
        data: {
          workspaceId, // SEC-02: 항상 JWT 고정 (전역 NULL 영속 차단).
          name,
          categoryPath: categoryPath as Prisma.InputJsonValue,
          countryCode,
          website,
          ...(phone !== undefined ? { phone } : {}),
          ...(verified ? { verifiedAt: new Date() } : {}),
          metadata: metadata as Prisma.InputJsonValue,
        },
      });

      return sendCreated(reply, created);
    },
  );
}
