/**
 * silent refresh 라이브 시나리오 — auth.spec 영역 밖, 본 작업 직접 검증.
 *
 * 옵션 C Phase 2 (2026-05-23, 이서현 — cookie SSoT):
 *  - access token 이 HttpOnly cookie `cig_access` 로 이전됨 → localStorage 조작 불가.
 *  - 만료 시뮬: `context.clearCookies({ name: 'cig_access' })` 로 access cookie 만 삭제,
 *    refresh cookie (`cig_refresh`) 는 유지 → 다음 보호 자원 호출 시 BE 401 (access 없음) →
 *    api.ts silent refresh → BE 가 refresh cookie 검증 → 새 access cookie 회전 + 200 응답 →
 *    원 요청 자동 재시도 → 보호 페이지 정상 렌더.
 *
 * 시나리오:
 *  1) UI 로그인 → 대시보드 도달 (cig_access + cig_refresh 둘 다 cookie 발급).
 *  2) context.clearCookies({ name: 'cig_access' }) — access 만 삭제, refresh 유지.
 *  3) /sourcing 페이지로 이동 → useSourcingRuns (보호 자원) 호출 → 401 → silent refresh →
 *     새 access cookie 발급 + 자동 재시도 200 → 페이지 정상 렌더.
 *
 * 검증:
 *  - /api/auth/refresh 가 1회 이상 호출 + 200 응답
 *  - 새 cig_access cookie 가 브라우저 컨텍스트에 발급됨 (BE 가 Set-Cookie 회전)
 *  - 페이지 데이터(보호 자원) 정상 렌더
 */
import { test, expect } from '@playwright/test';
import { OWNER, attachConsoleGuard, uiLoginExpectingDashboard, COOKIE_ACCESS } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(120_000);

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('access cookie 만료(시뮬) 시 silent refresh 가 새 cookie 를 발급하고 보호 자원이 정상 응답한다', async ({
  page,
  context,
}) => {
  // refresh / 후속 보호 자원 호출 카운트 — 네비게이션 전에 부착해야 누락 0
  let refreshCalls = 0;
  let refreshOk = 0;
  const apiLog: string[] = [];
  page.on('response', (resp) => {
    const u = resp.url();
    if (u.includes('/api/')) apiLog.push(`${resp.status()} ${resp.request().method()} ${u}`);
    if (u.endsWith('/api/auth/refresh')) {
      refreshCalls += 1;
      if (resp.ok()) refreshOk += 1;
    }
  });

  // Given 정상 로그인 — cig_access + cig_refresh cookie 발급
  await uiLoginExpectingDashboard(page, OWNER);

  // 로그인 직후 cookie 발급 확인 — refresh 가 살아있어야 silent refresh 가 작동.
  const cookiesBefore = await context.cookies();
  const accessBefore = cookiesBefore.find((c) => c.name === COOKIE_ACCESS);
  expect(accessBefore, '로그인 후 cig_access cookie 미발급').toBeTruthy();

  // When access cookie 삭제 (만료 시뮬) — refresh cookie 는 유지.
  // BE host (4100) 에 발급된 cookie 의 도메인이 'localhost' 라 name 만으로 매칭됨.
  // Playwright clearCookies({ name }) 는 name 매칭 cookie 전체 삭제.
  await context.clearCookies({ name: COOKIE_ACCESS });

  // 삭제 확인 — 보장.
  const cookiesAfterClear = await context.cookies();
  const accessAfterClear = cookiesAfterClear.find((c) => c.name === COOKIE_ACCESS);
  expect(accessAfterClear, 'cig_access cookie 삭제 실패 (clearCookies 미동작)').toBeFalsy();

  // /sourcing 페이지로 이동 — useSourcingRuns(보호 자원) 가 새 fetch 발동.
  //   첫 응답 401 (access 없음) → silent refresh (refresh cookie 검증) → 새 access cookie 회전 →
  //   원 요청 자동 재시도 200 → 페이지 정상 렌더.
  // 단 middleware (Phase 3) 가 cookie 없으면 /login 으로 redirect 하므로, navigation 단계에서
  // 이미 access 없음 → middleware redirect → /login 도달. 본 시나리오는 navigation 직후 BE 호출이
  // silent refresh 를 발동시키는 흐름이라 middleware 가 먼저 작동하면 시나리오 자체가 불가.
  //
  // 해결: middleware redirect 를 우회하기 위해 navigation 전에 새 access cookie 를 일시 invalid 값으로
  // 시드 → middleware 통과 → BE 가 invalid JWT 로 401 → silent refresh 발동.
  // (cookie 존재만 보면 middleware 통과, BE 가 JWT 서명 검증으로 401)
  await context.addCookies([
    {
      name: COOKIE_ACCESS,
      value: 'invalid.jwt.token',
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Strict',
    },
  ]);

  await page.goto('/sourcing');

  // refresh 호출이 발생했는지 대기 — 최대 10초.
  await page
    .waitForResponse(
      (resp) => resp.url().endsWith('/api/auth/refresh'),
      { timeout: 10_000 },
    )
    .catch(() => {
      // catch — 다음 단언에서 명확한 메시지로 실패시킴
    });

  // refresh 가 정확히 1회 이상 호출되었고 200 응답 (mutex 로 동시 호출 중복 방지)
  expect(
    refreshCalls,
    `refresh 호출 0건 — silent refresh 미작동.\n전체 API 로그:\n${apiLog.join('\n')}`,
  ).toBeGreaterThanOrEqual(1);
  expect(refreshOk, 'refresh 200 응답 0건').toBeGreaterThanOrEqual(1);

  // 새 cig_access cookie 가 발급됨 (BE 가 회전 응답 — 'invalid.jwt.token' 과 다른 새 JWT)
  const cookiesAfterRefresh = await context.cookies();
  const accessAfterRefresh = cookiesAfterRefresh.find((c) => c.name === COOKIE_ACCESS);
  expect(accessAfterRefresh, 'silent refresh 후 새 cig_access cookie 미발급').toBeTruthy();
  expect(accessAfterRefresh!.value, 'cig_access cookie 회전 안 됨').not.toBe('invalid.jwt.token');
});

/**
 * HBA 2026-05-31 (이서현) — middleware "refreshable pass-through" 회귀 가드.
 *
 * 위 테스트는 middleware redirect 를 우회하려 가짜 access cookie 를 시드했다(실제 15분 evict 와 다름).
 * 본 테스트는 *가짜 시드 없이* access 만 삭제(=실제 access cookie evict 재현) → refresh 만 남은 상태에서
 * 보호 라우트 네비게이션이 /login 으로 튕기지 않고 silent refresh 로 페이지가 유지되는지 검증한다.
 *
 * 수정 전: middleware 가 access 없음 → /login redirect (silent refresh 기회 없음).
 * 수정 후: refresh 존재 → refreshable 통과 → AuthGuard me 401 → silent refresh → 보호 페이지 유지.
 */
test('access 만 삭제(refresh 유지, 가짜 시드 없음) 시 refreshable 통과 → 보호 라우트 유지', async ({
  page,
  context,
}) => {
  let refreshCalls = 0;
  let refreshOk = 0;
  page.on('response', (resp) => {
    if (resp.url().endsWith('/api/auth/refresh')) {
      refreshCalls += 1;
      if (resp.ok()) refreshOk += 1;
    }
  });

  await uiLoginExpectingDashboard(page, OWNER);

  // access 만 삭제 — refresh 유지. (가짜 access 시드 없음 = 실제 15분 evict 재현.)
  await context.clearCookies({ name: COOKIE_ACCESS });
  const afterClear = await context.cookies();
  expect(afterClear.find((c) => c.name === COOKIE_ACCESS), 'access 삭제 실패').toBeFalsy();

  // 보호 라우트 네비게이션 — 수정 전엔 middleware 가 /login 으로 redirect 했음.
  await page.goto('/sourcing');

  await page
    .waitForResponse((resp) => resp.url().endsWith('/api/auth/refresh'), { timeout: 10_000 })
    .catch(() => {});

  // 핵심 회귀 가드 — /login 으로 튕기지 않고 보호 라우트 유지.
  await expect(page, 'refreshable 통과 실패 — /login 으로 redirect 됨').toHaveURL(/\/sourcing/, {
    timeout: 10_000,
  });
  expect(refreshCalls, 'silent refresh 미발동').toBeGreaterThanOrEqual(1);
  expect(refreshOk, 'refresh 200 0건').toBeGreaterThanOrEqual(1);
});
