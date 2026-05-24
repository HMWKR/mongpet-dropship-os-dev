/**
 * mobile-drawer.spec — 모바일 사이드바 드로어 (A11Y-15) (mobile-owner 프로젝트, iPhone 13 뷰포트).
 *
 * 데스크톱 프로젝트는 기존 회귀를 유지(aside 항상 노출, 햄버거 미노출).
 * 본 스펙은 mobile-owner 프로젝트(devices['iPhone 13'] + storageState owner)에서만 실행되어
 * `md:hidden`/`hidden md:block` 토글이 작동함을 검증한다.
 *
 * 검증 매트릭스 (protected-shell.tsx + top-bar.tsx 계약):
 *  - 햄버거 노출(md:hidden 작동) + 데스크톱 aside 미노출(hidden md:block)
 *  - 햄버거 클릭 → 드로어 열림(role=dialog, aria-modal=true, aria-expanded=true)
 *  - 네비 링크 클릭 → 라우트 변경 + 드로어 자동 닫힘 + aria-expanded=false 복귀
 *  - Esc 키 → 닫힘
 *  - 오버레이 클릭 → 닫힘
 *  - 포커스 트랩 — 마지막 포커서블에서 Tab → 첫 포커서블로 순환(드로어 밖으로 나가지 않음)
 *
 * 멱등: 라우트 변경 검증 시 unique 데이터 불필요(존재 라우트 사용). 콘솔 가드 동일.
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard } from './helpers';

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('모바일 뷰포트에서 햄버거 보이고 데스크톱 aside 가 숨겨진다', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '운영자 대시보드' })).toBeVisible();

  // 햄버거(md:hidden — 모바일에서 보임) sr-only "주 메뉴 열기"
  const hamburger = page.getByRole('button', { name: '주 메뉴 열기' });
  await expect(hamburger).toBeVisible();
  await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
  await expect(hamburger).toHaveAttribute('aria-controls', 'mobile-nav-drawer');

  // 데스크톱 aside(hidden md:block) 는 모바일 폭에서 비가시 — w-56 aside 가 화면에 보이지 않음.
  // 모바일 폭(<768) 에서는 aside 가 display:none → bounding box 가 없음.
  const desktopAside = page.locator('aside.hidden.w-56');
  await expect(desktopAside).toBeHidden();
});

test('햄버거 클릭 → 드로어 열림(role=dialog) + Esc 로 닫힘 + 햄버거로 포커스 복귀', async ({
  page,
}) => {
  await page.goto('/');
  const hamburger = page.getByRole('button', { name: /주 메뉴 (열기|닫기)/ });
  await hamburger.click();

  // 드로어가 role=dialog 로 열림 + aria-modal=true + aria-label="주 메뉴"
  const drawer = page.locator('#mobile-nav-drawer');
  await expect(drawer).toHaveAttribute('role', 'dialog');
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await expect(drawer).toHaveAttribute('aria-label', '주 메뉴');
  // 열린 상태 — translate-x-0 (시각) + aria-hidden 미설정
  await expect(drawer).not.toHaveAttribute('aria-hidden', 'true');

  // 햄버거 aria-expanded=true
  await expect(hamburger).toHaveAttribute('aria-expanded', 'true');
  // sr-only 텍스트도 "주 메뉴 닫기" 로 전이
  await expect(page.getByRole('button', { name: '주 메뉴 닫기' })).toBeVisible();

  // Esc → 닫힘 + 햄버거로 포커스 복귀(useEffect wasOpenRef → hamburgerRef.current.focus)
  await page.keyboard.press('Escape');
  await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
  // 닫힌 후 aria-hidden=true 로 SR 차단
  await expect(drawer).toHaveAttribute('aria-hidden', 'true');
  // 포커스 복귀 — 햄버거가 active element
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-controls'));
  expect(focused).toBe('mobile-nav-drawer');
});

test('드로어 네비 링크 클릭 → 라우트 변경 + 드로어 자동 닫힘', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '주 메뉴 열기' }).click();

  const drawer = page.locator('#mobile-nav-drawer');
  await expect(drawer).not.toHaveAttribute('aria-hidden', 'true');

  // 드로어 안의 "소싱" 링크 클릭 (Sidebar 내부) — 드로어 scope 로 한정해 데스크톱 aside 와 분리.
  // exact:true 로 "소싱 후보" 와 모호성 해소(둘 다 Sidebar NAV 에 존재).
  await drawer.getByRole('link', { name: '소싱', exact: true }).click();

  // 라우트 변경
  await expect(page).toHaveURL(/\/sourcing$/);
  await expect(page.getByRole('heading', { name: '소싱 실행' })).toBeVisible();
  // pathname 변화 effect 가 setMobileNavOpen(false) → 드로어 닫힘
  await expect(drawer).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByRole('button', { name: '주 메뉴 열기' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('오버레이 클릭 → 드로어가 닫힌다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '주 메뉴 열기' }).click();

  const drawer = page.locator('#mobile-nav-drawer');
  await expect(drawer).not.toHaveAttribute('aria-hidden', 'true');

  // 오버레이 — aria-hidden="true" + 시각 장식. fixed inset-0 + bg-slate-900/50.
  // 클릭 좌표가 드로어(w-64=256px) 외부여야 closeNav 가 호출됨.
  // 1) 드로어 우측(x=280) 임의 지점 클릭 (오버레이는 inset-0 으로 전체 화면 덮음)
  const overlay = page.locator('div[aria-hidden="true"].fixed.inset-0');
  // 오버레이는 여러 개일 수 있으니 보이는 것 선택(opacity-100 일 때만 pointer-events 활성)
  await overlay.first().click({ position: { x: 300, y: 200 } });

  await expect(drawer).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByRole('button', { name: '주 메뉴 열기' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('포커스 트랩 — 마지막 포커서블에서 Tab 시 첫 포커서블로 순환(드로어 밖으로 나가지 않음)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '주 메뉴 열기' }).click();

  const drawer = page.locator('#mobile-nav-drawer');
  await expect(drawer).not.toHaveAttribute('aria-hidden', 'true');

  // 드로어 내부 포커서블 수집 (a[href], button:not([disabled])) — Sidebar 는 NAV 링크 9개.
  const focusableHandles = await drawer
    .locator('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
    .all();
  expect(focusableHandles.length).toBeGreaterThan(1);

  // 진입 시 첫 포커서블에 자동 포커스(useEffect initial[0]?.focus())
  const firstHref = await focusableHandles[0].getAttribute('href');
  const initialActiveHref = await page.evaluate(() =>
    (document.activeElement as HTMLAnchorElement | null)?.getAttribute('href'),
  );
  expect(initialActiveHref).toBe(firstHref);

  // 마지막 포커서블로 이동 — JS 로 직접 포커스(키 이동 횟수 비의존적, 안정적)
  await focusableHandles[focusableHandles.length - 1].focus();
  // Tab → 트랩이 첫 포커서블로 순환
  await page.keyboard.press('Tab');
  const wrappedHref = await page.evaluate(() =>
    (document.activeElement as HTMLAnchorElement | null)?.getAttribute('href'),
  );
  expect(wrappedHref, '마지막에서 Tab 시 첫 포커서블로 wrap 되어야 함').toBe(firstHref);

  // 활성 요소가 드로어 내부에 머무름(밖으로 빠지지 않음)
  const insideDrawer = await page.evaluate(() => {
    const drawerEl = document.getElementById('mobile-nav-drawer');
    return drawerEl?.contains(document.activeElement) ?? false;
  });
  expect(insideDrawer).toBe(true);
});
