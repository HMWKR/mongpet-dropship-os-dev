/**
 * Playwright E2E 설정 — MongPet CIG OS 운영자 콘솔.
 *
 * - MCP 수동 검증 happy-path 를 재현 가능한 자동 스펙으로 코드화 (audit §16).
 * - FE(3002)/BE(4100) 는 이미 가동 중이라고 가정한다(reuseExistingServer). webServer 미기동.
 * - 인증은 e2e/auth.setup.ts 가 OWNER/VIEWER 토큰을 localStorage(cig_token)에 심어
 *   storageState 로 저장 → 각 스펙이 재로그인 없이 재사용(멱등·고속).
 */
import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3002';

export default defineConfig({
  testDir: './e2e',
  // 멱등성 우선 — 상태(승인/결정) 변경 스펙이 서로 간섭하지 않도록 직렬 실행.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // SPEC-RATE-LIMIT-COLLISION 풀이 (2026-05-24 오승현 R6):
  //   helpers.ts BACKOFF_TOTAL_MS (71s — seedBrief/retry429/uiLoginExpectingDashboard 합계) 가
  //   이전 글로벌 60_000 을 초과 → 7 spec 에 단발 `test.setTimeout(150_000)` 적용 상태였음.
  //   구조적 해소: 글로벌을 120_000 으로 상향 → 새 spec 작성 시 누락 위험 0.
  //   spec 단 명시(150_000 등)는 명시적 의도 가시화용으로 유지(Playwright 가 큰 값 사용 — 중복 무해).
  //   actionTimeout/navigationTimeout 은 그대로(15s/20s) — hang 결함은 기존처럼 빠르게 fail.
  timeout: 120_000,
  expect: { timeout: 10_000 },

  // DEV-STALE-CHUNK-RECURRENT 차단 (박지훈 R6, 2026-05-24):
  // - default: FE :3002 헬스체크만 (30s timeout). 기존 사용자 dev:fe 재사용 흐름 유지.
  // - PLAYWRIGHT_BOOT_DEV=1: hard-reset (kill :3002 → .next 정리 → dev:fe spawn → 60s health wait).
  // - PLAYWRIGHT_BOOT_DEV=skip: 헬스체크조차 생략 (수동 검증 / 외부 mock 환경).
  // 사용 가이드: stale 누적 의심 시 `PLAYWRIGHT_BOOT_DEV=1 npx playwright test --project=owner` 호출.
  globalSetup: './e2e/global-setup.ts',

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },

  projects: [
    // 1) 인증 셋업 — OWNER/VIEWER storageState 생성 (다른 프로젝트의 dependency)
    { name: 'setup', testMatch: /auth\.setup\.ts/ },

    // 2) 인증 플로우 스펙 — storageState 없이 클린 상태에서 직접 로그인/로그아웃 검증
    {
      name: 'auth',
      testMatch: /auth\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },

    // 3) OWNER 세션 기반 데스크톱 기능 스펙
    //
    // 모바일 전용 스펙(mobile-drawer)은 데스크톱에서 햄버거가 md:hidden 으로 숨겨져 있어
    // 실행 시 fail 한다 → testIgnore 로 분리하고 mobile-owner 프로젝트가 전담.
    // operator 스펙은 OPERATOR storageState 전용이라 owner 프로젝트에서 제외.
    // a11y/lighthouse 스펙은 별도 project 로 분리(--project 명시 시에만 실행) → 메인 회귀 영향 0.
    {
      name: 'owner',
      // LIGHTHOUSE-LOGIN-PROJECT-MISMATCH 풀이 (박지훈 R7, 2026-05-24):
      //   `lighthouse-login-r4\.spec\.ts` 가 testIgnore 누락으로 owner 프로젝트 실행 시 1건 did-not-run
      //   ("Test in another project" 경고). 별도 `lighthouse-login` project 전담이라 owner 에서 제외.
      //   lighthouse.spec.ts 와 동일 정책으로 명시 — 새 lighthouse spec 추가 시 동일 패턴 유지.
      testIgnore: [
        /auth\.spec\.ts/,
        /auth\.setup\.ts/,
        /rbac\.spec\.ts/,
        /mobile-drawer\.spec\.ts/,
        /operator\.spec\.ts/,
        /a11y\.spec\.ts/,
        /lighthouse\.spec\.ts/,
        /lighthouse-login-r4\.spec\.ts/,
        // 박지훈 R17-4 (2026-05-24): 신규 lighthouse-r17 spec 도 전용 project 전담 → owner 제외.
        /lighthouse-r17\.spec\.ts/,
        // 박지훈 R25-3 (2026-05-24): sidebar-rbac / chart-a11y 도 전용 project 전담 → owner 제외.
        /sidebar-rbac\.spec\.ts/,
        /chart-a11y\.spec\.ts/,
        // 박지훈 R33-B (2026-05-26): R31/R32 a11y fix 회귀 가드 — 전용 project 전담.
        /r31-r32-a11y-regression\.spec\.ts/,
      ],
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
    },

    // 4) VIEWER 세션 기반 RBAC 스펙
    {
      name: 'viewer',
      testMatch: /rbac\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/viewer.json',
      },
    },

    // 4b) OPERATOR 세션 기반 RBAC 스펙 — 중간 권한(생성·실행 OK, 최종 승인·삭제 차단)
    //
    // 시드는 OWNER 토큰 재사용(OPERATOR 도 candidate/brief/asset/post 생성은 가능하지만,
    // VIEWER 와 일관성·rate-limit 안전을 위해 owner 토큰으로 시드 → OPERATOR 세션으로 검증).
    {
      name: 'operator',
      testMatch: /operator\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/operator.json',
      },
    },

    // 5) OWNER 세션 + iPhone 13 뷰포트 — 모바일 드로어 (A11Y-15) 전용
    //
    // iPhone 13 디바이스 프리셋(390×844, isMobile, hasTouch) 을 채택하되 엔진은 Chromium 으로 고정
    // (devices['iPhone 13'] 기본은 WebKit 엔진). 이유: (a) WebKit 별도 설치 의존을 피하고
    // 기존 setup/owner 프로젝트와 동일한 Chromium 빌드를 재사용 → 환경 일관성 ↑, (b) 본 스펙은
    // md:hidden/md:block · aria 상태 · 키보드 트랩을 검증하므로 엔진별 차이가 없음(뷰포트만 결정 요인).
    // 향후 Safari-특화 회귀가 필요해질 때만 WebKit 으로 전환.
    {
      name: 'mobile-owner',
      testMatch: /mobile-drawer\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['iPhone 13'],
        browserName: 'chromium',
        defaultBrowserType: 'chromium',
        storageState: 'e2e/.auth/owner.json',
      },
    },

    // 6) axe-core 자동 접근성 검증 — OWNER storageState 재사용, /login 은 spec 내부에서 토큰 클리어.
    //    별도 project 분리 → 메인 회귀 영향 0. 실행: npx playwright test --project=a11y
    {
      name: 'a11y',
      testMatch: /a11y\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
    },

    // 7) Lighthouse 보호 페이지 측정 — OWNER storageState 재사용 + CDP 9222 attach.
    //    --remote-debugging-port 인자로 같은 브라우저에 lighthouse 가 attach → 토큰 유지된 채 측정.
    //    별도 project 분리 → 메인 회귀 영향 0. 실행: npx playwright test --project=lighthouse
    //    headless=new 는 lighthouse 공식 권장(legacy headless 는 CDP 안정성 ↓).
    {
      name: 'lighthouse',
      testMatch: /lighthouse\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
        launchOptions: {
          args: ['--remote-debugging-port=9222'],
        },
      },
    },

    // 8) Lighthouse /login 단발 측정 (무인증) — 박지훈 2026-05-23 옵션 C Phase 3 검증.
    //    PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 우회: /login 은 무인증 진입이라 secure cookie
    //    저장 거부와 무관 → localhost HTTP 에서도 의미 있는 측정 가능.
    //    setup dependency 없음 (storageState 불필요).
    {
      name: 'lighthouse-login',
      testMatch: /lighthouse-login-r4\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--remote-debugging-port=9223'],
        },
      },
    },

    // 9) Lighthouse R17 신규 라우트 7종 측정 — 박지훈 2026-05-24 R17-4.
    //    /analytics, /sourcing-requests, /sourcing-requests/new, /candidates/winning,
    //    /ads-spy, /image-search, /rights-review — 보호 라우트라 OWNER storageState 재사용 + CDP 9224.
    //    (R18-2 김하은 URL 정합: /admin/candidates/winning → /candidates/winning)
    //    실행: npx playwright test --project=lighthouse-r17
    {
      name: 'lighthouse-r17',
      testMatch: /lighthouse-r17\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
        launchOptions: {
          args: ['--remote-debugging-port=9224'],
        },
      },
    },

    // 10) sidebar-rbac (박지훈 R25-3, 2026-05-24) — 4 역할 × 사이드바 가시화 매트릭스.
    //
    //   매트릭스 spec 의 4 test 각각 다른 역할 storageState 필요 → 매트릭스 project 4종 분리.
    //   - sidebar-rbac-owner    : owner.json   → 시나리오 1 (OWNER 모든 메뉴 가시)
    //   - sidebar-rbac-admin    : owner.json   → 시나리오 2 (in-spec ADMIN 시드 + UI 로그인 — owner 토큰으로 register)
    //   - sidebar-rbac-operator : operator.json → 시나리오 3 (OPERATOR 비-APPROVER 매트릭스)
    //   - sidebar-rbac-viewer   : viewer.json  → 시나리오 4 (VIEWER 비-APPROVER 매트릭스)
    //
    //   각 project 는 testMatch + grep 으로 spec 의 4 test 중 1건만 실행. 회귀 가드 1 cell 변경에 1 fail.
    //   실행: npx playwright test --project=sidebar-rbac-owner --project=sidebar-rbac-admin \
    //           --project=sidebar-rbac-operator --project=sidebar-rbac-viewer
    {
      name: 'sidebar-rbac-owner',
      testMatch: /sidebar-rbac\.spec\.ts/,
      grep: /OWNER 사이드바/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
    },
    {
      name: 'sidebar-rbac-admin',
      testMatch: /sidebar-rbac\.spec\.ts/,
      grep: /ADMIN 사이드바/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        // owner storageState 로 진입 → spec 내부에서 register API 로 ADMIN 시드 + UI 로그인 → cookie 교체.
        storageState: 'e2e/.auth/owner.json',
      },
    },
    {
      name: 'sidebar-rbac-operator',
      testMatch: /sidebar-rbac\.spec\.ts/,
      grep: /OPERATOR 사이드바/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/operator.json',
      },
    },
    {
      name: 'sidebar-rbac-viewer',
      testMatch: /sidebar-rbac\.spec\.ts/,
      grep: /VIEWER 사이드바/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/viewer.json',
      },
    },

    // 11) chart-a11y (박지훈 R25-3, 2026-05-24, R24-4 정하린 의제) — 14 차트 a11y 회귀.
    //    OWNER storageState (모든 페이지 진입 가능) — meter/progressbar/img a11y 매트릭스 단언.
    //    실행: npx playwright test --project=chart-a11y
    {
      name: 'chart-a11y',
      testMatch: /chart-a11y\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
    },

    // 12) R31/R32 a11y fix 회귀 가드 (박지훈 + 윤지아 R33-B, 2026-05-26).
    //    Skip Link / reduced-motion / Pretendard / 차트 sr-only / Touch 44×44 / z-index / dark mode / Tooltip 8 영역 회귀.
    //    OWNER storageState — 모든 보호 페이지 진입. 별도 project 분리 → 메인 회귀 영향 0.
    //    실행: npx playwright test --project=r31-r32-a11y
    {
      name: 'r31-r32-a11y',
      testMatch: /r31-r32-a11y-regression\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/owner.json',
      },
    },
  ],
});
