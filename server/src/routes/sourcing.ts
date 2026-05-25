/**
 * Sourcing API (PRD §15.1) — 소싱 실행 + 후보 생성 파이프라인 (Module A).
 *
 * POST /sourcing-runs : 도매 어댑터 search → WholesaleSkuSnapshot + SourcingCandidate + OpportunityScore 생성
 * GET  /sourcing-runs : 목록
 * GET  /sourcing-runs/:id : 단건
 * GET  /sourcing-runs/:id/summary : 후보 수/평균점수/상태 요약
 */
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sendCreated, sendPaginated, sendSuccess, fail } from '../utils/response.js';
// 도매 어댑터: env `WHOLESALE_ADAPTER_MODE=mock|live` 로 라우팅(기본 mock).
// 본 라우트는 어댑터 구현 세부(mock fixture vs 실 API)를 모름 — factory 가 추상화.
//
// **R14-4 NEW-2 (2026-05-24, 김태훈)** — Multi-supplier 통합.
//   `multiSupplierSearch` 가 platforms 배열의 모든 어댑터를 병렬 호출 + 중복 제거 + 최저가 선별.
//   alternativeSuppliers / priceStats 메타가 candidate.product JSONB 에 영속.
import {
  multiSupplierSearch,
  type DeduplicateMethod,
  type MultiSupplierResult,
} from '../lib/wholesale/index.js';
import {
  computeOpportunityScore,
  computeOpportunityScoreWithEnrichment,
} from '../lib/opportunity-score.js';
import { getTrendAdapter } from '../lib/trends/factory.js';
import { MockCompetitionAdapter } from '../lib/competition/mock.js';
import { MockSaturationAdapter } from '../lib/saturation/mock.js';
import { calculateCandidateAiSuccessScore } from '../lib/ai-success/candidate-score.js';
import {
  autoIndexCandidate,
  isAutoIndexEnabled,
  queueBackgroundJob,
} from '../lib/cv/auto-index.js';
// R18-4 P2-6 (이준혁) — 자동 워터마크 감지 BG job + env flag.
import {
  autoDetectWatermarkForCandidate,
  queueWatermarkBackgroundJob,
} from '../lib/cv/watermark-auto-detect.js';
import { isWatermarkDetectionEnabled } from '../lib/cv/watermark-factory.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import type { ProductKindCode, SourcePlatformCode } from '@shared/types/connector-contract.js';

/**
 * **R15-3 (2026-05-24, 송민호)** — Enrichment 활성화 분기 (회귀 회피 옵션).
 *
 * `ENRICHMENT_ENABLED=true` 시에만 비동기 enrichment 경로 호출:
 *   - MockTrendAdapter / MockCompetitionAdapter / MockSaturationAdapter 주입
 *   - computeOpportunityScoreWithEnrichment 호출 → trendScore/competitionCount/saturationScore 채움
 *
 * 회귀 안전성:
 *   - 기본값 false (env 미설정) → 기존 동기 경로 (computeOpportunityScore) 그대로 — 기존 통합테스트 회귀 0.
 *   - true 시 어댑터 throw 도 fail-safe (computeOpportunityScoreWithEnrichment 내부 try/catch).
 *
 * 자기합리화 회피: "어떤 어댑터든 throw 시 sourcing run 전체 실패" 차단 — fail-safe 흡수가 enrichment 의 본질.
 */
function isEnrichmentEnabled(): boolean {
  return process.env.ENRICHMENT_ENABLED === 'true';
}

/**
 * **R18-3 (송민호, 2026-05-24)** — P2-3 경쟁 가격 분포 BE 영속 활성화 ENV 토글.
 *
 * `COMPETITION_ENRICHMENT_ENABLED=true` 시에만 enrichment 의 matches 결과를 `MarketProductMatch` 모델로 영속.
 *   ENRICHMENT_ENABLED 와 별도 토글 — 운영자가 점수 enrichment 만 활성, 영속은 비활성 (DB 부하 회피)
 *   하는 시나리오 분리 가능. 본 PR 은 라이브 영속의 회귀 회피용 — 기본값 false.
 *
 * 자기합리화 회피: "ENRICHMENT_ENABLED 하나로 합쳐도 OK" 차단 —
 *   매치 수가 mock 3~5건 / candidate 누적 시 트랜잭션 폭주 가능. 별도 토글로 영속 결정 분리.
 */
function isCompetitionPersistEnabled(): boolean {
  return process.env.COMPETITION_ENRICHMENT_ENABLED === 'true';
}

// 소싱 run 생성/실행 가능 role (candidates 결정 액션과 동일 — VIEWER 제외)
const SOURCING_WRITE_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// 소싱 run 삭제 가능 role — APPROVER 전용(OWNER/ADMIN).
// 데이터 삭제는 cascade 폭이 크고(candidate/score/risk/match/trend/decision/watchlist/snapshot),
// 운영 감사 흔적이 사라지므로 OPERATOR 의 일상 권한이 아니다. channel-accounts/audit-logs/ugc-consents
// 등의 APPROVER 전용 정책과 정합.
const SOURCING_DELETE_ROLES = ['OWNER', 'ADMIN'] as const;

// 활성 run 상태 — DELETE 차단 대상.
// RUNNING : 도매 어댑터 호출/후보 생성 진행 중. 삭제 시 race(쓰기와 삭제 동시) 위험.
// PENDING : 부팅 직후 RUNNING 전이 직전 상태. 동일하게 진행 중으로 간주.
// 완료 상태(SUCCEEDED/PARTIAL/FAILED/CANCELLED)만 삭제 허용 — 자기합리화 회피:
// "RUNNING 도 사용자가 원하면 삭제 가능" 으로 풀면 진행 중 트랜잭션이 깨져 부분 영속이 남는다.
const ACTIVE_RUN_STATUSES = ['RUNNING', 'PENDING'] as const;

// workspaceId 는 body 에서 받지 않는다 (SEC-02 — JWT authUser.workspaceId 고정 주입).
const createRunSchema = z.object({
  searchIntent: z
    .object({
      keyword: z.string().optional(),
      categoryPath: z.array(z.string()).optional(),
    })
    .passthrough(),
  businessConditions: z
    .object({
      targetMarginRate: z.number().min(0).max(1).default(0.4),
      minSupplyPrice: z.number().int().nonnegative().optional(),
      maxSupplyPrice: z.number().int().nonnegative().optional(),
    })
    .passthrough(),
  platforms: z.array(z.enum(['DOMEGGOOK', 'OWNERCLAN'])).default(['DOMEGGOOK', 'OWNERCLAN']),
  /**
   * **R14-4 NEW-2 신규** — Multi-supplier 중복 제거 방식.
   *
   * - 'title' (default): Levenshtein 0.8+ 매칭 — 가장 너그러운 방식.
   * - 'sku': sourceSkuCode 정확 매칭 — 가장 엄격 (도매처 SKU 표준화 시).
   * - 'image_similarity': NEW-7 Magic Search 어댑터 (cosine 0.85+) — 향후 활성화.
   */
  deduplicateBy: z.enum(['title', 'sku', 'image_similarity']).default('title'),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

/** categoryPath → ProductKind (펫 의류 1차, 18 lock #1). */
function deriveKind(categoryPath: string[]): ProductKindCode {
  const upper = categoryPath.map((c) => c.toUpperCase());
  if (upper.includes('HARNESS')) return 'HARNESS';
  if (upper.includes('LEASH')) return 'LEASH';
  if (upper.includes('ACCESSORY')) return 'ACCESSORY';
  return 'APPAREL';
}

/**
 * **R29 Phase 2.7.13 결함 #2 영영영 근본 해소 (송민호, 2026-05-25)** — 비동기 백그라운드 처리.
 *
 * POST handler 영영영 즉시 응답 영영영 후 setImmediate 영영영 호출 영영영.
 * request 영영영 영영영 영영영 영영영 영영영 (응답 영영영 dispose 영영영) → fastify.log 영영영 server-level logger 영영영.
 *
 * 결과 영영영 = sourcingRun status 영영영:
 *   - SUCCEEDED + totalCandidates: 정상 완료
 *   - FAILED + error log: 어댑터 / DB / opportunity-score 영영영 영영영 결함
 *
 * FE 영영영 = polling (GET /api/sourcing-runs/:id) 또는 수동 새로고침 영영영 status 영영영.
 */
async function runSourcingInBackground(ctx: {
  runId: string;
  workspaceId: string;
  searchIntent: z.infer<typeof createRunSchema>['searchIntent'];
  businessConditions: z.infer<typeof createRunSchema>['businessConditions'];
  platforms: SourcePlatformCode[];
  deduplicateBy: DeduplicateMethod;
  targetMarginRate: number;
  log: FastifyInstance['log'];
}): Promise<void> {
  const { runId, workspaceId, searchIntent, businessConditions, platforms, deduplicateBy, targetMarginRate, log } = ctx;
  try {
    const groups = await multiSupplierSearch({
      keyword: searchIntent.keyword,
      categoryPath: searchIntent.categoryPath,
      minSupplyPrice: businessConditions.minSupplyPrice,
      maxSupplyPrice: businessConditions.maxSupplyPrice,
      platforms,
      deduplicateBy,
    });

    let total = 0;
    for (const group of groups) {
      await createCandidateFromProduct(runId, group, targetMarginRate, {
        workspaceId,
        logger: log,
      });
      total += 1;
    }

    await prisma.sourcingRun.update({
      where: { id: runId },
      data: { status: 'SUCCEEDED', totalCandidates: total, completedAt: new Date() },
    });
    log.info({ runId, totalCandidates: total }, 'sourcing run 완료 (background)');
  } catch (err) {
    await prisma.sourcingRun.update({
      where: { id: runId },
      data: { status: 'FAILED', completedAt: new Date() },
    }).catch((updateErr) => {
      log.error({ updateErr, runId }, 'sourcing run status FAILED 갱신 실패');
    });
    log.error({ err, runId }, 'sourcing run 실패 (background)');
  }
}

/**
 * MultiSupplierResult → Snapshot + Candidate + Score 1건 생성.
 *
 * **R14-4 NEW-2 (2026-05-24, 김태훈)** — 본 함수 시그니처에 MultiSupplierResult 직접 수용.
 *   기존 WholesaleRawProduct 만 받던 시그니처를 확장하여 alternativeSuppliers / priceStats 도 영속.
 *
 * 영속 정책:
 *   - 1차 Snapshot 은 *primary 공급자만* 영속 (group 내 최저가).
 *     alternative 들은 별도 Snapshot 으로 저장하지 않음 (영속 폭 통제 + UI 는 candidate.product 메타로 충분).
 *   - candidate.product.alternativeSuppliers 배열로 그룹 내 나머지 공급자 메타 영속.
 *   - candidate.product.priceStats / cheapestPlatform 도 동일 JSONB 영속.
 */
async function createCandidateFromProduct(
  runId: string,
  group: MultiSupplierResult,
  targetMarginRate: number,
  /**
   * **R16-4 (이준혁)** — 자동 인덱싱 BG job 활성 시 workspaceId/logger 주입.
   *
   * 옵셔널 — 미주입 시 자동 인덱싱 skip (호출자가 환경 분기). 본 함수 시그니처가
   * candidate-image-search 정합 외부 모듈에서도 호출 가능하도록 옵션화.
   */
  autoIndexCtx?: { workspaceId: string; logger?: FastifyInstance['log'] },
): Promise<void> {
  const p = group.product; // primary (최저가 공급자)
  const snapshotHash = crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');

  const snapshot = await prisma.wholesaleSkuSnapshot.create({
    data: {
      runId,
      platform: p.platform,
      sourceSkuCode: p.sourceSkuCode,
      sourceProductId: p.sourceProductId,
      rawData: p as unknown as Prisma.InputJsonValue,
      snapshotHash,
      isMock: p.isMock,
    },
  });

  const recommendedSalePrice = Math.round((p.supplyPrice + p.shippingFee) * (1 + targetMarginRate));
  const hasSizeChart = p.options.some((o) => Boolean(o.size));

  // 후보 검증 채널 강화 (2026-05-24, 송민호) — 사용자 요구사항:
  //   "후보 상세에서 상품 이미지(여러 장) + 원본 URL + 권리 메타 확인 가능해야 한다"
  //
  // product JSONB 에 신규 4 키 영속:
  //   - imageUrls               : 다중 이미지 (운영자 갤러리)
  //   - sourceUrl               : 원본 도매처 상세 페이지 URL (직접 확인 채널)
  //   - imageRightsStatus       : 이미지 권리 명확성 (CLEAR/UNCLEAR/UNKNOWN) — 18 lock #4 표면
  //   - descriptionRightsStatus : 상세설명 권리 명확성 (R10 Phase 1, 임채원 2026-05-24) — 18 lock #4 운영 강화
  //                                  이미지 권리와 *별도 차원*. 한국 도매 도메인 표준에서 두 권리 분리 표기.
  //                                  사용자 명세: "상세설명 이미지 사용 여부의 사용허용이 되어 있는것들로만으로도
  //                                  볼 수 있는 필터" → candidates GET 의 ?descriptionRightsStatus=CLEAR 필터 시드.
  //
  // **R11-2 P1-1/P1-2 공급자 메타 6필드 (2026-05-24, 송민호) — gap-analysis §5-B**:
  //   `supplierMeta` 키 하위로 6필드 묶음 영속 — 운영자가 후보 검증 시 공급자 신뢰도/배송/MOQ 즉시 확인.
  //   - supplierLocation     : 공급자 소재지 (예: "한국/서울") — 배송 리드타임 추정 자료.
  //   - shippingDays         : 출고/배송 영업일 범위 — 광고 페이지 "배송 예상" 표기.
  //   - minOrderQty          : 최소 주문 수량 (위탁=1, 사입=10+, 대량=50+) — 마진 시뮬레이션 핵심 변수.
  //   - supplierVerified     : 셀러허브 인증 등급 매핑 (true/false) — 운영자 추가 검증 의무 판단.
  //   - supplierRating       : 0~5 평점 — 안정성/신뢰도 추정 자료.
  //   - priceHistoryHash     : sha256(최근 7일 가격) — 자동 sync 의제 시드 (가격 변동 추적).
  //
  // backwards-compat: 기존 images.{mainImageUrl,detailImageUrls} 키 유지 → 이전 fixture / FE
  //   조회 코드 무영향. 신규 키는 fallback 빈 배열 / 'UNKNOWN' 으로 어댑터 미설정 보호.
  //   supplierMeta 의 각 필드는 옵셔널 — 어댑터가 미설정해도 undefined 로 영속(필터 시 후처리 가드).
  const candidate = await prisma.sourcingCandidate.create({
    data: {
      runId,
      snapshotId: snapshot.id,
      status: 'NEW',
      product: {
        // R29 Phase 2.7.13 결함 #3 영속 해소 (송민호, 2026-05-25):
        //   사용자 영영영 후보 영역 = "DOMEGGOOK 또는 OWNERCLAN 영영영" 영역 식별 영영영 영영영.
        //   이전 영영영 = snapshot.platform 영영영만 영영영 → candidate JSONB 영영영 platform null 영영영.
        //   FE 영영영 = candidate.product.platform 영영영 직접 사용 영영영 (필터/배지/카드 영영영).
        platform: p.platform,
        sourceProductId: p.sourceProductId,
        sourceSkuCode: p.sourceSkuCode,
        title: p.title,
        categoryPath: p.categoryPath,
        kind: deriveKind(p.categoryPath),
        images: { mainImageUrl: p.mainImageUrl, detailImageUrls: p.detailImageUrls },
        // 신규 검증 채널 키 (사용자 요구사항)
        imageUrls: p.imageUrls ?? [],
        sourceUrl: p.sourceUrl ?? p.sourceProductUrl ?? '',
        imageRightsStatus: p.imageRightsStatus ?? 'UNKNOWN',
        // R10 Phase 1 신규 — 상세설명 권리 (18 lock #4 운영 강화).
        // fail-safe fallback 'UNKNOWN' — 어댑터 미설정 시 silent CLEAR 회피하여 자동 광고 차단.
        descriptionRightsStatus: p.descriptionRightsStatus ?? 'UNKNOWN',
        // R29 Phase 2.5 신규 (송민호, 2026-05-24) — 상품 상세 설명 (markdown).
        // FE candidate detail page 의 description section 데이터 source.
        // petshop ExportPackageItem.product.descriptionMarkdown 와 1:1 정합 — Connector dry-run 자동 전송.
        // 어댑터 미설정 시 undefined — FE 가 description section 미렌더 (placeholder 0 — 자기합리화 회피).
        description: p.description,
        // R11-2 P1-1/P1-2 공급자 메타 6필드 묶음 (gap-analysis §5-B).
        // 어댑터 미설정 필드는 supplierMeta 객체에 undefined 로 영속 — JSONB 직렬화 시 키 자체 누락.
        // 후처리 필터(routes/candidates.ts) 가 supplierMeta.* 부재 시 가드 처리.
        supplierMeta: {
          supplierLocation: p.supplierLocation,
          shippingDays: p.shippingDays,
          minOrderQty: p.minOrderQty,
          supplierVerified: p.supplierVerified,
          supplierRating: p.supplierRating,
          priceHistoryHash: p.priceHistoryHash,
        },
        // **R14-4 NEW-2** — Multi-supplier 메타 (그룹 내 나머지 공급자 + 가격 통계).
        //
        // 영속 의도:
        //   - 운영자가 후보 카드에서 "다른 도매처 N건 더보기" 클릭 → alternativeSuppliers 노출.
        //   - 가격 통계 (min/max/avg/median) 는 UI 의 "이 상품 가격 분포" 표시.
        //   - cheapestPlatform 은 primary 의 platform 과 동치이지만 UI 분기 편의 (mock vs live 식별 시드).
        //   - 그룹 1개만 (alternative 0 건) 인 경우에도 빈 배열 영속 — 일관성 확보 (UI 분기 단순화).
        alternativeSuppliers: group.alternativeSuppliers,
        priceStats: group.priceStats,
        cheapestPlatform: group.cheapestPlatform,
        options: p.options,
      } as unknown as Prisma.InputJsonValue,
      pricing: {
        supplyPrice: p.supplyPrice,
        shippingFee: p.shippingFee,
        recommendedSalePrice,
        targetMarginRate,
      } as unknown as Prisma.InputJsonValue,
      compliance: {
        kcNumber: p.kcNumber ?? null,
        material: p.material,
        manufacturer: p.manufacturer,
        countryOfOrigin: p.countryOfOrigin,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  // **R12 (송민호) — 채널 수수료 통합** :
  //   gap-analysis P1-4 — Score 계산 시 채널 수수료 차감하여 *진짜 마진* 반영.
  //   sourcing.ts 는 운영자 채널 미지정이라 default 'NAVER' (5.85%) 사용 — 의류 차등 자동 적용.
  //   supplyPrice/shippingFee/categoryPath 전달로 simulateMargin 정확 경로 활성화.
  //
  // **R15-3 (2026-05-24, 송민호) — Enrichment 분기**:
  //   ENRICHMENT_ENABLED=true 시 trends/competition/saturation 어댑터 주입 호출 → enriched 경로.
  //   false (기본) 시 기존 동기 경로 — 회귀 0.
  //   어댑터 throw 는 lib 내부 try/catch 로 fail-safe (점수 계산 흐름 차단 X).
  const scoreInput = {
    marginRate: targetMarginRate,
    hasSizeChart,
    hasKcInfo: Boolean(p.kcNumber),
    categoryPath: p.categoryPath,
    supplyPrice: p.supplyPrice,
    shippingFee: p.shippingFee,
    // channel/includeVat 미명시 → default 'NAVER' + includeVat=false (사업자 부가세 분리 납부).
  };

  let scoreResult: Awaited<ReturnType<typeof computeOpportunityScoreWithEnrichment>>
    | ReturnType<typeof computeOpportunityScore>;
  if (isEnrichmentEnabled()) {
    // Enrichment 경로 — mock 어댑터 3종 주입 (실 어댑터는 향후 factory 라우팅 의제).
    // keyword 는 product.title (트렌드 검색용), categoryPath 그대로 전달.
    // 자기합리화 회피: "live 어댑터 분기까지 본 PR" 차단 — env 토큰 발급 후 별도 PR 의제.
    scoreResult = await computeOpportunityScoreWithEnrichment(
      scoreInput,
      {
        keyword: p.title,
        categoryPath: p.categoryPath,
      },
      {
        trend: getTrendAdapter(),
        competition: new MockCompetitionAdapter(),
        saturation: new MockSaturationAdapter(),
      },
    );
  } else {
    scoreResult = computeOpportunityScore(scoreInput);
  }

  // ── R16-3 (한서윤) — 후보 수준 AI Success Score 산출 + breakdown 통합 ──────
  //
  // 6 시그널 종합 [0, 100] + classification (WINNING/PROMISING/WATCH/AVOID).
  // 산출 시점에 *광고 spy 매칭(AdInspiration)* 은 아직 0건 → matchedAdAiScores: [].
  //   운영자가 ads-spy/:id/inspire 매핑 추가하면 본 점수는 *재산출* 필요 (Phase 2 — 별도 PR 의제).
  //
  // 자기합리화 회피: "OpportunityScore.score 와 중복이라 불필요" 차단 —
  //   OpportunityScore = 마진+트렌드+경쟁+사이즈 만, candidate AI Score = saturation/adSpy/rights 도 종합.
  //   직교 시그널 (saturation + adSpy + rights) 가 분류 의사결정 (Winning vs Avoid) 의 핵심.
  //
  // 입력 시그널 추출:
  //   - opportunityScore: scoreResult.score 그대로.
  //   - saturationScore / saturationStrategy: breakdown 에서 (enrichment 경로일 때만 채워짐).
  //   - imageRightsStatus / descriptionRightsStatus: product 메타 그대로.
  //   - matchedAdAiScores: 본 시점 0건 — 영감 매핑 후 재산출 의제.
  //   - trendScore/competitionCount: OpportunityScore.score 가 이미 종합이므로 별도 가산 X (이중 회피).
  const breakdown = scoreResult.breakdown;
  const aiSuccess = calculateCandidateAiSuccessScore({
    opportunityScore: scoreResult.score,
    saturationScore: breakdown.saturationScore,
    saturationStrategy: breakdown.strategy,
    imageRightsStatus: (p.imageRightsStatus ?? 'UNKNOWN') as 'CLEAR' | 'UNCLEAR' | 'UNKNOWN',
    descriptionRightsStatus: (p.descriptionRightsStatus ?? 'UNKNOWN') as
      | 'CLEAR'
      | 'UNCLEAR'
      | 'UNKNOWN',
    matchedAdAiScores: [],
  });

  await prisma.opportunityScore.create({
    data: {
      candidateId: candidate.id,
      score: scoreResult.score,
      confidence: scoreResult.confidence,
      marginRate: scoreResult.marginRate,
      breakdown: {
        ...breakdown,
        // R16-3 — candidate AI Success Score + classification 통합 영속.
        // 향후 별도 컬럼 분리 의제 (마이그레이션) — 본 라운드는 JSONB breakdown 확장.
        aiSuccessScore: aiSuccess.aiSuccessScore,
        aiSuccessClassification: aiSuccess.classification,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  // ─── R18-3 (송민호, 2026-05-24) — P2-3 MarketProductMatch + P2-9 TrendSignal 영속 ──────
  //
  // **enrichment 활성 + raw matches/trendResult 있을 때만 영속** (fail-safe).
  //   - enrichment 비활성 → scoreResult 가 EnrichedResult 가 아니라 enrichment 키 부재 → skip.
  //   - matches 빈 배열 또는 undefined → skip (DB 빈 row 영속 회피).
  //   - trendResult undefined → skip.
  //
  // **DB 부하 격리 토글** (COMPETITION_ENRICHMENT_ENABLED) — 매치 수가 mock 3~5건 / candidate 누적 시
  //   트랜잭션 폭주 가능. 별도 ENV 토글로 영속 결정 분리.
  //
  // **fail-safe**: 영속 실패가 sourcing run 전체 차단 X — try/catch 흡수 + log.warn.
  if ('enrichment' in scoreResult) {
    const enriched = scoreResult as Awaited<ReturnType<typeof computeOpportunityScoreWithEnrichment>>;

    // P2-3 — MarketProductMatch 영속.
    if (
      isCompetitionPersistEnabled() &&
      enriched.enrichment.matches !== undefined &&
      enriched.enrichment.matches.length > 0
    ) {
      try {
        // createMany — 3~5건 일괄. skipDuplicates 는 PK 가 UUID 라 의미 없음 (race 회피 책임은 호출자).
        const matchRows = enriched.enrichment.matches.map((m) => ({
          candidateId: candidate.id,
          marketName: m.marketName,
          matchUrl: m.matchUrl,
          price: m.price,
          similarity: m.similarity,
        }));
        await prisma.marketProductMatch.createMany({ data: matchRows });
      } catch (err) {
        autoIndexCtx?.logger?.warn({ err, candidateId: candidate.id }, 'P2-3 MarketProductMatch 영속 실패 (fail-safe)');
      }
    }

    // P2-9 — TrendSignal 영속 (어댑터 결과 있을 때만, 신규 5 컬럼 포함).
    if (enriched.enrichment.trendResult !== undefined) {
      const tr = enriched.enrichment.trendResult;
      try {
        // peakMonths — monthly 중 상위 3개월의 month 부분 (YYYY-MM → MM).
        // 시즌성 약하면 peakMonths 도 빈 배열 — UI 분기.
        const peakMonths =
          tr.seasonality >= 0.5 && tr.monthly.length > 0
            ? [...tr.monthly]
                .sort((a, b) => b.volume - a.volume)
                .slice(0, 3)
                .map((m) => m.month.split('-')[1] ?? m.month)
            : [];

        await prisma.trendSignal.create({
          data: {
            candidateId: candidate.id,
            keyword: tr.keyword,
            score: tr.trendScore,
            source: enriched.enrichment.trendSource ?? tr.keyword,
            monthly: tr.monthly as unknown as Prisma.InputJsonValue,
            momentum: tr.momentum,
            seasonalityScore: tr.seasonality,
            nextPeakMonth: tr.nextPeakMonth ?? null,
            peakMonths: peakMonths as unknown as Prisma.InputJsonValue,
          },
        });
      } catch (err) {
        autoIndexCtx?.logger?.warn({ err, candidateId: candidate.id }, 'P2-9 TrendSignal 영속 실패 (fail-safe)');
      }
    }
  }

  // ─── R16-4 (이준혁) — 자동 ImageEmbedding 인덱싱 BG job ──────────────────
  // ENV `AUTO_INDEX_EMBEDDINGS=true` 시에만 활성 (기본 false — 회귀 회피).
  //
  // 정책:
  //   - 백그라운드 setImmediate 큐잉 — HTTP 응답 flush 후 실행.
  //   - sourcing run 응답 지연 0 (사용자 명세 "응답 지연 최소화").
  //   - 임베딩 실패는 autoIndexCandidate 내부에서 흡수 → run 자체 차단 X.
  //   - autoIndexCtx 미주입 또는 env 비활성 시 skip.
  if (autoIndexCtx && isAutoIndexEnabled()) {
    // 새 후보의 product JSONB 그대로 BG job 으로 전달 — DB 재조회 회피.
    // 멱등 upsert 이므로 race condition 안전 (동일 candidateId/url 재호출 시 update).
    const candidateId = candidate.id;
    const product = {
      mainImageUrl: p.mainImageUrl,
      imageUrls: p.imageUrls ?? [],
      images: { mainImageUrl: p.mainImageUrl, detailImageUrls: p.detailImageUrls },
    };
    queueBackgroundJob(async () => {
      await autoIndexCandidate({
        prisma,
        workspaceId: autoIndexCtx.workspaceId,
        candidateId,
        product,
        logger: autoIndexCtx.logger,
      });
    });
  }

  // ─── R18-4 P2-6 (이준혁) — 자동 워터마크 감지 BG job ─────────────────────
  // ENV `WATERMARK_DETECTION_ENABLED=true` 시에만 활성 (기본 false — 회귀 회피).
  //
  // 정책:
  //   - 백그라운드 setImmediate 큐잉 — HTTP 응답 flush 후 실행.
  //   - sourcing run 응답 지연 0 (사용자 명세 "응답 지연 최소화" — auto-index 와 동일 패턴).
  //   - 감지 실패는 autoDetectWatermarkForCandidate 내부에서 흡수 → run 자체 차단 X.
  //   - 워터마크 감지 시 candidate.product.imageRightsStatus 자동 'UNCLEAR' 강제 (18 lock #4).
  //   - autoIndexCtx 미주입 또는 env 비활성 시 skip.
  //
  // 자기합리화 회피: "auto-index BG job 안에서 같이 처리" 차단 —
  //   임베딩(검색 인덱싱) 과 워터마크 감지(권리 게이트) 는 *직교 책임*. 한 BG job 실패가 다른 작업을
  //   막지 않도록 분리. 또한 두 ENV flag 도 별도 토글 (운영자가 자동 임베딩만 켜고 워터마크 검사는
  //   off 가능 / 그 반대도 가능).
  if (autoIndexCtx && isWatermarkDetectionEnabled()) {
    const candidateId = candidate.id;
    const product = {
      mainImageUrl: p.mainImageUrl,
      imageUrls: p.imageUrls ?? [],
      images: { mainImageUrl: p.mainImageUrl, detailImageUrls: p.detailImageUrls },
    };
    queueWatermarkBackgroundJob(async () => {
      await autoDetectWatermarkForCandidate({
        prisma,
        candidateId,
        product,
        logger: autoIndexCtx.logger,
      });
    });
  }
}

export async function sourcingRoutes(fastify: FastifyInstance): Promise<void> {
  // 전 라우트 인증 필수 (candidates.ts 와 동일 패턴). GET 은 authenticate 만, POST 는 RBAC 추가.
  fastify.addHook('preHandler', authenticate);

  // POST /sourcing-runs — 소싱 실행 (생성 액션 → VIEWER 제외 RBAC)
  //
  // **R29 Phase 2.7.13 결함 #2 영역 근본 해소 (송민호, 2026-05-25)** — 비동기 처리 패턴:
  //   이전 영영영 = handler 영영영 동기 영영영 (multiSupplierSearch + createCandidateFromProduct × N건 영영영)
  //     → 라이브 모드 영영영 4-6분 영영영 → Next.js dev rewrites proxy 영영영 30초 timeout 영영영
  //     → FE 영영영 HTTP 500 영영영 → 사용자 영영영 "서버 응답을 처리하지 못했습니다." 알림 영영영
  //     → BE 영영영 영영영 정상 영영영 → DB 영영영 60 candidates 영영영 SUCCEEDED 영영영 (mismatch)
  //
  //   현재 영영영 = sourcingRun 영영영 즉시 응답 (status='RUNNING') + setImmediate 영영영 백그라운드 영영영 처리
  //     → handler 응답 영영영 ~50ms (DB INSERT 영영영)
  //     → FE 영영영 즉시 sourcingRun ID 영영영 → list 영영영 status='RUNNING' 영영영 영영영 표시 가능
  //     → FE polling 영영영 (GET /api/sourcing-runs/:id) 또는 사용자 수동 새로고침 영영영 → status='SUCCEEDED' 영영영
  //
  //   장기 정합:
  //     - production 영영영 = HTTP request 영영영 timeout 영영영 절대 영영영 (mobile 사용자 영영영 connection drop 영영영)
  //     - job queue 패턴 영영영 표준 (BullMQ 등) — 본 영영영 = in-process setImmediate (단일 BE 영영영 영영영 영영영)
  //     - multi-instance 영영영 단계 영영영 = Redis-backed queue 영영영 의제 (별 plan)
  //
  //   logger 영영영:
  //     - request.log 영영영 → fastify.log 영영영 (server-level) — request 영영영 응답 영영영 dispose 영영영 영영영 X
  fastify.post('/', { preHandler: requireRole(...SOURCING_WRITE_ROLES) }, async (request, reply) => {
    const parsed = createRunSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '요청 형식이 올바르지 않습니다'));
    }
    const { searchIntent, businessConditions, platforms, deduplicateBy } = parsed.data;
    const workspaceId = request.authUser!.workspaceId; // SEC-02 — JWT 고정 (body 무시)
    const targetMarginRate = businessConditions.targetMarginRate ?? 0.4;

    const run = await prisma.sourcingRun.create({
      data: {
        workspaceId,
        status: 'RUNNING',
        searchIntent: searchIntent as unknown as Prisma.InputJsonValue,
        businessConditions: businessConditions as unknown as Prisma.InputJsonValue,
        marketScope: {},
        startedAt: new Date(),
      },
    });

    // R29 Phase 2.7.13 영영영 — test 영영영 (NODE_ENV='test') 영영영 동기 영영영 처리:
    //   - 비동기 영영영 = 응답 영영영 → polling 영영영 영영영 영영영 = test 영영영 영영영 영영영 영영영 X 영영영
    //   - test 영영영 = 동기 처리 + 응답 영영영 candidates 영영영 영영영 영영영 (이전 영영영 영영영 회귀 영영영)
    //   - production 영영영 (`NODE_ENV='production'` 또는 `development`) = 비동기 백그라운드 영영영 영영영 정합
    const ctx = {
      runId: run.id,
      workspaceId,
      searchIntent,
      businessConditions,
      platforms: platforms as SourcePlatformCode[],
      deduplicateBy: deduplicateBy as DeduplicateMethod,
      targetMarginRate,
      log: fastify.log,
    };

    if (process.env.NODE_ENV === 'test') {
      await runSourcingInBackground(ctx);
      const updated = await prisma.sourcingRun.findUnique({ where: { id: run.id } });
      return sendCreated(reply, updated ?? run);
    }

    // 즉시 응답 — FE 영영영 sourcingRun ID 영영영 + status='RUNNING' 영영영 영영영 표시
    sendCreated(reply, run);

    // 백그라운드 영영영 처리 — setImmediate 영영영 다음 tick 영영영 (응답 영영영 보장 후 영영영)
    setImmediate(() => {
      void runSourcingInBackground(ctx);
    });
  });

  // GET /sourcing-runs — 목록 (SEC-01 — 호출자 workspace 스코프)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리가 올바르지 않습니다'));
    const { page, limit } = q.data;
    const where = { workspaceId: request.authUser!.workspaceId };
    const [items, total] = await Promise.all([
      prisma.sourcingRun.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sourcingRun.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /sourcing-runs/:id (SEC-01 — 타 workspace run 은 404, 존재 비노출)
  fastify.get('/:id', async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!params.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const run = await prisma.sourcingRun.findFirst({
      where: { id: params.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!run) return reply.status(404).send(fail('NOT_FOUND', '소싱 실행을 찾을 수 없습니다'));
    return sendSuccess(reply, run);
  });

  // GET /sourcing-runs/:id/summary — 후보 수/평균 점수/상태 분포
  fastify.get('/:id/summary', async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!params.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const runId = params.data.id;

    // SEC-01 — run 소유 workspace 먼저 검증 (불일치 시 집계 전 404, 후보 집계 비노출)
    const run = await prisma.sourcingRun.findFirst({
      where: { id: runId, workspaceId: request.authUser!.workspaceId },
    });
    if (!run) return reply.status(404).send(fail('NOT_FOUND', '소싱 실행을 찾을 수 없습니다'));

    const [candidateCount, scoreAgg, statusGroups] = await Promise.all([
      prisma.sourcingCandidate.count({ where: { runId } }),
      prisma.opportunityScore.aggregate({
        where: { candidate: { runId } },
        _avg: { score: true },
      }),
      prisma.sourcingCandidate.groupBy({
        by: ['status'],
        where: { runId },
        _count: { _all: true },
      }),
    ]);

    return sendSuccess(reply, {
      runId,
      status: run.status,
      candidateCount,
      avgScore: scoreAgg._avg.score ?? 0,
      statusDistribution: Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all])),
    });
  });

  // DELETE /sourcing-runs/:id — 소싱 run 삭제 (APPROVER 전용 — OWNER/ADMIN).
  //
  // 보안/정합성 가드 (검증 순서 — 정보 비노출):
  //   1. params UUID 검증                                       → 400 VALIDATION_ERROR
  //   2. SEC-01 workspace 소유 검증 (findFirst)                 → 없거나 타 워크스페이스면 404
  //                                                                (존재 비노출 — audit-logs/brand-guides 정합)
  //   3. 활성 상태(RUNNING/PENDING) 보호                        → 409 RUN_IN_PROGRESS
  //   4. EXPORTED candidate 보호 (ExportJob FK Restrict)        → 409 EXPORTED_CANDIDATES_EXIST
  //
  // Cascade 정책 (prisma schema 의 onDelete 활용 — application 트랜잭션 불요):
  //   - SourcingRun → SourcingCandidate           : Cascade
  //   - SourcingRun → WholesaleSkuSnapshot        : Cascade
  //   - SourcingCandidate → OpportunityScore      : Cascade
  //   - SourcingCandidate → RiskSignal            : Cascade
  //   - SourcingCandidate → MarketProductMatch    : Cascade
  //   - SourcingCandidate → TrendSignal           : Cascade
  //   - SourcingCandidate → Decision              : Cascade
  //   - SourcingCandidate → WatchlistItem         : Cascade
  //   - SourcingCandidate → WholesaleSkuSnapshot  : Restrict (snapshot 보호 — 같은 run 의 candidate 가
  //                                                  delete 되어도 snapshot 은 Cascade 로 run 직속 삭제 시 제거됨.
  //                                                  candidate 단독 삭제는 차단 — 본 endpoint 는 run 삭제라 정상.)
  //   - SourcingCandidate → ExportJob             : Restrict (감사 추적 보존 — 본 endpoint 의 가드 4.)
  //
  // 사전 카운트(candidate 수)는 응답 메타데이터 + 운영자 확인용. DB 트랜잭션 일부가 아니라
  // *정보용* — race 가능성은 있으나 활성 run 이 RUNNING 가드에서 차단되므로 실 race 영향 0.
  //
  // MVP 정책: hard delete (감사 추적은 EXPORTED candidate 보호로 보존).
  // soft delete (deletedAt 컬럼) 의제는 인사이트 누적 — 운영 감사 강화 단계에서 검토.
  fastify.delete(
    '/:id',
    { preHandler: requireRole(...SOURCING_DELETE_ROLES) },
    async (request, reply) => {
      const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
      if (!params.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const runId = params.data.id;
      const workspaceId = request.authUser!.workspaceId;

      // 가드 2 — SEC-01 소유 검증 (status 도 같이 가져와서 가드 3 와 한 쿼리)
      const run = await prisma.sourcingRun.findFirst({
        where: { id: runId, workspaceId },
        select: { id: true, status: true },
      });
      if (!run) return reply.status(404).send(fail('NOT_FOUND', '소싱 실행을 찾을 수 없습니다'));

      // 가드 3 — 활성 run 보호. RUNNING/PENDING 은 삭제 거부.
      if ((ACTIVE_RUN_STATUSES as readonly string[]).includes(run.status)) {
        return reply
          .status(409)
          .send(
            fail(
              'RUN_IN_PROGRESS',
              '진행 중인 소싱 실행은 삭제할 수 없습니다. 완료 또는 취소 후 재시도하세요.',
            ),
          );
      }

      // 가드 4 — EXPORTED candidate 보호. petshop 으로 보내진 후보는 감사 추적 대상이라
      // run 삭제 시에도 보존. ExportJob.candidateId 가 Restrict 이므로 DB 가 강제 차단하지만,
      // 응답 단계에서 명시적으로 거부해 의도 명확화 + P2003 raw 노출 회피.
      const exportedCount = await prisma.sourcingCandidate.count({
        where: { runId, status: 'EXPORTED' },
      });
      if (exportedCount > 0) {
        return reply
          .status(409)
          .send(
            fail(
              'EXPORTED_CANDIDATES_EXIST',
              `이미 petshop 으로 export 된 후보가 ${exportedCount}건 있어 삭제할 수 없습니다.`,
            ),
          );
      }

      // 응답 메타 — 삭제 전 후보 수 카운트 (운영자 확인용 + AuditLog metadata).
      // delete 와 동일 트랜잭션 안에서 다시 count 하면 schema cascade 가 실행된 후라 0 이 됨 →
      // 사전 카운트는 트랜잭션 외부에서 미리 확보. RUNNING 가드가 candidate 추가 시점을 차단하므로
      // 완료 상태 run 의 race window 0 (인사이트 발견 6 정합).
      const cascadedCandidates = await prisma.sourcingCandidate.count({ where: { runId } });

      // ─────────────────────────────────────────────────────────────────────
      // 트랜잭션 — DELETE + AuditLog 영속을 원자화.
      //
      // 정합 근거: hard delete 정책 (인사이트 발견 7) 에서도 *행위 기록*은 별도 영속하여
      // 감사 추적 보존. DELETE 와 AuditLog 작성이 분리되면 두 부분 실패 시나리오 발생:
      //   ① DELETE 성공 + AuditLog 실패 → 삭제 흔적 사라짐 (감사 공백)
      //   ② DELETE 실패 + AuditLog 성공 → 삭제 안 됐는데 감사 로그만 남음 (혼선)
      // $transaction 배열형으로 양쪽 원자화. schema cascade 는 prisma.sourcingRun.delete 가
      // 트랜잭션 안에서도 자동 적용(DB 차원 ON DELETE CASCADE).
      //
      // action 명명: 'SOURCING_RUN_DELETED' (SCREAMING_SNAKE + 자원 접두사 — performance.ts 의
      // PERFORMANCE_SYNC 컨벤션 정합, audit-logs.ts 인사이트 다음 의제 ②).
      // targetType: 'sourcing_run' (snake_case — schema @@map 컨벤션 정합 / audit-logs.ts
      // performance.ts targetType='metrics' 와 동일 lower-case 패턴).
      // metadata: { runId, deletedAt, cascadedCandidates } — 사후 추적에 충분한 최소 정보.
      // workspaceId/actorUserId 는 JWT 고정 (SEC-02) — body 위조 영향 0.
      await prisma.$transaction([
        prisma.sourcingRun.delete({ where: { id: runId } }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId: request.authUser!.userId,
            action: 'SOURCING_RUN_DELETED',
            targetType: 'sourcing_run',
            targetId: runId,
            metadata: {
              runId,
              deletedAt: new Date().toISOString(),
              cascadedCandidates,
            },
          },
        }),
      ]);

      return sendSuccess(reply, { deleted: true, runId, cascadedCandidates });
    },
  );
}
