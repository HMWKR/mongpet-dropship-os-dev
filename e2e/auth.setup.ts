/**
 * 인증 셋업 — OWNER/VIEWER/OPERATOR 로 UI 로그인 후 storageState(cookie cig_access/cig_refresh)를 저장.
 *
 * 옵션 C Phase 2 (2026-05-23, 이서현 — cookie SSoT):
 *  - Phase 1 까지: localStorage `cig_token` + Authorization 헤더 → storageState.origins[*].localStorage 저장.
 *  - Phase 2 부터: HttpOnly cookie `cig_access` + `cig_refresh` → storageState.cookies 저장.
 *  - apiLogin 은 Playwright APIRequestContext 로 호출되어 브라우저 cookie jar 와 분리됨 →
 *    UI 로그인(form submit) 으로 변경. 브라우저 컨텍스트가 Set-Cookie 를 받아 storageState 에 보존.
 *
 * 다른 프로젝트(owner/viewer/operator) 가 dependency 로 이 셋업을 먼저 실행해 재로그인 없이 세션을 재사용한다.
 * UI 로그인 경로를 그대로 타므로 토큰 저장 동작 자체도 1회 검증된다.
 *
 * AUTH-STATE-ORIGIN-DRIFT 가드 (2026-05-23, 박지훈 등재 — 유지):
 *  - storageState 의 `cookies[*].domain` 이 현재 baseURL 의 host 와 일치해야 한다.
 *  - 일치하지 않으면(예: 직전 회차는 3002 인스턴스로 저장됐는데 본 회차는 3003 측정 인스턴스)
 *    storageState 가 무용지물이 됨에도 silent 통과 → 보호 라우트가 무인증으로 인지된다.
 *  - persistSession 끝 직후 자체 검증 — fail-fast.
 *
 * AUTH-SETUP-RATE-LIMIT-COLLISION 가드 (2026-05-23, 오승현 — 옵션 A 즉시 적용):
 *  - uiLoginExpectingDashboard 의 backoff 합계 = 3+8+15+20+25 = **71s** (1분 rate-limit 윈도우를 덮기 위함).
 *  - playwright.config.ts 의 글로벌 `timeout: 60_000` 과 충돌 — 윈도우 차 있으면 setup 이
 *    backoff 완주 전 spec timeout 으로 fail → 전체 의존 project(owner/viewer/operator/...) 차단.
 *  - 옵션 A (즉시): 각 setup 함수에 `test.setTimeout(120_000)` 명시 — 71s backoff + UI 단언 여유 ~50s.
 *  - 옵션 B (구조적, 별도 사이클): setup 이 rate-limit 응답(429 / X-RateLimit-Remaining 헤더) 을
 *    인지하여 윈도우 만료 후 첫 시도로 점프 → backoff 합계 가변화. 본 라운드는 의제 등재만.
 */
import { test as setup, expect, type Page } from '@playwright/test';
import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { OPERATOR, OWNER, VIEWER, uiLoginExpectingDashboard, COOKIE_ACCESS } from './helpers';

const OWNER_STATE = 'e2e/.auth/owner.json';
const VIEWER_STATE = 'e2e/.auth/viewer.json';
const OPERATOR_STATE = 'e2e/.auth/operator.json';

/**
 * storageState 의 cookie domain/host 가 현재 BE host 와 정합한지 검증.
 * 직전 회차 잔여 파일이 다른 host 로 저장됐다면 `unlinkSync` 로 무효화(다음 setup 이 재생성).
 *
 * BE host (4100) 와 FE host (3002) 가 다르지만 cookie 는 BE host (`localhost:4100` → domain=localhost) 로 발급.
 * 검증 대상은 cookie 의 domain 이 'localhost' 인지 (또는 origin host 와 일치).
 */
function ensureStorageStateCookieHost(path: string, expectedHost: string): void {
  if (!existsSync(path)) return;
  try {
    const raw = readFileSync(path, 'utf-8');
    const state = JSON.parse(raw) as { cookies?: Array<{ name: string; domain: string }> };
    const cookies = state.cookies ?? [];
    if (cookies.length === 0) {
      // 빈 cookie storageState = 이전 localStorage 시대 잔여 또는 손상 — 안전하게 삭제.
      unlinkSync(path);
      return;
    }
    // access cookie 의 domain 이 expectedHost (또는 그 sub) 와 매칭되는지.
    const accessCookie = cookies.find((c) => c.name === COOKIE_ACCESS);
    if (!accessCookie) {
      unlinkSync(path);
      return;
    }
    // localhost cookie 는 domain="localhost" 또는 ".localhost" — endsWith 매칭.
    const cookieDomain = accessCookie.domain.replace(/^\./, '');
    if (!expectedHost.endsWith(cookieDomain)) {
      unlinkSync(path);
    }
  } catch {
    try {
      unlinkSync(path);
    } catch {
      /* noop */
    }
  }
}

/** persistSession 직후 자체 검증 — 본 회차 저장한 파일이 expectedHost 의 cookie 를 포함하는지 단언. */
function assertStorageStateCookie(path: string, expectedHost: string): void {
  const raw = readFileSync(path, 'utf-8');
  const state = JSON.parse(raw) as { cookies?: Array<{ name: string; domain: string }> };
  const cookies = state.cookies ?? [];
  const accessCookie = cookies.find((c) => c.name === COOKIE_ACCESS);
  expect(
    accessCookie,
    `storageState cookie drift — ${path} 에 ${COOKIE_ACCESS} cookie 가 없습니다 ` +
      `(저장된 cookies=${cookies.map((c) => c.name).join(',')}). ` +
      `UI 로그인이 cookie 를 발급하지 못했거나 브라우저 컨텍스트가 격리되어 있을 수 있음.`,
  ).toBeTruthy();
  // domain 정합 — endsWith 매칭.
  const cookieDomain = accessCookie!.domain.replace(/^\./, '');
  expect(
    expectedHost.endsWith(cookieDomain),
    `storageState cookie host drift — ${path} cookie domain=${accessCookie!.domain}, ` +
      `expected host=${expectedHost}.`,
  ).toBeTruthy();
}

/**
 * UI 로그인 → 대시보드 도달 → storageState 저장.
 *
 * UI 경로의 form submit 으로 BE 가 Set-Cookie (cig_access / cig_refresh HttpOnly) 응답 →
 * 브라우저 컨텍스트가 자동 보관 → page.context().storageState() 가 cookies 배열로 직렬화.
 *
 * /api/auth/login rate-limit (10/min) 안전: setup 은 3회 (OWNER/VIEWER/OPERATOR) 만 호출.
 * uiLoginExpectingDashboard 내부 backoff 로 429 self-heal.
 */
async function persistSession(
  page: Page,
  creds: { email: string; password: string },
  statePath: string,
): Promise<void> {
  // AUTH-STATE-ORIGIN-DRIFT — 진입 시 직전 회차 잔여 파일이 다른 host 면 무효화.
  // BE host (cookie 발급자) 우선 — E2E_API_BASE > default 4100.
  const apiBase = process.env.E2E_API_BASE ?? 'http://localhost:4100';
  const expectedHost = new URL(apiBase).hostname;
  ensureStorageStateCookieHost(statePath, expectedHost);

  await uiLoginExpectingDashboard(page, creds);
  // cookie 가 브라우저 컨텍스트에 자동 보관됨 — storageState 직렬화 시 cookies 배열에 포함.
  await page.context().storageState({ path: statePath });

  // 저장 직후 자체 검증 — cig_access cookie 가 expectedHost 도메인으로 저장되어야 함.
  assertStorageStateCookie(statePath, expectedHost);
}

// AUTH-SETUP-RATE-LIMIT-COLLISION 가드 — 본 파일의 모든 setup 함수에 120s timeout 적용.
// 사유: uiLoginExpectingDashboard backoff 합계 71s + UI 단언 + cookie 검증 여유. 글로벌 60s 부족.
const SETUP_TIMEOUT_MS = 120_000;

setup('authenticate as OWNER', async ({ page }) => {
  setup.setTimeout(SETUP_TIMEOUT_MS);
  await persistSession(page, OWNER, OWNER_STATE);
});

setup('authenticate as VIEWER', async ({ page }) => {
  setup.setTimeout(SETUP_TIMEOUT_MS);
  await persistSession(page, VIEWER, VIEWER_STATE);
});

setup('authenticate as OPERATOR', async ({ page }) => {
  setup.setTimeout(SETUP_TIMEOUT_MS);
  await persistSession(page, OPERATOR, OPERATOR_STATE);
});
