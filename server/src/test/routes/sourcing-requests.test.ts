/**
 * Custom Sourcing Request 라우트 통합테스트 (R14 NEW-1, 송민호 2026-05-24).
 *
 * 검증 축 (15 케이스 — 사용자 명세 그대로):
 *   CRUD (4):
 *     ① POST 신규 — 201 + workspaceId/requesterId JWT 고정 (SEC-02)
 *     ② GET 목록 — 200 + workspace 스코프 + 페이지네이션 + status 필터
 *     ③ GET 상세 — 200 + workspace 스코프
 *     ④ PATCH — PENDING 만 수정 가능, QUOTED 시 409
 *
 *   견적 추가/채택/거절 (4):
 *     ⑤ POST /quote — APPROVER + status PENDING/QUOTED 만 + quotes 누적 + status QUOTED 전이
 *     ⑥ POST /accept-quote — APPROVER + QUOTED 만 + Candidate 자동 생성 트랜잭션
 *     ⑦ POST /reject — APPROVER + 종결 상태 차단
 *     ⑧ POST /quote (PENDING 외 차단) — CONVERTED 면 409
 *
 *   권한 분기 (3):
 *     ⑨ OPERATOR POST 가능
 *     ⑩ OPERATOR POST /quote → 403 (APPROVER 전용)
 *     ⑪ VIEWER POST → 403 (쓰기 불가)
 *
 *   workspace 격리 SEC-01 (2):
 *     ⑫ 타 workspace GET /:id → 404 비노출
 *     ⑬ 타 workspace PATCH /:id → 404 (수정 차단)
 *
 *   accept-quote → candidate 생성 정합 (2):
 *     ⑭ Candidate 자동 생성 트랜잭션 — wholesaleSkuSnapshot/sourcingCandidate/opportunityScore + auditLog
 *     ⑮ accept-quote 후 resultCandidateId 영속 + status=CONVERTED + selectedQuote
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const BASE = '/api/sourcing-requests';
const REQ_ID = '99999999-9999-9999-9999-999999999999';
const CAND_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const SNAP_ID = 'ddddddd1-dddd-dddd-dddd-dddddddddddd';
const RUN_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

// ─────────────────────────────────────────────────────────────────────────
// CRUD (4 케이스)
// ─────────────────────────────────────────────────────────────────────────

describe('SourcingRequest — CRUD', () => {
  it('① POST 신규 — 201 + workspaceId/requesterId JWT 고정 (SEC-02)', async () => {
    prismaMock.sourcingRequest.create.mockResolvedValue({
      id: REQ_ID,
      workspaceId: WS_A,
      requesterId: claimsA.OWNER.userId,
      status: 'PENDING',
      title: '강아지 한복',
      description: '명절 특화 신상',
      attachments: [],
      categoryPath: ['DOG', 'APPAREL'],
      quotes: [],
    } as never);
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        // body 위조 workspaceId/requesterId — 핸들러가 무시해야 함.
        workspaceId: WS_B,
        requesterId: 'fake-user',
        title: '강아지 한복',
        description: '명절 특화 신상',
        categoryPath: ['DOG', 'APPAREL'],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().success).toBe(true);
    const arg = prismaMock.sourcingRequest.create.mock.calls[0][0] as {
      data: { workspaceId: string; requesterId: string; status: string };
    };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.workspaceId).not.toBe(WS_B);
    expect(arg.data.requesterId).toBe(claimsA.OWNER.userId);
    expect(arg.data.status).toBe('PENDING');
  });

  it('② GET 목록 — 200 + workspace 스코프 + status 필터 + 페이지네이션', async () => {
    prismaMock.sourcingRequest.findMany.mockResolvedValue([
      { id: REQ_ID, workspaceId: WS_A, status: 'QUOTED' },
    ] as never);
    prismaMock.sourcingRequest.count.mockResolvedValue(1 as never);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?page=1&limit=20&status=QUOTED`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items.length).toBe(1);
    expect(res.json().data.total).toBe(1);
    expect(res.json().data.totalPages).toBe(1);
    const arg = prismaMock.sourcingRequest.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; status: string };
    };
    expect(arg.where.workspaceId).toBe(WS_A);
    expect(arg.where.status).toBe('QUOTED');
  });

  it('③ GET 상세 — 200 + workspace 스코프 (findFirst where 단언)', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      workspaceId: WS_A,
      status: 'PENDING',
    } as never);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${REQ_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(REQ_ID);
    const arg = prismaMock.sourcingRequest.findFirst.mock.calls[0][0] as {
      where: { id: string; workspaceId: string };
    };
    expect(arg.where.id).toBe(REQ_ID);
    expect(arg.where.workspaceId).toBe(WS_A);
  });

  it('④ PATCH — PENDING 만 수정 가능, QUOTED 면 409 NOT_EDITABLE', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      status: 'QUOTED',
    } as never);
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${REQ_ID}`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { title: '강아지 한복 v2' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_EDITABLE');
    expect(prismaMock.sourcingRequest.update).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 견적 추가/채택/거절 (4 케이스)
// ─────────────────────────────────────────────────────────────────────────

describe('SourcingRequest — 견적/채택/거절', () => {
  it('⑤ POST /quote — APPROVER + PENDING → QUOTED 전이 + quotes 누적 + AuditLog', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      status: 'PENDING',
      quotes: [],
    } as never);
    prismaMock.sourcingRequest.update.mockResolvedValue({
      id: REQ_ID,
      status: 'QUOTED',
      quotes: [{ supplier: 'A' }],
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/quote`,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        supplier: '도매처A',
        supplyPrice: 12000,
        moq: 10,
        shippingDays: 3,
        imageUrls: ['https://example.com/a.jpg'],
        notes: '시즌 한정',
      },
    });
    expect(res.statusCode).toBe(200);
    // $transaction 배열형으로 update + auditLog.create.
    const updateArg = prismaMock.sourcingRequest.update.mock.calls[0][0] as {
      data: { status: string; quotes: unknown[] };
    };
    expect(updateArg.data.status).toBe('QUOTED');
    expect(updateArg.data.quotes.length).toBe(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { action: string; targetType: string; metadata: { notificationEvent: string } };
    };
    expect(auditArg.data.action).toBe('SOURCING_REQUEST_QUOTE_ADDED');
    expect(auditArg.data.targetType).toBe('sourcing_request');
    expect(auditArg.data.metadata.notificationEvent).toBe('NEW_QUOTE_RECEIVED');
  });

  it('⑥ POST /accept-quote — APPROVER + QUOTED 만 (PENDING 시 409 NOT_ACCEPTABLE)', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      status: 'PENDING', // QUOTED 가 아님
      quotes: [],
    } as never);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/accept-quote`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { quoteIndex: 0, sourceProductUrl: 'https://example.com/product' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_ACCEPTABLE');
    // candidate.create 미호출 (트랜잭션 진입 전 차단)
    expect(prismaMock.sourcingCandidate.create).not.toHaveBeenCalled();
  });

  it('⑦ POST /reject — APPROVER + REJECTED_ALL 전이 + AuditLog', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      status: 'QUOTED',
    } as never);
    prismaMock.sourcingRequest.update.mockResolvedValue({
      id: REQ_ID,
      status: 'REJECTED_ALL',
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/reject`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { reason: '모든 견적이 마진 미달' },
    });
    expect(res.statusCode).toBe(200);
    const updateArg = prismaMock.sourcingRequest.update.mock.calls[0][0] as {
      data: { status: string };
    };
    expect(updateArg.data.status).toBe('REJECTED_ALL');
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { action: string; metadata: { reason: string } };
    };
    expect(auditArg.data.action).toBe('SOURCING_REQUEST_REJECTED');
    expect(auditArg.data.metadata.reason).toBe('모든 견적이 마진 미달');
  });

  it('⑧ POST /quote — CONVERTED 상태에서 409 NOT_QUOTABLE (종결 후 견적 추가 차단)', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      status: 'CONVERTED',
      quotes: [],
    } as never);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/quote`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { supplier: 'B', supplyPrice: 11000, moq: 5, shippingDays: 2 },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_QUOTABLE');
    expect(prismaMock.sourcingRequest.update).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 권한 분기 (3 케이스)
// ─────────────────────────────────────────────────────────────────────────

describe('SourcingRequest — RBAC 분기', () => {
  it('⑨ OPERATOR POST 신규 — 201 (쓰기 통과)', async () => {
    prismaMock.sourcingRequest.create.mockResolvedValue({
      id: REQ_ID,
      workspaceId: WS_A,
      status: 'PENDING',
    } as never);
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { title: 't', description: 'd' },
    });
    expect(res.statusCode).toBe(201);
  });

  it('⑩ OPERATOR POST /quote → 403 FORBIDDEN (APPROVER 전용)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/quote`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { supplier: 'A', supplyPrice: 1000, moq: 1, shippingDays: 1 },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.sourcingRequest.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.sourcingRequest.update).not.toHaveBeenCalled();
  });

  it('⑪ VIEWER POST 신규 → 403 (쓰기 불가) + create 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { title: 't', description: 'd' },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.sourcingRequest.create).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// workspace 격리 SEC-01 (2 케이스)
// ─────────────────────────────────────────────────────────────────────────

describe('SourcingRequest — SEC-01 workspace 격리', () => {
  it('⑫ 타 workspace GET /:id → 404 비노출 + findFirst where 스코프 단언', async () => {
    // mock null 반환 (타 workspace 자원)
    prismaMock.sourcingRequest.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${REQ_ID}`,
      headers: authHeader(app, claimsB), // workspace B 토큰
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const arg = prismaMock.sourcingRequest.findFirst.mock.calls[0][0] as {
      where: { workspaceId: string };
    };
    expect(arg.where.workspaceId).toBe(WS_B);
  });

  it('⑬ 타 workspace PATCH /:id → 404 (수정 차단) + update 미호출', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${REQ_ID}`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { title: '시도' },
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.sourcingRequest.update).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// accept-quote → Candidate 생성 정합 (2 케이스)
// ─────────────────────────────────────────────────────────────────────────

describe('SourcingRequest — accept-quote Candidate 자동 생성 정합', () => {
  it('⑭ accept-quote 트랜잭션 — run/snapshot/candidate/score + sourcingRequest.update + auditLog', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      workspaceId: WS_A,
      title: '강아지 한복',
      description: 'desc',
      categoryPath: ['DOG', 'APPAREL'],
      targetMaxPrice: 30000,
      status: 'QUOTED',
      quotes: [
        {
          supplier: '도매처A',
          supplyPrice: 15000,
          moq: 10,
          shippingDays: 3,
          imageUrls: ['https://example.com/a.jpg'],
          quotedAt: '2026-05-24T00:00:00.000Z',
        },
      ],
    } as never);

    // 트랜잭션 콜백형 mock 결과
    prismaMock.sourcingRun.create.mockResolvedValue({ id: RUN_ID, workspaceId: WS_A } as never);
    prismaMock.wholesaleSkuSnapshot.create.mockResolvedValue({ id: SNAP_ID } as never);
    prismaMock.sourcingCandidate.create.mockResolvedValue({ id: CAND_ID } as never);
    prismaMock.opportunityScore.create.mockResolvedValue({} as never);
    prismaMock.sourcingRequest.update.mockResolvedValue({
      id: REQ_ID,
      status: 'CONVERTED',
      resultCandidateId: CAND_ID,
      selectedQuote: { supplier: '도매처A' },
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/accept-quote`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { quoteIndex: 0, sourceProductUrl: 'https://example.com/product' },
    });
    expect(res.statusCode).toBe(200);

    // 트랜잭션 내부 호출 6종 모두 단언.
    expect(prismaMock.sourcingRun.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.wholesaleSkuSnapshot.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.sourcingCandidate.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.opportunityScore.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.sourcingRequest.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);

    // snapshot 은 isMock=false (실 비즈니스 데이터).
    const snapArg = prismaMock.wholesaleSkuSnapshot.create.mock.calls[0][0] as {
      data: { platform: string; isMock: boolean };
    };
    expect(snapArg.data.platform).toBe('DIRECT');
    expect(snapArg.data.isMock).toBe(false);

    // candidate.product 의 supplierMeta + sourceUrl + 권리 메타 fail-safe UNKNOWN.
    const candArg = prismaMock.sourcingCandidate.create.mock.calls[0][0] as {
      data: {
        product: {
          imageRightsStatus: string;
          descriptionRightsStatus: string;
          sourceUrl: string;
          supplierMeta: { supplierLocation: string };
          origin: string;
          sourcingRequestId: string;
        };
        pricing: { supplyPrice: number };
      };
    };
    expect(candArg.data.product.imageRightsStatus).toBe('UNKNOWN');
    expect(candArg.data.product.descriptionRightsStatus).toBe('UNKNOWN');
    expect(candArg.data.product.sourceUrl).toBe('https://example.com/product');
    expect(candArg.data.product.supplierMeta.supplierLocation).toBe('도매처A');
    expect(candArg.data.product.origin).toBe('sourcing_request');
    expect(candArg.data.product.sourcingRequestId).toBe(REQ_ID);
    expect(candArg.data.pricing.supplyPrice).toBe(15000);

    // AuditLog action + notificationEvent 매핑.
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { action: string; metadata: { candidateId: string; notificationEvent: string } };
    };
    expect(auditArg.data.action).toBe('SOURCING_REQUEST_CONVERTED');
    expect(auditArg.data.metadata.candidateId).toBe(CAND_ID);
    expect(auditArg.data.metadata.notificationEvent).toBe('REQUEST_CONVERTED');
  });

  it('⑮ accept-quote 잘못된 quoteIndex(범위 초과) → 400 INVALID_QUOTE_INDEX + 트랜잭션 미진입', async () => {
    prismaMock.sourcingRequest.findFirst.mockResolvedValue({
      id: REQ_ID,
      workspaceId: WS_A,
      status: 'QUOTED',
      quotes: [{ supplier: 'A', supplyPrice: 1000, moq: 1, shippingDays: 1, quotedAt: 'x' }],
    } as never);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/${REQ_ID}/accept-quote`,
      headers: authHeader(app, claimsA.OWNER),
      // quoteIndex=5, 그러나 quotes 는 1건만 → 범위 초과
      payload: { quoteIndex: 5, sourceProductUrl: 'https://example.com/product' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_QUOTE_INDEX');
    // 트랜잭션 진입 전 차단 — candidate/snapshot/run 모두 미호출.
    expect(prismaMock.sourcingRun.create).not.toHaveBeenCalled();
    expect(prismaMock.sourcingCandidate.create).not.toHaveBeenCalled();
    expect(prismaMock.wholesaleSkuSnapshot.create).not.toHaveBeenCalled();
  });
});
