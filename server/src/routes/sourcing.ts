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
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendCreated, sendPaginated, sendSuccess, fail } from '../utils/response.js';
// 도매 어댑터: env `WHOLESALE_ADAPTER_MODE=mock|live` 로 라우팅(기본 mock).
// 본 라우트는 어댑터 구현 세부(mock fixture vs 실 API)를 모름 — factory 가 추상화.
//
// **R14-4 NEW-2 (2026-05-24, 김태훈)** — Multi-supplier 통합.
//   `multiSupplierSearch` 가 platforms 배열의 모든 어댑터를 병렬 호출 + 중복 제거 + 최저가 선별.
//   alternativeSuppliers / priceStats 메타가 candidate.product JSONB 에 저장된다.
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
import type { SupplierSizeMapping, SourcePlatform } from '@prisma/client';
import { deriveKind } from '../lib/product-kind.js';
import { normalizeSizeLabel } from '../lib/size-label-normalize.js';

/**
 * F13 (R30 code-review max, 2026-05-26) — SupplierSizeMapping prefetch 캐시.
 *
 * 구조: platform → (label lowercase → mapping row).
 * F3 정합: 매칭 룩업은 라벨 lowercase trim 후 일치 검사 (Prisma `in` 절은 case-sensitive 이라 메모리에서 처리).
 */
type SupplierMappingCache = Map<SourcePlatform, Map<string, SupplierSizeMapping>>;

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
 * **R18-3 (송민호, 2026-05-24)** — P2-3 경쟁 가격 분포 BE 저장 활성화 ENV 토글.
 *
 * `COMPETITION_ENRICHMENT_ENABLED=true` 시에만 enrichment 의 matches 결과를 `MarketProductMatch` 모델로 저장.
 *   ENRICHMENT_ENABLED 와 별도 토글 — 운영자가 점수 enrichment 만 활성, 저장은 비활성 (DB 부하 회피)
 *   하는 시나리오 분리 가능. 본 PR 은 라이브 저장의 회귀 회피용 — 기본값 false.
 *
 * 자기합리화 회피: "ENRICHMENT_ENABLED 하나로 합쳐도 OK" 차단 —
 *   매치 수가 mock 3~5건 / candidate 누적 시 트랜잭션 폭주 가능. 별도 토글로 저장 결정 분리.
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
// "RUNNING 도 사용자가 원하면 삭제 가능" 으로 풀면 진행 중 트랜잭션이 깨져 부분 저장분이 남는다.
const ACTIVE_RUN_STATUSES = ['RUNNING', 'PENDING'] as const;

// workspaceId 는 body 에서 받지 않는다 (SEC-02 — JWT authUser.workspaceId 고정 주입).
const createRunSchema = z.object({
  searchIntent: z
    .object({
      keyword: z.string().optional(),
      categoryPath: z.array(z.string()).optional(),
      // Z-19 fix (2026-05-26) — D-Z-CIG-020 결과 개수 (limit) 신규.
      //   default 50 (어댑터 default 정합), max 200 (1 sourcing run 부하 상한).
      limit: z.number().int().positive().max(200).default(50).optional(),
      /**
       * R41-C (송민호, 2026-05-27) — 강아지/고양이/혼합 species 분기 옵션.
       * - DOG (default): 도매꾹 강아지 카테고리 (13_04_04 사료 등) + "강아지" prefix.
       * - CAT: 도매꾹 고양이 카테고리 (13_04_10 사료 등) + "고양이" prefix.
       * - BOTH: ca 부재 + "반려" prefix (도매꾹 single category 제약).
       */
      species: z.enum(['DOG', 'CAT', 'BOTH']).default('DOG').optional(),
      /**
       * 소싱-시점 권리/판매 URL 사전 필터 4종 (사장 2026-05-31).
       * 체크 시 candidate 생성 전 해당 조건 미충족 상품 제외 (FE 폼 토글 + localStorage 영속).
       *  - requireImageRights      : imageRightsStatus === 'CLEAR' 만 (도매꾹 getProduct 승격분만 통과)
       *  - requireDescriptionRights: descriptionRightsStatus === 'CLEAR' 만 (도매 API 미제공 → 현재 0건)
       *  - requireCopyRights       : copyRightsStatus === 'CLEAR' 만 (도매 API 미제공 → 현재 0건)
       *  - requireSourceUrl        : sourceUrl 에 '://' 보유만 (실판매 상품)
       */
      requireImageRights: z.boolean().optional(),
      requireDescriptionRights: z.boolean().optional(),
      requireCopyRights: z.boolean().optional(),
      requireSourceUrl: z.boolean().optional(),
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
  /**
   * **R37 (송민호 + 황지원 + 김하은, 2026-05-26)** — 이전 sourcing 결과 중복 자동 제외 옵션.
   *
   * - false (default): 시각 배지로 운영자 수동 결정 (F3 시각 배지)
   * - true: 신규 sourcing 시 이전 sourceProductId 매칭되는 후보 자동 제외
   *
   * dedup 매칭 방식 (R37 Phase A 확정):
   *   - workspaceId + sourceProductId + sourcePlatform 3 키로 sourcing_candidates 조회
   *   - 매칭되는 후보 존재 시 createCandidateFromProduct skip + log 'DEDUP_SKIP'
   *   - 이전 sourcing 의 sourcingRunId 와 무관 (workspace 전역 검사)
   */
  dedupe: z.boolean().default(false),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  /**
   * **R37 (송민호 + 황지원, 2026-05-26)** — 7 차원 다차원 필터 + 다중 정렬.
   *
   * 모든 필드 optional. URL query string 으로 받아 동적 where/orderBy 빌드.
   * /candidates listQuerySchema 패턴 정합 (16 차원 중 SourcingRun 메타에 의미 있는 차원만).
   */
  // F1-1 키워드 검색 — searchIntent.keyword JSONB ILIKE 매칭
  keyword: z.string().optional(),
  // F1-2 상태 (multi-select, comma-separated → array)
  status: z
    .string()
    .optional()
    .transform((s) => (s ? (s.split(',').filter(Boolean) as string[]) : undefined)),
  // F1-3 도매 플랫폼 (multi-select, comma-separated → array). DOMEGGOOK/OWNERCLAN
  platforms: z
    .string()
    .optional()
    .transform((s) => (s ? (s.split(',').filter(Boolean) as string[]) : undefined)),
  // F1-4 카테고리 (단일, ProductKindCode 10 종 중 하나)
  category: z.string().optional(),
  // F1-5 후보 수 min/max 범위
  totalCandidatesMin: z.coerce.number().int().nonnegative().optional(),
  totalCandidatesMax: z.coerce.number().int().nonnegative().optional(),
  // F1-6 생성일 from/to 범위 (ISO 8601 datetime)
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  // F1-7 정렬 (F2 — 4 옵션: 날짜 ↑↓ / 후보수 ↑↓ / 키워드 alpha / 카테고리 alpha)
  sortBy: z
    .enum([
      'createdAt_desc',
      'createdAt_asc',
      'totalCandidates_desc',
      'totalCandidates_asc',
      'keyword_asc',
      'category_asc',
    ])
    .default('createdAt_desc'),
});

// deriveKind / matchKindTokens 는 lib/product-kind.ts 로 추출 (P1 감사 2026-05-29) — sourcing-requests 와 공유.
// 영문 토큰 + 도매 한글 카테고리명 매칭 + searchCategory 권위 + default ACCESSORY (APPAREL 오분류 회피).

/**
 * R40-P1-1 (송민호 + 황지원, 2026-05-27) — enrichKeywordWithPetPrefix:
 *   카테고리 존재 + 펫 키워드 (강아지/고양이/펫/반려) 부재 시 자동 "강아지 " prefix 부여.
 *
 * **근거** (R40-NEW-1, commit 3788a12):
 *   라이브 검증 12회 결과 = 단일 한국어 키워드 (사료/간식/케어/하우스/영양제/장난감) sourcing
 *   = 펫 도메인 외 결과 다수 (DOMEGGOOK 4/6 + OWNERCLAN 4/4 펫 무관).
 *   원인: 도매매/오너클랜 카테고리 enum 부재 → 키워드 단독 검색 = 사람용/농업/식물/유아 결과 혼재.
 *
 * **정책**:
 *   - keyword 존재 + 펫 키워드 이미 있음 → 그대로 (운영자 명시 우선)
 *   - keyword 존재 + 펫 키워드 부재 + categoryPath 존재 → "강아지 ${keyword}"
 *   - keyword 부재 + categoryPath 존재 → "강아지 ${PRODUCT_KIND_LABELS[kind]}"
 *   - keyword 존재 + categoryPath 부재 → 그대로 (운영자 명시 키워드)
 *   - 둘 다 부재 → 본 경로 미도달 (Z-28 fix 의 superRefine 검증으로 차단)
 *
 * **펫 키워드 매칭**: 강아지 / 고양이 / 펫 / 반려 / 댕댕이 / 냥이 / dog / cat / pet
 *   (lowercase + Korean 정규화 적용).
 */
export const PET_KEYWORDS = ['강아지', '고양이', '펫', '반려', '댕댕이', '냥이', 'dog', 'cat', 'pet'] as const;

/**
 * R41-C (송민호, 2026-05-27) — species 별 prefix 매핑.
 * DOG → "강아지" / CAT → "고양이" / BOTH → "반려"
 */
const SPECIES_PREFIX: Record<'DOG' | 'CAT' | 'BOTH', string> = {
  DOG: '강아지',
  CAT: '고양이',
  BOTH: '반려',
};

export function enrichKeywordWithPetPrefix(
  keyword: string | undefined,
  categoryPath: string[] | undefined,
  species: 'DOG' | 'CAT' | 'BOTH' = 'DOG',
): { enriched: string | undefined; prefixed: boolean } {
  // categoryPath 부재 → enrich 무관
  if (!categoryPath || categoryPath.length === 0) {
    return { enriched: keyword, prefixed: false };
  }

  // 펫 키워드 이미 존재 검사 (lowercase)
  const lowerKw = keyword?.toLowerCase() ?? '';
  const hasPetKeyword = PET_KEYWORDS.some((pk) => lowerKw.includes(pk.toLowerCase()));
  if (hasPetKeyword) {
    return { enriched: keyword, prefixed: false };
  }

  // 카테고리 라벨 매핑 (PRODUCT_KIND_LABELS SSoT 참조 대상, sourcing.ts 내부 전용)
  const kind = deriveKind(categoryPath);
  const kindLabelMap: Record<ProductKindCode, string> = {
    APPAREL: '의류',
    HARNESS: '하네스',
    LEASH: '리드줄',
    ACCESSORY: '악세서리',
    FOOD: '사료',
    TREAT: '간식',
    CARE: '케어',
    HOUSE: '하우스',
    HEALTH: '영양제',
    TOY: '장난감',
  };
  const categoryLabel = kindLabelMap[kind];

  // R41-C: species 별 prefix 선택 (default DOG)
  const prefix = SPECIES_PREFIX[species];

  // keyword 존재 → "${prefix} ${keyword}" / keyword 부재 → "${prefix} ${categoryLabel}"
  const base = keyword?.trim() && keyword.trim().length > 0 ? keyword.trim() : categoryLabel;
  return { enriched: `${prefix} ${base}`, prefixed: true };
}

/**
 * **R29 Phase 2.7.13 결함 #2 근본 해소 (송민호, 2026-05-25)** — 비동기 백그라운드 처리.
 *
 * POST handler 는 즉시 응답을 반환한 후 setImmediate 로 호출된다.
 * request 컨텍스트는 사용하지 않는다 (응답 후 dispose 됨) → fastify.log 의 server-level logger 사용.
 *
 * 결과는 sourcingRun status 로 반영:
 *   - SUCCEEDED + totalCandidates: 정상 완료
 *   - FAILED + error log: 어댑터 / DB / opportunity-score 단계 결함
 *
 * FE 측은 polling (GET /api/sourcing-runs/:id) 또는 수동 새로고침으로 status 를 갱신한다.
 */
/**
 * R-HBA (2026-05-31, 송민호) — "요청 수량 = 결과 수량" 상수.
 *   over-fetch 후 dedup/권리필터 감쇄분을 흡수하고 통과분을 정확히 targetCount 로 trim.
 */
const DEFAULT_SOURCING_LIMIT = 50; // createRunSchema.searchIntent.limit default 정합
const SOURCING_OVERFETCH_FACTOR = 1.5; // 어댑터당 targetCount×1.5 회수 (필터/dedup 감쇄 버퍼; 2 어댑터 합산 ~3×)
const SOURCING_ADAPTER_FETCH_MAX = 400; // 어댑터 내부 페이지네이션 상한 (과도 호출 방지). 어댑터가 limit>200 시 자동 페이지 순회.

async function runSourcingInBackground(ctx: {
  runId: string;
  workspaceId: string;
  searchIntent: z.infer<typeof createRunSchema>['searchIntent'];
  businessConditions: z.infer<typeof createRunSchema>['businessConditions'];
  platforms: SourcePlatformCode[];
  deduplicateBy: DeduplicateMethod;
  targetMarginRate: number;
  /**
   * R37 Phase A 2차 (송민호 + 황지원, 2026-05-27) — dedupe 옵션 ctx 전달.
   *   true 시 multiSupplierSearch 결과 후 이전 sourceProductId 매칭 후보 제외.
   *   false (default) 시 전체 저장 (F3 시각 배지로 FE 측 표시).
   */
  dedupe: boolean;
  log: FastifyInstance['log'];
}): Promise<void> {
  const { runId, workspaceId, searchIntent, businessConditions, platforms, deduplicateBy, targetMarginRate, dedupe, log } = ctx;
  try {
    /**
     * R40-P1-1 (송민호 + 황지원, 2026-05-27) — 펫 도메인 키워드 강제 적용.
     *
     * 라이브 검증 (commit 3788a12) 결과 단일 한국어 키워드 = 펫 외 결과 다수 → enrichKeywordWithPetPrefix 적용.
     * categoryPath 존재 + 펫 키워드 부재 시 자동 "강아지 " prefix + log 'AUTO_PET_PREFIX' 기록.
     */
    // R41-C (2026-05-27): species 값 추출 (default DOG, BE 측).
    const species = (searchIntent as { species?: 'DOG' | 'CAT' | 'BOTH' }).species ?? 'DOG';
    const { enriched: enrichedKeyword, prefixed } = enrichKeywordWithPetPrefix(
      searchIntent.keyword,
      searchIntent.categoryPath,
      species,
    );
    if (prefixed) {
      log.info(
        {
          runId,
          original: searchIntent.keyword,
          enriched: enrichedKeyword,
          categoryPath: searchIntent.categoryPath,
          species,
        },
        'AUTO_PET_PREFIX — 카테고리 존재 + 펫 키워드 부재 → species prefix 자동 부여',
      );
    }

    // R-HBA (2026-05-31) — "요청 수량 = 결과 수량" 보장.
    //   targetCount = 운영자 요청 수. dedup/권리필터 감쇄를 흡수하려 over-fetch 후, 통과분을
    //   정확히 targetCount 로 trim (부족 시 가용분 전부 + SOURCING_COUNT_SHORTFALL 로그).
    const targetCount = searchIntent.limit ?? DEFAULT_SOURCING_LIMIT;
    const overFetchLimit = Math.min(
      Math.ceil(targetCount * SOURCING_OVERFETCH_FACTOR),
      SOURCING_ADAPTER_FETCH_MAX,
    );

    const groupsRaw = await multiSupplierSearch({
      keyword: enrichedKeyword,
      categoryPath: searchIntent.categoryPath,
      species,
      minSupplyPrice: businessConditions.minSupplyPrice,
      maxSupplyPrice: businessConditions.maxSupplyPrice,
      // R-HBA over-fetch (2026-05-31) — targetCount 보다 많이 회수해 필터 감쇄 흡수 (이후 정확히 trim).
      limit: overFetchLimit,
      platforms,
      deduplicateBy,
    });

    /**
     * R37 Phase A 2차 (송민호 + 황지원, 2026-05-27) — dedupe 분기 실 로직.
     *
     * 매칭 정책 (3-key 조회):
     *   - workspaceId 고정 (SEC-01)
     *   - product JSONB sourceProductId + platform 매칭
     *   - 이전 sourcingRun 의 candidate 범위와 무관 (workspace 전역 검사)
     *
     * 회귀 안전:
     *   - dedupe=false (default) 시 groups 그대로 사용 — 기존 흐름 영향 0
     *   - dedupe=true 시 1회 prisma.sourcingCandidate.findMany (per-run, N+1 회피)
     *   - 결과: 매칭되는 sourceProductId 의 group 제외, log.info 'DEDUP_SKIP' 기록
     *
     * 자기합리화 회피:
     *   - "candidate.product JSONB sourceProductId 직접 매칭 안전" 확인 — JSONB path 매칭은 Prisma `path` filter 지원
     *   - "workspace 전역 검사가 너무 광범" 회피 — 사용자 명시 "전에 소싱했던 제품들은 나오게끔 진행 X" 정합
     */
    let groups = groupsRaw;
    if (dedupe && groupsRaw.length > 0) {
      // 신규 sourcing 결과의 sourceProductId 집합 수집
      const incomingSourceIds = new Set<string>();
      for (const g of groupsRaw) {
        const sourceId = g.product.sourceProductId;
        if (sourceId) incomingSourceIds.add(sourceId);
      }

      if (incomingSourceIds.size > 0) {
        // 이전 sourcing 의 candidate 중에서 매칭되는 sourceProductId 조회 (workspace 전역).
        // sourcingCandidate 는 workspaceId 직접 컬럼 X — sourcingRun.workspaceId 경유 via runId.
        // Prisma relation filter: { run: { workspaceId } } 사용 (다른 workspace candidate 검색 차단).
        const existing = await prisma.sourcingCandidate.findMany({
          where: {
            run: { workspaceId },
            // product JSONB sourceProductId IN
            OR: Array.from(incomingSourceIds).map((sid) => ({
              product: { path: ['sourceProductId'], equals: sid },
            })),
          },
          select: { product: true },
        });

        // 기존 sourceProductId 집합 수집
        const existingSourceIds = new Set<string>();
        for (const row of existing) {
          const prod = row.product as { sourceProductId?: string } | null;
          if (prod?.sourceProductId) existingSourceIds.add(prod.sourceProductId);
        }

        // groupsRaw 에서 매칭되는 sourceProductId 제외
        const filtered = groupsRaw.filter((g) => {
          const sourceId = g.product.sourceProductId;
          return !sourceId || !existingSourceIds.has(sourceId);
        });

        const skipped = groupsRaw.length - filtered.length;
        log.info(
          { runId, dedupe: true, incoming: groupsRaw.length, existing: existingSourceIds.size, skipped, retained: filtered.length },
          'DEDUP_SKIP — 이전 sourcing sourceProductId 매칭 후보 제외',
        );
        groups = filtered;
      }
    }

    // ─── 권리/판매 URL 사전 필터 (사장 요청 2026-05-31) ──────────────────────
    // 소싱 시점에 candidate 생성 전 권리/URL 필터. searchIntent 4 플래그(.passthrough()).
    //   dedupe 와 동일 패턴(groups 재할당 + log.info). enrichment(multi-supplier) 이후라
    //   groups 의 product 권리필드는 이미 CLEAR/UNCLEAR/UNKNOWN 확정 상태.
    //   주의: descriptionRights/copyRights 는 도매 API 미제공 → 항상 UNKNOWN →
    //         해당 토글 ON 시 0건 (FE 폼에 안내 병기). image 는 도매꾹 getProduct 승격분만, URL 은 대부분 통과.
    const rightsFilter = searchIntent as {
      requireImageRights?: boolean;
      requireDescriptionRights?: boolean;
      requireCopyRights?: boolean;
      requireSourceUrl?: boolean;
    };
    if (
      rightsFilter.requireImageRights ||
      rightsFilter.requireDescriptionRights ||
      rightsFilter.requireCopyRights ||
      rightsFilter.requireSourceUrl
    ) {
      const beforeRights = groups.length;
      groups = groups.filter((g) => {
        const p = g.product;
        if (rightsFilter.requireImageRights && p.imageRightsStatus !== 'CLEAR') return false;
        if (rightsFilter.requireDescriptionRights && p.descriptionRightsStatus !== 'CLEAR') return false;
        if (rightsFilter.requireCopyRights && p.copyRightsStatus !== 'CLEAR') return false;
        if (rightsFilter.requireSourceUrl && !(p.sourceUrl ?? '').includes('://')) return false;
        return true;
      });
      log.info(
        {
          runId,
          requireImageRights: !!rightsFilter.requireImageRights,
          requireDescriptionRights: !!rightsFilter.requireDescriptionRights,
          requireCopyRights: !!rightsFilter.requireCopyRights,
          requireSourceUrl: !!rightsFilter.requireSourceUrl,
          before: beforeRights,
          after: groups.length,
          skipped: beforeRights - groups.length,
        },
        'RIGHTS_URL_FILTER — 소싱 시점 권리/URL 필터 적용 후 후보 제외',
      );
    }

    // R-HBA (2026-05-31) — 요청 수량 = 결과 수량: 필터/dedup 통과분을 정확히 targetCount 로 trim.
    //   초과분 버림(요청 초과 방지) / 부족분 가용분 전부 + 부족 로그(도매 카탈로그·필터 제약, 위조 0).
    const survived = groups.length;
    if (survived > targetCount) {
      groups = groups.slice(0, targetCount);
      log.info({ runId, targetCount, survived }, 'SOURCING_COUNT_TRIM — 통과분을 요청 수량으로 trim');
    } else if (survived < targetCount) {
      log.info(
        { runId, targetCount, survived, overFetchLimit },
        'SOURCING_COUNT_SHORTFALL — over-fetch 후에도 요청 수량 미달 (도매 카탈로그/필터 통과분 부족)',
      );
    }

    // F13 (R30 code-review max, 2026-05-26) — SupplierSizeMapping prefetch 1회 (per-candidate N+1 회피).
    //   런 안에서 등장하는 supplier_platform 집합 전체에 대해 한 번만 findMany.
    //   per-candidate 매칭은 메모리 캐시에서 case-insensitive 룩업 (F3 정합).
    //
    // CR-fix #5 (2026-05-26) — N+1 regression 차단:
    //   매핑 row 가 0건인 platform 도 빈 Map() 으로 seed → createCandidateFromProduct 에서
    //   `cache.get(platform) === undefined` 분기가 fallback DB findMany 를 매번 재호출하던 결함 제거.
    //   호출자가 cache 를 주입했다는 사실 자체가 prefetch 완료 신호.
    // CR-fix #7 (2026-05-26) — case-conflation 경고:
    //   DB unique 제약은 (workspace, platform, sizeLabel) case-sensitive 이지만 lookup 은 lowercase.
    //   동일 lowercase 라벨의 다중 row 가 존재하면 last-write-wins 로 한 행이 silent drop —
    //   감지 시 log.warn 으로 운영자에게 통일 요구.
    const platformsInRun = Array.from(new Set(groups.map((g) => g.product.platform)));
    let supplierMappingsCache: SupplierMappingCache | undefined;
    if (platformsInRun.length > 0) {
      const rows = await prisma.supplierSizeMapping.findMany({
        where: { workspaceId, supplierPlatform: { in: platformsInRun } },
      });
      // platform → (lowercase label → mapping row) 2단 Map.
      supplierMappingsCache = new Map();
      // CR-fix #5 — 매핑 0건 platform 도 빈 Map() seed (fallback findMany 재호출 차단).
      for (const platform of platformsInRun) {
        supplierMappingsCache.set(platform, new Map());
      }
      for (const row of rows) {
        const inner = supplierMappingsCache.get(row.supplierPlatform);
        if (!inner) continue;
        const lowerKey = row.sizeLabel.trim().toLowerCase();
        // CR-fix #7 — case-conflation 감지 (예: 'S' + 's' 양쪽 존재 시 last-write-wins).
        const existing = inner.get(lowerKey);
        if (existing && existing.id !== row.id) {
          log.warn(
            {
              workspaceId,
              platform: row.supplierPlatform,
              lowerKey,
              keptId: row.id,
              keptLabel: row.sizeLabel,
              droppedId: existing.id,
              droppedLabel: existing.sizeLabel,
            },
            'SupplierSizeMapping case-conflation 감지 — 동일 lowercase 라벨 다중 row 존재 (운영자에게 라벨 통일 요구)',
          );
        }
        inner.set(lowerKey, row);
      }
    }

    let total = 0;
    for (const group of groups) {
      await createCandidateFromProduct(runId, group, targetMarginRate, {
        workspaceId,
        logger: log,
        supplierMappingsCache,
        searchCategoryPath: searchIntent.categoryPath,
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
 *   기존 WholesaleRawProduct 만 받던 시그니처를 확장하여 alternativeSuppliers / priceStats 도 저장.
 *
 * 저장 정책:
 *   - 1차 Snapshot 은 *primary 공급자만* 저장 (group 내 최저가).
 *     alternative 들은 별도 Snapshot 으로 저장하지 않음 (저장 폭 통제 + UI 는 candidate.product 메타로 충분).
 *   - candidate.product.alternativeSuppliers 배열로 그룹 내 나머지 공급자 메타 저장.
 *   - candidate.product.priceStats / cheapestPlatform 도 동일 JSONB 에 저장.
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
  autoIndexCtx?: {
    workspaceId: string;
    logger?: FastifyInstance['log'];
    /** F13 (R30 code-review max, 2026-05-26) — prefetch 캐시. 미주입 시 fallback DB 조회. */
    supplierMappingsCache?: SupplierMappingCache;
    /** P1 감사 (2026-05-29) — operator 검색 카테고리(권위 신호). deriveKind 1순위. */
    searchCategoryPath?: string[];
  },
): Promise<void> {
  const p = group.product; // primary (최저가 공급자)
  const snapshotHash = crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');

  const recommendedSalePrice = Math.round((p.supplyPrice + p.shippingFee) * (1 + targetMarginRate));

  // ── Stage 4-2 (R30 plan, 2026-05-25) + F3/F4/F13 정합 (R30 code-review max, 2026-05-26) ───
  //   SupplierSizeMapping 자동 매핑 — petfit pipeline:494-499 SIZE_AXIS_INSUFFICIENT BLOCKER 근본 fix.
  //
  // 흐름 (F3/F4/F13 정합):
  //   1. autoIndexCtx.supplierMappingsCache 우선 — runSourcingInBackground 가 1회 prefetch (N+1 회피).
  //      fallback: autoIndexCtx.workspaceId 또는 sourcingRun.findUnique 로 workspaceId 확보 후 즉석 findMany.
  //   2. options 사이즈 라벨 추출 (중복 제거, trim, lowercase normalize) — F3 case-insensitive.
  //   3. 캐시 / 결과에서 lowercase 라벨로 매칭.
  //   4. F4 — 매칭된 mapping rows 의 unit 이 모두 동일하지 않으면 매핑 skip + log.
  //      혼용 단위 (cm/inch 혼재) 시 silent corruption 방지.
  //   5. **scoring 정합 (sweep finding #1)** — hasSizeChart 는 mapping 매칭 성공 여부 반영.
  //      mapping 매칭 0건이면 false, 1건 이상 매칭이면 true.
  //
  // **F13 트랜잭션 정합** — 본 매핑 조회는 snapshot.create 이전으로 이동.
  //   조회 실패 throw 시 snapshot 미생성 → orphan 회피.
  let sizeChartForProduct:
    | { unit: string; rows: Array<{ label: string; chest?: number; neck?: number; back?: number; weightKgMin?: number; weightKgMax?: number }>; sourceConfidence: number }
    | undefined;
  const sizeLabelsRaw = Array.from(
    new Set(p.options.map((o) => o.size).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)),
  );
  const sizeLabels = sizeLabelsRaw.map((s) => s.trim());
  if (sizeLabels.length > 0) {
    // CR-fix #5 (2026-05-26) — cache 주입 여부로 분기.
    //   cache 가 있다면 platform 별 빈 Map() 이라도 trust → fallback DB 미호출 (호출자가 prefetch 책임).
    //   cache 자체가 없을 때만 외부 호출자로 간주하여 즉석 findMany.
    let platformBucket: Map<string, SupplierSizeMapping> | undefined;
    if (autoIndexCtx?.supplierMappingsCache !== undefined) {
      platformBucket = autoIndexCtx.supplierMappingsCache.get(p.platform);
      // cache 에 platform 키 자체가 없다면 (외부 추가 platform) skip — log 로 가시화.
      if (platformBucket === undefined) {
        autoIndexCtx.logger?.warn(
          { runId, platform: p.platform },
          'SupplierSizeMapping 자동 매핑 skip — cache 에 등록되지 않은 platform (prefetch 누락 의제)',
        );
      }
    } else {
      // 캐시 미주입 (외부 호출자) — workspaceId 확보 후 즉석 findMany.
      const workspaceId =
        autoIndexCtx?.workspaceId ??
        (await prisma.sourcingRun.findUnique({ where: { id: runId }, select: { workspaceId: true } }))?.workspaceId;
      if (!workspaceId) {
        // F14 정합 + 사일런트 스킵 차단 (B7) — 워크스페이스 확보 실패 시 명시 로그.
        autoIndexCtx?.logger?.warn(
          { runId, platform: p.platform },
          'SupplierSizeMapping 자동 매핑 skip — workspaceId 확보 실패 (sourcingRun 미존재 또는 autoIndexCtx 미주입)',
        );
      } else {
        const rows =
          (await prisma.supplierSizeMapping.findMany({
            where: { workspaceId, supplierPlatform: p.platform },
          })) ?? [];
        platformBucket = new Map();
        for (const row of rows) {
          platformBucket.set(row.sizeLabel.trim().toLowerCase(), row);
        }
      }
    }

    // ── P1 LIVE-2 (2026-05-29, 송민호) — normalizeSizeLabel 통합 ─────────────────────────
    //   기존: platformBucket(SupplierSizeMapping 시드) 정확매칭만 → 비표준 자유 라벨 전부 실패.
    //   정정: 각 label 을 normalizeSizeLabel 로 1차 정규화.
    //     - source=MEASURE  → 추출된 measures(chest/neck/back) 를 row 에 직접 사용
    //                          (SupplierSizeMapping 조회 불필요, unit='cm').
    //     - source=CANONICAL/HOSU → 캐노니컬 라벨(S/M/L/XL/2XL)로 platformBucket 조회
    //                          (기존 시드 chest 사용). 기존 정확매칭(원본 'S'/'M' 등도
    //                          CANONICAL 'S'/'M' 으로 정규화되어 동일 조회 → 회귀 0).
    //     - source=NONE     → 기존 동작 유지 (매칭 실패 → label-only fallback).
    //   sourceConfidence 는 normalize 결과 confidence 와 기존 partial 로직 중 *보수적(min)* 적용.
    //   F4(mixed unit) 검증은 mapping-sourced row 에 한해 그대로 보존.
    const haveBucket = platformBucket !== undefined && platformBucket.size > 0;

    // 각 label 의 정규화 결과 + 조회된 mapping(있으면) 을 동시 산출.
    interface Resolved {
      label: string;
      norm: ReturnType<typeof normalizeSizeLabel>;
      /** CANONICAL/HOSU → 캐노니컬 라벨로 platformBucket 에서 조회한 시드 mapping (없으면 undefined). */
      mapping?: SupplierSizeMapping;
    }
    const resolved: Resolved[] = sizeLabels.map((label) => {
      const norm = normalizeSizeLabel(label);
      let mapping: SupplierSizeMapping | undefined;
      if (haveBucket && norm.source !== 'MEASURE') {
        // ① raw 라벨 직접 조회 (회귀 0) — 운영자가 비표준 라벨('소형'/'1호'/'95')로 등록한
        //    SupplierSizeMapping 시드를 그대로 보존. 정규화가 조회 단을 라벨 정확매칭으로 회귀시키지 않게.
        mapping = platformBucket!.get(label.trim().toLowerCase());
        // ② raw 미스 시 캐노니컬 조회 — 자유 라벨을 정규화해 캐노니컬(s/m/l/xl/2xl) 시드로 보강.
        if (mapping === undefined && norm.canonical !== undefined) {
          mapping = platformBucket!.get(norm.canonical.toLowerCase());
        }
      }
      return { label, norm, mapping };
    });

    // MEASURE 직접 추출 또는 시드 mapping 조회에 성공한 label 만 chest-bearing row 후보.
    const measureRows = resolved.filter((r) => r.norm.source === 'MEASURE');
    const mappingRows = resolved.filter((r) => r.mapping !== undefined);

    if (measureRows.length > 0 || mappingRows.length > 0) {
      // F4 — mapping-sourced row 의 unit 일관성 검증 (measure row 는 항상 cm).
      const mappingUnits = new Set(mappingRows.map((r) => r.mapping!.unit));
      // measure row 가 섞여 있으면 'cm' 도 결합 단위 후보 — mapping 단위가 cm 가 아니면 혼용.
      const effectiveUnits = new Set<string>(mappingUnits);
      if (measureRows.length > 0) effectiveUnits.add('cm');

      if (effectiveUnits.size > 1) {
        // 혼용 단위 — silent corruption 회피. mapping 매핑 skip + 운영자 알림 로그.
        //   단 measure(cm) row 는 단위 모호성이 없으므로 살린다 (mapping 만 배제).
        autoIndexCtx?.logger?.warn(
          {
            runId,
            platform: p.platform,
            sourceProductId: p.sourceProductId,
            units: Array.from(effectiveUnits),
            labels: [...mappingRows, ...measureRows].map((r) => r.label),
          },
          'SupplierSizeMapping unit 혼용 감지 — mapping 자동 매핑 skip (운영자에게 단위 통일 요구). measure row 는 cm 로 유지.',
        );

        if (measureRows.length > 0) {
          // measure 만으로 chart 구성 (cm). mapping 은 배제.
          const rows = sizeLabels.map((label) => {
            const r = resolved.find((x) => x.label === label)!;
            if (r.norm.source === 'MEASURE' && r.norm.measures) {
              return { label, ...r.norm.measures };
            }
            return { label };
          });
          const allResolved = measureRows.length === sizeLabels.length;
          const partialConfidence = allResolved ? 0.8 : 0.5;
          // 보수적 confidence — measure 0.9/0.7 와 partial 중 min.
          const minNormConf = Math.min(...measureRows.map((r) => r.norm.confidence));
          sizeChartForProduct = { unit: 'cm', rows, sourceConfidence: Math.min(partialConfidence, minNormConf) };
        }
      } else {
        // 단일 단위 — measure(cm) 와 mapping 을 통합. unit 은 effectiveUnits 단일값.
        const unit = effectiveUnits.values().next().value ?? 'cm';
        const rows = sizeLabels.map((label) => {
          const r = resolved.find((x) => x.label === label)!;
          // ① MEASURE — 추출 measures 직접 사용 (SupplierSizeMapping 불필요).
          if (r.norm.source === 'MEASURE' && r.norm.measures) {
            return { label, ...r.norm.measures };
          }
          // ② CANONICAL/HOSU — 캐노니컬로 조회한 시드 mapping 사용.
          if (r.mapping) {
            const m = r.mapping;
            return {
              label,
              chest: m.chest,
              ...(m.neck !== null ? { neck: m.neck } : {}),
              ...(m.back !== null ? { back: m.back } : {}),
              ...(m.weightKgMin !== null ? { weightKgMin: m.weightKgMin } : {}),
              ...(m.weightKgMax !== null ? { weightKgMax: m.weightKgMax } : {}),
            };
          }
          // ③ NONE / 미매칭 — label-only (기존 동작 유지).
          return { label };
        });

        // CR-fix #10 정합 — partial 매핑 sourceConfidence 강등:
        //   모든 label 이 chest 확보(measure or mapping)됐을 때만 0.8, 일부만이면 0.5.
        const resolvedCount = sizeLabels.filter(
          (label) => resolved.find((x) => x.label === label)?.norm.source === 'MEASURE' || resolved.find((x) => x.label === label)?.mapping !== undefined,
        ).length;
        const allResolved = resolvedCount === sizeLabels.length;
        const partialConfidence = allResolved ? 0.8 : 0.5;
        // 보수적 confidence — chest 확보 row 들의 normalize confidence 최솟값과 partial 중 min.
        const contributingConfs = resolved
          .filter((r) => r.norm.source === 'MEASURE' || r.mapping !== undefined)
          .map((r) => r.norm.confidence);
        const minNormConf = contributingConfs.length > 0 ? Math.min(...contributingConfs) : partialConfidence;
        sizeChartForProduct = { unit, rows, sourceConfidence: Math.min(partialConfidence, minNormConf) };
      }
    }
  }
  // ─────────────────────────────────────────────────────────────────────────────────

  // F13 정합 — snapshot.create 는 매핑 조회 이후로 이동. 매핑 throw 시 orphan snapshot 회피.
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

  // sweep finding #1 — hasSizeChart 는 mapping 매칭 결과만 반영.
  //   CR-fix #1 (2026-05-26): 이전 `|| p.options.some(...)` OR 결합은 dead-fix —
  //     options 에 size 라벨이 1건이라도 있으면 항상 true 가 되어 sizeChartForProduct 분기가 무효화.
  //     사이즈 라벨만 있는 옵션은 chest 미확보 → opportunity score 거짓 양성 (의도된 fix 의 정반대).
  //   진짜 sizeChart 확보 (mapping 매칭 성공으로 chest 확보) 시에만 true.
  const hasSizeChart = sizeChartForProduct !== undefined;


  // 후보 검증 채널 강화 (2026-05-24, 송민호) — 사용자 요구사항:
  //   "후보 상세에서 상품 이미지(여러 장) + 원본 URL + 권리 메타 확인 가능해야 한다"
  //
  // product JSONB 에 신규 4 키 저장:
  //   - imageUrls               : 다중 이미지 (운영자 갤러리)
  //   - sourceUrl               : 원본 도매처 상세 페이지 URL (직접 확인 채널)
  //   - imageRightsStatus       : 이미지 권리 명확성 (CLEAR/UNCLEAR/UNKNOWN) — 18 lock #4 표면
  //   - descriptionRightsStatus : 상세설명 권리 명확성 (R10 Phase 1, 임채원 2026-05-24) — 18 lock #4 운영 강화
  //                                  이미지 권리와 *별도 차원*. 한국 도매 도메인 표준에서 두 권리 분리 표기.
  //                                  사용자 명세: "상세설명 이미지 사용 여부의 사용허용이 되어 있는것들로만으로도
  //                                  볼 수 있는 필터" → candidates GET 의 ?descriptionRightsStatus=CLEAR 필터 시드.
  //
  // **R11-2 P1-1/P1-2 공급자 메타 6필드 (2026-05-24, 송민호) — gap-analysis §5-B**:
  //   `supplierMeta` 키 하위로 6필드 묶음 저장 — 운영자가 후보 검증 시 공급자 신뢰도/배송/MOQ 즉시 확인.
  //   - supplierLocation     : 공급자 소재지 (예: "한국/서울") — 배송 리드타임 추정 자료.
  //   - shippingDays         : 출고/배송 영업일 범위 — 광고 페이지 "배송 예상" 표기.
  //   - minOrderQty          : 최소 주문 수량 (위탁=1, 사입=10+, 대량=50+) — 마진 시뮬레이션 핵심 변수.
  //   - supplierVerified     : 셀러허브 인증 등급 매핑 (true/false) — 운영자 추가 검증 의무 판단.
  //   - supplierRating       : 0~5 평점 — 안정성/신뢰도 추정 자료.
  //   - priceHistoryHash     : sha256(최근 7일 가격) — 자동 sync 의제 시드 (가격 변동 추적).
  //
  // backwards-compat: 기존 images.{mainImageUrl,detailImageUrls} 키 유지 → 이전 fixture / FE
  //   조회 코드 무영향. 신규 키는 fallback 빈 배열 / 'UNKNOWN' 으로 어댑터 미설정 보호.
  //   supplierMeta 의 각 필드는 옵셔널 — 어댑터가 미설정해도 undefined 로 저장(필터 시 후처리 가드).
  const candidate = await prisma.sourcingCandidate.create({
    data: {
      runId,
      snapshotId: snapshot.id,
      status: 'NEW',
      product: {
        // R29 Phase 2.7.13 결함 #3 근본 해소 (송민호, 2026-05-25):
        //   사용자는 후보 목록에서 "DOMEGGOOK 또는 OWNERCLAN 인지" 를 식별할 수 있어야 한다.
        //   이전에는 snapshot.platform 에만 존재 → candidate JSONB 의 platform 은 null 이었다.
        //   FE 측은 candidate.product.platform 을 직접 사용한다 (필터/배지/카드 표시).
        platform: p.platform,
        sourceProductId: p.sourceProductId,
        sourceSkuCode: p.sourceSkuCode,
        title: p.title,
        categoryPath: p.categoryPath,
        kind: deriveKind(p.categoryPath, autoIndexCtx?.searchCategoryPath),
        images: { mainImageUrl: p.mainImageUrl, detailImageUrls: p.detailImageUrls },
        // 신규 검증 채널 키 (사용자 요구사항)
        imageUrls: p.imageUrls ?? [],
        sourceUrl: p.sourceUrl ?? p.sourceProductUrl ?? '',
        imageRightsStatus: p.imageRightsStatus ?? 'UNKNOWN',
        // R10 Phase 1 신규 — 상세설명 권리 (18 lock #4 운영 강화).
        // fail-safe fallback 'UNKNOWN' — 어댑터 미설정 시 silent CLEAR 회피하여 자동 광고 차단.
        descriptionRightsStatus: p.descriptionRightsStatus ?? 'UNKNOWN',
        // 카피(광고 문구) 사용권 — 사장 요청 2026-05-31. 도매 API 미제공 → UNKNOWN fail-safe(수동 rights-review 확정).
        copyRightsStatus: p.copyRightsStatus ?? 'UNKNOWN',
        // R29 Phase 2.5 신규 (송민호, 2026-05-24) — 상품 상세 설명 (markdown).
        // FE candidate detail page 의 description section 데이터 source.
        // petshop ExportPackageItem.product.descriptionMarkdown 와 1:1 정합 — Connector dry-run 자동 전송.
        // 어댑터 미설정 시 undefined — FE 가 description section 미렌더 (placeholder 0 — 자기합리화 회피).
        description: p.description,
        // R11-2 P1-1/P1-2 공급자 메타 6필드 묶음 (gap-analysis §5-B).
        // 어댑터 미설정 필드는 supplierMeta 객체에 undefined 로 저장 — JSONB 직렬화 시 키 자체 누락.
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
        // 저장 의도:
        //   - 운영자가 후보 카드에서 "다른 도매처 N건 더보기" 클릭 → alternativeSuppliers 노출.
        //   - 가격 통계 (min/max/avg/median) 는 UI 의 "이 상품 가격 분포" 표시.
        //   - cheapestPlatform 은 primary 의 platform 과 동치이지만 UI 분기 편의 (mock vs live 식별 시드).
        //   - 그룹 1개만 (alternative 0 건) 인 경우에도 빈 배열 저장 — 일관성 확보 (UI 분기 단순화).
        alternativeSuppliers: group.alternativeSuppliers,
        priceStats: group.priceStats,
        cheapestPlatform: group.cheapestPlatform,
        options: p.options,
        // Stage 4-2 (R30 plan, 2026-05-25) — SupplierSizeMapping 자동 매핑 결과 저장.
        //   매핑 1건 이상 매칭 시 sizeChart 객체 저장, 없으면 키 자체 누락 (JSONB 직렬화 시 undefined).
        //   connector.ts buildSizeChart 가 product.sizeChart 우선 사용 (Stage 4-2 후속 Edit 의제).
        //   PATCH /api/candidates/:id/size-chart 수동 오버라이드 (Stage 4-4) 도 본 키 갱신.
        ...(sizeChartForProduct !== undefined ? { sizeChart: sizeChartForProduct } : {}),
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
        // P2 (2026-05-29) 사료/간식 표시기준 scaffold — 「사료관리법」+「사료 등의 기준 및 규격」(2026-01-01).
        //   도매 raw 데이터엔 사료 표시(유통기한/원료명/급여대상/사료유형/유통전문판매업체)가 부재 →
        //   FOOD/TREAT 후보에 빈 scaffold 부여(feedLabelingRequired:true)로 운영자 보완 유도 +
        //   petshop §15c FEED_LABELING_INCOMPLETE 게이트 입력. 운영자가 candidate 편집으로 채우면 WARNING 해소.
        ...(((): Record<string, unknown> => {
          const k = deriveKind(p.categoryPath, autoIndexCtx?.searchCategoryPath);
          return k === 'FOOD' || k === 'TREAT'
            ? {
                complianceNotice: {
                  feedLabelingRequired: true,
                  expiryGuide: null,
                  ingredientName: null,
                  feedingTarget: null,
                  petFoodType: null,
                  distributorInfo: null,
                },
              }
            : {};
        })()),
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
        // R16-3 — candidate AI Success Score + classification 통합 저장.
        // 향후 별도 컬럼 분리 의제 (마이그레이션) — 본 라운드는 JSONB breakdown 확장.
        aiSuccessScore: aiSuccess.aiSuccessScore,
        aiSuccessClassification: aiSuccess.classification,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  // ─── R18-3 (송민호, 2026-05-24) — P2-3 MarketProductMatch + P2-9 TrendSignal 저장 ──────
  //
  // **enrichment 활성 + raw matches/trendResult 있을 때만 저장** (fail-safe).
  //   - enrichment 비활성 → scoreResult 가 EnrichedResult 가 아니라 enrichment 키 부재 → skip.
  //   - matches 빈 배열 또는 undefined → skip (DB 빈 row 저장 회피).
  //   - trendResult undefined → skip.
  //
  // **DB 부하 격리 토글** (COMPETITION_ENRICHMENT_ENABLED) — 매치 수가 mock 3~5건 / candidate 누적 시
  //   트랜잭션 폭주 가능. 별도 ENV 토글로 저장 결정 분리.
  //
  // **fail-safe**: 저장 실패가 sourcing run 전체 차단 X — try/catch 흡수 + log.warn.
  if ('enrichment' in scoreResult) {
    const enriched = scoreResult as Awaited<ReturnType<typeof computeOpportunityScoreWithEnrichment>>;

    // P2-3 — MarketProductMatch 저장.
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
        autoIndexCtx?.logger?.warn({ err, candidateId: candidate.id }, 'P2-3 MarketProductMatch 저장 실패 (fail-safe)');
      }
    }

    // P2-9 — TrendSignal 저장 (어댑터 결과 있을 때만, 신규 5 컬럼 포함).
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
        autoIndexCtx?.logger?.warn({ err, candidateId: candidate.id }, 'P2-9 TrendSignal 저장 실패 (fail-safe)');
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
  // **R29 Phase 2.7.13 결함 #2 근본 해소 (송민호, 2026-05-25)** — 비동기 처리 패턴:
  //   이전 방식 = handler 가 동기 처리 (multiSupplierSearch + createCandidateFromProduct × N건 수행)
  //     → 라이브 모드에서 4-6분 소요 → Next.js dev rewrites proxy 의 30초 timeout 초과
  //     → FE 측 HTTP 500 수신 → 사용자에게 "서버 응답을 처리하지 못했습니다." 알림 노출
  //     → BE 자체는 정상 동작 → DB 에는 60 candidates + SUCCEEDED 저장 (mismatch)
  //
  //   현재 방식 = sourcingRun 생성 후 즉시 응답 (status='RUNNING') + setImmediate 로 백그라운드 처리
  //     → handler 응답 시간 ~50ms (DB INSERT 만)
  //     → FE 는 즉시 sourcingRun ID 수신 → list 에서 status='RUNNING' 으로 바로 표시 가능
  //     → FE polling (GET /api/sourcing-runs/:id) 또는 사용자 수동 새로고침으로 → status='SUCCEEDED' 확인
  //
  //   장기 정합:
  //     - production 에서 = HTTP request 의 timeout 을 절대 넘기지 않음 (mobile 사용자 connection drop 회피)
  //     - job queue 패턴이 표준 (BullMQ 등) — 본 구현 = in-process setImmediate (단일 BE 인스턴스 전제)
  //     - multi-instance 확장 단계에서 = Redis-backed queue 도입 의제 (별 plan)
  //
  //   logger 정합:
  //     - request.log 대신 → fastify.log 사용 (server-level) — request 는 응답 후 dispose 되어 사용 X
  fastify.post('/', { preHandler: requireRole(...SOURCING_WRITE_ROLES) }, async (request, reply) => {
    const parsed = createRunSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '요청 형식이 올바르지 않습니다'));
    }
    const { searchIntent, businessConditions, platforms, deduplicateBy, dedupe } = parsed.data;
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

    // R29 Phase 2.7.13 정합 — test 환경 (NODE_ENV='test') 에서는 동기 처리:
    //   - 비동기 방식 = 응답 후 → polling 이 필요해 = test 에서 결과 검증이 곤란
    //   - test 환경 = 동기 처리 + 응답에 candidates 까지 포함 (이전 통합테스트 회귀 회피)
    //   - production 환경 (`NODE_ENV='production'` 또는 `development`) = 비동기 백그라운드 처리 정합
    // R37 Phase A 2차 (송민호 + 황지원, 2026-05-27): dedupe ctx 전달.
    const ctx = {
      runId: run.id,
      workspaceId,
      searchIntent,
      businessConditions,
      platforms: platforms as SourcePlatformCode[],
      deduplicateBy: deduplicateBy as DeduplicateMethod,
      targetMarginRate,
      dedupe,
      log: fastify.log,
    };

    if (process.env.NODE_ENV === 'test') {
      await runSourcingInBackground(ctx);
      const updated = await prisma.sourcingRun.findUnique({ where: { id: run.id } });
      return sendCreated(reply, updated ?? run);
    }

    // 즉시 응답 — FE 가 sourcingRun ID 수신 + status='RUNNING' 으로 바로 표시
    sendCreated(reply, run);

    // 백그라운드 처리 — setImmediate 로 다음 tick 에 실행 (응답 flush 보장 후 실행)
    setImmediate(() => {
      void runSourcingInBackground(ctx);
    });
  });

  // GET /sourcing-runs — 목록 (SEC-01 — 호출자 workspace 스코프)
  //
  // **R37 (송민호 + 황지원, 2026-05-26)** — 7 차원 다차원 필터 + 6 정렬 옵션 확장 (F1+F2).
  //   기존: workspace + page/limit + createdAt DESC 단일.
  //   확장: keyword (JSONB ILIKE) / status array / platforms JSONB array / category / totalCandidates range / date range / sortBy 6 옵션.
  //   회귀 안전: 모든 필터 optional, default 모두 미적용 시 기존 흐름과 동일.
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리가 올바르지 않습니다'));
    const { page, limit, keyword, status, platforms, category, totalCandidatesMin, totalCandidatesMax, dateFrom, dateTo, sortBy } = q.data;

    // 동적 where 빌드 — workspaceId 는 SEC-01 에 따라 고정.
    const where: Prisma.SourcingRunWhereInput = {
      workspaceId: request.authUser!.workspaceId,
    };

    // F1-2 status (enum array IN)
    if (status && status.length > 0) {
      where.status = { in: status as Prisma.SourcingRunWhereInput['status'] extends { in: infer T } ? T : never };
    }

    // F1-5 totalCandidates 범위
    if (totalCandidatesMin !== undefined || totalCandidatesMax !== undefined) {
      where.totalCandidates = {
        ...(totalCandidatesMin !== undefined ? { gte: totalCandidatesMin } : {}),
        ...(totalCandidatesMax !== undefined ? { lte: totalCandidatesMax } : {}),
      };
    }

    // F1-6 createdAt 범위
    if (dateFrom || dateTo) {
      where.createdAt = {
        ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
        ...(dateTo ? { lte: new Date(dateTo) } : {}),
      };
    }

    // F1-1 keyword + F1-3 platforms + F1-4 category — JSONB path 매칭 (Prisma `path` filter)
    //   searchIntent JSONB 구조: { keyword: string?, categoryPath: string[]?, ... }
    //   Prisma JSONB filter: { path: ['keyword'], string_contains: '...' } 또는 array_contains.
    //   회귀 안전: AND 결합 (모든 필터 충족) — searchIntent OR 분리는 PostgreSQL JSONB 단일 컬럼 한계.
    const jsonbAnd: Prisma.SourcingRunWhereInput[] = [];
    if (keyword && keyword.trim().length > 0) {
      jsonbAnd.push({
        searchIntent: {
          path: ['keyword'],
          string_contains: keyword.trim(),
        },
      });
    }
    if (platforms && platforms.length > 0) {
      // platforms JSONB array — array_contains 1개 이상 매칭 (OR within field)
      // Prisma JSONB array_contains 는 single value 만 지원 → OR 합성.
      jsonbAnd.push({
        OR: platforms.map((p) => ({
          searchIntent: { path: ['platforms'], array_contains: p },
        })),
      });
    }
    if (category) {
      // category 가 categoryPath array 에 포함 (단일 카테고리 prefix 매칭)
      jsonbAnd.push({
        searchIntent: { path: ['categoryPath'], array_contains: category },
      });
    }
    if (jsonbAnd.length > 0) {
      where.AND = jsonbAnd;
    }

    // F1-7 / F2 동적 orderBy 빌드 — 6 옵션
    //   keyword/category 정렬은 JSONB path orderBy 미지원 → Prisma raw 또는 후처리 필요.
    //   본 라운드: createdAt / totalCandidates 4 옵션만 Prisma 직접 지원,
    //   keyword/category alpha 는 createdAt fallback + FE 측 후처리 정렬로 대체.
    let orderBy: Prisma.SourcingRunOrderByWithRelationInput = { createdAt: 'desc' };
    switch (sortBy) {
      case 'createdAt_asc':
        orderBy = { createdAt: 'asc' };
        break;
      case 'totalCandidates_desc':
        orderBy = { totalCandidates: 'desc' };
        break;
      case 'totalCandidates_asc':
        orderBy = { totalCandidates: 'asc' };
        break;
      case 'keyword_asc':
      case 'category_asc':
        // JSONB orderBy Prisma 미지원 — createdAt fallback + FE 후처리로 대체.
        orderBy = { createdAt: 'desc' };
        break;
      default:
        orderBy = { createdAt: 'desc' };
    }

    const [items, total] = await Promise.all([
      prisma.sourcingRun.findMany({
        where,
        orderBy,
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
      // 트랜잭션 — DELETE + AuditLog 저장을 원자화.
      //
      // 정합 근거: hard delete 정책 (인사이트 발견 7) 에서도 *행위 기록*은 별도 저장하여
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
