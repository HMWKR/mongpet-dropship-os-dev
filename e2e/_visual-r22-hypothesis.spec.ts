/**
 * _visual-r22-hypothesis.spec — R22-2 (김하은) /analytics 가설 8건 카드 시각 캡처.
 *
 * 단발 visual walk — 사용자 명세 "Chrome MCP 또는 Playwright, /analytics 진입 후 가설 8 카드 캡처 1장".
 *
 * Chrome MCP 미가용 환경 → Playwright fallback 정당화 (R-rigor §1 fallback 조건 1).
 *
 * 대상: /analytics 페이지 진입 → 8 가설 카드 + 운영 Runbook 안내 패널 가시 → 풀페이지 캡처.
 * RBAC: VIEWER 도 200 → owner storageState 재사용 가능.
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard } from './helpers';

const SHOTS = 'qa-screenshots/r22-hypothesis';

test.setTimeout(60_000);

test('R22-2 — /analytics 가설 8 카드 + Runbook 링크 캡처', async ({ page }) => {
  const consoleErrors = attachConsoleGuard(page);

  await page.setViewportSize({ width: 1280, height: 1600 });
  await page.goto('/analytics');

  // KPI 대시보드 헤더 노출 — 페이지 로드 정합 1차 단언
  await expect(page.getByRole('heading', { name: 'KPI 대시보드' })).toBeVisible({
    timeout: 15_000,
  });

  // 가설 진행 섹션 헤딩 노출 (R22-2 신규)
  await expect(
    page.getByRole('heading', { name: /가설 진행/ }),
  ).toBeVisible({ timeout: 15_000 });

  // 8 가설 카드 로드 대기 — region role + "가설 진행 카드" suffix
  // 최소 1장은 노출되어야 함 (8 query 중 일부 실패해도 fallback 카드 노출).
  await page.waitForFunction(
    () => {
      const cards = document.querySelectorAll(
        'article[role="region"][aria-label*="가설 진행 카드"]',
      );
      return cards.length >= 1;
    },
    null,
    { timeout: 20_000 },
  );

  // Runbook 링크 패널 노출 검증
  await expect(page.getByText(/KPI 운영 Runbook/)).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText(/주간 KPI 리뷰/)).toBeVisible({ timeout: 5_000 });

  // 네트워크 idle 대기 (8 query 응답 완료)
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(800);

  // 가설 섹션이 보이도록 스크롤 (최상단 KPI 대시보드는 위에 위치)
  await page
    .getByRole('heading', { name: /가설 진행/ })
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(400);

  await page.screenshot({
    path: `${SHOTS}/analytics-hypothesis-cards.png`,
    fullPage: true,
  });

  // 가설 섹션 노출 확인 — 콘솔 치명 에러는 보고에만 (시각 캡처 우선).
  if (consoleErrors.length > 0) {
    // eslint-disable-next-line no-console
    console.warn('[r22-hypothesis] 콘솔 노이즈:', consoleErrors.slice(0, 5));
  }
});
