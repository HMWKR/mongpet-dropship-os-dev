/**
 * 자동 ImageEmbedding 인덱싱 — sourcing run 후보 생성 직후 백그라운드 임베딩.
 *
 * **R16-4 (2026-05-24, 이준혁)** — gap-analysis R15-2 "다음" 항목 NEW-7 자동화.
 *
 * 배경: 운영자가 후보 생성 후 Magic Search 사용 시점에 인덱싱이 안 되어 있으면 결과 0건.
 *   현재 정책: 운영자가 수동 `POST /image-search/index-candidate/:id` 호출 필요 — UX 부담.
 *   목표: 후보 생성 직후 자동 임베딩 → 운영자 첫 검색 시점에 결과 표시.
 *
 * 정책 (사용자 명세 R16-4):
 *   - ENV `AUTO_INDEX_EMBEDDINGS=true` 시에만 활성 (기본 false — 회귀 회피).
 *   - 백그라운드 job 형태 — sourcing run 응답 지연 최소화.
 *   - 실패 흡수 — 임베딩 실패가 sourcing run 자체 차단 X (fail-safe).
 *
 * 구현 결정 — BullMQ/Redis 미사용:
 *   ① 현재 단계는 mock 어댑터 (외부 API 호출 0) — 동기 처리도 빠름 (수십 ms).
 *   ② BullMQ 도입 시 Redis 의존 + 워커 프로세스 분리 — MVP 단계 과잉.
 *   ③ Node.js `setImmediate` 로 *마이크로 백그라운드* — 응답은 이미 반환 후 비동기 실행.
 *   ④ 자기합리화 회피: "setImmediate 는 진짜 BG job 아니라 무의미" 차단 —
 *      sourcing run 응답을 차단하지 않는 게 목적 (사용자 명세 "응답 지연 최소화") 충족.
 *      Redis 워커는 R17+ 의제 (`docs/integration/image-magic-search.md` §6).
 *
 * 자기합리화 회피: "envFlag 없으면 안 하면 됨" 차단 — 미설정 default false 가 *명시 회귀 안전* 정공법.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { MockImageEmbeddingAdapter } from './mock.js';

/**
 * ENV `AUTO_INDEX_EMBEDDINGS=true` 활성 여부.
 *
 * 정확히 'true' 문자열만 활성 — 'false'/'1'/'yes' 등은 비활성 (오인 회피).
 * R15-3 ENRICHMENT_ENABLED 패턴 정합.
 */
export function isAutoIndexEnabled(): boolean {
  return process.env.AUTO_INDEX_EMBEDDINGS === 'true';
}

/**
 * Candidate.product JSONB 에서 이미지 URL 추출 (sourcing.ts/image-search.ts 와 동일 로직 중복 회피).
 *
 * @param product Candidate.product JSONB
 * @returns 이미지 URL 배열 (중복 제거, 빈 문자열 제거)
 *
 * 정합 정책: image-search.ts 의 extractImageUrls 와 동일 — 키 명세 4종 (mainImageUrl / imageUrls /
 *   images.mainImageUrl / images.detailImageUrls). 본 함수도 동일 정책 — 추후 SSoT 위임 의제.
 */
interface CandidateProductImagesShape {
  mainImageUrl?: string;
  imageUrls?: string[];
  images?: { mainImageUrl?: string; detailImageUrls?: string[] };
}

function extractImageUrlsFromProduct(product: unknown): string[] {
  const p = (product ?? {}) as CandidateProductImagesShape;
  const urls: string[] = [];
  if (p.mainImageUrl) urls.push(p.mainImageUrl);
  if (Array.isArray(p.imageUrls)) {
    urls.push(...p.imageUrls.filter((u): u is string => typeof u === 'string'));
  }
  if (p.images?.mainImageUrl) urls.push(p.images.mainImageUrl);
  if (Array.isArray(p.images?.detailImageUrls)) {
    urls.push(...p.images.detailImageUrls.filter((u): u is string => typeof u === 'string'));
  }
  return Array.from(new Set(urls.filter((u) => u && u.length > 0)));
}

/**
 * 단일 후보에 대한 자동 인덱싱 — 이미지 URL 임베딩 후 upsert.
 *
 * @param ctx prisma 클라이언트 + workspaceId + candidateId + product JSONB
 * @returns 인덱싱된 이미지 수 (실패는 0)
 *
 * fail-safe:
 *   - 어댑터 throw / DB throw 모두 흡수 (warn 로그 + 0 반환).
 *   - 본 함수는 sourcing run 트랜잭션과 별개로 호출되어야 함 (BG job 형태).
 */
export async function autoIndexCandidate(ctx: {
  prisma: Pick<PrismaClient, 'imageEmbedding'>;
  workspaceId: string;
  candidateId: string;
  product: unknown;
  logger?: Pick<FastifyInstance['log'], 'warn'>;
}): Promise<number> {
  const urls = extractImageUrlsFromProduct(ctx.product);
  if (urls.length === 0) {
    return 0;
  }

  try {
    const adapter = new MockImageEmbeddingAdapter();
    const vectors = await adapter.embedBatch(urls);
    let indexed = 0;
    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i]!;
      const vec = vectors[i]!;
      // 멱등 upsert — image-search.ts 의 index-candidate 와 동일 정책.
      await ctx.prisma.imageEmbedding.upsert({
        where: {
          targetType_targetId_imageUrl: {
            targetType: 'candidate',
            targetId: ctx.candidateId,
            imageUrl: url,
          },
        },
        create: {
          workspaceId: ctx.workspaceId,
          targetType: 'candidate',
          targetId: ctx.candidateId,
          imageUrl: url,
          embedding: vec as unknown as Prisma.InputJsonValue,
          model: adapter.model,
        },
        update: {
          embedding: vec as unknown as Prisma.InputJsonValue,
          model: adapter.model,
        },
      });
      indexed += 1;
    }
    return indexed;
  } catch (err) {
    ctx.logger?.warn(
      { err, workspaceId: ctx.workspaceId, candidateId: ctx.candidateId },
      'auto-index: 후보 인덱싱 실패 (fail-safe 흡수)',
    );
    return 0;
  }
}

/**
 * 백그라운드 큐잉 — setImmediate 로 다음 tick 에 인덱싱 실행.
 *
 * 정합: Node.js setImmediate 는 I/O 이벤트 처리 후 실행 → HTTP 응답 flush 후 동작.
 *   응답 지연 0 (응답은 setImmediate 등록 즉시 반환 가능).
 *
 * **자기합리화 회피**: "fire-and-forget Promise 도 동일" 차단 — Promise then 은 microtask 큐로
 *   현재 tick 내 실행. setImmediate 는 macrotask 큐 (I/O 처리 후) — 응답 flush 보장.
 *
 * @param fn 백그라운드 실행 함수
 */
export function queueBackgroundJob(fn: () => Promise<void>): void {
  setImmediate(() => {
    fn().catch((err) => {
      // 최종 fail-safe — autoIndexCandidate 내부에서 이미 catch 하지만 방어적 추가.
      // eslint-disable-next-line no-console -- BG job 의 마지막 safety net, logger 주입 불가 경로
      console.error('[auto-index] BG job 최종 에러:', err);
    });
  });
}
