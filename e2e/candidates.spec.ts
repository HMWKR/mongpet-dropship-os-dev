/**
 * candidates.spec — 후보 상세 → 사유 입력 → 승인 → 상태 "승인" 전이 (OWNER 세션).
 *
 * 멱등: 매 실행 BE API 로 새 run/후보를 시드해 NEW 상태 후보를 확보(기존 데이터 비의존).
 */
import { test, expect } from '@playwright/test';
import {
  attachConsoleGuard,
  cleanupSourcingRunsBySeedTag,
  makeSeedTag,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];
let seedTag: string;

test.beforeEach(async ({ page }, testInfo) => {
  consoleErrors = attachConsoleGuard(page);
  seedTag = makeSeedTag('candidates', testInfo.title);
});

test.afterEach(async () => {
  // 시드 격리 — seedTag 로 시드한 sourcing run 일괄 정리(cascade: candidate/score/risk/match/decision).
  // 활성 run/EXPORTED candidate 는 409 가드로 건너뜀(헬퍼 내부 콘솔 경고). 다른 spec 무관.
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('후보를 사유와 함께 승인하면 상태가 승인으로 전이된다', async ({ page, request }) => {
  // Given 새 소싱 run + 후보(NEW) 시드 (seedTag 격리 — afterEach cleanup)
  const token = tokenFromState('owner');
  const { candidateId } = await seedSourcingRun(
    request,
    token,
    `승인테스트 ${uniqueSuffix()}`,
    seedTag,
  );
  expect(candidateId, '시드된 후보가 없음').not.toBe('');

  // When 후보 상세로 이동 → 결정 사유 입력 → 승인
  await page.goto(`/candidates/${candidateId}`);
  await expect(page.getByRole('heading', { name: '결정' })).toBeVisible();

  await page.getByLabel('결정 사유 (선택)').fill('마진 우수, KC 인증 확인됨');
  await page.getByRole('button', { name: '승인', exact: true }).click();

  // Then 상태 배지(StatusBadge: rounded-full span)가 "승인" 으로 전이.
  // 결정 버튼도 "승인" 텍스트라 배지 클래스로 구분.
  const statusBadge = page.locator('span.rounded-full', { hasText: '승인' });
  await expect(statusBadge).toBeVisible();
  await expect(statusBadge).toHaveText('승인');
});
