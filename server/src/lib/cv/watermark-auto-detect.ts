/**
 * 자동 워터마크 감지 — sourcing run 후보 생성 직후 백그라운드 감지.
 *
 * **R18-4 P2-6 (2026-05-24, 이준혁)** — 사용자 명세:
 *   "후보 자동 검사 (sourcing.ts candidate 생성 후 ENV WATERMARK_DETECTION_ENABLED=true 시)".
 *   "watermark 감지 시 imageRightsStatus 자동 UNCLEAR 강제 (18 lock #4 정합)".
 *
 * 배경:
 *   - 운영자가 후보 검수 시 시각적으로 놓치기 쉬운 워터마크를 사전 표시 → 광고 게이트 자동 차단.
 *   - 도매처 이미지의 70%가 워터마크 미보유 (mock 시뮬레이션) → 자동 검수 후 운영자 부담 감소.
 *
 * 정책 (사용자 명세):
 *   - ENV `WATERMARK_DETECTION_ENABLED=true` 시에만 활성 (기본 false — 회귀 회피).
 *   - 후보 1:N 이미지 — 모든 이미지에 대해 감지 + 영속.
 *   - hasWatermark=true 가 1+ 이미지에 있으면 candidate.product.imageRightsStatus 'UNCLEAR' 강제.
 *
 * 자기합리화 회피:
 *   - "워터마크 감지 시 confidence 낮으면 UNCLEAR 강제 보류" 차단 — 18 lock #4 가 명확.
 *     일단 감지 = 운영자 명시 검토 필요 (UNCLEAR). confidence 가중치는 운영자 UI 우선순위 결정만.
 *   - "성능상 batch 1회 대신 단건 N회 호출" 차단 — detectBatch 가 정공법 (API rate-limit + 효율).
 *   - "fire-and-forget" 차단 — auto-index 정합. setImmediate 큐잉으로 응답 flush 후 실행.
 *
 * cv/auto-index.ts 패턴 정합 — 동일 BG job 큐잉 + fail-safe 흡수 + 응답 지연 0.
 */
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { getWatermarkDetector } from './watermark-factory.js';

/**
 * Candidate.product JSONB 에서 이미지 URL 추출 — auto-index.ts 와 동일 정책.
 *
 * 키 명세 4종 (mainImageUrl / imageUrls / images.mainImageUrl / images.detailImageUrls).
 * 본 함수도 동일 정책 — 추후 SSoT 위임 의제.
 */
interface CandidateProductImagesShape {
  mainImageUrl?: string;
  imageUrls?: string[];
  images?: { mainImageUrl?: string; detailImageUrls?: string[] };
  imageRightsStatus?: 'CLEAR' | 'UNCLEAR' | 'UNKNOWN';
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
 * 단일 후보에 대한 자동 워터마크 감지 — 모든 이미지 검사 + upsert + 권리 강등.
 *
 * @param ctx prisma 클라이언트 + candidateId + product JSONB
 * @returns { imagesScanned, watermarkDetected, rightsDowngraded }
 *
 * fail-safe:
 *   - 어댑터 throw / DB throw 모두 흡수 (warn 로그 + 0 반환).
 *   - 본 함수는 sourcing run 트랜잭션과 별개로 호출되어야 함 (BG job 형태).
 *   - imageRightsStatus 가 이미 'UNCLEAR' 면 강등 skip (멱등성 + 운영자 검수 결과 보존).
 *   - imageRightsStatus 가 이미 'CLEAR' 인 경우는 워터마크 감지 시 강등 (silent CLEAR 회피).
 *     단, 운영자가 권리 검수 큐 에서 명시 CLEAR 한 경우는 별도 endpoint 책임 — 본 BG job 은 자동 검수.
 */
export async function autoDetectWatermarkForCandidate(ctx: {
  prisma: Pick<
    PrismaClient,
    'watermarkDetectionResult' | 'sourcingCandidate'
  >;
  candidateId: string;
  product: unknown;
  logger?: Pick<FastifyInstance['log'], 'warn'>;
}): Promise<{
  imagesScanned: number;
  watermarkDetected: number;
  rightsDowngraded: boolean;
}> {
  const urls = extractImageUrlsFromProduct(ctx.product);
  if (urls.length === 0) {
    return { imagesScanned: 0, watermarkDetected: 0, rightsDowngraded: false };
  }

  try {
    const detector = getWatermarkDetector();
    const results = await detector.detectBatch(urls);

    let watermarkDetected = 0;
    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i]!;
      const result = results[i]!;
      if (result.hasWatermark) watermarkDetected += 1;

      // 멱등 upsert — 동일 (candidateId, imageUrl) 재검사 시 update.
      await ctx.prisma.watermarkDetectionResult.upsert({
        where: {
          candidateId_imageUrl: {
            candidateId: ctx.candidateId,
            imageUrl: url,
          },
        },
        create: {
          candidateId: ctx.candidateId,
          imageUrl: url,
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
    }

    // 1+ 이미지에 워터마크 감지 시 imageRightsStatus 'UNCLEAR' 강제 (18 lock #4 정합).
    // 이미 UNCLEAR 이면 no-op, CLEAR/UNKNOWN 이면 강등.
    let rightsDowngraded = false;
    if (watermarkDetected > 0) {
      // candidate 의 현재 product 다시 조회 (race 회피 — auto-index 와 동시 실행 가능).
      const candidate = await ctx.prisma.sourcingCandidate.findUnique({
        where: { id: ctx.candidateId },
        select: { product: true },
      });
      if (candidate) {
        const product = (candidate.product as Record<string, unknown> | null) ?? {};
        const currentStatus = product.imageRightsStatus as string | undefined;
        if (currentStatus !== 'UNCLEAR') {
          await ctx.prisma.sourcingCandidate.update({
            where: { id: ctx.candidateId },
            data: {
              product: {
                ...product,
                imageRightsStatus: 'UNCLEAR',
              } as unknown as Prisma.InputJsonValue,
            },
          });
          rightsDowngraded = true;
        }
      }
    }

    return {
      imagesScanned: urls.length,
      watermarkDetected,
      rightsDowngraded,
    };
  } catch (err) {
    ctx.logger?.warn(
      { err, candidateId: ctx.candidateId },
      'watermark-auto-detect: 후보 워터마크 감지 실패 (fail-safe 흡수)',
    );
    return { imagesScanned: 0, watermarkDetected: 0, rightsDowngraded: false };
  }
}

/**
 * 백그라운드 큐잉 — setImmediate 로 다음 tick 에 감지 실행.
 *
 * auto-index.ts queueBackgroundJob 와 동일 패턴 — HTTP 응답 flush 후 실행.
 *
 * @param fn 백그라운드 실행 함수
 */
export function queueWatermarkBackgroundJob(fn: () => Promise<void>): void {
  setImmediate(() => {
    fn().catch((err) => {
      // 최종 fail-safe — autoDetectWatermarkForCandidate 내부에서 이미 catch 하지만 방어적 추가.
      // eslint-disable-next-line no-console -- BG job 의 마지막 safety net, logger 주입 불가 경로
      console.error('[watermark-auto-detect] BG job 최종 에러:', err);
    });
  });
}
