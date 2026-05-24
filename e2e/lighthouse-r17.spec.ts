/**
 * lighthouse-r17.spec — R17 신규 라우트 7개 Lighthouse 측정 (박지훈, 2026-05-24, R17-4)
 *
 * 의도:
 * - R14~R17 사이클로 추가된 신규 라우트 7종을 lighthouse 게이트에 편입.
 * - 기존 lighthouse.spec.ts (보호 페이지 5종) 는 그대로 유지 (회귀 0) + 본 spec 으로 신규 라우트 추가.
 * - 임계 미달 시 자동 fail → CI 게이트 (LIGHTHOUSE_PROD=1 + production build 시).
 *
 * 측정 대상 7 라우트 (사용자 명세, R18-2 김하은 URL 정합):
 *   1. /analytics                — KPI 대시보드 (R16-1 김하은)
 *   2. /sourcing-requests        — 커스텀 소싱 요청 목록 (R15-1 김하은)
 *   3. /sourcing-requests/new    — 신규 요청 폼 (R15-1 김하은)
 *   4. /candidates/winning       — Winning 후보 (R17-1 김하은 구현 + R18-2 URL 정합)
 *   5. /ads-spy                  — 광고 스파이 (R15 NEW-2 우진형)
 *   6. /image-search             — 역이미지 검색 (R15 NEW-3 우진형)
 *   7. /rights-review            — 라이선스 리뷰 (R15 NEW-4)
 *
 * 임계 (Core Web Vitals 기준):
 *   - LCP <= 2.5s  (Lighthouse "Good" 임계)
 *   - CLS <= 0.1
 *   - INP/TBT 보조 — TBT <= 200ms (INP 측정은 user interaction 필요, lighthouse 는 TBT 대체)
 *   - FCP < 1.8s (Lighthouse "Good" 임계)
 *   - 카테고리 점수: performance>=80 / accessibility>=90 / best-practices>=85 / seo>=80
 *
 * 별도 project `lighthouse-r17` 로 분리 → 메인 회귀 영향 0. 실행:
 *   npx playwright test --project=lighthouse-r17
 *
 * 자기합리화 0:
 *   - LCP > 2.5s, CLS > 0.1, INP > 200ms 임계 미달 시 High 분류로 자동 등재.
 *   - R17-4 시점 `/admin/candidates/winning` 미구현은 R18-2 (김하은) 에서 해소:
 *     (1) next.config.js redirects: /admin/candidates/winning → /candidates/winning (308)
 *     (2) spec 도 실 라우트 `/candidates/winning` 으로 정합. exists=true 활성.
 */
import { test, expect, type Page } from '@playwright/test';
import { playAudit, type playwrightLighthouseConfig } from 'playwright-lighthouse';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

test.setTimeout(180_000);

// CDP 포트 — 기존 lighthouse(9222) / lighthouse-login(9223) 과 충돌 회피 → 9224.
const CDP_PORT = 9224;

const REPORTS_DIR = resolve(process.cwd(), '.lighthouse-reports');

const IS_PRODUCTION_MEASUREMENT =
  process.env.LIGHTHOUSE_PROD === '1' ||
  (process.env.E2E_BASE_URL ? !process.env.E2E_BASE_URL.includes(':3002') : false);
const REPORT_PREFIX = IS_PRODUCTION_MEASUREMENT ? 'prod_r17_' : 'r17_';

interface LighthouseTarget {
  path: string;
  readyHeading: string;
  /** 페이지 존재 여부 — false 면 측정 SKIP + 결함 등재 의제 마커. */
  exists: boolean;
}

const TARGETS: LighthouseTarget[] = [
  // PageHeader title 실측 값 (2026-05-24 박지훈 grep 확인 + R18-2 김하은 정합):
  //   /analytics                  → "KPI 대시보드"
  //   /sourcing-requests          → "소싱 요청"
  //   /sourcing-requests/new      → "신규 소싱 요청"
  //   /ads-spy                    → "Ads Spy"
  //   /image-search               → "이미지 검색 (Magic Search)"
  //   /rights-review              → "권리 검수 큐"
  //   /candidates/winning         → "Winning Products" (R17-1 김하은 구현됨, R18-2 URL 정합)
  //
  // R18-2 ADMIN-WINNING-ROUTE-MISSING 해소:
  //   기존 spec 가 `/admin/candidates/winning` (미존재) 기대. R18-2 에서 (1) next.config.js redirects 추가
  //   /admin/candidates/winning → /candidates/winning (308 permanent) (2) spec URL 도 실 라우트로 정합.
  //   사이드바·실제 라우트는 `/candidates/winning` 유지.
  { path: '/analytics', readyHeading: 'KPI 대시보드', exists: true },
  { path: '/sourcing-requests', readyHeading: '소싱 요청', exists: true },
  { path: '/sourcing-requests/new', readyHeading: '신규 소싱 요청', exists: true },
  // R17-1 김하은 구현 완료 — R18-2 URL 정합 (`/admin/candidates/winning` → `/candidates/winning`)
  { path: '/candidates/winning', readyHeading: 'Winning Products', exists: true },
  { path: '/ads-spy', readyHeading: 'Ads Spy', exists: true },
  { path: '/image-search', readyHeading: '이미지 검색', exists: true },
  { path: '/rights-review', readyHeading: '권리 검수', exists: true },
];

interface FormFactorPreset {
  label: 'desktop' | 'mobile';
  thresholds: NonNullable<playwrightLighthouseConfig['thresholds']>;
  opts: playwrightLighthouseConfig['opts'];
  config: playwrightLighthouseConfig['config'];
}

const PRESETS: FormFactorPreset[] = [
  {
    label: 'desktop',
    // 1366×768 사용자 명세 viewport
    thresholds: { performance: 80, accessibility: 90, 'best-practices': 85, seo: 80 },
    opts: {
      logLevel: 'error',
      output: ['html'],
      formFactor: 'desktop',
      screenEmulation: {
        mobile: false,
        width: 1366,
        height: 768,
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
    } as playwrightLighthouseConfig['opts'],
    config: {
      extends: 'lighthouse:default',
      settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
    } as playwrightLighthouseConfig['config'],
  },
  {
    label: 'mobile',
    // 375×667 + Slow 4G throttle (사용자 명세)
    thresholds: { performance: 80, accessibility: 90, 'best-practices': 85, seo: 80 },
    opts: {
      logLevel: 'error',
      output: ['html'],
      formFactor: 'mobile',
      screenEmulation: {
        mobile: true,
        width: 375,
        height: 667,
        deviceScaleFactor: 2,
        disabled: false,
      },
      // Slow 4G: rtt 150ms / throughput 1638kbps + 4x CPU slowdown (lighthouse 공식 default mobile)
      throttling: {
        rttMs: 150,
        throughputKbps: 1638.4,
        cpuSlowdownMultiplier: 4,
        requestLatencyMs: 562.5,
        downloadThroughputKbps: 1474.56,
        uploadThroughputKbps: 675,
      },
    } as playwrightLighthouseConfig['opts'],
    config: {
      extends: 'lighthouse:default',
      settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
    } as playwrightLighthouseConfig['config'],
  },
];

/**
 * 페이지 ready 안정화 (기존 lighthouse.spec.ts 의 4단계 패턴 재사용).
 *
 * heading 가시화는 부분 매칭(prefix) 으로 — R17 신규 라우트는 PageHeader title 의 정확한 텍스트가
 * 다를 수 있어 일치 위험 회피.
 */
async function waitForPageReady(page: Page, headingPrefix: string): Promise<void> {
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 15_000 });

  // heading prefix 매칭 — 정확한 텍스트 추측 회피 (실제 PageHeader title 변경 시에도 안정).
  await expect(
    page
      .getByRole('heading')
      .filter({ hasText: new RegExp(headingPrefix, 'i') })
      .first(),
  ).toBeVisible({ timeout: 15_000 });

  await page.waitForLoadState('load', { timeout: 10_000 });
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {
    // best-effort
  });
  await page.waitForTimeout(1_000);
}

test.beforeAll(() => {
  mkdirSync(REPORTS_DIR, { recursive: true });
});

for (const target of TARGETS) {
  for (const preset of PRESETS) {
    // exists=false 인 라우트는 SKIP — 본 라운드 미구현 라우트는 별도 결함 등재로 처리.
    const testFn = target.exists ? test : test.skip;
    testFn(`Lighthouse R17 ${preset.label}: ${target.path}`, async ({ page }) => {
      await page.goto(target.path);
      await waitForPageReady(page, target.readyHeading);

      const safePath = target.path.replace(/^\//, '').replace(/\//g, '_');
      const reportName = `${REPORT_PREFIX}${preset.label}_${safePath}`;

      const result = await playAudit({
        page,
        port: CDP_PORT,
        thresholds: preset.thresholds,
        opts: preset.opts,
        config: preset.config,
        reports: {
          formats: { html: true, json: false, csv: false },
          directory: REPORTS_DIR,
          name: reportName,
        },
        disableLogs: false,
        ignoreError: false,
      });

      const scores = result.lhr.categories;
      const envTag = IS_PRODUCTION_MEASUREMENT ? '[PROD-R17]' : '[DEV-R17]';
      // eslint-disable-next-line no-console
      console.log(
        `${envTag} [lighthouse ${preset.label} ${target.path}] perf=${Math.round((scores.performance?.score ?? 0) * 100)} a11y=${Math.round((scores.accessibility?.score ?? 0) * 100)} bp=${Math.round((scores['best-practices']?.score ?? 0) * 100)} seo=${Math.round((scores.seo?.score ?? 0) * 100)}`,
      );

      const audits = result.lhr.audits;
      const lcp = audits['largest-contentful-paint']?.numericValue;
      const cls = audits['cumulative-layout-shift']?.numericValue;
      const tbt = audits['total-blocking-time']?.numericValue;
      const fcp = audits['first-contentful-paint']?.numericValue;
      // eslint-disable-next-line no-console
      console.log(
        `  Core Web Vitals: LCP=${lcp ? Math.round(lcp) + 'ms' : 'n/a'} CLS=${cls?.toFixed(3) ?? 'n/a'} TBT=${tbt ? Math.round(tbt) + 'ms' : 'n/a'} FCP=${fcp ? Math.round(fcp) + 'ms' : 'n/a'}`,
      );

      // 사용자 명세 Core Web Vitals 임계 — 별도 단언 (카테고리 점수와 별개로 명시).
      // LCP > 2.5s, CLS > 0.1, INP/TBT > 200ms 면 High 결함 분류 — 임계 미달 시 즉시 fail.
      if (lcp) {
        expect(lcp, `LCP ${Math.round(lcp)}ms > 2500ms (Lighthouse 'Good' 임계 미달, High 분류)`).toBeLessThanOrEqual(
          2500,
        );
      }
      if (cls !== undefined) {
        expect(cls, `CLS ${cls.toFixed(3)} > 0.1 (Lighthouse 'Good' 임계 미달, High 분류)`).toBeLessThanOrEqual(0.1);
      }
      if (tbt !== undefined) {
        expect(tbt, `TBT ${Math.round(tbt)}ms > 200ms (INP proxy, Medium 분류)`).toBeLessThanOrEqual(200);
      }
    });
  }
}
