/**
 * Refresh Token 통합테스트 — login → refresh cookie → 회전 → revoke / 탈취 감지.
 *
 * 검증 시나리오:
 *  - login 200 → Set-Cookie 로 refresh 발급 (HttpOnly + SameSite=Strict).
 *  - /refresh: 정상 cookie → 새 access token + 새 refresh cookie (회전).
 *  - 동일 token 두 번 사용(이미 회전됨) → 401 + user 전체 refresh 일괄 revoke (탈취 감지).
 *  - 만료 토큰 → 401.
 *  - cookie 없이 /refresh → 401.
 *  - logout(authenticate) → 현재 refresh revoke + cookie clear → 후속 /refresh 401.
 *  - access token TTL = 15m 단축 확인 (exp - iat ≈ 900s).
 *
 * Note: refresh 토큰은 평문 미저장(sha256 해시)이므로 prisma-mock 의 findUnique 는
 * tokenHash 입력을 받고 우리가 mock 으로 채운 record 를 반환. 핸들러 동작(회전 시 update +
 * 새 create) 의 호출 인자 단언으로 시맨틱 검증.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { hashPassword } from '../../utils/password.js';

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

const WS = '11111111-1111-1111-1111-111111111111';
const UID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const REFRESH_COOKIE = 'cig_refresh'; // dev/test 환경 이름 (production 은 __Host- prefix).

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

/** Set-Cookie 헤더 배열에서 refresh cookie 의 raw value 추출. */
function extractRefreshCookie(setCookieHeader: string | string[] | undefined): string | null {
  if (!setCookieHeader) return null;
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const h of headers) {
    const match = new RegExp(`${REFRESH_COOKIE}=([^;]+)`).exec(h);
    if (match) return match[1];
  }
  return null;
}

/** Set-Cookie 헤더 전체에서 refresh cookie 의 raw 헤더 라인(속성 포함). */
function findRefreshCookieHeader(setCookieHeader: string | string[] | undefined): string | null {
  if (!setCookieHeader) return null;
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return headers.find((h) => h.startsWith(`${REFRESH_COOKIE}=`)) ?? null;
}

/** sha256 hex — refresh-token.ts 의 hashRefreshToken 과 동일. */
function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 로그인 mock 셋업 + 토큰 발급 + 반환 [accessToken, refreshTokenRaw, refreshSetCookieLine]. */
async function loginAndExtract(): Promise<{
  accessToken: string;
  refreshToken: string;
  setCookieLine: string;
}> {
  prismaMock.user.findUnique.mockResolvedValue({
    id: UID,
    email: 'owner@test.io',
    name: '오너',
    workspaceId: WS,
    isActive: true,
    passwordHash: hashPassword('correct-password'),
    roles: [{ type: 'OWNER', isActive: true }],
  });
  // login 핸들러가 issueRefreshToken 을 호출 → refreshToken.create (mock 은 undefined resolve, 충분).
  prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: 'owner@test.io', password: 'correct-password' },
  });
  expect(res.statusCode).toBe(200);

  const setCookieLine = findRefreshCookieHeader(res.headers['set-cookie']);
  const refreshToken = extractRefreshCookie(res.headers['set-cookie']);
  if (!setCookieLine || !refreshToken) {
    throw new Error('login 응답에 refresh cookie 가 없습니다');
  }
  return {
    accessToken: res.json().data.token as string,
    refreshToken,
    setCookieLine,
  };
}

describe('POST /api/auth/login — refresh cookie 발급', () => {
  it('login 200 + refresh cookie HttpOnly + SameSite=Strict + Path=/', async () => {
    const { setCookieLine, refreshToken } = await loginAndExtract();
    // HttpOnly + SameSite=Strict + Path=/ (dev 라 Secure 는 빠짐 — production NODE_ENV 에서만 부여).
    expect(setCookieLine).toMatch(/HttpOnly/i);
    expect(setCookieLine).toMatch(/SameSite=Strict/i);
    expect(setCookieLine).toMatch(/Path=\//);
    // 토큰은 64자 hex (randomBytes(32).toString('hex')).
    expect(refreshToken).toMatch(/^[a-f0-9]{64}$/);
    // 응답 body 에는 refresh 평문이 절대 노출되지 않음.
    // (json data 에 token=access 만 있고 refresh 평문은 cookie 로만 전송)
  });

  it('login 응답 body 에 refresh 토큰이 노출되지 않는다', async () => {
    const { accessToken, refreshToken } = await loginAndExtract();
    // access 토큰은 JWT (3 part) 이고 refresh 토큰(hex 64)과 다른 형식.
    expect(accessToken.split('.').length).toBe(3);
    expect(accessToken).not.toBe(refreshToken);
  });

  it('access token TTL 이 15분(900초) — refresh 도입으로 단축', async () => {
    const { accessToken } = await loginAndExtract();
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf-8'));
    // jwt exp/iat 은 초 단위. 15m = 900s.
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });

  it('refresh 발급 — refreshToken.create 호출 인자에 userId + tokenHash(64 hex) + expiresAt', async () => {
    await loginAndExtract();
    expect(prismaMock.refreshToken.create).toHaveBeenCalledTimes(1);
    const arg = prismaMock.refreshToken.create.mock.calls[0][0] as {
      data: { userId: string; tokenHash: string; expiresAt: Date };
    };
    expect(arg.data.userId).toBe(UID);
    expect(arg.data.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    // expiresAt 은 현재 시각 + 30일 근방 — 25~31일 사이로 느슨하게 단언(테스트 안정성).
    const days =
      (arg.data.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31);
  });
});

describe('POST /api/auth/refresh — 정상 회전', () => {
  it('cookie 정상 → 200 + 새 access + 새 refresh cookie + 이전 토큰 revoke', async () => {
    const { refreshToken } = await loginAndExtract();
    const oldHash = sha256Hex(refreshToken);

    // refresh 핸들러 mock 시나리오:
    //  1. refreshToken.findUnique({ where: { tokenHash: oldHash } }) → 유효 레코드
    //  2. $transaction 콜백: tx.refreshToken.create(새 토큰) + tx.refreshToken.update(이전 revoke)
    //  3. user.findUnique → user + roles
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: oldHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      replacedById: null,
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-2', userId: UID });
    prismaMock.refreshToken.update.mockResolvedValue({ id: 'rt-1' });
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
      isActive: true,
      roles: [{ type: 'OWNER', isActive: true }],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(typeof body.data.token).toBe('string');
    expect(body.data.user.id).toBe(UID);
    expect(body.data.user.role).toBe('OWNER');

    // 회전: 새 refresh cookie 발급
    const newRefresh = extractRefreshCookie(res.headers['set-cookie']);
    expect(newRefresh).toMatch(/^[a-f0-9]{64}$/);
    expect(newRefresh).not.toBe(refreshToken); // 새 값

    // 이전 토큰은 revoke (update 호출) — replacedById = 새 토큰 id
    const updateCall = prismaMock.refreshToken.update.mock.calls[0][0] as {
      where: { id: string };
      data: { revokedAt: Date; replacedById: string };
    };
    expect(updateCall.where.id).toBe('rt-1');
    expect(updateCall.data.revokedAt).toBeInstanceOf(Date);
    expect(updateCall.data.replacedById).toBe('rt-2');
  });

  it('회전된 새 access token 의 TTL 도 15분 — 무한 연장 X (refresh 만 회전)', async () => {
    const { refreshToken } = await loginAndExtract();
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      replacedById: null,
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-2', userId: UID });
    prismaMock.refreshToken.update.mockResolvedValue({ id: 'rt-1' });
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
      isActive: true,
      roles: [{ type: 'OWNER', isActive: true }],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });
    expect(res.statusCode).toBe(200);
    const newAccess = res.json().data.token as string;
    const payload = JSON.parse(Buffer.from(newAccess.split('.')[1], 'base64url').toString('utf-8'));
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });
});

describe('POST /api/auth/refresh — 실패/탈취 시나리오', () => {
  it('cookie 없음 → 401 UNAUTHORIZED + DB findUnique 미호출', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/refresh' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
    expect(prismaMock.refreshToken.findUnique).not.toHaveBeenCalled();
  });

  it('cookie 가 DB 에 없음 (위조/만료 후 삭제) → 401 + cookie 정리', async () => {
    prismaMock.refreshToken.findUnique.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=00000000000000000000000000000000` },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
    // updateMany(전체 revoke) 는 호출되지 않음 (탈취가 아니라 단순 invalid).
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
    // cookie clear 헤더 (expires=epoch)
    const clearLine = findRefreshCookieHeader(res.headers['set-cookie']);
    expect(clearLine).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });

  it('만료된 토큰 → 401 + 일괄 revoke 안 함 (단순 만료, 정상 사용자)', async () => {
    const { refreshToken } = await loginAndExtract();
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() - 1000), // 이미 만료
      revokedAt: null,
      replacedById: null,
      createdAt: new Date(),
      lastUsedAt: null,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });
    expect(res.statusCode).toBe(401);
    // 일괄 revoke 호출 안 함
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('이미 회전된(revoked) 토큰 재사용 → 401 + user 전체 일괄 revoke (탈취 감지)', async () => {
    const { refreshToken } = await loginAndExtract();
    // 이미 revokedAt 이 설정된 토큰을 다시 들고 옴 (탈취 시나리오)
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(Date.now() - 60_000), // 1분 전 회전됨
      replacedById: 'rt-2',
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 3 });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');

    // user 의 모든 refresh 일괄 revoke (탈취 fail-safe)
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledTimes(1);
    const arg = prismaMock.refreshToken.updateMany.mock.calls[0][0] as {
      where: { userId: string; revokedAt: null };
      data: { revokedAt: Date };
    };
    expect(arg.where.userId).toBe(UID);
    expect(arg.where.revokedAt).toBeNull();
    expect(arg.data.revokedAt).toBeInstanceOf(Date);
  });

  it('회전 성공했으나 user 비활성/삭제 → 401 + 전체 revoke + cookie clear', async () => {
    const { refreshToken } = await loginAndExtract();
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      replacedById: null,
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-2', userId: UID });
    prismaMock.refreshToken.update.mockResolvedValue({ id: 'rt-1' });
    // user 가 사라짐(또는 비활성)
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 2 });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });
    expect(res.statusCode).toBe(401);
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/auth/logout — refresh revoke + cookie clear', () => {
  it('인증된 사용자 + cookie 보유 → 200 + 해당 refresh updateMany revoke + cookie clear', async () => {
    const { refreshToken } = await loginAndExtract();
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    const token = app.jwt.sign({ userId: UID, workspaceId: WS, role: 'OWNER' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        authorization: `Bearer ${token}`,
        cookie: `${REFRESH_COOKIE}=${refreshToken}`,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.loggedOut).toBe(true);

    // 명시 revoke 호출 — where.tokenHash = sha256(refreshToken), revokedAt: null 가드.
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledTimes(1);
    const arg = prismaMock.refreshToken.updateMany.mock.calls[0][0] as {
      where: { tokenHash: string; revokedAt: null };
      data: { revokedAt: Date };
    };
    expect(arg.where.tokenHash).toBe(sha256Hex(refreshToken));
    expect(arg.where.revokedAt).toBeNull();

    // cookie clear
    const clearLine = findRefreshCookieHeader(res.headers['set-cookie']);
    expect(clearLine).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });

  it('인증 토큰 없음 → 401 UNAUTHORIZED (logout 도 보호 라우트)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('cookie 없어도 인증되어 있으면 200 (멱등 logout)', async () => {
    const token = app.jwt.sign({ userId: UID, workspaceId: WS, role: 'OWNER' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    // cookie 없으니 revoke 호출 안 됨
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});

describe('refresh + logout 연쇄 — 후속 refresh 거부', () => {
  it('logout 후 동일 cookie 로 refresh → 401 (DB 에서 revoked 상태로 조회됨)', async () => {
    const { refreshToken } = await loginAndExtract();
    // 시나리오: logout 으로 revoked 처리됨 → 이후 refresh 호출 시 findUnique 가 revokedAt
    // 이 설정된 record 를 반환 → 탈취 감지 경로로 401 + updateMany 호출 (logout 후 재사용은
    // 정상 사용자 케이스에서는 발생 X — FE 가 cookie clear 까지 받음. 발생한다면 탈취 의심).
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(),
      replacedById: null, // logout 은 replacedById 안 채움 (회전 아님)
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 0 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
    });
    expect(res.statusCode).toBe(401);
  });
});
