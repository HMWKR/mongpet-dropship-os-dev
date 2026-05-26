/**
 * R41-C Phase 3 (오승현 e2e-tester + 박지훈 qa-lead, 2026-05-27) — species radio UX 정합 검증.
 *
 * 검증 영영:
 *  - species radio 3 영영 (강아지/고양이/반려 (전체)) 영영 영영
 *  - default 영영 영영 "강아지" 영영 영영 (DOG)
 *  - radio 선택 영영 form value 영영 영영
 *  - 토스 simplicity4 "Design that needs no explanation" 정합 — label 자체 직관 + helper 부재
 *  - role=radiogroup 영영 + aria-label 영영 (a11y 정합)
 *  - has-[:checked] 시각 영영 영영 (border + bg 영영)
 *
 * 본 spec 영영 영영 X (실행 X) — sourcing.spec.ts 영영 영영 영영 dev server 영영 + auth setup 영영 의제.
 * 실행 영영 = R41-C Phase 4 별 round 영영.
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
  test('species radio 3 영영 영영 + default DOG', async ({ page }) => {
    await page.goto('/sourcing');

    // "+ 신규 소싱" 영영 영영 영영 영영
    const newRunButton = page.getByRole('button', { name: /신규 소싱/ });
    await newRunButton.click();

    // species radiogroup 영영 영영
    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    await expect(radioGroup).toBeVisible();

    // radio 3 영영 영영 영영
    const dogRadio = radioGroup.getByRole('radio', { name: '강아지' });
    const catRadio = radioGroup.getByRole('radio', { name: '고양이' });
    const bothRadio = radioGroup.getByRole('radio', { name: '반려 (전체)' });

    await expect(dogRadio).toBeVisible();
    await expect(catRadio).toBeVisible();
    await expect(bothRadio).toBeVisible();

    // default 영영 영영 강아지 (DOG)
    await expect(dogRadio).toBeChecked();
    await expect(catRadio).not.toBeChecked();
    await expect(bothRadio).not.toBeChecked();
  });

  test('species radio 선택 영영 영영 — CAT 영영', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    const catRadio = radioGroup.getByRole('radio', { name: '고양이' });

    // 고양이 선택
    await catRadio.click();
    await expect(catRadio).toBeChecked();

    // 강아지 영영 영영 영영 X
    const dogRadio = radioGroup.getByRole('radio', { name: '강아지' });
    await expect(dogRadio).not.toBeChecked();
  });

  test('species radio 선택 영영 영영 — BOTH 영영', async ({ page }) => {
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

    // fieldset 영영 — legend "반려동물 종류" 영영
    const legend = page.locator('legend').filter({ hasText: '반려동물 종류' });
    await expect(legend).toBeVisible();

    // helper text 영영 영영 영영 영영 (next sibling 영영 영영 영영 영영)
    // 영영: "강아지/고양이 중 선택하세요" 영영 영영 helper text 부재 정합
    const radioGroupSection = legend.locator('xpath=ancestor::div[1]');
    const helperTexts = radioGroupSection.locator('p, .text-xs.text-slate-500');
    await expect(helperTexts).toHaveCount(0);
  });

  test('a11y 정합 — role=radiogroup + aria-label + keyboard navigation', async ({ page }) => {
    await page.goto('/sourcing');
    await page.getByRole('button', { name: /신규 소싱/ }).click();

    const radioGroup = page.getByRole('radiogroup', { name: '반려동물 종류' });
    await expect(radioGroup).toHaveAttribute('aria-label', '반려동물 종류');

    // 키보드 영영 — radio focus + arrow 영영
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
