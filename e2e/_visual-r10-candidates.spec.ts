/**
 * _visual-r10-candidates.spec — R10 Phase 3 시각 검증 (오승현, 2026-05-24).
 *
 * 4 스크린샷 (qa-screenshots/r10-candidates-filter/):
 *   1. desktop-empty-filter-collapsed.png — 데스크톱 1280×800 빈 필터 (FilterBar 접힌 상태)
 *   2. desktop-filter-expanded-16fields.png — 데스크톱 펼친 16필드
 *   3. desktop-clear-applied-rights-badges.png — imageRightsStatus=CLEAR 적용 후 테이블 + 권리 배지
 *   4. mobile-iphone-se-filter-table.png — 모바일 375×812 (iPhone SE 사양)
 *
 * 본 spec 은 시각 검증 전용 — DOM 단언은 최소화하고 캡처 본질. 회귀 가드 spec (candidates-filter.spec.ts)
 * 과 분리.
 *
 * 파일명 접두 `_` — testIgnore 패턴 매칭으로 owner project 제외 (lighthouse/a11y 와 동일 정책).
 */
import { test, expect, type Page } from '@playwright/test';
import {
  cleanupSourcingRunsBySeedTag,
  makeSeedTag,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let seedTag: string;

test.beforeEach(async ({}, testInfo) => {
  seedTag = makeSeedTag('visual-r10', testInfo.title);
});

test.afterEach(async () => {
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
});

const SHOTS_DIR = 'qa-screenshots/r10-candidates-filter';

async function expandFilters(page: Page): Promise<void> {
  const expandBtn = page.getByRole('button', { name: '필터 영역 펼치기' });
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  await expect(page.locator('#filter-bar-detail')).toBeVisible();
}

test('데스크톱 1280×800 — 빈 필터 (collapsed)', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `V1 ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();
  // 외부 이미지 로드 시도 안정화 (이미지 onError fallback) — 화면 stable.
  await page.waitForTimeout(800);

  await page.screenshot({
    path: `${SHOTS_DIR}/1-desktop-empty-filter-collapsed.png`,
    fullPage: true,
  });
});

test('데스크톱 1280×800 — FilterBar 펼친 + 16필드', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `V2 ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates');
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();
  await expandFilters(page);
  await page.waitForTimeout(800);

  await page.screenshot({
    path: `${SHOTS_DIR}/2-desktop-filter-expanded-16fields.png`,
    fullPage: true,
  });
});

test('데스크톱 1280×800 — imageRightsStatus=CLEAR 적용 후 테이블 + 권리 배지', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `V3 ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates?imageRightsStatus=CLEAR');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expandFilters(page);

  // CLEAR 칩이 active 상태인지 확인
  const imageClearChip = page
    .locator('fieldset', { has: page.getByText('권리 메타', { exact: false }) })
    .getByRole('button', { name: '확인됨', exact: true })
    .first();
  await expect(imageClearChip).toHaveAttribute('aria-pressed', 'true');

  // 테이블 행 안정화
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);

  await page.screenshot({
    path: `${SHOTS_DIR}/3-desktop-clear-applied-rights-badges.png`,
    fullPage: true,
  });
});

test('모바일 375×812 — 필터 + R11 카드뷰 (table hidden)', async ({ page, request }) => {
  // iPhone SE 사양 — 사용자 명세 모바일 뷰포트 (375×812)
  //
  // R13-1 (2026-05-24) 재작성 — VISUAL-R10-MOBILE-TABLE-SPEC-OBSOLETE 해소.
  //   R11 P1-2 카드뷰 도입(2026-05-24, 김하은)으로 md 미만 뷰포트에서는 `<div className="hidden ...md:block">`
  //   부모가 table 을 hidden 처리하고 `<div className="space-y-3 md:hidden">` 가 카드 리스트를 노출.
  //   기존 단언 `locator('table tbody tr').first().toBeVisible()` 은 hidden 평가로 fail.
  //   본 라운드 단언을 R11 카드뷰(`[data-card="candidate"]`) 가시화로 전환.
  await page.setViewportSize({ width: 375, height: 812 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `V4 ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();
  // R11 카드뷰 단언 — `<article data-card="candidate">` (candidate-card.tsx).
  await expect(page.locator('[data-card="candidate"]').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);

  await page.screenshot({
    path: `${SHOTS_DIR}/4-mobile-iphone-se-filter-table.png`,
    fullPage: true,
  });
});
