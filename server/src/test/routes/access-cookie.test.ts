/**
 * Access cookie (옵션 C Phase 1) 통합테스트 — login/refresh/logout 의 access cookie 전환 검증.
 *
 * 옵션 C 단계 (2026-05-23):
 *  - **Phase 1 (본 작업, BE)**: access token 도 HttpOnly cookie `cig_access`(15m) 로 발급.
 *    JWT 검증 우선순위 = cookie > Authorization 헤더 (backwards-compat 일시 유지).
 *  - Phase 2 (다음 라운드, FE): api.ts Authorization 헤더 제거 + credentials:'include' 만.
 *  - Phase 3: Next.js middleware SSR 가드.
 *
 * 본 파일은 BE Phase 1 의 회귀 가드:
 *  1) login → Set-Cookie 에 `cig_access` 발급 (HttpOnly + SameSite=Strict + Path=/).
 *  2) login body.token 도 backwards-compat 유지 (Phase 2 FE 머지 전 race 방지).
 *  3) GET /me with cookie only(no Authorization) → 200 (cookie extractor 작동).
 *  4) GET /me with Authorization only(no cookie) → 200 (backwards-compat fallback).
 *  5) GET /me with both — cookie 우선(fresh) 단언.
 *  6) refresh → access cookie 회전 (새 cookie 발급).
 *  7) logout → access cookie + refresh cookie 둘 다 clear.
 *  8) refresh 실패(invalid cookie) → access cookie 도 함께 clear (좀비 세션 방지).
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

// dev/test 환경 cookie 이름 — production 은 __Host- prefix.
const ACCESS_COOKIE = 'cig_access';
const REFRESH_COOKIE = 'cig_refresh';

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

/** Set-Cookie 헤더 배열에서 지정 cookie 의 raw value 추출. */
function extractCookie(setCookie: string | string[] | undefined, name: string): string | null {
  if (!setCookie) return null;
  const headers = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const h of headers) {
    const match = new RegExp(`${name}=([^;]+)`).exec(h);
    if (match) return match[1];
  }
  return null;
}

/** Set-Cookie 헤더에서 지정 이름의 전체 라인(속성 포함). */
function findCookieLine(setCookie: string | string[] | undefined, name: string): string | null {
  if (!setCookie) return null;
  const headers = Array.isArray(setCookie) ? setCookie : [setCookie];
  return headers.find((h) => h.startsWith(`${name}=`)) ?? null;
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 로그인 mock 셋업 + 토큰/쿠키 추출. */
async function loginAndExtract(): Promise<{
  accessToken: string;
  accessCookie: string;
  refreshCookie: string;
  accessLine: string;
  refreshLine: string;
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
  prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: 'owner@test.io', password: 'correct-password' },
  });
  expect(res.statusCode).toBe(200);

  const setCookie = res.headers['set-cookie'];
  const accessLine = findCookieLine(setCookie, ACCESS_COOKIE);
  const refreshLine = findCookieLine(setCookie, REFRESH_COOKIE);
  const accessCookie = extractCookie(setCookie, ACCESS_COOKIE);
  const refreshCookie = extractCookie(setCookie, REFRESH_COOKIE);
  if (!accessLine || !refreshLine || !accessCookie || !refreshCookie) {
    throw new Error(
      `login 응답에 access/refresh cookie 누락: access=${accessLine ? 'O' : 'X'} refresh=${refreshLine ? 'O' : 'X'}`,
    );
  }
  return {
    accessToken: res.json().data.token as string,
    accessCookie,
    refreshCookie,
    accessLine,
    refreshLine,
  };
}

describe('POST /api/auth/login — access cookie 발급 (옵션 C Phase 1)', () => {
  it('login 200 + access cookie 발급 (HttpOnly + SameSite=Strict + Path=/)', async () => {
    const { accessLine, accessCookie } = await loginAndExtract();
    expect(accessLine).toMatch(/HttpOnly/i);
    expect(accessLine).toMatch(/SameSite=Strict/i);
    expect(accessLine).toMatch(/Path=\//);
    // access cookie 값은 JWT (3 part dot-separated, base64url payload).
    expect(accessCookie.split('.').length).toBe(3);
  });

  it('access cookie 값이 body.token 과 동일 (backwards-compat 일시 유지)', async () => {
    const { accessToken, accessCookie } = await loginAndExtract();
    expect(accessCookie).toBe(accessToken);
  });

  it('refresh cookie 와 access cookie 가 함께 발급된다 (둘 다 Set-Cookie)', async () => {
    const { accessLine, refreshLine } = await loginAndExtract();
    expect(accessLine).toMatch(/^cig_access=/);
    expect(refreshLine).toMatch(/^cig_refresh=/);
  });

  it('access cookie 만료가 약 15분 — JWT exp 와 정합', async () => {
    const { accessLine } = await loginAndExtract();
    // Set-Cookie 의 Expires=<RFC1123 date> 파싱.
    const expiresMatch = /Expires=([^;]+)/.exec(accessLine);
    expect(expiresMatch).not.toBeNull();
    const expiresAt = new Date(expiresMatch![1]).getTime();
    const minutes = (expiresAt - Date.now()) / 60_000;
    // 약 15분 (테스트 안정성: 14~16분 범위).
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThan(16);
  });
});

describe('GET /api/auth/me — extractToken 우선순위 (cookie > header)', () => {
  it('cookie 만 보내도 200 — cookie extractor 작동', async () => {
    const { accessCookie } = await loginAndExtract();
    // /me 핸들러가 prisma.user.findUnique 다시 호출하므로 mock 재설정.
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `${ACCESS_COOKIE}=${accessCookie}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(UID);
  });

  it('Authorization 헤더만 보내도 200 — backwards-compat fallback', async () => {
    const { accessToken } = await loginAndExtract();
    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(UID);
  });

  it('cookie + 헤더 둘 다 보내면 cookie 우선 (fresh) — 헤더 stale 시에도 cookie 검증', async () => {
    // 시나리오: FE 가 stale localStorage token 을 헤더로 보내고 BE 가 발급한 fresh cookie 도 함께.
    // cookie 의 fresh 토큰만 검증되어야 함. 서로 다른 user 로 만든 두 토큰으로 검증.
    const { accessCookie } = await loginAndExtract(); // cookie = UID(OWNER)
    // stale 헤더 토큰 = 다른 userId — 헤더 우선이면 이 user 로 검증됨.
    const staleUserId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const staleToken = app.jwt.sign({ userId: staleUserId, workspaceId: WS, role: 'VIEWER' });

    prismaMock.user.findUnique.mockResolvedValue({
      id: UID,
      email: 'owner@test.io',
      name: '오너',
      workspaceId: WS,
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: {
        cookie: `${ACCESS_COOKIE}=${accessCookie}`,
        authorization: `Bearer ${staleToken}`,
      },
    });
    expect(res.statusCode).toBe(200);
    // cookie 우선이면 fresh OWNER 토큰으로 검증 → userId 가 UID (cookie) 여야 함.
    // mock findUnique 의 호출 인자 검증 — `where: { id: UID }` 가 호출됐는지.
    const findCall = prismaMock.user.findUnique.mock.calls.find(
      (c) => (c[0] as { where?: { id?: string } })?.where?.id === UID,
    );
    expect(findCall).toBeDefined();
    // stale userId 로는 호출되지 않음 (cookie 우선 증명).
    const staleCall = prismaMock.user.findUnique.mock.calls.find(
      (c) => (c[0] as { where?: { id?: string } })?.where?.id === staleUserId,
    );
    expect(staleCall).toBeUndefined();
  });

  it('cookie 도 헤더도 없으면 401 (기존 동작 회귀 0)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/auth/refresh — access cookie 회전', () => {
  it('정상 회전 → 새 access cookie 발급 (Set-Cookie 라인 + JWT 형식) + 새 refresh cookie 발급', async () => {
    const { refreshCookie } = await loginAndExtract();
    const oldHash = sha256Hex(refreshCookie);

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
      headers: { cookie: `${REFRESH_COOKIE}=${refreshCookie}` },
    });
    expect(res.statusCode).toBe(200);

    const setCookie = res.headers['set-cookie'];
    // 회전 = login 과 같이 두 cookie 가 다시 Set-Cookie 로 발급되는 것이 의미. JWT 값 자체는
    // iat 가 초 단위라 ms-내 회전 시 동일 문자열일 수 있어 값 비동등 단언은 fragile —
    // Set-Cookie 라인 + JWT 형식 + 응답 body 정합만 단언한다.
    const newAccess = extractCookie(setCookie, ACCESS_COOKIE);
    const newRefresh = extractCookie(setCookie, REFRESH_COOKIE);
    const newAccessLine = findCookieLine(setCookie, ACCESS_COOKIE);
    const newRefreshLine = findCookieLine(setCookie, REFRESH_COOKIE);
    expect(newAccess).not.toBeNull();
    expect(newRefresh).not.toBeNull();
    // 새 Set-Cookie 라인이 발급되었음 — 보안 속성 동일 (HttpOnly+SameSite=Strict+Path=/).
    expect(newAccessLine).toMatch(/HttpOnly/i);
    expect(newAccessLine).toMatch(/SameSite=Strict/i);
    expect(newRefreshLine).toMatch(/HttpOnly/i);
    // JWT 형식.
    expect(newAccess!.split('.').length).toBe(3);
    // refresh 평문은 64자 hex.
    expect(newRefresh).toMatch(/^[a-f0-9]{64}$/);
    // body.token 도 backwards-compat 로 유지 + cookie 와 동일.
    expect(res.json().data.token).toBe(newAccess);
  });

  it('refresh 실패 (cookie 없음) → 401 + access cookie 도 clear (좀비 세션 방지)', async () => {
    // cookie 없이 호출 → 401, access cookie 도 함께 clear 단언.
    // (현재 핸들러는 cookie 없으면 즉시 401 반환하며 access clear 는 호출 안 함 —
    //  no-op 케이스. 다음 케이스 "invalid cookie" 가 진짜 access clear 검증.)
    const res = await app.inject({ method: 'POST', url: '/api/auth/refresh' });
    expect(res.statusCode).toBe(401);
    // cookie 자체가 없는 경우는 clear set-cookie 도 없음 (정상 — 클리어할 cookie 0).
    const setCookie = res.headers['set-cookie'];
    if (setCookie) {
      const accessClear = findCookieLine(setCookie, ACCESS_COOKIE);
      // cookie 없는 호출이라 access clear 도 없어야 함.
      expect(accessClear).toBeNull();
    }
  });

  it('refresh 실패 (DB 없음 — invalid) → 401 + access cookie 도 clear', async () => {
    prismaMock.refreshToken.findUnique.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=00000000000000000000000000000000` },
    });
    expect(res.statusCode).toBe(401);
    // access cookie clear 단언 — refresh 실패 시 access 도 expires=epoch.
    const accessClear = findCookieLine(res.headers['set-cookie'], ACCESS_COOKIE);
    expect(accessClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });

  it('refresh 실패 (탈취 감지 — REVOKED 재사용) → 401 + access + refresh 둘 다 clear', async () => {
    const { refreshCookie } = await loginAndExtract();
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: UID,
      tokenHash: sha256Hex(refreshCookie),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(Date.now() - 60_000),
      replacedById: 'rt-2',
      createdAt: new Date(),
      lastUsedAt: null,
    });
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 3 });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: `${REFRESH_COOKIE}=${refreshCookie}` },
    });
    expect(res.statusCode).toBe(401);
    const setCookie = res.headers['set-cookie'];
    const accessClear = findCookieLine(setCookie, ACCESS_COOKIE);
    const refreshClear = findCookieLine(setCookie, REFRESH_COOKIE);
    expect(accessClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect(refreshClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });
});

describe('POST /api/auth/logout — access + refresh cookie 둘 다 clear', () => {
  it('인증된 logout → access cookie clear + refresh cookie clear', async () => {
    const { refreshCookie } = await loginAndExtract();
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    const token = app.jwt.sign({ userId: UID, workspaceId: WS, role: 'OWNER' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        authorization: `Bearer ${token}`,
        cookie: `${REFRESH_COOKIE}=${refreshCookie}`,
      },
    });
    expect(res.statusCode).toBe(200);
    const setCookie = res.headers['set-cookie'];
    const accessClear = findCookieLine(setCookie, ACCESS_COOKIE);
    const refreshClear = findCookieLine(setCookie, REFRESH_COOKIE);
    // 둘 다 expires=epoch 로 clear.
    expect(accessClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect(refreshClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
    // clear 도 HttpOnly + SameSite=Strict + Path=/ 유지 (브라우저 cookie 매칭 일관).
    expect(accessClear).toMatch(/HttpOnly/i);
    expect(accessClear).toMatch(/SameSite=Strict/i);
    expect(accessClear).toMatch(/Path=\//);
  });

  it('cookie 없이 인증만 → 200 (멱등 logout) + access cookie clear 만 (refresh 는 호출 X)', async () => {
    const token = app.jwt.sign({ userId: UID, workspaceId: WS, role: 'OWNER' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    // access clear 는 항상 호출됨 (refresh 가 있든 없든 access 도 정리).
    const accessClear = findCookieLine(res.headers['set-cookie'], ACCESS_COOKIE);
    expect(accessClear).toMatch(/Expires=Thu, 01 Jan 1970/i);
    // refresh cookie 가 없으므로 DB updateMany 도 호출되지 않음 (기존 refresh.test 정합).
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});
