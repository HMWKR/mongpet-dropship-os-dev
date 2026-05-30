/**
 * Watermark Detection API — R18-4 P2-6 (이준혁, 2026-05-24).
 *
 * 도매처 이미지에 워터마크/도매처 로고/저작권 텍스트가 박혀 있는지 감지하는 라우트.
 *
 * **벤치마크** (사용자 명세):
 *   - Image Copyright Checker (도매 이미지 워터마크 자동 감지 SaaS)
 *   - PicDefense (DMCA Defense Kit 의 사전 검수)
 *
 * **라우트 2종**:
 *   - POST /admin/watermark-detect              — 단일 이미지 워터마크 감지 (URL + 옵션 candidateId)
 *   - GET  /admin/watermark-detect?candidateId= — 후보의 모든 워터마크 감지 결과 조회
 *
 * **보안 정책** (image-search.ts 와 동일 패턴):
 *   - 전 라우트 authenticate.
 *   - POST/GET: requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *   - SEC-01: candidateId 명시 시 workspace 스코프 검증 (run.workspaceId 간접).
 *   - SEC-02: workspaceId 는 JWT 고정 — body 위조 영향 0.
 *
 * **18 lock #4 자동 가드**:
 *   - 워터마크 감지 시 candidate.product.imageRightsStatus 자동 'UNCLEAR' 강제.
 *   - 이미 UNCLEAR 면 멱등 no-op (운영자 검수 결과 보존).
 *
 * **자기합리화 회피**:
 *   "auto-detect BG job 있으니 라우트 불필요" 차단 — 운영자가 *수동 재검사* 또는 *외부 이미지 검사* 시
 *   라우트 필요. BG job 은 sourcing run 시점, 라우트는 *임의 시점* 운영자 액션.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { getWatermarkDetector } from '../lib/cv/watermark-factory.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// ─────────────────────────────────────────────────────────────────────────────
// Zod 스키마
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /admin/watermark-detect — 워터마크 감지 입력.
 *
 * - imageUrl 필수 — 외부 또는 내부 URL.
 * - candidateId 옵셔널 — 명시 시 SEC-01 workspace 검증 + DB 영속 (WatermarkDetectionResult upsert)
 *   + 감지 시 imageRightsStatus 'UNCLEAR' 강등. 미명시 시 *진단만* 반환 (DB 영속 없음).
 */
const detectBodySchema = z.object({
  imageUrl: z.string().url().max(1000),
  candidateId: z.string().uuid().optional(),
});

const listQuerySchema = z.object({
  candidateId: z.string().uuid(),
});

// ─────────────────────────────────────────────────────────────────────────────
// 라우트 등록
// ─────────────────────────────────────────────────────────────────────────────

export async function watermarkDetectRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  /**
   * POST /admin/watermark-detect — 단일 이미지 워터마크 감지.
   *
   * 흐름:
   *   1. body 검증 (imageUrl 필수, candidateId 옵셔널).
   *   2. candidateId 명시 시 SEC-01 workspace 검증.
   *   3. 어댑터 호출 → 감지 결과.
   *   4. candidateId 명시 시:
   *      a. WatermarkDetectionResult upsert (멱등성).
   *      b. hasWatermark=true 시 product.imageRightsStatus 'UNCLEAR' 강제.
   *   5. 결과 반환 (hasWatermark / confidence / detectedRegions / model).
   */
  fastify.post(
    '/',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const b = detectBodySchema.safeParse(request.body);
      if (!b.success) {
        const firstIssue = b.error.issues[0];
        const fieldPath = firstIssue?.path?.join('.') ?? 'body';
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `본문 필드 "${fieldPath}" 오류`));
      }
      const { imageUrl, candidateId } = b.data;
      const workspaceId = request.authUser!.workspaceId;

      // candidateId 명시 시 SEC-01 — workspace 검증.
      let candidate: { id: string; product: unknown } | null = null;
      if (candidateId) {
        try {
          candidate = await prisma.sourcingCandidate.findFirst({
            where: { id: candidateId, run: { workspaceId } },
            select: { id: true, product: true },
          });
        } catch (err) {
          fastify.log.warn(
            { err, candidateId, workspaceId },
            'watermark-detect: candidate findFirst 실패',
          );
          return reply
            .status(500)
            .send(fail('INTERNAL', '후보 조회 중 일시 오류가 발생했습니다'));
        }
        if (!candidate) {
          return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
        }
      }

      // 어댑터 호출 — fail-safe try/catch.
      let result;
      try {
        const detector = getWatermarkDetector();
        result = await detector.detect(imageUrl);
      } catch (err) {
        fastify.log.error({ err, imageUrl }, 'watermark-detect: detector 실패');
        return reply
          .status(500)
          .send(fail('INTERNAL', '워터마크 감지 중 일시 오류가 발생했습니다'));
      }

      // candidateId 명시 시 DB 영속 + 권리 강등.
      if (candidateId && candidate) {
        try {
          await prisma.watermarkDetectionResult.upsert({
            where: {
              candidateId_imageUrl: {
                candidateId: candidate.id,
                imageUrl,
              },
            },
            create: {
              candidateId: candidate.id,
              imageUrl,
              hasWatermark: result.hasWatermark,
              confidence: result.confidence,
              detectedRegions: result.detectedRegions as unknown as Prisma.InputJsonValue,
              model: result.model,
            },
            update: {
              hasWatermark: result.hasWatermark,
              confidence: result.confidence,
              detectedRegions: result.detectedRegions as unknown as Prisma.InputJsonValue,
              model: result.model,
            },
          });
        } catch (err) {
          fastify.log.warn(
            { err, candidateId: candidate.id, imageUrl },
            'watermark-detect: upsert 실패 (감지 결과는 반환)',
          );
          // upsert 실패는 응답 차단 안 함 — 감지 결과는 운영자에게 반환.
        }

        // 18 lock #4 자동 가드 — hasWatermark=true 시 imageRightsStatus 'UNCLEAR' 강제.
        if (result.hasWatermark) {
          try {
            const product = (candidate.product as Record<string, unknown> | null) ?? {};
            const currentStatus = product.imageRightsStatus as string | undefined;
            if (currentStatus !== 'UNCLEAR') {
              await prisma.sourcingCandidate.update({
                where: { id: candidate.id },
                data: {
                  product: {
                    ...product,
                    imageRightsStatus: 'UNCLEAR',
                  } as unknown as Prisma.InputJsonValue,
                },
              });
            }
          } catch (err) {
            fastify.log.warn(
              { err, candidateId: candidate.id },
              'watermark-detect: imageRightsStatus 강등 실패',
            );
          }
        }
      }

      return sendSuccess(reply, {
        hasWatermark: result.hasWatermark,
        confidence: result.confidence,
        detectedRegions: result.detectedRegions,
        model: result.model,
        candidateId: candidateId ?? null,
        // 운영자 UX 가이드 — 감지 시 rightsAction='REVIEW' / 미감지 시 'OK'.
        rightsAction: result.hasWatermark ? 'REVIEW' : 'OK',
      });
    },
  );

  /**
   * GET /admin/watermark-detect?candidateId= — 후보의 모든 워터마크 감지 결과 조회.
   *
   * 운영자가 후보 상세 페이지에서 "이미 감지된 워터마크 표시" 시 호출.
   *   - candidateId 워크스페이스 검증.
   *   - 해당 후보의 WatermarkDetectionResult 전체 (createdAt DESC) 반환.
   */
  fastify.get(
    '/',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const q = listQuerySchema.safeParse(request.query);
      if (!q.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', 'candidateId 필수'));
      }
      const { candidateId } = q.data;
      const workspaceId = request.authUser!.workspaceId;

      // SEC-01 — workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: candidateId, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      const results = await prisma.watermarkDetectionResult.findMany({
        where: { candidateId },
        orderBy: { createdAt: 'desc' },
      });

      // 통계 요약 — 운영자 UI 우측 사이드바.
      const total = results.length;
      const detected = results.filter((r) => r.hasWatermark).length;
      const ratio = total > 0 ? detected / total : 0;

      return sendSuccess(reply, {
        candidateId,
        results,
        summary: {
          total,
          detected,
          ratio: Math.round(ratio * 1000) / 1000,
        },
      });
    },
  );
}
