/**
 * approval.spec — 승인 큐에서 QA통과 자산 승인 → 큐에서 제거 (OWNER 세션, OWNER=승인권한).
 *
 * 멱등 + 격리:
 *  - seedTag(spec/test 단위) 로 시드 데이터 격리 — 다른 spec 누적 데이터 무관.
 *  - 단언: "타게팅한 assetId 가 승인 후 큐에서 사라짐" (불변 — 페이지네이션 cap/누적에 무영향).
 *    이전 패턴(`toHaveCount(before - 1)`) 은 페이지당 20 카드 cap + 다음 페이지 hoist 로 race
 *    발생(2026-05-23 박지훈 등재 APPROVAL-PAGINATION-RACE). 카운트 단언 폐기.
 *  - afterEach: seedTag 로 시드한 brief 일괄 DELETE — asset/approval cascade 정리.
 */
import { test, expect } from '@playwright/test';
import {
  attachConsoleGuard,
  cleanupBriefsBySeedTag,
  makeSeedTag,
  seedQaPassedAsset,
  tokenFromState,
} from './helpers';

let consoleErrors: string[];
let seedTag: string;

// 5 신규 endpoint 추가로 BE 글로벌 rate-limit(100/min) 누적 시 seedQaPassedAsset 의 seedBrief
// backoff 가 윈도우 만료까지 대기할 수 있음 → 기본 60s 부족. 윈도우 + 여유 포함.
test.setTimeout(150_000);

test.beforeEach(async ({ page }, testInfo) => {
  consoleErrors = attachConsoleGuard(page);
  seedTag = makeSeedTag('approval', testInfo.title);
});

test.afterEach(async () => {
  // 시드 격리 — 다른 spec 의 누적 큐 카드는 본 정리에 무관.
  const token = tokenFromState('owner');
  await cleanupBriefsBySeedTag(token, seedTag);
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('QA 통과 자산을 승인하면 승인 큐에서 제거된다', async ({ page, request }) => {
  // Given seedTag 로 격리된 QA_PASSED 자산 시드 — assetId 확보(불변 단언 타깃).
  const token = tokenFromState('owner');
  const { assetId } = await seedQaPassedAsset(request, token, '승인큐테스트', seedTag);

  // 승인 큐 진입 — 타깃 카드가 화면(또는 다음 페이지)에 존재.
  await page.goto('/approval');
  await expect(page.getByRole('heading', { name: '승인 대기' })).toBeVisible();

  // 타깃 카드 선택자 — data-asset-id 로 정확 식별(페이지네이션 위치 무관).
  // 큐 정렬은 createdAt desc — 방금 시드한 자산이 첫 페이지 상단에 위치.
  const targetCard = page.locator(`[data-asset-id="${assetId}"]`);
  await expect(targetCard, '타깃 자산 카드가 큐 첫 페이지에 보여야 함').toBeVisible();

  // When 타깃 카드의 승인 버튼 클릭 (다른 카드와 격리)
  await targetCard.getByRole('button', { name: '승인', exact: true }).click();

  // Then 타깃 assetId 가 큐에서 사라짐 — 불변 단언(페이지네이션 cap/다음 페이지 hoist 무영향).
  // 카운트(`toHaveCount(before - 1)`) 단언은 페이지당 20 cap + 다음 페이지 hoist 로 race 발생(폐기).
  await expect(targetCard).toHaveCount(0);
});
