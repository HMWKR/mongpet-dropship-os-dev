/**
 * 권리 검수 큐 라우트 통합테스트 (R12 P1-9, 송민호).
 *
 * 검증 축 (12 케이스 — 사용자 명세 그대로):
 *   GET /admin/rights-review (큐 조회)
 *     ① 무인증 → 401
 *     ② VIEWER → 403 FORBIDDEN (OPERATOR 이상)
 *     ③ OPERATOR → 200 + UNCLEAR/UNKNOWN 후보만 반환
 *     ④ SEC-01 — workspace 격리 (run.workspaceId 스코프)
 *
 *   POST /admin/rights-review/:candidateId/approve-rights (단건 승격)
 *     ⑤ OPERATOR → 403 FORBIDDEN (APPROVER 전용 — image 권리는 광고 게이트 직접 영향)
 *     ⑥ OWNER + 유효 candidate → 200 + product JSONB CLEAR 갱신 + AuditLog 영속
 *     ⑦ reason 누락 → 400 VALIDATION_ERROR
 *     ⑧ reason 1001자 → 400 (max 1000)
 *     ⑨ 타 workspace candidate → 404 (SEC-01 비노출)
 *
 *   POST /admin/rights-review/batch-approve (일괄 승격)
 *     ⑩ candidateIds 51개 → 400 (max 50)
 *     ⑪ OWNER + 5 candidate → 200 + 5 update + 1 AuditLog
 *     ⑫ candidateIds 중 1건 타 workspace → 404 전체 거부 (half-applied 회피)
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

import { buildTestApp, claimsA, authHeader, WS_A } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const CAND_ID = '55555555-5555-5555-5555-555555555555';

// ─── 큐 조회 (4 케이스) ─────────────────────────────────────────────
describe('GET /api/admin/rights-review — 권리 검수 큐', () => {
  it('① 무인증 → 401 UNAUTHORIZED', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/admin/rights-review' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
    expect(prismaMock.sourcingCandidate.findMany).not.toHaveBeenCalled();
  });

  it('② VIEWER → 403 FORBIDDEN (큐 조회도 OPERATOR 이상)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/rights-review',
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.sourcingCandidate.findMany).not.toHaveBeenCalled();
  });

  it('③ OPERATOR → 200 + UNCLEAR/UNKNOWN 후보만 (후처리 필터)', async () => {
    // 5 fixture — UNCLEAR 1 + UNKNOWN 1 + CLEAR 2 + image only UNCLEAR 1
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: 'a', product: { imageRightsStatus: 'UNCLEAR', descriptionRightsStatus: 'CLEAR' } },
      { id: 'b', product: { imageRightsStatus: 'CLEAR', descriptionRightsStatus: 'UNKNOWN' } },
      { id: 'c', product: { imageRightsStatus: 'CLEAR', descriptionRightsStatus: 'CLEAR' } }, // 제외
      { id: 'd', product: { imageRightsStatus: 'CLEAR', descriptionRightsStatus: 'CLEAR' } }, // 제외
      { id: 'e', product: { imageRightsStatus: 'UNKNOWN', descriptionRightsStatus: 'CLEAR' } },
    ] as never);

    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/rights-review',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().data.items;
    // a/b/e 만 통과 — 미명확 권리 보유
    const ids = items.map((c: { id: string }) => c.id).sort();
    expect(ids).toEqual(['a', 'b', 'e']);
  });

  it('④ SEC-01 — findMany where.run.workspaceId = WS_A', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([] as never);

    await app.inject({
      method: 'GET',
      url: '/api/admin/rights-review',
      headers: authHeader(app, claimsA.OWNER),
    });

    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { run: { workspaceId: string } };
    };
    expect(findManyArg.where.run.workspaceId).toBe(WS_A);
  });
});

// ─── 단건 승격 (5 케이스) ────────────────────────────────────────────
describe('POST /api/admin/rights-review/:candidateId/approve-rights — 단건 승격', () => {
  it('⑤ OPERATOR → 403 FORBIDDEN (APPROVER 전용)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/admin/rights-review/${CAND_ID}/approve-rights`,
      headers: { ...authHeader(app, claimsA.OPERATOR), 'content-type': 'application/json' },
      payload: { reason: '운영자가 도매처 사이트 확인하여 권리 명확' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // 인증/RBAC 차단 — DB 호출 0
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('⑥ OWNER + 유효 candidate → 200 + JSONB CLEAR 갱신 + AuditLog 영속', async () => {
    // candidate 존재 (UNCLEAR + UNKNOWN)
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CAND_ID,
      product: {
        title: '강아지 패딩',
        imageRightsStatus: 'UNCLEAR',
        descriptionRightsStatus: 'UNKNOWN',
        otherKey: 'preserved',
      },
    } as never);
    // $transaction 결과 (update 결과 첫번째 반환)
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID } as never);
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' } as never);

    const res = await app.inject({
      method: 'POST',
      url: `/api/admin/rights-review/${CAND_ID}/approve-rights`,
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { reason: '운영자가 도매처 사이트 확인하여 권리 명확' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.approved).toBe(true);
    expect(body.data.previousImage).toBe('UNCLEAR');
    expect(body.data.previousDescription).toBe('UNKNOWN');

    // SEC-01 단언 — findFirst 가 workspace 스코프 사용
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);

    // update 호출 단언 — product 가 CLEAR + 기존 키 보존
    const updateArg = prismaMock.sourcingCandidate.update.mock.calls[0][0] as {
      data: { product: { imageRightsStatus: string; descriptionRightsStatus: string; otherKey: string } };
    };
    expect(updateArg.data.product.imageRightsStatus).toBe('CLEAR');
    expect(updateArg.data.product.descriptionRightsStatus).toBe('CLEAR');
    expect(updateArg.data.product.otherKey).toBe('preserved'); // backwards-compat

    // AuditLog 단언 — action / targetType / metadata 포함
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: {
        workspaceId: string;
        action: string;
        targetType: string;
        targetId: string;
        metadata: { previousImage: string; previousDescription: string; reason: string };
      };
    };
    expect(auditArg.data.workspaceId).toBe(WS_A); // SEC-02
    expect(auditArg.data.action).toBe('IMAGE_RIGHTS_APPROVED');
    expect(auditArg.data.targetType).toBe('image_rights');
    expect(auditArg.data.targetId).toBe(CAND_ID);
    expect(auditArg.data.metadata.previousImage).toBe('UNCLEAR');
    expect(auditArg.data.metadata.previousDescription).toBe('UNKNOWN');
    expect(auditArg.data.metadata.reason).toContain('도매처');
  });

  it('⑦ reason 누락 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/admin/rights-review/${CAND_ID}/approve-rights`,
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('⑧ reason 1001자 → 400 (max 1000)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/admin/rights-review/${CAND_ID}/approve-rights`,
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { reason: 'a'.repeat(1001) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('⑨ 타 workspace candidate → 404 (SEC-01 비노출)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: `/api/admin/rights-review/${CAND_ID}/approve-rights`,
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { reason: '운영자 확인' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // update / auditLog 호출 0
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});

// ─── 일괄 승격 (3 케이스) ────────────────────────────────────────────
describe('POST /api/admin/rights-review/batch-approve — 일괄 승격 (최대 50)', () => {
  it('⑩ candidateIds 51개 → 400 (max 50 제한)', async () => {
    const ids = Array.from(
      { length: 51 },
      (_, i) => `${String(i).padStart(8, '0')}-0000-0000-0000-000000000000`,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-review/batch-approve',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { candidateIds: ids, reason: '일괄 검토 완료' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingCandidate.findMany).not.toHaveBeenCalled();
  });

  it('⑪ OWNER + 5 candidate → 200 + 5 update + 1 AuditLog', async () => {
    const ids = [
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
      '33333333-3333-3333-3333-333333333333',
      '44444444-4444-4444-4444-444444444444',
      '55555555-5555-5555-5555-555555555555',
    ];
    // 모두 workspace 소속 (findMany 가 5개 반환)
    prismaMock.sourcingCandidate.findMany.mockResolvedValue(
      ids.map((id) => ({
        id,
        product: { imageRightsStatus: 'UNCLEAR', descriptionRightsStatus: 'UNKNOWN' },
      })) as never,
    );

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-review/batch-approve',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { candidateIds: ids, reason: '일괄 도매처 확인 완료' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.approved).toBe(true);
    expect(res.json().data.count).toBe(5);

    // findMany 단언 — workspace 스코프 + ID 배열
    const findManyArg = prismaMock.sourcingCandidate.findMany.mock.calls[0][0] as {
      where: { id: { in: string[] }; run: { workspaceId: string } };
    };
    expect(findManyArg.where.run.workspaceId).toBe(WS_A);
    expect(findManyArg.where.id.in).toEqual(ids);

    // $transaction 1회 호출 — 배열형
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it('⑫ candidateIds 중 1건 타 workspace → 404 전체 거부 (half-applied 회피)', async () => {
    const ids = [
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
      '33333333-3333-3333-3333-333333333333',
    ];
    // 2개만 workspace 소속 (3번째는 타 workspace 또는 미존재)
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      { id: ids[0], product: {} },
      { id: ids[1], product: {} },
    ] as never);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-review/batch-approve',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: { candidateIds: ids, reason: '검토' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // 전체 거부 — $transaction 미호출
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
