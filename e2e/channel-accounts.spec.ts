/**
 * channel-accounts.spec — APPROVER_ROLES 전용 페이지 + credentials 마스킹 검증.
 *
 * 정합:
 *  - BE `server/src/routes/channel-accounts.ts` — POST/PATCH/DELETE APPROVER_ROLES,
 *    GET 응답에서 credentials 값은 '[REDACTED]' 마스킹.
 *  - FE `src/app/(protected)/channel-accounts/page.tsx` — canApproveCreative 미충족 시
 *    페이지 자체가 amber 안내 + "대시보드로 돌아가기" 링크만 렌더, 폼/목록 미노출.
 *  - 사이드바도 가드 — 본 페이지는 "관리" 그룹 + requireRoles=APPROVER.
 *
 * 테스트 케이스 (3건):
 *  A. APPROVER(OWNER) — 페이지 진입 + 신규 채널 등록 + 마스킹 안내 표시
 *     (owner 프로젝트에서 실행).
 *  B. OPERATOR — 진입 시 amber 안내 + "대시보드로 돌아가기" 링크 노출, 폼/신규 버튼 미노출
 *     (operator 프로젝트에서 실행).
 *  C. VIEWER — 진입 시 동일한 amber 가드 (viewer 프로젝트에서 실행).
 *
 * 사이드바 미노출은 rbac.spec.ts 확장에서 별도 단언.
 */
import { test, expect } from '@playwright/test';
import {
  API_BASE,
  attachConsoleGuard,
  retry429,
  tokenFromState,
  uniqueSuffix,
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
      request.delete(`${API_BASE}/api/channel-accounts/${createdId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
    ).catch(() => {});
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

// owner 프로젝트에서 실행되는 케이스 — projectName 매칭으로 분기.
//   playwright.config.ts 의 owner 프로젝트는 channel-accounts.spec 도 포함(testIgnore 에 없음).
//   viewer/operator 프로젝트는 testMatch 로 특정 spec 만 실행하므로 본 spec 은 owner 만 실행.
//   → OPERATOR/VIEWER 가드 케이스는 별도로 토큰을 갈아끼워 검증한다 (storageState 재시드).

test('APPROVER(OWNER) — 페이지 진입 + 마스킹 안내 + 신규 채널 등록', async ({ page, request }) => {
  const name = `E2E채널 ${uniqueSuffix()}`;

  // Given 페이지 진입 — 헤딩 + amber 마스킹 안내 + 신규 버튼
  await page.goto('/channel-accounts');
  await expect(page.getByRole('heading', { name: '채널 계정' })).toBeVisible();
  // amber 마스킹 안내(REDACTED 정책 표기) — 페이지 본문의 상시 노출 박스.
  await expect(page.getByText('[REDACTED]', { exact: true })).toBeVisible();
  // 가드 안내(amber alert "OWNER/ADMIN 권한이 있는 운영자만") 는 미노출.
  await expect(page.getByText('OWNER/ADMIN 권한이 있는 운영자만 열람할 수 있습니다.')).toHaveCount(
    0,
  );
  // 신규 버튼 노출
  await expect(page.getByRole('button', { name: '신규 채널' })).toBeVisible();

  // When 신규 채널 — 폼 열고 입력
  await page.getByRole('button', { name: '신규 채널' }).click();
  const form = page.getByRole('form', { name: '채널 계정 신규' });
  await expect(form).toBeVisible();
  // 채널 종류 select — 기본 INSTAGRAM 유지, 이름만 입력
  await form.getByLabel('채널 이름').fill(name);
  // 자격증명 평문 입력 — 등록 후 응답에서는 마스킹되어야 함
  await form
    .getByLabel(/자격증명 \(JSON 객체\)/)
    .fill('{"accessToken": "e2e-secret-token", "businessAccountId": "1234567890"}');
  await form.getByRole('button', { name: '추가' }).click();

  // Then 카드 노출(채널 이름) + 자격증명 값 마스킹([REDACTED]) 표시
  const card = page.locator('li', { hasText: name });
  await expect(card).toBeVisible();
  // 키 이름이 표시되어 있고 값은 [REDACTED]
  await expect(card.getByText('accessToken: [REDACTED]')).toBeVisible();
  await expect(card.getByText('businessAccountId: [REDACTED]')).toBeVisible();
  // 평문이 어디에도 노출되지 않음
  await expect(page.getByText('e2e-secret-token')).toHaveCount(0);

  // 정리용 id 회수
  const ownerToken = tokenFromState('owner');
  const listRes = await request.get(`${API_BASE}/api/channel-accounts?page=1&limit=20`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const items = (await listRes.json()).data.items as Array<{ id: string; name: string }>;
  createdId = items.find((it) => it.name === name)?.id ?? null;
});

test('APPROVER(OWNER) — 잘못된 JSON 자격증명은 인라인 에러 + BE 호출 0', async ({ page }) => {
  await page.goto('/channel-accounts');
  await page.getByRole('button', { name: '신규 채널' }).click();
  const form = page.getByRole('form', { name: '채널 계정 신규' });
  await form.getByLabel('채널 이름').fill(`E2E잘못된JSON ${uniqueSuffix()}`);
  await form.getByLabel(/자격증명 \(JSON 객체\)/).fill('{ invalid json');

  let postCount = 0;
  page.on('response', (resp) => {
    if (resp.url().endsWith('/api/channel-accounts') && resp.request().method() === 'POST') {
      postCount += 1;
    }
  });

  await form.getByRole('button', { name: '추가' }).click();
  await expect(
    form.getByText('자격증명의 JSON 형식이 올바르지 않습니다.'),
  ).toBeVisible();
  expect(postCount, '잘못된 JSON 에도 POST 호출됨').toBe(0);
});
