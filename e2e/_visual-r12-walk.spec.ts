/**
 * _visual-r12-walk.spec — R12 라이브 walk 8 시나리오 + 카오스 검증 (오승현 2026-05-24).
 *
 * 라운드: R12-QA 라운드 1 (R11 회귀 + 라이브 walk + 신규 결함 hunt).
 * Chrome MCP 미가용 환경 → Playwright fallback 정당화 (R-rigor §1 fallback 조건 1: Chrome MCP 호출 부재).
 * 캡처 8장 qa-screenshots/r12-walk/ 에 저장.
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
  seedTag = makeSeedTag('r12-walk', testInfo.title);
});

test.afterEach(async () => {
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
});

const SHOTS = 'qa-screenshots/r12-walk';

// W1 — 데스크톱 22 필터 전부 펼침
test('W1 데스크톱 1280×800 — 22 필터 전체 펼침', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W1 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  const expandBtn = page.getByRole('button', { name: '필터 영역 펼치기' });
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/W1-desktop-filters-expanded.png`, fullPage: true });
});

// W2 — 권리 필터 3 조합
test('W2 데스크톱 — 권리 필터 imageRights=CLEAR + descRights=CLEAR + allRightsClear', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W2 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates?imageRightsStatus=CLEAR&descriptionRightsStatus=CLEAR');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/W2-rights-three-combinations.png`, fullPage: true });
});

// W3 — 공급자 메타 필터 (22필드 — R11 공급자 메타 6개 신규)
// R14-1 (오승현, 2026-05-24): URL-KEY-CONSISTENCY-BE-FE 해소 — BE listQuerySchema 키 SSoT 채택.
//   변경: location=한국 → supplierLocation=KR (BE enum 정합), minRating → minSupplierRating, supplierVerified 동일.
test('W3 데스크톱 — 공급자 메타 (supplierLocation/minSupplierRating/supplierVerified)', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W3 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates?supplierLocation=KR&minSupplierRating=4&supplierVerified=true');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/W3-supplier-meta-filters.png`, fullPage: true });
});

// W4 — 체크박스 선택 + 비교 패널
test('W4 데스크톱 — 체크박스 2~3 선택 → 비교 패널 열기', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W4 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 10_000 });

  // 행 0~1 체크박스 두 개 선택
  const checkboxes = page.locator('table tbody input[type="checkbox"]');
  const cbCount = await checkboxes.count();
  if (cbCount >= 2) {
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
  }

  // 비교 버튼 클릭
  const compareBtn = page.getByRole('button', { name: /선택한.*비교/ });
  if (await compareBtn.isEnabled().catch(() => false)) {
    await compareBtn.click();
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: `${SHOTS}/W4-comparison-panel.png`, fullPage: true });
});

// W5 — CSV 다운로드 (파일 본문 한글/BOM/19컬럼 검증)
test('W5 데스크톱 — CSV 다운로드 19컬럼 한글 + BOM Excel 인식', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W5 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 10_000 });

  const csvBtn = page.getByRole('button', { name: '현재 필터 결과 CSV 내보내기' });
  await expect(csvBtn).toBeEnabled();

  const downloadPromise = page.waitForEvent('download');
  await csvBtn.click();
  const download = await downloadPromise;
  const csvPath = await download.path();
  testInfo.attach('csv-saved-as', { body: csvPath || 'none', contentType: 'text/plain' });

  if (csvPath) {
    const fs = await import('node:fs');
    const buf = fs.readFileSync(csvPath);
    // BOM 검증 (EF BB BF)
    const bom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    const content = buf.toString('utf-8').replace(/^﻿/, '');
    const firstLine = content.split(/\r?\n/)[0] ?? '';
    const cols = firstLine.split(',');
    testInfo.attach('csv-summary', {
      body: JSON.stringify({ bom, columnCount: cols.length, headerRaw: firstLine.slice(0, 500) }, null, 2),
      contentType: 'application/json',
    });
    expect(bom, 'CSV BOM 누락 — Excel 한글 깨짐').toBeTruthy();
    expect(cols.length, `19컬럼 기대, 실제 ${cols.length}`).toBe(19);
  }

  await page.screenshot({ path: `${SHOTS}/W5-csv-download.png`, fullPage: true });
});

// W6 — 후보 상세 MarginSimulator (3 시나리오 × 5 채널 × VAT)
test('W6 데스크톱 — 후보 상세 진입 + MarginSimulator', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W6 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 10_000 });

  // 첫 행 "상세" 링크
  const firstDetailLink = page.locator('table tbody tr').first().getByRole('link', { name: /상세/ }).first();
  await firstDetailLink.click();
  await expect(page.getByLabel('마진 시뮬레이션')).toBeVisible({ timeout: 10_000 });

  // 채널 5개 순회 (셀렉트 옵션)
  const channelSelect = page.locator('#channel-select');
  const channels = ['COUPANG', 'NAVER', 'ELEVENST', 'GMARKET', 'OWN'];
  for (const ch of channels) {
    await channelSelect.selectOption(ch).catch(() => {});
    await page.waitForTimeout(200);
  }
  // VAT 토글
  const vatToggle = page.getByRole('checkbox', { name: /부가세|VAT/i }).first();
  if (await vatToggle.isVisible().catch(() => false)) {
    await vatToggle.check();
    await page.waitForTimeout(200);
    await vatToggle.uncheck();
  }

  await page.screenshot({ path: `${SHOTS}/W6-margin-simulator.png`, fullPage: true });
});

// W7 — 모바일 카드뷰
test('W7 모바일 375×812 — 카드 + 필터 칩 wrap + 슬라이더', async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W7 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expect(page.getByLabel('후보 목록 (모바일 카드)')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/W7-mobile-card.png`, fullPage: true });
});

// W8 — 태블릿 768×1024 (md 경계)
test('W8 태블릿 768×1024 — md 경계 (카드/테이블 전환)', async ({ page, request }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `W8 ${uniqueSuffix()}`, seedTag);
  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/W8-tablet-md-boundary.png`, fullPage: true });
});
