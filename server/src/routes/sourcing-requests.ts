/**
 * Custom Sourcing Request API (R14 NEW-1, 송민호 2026-05-24).
 *
 * **gap-analysis-r13 NEW-1 P1** — CJ Dropshipping(Product Request) / AutoDS(Sourcing Request) 벤치마크.
 *
 * 운영자가 외부 도매에 미입고 신상품을 도매 파트너에 직접 요청 → 24~48h 견적 → ROAS +20%.
 * 펫 의류 특화: 시즌 트렌드(한복/할로윈 코스튬) 도매 어댑터로 잡히지 않는 alt-channel.
 *
 * 라우트 (7종):
 *   GET    /sourcing-requests              : 워크스페이스 목록 (status 필터)
 *   GET    /sourcing-requests/:id          : 상세
 *   POST   /sourcing-requests              : 신규 (OPERATOR 이상)
 *   PATCH  /sourcing-requests/:id          : 수정 (PENDING 만, OPERATOR 이상)
 *   POST   /sourcing-requests/:id/quote    : 견적 추가 (APPROVER — 도매 파트너 측 신뢰성)
 *   POST   /sourcing-requests/:id/accept-quote  : 채택 → Candidate 자동 생성 (APPROVER)
 *   POST   /sourcing-requests/:id/reject   : 거절 (APPROVER)
 *
 * 보안:
 *   - 전 라우트 authenticate.
 *   - 워크스페이스 격리 (SEC-01) — findFirst { id, workspaceId }, 타 워크스페이스 404 비노출.
 *   - 생성 시 workspaceId/requesterId 는 JWT 고정 (SEC-02, body 위조 무시).
 *   - RBAC:
 *       * POST/PATCH (요청 작성/수정)    : OPERATOR 이상 — 운영자 일상 작업.
 *       * POST /quote (견적 추가)        : APPROVER 전용 — 도매 파트너 측 정보 입력 책임.
 *       * POST /accept-quote (채택)      : APPROVER 전용 — Candidate 자동 생성 광고 게이트 영향.
 *       * POST /reject (거절)            : APPROVER 전용 — 종결 결정.
 *
 * Candidate 자동 생성 (accept-quote 시):
 *   ① WholesaleSkuSnapshot (platform=DIRECT, isMock=false — 실 비즈니스 데이터).
 *   ② SourcingCandidate (product/pricing/compliance JSONB 영속, status=NEW).
 *   ③ OpportunityScore (computeOpportunityScore 호출, channel 미명시 → default 'NAVER').
 *   ④ SourcingRequest.resultCandidateId 갱신 + status=CONVERTED.
 *   ⑤ AuditLog 작성 (action='SOURCING_REQUEST_CONVERTED').
 *   ⑥ NotificationRule 매핑 (event='REQUEST_CONVERTED') — 운영자 알림.
 *   모든 단계 $transaction 으로 원자화.
 *
 * 알림 룰 연계 (NotificationRule.event):
 *   - 'NEW_QUOTE_RECEIVED'      : POST /quote 직후 (운영자에게 견적 도착 알림).
 *   - 'REQUEST_DEADLINE_NEAR'   : cron job (price-sync-scheduler 유사 골격 — 별도 PR 의제).
 *   - 'REQUEST_CONVERTED'       : accept-quote 트랜잭션 완료 시.
 */
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma, withWorkspaceTx } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { computeOpportunityScore } from '../lib/opportunity-score.js';
import { deriveKind, kindRequiresSizeChart } from '../lib/product-kind.js';

// RBAC 등급 분리 매트릭스.
// 일반 작성/수정은 OPERATOR 까지 — 운영자의 일상적 작업.
const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;
// 견적 추가/채택/거절은 APPROVER 전용 — 도매 파트너 측 정보 신뢰성 + Candidate 자동 생성 영향.
const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;

// 상수 정책.
const MAX_TITLE = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_ATTACHMENTS = 20;
const MAX_QUOTES = 50;
const MAX_REASON_LENGTH = 1000;

// ─── Zod 스키마 ─────────────────────────────────────────────────────────────

const attachmentSchema = z.object({
  type: z.enum(['image', 'reference', 'spec']),
  url: z.string().url().max(2000),
  caption: z.string().max(200).optional(),
});

const createSchema = z.object({
  title: z.string().min(1).max(MAX_TITLE),
  description: z.string().min(1).max(MAX_DESCRIPTION_LENGTH),
  attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
  categoryPath: z.array(z.string().max(100)).max(10).optional(),
  targetMinPrice: z.number().int().nonnegative().optional(),
  targetMaxPrice: z.number().int().nonnegative().optional(),
  targetMoq: z.number().int().positive().optional(),
  // ISO 8601 datetime — undefined 면 무기한.
  deadline: z.string().datetime().optional(),
});

const updateSchema = createSchema.partial();

const quoteSchema = z.object({
  supplier: z.string().min(1).max(200),
  supplyPrice: z.number().int().nonnegative(),
  moq: z.number().int().positive(),
  shippingDays: z.number().int().nonnegative(),
  imageUrls: z.array(z.string().url().max(2000)).max(20).optional(),
  notes: z.string().max(1000).optional(),
});

const acceptQuoteSchema = z.object({
  quoteIndex: z.number().int().nonnegative(),
  sourceProductUrl: z.string().url().max(2000),
});

const rejectSchema = z.object({
  reason: z.string().min(1).max(MAX_REASON_LENGTH),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z
    .enum(['PENDING', 'QUOTED', 'ACCEPTED', 'CONVERTED', 'REJECTED_ALL', 'EXPIRED', 'CANCELLED'])
    .optional(),
});

const idParam = z.object({ id: z.string().uuid() });

// ─── 라우트 ─────────────────────────────────────────────────────────────────

export async function sourcingRequestsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET /sourcing-requests — 목록 (workspace 스코프 + status 필터)
  fastify.get('/', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리가 올바르지 않습니다'));
    const { page, limit, status } = q.data;
    const where = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      ...(status ? { status } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.sourcingRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sourcingRequest.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // GET /sourcing-requests/:id — 상세 (워크스페이스 격리)
  fastify.get('/:id', async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const req = await prisma.sourcingRequest.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
    });
    if (!req) return reply.status(404).send(fail('NOT_FOUND', '소싱 요청을 찾을 수 없습니다'));
    return sendSuccess(reply, req);
  });

  // POST /sourcing-requests — 신규 작성 (OPERATOR 이상)
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = createSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '요청 형식이 올바르지 않습니다'));

    // targetMinPrice > targetMaxPrice 역전 가드.
    if (
      b.data.targetMinPrice !== undefined &&
      b.data.targetMaxPrice !== undefined &&
      b.data.targetMinPrice > b.data.targetMaxPrice
    ) {
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', 'targetMinPrice 가 targetMaxPrice 보다 큽니다'));
    }

    const created = await prisma.sourcingRequest.create({
      data: {
        workspaceId: request.authUser!.workspaceId, // SEC-02
        requesterId: request.authUser!.userId, // SEC-02
        title: b.data.title,
        description: b.data.description,
        attachments: (b.data.attachments ?? []) as unknown as Prisma.InputJsonValue,
        categoryPath: b.data.categoryPath ?? [],
        ...(b.data.targetMinPrice !== undefined ? { targetMinPrice: b.data.targetMinPrice } : {}),
        ...(b.data.targetMaxPrice !== undefined ? { targetMaxPrice: b.data.targetMaxPrice } : {}),
        ...(b.data.targetMoq !== undefined ? { targetMoq: b.data.targetMoq } : {}),
        ...(b.data.deadline !== undefined ? { deadline: new Date(b.data.deadline) } : {}),
        status: 'PENDING',
        quotes: [] as unknown as Prisma.InputJsonValue,
      },
    });
    return sendCreated(reply, created);
  });

  // PATCH /sourcing-requests/:id — 수정 (PENDING 상태만, OPERATOR 이상)
  //
  // PENDING 외 상태(QUOTED/ACCEPTED/CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED) 는 수정 차단 —
  // 견적이 회신된 후에는 요청 본문 변경이 도매 파트너에게 혼선을 줌. 새 요청 작성이 정합.
  fastify.patch('/:id', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = updateSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));

    const owned = await prisma.sourcingRequest.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true, status: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', '소싱 요청을 찾을 수 없습니다'));

    // 가드 — PENDING 상태만 수정 가능. 자기합리화 회피: "QUOTED 도 수정 가능" 차단.
    if (owned.status !== 'PENDING') {
      return reply
        .status(409)
        .send(
          fail(
            'NOT_EDITABLE',
            `상태 '${owned.status}' 에서는 수정할 수 없습니다 (PENDING 만 수정 가능)`,
          ),
        );
    }

    // targetMinPrice > targetMaxPrice 역전 가드 (update 시에도 검사).
    if (
      b.data.targetMinPrice !== undefined &&
      b.data.targetMaxPrice !== undefined &&
      b.data.targetMinPrice > b.data.targetMaxPrice
    ) {
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', 'targetMinPrice 가 targetMaxPrice 보다 큽니다'));
    }

    const updated = await prisma.sourcingRequest.update({
      where: { id: p.data.id },
      data: {
        ...(b.data.title !== undefined ? { title: b.data.title } : {}),
        ...(b.data.description !== undefined ? { description: b.data.description } : {}),
        ...(b.data.attachments !== undefined
          ? { attachments: b.data.attachments as unknown as Prisma.InputJsonValue }
          : {}),
        ...(b.data.categoryPath !== undefined ? { categoryPath: b.data.categoryPath } : {}),
        ...(b.data.targetMinPrice !== undefined ? { targetMinPrice: b.data.targetMinPrice } : {}),
        ...(b.data.targetMaxPrice !== undefined ? { targetMaxPrice: b.data.targetMaxPrice } : {}),
        ...(b.data.targetMoq !== undefined ? { targetMoq: b.data.targetMoq } : {}),
        ...(b.data.deadline !== undefined ? { deadline: new Date(b.data.deadline) } : {}),
      },
    });
    return sendSuccess(reply, updated);
  });

  // POST /sourcing-requests/:id/quote — 견적 추가 (APPROVER 전용)
  //
  // 도매 파트너가 회신한 견적을 quotes JSONB 배열에 누적. PENDING → QUOTED 전이.
  // QUOTED 상태에서도 추가 견적 가능(복수 파트너 비교).
  //
  // 알림: 견적 추가 후 NotificationRule.event='NEW_QUOTE_RECEIVED' 매핑 (운영자 알림).
  fastify.post('/:id/quote', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = quoteSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '견적 형식이 올바르지 않습니다'));

    const owned = await prisma.sourcingRequest.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true, status: true, quotes: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', '소싱 요청을 찾을 수 없습니다'));

    // 가드 — 견적 추가 가능 상태: PENDING / QUOTED 만 (ACCEPTED 이후는 종결 진행).
    if (owned.status !== 'PENDING' && owned.status !== 'QUOTED') {
      return reply
        .status(409)
        .send(
          fail(
            'NOT_QUOTABLE',
            `상태 '${owned.status}' 에서는 견적을 추가할 수 없습니다`,
          ),
        );
    }

    // quotes 누적 (최대 50건).
    const existingQuotes = (owned.quotes as unknown as Record<string, unknown>[]) ?? [];
    if (existingQuotes.length >= MAX_QUOTES) {
      return reply
        .status(409)
        .send(fail('QUOTES_LIMIT_EXCEEDED', `견적은 최대 ${MAX_QUOTES}개까지 누적 가능합니다`));
    }

    const newQuote = {
      supplier: b.data.supplier,
      supplyPrice: b.data.supplyPrice,
      moq: b.data.moq,
      shippingDays: b.data.shippingDays,
      imageUrls: b.data.imageUrls ?? [],
      notes: b.data.notes ?? '',
      quotedAt: new Date().toISOString(),
    };
    const nextQuotes = [...existingQuotes, newQuote];

    // 트랜잭션 — quotes 갱신 + status=QUOTED + AuditLog + NotificationRule lookup
    // (NotificationRule 실제 발효는 별도 worker 의제 — 본 PR 은 AuditLog 영속까지).
    const updated = await prisma.$transaction([
      prisma.sourcingRequest.update({
        where: { id: p.data.id },
        data: {
          quotes: nextQuotes as unknown as Prisma.InputJsonValue,
          status: 'QUOTED',
        },
      }),
      prisma.auditLog.create({
        data: {
          workspaceId: request.authUser!.workspaceId,
          actorUserId: request.authUser!.userId,
          action: 'SOURCING_REQUEST_QUOTE_ADDED',
          targetType: 'sourcing_request',
          targetId: p.data.id,
          metadata: {
            requestId: p.data.id,
            supplier: b.data.supplier,
            supplyPrice: b.data.supplyPrice,
            quoteCount: nextQuotes.length,
            // NotificationRule event 매핑 — 별도 worker 가 이 metadata 를 읽어 알림 발효.
            notificationEvent: 'NEW_QUOTE_RECEIVED',
          },
        },
      }),
    ]);

    return sendSuccess(reply, updated[0]);
  });

  // POST /sourcing-requests/:id/accept-quote — 채택 → Candidate 자동 생성 (APPROVER 전용)
  //
  // 선택된 quote 정보로 자동 Candidate 생성 트랜잭션:
  //   ① WholesaleSkuSnapshot (platform=DIRECT, isMock=false — 실 비즈니스 데이터)
  //   ② SourcingCandidate (product/pricing/compliance JSONB 영속, status=NEW)
  //   ③ OpportunityScore (computeOpportunityScore, default 채널 NAVER)
  //   ④ SourcingRequest.resultCandidateId 갱신 + status=CONVERTED + selectedQuote 영속
  //   ⑤ AuditLog ('SOURCING_REQUEST_CONVERTED')
  //
  // 단일 $transaction 콜백형 — 부분 실패 시 전체 롤백 (Candidate 만 생성되고 request 가
  // CONVERTED 안 되는 race 차단).
  //
  // 자기합리화 회피: "Candidate 만 생성하고 request status 는 다음 PR" 차단 — 두 영속이
  // 분리되면 운영자가 "채택했는데 candidate 가 어디 있나" 또는 "candidate 가 있는데
  // request 가 ACCEPTED 그대로" 같은 혼선. 한 트랜잭션이 의도.
  //
  // Candidate 가 생성되려면 SourcingRun 이 필요한 schema 제약 → 별 run 자동 생성
  // (searchIntent 에 sourcing-request 출처 표시, isMock=false 정합).
  fastify.post(
    '/:id/accept-quote',
    { preHandler: requireRole(...APPROVER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = acceptQuoteSchema.safeParse(request.body);
      if (!b.success)
        return reply.status(400).send(fail('VALIDATION_ERROR', '본문이 올바르지 않습니다'));

      const owned = await prisma.sourcingRequest.findFirst({
        where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      });
      if (!owned) return reply.status(404).send(fail('NOT_FOUND', '소싱 요청을 찾을 수 없습니다'));

      // 가드 — QUOTED 상태에서만 채택 가능 (PENDING 은 견적 0 / 그 외 종결).
      if (owned.status !== 'QUOTED') {
        return reply
          .status(409)
          .send(
            fail(
              'NOT_ACCEPTABLE',
              `상태 '${owned.status}' 에서는 견적을 채택할 수 없습니다 (QUOTED 만 가능)`,
            ),
          );
      }

      const quotes = (owned.quotes as unknown as Record<string, unknown>[]) ?? [];
      if (b.data.quoteIndex < 0 || b.data.quoteIndex >= quotes.length) {
        return reply
          .status(400)
          .send(
            fail(
              'INVALID_QUOTE_INDEX',
              `quoteIndex(${b.data.quoteIndex}) 가 quotes 범위(0..${quotes.length - 1}) 를 벗어났습니다`,
            ),
          );
      }
      const selected = quotes[b.data.quoteIndex] as {
        supplier: string;
        supplyPrice: number;
        moq: number;
        shippingDays: number;
        imageUrls?: string[];
        notes?: string;
        quotedAt: string;
      };

      // Candidate 자동 생성 — 가격/제목/카테고리 기반 정상 데이터.
      const workspaceId = request.authUser!.workspaceId;
      const sourceSkuCode = `REQ-${p.data.id.slice(0, 8)}`;
      const sourceProductId = `req-${p.data.id}`;
      const rawDataForSnapshot = {
        platform: 'DIRECT',
        sourceProductId,
        sourceSkuCode,
        title: owned.title,
        supplyPrice: selected.supplyPrice,
        moq: selected.moq,
        shippingDays: selected.shippingDays,
        supplier: selected.supplier,
        sourceUrl: b.data.sourceProductUrl,
        imageUrls: selected.imageUrls ?? [],
        isMock: false,
        origin: 'sourcing_request',
        sourcingRequestId: p.data.id,
      };
      const snapshotHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(rawDataForSnapshot))
        .digest('hex');

      // 기본 마진율 — 운영자가 target 가격을 설정했으면 거기서 추론, 아니면 0.4 default.
      const targetMarginRate =
        owned.targetMaxPrice && selected.supplyPrice > 0
          ? Math.max(0, (owned.targetMaxPrice - selected.supplyPrice) / owned.targetMaxPrice)
          : 0.4;
      const recommendedSalePrice = Math.round(selected.supplyPrice * (1 + targetMarginRate));

      // P1 감사 (2026-05-29) — kind 를 categoryPath 로 정확 도출 (이전 'APPAREL' 하드코딩 → 비의류 오분류).
      const requestKind = deriveKind(owned.categoryPath ?? []);
      const scoreResult = computeOpportunityScore({
        marginRate: targetMarginRate,
        // 사이즈표는 APPAREL/HARNESS 만 평가 대상 — 비의류는 미수집이 정상이므로 점수 비대상(true 처리).
        //   Custom request 의 의류/하네스는 사이즈표 미수집 → false (운영자 candidate PATCH 로 보완).
        hasSizeChart: !kindRequiresSizeChart(requestKind),
        hasKcInfo: false,
        categoryPath: owned.categoryPath ?? [],
        supplyPrice: selected.supplyPrice,
        shippingFee: 0,
      });

      // 전체 트랜잭션 — 부분 실패 차단.
      const result = await withWorkspaceTx(prisma, async (tx) => {
        // 1) SourcingRun 자동 생성 — Candidate 생성에 필요 (FK).
        const run = await tx.sourcingRun.create({
          data: {
            workspaceId,
            status: 'SUCCEEDED',
            searchIntent: {
              origin: 'sourcing_request',
              sourcingRequestId: p.data.id,
              keyword: owned.title,
              categoryPath: owned.categoryPath ?? [],
            } as unknown as Prisma.InputJsonValue,
            businessConditions: {
              targetMarginRate,
              ...(owned.targetMinPrice !== null ? { minSupplyPrice: owned.targetMinPrice } : {}),
              ...(owned.targetMaxPrice !== null ? { maxSupplyPrice: owned.targetMaxPrice } : {}),
            } as unknown as Prisma.InputJsonValue,
            marketScope: {} as unknown as Prisma.InputJsonValue,
            targetChannel: 'MONGPET',
            totalCandidates: 1,
            startedAt: new Date(),
            completedAt: new Date(),
          },
        });

        // 2) WholesaleSkuSnapshot — isMock=false (실 비즈니스 데이터).
        const snapshot = await tx.wholesaleSkuSnapshot.create({
          data: {
            runId: run.id,
            platform: 'DIRECT',
            sourceSkuCode,
            sourceProductId,
            rawData: rawDataForSnapshot as unknown as Prisma.InputJsonValue,
            snapshotHash,
            isMock: false,
          },
        });

        // 3) SourcingCandidate — 정상 데이터 (status=NEW).
        const candidate = await tx.sourcingCandidate.create({
          data: {
            runId: run.id,
            snapshotId: snapshot.id,
            status: 'NEW',
            product: {
              title: owned.title,
              categoryPath: owned.categoryPath ?? [],
              kind: requestKind, // P1 감사 (2026-05-29) — deriveKind 정확 도출 (이전 'APPAREL' 하드코딩 제거).
              images: {
                mainImageUrl: selected.imageUrls?.[0] ?? '',
                detailImageUrls: selected.imageUrls ?? [],
              },
              imageUrls: selected.imageUrls ?? [],
              sourceUrl: b.data.sourceProductUrl,
              // Custom request 라 권리는 운영자가 별도 검증해야 함 → UNKNOWN fail-safe.
              imageRightsStatus: 'UNKNOWN',
              descriptionRightsStatus: 'UNKNOWN',
              supplierMeta: {
                supplierLocation: selected.supplier,
                shippingDays: { min: selected.shippingDays, max: selected.shippingDays },
                minOrderQty: selected.moq,
                supplierVerified: false, // 운영자 별도 검증 필요.
                supplierRating: 0,
              },
              options: [],
              origin: 'sourcing_request',
              sourcingRequestId: p.data.id,
            } as unknown as Prisma.InputJsonValue,
            pricing: {
              supplyPrice: selected.supplyPrice,
              shippingFee: 0,
              recommendedSalePrice,
              targetMarginRate,
            } as unknown as Prisma.InputJsonValue,
            compliance: {
              kcNumber: null,
              material: null,
              manufacturer: null,
              countryOfOrigin: null,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        // 4) OpportunityScore.
        await tx.opportunityScore.create({
          data: {
            candidateId: candidate.id,
            score: scoreResult.score,
            confidence: scoreResult.confidence,
            marginRate: scoreResult.marginRate,
            breakdown: scoreResult.breakdown as unknown as Prisma.InputJsonValue,
          },
        });

        // 5) SourcingRequest.status=CONVERTED + selectedQuote + resultCandidateId.
        const updatedRequest = await tx.sourcingRequest.update({
          where: { id: p.data.id },
          data: {
            status: 'CONVERTED',
            selectedQuote: selected as unknown as Prisma.InputJsonValue,
            resultCandidateId: candidate.id,
          },
        });

        // 6) AuditLog — 행위 추적.
        await tx.auditLog.create({
          data: {
            workspaceId,
            actorUserId: request.authUser!.userId,
            action: 'SOURCING_REQUEST_CONVERTED',
            targetType: 'sourcing_request',
            targetId: p.data.id,
            metadata: {
              requestId: p.data.id,
              candidateId: candidate.id,
              runId: run.id,
              supplier: selected.supplier,
              supplyPrice: selected.supplyPrice,
              score: scoreResult.score,
              notificationEvent: 'REQUEST_CONVERTED',
            },
          },
        });

        return { request: updatedRequest, candidateId: candidate.id, runId: run.id };
      });

      return sendSuccess(reply, result);
    },
  );

  // POST /sourcing-requests/:id/reject — 거절 (APPROVER 전용)
  //
  // 모든 견적이 부적합 시 운영자 결정으로 종결. status → REJECTED_ALL.
  // reason 필수 (감사 추적 + 도매 파트너 피드백 자료).
  fastify.post('/:id/reject', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const p = idParam.safeParse(request.params);
    if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
    const b = rejectSchema.safeParse(request.body);
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', 'reason 이 필요합니다'));

    const owned = await prisma.sourcingRequest.findFirst({
      where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      select: { id: true, status: true },
    });
    if (!owned) return reply.status(404).send(fail('NOT_FOUND', '소싱 요청을 찾을 수 없습니다'));

    // 가드 — 종결 상태(CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED) 는 거절 차단.
    if (
      owned.status === 'CONVERTED' ||
      owned.status === 'REJECTED_ALL' ||
      owned.status === 'EXPIRED' ||
      owned.status === 'CANCELLED'
    ) {
      return reply
        .status(409)
        .send(
          fail(
            'NOT_REJECTABLE',
            `상태 '${owned.status}' 는 이미 종결되어 거절할 수 없습니다`,
          ),
        );
    }

    const updated = await prisma.$transaction([
      prisma.sourcingRequest.update({
        where: { id: p.data.id },
        data: { status: 'REJECTED_ALL' },
      }),
      prisma.auditLog.create({
        data: {
          workspaceId: request.authUser!.workspaceId,
          actorUserId: request.authUser!.userId,
          action: 'SOURCING_REQUEST_REJECTED',
          targetType: 'sourcing_request',
          targetId: p.data.id,
          metadata: {
            requestId: p.data.id,
            reason: b.data.reason,
            previousStatus: owned.status,
          },
        },
      }),
    ]);

    return sendSuccess(reply, updated[0]);
  });
}
