/**
 * 인증 cookie SSoT — access / refresh cookie 이름·옵션 단일 정의.
 *
 * 옵션 C Phase 1 (2026-05-23, BE access token cookie 전환):
 *  - 기존 refresh cookie 만 HttpOnly cookie 였고, access token 은 응답 body 의 `data.token` 으로
 *    내려가 FE 가 localStorage 에 보관(`cig_token` key) → XSS 시 토큰 탈취 노출면.
 *  - 본 모듈 도입 후: access token 도 HttpOnly Secure SameSite=Strict cookie `cig_access` 로 전송.
 *    body.token 은 backwards-compat 일시 유지(Phase 2 FE 전환 race 회피 — FE 가 헤더 제거 PR 머지
 *    전에 BE 가 body.token 을 끊으면 무인증 노출).
 *  - 검증 우선순위(extractToken): cookie > Authorization header. cookie 가 fresh(매 login/refresh
 *    회전 시 갱신), 헤더는 stale 가능(localStorage 동기화 안 됨) — fresh 우선이 정합.
 *
 * cookie 이름 정책:
 *  - dev/test (NODE_ENV !== 'production'): `cig_access` / `cig_refresh`.
 *  - production: `__Host-cig_access` / `__Host-cig_refresh` — prefix 가 path=/, secure, no domain
 *    을 강제하여 sub-domain 변조 차단(RFC 6265bis §4.1.3.2). 단 `__Host-` 는 secure 필수라
 *    dev http 에서는 쓰지 못함.
 *
 * 본 모듈을 SSoT 로 두면 ① `index.ts` 의 jwt cookie 옵션 ② `routes/auth.ts` 의 setCookie/clearCookie
 * ③ 신규 라우트의 cookie 추가 시 동일 이름/옵션 정합 — 두 곳에 분산된 정의가 drift 하지 않는다.
 */
import type { FastifyReply } from 'fastify';

// Access cookie 이름 — dev / production (refresh 와 동형 prefix 정책).
const ACCESS_COOKIE_NAME_PROD = '__Host-cig_access';
const ACCESS_COOKIE_NAME_DEV = 'cig_access';

// Refresh cookie 이름 — 기존 auth.ts 내부 상수에서 본 모듈로 승격(SSoT 통합).
const REFRESH_COOKIE_NAME_PROD = '__Host-cig_refresh';
const REFRESH_COOKIE_NAME_DEV = 'cig_refresh';

/** 환경별 access cookie 이름 — production 은 `__Host-` prefix. */
export function accessCookieName(): string {
  return process.env.NODE_ENV === 'production' ? ACCESS_COOKIE_NAME_PROD : ACCESS_COOKIE_NAME_DEV;
}

/** 환경별 refresh cookie 이름 — production 은 `__Host-` prefix. */
export function refreshCookieName(): string {
  return process.env.NODE_ENV === 'production' ? REFRESH_COOKIE_NAME_PROD : REFRESH_COOKIE_NAME_DEV;
}

/**
 * Cookie 보안 옵션 — HttpOnly + Secure(prod) + SameSite=Strict + path=/.
 *
 *  - HttpOnly: document.cookie 로 읽기 불가 → XSS 탈취 차단.
 *  - Secure(production only): HTTPS 에서만 전송 → 평문 HTTP 도청 차단. dev http 는 false 가 강제.
 *  - SameSite=Strict: cross-site 요청에 cookie 미동봉 → CSRF 차단(CIG OS 콘솔은 same-site 호출만).
 *  - path=/: 전 경로 적용(`__Host-` 강제 요건). 향후 sub-path cookie 분리 의제 없음.
 */
function authCookieOptions(expiresAt: Date): {
  httpOnly: true;
  secure: boolean;
  sameSite: 'strict';
  path: '/';
  expires: Date;
} {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    expires: expiresAt,
  };
}

/** Access cookie 옵션 (만료 = 호출자 결정 — 일반적으로 access token TTL 과 동일). */
export function accessCookieOptions(expiresAt: Date): ReturnType<typeof authCookieOptions> {
  return authCookieOptions(expiresAt);
}

/** Refresh cookie 옵션 (만료 = 호출자 결정 — 일반적으로 refresh token TTL 과 동일). */
export function refreshCookieOptions(expiresAt: Date): ReturnType<typeof authCookieOptions> {
  return authCookieOptions(expiresAt);
}

/** Access cookie 즉시 만료 (logout / refresh 실패 시 클라이언트 정리). */
export function clearAccessCookie(reply: FastifyReply): void {
  reply.setCookie(accessCookieName(), '', {
    ...authCookieOptions(new Date(0)),
    expires: new Date(0),
  });
}

/** Refresh cookie 즉시 만료 (logout / 회전 실패 후 정리). */
export function clearRefreshCookie(reply: FastifyReply): void {
  reply.setCookie(refreshCookieName(), '', {
    ...authCookieOptions(new Date(0)),
    expires: new Date(0),
  });
}
