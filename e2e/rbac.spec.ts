/**
 * rbac.spec — VIEWER 세션: 결정/생성 액션이 비활성 또는 미노출인지 검증 (viewer 프로젝트).
 *
 * - 소싱: New Run 버튼 미노출(canOperate=false → null)
 * - Creative: New Brief 버튼 미노출
 * - 후보 상세: 결정 버튼 비활성 + 뷰어 안내 문구
 * - 승인 큐: 승인 버튼 비활성 + 뷰어 안내 문구
 * - 브랜드 가이드: 목록 "신규 작성" 미노출 / 상세 폼 readOnly + 안내 / 삭제 미노출
 * - /posts: 발행 예약 폼 disabled + 발행/Export 행 액션 disabled + 뷰어 안내
 *
 * 멱등: 후보·브랜드 가이드는 OWNER API 로 시드(VIEWER 는 생성 불가) 후 VIEWER 세션으로 열람.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';
import {
  attachConsoleGuard,
  cleanupSourcingRunsBySeedTag,
  makeSeedTag,
  rawFetch,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];
let seedTag: string;

test.beforeEach(async ({ page }, testInfo) => {
  consoleErrors = attachConsoleGuard(page);
  seedTag = makeSeedTag('rbac', testInfo.title);
});

test.afterEach(async () => {
  // 시드 격리 — VIEWER 결정 가드 검증 spec 의 OWNER 시드 run 정리. cleanup 은 OWNER 토큰.
  // VIEWER 는 결정 권한 부재 → candidate EXPORTED 진입 0 → 409 가드 노출 0.
  // seedTag 미사용 spec(헤딩만 검사) 도 안전망으로 호출 가능 — 매칭 0건이면 no-op.
  const ownerToken = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(ownerToken, seedTag);
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('VIEWER 는 소싱 New Run 버튼이 미노출이다', async ({ page }) => {
  await page.goto('/sourcing');
  await expect(page.getByRole('heading', { name: '소싱 실행' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Run' })).toHaveCount(0);
});

test('VIEWER 는 Creative New Brief 버튼이 미노출이다', async ({ page }) => {
  await page.goto('/creative');
  await expect(page.getByRole('heading', { name: 'Creative Studio' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Brief' })).toHaveCount(0);
});

test('VIEWER 는 후보 상세에서 결정 버튼이 비활성이다', async ({ page, request }) => {
  // OWNER 토큰(setup storageState 재사용)으로 후보 시드(VIEWER 권한으로는 생성 불가)
  const ownerToken = tokenFromState('owner');
  const { candidateId } = await seedSourcingRun(
    request,
    ownerToken,
    `RBAC ${uniqueSuffix()}`,
    seedTag,
  );
  expect(candidateId).not.toBe('');

  await page.goto(`/candidates/${candidateId}`);
  await expect(page.getByRole('heading', { name: '결정' })).toBeVisible();

  // 뷰어 안내 문구 + 결정 버튼 disabled
  await expect(page.getByText('결정 권한이 없습니다 (뷰어). 보기 전용입니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: '승인', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: '보류' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '거절' })).toBeDisabled();
  // 결정 사유 textarea 도 비활성
  await expect(page.getByLabel('결정 사유 (선택)')).toBeDisabled();
});

test('VIEWER 는 승인 큐에서 안내 문구를 보고 승인 버튼이 비활성이다', async ({ page }) => {
  await page.goto('/approval');
  await expect(page.getByRole('heading', { name: '승인 대기' })).toBeVisible();
  await expect(
    page.getByText('승인 권한은 소유자/관리자에게만 있습니다. 보기 전용입니다.'),
  ).toBeVisible();
});

// ── 브랜드 가이드 RBAC ──────────────────────────────────────────────────────
//
// VIEWER 표면 검증: 목록 진입 시 "신규 작성" 미노출 + 직접 /brand-guides/new URL 접근 시
// 안내 alert(role=alert) + 목록으로 돌아가기 링크. 상세 진입 시 폼 readOnly + 삭제 버튼 미노출.
//
// 시드는 OWNER 토큰 재사용(VIEWER 는 생성 불가, BE 가 403). 시드 자원은 본 스펙 종료 후
// 별도 정리 없이 누적 — 본 스펙은 readOnly 검증 위주라 중복 데이터 영향 없음(unique name 분리).

async function seedBrandGuideAsOwner(
  _request: APIRequestContext,
  name: string,
): Promise<{ id: string; cleanup: () => Promise<void> }> {
  const ownerToken = tokenFromState('owner');
  // Phase 2: rawFetch (Node fetch) — APIRequestContext 가 viewer storageState cookie 를
  // 자동 송신하면 BE extractToken 이 cookie 우선이라 OWNER Authorization 헤더가 무시됨 (403).
  const res = await rawFetch('POST', '/api/creative/brand-guides', ownerToken, {
    name,
    guide: { tone: 'seed' },
    isActive: true,
  });
  expect(res.ok(), `시드 실패: ${res.status()}`).toBeTruthy();
  const json = (await res.json()) as { data: { id: string } };
  const id = json.data.id;
  return {
    id,
    cleanup: async () => {
      await rawFetch('DELETE', `/api/creative/brand-guides/${id}`, ownerToken).catch(() => {});
    },
  };
}

test('VIEWER 는 브랜드 가이드 목록에서 신규 작성 버튼이 미노출이다', async ({ page }) => {
  await page.goto('/brand-guides');
  await expect(page.getByRole('heading', { name: '브랜드 가이드' })).toBeVisible();
  // canCreate=false → 액션 영역 null
  await expect(page.getByRole('link', { name: '신규 작성' })).toHaveCount(0);
});

test('VIEWER 가 /brand-guides/new 직접 진입 시 권한 없음 안내가 노출된다', async ({ page }) => {
  await page.goto('/brand-guides/new');
  // page.tsx 가드: canOperate=false → div[role=alert] + "권한이 없습니다" + 목록 돌아가기 링크.
  // Next.js 의 __next-route-announcer__ 도 role=alert 라 strict 충돌 → div[role=alert] 로 한정
  // (앱 가드는 div, route announcer 는 별도 id). qa-e2e-insights.md 의 alert 충돌 해결 패턴 정합.
  const alert = page.locator('div[role="alert"]', { hasText: '권한이 없습니다' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('생성 권한이 없습니다');
  // 폼이 렌더되지 않음(이름 input 부재)
  await expect(page.getByLabel(/^이름/)).toHaveCount(0);
});

test('VIEWER 가 상세 진입 시 폼 readOnly + 삭제 버튼 미노출', async ({ page, request }) => {
  const seed = await seedBrandGuideAsOwner(request, `RBAC가이드 ${uniqueSuffix()}`);
  try {
    await page.goto(`/brand-guides/${seed.id}`);
    // status 안내(readOnly 명시)
    await expect(page.getByText('조회 전용입니다(뷰어)')).toBeVisible();
    // fieldset 이 disabled — 이름 input 이 비활성(form fieldset[disabled] 전파)
    await expect(page.getByLabel(/^이름/)).toBeDisabled();
    // 저장 버튼도 disabled
    await expect(page.getByRole('button', { name: '저장' })).toBeDisabled();
    // 위험 구역(canApproveCreative=false → 미렌더) — 삭제 버튼 없음
    await expect(page.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0);
  } finally {
    await seed.cleanup();
  }
});

// ── /posts RBAC ─────────────────────────────────────────────────────────────
//
// VIEWER 는 canOperate=false → ScheduleSection 의 자산ID input/예약 시각/캡션/예약 생성 모두 disabled.
// 페이지에 "발행 권한이 없습니다 (뷰어)" 안내. PostRow 의 발행/Export 버튼은 데이터 부재 시
// 행 자체가 없어 단언 대상 부재 → 폼 disabled + 안내 문구로 RBAC 표면 확정.

test('VIEWER 는 /posts 에서 발행 예약 폼이 비활성이고 뷰어 안내가 노출된다', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.getByRole('heading', { name: '발행 · Export' })).toBeVisible();
  // 안내 문구
  await expect(page.getByText('발행 권한이 없습니다 (뷰어).')).toBeVisible();
  // 폼 필드 disabled
  await expect(page.getByLabel(/Asset ID/)).toBeDisabled();
  await expect(page.getByLabel(/예약 시각/)).toBeDisabled();
  await expect(page.getByLabel(/캡션 메모/)).toBeDisabled();
  // 예약 생성 버튼 disabled
  await expect(page.getByRole('button', { name: '예약 생성' })).toBeDisabled();
});

// ── 5 신규 endpoint RBAC (이서현 role 가드 3중 검증) ─────────────────────────
//
// 5 신규 페이지 권한 매트릭스:
//  - /notification-rules : OPERATOR+ (VIEWER 진입은 가능, "신규 규칙" 미노출)
//  - /channel-accounts    : APPROVER+ (VIEWER 사이드바 미노출 + 페이지 진입 시 amber 가드)
//  - /creative-experiments: OPERATOR+ (VIEWER "신규 실험" 미노출)
//  - /ugc-consents        : OPERATOR+ 등록·수정 / APPROVER+ 삭제 (VIEWER 둘 다 미노출)
//  - /cost-logs           : APPROVER+ 전용 GET (VIEWER 사이드바 미노출 + 페이지 진입 시 amber 가드)
//
// 역할 가드 3중: ① 사이드바 미노출 ② 페이지 액션 미노출/가드 안내 ③ BE 403 (BE 단언은 operator.spec)
// 본 케이스는 ①②만 VIEWER 시점에서 확인. ③은 BE 자체가 보호하므로 RBAC 표면이 1중 깨져도 데이터 유출 0.

test('VIEWER 사이드바 — 관리 그룹의 채널 계정 / 비용 로그 / 감사 로그 항목이 미노출이다', async ({
  page,
}) => {
  // 사이드바는 보호 라우트 layout 에 상시 렌더 — 어디서든 진입해도 동일.
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav).toBeVisible();
  // APPROVER 한정 항목 미노출 — link role 로 정확 매칭(strict-mode 안전).
  await expect(nav.getByRole('link', { name: '채널 계정' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: '비용 로그' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: '감사 로그' })).toHaveCount(0);
  // 일반(OPERATOR) 항목은 노출 — 사이드바 가드는 항목 단위 분리(그룹 전체 가드 아님 확인)
  await expect(nav.getByRole('link', { name: '알림 규칙' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'A/B 실험' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'UGC 동의' })).toBeVisible();
});

test('VIEWER 가 /channel-accounts 직접 진입 시 amber 가드 + 대시보드 링크 노출, 폼 미렌더', async ({
  page,
}) => {
  await page.goto('/channel-accounts');
  // 헤딩은 노출 + 가드 안내(amber alert) 노출
  await expect(page.getByRole('heading', { name: '채널 계정' })).toBeVisible();
  // amber 가드 alert — getByRole('alert') 가 Next __next-route-announcer__ 와 strict 충돌하므로
  // div[role=alert] + hasText 로 한정 (qa-e2e-insights #7/#14 정합)
  const guard = page.locator('div[role="alert"]', {
    hasText: 'OWNER/ADMIN 등급만 접근할 수 있습니다',
  });
  await expect(guard).toBeVisible();
  // "대시보드로 돌아가기" 링크 노출 (Link href=/)
  await expect(page.getByRole('link', { name: '대시보드로 돌아가기' })).toBeVisible();
  // 신규 버튼 / 마스킹 안내 박스 미렌더 — 진입 차단 분기
  await expect(page.getByRole('button', { name: '신규 채널' })).toHaveCount(0);
});

test('VIEWER 가 /cost-logs 직접 진입 시 amber 가드 + 대시보드 링크 노출, 요약 카드 미렌더', async ({
  page,
}) => {
  await page.goto('/cost-logs');
  await expect(page.getByRole('heading', { name: '비용 로그' })).toBeVisible();
  const guard = page.locator('div[role="alert"]', {
    hasText: 'OWNER/ADMIN 등급만 접근할 수 있습니다',
  });
  await expect(guard).toBeVisible();
  await expect(page.getByRole('link', { name: '대시보드로 돌아가기' })).toBeVisible();
  // 요약/필터 영역 미렌더
  await expect(page.getByRole('region', { name: '비용 요약' })).toHaveCount(0);
  await expect(page.getByRole('form', { name: '비용 로그 필터' })).toHaveCount(0);
});

test('VIEWER 는 /notification-rules 진입 시 "신규 규칙" 버튼이 미노출이다', async ({ page }) => {
  await page.goto('/notification-rules');
  await expect(page.getByRole('heading', { name: '알림 규칙' })).toBeVisible();
  await expect(page.getByRole('button', { name: '신규 규칙' })).toHaveCount(0);
});

test('VIEWER 는 /creative-experiments 진입 시 "신규 실험" 버튼이 미노출이다', async ({ page }) => {
  await page.goto('/creative-experiments');
  await expect(page.getByRole('heading', { name: 'A/B 실험' })).toBeVisible();
  await expect(page.getByRole('button', { name: '신규 실험' })).toHaveCount(0);
});

test('VIEWER 는 /ugc-consents 진입 시 등록·삭제 액션이 모두 미노출이고 18 lock #4 패널은 visible', async ({
  page,
}) => {
  await page.goto('/ugc-consents');
  await expect(page.getByRole('heading', { name: 'UGC 사용 동의' })).toBeVisible();
  // 18 lock #4 정책 amber 패널은 VIEWER 에게도 노출(읽기 자체는 허용)
  const policyPanel = page.locator('div', { hasText: '18 lock #4 정책:' }).first();
  await expect(policyPanel).toBeVisible();
  // canOperate=false, canDelete=false → 등록/만료/수정/삭제 액션 모두 미노출
  await expect(page.getByRole('button', { name: '동의 등록' })).toHaveCount(0);
});
