/**
 * _visual-r11-mobile-fix.spec — R11 모바일/슬라이더 결함 4건 해소 시각 검증 (김하은, 2026-05-24).
 *
 * 2 스크린샷 (qa-screenshots/r11-mobile-fix/):
 *   1. 1-mobile-card.png — 모바일 375×812 카드 뷰 (MOBILE-TABLE-VERTICAL-TEXT-COLLAPSE 해소 +
 *      CHIP-OVERFLOW 해소 시각 검증). 테이블 미노출 + 카드 컨테이너 노출 + 상태 칩 wrap 확인.
 *   2. 2-slider-dual.png — 듀얼 슬라이더 progress bar + min/max 라벨 (SLIDER-DUAL-INDICATOR +
 *      OVERLAP 해소 시각 검증). 펼친 필터 영역 + 가격대 슬라이더 두 행 + progress bar 영역 확인.
 *
 * 파일명 접두 `_` — owner project testIgnore 매칭으로 시각 spec 분리. _visual-r10 과 동일 정책.
 */
import { test, expect } from '@playwright/test';
import {
  cleanupSourcingRunsBySeedTag,
  makeSeedTag,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let seedTag: string;

test.beforeEach(async ({}, testInfo) => {
  seedTag = makeSeedTag('visual-r11', testInfo.title);
});

test.afterEach(async () => {
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
});

const SHOTS_DIR = 'qa-screenshots/r11-mobile-fix';

test('모바일 375×812 — 카드 뷰 + 상태 칩 wrap (R11-1)', async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `R11M ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();

  // 모바일 카드 컨테이너 노출 확인 (md 미만 분기) — High 결함 해소 핵심 단언
  await expect(page.getByLabel('후보 목록 (모바일 카드)')).toBeVisible({ timeout: 10_000 });

  // 외부 이미지 onError fallback 안정화
  await page.waitForTimeout(1000);

  await page.screenshot({
    path: `${SHOTS_DIR}/1-mobile-card.png`,
    fullPage: true,
  });
});

test('모바일 375×812 — 듀얼 슬라이더 progress bar (R11-2)', async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `R11S ${uniqueSuffix()}`, seedTag);

  await page.goto('/candidates');
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();

  // 상세 필터 펼치기
  const expandBtn = page.getByRole('button', { name: '필터 영역 펼치기' });
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  await expect(page.locator('#filter-bar-detail')).toBeVisible();

  // 가격대 슬라이더 영역으로 스크롤
  await page.locator('label[for="filter-min-price"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  await page.screenshot({
    path: `${SHOTS_DIR}/2-slider-dual.png`,
    fullPage: true,
  });
});
