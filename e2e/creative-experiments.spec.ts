/**
 * creative-experiments.spec — OPERATOR_ROLES CRUD UI 검증.
 *
 * 정합:
 *  - BE `server/src/routes/creative-experiments.ts` — POST/PATCH/DELETE OPERATOR_ROLES.
 *  - FE `src/app/(protected)/creative-experiments/page.tsx` — canOperate 로 액션 가시.
 *  - winnerAssetId 미설정 = 진행 중, UUID 설정 = 종료 (배지 + hasWinner 필터).
 *
 * 테스트 케이스 (3건, owner 프로젝트):
 *  A. OWNER — 신규 실험 생성 → "진행 중" 배지 확인.
 *  B. OWNER — 수정으로 winnerAssetId 입력 → "종료" 배지 + 우승 hash 표시.
 *  C. OWNER — UUID 형식 검증 — 잘못된 winner ID 는 인라인 에러 + BE 호출 0.
 *
 * (VIEWER 비활성 검증은 rbac.spec.ts 확장.)
 *
 * 멱등: name 에 unique suffix. afterEach 정리(createdId DELETE).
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
      request.delete(`${API_BASE}/api/creative/experiments/${createdId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
    ).catch(() => {});
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

async function listExperimentIdByName(
  request: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<string | null> {
  const ownerToken = tokenFromState('owner');
  // BE 가 name 정확일치 필터를 제공하지 않으므로 최신 20건에서 찾는다 (테스트 자체가 최신).
  const res = await request.get(`${API_BASE}/api/creative/experiments?page=1&limit=20`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  expect(res.ok()).toBeTruthy();
  const items = (await res.json()).data.items as Array<{ id: string; name: string }>;
  return items.find((it) => it.name === name)?.id ?? null;
}

test('OWNER — 신규 실험 생성 → "진행 중" 배지 노출', async ({ page, request }) => {
  const name = `E2E_EXP_PROGRESS_${uniqueSuffix()}`;

  await page.goto('/creative-experiments');
  await expect(page.getByRole('heading', { name: 'A/B 실험' })).toBeVisible();
  // R13-1 (2026-05-24) CREATIVE-EXPERIMENTS-NEW-EXP-BUTTON-FLAKE 해소.
  //   기존엔 `getByRole(...).toBeVisible()` 직후 `.click()` 호출 → 버튼 hydrate 미완 timeout.
  //   networkidle 대기 + 명시적 visible state waitFor 로 hydrate 안정화.
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  const newExpButton = page.getByRole('button', { name: '신규 실험' });
  await newExpButton.waitFor({ state: 'visible', timeout: 10_000 });
  await expect(newExpButton).toBeVisible();

  await newExpButton.click();
  const form = page.getByRole('form', { name: '실험 신규' });
  await expect(form).toBeVisible();
  await form.getByLabel('실험 이름').fill(name);
  // variants 는 빈 배열 유지(기본값) — 우승자 미설정 → 진행 중
  await form.getByRole('button', { name: '추가' }).click();

  // 카드 노출 + "진행 중" 배지
  const card = page.locator('li', { hasText: name });
  await expect(card).toBeVisible();
  await expect(card.getByText('진행 중', { exact: true })).toBeVisible();

  createdId = await listExperimentIdByName(request, name);
  expect(createdId, '시드 실험 id 회수 실패').not.toBeNull();
});

test('OWNER — 수정으로 winnerAssetId 설정 → "종료" 배지 표시', async ({ page, request }) => {
  const name = `E2E_EXP_FINISH_${uniqueSuffix()}`;
  // BE 로 직접 시드(UI 흐름 최소화 — 본 케이스는 수정 → 종료 전환 검증에 집중)
  const ownerToken = tokenFromState('owner');
  const createRes = await retry429(() =>
    request.post(`${API_BASE}/api/creative/experiments`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { name, variants: [{ label: 'A' }, { label: 'B' }] },
    }),
  );
  expect(createRes.ok(), `시드 실패: ${createRes.status()}`).toBeTruthy();
  createdId = (await createRes.json()).data.id as string;

  // Given 진행 중 상태로 목록에 노출
  await page.goto('/creative-experiments');
  const card = page.locator('li', { hasText: name });
  await expect(card.getByText('진행 중', { exact: true })).toBeVisible();

  // When 수정 — 우승자 UUID 입력 → 저장 (UUID 형식 정합 — uuid v4-like)
  await card.getByRole('button', { name: '수정' }).click();
  const form = page.getByRole('form', { name: '실험 수정' });
  await expect(form).toBeVisible();
  // 임의 UUID — BE 가 FK 검증하지 않음(라우트 주석 참조). 형식만 통과하면 OK.
  const winnerUuid = '11111111-2222-4333-8444-555555555555';
  await form.getByLabel(/우승자 자산 ID/).fill(winnerUuid);
  await form.getByRole('button', { name: '수정' }).click();

  // Then "종료" 배지 + 우승 hash prefix 노출
  await expect(card.getByText('종료', { exact: true })).toBeVisible();
  // 우승 표시 — "우승: 11111111…" (slice(0,8) + ellipsis)
  await expect(card.getByText(/우승:\s*11111111/)).toBeVisible();
});

test('OWNER — 잘못된 winnerAssetId UUID 형식은 인라인 에러 + BE 호출 0', async ({ page }) => {
  const name = `E2E_EXP_INVALID_${uniqueSuffix()}`;
  await page.goto('/creative-experiments');
  await page.getByRole('button', { name: '신규 실험' }).click();
  const form = page.getByRole('form', { name: '실험 신규' });
  await form.getByLabel('실험 이름').fill(name);
  await form.getByLabel(/우승자 자산 ID/).fill('not-a-uuid');

  let postCount = 0;
  page.on('response', (resp) => {
    if (
      resp.url().endsWith('/api/creative/experiments') &&
      resp.request().method() === 'POST'
    ) {
      postCount += 1;
    }
  });

  await form.getByRole('button', { name: '추가' }).click();
  await expect(form.getByText('우승자 자산 ID 가 UUID 형식이 아닙니다.')).toBeVisible();
  expect(postCount, 'UUID 검증 실패에도 POST 호출됨').toBe(0);
});
