/**
 * resilience.spec — petshop 미연동 시 graceful 처리 (OWNER 세션).
 *
 * - Performance 동기화 → CONNECTOR_ERROR → "연결 설정" 포함 한국어 alert, 크래시 없음
 * - Connector dry-run → CONNECTOR_ERROR → "연결 설정" 포함 한국어 alert, 크래시 없음
 * - 두 경우 모두 페이지 크래시(pageerror) 0 + 콘솔 치명 에러 0
 *
 * 멱등: dry-run 대상 후보는 BE API 로 시드.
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
  seedTag = makeSeedTag('resilience', testInfo.title);
});

test.afterEach(async () => {
  // 시드 격리 — Connector dry-run 은 petshop 미연동으로 실패하므로 candidate 가 EXPORTED 로
  // 전이되지 않음(409 가드 노출 0). 본 spec 의 두 테스트 중 Performance 동기화는 시드 불요지만
  // 안전망으로 cleanup 호출 — 매칭 0건이면 no-op.
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('Performance 동기화 실패 시 연결 설정 안내를 표시하고 크래시하지 않는다', async ({ page }) => {
  // Given Performance Loop
  await page.goto('/performance');
  await expect(page.getByRole('heading', { name: 'Performance Loop' })).toBeVisible();

  // When 동기화(기본 기간) 실행 — petshop 토큰 미설정 → CONNECTOR_ERROR
  await page.getByRole('button', { name: '동기화' }).click();

  // Then graceful 한국어 alert("...연결 설정을 확인해 주세요.")
  const alert = page.locator('p[role="alert"]');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('연결 설정');

  // 페이지가 살아있음(헤딩 유지) — 크래시 없음
  await expect(page.getByRole('heading', { name: 'Performance Loop' })).toBeVisible();
});

test('Connector dry-run 실패 시 연결 설정 안내를 표시하고 크래시하지 않는다', async ({ page, request }) => {
  // Given 유효 후보 시드 + Connector 페이지 (seedTag 격리 — afterEach cleanup)
  const token = tokenFromState('owner');
  const { candidateId } = await seedSourcingRun(
    request,
    token,
    `resilience ${uniqueSuffix()}`,
    seedTag,
  );
  expect(candidateId).not.toBe('');

  await page.goto('/connector');
  await expect(page.getByRole('heading', { name: 'MongPet Connector' })).toBeVisible();

  // When 후보 ID 입력 → dry-run (petshop 미연동 → CONNECTOR_ERROR)
  await page.getByLabel('후보 ID 목록').fill(candidateId);
  await page.getByRole('button', { name: 'dry-run 검증' }).click();

  // Then graceful 한국어 alert
  const alert = page.locator('p[role="alert"]');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('연결 설정');

  await expect(page.getByRole('heading', { name: 'MongPet Connector' })).toBeVisible();
});
