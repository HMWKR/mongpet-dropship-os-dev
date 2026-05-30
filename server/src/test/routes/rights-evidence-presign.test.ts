/**
 * Rights Evidence Presign 라우트 통합테스트 (R19-3 A + R20-4 정식 경로, 송민호).
 *
 * **검증 축 (5 케이스 — 권한/만료/MIME 검증)** — `/presign` 백워드 컴팻:
 *   ① OPERATOR → 403 (APPROVER 전용 — Storage URL 발급도 게이트 영향)
 *   ② OWNER + 유효 candidate + image/jpeg → 200 + uploadUrl/fileKey/expiresIn/fileUrl 영속 형식 단언
 *   ③ MIME 미허용 (text/html) → 400 VALIDATION_ERROR
 *   ④ expiresIn 3601 (max 초과) → 400 VALIDATION_ERROR
 *   ⑤ 타 workspace candidate → 404 SEC-01 (presign URL 미발급)
 *
 * **R20-4 정식 경로 `/presigned-url` (4 케이스 — 사용자 명세)**:
 *   ⑥ APPROVER 권한 단언 — OPERATOR 403 (게이트 영향)
 *   ⑦ MIME 검증 — text/html 400 VALIDATION_ERROR
 *   ⑧ 만료 검증 — expiresIn 3601 max 초과 400 VALIDATION_ERROR
 *   ⑨ SEC-01 — 타 workspace candidate 404 비노출 (presign URL 미발급)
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

const CAND_ID = '77777777-7777-7777-7777-777777777777';

describe('POST /api/admin/rights-evidence/presign — Storage Presigned URL 발급', () => {
  it('① OPERATOR → 403 FORBIDDEN (APPROVER 전용 — Storage URL 발급도 게이트 영향)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presign',
      headers: { ...authHeader(app, claimsA.OPERATOR), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'license.pdf',
        mimeType: 'application/pdf',
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 차단 — DB 호출 0.
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('② OWNER + 유효 candidate + image/jpeg → 200 + presign 결과 4필드 영속 형식 단언', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_ID } as never);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presign',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        expiresIn: 600,
      },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    // 4필드 존재 + 형식 단언.
    expect(data.uploadUrl).toMatch(/^https:\/\/.+\/object\/upload\//);
    expect(data.fileKey).toMatch(/^rights-evidence\/.+\/.+\/.+-photo\.jpg$/);
    expect(data.fileKey).toContain(WS_A);
    expect(data.fileKey).toContain(CAND_ID);
    expect(data.expiresIn).toBe(600);
    expect(data.fileUrl).toMatch(/^https:\/\/.+\/object\/public\//);

    // SEC-01 — candidate 가 호출자 workspace 스코프 단언.
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);
  });

  it('③ MIME 미허용 (text/html) → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presign',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'malicious.html',
        mimeType: 'text/html',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    // MIME 거부 — DB 호출 0 (SEC-01 진입 전 차단).
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('④ expiresIn 3601 (max 3600 초과) → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presign',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        expiresIn: 3601,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    // Zod 차단 — DB 호출 0.
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('⑤ 타 workspace candidate → 404 (SEC-01 비노출 — presign URL 미발급)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presign',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.jpg',
        mimeType: 'image/png',
      },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});

// ─── R20-4 정식 경로 `/presigned-url` (4 케이스) ──────────────────────────
describe('POST /api/admin/rights-evidence/presigned-url — Storage Presigned URL 정식 라우트 (R20-4)', () => {
  it('⑥ APPROVER 권한 단언 — OPERATOR → 403 FORBIDDEN', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { ...authHeader(app, claimsA.OPERATOR), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'license.pdf',
        mimeType: 'application/pdf',
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 차단 — DB 호출 0.
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('⑦ MIME 검증 — text/html → 400 VALIDATION_ERROR + headers 응답 형식 단언 (allow case)', async () => {
    // 차단 케이스.
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'evil.html',
        mimeType: 'text/html',
      },
    });
    expect(blocked.statusCode).toBe(400);
    expect(blocked.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();

    // 정상 케이스 — headers 응답 형식 단언 (사용자 명세 `{ uploadUrl, fileKey, expiresIn, headers? }`).
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_ID } as never);
    const ok = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.webp',
        mimeType: 'image/webp',
      },
    });
    expect(ok.statusCode).toBe(200);
    const data = ok.json().data;
    expect(data.uploadUrl).toMatch(/^https:\/\/.+\/object\/upload\//);
    expect(data.fileKey).toMatch(/^rights-evidence\/.+\/.+\/.+-photo\.webp$/);
    expect(data.fileKey).toContain(WS_A);
    expect(data.fileKey).toContain(CAND_ID);
    expect(data.expiresIn).toBe(600); // default
    expect(data.headers).toBeDefined();
    expect(data.headers['Content-Type']).toBe('image/webp');
  });

  it('⑧ 만료 검증 — expiresIn 3601 max 초과 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        expiresIn: 3601,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    // Zod 차단 — DB 호출 0.
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('⑨ SEC-01 — 타 workspace candidate → 404 (비노출, presign URL 미발급)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        candidateId: CAND_ID,
        fileName: 'photo.jpg',
        mimeType: 'image/png',
      },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');

    // SEC-01 — candidate 가 호출자 workspace 스코프 단언.
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);
  });
});
