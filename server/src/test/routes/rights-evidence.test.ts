/**
 * Rights Evidence 라우트 통합테스트 (R18-4 P2-7, 이준혁).
 *
 * 검증 축 (10 케이스 — 사용자 명세 그대로):
 *   POST /admin/rights-evidence (증빙 자료 첨부)
 *     ① OPERATOR → 403 FORBIDDEN (APPROVER 전용)
 *     ② OWNER + 유효 candidate → 201 + RightsEvidence 영속 (type/fileUrl/uploadedBy 단언)
 *     ③ candidateId 누락 → 400 VALIDATION_ERROR
 *     ④ fileUrl invalid URL → 400 VALIDATION_ERROR
 *     ⑤ 타 workspace candidate → 404 (SEC-01 비노출)
 *
 *   GET /admin/rights-evidence?candidateId= (목록)
 *     ⑥ OPERATOR + 유효 candidate → 200 + items 반환 (default deletedAt=null 만)
 *     ⑦ candidateId 누락 → 400
 *
 *   DELETE /admin/rights-evidence/:id (소프트 삭제)
 *     ⑧ ADMIN → 403 (OWNER only)
 *     ⑨ OWNER + 유효 evidence → 200 + deletedAt 영속
 *     ⑩ 이미 삭제된 evidence 재삭제 → 409 CONFLICT (멱등 차단)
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
const EVIDENCE_ID = '66666666-6666-6666-6666-666666666666';
const SAMPLE_URL = 'https://example.test/license-agreement.pdf';

// ─── POST /admin/rights-evidence (5 케이스) ──────────────────────────
describe('POST /api/admin/rights-evidence — 증빙 자료 첨부', () => {
  it('① OPERATOR → 403 FORBIDDEN (APPROVER 전용 — 권리 게이트 직접 영향)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence',
      headers: { ...authHeader(app, claimsA.OPERATOR), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        type: 'LICENSE_AGREEMENT',
        fileUrl: SAMPLE_URL,
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 차단 — DB 호출 0.
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.rightsEvidence.create).not.toHaveBeenCalled();
  });

  it('② OWNER + 유효 candidate → 201 + RightsEvidence 영속 + uploadedBy=JWT userId', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_ID } as never);
    prismaMock.rightsEvidence.create.mockResolvedValue({
      id: EVIDENCE_ID,
      candidateId: CAND_ID,
      type: 'LICENSE_AGREEMENT',
      fileUrl: SAMPLE_URL,
      uploadedBy: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      notes: '도매처 라이선스 계약서',
      createdAt: new Date(),
      deletedAt: null,
    } as never);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        type: 'LICENSE_AGREEMENT',
        fileUrl: SAMPLE_URL,
        notes: '도매처 라이선스 계약서',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(EVIDENCE_ID);

    // SEC-01 — candidate 가 호출자 workspace 스코프.
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);

    // create 호출 단언 — uploadedBy = JWT userId 고정 (SEC-02 — body 위조 회피).
    const createArg = prismaMock.rightsEvidence.create.mock.calls[0][0] as {
      data: {
        candidateId: string;
        type: string;
        fileUrl: string;
        uploadedBy: string;
        notes: string;
      };
    };
    expect(createArg.data.candidateId).toBe(CAND_ID);
    expect(createArg.data.type).toBe('LICENSE_AGREEMENT');
    expect(createArg.data.fileUrl).toBe(SAMPLE_URL);
    // claimsA.OWNER.userId 와 일치 — 토큰의 userId 가 uploadedBy 로 영속.
    expect(createArg.data.uploadedBy).toBe('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    expect(createArg.data.notes).toBe('도매처 라이선스 계약서');
  });

  it('③ candidateId 누락 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        type: 'OWN_PHOTO',
        fileUrl: SAMPLE_URL,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('④ fileUrl invalid URL → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        type: 'OWN_PHOTO',
        fileUrl: 'not-a-valid-url-string',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.rightsEvidence.create).not.toHaveBeenCalled();
  });

  it('⑤ 타 workspace candidate → 404 (SEC-01 비노출)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        type: 'OWN_PHOTO',
        fileUrl: SAMPLE_URL,
      },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // create 호출 0.
    expect(prismaMock.rightsEvidence.create).not.toHaveBeenCalled();
  });
});

// ─── GET /admin/rights-evidence (2 케이스) ────────────────────────────
describe('GET /api/admin/rights-evidence — 후보별 증빙 목록', () => {
  it('⑥ OPERATOR + 유효 candidate → 200 + items 반환 (default deletedAt=null 만)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_ID } as never);
    prismaMock.rightsEvidence.findMany.mockResolvedValue([
      {
        id: 'e1',
        candidateId: CAND_ID,
        type: 'LICENSE_AGREEMENT',
        fileUrl: 'https://example.test/license.pdf',
        uploadedBy: 'u1',
        notes: null,
        createdAt: new Date(),
        deletedAt: null,
      },
      {
        id: 'e2',
        candidateId: CAND_ID,
        type: 'OWN_PHOTO',
        fileUrl: 'https://example.test/photo.jpg',
        uploadedBy: 'u1',
        notes: '자체 촬영',
        createdAt: new Date(),
        deletedAt: null,
      },
    ] as never);
    prismaMock.rightsEvidence.count.mockResolvedValue(2 as never);

    const res = await app.inject({
      method: 'GET',
      url: `/api/admin/rights-evidence?candidateId=${CAND_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.items).toHaveLength(2);
    expect(data.total).toBe(2);

    // SEC-01 — workspace 검증.
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);

    // default includeDeleted=false — deletedAt: null 필터 단언.
    const findManyArg = prismaMock.rightsEvidence.findMany.mock.calls[0][0] as {
      where: { candidateId: string; deletedAt: null };
    };
    expect(findManyArg.where.candidateId).toBe(CAND_ID);
    expect(findManyArg.where.deletedAt).toBeNull();
  });

  it('⑦ candidateId 누락 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/rights-evidence',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });
});

// ─── DELETE /admin/rights-evidence/:id (3 케이스) ─────────────────────
describe('DELETE /api/admin/rights-evidence/:id — 소프트 삭제 (Owner only)', () => {
  it('⑧ ADMIN → 403 (OWNER only — 증빙 archive 무결성 보호)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.ADMIN),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 차단 — DB 호출 0.
    expect(prismaMock.rightsEvidence.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.rightsEvidence.update).not.toHaveBeenCalled();
  });

  it('⑨ OWNER + 유효 evidence → 200 + deletedAt 영속 + AuditLog 트랜잭션 영속 (R20-4)', async () => {
    prismaMock.rightsEvidence.findFirst.mockResolvedValue({
      id: EVIDENCE_ID,
      candidateId: CAND_ID,
      type: 'OWN_PHOTO',
      fileUrl: 'https://example.test/photo.jpg',
      uploadedBy: 'u1',
      notes: null,
      createdAt: new Date(),
      deletedAt: null,
    } as never);
    const now = new Date();
    prismaMock.rightsEvidence.update.mockResolvedValue({
      id: EVIDENCE_ID,
      deletedAt: now,
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' } as never);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
    expect(body.data.id).toBe(EVIDENCE_ID);

    // SEC-01 — 증빙의 candidate.run.workspaceId = WS_A 단언.
    const findFirstArg = prismaMock.rightsEvidence.findFirst.mock.calls[0][0] as {
      where: { id: string; candidate: { run: { workspaceId: string } } };
    };
    expect(findFirstArg.where.candidate.run.workspaceId).toBe(WS_A);

    // update — deletedAt 만 설정 (소프트 삭제).
    const updateArg = prismaMock.rightsEvidence.update.mock.calls[0][0] as {
      where: { id: string };
      data: { deletedAt: Date };
    };
    expect(updateArg.where.id).toBe(EVIDENCE_ID);
    expect(updateArg.data.deletedAt).toBeInstanceOf(Date);

    // R20-4 — AuditLog 트랜잭션 영속 단언.
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('⑩ 이미 삭제된 evidence 재삭제 → 409 CONFLICT + AuditLog 미작성 (멱등 차단)', async () => {
    // 이미 deletedAt 설정된 row.
    prismaMock.rightsEvidence.findFirst.mockResolvedValue({
      id: EVIDENCE_ID,
      candidateId: CAND_ID,
      type: 'OTHER',
      fileUrl: 'https://example.test/other.pdf',
      uploadedBy: 'u1',
      notes: null,
      createdAt: new Date(),
      deletedAt: new Date(),
    } as never);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CONFLICT');
    // update 호출 0 (이중 삭제 차단).
    expect(prismaMock.rightsEvidence.update).not.toHaveBeenCalled();
    // R20-4 — AuditLog 도 미작성 (가드 단계 차단으로 트랜잭션 미진입).
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});

// ─── R20-4 DELETE AuditLog 3 신규 케이스 ──────────────────────────────────
describe('DELETE /api/admin/rights-evidence/:id — R20-4 AuditLog 영속 (의제 해소)', () => {
  it('⑪ AuditLog 메타데이터 단언 — action/targetType/targetId/metadata 5필드 정합', async () => {
    prismaMock.rightsEvidence.findFirst.mockResolvedValue({
      id: EVIDENCE_ID,
      candidateId: CAND_ID,
      type: 'LICENSE_AGREEMENT',
      fileUrl: 'https://example.test/license.pdf',
      uploadedBy: 'u1',
      notes: null,
      createdAt: new Date(),
      deletedAt: null,
    } as never);
    prismaMock.rightsEvidence.update.mockResolvedValue({
      id: EVIDENCE_ID,
      deletedAt: new Date(),
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' } as never);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);

    // AuditLog 호출 인자 단언 — action 컨벤션 (SCREAMING_SNAKE + 자원 접두사 — SOURCING_RUN_DELETED 정합).
    const auditArg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: {
        workspaceId: string;
        actorUserId: string;
        action: string;
        targetType: string;
        targetId: string;
        metadata: {
          evidenceId: string;
          candidateId: string;
          type: string;
          fileUrl: string;
          deletedAt: string;
        };
      };
    };
    expect(auditArg.data.action).toBe('RIGHTS_EVIDENCE_DELETED');
    expect(auditArg.data.targetType).toBe('rights_evidence');
    expect(auditArg.data.targetId).toBe(EVIDENCE_ID);
    // workspaceId/actorUserId JWT 고정 (SEC-02 — body 위조 영향 0).
    expect(auditArg.data.workspaceId).toBe(WS_A);
    expect(auditArg.data.actorUserId).toBe('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    // metadata 5 필드 영속.
    expect(auditArg.data.metadata.evidenceId).toBe(EVIDENCE_ID);
    expect(auditArg.data.metadata.candidateId).toBe(CAND_ID);
    expect(auditArg.data.metadata.type).toBe('LICENSE_AGREEMENT');
    expect(auditArg.data.metadata.fileUrl).toBe('https://example.test/license.pdf');
    expect(auditArg.data.metadata.deletedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/); // ISO 8601
  });

  it('⑫ SEC-01 가드 실패 (타 workspace) → 404 + AuditLog 미작성', async () => {
    prismaMock.rightsEvidence.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // 가드 단계 차단 — update/auditLog/transaction 모두 미호출.
    expect(prismaMock.rightsEvidence.update).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('⑬ 트랜잭션 원자성 — $transaction 배열형 1회 호출 (update + auditLog 동시 영속)', async () => {
    prismaMock.rightsEvidence.findFirst.mockResolvedValue({
      id: EVIDENCE_ID,
      candidateId: CAND_ID,
      type: 'SUPPLIER_PERMISSION',
      fileUrl: 'https://example.test/supplier-perm.pdf',
      uploadedBy: 'u1',
      notes: null,
      createdAt: new Date(),
      deletedAt: null,
    } as never);
    prismaMock.rightsEvidence.update.mockResolvedValue({
      id: EVIDENCE_ID,
      deletedAt: new Date(),
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' } as never);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/admin/rights-evidence/${EVIDENCE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);

    // $transaction 1회 호출 — 두 mutation 이 원자 단위.
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    // 인자 형식 단언 — 배열형 (콜백형 아님).
    const txArg = prismaMock.$transaction.mock.calls[0][0];
    expect(Array.isArray(txArg)).toBe(true);
    expect(txArg).toHaveLength(2);
    // update + auditLog 각 1회.
    expect(prismaMock.rightsEvidence.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
  });
});
