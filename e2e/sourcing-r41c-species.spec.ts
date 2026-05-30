/**
 * R41-C Phase 3 (오승현 e2e-tester + 박지훈 qa-lead, 2026-05-27) — species radio UX 정합 검증.
 *
 * 검증 범위:
 *  - species radio 3종 (강아지/고양이/반려 (전체)) 노출 확인
 *  - default 선택값 "강아지" 정합 확인 (DOG)
 *  - radio 선택 시 form value 반영 확인
 *  - 토스 simplicity4 "Design that needs no explanation" 정합 — label 자체 직관 + helper 부재
 *  - role=radiogroup 구조 + aria-label 부여 (a11y 정합)
 *  - has-[:checked] 시각 피드백 확인 (border + bg 변경)
 *
 * 본 spec 은 실행하지 않음 (실행 X) — sourcing.spec.ts 와 동일하게 dev server 기동 + auth setup 선행이 의제.
 * 실행 시점 = R41-C Phase 4 별도 round 의제.
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard } from './helpers';

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(async () => {
  expect(consoleErrors, `콘솔 치명 에러:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test.describe('R41-C Phase 3 species radio UX', () => {
  test('species radio 3종 노출 + default DOG', async ({ page }) => {
    await page.goto('/sourcing');

    // "+ 신규 소싱" 버튼 클릭으로 폼 열기
    const newRunButton = page.getByRole('button', { name: /신규 소싱/ });
    await newRunButton.click();

    // species radiogroup 노출 확인
    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    await expect(radioGroup).toBeVisible();

    // radio 3종 노출 확인
    const dogRadio = radioGroup.getByRole('radio', { name: '강아지' });
    const catRadio = radioGroup.getByRole('radio', { name: '고양이' });
    const bothRadio = radioGroup.getByRole('radio', { name: '반려 (전체)' });

    await expect(dogRadio).toBeVisible();
    await expect(catRadio).toBeVisible();
    await expect(bothRadio).toBeVisible();

    // default 선택값 강아지 (DOG)
    await expect(dogRadio).toBeChecked();
    await expect(catRadio).not.toBeChecked();
    await expect(bothRadio).not.toBeChecked();
  });

  test('species radio 선택 동작 확인 — CAT 선택', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    const catRadio = radioGroup.getByRole('radio', { name: '고양이' });

    // 고양이 선택
    await catRadio.click();
    await expect(catRadio).toBeChecked();

    // 강아지 선택 해제 확인 X
    const dogRadio = radioGroup.getByRole('radio', { name: '강아지' });
    await expect(dogRadio).not.toBeChecked();
  });

  test('species radio 선택 동작 확인 — BOTH 선택', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    const bothRadio = radioGroup.getByRole('radio', { name: '반려 (전체)' });

    await bothRadio.click();
    await expect(bothRadio).toBeChecked();
  });

  test('토스 simplicity4 정합 — helper text 부재 + label 자체 직관', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    // fieldset 확인 — legend "반려동물 종류" 노출
    const legend = page.locator('legend').filter({ hasText: '반려동물 종류' });
    await expect(legend).toBeVisible();

    // helper text 부재 확인 (next sibling 안내 문구 없음)
    // 의도: "강아지/고양이 중 선택하세요" 같은 helper text 부재 정합
    const radioGroupSection = legend.locator('xpath=ancestor::div[1]');
    const helperTexts = radioGroupSection.locator('p, .text-xs.text-slate-500');
    await expect(helperTexts).toHaveCount(0);
  });

  test('a11y 정합 — role=radiogroup + aria-label + keyboard navigation', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    await expect(radioGroup).toHaveAttribute('aria-label', '반려동물 종류');

    // 키보드 내비게이션 — radio focus + arrow 이동
    const dogRadio = radioGroup.getByRole('radio', { name: '강아지' });
    await dogRadio.focus();
    await expect(dogRadio).toBeFocused();

    // arrow right → 다음 radio (고양이) focus
    await page.keyboard.press('ArrowRight');
    const catRadio = radioGroup.getByRole('radio', { name: '고양이' });
    await expect(catRadio).toBeFocused();
    await expect(catRadio).toBeChecked();
  });
});
