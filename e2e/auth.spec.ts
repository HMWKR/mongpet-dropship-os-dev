/**
 * auth.spec — 인증 플로우 (storageState 없는 클린 컨텍스트).
 *
 * Given-When-Then:
 * - 성공 로그인 → 대시보드
 * - 틀린 비번 → 에러 alert
 * - 로그아웃 → /login
 * - 미인증 보호라우트 직접 접근 → /login
 * - 로그인 상태에서 /login → 대시보드 리다이렉트
 */
import { test, expect } from '@playwright/test';
import { OWNER, attachConsoleGuard, uiLogin, uiLoginExpectingDashboard } from './helpers';

// 이 스펙은 setup 의존 없이 클린 상태에서 동작.
test.use({ storageState: { cookies: [], origins: [] } });

// 로그인 rate-limit(10/min) self-heal backoff 가 윈도우(60s)를 덮을 수 있도록 timeout 확대.
// (스위트 연속 실행 등 윈도우 포화 상황에서도 결정적으로 통과시키기 위함)
test.setTimeout(120_000);

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('로그인 성공 시 대시보드로 이동한다', async ({ page }) => {
  // Given 로그인 페이지 / When 올바른 자격증명 제출
  await uiLoginExpectingDashboard(page, OWNER);
  // Then 대시보드 헤딩 노출 + URL 루트
  await expect(page.getByRole('heading', { name: '운영자 대시보드' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('틀린 비밀번호는 에러 메시지를 보여준다', async ({ page }) => {
  // Given 로그인 페이지 / When 틀린 비번 제출
  await uiLogin(page, { email: OWNER.email, password: 'wrong-password' });
  // Then 앱 에러 alert(<p role="alert">)에 한국어 자격증명 오류 메시지.
  // (getByRole('alert')는 Next route-announcer div 와 충돌하므로 p[role=alert]로 한정)
  await expect(page.locator('p[role="alert"]')).toHaveText(
    '이메일 또는 비밀번호가 올바르지 않습니다.',
  );
  await expect(page).toHaveURL(/\/login$/);
});

test('로그아웃하면 /login 으로 이동한다', async ({ page }) => {
  // Given 로그인 완료
  await uiLoginExpectingDashboard(page, OWNER);
  // When 로그아웃 클릭
  await page.getByRole('button', { name: '로그아웃' }).click();
  // Then /login 으로 이동 + 로그인 폼 노출
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
});

test('미인증 상태로 보호 라우트 직접 접근 시 /login 으로 리다이렉트한다', async ({ page }) => {
  // Given 토큰 없음 / When 보호 라우트 직접 접근
  await page.goto('/sourcing');
  // Then /login 으로 리다이렉트
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
});

test('로그인 상태에서 /login 진입 시 대시보드로 리다이렉트한다', async ({ page }) => {
  // Given 로그인 완료
  await uiLoginExpectingDashboard(page, OWNER);
  // When /login 재진입
  await page.goto('/login');
  // Then 대시보드로 되돌림(LoginPage useEffect: 토큰 있으면 / replace)
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: '운영자 대시보드' })).toBeVisible();
});
