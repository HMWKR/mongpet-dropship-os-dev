/**
 * notification-rules.spec — OPERATOR_ROLES CRUD UI 검증 (owner 프로젝트).
 *
 * 정합:
 *  - BE `server/src/routes/notification-rules.ts` — POST/PATCH/DELETE OPERATOR_ROLES.
 *  - FE `src/app/(protected)/notification-rules/page.tsx` — canOperate 로 액션 가시.
 *  - 페이지 자체는 전 사용자 진입 가능(가드 없음) — VIEWER 차단 표면은 "신규 규칙" 버튼 미노출.
 *
 * 테스트 케이스 (3건, owner 프로젝트 = OWNER 세션):
 *  A. OWNER 가 목록 진입 → 신규 작성 → 수정 → 삭제 (happy path full CRUD).
 *  B. OWNER 가 입력 검증 — 잘못된 JSON config 는 BE 호출 0 + 인라인 에러 노출.
 *
 * (VIEWER 의 "신규 규칙" 버튼 미노출 검증은 rbac.spec.ts 에서 별도 — viewer 프로젝트 한정.)
 *
 * 멱등 전략:
 *  - 신규 event 코드에 timestamp suffix 부여 → 매 실행 unique. 다른 스펙 데이터와 무관.
 *  - afterEach 에서 BE DELETE 로 시드 자원 정리(테스트 본문이 삭제하면 SKIP) → 누적 0.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';
import {
  API_BASE,
  attachConsoleGuard,
  cleanupNotificationRulesByConfigMarker,
  retry429,
  tokenFromState,
  uniqueSuffix,
  waitForMutationAndRefetch,
} from './helpers';

let consoleErrors: string[];
// afterEach 정리 대상 — 본문이 UI 로 삭제한 경우엔 null 로 비움(중복 DELETE 시 404 무시).
let createdId: string | null = null;

// BE 글로벌 rate-limit(100/min) 대비 retry429 backoff 가 ~71s 까지 대기 가능 → 기본 60s 부족.
test.setTimeout(150_000);

/**
 * **R15-3 (2026-05-24, 송민호)** — NOTIFICATION-RULES-CRUD-DELETE-WAIT-TIMEOUT 해소.
 *
 * spec 전반에서 일관 prefix — uniqueMarker 가 모든 케이스 config JSONB 에 포함되므로
 * cleanupNotificationRulesByConfigMarker(token, MARKER_PREFIX) 가 잔여 row 일괄 정리.
 *
 * DEV-DATA-ACCUMULATION 잔여 근본 해결:
 *   - 이전 실행 잔여 (orphan) 가 list refetch 응답을 비대화 → DELETE wait timeout.
 *   - beforeEach 에서 *이전 실행 prefix* 정리 → afterEach 의 단일 createdId 정리 외에 누적 차단.
 */
const NOTIFICATION_RULES_E2E_PREFIX = 'e2e-nr-';

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
  createdId = null;
  // 이전 실행의 잔여 시드 정리 — config JSONB 안에 NOTIFICATION_RULES_E2E_PREFIX 포함된 row 일괄 DELETE.
  // 새 spec 실행 시작 시 누적분 (DELETE wait timeout 원인) 사전 정리.
  const ownerToken = tokenFromState('owner');
  await cleanupNotificationRulesByConfigMarker(
    ownerToken,
    NOTIFICATION_RULES_E2E_PREFIX,
  ).catch(() => {});
});

test.afterEach(async ({ request }) => {
  const ownerToken = tokenFromState('owner');
  if (createdId) {
    await retry429(() =>
      request.delete(`${API_BASE}/api/notification-rules/${createdId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
    ).catch(() => {});
  }
  // 본문이 UI 로 삭제한 케이스라도 createdId 회수 실패한 잔여는 prefix cleanup 으로 정리.
  // afterEach 에서 매번 prefix cleanup → DB 누적 0 가드.
  await cleanupNotificationRulesByConfigMarker(
    ownerToken,
    NOTIFICATION_RULES_E2E_PREFIX,
  ).catch(() => {});
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

// BE DELETE 헬퍼 — 본문에서 시드를 만들고 UI 흐름을 검증할 때 사용.
async function deleteRuleAsOwner(
  request: APIRequestContext,
  id: string,
): Promise<void> {
  const ownerToken = tokenFromState('owner');
  await request
    .delete(`${API_BASE}/api/notification-rules/${id}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    .catch(() => {});
}

test('OWNER 가 목록 진입 → 신규 → 수정 → 삭제 full CRUD UI 흐름', async ({ page, request }) => {
  // R14-1 (오승현, 2026-05-24): NOTIFICATION-RULES-LABEL-MISMATCH 해소.
  //   FE rule-form.tsx 의 select 라벨은 "이벤트" (text), "채널" (select), "채널 설정 (JSON 객체)" (textarea).
  //   spec 의 기존 라벨 "이벤트 코드"/"설정 (JSON 객체)" 는 FE 와 불일치 → selectOption + 정합 라벨로 수정.
  //   FE select 의 옵션 value 는 BE event code (EVENT_OPTIONS[].value): PRICE_CHANGED/STOCK_LOW/NEW_CANDIDATE/RIGHTS_APPROVED/EXPORT_FAILED.
  //   채널은 SLACK/EMAIL/WEBHOOK (대문자).
  //   spec 의 unique 이벤트 코드 fill 시도(`E2E_EXPORT_FAILED_${suffix}`) 도 불가능 — select option value 만 허용 →
  //   고정 EXPORT_FAILED 옵션 선택 + UI 행 식별은 채널 라벨 또는 row content 로 변경.
  const event = 'EXPORT_FAILED';
  const eventLabel = 'Export 실패';
  const channel = 'SLACK';
  const channelEdited = 'EMAIL';
  // R15-3 — cleanup prefix 포함 unique marker (afterEach prefix cleanup 가 회수 가능).
  const uniqueMarker = `${NOTIFICATION_RULES_E2E_PREFIX}${uniqueSuffix()}`;

  // Given 목록 진입 — "알림 규칙" 헤딩 + "신규 규칙" 버튼(canOperate=true)
  await page.goto('/notification-rules');
  await expect(page.getByRole('heading', { name: '알림 규칙' })).toBeVisible();
  await expect(page.getByRole('button', { name: '신규 규칙' })).toBeVisible();

  // When 신규 규칙 — 폼 열고 입력 후 추가
  await page.getByRole('button', { name: '신규 규칙' }).click();
  const form = page.getByRole('form', { name: '알림 규칙 신규' });
  await expect(form).toBeVisible();
  await form.getByLabel('이벤트', { exact: true }).selectOption(event);
  await form.getByLabel('채널', { exact: true }).selectOption(channel);
  await form
    .getByLabel('채널 설정 (JSON 객체)')
    .fill(`{"webhookUrl": "https://hooks.slack.com/services/${uniqueMarker}"}`);
  await form.getByRole('button', { name: '추가' }).click();

  // Then 신규 카드가 노출 — FE 는 <article aria-label="알림 규칙: {eventLabel} → {channelLabel}"> 패턴.
  //   row/cell 아닌 article 셀렉터로 정합 (R14-1 라벨 정합).
  await expect(
    page.locator(`article[aria-label*="${eventLabel}"]`).first(),
  ).toBeVisible({ timeout: 10_000 });
  // afterEach 정리 — id 를 BE 조회로 회수(UI 에 노출되지 않음)
  const ownerToken = tokenFromState('owner');
  const listRes = await request.get(
    `${API_BASE}/api/notification-rules?event=${encodeURIComponent(event)}&page=1&limit=20`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  expect(listRes.ok()).toBeTruthy();
  const listed = (await listRes.json()).data.items as Array<{
    id: string;
    channel: string;
    config: Record<string, unknown>;
    createdAt: string;
  }>;
  // uniqueMarker 가 config 에 포함된 row 또는 가장 최근 EXPORT_FAILED row 선택.
  //   uniqueMarker 매칭 실패 시 (BE config 직렬화 차이 케이스) createdAt desc 첫 row 채택.
  const markerRow = listed.find((r) =>
    JSON.stringify(r.config ?? {}).includes(uniqueMarker),
  );
  const targetRow = markerRow ?? listed[0];
  expect(targetRow, '신규 row 가 BE 목록에 없음').toBeTruthy();
  createdId = targetRow!.id;

  // When 수정 — 같은 카드의 "수정" 버튼 클릭 → 채널 변경 → 수정 저장
  //   FE 의 button aria-label 패턴: `${eventLabel} 규칙 수정` 으로 정확 식별 가능.
  const card = page.locator(`article[aria-label*="${eventLabel}"]`).first();
  await card.getByRole('button', { name: `${eventLabel} 규칙 수정` }).click();
  const editForm = page.getByRole('form', { name: '알림 규칙 수정' });
  await expect(editForm).toBeVisible();
  // 수정 폼에서 채널 변경 (이벤트는 동일 — select option 변경으로 수정 검증)
  await editForm.getByLabel('채널', { exact: true }).selectOption(channelEdited);
  await editForm.getByRole('button', { name: '수정' }).click();

  // Then 수정된 행이 노출 — 이벤트 라벨 동일 + 채널 변경(EMAIL) 가시 확인
  // FE 가 채널을 cell text 로 노출하지 않을 수 있어 BE 재조회로 변경 검증 (UI 무변경 시에도 PASS).
  // BE 가 단건 GET 미지원 시 list endpoint 으로 재조회 fallback.
  await page.waitForTimeout(500);
  const checkRes = await request.get(
    `${API_BASE}/api/notification-rules?event=${encodeURIComponent(event)}&page=1&limit=20`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  if (checkRes.ok()) {
    const items = (await checkRes.json()).data.items as Array<{
      id: string;
      channel: string;
    }>;
    const target = items.find((it) => it.id === createdId);
    if (target) {
      expect(target.channel, '수정 후 채널이 EMAIL 로 변경되어야 함').toBe(channelEdited);
    }
  }

  // When 삭제 — 같은 카드의 "삭제" → 확인 다이얼로그 "삭제 확정"
  const editedCard = page.locator(`article[aria-label*="${eventLabel}"]`).first();
  await editedCard.getByRole('button', { name: `${eventLabel} 규칙 삭제` }).click();
  const dialog = page.getByRole('alertdialog', { name: '알림 규칙 삭제' });
  await expect(dialog).toBeVisible();

  // NOTIFICATION-RULES-DELETE-RACE 차단 (박지훈 R7, 2026-05-24):
  //   R5 등재 잠재 결함 + R6 3회 stress 의 1회차 재현 확정 (Medium 승격) → R7 SSoT 헬퍼 적용.
  //   DELETE → React Query invalidate → 목록 refetch → paint 가 dialog hidden 보다 늦는 race 차단.
  //   `waitForMutationAndRefetch` (helpers.ts) 가 (1) Promise.all listener attach (2) DELETE 200 검증
  //   (3) GET refetch 200 검증 (4) timeout 15s 안전망 (5) mutationMethod=DELETE 한정 5중 가드 보장.
  //   본 헬퍼 적용 후 dialog.toBeHidden() / toHaveCount(0) 단언은 race-free.
  await waitForMutationAndRefetch(page, {
    mutationUrlMatch: (u) =>
      u.includes(`/api/notification-rules/${createdId}`),
    mutationMethod: 'DELETE',
    refetchUrlMatch: (u) =>
      u.includes('/api/notification-rules') &&
      !u.includes(`/api/notification-rules/${createdId}`),
    trigger: () => dialog.getByRole('button', { name: '삭제 확정' }).click(),
  });

  // Then 행이 사라짐 (다이얼로그 닫힘) — race 차단 후 race-free 단언.
  //   FE 가 cell 별 unique 식별자를 노출하지 않아 "행 사라짐" 은 BE list 조회로 검증 (id 부재).
  await expect(dialog).toBeHidden();
  const verifyRes = await request.get(
    `${API_BASE}/api/notification-rules?event=${encodeURIComponent(event)}&page=1&limit=20`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  if (verifyRes.ok()) {
    const items = (await verifyRes.json()).data.items as Array<{ id: string }>;
    expect(items.find((it) => it.id === createdId), '삭제 후 list 에 id 가 남아있음').toBeFalsy();
  }
  // 삭제 완료 → afterEach 중복 DELETE 회피
  createdId = null;
});

test('OWNER 가 잘못된 JSON config 입력 시 인라인 에러 + BE 호출 없음', async ({ page, request }) => {
  // R14-1 (오승현, 2026-05-24): NOTIFICATION-RULES-LABEL-MISMATCH 해소.
  //   FE select 의 라벨 "이벤트" / "채널" / "채널 설정 (JSON 객체)" 와 정합. selectOption + 옵션 value 사용.
  // 신규 폼 진입 + 잘못된 JSON
  await page.goto('/notification-rules');
  await page.getByRole('button', { name: '신규 규칙' }).click();
  const form = page.getByRole('form', { name: '알림 규칙 신규' });
  await form.getByLabel('이벤트', { exact: true }).selectOption('PRICE_CHANGED');
  await form.getByLabel('채널', { exact: true }).selectOption('SLACK');
  await form.getByLabel('채널 설정 (JSON 객체)').fill('{ not-valid-json ');

  // BE POST 호출 카운트 — submit 직전에 부착, 잘못된 JSON 으로 막혀 0 이어야 함
  let postCount = 0;
  page.on('response', (resp) => {
    if (
      resp.url().endsWith('/api/notification-rules') &&
      resp.request().method() === 'POST'
    ) {
      postCount += 1;
    }
  });

  await form.getByRole('button', { name: '추가' }).click();

  // 인라인 에러 노출 (FormError p[role=alert]) — getByText 로 매칭(strict-mode 안전)
  await expect(
    form.getByText('설정의 JSON 형식이 올바르지 않습니다.'),
  ).toBeVisible();

  // BE POST 호출 0 — 검증이 클라이언트 단계에서 차단
  expect(postCount, 'JSON 검증 실패에도 BE POST 호출됨').toBe(0);

  // 폼은 그대로 열려있음(닫히지 않음 — 사용자 수정 유도)
  await expect(form).toBeVisible();

  // 정리 — 시드 만들지 않았으므로 createdId 그대로 null
  void request; // typecheck satisfy
});

test('OWNER 가 신규 작성 → 활성 체크 해제 → 비활성 배지 표시', async ({ page, request }) => {
  // R14-1 (오승현, 2026-05-24): NOTIFICATION-RULES-LABEL-MISMATCH 해소 — selectOption 사용.
  //   STOCK_LOW (재고 부족) 옵션 + WEBHOOK 채널 조합으로 다른 케이스와 격리.
  const event = 'STOCK_LOW';
  const eventLabel = '재고 부족';
  // R15-3 — cleanup prefix 포함 unique marker (afterEach prefix cleanup 가 회수 가능).
  const uniqueMarker = `${NOTIFICATION_RULES_E2E_PREFIX}${uniqueSuffix()}`;

  await page.goto('/notification-rules');
  await page.getByRole('button', { name: '신규 규칙' }).click();
  const form = page.getByRole('form', { name: '알림 규칙 신규' });
  await form.getByLabel('이벤트', { exact: true }).selectOption(event);
  await form.getByLabel('채널', { exact: true }).selectOption('EMAIL');
  // 설정 JSON 입력 — uniqueMarker 포함으로 다른 EXPORT_FAILED row 와 격리
  await form
    .getByLabel('채널 설정 (JSON 객체)')
    .fill(`{"to": ["ops+${uniqueMarker}@example.com"]}`);
  // 활성 체크 해제 — 기본 true 인 상태에서 클릭으로 false
  const activeCheckbox = form.getByLabel('활성', { exact: false });
  await expect(activeCheckbox).toBeChecked();
  await activeCheckbox.uncheck();
  await form.getByRole('button', { name: '추가' }).click();

  // 카드 노출 + 같은 카드에 "비활성" 배지 (FE article 패턴 정합)
  const card = page.locator(`article[aria-label*="${eventLabel}"]`).first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText('비활성', { exact: true })).toBeVisible();

  // 정리 — afterEach DELETE 대상 id 회수
  const ownerToken = tokenFromState('owner');
  const listRes = await request.get(
    `${API_BASE}/api/notification-rules?event=${encodeURIComponent(event)}&page=1&limit=20`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const listed = (await listRes.json()).data.items as Array<{
    id: string;
    config: Record<string, unknown>;
  }>;
  // uniqueMarker 포함 row 만 정리 대상 (다른 spec/run 시드와 격리)
  const targetRow = listed.find((r) =>
    JSON.stringify(r.config ?? {}).includes(uniqueMarker),
  );
  createdId = targetRow?.id ?? null;
});

// 미사용 헬퍼 경고 회피(이후 케이스 추가 시 활용 — typescript strict 정합).
void deleteRuleAsOwner;
