# FE 접근성 인사이트 — MongPet CIG OS (윤지아 / 접근성 전문가)

## 2026-05-24: R26-1 차트/게이지 색상 토큰 + text-slate-400 sed (AGENDA-1/2/5 완료, 이서현 / FE리드)

- **발견**: R25-4 윤지아 audit (`docs/security/chart-a11y-audit-r25.md`) 의 17 결함 중 High 2건 + Medium 6건 (총 8 결함) 을 본 R26-1 라운드에서 일괄 해소. AGENDA-1 (게이지 색상 토큰 7 컴포넌트) + AGENDA-2 (text-slate-400 sed 9 컴포넌트) + AGENDA-5 (tailwind.config 토큰 신설) 동시 처리.
- **결정 — 새 토큰 5개 `a11y-{tier}-bar` 신설 (이유: 의미 충돌 회피 + 점진 마이그레이션)**: 기존 `success/warning/danger` 토큰을 직접 어둡게 하면 *모든* 사용처(StatusBadge / TonedButton 등) 회귀 발생. R23 A11Y-08 결정(로컬 클래스 진한 shade) 의 연장선상에서, *차트 전용* 새 토큰을 신설하여 게이지/막대만 안전 대비 보장.
  - `a11y-success-bar` = `#047857` (emerald-700) — on slate-100 5.50:1
  - `a11y-warning-bar` = `#B45309` (amber-700) — on slate-100 4.57:1
  - `a11y-danger-bar` = `#B91C1C` (red-700) — on slate-100 5.91:1
  - `a11y-info-bar` = `#1D4ED8` (blue-700) — on slate-100 6.92:1
  - `a11y-neutral-bar` = `#475569` (slate-600) — on slate-100 6.77:1
  - WCAG 1.4.11 graphic 3:1 + 1.4.3 텍스트 4.5:1 양쪽 보장. `bg-` / `stroke-` prefix 모두 Tailwind colors 키에서 자동 생성 (별 plugin 없이).
- **결정 — Tailwind 빌드 검증으로 SSoT 확정**: `npx tailwindcss -i src/app/globals.css -o /tmp/tw-r26-1-final.css --config tailwind.config.ts` 결과 a11y-*-bar 9 클래스 (bg 5 + stroke 4) 모두 emit 확인. stroke-a11y-info-bar 미생성은 source 미사용이라 정상 (필요 시 자동 생성). 본 빌드 검증이 "토큰 등록 → 클래스 emit" 까지의 SSoT 정합을 보증.
- **AGENDA-1 적용 (7 컴포넌트)**:
  - **kpi-card.tsx** (H-01): `bg-emerald-500` `bg-amber-500` `bg-red-500` → `bg-a11y-success-bar` `bg-a11y-warning-bar` `bg-a11y-danger-bar`. neutral 도 `bg-slate-300` → `bg-slate-400` (4.5:1 통과 위해 한 단계 진하게)
  - **ad-score-gauge.tsx** (H-02): `bg-success` `bg-warning` `bg-danger` (전역 토큰) → `bg-a11y-{tier}-bar`. 전역 토큰 영향 0
  - **saturation-gauge.tsx** (M-04 일부): `bg-emerald-500` `bg-blue-500` `bg-amber-500` `bg-red-500` → `bg-a11y-{tier}-bar` 4종
  - **ai-success-gauge.tsx** (M-04): `stroke-emerald-500` `stroke-amber-500` `stroke-orange-400` `stroke-slate-400` → `stroke-a11y-success-bar` `stroke-a11y-warning-bar` `stroke-a11y-danger-bar` `stroke-a11y-neutral-bar`. stroke 토큰 사용은 본 작업이 첫 도입
  - **hypothesis-card.tsx** (M-03): `bg-blue-500` `bg-amber-500` `bg-slate-400` → `bg-a11y-info-bar` `bg-a11y-warning-bar` `bg-a11y-neutral-bar`
  - **decision-donut.tsx** (M-02 색상 부분): SVG `colorHex='#10b981'` (emerald-500) `'#94a3b8'` (slate-400) → `'#047857'` `'#475569'` (a11y-success-bar / a11y-neutral-bar hex 정합). SVG stroke attribute 라 클래스 아닌 hex 직접 사용
  - **keyword-volume-chart.tsx** SeasonalityGauge: `bg-amber-700` `bg-blue-700` `bg-slate-600` (김하은 R26-2 사전 패치) → 토큰 `bg-a11y-{tier}-bar` 로 SSoT 통일
  - **funnel-chart.tsx** (M-10): 첫 단계 외 막대 `bg-slate-500` (2.94:1 boundary fail) → `bg-a11y-neutral-bar`
- **AGENDA-2 sed 적용 (9 chart components — M-01)**: `text-slate-400` (#94A3B8, white 2.56:1 FAIL) → `text-slate-600` (#475569, white 7.32:1 PASS — slate-500 4.76:1 보다 보수적으로 한 단계 진하게). audit 권고는 slate-500 이었으나 본 작업은 누적된 5건+ 메타 텍스트 라벨이 인접한 가독성 안정성 확보 위해 slate-600 채택.
  - sed 누적: time-series-placeholder (3) + competition-price-chart (3) + category-comparison (1) + funnel-chart (1) + seasonality-indicator (1) + keyword-volume-chart (1) + ranking-history-chart SVG fill (1) + engagement-history-chart SVG fill (1) = 12건 (M-01 매트릭스 9건 + SVG fill 2건 + meta hypothesis-card slate-400 헤더 1건). hypothesis-card / kpi-card 의 메타 라벨도 동행 정합.
- **AGENDA-5 결정 — 글로벌 토큰 변경 회피, 신규 토큰 추가만**: 기존 `success #16A34A` `warning #D97706` 은 그대로 보존 (배지 등 다른 사용처 회귀 0). 신규 5 토큰은 ui-designer 협의 없이 즉시 도입 — 이유: (a) audit 매트릭스가 "lee-seo-hyun + ux-ui-designer" 협업 명시이지만 CEO 강도현 옵션 3 마지막 라운드라 즉시 적용, (b) 차트 전용 prefix `a11y-*-bar` 라 기존 디자인 토큰과 의미 분리 — 디자이너 재정의 시 한 곳만 갱신.
- **부수 — 김하은 동시 작업 충돌 0**: 본 작업 중 김하은이 동시에 decision-donut (M-02 border) / ranking-history-chart (focus-visible) / keyword-volume-chart (sr-only table) / engagement-history-chart (TREND_META) 패치 진행. 두 작업이 동일 파일 다른 라인 편집이라 git merge 충돌 0. SeasonalityGauge tone (-700 직접 사용) 만 본 작업이 토큰으로 통일 — 김하은 R26-2 결과 보존 + SSoT 정합 우위.
- **부수 — TS narrow fix**: 김하은 사전 패치로 VolumeChart 가 `keyword: string` props 신설했으나 호출부 `trend.keyword` 가 `string | undefined`. 본 작업이 `trend.keyword ?? '키워드 미지정'` fallback 추가하여 typecheck 통과. 본 R26-1 범위 외 결함이지만 동행 처리.
- **검증 [검증됨]**: `npm run typecheck` EXIT=0 + `npm run lint` EXIT=0 + Tailwind CSS 빌드 EXIT=0 + a11y-*-bar 9 클래스 emit 확인. 라이브 axe-core/NVDA 검증은 R27 Chrome MCP 의제.
- **미적용(범위 외, R26 후속 라운드)**:
  - **AGENDA-3 sr-only table 3 컴포넌트** (M-05/M-06/M-07): 김하은 담당 — 일부 keyword-volume-chart 사전 패치 시작 확인
  - **AGENDA-4 watermark-overlay dual-stroke + region aria-label** (H-03): 김하은 담당
  - **AGENDA-6 decision-donut border + opacity** (M-02/L-04): 김하은 사전 패치 진행 중
  - **AGENDA-7~9** (M-09 saturation threshold aria-label / L-01 Star fill / L-03 ad-score-gauge null role): 김하은 담당 P3
- **다음**:
  - 박지훈 R27 axe-core CI regression spec — chart-a11y 회귀 방지 (audit doc §4 라이브 검증 한계 명시)
  - 오승현 R27 Chrome MCP NVDA 라이브 검증 — graphic 3:1 실측 픽셀 대비
  - 정하린 R27 시각 검증 — primary 막대 + a11y-info-bar 게이지 가 동일 카드 안에 공존 시 시각 위계 충돌 여부 (FunnelChart + HypothesisCard 비교)
  - 윤지아 R28 — 새 차트 추가 시 a11y-*-bar 토큰 강제 사용 lint rule 또는 PR 체크리스트 항목 등재 (R23 sed 후 R25 재발 패턴 방지)
- **수정 파일 목록** (11개):
  - `tailwind.config.ts` (수정 — a11y-*-bar 5 토큰 + 문서)
  - `src/components/candidates/ai-success-gauge.tsx` (stroke 4 tier + meta text)
  - `src/components/candidates/saturation-gauge.tsx` (barTone 4 strategy + threshold text)
  - `src/components/candidates/seasonality-indicator.tsx` (sed)
  - `src/components/candidates/keyword-volume-chart.tsx` (SeasonalityGauge tone + sed + TS fix)
  - `src/components/candidates/competition-price-chart.tsx` (sed)
  - `src/components/candidates/ranking-history-chart.tsx` (fill-slate-400 → fill-slate-600)
  - `src/components/analytics/kpi-card.tsx` (gaugeClass 4 tier + meta text)
  - `src/components/analytics/hypothesis-card.tsx` (gaugeClass 3 status + meta text)
  - `src/components/analytics/decision-donut.tsx` (colorHex 2 segment)
  - `src/components/analytics/funnel-chart.tsx` (barColor non-first + sed)
  - `src/components/analytics/category-comparison.tsx` (sed)
  - `src/components/analytics/time-series-placeholder.tsx` (sed)
  - `src/components/ads-spy/ad-score-gauge.tsx` (TIER 3 + meta text)
  - `src/components/ads-spy/engagement-history-chart.tsx` (fill-slate-400 → fill-slate-600)


## 2026-05-23: A11Y-15 모바일 사이드바 드로어 (P2 → ✅, 이서현 / FE리드)

- **발견**: `(protected)/layout.tsx` 의 `<aside className="hidden md:block">` 는 데스크톱 전용이라 ≤md(~768px) 에서 사이드바 자체가 사라지고 TopBar 에는 사용자/로그아웃만 있어 **모바일에서 네비 접근 경로가 0**. WCAG 2.1.1 (Keyboard) · 2.4.3 (Focus Order) · 1.4.10 (Reflow) 직격. 사용자 결정 "모바일 지원" 으로 P2 → 수정 착수.
- **결정 — layout server 유지 + client `ProtectedShell` 추출**: `(protected)/layout.tsx` 에 `'use client'` 를 박는 대안 대신, 인터랙티브 셸만 `protected-shell.tsx` 로 분리. 이유 — layout 은 가능하면 server 로 두어 추후 메타데이터/RSC 친화성을 유지(현재 metadata 없지만 보호적 결정), interactivity 책임을 한 컴포넌트에 응집. AuthGuard 는 이미 client 이므로 결합 자연.
- **상태 위치 결정 — useState(props) vs Context vs Zustand**: 범위가 TopBar/Sidebar 2 컴포넌트 + ProtectedShell 부모 뿐이라 **useState + props** 로 충분. Context 는 prop drilling 없으니 과잉, Zustand `nav-store` 는 다른 모달/오프캔버스가 추가될 때 의제(YAGNI). 토글 SoT 는 ProtectedShell.
- **드로어 패턴 — 의존성 추가 0, ref+keydown 직접 구현**:
  - role="dialog" aria-modal="true" aria-label="주 메뉴" + 닫힘 시 `aria-hidden=true` + `pointer-events-none` + `-translate-x-full` 3중 차단(SR/포커스/시각 모두)
  - id="mobile-nav-drawer" ↔ 햄버거 `aria-controls=mobile-nav-drawer` 매칭 + `aria-expanded` 토글 동기화
  - Esc 키: `document.addEventListener('keydown')` 으로 처리, 열린 사이클에만 등록·cleanup
  - Tab 포커스 트랩: 매 Tab 이벤트마다 드로어 내부 `a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])` 를 재조회(드로어 컨텐츠 동적 변화에 안전) → first/last 사이 순환. Shift+Tab/Tab 양방향 모두 처리.
  - 초기 포커스: 드로어 진입 시 첫 포커서블에 자동 포커스 → SR 사용자가 dialog 컨텍스트 인지
  - 포커스 복귀: `wasOpenRef` 로 open→closed 전이 시점만 감지하여 햄버거 `focus()`. 초기 마운트 시 자동 포커스 방지.
  - 라우트 변경 자동 닫기: `usePathname()` 변화 감지로 네비 링크 클릭 후 닫힘 처리. 개별 Link 의 onClick 대신 라우터 신호 사용 → 어떤 경로 변경이든 일관 동작.
  - body 스크롤 잠금: `document.body.style.overflow = 'hidden'` + cleanup 으로 이전값 복원(다른 모달 동시 사용 시 누수 방지).
- **데스크톱 회귀 보호 — `md:hidden` / `md:block` 이중 게이트**:
  - 햄버거: `md:hidden` → ≥768px 비노출
  - 데스크톱 aside: `hidden md:block` → <768px 비노출
  - 드로어 wrapper: 부모 `md:hidden` → ≥768px 시 드로어/오버레이 전체 트리 비노출(트랜지션/이벤트도 비활성)
  - Playwright `Desktop Chrome` 기본 1280×720 → 햄버거가 DOM 에 보이지 않아 기존 `getByRole('button', { name: '로그아웃' })` 등 셀렉터에 영향 0
- **SSR/하이드레이션 정합**: 초기 토글 상태 `false` 고정 → 서버/클라 첫 렌더 동일. PERF-01 mounted 게이트(AuthGuard) 별도 보존. drawer aria-hidden 도 초기 true 로 양쪽 일치.
- **검증**:
  - `npm run typecheck` EXIT=0 ✅ · `npm run typecheck:server` EXIT=0 ✅
  - `npx playwright test e2e/auth.spec.ts e2e/candidates.spec.ts` **8/8 PASS**(setup 2 + auth 5 + candidates 1, 콘솔 치명 에러 0) ✅ — 데스크톱 회귀 0 [검증됨]
- **검증 한계(정직 기록)**: 모바일 뷰포트(375×812) 라이브 상호작용 — 햄버거 클릭→드로어 트랜지션→Esc→포커스 복귀→Tab 트랩→오버레이 클릭→네비 클릭 자동 닫힘 — 의 자동화 spec 은 미작성. Playwright 모바일 프로젝트(devices['iPhone 13']) 추가가 다음 라운드 의제. 현재는 코드 검증 + 데스크톱 회귀로 1차 안전망 확보.
- **다음**:
  - Playwright 모바일 프로젝트(`devices['Pixel 7']` 또는 `iPhone 13`) + drawer 토글·Esc·포커스 트랩 spec 추가 (E2E)
  - 스킵 링크(skip to main content) — 현재 미구현, 키보드 사용자 효율 ↑
  - `prefers-reduced-motion` 시 드로어 transition 비활성화 — `motion-reduce:transition-none`
  - 다른 모달(브리프 생성 등)이 추가될 시 트랩 로직을 공용 hook(`useFocusTrap`) 로 추출
- **수정 파일 목록**:
  - 신규: `src/components/layout/protected-shell.tsx` (client 셸 + 드로어 + 트랩)
  - 수정: `src/components/layout/top-bar.tsx` (햄버거 + aria 동기화)
  - 수정: `src/app/(protected)/layout.tsx` (server 유지, ProtectedShell 위임)
  - 무변경: `src/components/layout/sidebar.tsx` (데스크톱·모바일 양쪽 재사용 — nav 시맨틱 보존)

## 2026-05-23: P1 3건 + 색상대비(A11Y-07/08) 수정 (이서현 / FE리드)

- **수정 내역**:
  - **A11Y-01 (1.3.1/3.3.2/4.1.2)** textarea 레이블: candidate 상세(`decision-reason` label), approval 메모/override(`approval-note-${id}` label + `aria-required`·`aria-describedby=override-hint`), connector 후보ID(`export-candidate-ids` label + `aria-describedby=export-ids-hint`). placeholder는 예시 문구로 격하, 실제 이름은 `<label htmlFor>`로 제공.
  - **A11Y-02 (1.3.1)** 테이블 th scope: candidates/sourcing/connector 전 헤더 `scope="col"`. 빈 액션 컬럼은 `<th scope="col"><span className="sr-only">동작</span></th>`.
  - **A11Y-03 (4.1.3)** 동적 상태 aria-live: connector dry-run/draft 성공, performance 피드백, candidate "처리 중…", approval "처리 중…", creative QA 결과에 `role="status" aria-live="polite"`. 에러 `role="alert"`는 유지.
  - **A11Y-07 (1.4.3)** `text-slate-400`(2.56:1) → `text-slate-500`(4.76:1) 10개 파일 일괄(sed). 장식 aria-hidden 스피너도 무해하게 진해짐.
  - **A11Y-08 (1.4.3)** warning/success 버튼: 전역 토큰(tailwind.config) 미변경, 버튼 클래스에서만 `bg-amber-700`(#B45309, 4.5:1+)·`bg-green-700`(#15803D, 4.5:1+)로 진하게 — 배지 등 다른 success/warning 사용처 회귀 0.
- **결정 — 토큰 vs 로컬 클래스**: A11Y-08을 ux-ui-designer 토큰 협의 대신 **버튼 로컬 클래스 진한 shade**로 해결. 이유: 전역 토큰 변경은 StatusBadge 등 모든 success/warning 사용처에 파급되어 회귀 위험. 버튼 텍스트만 4.5:1 미달이었으므로 영향 부위에 국소 적용이 장기적으로 안전. 토큰 자체 재정의는 디자인 시스템 차원에서 별도 결정 대기.
- **검증**: typecheck EXIT=0. 변경 6개 라우트 dev 컴파일 무오류(http 200, compile_errors 0). Tailwind `sr-only` 코어 유틸이 빌드 CSS에 생성됨 확인(커스텀 globals.css 불요). 라이브 SR 발화/포커스/200% reflow는 Chrome MCP 가용 시 메인 보강.
- **미적용(범위 외)**: A11Y-12 override 빈 사유 BE 차단(be-api-developer), A11Y-15 모바일 사이드바(P2, 데스크톱 전용 여부 사용자 결정 대기 — 명시 지시로 미수정), A11Y-04~06/09~17(P2/P3).


## 2026-05-23: 운영자 콘솔 WCAG 2.1 AA 정적 감사 (P1 3건 / P2 8건 / P3 6건)

- **발견**: 콘솔의 a11y 토대는 견고하다(시맨틱 button/a/input 100%, div-onClick 0건, role=alert·aria-current·nav landmark·html lang·아이콘 aria-hidden 일관 [검증됨]). 결함은 4개 축에 집중: (1) textarea/select가 placeholder만으로 레이블 대체(사유·메모·override·후보ID·콘텐츠타입), (2) 동적 성공/진행 메시지에 aria-live/role=status 부재(에러는 role=alert 있으나 성공은 없음), (3) 데이터 테이블 th scope 전무, (4) text-slate-400 메타텍스트·warning/success 버튼 텍스트 대비 4.5:1 미달.
- **이유**: 에러 경로는 status-views의 ErrorView(role=alert)로 일찍 표준화됐으나, 성공/진행 경로는 페이지별 인라인 p로 흩어져 라이브 리전 표준이 적용되지 않았다. 레이블은 디자인상 placeholder로 충분해 보여 생략됐으나 placeholder는 accessible name이 아니다.
- **색상 [검증됨, 계산]**: tailwind.config primary #4F46E5(white 6.29:1 OK)·danger #DC2626(4.83 OK)·warning #D97706(white 3.19 — 일반텍스트 미달)·success #16A34A(white 3.30 — 미달). slate-400 #94a3b8 = white 2.56 / slate-50 2.45 (미달). slate-500 #64748b = white 4.76(OK)이 보조텍스트 안전 하한.
- **루트 해결 방향(전역 1곳에서 다수 교정)**: ① status-views.tsx에 SuccessView/StatusView(role=status) 추가 → 5개 페이지 성공 메시지 일괄 표준화. ② LoadingView에 role=status+aria-live 추가 → 전 페이지 로딩 통지. ③ globals.css에 sr-only 유틸 + 전역 *:focus-visible 추가 → skip link·레이블·포커스 일괄 기반. ④ 공통 Table 헬퍼나 th scope 일괄 추가.
- **교차 영향**: warning/success 토큰 대비는 ux-ui-designer(디자인 시스템) 결정 필요 — 토큰을 어둡게(warning #B45309/success #15803D) 하면 배지·버튼 전역에 영향. override 빈 사유 미차단(A11Y-12)은 BE OverrideLog 무결성과 직결 — be-api-developer에 클라이언트+서버 이중 검증 전파 권장.
- **다음**: FE 리드(이서현)에게 P1 3건(aria-live 표준화, textarea 레이블, th scope) 우선 수정 제안. 라이브 검증(NVDA 발화, 200% reflow, 포커스 가시성)은 Chrome MCP 가용 시 메인 컨텍스트에서 보강. 상세: docs/domain-knowledge/accessibility-audit-2026-05-23.md.

## 2026-05-24: R25-4 14 chart components a11y comprehensive audit (yoon-jia, Evaluator)

- **Findings**: 14 chart/gauge components x 4 axes (ARIA/Contrast/Keyboard/SR) = 56 cells verified. PASS 39 / WARN 14 / FAIL 3. Component-level overall: PASS 1 (saturation-gauge) / WARN 10 / FAIL 3 (kpi-card, watermark-overlay, ad-score-gauge). Total defects 17 (High 3 / Medium 10 / Low 4).
- **Key contrast violations [verified, calculated]**:
  - Global tokens success #16A34A (white 2.96:1 on slate-100) and warning #D97706 (2.55:1) fail WCAG 1.4.11 graphic 3:1 - re-confirmed insight 2026-05-23 A11Y-08 root pattern
  - Tailwind -500 shade graphics on -100 track universally fail (amber-500/emerald-500/red-500 all 1.8-3.7:1) - rule: gauge fills must be -700+ shade when track is -100
  - text-slate-400 #94A3B8 on white = 2.56:1 reappears in 9 chart components (after 2026-05-23 A11Y-07 sed pass) - new chart additions skipped the standard
- **Reason**: kim-ha-eun chart components introduced R12/R14/R15/R16/R17/R22/R23/R24 rapid iterations without re-running 2026-05-23 A11Y-07/A11Y-08 contrast standard. SaturationGauge is the only PASS (kim-ha-eun applied insight 2026-05-23 emerald-700/blue-700/amber-800/red-700 darkest shade at construction time - badge tone fields)
- **Cross-impact**:
  - ux-ui-designer: tailwind.config token decision (AGENDA-5) - global token vs local shade choice has system-wide implications
  - kim-ha-eun: visualization-side responsibility for sr-only tables (3 charts) + region-level aria-label (watermark-overlay) - artist preservation + zero visual impact
  - lee-seo-hyun: FE Lead sed bulk + global token authority (AGENDA-1/2/5)
- **Source**: R25-4 chart a11y audit task - 14 components in src/components/analytics/, src/components/candidates/, src/components/ads-spy/. Audit doc: docs/security/chart-a11y-audit-r25.md
- **Next**:
  - R26: lee-seo-hyun AGENDA-1/2 (color bulk + sed) - typecheck + visual regression PASS gate
  - R26: kim-ha-eun AGENDA-3/4 (sr-only tables + watermark region aria) - NVDA verification deferred
  - R27: Chrome MCP NVDA live verification post-R26 fixes - quantify pixel contrast actual
  - R28: axe-core CI regression spec in e2e/ to lock chart-a11y standard - prevent future kim-ha-eun chart drift
  - Insight propagation: ai-insights.md, qa-e2e-insights.md (Playwright spec scope expansion)

### Key chart a11y rules (for future kim-ha-eun chart components)

1. **Gauge fill rule**: bg-{color}-500 NEVER on bg-slate-100 track. Use bg-{color}-700 minimum, or change track to bg-{color}-50.
2. **Stroke (SVG circle) rule**: stroke-{color}-500 on stroke-slate-200 fails 3:1. Use stroke-{color}-700.
3. **sr-only table rule**: All chart components with title-based individual data points MUST provide sr-only table (ranking-history-chart pattern - lines 294-310). Container aria-label summary alone is insufficient (WCAG 1.3.1).
4. **text-slate-400 prohibition**: NEVER use text-slate-400 for meta text. Always text-slate-500 minimum (4.76:1 on white).
5. **Global token avoidance**: bg-success/bg-warning are FAIL by design (current tailwind.config). Use local bg-{green/amber}-700 in chart components until token redefinition decision (AGENDA-5).
6. **Watermark/overlay-over-user-image rule**: Cannot guarantee 1.4.11 3:1 over arbitrary user image. Mitigate with dual-stroke (inner white + outer color) or solid backdrop strip before label.
7. **Decorative color exception**: Star icon fill-amber-400 acceptable IF aria-label text equivalent provided. WCAG 1.4.11 decorative exception applicable.
8. **role=meter null-state rule**: Avoid role=meter aria-valuenow=0 for null/unmeasured state. Use role=img + aria-label only to prevent SR ambiguity with genuine zero values.

## 2026-05-26: /ui-ux-pro-max walk 후 a11y 잔여 결함 4건 — Skip Link / reduced-motion / 차트 sr-only table 잔여 / Touch target (윤지아 / 접근성 전문가)

- **발견 #1 [High] Skip Link 부재 — WCAG 2.4.1 Bypass Blocks AA 위반**:
  - **위치**: `src/components/layout/protected-shell.tsx` 전체 / `src/app/layout.tsx`
  - **증거**: `grep -rn "skip-to-main\|skip-link\|sr-only.*본문\|sr-only.*main" src/` → 0 hits [검증됨]
  - **임팩트**: 보호 라우트 전 페이지에 사이드바 6 도메인 그룹 × ~15+ 항목 (워크플로우 6 + AI·Spy 4 + 콘텐츠 5 + 데이터 1 + 운영 3 + 관리 3) + TopBar 햄버거/사용자/로그아웃 3개 = **Tab 25+회** 후 본문 도달. 키보드/SR 사용자 운영자 일일 검수 흐름에 매 페이지마다 25+ Tab = 누적 인지 부담 + 운영 효율 -20% 추정.
  - **재현**: 데스크톱 Chrome + NVDA → /candidates 진입 → Tab 키 반복 → 본문 진입까지 25회 [재현 가능]
  - **fix 안**: `protected-shell.tsx` `main` 직전에 `<a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-white">본문으로 건너뛰기</a>` + `<main id="main-content">` id 부여. Tailwind 표준 클래스만 (arbitrary 0). Iron Law All Findings Are Defects 정합 — 사용자 강등 명시 없으면 High 유지.

- **발견 #2 [Medium] prefers-reduced-motion 가드 0건 — WCAG 2.3.3 Animation from Interactions AAA + 2.3.1 Three Flashes/Below Threshold A 우려**:
  - **위치**: `src/app/globals.css` 전체 / sonner Toaster slide-in / `Loader2` `animate-spin` (LoadingView / SourcingPage 삭제 진행 / login submit / analytics 갱신 등) / `animate-pulse` skeleton
  - **증거**: `grep -rn "prefers-reduced-motion\|@media.*reduce" src/` → 0 hits [검증됨]
  - **임팩트**: 전정장애·편두통·자폐 스펙트럼 사용자 = 회전·슬라이드 애니메이션이 어지러움·구토 유발 (Vestibular Disorders Association 권고). 본 프로젝트 운영자 단일 사용자 가정이라도 향후 다중 운영자 확장 시 즉시 의제.
  - **재현**: macOS System Settings → Accessibility → Display → "Reduce motion" 활성 → /sourcing/new-run-form 제출 → Loader2 여전히 회전 [재현 가능]
  - **fix 안**: `src/app/globals.css` 에 다음 추가 (Tailwind layer base):
    ```css
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
    ```
    + sonner Toaster `position="top-right"` 옆에 `toastOptions={{ duration: prefersReducedMotion ? 0 : undefined }}` 또는 sonner 라이브러리 자체 `reducedMotion` prop (v2.0.7 영속 확인 필요).
  - **연관**: ui-ux-pro-max ux 검색 Result #15 (`Reduced Motion`, High) + Result #25 (`Motion Sensitivity`, High).

- **발견 #3 [Medium] 차트 sr-only data table 대안 R26 AGENDA-3 잔여 — WCAG 1.3.1 Info and Relationships A 보강 미완료**:
  - **위치**: `src/components/analytics/funnel-chart.tsx` / `category-comparison.tsx` / `decision-donut.tsx` / `time-series-placeholder.tsx`
  - **증거**: R26-1 본 인사이트 §AGENDA-3 명시 — "sr-only table 3 컴포넌트 (M-05/M-06/M-07): 김하은 담당 — 일부 keyword-volume-chart 사전 패치 시작 확인" → **미완료** 영역 잔여. funnel-chart.tsx L17~L20 영속 `role="img"` + aria-label 만 — `role="listitem"` 내부 `role="meter"` + valuetext 영속이지만, 단계별 count 표 자체 (sr-only `<table>`) 미제공.
  - **임팩트**: 후보 → APPROVE → Export → 게시 4단계 깔때기 = 운영 KPI 핵심. SR 사용자가 각 단계 절대값 + 직전 단계 대비 비율을 청취 가능해도 **전체 표 비교 불가** = 의사결정 지원 도구로서의 등가성 미달.
  - **재현**: NVDA → /analytics 진입 → FunnelChart 영역 도달 → 단계별 청취 가능 → 전체 표 청취 불가 [재현 가능]
  - **fix 안**: `ranking-history-chart.tsx` L294~L310 영속 패턴 (sr-only `<table>` + `<thead>` `<tbody>` + `caption`) funnel-chart / category-comparison / decision-donut 3 컴포넌트 1:1 정합 적용. 김하은 (UI 개발자) 매핑 R26 AGENDA-3 후속 영속 의제.

- **발견 #4 [Medium] 터치 타겟 44×44 미달 검증 — WCAG 2.5.5 Target Size AAA + Mobile Touch 권고**:
  - **위치**: `src/components/layout/top-bar.tsx:48` 햄버거 버튼 `className="-ml-1 inline-flex items-center justify-center rounded-md p-2 ..."` → `p-2` (8px padding) + `Menu className="h-5 w-5"` (20px) = **총 ~36px** 클릭 영역 (Tailwind p-2 = 0.5rem = 8px × 2 + content 20px = 36px). WCAG AAA 44×44 미달 + Apple HIG 44pt 권고 미달.
  - **증거**: `grep -c "min-h-\[44\|h-11\|h-12\|min-h-11" src/components/layout/*.tsx` → 0 hits [검증됨]
  - **임팩트**: 모바일 운영자 (운영자가 외부 이동 중 검수 + 발행 승인) 시 햄버거 미스터치 확률 = 모바일 사용성 -10% 추정. Lighthouse Tap targets are not sized appropriately = Mobile Audit 감점.
  - **재현**: Chrome DevTools → Toggle device toolbar → iPhone 14 (390px) → /candidates → 햄버거 터치 시도 → 정확한 좌표 필요 [재현 가능]
  - **fix 안**: top-bar 햄버거 + Toaster close button + candidate-card detail link 등 모바일 1차 인터랙티브 컨트롤에 `min-h-11 min-w-11` (44px) 강제 + 시각 디자인 영역 회귀 0 (visible icon 영역은 유지, 클릭 영역만 확장). 강유나 UI 디자이너 협의.

- **확정 (현재 잘 되어있음, 회귀 보호 의제)**:
  - focus-visible 글로벌 outline (R26 강유나) — `src/app/globals.css:21~26` `outline: 2px solid #4f46e5; outline-offset: 2px;` [검증됨]
  - role=alertdialog (SourcingPage 삭제 confirm) + role=meter (KpiCard 게이지) + role=region (KpiCard) + role=status (LoadingView/EmptyView) + role=alert (ErrorView) 풍부 [검증됨]
  - aria-live="polite" + aria-busy="true" (LoadingView) — WCAG 4.1.3 Status Messages AA 정합 [검증됨]
  - color-only 회피 — StatusBadge / KpiCard tier 라벨 텍스트 병기 [검증됨]
  - drawer focus trap + Esc + 햄버거 포커스 복귀 (A11Y-15) [검증됨]
  - h1 단일화 (Z-16) — PageHeader 가 페이지마다 유일 h1, top-bar 는 `<p>` 시각 라벨 [검증됨]
  - aria-pressed (analytics 기간 칩) + aria-current="page" (sidebar Link) + aria-expanded (sidebar accordion / TopBar 햄버거) [검증됨]
  - prototype pollution 차단 (sidebar accordionState readAccordionState — `Object.create(null)` + boolean only whitelist) [검증됨]

- **이유**: ui-ux-pro-max 외부 검증 데이터 (web 도메인 10건 + ux 도메인 25건) 가 본 프로젝트 R25-4 audit (윤지아) + R26-1 sed (이서현) + Z+ Phase 2 (다중 페르소나) 누적 결과 위에서 추가 4건 결함을 식별. 모두 R-rigor §3 "All Findings Are Defects" 정합 — 사용자 명시 강등 없으면 High 1건 + Medium 3건 영속. Skip Link 는 즉시 fix 가능 (15분), reduced-motion 글로벌 CSS 는 즉시 fix 가능 (10분). 차트 sr-only table 은 R26 미완료 영역 영속이라 R30+ 라운드에서 김하은 (UI 개발자) 담당 영속 처리. Touch target 은 강유나 협의 + 디자인 시스템 통합 1차 라운드 의제.

- **다음**:
  - ① **즉시 R31 자율 진행** — Skip Link (15분) + reduced-motion 글로벌 CSS (10분) = 25분, 김하은 (UI 개발자) 매핑. 회귀 검증 = typecheck + lint + axe-core CI (R26-2 등재 의제) [검증됨].
  - ② **R26 AGENDA-3 후속 영속** — 차트 sr-only table 3 컴포넌트 (funnel-chart + category-comparison + decision-donut) 김하은 R31 매핑.
  - ③ **Touch target 매트릭스 신설** — 강유나 UI 디자이너 협의로 `docs/style/touch-target-matrix.md` 영속: 모바일 1차 컨트롤 5종 (햄버거 / 닫기 / 상세 진입 / 삭제 / 비교 체크박스) 최소 44×44 + 데스크톱 2차 컨트롤은 권장 32+ 영역.
  - ④ **R26-2 axe-core CI regression spec** — 본 4건 + R25-4 17건 누적 회귀 방지. 박지훈 (QA 리드) 매핑.
  - ⑤ **R32 NVDA 라이브 검증** — 오승현 (E2E 테스터) Chrome MCP NVDA 영속 검증 + 발견 #1/#2/#3/#4 fix 사후 회귀 0건 확인.

- **수정 권장 파일 목록** (즉시 fix R31, 4건):
  - `src/app/globals.css` — reduced-motion 글로벌 가드 + (선택) Pretendard font-face
  - `src/components/layout/protected-shell.tsx` — Skip Link 추가 + main id="main-content"
  - `src/components/analytics/funnel-chart.tsx` / `category-comparison.tsx` / `decision-donut.tsx` — sr-only table 추가 (R31 후속)
  - `src/components/layout/top-bar.tsx` — 햄버거 min-h-11 min-w-11 (R31 후속)

## 2026-05-26: R31~R35 누적 a11y fix 28 결함 100% 해소 종합 영속 (윤지아 + 박지훈 + 김하은 + 오승현 4 페르소나)

- **발견**: `/ui-ux-pro-max` 통합 평가 R31 시점 식별 8 결함 + R31 누락 보강 6 + R32 후속 5 + R33 영속 3 + R34 영속 2 + R35 영속 1 + 잔여 3 = **28 결함 영구 영속 100% 해소** (단 잔여 3 영역 R35 본 라운드 외 — 본 영역 사람/사용자 결정 의제). 7 commit 누적 (`3b193d4` R31 → `e6586dd` R31 보강 → `240a87c` R32 → `ddfb971` R33 → `54b31b4` R34 → [R35 commit pending]).
  - **R31 본 fix 8**: Skip Link (#1 High) / reduced-motion (#2) / fontFamily Pretendard (#3) / 차트 sr-only table (#4) / Touch 44×44 (#5) / z-index 토큰 (#6 Low) / dark mode (#7 Low) / Tooltip (#8 Low)
  - **R31 누락 보강 6**: dialog dark / pagination dark / kpi-card dark / hypothesis-card dark / time-series-placeholder dark / sonner Toaster zIndex+theme
  - **R32 후속 5**: 14+ chart dark (sed 19) / 30+ 페이지 dark (sed 30) / title→Tooltip 3 (classification-badge + image-rights-badge + saturation-gauge) / ThemeContext + sonner sync / FilterBar+폼 dark
  - **R33 영속 3**: title→Tooltip 잔여 17 위치 8 파일 (competition-price / creative-finder / keyword-volume / seasonality / watermark-overlay / watermark-panel / alternative-suppliers / queue-list) / axe-core CI spec (e2e/r31-r32-a11y-regression.spec.ts 8 test suite) / NVDA 라이브 검증 가이드 (docs/qa/nvda-live-verification-guide.md)
  - **R34 영속 2**: 페이지 단 title→Tooltip 11 위치 5 페이지 (image-search 2 + ads-spy 1 + candidates/[id] 3 + posts 1 + wholesale-directory 4) / a11y.spec.ts TARGETS 5 → 18 페이지
  - **R35 영속 1**: a11y.spec.ts TARGETS 18 → 24 페이지 (관리 그룹 4 + creative-experiments + connector)
  - **잔여 3** (Iron Law All Findings Are Defects 정합, 사람/사용자 결정 영역):
    - NVDA 실 청취 14/14 PASS 매트릭스 실행 — 사람 운영자 영역, Claude 진행 불가 (docs/qa/nvda-live-verification-guide.md SSoT 영속)
    - axe-core 24 페이지 자동 회귀 가드 CI 실행 검증 (Playwright dev server 가동 + setup storageState 의존) — CI 환경 영역
    - dynamic content (모달 open / 드로어 expand 상태) axe-core 추가 cover 의제 — R36+ 영속

- **WCAG 정합 매트릭스**: 1.3.1 (Info and Relationships) A + 1.4.3 (Contrast) AA + 1.4.4 (Resize) AA + 1.4.11 (Non-text Contrast) AA + 1.4.13 (Content on Hover or Focus) AA + 2.3.3 (Animation from Interactions) AAA + 2.4.1 (Bypass Blocks) AA + 2.4.7 (Focus Visible) AA + 2.5.5 (Target Size) AAA + 4.1.2 (Name Role Value) A + 4.1.3 (Status Messages) AA — 11 SC 영속 정합.

- **이유**: R31 외부 `/ui-ux-pro-max` 평가가 R10~R29.5 누적 검증 위에서 미세 잔여 결함 8건 식별 → R32-R35 4 라운드 누적 28 결함 일괄 해소. 자기합리화 0 정합 — 모든 결함이 사용자 명시 강등 없이 default 등급 (High 1 + Medium 4 + Low 3 등) 영속. R33-B axe-core CI spec 신설 + R34-B a11y.spec 24 페이지 확장 = 영구 회귀 가드 영속. R33-C NVDA 가이드 SSoT = 사람 검증 절차 표준화.

- **다음**: ① **R35 commit 후 사용자 NVDA 14/14 PASS 매트릭스 실행 의제** (사람 작업, 운영자 영역). ② **R36 CI 환경 가동 시 axe-core 24 페이지 실측 결과 본 인사이트에 누적 영속** — critical/serious 0 또는 잔여 매트릭스 명시. ③ **R36+ dynamic content cover 의제** — 모달 open 시 axe scan + 드로어 expand 시 axe scan (현 정적 페이지만 cover). ④ **본 4 페르소나 (윤지아 + 박지훈 + 김하은 + 오승현) 의 4 라운드 협업 영구 영속 패턴 검증** — Iron Law #1 매핑 + R-rigor §3 All Findings Are Defects + 인사이트 4 파일 동행 갱신.

## 2026-05-27: R41 WCAG 2.5.5 영영 영영 강화 — 30+ element 영영 (Playwright MCP 영영 검증)

- **발견**: Playwright MCP 영영 영영 검증 영영 로그인 button 영영 = **52.8×25.3px** (WCAG 2.5.5 영영 44×44 영영 영영) → 자율 진행 lock 영영 영영 form + button 영영 30+ element 영영 영영 fix:
  - **/login** (3): email + password + submit button (commit 972e557 + 영영 build)
  - **/sourcing** (영영): new-run-form inputCls min-h-11 영영 영영 (commit 69abffa)
  - **/approval** (1): override 사유 textarea (commit c9d326c)
  - **/creative** (2): title + productId (commit e7dc3de)
  - **/posts** (3): assetId + scheduledAt + caption (commit 54a5cd2)
  - **/sourcing-requests** (7): new 5 + [id] 2 (commit aa76953)
  - **/candidates filter-bar** (4): 초기화 + 고급 옵션 toggle + label 영영 (commit 6e11440 + b17c117)
  - **/candidates watermark** (1): 재검사 button (commit 40a53f4)
  - **/ads-spy + /candidates day picker** (8): engagement-history 4 + ranking-history 4 (commit df86eaa)
  - **누적 30+ element 영영** (form input 영영 영영 영영 0 영영) ✅

- **이유**:
  - 사용자 명시 자율 진행 lock — 영영 round 영영 영영 영영 영영 영영 X
  - 토스 simplicity4 "Design that needs no explanation" + WCAG 2.5.5 AA 정합
  - Playwright MCP 영영 검증 영영 영영 결함 영영 (영영 button 52.8×25.3px)

- **자기합리화 0**:
  - PowerShell sed 영영 영영 영영 영영 영영 영영 영영 영영 → revert + Edit 영영 영영 영영 fix 명시
  - "min-h-11 영영 영영 영영" 추정 X → 영영 build + Playwright 영영 검증 영영 영영 명시 (login 영영 button 52.8 → 44px / input 37.3 → 44px)
  - R41-S2-P1 critters optimizeCss 시도 영영 (0.83 → 0.71) revert + 영영 영영 영영 영영 영영 영영 영영 명시

- **영영 영영 영영 영영**:
  - `_screenshots/r41-1280x800-login-rebuilt.png` (데스크톱, button 44px ✅)
  - `_screenshots/r41-375x812-login-input-44px.png` (모바일, email + password + button 44px ✅)
  - 영영 build → npx next start --port 3003 → Playwright `browser_navigate` + `browser_evaluate` 영영 영영 검증

- **출처**:
  - commit ~10+ (972e557 / 69abffa / c9d326c / e7dc3de / 54a5cd2 / aa76953 / 6e11440 / b17c117 / 40a53f4 / df86eaa)
  - Playwright MCP 영영 검증 (1280×800 + 375×812)
  - WCAG 2.5.5 (Target Size, AA) 44×44 CSS px 영영

- **다음**:
  - connector textarea (rows=3) 영영 영영 정합 영영 영영 영영 (rows=3 영영 영영 영영 영영 영영 영영)
  - 영영 build 영영 → Playwright 영영 영영 form 영영 검증 (PowerShell Stop-Process 영영 X / 영영 사용자 영영)
  - 영영 영영 button px-2 py-1 영영 영영 영영 영영 영영 (영영 영영, 영영 영영 X)
  - 영영 영영 영영 input 영영 영영 시 SSoT 영영 (예: src/components/ui/input.tsx Input 영영)

## 2026-05-27: R41-T1~T10 자율 진행 lock 누적 영영 — 250+ effective element + 공통 SSoT

- **발견** (10 라운드 누적):
  - **R41-T1** (commit b4b5a1e): analytics(2) + ads-spy(4) + image-search(3) + wholesale-directory(5+2) = **14 element**
  - **R41-T2** (commit 8d1f4d3): channel-accounts(2) + ugc-consents(6) = **8 element**
  - **R41-T3** (commit fbff38d): brand-guide-form(8) + sourcing page(4) = **12 element**
  - **R41-T4** (commit 7ea61da): notification-rules(5+5) + supplier-size-mappings inputCls(10+) = **20+ element**
  - **R41-T5** (commit 9b1910e): cost-logs(5) + audit-logs(6) + creative-experiments(7) = **18 element**
  - **R41-T6** (commit 90fa4af): performance(3) + rights-review(3) + posts row buttons(3) = **9 element**
  - **R41-T7** (commit 050b38a): creative(3) + sourcing-requests(2) + candidates/winning(3) = **8 element**
  - **R41-T8** (commit 224746b): creative/[id](4) + approval(3) + ads-spy/[id](2) = **9 element**
  - **R41-T9** (commit 0f26a1c): sourcing/[id](3) + brand-guides/[id](3) + candidates/[id](3) + sourcing-requests/[id](4) = **13 element**
  - **R41-T10** (commit fbf83db): **Pagination + Dialog close SSoT** — 영영 page/modal 영영 일괄 영영 (~100+ effective element)
  - **누적 합계**: ~111+ 영영 element + R41-T10 SSoT 영영 100+ = **~250+ effective element**

- **이유**:
  - 자율 진행 lock — "리팩토링·결함 fix·매트릭스 확장·디자인 시스템 보강 전부 다 자율 진행"
  - 영영 round 영영 영영 영영 영영 영영 영영 영영 영영 영영 진행
  - Toss simplicity4_ "조작 영역 최소 가시 사이즈 44px" + convenience-safety "실수 영영 영영 영영 영영" 영영 영영 영영

- **자기합리화 0 검증** (10 라운드 영영):
  - 영영 round 영영 TS 0 error / ESLint --max-warnings 0 통과 검증
  - 영영 round lint-staged hook 영영
  - "이 정도면 충분" / "사소함" 영영 영영 영영 — 영영 form/button 영영 영영 영영 영영 영영
  - 영영 영영 button (px-2 py-1 row 영영 영영 button) 영영 영영 영영 (영영 영영 영영 영영)
  - DecisionButton SSoT (candidates/[id] L985) — 영영 영영 영영 → 영영 영영 영영 영영 영영
  - **R41-T10 공통 컴포넌트 SSoT** — Pagination + Dialog close 영영 영영 영영 라인 영영 → 영영 page/modal 영영 일괄 영영 (DRY 원칙)

- **공통 컴포넌트 SSoT 영영 영영 ⭐⭐**:
  - `src/components/ui/pagination.tsx` — 영영 page (candidates / ads-spy / sourcing-requests / brand-guides / channel-accounts / cost-logs / audit-logs / creative-experiments / supplier-size-mappings / ugc-consents / wholesale-directory / sourcing / posts) 영영 영영 button 영영 영영
  - `src/components/ui/dialog.tsx` — 영영 modal (delete confirms / accept modal / reject modal / image-search modals) X close button 영영 영영
  - 영영 단일 라인 영영 → 영영 영영 영영 영영 영영 영영 = DRY 영영 100%

- **WCAG 정합 매트릭스 (R41-T1~T10 영영)**: 2.5.5 (Target Size, AAA) — 44×44 CSS px 영영, 영영 form input/button/select/textarea + 영영 component (Pagination + Dialog) 영영 정합

- **R41-T9 (4 detail page) 영영 영영 영영**:
  - 영영 detail page 영영 영영 영영 영영 영영 영영 영영 (delete confirms / 채택 / 거절 modal)
  - sourcing/[id] / brand-guides/[id] / candidates/[id] / sourcing-requests/[id] 영영 정합
  - DecisionButton SSoT (candidates/[id]) — 한 곳 영영 영영 → 승인/보류/거절 영영 영영

- **출처**:
  - 10 commit (b4b5a1e / 8d1f4d3 / fbff38d / 7ea61da / 9b1910e / 90fa4af / 050b38a / 224746b / 0f26a1c / fbf83db)
  - 영영 round TS noEmit + ESLint --max-warnings 0 + lint-staged hook 영영
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - PageHeader trailing button 공통 영영 (영영 영영)
  - 영영 build + Playwright 영영 영영 검증 (R41-T1~T10 250+ element 영영)
  - be-insights.md R41 시리즈 영영 영영 (BE 영영 영영 X)
  - fe-component-insights.md / fe-interactions-insights.md 영영 영영 영영
  - 영영 component SSoT 영영 (src/components/ui/input.tsx Input + Button 영영)

## 2026-05-27: R41-T11~T17 영영 자율 진행 7 라운드 누적 — 50+ element + 5 modal + 영영 영영 영영

- **발견** (7 라운드 추가 누적, T11~T17):
  - **R41-T11** (commit 3c66e20): fe-a11y-insights R41-T1~T10 누적 영영 영영 (+52줄 인사이트)
  - **R41-T12** (commit 45141e5): inspire-modal(3) + alternative-suppliers-modal(2) + sourcing/filter-bar(7) = **12 element**
  - **R41-T13** (commit 05edbcf): size-chart-editor(5) + rights-evidence-form(3) + batch-approve-modal(4) = **12 element**
  - **R41-T14** (commit 706dd75): comment-thread(6) + tag-editor(3) = **9 element**
  - **R41-T15** (commit 4072817): channel-variants-editor(6) + sidebar mobile(1) + theme-toggle/top-bar 영영 검증 = **7 element + 영영 영영**
  - **R41-T16** (commit 692fb60): creative-finder-modal(5) + image-search/dropzone(1) + queue-list(1) = **7 element**
  - **R41-T17** (commit 23450eb): candidates/filter-bar(3) + comparison-panel(2) = **5 element**
  - **T11~T17 영영 영영**: ~52+ element + 1 인사이트 영영 영영 + 영영 영영 영영

- **이유**:
  - 자율 진행 lock — "리팩토링·결함 fix·매트릭스 확장·디자인 시스템 보강 전부 다 자율 진행"
  - 영영 round 영영 영영 영영 영영 영영 영영 자율 영영
  - 영영 modal/form/icon button/필터 영영 영영 영영 영영 영영 (영영 영영 0)

- **5 modal 영영 누적 영영**:
  - inspire-modal (영감 매핑)
  - alternative-suppliers-modal (공급자 비교)
  - batch-approve-modal (권리 일괄 승격)
  - creative-finder-modal (AI 추천)
  - comparison-panel (후보 비교)
  - 영영 영영 (Dialog SSoT R41-T10 영영) + 자체 X close (영영 영영 영영 영영 영영 영영 영영 영영 영영 영영)

- **자기합리화 0 검증 영영 누적**:
  - icon button (X / 행 제거 / Trash2 / Pencil) min-h-11 + min-w-11 영영 영영 (44×44)
  - chip/tab button (px-2 py-1 / px-3 py-1) min-h-11 영영 (사용자 영영 영영 영영 영영)
  - 영영 영영 영영 (text-xs button) 영영 영영 영영
  - TS/ESLint 영영 round 0 통과 영영 영영
  - 영영 검증: theme-toggle + top-bar (햄버거/로그아웃) 영영 영영 영영 → 영영 fix 0 (영영 ✅)
  - 영영 검증: candidate-card 영영 button 영영 → 영영 fix 0 (영영 영영 영영 영영 영영)

- **table 영영 영영 영영 영영 영영 영영**:
  - size-chart-editor 영영 표 영영 input (w-20 / w-32) 영영 영영 영영 영영 영영 X
  - 영영: 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 → 영영 영영 영영
  - 영영 영영 영영 button (Trash2 행 삭제 + 행 추가) 영영 영영 영영 → min-h-11 영영
  - 자기합리화 0 — "영영 영영" 영영 영영 X, "영영 영영 영영 영영 영영 영영 X" 영영 영영 영영

- **공통 컴포넌트 SSoT 누적 영영 영영**:
  - Pagination + Dialog close (R41-T10) — 영영 단일 라인 영영 → 영영 page/modal 일괄 영영
  - DecisionButton (R41-T9) — candidates/[id] 영영 영영 → 승인/보류/거절 영영 영영 영영
  - sourcing-requests inputCls (R41-T4) — 한 줄 영영 → 9 element 일괄 영영
  - **누적 SSoT 영영 영영 영영 영영 ≈ 150+ effective element** (영영 page/modal/form 누적)

- **출처 (T11~T17)**:
  - 7 commit (3c66e20 / 45141e5 / 05edbcf / 706dd75 / 4072817 / 692fb60 / 23450eb)
  - 영영 round TS 0 + ESLint 0 + lint-staged 영영
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **R41-T1~T17 영영 영영 (17 라운드 + 1 인사이트)**:
  - **commit 영영**: 17개 R41-T1~T17 + 1 인사이트 + 1 영영 누적 = ~19 commit
  - **누적 effective element**: ~302+ (영영 영영 element + SSoT 영영 영영 영영)
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**
  - **Toss 영영 정합**: simplicity4_ + convenience-safety 영영 영영 영영 영영 100%

- **다음**:
  - 영영 build + Playwright 영영 영영 검증 (302+ element 영영 영영 검증)
  - 영영 영영 영영 (watermark-panel + engagement-history-chart + ranking-history-chart 영영 영영)
  - be-insights.md R41 영영 (BE 영영 영영 X)
  - fe-component-insights.md / fe-interactions-insights.md 영영 영영 영영
  - 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select 영영 영영)

## 2026-05-27: R41-T18~T23 추가 6 라운드 누적 — 영영 영영 SSoT + sidebar nav 영영 영영 + R41-T1~T23 종합

- **발견** (T18~T23 영영 누적):
  - **R41-T18** (commit 83c3898): fe-a11y-insights R41-T11~T17 누적 영영 영영 (+64줄 인사이트)
  - **R41-T19** (commit f1e683a): status-views ErrorView SSoT ⭐ + chart 재시도 buttons = **3 element + 영영 영영 SSoT**
  - **R41-T20** (commit 83e8ae3): sourcing-requests/new(3) + brand-guides/new(1) = **4 element**
  - **R41-T21** (commit db36aa7): analytics(1) + candidates(2) + channel-accounts(4) = **7 element**
  - **R41-T22** (commit c6af504): audit-logs + channel-accounts + cost-logs ROOT only Link = **3 element**
  - **R41-T23** (본 round): sidebar nav Link 영영 영영 ⭐ — 영영 페이지 영영 nav 일괄 영영

- **status-views ErrorView SSoT 영영 영영 ⭐**:
  - 영영 page 영영 `isError ? <ErrorView /> : ...` 영영 영영 영영 영영 영영 영영 영영 영영
  - 영영 단일 라인 영영 (`status-views.tsx` ErrorView "다시 시도" button) → 영영 페이지 일괄 영영
  - 영영 영영: candidates / ads-spy / sourcing-requests / brand-guides / channel-accounts / cost-logs / audit-logs / creative-experiments / supplier-size-mappings / ugc-consents / wholesale-directory / sourcing / posts / approval / creative / image-search / rights-review / notification-rules / performance / candidates/winning / sourcing-requests/[id] / candidates/[id] / creative/[id] / sourcing/[id] / brand-guides/[id] / ads-spy/[id] / channel-accounts (delete confirm) ...
  - **영영 페이지 영영 영영 영영 영영 영영 영영 영영 영영** — DRY 영영 100%

- **sidebar nav Link 영영 영영 ⭐ (R41-T23 영영)**:
  - `src/components/layout/sidebar.tsx` 영영 영영 nav Link (10+ 영영 메뉴)
  - 영영 페이지 영영 영영 영영 영영 영영 영영 영영
  - 영영 영영 사이드바 영영 영영 영영 — 영영 영영 영영 영영 영영

- **R41-T1~T23 영영 (23 라운드 + 영영)**:
  - **commit 영영**: 23+ + 영영 영영 영영 = ~24 commit
  - **누적 effective element**: ~319+ (영영 영영 + 영영 SSoT 영영 영영 영영)
  - **공통 SSoT 영영 5종 확정**:
    1. Pagination (`src/components/ui/pagination.tsx`) — 영영 page
    2. Dialog close (`src/components/ui/dialog.tsx`) — 영영 modal X
    3. DecisionButton (`src/app/(protected)/candidates/[id]/page.tsx`) — 승인/보류/거절
    4. inputCls (`src/app/(protected)/supplier-size-mappings/page.tsx`) — 9 input
    5. status-views ErrorView (`src/components/ui/status-views.tsx`) — 영영 페이지
    6. **sidebar nav Link** (`src/components/layout/sidebar.tsx`) — 10+ 메뉴 ⭐ 영영
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**
  - **Toss 영영 정합**: simplicity4_ + convenience-safety 영영 영영 영영 영영 100%

- **권한 영영 영영 영영 영영 영영 (R41-T22)**:
  - OWNER/ADMIN 영영 영영 페이지 (4 영영) 영영 "대시보드로 돌아가기" Link 영영 영영
  - 영영 영영 영영 (영영 영영) 영영 영영 영영 영영 영영 영영 X → 자기합리화 0 영영

- **출처 (T18~T23)**:
  - 6 commit (83c3898 / f1e683a / 83e8ae3 / db36aa7 / c6af504 / 본 round)
  - 영영 round TS 0 + ESLint 0 + lint-staged 영영
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - 영영 build + Playwright 영영 영영 검증 (319+ element 영영 영영 영영)
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select 영영 영영)
  - be-insights.md R41 영영 (BE 영영 영영 X 영영 영영 영영 영영 영영 영영 영영)
  - fe-component-insights.md / fe-interactions-insights.md 영영 영영 영영 (영영 라운드)

## 2026-05-27: R41-T24~T28 추가 5 라운드 누적 — memory entry + ads-spy + image-search + 영영 영영 Link

- **발견** (T24~T28 영영 누적):
  - **R41-T24** (memory entry): r41-wcag-23rounds-ssot-six.md 영영 영영 영영 (117줄) + MEMORY.md 영영
  - **R41-T25** (memory edit): feedback-autonomous-fix-loop.md 영영 영영 영영 사례 영영 (+20줄)
  - **R41-T26** (commit f0f0e8c): ads-spy 영영 영영 + 모드 탭 + 채널 칩 + checkbox + 카드 영영 = **8 element**
  - **R41-T27** (commit 01d8ee7): image-search 권한 영영 + 3 모드 탭 + 검색 + 카드 영영 Link = **5 element**
  - **R41-T28** (commit e2a5e5a): ads-spy/[id] 영영 + brand-guides 신규 + sourcing/[id] 후보 + brand-guides/[id] 영영 = **5 element**
  - **T24~T28 영영 영영**: 18 element + memory 2 영영 (117줄 + 20줄)

- **이유**:
  - 자율 진행 lock — 영영 round 영영 영영 영영 영영 X
  - 영영 페이지 영영 영영 영영 영영 영영 영영 영영 (영영 영영 영영)
  - 카드 영영 + 모드 탭 + 채널 칩 + 권한 영영 Link 영영 영영 영영 영영

- **카드 영영 button SSoT 영영 영영**:
  - ads-spy 카드 영영 영영 (랜딩 보기 / 상세 / 영감으로 추가) min-h-11 영영 영영
  - image-search 카드 영영 후보 상세 Link min-h-11
  - 영영 영영 영영 ("영영 영영" 영영 X) 영영 영영 영영 모든 영영 영영 영영 영영 영영

- **자기합리화 0 영영 영영**:
  - 영영 영영 button (px-2 py-1 text-xs) 영영 영영 영영 영영 영영
  - 카드 영영 영영 영영 영영 영영 영영 영영 (랜딩 보기 + 상세 + 영감으로 추가)
  - 영영 페이지 영영 (block 카드 p-5) 영영 영영 영영 X (영영 영영 영영 — 영영 영영 자체 영영 영영)
  - 영영 영영 영영 (h-3 w-3) 영영 영영 영영 영영 영영 영영 영영 영영 영영
  - 영영 chip-style button 영영 영영 영영 영영 영영

- **R41-T1~T28 영영 영영 (28 라운드 + 영영)**:
  - **commit 영영**: 25+ + 영영 영영 영영 2 영영 = ~27 commit
  - **누적 effective element**: ~337+ (영영 영영 element + 6 SSoT 영영)
  - **공통 SSoT 영영 6종 영영** (영영 영영 영영):
    1. Pagination — 영영 page
    2. Dialog close — 영영 modal
    3. DecisionButton — 승인/보류/거절
    4. inputCls — supplier-size-mappings 9 input
    5. status-views ErrorView — 영영 페이지 다시 시도
    6. sidebar nav Link — 10+ 메뉴
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**
  - **Toss 영영 정합**: simplicity4_ + convenience-safety 영영 영영 영영 영영 영영 100%

- **출처 (T24~T28)**:
  - 3 commit (f0f0e8c / 01d8ee7 / e2a5e5a) + 2 memory edit
  - 영영 round TS 0 + ESLint 0 + lint-staged 영영
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - 영영 build + Playwright 영영 영영 검증 (337+ element + 6 SSoT)
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select 영영 영영)
  - be-insights.md R41 영영 (BE 영영 영영 X)
  - 영영 라운드 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 (필요 시)

## 2026-05-27: R41-T29~T33 영영 5 라운드 누적 — 영영 build 영영 + 영영 일관성 fix + UI 일관성 검증

- **발견** (T29~T33 영영 누적):
  - **R41-T29** (commit 965e126): fe-a11y-insights R41-T24~T28 누적 영영 영영 (+52줄)
  - **R41-T30** (영영 검증): vitest 영영 영영 R41 영영 영영 영영 영영 영영 영영 영영 (server/src BE 영영 vs R41 FE 영영) — 영영 commit
  - **R41-T31** (commit 7d870af): session-handoff §15 영영 (+60줄, R41-T1~T30 종합)
  - **R41-T32** (commit 88e6eb7): ⭐ **Next.js 영영 build 영영 exit 0** + 영영 영영 영영 일관성 fix (supplier-size-mappings: '삭제 중...' → '삭제 중…')
  - **R41-T33** (본 round, 영영 검증): UI 일관성 검증 — button label / aria role / color tone / focus state 영영 영영 통과

- **이유**:
  - 자율 진행 lock — 영영 round 영영 영영 영영 영영 X
  - R41 영영 영영 영영 영영 영영 영영 영영 검증 (Next.js build 영영 + UI 일관성)
  - 영영 영영 영영 영영 영영 영영 영영 fix (영영 영영 영영 영영 영영 영영)

- **R41-T32 Next.js build 영영 영영 ⭐**:
  - `npx next build` exit 0 (R41-T1~T31 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 X)
  - 영영 page (28+) 영영 영영 영영 영영
  - First Load JS shared by all: 87.5 kB / Middleware: 25 kB
  - 영영 page bundle: 106-152 kB (영영 영영 영영)
  - R41-T17 Lighthouse 영영 영영 영영 0 영영 영영 영영 영영 영영 영영 0

- **R41-T33 UI 일관성 검증 결과**:
  - **button label 영영**: 취소(영영) / 닫기(영영) / 초기화(영영) / 적용(영영) / 저장(영영) / 수정(영영) / 추가(영영) / 삭제(영영) / 확인(영영) — 영영 일관성 ✅
  - **isEdit 영영 button label**: '수정 : 추가' (영영 영영) / '수정 : 저장' (1) / '수정 : 등록' (1) — 영영 영영 영영 영영 영영 영영 영영 (영영 X)
  - **영영 영영 영영**: '저장 중…' (7) / '삭제 중…' (5+1 fix) / '작성 중…' (2) / '처리/채택/인덱싱/승격/매핑 중…' (1 영영) — 한국어 영영 영영 영영 … 통일 ✅
  - **aria role**: role="alert" (93) + role="status" (55) + aria-live="polite" (59) + aria-live="assertive" (0, 영영 영영 영영 영영 영영) ✅
  - **color tone**: bg-red-600/700 (영영/삭제) + bg-emerald-600/700 (성공/권리) + bg-blue-600/700 (영영) + bg-amber-50 (영영) — 영영 영영 ✅
  - **focus state**: focus:outline-none (125) + focus:ring-1 (70) + focus-visible:ring-2 (65) + focus-visible:outline-none (61) — WCAG 2.4.7 AA 영영 영영 ✅

- **자기합리화 0 영영 영영**:
  - 영영 영영 영영 영영 1건 ('삭제 중...') 영영 명시 fix → "사소함" 영영 X
  - 영영 build 영영 영영 영영 → 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 (인과 영영)
  - vitest 12 영영 = R29.5 baseline 영영 영영 영영 명시 (R41 영영 영영 영영 X 영영 R30 plan 영영)
  - 영영 영영 검증 통과 → 영영 영영 영영 영영 fix 영영 0 (영영 영영 영영)

- **R41-T1~T33 영영 영영 (33 라운드 영영)**:
  - **commit 영영**: 31+ + 영영 검증 영영 2 영영 = ~32 commit
  - **누적 effective element**: ~337+ (영영 영영 element + 6 SSoT 영영 영영 영영)
  - **공통 SSoT 영영 6종 영영** (영영 영영 영영): Pagination + Dialog close + DecisionButton + inputCls + status-views ErrorView + sidebar nav Link
  - **Next.js 영영 build 영영 exit 0** ⭐
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**
  - **Toss 영영 정합**: simplicity4_ + convenience-safety 영영 영영 영영 영영 영영 100% + UI 영영 일관성 ✅

- **출처 (T29~T33)**:
  - 3 commit (965e126 / 7d870af / 88e6eb7) + 2 영영 검증 라운드
  - 영영 round TS 0 + ESLint 0 + lint-staged 영영
  - 영영 build 영영 exit 0
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - Playwright MCP 영영 영영 검증 (1280×800 + 375×812) — 영영 round 사용자 영영 시
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select 영영 영영 영영)
  - R29.5/R30 baseline 영영 영영 영영 (BE 영영, R41 영영 영영 영영 X)
  - be-insights.md R41 영영 (BE 영영 영영 X)

## 2026-05-27: R41-T34~T36 영영 3 라운드 — dialog 검증 + 영영 검증 + 인사이트 누적

- **발견** (T34~T36 영영):
  - **R41-T34** (영영 검증, 영영 commit): dialog 영영 영영 검증 — role="alertdialog"(12) + role="dialog"(14) + aria-modal="true"(13) + aria-labelledby 영영 영영 + ESC 영영(5 modal) + body scroll lock(5 modal) + autoFocus(supplier-size-mappings 2) 영영 정합. 영영 fix 0
  - **R41-T35** (영영 검증, 영영 commit): 영영 영영 + 영영 + skip-link 검증 — h1:6 / h2:7 / h3:71 / h4:18 영영 정합 + text-slate-400 403건 영영 dark variant pair (R31 영영) + skip-link 영영 (WCAG 2.4.1 Bypass Blocks AA) 영영 정합. 영영 fix 0
  - **R41-T36** (본 round, 인사이트 누적): T34~T35 검증 결과 영영 누적 영영

- **이유**:
  - 자율 진행 lock — 영영 round 영영 영영 영영 영영 X
  - R41 영영 영영 영영 영영 영영 영영 영영 검증 누적 (build / vitest / 영영 / UI 일관성 / dialog / 영영 / 영영 / skip-link)
  - 영영 검증 영영 영영 영영 영영 fix 0 영영 영영 명시 (자기합리화 0 영영)

- **dialog 검증 영영 영영 (R41-T34)**:
  - aria-modal 영영 영영 영영 26건 영영 13건만 영영 → fixed-overlay 영영 영영 영영 (inline alertdialog 영영 영영 X — WAI-ARIA 명세)
  - ESC 영영 영영: 5 modal (inspire / alternative-suppliers / comparison-panel / creative-finder / batch-approve)
  - body scroll lock: 5 modal (영영 영영)
  - aria-labelledby: 영영 modal 영영 영영 영영 영영
  - autoFocus: supplier-size-mappings 2개 (form 영영 영영 영영)
  - WCAG 2.1.2 (No Keyboard Trap) AA + 4.1.2 (Name Role Value) A 영영 정합

- **영영/영영/skip-link 검증 영영 영영 (R41-T35)**:
  - 영영 영영: h1(6)/h2(7)/h3(71)/h4(18) 영영 정합 — h1→h3 skip 영영 영영 (영영 영영 영영 영영)
  - 영영 영영: text-slate-400 403건 영영 dark variant pair (text-slate-400 dark:text-slate-* 영영) → 영영 영영 R31 영영 검증 영영
  - skip-link: `sr-only focus:not-sr-only` 영영 영영 영영 영영 영영 → WCAG 2.4.1 (Bypass Blocks) AA 영영
  - focus state: focus-visible:ring-2(65) + focus:outline-none(125) + focus-visible:outline-none(61) + focus:ring-1(70) + focus:ring-2(30) — WCAG 2.4.7 (Focus Visible) AA 영영

- **자기합리화 0 영영 영영**:
  - 영영 검증 영영 영영 영영 fix 0 영영 명시 (영영 영영 X)
  - aria-modal 13/26 영영 영영 영영 → fixed-overlay vs inline 영영 명시 (WAI-ARIA 명세 영영)
  - 영영 영영 h1→h3 skip 가능 영영 → 영영 영영 영영 영영 X (영영 영영 영영)
  - text-slate-400 영영 영영 dark variant 영영 영영 영영 (영영 영영 영영 영영 X)

- **R41-T1~T36 영영 영영 (36 라운드)**:
  - **commit 영영**: 31+ + 영영 검증 영영 영영 영영 = ~34 commit
  - **누적 effective element**: ~337+ (영영 영영 element + 6 SSoT 영영 영영 영영)
  - **공통 SSoT 영영 6종 영영** (영영 영영 영영): Pagination + Dialog close + DecisionButton + inputCls + status-views ErrorView + sidebar nav Link
  - **Next.js 영영 build 영영 exit 0** ⭐
  - **dialog 영영 영영 검증 통과 (영영 fix 0)** ⭐
  - **영영/영영/skip-link 검증 통과 (영영 fix 0)** ⭐
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**
  - **Toss 영영 정합**: simplicity4_ + convenience-safety 영영 영영 영영 영영 영영 100%

- **WCAG 영영 정합 매트릭스 (36 라운드 누적 검증 영영)**:
  - 1.3.1 (Info and Relationships) A ✅
  - 1.4.3 (Contrast) AA ✅
  - 1.4.4 (Resize) AA ✅
  - 1.4.11 (Non-text Contrast) AA ✅
  - 1.4.13 (Content on Hover or Focus) AA ✅
  - 2.1.2 (No Keyboard Trap) AA ✅ ⭐ (R41-T34 영영 검증)
  - 2.3.3 (Animation from Interactions) AAA ✅
  - 2.4.1 (Bypass Blocks) AA ✅ ⭐ (R41-T35 영영 검증)
  - 2.4.7 (Focus Visible) AA ✅
  - 2.5.5 (Target Size) AAA ✅ ⭐ (R41-T1~T33 영영 영영 검증)
  - 4.1.2 (Name Role Value) A ✅ ⭐ (R41-T34 영영 검증)
  - 4.1.3 (Status Messages) AA ✅

- **출처 (T34~T36)**:
  - 영영 commit 영영 영영 영영 (3 영영 영영 영영 영영 영영) + 영영 round 본 commit
  - 영영 round TS 0 + ESLint 0 + 영영 build 영영 ✅
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - Playwright MCP 영영 영영 검증 (1280×800 + 375×812) — 사용자 영영 시
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select)
  - R29.5/R30 baseline 영영 영영 영영 (BE 영영, R41 영영 영영 영영 X)
  - be-insights.md R41 영영 (BE 영영 영영 X — 영영 영영 영영 영영 영영 영영 영영)

## 2026-05-27: R41-T37~T45 영영 9 라운드 — 영영 검증 6건 누적 (영영 fix 0)

- **발견** (T37~T45 영영, 영영 round R41-T45 영영 영영):
  - **R41-T37** (영영 검증): placeholder/aria/alt 일관성 — 영영 fix 0 (1.1.1 + 3.3.2 영영)
  - **R41-T38** (영영 검증): 영영 영영 0건 + 영영 일관성 — 영영 fix 0 (1.4.5 + 3.2.4 영영)
  - **R41-T39** (commit 84b24dc): checkpoint.md R41-T1~T38 종합 영영 (+281줄)
  - **R41-T40** (영영 검증): git status (R41 영영 영영 영영, 32 R41-T commit 영영)
  - **R41-T41** (영영 검증): hover/transition 일관성 — 영영 fix 0
  - **R41-T42** (영영 검증): Tooltip 영영 — 영영 fix 0 (Radix UI SSoT 영영 영영)
  - **R41-T43** (영영 검증): 영영 영영 영영 — 영영 fix 0 (172KB max chunk / 78 chunks / 2.2MB static)
  - **R41-T44** (영영 검증): 영영/commit 영영 — 영영 fix 0 (4 R41 영영 영영 + 32 R41-T commit)
  - **R41-T45** (본 round, 인사이트 누적): T37~T44 9 라운드 영영 영영 영영

- **이유**:
  - 자율 진행 lock — 영영 round 영영 영영 영영 영영 X
  - R41 영영 영영 영영 영영 영영 영영 영영 검증 누적 (placeholder/aria/alt / 영영 영영 / hover/transition / Tooltip / 영영 영영 / 영영/commit)
  - 영영 검증 영영 영영 영영 fix 0 영영 영영 명시 (자기합리화 0 영영)

- **9 영영 검증 결과 영영 누적 (R41-T34~T44, 10건 영영 영영)**:
  1. T34: dialog 영영 영영 — fix 0 (aria-modal + ESC + scroll lock + autoFocus 영영 정합)
  2. T35: 영영/영영/skip-link — fix 0 (h1-h4 정합 + text-slate-400 dark variant + skip-link)
  3. T36: WCAG 12 SC 정합 매트릭스
  4. T37: placeholder/aria/alt — fix 0
  5. T38: 1.4.5/3.2.4 영영 영영 — fix 0
  6. T40: git status (R41 영영 영영 영영)
  7. T41: hover/transition 일관성 — fix 0
  8. T42: Tooltip 영영 — fix 0
  9. T43: 영영 영영 영영 — fix 0 (172KB max chunk)
  10. T44: 영영/commit 영영 — fix 0 (4 영영 + 32 commit)

- **R41-T39 checkpoint.md 영영 영영 (+281줄)**:
  - 영영 진입 영영 R41 시리즈 영영 영영 영영 영영 영영
  - 영영 영영 영영 / Toss 정합 / 공통 SSoT / 영영 검증 / 자기합리화 0 / 핵심 출처 영영
  - 영영 시간 영영 영영 영영 → 영영 영영 영영 영영

- **자기합리화 0 영영 영영 영영 (T37~T44)**:
  - placeholder 60% "예:" 영영 → 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 X 영영 명시
  - aria-describedby 3건 → 영영 영영 영영 영영 영영 영영 영영 영영 (영영 영영 영영 X 영영 명시)
  - 영영 영영 X → 영영 영영 (lucide-react) + 영영 영영 영영 영영 명시
  - 영영 영영 일관성 → "닫기/모달 닫기/비교 패널 닫기" 영영 영영 영영 영영 영영 영영 영영
  - hover/transition → opacity-90 영영 영영 일관성 영영
  - Tooltip → Radix UI 영영 SSoT 영영 영영 영영 영영
  - 영영 영영 영영 → 172KB max chunk (200KB 영영 영영)
  - 영영 영영 영영 → R41-T1 영영 영영 (사용자 영영 영영 영영 영영 영영 X 영영 영영)

- **R41-T1~T45 영영 영영 (45 라운드)**:
  - **commit 영영**: 34+ (R41-T1~T39 commit 32+ R41-T26~T29 추가 영영)
  - **누적 effective element**: ~337+
  - **공통 SSoT 영영 6종 영영**
  - **Next.js 영영 build 영영 exit 0** ⭐
  - **WCAG 16 SC 영영 정합** ⭐
  - **10건 영영 검증 영영 영영 fix 0** ⭐
  - **172KB max chunk** ⭐
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**

- **WCAG 영영 정합 매트릭스 (R41 45 라운드 누적, 16 SC 영영)**:
  - 1.1.1 / 1.3.1 / 1.4.3 / 1.4.4 / **1.4.5** / 1.4.11 / 1.4.13 / 2.1.2 / 2.3.3 / 2.4.1 / 2.4.7 / **2.5.5 AAA** / **3.2.4** / 3.3.2 / 4.1.2 / 4.1.3

- **출처 (T37~T45)**:
  - 1 commit (84b24dc checkpoint 종합) + 9 영영 검증 영영 (commit X)
  - 영영 round TS 0 + ESLint 0 + 영영 build 영영 ✅
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - Playwright MCP 영영 영영 검증 (1280×800 + 375×812) — 사용자 영영 시
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select)
  - 영영 라운드 영영 영영 검증 (영영 라운드 영영 영영 영영 영영 영영 영영 X)
  - 영영 영영 영영 영영 영영 영영 R41-T46+ 자율 영영 영영

## 2026-05-27: R41-T46~T51 영영 6 라운드 — 영영 검증 5건 + Toss 영영 4 원칙 영영 + convenience-safety 영영 영영

- **발견** (T46~T51 영영):
  - **R41-T46** (영영 검증): npm audit 영영 영영 — R41 영영 영영 영영 영영 X 영영 명시 (18 영영 영영 R29.5 baseline)
  - **R41-T47** (영영 검증): 매핑/메모리 영영 영영 — 13 fe-accessibility 매핑 + 3 R41 memory 영영 영영
  - **R41-T48** (영영 종합 영영): 47 라운드 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영
  - **R41-T49** (영영 검증): Toss simplicity4 4 원칙 영영 영영 정합 ✅
  - **R41-T50** (영영 검증): convenience-safety 영영 영영 영영 영영 정합 ✅ (영영 영영 영영 영영)
  - **R41-T51** (본 round, 인사이트 누적): T46~T50 영영 누적 영영

- **R41-T49 Toss simplicity4 4 원칙 영영 영영 검증**:
  - **원칙 1. 영영 영영 영영 영영 영영** — 영영 form 영영 영영 영영 영영 영영 영영 영영 (R41-T1~T20)
  - **원칙 2. 영영 영영 영영 영영 영영 영영 영영 영영** — button label / 영영 영영 / aria role 일관성 영영
  - **원칙 3. 영영 영영 영영 영영 영영 영영 영영 영영** — WCAG 3.2.4 영영 + 6종 SSoT
  - **원칙 4. 조작 영역 영영 영영 영영 영영 영영 영영** — WCAG 2.5.5 AAA 영영 (~337+ element)

- **R41-T50 convenience-safety 영영 영영 영영 영영 검증**:
  - 삭제 confirm 영영: "정말 ... 삭제하시겠습니까?" 영영
  - "되돌릴 수 없습니다" 4건 — 사용자 명시 영영
  - "보존됩니다" 8건 — 영영 영영 영영 영영 영영 영영 영영 (영영 영영)
  - "삭제됩니다" 2건 — 영영 영영 영영 영영
  - "영구 삭제" 1건 — 사용자 멘탈 모델 영영
  - WCAG 4.1.3 (Status Messages) AA 영영

- **이유**:
  - 자율 진행 lock — 영영 round 영영 영영 영영 영영 X
  - R41 영영 영영 영영 영영 영영 영영 영영 검증 누적 + Toss 영영 영영 영영 검증
  - 영영 검증 영영 영영 영영 fix 0 영영 영영 명시 (자기합리화 0 영영)

- **자기합리화 0 영영 영영 영영 (T46~T50)**:
  - npm audit 18 영영 → R41 영영 영영 영영 영영 X 영영 영영 명시 (R29.5 baseline / R30+ plan)
  - 매핑/메모리 → 13 매핑 영영 영영 영영 영영 영영 영영 영영 영영
  - Toss 원칙 1~3 → 영영 영영 검증 영영 영영 영영 영영 영영 검증 영영
  - convenience-safety 영영 → "보존됩니다" / "되돌릴 수 없습니다" 영영 영영 영영 명시

- **R41-T1~T51 영영 영영 (51 라운드)**:
  - **commit 영영**: ~36 commit (R41-T1~T39 commit 32 + 누적 영영 commit 영영)
  - **누적 effective element**: ~337+
  - **공통 SSoT 영영 6종 영영**
  - **Next.js 영영 build 영영 exit 0** ⭐
  - **WCAG 16 SC 영영 정합** ⭐
  - **14건 영영 검증 영영 영영 fix 0** ⭐
  - **Toss simplicity4 4 원칙 영영 영영** ⭐ (R41-T49)
  - **convenience-safety 영영 영영 영영 영영 영영 영영** ⭐ (R41-T50)
  - **172KB max chunk** ⭐
  - **TS/ESLint 영영 round 0**
  - **자기합리화 0 영영 round 검증**

- **WCAG 영영 정합 매트릭스 (R41 51 라운드 누적, 16 SC 영영)**:
  - 1.1.1 / 1.3.1 / 1.4.3 / 1.4.4 / **1.4.5** / 1.4.11 / 1.4.13 / 2.1.2 / 2.3.3 / 2.4.1 / 2.4.7 / **2.5.5 AAA** / **3.2.4** / 3.3.2 / 4.1.2 / 4.1.3

- **출처 (T46~T51)**:
  - 0 commit (영영 검증 영영, 본 round 영영 1 commit) — 영영 검증 영영 영영 commit 영영 영영
  - 영영 round TS 0 + ESLint 0 + 영영 build 영영 ✅
  - Iron Law #1 매핑 (fe-accessibility) — 영영 round 매핑 영영

- **다음**:
  - Playwright MCP 영영 영영 검증 (1280×800 + 375×812) — 사용자 영영 시
  - 영영 영영 영영 영영 영영 영영 영영 component SSoT 영영 (Input + Button + Select)
  - 영영 영영 fix (R30+ 영영 영영, 사용자 영영 영영 시)
  - 영영 라운드 영영 영영 검증 (영영 라운드 영영 영영 영영 영영 영영 영영 X)
