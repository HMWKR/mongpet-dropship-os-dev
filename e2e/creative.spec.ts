/**
 * creative.spec — New Brief → 상세 → 캐러셀 생성(AI 표시 배지) → QA 실행(QA 통과/PASS) (OWNER 세션).
 *
 * 멱등: brief 제목에 타임스탬프. carousel mock 콘텐츠는 위험 표현 없음 + aiDisclosed=true → QA PASS 결정적.
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard, uniqueSuffix } from './helpers';

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('Brief 생성 → 캐러셀 생성(AI 표시) → QA 실행(QA 통과)', async ({ page }) => {
  const title = `겨울 패딩 캐러셀 ${uniqueSuffix()}`;

  // Given Creative Studio
  await page.goto('/creative');
  await expect(page.getByRole('heading', { name: 'Creative Studio' })).toBeVisible();

  // When New Brief 폼 → 제목 입력 → 생성
  await page.getByRole('button', { name: 'New Brief' }).click();
  await page.getByLabel('brief 제목').fill(title);
  await page.getByRole('button', { name: '생성', exact: true }).click();

  // 폼이 닫히고 목록에 brief 카드 노출 → 상세 진입
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(/\/creative\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // 캐러셀 타입 선택(기본값 carousel) → 생성
  await page.getByRole('button', { name: '생성', exact: true }).click();

  // Then 생성된 자산 행 + "AI 표시" 배지 노출
  await expect(page.getByText('AI 표시')).toBeVisible();
  await expect(page.getByText('CAROUSEL')).toBeVisible();

  // QA 실행 → 결과 "QA 통과"(PASS)
  await page.getByRole('button', { name: 'QA 실행' }).click();
  // QA 결과 status 영역에 PASS 배지 + 자산 상태 QA 통과
  await expect(page.getByText('QA 통과')).toBeVisible();
  await expect(page.getByText('PASS', { exact: true })).toBeVisible();
});
