/**
 * lighthouse-login-r4 — /login 페이지 production 측정 (박지훈, 2026-05-23 옵션 C Phase 3 검증).
 *
 * 의도:
 *  - 옵션 C(middleware + cookie) 적용 후 production /login 측정 — middleware 가 무인증자
 *    /login 통과 분기를 정상 작동시키는지, 그리고 LCP element 정합성이 회복됐는지 검증.
 *  - 인증 storageState 불필요(/login 은 무인증 진입) → localhost HTTP secure cookie 한계 우회.
 *  - 단발 spec — lighthouse project 와 분리, --grep 으로 단독 실행.
 */
import { test, expect } from '@playwright/test';
import { playAudit, type playwrightLighthouseConfig } from 'playwright-lighthouse';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

test.setTimeout(180_000);

const CDP_PORT = 9223;
const REPORTS_DIR = resolve(process.cwd(), '.lighthouse-reports');

const DESKTOP_OPTS: playwrightLighthouseConfig['opts'] = {
  logLevel: 'error',
  output: ['html'],
  formFactor: 'desktop',
  screenEmulation: {
    mobile: false,
    width: 1350,
    height: 940,
    deviceScaleFactor: 1,
    disabled: false,
  },
  throttling: {
    rttMs: 40,
    throughputKbps: 10240,
    cpuSlowdownMultiplier: 1,
    requestLatencyMs: 0,
    downloadThroughputKbps: 0,
    uploadThroughputKbps: 0,
  },
};

const MOBILE_OPTS: playwrightLighthouseConfig['opts'] = {
  logLevel: 'error',
  output: ['html'],
  formFactor: 'mobile',
  screenEmulation: {
    mobile: true,
    width: 412,
    height: 823,
    deviceScaleFactor: 1.75,
    disabled: false,
  },
  throttling: {
    rttMs: 150,
    throughputKbps: 1638.4,
    cpuSlowdownMultiplier: 4,
    requestLatencyMs: 562.5,
    downloadThroughputKbps: 1474.56,
    uploadThroughputKbps: 675,
  },
};

const COMMON_CONFIG: playwrightLighthouseConfig['config'] = {
  extends: 'lighthouse:default',
  settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
};

const THRESHOLDS = { performance: 80, accessibility: 90, 'best-practices': 85, seo: 80 };

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  mkdirSync(REPORTS_DIR, { recursive: true });
});

test('lighthouse /login desktop (prod)', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);

  const reportPath = resolve(REPORTS_DIR, `prod_login_desktop.html`);
  console.log(`[PROD-LOGIN] desktop measure → ${reportPath}`);

  await playAudit({
    page,
    port: CDP_PORT,
    thresholds: THRESHOLDS,
    opts: DESKTOP_OPTS,
    config: COMMON_CONFIG,
    reports: { formats: { html: true }, name: `prod_login_desktop`, directory: REPORTS_DIR },
  });
});

test('lighthouse /login mobile (prod)', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);

  const reportPath = resolve(REPORTS_DIR, `prod_login_mobile.html`);
  console.log(`[PROD-LOGIN] mobile measure → ${reportPath}`);

  await playAudit({
    page,
    port: CDP_PORT,
    thresholds: THRESHOLDS,
    opts: MOBILE_OPTS,
    config: COMMON_CONFIG,
    reports: { formats: { html: true }, name: `prod_login_mobile`, directory: REPORTS_DIR },
  });
});
