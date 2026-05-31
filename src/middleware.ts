/**
 * Next.js middleware — SSR 단계 인증 가드 (R25-1 옵션 C 강화, 2026-05-24, 이서현).
 *
 * 동작 (HBA 2026-05-31 — refreshable pass-through 추가):
 *  - matcher 에 매칭되는 모든 라우트(보호 + /login)를 가로챈다.
 *  - 인증 가능 = access cookie 존재 OR refresh cookie 존재 (access 15분 evict 후에도 refresh 로 치유).
 *  - 보호 라우트 + 인증 불가(둘 다 없음) → /login 으로 308 redirect.
 *  - 보호 라우트 + 인증 가능 → NextResponse.next() (access 부재면 클라 silent refresh 가 me 401 에서 치유).
 *  - /login + 인증 가능 → / 로 308 redirect (이미 인증 — 콘솔 0 정합).
 *  - /login + 인증 불가 → NextResponse.next() (로그인 폼 노출).
 *
 * 책임 분리:
 *  - middleware: cookie 존재만 검증 (1차 가드). 빠르고 edge 런타임 호환.
 *  - BE GET /api/auth/me: cookie 의 JWT 서명·만료 검증 (권위적 검증).
 *    middleware 가 통과시켰지만 cookie 가 만료/위조이면 me 401 → AuthGuard 가 /login 리다이렉트
 *    (silent refresh → 실패 시 hard navigation).
 *
 * R25-1 (2026-05-24, 이서현) — PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 측정 인프라 결함 해소:
 *  - 기존(Phase 3): `process.env.NODE_ENV === 'production' ? '__Host-cig_access' : 'cig_access'`
 *    단일 cookie 만 인식. Next.js edge 런타임에서 `process.env.NODE_ENV` 는 build-time 인라인 →
 *    prod build 산출물은 영구적으로 `__Host-cig_access` 한 가지만 읽음.
 *  - 결함: R18-1 / R24-4 측정 매트릭스에서 prod FE(3003, `__Host-` 기대) ↔ dev BE(4100, `cig_access`
 *    발급, no Secure) 조합 시 middleware 가 cookie 부재 판정 → /login redirect 무한 루프 → setup
 *    3/3 FAIL → lighthouse-r17 14 did-not-run.
 *  - R25-1 해결 (양쪽 prefix 인식, fallback 패턴):
 *    1. prod cookie (`__Host-cig_access`) 우선 시도
 *    2. dev cookie (`cig_access`) fallback 시도
 *    3. 둘 중 하나 존재 → hasCookie=true 판정
 *  - 보안 회귀 0 검증 (자기합리화 0):
 *    a) middleware 는 1차 가드 — cookie 존재만 검증. JWT 서명·만료 검증은 BE 가 권위적으로 수행.
 *    b) 운영 시 NODE_ENV 일치 강제 (R5/R6 가이드) → prod BE 는 항상 `__Host-cig_access` 만 발급
 *       → fallback 경로는 자동 unused. 보안 약화 0.
 *    c) RFC 6265bis 우려 (prod 환경에서 누군가 `cig_access` non-prefix cookie 를 sub-domain 에서
 *       변조 주입할 수 있는가): 가능하나 (i) BE `extractToken` 도 동일 fallback 정책 일치 필요
 *       (현 BE 는 `accessCookieName()` 단일 cookie 만 read — 즉 미서명 cookie 는 BE 가 거부)
 *       (ii) JWT 서명 검증으로 위조 cookie 차단 (iii) middleware 통과 후 모든 API 호출이 BE 인증
 *       을 한 번 더 거치므로 1차 가드 우회는 무의미.
 *    d) 측정 인프라 외 운영 영향 0 — prod BE 와 prod FE 가 양쪽 모두 `NODE_ENV=production` 이면
 *       fallback 코드는 dead path.
 *
 * 책임 분리 (보존):
 *  - middleware: cookie 존재만 검증 (1차 가드). 빠르고 edge 런타임 호환.
 *  - BE GET /api/auth/me: cookie 의 JWT 서명·만료 검증 (권위적 검증).
 *
 * 장기적 의제 (현 MVP 외):
 *  - staging HTTPS (Vercel preview) 도입 시 양쪽 prefix 인식 fallback 코드 삭제 검토 — 그때까지는
 *    측정 인프라 안정성 우선 유지.
 *  - middleware 에서 JWT 서명까지 검증하려면 `jose` 패키지 + JWT_SECRET 을 NEXT 런타임에 노출 필요.
 *    BE 와 secret 공유 = 보안 표면 ↑ (FE 빌드 산출물에 secret 누출 위험). MVP 는 cookie 존재 검증 +
 *    BE 권위적 검증으로 1차+2차 분리가 충분.
 *
 * matcher 패턴:
 *  - 포함: `/`, `/login`, `/sourcing`, ...
 *  - exempt: `/_next/*` (정적 자산), `/api/*` (BE 경유, FE 가 가드 안 함),
 *    `/favicon.ico`, `/icon.svg` (정적 메타), `.*\\..*` (public/ 의 정적 파일).
 *
 * 회귀 보존:
 *  - storageState (Playwright) 의 cookie 자동 보존 — Phase 2 의 cookie 인증이 storageState 에 들어감.
 *  - auth.spec 의 "미인증 보호 라우트 직접 접근 → /login" 단언은 middleware 가 redirect 응답을 주므로
 *    동일하게 충족 (toHaveURL(/\/login$/)).
 *  - auth.spec 의 "로그인 상태에서 /login → 대시보드 리다이렉트" 단언은 middleware /login + cookie
 *    분기가 / 로 redirect 응답을 주므로 동일하게 충족 (toHaveURL(/\/$/)).
 *
 * 2026-05-23 결함 후속 수정 (이서현 — CONSOLE-NOISE-LOGIN-401):
 *  - 이전: /login 은 matcher exempt → 인증된 사용자도 /login 직접 진입 가능했고, LoginPage 의
 *    useMe 자동 발화가 401(미인증자) + silent refresh 401 콘솔 노이즈 2건을 만들었음.
 *  - 수정: /login 도 middleware 가 가로채 (a) cookie 있으면 / 로 redirect (인증자 자동 리다이렉트
 *    SSR 단계에서 처리 — LoginPage 도달 안 함, useMe 호출 0) (b) cookie 없으면 통과 (미인증자).
 *    LoginPage 는 useMe 호출을 제거 — 미인증자 진입 시 콘솔 401 0건 보장.
 */
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Cookie 이름 SSoT — BE `server/src/lib/auth-cookies.ts` 와 정합.
 *
 *  - PROD: `__Host-` prefix — sub-domain 변조 차단, Secure HTTPS-only, path=/ 강제 (RFC 6265bis §4.1.3.2).
 *  - DEV : `cig_access` — Secure 불가능한 localhost HTTP 환경용.
 *
 * R25-1 (이서현, 2026-05-24): 단일 cookie 가 아닌 *양쪽 prefix* 를 모두 시도하는 fallback 패턴 채택.
 * Next.js edge 런타임 `process.env.NODE_ENV` build-time inline 한계 회피 + 측정 인프라 매트릭스 안정.
 * 우선순위: PROD cookie → DEV cookie. (자세한 보안 근거는 파일 상단 주석 참조.)
 */
const ACCESS_COOKIE_NAME_PROD = '__Host-cig_access';
const ACCESS_COOKIE_NAME_DEV = 'cig_access';
// Refresh cookie 이름 — BE auth-cookies.ts refreshCookieName() 정합 (양쪽 prefix fallback).
const REFRESH_COOKIE_NAME_PROD = '__Host-cig_refresh';
const REFRESH_COOKIE_NAME_DEV = 'cig_refresh';

const LOGIN_PATH = '/login';
const ROOT_PATH = '/';

/**
 * 양쪽 prefix cookie 시도 — PROD 우선 → DEV fallback.
 *
 * NextRequest.cookies 는 매 요청별 RequestCookies 인스턴스. .get(name) 이 undefined 면 미발급.
 * 첫 번째 발견된 non-empty value 를 반환 → 둘 다 없으면 undefined.
 */
function getAccessCookieValue(request: NextRequest): string | undefined {
  const prodCookie = request.cookies.get(ACCESS_COOKIE_NAME_PROD)?.value;
  if (prodCookie) return prodCookie;
  const devCookie = request.cookies.get(ACCESS_COOKIE_NAME_DEV)?.value;
  if (devCookie) return devCookie;
  return undefined;
}

/**
 * Refresh cookie 존재 확인 (HBA, 2026-05-31) — access(15분)는 만료 시 브라우저가 evict 하지만
 * refresh(30일)가 남아 있으면 "refreshable" 로 판정하여 네비게이션을 통과시킨다.
 * getAccessCookieValue 와 동형 (PROD prefix → DEV fallback).
 */
function getRefreshCookieValue(request: NextRequest): string | undefined {
  const prodCookie = request.cookies.get(REFRESH_COOKIE_NAME_PROD)?.value;
  if (prodCookie) return prodCookie;
  const devCookie = request.cookies.get(REFRESH_COOKIE_NAME_DEV)?.value;
  if (devCookie) return devCookie;
  return undefined;
}

export function middleware(request: NextRequest): NextResponse {
  const hasAccess = Boolean(getAccessCookieValue(request));
  // HBA O1-refresh — access 부재라도 refresh 존재 시 "refreshable" (네비게이션 통과 → 클라 silent refresh).
  const hasRefresh = Boolean(getRefreshCookieValue(request));
  const isAuthenticatable = hasAccess || hasRefresh;
  const isLoginPath = request.nextUrl.pathname === LOGIN_PATH;

  if (isLoginPath) {
    // /login 분기 — 인증 가능(access 또는 refresh)하면 / 로 redirect, 둘 다 없으면 통과.
    if (isAuthenticatable) {
      const rootUrl = new URL(ROOT_PATH, request.url);
      return NextResponse.redirect(rootUrl);
    }
    return NextResponse.next();
  }

  // 보호 라우트 분기:
  //   - access 있음 → 통과 (기존).
  //   - access 없음 + refresh 있음 → 통과(refreshable). AuthGuard/api.ts 가 me 401 → silent refresh 로 치유.
  //   - 둘 다 없음 → /login (진짜 미인증, 터미널).
  // 보안 (회귀 0): 통과 후에도 모든 /api/* 가 BE authenticate(jwtVerify 서명+만료)를 거치므로 1차 가드
  //   우회는 무의미 — 위조 refresh cookie 는 BE 401 → api.ts bailToLogin → /login. 신규 인가 표면 0.
  if (isAuthenticatable) {
    return NextResponse.next();
  }
  const loginUrl = new URL(LOGIN_PATH, request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  /**
   * 보호 라우트 + /login 매칭. negative lookahead 로 exempt 경로 제외.
   *  - _next: Next.js 정적 자산 (chunks, static, image, ...).
   *  - api: BE 경유 (FE middleware 가 가드 안 함 — BE 가 자체 인증).
   *  - favicon.ico / icon.svg: 정적 메타데이터 아이콘.
   *  - .*\\..*: public/ 의 정적 파일.
   *
   * /login 은 포함 — middleware 안에서 cookie 분기 처리 (인증자 → / 자동 리다이렉트).
   */
  matcher: ['/((?!_next|api|favicon\\.ico|icon\\.svg|.*\\..*).*)'],
};
