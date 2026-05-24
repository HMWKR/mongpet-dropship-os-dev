/**
 * E2E 공용 헬퍼 — 콘솔 에러 가드, API 로그인, 토큰 시드, 멱등 데이터 생성.
 *
 * 옵션 C Phase 2 (2026-05-23, 이서현 — cookie SSoT):
 *  - storageState 형태: localStorage `cig_token` → HttpOnly cookie `cig_access` + `cig_refresh`.
 *  - 시드 API 호출(예: brand-guides.spec 의 BE seed) 은 BE backwards-compat 헤더 fallback 동안 유지 →
 *    `tokenFromState` 가 cookie 에서 access token 값을 추출해 `Authorization: Bearer` 헤더로 사용.
 *  - backwards-compat 헤더 fallback 제거 PR 머지 후에는 시드 API 도 cookie 기반(request.newContext + cookies)
 *    으로 전환 의제.
 *
 * 설계 원칙(오승현):
 * - 멱등성: 스펙은 기존 데이터에 의존하지 않고 BE API 로 자체 생성/조회한다.
 * - 재현성: getByRole/getByLabel 우선(접근성 레이블 기반), 하드코딩 텍스트 최소화.
 * - web-first assertion: 명시적 sleep 금지, expect().toBeVisible 등으로 자동 대기.
 */
import { readFileSync } from 'node:fs';
import { type Page, type APIRequestContext, expect } from '@playwright/test';

// Phase 2: cookie 기반 — BE auth-cookies.ts 의 dev 이름과 정합 (production 은 `__Host-` prefix).
// E2E 는 항상 dev (NODE_ENV != production) 에서 실행되므로 dev 이름 고정.
export const COOKIE_ACCESS = 'cig_access';
export const COOKIE_REFRESH = 'cig_refresh';
export const API_BASE = process.env.E2E_API_BASE ?? 'http://localhost:4100';

export const OWNER = { email: 'owner@mongpet.test', password: 'changeme123' };
export const VIEWER = { email: 'viewer@mongpet.test', password: 'viewer12345' };
export const OPERATOR = { email: 'operator@mongpet.test', password: 'operator12345' };

/**
 * 무시 가능한 콘솔 노이즈(앱 결함 아님).
 * - favicon/소스맵/React DevTools/HMR: 개발 모드 노이즈.
 * - "Failed to load resource: ... status of 4xx/5xx": 브라우저가 자동 기록하는 네트워크 응답 로그.
 *   이는 앱이 의도적으로 호출하고 graceful 하게 처리(한국어 alert 노출 + 무크래시)하는
 *   에러 응답에 항상 동반된다. 앱이 throw 한 예외(pageerror)나 앱 코드의 console.error 가 아니므로
 *   "치명 에러"가 아니다. (resilience/auth 스펙은 alert 노출·무크래시를 별도로 단언한다.)
 * - "Failed to fetch RSC payload ... Falling back to browser navigation": Next.js 14 dev 모드에서
 *   동적 라우트 첫 진입 시 RSC 페이로드 fetch 가 transient 로 실패하면 Next.js 가 즉시 full browser
 *   navigation 으로 self-heal 하는 정상 경로다(production 빌드에선 미발생). 앱 결함이 아니다.
 *   E2E 는 라우트 변경 후 URL/헤딩 단언으로 self-heal 결과를 검증하므로 가드 노이즈만 분리.
 */
const IGNORABLE = [
  /favicon/i,
  /\.map\b/i,
  /Download the React DevTools/i,
  /\[Fast Refresh\]/i,
  /webpack-hmr|_next\/webpack/i,
  /Failed to load resource: the server responded with a status of \d{3}/i,
  /Failed to fetch RSC payload.*Falling back to browser navigation/i,
];

function isIgnorable(text: string): boolean {
  return IGNORABLE.some((re) => re.test(text));
}

/**
 * 콘솔 치명 에러 수집기. 각 스펙 beforeEach 에서 부착 → afterEach 에서 errors 0 단언.
 * console.error + pageerror(uncaught) 둘 다 수집. favicon 류는 제외.
 */
export function attachConsoleGuard(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (isIgnorable(text)) return;
    errors.push(`[console.error] ${text}`);
  });
  page.on('pageerror', (err) => {
    const text = err.message ?? String(err);
    if (isIgnorable(text)) return;
    errors.push(`[pageerror] ${text}`);
  });
  return errors;
}

/**
 * setup 이 저장한 storageState 파일에서 cig_access cookie 의 JWT 토큰 값을 읽어 반환.
 *
 * Phase 2: 시드 API 호출(BE backwards-compat 헤더 fallback 동안) 에 `Authorization: Bearer` 헤더로 사용.
 * cookie HttpOnly 라 브라우저에서는 JS 접근 불가하지만, storageState 파일에서는 평문으로 직렬화되어 있음
 * (Playwright 내부 저장 — E2E 환경 전용, 운영 환경 노출 0).
 *
 * ⚠️ BE /api/auth/login 은 max 10/min(IP) rate-limit 가 있어, 스펙마다 재로그인하면
 *   전체 스위트 반복 실행 시 429 로 flaky 해진다(검증됨). 기능 스펙은 이미 setup 의 cookie 를
 *   storageState 로 공유하므로, API 시드(헤더 Authorization)에도 같은 토큰을 재사용해
 *   로그인 호출을 0 으로 만든다(멱등·rate-limit 안전).
 *
 * **R18-3 (송민호, 2026-05-24)** — WALK-SUITE-RATE-LIMIT-CASCADE 해소 강화.
 *   박지훈 R17-4 발견: playwright owner 16 FAIL 다수가 rate-limit 429 누적. 본 함수는 매 호출마다
 *   storageState 파일을 disk read — 16 tests × 5+ 호출 = 80+ disk read 누적. worker-level 인메모리 캐싱
 *   추가하여 disk I/O 최소화 + 동일 토큰 재사용 보장 (BE rate-limit 1 IP 한도 도달 시드 회피).
 *
 *   캐싱 무효화: process exit 시 자동 (worker scope). storageState 파일이 갱신되면 (auth setup
 *   재실행) 다음 worker 재기동 시 자동 반영. 캐시 stale 위험 0 — playwright worker 가 setup 후 한
 *   라운드만 실행하고 종료하기 때문.
 *
 * **R20-4 (송민호, 2026-05-24)** — tokenFromState 강화 (동시성 안전성 + 만료 처리).
 *   강화 3축:
 *     ① **동시성 안전성**: Map<role, token> 은 worker 단위 격리 (playwright worker = process)
 *        → 다중 worker 가동 시 각 worker 가 독립 캐시. 캐시 충돌/race 위험 0.
 *        Map.set() 자체는 V8 atomic — race 발생해도 동일 토큰 (storageState 파일 단일 소스).
 *     ② **만료 처리**: JWT payload.exp 디코드하여 만료 시 캐시 무효화 + storageState 재읽기.
 *        재읽기 후에도 만료면 throw — 호출자는 setup 재실행 또는 apiLogin 직접 호출 fallback.
 *        만료 감지 기준: payload.exp <= now() + 5초 (5초 안전 마진 — 호출 사이 expiry race 회피).
 *     ③ **E2E rateLimitMax=0 ENV 우회 정합**: BE 의 `RATE_LIMIT_MAX=0` 우회 시 본 캐싱 효과 0
 *        (rate-limit 자체 비활성). 그래도 disk I/O 최소화는 그대로 유효 — 회귀 안전.
 */
const tokenCache = new Map<string, string>();

/** JWT payload 의 만료 시각 (epoch seconds) 추출. 디코드 실패 시 0 반환 (만료된 것으로 취급). */
function jwtExpFromToken(token: string): number {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return 0;
    // JWT payload 는 base64url — Node Buffer 가 padding 없이도 처리 가능.
    const payloadJson = Buffer.from(parts[1], 'base64').toString('utf-8');
    const payload = JSON.parse(payloadJson) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp : 0;
  } catch {
    return 0;
  }
}

export function tokenFromState(role: 'owner' | 'viewer' | 'operator'): string {
  const cached = tokenCache.get(role);
  const nowSec = Math.floor(Date.now() / 1000);
  // 5초 안전 마진 — 호출 사이 expiry race 회피.
  const EXP_MARGIN_SEC = 5;
  if (cached && jwtExpFromToken(cached) > nowSec + EXP_MARGIN_SEC) {
    return cached;
  }
  // 캐시 무효화 — 만료 또는 미존재.
  tokenCache.delete(role);

  const path = `e2e/.auth/${role}.json`;
  const state = JSON.parse(readFileSync(path, 'utf-8')) as {
    cookies?: Array<{ name: string; value: string }>;
  };
  const cookies = state.cookies ?? [];
  const accessCookie = cookies.find((c) => c.name === COOKIE_ACCESS);
  if (!accessCookie?.value) {
    throw new Error(`${path} 에 ${COOKIE_ACCESS} cookie 가 없습니다 (setup 미실행?)`);
  }
  // 디스크 토큰도 만료된 경우 — 호출자에게 명시 에러 (setup 재실행 또는 apiLogin fallback).
  const exp = jwtExpFromToken(accessCookie.value);
  if (exp > 0 && exp <= nowSec + EXP_MARGIN_SEC) {
    throw new Error(
      `${path} 의 ${COOKIE_ACCESS} 토큰이 만료됨 (exp=${exp}, now=${nowSec}). auth setup 재실행 필요.`,
    );
  }
  tokenCache.set(role, accessCookie.value);
  return accessCookie.value;
}

/**
 * BE 로그인 → JWT 토큰 반환. setup/UI 전용(rate-limit 주의 — 기능 스펙은 tokenFromState 사용).
 * 429(rate-limit, max 10/min) 는 transient 로 보고 짧은 backoff 후 재시도(스위트 반복 안전).
 *
 * Phase 2: APIRequestContext 의 cookie 는 브라우저 컨텍스트와 분리되어 storageState 에 반영 안 됨.
 * UI 로그인이 storageState 발급 경로 — 본 함수는 backwards-compat 동안 헤더 fallback 시드용으로만 유지.
 */
export async function apiLogin(
  request: APIRequestContext,
  creds: { email: string; password: string },
): Promise<string> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await request.post(`${API_BASE}/api/auth/login`, { data: creds });
    lastStatus = res.status();
    if (res.ok()) {
      const token = (await res.json())?.data?.token as string | undefined;
      expect(token, '토큰 누락').toBeTruthy();
      return token!;
    }
    if (lastStatus !== 429) break; // 429 외 오류는 즉시 실패
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw new Error(`로그인 실패(status=${lastStatus})`);
}

/** UI 로그인 — auth.spec 에서 실제 폼 제출 플로우를 검증할 때 사용(틀린 비번 케이스 포함).
 *
 * R21-2 (박지훈, 2026-05-24): hydration 대기 강화.
 *  - dev mode 첫 컴파일 후 main-app.js (1.3MB) 다운로드 + 평가가 늦을 때
 *    button click 이 React event handler binding 전에 발화 → BE POST 안 됨 → 로그인 페이지 잔존.
 *  - 해결: page.goto 직후 button 이 enabled 상태인지 expect 로 대기 → 클릭 안전.
 *  - 사용자 fillable / button disabled state 두 단계 검증.
 */
export async function uiLogin(
  page: Page,
  creds: { email: string; password: string },
): Promise<void> {
  await page.goto('/login');
  // hydration 완료 대기 — input editable + button enabled 까지 확인 (둘 다 React event binding 완료 신호).
  const emailInput = page.getByLabel('이메일');
  const passwordInput = page.getByLabel('비밀번호');
  const submitButton = page.getByRole('button', { name: '로그인' });
  await expect(emailInput).toBeEditable({ timeout: 15_000 });
  await expect(passwordInput).toBeEditable({ timeout: 5_000 });
  await expect(submitButton).toBeEnabled({ timeout: 5_000 });
  await emailInput.fill(creds.email);
  await passwordInput.fill(creds.password);
  await submitButton.click();
}

/**
 * 성공을 기대하는 UI 로그인 — 대시보드 도달까지 검증.
 *
 * /api/auth/login 의 429(rate-limit, 10/min) 가 스위트 반복 시 transient 로 떠도
 * 짧은 backoff 후 폼을 재제출해 self-heal 한다(올바른 자격증명 케이스 전용).
 */
export async function uiLoginExpectingDashboard(
  page: Page,
  creds: { email: string; password: string },
): Promise<void> {
  // rate-limit 윈도우(1분)를 완전히 덮는 backoff — 스위트 연속 실행으로 윈도우가
  // 포화돼도 윈도우 만료 후 반드시 self-heal 한다(보안 control 을 hammering 하지 않고 대기).
  const backoffMs = [3000, 8000, 15000, 20000, 25000];
  for (let attempt = 0; attempt <= backoffMs.length; attempt += 1) {
    await uiLogin(page, creds);
    const dashboard = page.getByRole('heading', { name: '운영자 대시보드' });
    const alert = page.locator('p[role="alert"]');
    await expect(dashboard.or(alert)).toBeVisible();
    if (await dashboard.isVisible()) return;
    if (attempt < backoffMs.length) await page.waitForTimeout(backoffMs[attempt]);
  }
  // 모든 재시도 후에도 미도달 → 명확히 실패(원인 노출).
  await expect(page.getByRole('heading', { name: '운영자 대시보드' })).toBeVisible();
}

/**
 * Node fetch 기반 raw BE 호출 — storageState cookie 격리.
 *
 * Phase 2 (2026-05-23): Playwright APIRequestContext (`request` fixture) 는 brower context 의
 * storageState cookie 를 자동 송신한다. BE extractToken 이 cookie 우선이므로, viewer/operator
 * project 의 storageState (viewer cookie) 가 OWNER Authorization 헤더보다 우선되어 403 노출.
 *
 * 해결: 시드 API 호출은 Node `fetch` (Playwright context 외부) 로 호출 → cookie jar 0 →
 * Authorization 헤더만 송신 → BE 가 cookie 없으니 헤더 fallback (backwards-compat) → OWNER 권한 처리.
 *
 * backwards-compat 헤더 fallback 이 BE 에서 제거되면 본 함수도 cookie 시드 (예: fetch options.headers
 * 에 `Cookie: cig_access=...`) 로 전환 필요. 의제 등재.
 */
export type RawResponse = {
  ok: () => boolean;
  status: () => number;
  json: () => Promise<unknown>;
};

/**
 * Phase 2 시드 헬퍼 — Playwright APIRequestContext 우회용 Node fetch 래퍼.
 *
 * 시그니처는 APIRequestContext 응답과 호환되는 메소드 스타일 (`ok()`, `status()`) 로 통일 —
 * spec 의 기존 패턴(`res.ok()`, `res.status()`) 을 그대로 사용할 수 있도록.
 */
export async function rawFetch(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  token: string,
  body?: unknown,
  retries = 1,
): Promise<RawResponse> {
  // R13-1 (2026-05-24) WALK-SUITE-CONCURRENT-FETCH-TRANSIENT 해소.
  //   Node 20 native fetch 가 walk 11 tests 일괄 실행 시 `TypeError: fetch failed
  //   [cause]: AggregateError` 로 fail (Windows + 가동 BE :4100 부하 누적 시 connection
  //   reuse 실패 추정). 단독 재실행 100% PASS. retry-on-network-error 1회로 흡수.
  //
  //   기존 retry429 는 HTTP status 4xx/429 한정 — fetch 자체가 throw 하는 네트워크 fail
  //   은 즉시 throw 됨. 본 함수 단에서 1회 재시도 + 100ms 짧은 sleep 으로 transient 흡수.
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return {
      ok: () => res.ok,
      status: () => res.status,
      json: () => res.json() as Promise<unknown>,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const cause = (err as { cause?: unknown })?.cause;
    const isTransientNetwork =
      msg.includes('fetch failed') ||
      msg.includes('AggregateError') ||
      msg.includes('ECONNRESET') ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('ECONNREFUSED') ||
      cause !== undefined;
    if (retries > 0 && isTransientNetwork) {
      await new Promise((r) => setTimeout(r, 100));
      return rawFetch(method, path, token, body, retries - 1);
    }
    throw err;
  }
}

/**
 * 멱등 소싱 실행 생성 — BE API 로 run 1건 + 후보 생성(mock 어댑터, 동기 SUCCEEDED).
 *
 * ⚠️ mock 어댑터(wholesale-adapter.ts)는 keyword 를 fixture title 의 substring 으로 필터한다.
 *   따라서 후보를 확실히 생성하려면 keyword 를 생략하고 categoryPath 프리픽스(['DOG','APPAREL'])만
 *   사용한다 — DG-1001(WINTER)/OC-2001(KNIT) 가 매칭되어 후보 ≥1 보장. 멱등성은 run row 가
 *   매 POST 마다 새 UUID 로 생성되므로 keyword 고유화 없이도 충족된다.
 *
 * @param label run 식별용 로그 라벨(검색 필터 아님 — searchIntent 미전달).
 * @param seedTag (옵션) 시드 격리 태그 — searchIntent.keyword 에 `[tag]` 접두로 삽입되어
 *   `cleanupSourcingRunsBySeedTag(token, tag)` 가 startsWith 매칭으로 일괄 정리 가능.
 *   ⚠️ mock 어댑터가 keyword 를 substring 매칭하므로 `[tag]` 만 있는 keyword 는 fixture title
 *   (예: "강아지 패딩 (도매매)") 과 매칭 안 됨 → 후보 0건이 됨. 본 헬퍼는 keyword 가 아닌
 *   searchIntent 의 `_seedTag` 패스스루 필드에 태그를 넣고, categoryPath 만으로 후보를 생성한다.
 *   passthrough z.object 가 추가 필드를 보존하므로 BE 가 그대로 searchIntent jsonb 에 저장 →
 *   cleanupSourcingRunsBySeedTag 가 JSON 필드로 매칭. mock 후보 매칭과 cleanup 격리를 분리.
 *
 * @returns { runId, candidateId } — 첫 후보 ID 포함(없으면 candidateId 빈 문자열).
 *
 * Phase 2: `request` 파라미터는 시그니처 보존용 (backwards-compat) — 내부적으로 Node fetch 사용.
 */
export async function seedSourcingRun(
  _request: APIRequestContext,
  token: string,
  _label: string,
  seedTag?: string,
): Promise<{ runId: string; candidateId: string }> {
  const searchIntent: Record<string, unknown> = { categoryPath: ['DOG', 'APPAREL'] };
  if (seedTag) {
    // searchIntent.keyword 에 `[tag]` 접두 + 도메인 substring 보존:
    //   mock 어댑터가 keyword=`[tag] 강아지` 를 fixture title("강아지 패딩 (도매매)") 의
    //   substring 으로 검사하면 매칭 실패(전체 문자열 substring 검사) → 후보 0건이 된다.
    //   해결: seedTag 는 searchIntent.keyword 가 아니라 searchIntent.seedTag (passthrough 필드)
    //   로 보존 → BE jsonb 에 그대로 저장 → cleanup 이 GET 응답의 searchIntent.seedTag 로 매칭.
    //   keyword 자체는 비워둬 categoryPath 로 매칭(DG-1001/OC-2001).
    searchIntent.seedTag = seedTag;
  }

  // WALK-SUITE-RATE-LIMIT-CASCADE 해소 (박지훈 R19-2, 2026-05-24):
  //   _visual-r12-walk / _visual-r14-walk + 후속 spec 들이 seedSourcingRun 누적 호출 시
  //   BE 의 sourcing-specific rate-limit 윈도우 포화 → 429. 송민호 R18-3 tokenFromState 캐싱은
  //   /api/auth/login 한정 — sourcing-runs 별도 limiter 정합 필요.
  //   짧은 backoff (총 ~30s) 로 윈도우 만료 흡수. 1분 윈도우 완전 덮음.
  const sourcingBackoffMs = [2000, 4000, 8000, 16000];
  let runRes;
  let lastStatus = 0;
  for (let attempt = 0; attempt <= sourcingBackoffMs.length; attempt += 1) {
    runRes = await rawFetch('POST', '/api/sourcing-runs', token, {
      searchIntent,
      businessConditions: { targetMarginRate: 0.4 },
      platforms: ['DOMEGGOOK'],
    });
    lastStatus = runRes.status();
    if (runRes.ok()) break;
    if (lastStatus !== 429) break; // 429 외 오류는 즉시 실패
    if (attempt < sourcingBackoffMs.length) {
      await new Promise((r) => setTimeout(r, sourcingBackoffMs[attempt]));
    }
  }
  expect(runRes!.ok(), `소싱 실행 생성 실패: ${lastStatus}`).toBeTruthy();
  const runJson = (await runRes!.json()) as { data: { id: string } };
  const runId = runJson.data.id;

  // 후보 1건 조회(멱등 — 방금 만든 run 의 후보)
  const candRes = await rawFetch('GET', `/api/candidates?runId=${runId}&page=1&limit=1`, token);
  expect(candRes.ok(), `후보 조회 실패: ${candRes.status()}`).toBeTruthy();
  const candJson = (await candRes.json()) as { data: { items: Array<{ id: string }> } };
  return { runId, candidateId: candJson.data.items[0]?.id ?? '' };
}

/**
 * 멱등 brief 생성 — Creative 스펙용. title 에 타임스탬프 부여.
 *
 * BE 글로벌 rate-limit (max:100/min) 가 스위트 후반부에 누적되면 429 transient 발생.
 * apiLogin 과 동일한 짧은 backoff 로 self-heal (보안 control hammering 아님 — 윈도우 만료 대기).
 *
 * Phase 2: `request` 파라미터는 시그니처 보존용 (backwards-compat) — 내부적으로 Node fetch 사용.
 */
export async function seedBrief(
  _request: APIRequestContext,
  token: string,
  title: string,
  seedTag?: string,
): Promise<string> {
  // 5 신규 endpoint 추가로 스위트 후반 BE 글로벌 rate-limit(100/min) 누적 → 짧은 backoff 로는
  // 윈도우 만료를 못 덮어 fail. 합계 ~60s 로 1분 윈도우를 완전히 덮는 backoff 로 확장.
  const backoffMs = [3000, 8000, 15000, 20000, 25000];
  let lastStatus = 0;
  // seedTag 가 있으면 title 앞에 `[tag] ` 접두 — cleanupBriefsBySeedTag 가 startsWith 로 매칭.
  const taggedTitle = seedTag ? `[${seedTag}] ${title}` : title;
  for (let attempt = 0; attempt <= backoffMs.length; attempt += 1) {
    const res = await rawFetch('POST', '/api/creative/briefs', token, { title: taggedTitle });
    lastStatus = res.status();
    if (res.ok()) {
      const json = (await res.json()) as { data: { id: string } };
      return json.data.id;
    }
    if (lastStatus !== 429) break;
    if (attempt < backoffMs.length) await new Promise((r) => setTimeout(r, backoffMs[attempt]));
  }
  expect(false, `brief 생성 실패: ${lastStatus}`).toBeTruthy();
  throw new Error('unreachable'); // typecheck 만족
}

/**
 * 멱등 QA 통과 자산 생성 — approval 스펙용. carousel 생성 → QA 실행(PASS).
 *
 * Phase 2: `request` 파라미터는 시그니처 보존용 (backwards-compat) — 내부적으로 Node fetch 사용.
 */
export async function seedQaPassedAsset(
  request: APIRequestContext,
  token: string,
  briefTitle: string,
  seedTag?: string,
): Promise<{ briefId: string; assetId: string }> {
  const briefId = await seedBrief(request, token, briefTitle, seedTag);

  const genRes = await rawFetch('POST', '/api/creative/generate/carousel', token, { briefId });
  expect(genRes.ok(), `자산 생성 실패: ${genRes.status()}`).toBeTruthy();
  const genJson = (await genRes.json()) as { data: { asset: { id: string } } };
  const assetId = genJson.data.asset.id;

  const qaRes = await rawFetch('POST', `/api/creative/assets/${assetId}/qa`, token, {});
  expect(qaRes.ok(), `QA 실행 실패: ${qaRes.status()}`).toBeTruthy();
  const qaJson = (await qaRes.json()) as { data: { overall: string } };
  expect(qaJson.data.overall, 'carousel QA 가 PASS 가 아님').toBe('PASS');

  return { briefId, assetId };
}

/** 고유 접미사 — 멱등 키워드/제목 생성. */
export function uniqueSuffix(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
}

/**
 * seedTag — spec/test 단위 데이터 격리용 prefix.
 *
 * 문제(2026-05-23 발견): approval.spec 의 `toHaveCount(before - 1)` 가 페이지네이션 cap(20) +
 * 누적 시드 데이터에서 race condition 노출. before=20(페이지당 20 카드, 총 2페이지+) 일 때 승인 후
 * 다음 페이지에서 1건 hoist 되어 20 유지 → 카운트 단언 무효화. 누적 데이터 환경 오염이 근본 원인.
 *
 * 해결 패턴(장기적 회귀 가드):
 * 1. spec 시작 시 unique seedTag 생성(`e2e-<spec>-<test>-<ts>-<rand>`)
 * 2. 시드 함수(seedBrief/seedQaPassedAsset)에 seedTag 인자 — title 앞에 `[tag] ` 접두
 * 3. afterEach 에서 cleanupBriefsBySeedTag 로 동일 tag 의 brief 일괄 DELETE (cascade 로 asset/post/approval 정리)
 * 4. 단언은 카운트 비교 대신 "타게팅한 asset id 가 큐에서 사라짐" (불변 단언) — 페이지네이션 무영향
 *
 * 적용 우선순위: brief/asset 기반 spec(approval/posts/creative). sourcing/candidates 는 BE DELETE
 * 엔드포인트 부재로 별도 의제(DEV-DATA-ACCUMULATION) — 본 헬퍼 시그니처는 호환성 위해 모든 시드에
 * seedTag optional 노출.
 *
 * @param specName 예: 'approval', 'posts'. 파일명에서 도출 (testInfo.title 은 안정성 약함).
 * @param testName 예: 'queue-removal'. 동일 spec 내 여러 테스트의 격리.
 */
export function makeSeedTag(specName: string, testName: string): string {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 32);
  return `e2e-${safe(specName)}-${safe(testName)}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
}

/**
 * seedTag 로 식별된 모든 sourcing run 을 DELETE (cascade — candidate/score/risk/match/decision 동반 정리).
 *
 * BE 의 sourcing-runs DELETE 는 APPROVER_ROLES(Owner/Admin) — owner 토큰 필수.
 * 가드 정합:
 *  - 404 (이미 삭제됨 / 타 워크스페이스): 멱등 OK — 무시
 *  - 409 RUN_IN_PROGRESS (RUNNING/PENDING): 활성 run 은 건너뜀 + 콘솔 경고
 *  - 409 EXPORTED_CANDIDATES_EXIST: petshop export 흔적 보존 — 건너뜀 + 콘솔 경고
 *
 * 매칭 전략:
 *  - GET /sourcing-runs?page=1&limit=100 — workspace 스코프 자동.
 *  - 응답 item.searchIntent.seedTag === seedTag 정확 매칭(seedSourcingRun 이 searchIntent 에 시드).
 *  - jsonb 필드 매칭은 BE 쿼리 추가 없이 클라이언트 필터로 충분(테스트 단위 100건 < 페이지 cap).
 *
 * 페이지네이션: 매 테스트 1건이 100 초과 run 생성 가정 안 함. 페이지네이션 안전망은 BE 추가 의제
 * (DEV-DATA-ACCUMULATION 인사이트 — 본 헬퍼가 일부 해소).
 */
export async function cleanupSourcingRunsBySeedTag(
  token: string,
  seedTag: string,
): Promise<void> {
  const listRes = await rawFetch('GET', `/api/sourcing-runs?page=1&limit=100`, token);
  if (!listRes.ok()) return; // 정리 실패는 다음 afterEach 가 회수 — seedTag 격리로 다른 spec 무관
  const json = (await listRes.json()) as {
    data: {
      items: Array<{
        id: string;
        searchIntent?: { seedTag?: unknown } | null;
      }>;
    };
  };
  const targets = json.data.items.filter(
    (r) => typeof r.searchIntent?.seedTag === 'string' && r.searchIntent.seedTag === seedTag,
  );
  for (const r of targets) {
    const delRes = await rawFetch('DELETE', `/api/sourcing-runs/${r.id}`, token).catch(
      () => undefined,
    );
    if (!delRes) continue;
    const status = delRes.status();
    if (status === 200 || status === 204 || status === 404) continue; // OK / 멱등
    if (status === 409) {
      // 활성 또는 EXPORTED — 의도된 가드 건너뛰기. 콘솔 경고로 누적 가시화 (CI 로그 검토 가능).
      // eslint-disable-next-line no-console
      console.warn(
        `[cleanupSourcingRunsBySeedTag] runId=${r.id} skip (status=409 — 활성/EXPORTED 가드)`,
      );
      continue;
    }
    // 기타 오류는 stderr 로 가시화 (시드 격리 자체는 다른 테스트가 회수 가능 — throw 회피).
    // eslint-disable-next-line no-console
    console.warn(`[cleanupSourcingRunsBySeedTag] runId=${r.id} unexpected status=${status}`);
  }
}

/**
 * seedTag 로 시작하는 모든 brief 를 DELETE (cascade — asset/approval/post 동반 정리).
 *
 * BE 의 brief DELETE 는 APPROVER_ROLES(Owner/Admin) — owner 토큰 필수.
 * 페이지네이션: limit=100 로 1회 조회(테스트 1건이 100 초과 brief 생성 가정 안 함).
 * 404/실패는 무시(다른 테스트가 이미 정리했거나 brief 가 없는 경우).
 */
export async function cleanupBriefsBySeedTag(token: string, seedTag: string): Promise<void> {
  const listRes = await rawFetch('GET', `/api/creative/briefs?page=1&limit=100`, token);
  if (!listRes.ok()) return; // 정리 실패는 다음 afterEach 가 회수 — 시드 데이터 누적은 다른 spec 의 seedTag 격리로 무관
  const json = (await listRes.json()) as { data: { items: Array<{ id: string; title: string }> } };
  const targets = json.data.items.filter((b) => b.title.startsWith(`[${seedTag}]`));
  for (const b of targets) {
    await rawFetch('DELETE', `/api/creative/briefs/${b.id}`, token).catch(() => undefined);
  }
}

/**
 * 429 backoff 래퍼 — BE 글로벌 rate-limit(100/min) 가 스위트 후반 누적 시 transient 발생.
 * 5 신규 endpoint 추가로 시드/검증 API 호출이 증가해 후반 라운드에서 429 노출.
 * 본 헬퍼는 short backoff 후 재시도(보안 control hammering 아님 — 윈도우 만료 대기).
 *
 * 사용 예: await retry429(() => request.post(url, { headers, data }))
 * 반환: 최종 응답(429 외 오류는 즉시 반환 — 호출부가 status 단언).
 *
 * ⚠️ SPEC-RATE-LIMIT-COLLISION (2026-05-23 박지훈 등재):
 *   backoff 합계 `BACKOFF_TOTAL_MS` (71s) 가 playwright.config.ts 의 글로벌 `timeout: 60_000` 을
 *   초과 가능 → seedBrief/retry429 호출 spec 은 반드시 `test.setTimeout(150_000)` 명시.
 *   본 옵션 풀이(2026-05-24 오승현 R6): 글로벌 timeout 을 120_000 으로 상향 — 단발 누락 위험 차단.
 *   spec 단 명시는 명시적 의도 가시화용으로 유지(중복 무해 — Playwright 가 큰 값 사용).
 *   상수는 caller 가 timeout 계산 시 참조 가능하도록 export.
 */
export const BACKOFF_TOTAL_MS = 3000 + 8000 + 15000 + 20000 + 25000; // 71_000ms
/** retry429/seedBrief 호출 spec 의 최소 권장 test.setTimeout (backoff + UI 단언 여유). */
export const RECOMMENDED_TEST_TIMEOUT_MS = BACKOFF_TOTAL_MS + 50_000; // 121_000ms

/**
 * waitForMutationAndRefetch — React Query mutate → invalidate → refetch race 차단 SSoT (박지훈 R7).
 *
 * 패턴 배경 (R4 → R5 → R6 → R7 누적):
 *  - R4 발견(UGC-CONSENTS-EXPIRE-RACE [Medium]): `await expect(dialog).toBeHidden()` 직후
 *    `row.getByText('만료').toBeVisible()` 에서 race — dialog hide 는 mutate complete 직후 가능하지만
 *    React Query 의 `invalidate` → refetch → paint 가 더 늦을 수 있음 → row locator 가 한 frame
 *    재평가 지연으로 unmatched.
 *  - R5 해소(ugc-consents.spec): Promise.all 로 click + PATCH/GET response listener 동시 attach +
 *    timeout 15s 안전망. **3회 연속 PASS 검증됨**.
 *  - R5 유사 패턴 발견(notification-rules.spec:120-121): `await expect(dialog).toBeHidden()` 직후
 *    `toHaveCount(0)` — DELETE → invalidate → refetch race 동일 메커니즘. Low 잠재 등재.
 *  - R6 재현 확정: 3회 stress 의 1회차에서 실제 fail 재현 → Medium 승격.
 *  - R7 본 헬퍼(이 함수): SSoT 추출 — 동일 race 신규 spec 작성 시 1-line 적용. 향후 mutate-then-list
 *    패턴은 본 헬퍼만 사용하여 4가지 race 차단 메커니즘(Promise.all listener attach + 응답 status 검증
 *    + 안전망 timeout + 의도된 mutation method 한정) 을 일괄 보장.
 *
 * 사용 예 (notification-rules.spec.ts DELETE 흐름):
 *   await waitForMutationAndRefetch(page, {
 *     mutationUrlMatch: (u) => u.includes('/api/notification-rules/'),
 *     mutationMethod: 'DELETE',
 *     refetchUrlMatch: (u) => u.includes('/api/notification-rules'),
 *     trigger: () => dialog.getByRole('button', { name: '삭제 확정' }).click(),
 *   });
 *   // 이후 dialog.toBeHidden() / row.toHaveCount(0) / row.toBeVisible() 모두 race-free.
 *
 * 안전 매커니즘:
 *  1. **trigger 와 listener attach 동시화**: Promise.all 로 click 동시에 두 listener 등록 — late-binding
 *     window (click 후 listener 등록 사이 응답 누락) 회피.
 *  2. **mutation 응답 200 검증**: status 4xx/5xx 면 다음 단계 진행 0 → BE 결함 즉시 노출 (조용한 실패 회피).
 *  3. **refetch 응답 200 검증**: invalidate 후 refetch 가 실패하면 UI 가 stale 상태 — Medium 결함 노출.
 *  4. **개별 timeout 15s 안전망**: rate-limit backoff 또는 BE slow path 흡수.
 *  5. **mutationMethod 한정**: 같은 URL 의 다른 method 응답에 우연 매칭되어 false-positive 회피.
 *
 * 옵션 A (단발 다중 레이어 — ugc-consents.spec R5) vs 옵션 B (본 헬퍼 SSoT — R7) 비교:
 *  - 옵션 A: 각 spec 에 11줄 Promise.all 패턴 인라인 — 7개+ spec 적용 시 77줄+ 중복 + 회귀 시
 *    개별 spec 수정 필요. 유지보수성 낮음.
 *  - 옵션 B (채택): 단일 함수 SSoT — 적용 spec 은 1 호출. 회귀 시 본 헬퍼 1곳 수정. 신규 spec 작성 시
 *    1-line 적용. **장기적 정합 우위**.
 *
 * 다음 적용 의제 (P2): brand-guides/posts/creative/channel-accounts/cost-logs/creative-experiments spec
 * 의 `toBeHidden() + toBeVisible/toHaveCount` 패턴 정밀 스캔 → 본 헬퍼로 일관화.
 */
export async function waitForMutationAndRefetch(
  page: Page,
  opts: {
    /** mutation 응답 URL 매처 — 예: `(u) => u.includes('/api/notification-rules/')` (trailing slash 로 ID 식별). */
    mutationUrlMatch: (url: string) => boolean;
    /** mutation HTTP method — 'POST'/'PATCH'/'DELETE'. 같은 URL 의 다른 method 응답 회피용. */
    mutationMethod: 'POST' | 'PATCH' | 'DELETE';
    /** refetch (GET 목록 재조회) 응답 URL 매처 — 예: `(u) => u.includes('/api/notification-rules')` (목록 endpoint). */
    refetchUrlMatch: (url: string) => boolean;
    /** mutation 을 일으키는 액션 — 다이얼로그 버튼 클릭 등. listener attach 후 호출되도록 Promise.all 에 동봉. */
    trigger: () => Promise<void>;
    /** mutation/refetch 각각의 timeout (default 15_000ms). retry429 backoff + BE slow path 흡수. */
    timeout?: number;
  },
): Promise<{ mutation: Awaited<ReturnType<Page['waitForResponse']>>; refetch: Awaited<ReturnType<Page['waitForResponse']>> }> {
  const timeout = opts.timeout ?? 15_000;
  const [mutation, refetch] = await Promise.all([
    page.waitForResponse(
      (r) =>
        opts.mutationUrlMatch(r.url()) &&
        r.request().method() === opts.mutationMethod &&
        r.status() === 200,
      { timeout },
    ),
    page.waitForResponse(
      (r) =>
        opts.refetchUrlMatch(r.url()) &&
        r.request().method() === 'GET' &&
        r.status() === 200,
      { timeout },
    ),
    opts.trigger(),
  ]);
  return { mutation, refetch };
}

/**
 * **R15-3 (2026-05-24, 송민호)** — NOTIFICATION-RULES-CRUD-DELETE-WAIT-TIMEOUT 해소.
 *
 * 문제 (DEV-DATA-ACCUMULATION 잔여):
 *   - notification-rules.spec 가 매 실행마다 신규 row 생성 (EXPORT_FAILED/STOCK_LOW/PRICE_CHANGED 등 고정 event).
 *   - afterEach 가 단일 createdId 만 정리 — *이전 실행의 잔여 row* 가 DB 에 누적.
 *   - 잔여 row 들이 list endpoint 응답을 비대화 → React Query refetch 시간 증가 → DELETE 후 wait timeout.
 *   - 누적분의 cleanup 인프라가 없어 매 spec 실행 시 dev DB rebuild 가 사실상 강제됨.
 *
 * 해결 패턴 (makeSeedTag/cleanupSourcingRunsBySeedTag 와 정합):
 *   - spec 의 uniqueMarker / unique config JSON 패턴을 활용하여 *prefix* 단위로 잔여 row 일괄 정리.
 *   - prefix 옵션 — 'E2E_' 같은 명시 prefix 또는 'e2e-' 정합. 본 헬퍼는 어느 prefix 든 받아서 매칭.
 *   - matchInConfig: config JSONB 직렬화 문자열 안에 prefix 가 포함된 row 만 정리 → 운영 시드 영향 0.
 *
 * 멱등 전략:
 *   - 404/200/204 모두 정상 처리 (이미 사라진 row 무시).
 *   - 429 backoff 는 호출자 책임 (retry429 wrap 권장).
 *   - 페이지 cap 100 — 한 라운드에 100+ 잔여는 fail-fast 보다 cron 패턴 의제 (현 MVP 100 안에서 정리 충분).
 *
 * @param token APPROVER 토큰 (DELETE OPERATOR_ROLES 정합 — OWNER 권장).
 * @param matchInConfig 정리 대상 식별 prefix (예: 'E2E_' 또는 'e2e-test-').
 *                       config JSONB 문자열에 본 prefix 포함된 row 만 정리.
 *                       빈 문자열 금지 (전체 정리 회피 — fail-fast).
 */
export async function cleanupNotificationRulesByConfigMarker(
  token: string,
  matchInConfig: string,
): Promise<void> {
  if (!matchInConfig || matchInConfig.length < 3) {
    throw new Error(
      'cleanupNotificationRulesByConfigMarker: matchInConfig 가 너무 짧음 (전체 정리 회피 가드). 3자 이상 필수.',
    );
  }
  const listRes = await rawFetch('GET', `/api/notification-rules?page=1&limit=100`, token);
  if (!listRes.ok()) return; // 정리 실패는 다음 afterEach 가 회수 — seedTag 격리로 다른 spec 무관
  const json = (await listRes.json()) as {
    data: {
      items: Array<{
        id: string;
        config?: Record<string, unknown> | null;
      }>;
    };
  };
  const targets = json.data.items.filter((r) => {
    if (!r.config) return false;
    return JSON.stringify(r.config).includes(matchInConfig);
  });
  for (const r of targets) {
    const delRes = await rawFetch('DELETE', `/api/notification-rules/${r.id}`, token).catch(
      () => undefined,
    );
    if (!delRes) continue;
    const status = delRes.status();
    if (status === 200 || status === 204 || status === 404) continue; // OK / 멱등
    // eslint-disable-next-line no-console
    console.warn(`[cleanupNotificationRulesByConfigMarker] id=${r.id} unexpected status=${status}`);
  }
}

export async function retry429<R extends { status: () => number }>(
  fn: () => Promise<R>,
): Promise<R> {
  // 합계 ~71s 로 1분 윈도우를 완전히 덮음 — uiLoginExpectingDashboard 패턴 정합(insight #2).
  const backoffMs = [3000, 8000, 15000, 20000, 25000];
  let last: R | null = null;
  for (let attempt = 0; attempt <= backoffMs.length; attempt += 1) {
    last = await fn();
    if (last.status() !== 429) return last;
    if (attempt < backoffMs.length) {
      await new Promise((r) => setTimeout(r, backoffMs[attempt]));
    }
  }
  return last!;
}
