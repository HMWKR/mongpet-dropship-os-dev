/**
 * ugc-consents.spec — 18 lock #4 핵심 자산 + OPERATOR/APPROVER 권한 분리 검증.
 *
 * 정합:
 *  - BE `server/src/routes/ugc-usage-consents.ts` — POST/PATCH OPERATOR_ROLES, **DELETE APPROVER_ROLES** (법적 증빙).
 *  - FE `src/app/(protected)/ugc-consents/page.tsx` — canOperate 등록·수정·만료, canApproveCreative 삭제.
 *  - 18 lock #4 표면 — 페이지 상단 amber 패널("동의가 등록되지 않았거나 만료된 자산은 광고로 게시할 수 없습니다.")
 *
 * 테스트 케이스 (3건, owner 프로젝트):
 *  A. OWNER — 신규 동의 등록 → 유효 배지 노출 + 18 lock #4 amber 패널 visible.
 *  B. OWNER — 만료(취소) 액션 → 만료 배지 전환 (PATCH expiresAt=now).
 *  C. OWNER — APPROVER 만 가능한 삭제 액션이 노출되고 삭제 다이얼로그 진입.
 *     (OPERATOR 만 가능 vs APPROVER 만 가능 분리는 operator/rbac 스펙에서 별도.)
 */
import { test, expect } from '@playwright/test';
import {
  API_BASE,
  attachConsoleGuard,
  retry429,
  tokenFromState,
  uniqueSuffix,
  waitForMutationAndRefetch,
} from './helpers';

let consoleErrors: string[];
let createdId: string | null = null;

// BE 글로벌 rate-limit(100/min) 대비 retry429 backoff 가 ~71s 까지 대기 가능 → 기본 60s 부족.
test.setTimeout(150_000);

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
  createdId = null;
});

test.afterEach(async ({ request }) => {
  if (createdId) {
    const ownerToken = tokenFromState('owner');
    await retry429(() =>
      request.delete(`${API_BASE}/api/ugc-usage-consents/${createdId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
    ).catch(() => {});
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('OWNER — 신규 동의 등록 → 유효 배지 + 18 lock #4 amber 패널 visible', async ({
  page,
  request,
}) => {
  const assetRef = `E2E_ASSET_${uniqueSuffix()}`;

  // Given 페이지 진입 — 헤딩 + 18 lock #4 정책 amber 패널
  await page.goto('/ugc-consents');
  await expect(page.getByRole('heading', { name: 'UGC 사용 동의' })).toBeVisible();

  // 18 lock #4 amber 패널 단언 — 정책 표면(strong "18 lock #4 정책:")
  const policyPanel = page.locator('div', {
    hasText: '18 lock #4 정책:',
  }).first();
  await expect(policyPanel).toBeVisible();
  await expect(policyPanel).toContainText(
    '동의가 등록되지 않았거나 만료된 자산은 광고로 게시할 수',
  );

  // When 동의 등록 — assetRef + 미래 만료일 (1년 뒤)
  await page.getByRole('button', { name: '동의 등록' }).click();
  const form = page.getByRole('form', { name: '동의 등록' });
  await expect(form).toBeVisible();
  await form.getByLabel(/자산 식별자/).fill(assetRef);
  await form
    .getByLabel(/동의 메타 \(JSON 객체\)/)
    .fill('{"source": "E2E", "scope": ["광고"]}');
  // 무기한 체크 (만료 검증 단순화 — 별도 케이스에서 만료 처리)
  await form.getByLabel(/무기한 \(만료 없음\)/).check();
  await form.getByRole('button', { name: '등록' }).click();

  // Then 행 노출(assetRef 셀) + "유효" 배지 (무기한 → isConsentValid true)
  const row = page.getByRole('row').filter({ hasText: assetRef });
  await expect(row).toBeVisible();
  await expect(row.getByText('유효', { exact: true })).toBeVisible();
  // 만료일 컬럼은 "무기한" 텍스트
  await expect(row.getByText('무기한', { exact: true })).toBeVisible();

  // 정리용 id 회수
  const ownerToken = tokenFromState('owner');
  const listRes = await request.get(
    `${API_BASE}/api/ugc-usage-consents?assetRef=${encodeURIComponent(assetRef)}&page=1&limit=1`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const items = (await listRes.json()).data.items as Array<{ id: string }>;
  createdId = items[0]?.id ?? null;
  expect(createdId).not.toBeNull();
});

test('OWNER — 만료(취소) 액션 → 만료 배지로 전환', async ({ page, request }) => {
  const assetRef = `E2E_REVOKE_${uniqueSuffix()}`;
  const ownerToken = tokenFromState('owner');
  // BE 시드 — 무기한 유효
  const createRes = await retry429(() =>
    request.post(`${API_BASE}/api/ugc-usage-consents`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { assetRef, consent: { source: 'E2E' }, expiresAt: null },
    }),
  );
  expect(createRes.ok(), `시드 실패: ${createRes.status()}`).toBeTruthy();
  createdId = (await createRes.json()).data.id as string;

  await page.goto('/ugc-consents');
  const row = page.getByRole('row').filter({ hasText: assetRef });
  await expect(row.getByText('유효', { exact: true })).toBeVisible();

  // When 만료 액션(아이콘 버튼) → RevokeConfirm 다이얼로그 "만료 확정"
  await row.getByRole('button', { name: '동의 만료(취소)' }).click();
  const revokeDialog = page.getByRole('alertdialog', { name: '동의 만료 (취소)' });
  await expect(revokeDialog).toBeVisible();

  // UGC-CONSENTS-EXPIRE-RACE 차단 — SSoT 헬퍼 (박지훈 R7, 2026-05-24):
  //   R5 에서 인라인 Promise.all 11줄로 차단(3회 PASS [검증됨]) → R7 에서 `waitForMutationAndRefetch`
  //   (helpers.ts) SSoT 헬퍼로 일관화. 헬퍼 5중 가드:
  //     (1) Promise.all listener attach (late-binding window 회피)
  //     (2) PATCH 200 검증 (BE 결함 조용한 실패 회피)
  //     (3) GET refetch 200 검증 (invalidate 후 stale 노출)
  //     (4) timeout 15s 안전망 (rate-limit backoff / BE slow path 흡수)
  //     (5) mutationMethod=PATCH 한정 (같은 URL 다른 method false-positive 회피)
  //   notification-rules.spec.ts 와 동일 패턴 — 향후 mutate-then-list 신규 spec 작성 시 1-line 적용.
  //   결함 출처: qa-insights.md R4 "UGC-CONSENTS-EXPIRE-RACE [Medium]" → R5 해소 → R7 SSoT 일관화.
  await waitForMutationAndRefetch(page, {
    mutationUrlMatch: (u) => u.includes(`/api/ugc-usage-consents/${createdId}`),
    mutationMethod: 'PATCH',
    refetchUrlMatch: (u) =>
      u.includes('/api/ugc-usage-consents') &&
      !u.includes(`/api/ugc-usage-consents/${createdId}`),
    trigger: () => revokeDialog.getByRole('button', { name: '만료 확정' }).click(),
  });

  // Then 다이얼로그 닫힘 + 같은 행의 배지가 "만료"로 전환 (안전망 timeout 15s)
  await expect(revokeDialog).toBeHidden();
  await expect(row.getByText('만료', { exact: true })).toBeVisible({ timeout: 15_000 });
});

test('OWNER(APPROVER) — 삭제 버튼 노출 + 다이얼로그 진입 (법적 증빙 경고 텍스트)', async ({
  page,
  request,
}) => {
  const assetRef = `E2E_DELETE_${uniqueSuffix()}`;
  const ownerToken = tokenFromState('owner');
  const createRes = await retry429(() =>
    request.post(`${API_BASE}/api/ugc-usage-consents`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { assetRef, consent: { source: 'E2E' }, expiresAt: null },
    }),
  );
  expect(createRes.ok()).toBeTruthy();
  createdId = (await createRes.json()).data.id as string;

  await page.goto('/ugc-consents');
  const row = page.getByRole('row').filter({ hasText: assetRef });
  // APPROVER 한정 삭제 버튼 노출 (canDelete=canApproveCreative=true)
  await expect(row.getByRole('button', { name: '삭제' })).toBeVisible();
  await row.getByRole('button', { name: '삭제' }).click();

  // 다이얼로그 진입 — 법적 증빙 경고 텍스트 확인
  const dialog = page.getByRole('alertdialog', { name: '동의 기록 삭제' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('법적 증빙');
  // 다이얼로그 취소 — 본 케이스는 노출/진입 확인. 실제 삭제는 afterEach 가 BE DELETE 로 정리.
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(dialog).toBeHidden();
});
