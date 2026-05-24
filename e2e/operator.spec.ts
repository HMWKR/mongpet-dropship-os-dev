/**
 * operator.spec — OPERATOR 세션: 중간 권한 매트릭스 검증 (operator 프로젝트).
 *
 * OPERATOR 정의 (코드 SSoT — src/lib/auth.ts + server/src/routes/*.ts 정합):
 *  - OPERATOR_ROLES (OWNER/ADMIN/OPERATOR): 소싱 run 생성, candidate 결정(approve/hold/reject/watchlist),
 *    brief 생성/수정, 자산 생성, QA 실행, post schedule/publish/export, metrics import, brand-guide 생성/수정.
 *  - APPROVER_ROLES (OWNER/ADMIN 만 — OPERATOR 제외): creative 자산 approve/reject/request-revision,
 *    brief delete, brand-guide delete.
 *
 * 즉 OPERATOR 는 "생성·실행" 가능, "최종 승인·삭제" 불가.
 *
 * 본 스펙은 두 축으로 검증:
 *   A. 허용(UI 노출/활성 + API 200): New Run/New Brief 버튼, 후보 결정 APPROVE, QA 실행, post schedule.
 *   B. 차단(UI 비노출/비활성 + API 403): 자산 approval, brief/brand-guide delete.
 *
 * 멱등 전략:
 *  - candidate/brief/asset 는 OWNER 토큰(setup storageState)로 시드 → OPERATOR 세션 검증.
 *    OPERATOR 도 이 자원 생성은 가능하지만, OWNER 시드로 통일해 (a) rate-limit 감소, (b) VIEWER 스펙과
 *    데이터 시드 경로 동일화로 회귀 일관성 ↑.
 *  - brief 시드는 afterEach 에서 OWNER 토큰 DELETE 로 cascade 정리(asset/approval/post 누적 방지) —
 *    posts.spec/approval.spec 의 큐 카운트 격리 패턴(insight #12) 재사용.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';
import {
  API_BASE,
  attachConsoleGuard,
  rawFetch,
  retry429,
  seedBrief,
  seedQaPassedAsset,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];

// 5 신규 endpoint 추가로 BE 글로벌 rate-limit(100/min) 누적 — seedBrief/seedQaPassedAsset 의 backoff
// 가 윈도우 만료(~60s)까지 대기할 수 있음 → 기본 60s 부족. retry429 + window cover 여유 포함.
test.setTimeout(150_000);

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

// 시드 brief cleanup — asset/approval/post cascade 정리 (BE briefs DELETE → 연쇄).
// Phase 2: rawFetch (Node fetch) — APIRequestContext 가 operator storageState cookie 를 자동 송신하면
// BE extractToken 이 cookie 우선이라 OWNER Authorization 헤더가 무시됨 (OPERATOR DELETE 권한 0 → 403).
async function deleteBriefAsOwner(_request: APIRequestContext, briefId: string): Promise<void> {
  const ownerToken = tokenFromState('owner');
  await rawFetch('DELETE', `/api/creative/briefs/${briefId}`, ownerToken).catch(() => {});
}

// ── A. 허용 검증 (canOperate=true → UI 노출/활성, BE 200) ────────────────────

test('OPERATOR 는 소싱 New Run 버튼이 노출된다', async ({ page }) => {
  await page.goto('/sourcing');
  await expect(page.getByRole('heading', { name: '소싱 실행' })).toBeVisible();
  // canRun=true (canOperate) → "New Run" 버튼 렌더.
  await expect(page.getByRole('button', { name: 'New Run' })).toBeVisible();
});

test('OPERATOR 는 Creative New Brief 버튼이 노출된다', async ({ page }) => {
  await page.goto('/creative');
  await expect(page.getByRole('heading', { name: 'Creative Studio' })).toBeVisible();
  // canCreate=true → "New Brief" 버튼 렌더.
  await expect(page.getByRole('button', { name: 'New Brief' })).toBeVisible();
});

test('OPERATOR 는 후보 상세에서 결정 버튼이 활성이고 APPROVE 가 200', async ({ page, request }) => {
  // OWNER 시드 (rate-limit 안전 + VIEWER 스펙과 동일 시드 경로).
  const ownerToken = tokenFromState('owner');
  const { candidateId } = await seedSourcingRun(request, ownerToken, `OP ${uniqueSuffix()}`);
  expect(candidateId).not.toBe('');

  await page.goto(`/candidates/${candidateId}`);
  await expect(page.getByRole('heading', { name: '결정' })).toBeVisible();

  // 뷰어 안내 문구 미노출 — canDecide=true.
  await expect(page.getByText('결정 권한이 없습니다 (뷰어). 보기 전용입니다.')).toHaveCount(0);

  // 결정 사유 textarea 활성.
  await expect(page.getByLabel('결정 사유 (선택)')).toBeEnabled();

  // 결정 버튼 4종 활성.
  await expect(page.getByRole('button', { name: '승인', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '보류' })).toBeEnabled();
  await expect(page.getByRole('button', { name: '거절' })).toBeEnabled();
  await expect(page.getByRole('button', { name: '관심 등록' })).toBeEnabled();

  // BE API 직접 — OPERATOR 토큰으로 APPROVE 200.
  // Phase 2: rawFetch — operator project 의 storageState cookie 도 OPERATOR 라 헤더와 일치하지만
  // 시드 호출은 일관성·격리 위해 rawFetch 사용 (다른 spec 패턴 정합).
  const operatorToken = tokenFromState('operator');
  const approveRes = await rawFetch(
    'POST',
    `/api/candidates/${candidateId}/approve`,
    operatorToken,
    { reason: 'OPERATOR E2E approve' },
  );
  expect(approveRes.ok(), `OPERATOR approve 실패: ${approveRes.status()}`).toBeTruthy();
});

test('OPERATOR 는 brand-guides 목록에서 신규 작성 링크가 노출된다', async ({ page }) => {
  await page.goto('/brand-guides');
  await expect(page.getByRole('heading', { name: '브랜드 가이드' })).toBeVisible();
  // canCreate=true → "신규 작성" 링크 렌더.
  await expect(page.getByRole('link', { name: '신규 작성' })).toBeVisible();
});

test('OPERATOR 가 /brand-guides/new 진입 시 폼이 렌더된다', async ({ page }) => {
  await page.goto('/brand-guides/new');
  // VIEWER 가드(div[role=alert]) 미노출 — canOperate=true 분기로 폼 진입.
  await expect(
    page.locator('div[role="alert"]', { hasText: '생성 권한이 없습니다' }),
  ).toHaveCount(0);
  // 폼이 렌더됨(이름 input 활성).
  const nameInput = page.getByLabel(/^이름/);
  await expect(nameInput).toBeVisible();
  await expect(nameInput).toBeEnabled();
});

test('OPERATOR 가 brand-guide 상세 진입 시 폼이 편집 가능하고 위험 구역(삭제)이 미노출이다', async ({
  page,
  request,
}) => {
  // OWNER 시드 → OPERATOR 로 열람. rawFetch (Phase 2 cookie 격리).
  const ownerToken = tokenFromState('owner');
  const seedName = `OP가이드 ${uniqueSuffix()}`;
  const createRes = await rawFetch('POST', '/api/creative/brand-guides', ownerToken, {
    name: seedName,
    guide: { tone: 'op-seed' },
    isActive: true,
  });
  expect(createRes.ok(), `brand-guide 시드 실패: ${createRes.status()}`).toBeTruthy();
  const guideJson = (await createRes.json()) as { data: { id: string } };
  const guideId = guideJson.data.id;

  try {
    await page.goto(`/brand-guides/${guideId}`);

    // 뷰어 안내 미노출 — canEdit=true (canOperate).
    await expect(page.getByText('조회 전용입니다(뷰어)')).toHaveCount(0);

    // 폼이 활성 (fieldset disabled 전파 없음) — 이름 input 편집 가능.
    await expect(page.getByLabel(/^이름/)).toBeEnabled();
    await expect(page.getByRole('button', { name: '저장' })).toBeEnabled();

    // canDelete=false → 위험 구역(섹션·삭제 버튼) 미노출.
    await expect(page.getByRole('heading', { name: '위험 구역' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0);
  } finally {
    await rawFetch('DELETE', `/api/creative/brand-guides/${guideId}`, ownerToken).catch(() => {});
  }
});

test('OPERATOR 는 brief 생성 + QA 실행 API 가 200 이다', async ({ request }) => {
  // OPERATOR 토큰으로 brief 생성 (canOperate → POST /briefs 200).
  const operatorToken = tokenFromState('operator');
  const briefId = await seedBrief(request, operatorToken, `OP brief ${uniqueSuffix()}`);
  expect(briefId).toBeTruthy();

  try {
    // OPERATOR 로 자산 생성 (rawFetch — cookie 격리, 단 OPERATOR cookie 와 헤더 동일하므로 결과 동일).
    const genRes = await rawFetch('POST', '/api/creative/generate/carousel', operatorToken, {
      briefId,
    });
    expect(genRes.ok(), `OPERATOR 자산 생성 실패: ${genRes.status()}`).toBeTruthy();
    const genJson = (await genRes.json()) as { data: { asset: { id: string } } };
    const assetId = genJson.data.asset.id;

    // OPERATOR 로 QA 실행 (OPERATOR_ROLES 포함).
    const qaRes = await rawFetch('POST', `/api/creative/assets/${assetId}/qa`, operatorToken, {});
    expect(qaRes.ok(), `OPERATOR QA 실행 실패: ${qaRes.status()}`).toBeTruthy();
  } finally {
    // OWNER 권한으로 정리 (OPERATOR 는 brief delete 불가 — 본 스펙의 차단 케이스에서 별도 단언).
    await deleteBriefAsOwner(request, briefId);
  }
});

test('OPERATOR 는 /posts 페이지에서 발행 폼이 활성이고 뷰어 안내가 미노출이다', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.getByRole('heading', { name: '발행 · Export' })).toBeVisible();
  // 뷰어 안내 미노출 — canAct=true.
  await expect(page.getByText('발행 권한이 없습니다 (뷰어).')).toHaveCount(0);
  // 폼 필드 활성.
  await expect(page.getByLabel(/Asset ID/)).toBeEnabled();
  await expect(page.getByLabel(/예약 시각/)).toBeEnabled();
  await expect(page.getByLabel(/캡션 메모/)).toBeEnabled();
  await expect(page.getByRole('button', { name: '예약 생성' })).toBeEnabled();
});

// ── B. 차단 검증 (canApproveCreative=false → UI 비노출/비활성 + BE 403) ──────

test('OPERATOR 는 승인 큐에서 안내 문구가 노출되고 승인/거절/수정요청 버튼이 비활성이다', async ({
  page,
  request,
}) => {
  // OWNER 시드 — 큐에 QA 통과 자산 1건 (OPERATOR 도 시드 가능하지만 OWNER 통일).
  const ownerToken = tokenFromState('owner');
  const seed = await seedQaPassedAsset(request, ownerToken, `OP승인큐 ${uniqueSuffix()}`);

  try {
    await page.goto('/approval');
    await expect(page.getByRole('heading', { name: '승인 대기' })).toBeVisible();

    // canApprove=false → 안내 문구 노출 (페이지 레벨, VIEWER 와 동일 문구 — UI 가 둘을 구분하지 않음).
    await expect(
      page.getByText('승인 권한은 소유자/관리자에게만 있습니다. 보기 전용입니다.'),
    ).toBeVisible();

    // 카드 내 승인/거절/수정요청 버튼이 모두 비활성 (큐에 자산이 최소 1건 보장됨 → 카드 1개+).
    // 첫 번째 카드의 버튼만 단언(누적 데이터 비의존).
    const approveButtons = page.getByRole('button', { name: '승인', exact: true });
    const rejectButtons = page.getByRole('button', { name: '거절' });
    const reviseButtons = page.getByRole('button', { name: '수정 요청' });
    await expect(approveButtons.first()).toBeDisabled();
    await expect(rejectButtons.first()).toBeDisabled();
    await expect(reviseButtons.first()).toBeDisabled();
  } finally {
    await deleteBriefAsOwner(request, seed.briefId);
  }
});

test('OPERATOR 의 자산 approve/reject/request-revision BE 호출은 403 이다', async ({ request }) => {
  // OWNER 시드 (rawFetch — operator cookie 격리).
  const ownerToken = tokenFromState('owner');
  const seed = await seedQaPassedAsset(request, ownerToken, `OP승인API ${uniqueSuffix()}`);

  const operatorToken = tokenFromState('operator');

  try {
    // 3개 엔드포인트 모두 APPROVER_ROLES 가드 → OPERATOR 403.
    const approveRes = await rawFetch(
      'POST',
      `/api/creative/assets/${seed.assetId}/approve`,
      operatorToken,
      {},
    );
    expect(approveRes.status(), 'OPERATOR approve 는 403 이어야 함').toBe(403);

    const rejectRes = await rawFetch(
      'POST',
      `/api/creative/assets/${seed.assetId}/reject`,
      operatorToken,
      { note: 'op reject' },
    );
    expect(rejectRes.status(), 'OPERATOR reject 는 403 이어야 함').toBe(403);

    const reviseRes = await rawFetch(
      'POST',
      `/api/creative/assets/${seed.assetId}/request-revision`,
      operatorToken,
      { note: 'op revise' },
    );
    expect(reviseRes.status(), 'OPERATOR request-revision 은 403 이어야 함').toBe(403);
  } finally {
    await deleteBriefAsOwner(request, seed.briefId);
  }
});

// ── 5 신규 endpoint RBAC (OPERATOR 시점) ─────────────────────────────────────
//
// OPERATOR 권한 매트릭스(5 신규):
//  - /notification-rules : 진입 + 신규/수정/삭제 모두 가능(OPERATOR_ROLES)
//  - /channel-accounts    : APPROVER+ 전용 → OPERATOR 도 차단(amber 가드 + 대시보드 링크)
//  - /creative-experiments: 진입 + 신규/수정/삭제 모두 가능(OPERATOR_ROLES)
//  - /ugc-consents        : 등록·수정·만료 가능, **삭제는 미노출**(APPROVER 전용)
//  - /cost-logs           : APPROVER+ 전용 → OPERATOR 도 차단(amber 가드)

test('OPERATOR — 사이드바에서 채널 계정/비용 로그 항목이 미노출이다', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav).toBeVisible();
  // APPROVER 한정 — OPERATOR 도 미노출
  await expect(nav.getByRole('link', { name: '채널 계정' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: '비용 로그' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: '감사 로그' })).toHaveCount(0);
  // OPERATOR 가능 영역은 노출
  await expect(nav.getByRole('link', { name: '알림 규칙' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'A/B 실험' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'UGC 동의' })).toBeVisible();
});

test('OPERATOR — /channel-accounts 진입 시 amber 가드 + 대시보드 링크 노출, 폼 미렌더', async ({
  page,
}) => {
  await page.goto('/channel-accounts');
  await expect(page.getByRole('heading', { name: '채널 계정' })).toBeVisible();
  const guard = page.locator('div[role="alert"]', {
    hasText: 'OWNER/ADMIN 등급만 접근할 수 있습니다',
  });
  await expect(guard).toBeVisible();
  await expect(page.getByRole('link', { name: '대시보드로 돌아가기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '신규 채널' })).toHaveCount(0);
});

test('OPERATOR — /cost-logs 진입 시 amber 가드, 요약 카드 미렌더', async ({ page }) => {
  await page.goto('/cost-logs');
  await expect(page.getByRole('heading', { name: '비용 로그' })).toBeVisible();
  const guard = page.locator('div[role="alert"]', {
    hasText: 'OWNER/ADMIN 등급만 접근할 수 있습니다',
  });
  await expect(guard).toBeVisible();
  await expect(page.getByRole('region', { name: '비용 요약' })).toHaveCount(0);
});

test('OPERATOR — /notification-rules 신규 규칙 버튼이 노출되고 /creative-experiments 신규 실험도 노출', async ({
  page,
}) => {
  await page.goto('/notification-rules');
  await expect(page.getByRole('button', { name: '신규 규칙' })).toBeVisible();
  await page.goto('/creative-experiments');
  await expect(page.getByRole('button', { name: '신규 실험' })).toBeVisible();
});

test('OPERATOR — /ugc-consents 등록 버튼 노출, 행 단위 삭제 버튼은 미노출 (APPROVER 전용)', async ({
  page,
  request,
}) => {
  // OWNER 시드 — OPERATOR 가 보는 행에 삭제 버튼이 미노출인지 단언하려면 행이 1건 이상 필요.
  // Phase 2: rawFetch — operator storageState cookie 격리.
  const ownerToken = tokenFromState('owner');
  const assetRef = `OP_UGC_${uniqueSuffix()}`;
  const createRes = await retry429(() =>
    rawFetch('POST', '/api/ugc-usage-consents', ownerToken, {
      assetRef,
      consent: { source: 'OP-E2E' },
      expiresAt: null,
    }),
  );
  expect(createRes.ok(), `시드 실패: ${createRes.status()}`).toBeTruthy();
  const createJson = (await createRes.json()) as { data: { id: string } };
  const consentId = createJson.data.id;

  try {
    await page.goto('/ugc-consents');
    // OPERATOR 등록 버튼 노출
    await expect(page.getByRole('button', { name: '동의 등록' })).toBeVisible();
    // 시드 행 검색 + 삭제 버튼 미노출(canDelete=canApproveCreative=false)
    const row = page.getByRole('row').filter({ hasText: assetRef });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: '삭제' })).toHaveCount(0);
    // 만료(취소) 버튼은 OPERATOR 도 보유(canOperate=true + 유효 상태)
    await expect(row.getByRole('button', { name: '동의 만료(취소)' })).toBeVisible();
  } finally {
    await retry429(() =>
      rawFetch('DELETE', `/api/ugc-usage-consents/${consentId}`, ownerToken),
    ).catch(() => {});
  }
});

test('OPERATOR — channel-accounts/cost-logs/ugc-consents DELETE BE 호출은 403 또는 403 (APPROVER 전용)', async ({
  request: _request,
}) => {
  // 본 케이스는 ugc-consents DELETE 만 추가 단언 (channel-accounts/cost-logs 는 페이지 진입에서 차단됨).
  // OPERATOR 가 자기 시드 자원을 만든 뒤 DELETE 시도 → 403 (APPROVER_ROLES 가드).
  const operatorToken = tokenFromState('operator');

  const createRes = await retry429(() =>
    rawFetch('POST', '/api/ugc-usage-consents', operatorToken, {
      assetRef: `OP_DEL_${uniqueSuffix()}`,
      consent: { source: 'OP-DEL' },
    }),
  );
  expect(createRes.ok(), `OPERATOR 시드 실패: ${createRes.status()}`).toBeTruthy();
  const createJson = (await createRes.json()) as { data: { id: string } };
  const consentId = createJson.data.id;

  const delRes = await retry429(() =>
    rawFetch('DELETE', `/api/ugc-usage-consents/${consentId}`, operatorToken),
  );
  expect(delRes.status(), 'OPERATOR ugc-consents DELETE 는 403 이어야 함').toBe(403);

  // OWNER 권한으로 정리
  const ownerToken = tokenFromState('owner');
  await rawFetch('DELETE', `/api/ugc-usage-consents/${consentId}`, ownerToken).catch(() => {});
});

test('OPERATOR 의 brief DELETE BE 호출은 403 이고, brand-guide DELETE 도 403 이다', async ({
  request,
}) => {
  const ownerToken = tokenFromState('owner');
  const operatorToken = tokenFromState('operator');

  // 1) brief delete 403. OPERATOR 가 직접 시드(가능) 후 delete 시도 — 권한 가드는 자원 소유와 무관.
  const briefId = await seedBrief(request, operatorToken, `OP delete ${uniqueSuffix()}`);
  const briefDelRes = await retry429(() =>
    rawFetch('DELETE', `/api/creative/briefs/${briefId}`, operatorToken),
  );
  expect(briefDelRes.status(), 'OPERATOR brief DELETE 는 403 이어야 함').toBe(403);
  // OWNER 권한으로 정리.
  await deleteBriefAsOwner(request, briefId);

  // 2) brand-guide delete 403.
  const guideName = `OP가이드DEL ${uniqueSuffix()}`;
  const createRes = await retry429(() =>
    rawFetch('POST', '/api/creative/brand-guides', operatorToken, {
      name: guideName,
      guide: { tone: 'op-del' },
      isActive: true,
    }),
  );
  expect(createRes.ok(), `OPERATOR brand-guide 생성 실패: ${createRes.status()}`).toBeTruthy();
  const createJson = (await createRes.json()) as { data: { id: string } };
  const guideId = createJson.data.id;

  const guideDelRes = await retry429(() =>
    rawFetch('DELETE', `/api/creative/brand-guides/${guideId}`, operatorToken),
  );
  expect(guideDelRes.status(), 'OPERATOR brand-guide DELETE 는 403 이어야 함').toBe(403);
  // OWNER 권한으로 정리.
  await rawFetch('DELETE', `/api/creative/brand-guides/${guideId}`, ownerToken).catch(() => {});
});
