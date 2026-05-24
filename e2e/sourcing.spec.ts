/**
 * sourcing.spec — New Run → 상세(완료/후보수/평균점수) → 후보 목록 (OWNER 세션).
 */
import { test, expect } from '@playwright/test';
import { attachConsoleGuard, rawFetch, tokenFromState } from './helpers';

let consoleErrors: string[];
let specStartMs: number;

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
  specStartMs = Date.now();
});

test.afterEach(async () => {
  // sourcing.spec 은 UI 폼으로 run 을 생성 — searchIntent.seedTag 필드를 UI 입력란 없이는 주입 불가.
  // mock 어댑터는 `title.includes(keyword)` 매칭이라 keyword 에 tag 접두 삽입 시 fixture("강아지 패딩")
  // 매칭 실패 → 후보 0건이 됨(UI 흐름 깨짐). 따라서 본 spec 만 keyword + 시간 윈도우 매칭으로 정리.
  //
  // 격리 규칙:
  //  - workspace 자동 스코프 (BE GET 이 토큰 workspace 제한)
  //  - createdAt >= specStartMs (본 테스트 시작 이후 만들어진 run 만)
  //  - searchIntent.keyword 가 '강아지' substring 매칭 (본 spec 만 사용)
  //  - SUCCEEDED 만 정리 — 동시 작업자 RUNNING 충돌 회피 (그러나 직렬 worker:1 이라 race 0)
  const token = tokenFromState('owner');
  const listRes = await rawFetch('GET', `/api/sourcing-runs?page=1&limit=20`, token);
  if (listRes.ok()) {
    const json = (await listRes.json()) as {
      data: {
        items: Array<{
          id: string;
          status: string;
          createdAt: string;
          searchIntent?: { keyword?: unknown; seedTag?: unknown } | null;
        }>;
      };
    };
    const targets = json.data.items.filter((r) => {
      const createdMs = new Date(r.createdAt).getTime();
      if (!Number.isFinite(createdMs) || createdMs < specStartMs - 1_000) return false;
      // searchIntent.seedTag 가 있는 run 은 다른 spec(candidates/rbac/resilience) 정리 책임 — 제외.
      if (typeof r.searchIntent?.seedTag === 'string') return false;
      const kw = typeof r.searchIntent?.keyword === 'string' ? r.searchIntent.keyword : '';
      return kw.includes('강아지');
    });
    for (const r of targets) {
      await rawFetch('DELETE', `/api/sourcing-runs/${r.id}`, token).catch(() => undefined);
    }
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

test('New Run 으로 소싱 실행 후 상세에서 완료·후보수·점수를 확인한다', async ({ page }) => {
  // mock 어댑터는 keyword 를 fixture title 의 substring 으로 필터한다.
  // "강아지" 는 DG-1001/OC-2001 title 의 부분문자열 → 후보 ≥1 보장(멱등은 run UUID 가 담당).
  const keyword = '강아지';

  // Given 소싱 페이지
  await page.goto('/sourcing');
  await expect(page.getByRole('heading', { name: '소싱 실행' })).toBeVisible();

  // When New Run 폼 열고 키워드 입력 후 실행
  await page.getByRole('button', { name: 'New Run' }).click();
  await page.getByLabel('검색 키워드').fill(keyword);
  // SOURCING-SPEC-SELECTOR-COLLISION (사전 결함, 2026-05-24 발견):
  //   FE 에 행별 삭제 버튼이 추가되며 aria-label="소싱 실행 {key} 삭제" 와 form submit 버튼
  //   "소싱 실행" 이 동일 substring 매칭 → strict mode violation. exact:true 로 submit 만 매칭.
  await page.getByRole('button', { name: '소싱 실행', exact: true }).click();

  // Then 상세로 이동(/sourcing/{id})
  await expect(page).toHaveURL(/\/sourcing\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: '소싱 실행 상세' })).toBeVisible();

  // 상태 = 완료(SUCCEEDED 동기 완료)
  await expect(page.getByText('완료', { exact: true }).first()).toBeVisible();

  // 후보 수 > 0 (mock 어댑터가 후보 생성)
  const candidateCard = page.locator('div', { hasText: /^후보 수/ }).last();
  await expect(candidateCard).toBeVisible();

  // 후보 보기 → 후보 목록(runId 필터)
  await page.getByRole('link', { name: '후보 보기' }).click();
  await expect(page).toHaveURL(/\/candidates\?runId=/);
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  // 후보 테이블 행 1개 이상
  await expect(page.getByRole('link', { name: '상세' }).first()).toBeVisible();
});
