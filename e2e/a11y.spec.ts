/**
 * a11y.spec — axe-core 자동 접근성 검증 (박지훈, 2026-05-23, 데이터 갭 #2)
 *
 * 설계 원칙:
 * - WCAG 2.1 A/AA 자동 검출 가능 항목을 회귀 가드화 (전체의 약 30~40%, 나머지는 사람 검증).
 * - critical / serious 위반은 spec FAIL (회귀 가드). moderate / minor 는 stdout 보고만 (자기합리화 0 — 결함은
 *   결함이되, audit 룰셋이 자동 검출 신뢰도가 낮아 사람 확인이 필요한 등급은 별도 트랙으로 누적).
 * - storageState(owner) 재사용 — 보호 페이지 5종(/, /sourcing, /candidates, /creative, /approval) + /login.
 * - 별도 project 로 분리(playwright.config.ts `a11y` project) → `--project=a11y` 로만 실행 → 메인 회귀 영향 0.
 * - 자기합리화 0 검증: violation 발견 시 인사이트에 결함 등재(severity 별 카운트), 본 spec 에서 임의 강등 금지.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { attachConsoleGuard } from './helpers';

// /login 은 clean 컨텍스트(토큰 없음) 로 검증해야 자연스럽고, 보호 페이지는 owner storageState 가
// 이미 use 에 박혀 있다(playwright.config.ts a11y project). 둘을 한 spec 에서 다루기 위해
// /login 케이스는 storageState 를 빈 컨텍스트로 override 하여 격리.

interface PageTarget {
  /** 경로 (baseURL 기준 상대). */
  path: string;
  /** 인증 컨텍스트 사용 여부 — false 면 토큰 비주입(login 페이지 등 무인증 검증). */
  authenticated: boolean;
  /**
   * 로드 완료 단언용 헤딩 — 실 페이지 h1/h2 텍스트와 1:1 정렬(2026-05-23 박지훈 교정).
   *
   * /login 은 h1 "MongPet CIG OS" 가 유일 heading. "운영자 로그인" 은 `<p>` 라 heading 아님.
   * 보호 페이지 5종은 PageHeader 컴포넌트가 h2 로 렌더 — title prop 텍스트와 정렬:
   *   /          → "운영자 대시보드" (page.tsx 직접 h2)
   *   /sourcing  → "소싱 실행"        (PageHeader title)
   *   /candidates→ "소싱 후보"        (PageHeader title — 직전 spec 의 '상품 후보' 는 오답)
   *   /creative  → "Creative Studio"  (PageHeader title — 직전 spec 의 '크리에이티브 브리프' 는 오답)
   *   /approval  → "승인 대기"        (PageHeader title — 직전 spec 의 '승인 큐' 는 오답)
   */
  readyHeading: string;
}

const TARGETS: PageTarget[] = [
  // 무인증 — 로그인 페이지(스토리지 비움). h1 "MongPet CIG OS".
  { path: '/login', authenticated: false, readyHeading: 'MongPet CIG OS' },
  // 인증 — 보호 페이지 18종 (R34-B 박지훈 + 윤지아, 2026-05-26 — 5 → 18 페이지 확장).
  //   사이드바 6 도메인 그룹 전 영역 cover — 워크플로우 / AI·Spy / 콘텐츠 / 데이터·분석 / 운영 / 관리.
  //   각 페이지의 readyHeading 은 실 PageHeader title prop 과 1:1 정합 (Z-23 한국어 통일 후 검증).
  //   axe scan 1 페이지 ~ 5-10초 → 총 18 페이지 약 90-180초. CI 메인 영향 0 (`--project=a11y` 명시 실행만).
  { path: '/', authenticated: true, readyHeading: '운영자 대시보드' },
  // 워크플로우 그룹 6
  { path: '/sourcing', authenticated: true, readyHeading: '소싱 실행' },
  { path: '/sourcing-requests', authenticated: true, readyHeading: '소싱 요청' },
  { path: '/candidates', authenticated: true, readyHeading: '소싱 후보' },
  { path: '/candidates/winning', authenticated: true, readyHeading: '위닝 큐' },
  { path: '/wholesale-directory', authenticated: true, readyHeading: '도매 디렉토리' },
  { path: '/supplier-size-mappings', authenticated: true, readyHeading: '사이즈 매핑' },
  // AI/Spy 그룹 2 (rights-review APPROVER 가시 — owner 영속)
  { path: '/ads-spy', authenticated: true, readyHeading: '광고 인사이트' },
  { path: '/image-search', authenticated: true, readyHeading: '이미지 검색' },
  // 콘텐츠 그룹 3
  { path: '/creative', authenticated: true, readyHeading: '콘텐츠 제작' },
  { path: '/brand-guides', authenticated: true, readyHeading: '브랜드 가이드' },
  { path: '/approval', authenticated: true, readyHeading: '승인 대기' },
  { path: '/posts', authenticated: true, readyHeading: '발행' },
  // 데이터/분석 그룹 1
  { path: '/analytics', authenticated: true, readyHeading: 'KPI 대시보드' },
  // 운영 그룹 3
  { path: '/performance', authenticated: true, readyHeading: '성과' },
  { path: '/notification-rules', authenticated: true, readyHeading: '알림 규칙' },
  { path: '/ugc-consents', authenticated: true, readyHeading: 'UGC 동의' },
  // R35-A (박지훈 + 윤지아, 2026-05-26) — 관리 그룹 + 콘텐츠/워크플로우 잔여 cover.
  //   APPROVER 가시 (OWNER/ADMIN 만) — owner storageState 영속이라 정상 진입.
  //   관리 그룹 4 + creative-experiments (콘텐츠) + connector (워크플로우) = 6 페이지 추가.
  //   18 → 24 페이지 cover (사이드바 가시 28 페이지 중 86%).
  // 콘텐츠 잔여
  { path: '/creative-experiments', authenticated: true, readyHeading: 'A/B 실험' },
  // 워크플로우 잔여
  { path: '/connector', authenticated: true, readyHeading: 'MongPet Connector' },
  // 관리 그룹 4 (APPROVER 가시)
  { path: '/channel-accounts', authenticated: true, readyHeading: '채널 계정' },
  { path: '/cost-logs', authenticated: true, readyHeading: '비용 로그' },
  { path: '/audit-logs', authenticated: true, readyHeading: '감사 로그' },
  { path: '/rights-review', authenticated: true, readyHeading: '권리 검수 큐' },
];

type AxeImpact = 'minor' | 'moderate' | 'serious' | 'critical';

/**
 * 단일 페이지에 대해 axe 분석 실행 후 위반 결과 반환.
 * - WCAG 2.1 A/AA 룰셋 + best-practices 제외(공식 권장 외 노이즈).
 * - color-contrast 자동 검출은 false-positive 가 잦지만, 본 프로젝트는 디자인 토큰 통제가 되어 있어 신뢰 가능.
 */
async function analyze(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return result;
}

/** severity 별 카운트 집계. */
function countBySeverity(violations: ReturnType<typeof aggregateViolations>) {
  const counts: Record<AxeImpact, number> = {
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
  };
  for (const v of violations) {
    counts[v.impact] = (counts[v.impact] ?? 0) + 1;
  }
  return counts;
}

/** axe 결과 violations 정규화 — null impact 는 'minor' 로 강등(분석 안전성). */
function aggregateViolations(violations: Awaited<ReturnType<typeof analyze>>['violations']) {
  return violations.map((v) => ({
    id: v.id,
    impact: (v.impact ?? 'minor') as AxeImpact,
    description: v.description,
    help: v.help,
    nodes: v.nodes.length,
    helpUrl: v.helpUrl,
  }));
}

let consoleErrors: string[];

test.beforeEach(async ({ page }) => {
  consoleErrors = attachConsoleGuard(page);
});

test.afterEach(() => {
  // axe 분석 자체는 console 노이즈를 발생시키지 않지만, 페이지 로드 중 결함을 함께 검출.
  expect(consoleErrors, `콘솔 치명 에러:\n${consoleErrors.join('\n')}`).toEqual([]);
});

for (const target of TARGETS) {
  test(`axe-core: ${target.path} — critical/serious 위반 0`, async ({ page, context }) => {
    // /login 은 무인증 — 컨텍스트 storageState 비움.
    if (!target.authenticated) {
      await context.clearCookies();
      // localStorage 정리 — addInitScript 로는 기존 origin 의 storage 를 직접 비울 수 없으나,
      // a11y project 의 storageState 는 owner 토큰이 박혀있으므로 페이지 로드 후 비움.
      await page.goto(target.path);
      await page.evaluate(() => window.localStorage.clear());
      await page.reload();
    } else {
      await page.goto(target.path);
    }

    // 페이지 ready 단언 — 2단계 안정화(2026-05-23 교정):
    //   1) 보호 페이지는 ProtectedShell 의 <main> 가시화 → AuthGuard 통과 + 레이아웃 마운트 신호.
    //      /login 은 layout 에 <main> 없음(루트 layout 은 body>Providers 만) → 헤딩 가시화로 직행.
    //   2) 핵심 헤딩 가시화 — 데이터 렌더까지 완료 보장(React Query refetch 안정화).
    if (target.authenticated) {
      await page.locator('main').first().waitFor({ state: 'visible', timeout: 15_000 });
    }
    await expect(page.getByRole('heading', { name: target.readyHeading }).first()).toBeVisible();

    const result = await analyze(page);
    const violations = aggregateViolations(result.violations);
    const counts = countBySeverity(violations);

    // 보고 — 각 페이지별 severity 카운트 + 위반 항목 요약을 stdout 으로(인사이트 수집용).
    // eslint-disable-next-line no-console
    console.log(
      `[a11y ${target.path}] critical=${counts.critical} serious=${counts.serious} moderate=${counts.moderate} minor=${counts.minor}`,
    );
    if (violations.length > 0) {
      for (const v of violations) {
        // eslint-disable-next-line no-console
        console.log(`  - [${v.impact}] ${v.id} (${v.nodes}건): ${v.help}`);
      }
    }

    // 회귀 가드 — critical/serious 는 spec FAIL.
    const blocking = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(
      blocking,
      `${target.path} 에 critical/serious 위반 ${blocking.length}건 발견:\n` +
        blocking
          .map((v) => `  - [${v.impact}] ${v.id} (${v.nodes}건): ${v.help} → ${v.helpUrl}`)
          .join('\n'),
    ).toEqual([]);
  });
}
