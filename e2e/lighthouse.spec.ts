/**
 * lighthouse.spec — 보호 페이지 인증-aware Lighthouse 측정 (박지훈, 2026-05-23, 데이터 갭 #1)
 *
 * 의도:
 * - 직전 audit 에서 /login(무인증)만 실측되었던 한계 해소. owner storageState 로 인증된
 *   보호 페이지 5종(/, /sourcing, /candidates, /creative, /approval × Desktop + Mobile)을
 *   매 푸시 시 자동 측정 가능한 회귀 가드로 도구화.
 * - playwright-lighthouse 를 선택한 근거: 이미 Playwright 인프라(storageState/setup project) 가
 *   완비되어 있어 토큰 주입을 그대로 활용 가능. @lhci/cli 도 가능하지만 별도 build/serve 또는
 *   별도 인증 셋업 스크립트가 필요해 인프라 중복.
 * - 회귀 가드 임계치는 audit 권고 기준:
 *     Performance >= 80 / Accessibility >= 90 / Best Practices >= 85 / SEO >= 80
 *   (Core Web Vitals 자체 임계 LCP/CLS 는 lighthouse 카테고리 점수에 반영되므로 별도 단언은 생략 —
 *   점수가 임계 미달이면 자동으로 FAIL).
 * - 별도 project `lighthouse` 로 분리(--project=lighthouse), CI 에서는 기본 skip(메인 회귀 영향 0).
 * - lighthouse 는 CDP 포트로 같은 브라우저에 attach → storageState(owner token) 가 유지된 상태로 측정.
 *   playwright.config.ts `launchOptions.args` 에 `--remote-debugging-port=9222` 추가 필수.
 */
import { test, expect, type Page } from '@playwright/test';
import { playAudit, type playwrightLighthouseConfig } from 'playwright-lighthouse';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Lighthouse run 은 cold start + headless chromium 부팅 + audit 자체에 30~60초 소요 가능 → 페이지당 충분히.
test.setTimeout(180_000);

// CDP 포트 — playwright.config.ts launchOptions.args 와 정합(매직 고정값, 본 spec 전용).
// 별도 project 가 단일 worker 로 직렬 실행되므로 포트 충돌 위험 0(fullyParallel:false + workers:1).
const CDP_PORT = 9222;

// 결과 아티팩트 디렉토리 — .gitignore 에 등재(별도 작업).
const REPORTS_DIR = resolve(process.cwd(), '.lighthouse-reports');

/**
 * 측정 환경 분기 (2026-05-23 박지훈, PERF-MOB-MEASURE P0 해소).
 *
 * 정책:
 *  - 기본(`E2E_BASE_URL` 미설정 또는 :3002): dev server 측정 — 직전 라운드 동작 유지(회귀 0).
 *  - `LIGHTHOUSE_PROD=1` 또는 `E2E_BASE_URL` 이 :3002 가 아닌 포트(:3003 등): production 측정.
 *    - 보고서 이름 prefix `prod_` 자동 부여 → dev 보고서와 파일 충돌 회피.
 *    - 본 spec 은 baseURL 자체는 playwright.config.ts `use.baseURL` 이 결정하므로 별도 baseURL 인자 불필요.
 *  - 정하린 진단 §1 의 dev artifact(main-app.js 1.346 MB) 영향을 분리해 production 베이스라인을 확립.
 *
 * 자기합리화 0 검증:
 *  - 환경 분기를 그냥 production 이면 PASS 일 것 추정으로 묻지 않고, 보고서 prefix + 진단 표를
 *    명시 비교 가능한 형태로 보존 → 다음 라운드에서 dev vs prod 차이의 진짜 비율 분석 가능.
 */
const IS_PRODUCTION_MEASUREMENT =
  process.env.LIGHTHOUSE_PROD === '1' ||
  (process.env.E2E_BASE_URL ? !process.env.E2E_BASE_URL.includes(':3002') : false);
const REPORT_PREFIX = IS_PRODUCTION_MEASUREMENT ? 'prod_' : '';

interface LighthouseTarget {
  path: string;
  readyHeading: string;
  /** 이 페이지에서 사용할 추가 단언 — 인증된 보호 페이지는 헤딩만으로 충분(데이터 비동기는 LH 가 자체 대기). */
  authenticated: boolean;
}

// readyHeading 은 PageHeader title prop / page.tsx 직접 h2 텍스트와 1:1 정렬(2026-05-23 박지훈 교정).
// 직전 spec 의 '상품 후보' / '크리에이티브 브리프' / '승인 큐' 는 실 페이지와 불일치(셋업 결함).
const TARGETS: LighthouseTarget[] = [
  { path: '/', readyHeading: '운영자 대시보드', authenticated: true },
  { path: '/sourcing', readyHeading: '소싱 실행', authenticated: true },
  { path: '/candidates', readyHeading: '소싱 후보', authenticated: true },
  { path: '/creative', readyHeading: 'Creative Studio', authenticated: true },
  { path: '/approval', readyHeading: '승인 대기', authenticated: true },
];

interface FormFactorPreset {
  label: 'desktop' | 'mobile';
  thresholds: NonNullable<playwrightLighthouseConfig['thresholds']>;
  opts: playwrightLighthouseConfig['opts'];
  config: playwrightLighthouseConfig['config'];
}

/**
 * Desktop / Mobile 두 form factor 의 lighthouse 옵션.
 *
 * Desktop: throttling 거의 없음(LAN 수준), 임계 약간 더 엄격.
 * Mobile: 4G throttle + 4x CPU slowdown(공식 default), 임계 조금 완화하지만 동일 카테고리 강제.
 */
const PRESETS: FormFactorPreset[] = [
  {
    label: 'desktop',
    thresholds: { performance: 80, accessibility: 90, 'best-practices': 85, seo: 80 },
    opts: {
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
    } as playwrightLighthouseConfig['opts'],
    config: {
      extends: 'lighthouse:default',
      settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
    } as playwrightLighthouseConfig['config'],
  },
  {
    label: 'mobile',
    thresholds: { performance: 80, accessibility: 90, 'best-practices': 85, seo: 80 },
    opts: {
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
      // Lighthouse 공식 default mobile throttle (4G + 4x CPU slowdown)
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
 * 페이지 ready 단언 — lighthouse 가 측정을 시작하기 전 페이지가 데이터 페치 완료 + 실제 LCP element
 * 가시화 상태인지 확인 (PERF-MOB-LCP-WAIT P1 해소 옵션 B, 2026-05-23 박지훈).
 *
 * 4단계 안정화:
 *  1. ProtectedShell `<main>` landmark 가시화 → AuthGuard CSR 게이트 통과 + 보호 레이아웃 마운트 신호.
 *  2. PageHeader 의 페이지별 실제 LCP element(heading) 가시화 → AuthGuard placeholder/login chunk 의
 *     h1("MongPet CIG OS") 이 LCP 로 잡히지 않도록, 보호 페이지의 실제 콘텐츠가 paint 된 시점 대기.
 *  3. `networkidle` 대기 → React Query refetch / 폰트 / 후행 chunk 안정화 (lighthouse 의 내부 reload
 *     이후 LCP candidate 가 변동하는 race 회피). timeout 10s — 백그라운드 polling spec 이 없어 도달 가능.
 *  4. 후속 짧은 idle(500ms) → 측정 시작 직전 메인 스레드 안정화 (lighthouse 의 cold profile 캡처와 분리).
 *
 * 옵션 B 의 핵심: spec 단의 대기 강화만으로 측정 정합성 회복. AuthGuard 자체(옵션 A) 나
 * middleware 라우트 가드(옵션 C) 같은 아키텍처 변경 없이 회귀 위험 0.
 */
async function waitForPageReady(page: Page, heading: string): Promise<void> {
  // 1. 보호 페이지 한정 spec 이라 항상 ProtectedShell 의 <main> 존재 — landmark 가시화로 베이스 안정성 확보.
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 15_000 });

  // 2. 페이지별 실제 LCP element 가시화 — 보호 페이지의 진짜 콘텐츠가 paint 된 시점.
  //    AuthGuard CSR race 가 잠시 노출하는 login chunk h1 이 측정되는 결함 회피의 핵심.
  await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible({ timeout: 15_000 });

  // 3. `load` + networkidle(best-effort) — 네트워크 안정화 시도.
  //    - production build 에서 `_rsc=` prefetch 등으로 networkidle 도달이 가끔 지연되는 사실을
  //      [검증됨] (10s timeout 도달 사례). 따라서 networkidle 은 best-effort: timeout 시 swallow.
  //    - `load` 는 동기 리소스 + DOMContentLoaded 보장 → LCP candidate stabilization 의 필요조건 충족.
  //    - 사용자 명세(2026-05-23) 의 networkidle 의도는 보존하되, prod 환경 호환을 위해 graceful.
  await page.waitForLoadState('load', { timeout: 10_000 });
  await page
    .waitForLoadState('networkidle', { timeout: 5_000 })
    .catch(() => {
      // best-effort — prod RSC prefetch/idle keepalive 로 networkidle 미달 가능. 다음 단계로 진행.
    });

  // 4. 짧은 추가 idle — lighthouse 의 첫 reload 사이클에서 meta + 폰트 + LCP candidate 안정화.
  //    1000ms = lighthouse 내부 reload 후 첫 paint 안정화에 충분 (Playwright 공식 권고 500~1000ms).
  await page.waitForTimeout(1_000);
}

test.beforeAll(() => {
  mkdirSync(REPORTS_DIR, { recursive: true });
});

for (const target of TARGETS) {
  for (const preset of PRESETS) {
    test(`Lighthouse ${preset.label}: ${target.path}`, async ({ page }) => {
      await page.goto(target.path);
      await waitForPageReady(page, target.readyHeading);

      // 보고서 이름 — 경로 슬래시를 안전하게 치환. production 측정은 prod_ prefix 로 분리.
      const safePath = target.path === '/' ? 'root' : target.path.replace(/^\//, '').replace(/\//g, '_');
      const reportName = `${REPORT_PREFIX}${preset.label}_${safePath}`;

      // playAudit 는 thresholds 미달 시 throw → 회귀 가드. 보고서는 HTML 로만 보존(크기 절감).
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
        // 점수가 임계 미달이어도 결과는 받아오되 throw 는 playAudit 내부에서 실행 → ignoreError:false 유지(기본값).
        ignoreError: false,
      });

      // 점수 콘솔 출력 (인사이트 수집용). production 측정 시 [PROD] 마커로 dev 결과와 즉시 구분.
      const scores = result.lhr.categories;
      const envTag = IS_PRODUCTION_MEASUREMENT ? '[PROD]' : '[DEV]';
      // eslint-disable-next-line no-console
      console.log(
        `${envTag} [lighthouse ${preset.label} ${target.path}] perf=${Math.round((scores.performance?.score ?? 0) * 100)} a11y=${Math.round((scores.accessibility?.score ?? 0) * 100)} bp=${Math.round((scores['best-practices']?.score ?? 0) * 100)} seo=${Math.round((scores.seo?.score ?? 0) * 100)}`,
      );

      // Core Web Vitals 보조 보고 — LCP / CLS / TBT (단언은 카테고리 점수에 위임).
      const audits = result.lhr.audits;
      const lcp = audits['largest-contentful-paint']?.numericValue;
      const cls = audits['cumulative-layout-shift']?.numericValue;
      const tbt = audits['total-blocking-time']?.numericValue;
      // eslint-disable-next-line no-console
      console.log(
        `  Core Web Vitals: LCP=${lcp ? Math.round(lcp) + 'ms' : 'n/a'} CLS=${cls?.toFixed(3) ?? 'n/a'} TBT=${tbt ? Math.round(tbt) + 'ms' : 'n/a'}`,
      );
    });
  }
}
