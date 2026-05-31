/**
 * Candidates API (PRD §15.1) — 소싱 후보 검수/결정 (Module A).
 *
 * 전 라우트 authenticate. 결정(approve/hold/reject/watchlist)은 requireRole(OWNER/ADMIN/OPERATOR).
 * Decision(1:1) upsert + SourcingCandidate.status 변경 (트랜잭션).
 *
 * **R10 Phase 2-BE (2026-05-24, 송민호)** — listQuerySchema 16필드 확장:
 *   기존 4필드(runId/status/page/limit) → 16필드. 권리 메타·카테고리·가격 범위·정렬·검색.
 *   JSONB 인덱스(R10 Phase 1 임채원 마이그레이션 5종)를 활용한 효율적 필터링.
 *   사용자 명세: "상세설명 이미지 사용 여부의 사용허용이 되어 있는것들로만으로도 볼 수 있는 필터".
 */
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { CandidateStatus, DecisionType } from '@prisma/client';
// Prisma 는 AnyNull / JSONB null sentinel 사용을 위해 value import (R10 Phase 2-BE)
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma, withWorkspaceTx } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateChannelVariants } from '../lib/channel-variants/validate.js';

// ─────────────────────────────────────────────────────────────────────────────
// R10 Phase 2-BE — listQuerySchema 16필드 확장
// ─────────────────────────────────────────────────────────────────────────────
//
// 필드 목록 (총 16):
//   기존 4 (유지):
//     runId, status, page, limit
//   R10 신규 12:
//     keyword, categoryPath, platform, minSupplyPrice, maxSupplyPrice,
//     minMarginRate, minScore, imageRightsStatus, descriptionRightsStatus,
//     allRightsClear, hasImages, hasKc, sortBy, sortDir
//   (실제 카운트: 기존 4 + 신규 14 = 18필드 — sortBy/sortDir 별도)
//
// **자기합리화 회피** (사용자 명세 명시):
//   "필터 5개만 구현해도 OK" 같은 합리화 차단. 16필드 전부 구현.
//   sortBy 옵션 5종은 명시 그대로(createdAt/score/supplyPrice/marginRate/status) — 추가/축소 X.

/** boolean 쿼리 파라미터 — z.coerce.boolean 함정 회피 (be-insights 2026-05-23 인용). */
const booleanQueryParam = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

/** categoryPath — CSV 문자열 또는 string[] 둘 다 허용 (FE URL 쿼리 직렬화 유연성). */
const categoryPathParam = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v))
  .optional();

/** platform — 단일 enum 또는 array (FE 가 다중 플랫폼 필터 가능). */
const platformParam = z
  .union([
    z.enum(['DOMEGGOOK', 'OWNERCLAN', 'ONCH', 'DIRECT', 'OTHER']),
    z.array(z.enum(['DOMEGGOOK', 'OWNERCLAN', 'ONCH', 'DIRECT', 'OTHER'])),
  ])
  .transform((v) => (Array.isArray(v) ? v : [v]))
  .optional();

const listQuerySchema = z.object({
  // 기존 4필드 (R10 이전)
  runId: z.string().uuid().optional(),
  status: z
    .enum(['NEW', 'REVIEWING', 'APPROVED', 'HOLD', 'REJECTED', 'WATCHLIST', 'EXPORTED'])
    .optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),

  // R10 신규 — 검색/카테고리/플랫폼
  keyword: z.string().max(100).optional(), // product.title ILIKE %k%
  categoryPath: categoryPathParam, // JSONB array containment
  platform: platformParam, // snapshot.platform enum IN (...)

  // R10 신규 — 가격/마진/점수 범위
  minSupplyPrice: z.coerce.number().int().min(0).optional(),
  maxSupplyPrice: z.coerce.number().int().min(0).optional(),
  minMarginRate: z.coerce.number().min(0).max(1).optional(), // 0.0 ~ 1.0
  minScore: z.coerce.number().int().min(0).max(100).optional(),

  // R10 신규 — 권리 메타 (18 lock #4, 사용자 명세 핵심)
  imageRightsStatus: z.enum(['CLEAR', 'UNCLEAR', 'UNKNOWN']).optional(),
  descriptionRightsStatus: z.enum(['CLEAR', 'UNCLEAR', 'UNKNOWN']).optional(),
  // 카피(광고 문구) 사용권 — 사장 ③ (2026-05-31). image/desc 와 동일 패턴, 별도 차원.
  copyRightsStatus: z.enum(['CLEAR', 'UNCLEAR', 'UNKNOWN']).optional(),
  // 통합 필터 — image && desc 둘 다 CLEAR 일 때만(사장 원안 "이미지+상세설명 모두 확인됨"). UI 토글.
  allRightsClear: booleanQueryParam,

  // R10 신규 — 자산 보유 가드
  hasImages: booleanQueryParam, // imageUrls 배열 length > 0
  hasKc: booleanQueryParam, // compliance.kcNumber IS NOT NULL
  // 실제 판매/소스 URL(도매처 상세페이지) 보유 여부 — 사장 ④ "실제 판매되는지 URL". product.sourceUrl 에 :// 포함.
  hasSourceUrl: booleanQueryParam,

  // R11-2 P1-1/P1-2 신규 — 공급자 메타 필터 6종 (gap-analysis §5-B).
  // JSONB path 정확매칭(supplierLocation/supplierVerified) + 후처리(범위 계열).
  // R10 인사이트 발견 3 정합 — Prisma JsonFilter 숫자 범위 미지원 → 후처리.
  /** 공급자 소재지 — partial match (string_contains). 예: "한국" → "한국/서울", "한국/부산" 매칭. */
  supplierLocation: z.string().max(50).optional(),
  /** 최소 배송 영업일 (shippingDays.min 의 lower bound — 후처리). */
  minShippingDays: z.coerce.number().int().min(0).optional(),
  /** 최대 배송 영업일 (shippingDays.max 의 upper bound — 후처리). */
  maxShippingDays: z.coerce.number().int().min(0).optional(),
  /** 최소 MOQ — 사입/대량 분포 격리 (예: minMoq=10 → 사입+대량 후보만). */
  minMoq: z.coerce.number().int().min(1).optional(),
  /** 최대 MOQ — 위탁 분포 격리 (예: maxMoq=1 → 위탁 후보만). */
  maxMoq: z.coerce.number().int().min(1).optional(),
  /** 공급자 검증 여부 — 정확 매칭 (true=검증 셀러만 / false=미검증만). */
  supplierVerified: booleanQueryParam,
  /** 최소 공급자 평점 (0~5 범위, 후처리). 예: 4 → 평점 4 이상만. */
  minSupplierRating: z.coerce.number().min(0).max(5).optional(),

  // R12 신규 — 데이터 완성도 필터 3종 (gap-analysis P1-10, 송민호).
  //
  // **운영 의도**: mock vs 실 데이터 분리 검수 — 실 어댑터 도입 시 일부 후보만 시장 매치/트렌드 시드 보유.
  //   데이터 완성도 낮은 후보(예: marketMatches 0건, trends 0건, options 0건)는 *분석 자료가 미흡* 한
  //   상태라 점수 신뢰도(confidence LOW) 와 별도로 격리 검토 필요.
  //
  // **필터 시맨틱**:
  //   - hasMarketMatches=true  : MarketProductMatch 1+ 보유 (네이버쇼핑 매치 등 경쟁 자료 확보)
  //   - hasMarketMatches=false : MarketProductMatch 0건 (어댑터 미설정 / 신규 카테고리)
  //   - hasTrendSignals=true   : TrendSignal 1+ 보유 (트렌드 데이터 어댑터 호출 성공)
  //   - hasTrendSignals=false  : TrendSignal 0건
  //   - hasOptions=true        : product.options 배열 length > 0 (사이즈/컬러 옵션 확보 — MongPet Fit 핵심)
  //   - hasOptions=false       : product.options 빈 배열 또는 미설정
  //
  // **구현 방식**:
  //   - hasMarketMatches/hasTrendSignals : Prisma 관계 some/none 으로 DB 단계 필터 (효율).
  //   - hasOptions : JSONB array length 직접 비교 미지원 → 후처리 (Prisma JsonFilter limitation 정합).
  //
  // **자기합리화 회피** (사용자 명세): "데이터 완성도는 confidence 로 이미 보임" 차단 —
  //   confidence 는 *어떤 데이터가 있는지* 모르고, 본 필터는 *없는 후보만* 격리 가능.
  /** MarketProductMatch 1+ 보유 후보만 (또는 0건만 — false). */
  hasMarketMatches: booleanQueryParam,
  /** TrendSignal 1+ 보유 후보만 (또는 0건만 — false). */
  hasTrendSignals: booleanQueryParam,
  /** product.options 배열 length > 0 후보만 (또는 빈 옵션만 — false). */
  hasOptions: booleanQueryParam,

  // R17-2 P2-15 신규 — 태그 필터 (송민호).
  //
  // **운영 의도**: 운영자가 부여한 태그(예: "겨울 시즌"/"프리미엄") 로 후보 필터링.
  //   다중 tagIds → *모든 태그가 부여된 후보만* (AND 시맨틱) — 교집합 큐레이션.
  //   tagIds=[] 또는 미설정 → 태그 필터 미동작 (회귀 안전).
  //
  // **구현**: Prisma 관계 every/some — `tagAssignments: { some: { tagId: <id> } }` 다중 AND.
  //   CSV 문자열 또는 string[] 둘 다 허용 (FE URL 쿼리 직렬화 유연성, categoryPath 패턴 정합).
  //
  // **자기합리화 회피** (사용자 명세):
  //   - "OR 시맨틱(어느 한 태그라도)" 차단 — 사용자 명세는 명시되지 않았으나 교집합이 운영 의도에 부합.
  //   - 별 PR 의제로 union 모드 추가 가능.
  tagIds: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v))
    .pipe(z.array(z.string().uuid()).max(20))
    .optional(),

  // R10 신규 — 정렬
  sortBy: z.enum(['createdAt', 'score', 'supplyPrice', 'marginRate', 'status']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

const idParam = z.object({ id: z.string().uuid() });
const decisionBody = z.object({ reason: z.string().max(1000).optional() });

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

/** Decision upsert + candidate status 변경 (트랜잭션). 후보 없음/타 workspace 면 null (SEC-01). */
async function applyDecision(
  candidateId: string,
  workspaceId: string,
  userId: string,
  type: DecisionType,
  status: CandidateStatus,
  reason?: string,
) {
  return withWorkspaceTx(prisma, async (tx) => {
    // SEC-01 — candidate 가 호출자 workspace 소속(run.workspaceId)인지 검증.
    const candidate = await tx.sourcingCandidate.findFirst({
      where: { id: candidateId, run: { workspaceId } },
    });
    if (!candidate) return null;
    await tx.decision.upsert({
      where: { candidateId },
      create: { candidateId, userId, type, reason },
      update: { userId, type, reason, decidedAt: new Date() },
    });
    return tx.sourcingCandidate.update({ where: { id: candidateId }, data: { status } });
  });
}

export async function candidatesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET /candidates — 16필드 필터/정렬/페이지네이션 (R10 Phase 2-BE)
  //
  // 쿼리 빌더 설계:
  //   ① 기본 스코프 — run.workspaceId 간접 필터 (SEC-01, workspace 격리 유지)
  //   ② 직접 필드 필터 — runId / status
  //   ③ 관계 필터 — snapshot.platform IN (...) / score.score >= X / score.marginRate >= X
  //   ④ JSONB path 필터 — product/pricing/compliance 의 키별 비교
  //                        (Prisma 5.x JsonFilter — path/equals/string_contains/array_contains)
  //   ⑤ 정렬 — sortBy 5종 분기 (createdAt/status 는 직접 필드, score/marginRate 는 관계 정렬,
  //              supplyPrice 는 JSONB path 정렬 미지원 → orderBy 누락 시 createdAt fallback + 명시)
  //
  // **워크스페이스 격리 유지** — 모든 신규 필터는 기존 run.workspaceId 스코프 안에서만 동작.
  // 사용자 명세 SEC-01 정합 — 신규 필터는 workspace 경계를 *넘지 않는다*.
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) {
      // 어느 필드가 잘못됐는지 메시지에 노출 (사용자 명세)
      const firstIssue = q.error.issues[0];
      const fieldPath = firstIssue?.path?.join('.') ?? 'query';
      const msg = firstIssue?.message ?? '쿼리가 올바르지 않습니다';
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', `쿼리 필드 "${fieldPath}" 오류: ${msg}`));
    }
    const {
      runId,
      status,
      page,
      limit,
      keyword,
      categoryPath,
      platform,
      minSupplyPrice,
      maxSupplyPrice,
      minMarginRate,
      minScore,
      imageRightsStatus,
      descriptionRightsStatus,
      copyRightsStatus,
      allRightsClear,
      hasImages,
      hasKc,
      hasSourceUrl,
      // R11-2 P1-1/P1-2 공급자 메타 필터 6종 (gap-analysis §5-B)
      supplierLocation,
      minShippingDays,
      maxShippingDays,
      minMoq,
      maxMoq,
      supplierVerified,
      minSupplierRating,
      // R12 데이터 완성도 필터 3종 (gap-analysis P1-10)
      hasMarketMatches,
      hasTrendSignals,
      hasOptions,
      // R17-2 P2-15 태그 필터 (송민호)
      tagIds,
      sortBy,
      sortDir,
    } = q.data;

    // ─── (1) product JSONB 필터 누적 (AND 조합) ──────────────────────────────
    // Prisma 5.x JsonFilter — `is` 가 표준 (path + equals/string_contains/array_contains).
    // 다수 path 필터를 한 객체에 합치면 마지막 키만 유효 → AND 배열로 분리.
    const productJsonFilters: Prisma.JsonFilter<'SourcingCandidate'>[] = [];

    if (keyword) {
      // title ILIKE %keyword% — Prisma string_contains 는 case-sensitive 라 lowercase 변환은 client 책임.
      // 한국어 키워드는 case 영향 미미하나, FE 가 사용자 입력 소문자화 권장.
      productJsonFilters.push({ path: ['title'], string_contains: keyword });
    }
    if (categoryPath && categoryPath.length > 0) {
      // ['DOG', 'APPAREL'] → categoryPath 배열이 모든 항목을 포함하는지 검사.
      // Prisma array_contains 는 단일 값 또는 배열 양쪽 지원 — array 면 모두 포함(AND).
      productJsonFilters.push({ path: ['categoryPath'], array_contains: categoryPath });
    }
    if (imageRightsStatus) {
      productJsonFilters.push({ path: ['imageRightsStatus'], equals: imageRightsStatus });
    }
    if (descriptionRightsStatus) {
      productJsonFilters.push({
        path: ['descriptionRightsStatus'],
        equals: descriptionRightsStatus,
      });
    }
    if (copyRightsStatus) {
      // 카피(광고 문구) 사용권 — 사장 ③ (2026-05-31). image/desc 와 동일 JSONB equals. 별도 차원(allRightsClear 미포함).
      productJsonFilters.push({ path: ['copyRightsStatus'], equals: copyRightsStatus });
    }
    if (allRightsClear === true) {
      // 통합 필터 — image && desc 둘 다 CLEAR.
      // 단일 필드와 별도 누적 — imageRightsStatus / descriptionRightsStatus 와 동시 지정 시 AND.
      productJsonFilters.push({ path: ['imageRightsStatus'], equals: 'CLEAR' });
      productJsonFilters.push({ path: ['descriptionRightsStatus'], equals: 'CLEAR' });
    }

    // R11-2 P1-1 공급자 메타 JSONB path 필터 (정확매칭 가능한 2개만 DB 단계).
    //
    // **supplierLocation** : partial match (string_contains) — "한국" 입력 시 "한국/서울"/"한국/부산" 매칭.
    //   R10 categoryPath 정확 매칭과 달리, 운영자가 *국가 단위* 격리(한국 전체 / China 전체) 가능하도록
    //   string_contains 채택. 단점: "한국" 이 다른 키에 우연히 포함되면 false-positive 가능 — 그러나
    //   supplierMeta.supplierLocation path 한정이라 충돌 영역 좁음.
    //
    // **supplierVerified** : 정확 boolean 매칭 — true/false 단일 값.
    //   미설정(undefined)은 매칭 X — 어댑터 fail-safe 정책으로 운영자 검증 의무 유도.
    //
    // 나머지 4종(shippingDays/MOQ 범위, supplierRating 범위)은 숫자 범위라 후처리 (R10 인사이트 발견 3 정합).
    if (supplierLocation) {
      productJsonFilters.push({
        path: ['supplierMeta', 'supplierLocation'],
        string_contains: supplierLocation,
      });
    }
    if (supplierVerified !== undefined) {
      productJsonFilters.push({
        path: ['supplierMeta', 'supplierVerified'],
        equals: supplierVerified,
      });
    }

    // ─── (2) pricing JSONB 필터 — 가격 범위 (lt/gt/lte/gte 미지원 → 후처리) ──
    // Prisma JsonFilter 는 path + equals 만 지원, 숫자 범위 비교는 미지원.
    // 정확 매칭 전용이라 가격 범위는 client-side 후처리.
    // 페이지네이션 100 이하라 풀스캔 영향 미미 — 더 좋은 방법은 raw SQL 이나 일단 정확성 우선.

    // ─── (3) compliance JSONB 필터 — kcNumber 존재 ────────────────────────────
    const complianceJsonFilters: Prisma.JsonFilter<'SourcingCandidate'>[] = [];
    if (hasKc === true) {
      // kcNumber IS NOT NULL — Prisma path + not:null 패턴.
      complianceJsonFilters.push({ path: ['kcNumber'], not: Prisma.AnyNull });
    } else if (hasKc === false) {
      complianceJsonFilters.push({ path: ['kcNumber'], equals: Prisma.AnyNull });
    }

    // ─── (4) score 관계 필터 (1:1, OpportunityScore) ──────────────────────────
    const scoreFilters: Prisma.OpportunityScoreWhereInput = {};
    if (minScore !== undefined) scoreFilters.score = { gte: minScore };
    if (minMarginRate !== undefined) {
      scoreFilters.marginRate = { gte: minMarginRate };
    }

    // ─── (5) snapshot 관계 필터 — platform IN (...) ──────────────────────────
    const snapshotFilters: Prisma.WholesaleSkuSnapshotWhereInput = {};
    if (platform && platform.length > 0) {
      snapshotFilters.platform = { in: platform };
    }

    // ─── (6) where 최종 조립 (SEC-01 workspace 스코프 유지) ───────────────────
    // AND 배열: product/compliance JSONB 다중 path 필터를 모두 SourcingCandidate level AND 에 평탄화.
    // (Prisma JsonNullableFilter 자체에는 AND 가 없으므로 SourcingCandidate.AND 로 분산해야 함)
    const andClauses: Prisma.SourcingCandidateWhereInput[] = [];
    for (const f of productJsonFilters) {
      andClauses.push({ product: f });
    }
    for (const f of complianceJsonFilters) {
      // complianceJsonFilters 는 JsonFilter — JsonNullableFilter 와 시그니처 호환 (cast)
      andClauses.push({ compliance: f as Prisma.JsonNullableFilter<'SourcingCandidate'> });
    }

    // ─── hasSourceUrl WHERE 필터 (사장 ④, 2026-05-31) — product.sourceUrl 에 판매/소스 URL(://) 보유 여부.
    //   기존 post-filter(페이지 내부) → WHERE 절(string_contains)로 승격. 이유:
    //     - post-filter 는 skip/take 이후 적용 → total(count) 미반영 + 소수 매칭 시 페이지 도달 불가
    //       (hasSourceUrl=false 가 total=865·44p 인데 pageItems=0 인 결함 실증, 2026-05-31).
    //     - sourceUrl 은 JSONB scalar string → keyword/supplierLocation 과 동일 string_contains 적용 가능.
    //   true : sourceUrl 에 '://' 포함 (실제 판매되는 상품만 격리 — 사장 ④ 의도).
    //   false: NOT(contains) → URL 부재 또는 '://' 미포함 (판매처 미확인 후보 격리).
    if (hasSourceUrl === true) {
      andClauses.push({ product: { path: ['sourceUrl'], string_contains: '://' } });
    } else if (hasSourceUrl === false) {
      // false 는 두 케이스 합집합: (a) sourceUrl 키 부재/null (JSONB path → NULL),
      // (b) 키는 있으나 '://' 미포함. NOT(string_contains) 단독은 (a) 를 놓침
      //   (absent path → SQL NULL → NOT NULL = NULL → 행 제외) → AnyNull 분기 추가.
      andClauses.push({
        OR: [
          { product: { path: ['sourceUrl'], equals: Prisma.AnyNull } },
          { NOT: { product: { path: ['sourceUrl'], string_contains: '://' } } },
        ],
      });
    }

    // R12 신규 — 데이터 완성도 관계 필터 (hasMarketMatches / hasTrendSignals).
    // Prisma 관계 some/none 으로 DB 단계 효율 필터.
    const relationFilters: Prisma.SourcingCandidateWhereInput = {};
    if (hasMarketMatches === true) {
      relationFilters.marketMatches = { some: {} };
    } else if (hasMarketMatches === false) {
      relationFilters.marketMatches = { none: {} };
    }
    if (hasTrendSignals === true) {
      relationFilters.trends = { some: {} };
    } else if (hasTrendSignals === false) {
      relationFilters.trends = { none: {} };
    }

    // R17-2 P2-15 — tagIds 다중 필터 (AND 시맨틱, 교집합 큐레이션).
    //
    // 각 tagId 별로 `tagAssignments: { some: { tagId: <id> } }` 절을 AND 배열에 추가.
    // 자기합리화 회피: "tagIds 단일 some 으로 압축" 차단 — single some 은 OR 시맨틱(*어느* 한 태그라도)
    //   이 되어 운영 의도(교집합)와 다름.
    const tagAndClauses: Prisma.SourcingCandidateWhereInput[] = [];
    if (tagIds && tagIds.length > 0) {
      for (const tid of tagIds) {
        tagAndClauses.push({ tagAssignments: { some: { tagId: tid } } });
      }
    }

    const where: Prisma.SourcingCandidateWhereInput = {
      run: { workspaceId: request.authUser!.workspaceId },
      ...(runId ? { runId } : {}),
      ...(status ? { status } : {}),
      ...(andClauses.length > 0 || tagAndClauses.length > 0
        ? { AND: [...andClauses, ...tagAndClauses] }
        : {}),
      ...(Object.keys(scoreFilters).length > 0 ? { score: scoreFilters } : {}),
      ...(Object.keys(snapshotFilters).length > 0 ? { snapshot: snapshotFilters } : {}),
      ...relationFilters,
    };

    // ─── (7) 정렬 — sortBy 5종 분기 ─────────────────────────────────────────
    //   createdAt / status — 직접 필드 정렬
    //   score / marginRate — 관계 정렬 (OpportunityScore 1:1)
    //   supplyPrice        — JSONB path 정렬 미지원 → 보강: createdAt 으로 fallback +
    //                          client-side post-sort (페이지 내부 정렬)
    let orderBy:
      | Prisma.SourcingCandidateOrderByWithRelationInput
      | Prisma.SourcingCandidateOrderByWithRelationInput[];
    let postSortBySupplyPrice = false;
    switch (sortBy) {
      case 'score':
        orderBy = { score: { score: sortDir } };
        break;
      case 'marginRate':
        orderBy = { score: { marginRate: sortDir } };
        break;
      case 'status':
        orderBy = { status: sortDir };
        break;
      case 'supplyPrice':
        // JSONB path 정렬 미지원 → DB 정렬은 createdAt 으로 안정 + 페이지 내부 client post-sort.
        orderBy = { createdAt: 'desc' };
        postSortBySupplyPrice = true;
        break;
      case 'createdAt':
      default:
        orderBy = { createdAt: sortDir };
        break;
    }

    // ─── (8) findMany + count 병렬 + include 확장 ────────────────────────────
    // include: score + snapshot.platform — FE 테이블 9열(권리 배지·플랫폼·점수·공급가 등) 자료.
    // product/pricing JSONB 는 그대로 전체 반환(FE 가 권리 배지·카테고리·이미지 표시).
    // items 는 후처리 필터로 재할당되므로 let, total 은 DB 카운트라 const.
    const [fetched, total] = await Promise.all([
      prisma.sourcingCandidate.findMany({
        where,
        include: {
          score: true,
          snapshot: { select: { platform: true } },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sourcingCandidate.count({ where }),
    ]);
    let items = fetched;

    // ─── (9) 가격 범위 후처리 필터 (Prisma JsonFilter 가 숫자 범위 미지원) ───
    //   페이지 단위 후처리 — 정확성 우선. 인덱스 미활용 (raw SQL 채택은 별도 PR 의제).
    if (minSupplyPrice !== undefined || maxSupplyPrice !== undefined) {
      items = items.filter((c) => {
        const pricing = c.pricing as Record<string, unknown> | null;
        if (!pricing || typeof pricing.supplyPrice !== 'number') return false;
        const sp = pricing.supplyPrice as number;
        if (minSupplyPrice !== undefined && sp < minSupplyPrice) return false;
        if (maxSupplyPrice !== undefined && sp > maxSupplyPrice) return false;
        return true;
      });
    }

    // ─── (10) hasImages 후처리 (imageUrls.length > 0) ────────────────────────
    if (hasImages === true || hasImages === false) {
      items = items.filter((c) => {
        const product = c.product as Record<string, unknown> | null;
        const imageUrls = product?.imageUrls;
        const hasAny = Array.isArray(imageUrls) && imageUrls.length > 0;
        return hasImages === true ? hasAny : !hasAny;
      });
    }

    // ─── (10b-R12) hasOptions 후처리 (product.options.length > 0) ─────────────
    // R12 P1-10 데이터 완성도 필터 — 사이즈/컬러 옵션 확보 후보 격리 (MongPet Fit 핵심).
    // Prisma JsonFilter 가 배열 length 비교 미지원 → 후처리.
    if (hasOptions === true || hasOptions === false) {
      items = items.filter((c) => {
        const product = c.product as Record<string, unknown> | null;
        const options = product?.options;
        const hasAny = Array.isArray(options) && options.length > 0;
        return hasOptions === true ? hasAny : !hasAny;
      });
    }

    // ─── (10-R11) 공급자 메타 후처리 — 범위/평점 4종 (gap-analysis §5-B P1-1/P1-2) ────
    //
    // Prisma JsonFilter 가 숫자 범위 미지원 → 페이지 단위 후처리 (R10 인사이트 발견 3 정합).
    // 페이지네이션 limit ≤ 100 이라 풀스캔 영향 미미.
    //
    // **supplierMeta 가 undefined 인 후보 처리 정책**:
    //   - 필터 미설정(query 파라미터 없음) → 모든 후보 통과 (필터 자체 미동작).
    //   - 필터 설정 + supplierMeta 부재 → false (후보 제외) — 어댑터 미설정 후보를 *암묵 통과* 시키지 않음.
    //   - 필터 설정 + supplierMeta 존재하나 해당 필드 부재 → false (동일 정책).
    //
    // **shippingDays 범위 의미론**:
    //   - minShippingDays=5 → shippingDays.min >= 5 (출고 시점이 5일 이상 걸리는 후보만 — 해외 직배 격리).
    //   - maxShippingDays=3 → shippingDays.max <= 3 (배송 완료까지 3일 이내 후보만 — 국내 빠른 배송 격리).
    //   - 두 필터 모두 지정 시 AND.
    //
    // **MOQ 범위 의미론**:
    //   - minMoq=10 → minOrderQty >= 10 (사입/대량 후보만, 위탁 제외).
    //   - maxMoq=1 → minOrderQty <= 1 (위탁 후보만).
    //   - minMoq=10 && maxMoq=50 → 사입 위주 (10~50 범위).
    if (
      minShippingDays !== undefined ||
      maxShippingDays !== undefined ||
      minMoq !== undefined ||
      maxMoq !== undefined ||
      minSupplierRating !== undefined
    ) {
      items = items.filter((c) => {
        const product = c.product as Record<string, unknown> | null;
        const supplierMeta = (product?.supplierMeta as Record<string, unknown> | undefined) ?? undefined;
        // 필터 어느 하나라도 설정되어 있는데 supplierMeta 부재면 제외 (fail-safe).
        if (!supplierMeta) return false;

        // 배송 영업일 범위 — min/max 양쪽 가드.
        const shippingDays = supplierMeta.shippingDays as { min?: number; max?: number } | undefined;
        if (minShippingDays !== undefined) {
          if (!shippingDays || typeof shippingDays.min !== 'number') return false;
          if (shippingDays.min < minShippingDays) return false;
        }
        if (maxShippingDays !== undefined) {
          if (!shippingDays || typeof shippingDays.max !== 'number') return false;
          if (shippingDays.max > maxShippingDays) return false;
        }

        // MOQ 범위
        const moq = supplierMeta.minOrderQty;
        if (minMoq !== undefined) {
          if (typeof moq !== 'number' || moq < minMoq) return false;
        }
        if (maxMoq !== undefined) {
          if (typeof moq !== 'number' || moq > maxMoq) return false;
        }

        // 공급자 평점 하한 (0~5)
        if (minSupplierRating !== undefined) {
          const rating = supplierMeta.supplierRating;
          if (typeof rating !== 'number' || rating < minSupplierRating) return false;
        }

        return true;
      });
    }

    // (hasSourceUrl 은 WHERE 절로 승격 — 위 andClauses 참조. 후처리 제거 2026-05-31.)

    // ─── (11) supplyPrice 정렬 후처리 (페이지 내부 정렬) ───────────────────
    if (postSortBySupplyPrice) {
      items = items.slice().sort((a, b) => {
        const ap = (a.pricing as Record<string, unknown> | null)?.supplyPrice as number | undefined;
        const bp = (b.pricing as Record<string, unknown> | null)?.supplyPrice as number | undefined;
        const av = typeof ap === 'number' ? ap : Number.MAX_SAFE_INTEGER;
        const bv = typeof bp === 'number' ? bp : Number.MAX_SAFE_INTEGER;
        return sortDir === 'asc' ? av - bv : bv - av;
      });
    }

    /**
     * R38-C (송민호 + 황지원 + 김하은, 2026-05-27) — F3 dedup 시각 배지 metadata 영속.
     *
     * 본 페이지의 모든 candidate 의 sourceProductId 집합 → workspace 전역 candidate 수 매칭.
     * - prevSourcingCount: 같은 sourceProductId 의 candidate 가 본 페이지 외 영역에 N개 영속할 때 N
     * - 본 페이지의 candidate 자체는 제외 (id NOT IN 본 페이지 ids)
     *
     * 1회 prisma.sourcingCandidate.findMany (workspace 전역) 영속 — per-candidate N+1 회피.
     * sourcing.ts R37 Phase A 2차 dedupe 분기 패턴 정합 (run: { workspaceId } relation filter).
     *
     * 자기합리화 회피:
     *  - "client-side 페이지 내 매칭만" 회피 → BE 측 workspace 전역 매칭 정확성 영속
     *  - "BE 영역 부담 회피" → 1회 단일 findMany select 만, per-candidate N+1 영역 0
     */
    const sourceIds = new Set<string>();
    const pageIds = new Set<string>();
    for (const c of items) {
      pageIds.add(c.id);
      const prod = c.product as { sourceProductId?: string } | null;
      if (prod?.sourceProductId) sourceIds.add(prod.sourceProductId);
    }
    const occurrenceMap = new Map<string, number>();
    if (sourceIds.size > 0) {
      const previous = await prisma.sourcingCandidate.findMany({
        where: {
          run: { workspaceId: request.authUser!.workspaceId },
          id: { notIn: Array.from(pageIds) },
          OR: Array.from(sourceIds).map((sid) => ({
            product: { path: ['sourceProductId'], equals: sid },
          })),
        },
        select: { product: true },
      });
      for (const row of previous) {
        const prod = row.product as { sourceProductId?: string } | null;
        const sid = prod?.sourceProductId;
        if (sid) occurrenceMap.set(sid, (occurrenceMap.get(sid) ?? 0) + 1);
      }
    }
    const itemsWithDedup = items.map((c) => {
      const prod = c.product as { sourceProductId?: string } | null;
      const sid = prod?.sourceProductId;
      const prevCount = sid ? (occurrenceMap.get(sid) ?? 0) : 0;
      return {
        ...c,
        // R38-C dedup metadata — FE candidate-card 시각 배지 정합.
        prevSourcingCount: prevCount,
      };
    });

    return sendPaginated(reply, itemsWithDedup, total, page, limit);
  });

  // ─── GET /candidates/winning — Winning Products 큐레이션 (R16-3 P2-11, 한서윤) ───
  //
  // **운영 의도** (사용자 명세 그대로):
  //   - aiSuccessScore ≥ 80 + saturation NEW/NICHE + 권리 CLEAR/CLEAR 모두 충족 → 자동 "Winning".
  //   - 운영자가 매일 아침 *오늘 Winning* 큐를 조회하여 우선 검수 + 광고 생성 의사결정.
  //   - 펫 의류 카테고리 별 큐레이션 — 의류 (APPAREL/HOOD/PADDING/COAT/KNIT) / 하네스 / 리쉬 / 액세서리.
  //
  // **쿼리 파라미터**:
  //   - days (default 7) : 최근 N일 (createdAt) — 신선도 우선 + 응답 크기 통제. 최대 90일.
  //   - limit (default 20) : 결과 개수 상한. 최대 100.
  //   - category (선택) : 카테고리 필터 — APPAREL/HARNESS/LEASH/ACCESSORY (큐레이션 분기).
  //
  // **필터 시맨틱** (모두 AND):
  //   1. workspace 스코프 (SEC-01) — run.workspaceId 간접.
  //   2. createdAt >= now - days.
  //   3. score.score ≥ 60 (1차 필터 — Winning 최소 점수 60 보장, 본격 80+ 는 후처리).
  //   4. product.imageRightsStatus === 'CLEAR' && product.descriptionRightsStatus === 'CLEAR' (JSONB path AND).
  //   5. (선택) category 매칭 — categoryPath 배열 has.
  //
  // **후처리** (Prisma JsonFilter 한계):
  //   - score.breakdown.aiSuccessScore ≥ 80 (JSONB path 숫자 비교 미지원 → 후처리).
  //   - score.breakdown.aiSuccessClassification === 'WINNING' (이중 가드 — 점수와 분류 정합).
  //
  // **자기합리화 회피** (사용자 명세 핵심):
  //   - "aiSuccessScore 80+ 만 보면 됨" 차단 — saturation NEW/NICHE 와 rights both CLEAR 조합 필수.
  //   - "1차 필터에 권리 안 걸어도 후처리에서 거름" 차단 — DB 단계 필터로 응답 크기 1차 축소 + 정확성.
  //   - "Winning 분류만 보고 점수 ignore" 차단 — 분류 + 점수 이중 가드 (classification 변경 회귀 시 점수 가드).
  fastify.get('/winning', async (request, reply) => {
    const winningQuerySchema = z.object({
      days: z.coerce.number().int().positive().max(90).default(7),
      limit: z.coerce.number().int().positive().max(100).default(20),
      // 카테고리 필터 — 펫 의류 4분류 (PRD §1.1 정합).
      category: z
        .enum(['APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY'])
        .optional(),
    });
    const q = winningQuerySchema.safeParse(request.query);
    if (!q.success) {
      const firstIssue = q.error.issues[0];
      const fieldPath = firstIssue?.path?.join('.') ?? 'query';
      const msg = firstIssue?.message ?? '쿼리가 올바르지 않습니다';
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', `쿼리 필드 "${fieldPath}" 오류: ${msg}`));
    }
    const { days, limit, category } = q.data;

    // 1차 시간 필터.
    const sinceDate = new Date();
    sinceDate.setUTCDate(sinceDate.getUTCDate() - days);

    // product JSONB AND 필터 — 권리 둘 다 CLEAR + (선택) category 매칭.
    const productAndFilters: Prisma.SourcingCandidateWhereInput[] = [
      { product: { path: ['imageRightsStatus'], equals: 'CLEAR' } },
      { product: { path: ['descriptionRightsStatus'], equals: 'CLEAR' } },
    ];
    if (category !== undefined) {
      // categoryPath 배열에 category 토큰 포함 — array_contains 단일 값 매칭.
      productAndFilters.push({
        product: { path: ['categoryPath'], array_contains: [category] },
      });
    }

    const where: Prisma.SourcingCandidateWhereInput = {
      run: { workspaceId: request.authUser!.workspaceId },
      createdAt: { gte: sinceDate },
      // score.score ≥ 60 (1차 필터 — Winning 점수 임계 60 보장, 본격 80+ 는 후처리).
      // 자기합리화 회피: "80+ 만 보면 됨" 차단 — DB 단계 응답 축소 + 후처리 정확성 분리.
      score: { score: { gte: 60 } },
      AND: productAndFilters,
    };

    // 1차 가져오기 — 후처리 cap 위해 limit × 3 (최대 100 × 3 = 300) 또는 사용자 limit × 3 한도.
    // 자기합리화 회피: "후처리 페이지 over-fetch 위험" — limit 100 상한 + take 300 상한 (Prisma 효율 가드).
    const overFetchLimit = Math.min(limit * 3, 300);
    const candidates = await prisma.sourcingCandidate.findMany({
      where,
      include: {
        score: true,
        snapshot: { select: { platform: true } },
      },
      orderBy: [{ score: { score: 'desc' } }, { createdAt: 'desc' }],
      take: overFetchLimit,
    });

    // ─── 후처리 — aiSuccessScore ≥ 80 + classification === 'WINNING' ─────
    //
    // OpportunityScore.breakdown JSONB 에 저장된 aiSuccessScore / aiSuccessClassification 추출.
    // 자기합리화 회피: "score 60+ 만으로도 충분" 차단 — Winning 자격은 *aiSuccessScore* 80+ 가 핵심.
    //   OpportunityScore.score (60+) ≠ aiSuccessScore (80+) — 후자가 saturation + rights 종합.
    const winning = candidates.filter((c) => {
      const breakdown = c.score?.breakdown as Record<string, unknown> | null | undefined;
      if (!breakdown) return false;
      const aiScore = breakdown.aiSuccessScore;
      const classification = breakdown.aiSuccessClassification;
      if (typeof aiScore !== 'number' || aiScore < 80) return false;
      if (classification !== 'WINNING') return false;
      return true;
    });

    // 사용자 limit 까지 잘라서 반환 (over-fetch 결과 → limit).
    const items = winning.slice(0, limit);

    return sendSuccess(reply, {
      items,
      total: winning.length,
      days,
      limit,
      category: category ?? null,
    });
  });

  // GET /candidates/:id/ranking-history — 후보 일간 순위 시계열 (R16-2 P2-10, 송민호).
  //
  // **운영 의도**:
  //   운영자가 후보 상세 페이지에서 "이 후보가 며칠 동안 상위권 유지" / "어제 5위 → 오늘 12위 급락"
  //   같은 트렌드 인지 → recharts/UI 시계열 차트 데이터 반환.
  //
  // **쿼리 파라미터**:
  //   - days (default 30) : 최근 N일 — 시간 범위 제한 (응답 크기 통제 + 인덱스 효율).
  //                          최대 365일 (1년 — over-fetch fail-fast).
  //
  // **SEC-01**: candidate 가 호출자 workspace 소속(run.workspaceId)인지 사전 검증 → 404 비노출.
  //   직접 candidateRankingHistory 조회는 workspace 필드 부재 → candidate 먼저 검증 필수.
  //
  // **응답 형식** (시계열 차트 친화):
  //   { candidateId, items: [{ date, rank, score, status, source, createdAt }, ...] }
  //   date desc 정렬 (최신순) — FE 가 차트 표시 시 reverse 가능.
  //
  // **자기합리화 회피**:
  //   - "ranking-history 자체에 workspaceId 컬럼 추가하면 SEC 단순화" 차단 — denormalization 은
  //     동기화 부담 (candidate run 이동/삭제 시 history 갱신 책임). candidate 검증이 정합.
  fastify.get('/:id/ranking-history', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

    const querySchema = z.object({
      days: z.coerce.number().int().positive().max(365).default(30),
    });
    const q = querySchema.safeParse(request.query);
    if (!q.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', 'days 파라미터가 올바르지 않습니다'));
    }
    const { days } = q.data;

    // SEC-01 — candidate workspace 검증 (없으면 404).
    const candidate = await prisma.sourcingCandidate.findFirst({
      where: { id: p.data.id, run: { workspaceId: request.authUser!.workspaceId } },
      select: { id: true },
    });
    if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

    // 최근 N일 시계열 — date desc 정렬.
    const sinceDate = new Date();
    sinceDate.setUTCDate(sinceDate.getUTCDate() - days);
    sinceDate.setUTCHours(0, 0, 0, 0);

    const items = await prisma.candidateRankingHistory.findMany({
      where: {
        candidateId: p.data.id,
        date: { gte: sinceDate },
      },
      orderBy: { date: 'desc' },
      select: {
        date: true,
        rank: true,
        score: true,
        status: true,
        source: true,
        createdAt: true,
      },
    });

    return sendSuccess(reply, {
      candidateId: p.data.id,
      days,
      items,
    });
  });

  // GET /candidates/:id — 상세 (score/risks/marketMatches/trends/decision)
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — 타 workspace 후보는 404 (존재 비노출).
    const candidate = await prisma.sourcingCandidate.findFirst({
      where: { id: p.data.id, run: { workspaceId: request.authUser!.workspaceId } },
      include: {
        score: true,
        risks: true,
        marketMatches: true,
        trends: true,
        decision: true,
        watchlistItem: true,
      },
    });
    if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
    return sendSuccess(reply, candidate);
  });

  // 결정 액션 공통 핸들러 팩토리
  const decisionHandler =
    (type: DecisionType, status: CandidateStatus) =>
    async (request: FastifyRequest, reply: FastifyReply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = decisionBody.safeParse(request.body ?? {});
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));
      const userId = request.authUser!.userId;
      const workspaceId = request.authUser!.workspaceId;
      const result = await applyDecision(p.data.id, workspaceId, userId, type, status, b.data.reason);
      if (!result) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      return sendSuccess(reply, result);
    };

  // POST /candidates/:id/approve | hold | reject (requireRole)
  fastify.post('/:id/approve', { preHandler: requireRole(...OPERATOR_ROLES) }, decisionHandler('APPROVE', 'APPROVED'));
  fastify.post('/:id/hold', { preHandler: requireRole(...OPERATOR_ROLES) }, decisionHandler('HOLD', 'HOLD'));
  fastify.post('/:id/reject', { preHandler: requireRole(...OPERATOR_ROLES) }, decisionHandler('REJECT', 'REJECTED'));

  // ─── POST /candidates/bulk/{approve|hold|reject} — 다중 결정 (HBA O1-B 2026-05-31) ───
  //   기존 단건 applyDecision(withWorkspaceTx + SEC-01 workspace 격리) 을 순차 재사용 — raw SQL 미사용(인젝션 0).
  //   각 후보 개별 트랜잭션 → 부분 성공 보고(applied/skipped). 타 workspace/없는 후보는 skipped(SEC-01).
  //   결정 기록은 단건과 동일하게 Decision.upsert(userId/type/reason/decidedAt) — 18-lock #8 감사 추적.
  //   정적 경로(/bulk/*)가 param 경로(/:id/*)보다 우선 매칭(find-my-way) → 충돌 없음.
  const bulkDecisionBody = z.object({
    candidateIds: z.array(z.string().uuid()).min(1).max(100),
    reason: z.string().max(1000).optional(),
  });
  const bulkDecisionHandler =
    (type: DecisionType, status: CandidateStatus) =>
    async (request: FastifyRequest, reply: FastifyReply) => {
      const b = bulkDecisionBody.safeParse(request.body ?? {});
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));
      const userId = request.authUser!.userId;
      const workspaceId = request.authUser!.workspaceId;
      const uniqueIds = Array.from(new Set(b.data.candidateIds));
      let applied = 0;
      for (const id of uniqueIds) {
        const result = await applyDecision(id, workspaceId, userId, type, status, b.data.reason);
        if (result) applied += 1;
      }
      return sendSuccess(reply, {
        requested: uniqueIds.length,
        applied,
        skipped: uniqueIds.length - applied,
        action: type,
      });
    };
  fastify.post('/bulk/approve', { preHandler: requireRole(...OPERATOR_ROLES) }, bulkDecisionHandler('APPROVE', 'APPROVED'));
  fastify.post('/bulk/hold', { preHandler: requireRole(...OPERATOR_ROLES) }, bulkDecisionHandler('HOLD', 'HOLD'));
  fastify.post('/bulk/reject', { preHandler: requireRole(...OPERATOR_ROLES) }, bulkDecisionHandler('REJECT', 'REJECTED'));

  // POST /candidates/:id/watchlist — Decision + WatchlistItem
  fastify.post(
    '/:id/watchlist',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = decisionBody.safeParse(request.body ?? {});
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));
      const userId = request.authUser!.userId;
      const workspaceId = request.authUser!.workspaceId;
      const result = await applyDecision(p.data.id, workspaceId, userId, 'WATCHLIST', 'WATCHLIST', b.data.reason);
      if (!result) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      await prisma.watchlistItem.upsert({
        where: { candidateId: p.data.id },
        create: { candidateId: p.data.id, note: b.data.reason },
        update: { note: b.data.reason },
      });
      return sendSuccess(reply, result);
    },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // R17-2 P2-16 (송민호, 2026-05-24) — Candidate Comments (메모/댓글)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // **운영 의도**: 운영자 간 검수 협업 — 후보 상세에 자유 텍스트 메모/토론.
  //   "이 상품 KC 미인증" / "공급가 너무 비싸 보임" / "@john 확인 부탁" 등.
  //
  // **soft delete**: `deletedAt` 컬럼 — 본인 삭제 시 row 보존 + body 마스킹 응답.
  //   감사 추적 + 스레드 컨텍스트 유지.
  //
  // **권한**:
  //   - 읽기 (GET): 인증된 모든 role (VIEWER 포함).
  //   - 작성 (POST): OPERATOR 이상.
  //   - 수정 (PATCH): *본인만* (userId === authUser.userId) + OPERATOR 이상.
  //   - 삭제 (DELETE): *본인만* + OPERATOR 이상. soft delete 처리.
  //
  // **@mention 별 PR**: 본 PR 은 body 텍스트 영속만. mention 파싱 + 알림 발행은 후속 PR.

  const MAX_COMMENT_BODY = 5000;
  const commentBodySchema = z.object({ body: z.string().min(1).max(MAX_COMMENT_BODY) });
  const commentParam = z.object({
    id: z.string().uuid(),
    commentId: z.string().uuid(),
  });

  // GET /candidates/:id/comments — 후보 댓글 목록 (VIEWER 이상)
  //
  // **응답 마스킹**: deletedAt != null 인 댓글은 body 를 `'[삭제된 댓글]'` 로 치환.
  //   row 자체는 반환 (스레드 컨텍스트 유지 — UI 가 회색 표시 가능).
  fastify.get('/:id/comments', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

    // SEC-01 — candidate workspace 검증.
    const candidate = await prisma.sourcingCandidate.findFirst({
      where: { id: p.data.id, run: { workspaceId: request.authUser!.workspaceId } },
      select: { id: true },
    });
    if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

    const comments = await prisma.candidateComment.findMany({
      where: { candidateId: p.data.id },
      orderBy: { createdAt: 'desc' },
    });

    // soft-delete 마스킹.
    const items = comments.map((c) => {
      if (c.deletedAt) {
        return { ...c, body: '[삭제된 댓글]' };
      }
      return c;
    });

    return sendSuccess(reply, { candidateId: p.data.id, items });
  });

  // POST /candidates/:id/comments — 신규 댓글 (OPERATOR 이상)
  fastify.post(
    '/:id/comments',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = commentBodySchema.safeParse(request.body);
      if (!b.success) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `body 가 올바르지 않습니다 (1~${MAX_COMMENT_BODY}자)`));
      }

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId: request.authUser!.workspaceId } },
        select: { id: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      const created = await prisma.candidateComment.create({
        data: {
          candidateId: p.data.id,
          userId: request.authUser!.userId, // SEC-02 — body 의 userId 위조 무시
          body: b.data.body,
        },
      });
      return sendCreated(reply, created);
    },
  );

  // PATCH /candidates/:id/comments/:commentId — 본인 댓글 수정 (OPERATOR 이상 + 본인만)
  //
  // **본인 검증**: comment.userId === authUser.userId 가드 — 타인 댓글 수정 차단.
  // **soft-deleted 가드**: deletedAt != null 인 댓글은 수정 불가 (409).
  fastify.patch(
    '/:id/comments/:commentId',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = commentParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = commentBodySchema.safeParse(request.body);
      if (!b.success) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', `body 가 올바르지 않습니다 (1~${MAX_COMMENT_BODY}자)`));
      }

      const workspaceId = request.authUser!.workspaceId;
      const userId = request.authUser!.userId;

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // 댓글 + 본인 여부 검증.
      const comment = await prisma.candidateComment.findFirst({
        where: { id: p.data.commentId, candidateId: p.data.id },
      });
      if (!comment) return reply.status(404).send(fail('NOT_FOUND', '댓글을 찾을 수 없습니다'));

      if (comment.userId !== userId) {
        return reply.status(403).send(fail('FORBIDDEN', '본인 댓글만 수정할 수 있습니다'));
      }
      if (comment.deletedAt) {
        return reply.status(409).send(fail('CONFLICT', '삭제된 댓글은 수정할 수 없습니다'));
      }

      const updated = await prisma.candidateComment.update({
        where: { id: p.data.commentId },
        data: { body: b.data.body },
      });
      return sendSuccess(reply, updated);
    },
  );

  // DELETE /candidates/:id/comments/:commentId — 본인 댓글 soft delete (OPERATOR 이상 + 본인만)
  //
  // **soft delete**: row 보존 + deletedAt 갱신. body 는 그대로 (감사 추적), 응답에서는 마스킹됨.
  // **재삭제 가드**: 이미 deletedAt != null 이면 409 (중복 호출 fail-fast).
  fastify.delete(
    '/:id/comments/:commentId',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = commentParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

      const workspaceId = request.authUser!.workspaceId;
      const userId = request.authUser!.userId;

      // SEC-01 — candidate workspace 검증.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      const comment = await prisma.candidateComment.findFirst({
        where: { id: p.data.commentId, candidateId: p.data.id },
      });
      if (!comment) return reply.status(404).send(fail('NOT_FOUND', '댓글을 찾을 수 없습니다'));

      if (comment.userId !== userId) {
        return reply.status(403).send(fail('FORBIDDEN', '본인 댓글만 삭제할 수 있습니다'));
      }
      if (comment.deletedAt) {
        return reply.status(409).send(fail('CONFLICT', '이미 삭제된 댓글입니다'));
      }

      await prisma.candidateComment.update({
        where: { id: p.data.commentId },
        data: { deletedAt: new Date() },
      });
      return reply.status(204).send();
    },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // R29 Step 2-B-1b (송민호, 2026-05-24) — channelVariants 운영자 편집 PATCH
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // 운영 의도: 운영자 콘솔 후보 상세에서 3채널(coupang/smartstore/gmarket) × 5축 편집 후
  //   저장. SSoT 검증은 `lib/channel-variants/validate.ts` (mock + petshop pipeline 19 정합).
  //
  // 권한: OPERATOR_ROLES (OWNER/ADMIN/OPERATOR — VIEWER 차단).
  // 검증: invalid 시 400 + 8 에러 코드 배열 반환 (운영자 일괄 수정 도움).
  // 영속: candidate.product.channelVariants 키만 merge (다른 product 필드 보존).
  // 감사: AuditLog action='CANDIDATE_CHANNEL_VARIANTS_UPDATED' (R8 컨벤션 정합).
  //
  // 자기합리화 회피:
  //   ① "Zod strict 로 충분" 차단 — 8 에러 코드 분기 손실 (mock + pipeline 19 SSoT 정합).
  //   ② "product 전체 교체" 차단 — 다른 키(title/imageUrls/sourceUrl/imageRightsStatus) 손실 위험.
  //      jsonb merge 패턴: spread + key override.
  // **자기합리화 회피**: z.unknown() 이 키 자체 누락도 허용 → refine 으로 키 존재 강제.
  const channelVariantsPatchSchema = z
    .object({ channelVariants: z.unknown() })
    .refine((obj) => 'channelVariants' in obj, {
      message: 'channelVariants 필드 필요',
      path: ['channelVariants'],
    });

  fastify.patch(
    '/:id/channel-variants',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

      const b = channelVariantsPatchSchema.safeParse(request.body);
      if (!b.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', 'channelVariants 필드 필요'));
      }

      // 비즈니스 검증 — 8 에러 코드 분류 (lib SSoT).
      const result = validateChannelVariants(b.data.channelVariants);
      if (!result.valid) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'CHANNEL_VARIANTS_INVALID',
            message: 'channelVariants 검증 실패',
            details: result.errors,
          },
        });
      }

      const workspaceId = request.authUser!.workspaceId;
      const userId = request.authUser!.userId;

      // SEC-01 — workspace 스코프 + product JSONB 회수.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true, product: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // JSONB merge — 다른 product 키 보존.
      const product = (candidate.product as Record<string, unknown> | null) ?? {};
      const cv = b.data.channelVariants;
      const newProduct: Record<string, unknown> = { ...product };
      if (cv === undefined || cv === null) {
        // 명시 제거 — channelVariants 키 자체 삭제.
        delete newProduct.channelVariants;
      } else {
        newProduct.channelVariants = cv;
      }

      // 트랜잭션 — update + AuditLog (R8 SOURCING_RUN_DELETED 컨벤션 정합).
      const channelKeys =
        typeof cv === 'object' && cv !== null && !Array.isArray(cv)
          ? Object.keys(cv as Record<string, unknown>)
          : [];
      const [updated] = await prisma.$transaction([
        prisma.sourcingCandidate.update({
          where: { id: p.data.id },
          data: { product: newProduct as Prisma.InputJsonValue },
        }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId: userId,
            action: 'CANDIDATE_CHANNEL_VARIANTS_UPDATED',
            targetType: 'sourcing_candidate',
            targetId: p.data.id,
            metadata: {
              candidateId: p.data.id,
              channelKeys,
              updatedAt: new Date().toISOString(),
            },
          },
        }),
      ]);
      return sendSuccess(reply, updated);
    },
  );

  // ── Stage 4-4 (R30 plan, 2026-05-25, be-api-developer) ────────────────────────
  //   PATCH /candidates/:id/size-chart — 운영자 사이즈표 수동 오버라이드.
  //
  // 흐름:
  //   1. SupplierSizeMapping 자동 매핑 (Stage 4-2) 으로 product.sizeChart 가 자동 채워짐.
  //   2. 자동 매핑 없는 candidate 또는 자동 매핑 잘못된 candidate 는 본 영역에서 운영자 수동 입력.
  //   3. JSONB merge — 다른 product 키 보존 + sizeChart 영역만 갱신.
  //
  // RBAC: OPERATOR_ROLES (channel-variants 패턴 정합).
  // Zod: petfit schemas.ts:102-117 sizeChartRowSchema/sizeChartSchema 정합.
  //   chest 필수 (petfit pipeline:494 REQUIRED_SIZE_AXES) — Zod 영역 require.
  //   neck/back/weightKgMin/weightKgMax optional, > 0 if present.
  //
  // AuditLog: action='CANDIDATE_SIZE_CHART_UPDATED' (R8 컨벤션 정합).
  fastify.patch(
    '/:id/size-chart',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

      // CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead) — shared SSoT 사용:
      //   기존 인라인 Zod → shared/types/supplier-size-mapping-schema.ts 의 sizeChartFormSchema 재사용.
      //   FE SizeChartEditor 가 동일 스키마 + RHF zodResolver 사용 → BE/FE 룰 drift 0.
      const { sizeChartFormSchema } = await import('@shared/types/supplier-size-mapping-schema.js');
      const sizeChartPatchSchema = z.object({
        sizeChart: sizeChartFormSchema.nullable(), // null = 명시 제거.
      });

      const b = sizeChartPatchSchema.safeParse(request.body);
      if (!b.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', 'sizeChart 형식 오류'));
      }

      const workspaceId = request.authUser!.workspaceId;
      const userId = request.authUser!.userId;

      // SEC-01 — workspace 스코프 + product JSONB 회수.
      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId } },
        select: { id: true, product: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      // JSONB merge — 다른 product 키 보존.
      const product = (candidate.product as Record<string, unknown> | null) ?? {};
      const sc = b.data.sizeChart;
      const newProduct: Record<string, unknown> = { ...product };
      if (sc === null) {
        delete newProduct.sizeChart; // 명시 제거.
      } else {
        newProduct.sizeChart = sc;
      }

      // 트랜잭션 — update + AuditLog (R8 컨벤션 정합).
      const [updated] = await prisma.$transaction([
        prisma.sourcingCandidate.update({
          where: { id: p.data.id },
          data: { product: newProduct as Prisma.InputJsonValue },
        }),
        prisma.auditLog.create({
          data: {
            workspaceId,
            actorUserId: userId,
            action: 'CANDIDATE_SIZE_CHART_UPDATED',
            targetType: 'sourcing_candidate',
            targetId: p.data.id,
            metadata: {
              candidateId: p.data.id,
              rowCount: sc ? sc.rows.length : 0,
              cleared: sc === null,
              updatedAt: new Date().toISOString(),
            },
          },
        }),
      ]);
      return sendSuccess(reply, updated);
    },
  );
}
