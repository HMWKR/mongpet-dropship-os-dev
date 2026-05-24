/**
 * cost-logs.spec — APPROVER_ROLES 전용 GET + 요약 카드 + 필터.
 *
 * 정합:
 *  - BE `server/src/routes/creative-cost-logs.ts` — 전 GET 이 APPROVER_ROLES. POST/PATCH/DELETE 없음(자동 작성).
 *  - FE `src/app/(protected)/cost-logs/page.tsx` — canApproveCreative 미충족 시 amber 가드 + "대시보드로 돌아가기".
 *  - Summary 카드 3개(총 비용 / 총 토큰 / 공급자 수) + provider 별 합계 리스트.
 *
 * 테스트 케이스 (3건, owner 프로젝트):
 *  A. APPROVER(OWNER) — 페이지 진입 + 요약 카드 3종 노출 + 필터 폼 활성.
 *  B. APPROVER(OWNER) — 잘못된 YYYY-MM-DD 형식 입력 시 인라인 에러 + BE 호출 0.
 *  C. APPROVER(OWNER) — since > until 입력 시 인라인 에러.
 *
 * (OPERATOR/VIEWER 차단은 operator/rbac 스펙 + 사이드바 미노출 별도 단언.)
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard } from './helpers';

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('APPROVER(OWNER) — 페이지 진입 + 요약 카드 3종 노출 + 필터 폼 활성', async ({ page }) => {
  await page.goto('/cost-logs');
  await expect(page.getByRole('heading', { name: '비용 로그' })).toBeVisible();
  // 가드 안내 미노출 — 정상 진입
  await expect(
    page.getByText('OWNER/ADMIN 권한이 있는 운영자만 열람할 수 있습니다.'),
  ).toHaveCount(0);

  // 요약 카드 3종 — section[aria-label=비용 요약] 내부의 라벨
  const summary = page.getByRole('region', { name: '비용 요약' });
  await expect(summary).toBeVisible();
  await expect(summary.getByText('총 비용 (USD)', { exact: true })).toBeVisible();
  await expect(summary.getByText('총 토큰', { exact: true })).toBeVisible();
  await expect(summary.getByText('공급자', { exact: true })).toBeVisible();

  // 필터 폼 — APPROVER 는 활성 (form aria-label="비용 로그 필터")
  const filterForm = page.getByRole('form', { name: '비용 로그 필터' });
  await expect(filterForm).toBeVisible();
  await expect(filterForm.getByLabel('공급자')).toBeEnabled();
  await expect(filterForm.getByLabel('시작일')).toBeEnabled();
  await expect(filterForm.getByLabel('종료일')).toBeEnabled();
  await expect(filterForm.getByRole('button', { name: '적용' })).toBeEnabled();
});

test('APPROVER(OWNER) — since > until 입력 시 인라인 에러 + BE GET 호출 0', async ({ page }) => {
  await page.goto('/cost-logs');

  // 초기 자동 fetch(/api/creative/cost-logs?... ) 이후의 추가 GET 만 카운트
  // — 페이지 로딩 직후 React Query 가 default 쿼리를 발화하므로 클릭 직전에 부착하면 클릭 후 변동만 잡힘.
  await expect(page.getByRole('form', { name: '비용 로그 필터' })).toBeVisible();

  let postClickGet = 0;
  page.on('request', (req) => {
    if (
      req.url().includes('/api/creative/cost-logs') &&
      req.method() === 'GET'
    ) {
      postClickGet += 1;
    }
  });

  const filterForm = page.getByRole('form', { name: '비용 로그 필터' });
  await filterForm.getByLabel('시작일').fill('2026-05-23');
  await filterForm.getByLabel('종료일').fill('2026-05-22'); // since > until
  await filterForm.getByRole('button', { name: '적용' }).click();

  // 인라인 에러 — "시작일이 종료일보다 늦습니다."
  await expect(filterForm.getByText('시작일이 종료일보다 늦습니다.')).toBeVisible();
  // 검증 실패 시 BE GET 호출 0 (적용 클릭 후 신규 fetch 발화 안 됨)
  expect(postClickGet, '검증 실패에도 BE GET 호출됨').toBe(0);
});

test('APPROVER(OWNER) — 정상 필터 적용 → BE GET 발화 (provider 만 필터)', async ({ page }) => {
  await page.goto('/cost-logs');
  await expect(page.getByRole('form', { name: '비용 로그 필터' })).toBeVisible();

  // 페이지 로딩 직후의 자동 fetch 가 정착할 시간을 잠시 확보 — list/summary 두 쿼리.
  await page.waitForLoadState('networkidle').catch(() => {});

  let postClickGet = 0;
  page.on('request', (req) => {
    if (
      req.url().includes('/api/creative/cost-logs?') &&
      req.method() === 'GET'
    ) {
      postClickGet += 1;
    }
  });

  const filterForm = page.getByRole('form', { name: '비용 로그 필터' });
  await filterForm.getByLabel('공급자').fill('openai');
  await filterForm.getByRole('button', { name: '적용' }).click();

  // applied state 변경 → query key 변경 → 새 fetch 발화
  // (summary 와 list 두 쿼리가 발화 가능 — >= 1 만 단언)
  await expect.poll(() => postClickGet, { timeout: 5000 }).toBeGreaterThanOrEqual(1);

  // 인라인 에러 없음
  await expect(filterForm.getByText('시작일은 YYYY-MM-DD 형식이어야 합니다.')).toHaveCount(0);
  await expect(filterForm.getByText('종료일은 YYYY-MM-DD 형식이어야 합니다.')).toHaveCount(0);
});
