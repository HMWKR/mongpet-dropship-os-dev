/**
 * posts.spec — /posts 페이지 (Metrics Overview + Schedule 폼 + Posts 목록) + 18 lock #6 표면 정합 (OWNER 세션).
 *
 * 18 lock #6: APPROVED 자산만 발행 가능.
 *  - BE creative-posts.ts: schedule 시 asset.status !== 'APPROVED' → 409 NOT_APPROVED.
 *  - FE brief 상세(creative/[id]): isSchedulable(asset) 일 때만 "발행 예약" 링크 노출(미승인 자산엔 비노출).
 *  - 본 스펙은 양쪽을 모두 검증한다(BE 거부 메시지 + FE 표면 비노출).
 *
 * 시나리오:
 *  1) /posts 진입 → metrics overview 영역 가시(빈 상태 안내 또는 메트릭 카드).
 *     Schedule 폼 노출 + Posts 목록 status 필터 동작.
 *  2) 18 lock 표면: QA 통과(QA_PASSED)만 된 자산은 brief 상세에서 "발행 예약" 링크 미노출 → BE schedule 도 NOT_APPROVED 거부.
 *  3) 18 lock happy path: API 로 자산 APPROVED 까지 끌어올린 뒤 brief 상세에서 "발행 예약" 링크가 노출되고,
 *                       /posts 폼 prefill → 예약 생성 성공 + 목록에 SCHEDULED post 등재 + status 필터 동작.
 *
 * 멱등: 모든 자원(brief/asset/post)은 본 스펙이 API 로 시드. unique brief title.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';
import {
  API_BASE,
  attachConsoleGuard,
  seedQaPassedAsset,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];
// 본 스펙이 시드한 brief ID — afterEach 에서 DELETE 로 정리(승인 큐/posts 누적 방지).
// brief 삭제 시 자산/posts 가 cascade 정리되어 다른 스펙(approval.spec) 의 큐 카운트를 오염시키지 않는다.
let cleanupBriefIds: string[];

// 5 신규 endpoint 추가로 스위트 후반 BE 글로벌 rate-limit(100/min) 누적 시 seedBrief/seedQaPassedAsset
// 의 backoff 가 윈도우 만료(~60s)까지 대기할 수 있음 → 기본 60s 타임아웃이 부족. 윈도우 + 검증 여유 포함.
test.setTimeout(150_000);

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
  cleanupBriefIds = [];
});

test.afterEach(async ({ request }) => {
  const token = tokenFromState('owner');
  for (const id of cleanupBriefIds) {
    await request
      .delete(`${API_BASE}/api/creative/briefs/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .catch(() => {});
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

/** asset 을 APPROVED 로 승인 (BE creative.ts /assets/:id/approve, OWNER 가능). */
async function approveAsset(
  request: APIRequestContext,
  token: string,
  assetId: string,
): Promise<void> {
  const res = await request.post(`${API_BASE}/api/creative/assets/${assetId}/approve`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { note: 'E2E auto-approve' },
  });
  expect(res.ok(), `자산 승인 실패: ${res.status()}`).toBeTruthy();
  const status = (await res.json()).data.status as string;
  expect(status).toBe('APPROVED');
}

test('/posts 진입 시 Metrics Overview · Schedule 폼 · Posts 목록 + status 필터가 동작한다', async ({
  page,
}) => {
  await page.goto('/posts');
  await expect(page.getByRole('heading', { name: '발행 · Export' })).toBeVisible();

  // Metrics Overview 영역 가시 (빈 안내 또는 메트릭 카드 — 둘 중 하나는 반드시 노출)
  // 헤딩으로 영역 진입 보장 후, 그 영역 안에 빈 상태 또는 카드가 있음을 약하게 단언.
  await expect(page.getByRole('heading', { name: '콘텐츠 성과 개요' })).toBeVisible();

  // Schedule 폼 가시 + 활성(OWNER 는 canAct=true, 안내 미노출)
  await expect(page.getByRole('heading', { name: '발행 예약' })).toBeVisible();
  await expect(page.getByText('발행 권한이 없습니다 (뷰어).')).toHaveCount(0);
  await expect(page.getByLabel(/Asset ID/)).toBeEnabled();
  await expect(page.getByRole('button', { name: '예약 생성' })).toBeEnabled();

  // Posts 목록 헤딩 + status 필터 셀렉트
  await expect(page.getByRole('heading', { name: 'Posts 목록' })).toBeVisible();
  const filter = page.getByLabel('상태', { exact: true });
  await expect(filter).toBeVisible();
  // 옵션 6개(전체/초안/예약/발행/Export/실패) 모두 존재
  await expect(filter.locator('option')).toHaveCount(6);
  // status 필터 변경 → 페이지가 크래시하지 않고 헤딩 유지
  await filter.selectOption('PUBLISHED');
  await expect(page.getByRole('heading', { name: 'Posts 목록' })).toBeVisible();
  await filter.selectOption('');
});

test('18 lock #6 표면 — QA_PASSED 자산은 brief 상세에 "발행 예약" 링크가 비노출이고 BE 도 NOT_APPROVED 로 거부한다', async ({
  page,
  request,
}) => {
  // Given QA_PASSED 자산 시드 (승인 전)
  const token = tokenFromState('owner');
  const { briefId, assetId } = await seedQaPassedAsset(
    request,
    token,
    `미승인발행가드 ${uniqueSuffix()}`,
  );
  cleanupBriefIds.push(briefId);

  // ── FE 표면: brief 상세에서 "발행 예약" 링크 미노출 (isSchedulable=false → 표면 차단)
  await page.goto(`/creative/${briefId}`);
  await expect(page.getByRole('heading', { name: /미승인발행가드/ })).toBeVisible();
  // QA 통과 배지는 보이지만 "발행 예약" 링크는 없음
  await expect(page.getByText('QA 통과')).toBeVisible();
  await expect(page.getByRole('link', { name: '발행 예약' })).toHaveCount(0);

  // ── BE 표면: schedule 직접 호출 시 409 NOT_APPROVED (SSoT 정합)
  const res = await request.post(`${API_BASE}/api/creative/posts/schedule`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { assetId },
  });
  expect(res.status()).toBe(409);
  const body = await res.json();
  expect(body.error.code).toBe('NOT_APPROVED');
});

test('18 lock #6 happy path — APPROVED 자산은 brief 상세에서 발행 예약 노출 + /posts 에서 예약 생성 + 목록 SCHEDULED 반영', async ({
  page,
  request,
}) => {
  // Given QA 통과 자산 시드 → 승인까지 끌어올림 → APPROVED 상태
  const token = tokenFromState('owner');
  const { briefId, assetId } = await seedQaPassedAsset(request, token, `발행해피 ${uniqueSuffix()}`);
  cleanupBriefIds.push(briefId);
  await approveAsset(request, token, assetId);

  // ── 1) brief 상세에서 "발행 예약" 링크 노출(canOperate+isSchedulable)
  await page.goto(`/creative/${briefId}`);
  const scheduleLink = page.getByRole('link', { name: '발행 예약' });
  await expect(scheduleLink).toBeVisible();
  // href 에 assetId prefill 쿼리 포함
  await expect(scheduleLink).toHaveAttribute('href', new RegExp(`/posts\\?assetId=${assetId}`));

  // ── 2) 링크 클릭 → /posts prefill (Asset ID input 값이 시드한 assetId 와 일치)
  await scheduleLink.click();
  await expect(page).toHaveURL(new RegExp(`/posts\\?assetId=${assetId}`));
  const assetInput = page.getByLabel(/Asset ID/);
  await expect(assetInput).toHaveValue(assetId);

  // ── 3) 예약 시각 입력 → 예약 생성 → 성공 status
  // datetime-local 은 'YYYY-MM-DDTHH:mm' 포맷. 미래 1시간 후로 설정(BE 는 scheduledAt 미래 검증 없음 — 안전 마진).
  const inOneHour = new Date(Date.now() + 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16); // 'YYYY-MM-DDTHH:mm'
  await page.getByLabel(/예약 시각/).fill(inOneHour);
  await page.getByLabel(/캡션 메모/).fill('E2E 발행 예약 자동 시드');
  await page.getByRole('button', { name: '예약 생성' }).click();

  // 성공 status (role=status, aria-live=polite)
  await expect(page.getByText('예약 완료 — 목록에 반영됨.')).toBeVisible();

  // ── 4) Posts 목록에 시드한 assetId 의 행이 등재 (status=SCHEDULED 배지)
  // 행은 assetId 앞 8자리 + '…' 로 노출 → 부분 매칭
  const shortId = assetId.slice(0, 8);
  const row = page
    .getByRole('row')
    .filter({ has: page.locator('td', { hasText: shortId }) });
  await expect(row).toBeVisible();
  // 행 안에 "예약" 배지(SCHEDULED → StatusBadge "예약")
  await expect(row.getByText('예약', { exact: true })).toBeVisible();

  // ── 5) status 필터 = 예약 → 행 유지, 필터 = 발행 → 빈 상태(아직 PUBLISHED 아님)
  const filter = page.getByLabel('상태', { exact: true });
  await filter.selectOption('SCHEDULED');
  await expect(row).toBeVisible();
  await filter.selectOption('PUBLISHED');
  // EmptyView 라벨 노출
  await expect(page.getByText(/'발행' 상태의 post 가 없습니다\./)).toBeVisible();
  await filter.selectOption('');
});
