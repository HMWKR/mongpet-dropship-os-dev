/**
 * sidebar-rbac.spec — 4 역할 매트릭스 × 사이드바 그룹/항목 가시화 회귀 가드
 *
 * R25-3 (박지훈, 2026-05-24).
 *
 * 검증 대상 (src/components/layout/sidebar.tsx 의 GROUPS SSoT):
 *   대시보드 (단독, 헤더 없음)
 *   워크플로우    : 소싱 / 소싱 요청 / 도매 디렉토리 / 소싱 후보 / Winning 큐 / 후보 그룹 / Connector
 *   AI / Spy 도구 : 권리 검수 큐 (APPROVER 만) / Ads Spy / 이미지 검색 / Hand-Picked
 *   콘텐츠         : Creative / 브랜드 가이드 / A/B 실험 / 승인 대기 / 발행
 *   데이터 / 분석  : KPI 대시보드
 *   운영           : 성과 / 알림 규칙 / UGC 동의
 *   관리           : 채널 계정 / 비용 로그 / 감사 로그   (전부 APPROVER 만)
 *
 * RBAC 매트릭스 (src/lib/auth.ts + sidebar.tsx 의 requireRoles 정합):
 *   - OWNER    : 모든 항목 가시 (관리 그룹 포함)
 *   - ADMIN    : OWNER 와 동일 (관리 그룹 포함, APPROVER 자격)
 *   - OPERATOR : 관리 그룹 + 권리 검수 큐 비가시 (APPROVER 한정 항목)
 *   - VIEWER   : OPERATOR 와 동일 (단 페이지 내부 액션이 비활성 — rbac.spec.ts 가 책임)
 *
 * 본 spec 의 범위 한정 — 사이드바 가시화 매트릭스 회귀 가드만 검증.
 *   - 페이지 내부 액션 비활성 / 403 가드는 rbac.spec.ts (VIEWER) + operator.spec.ts (OPERATOR) 가 책임.
 *   - 본 spec 은 사이드바 항목의 "보이는가/숨는가" 만 단언 → 매트릭스 1 cell 변경에도 회귀 감지.
 *
 * ADMIN storageState 부재 한계 (자기합리화 0):
 *   - e2e/.auth/ 에는 owner/viewer/operator.json 만 존재 (auth.setup.ts 정합).
 *   - ADMIN 검증은 (1) BE register API 로 ADMIN 시드 (OWNER 토큰) → (2) UI 로그인 → (3) cookie 컨텍스트
 *     → (4) 사이드바 검증 으로 in-spec 셋업. ADMIN 검증 후 cleanup hook 으로 시드 ADMIN 제거.
 *   - in-spec 셋업 비용 (uiLogin backoff 71s 가능) → 본 spec 은 timeout 150s 명시.
 *   - 장기 의제: auth.setup.ts 에 ADMIN 시드 추가 → admin.json storageState + admin project 신설.
 *     본 라운드 범위 외 (메인 의제 등재, R25+).
 */
import { test, expect, type Page } from '@playwright/test';
import {
  attachConsoleGuard,
  rawFetch,
  tokenFromState,
  uiLoginExpectingDashboard,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];

// ADMIN in-spec 시드 + UI 로그인 backoff 가능 → timeout 여유.
test.setTimeout(180_000);

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

/**
 * 사이드바 가시화 매트릭스 (SSoT — sidebar.tsx GROUPS 정합).
 *
 * 핵심 가드:
 *   - APPROVER 한정 (OWNER/ADMIN) : 권리 검수 큐 / 채널 계정 / 비용 로그 / 감사 로그
 *   - 일반 (OPERATOR+)            : 그 외 모든 항목
 */
interface RoleExpectation {
  /** 항상 가시 — 모든 역할 공통 (대시보드 + 일반 워크플로우 + 콘텐츠 + 운영) */
  alwaysVisible: string[];
  /** APPROVER (OWNER/ADMIN) 가시 — 권리 검수 큐 + 관리 그룹 3종 */
  approverOnly: string[];
}

// R26-3 (박지훈, 2026-05-24): SSoT 정정 — sidebar.tsx GROUPS 실측 라벨로 갱신.
//   기존 spec 의 '후보 그룹' 라벨이 sidebar.tsx 에 없는 가공 라벨 (작성 시 sidebar.tsx 확인 누락).
//   실측 라벨 19종 (alwaysVisible 19종 + approverOnly 4종) — sidebar.tsx:93-179 의 모든 link 의 label.
//   자기합리화 0: "유사 라벨이라 spec PASS 도 가능" 회피 — exact: true 매칭이라 1자 차이도 fail.
const SIDEBAR_MATRIX: RoleExpectation = {
  alwaysVisible: [
    '대시보드',
    // 워크플로우 (sidebar.tsx:99-113)
    '소싱',
    '소싱 요청',
    '소싱 후보',
    'Winning 큐',
    '도매 디렉토리',
    'Connector',
    // AI/Spy 도구 (권리 검수 큐 제외, sidebar.tsx:137-141)
    'Ads Spy',
    '이미지 검색',
    'Hand-Picked',
    // 콘텐츠 (sidebar.tsx:147-151)
    'Creative',
    '브랜드 가이드',
    'A/B 실험',
    '승인 대기',
    '발행',
    // 데이터/분석 (sidebar.tsx:159)
    'KPI 대시보드',
    // 운영 (sidebar.tsx:165-167)
    '성과',
    '알림 규칙',
    'UGC 동의',
  ],
  approverOnly: [
    // AI/Spy 도구 — 권리 검수 큐만 APPROVER (sidebar.tsx:131-136)
    '권리 검수 큐',
    // 관리 (전부 APPROVER, sidebar.tsx:174-176)
    '채널 계정',
    '비용 로그',
    '감사 로그',
  ],
};

/**
 * 사이드바 가시화 단언 — 4 역할 공통.
 *
 * @param page 진입한 페이지 (보호 라우트 / 가능)
 * @param isApprover OWNER 또는 ADMIN 인 경우 true (APPROVER 한정 항목까지 가시)
 */
async function assertSidebarVisibility(page: Page, isApprover: boolean): Promise<void> {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav).toBeVisible();

  // 1) 항상 가시 항목 — 4 역할 공통.
  for (const label of SIDEBAR_MATRIX.alwaysVisible) {
    await expect(
      nav.getByRole('link', { name: label, exact: true }),
      `사이드바 항상 가시 항목 누락: ${label}`,
    ).toBeVisible();
  }

  // 2) APPROVER 한정 항목 — OWNER/ADMIN 만 가시.
  for (const label of SIDEBAR_MATRIX.approverOnly) {
    const link = nav.getByRole('link', { name: label, exact: true });
    if (isApprover) {
      await expect(link, `APPROVER 한정 항목이 ${label} 미노출`).toBeVisible();
    } else {
      await expect(link, `APPROVER 한정 항목이 비-APPROVER 에 노출됨: ${label}`).toHaveCount(0);
    }
  }
}

// ── 시나리오 1: OWNER 로그인 — 모든 메뉴 가시 (5 그룹) ─────────────────────────

test('OWNER 사이드바 — 모든 메뉴 가시 (APPROVER 항목 포함)', async ({ page }) => {
  // owner project 의 storageState (e2e/.auth/owner.json) 가 dependency 로 적용됨.
  await assertSidebarVisibility(page, true);

  // 그룹 헤더 가시 — visible 그룹은 모두 헤더 노출 (sidebar.tsx visibleGroups.filter).
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav.getByText('워크플로우', { exact: true })).toBeVisible();
  await expect(nav.getByText('AI / Spy 도구', { exact: true })).toBeVisible();
  await expect(nav.getByText('콘텐츠', { exact: true })).toBeVisible();
  await expect(nav.getByText('데이터 / 분석', { exact: true })).toBeVisible();
  await expect(nav.getByText('운영', { exact: true })).toBeVisible();
  await expect(nav.getByText('관리', { exact: true })).toBeVisible();
});

// ── 시나리오 2: ADMIN — APPROVER 메뉴 가시 (in-spec 시드 + UI 로그인) ─────────

test('ADMIN 사이드바 — APPROVER 메뉴 가시 (권리 검수 큐 + 관리 그룹)', async ({ page }) => {
  // ADMIN 시드 — OWNER 토큰으로 BE /register 호출 (OWNER 만 ADMIN 생성 가능).
  // R25-3 자기합리화 0: auth.setup.ts 에 ADMIN storageState 없음 → in-spec 셋업 필수.
  const ownerToken = tokenFromState('owner');
  const adminEmail = `admin-rbac-${uniqueSuffix()}@mongpet.test`;
  const adminPassword = 'admin-rbac-test-12345';

  const registerRes = await rawFetch('POST', '/api/auth/register', ownerToken, {
    email: adminEmail,
    password: adminPassword,
    name: `ADMIN RBAC Test ${uniqueSuffix()}`,
    role: 'ADMIN',
  });
  expect(registerRes.ok(), `ADMIN 시드 실패 (status=${registerRes.status()})`).toBeTruthy();
  const registerJson = (await registerRes.json()) as { data: { id: string } };
  const adminUserId = registerJson.data.id;

  try {
    // R26-3 fix: owner cookie 클리어 후 ADMIN UI 로그인.
    //   owner storageState 가 dependency 로 인가되어 있어 /login goto 시 middleware 가 / redirect →
    //   uiLogin 의 getByLabel('이메일') timeout (login page 미진입). cookie 강제 클리어 + page.goto('/')
    //   reload 로 미인증 컨텍스트 보장 → 이후 uiLogin 의 /login 진입 정상.
    await page.context().clearCookies();
    await uiLoginExpectingDashboard(page, { email: adminEmail, password: adminPassword });

    // ADMIN 도 APPROVER 자격 → 권리 검수 큐 + 관리 그룹 모두 가시.
    await assertSidebarVisibility(page, true);

    // 추가 단언 — 관리 그룹 헤더 가시 (OPERATOR 와의 가시화 분기 SSoT).
    const nav = page.getByRole('navigation', { name: '주 메뉴' });
    await expect(nav.getByText('관리', { exact: true })).toBeVisible();
  } finally {
    // cleanup — ADMIN 시드 제거 (OWNER 토큰 — BE 가 cookie 우선 → rawFetch 명시).
    // R25-3: BE 에 user delete endpoint 존재 여부 의존. 미존재 시 시드 누적 (의제 등재).
    await rawFetch('DELETE', `/api/auth/users/${adminUserId}`, ownerToken).catch(() => {
      // BE user delete 미구현이면 cleanup 실패 silent — 다음 라운드 의제.
    });
  }
});

// ── 시나리오 3: OPERATOR — 검수 큐 비가시 + 워크플로우/Creative 가시 ─────────

test('OPERATOR 사이드바 — APPROVER 한정 항목 비가시, 워크플로우/Creative 가시', async ({ page }) => {
  // OPERATOR storageState (e2e/.auth/operator.json) 가 dependency 로 적용.
  // 본 spec 의 project 가 dependency 를 따른다 (아래 playwright.config 변경 정합).
  // OPERATOR 가 비-APPROVER → 권리 검수 큐 / 관리 그룹 비가시.
  await assertSidebarVisibility(page, false);

  // 명시적 비가시 단언 — 관리 그룹 헤더 자체가 숨겨짐 (visibleGroups.filter(g => g.items.length > 0)).
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav.getByText('관리', { exact: true })).toHaveCount(0);

  // 명시적 가시 단언 — OPERATOR 가 워크플로우 + Creative 진입 가능 (operator.spec 정합).
  await expect(nav.getByText('워크플로우', { exact: true })).toBeVisible();
  await expect(nav.getByText('콘텐츠', { exact: true })).toBeVisible();
});

// ── 시나리오 4: VIEWER — 읽기 전용 메뉴만 가시 ────────────────────────────────

test('VIEWER 사이드바 — APPROVER 한정 항목 비가시, 일반 항목 가시', async ({ page }) => {
  // VIEWER storageState (e2e/.auth/viewer.json) 가 dependency 로 적용.
  // VIEWER 도 비-APPROVER → 권리 검수 큐 / 관리 그룹 비가시 (rbac.spec.ts 의 부분 검증 확장).
  await assertSidebarVisibility(page, false);

  const nav = page.getByRole('navigation', { name: '주 메뉴' });

  // VIEWER 도 관리 그룹 헤더 자체 숨김 — OPERATOR 와 동일 매트릭스.
  await expect(nav.getByText('관리', { exact: true })).toHaveCount(0);

  // VIEWER 도 일반 항목은 가시 — 읽기 권한은 그룹 단위 보존.
  // (페이지 내부 액션은 비활성 — rbac.spec.ts 가 책임 분리)
  await expect(nav.getByRole('link', { name: 'KPI 대시보드', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'A/B 실험', exact: true })).toBeVisible();
});
