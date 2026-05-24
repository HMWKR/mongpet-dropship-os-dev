/**
 * brand-guides.spec — 브랜드 가이드 UI 5 라우트 + CRUD 풀 플로우 (OWNER 세션).
 *
 * 커버 라우트:
 *  - GET  /brand-guides            목록(필터 + 신규 작성 버튼)
 *  - GET  /brand-guides/new        신규 작성 폼
 *  - POST /api/creative/brand-guides   (UI 폼 제출 → 상세 라우트 리다이렉트)
 *  - GET  /brand-guides/[id]       상세 + 수정 폼 + 위험 구역(삭제)
 *  - PATCH /api/creative/brand-guides/:id
 *  - DELETE /api/creative/brand-guides/:id
 *
 * 권한 정합(BE creative-brand-guides.ts):
 *  - 생성/수정: OPERATOR+ (OWNER 포함)
 *  - 삭제:     APPROVER (OWNER/ADMIN). OWNER 는 둘 다 가능.
 *  - 조회:     모든 인증 사용자.
 *
 * VIEWER 표면(readOnly/삭제 미노출/신규 버튼 미노출)은 rbac.spec.ts 가 별도 커버
 *  (playwright.config viewer 프로젝트는 testMatch:/rbac\.spec\.ts/ 단일 매칭 — 본 스펙은 owner 프로젝트로 실행).
 *
 * 멱등 전략:
 *  - 각 테스트는 uniqueSuffix() 로 가이드 name 을 고유화 → 누적 데이터와 분리.
 *  - 테스트별 생성한 가이드는 afterEach 에서 BE DELETE 로 정리(고아 데이터 0).
 *  - 검증 단언은 절대 카운트가 아닌 "방금 만든 가이드 가시성/제거 확인" 으로 누적 무관.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';
import { API_BASE, attachConsoleGuard, tokenFromState, uniqueSuffix } from './helpers';

let consoleErrors: string[];
// 정리 대상 가이드 ID 목록 (테스트별 생성된 자원을 afterEach 에서 회수)
let cleanupIds: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
  cleanupIds = [];
});

test.afterEach(async ({ request }) => {
  // 콘솔 가드 단언 전에 정리 — 실패 케이스에서도 데이터 잔존 최소화.
  const token = tokenFromState('owner');
  for (const id of cleanupIds) {
    await request
      .delete(`${API_BASE}/api/creative/brand-guides/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .catch(() => {
        /* 이미 UI 삭제로 제거된 경우 404 — 무시 */
      });
  }
  expect(consoleErrors, `콘솔 치명 에러 발생:\n${consoleErrors.join('\n')}`).toEqual([]);
});

/** BE API 로 브랜드 가이드 시드 — 상세/수정/삭제 스펙용 (UI 작성 경로 외 별도 진입 필요 시). */
async function seedBrandGuide(
  request: APIRequestContext,
  token: string,
  name: string,
  isActive = true,
): Promise<string> {
  const res = await request.post(`${API_BASE}/api/creative/brand-guides`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name,
      guide: { tone: 'seed tone', voiceGuidelines: '', prohibitedKeywords: [], hashtagPool: [], brandKeywords: [] },
      isActive,
    },
  });
  expect(res.ok(), `시드 실패: ${res.status()}`).toBeTruthy();
  return (await res.json()).data.id as string;
}

test('목록 → 신규 작성 → 상세 → 수정 → 삭제 → 목록 사라짐 (OWNER 풀 플로우)', async ({
  page,
}) => {
  const name = `브랜드가이드 E2E ${uniqueSuffix()}`;
  const renamed = `${name} (수정)`;

  // ── 1) 목록 진입
  await page.goto('/brand-guides');
  await expect(page.getByRole('heading', { name: '브랜드 가이드' })).toBeVisible();
  // OWNER 는 canOperate=true → "신규 작성" 링크 노출
  const newLink = page.getByRole('link', { name: '신규 작성' });
  await expect(newLink).toBeVisible();

  // ── 2) 신규 작성 진입
  await newLink.click();
  await expect(page).toHaveURL(/\/brand-guides\/new$/);
  await expect(page.getByRole('heading', { name: '브랜드 가이드 작성' })).toBeVisible();

  // ── 3) 필수 필드(name) 입력 + 옵션 필드 일부 입력 → 생성
  await page.getByLabel(/^이름/).fill(name);
  await page.getByLabel(/^톤/).fill('따뜻한, 친근한');
  await page.getByLabel('보이스 가이드라인').fill('가족이라는 표현 사용.');
  // 쉼표 구분 배열 입력 — parseCommaList 가 토큰화
  await page.getByLabel(/^금칙어/).fill('최저가, 100%');
  await page.getByLabel(/^해시태그 풀/).fill('#몽펫, #반려동물의류');
  await page.getByLabel(/^브랜드 키워드/).fill('MongPet, 몽펫');

  await page.getByRole('button', { name: '생성', exact: true }).click();

  // ── 4) 상세로 자동 이동(use-brand-guides: onSuccess → router.push)
  // Next.js dev 모드에서 동적 라우트(`/brand-guides/[id]`) 첫 컴파일 시 RSC fetch 가 transient 로
  // 실패하면 browser navigation 으로 self-heal 한다(헬퍼 IGNORABLE 에 명시) — 타임아웃 확장으로 수용.
  await page.waitForURL(/\/brand-guides\/[0-9a-f-]+$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name })).toBeVisible();
  // URL 에서 ID 추출하여 cleanup 목록에 등록(테스트 중간 실패해도 afterEach 가 회수)
  const detailUrl = page.url();
  const createdId = detailUrl.match(/\/brand-guides\/([0-9a-f-]+)$/)?.[1] ?? '';
  expect(createdId).not.toBe('');
  cleanupIds.push(createdId);

  // ── 5) 수정 — 이름 변경 → 저장 → 성공 status
  const nameInput = page.getByLabel(/^이름/);
  await expect(nameInput).toHaveValue(name);
  await nameInput.fill(renamed);
  await page.getByRole('button', { name: '저장' }).click();

  // 성공 status (role=status, aria-live=polite)
  await expect(page.getByText('저장되었습니다.')).toBeVisible();
  // PageHeader title 도 갱신(useEffect 가 prop guide 변화 시 state 동기화)
  await expect(page.getByRole('heading', { name: renamed })).toBeVisible();

  // ── 6) 위험 구역 — 삭제 → 인라인 확인 → 삭제 확정 → 목록으로 이동
  await page.getByRole('button', { name: '삭제', exact: true }).click();
  // 인라인 alertdialog 노출
  const confirmDialog = page.getByRole('alertdialog');
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText(renamed);
  await confirmDialog.getByRole('button', { name: '삭제 확정' }).click();

  // 삭제 후 목록으로 router.push → URL + 헤딩
  await expect(page).toHaveURL(/\/brand-guides$/);
  await expect(page.getByRole('heading', { name: '브랜드 가이드' })).toBeVisible();

  // ── 7) 목록에서 사라짐 확인 (방금 만든 name 으로 검색 — count=0)
  // useBrandGuides 가 invalidate 후 refetch 완료될 때까지 web-first 대기.
  await expect(page.getByRole('link', { name: new RegExp(renamed) })).toHaveCount(0);

  // 삭제 성공 → cleanup 목록에서 제거(afterEach 404 무시)
  cleanupIds = [];
});

// ── 활성 필터 스펙은 BE 정합 결함(BACKEND DEFECT)으로 미작성:
//   BE creative-brand-guides.ts listQuerySchema 가 `isActive: z.coerce.boolean().optional()` 인데,
//   `z.coerce.boolean()` 은 `Boolean(value)` 와 동치 → 문자열 "false" 도 truthy 로 평가되어 항상 true.
//   결과: `?isActive=false` 와 `?isActive=true` 모두 isActive=true 항목만 반환(필터 무력화).
//   재현: `curl /api/creative/brand-guides?isActive=false` → 활성 항목만 응답.
//   E2E 가 깨진 UX 를 마치 정상인 양 단언하면 회귀 가드가 잘못된 동작을 잠그게 됨(§3 정책).
//   → 본 스펙은 필터 인사이트만 남기고 자동 단언은 BE 결함 수정 후 추가. (qa-e2e-insights.md 에 결함 등재.)
//   FE 토글/배지 동작은 별도 테스트(다음)가 목록 무필터 상태에서 검증한다.

test('수정 후 isActive 토글 → 목록 배지 반영', async ({ page, request }) => {
  // Given 활성=true 시드
  const token = tokenFromState('owner');
  const name = `토글가이드 ${uniqueSuffix()}`;
  const id = await seedBrandGuide(request, token, name, true);
  cleanupIds.push(id);

  // When 상세 진입 → isActive 체크박스 해제 → 저장
  await page.goto(`/brand-guides/${id}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  const activeBox = page.getByLabel('활성 (brief 작성 시 후보로 노출)');
  await expect(activeBox).toBeChecked();
  await activeBox.uncheck();
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('저장되었습니다.')).toBeVisible();

  // Then 목록 진입 → 해당 카드 배지가 "비활성"
  await page.goto('/brand-guides');
  const card = page.getByRole('link', { name: new RegExp(name) });
  await expect(card).toBeVisible();
  await expect(card).toContainText('비활성');
});
