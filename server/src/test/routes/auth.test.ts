/**
 * Auth 라우트 통합테스트 (fastify.inject + prisma mock).
 *
 * 검증: login(200 / 401 INVALID_CREDENTIALS / 계정열거 비노출) · register(부트스트랩 201 /
 *       중복 409 / 비번 8자 미만 400 / 무인증 비부트스트랩 401) · me(401 무토큰).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { hashPassword } from '../../utils/password.js';

// prisma 싱글톤을 mock 으로 치환. vi.mock factory 는 파일 최상단으로 호이스팅되므로,
// mock 인스턴스도 vi.hoisted(async) 로 함께 끌어올려 factory 와 테스트 본문이 동일 객체를 공유.
// (동적 import 는 vitest transform 이 .ts/@shared alias 를 해석 — require 와 달리 정상 동작.)
const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp } from '../helpers/build-app.js';

let app: FastifyInstance;

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const WS = '11111111-1111-1111-1111-111111111111';
const UID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('POST /api/auth/login', () => {
  it('정상 자격증명 → 200 + token + user(role)', async () => {
    const hash = hashPassword('correct-password');
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
      isActive: true,
      passwordHash: hash,
      roles: [{ type: 'OWNER', isActive: true }],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@test.io', password: 'correct-password' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(typeof body.data.token).toBe('string');
    expect(body.data.user.role).toBe('OWNER');
    expect(body.data.user.workspaceId).toBe(WS);
    // 비밀번호 해시는 응답에 절대 포함 금지.
    expect(JSON.stringify(body)).not.toContain('scrypt$');
  });

  it('틀린 비밀번호 → 401 INVALID_CREDENTIALS', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
      isActive: true,
      passwordHash: hashPassword('correct-password'),
      roles: [{ type: 'OWNER', isActive: true }],
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@test.io', password: 'WRONG' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('계정 열거 비노출 — 없는 이메일도 동일 401 INVALID_CREDENTIALS', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ghost@test.io', password: 'whatever' },
    });
    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error.code).toBe('INVALID_CREDENTIALS');
    // 메시지가 "존재하지 않는 계정" 류로 존재 여부를 노출하지 않아야 함.
    expect(body.error.message).not.toMatch(/존재|없는|가입/);
  });

  it('비활성 계정 → 동일 401 (활성 여부 비노출)', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
      isActive: false,
      passwordHash: hashPassword('correct-password'),
      roles: [{ type: 'OWNER', isActive: true }],
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@test.io', password: 'correct-password' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('형식 오류(이메일 아님) → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'not-an-email', password: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/register', () => {
  it('부트스트랩(User 0명) → 무인증 201 OWNER 생성', async () => {
    prismaMock.user.count.mockResolvedValue(0);
    prismaMock.user.findUnique.mockResolvedValue(null); // 중복 없음
    // 부트스트랩은 $transaction 콜백형 — tx.workspace.create / tx.user.create.
    prismaMock.workspace.create.mockResolvedValue({ id: WS, slug: 'ws-x' });
    prismaMock.user.create.mockResolvedValue({
      id: UID,
      email: 'first@test.io',
      name: '첫오너',
      workspaceId: WS,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'first@test.io', password: 'longenough8', name: '첫오너' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.data.role).toBe('OWNER');
    expect(body.data.workspaceId).toBe(WS);
  });

  it('중복 이메일 → 409 EMAIL_EXISTS', async () => {
    prismaMock.user.count.mockResolvedValue(0); // 부트스트랩 경로(무인증) — 중복만 검사
    prismaMock.user.findUnique.mockResolvedValue({ id: UID, email: 'dup@test.io' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'dup@test.io', password: 'longenough8', name: '중복' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_EXISTS');
  });

  it('비밀번호 8자 미만 → 400 VALIDATION_ERROR', async () => {
    prismaMock.user.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'short@test.io', password: 'short', name: '짧은비번' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('비부트스트랩(User 1명+) + 무토큰 → 401 (부트스트랩만 무인증 허용)', async () => {
    prismaMock.user.count.mockResolvedValue(3); // 이미 사용자 존재
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'new@test.io', password: 'longenough8', name: '신규' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});

describe('GET /api/auth/me', () => {
  it('무토큰 → 401 UNAUTHORIZED', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('유효 토큰 → 200 + 사용자 정보', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
    });
    const token = app.jwt.sign({ userId: UID, workspaceId: WS, role: 'OWNER' });
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(UID);
    expect(res.json().data.role).toBe('OWNER');
  });
});
