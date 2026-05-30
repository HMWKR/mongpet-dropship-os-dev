/**
 * 전역 에러 핸들러 통합테스트 (SEC-03) — fastify.inject + prisma mock.
 *
 * 핸들러가 Prisma P2025/P2002/P2003 를 throw 하면 각각 404/409/400 으로 매핑되고,
 * 응답 body 에 스택/파일경로/소스라인/DB 제약명(meta) 같은 내부 정보가 노출되지 않는지 단언.
 * 일반 Error → 500 generic. (라우트가 직접 send(fail) 하는 명시 에러와 충돌 없음.)
 *
 * throw 경로를 만들기 위해 기존 라우트의 prisma 호출(findMany/count)을 Prisma 에러로 reject 시킴.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp, claimsA, authHeader } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

// Prisma known 에러 생성 헬퍼 — 내부 정보(meta)를 일부러 채워 비노출을 검증.
function knownError(code: string, meta: Record<string, unknown>): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(
    `Prisma 내부 메시지(${code}) — 절대 노출 금지 /abs/path/to/file.ts:42`,
    { code, clientVersion: '5.22.0', meta },
  );
}

const SENSITIVE_FRAGMENTS = ['/abs/path', '.ts:', 'at ', 'clientVersion', 'PrismaClient'];

describe('SEC-03 — Prisma 에러 매핑 + 내부정보 비노출', () => {
  it('P2025 (레코드 없음) → 404 NOT_FOUND, 내부정보 비노출', async () => {
    prismaMock.sourcingRun.findMany.mockRejectedValue(
      knownError('P2025', { cause: 'Record to update not found.' }),
    );
    prismaMock.sourcingRun.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
    const raw = res.payload;
    for (const frag of SENSITIVE_FRAGMENTS) expect(raw).not.toContain(frag);
    expect(raw).not.toContain('절대 노출 금지');
    expect(body.error).not.toHaveProperty('stack');
    expect(body.error).not.toHaveProperty('meta');
  });

  it('P2002 (unique 위반) → 409 CONFLICT, 제약명(target) 비노출', async () => {
    prismaMock.creativeBrief.findMany.mockRejectedValue(
      knownError('P2002', { target: ['workspace_id', 'email_unique_idx'] }),
    );
    prismaMock.creativeBrief.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CONFLICT');
    // DB 제약명/컬럼명 비노출.
    expect(res.payload).not.toContain('email_unique_idx');
    expect(res.payload).not.toContain('workspace_id');
  });

  it('P2003 (FK 위반) → 400 VALIDATION_ERROR, 내부정보 비노출', async () => {
    prismaMock.sourcingCandidate.findMany.mockRejectedValue(
      knownError('P2003', { field_name: 'run_id_fkey (index)' }),
    );
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/candidates',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(res.payload).not.toContain('run_id_fkey');
  });

  it('알 수 없는 Prisma 코드 (P9999) → 500 INTERNAL generic', async () => {
    prismaMock.sourcingRun.findMany.mockRejectedValue(knownError('P9999', {}));
    prismaMock.sourcingRun.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    expect(res.payload).not.toContain('P9999');
  });

  it('일반 Error throw → 500 INTERNAL generic, 메시지 비노출', async () => {
    prismaMock.sourcingRun.findMany.mockRejectedValue(
      new Error('갑작스런 내부 폭발 /secret/path.ts:1 password=abc123'),
    );
    prismaMock.sourcingRun.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.error.code).toBe('INTERNAL');
    expect(body.error.message).toBe('서버 오류가 발생했습니다');
    // 원본 메시지/경로/비밀 비노출.
    expect(res.payload).not.toContain('password=abc123');
    expect(res.payload).not.toContain('/secret/path');
    expect(res.payload).not.toContain('갑작스런 내부 폭발');
  });

  it('PrismaClientValidationError → 400 VALIDATION_ERROR, 모델/필드 구조 비노출', async () => {
    prismaMock.creativeBrief.findMany.mockRejectedValue(
      new Prisma.PrismaClientValidationError(
        'Invalid `prisma.creativeBrief.findMany()` invocation: Unknown field `secretInternalColumn`',
        { clientVersion: '5.22.0' },
      ),
    );
    prismaMock.creativeBrief.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/briefs',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(res.payload).not.toContain('secretInternalColumn');
  });
});
