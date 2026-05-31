/**
 * Creative API (PRD §15.3) — Module B Creative Growth Studio.
 *
 * briefs CRUD + generate(mock) + approval-queue. QA/Guardrail은 Turn 5 통합, posts/metrics는 Turn 4 나머지.
 *
 * 18 lock #5: 모든 AI 생성 콘텐츠는 aiDisclosed=true (AI 표시 의무).
 * 18 lock #8: QA FAIL override 는 Owner/Admin + 사유 + OverrideLog.
 * generate 는 mock(placeholder) — 실제 AI 생성 API는 환경·약관 별도(의제).
 */
import type { FastifyInstance } from 'fastify';
import type { CreativeAssetType, CreativeAssetStatus, GuardType } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  checkAiDisclosure,
  checkClaimRisk,
  checkProductTruth,
  checkSkuAdEligibility,
  checkUgcConsent,
  isUgcApplicable,
  type ProductTruthInput,
  type SkuAdEligibilityInput,
} from '../lib/guardrail.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

const ASSET_TYPE_MAP: Record<string, CreativeAssetType> = {
  carousel: 'CAROUSEL',
  'feed-ad': 'FEED_AD',
  'fitting-card': 'FITTING_CARD',
  threads: 'THREADS',
  blog: 'BLOG',
  'motion-reel': 'MOTION_REEL',
};

// workspaceId 는 body 에서 받지 않는다 (SEC-02 — JWT authUser.workspaceId 고정 주입).
const createBriefSchema = z.object({
  title: z.string().min(1).max(200),
  spec: z.record(z.unknown()).default({}),
  mongpetProductId: z.string().optional(),
  brandGuideId: z.string().uuid().optional(),
});
const updateBriefSchema = createBriefSchema.partial();
const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const idParam = z.object({ id: z.string().uuid() });

/** mock 생성 콘텐츠 (실제 AI 생성 API는 환경·약관 별도 — 의제). */
function buildMockContent(type: CreativeAssetType, briefTitle: string): Prisma.InputJsonValue {
  switch (type) {
    case 'CAROUSEL':
      return {
        slides: [
          { order: 1, title: `${briefTitle} — 슬라이드 1`, body: '[mock] 후킹 카피', imageUrl: 'https://placeholder.test/carousel-1.jpg' },
          { order: 2, title: '특징', body: '[mock] 제품 특징', imageUrl: 'https://placeholder.test/carousel-2.jpg' },
        ],
        _mock: true,
      };
    case 'FEED_AD':
      return { headline: `[mock] ${briefTitle}`, body: '[mock] 광고 본문', imageUrl: 'https://placeholder.test/ad.jpg', _mock: true };
    case 'FITTING_CARD':
      return { caption: `[mock] AI 피팅 — ${briefTitle}`, beforeImageUrl: 'https://placeholder.test/before.jpg', afterImageUrl: 'https://placeholder.test/after.jpg', _mock: true };
    case 'THREADS':
      return { posts: [`[mock] ${briefTitle} 스레드 1`, '[mock] 스레드 2'], _mock: true };
    case 'BLOG':
      return { title: `[mock] ${briefTitle}`, markdown: '# [mock] 블로그 본문', _mock: true };
    case 'MOTION_REEL':
      return { scenes: [{ order: 1, script: '[mock] 씬 1' }], durationSec: 15, _mock: true };
    default:
      return { _mock: true };
  }
}

export async function creativeRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // ── briefs CRUD ──────────────────────────────────────────────────────────
  fastify.post('/briefs', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createBriefSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'brief 형식 오류'));
    const brief = await prisma.creativeBrief.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02 — JWT 고정 (body 무시)
        title: b.data.title,
        spec: b.data.spec as Prisma.InputJsonValue,
        mongpetProductId: b.data.mongpetProductId,
        brandGuideId: b.data.brandGuideId,
      },
    });
    return sendCreated(reply, brief);
  });

  fastify.get('/briefs', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit } = q.data;
    const where = { workspaceId: request.authUser!.workspaceId }; // SEC-01
    const [items, total] = await Promise.all([
      prisma.creativeBrief.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.creativeBrief.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  fastify.get('/briefs/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — 타 workspace brief 는 404
    const brief = await prisma.creativeBrief.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      include: { assets: true },
    });
    if (!brief) return reply.status(404).send(fail('NOT_FOUND', 'brief 없음'));
    return sendSuccess(reply, brief);
  });

  fastify.patch('/briefs/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateBriefSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'brief 형식 오류'));
    // SEC-01 — 타 workspace brief 수정 차단 (소유 검증 후 update)
    const owned = await prisma.creativeBrief.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'brief 없음'));
    const brief = await prisma.creativeBrief.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.title ? { title: b.data.title } : {}),
        ...(b.data.spec ? { spec: b.data.spec as Prisma.InputJsonValue } : {}),
        ...(b.data.mongpetProductId !== undefined ? { mongpetProductId: b.data.mongpetProductId } : {}),
      },
    });
    return sendSuccess(reply, brief);
  });

  fastify.delete('/briefs/:id', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — 타 workspace brief 삭제 차단 (소유 검증 후 delete)
    const owned = await prisma.creativeBrief.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', 'brief 없음'));
    await prisma.creativeBrief.delete({ where: { id: p.data.id } });
    return sendSuccess(reply, { deleted: true });
  });

  // ── generate (mock — CreativeGenerationJob + CreativeAsset, aiDisclosed=true) ──
  fastify.post(
    '/generate/:type',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const typeKey = (request.params as { type: string }).type;
      const assetType = ASSET_TYPE_MAP[typeKey];
      if (!assetType) return reply.status(400).send(fail('INVALID_ASSET_TYPE', `지원하지 않는 타입: ${typeKey}`));
      const body = z.object({ briefId: z.string().uuid() }).safeParse(request.body);
      if (!body.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'briefId 필요'));

      // SEC-01 — 호출자 workspace 의 brief 만 생성 가능
      const brief = await prisma.creativeBrief.findFirst({
        where: { id: body.data.briefId, workspaceId: request.authUser!.workspaceId },
      });
      if (!brief) return reply.status(404).send(fail('NOT_FOUND', 'brief 없음'));

      // 생성 작업 기록 (실제 AI는 비동기 — mock은 즉시 완료)
      const job = await prisma.creativeGenerationJob.create({
        data: { briefId: brief.id, assetType, status: 'COMPLETED' },
      });
      const asset = await prisma.creativeAsset.create({
        data: {
          briefId: brief.id,
          type: assetType,
          status: 'GENERATED',
          content: buildMockContent(assetType, brief.title),
          aiDisclosed: true, // 18 lock #5 — AI 표시 의무
        },
      });
      return sendCreated(reply, { job, asset });
    },
  );

  // ── QA (Guardrail 통합) — approval 게이트 ───────────────────────────────────
  const extractText = (content: unknown): string => {
    if (!content || typeof content !== 'object') return '';
    const c = content as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of ['headline', 'body', 'caption', 'title', 'markdown']) {
      if (typeof c[key] === 'string') parts.push(c[key] as string);
    }
    if (Array.isArray(c.posts)) for (const p of c.posts) if (typeof p === 'string') parts.push(p);
    if (Array.isArray(c.slides)) {
      for (const s of c.slides) {
        if (s && typeof s === 'object') {
          const sl = s as Record<string, unknown>;
          if (typeof sl.title === 'string') parts.push(sl.title);
          if (typeof sl.body === 'string') parts.push(sl.body);
        }
      }
    }
    return parts.join(' ');
  };

  // POST /assets/:id/qa — AI Disclosure + Claim Risk 종합 (GuardResult 영속)
  fastify.post('/assets/:id/qa', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    // SEC-01 — asset 이 호출자 workspace 소속(brief.workspaceId)인지 검증
    const asset = await prisma.creativeAsset.findFirst({
      where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
      include: { brief: { select: { spec: true } } },
    });
    if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));

    const aiDisc = checkAiDisclosure({ type: asset.type, aiDisclosed: asset.aiDisclosed });
    const claim = checkClaimRisk(extractText(asset.content));
    const checks: Array<{
      guardType: GuardType;
      status: 'PASS' | 'WARN' | 'FAIL';
      details: Array<{ code: string; message: string }>;
    }> = [
      { guardType: 'AI_DISCLOSURE', status: aiDisc.status, details: aiDisc.details },
      { guardType: 'CLAIM_RISK', status: claim.status, details: claim.details },
    ];

    // UGC 동의 가시성 — usesUgc 자산만 검사 노출 (발행 게이트가 결정적 재검증). assetRef = asset.id 규약.
    if (isUgcApplicable(asset.brief.spec)) {
      const consent = await prisma.ugcUsageConsent.findFirst({
        where: { workspaceId: request.authUser!.workspaceId, assetRef: asset.id },
        orderBy: { grantedAt: 'desc' },
        select: { expiresAt: true },
      });
      const ugc = checkUgcConsent({ hasConsent: !!consent, expiresAt: consent?.expiresAt ?? null });
      checks.push({ guardType: 'UGC_CONSENT', status: ugc.status, details: ugc.details });
    }

    const overall = checks.some((c) => c.status === 'FAIL')
      ? 'FAIL'
      : checks.some((c) => c.status === 'WARN')
        ? 'WARN'
        : 'PASS';

    // 멱등 재실행 — QA 는 asset 의 "현재 컴플라이언스 상태"를 나타내므로 재실행 시 누적이 아니라
    // 교체한다(asset.status 가 단일 값으로 덮어쓰는 것과 정합). 같은 asset 대상의 기존
    // ComplianceCheck/GuardResult 를 정리한 뒤 최신만 기록 + status 갱신 — 전체를 트랜잭션으로 원자화.
    // (자동 QA 결과는 재현 가능하므로 이력 보존 불필요. 의사결정 이력은 CreativeApproval/OverrideLog 가 별도 보존.)
    const [, , , , updated] = await prisma.$transaction([
      prisma.creativeComplianceCheck.deleteMany({ where: { assetId: asset.id } }),
      prisma.guardResult.deleteMany({ where: { targetType: 'creative_asset', targetId: asset.id } }),
      prisma.creativeComplianceCheck.createMany({
        data: checks.map((chk) => ({
          assetId: asset.id,
          guardType: chk.guardType,
          status: chk.status,
          details: chk.details as unknown as Prisma.InputJsonValue,
        })),
      }),
      prisma.guardResult.createMany({
        data: checks.map((chk) => ({
          guardType: chk.guardType,
          status: chk.status,
          targetType: 'creative_asset',
          targetId: asset.id,
          // RLS 비정규화 (2026-05-31) — guard_results 정책이 직접 컬럼으로 격리. asset 은 :217 에서
          // brief.workspaceId = authUser.workspaceId 로 SEC-01 검증됨 → 동일 workspace 주입 정합.
          workspaceId: request.authUser!.workspaceId,
          details: chk.details as unknown as Prisma.InputJsonValue,
        })),
      }),
      prisma.creativeAsset.update({
        where: { id: asset.id },
        data: { status: overall === 'FAIL' ? 'QA_FAILED' : 'QA_PASSED' },
      }),
    ]);
    return sendSuccess(reply, { overall, checks, asset: updated });
  });

  // ── product-truth-check (Guardrail 13.1 — 18 lock #4 연관) ─────────────────
  //
  // 자산이 주장하는 상품 속성(claims: 색상/소재/사이즈) 이 실제 상품 속성과 일치하는지 검증.
  //
  // **입력 우선순위 (petshop product pull 미연동 대비, 명세 정합)**:
  //   1) request.body.product 가 명시되면 그걸 진실 소스로 사용 (운영자 수동 입력 — 가장 명시적).
  //   2) 없으면 brief.spec.productSnapshot 에서 추출 (Sourcing/Creative 파이프라인이 brief 생성 시
  //      petshop 게시 상품 정보를 snapshot 으로 저장하는 패턴 — 향후 표준 흐름).
  //   3) 둘 다 없으면 400 `PRODUCT_SOURCE_MISSING` (실 petshop connector pull 은 별도 PR — 본 PR 범위
  //      에서는 모킹 대신 명시적 입력 강제. 자기합리화 0: connector pull 을 본 PR 에 끌어들이면 PR 크기·회귀
  //      위험 폭증 + petshop 토큰 발급 의존).
  //
  // **claims 추출**: asset.content (JSONB) 에서 color/material/sizes 를 best-effort 로 추출 (없으면 빈값 →
  // PASS — guardrail 함수가 양쪽 모두 있을 때만 비교하는 정합).
  //
  // **영속**: ProductTruthCheck `(assetId, ...)` — @@unique 부재 → 멱등 재실행 시 deleteMany→createMany
  // 트랜잭션(QA endpoint 의 멱등 교체 정책 정합, be-insights "QA 재실행 데이터 위생" 인사이트 재사용).
  //
  // **18 lock #4 (권리 불명확 SKU 광고 금지)** 의 *왜곡 방지* 축 — 콘텐츠가 실제 상품과 다른 속성을
  // 주장하면 광고 게이트가 차단해야 함. SkuAdEligibility 와는 다른 축(이쪽은 진실성, 저쪽은 권리/재고).
  const productTruthBody = z.object({
    /** 진실 소스 #1 — 운영자 수동 명시. 없으면 brief.spec.productSnapshot fallback. */
    product: z
      .object({
        color: z.string().optional(),
        material: z.string().optional(),
        sizes: z.array(z.string()).optional(),
      })
      .optional(),
    /** 진실 소스 #1.5 — claims 도 운영자 override 가능. 미명시 시 asset.content 에서 자동 추출. */
    claims: z
      .object({
        color: z.string().optional(),
        material: z.string().optional(),
        sizes: z.array(z.string()).optional(),
      })
      .optional(),
  });

  /** asset.content (JSONB) 에서 color/material/sizes 자동 추출 — 6 type 별 best-effort. */
  const extractClaims = (content: unknown): ProductTruthInput['claims'] => {
    if (!content || typeof content !== 'object') return {};
    const c = content as Record<string, unknown>;
    const claims: ProductTruthInput['claims'] = {};
    if (typeof c.color === 'string') claims.color = c.color;
    if (typeof c.material === 'string') claims.material = c.material;
    if (Array.isArray(c.sizes)) {
      const sizes = c.sizes.filter((s): s is string => typeof s === 'string');
      if (sizes.length > 0) claims.sizes = sizes;
    }
    return claims;
  };

  /** brief.spec (JSONB) 에서 productSnapshot 추출. spec.productSnapshot.{color,material,sizes} 정합. */
  const extractProductFromBriefSpec = (spec: unknown): ProductTruthInput['product'] | null => {
    if (!spec || typeof spec !== 'object') return null;
    const s = spec as Record<string, unknown>;
    const snapshot = s.productSnapshot;
    if (!snapshot || typeof snapshot !== 'object') return null;
    const ps = snapshot as Record<string, unknown>;
    const product: ProductTruthInput['product'] = {};
    if (typeof ps.color === 'string') product.color = ps.color;
    if (typeof ps.material === 'string') product.material = ps.material;
    if (Array.isArray(ps.sizes)) {
      const sizes = ps.sizes.filter((s): s is string => typeof s === 'string');
      if (sizes.length > 0) product.sizes = sizes;
    }
    return product;
  };

  fastify.post(
    '/assets/:id/product-truth-check',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = productTruthBody.safeParse(request.body ?? {});
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '요청 본문 오류'));

      // SEC-01 — asset 이 호출자 workspace 소속(brief.workspaceId)인지 검증, brief 도 함께 가져옴.
      const asset = await prisma.creativeAsset.findFirst({
        where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
        include: { brief: true },
      });
      if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));

      // 진실 소스 결정: body.product → brief.spec.productSnapshot
      const product = b.data.product ?? extractProductFromBriefSpec(asset.brief.spec);
      if (!product) {
        return reply
          .status(400)
          .send(
            fail(
              'PRODUCT_SOURCE_MISSING',
              'product 정보가 필요합니다. body.product 로 명시하거나 brief.spec.productSnapshot 에 저장된 상태여야 합니다',
            ),
          );
      }

      // claims 추출: body.claims 우선, 없으면 asset.content 자동 추출.
      const claims = b.data.claims ?? extractClaims(asset.content);

      const checkResult = checkProductTruth({ claims, product });

      // 영속: 멱등 교체 — ProductTruthCheck 는 @@unique 부재 → 같은 asset 대상 기존 행 정리 후 신규.
      // QA endpoint 의 데이터 위생 정책과 동일 — "현재 상태" 자산은 누적이 아닌 교체가 정합.
      const [, created] = await prisma.$transaction([
        prisma.productTruthCheck.deleteMany({ where: { assetId: asset.id } }),
        prisma.productTruthCheck.create({
          data: {
            assetId: asset.id,
            status: checkResult.status,
            mismatches: checkResult.details as unknown as Prisma.InputJsonValue,
          },
        }),
      ]);

      return sendSuccess(reply, {
        status: checkResult.status,
        details: checkResult.details,
        product,
        claims,
        record: created,
      });
    },
  );

  // ── sku-ad-eligibility (Guardrail 13.4 — 18 lock #4·#7) ────────────────────
  //
  // SKU 광고 가능성 게이트 — Product/Supplier/Inventory/KC/ImageRights 4 축 검증.
  // 18 lock #4 "권리 불명확 SKU 광고 금지" 의 권리/재고 축 (product-truth-check 는 진실성 축).
  //
  // **입력**: body 로 4 boolean 모두 명시(운영자 판단 — 후속 PR 에서 petshop product 의 KC/재고/공급사
  // 상태 + 자산의 이미지 권리 동의를 자동 집계하여 미명시 시 추론 의제). 본 PR 은 운영자 명시 입력으로 단순화.
  //
  // **영속**: SkuAdEligibility 는 `assetId @unique` 라 upsert 가 자연스럽다 — ProductTruthCheck 와 달리
  // deleteMany+create 가 아닌 단일 upsert 로 멱등성을 모델 제약으로 보장.
  const skuAdEligibilityBody = z.object({
    kcOk: z.boolean(),
    imageRightsOk: z.boolean(),
    inventoryOk: z.boolean(),
    supplierOk: z.boolean(),
  });

  fastify.post(
    '/assets/:id/sku-ad-eligibility',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = skuAdEligibilityBody.safeParse(request.body ?? {});
      if (!b.success) {
        return reply
          .status(400)
          .send(
            fail('VALIDATION_ERROR', '본문 오류 — kcOk/imageRightsOk/inventoryOk/supplierOk 4 boolean 필요'),
          );
      }

      // SEC-01 — asset workspace 소속 검증.
      const asset = await prisma.creativeAsset.findFirst({
        where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
        select: { id: true },
      });
      if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));

      const input: SkuAdEligibilityInput = b.data;
      const checkResult = checkSkuAdEligibility(input);

      // upsert — assetId @unique 제약 활용 (멱등 자동 보장).
      // checks JSONB 에는 4 boolean 그대로 보존 — 향후 게이트 항목 확장 시 본 필드만 늘림(BC 안전).
      const record = await prisma.skuAdEligibility.upsert({
        where: { assetId: asset.id },
        create: {
          assetId: asset.id,
          status: checkResult.status,
          checks: input as unknown as Prisma.InputJsonValue,
        },
        update: {
          status: checkResult.status,
          checks: input as unknown as Prisma.InputJsonValue,
        },
      });

      return sendSuccess(reply, {
        status: checkResult.status,
        details: checkResult.details,
        input,
        record,
      });
    },
  );

  // ── approval-queue ─────────────────────────────────────────────────────────
  fastify.get('/approval-queue', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit } = q.data;
    const pendingStatuses: CreativeAssetStatus[] = ['GENERATED', 'QA_PASSED', 'QA_FAILED'];
    // SEC-01 — 호출자 workspace 의 brief 에 속한 asset 만
    const where = {
      status: { in: pendingStatuses },
      brief: { workspaceId: request.authUser!.workspaceId },
    };
    const [items, total] = await Promise.all([
      prisma.creativeAsset.findMany({
        where,
        include: { complianceChecks: true, adEligibility: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.creativeAsset.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // approve/reject/request-revision (Owner/Admin — override 가능)
  const approvalBody = z.object({ note: z.string().max(1000).optional(), isOverride: z.boolean().default(false) });

  fastify.post('/assets/:id/approve', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = approvalBody.safeParse(request.body ?? {});
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
    const userId = request.authUser!.userId;

    const asset = await prisma.creativeAsset.findFirst({
      where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
    });
    if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));

    // QA FAIL override 시 OverrideLog 필수 (18 lock #8)
    if (asset.status === 'QA_FAILED' && b.data.isOverride) {
      if (!b.data.note) return reply.status(400).send(fail('OVERRIDE_REASON_REQUIRED', 'override 사유가 필요합니다'));
      await prisma.overrideLog.create({
        data: { userId, targetType: 'creative_asset', targetId: asset.id, guardType: 'CLAIM_RISK', reason: b.data.note },
      });
    } else if (asset.status === 'QA_FAILED') {
      return reply.status(409).send(fail('QA_FAILED', 'QA 실패 콘텐츠는 override 로만 승인 가능합니다'));
    }

    const [, updated] = await prisma.$transaction([
      prisma.creativeApproval.create({
        data: { assetId: asset.id, userId, decision: 'APPROVED', note: b.data.note, isOverride: b.data.isOverride },
      }),
      prisma.creativeAsset.update({ where: { id: asset.id }, data: { status: 'APPROVED' } }),
    ]);
    return sendSuccess(reply, updated);
  });

  fastify.post('/assets/:id/reject', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = approvalBody.safeParse(request.body ?? {});
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
    const userId = request.authUser!.userId;
    const asset = await prisma.creativeAsset.findFirst({
      where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
    });
    if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));
    const [, updated] = await prisma.$transaction([
      prisma.creativeApproval.create({ data: { assetId: asset.id, userId, decision: 'REJECTED', note: b.data.note } }),
      prisma.creativeAsset.update({ where: { id: asset.id }, data: { status: 'REJECTED' } }),
    ]);
    return sendSuccess(reply, updated);
  });

  fastify.post('/assets/:id/request-revision', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = approvalBody.safeParse(request.body ?? {});
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));
    const userId = request.authUser!.userId;
    const asset = await prisma.creativeAsset.findFirst({
      where: { id: p.data.id, brief: { workspaceId: request.authUser!.workspaceId } },
    });
    if (!asset) return reply.status(404).send(fail('NOT_FOUND', 'asset 없음'));
    await prisma.creativeApproval.create({
      data: { assetId: asset.id, userId, decision: 'REVISION_REQUESTED', note: b.data.note },
    });
    const updated = await prisma.creativeAsset.update({ where: { id: asset.id }, data: { status: 'DRAFT' } });
    return sendSuccess(reply, updated);
  });
}
