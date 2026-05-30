/**
 * DELETE /api/sourcing-runs/:id 통합테스트 — APPROVER 전용 + workspace 격리 + 활성/EXPORTED 가드.
 *
 * 4축 가드 단언:
 *  1. 인증 — 무토큰 401 (auth-sweep.test.ts 자동 커버이나 본 파일도 명시 회귀 가드)
 *  2. RBAC — OPERATOR/VIEWER 쓰기 차단 (403 FORBIDDEN), OWNER/ADMIN 통과
 *  3. SEC-01 — 타 workspace run 은 404 (존재 비노출) + findFirst where 직접 단언
 *  4. 활성/EXPORTED 가드 — RUNNING/PENDING 409 RUN_IN_PROGRESS,
 *                          EXPORTED candidate ≥1 시 409 EXPORTED_CANDIDATES_EXIST
 *  5. Cascade 응답 메타 — { deleted, runId, cascadedCandidates } 정합
 *
 * cascade 자체는 schema onDelete:Cascade 가 DB 차원에서 처리하므로 application 트랜잭션
 * 없음. mock 통합은 `prisma.sourcingRun.delete` 호출 단언 + 가드 단계가 정확히 실행됨을
 * 검증 — 실 cascade 동작은 라이브 검증(curl + Supabase 직접 확인)으로 보강.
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

import { buildTestApp, claimsA, claimsB, authHeader, WS_A } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const RUN_ID = '44444444-4444-4444-4444-444444444444';
const URL = `/api/sourcing-runs/${RUN_ID}`;

describe('DELETE /api/sourcing-runs/:id — 인증/RBAC 가드', () => {
  it('무토큰 → 401 UNAUTHORIZED (인증 hook)', async () => {
    const res = await app.inject({ method: 'DELETE', url: URL });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
    // 인증 전 차단 — prisma 호출 0
    expect(prismaMock.sourcingRun.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 FORBIDDEN + prisma 호출 0', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.sourcingRun.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });

  it('OPERATOR → 403 FORBIDDEN (DELETE 는 APPROVER 전용, POST 와 등급 분리)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.sourcingRun.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/sourcing-runs/:id — 입력 검증', () => {
  it('잘못된 UUID → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/sourcing-runs/not-a-uuid',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingRun.findFirst).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/sourcing-runs/:id — SEC-01 workspace 격리', () => {
  it('없는 run → 404 NOT_FOUND (findFirst null)', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // findFirst where 에 호출자 workspaceId 가 포함됨을 직접 단언 (회귀 가드)
    expect(prismaMock.sourcingRun.findFirst).toHaveBeenCalledTimes(1);
    const where = prismaMock.sourcingRun.findFirst.mock.calls[0][0].where;
    expect(where.id).toBe(RUN_ID);
    expect(where.workspaceId).toBe(WS_A);
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });

  it('타 workspace (B) OWNER 가 A workspace run 조회 → 404 (존재 비노출)', async () => {
    // mock 은 where.workspaceId 매칭을 시뮬레이션 — B 토큰이 A run 을 조회하면 null 반환.
    prismaMock.sourcingRun.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // 호출자(B) 의 workspaceId 가 where 에 박혔는지 단언
    const where = prismaMock.sourcingRun.findFirst.mock.calls[0][0].where;
    expect(where.workspaceId).toBe(claimsB.workspaceId);
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/sourcing-runs/:id — 활성 run 보호 (409 RUN_IN_PROGRESS)', () => {
  it('status=RUNNING → 409 RUN_IN_PROGRESS', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'RUNNING' });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('RUN_IN_PROGRESS');
    // 활성 가드는 delete 진입 전 차단 — sourcingCandidate.count 도 호출 X
    expect(prismaMock.sourcingCandidate.count).not.toHaveBeenCalled();
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });

  it('status=PENDING → 409 RUN_IN_PROGRESS (RUNNING 직전 상태도 차단)', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'PENDING' });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('RUN_IN_PROGRESS');
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });

  it('status=FAILED → 정상 진행 (실패한 run 은 삭제 허용)', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'FAILED' });
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(0); // EXPORTED 0
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(3); // cascade 총 3
    prismaMock.sourcingRun.delete.mockResolvedValue({ id: RUN_ID });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.deleted).toBe(true);
    expect(prismaMock.sourcingRun.delete).toHaveBeenCalledTimes(1);
  });
});

describe('DELETE /api/sourcing-runs/:id — EXPORTED candidate 보호 (409)', () => {
  it('EXPORTED candidate ≥1 → 409 EXPORTED_CANDIDATES_EXIST (감사 추적 보존)', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'SUCCEEDED' });
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(2); // EXPORTED 2건

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EXPORTED_CANDIDATES_EXIST');
    expect(res.json().error.message).toContain('2건');
    // count 호출 인자 단언 — runId + status=EXPORTED
    const countCall = prismaMock.sourcingCandidate.count.mock.calls[0][0];
    expect(countCall.where.runId).toBe(RUN_ID);
    expect(countCall.where.status).toBe('EXPORTED');
    expect(prismaMock.sourcingRun.delete).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/sourcing-runs/:id — 정상 삭제 + cascade 메타데이터', () => {
  it('SUCCEEDED + EXPORTED 0 + candidates 5 → 200 { deleted, runId, cascadedCandidates: 5 } + AuditLog 작성', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'SUCCEEDED' });
    prismaMock.sourcingCandidate.count
      .mockResolvedValueOnce(0) // 1st call: EXPORTED 0
      .mockResolvedValueOnce(5); // 2nd call: cascadedCandidates 5
    prismaMock.sourcingRun.delete.mockResolvedValue({ id: RUN_ID });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-deleted-1' });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data).toEqual({
      deleted: true,
      runId: RUN_ID,
      cascadedCandidates: 5,
    });
    // delete + AuditLog 트랜잭션 단언 — 양쪽 원자화 (인사이트 발견 8 정합).
    expect(prismaMock.sourcingRun.delete).toHaveBeenCalledWith({ where: { id: RUN_ID } });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);

    // AuditLog row 생성 단언 — 명세대로 action/userId/workspaceId/metadata.
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: {
        workspaceId: string;
        actorUserId: string;
        action: string;
        targetType: string;
        targetId: string;
        metadata: { runId: string; deletedAt: string; cascadedCandidates: number };
      };
    };
    expect(auditArg.data.action).toBe('SOURCING_RUN_DELETED');
    expect(auditArg.data.targetType).toBe('sourcing_run');
    expect(auditArg.data.targetId).toBe(RUN_ID);
    expect(auditArg.data.workspaceId).toBe(WS_A); // JWT (SEC-02)
    expect(auditArg.data.actorUserId).toBe(claimsA.OWNER.userId);
    expect(auditArg.data.metadata.runId).toBe(RUN_ID);
    expect(auditArg.data.metadata.cascadedCandidates).toBe(5);
    // deletedAt 은 ISO 8601 문자열 — 형식 정합 단언 (정확 시각 단언은 fragile).
    expect(typeof auditArg.data.metadata.deletedAt).toBe('string');
    expect(auditArg.data.metadata.deletedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('ADMIN 도 OWNER 와 동일 권한 (APPROVER_ROLES 양쪽 정합) + AuditLog actorUserId=ADMIN', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'CANCELLED' });
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    prismaMock.sourcingRun.delete.mockResolvedValue({ id: RUN_ID });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-deleted-2' });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.ADMIN),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.cascadedCandidates).toBe(0);

    // ADMIN 토큰이 작성자로 정합 영속 단언.
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { actorUserId: string; action: string };
    };
    expect(auditArg.data.actorUserId).toBe(claimsA.ADMIN.userId);
    expect(auditArg.data.action).toBe('SOURCING_RUN_DELETED');
  });

  it('SUCCEEDED + candidates 0 인 빈 run 도 정상 삭제 + AuditLog cascadedCandidates: 0', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'SUCCEEDED' });
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    prismaMock.sourcingRun.delete.mockResolvedValue({ id: RUN_ID });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-deleted-3' });

    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.cascadedCandidates).toBe(0);

    // 빈 run 도 AuditLog 작성 — cascadedCandidates=0 정합 영속.
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { metadata: { cascadedCandidates: number } };
    };
    expect(auditArg.data.metadata.cascadedCandidates).toBe(0);
  });
});

// ─── 가드 실패 시 AuditLog 미작성 회귀 단언 ─────────────────────────────────
// 가드 단계(404/409)는 DELETE/AuditLog 가 모두 미실행이어야 함 — 부수효과 0.
// 기존 가드 케이스들은 sourcingRun.delete 미호출만 단언 → AuditLog 도 미작성 보강.
describe('DELETE /api/sourcing-runs/:id — 가드 실패 시 AuditLog 미작성 (회귀 가드)', () => {
  it('404 NOT_FOUND → AuditLog 작성 X', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('409 RUN_IN_PROGRESS → AuditLog 작성 X', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'RUNNING' });
    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('409 EXPORTED_CANDIDATES_EXIST → AuditLog 작성 X', async () => {
    prismaMock.sourcingRun.findFirst.mockResolvedValue({ id: RUN_ID, status: 'SUCCEEDED' });
    prismaMock.sourcingCandidate.count.mockResolvedValueOnce(1); // EXPORTED 1건
    const res = await app.inject({
      method: 'DELETE',
      url: URL,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EXPORTED_CANDIDATES_EXIST');
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
