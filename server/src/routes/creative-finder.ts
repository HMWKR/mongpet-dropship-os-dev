/**
 * AI Creative Finder 라우트 — Minea AI Creative Finder 벤치마크.
 *
 * **R23-3 NEW-9 (2026-05-24, 송민호)** — gap-analysis-r12 §9-B NEW-10.
 *
 * 단일 라우트:
 *   POST /admin/creative-finder/recommend
 *     body: { candidateId, channels?: AdSource[] }
 *     → matched ExternalAdSnapshot N건 + AI 추천 카피 시안.
 *
 * 보안 정책:
 *   - authenticate 필수.
 *   - OPERATOR 이상 (일상 영감 탐색 작업).
 *   - SEC-01: candidate 와 광고 모두 호출자 workspace 한정.
 *
 * 동작:
 *   ① candidateId → SourcingCandidate 조회 (workspace 검증을 위해 run 통한 격리).
 *   ② channels 필터 + 동 워크스페이스의 ExternalAdSnapshot 풀에서 매칭 후보 조회.
 *   ③ 각 광고에 대해 calculateSimilarity() 계산 → similarity DESC top 5.
 *   ④ MockCreativeFinderAdapter.generate() 호출 → suggestedCopy/suggestedHashtags/rationale.
 *   ⑤ 응답: { matchedAds, suggestedCopy, suggestedHashtags, rationale }.
 *
 * 자기합리화 회피:
 *   - "AI Creative Finder 는 P2 라 별 PR 가능" 차단 — gap-analysis-r12 §9-B 명시 P2 잔여.
 *     본 PR 에서 모델 + 라우트 + 어댑터 인터페이스 모두 마련 (R24 FE 의제).
 *   - "Cosine similarity 가 더 정확" 차단 — 임베딩 인프라 미가동 단계 (R13-3 ImageEmbedding 별 PR).
 *     keyword overlap + velocity + aiScore 가중 합 산식이 현 단계 충분 정합.
 */

import type { FastifyInstance } from 'fastify';
import type { AdSource, Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { MockCreativeFinderAdapter } from '../lib/creative-finder/mock.js';
import { calculateSimilarity, type AdSnapshotForMatch } from '../lib/creative-finder/match.js';
import type { CreativeFinderAdapter, MatchedAd } from '../lib/creative-finder/types.js';

const VIEWER_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

const AD_CHANNEL_ENUM = ['FACEBOOK', 'INSTAGRAM', 'THREADS', 'TIKTOK', 'PINTEREST'] as const;

/** Top-N matched ads — 너무 많이 보여주면 LLM rationale 토큰 폭증 + UX 노이즈. */
const TOP_N_MATCHES = 5;

const recommendBodySchema = z.object({
  candidateId: z.string().uuid(),
  channels: z.array(z.enum(AD_CHANNEL_ENUM)).max(5).optional(),
});

/**
 * LLM 어댑터 팩토리 — 현 단계는 항상 Mock.
 *
 * 향후 PR 에서 env `CREATIVE_FINDER_ADAPTER_MODE=live` 분기 + OpenAI/Claude factory 추가.
 */
function getCreativeFinderAdapter(): CreativeFinderAdapter {
  return new MockCreativeFinderAdapter();
}

export async function creativeFinderRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // ─── POST /recommend — 후보 + 광고 매칭 + AI 추천 카피 (OPERATOR 이상) ───────
  fastify.post(
    '/recommend',
    { preHandler: requireRole(...VIEWER_ROLES) },
    async (request, reply) => {
      const b = recommendBodySchema.safeParse(request.body);
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
      const { candidateId, channels } = b.data;

      // SEC-01 — candidate 가 호출자 workspace 의 run 소속인지 검증.
      // candidate 는 workspaceId 직접 컬럼이 아니라 run 을 통한 격리.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: candidateId, run: { workspaceId: request.authUser!.workspaceId } },
        select: { id: true, product: true, pricing: true },
      });
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }

      // 매칭 후보 풀 — 동 워크스페이스의 활성 광고 (limit 50 — 매칭 산식 비용 가드).
      const where: Prisma.ExternalAdSnapshotWhereInput = {
        workspaceId: request.authUser!.workspaceId,
        isActive: true,
        ...(channels && channels.length > 0
          ? { source: { in: channels as AdSource[] } }
          : {}),
      };
      const adsRaw = await prisma.externalAdSnapshot.findMany({
        where,
        select: {
          id: true,
          source: true,
          advertiserName: true,
          payload: true,
          metrics: true,
          aiScore: true,
          categoryPath: true,
        },
        orderBy: [{ aiScore: 'desc' }, { firstSeenAt: 'desc' }],
        take: 50,
      });

      // 유사도 계산 + Top-N 선택.
      const productJson = (candidate.product as Record<string, unknown>) ?? {};
      const matchedAds: MatchedAd[] = adsRaw
        .map((ad) => {
          const adForMatch: AdSnapshotForMatch = {
            id: ad.id,
            source: ad.source,
            advertiserName: ad.advertiserName,
            payload: (ad.payload as Record<string, unknown>) ?? {},
            metrics: (ad.metrics as Record<string, unknown>) ?? {},
            aiScore: ad.aiScore,
            categoryPath: ad.categoryPath,
          };
          const similarity = calculateSimilarity(productJson, adForMatch);
          const payload = (ad.payload as { copy?: string; imageUrl?: string }) ?? {};
          return {
            adSnapshotId: ad.id,
            source: ad.source,
            advertiserName: ad.advertiserName,
            copy: payload.copy ?? '',
            imageUrl: payload.imageUrl ?? '',
            aiScore: ad.aiScore ?? 0,
            similarity: Math.round(similarity * 1000) / 1000,
          } as MatchedAd;
        })
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, TOP_N_MATCHES);

      // LLM 어댑터 호출 — Mock 결정적 결과.
      const adapter = getCreativeFinderAdapter();
      const llmOut = await adapter.generate({
        candidate: {
          id: candidate.id,
          product: productJson,
          pricing: (candidate.pricing as Record<string, unknown>) ?? {},
        },
        matchedAds,
      });

      return sendSuccess(reply, {
        matchedAds,
        suggestedCopy: llmOut.suggestedCopy,
        suggestedHashtags: llmOut.suggestedHashtags,
        rationale: llmOut.rationale,
      });
    },
  );
}
