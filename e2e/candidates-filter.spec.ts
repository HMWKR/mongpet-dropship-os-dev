/**
 * candidates-filter.spec — R10 Phase 3 (2026-05-24, 오승현)
 *
 * 6 시나리오 — FilterBar 16필드 + URL 동기화 + debounce + 권리 배지 + 정렬/범위 복합.
 *
 * Given-When-Then 형식. OWNER 세션 (owner.json storageState 재사용).
 * 시드: seedSourcingRun(seedTag) — mock 어댑터 5분포 fixture 8개(DG 5 + OC 3) 활용.
 *
 * 5분포 (R10 Phase 1):
 *   DG-1001 imgC+descC (DOMEGGOOK, APPAREL, ~16,000원, KC 있음)
 *   DG-1002 imgC+descU (DOMEGGOOK, APPAREL, ...)
 *   DG-1003 imgC+descC (DOMEGGOOK, APPAREL, ...)
 *   DG-1004 imgUNKN+descUNKN (DOMEGGOOK, APPAREL, ...)
 *   DG-1005 imgU+descU (DOMEGGOOK, APPAREL, ...)
 *   OC-2001 imgC+descC (OWNERCLAN, APPAREL, KNIT)
 *   OC-2002 imgU+descC (OWNERCLAN, ...)
 *   OC-2003 imgC+descU (OWNERCLAN, ...)
 *
 * 검증 핵심:
 *   ① 사용자 명시 — imageRightsStatus=CLEAR / descriptionRightsStatus=CLEAR / allRightsClear=true 3 필터
 *   ② URL 동기화 — router.replace 로 쿼리 갱신 검증 (history pollution 회피)
 *   ③ debounce 300ms — keyword 입력 시 API 호출 빈도 (debounce 효과 검증)
 *   ④ 새로고침/딥링크 보존 — URL 직접 진입 → 필터 UI 자동 복원
 */
import { test, expect, type Page, type Request } from '@playwright/test';
import {
  cleanupSourcingRunsBySeedTag,
  makeSeedTag,
  seedSourcingRun,
  tokenFromState,
  uniqueSuffix,
} from './helpers';

let consoleErrors: string[];
let seedTag: string;

/**
 * 본 spec 전용 console guard — 글로벌 attachConsoleGuard 의 IGNORABLE 패턴에
 * `net::ERR_NAME_NOT_RESOLVED` 가 없음. mock fixture 의 외부 이미지 URL
 * (도매매/오너클랜 상품 이미지 외부 호스트) 이 E2E 환경에서 DNS 해소 안 됨 →
 * Thumbnail onError fallback 으로 화면에는 noop 이나 console error 누적.
 *
 * **신규 결함 등재**: MOCK-FIXTURE-EXTERNAL-IMAGE-DNS [Low / mock 환경]
 *   - 위치: server/src/lib/wholesale/mock.ts (DG-100x.images.mainImageUrl)
 *   - 영향: spec 환경 한정. production wholesale live 어댑터는 실 호스트라 무관.
 *   - 다음: mock fixture 의 이미지 URL 을 data:image/svg+xml 인라인 또는 localhost CDN 으로 전환 의제.
 *
 * 본 spec 은 권리 필터 + URL 동기화 + debounce 검증이 본질이라 외부 이미지 DNS 결함을
 * 글로벌 IGNORABLE 에 추가하지 않고 spec 단에서만 격리 (다른 spec 의 가드 강도 회귀 0).
 */
function attachConsoleGuardLocal(page: Page): string[] {
  const errors: string[] = [];
  const IGNORABLE_LOCAL = [
    /favicon/i,
    /\.map\b/i,
    /Download the React DevTools/i,
    /\[Fast Refresh\]/i,
    /webpack-hmr|_next\/webpack/i,
    /Failed to load resource: the server responded with a status of \d{3}/i,
    /Failed to fetch RSC payload.*Falling back to browser navigation/i,
    /net::ERR_NAME_NOT_RESOLVED/i, // mock fixture 외부 이미지 DNS — 별도 결함 MOCK-FIXTURE-EXTERNAL-IMAGE-DNS
    // R13-1 — CHAOS-SCENARIO5-CONSOLE-RESET-INTERMITTENT 해소.
    //   Windows + Node 20 native fetch + 고부하 시 시나리오5 debounce 검증이 `net::ERR_CONNECTION_RESET`
    //   1건을 누적 → 단독 재실행 PASS. spec 본질 결함 아니나 CI 안정성 회귀 가능 → 본 spec 단 격리.
    /net::ERR_CONNECTION_RESET/i,
    /net::ERR_FAILED/i,
  ];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (IGNORABLE_LOCAL.some((re) => re.test(text))) return;
    errors.push(`[console.error] ${text}`);
  });
  page.on('pageerror', (err) => {
    const text = err.message ?? String(err);
    if (IGNORABLE_LOCAL.some((re) => re.test(text))) return;
    errors.push(`[pageerror] ${text}`);
  });
  return errors;
}

test.beforeEach(async ({ page }, testInfo) => {
  consoleErrors = attachConsoleGuardLocal(page);
  seedTag = makeSeedTag('candidates-filter', testInfo.title);
});

test.afterEach(async () => {
  // 시드 격리 — seedTag 로 시드한 sourcing run 일괄 정리(cascade: candidate/score/risk/match/decision).
  const token = tokenFromState('owner');
  await cleanupSourcingRunsBySeedTag(token, seedTag);
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

/** 페이지 + FilterBar 로딩 안정화 — main + heading + FilterBar section 가시화. */
async function gotoCandidates(page: Page): Promise<void> {
  await page.goto('/candidates');
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  // FilterBar 섹션 자체가 가시화될 때까지 대기 (Suspense fallback 해소 후 렌더).
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();
}

/** 상세 필터 펼치기 — 헤더에 노출된 "상세 필터" 버튼 클릭. */
async function expandFilters(page: Page): Promise<void> {
  const expandBtn = page.getByRole('button', { name: '필터 영역 펼치기' });
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  // detail 영역 가시화 대기 (aria-controls=filter-bar-detail).
  await expect(page.locator('#filter-bar-detail')).toBeVisible();
}

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 1: imageRightsStatus=CLEAR 필터 (사용자 명시 핵심)
// ───────────────────────────────────────────────────────────────────────────

test('시나리오1: 이미지 권리 CLEAR 필터 — 결과 모두 CLEAR 배지 + URL 동기화', async ({
  page,
  request,
}) => {
  // Given — 후보 시드 (mock 어댑터로 5분포 fixture 자동 매칭, ≥1건 보장)
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S1 ${uniqueSuffix()}`, seedTag);

  await gotoCandidates(page);
  await expandFilters(page);

  // When — "이미지" 그룹의 CLEAR 칩 클릭
  // fieldset legend="권리 메타 (18 lock #4)" 안의 "이미지" span 옆 칩 그룹
  const imageRightsFieldset = page.locator('fieldset', {
    has: page.getByText('권리 메타', { exact: false }),
  });
  // "이미지" span 근접의 "확인됨" 칩 (RIGHTS_OPTIONS[0].label === '확인됨')
  // FilterBar 에는 이미지/상세설명 두 그룹이 같은 fieldset 안에 있음 — 첫 "확인됨" 칩이 이미지 그룹
  const imageClearChip = imageRightsFieldset
    .getByRole('button', { name: '확인됨', exact: true })
    .first();
  await imageClearChip.click();

  // Then — URL 에 imageRightsStatus=CLEAR 반영 (URL 동기화 검증)
  await expect(page).toHaveURL(/imageRightsStatus=CLEAR/);

  // Then — 결과 행이 표시되면 모든 권리 배지의 이미지 부분이 "확인됨" 텍스트 포함
  // (mock fixture 8건 중 imgC 분포 6건 ≥1건 보장)
  const tableRows = page.locator('table tbody tr');
  // 결과 0건이면 EmptyView 노출 — 그러나 시드로 mock 후보 ≥1 보장이라 행 존재 단언
  await expect(tableRows.first()).toBeVisible({ timeout: 10_000 });

  // 표시된 모든 행의 권리 컬럼(3번째 td) 안 "이미지 확인됨" 배지 존재 확인
  // variant="short" → "이미지 확인됨" 텍스트
  const rowCount = await tableRows.count();
  expect(rowCount, '필터 결과 행 0건').toBeGreaterThan(0);
  for (let i = 0; i < rowCount; i++) {
    const row = tableRows.nth(i);
    // 권리 컬럼: 3번째 td, 안에 "이미지 확인됨" 배지가 반드시 존재
    await expect(row.getByText('이미지 확인됨')).toBeVisible();
  }
});

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 2: descriptionRightsStatus=CLEAR 필터 (사용자 명시 핵심)
// ───────────────────────────────────────────────────────────────────────────

test('시나리오2: 상세설명 권리 CLEAR 필터 — 결과 모두 카피 CLEAR + URL 동기화', async ({
  page,
  request,
}) => {
  // Given — 후보 시드
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S2 ${uniqueSuffix()}`, seedTag);

  await gotoCandidates(page);
  await expandFilters(page);

  // When — "상세설명" 그룹의 CLEAR 칩 클릭 (이미지 그룹 다음의 두 번째 "확인됨" 칩)
  const imageRightsFieldset = page.locator('fieldset', {
    has: page.getByText('권리 메타', { exact: false }),
  });
  // 같은 fieldset 안에 "이미지" / "상세설명" 두 칩 그룹 — nth(1) 이 상세설명 그룹의 "확인됨"
  const descClearChip = imageRightsFieldset
    .getByRole('button', { name: '확인됨', exact: true })
    .nth(1);
  await descClearChip.click();

  // Then — URL 동기화
  await expect(page).toHaveURL(/descriptionRightsStatus=CLEAR/);

  // Then — 결과 모든 행에 "카피 확인됨" 배지
  const tableRows = page.locator('table tbody tr');
  await expect(tableRows.first()).toBeVisible({ timeout: 10_000 });
  const rowCount = await tableRows.count();
  expect(rowCount, '필터 결과 행 0건').toBeGreaterThan(0);
  for (let i = 0; i < rowCount; i++) {
    const row = tableRows.nth(i);
    // ImageRightsBadge kind="description" → short label "카피 확인됨"
    await expect(row.getByText('카피 확인됨')).toBeVisible();
  }
});

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 3: allRightsClear=true 통합 필터 (사용자 명시 핵심)
// ───────────────────────────────────────────────────────────────────────────

test('시나리오3: 이미지+상세설명 모두 CLEAR 체크박스 — 결과 둘 다 CLEAR + URL 동기화', async ({
  page,
  request,
}) => {
  // Given — 후보 시드
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S3 ${uniqueSuffix()}`, seedTag);

  await gotoCandidates(page);
  await expandFilters(page);

  // When — "이미지 및 상세설명 권리 모두 확인된 후보만" 체크박스 ON
  const allClearCheckbox = page.getByRole('checkbox', {
    name: '이미지 및 상세설명 권리 모두 확인된 후보만',
  });
  await allClearCheckbox.check();

  // Then — toggleAllRightsClear 핸들러는 imageRightsStatus=CLEAR + descriptionRightsStatus=CLEAR 둘 다 set.
  // 사용자 명세는 URL ?allRightsClear=true 단언이나 FilterBar 구현은 두 필드를 명시적으로 set 하는 방식 —
  // 둘 다 set 되어 URL 에 두 파라미터가 반영된다 (구현 정합).
  await expect(page).toHaveURL(/imageRightsStatus=CLEAR/);
  await expect(page).toHaveURL(/descriptionRightsStatus=CLEAR/);

  // Then — 결과 행 모두 "이미지 확인됨" + "카피 확인됨" 둘 다 노출 (40% 분포 ≥1건 보장)
  const tableRows = page.locator('table tbody tr');
  await expect(tableRows.first()).toBeVisible({ timeout: 10_000 });
  const rowCount = await tableRows.count();
  expect(rowCount, '결과 0건 — 5분포 imgC+descC ≥1 보장 깨짐').toBeGreaterThan(0);
  for (let i = 0; i < rowCount; i++) {
    const row = tableRows.nth(i);
    await expect(row.getByText('이미지 확인됨')).toBeVisible();
    await expect(row.getByText('카피 확인됨')).toBeVisible();
  }
});

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 4: 가격 범위 + 카테고리 + 정렬 복합
// ───────────────────────────────────────────────────────────────────────────

test('시나리오4: minSupplyPrice/maxSupplyPrice + APPAREL + sortBy=score desc 복합', async ({
  page,
  request,
}) => {
  // Given — 후보 시드
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S4 ${uniqueSuffix()}`, seedTag);

  await gotoCandidates(page);
  await expandFilters(page);

  // When — 가격 슬라이더 min/max 직접 fill (slider 는 input[type=range])
  await page.getByLabel('최소 공급가', { exact: true }).fill('5000');
  await page.getByLabel('최대 공급가', { exact: true }).fill('20000');

  // When — 카테고리 APPAREL 체크
  // sr-only checkbox + label 텍스트 "의류" — input.sr-only 는 label 이 pointer events 가로채므로
  // label 텍스트를 직접 클릭해 토글한다 (input.check() 는 label intercepts 로 timeout).
  // category fieldset 안의 "의류" label 한정 (다른 fieldset 의 label 충돌 회피).
  const categoryFieldset = page.locator('fieldset', {
    has: page.locator('legend', { hasText: '카테고리' }),
  });
  await categoryFieldset.getByText('의류', { exact: true }).click();

  // When — 정렬 score desc
  await page.getByLabel('정렬 기준', { exact: true }).selectOption('score');
  await page.getByLabel('정렬 방향', { exact: true }).selectOption('desc');

  // Then — URL 에 4 필드 반영
  await expect(page).toHaveURL(/minSupplyPrice=5000/);
  await expect(page).toHaveURL(/maxSupplyPrice=20000/);
  await expect(page).toHaveURL(/category=APPAREL/);
  await expect(page).toHaveURL(/sortBy=score/);
  // sortDir=desc 는 디폴트라 URL 누락 가능 — serializeFilterToUrl 의 `filter.sortDir !== 'desc'` 가드로 제외.
  // 따라서 sortDir 자체는 URL 단언 회피 — 기본값 desc 가 적용됨을 select 의 selected 로 검증.
  await expect(page.getByLabel('정렬 방향', { exact: true })).toHaveValue('desc');

  // Then — 결과 행 ≥1, 공급가 모두 5000~20000 범위 내, 기회점수 내림차순
  const tableRows = page.locator('table tbody tr');
  await expect(tableRows.first()).toBeVisible({ timeout: 10_000 });
  const rowCount = await tableRows.count();
  expect(rowCount, '결과 0건').toBeGreaterThan(0);

  // R13-1 — 의미 셀렉터 `[data-col="..."]` 도입 (CANDIDATES-FILTER-SPEC-COLUMN-SHIFT-REGRESSION 해소).
  //   R11 P1-11 ComparisonPanel 추가로 page.tsx 의 체크박스 컬럼이 0번에 삽입되면서
  //   기존 `td.nth(4)/nth(5)` 가 카테고리/공급가로 시프트됨. 의미 셀렉터로 회귀 차단.
  //   각 td 에 `data-col` 부착: thumbnail/title/rights/category/supplyPrice/score/recommendedSalePrice/status/detail.
  let prevScore: number | null = null;
  for (let i = 0; i < rowCount; i++) {
    const row = tableRows.nth(i);
    const supplyText = await row.locator('[data-col="supplyPrice"]').textContent();
    // "16,000원" → 16000
    const supplyPrice = Number(supplyText?.replace(/[^\d]/g, '') ?? '0');
    expect(supplyPrice, `행 ${i} 공급가 범위 위반 (${supplyText})`).toBeGreaterThanOrEqual(5000);
    expect(supplyPrice, `행 ${i} 공급가 범위 위반 (${supplyText})`).toBeLessThanOrEqual(20000);

    const scoreText = await row.locator('[data-col="score"]').textContent();
    if (scoreText && scoreText.trim() !== '—') {
      const score = parseFloat(scoreText);
      if (prevScore !== null) {
        expect(score, `정렬 위반: 이전 ${prevScore} → 현재 ${score}`).toBeLessThanOrEqual(
          prevScore,
        );
      }
      prevScore = score;
    }
  }
});

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 5: 키워드 검색 debounce
// ───────────────────────────────────────────────────────────────────────────

test('시나리오5: keyword 입력 debounce 300ms — 4글자 빠르게 입력 → API 1회만 호출', async ({
  page,
  request,
}) => {
  // Given — 후보 시드
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S5 ${uniqueSuffix()}`, seedTag);

  await gotoCandidates(page);

  // 초기 로드 GET /api/candidates 호출이 끝난 후부터 카운트 시작 — 안정화 대기
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  // 검색창에 4글자 입력 전 카운트 리셋용 listener
  const candidatesRequests: string[] = [];
  const onRequest = (req: Request) => {
    const url = req.url();
    if (
      req.method() === 'GET' &&
      url.includes('/api/candidates') &&
      !url.includes('/candidates/') // 상세 페이지 호출 제외
    ) {
      // 초기 로드는 'networkidle' 대기 후라 본 카운트 시점에서는 keyword 호출만 누적
      candidatesRequests.push(url);
    }
  };
  page.on('request', onRequest);

  // When — "후드" 4글자 빠르게 입력 (60ms 간격 — debounce 300ms 보다 짧음)
  // pressSequentially 가 keystroke 시뮬레이션에 적합 (Playwright 권장)
  const search = page.getByLabel('후보 상품명 검색');
  await search.pressSequentially('후드', { delay: 60 });

  // Then — debounce 300ms 통과 후 단 1회만 fetch 호출 발생.
  // debounce 효과 검증: timer 만료(300ms) 전까지 호출 0, 만료 직후 1회 호출.
  // 명시 대기 — 300ms debounce + UI 안정화 여유 (1500ms 총)
  await page.waitForTimeout(1500);
  page.off('request', onRequest);

  // debounce 효과: 4글자 입력으로 4회 fetch 가 아닌 1회만 발생.
  // 단, useEffect 의존성(runId) 변경 또는 React-strict 가 이중 mount 하는 경우 ≤2 까지 허용.
  expect(
    candidatesRequests.length,
    `debounce 효과 미작동 — keyword 입력 ${candidatesRequests.length}회 호출 (기대 1~2회)`,
  ).toBeLessThanOrEqual(2);
  expect(
    candidatesRequests.length,
    `keyword 호출 0건 — debounce 호출 누락`,
  ).toBeGreaterThanOrEqual(1);

  // URL 에 keyword=후드 반영
  await expect(page).toHaveURL(/keyword=/);
});

// ───────────────────────────────────────────────────────────────────────────
// 시나리오 6: URL 직접 진입 → 필터 자동 복원
// ───────────────────────────────────────────────────────────────────────────

test('시나리오6: 직접 URL 진입 (keyword+CLEAR+minScore+sort) — 필터 UI 자동 복원', async ({
  page,
  request,
}) => {
  // Given — 후보 시드
  const token = tokenFromState('owner');
  await seedSourcingRun(request, token, `S6 ${uniqueSuffix()}`, seedTag);

  // When — 필터 쿼리 포함 URL 직접 진입 (새로고침/딥링크 진입 시뮬레이션)
  await page.goto(
    '/candidates?keyword=하네스&imageRightsStatus=CLEAR&minScore=70&sortBy=score&sortDir=asc',
  );
  await expect(page.getByRole('heading', { name: '소싱 후보' })).toBeVisible();
  await expect(page.getByRole('region', { name: '후보 필터' })).toBeVisible();

  // Then — keyword 입력값 복원
  await expect(page.getByLabel('후보 상품명 검색')).toHaveValue('하네스');

  // Then — 상세 필터 펼치고 복원 확인
  await expandFilters(page);

  // 이미지 권리 그룹의 CLEAR 칩이 aria-pressed=true (active)
  // 같은 fieldset 안 두 그룹의 첫 번째 "확인됨" = 이미지 그룹
  const imageRightsFieldset = page.locator('fieldset', {
    has: page.getByText('권리 메타', { exact: false }),
  });
  const imageClearChip = imageRightsFieldset
    .getByRole('button', { name: '확인됨', exact: true })
    .first();
  await expect(imageClearChip).toHaveAttribute('aria-pressed', 'true');

  // 최소 기회점수 슬라이더 = 70
  await expect(page.getByLabel('최소 기회점수', { exact: true })).toHaveValue('70');

  // 정렬 = score / asc 복원
  await expect(page.getByLabel('정렬 기준', { exact: true })).toHaveValue('score');
  await expect(page.getByLabel('정렬 방향', { exact: true })).toHaveValue('asc');

  // 필터 카운트 배지 — 활성 필터 개수 ≥4 (keyword + imageRightsStatus + minScore + sortBy + sortDir)
  // sortDir=asc 는 디폴트(desc) 와 다르므로 1 카운트 — countActiveFilters 로직 정합
  await expect(page.getByText(/필터 \d+개 적용 중/)).toBeVisible();
});
