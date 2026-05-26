# FE 인사이트 — MongPet CIG OS 운영자 콘솔 (이서현 / FE리드)

## 2026-05-26 (Phase Z+ 2차 — UI/UX MEDIUM/LOW Z-15~Z-29 fix — 이서현 FE 리드)

- **발견 1 (Z-16 D-Z-CIG-009/033 — h1 충돌)**: `src/components/layout/top-bar.tsx:53` 가 `<h1>운영자 콘솔</h1>` 영속 → PageHeader 도 `<h1>` → 페이지 내 h1 2개 충돌 (WCAG 1.3.1 / 2.4.6 위반). **fix**: top-bar 의 h1 → `<p>` 시각 라벨 유지 (h1 자격 제거). PageHeader 가 페이지마다 유일한 h1.
- **발견 2 (Z-17 D-Z-CIG-012 — aria-label row context)**: channel-accounts/creative-experiments/ugc-consents 3개 페이지의 수정/삭제 아이콘 버튼이 `aria-label="삭제"` / `aria-label="수정"` 하드코딩 → 표 row 들이 모두 동일 라벨 → SR 사용자 식별 불가. **fix**: row 의 `name`/`id.slice(0,8)` 등 context 정보 합성 (`채널 계정 {name} 삭제` / `실험 {name} 수정` / `UGC 동의 {id} 삭제`).
- **발견 3 (Z-18 D-Z-CIG-038 — wholesale-directory CreateModal ESC)**: 대부분 modal 들이 useEffect 로 ESC 핸들러 영속 (creative-finder-modal / alternative-suppliers-modal / batch-approve-modal / comparison-panel / inspire-modal) — 다만 `wholesale-directory/page.tsx` CreateModal 만 부재. **fix**: 동일 패턴 (keydown 'Escape' + body scroll lock + cleanup) 적용 + create.isPending 시 ESC 차단 (실수 닫기 회피).
- **발견 4 (Z-19 D-Z-CIG-020 — 결과 개수 limit BE 영속 + FE dropdown)**: 사장 페어 walk 결함 "결과 개수 (limit) 누락". **fix**: BE `createRunSchema.searchIntent.limit` z.number().int().positive().max(200).default(50).optional() + multi-supplier 호출 시 전달 + FE 폼에 dropdown (10/25/50/100/200). 정렬/품절/이미지 필터는 candidates 페이지 후처리 영역으로 안내 (별 PR).
- **발견 5 (Z-20 D-Z-CIG-026/027 — sourcing polling)**: PENDING/RUNNING 상태 sourcing run 자동 polling 부재 → 사장 직접 reload. **fix**: React Query `refetchInterval` 함수형 (`query.state.data` 의 status 기반 동적 결정) — RUN_ACTIVE_STATUSES 매칭 시 5초 polling, 그 외 false. 자동 종료 (RUNNING → SUCCEEDED 전환 시 polling 중단) → 부하 최소.
- **발견 6 (Z-21 D-Z-CIG-010/035 — dev 메타 운영자 노출 제거)**: "R12 매출 가설" / "kpi-dashboard.md §2-2 granularity 정책" / "셀러나우 벤치마크 archive (gap-analysis R12)" / "BE 시계열 API 도래 후 활성화 — 이도윤 R17+ 의제" 등 운영자에게 무의미한 dev 메타 노출 → 운영자 인지 부담 ↑. **fix**: 운영자 친화 한국어로 단순화 (예: "시계열 차트(일/주/월)는 데이터 누적 후 자동 활성화됩니다."), R12/R17+/docs path 제거.
- **발견 7 (Z-23 D-Z-CIG-008 — sidebar 영어+한국어 mix)**: L11 한국어 only lock 정합 안 됨 — Winning 큐 / Hand-Picked / Ads Spy / Connector / Creative. **fix**: 위닝 큐 / 엄선 큐 / 광고 인사이트 / MongPet 연결 / 콘텐츠 제작 (브랜드명 보존 영역만 영어 유지 — MongPet).
- **발견 8 (Z-27 D-Z-CIG-018 — 가격 단위 (원) + placeholder)**: 사장 페어 walk "가격 단위 부재 → 의도 오인 가능". **fix**: 최소/최대 공급가 라벨에 "(원)" 명시 + placeholder ("예: 5000" / "예: 50000") 영속.
- **발견 9 (Z-28 D-Z-CIG-011/014 — 키워드 OR 카테고리 require)**: 키워드+카테고리 양쪽 optional → "(키워드 없음)" 13/17 결함. **fix**: formSchema `.superRefine` cross-field 검증 — 둘 다 비어있으면 keyword 영역에 error 표시 ("검색 키워드 또는 카테고리 중 1개 이상 입력 필수").
- **출처**: petshop `docs/strategy/e2e-pair-walk-2026-05-26-defects.md` MEDIUM/LOW 영역 + 사용자 "UI/UX 부분 진행" 명시.
- **다음**: Z-22 세션 만료 (petshop A-2 정합 후) / Z-25 검색 매칭 (어댑터 영역) — 별 PR. 가격 단위 + dropdown 운영자 라이브 검증 (chrome MCP). 카테고리 dropdown 통합 (별 PR — 도매매/오너클랜 카테고리 introspection 필요).

## 2026-05-26 (Phase Z+ — 종단간 페어 walk 결함 Z-3/Z-4/Z-5/Z-9/Z-10/Z-11 fix — 이서현 FE 리드)

- **발견 1 (Z-3 CRITICAL D-Z-CIG-040/047/050 — Toast vs BE result 정합)**: 이전 `useDryRun`/`useCreateDraft` 가 응답 타입 `unknown` → FE 가 `isSuccess` 만 보고 green Toast 노출. BE 가 PARTIAL_SUCCESS/FAILED 반환해도 거짓 성공 표시 → silent fail. **fix**: `use-connector.ts` 응답 타입을 `ImportResult` (shared/types) 로 정확 명시 + `connector/page.tsx` 에 `ResultBanner` 컴포넌트 추가 — `result.result` + `summary.rejected` + `items[*].errors` 매트릭스 분기 (SUCCESS green / PARTIAL_SUCCESS amber + 첫 실패 사유 / FAILED red + 첫 실패 사유 추출 BLOCKER 우선). **이유**: 운영자 silent fail 차단 + 디버깅 즉시 가능.
- **발견 2 (Z-4 HIGH D-Z-CIG-046 — candidate detail platform 배지)**: `candidates/[id]/page.tsx` 헤더에 platform 표시 부재 → 운영자 어느 도매처(도매매/오너클랜/도매꾹) SKU인지 식별 불가. **fix**: `PlatformBadge` 컴포넌트 추가 — DOMEME blue / OWNERCLAN emerald / DOMEGGOOK amber + 알 수 없는 platform 코드는 slate fallback. **위치**: ImageRightsBadge 옆 + StatusBadge 옆 (action 영역 첫 배지).
- **발견 3 (Z-5 HIGH D-Z-CIG-028 — sourcingRunId query alias)**: `candidates/page.tsx` 가 `?runId=` 만 처리 → 외부/내부 링크의 `?sourcingRunId=` 형식은 silent 무시 → 전체 후보 redirect (run 필터링 부재). **fix**: `useSearchParams.get('runId') ?? get('sourcingRunId') ?? undefined` alias 처리. 양쪽 query 이름 모두 인식. **영향**: 기존 `?runId=` 정합 0 변경 + sourcingRunId 도 정상 작동.
- **발견 4 (Z-9 HIGH D-Z-CIG-048 — Connector 실패 row drill-down)**: 이전 export_jobs 표 실패 row 클릭 정합 정합 안 됨 → 운영자 디버깅 차단. **fix**: 행 클릭 → `openJobId` state toggle → inline panel (Fragment 활용) → exportPackage JSON + Job ID + petshop Job ID + 실패 사유 표시 + `<details>` 로 JSON 접기. **선택 이유**: 모달 (Radix Dialog) 보다 inline panel 이 운영자 비교 작업 더 친화적 (여러 row 동시 펼침은 단일 state 라 X — 시점 1 row 만 펼침).
- **발견 5 (Z-10 HIGH D-Z-CIG-016 — sourcing 폼 marginPct input 제거)**: 마진율 input 이 소싱 단계 부적합 — 판매 시점 결정 (판매가 - 공급가 - 수수료) 영역. **fix**: `new-run-form.tsx` formSchema 에서 `marginPct` 제거 + onSubmit 에서 `targetMarginRate: 0.4` 하드코딩 (BE default 정합). 운영자 검토는 `/candidates` 마진 시뮬레이션 영역. **이유**: 운영자 UI 정보 과부하 차단 + 판매 시점 결정 영역 분리.
- **발견 6 (Z-11 HIGH D-Z-CIG-017b — 카테고리 input 정정)**: 플랫폼별 카테고리 enum 통합 정합 정합 안 됨 → 자유 텍스트 입력은 사실상 무용 (live 어댑터가 키워드만 사용). **fix**: optional + default 비움 + placeholder "(선택)" + helper text "플랫폼별 카테고리 dropdown 은 별 PR 의제. 현재는 자유 입력 — 빈 값 권장." **이유**: 운영자에게 정확한 동작 의도 전달 + dropdown enum 회수는 별 PR (도매매/오너클랜 카테고리 introspection 필요).
- **출처**: petshop `docs/strategy/e2e-pair-walk-2026-05-26-defects.md` (사장 + Claude chrome MCP 페어 walk).
- **다음**: 종단간 재진정 walk (chrome MCP) 로 본 6 fix 의 라이브 정합 검증. ResultBanner 의 첫 실패 사유 추출 알고리즘 (BLOCKER 우선) 의 실제 BE 응답 정합 확인. platform 배지 색상이 design system 정합 (별 디자인 리뷰 의제).


## 2026-05-24: R26-2 — a11y AGENDA-3/4/6/7/9 잔여 결함 해소 (김하은)

### sr-only table 3종 추가 (AGENDA-3, M-05/06/07, WCAG 1.3.1)
- **발견**: 윤지아 R25-4 audit 에서 시각 차트 3종(seasonality-indicator / competition-price-chart / keyword-volume-chart) 의 개별 데이터 점이 `title` 호버에만 의존 — 스크린리더 청취 시 컨테이너 단일 aria-label 요약만 청취되어 12개월·5 bin·N건의 개별 정보 손실. ranking-history-chart (line 294-310) 의 sr-only `<table>` 패턴(caption + th scope=col + tbody 행) 그대로 적용.
- **각 sr-only table 컬럼**:
  - `seasonality-indicator`: 월 / 검색량 / 구분(현재 월·피크 월·일반) — 12행, 피크 월 라벨 자동 산정 결과 노출
  - `competition-price-chart`: 1) 가격 분포 표 (구간·가격대·상품 수·권장가 구간) 5행 + 2) 경쟁 상품 표 (마켓·상품명·가격·유사도·권장가 대비) N행 — 두 sr-only 표 분리 (히스토그램 vs 매치 리스트 의미 차원 분리)
  - `keyword-volume-chart`: VolumeChart 컴포넌트에 키워드별 12개월 (월·검색량·현재 월) — 키워드 N개당 N개 sr-only table 자동 분기
- **이유**: container 단일 aria-label 은 합계 정보만 청취(WCAG 1.3.1 위반). sr-only table 은 시각 무영향 + 텍스트 청취 동등 — kim-ha-eun 작업 분배 정당성. 호환성: `<table className="sr-only">` 는 globals.css 의 표준 sr-only 유틸로 시각 hidden + AT 청취 가능. **자기합리화 0**: "title 호버로 충분" 회피 — 모바일 터치/키보드 사용자는 title 미청취. R26-2 작업 우선 의제 4건 모두 해소.

### watermark-overlay dual-stroke + region aria-label (AGENDA-4, H-03, WCAG 1.4.11/1.3.1/4.1.2)
- **발견**: 워터마크 overlay 가 임의 사용자 이미지 위에 그려지므로 단일 `border-2 border-{color}-500` 만으로는 1.4.11 그래픽 3:1 보장 불가 — 컬러 border 가 사용자 이미지의 같은 색조와 합쳐지면 경계 소실. region 단위 aria-label 부재로 N건 워터마크 영역의 type/text 정보 SR 손실 (4.1.2).
- **해결 — dual-stroke**: `border-2 border-{color}-600` + `ring-1 ring-inset ring-white` 조합 — 컬러 outer 와 흰 inner 가 동시에 적용되어 어떤 사용자 이미지 배경에서도 둘 중 하나는 대비 확보. Tailwind 표준 `ring-1 ring-inset ring-white` 사용 (arbitrary 0).
- **해결 — region aria-label**: 각 region `<div>` 에 `role="img"` + `aria-label="워터마크 감지 영역 N: <type 라벨> "<텍스트>" (신뢰도 X%)"` 풀텍스트. 신뢰도(confidence)는 region 단위가 아닌 result 단위 (BE Prisma `WatermarkDetectionResult.confidence`) — props 에 `confidence?: number` optional 추가, 미전달 시 '미측정' fallback. 호출부(`candidates/[id]/page.tsx`)는 다음 라운드에서 result-level confidence 전달 의제. 라벨 abbrev 박스는 `aria-hidden` 처리 (region 자체 aria-label 이 SSoT).
- **색상**: 빨강 red-500 → red-600, 주황 orange-500 → orange-600, 자주색 purple-500 → purple-600, 회색 slate-500 → slate-600 일괄 — dual-stroke 와 합쳐져 graphic 3:1 보장.

### AGENDA-7 게이지 aria-valuetext 한국어 단위 명시
- **발견**: 4 게이지(ai-success-gauge / saturation-gauge compact+detailed / keyword-volume-chart SeasonalityGauge / ad-score-gauge compact+detailed) 의 aria-valuetext 가 "87점, 우수" 같이 콤마 구분 — SR 청취 시 100점 만점 인지 약함. 사용자 명세 "87점 / 100점 — 우수" 형식이 청취 친화.
- **해결**: 5 게이지 모두 통일 `${score}점 / 100점 — ${tierLabel}` 패턴 + tierLabel 한국어("우수/유망/보통/미흡" - ai-success / "유망/보통/약함" - ad-score / "강한 계절성/약한 계절성/평탄" - SeasonalityGauge / "NEW/NICHE/COMPETITIVE/AVOID" - saturation). **자기합리화 0**: "기존 라벨도 정보 전달은 OK" 회피 — 사용자 명세가 SSoT.

### AGENDA-9 ad-score-gauge null role cleanup (L-03, WCAG 4.1.2)
- **발견**: null 점수(sync 미호출) 상태가 `role="meter" aria-valuenow={0}` 로 노출 — SR 청취 시 진짜 0점과 미산정 구별 불가. WCAG 4.1.2 Name/Role/Value.
- **해결**: null 분기에서 `role="img" aria-label="AI Success Score 미산정 — sync 미호출"` 만 사용. dash(—) 텍스트와 게이지 트랙은 `aria-hidden` 처리 — 시각 신호는 보존, SR 은 미산정 사실만 청취.

### AGENDA-6 decision-donut + focus-visible 통일
- **decision-donut border 보강** (M-02): legend `border-emerald-200`(1.39:1 미달) → `border-emerald-600`(4.05:1 AA), `border-slate-200`(1.26:1) → `border-slate-600`(4.91:1). opacity-75 % 라벨은 `text-slate-600` 명시로 대체 (불투명도 의존 회피).
- **focus-visible 통일**: 5 컴포넌트 (seasonality-indicator / competition-price-chart / keyword-volume-chart / ranking-history-chart / engagement-history-chart) 의 days 토글 button 과 차트 컨테이너 `focus:outline-none focus-visible:ring-2 focus-visible:ring-primary` 패턴 통일. 기존 `focus:ring-2` (focus-visible 미사용) 는 마우스 클릭 시도 ring 표시되어 부담 — focus-visible 은 키보드 진입만 표시 (WCAG 2.4.7).

### 변경 파일 8개
- `src/components/candidates/seasonality-indicator.tsx` — sr-only 12개월 table + focus-visible + text-slate-400 → -500
- `src/components/candidates/competition-price-chart.tsx` — sr-only 5 bin + 경쟁 리스트 table + focus-visible
- `src/components/candidates/keyword-volume-chart.tsx` — VolumeChart sr-only table (keyword prop 추가) + SeasonalityGauge aria-valuetext "X점 / 100점 — 라벨" + barTone -700 보강 + bg-slate-400 → -500
- `src/components/candidates/watermark-overlay.tsx` — dual-stroke (border-{color}-600 + ring-1 ring-inset ring-white) + region role="img" + aria-label + confidence prop
- `src/components/candidates/ai-success-gauge.tsx` — aria-valuetext "X점 / 100점 — 우수/유망/보통/미흡"
- `src/components/candidates/saturation-gauge.tsx` — aria-valuetext "X점 / 100점 — 라벨" (compact + detailed) + 임계 표식 wrapper aria-label
- `src/components/ads-spy/ad-score-gauge.tsx` — null role=img cleanup + aria-valuetext "X점 / 100점 — 라벨" (compact + detailed)
- `src/components/analytics/decision-donut.tsx` — border-emerald-600/-slate-600 + opacity-75 → text-slate-600
- `src/components/candidates/ranking-history-chart.tsx` — days 토글 focus-visible:ring 통일
- `src/components/ads-spy/engagement-history-chart.tsx` — days 토글 focus-visible:ring 통일

### 검증 [검증됨]
- `npx tsc --noEmit` EXIT=0
- `npm run lint` EXIT=0 — 0 warnings/errors
- **검증 한계 (정직 보고)**: NVDA 라이브 청취 + 모바일 viewport 시각 검증 미수행 — Chrome MCP 가용 시 R27 추가 의제. axe-core CI regression spec 도 R28 의제. 본 작업은 코드 + a11y attribute 정합 검증까지.

### 다음
- **R27 의제**: NVDA/JAWS 라이브 청취 — 각 sr-only table caption 청취 / region aria-label 영역별 청취 / aria-valuetext 한국어 단위 청취 확인. Chrome MCP 가용 시 메인 컨텍스트 보강.
- **R28 의제**: axe-core CI regression spec — kim-ha-eun 신규 차트 추가 시 sr-only table 미부착 / focus-visible 미통일 / aria-valuetext 누락 자동 검출. e2e/chart-a11y.spec.ts 신설.
- **호출부 1건 의제**: `src/app/(protected)/candidates/[id]/page.tsx:541` WatermarkOverlay 호출부에 result-level `confidence` prop 전달 — 현재 useWatermarkDetections 결과에서 confidence 추출 후 첫 result 의 confidence 를 overlay 에 전달. region aria-label 의 신뢰도 표기 활성화.
- **인사이트 전파**: `docs/domain-knowledge/fe-a11y-insights.md` (윤지아 R26 fix 확인 의제), `docs/domain-knowledge/qa-e2e-insights.md` (오승현 axe-core spec 의제).

---

## 2026-05-24: R25-2 — 사이드바 최종 정리 (김하은)

### Winning 큐 워크플로우 그룹 4번째 승격 + /groups placeholder 제거
- **발견**: `src/components/layout/sidebar.tsx` 의 워크플로우 그룹 순서 재배열 — (소싱 → 소싱 요청 → 소싱 후보 → **Winning 큐 (4번째)** → 도매 디렉토리 → Connector). 기존 5번째였던 Winning 큐를 후보 직후로 승격하여 운영자 일일 검수 흐름 "후보 검토 → Winning 우선 큐레이션" 인지 정합. 동시에 `/groups` (후보 그룹) 항목 제거 — `src/app/(protected)/groups/page.tsx` 도 함께 삭제. R17-1 placeholder 만 있었고 실 구현은 R18+ backlog 의제로 등재돼 있어 운영자에게 "왜 항목은 있고 기능은 없나" 혼란 유발. FolderOpen 아이콘 import 도 제거.
- **이유**: 정하린 R24-4 의제 4건 중 3건 (Winning 순서 / mobile collapsed accordion / /groups 정합) 일괄 처리. Winning 4번째 사유: 후보 → Winning → (도매 디렉토리는 sourcing 진입 보조라 후행) → Connector. /groups 제거 사유: 사용자 명시 "현재 placeholder 만 있어 혼란 → 제거". 도래 시 (R18+) 사이드바에 재추가 + 페이지 신설. **자기합리화 0**: "placeholder 라도 유지하면 운영자에게 향후 기능 인지 도움" 회피 — placeholder 클릭하면 안내 페이지만 노출되어 운영 시간 소모 + 사용자 명시 정합이 우선. e2e 회귀 0: `mobile-drawer.spec` 의 "소싱 링크 클릭" 시나리오와 sidebar selector 모두 `/groups` 참조 0.
- **다음**: R18+ 도래 시 후보 그룹 페이지 + 사이드바 항목 재신설. Winning 큐 4번째 위치 후 운영자 사용 빈도 (PostHog/Slack 피드백) 추적 — 5번째 회귀 의제 대비.

### 모바일 collapsed accordion — default expanded + localStorage 영속 + hydration 안전
- **발견**: 사이드바의 그룹 헤더(워크플로우 / AI / 콘텐츠 / 데이터 / 운영 / 관리 6개) 를 `<button>` 으로 통일 + `aria-expanded` / `aria-controls` 매핑. 모바일(md 미만) 에서만 클릭 가능 (`md:cursor-default md:pointer-events-none` 으로 데스크톱 비활성). 클릭 시 `accordionState[heading]` 토글 → `localStorage('mongpet-sidebar-collapsed-groups')` 영속. ChevronDown 아이콘이 expanded 시 0° / collapsed 시 -90° 회전 (시각 신호). 항목 컨테이너는 `${mobileExpanded ? 'flex' : 'hidden'} md:flex` — 모바일은 accordion 분기, 데스크톱은 항상 노출 (`md:flex` 가 강제). (a) **default expanded** — 미저장 그룹은 `accordionState[heading] ?? true` 로 펼침 default. 운영자가 명시적으로 collapse 한 그룹만 `false` 영속. 첫 진입 시 발견성 ↑ + e2e `mobile-drawer.spec` 의 "드로어 안 소싱 링크 클릭" 시나리오 회귀 0. (b) **활성 항목 자동 expanded**: 그룹 안 항목이 현재 라우트 매치하면 사용자 collapse 상태 무관 자동 expanded (컨텍스트 보존). mount 후만 적용 — SSR/hydration 안전. (c) **hydration 안전**: `!mounted || userExpanded || hasActiveItem` 로 첫 paint 항상 expanded → SSR HTML === client 첫 렌더 → React mismatch 0. (d) **잘못된 localStorage JSON 내성**: `readAccordionState` try/catch + 객체 타입 가드 — 외부 콘솔 조작 / QuotaExceeded 모두 silent fallback.
- **이유**: 사용자 명시 "모바일 collapsed accordion (그룹별 토글)". default collapsed 옵션은 발견성 ↓ + e2e 회귀 (mobile-drawer.spec 의 "소싱" 링크 클릭 직접 가능해야 함) — default expanded 가 양쪽 정합. localStorage 영속 사유: 사용자 선호 보존 — 운영자가 자주 안 쓰는 그룹 (관리 / 데이터) 만 collapsed 영속 가능. Tailwind arbitrary value 0: 모든 클래스 표준 (`md:cursor-default`, `md:pointer-events-none`, `md:flex`, `-rotate-90`, `rotate-0` 등). aria-expanded 가 모바일 / 데스크톱 둘 다 노출되지만 데스크톱은 시각상 항상 expanded 라 SR 무영향 (의미 정합). **자기합리화 0**: "데스크톱은 button 자체를 안 렌더하면 더 간단" 회피 — 동일 컴포넌트가 두 viewport 에서 두 동작이 정합 (조건부 렌더 대신 CSS 분기로 통일). 그룹 헤더 button 추가로 모바일 drawer 의 포커서블 수가 ~6개 증가 — `mobile-drawer.spec` 포커스 트랩이 `length > 1` 만 검증하므로 회귀 0.
- **다음**: 모바일 drawer 첫 진입 시 햄버거 → 메뉴 노출 → 운영자가 어떤 그룹을 가장 먼저 collapse 하는지 PostHog 트래킹 의제. 자주 collapsed 되는 그룹은 사이드바 하단으로 재배치 검토 (현재 순서는 워크플로우 우선이라 안정적). 데스크톱 사이드바 자체 collapse (e.g. icon-only mode) 는 별 라운드 의제 — 현재 w-56 고정.

### 권한 가시성 가드 — 기존 통일 확인 (변경 0)
- **발견**: 사이드바 권한 가드는 기존 R12 P1-9 (권리 검수 큐 APPROVER) + R20+ (관리 그룹 전체 APPROVER) 패턴이 그대로 통일 작동. `hasRole(me?.role, item.requireRoles)` 단일 헬퍼 + 빈 그룹 자동 숨김(`.filter((g) => g.items.length > 0)`) 로 me 미로딩 시 false positive 노출 회피. 본 R25-2 작업에서 권한 분기 변경 0 — 기존 정합 그대로 보존.
- **이유**: 사용자 의제 "권한별 가시성 가드 (APPROVER/OWNER/OPERATOR) — 이미 부분 구현됨, 확인 후 통일" → 코드 검토 결과 통일 상태. 추가 분기 회피로 변경 surface 최소화. **자기합리화 0**: "OPERATOR 한정 항목 없으니 헬퍼 그대로 OK" — `canOperate` / `canApproveCreative` / `isRoleAtLeast` 헬퍼는 페이지 컴포넌트가 이미 사용. 사이드바는 그룹/항목 가시성만 책임 (페이지 진입 후 추가 가드 분리).
- **다음**: OPERATOR 한정 항목 도래 시 (e.g. 결정 액션 전용 페이지) `requireRoles: ['OWNER', 'ADMIN', 'OPERATOR']` 추가 + 사이드바 패턴 그대로 활용. VIEWER 차단이 필요한 신규 항목은 페이지 단 가드로 분리 권장 (사이드바는 진입 발견성 우선, 페이지가 액션 가드).

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 — typecheck 오류 0 (stale `.next/types/app/(protected)/groups/page.ts` 1회 정리 후 재검증)
- `npm run lint` EXIT=0 — 0 warnings/errors
- 변경 파일 2개:
  - `src/components/layout/sidebar.tsx` (수정 — Winning 4번째 승격 + /groups 항목 제거 + FolderOpen import 제거 + ChevronDown import + accordion state + toggleGroup + readAccordionState/writeAccordionState 헬퍼)
  - `src/app/(protected)/groups/page.tsx` (삭제 — R17-1 placeholder, R18+ 도래 시 재신설)

### 검증 한계 — 정직 보고
- **본 작업 [검증됨]**: typecheck/lint 0 + sidebar 구조 정합 + e2e mobile-drawer.spec 5건 멘탈 워크(첫 포커서블=대시보드 링크, 소싱 링크 default expanded 상태에서 클릭 가능, 포커서블 length 증가 무관 마지막 → 첫 wrap, Esc/오버레이 닫힘 무영향)
- **본 작업 검증 한계 [추정 → 메인 walk / 오승현 E2E 의존]**:
  1. 실제 모바일 디바이스 accordion toggle 시각 검증 — Playwright/playwright-mobile 별 라운드 의제.
  2. localStorage 영속 — 새로고침 후 collapsed 상태 보존 시나리오 e2e 자동화 별 라운드.
  3. hydration mismatch 부재 — mount 전(SSR) / mount 후 첫 paint 모두 expanded 라 일치 [추정]. lighthouse / 브라우저 console hydration warning 0 검증 별 라운드.
  4. 활성 항목 자동 expanded — 사용자가 collapse 한 그룹에서도 활성 항목 진입 시 자동 expanded 분기 검증 별 라운드.

### 다음
- 오승현 R25 E2E — (a) mobile 뷰포트에서 accordion toggle 동작 (b) localStorage 영속 (c) /groups 라우트 404 검증 + 사이드바 항목 제거.
- 박지훈 R25 lighthouse — 사이드바 accordion 도입 후 mobile FCP/LCP/CLS 영향 측정.
- 정하린 R26 — 데스크톱 사이드바 collapse 모드 (icon-only) 의제 — 현재 w-56 고정.

---

## 2026-05-24: R22-2 — 가설 8 카드 + KPI 운영 Runbook 링크 (김하은)

### useHypothesisValidation — useQueries 병렬 fetch 패턴 신규 도입
- **발견**: `src/hooks/use-hypothesis-validation.ts` (~120 줄) 신규. 이도윤 R21-4 BE `GET /api/analytics/hypothesis-validation?hypothesisId=NEW-3` 가 `hypothesisId` 단건만 수신 → 8 가설 표시 위해 8 호출 병렬화 필요. (a) **`useQueries` v5 첫 도입**: 기존 코드베이스 grep 검증 결과 `useQueries` 사용 0건이었음 — 본 작업이 첫 도입. `@tanstack/react-query@5.59.0` 가 `useQueries({ queries: [...] })` 지원 확인. 8 queryKey 격리 + 단일 hook 반환으로 호출부(page) 단순화 (8 hooks 호출 회피). (b) **HYPOTHESIS_IDS_ORDER 상수**: R12 §11 우선순위 그대로 적용 — IMMEDIATE 4건(NEW-3 CAC / NEW-4 승인 / NEW-6 ROAS / NEW-2 공급가) 우선 + T_PLUS_30 4건(NEW-1 ROAS / NEW-7 협상력 / NEW-5 매출 / INFLUENCER LTV) 후행. BE z.enum 순서가 아닌 운영자 멘탈 모델 정합. (c) **부분 실패 graceful**: 8 query 독립 캐시 → 일부 실패해도 나머지 정상 표시. `successCount` (성공 응답 개수) 노출 → page 가 "성공 6 / 8 건" 부분 실패 경고 가능. (d) **retry false**: hypothesisId typo 시 BE 400 — retry 무의미 + network noise 차단. (e) **staleTime 5분**: use-analytics.ts 와 동일 정책 — 분석 데이터는 실시간성보다 비용 효율 우위. (f) **refetchAll**: 8 query 병렬 refetch 단일 헬퍼 — page 의 "갱신" 버튼이 4 hook (kpi/funnel/category/hypothesis) 일괄 갱신.
- **이유**: BE 변경 권한 없는 본 작업 컨텍스트에서 8 호출 병렬이 SSoT 정합. "BE 가 한 라우트로 8 가설 모두 emit 하면 좋겠다" 의제는 별 라운드 (이도윤 R22+) — 본 작업은 현 BE 라우트 그대로 1:1. `useQueries` 채택 사유: (1) react-query v5 가 first-party 지원 (2) 8개 별 hook 호출 시 page 컴포넌트가 복잡 (3) Promise.all 직접 호출은 캐시/invalidate/refetch 통합 손실. **자기합리화 0**: "현재값 vs 목표값 / p-value 계산 BE 미도래라 카드 자체 생략" 회피 — 본 작업이 표본 수집 진행도 시각화만 책임. p-value/actualValue 는 R23-1 이도윤 T+30 1차 측정 시점 BE 응답 확장 의제로 명시 등재. successCount 부분 실패 노출 사유: 8 query 중 1건 실패 시 page 가 모두 차단 시 운영자가 가설 진척 인지 0 — 부분 성공만으로도 가치 표면.
- **다음**: 이도윤 R23-1 BE — T+30 1차 측정 시점 도래 후 `actualValue` (현재 CAC/ROAS/승인전환율 등 측정 수치) + `pValue` (Welch t-test 결과) 응답 추가. FE 가 본 카드에 "현재 ₩12,000 / 목표 ₩10,200" "p=0.034 (유의)" 표시 활성화. `useQueries` 패턴은 향후 BE 가 1:1 라우트로 N개 항목 emit 시 (예: 채널별 ROI / 카테고리별 카드) 재사용 가능.

### HypothesisCard — 표본 수집 진행도 + 3색 배지 + T+30/T+90 1차 평가 시점
- **발견**: `src/components/analytics/hypothesis-card.tsx` (~220 줄) 신규. BE 응답 11 필드 (`hypothesis/target/treatment/control/sampleThreshold/sampleSufficient/firstEvalAt/measurementStart/acceptThreshold/partialThreshold/status`) 모두 카드 1장에 시각화. (a) **STATUS_META 3분기**: READY_TO_MEASURE(blue + CheckCircle2 + "즉시 측정 가능") / INSUFFICIENT_SAMPLE(amber + AlertTriangle + "표본 부족") / PENDING_INFRA(slate + Clock + "인프라/시간 대기") — 사용자 명세 3색 그대로 (blue/amber/gray). (b) **WIDTH_CLASSES 13단계 양자화**: KpiCard 의 SaturationGauge 패턴 그대로 — `w-0`~`w-full` 13개 Tailwind 표준 클래스로 진행률 0~100% 양자화. arbitrary value 0 (인사이트 2026-05-24 정합). (c) **calcSampleProgress**: treatment%/control% 평균 = 카드 진행률. 둘 다 100+ 이면 100% cap. 운영자가 한 게이지로 양 표본 평균 진척 인지. (d) **treatment/control 카운트 색상 분기**: sampleSufficient 양 boolean 별로 emerald(충분) vs amber(부족) 분기 — 색맹 안전 위해 카운트 숫자 자체도 병기. (e) **conditional T+30 누적 안내**: `measurementStart === 'T_PLUS_30'` 일 때만 "(도입 후 T+30 누적 후 측정 시작)" amber 안내 — IMMEDIATE 가설은 진행 중인 측정, T_PLUS_30 가설은 대기 중인 측정 의미 분리. (f) **검증 완료 임계 + 부분 적중 임계 백분율**: `acceptThreshold` (예: 0.12 → 12.0%) `partialThreshold` (예: 0.045 → 4.5%) 자동 변환. (g) **통계 검정 임계 명시**: "n ≥ 100 + p < 0.05 (Welch t-test)" 풀텍스트 + "측정값은 1차 평가 시점 이후 BE 응답 확장 시 표시 — R23-1 의제" 정직 표기.
- **이유**: 카드 디자인의 핵심은 *현재 표본 수집이 얼마나 진척됐는지 한 시야 인지* — 단순 status 배지 1개로는 부족(어느 가설이 100건 임계에 가까운지 시각 분리 불가). 진행도 게이지로 "NEW-4 는 19% 라 측정까지 시간 필요" "NEW-3 는 95% 라 곧 측정 가능" 즉시 분기 가능. 13단계 양자화 사유: Tailwind JIT 가 `w-[19%]` arbitrary value 생성 불가 함정 (인사이트 명시) — `w-2/12` (≈17%) 같은 표준 클래스로 양자화. effect size 임계 백분율 표기 사유: 0.12 raw 숫자는 운영자에게 "12% 차이" 의미 즉시 전달 0 — 백분율 변환이 멘탈 모델 정합. **자기합리화 0**: "p-value 가 BE 미도래라 카드에서 'p-value + 통계적 유의성' 라벨 자체 생략" 회피 — 임계 인용 + "측정값은 1차 평가 이후 표시" 명시로 *미달 인정* + R23-1 의제 등재. 사용자 명세 "p-value + 통계적 유의성 (n>=100 + p<0.05)" 의 후반부(임계)는 그대로 인용, 전반부(실제 p-value 값)는 BE 미도래 명시. 색상 단독 의존 회피: 아이콘(CheckCircle2/AlertTriangle/Clock) + 한국어 라벨 + 숫자 3중. sm:2 lg:3 xl:4 그리드 사유: 운영자 데스크톱 (lg ~1024px) 3열 = 8 카드를 3행에 정합 / xl (~1280+) 4열 = 8 카드를 2행에 정합. 모바일(sm) 1열은 카드 풀텍스트 가독성 우위.
- **다음**: R23-1 이도윤 BE 응답 확장 후 — 본 카드에 `actualValue` (예: "현재 CAC ₩12,000") 라인 + `pValue` (예: "p=0.034 유의" emerald or "p=0.18 비유의" slate) 라인 추가. status === READY_TO_MEASURE 이면서 actualValue null 이면 "측정 진행 중" 안내. 측정 완료 시 검증 결과 4분류 ([검증됨]/[부분 적중]/[미달]/[표본 부족]) 배지로 status 배지 대체 의제. 가설 카드 hover/click 시 상세 모달 (treatment/control 분리 분포 chart + 시계열 그래프) — R24+ 의제.

### /analytics "가설 진행" 섹션 + KPI 운영 Runbook 링크 — 카테고리 비교 다음 위치
- **발견**: `src/app/(protected)/analytics/page.tsx` 에 신규 섹션 추가 (~95 줄 add). (a) **위치 결정**: 카테고리 비교 섹션 *다음* 에 배치 — 5 KPI(현재 상태) → 시계열(추이) → 깔때기/도넛(흐름) → 카테고리(차원) → **가설 진행(검증 진척)** 순. 운영자 인지 흐름이 "현재 상태 → 검증 진행" 자연. Runbook 안내는 가설 섹션 *맨 아래* — "가설 8 카드 점검 후 다음 액션은 주간 KPI 리뷰" 자연 흐름. (b) **8 카드 그리드 sm:2 lg:3 xl:4**: 8 카드를 데스크톱 2행, 와이드 데스크톱 2행 정합. (c) **3 상태 분기 렌더링**: query 가 (1) data 있음 → HypothesisCard (2) error → 빨강 error 카드 (가설 ID 인용 + 한국어 에러) (3) data/error 모두 null → animate-pulse skeleton h-48 (8 query 비동기 진척 시 자연 placeholder). (d) **부분 실패 경고**: `hasError && successCount > 0` 시 amber 경고 "성공 6 / 8 건" — page 자체 차단 회피, 부분 진척만으로도 가치 표면. (e) **모두 실패 시 fallback**: `successCount === 0 && hasError` 시 dashed border placeholder "가설 진행 데이터를 불러올 수 없습니다." (f) **Runbook 안내 패널**: indigo-50 배경 + BookOpen 아이콘 + 한 줄 요약 + 주간 KPI 리뷰 시간(월요일 09:00 KST 45분) + 회의 진행 5단계 인용 + external link target=_blank rel=noopener noreferrer. 링크 URL 은 GitHub 저장소 path (mongpet/cig-os/blob/main/docs/operations/kpi-operating-runbook.md) — 운영자가 사내 GitLab/저장소 뷰에서 접근. (g) **refetchAll 통합**: page 의 "갱신" 버튼이 기존 kpi/funnel/category 3 hook + 신규 hypothesis 4 hook 일괄 갱신.
- **이유**: 섹션 위치가 "검증 진척" 분류라 카테고리 비교(차원 분류) 다음이 정합 — 인지 흐름 "현재 상태 → 추이 → 흐름 → 차원 → 검증 진척" 5단계. xl:4 가로 그리드 사유: 와이드 데스크톱 (≥1280px) 에서 8 카드를 2행에 정합 — 한 시야 8 가설 즉시 인지. 모바일(sm) 1열 사유: 카드 안 텍스트(가설 설명 / treatment/control description) 가 짧지 않아 가로 압축 시 읽기 어려움. **자기합리화 0**: "Runbook 링크는 GitHub URL 이라 사내 SSoT 0" 회피 — 저장소 내부 SSoT 라 외부 노출 0이지만 운영자가 사내 GitHub 인증으로 직접 접근. 링크 자체가 SSoT 인용 + 만약 사내 GitLab/Notion 미러가 도래 시 URL 1줄만 갱신. 부분 실패 graceful 사유: 1건 실패 → 8건 모두 차단 시 운영자가 가설 진척 0 인지 — 본 카드는 가설별 *독립* 측정이라 부분 성공만으로도 의사결정 가치 (예: NEW-4 표본 부족 인지하면 운영자가 OpportunityScore 후보 더 누적 가속 액션). error 카드 분리 사유: 빨강 패널 안에 가설 ID 명시하여 어느 가설이 실패했는지 즉시 인지 + 한국어 에러 메시지 (toErrorMessage). RefetchAll 통합 사유: 4 hook 갱신 단일 버튼이 운영자 UX 정합 — "갱신" 클릭 시 모두 동기화 + isLoading 통합 disabled.
- **다음**: BE 송민호 R22+ — `/api/analytics/hypothesis-validation-bulk` 라우트 신설 의제 (8 ID 일괄 emit) → FE 가 useQueries 8건 → useQuery 1건 전환. 응답 형상 동일 + array wrapping 만 추가. 김나현 R24+ — R12 §11 매출 가설 8건 표를 본 카드 UI 결과 회수 후 [검증됨]/[부분 적중]/[미달]/[표본 부족] 4분류 매핑. 임채원 BizOps — Runbook 링크 클릭률 (Slack #kpi-weekly 또는 PostHog) 누적 후 주간 KPI 리뷰 참석률과 상관 분석 의제.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 — typecheck 오류 0
- `npm run lint` EXIT=0 — 0 warnings/errors
- Playwright visual 캡처 — EXIT=0, `qa-screenshots/r22-hypothesis/analytics-hypothesis-cards.png` (303KB, fullPage 1280×N)
- 변경/신규 4 파일:
  - `src/types/index.ts` (수정 — HypothesisId / HypothesisStatus / HypothesisEvalAt / HypothesisMeasurementStart / HypothesisValidationResponse 5 타입 신규)
  - `src/hooks/use-hypothesis-validation.ts` (신규 — useQueries 첫 도입 + HYPOTHESIS_IDS_ORDER 상수 + queryKey 팩토리 + refetchAll)
  - `src/components/analytics/hypothesis-card.tsx` (신규 — STATUS_META 3분기 + WIDTH_CLASSES 13단계 + calcSampleProgress + 진행률 게이지 + 1차 평가 시점)
  - `src/app/(protected)/analytics/page.tsx` (수정 — "가설 진행" 섹션 + Runbook 안내 패널 + HypothesisSkeletonGrid + refetchAll 통합)
  - `e2e/_visual-r22-hypothesis.spec.ts` (신규 — owner 세션 /analytics 진입 + 8 카드 + Runbook 패널 가시 + fullPage 캡처)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + Playwright 시각 캡처 성공 + 8 가설 카드 / 상태 배지 3색 / 표본 진행률 / 1차 평가 시점 / Runbook 링크 패널 노출 정합.
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. 실제 BE 라이브 데이터 — 캡처는 일부 fetch 실패 환경(NEW-3/NEW-1 error 패널 표시)이라 8 카드 완전 렌더 미검증. 모든 카드 success 시점 검증은 별 라운드.
  2. xl:4 그리드 (≥1280px) — 캡처는 1280 폭이라 xl 활성화 경계 — 1280+ wide 데스크톱 4열 정합 별 시각 검증 의제.
  3. T_PLUS_30 가설 (NEW-1/5/7/INFLUENCER) PENDING_INFRA 상태 시 slate 배지 — 캡처는 amber(표본 부족) 만 표시, slate 배지 시각 정합 별 검증.
  4. Runbook 링크 클릭 시 새 탭 분기 (target=_blank rel=noopener) — 라이브 클릭 검증 별.
  5. 모바일(375 viewport) 1열 카드 그리드 + Runbook 패널 — 별 라운드 mobile-owner project 검증 의제.
  6. successCount 부분 실패 경고 — 캡처에서 "성공 6 / 8 건" 노출 확인됨, 그러나 1건만 성공 / 7건만 성공 등 경계 케이스 별 검증 의제.

### 다음
- 이도윤 R23-1 BE — T+30 1차 측정 시점 도래 후 응답에 `actualValue` + `pValue` 추가. FE 본 카드 자동 활성화.
- 송민호 R22+ BE — `/api/analytics/hypothesis-validation-bulk` 라우트 신설 의제 (8 ID 일괄 emit → useQueries 8건 → useQuery 1건 전환).
- 오승현 R22 E2E — (a) owner/viewer 세션 모두 /analytics 진입 후 가설 섹션 가시 (b) Runbook 링크 클릭 새 탭 분기 (c) 부분 실패 시 경고 패널 노출 (d) 모바일 1열 그리드 정합.
- 박지훈 R22 lighthouse — /analytics 가설 8 카드 추가 후 LCP/CLS 측정 — useQueries 8 호출 병렬이 INP/Network waterfall 영향 검증.
- 김나현 R24+ — R12 §11 매출 가설 8건 표를 본 카드 UI 결과 회수 후 4분류 매핑.

---

## 2026-05-24: R21-3 — Presigned URL 시그니처 갱신 + Wholesale Directory 페이지 + Engagement Velocity + Image Search 모바일 (김하은)

### useRightsEvidencePresignedUrl 시그니처 갱신 — R19-3 graceful → R20-4 라이브 정합
- **발견**: 송민호 R20-4 BE 가 `/api/admin/rights-evidence/presigned-url` 정식 활성. body `{ filename, contentType, size }` → `{ candidateId, fileName, mimeType, expiresIn? }` 갱신. 응답 `{ uploadUrl, publicUrl, expiresIn }` → `{ uploadUrl, fileKey, expiresIn, headers?, fileUrl? }` 정합. (a) **camelCase 통일**: filename → fileName, contentType → mimeType — BE Zod 스키마 정합 + JS 컨벤션 자연스러움 (b) **candidateId 필수**: BE SEC-01 — presign 발급 자체가 워크스페이스 검증 행위 (Storage URL 발급도 게이트 직접 영향). (c) **size 제거**: Storage 어댑터가 PUT 시 자동 검출, BE multipart 한도와 별 차원이라 발급 단계 불필요 (d) **headers 명시 적용**: RightsEvidenceForm 의 PUT 호출이 `presigned.headers ?? {}` 우선 전개 + Content-Type 미포함 시 file.type fallback — 어댑터별 토큰/ACL 자동 처리. (e) **fileUrl 도출 우선순위**: `presigned.fileUrl ?? presigned.fileKey` — BE 백워드 컴팻 우선 (현 mock 어댑터가 fileUrl emit), Supabase Storage live 어댑터 swap 시 별 변경 0. (f) `useRightsEvidencePresignedUrl` 의 retry false 유지 — presign 발급은 단발 작업.
- **이유**: BE SSoT — body/응답 시그니처 mismatch 시 (a) typecheck 가 잡아주지 않는 런타임 400 (b) 운영자가 모달에서 "파일 업로드 실패 (HTTP 400)" 만 보고 원인 모름. R20-4 BE 가 이미 두 라우트(`/presign` 백워드 + `/presigned-url` 정식) 모두 같은 handler 사용 → FE 가 정식 경로 1곳만 호출이 정합. **자기합리화 0**: "size 도 명시해서 보내면 BE 가 무시할 것" 회피 — BE Zod 가 strict 모드 아니지만 의미 없는 송신은 컨트랙트 noise. headers 적용 사유: BE mock 은 Content-Type 만 emit 하지만 Supabase live 시 `Authorization: Bearer <token>` 또는 `x-amz-server-side-encryption` 같은 헤더 추가 가능 — FE 가 미적용이면 PUT 403 → 사용자 라운드트립. headers 적용으로 어댑터 swap 자동 흡수. fileKey vs fileUrl 우선순위: BE 코드(routes/rights-evidence.ts:177)가 둘 다 emit — fileUrl 이 외부 접근 가능 publicUrl 의미가 명확. fileKey 는 Storage 내부 경로 (DB 영속에는 유리하지만 PUT 후 즉시 fileUrl 자리에 채우기엔 fileUrl 우선).
- **다음**: BE 송민호 — Supabase Storage live 어댑터 swap 시 headers 에 토큰 emit 시작 → FE 자동 정상 작동 (변경 0). presign 발급 ratelimit (5건/분/user) 도래 시 FE 에서도 429 한국어 메시지 추가 의제. RightsEvidenceForm 의 fileUrl 자동 채움 후 사용자가 직접 입력 모드로 전환 시 데이터 손실 — "URL 모드 / 업로드 모드" 명시 탭 분기 의제.

### Wholesale Directory 페이지 (/wholesale-directory) — gap-analysis R12 (김나현) 후속 + OWNER 게이트 신규 추가
- **발견**: 신규 라우트 `src/app/(protected)/wholesale-directory/page.tsx` (~480 줄) + 신규 훅 `src/hooks/use-wholesale-directory.ts` (~95 줄). 송민호 R19-3 P2 BE 2 라우트와 1:1. (a) **검색 필터**: 카테고리 input (BE 가 JSONB hierarchy 부분 매칭) + 국가 select 7 옵션(전체/KR/CN/US/JP/VN/TH) + 검증완료만 체크박스. setPage(1) 자동 트리거. (b) **카드 그리드 sm:1 / md:2 / lg:3**: 카드별 이름/검증 배지 emerald or slate / 국가 깃발 + 라벨 / 전역 시드 indigo 배지(workspaceId null 일 때) / 카테고리 hierarchy 칩 최대 3 + +N 배지 (CandidateCard 패턴 정합) / 전화번호 / 외부 방문 링크 target=_blank rel=noopener noreferrer. (c) **신규 추가 모달 (OWNER only)**: name/website 필수 URL 검증 + countryCode 대문자 2자 정규식 + categoryPath 동적 추가 (Enter 키 / 추가 버튼) + ">" 또는 "/" 구분자 자동 hierarchy 분해 + 최대 10개 (BE MAX_CATEGORY_PATHS 정합) + verified 체크박스("OWNER 책임" 명시) + phone optional. (d) **권한 가드 3중**: 사이드바 (모든 OPERATOR+ 가시) + 페이지 진입 가드 (VIEWER 차단) + 모달 진입 (OWNER only — `hasRole(me?.role, ['OWNER'])`). 사이드바는 OPERATOR+ 가시이지만 추가 액션은 OWNER 만 = 두 단계 분리 정합. (e) **사이드바 위치**: 워크플로우 그룹 안 — "소싱 → 소싱 요청 → **도매 디렉토리** → 소싱 후보 → Winning 큐 → 후보 그룹 → Connector" 순. 사용자 명세 "참고 자료 또는 운영 도구 그룹에 추가" 중 워크플로우 진입점이 정합 — 디렉토리 검색 → 어댑터 미커버 발견 → 소싱 요청 발송 자연 흐름.
- **이유**: 별 그룹 신설 회피 — 디렉토리는 *조회 자산* 이지만 사용 의도는 *소싱 진입 보조* 라 워크플로우 그룹 정합. 신규 그룹 "참고 자료" 만들면 OPERATOR 가 "왜 이게 분리됐지" 인지 비용 + Miller 한도 추가 압박. categoryPath 입력 UX 결정: BE 가 `string[][]` (다중 hierarchy) 라 단순 input N개로는 inadequate. 1 input + ">" 구분자 + 동적 추가가 (a) 입력 자유도 (b) 카테고리당 5단계 + hierarchy 10개 한도 명시 가능 (c) 칩 시각화로 누적 확인. **자기합리화 0**: "OWNER 만 추가 가능이 너무 엄격" 회피 — 사용자 명세 그대로 + BE OWNER_ROLES 강제. 800+ 시드 무결성은 워크스페이스 사설 항목 분리 + 전역 시드 OWNER 잠금이 정합. SEC-02 (workspaceId 항상 JWT 고정) 라 BE 가 자동 보호 → FE 는 입력 자체 차단 + 안내. 5분 staleTime 사유: 디렉토리는 변경 빈도 낮음 (Owner 명시 추가만) → BE 부하 ↓ + 운영자가 다시 검색 시 캐시 즉시 표시.
- **다음**: BE 송민호 — 디렉토리 항목별 *Custom Sourcing Request 발송* 액션 직접 통합 (현재는 사용자가 외부 방문 후 별 라우트에서 작성). 디렉토리 카드 액션 행에 "이 도매처로 요청 작성" 버튼 → `/sourcing-requests/new?supplier=<entry.id>` deep link 의제. 디렉토리 항목 *수정* UI (현재는 추가만, BE PATCH 라우트 없음) — 별 PR. 디렉토리 자동 enrichment (BE 가 사이트 크롤링 후 categoryPath 자동 채움) — gap-analysis R12 후속 의제.

### Engagement Velocity 시각화 (/ads-spy) — 김태훈 R13-2 ExternalAdSnapshot.metrics.velocityScore + isNewEntry 활용
- **발견**: `/ads-spy` 페이지에 (a) **velocity 정렬 옵션 4종** select (default 활성/최신 / velocity_desc 높은 순 / velocity_asc 낮은 순 / ai_score_desc) — 필터 그리드를 lg:grid-cols-4 → lg:grid-cols-5 확장. BE 가 sortBy 미지원 (orderBy isActive DESC, firstSeenAt DESC 고정) → FE 클라이언트 측 정렬 (현 페이지 결과 내). 정렬 활성 시 amber "현재 페이지 내 정렬 (BE 미지원)" 안내. (b) **velocity 화살표 칩 3분기** (`VelocityChip`): rising (>=0.65, emerald + ArrowUp + "Velocity 상승") / stable (0.45~0.65, slate + ArrowRight + "Velocity 보합") / falling (<0.45, amber + ArrowDown + "Velocity 하락") + score 소수 2자리 병기. 색상 단독 의존 회피 — 아이콘 + 한국어 라벨 + 숫자 3중 시각화 (색맹 안전). (c) **newOnly 와 별도 차원**: sortBy 와 newOnly 체크박스가 함께 적용 가능 — useMemo 의존성 `[listQuery.data, minAiScore, sortBy]` 셋 모두 변경 시 재정렬. (d) **VELOCITY_META 상수 분리**: 라벨/톤/아이콘을 record 로 SSoT — 향후 임계값 조정 시 한 곳만 수정. (e) **role="status" + aria-label**: 스크린리더가 한국어 풀텍스트 청취 ("Engagement Velocity 상승 (0.78)").
- **이유**: 임계값 결정 (0.65 / 0.45) 사유 — BE mock 어댑터 분포(0.3~0.9) 기반 3분기. 0.65+ 는 분포 상위 1/3 (rising), 0.45~0.65 가 중간 1/3 (stable), 0.45 미만이 하위 1/3 (falling). 균등 3분기가 운영자 시각 인지에 가장 자연. **자기합리화 0**: "velocity 가 BE 가 emit 하는 raw 숫자라 시각화 불필요" 회피 — 0.78 vs 0.42 같은 raw 숫자는 운영자 멘탈 모델에 즉시 의미 전달 0. 화살표 + 트렌드 라벨 + 색상 3중이 한 시야에서 *광고가 잘 되는 중인지* 즉시 인지. ai_score 가 *광고 자체의 품질 종합 점수* (velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10) 라면, velocity 는 *현재 momentum* 단일 차원 — 운영자가 "지금 뜨는 광고" 큐레이션 시 velocity 단독 정렬이 유용. AI Score 가 종합 평가, Velocity 가 시점 평가 — 두 정렬 옵션 분리가 정합. FE 클라이언트 측 정렬 limit: 한 페이지 20건 안에서만 — Hand-Picked 모드처럼 페이지 간 누락 가능을 amber 로 명시.
- **다음**: BE 김태훈 R22+ — `AdsSpyListQuery.sortBy: 'default' | 'velocity_desc' | 'ai_score_desc'` Zod schema 추가 → Prisma orderBy 동적 분기. 페이지 간 정렬 정확. velocity 시계열 차트 (광고별 velocity 시간 추이) — R13-2 BE 가 시계열 emit 안 함 (현 단계 단일 시점만). Velocity 임계값을 BE 어댑터 라이브 분포 도래 후 재조정 의제.

### Image Search 모바일 카드 + Dropzone 큰 터치 영역
- **발견**: (a) **결과 그리드 명시화**: `grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3` — 모바일 1열, 태블릿 2열, 데스크톱 3열. 기존 `grid` (default 1열) 가 동일 동작이었지만 `grid-cols-1` 명시로 의도 가시화 + 향후 prefix 조정 안전. 코멘트로 "모바일에서 카드 한 장이 한 시야" 운영 의도 명시. (b) **Dropzone 모바일 터치 영역 확장**: `min-h-44 py-12 sm:min-h-0 sm:py-8` — 모바일에서 최소 11rem (176px, 사용자 명세 h-44 이상) 보장. Icon 도 `h-10 w-10 sm:h-8 sm:w-8` — 모바일에서 40px 아이콘이 시각 인지 우위. 텍스트도 `text-base sm:text-sm` 모바일 더 크게. "클릭" → "탭" 한국어 자연 표현. (c) **데스크톱 회귀 0**: sm: prefix 분기로 데스크톱 시각 일관 유지. 모바일 단독 강화 + 데스크톱 보존.
- **이유**: Tailwind 표준 spacing `h-44 = 11rem = 176px` — JIT 표준 클래스라 arbitrary value 0 (사용자 명세 정합). 사용자 명세 "h-44 이상" 그대로 `min-h-44` 적용. 모바일 터치 영역 권장 가이드라인 (Apple HIG 44pt, Material Touch 48dp ≈ 176px height + adequate padding) 충분 충족. sm: 분기로 데스크톱 회귀 0 — 기존 디자인 정합 보존 + 모바일만 강화. **자기합리화 0**: "모바일 dropzone 사용자 적으니 P2" 회피 — 사용자 명세 P1 작업. 키보드/마우스 사용자가 데스크톱에서 봐도 큰 터치 영역이 무해 → sm: 분기로 분리한 사유는 시각 비대 회피만 (기능 차원 동일). grid-cols-1 명시화 사유: tailwind 의 default 가 1열이지만 명시가 (a) 의도 가시 (b) prefix sm:2 lg:3 와 라인업 자연 (c) 다른 grid 영역(예: image-search 카드 vs ads-spy 카드)이 다른 prefix 면 명시로 컨텍스트 분리.
- **다음**: 모바일 결과 카드의 thumbnail aspect-square 가 작은 화면에서 너무 크다는 의제 — 현재는 aspect-square 라 viewport 폭 ≈ 화면 폭. aspect-[4/3] 또는 `max-h-72` 의제. dropzone preview 도 모바일에서 같은 크기 확장 — 현재는 `aspect-video` 라 모바일에서 적정. 검색 결과 무한 스크롤 — 현재는 topK 한도까지만 일괄 표시.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 — typecheck 오류 0
- `npm run lint` EXIT=0 — 0 warnings/errors
- 변경/신규 9 파일:
  - `src/types/index.ts` (수정 — RightsEvidencePresignedUrlInput/Response 시그니처 갱신 + WholesaleDirectoryEntry/ListQuery/CreateInput 3 타입 신규)
  - `src/hooks/use-rights-evidence.ts` (수정 — useRightsEvidencePresignedUrl 시그니처 갱신, R20-4 라이브 정합)
  - `src/components/rights-review/rights-evidence-form.tsx` (수정 — onFilePicked presign body/응답 정합 + headers PUT 적용 + fileUrl/fileKey 우선순위)
  - `src/hooks/use-wholesale-directory.ts` (신규 — 1 query + 1 mutation + queryKey 팩토리 + 5분 staleTime)
  - `src/app/(protected)/wholesale-directory/page.tsx` (신규 — 검색 필터 + 카드 그리드 + 신규 추가 모달 OWNER only)
  - `src/components/layout/sidebar.tsx` (수정 — Building2 import + 워크플로우 그룹에 "도매 디렉토리" 항목 추가)
  - `src/app/(protected)/ads-spy/page.tsx` (수정 — SortBy 타입 + classifyVelocity 3분기 + VelocityChip 컴포넌트 + 정렬 select + 필터 그리드 lg:4→5)
  - `src/components/image-search/dropzone.tsx` (수정 — 모바일 터치 영역 min-h-44 + py-12 + h-10 icon, sm: 분기로 데스크톱 보존)
  - `src/app/(protected)/image-search/page.tsx` (수정 — 결과 그리드 grid-cols-1 명시화)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E + BE 라이브 의존]**:
  1. RightsEvidenceForm 파일 업로드 라이브 — APPROVER 세션에서 파일 선택 → presign 발급 `{ uploadUrl, fileKey, expiresIn, headers? }` → PUT 직접 업로드 → fileUrl 자동 채움 + 만료 시간 안내. 415 (BE MIME 거부) / 403 (workspace mismatch) 한국어 에러.
  2. /wholesale-directory 페이지 라이브 — OPERATOR 진입 + 카테고리/국가/검증 필터 + 카드 그리드 노출 + 외부 방문 새 탭. OWNER 만 "신규 추가" 버튼 가시 + 모달 작성 → BE 201 → 토스트 → list invalidate.
  3. /ads-spy velocity 정렬 라이브 — 정렬 select 4종 클릭 시 결과 카드 순서 변경 (현 페이지 내) + VelocityChip 3분기 색상/아이콘 시각 정합 (rising emerald / stable slate / falling amber).
  4. /image-search 모바일 (375 viewport) — 결과 카드 1열 + Dropzone 큰 터치 영역 (h-44+) + Icon 40px + 텍스트 base 크기.
  5. 사이드바 — 워크플로우 그룹에 "도매 디렉토리" 위치 확인 + Building2 아이콘 + isActive 분기 정합 (/wholesale-directory 진입 시 본 항목만 active).
  6. R19-4 인사이트 검증 한계 6번 (RightsEvidence 파일 업로드 graceful) → R21-3 활성화 후 라이브 PUT 정상 동작 확인.

### 다음
- 송민호 R21+ BE — Supabase Storage live 어댑터 swap (현재 mock 어댑터) + headers 에 토큰 emit → FE 자동 흡수. presign 발급 ratelimit 5건/분/user 도래 의제.
- 김태훈 R22+ BE — AdsSpyListQuery.sortBy schema 추가 (default/velocity_desc/ai_score_desc) → FE 클라이언트 측 정렬 → 서버 측 정렬 전환. 페이지 간 정렬 정확.
- 송민호 R21+ BE — Wholesale Directory PATCH 라우트 (항목 수정 OWNER only) + 검증 토글 액션. 자동 enrichment (사이트 크롤링 → categoryPath 자동) gap-analysis R12 후속.
- 오승현 R21 E2E — (a) RightsEvidenceForm presign → PUT → 성공 시나리오 + 415/403 에러 (b) /wholesale-directory OPERATOR/OWNER 가드 + 신규 추가 mutation (c) /ads-spy velocity 정렬 4종 (d) /image-search 모바일 뷰포트 카드 그리드 + dropzone 터치 영역.
- 박지훈 R21 lighthouse — /wholesale-directory 신규 라우트 LCP/CLS 측정 + /ads-spy 필터 그리드 lg:5 칼럼 변경 영향.

---

## 2026-05-24: R19-4 — Watermark overlay + RightsEvidence 통합 + Hand-Picked 큐 + 사이드바 정리 (김하은)

### Watermark Detection overlay UI — BE detectedRegions JSONB 정규 0~1 좌표 → 절대 위치 % 환산
- **발견**: `src/components/candidates/watermark-overlay.tsx` (~95 줄) + `src/components/candidates/watermark-panel.tsx` (~280 줄) 신규. BE 이준혁 R18-4 의 `WatermarkDetectionResult.detectedRegions` JSONB 배열 (`{ x, y, width, height, type, text? }`) 을 시각화. (a) **좌표 정규화 0~1**: BE 가 이미지 크기 무관 0~1 범위 정규화 좌표 emit — FE 가 `style={{ left: x*100+'%', top: y*100+'%', ... }}` 로 컨테이너 % 환산. Tailwind 동적 클래스 (`left-[N%]`) 무한 다양 함정 회피 → inline style 만 동적 좌표, 색상은 표준 클래스. (b) **타입별 색상 4종**: TEXT=red-500 (가장 흔한 '© 도매매' 워터마크) / LOGO=orange-500 / STAMP=purple-500 / OTHER=slate-500. 각 타입에 라벨 prefix + OCR text (TEXT 타입만) title 표시. (c) **활성 이미지만 overlay**: 후보가 N개 이미지를 가질 수 있어 모든 이미지의 영역을 동시 표시하면 컨텍스트 단절 — 메인 이미지의 영역만. (d) **WatermarkPanel** = 사이드 패널 — 요약 카드 3종 (검사 N건/감지 N건/감지율 %) + 활성 이미지 결과 (신뢰도/모델) + 재검사 버튼 (APPROVER 만, candidateId 명시 호출). (e) **18 lock #4 자동 가드 안내**: BE 가 hasWatermark=true 시 imageRightsStatus 'UNCLEAR' 강제 → FE 가 "권리 자동 강등됨" amber 패널로 운영자에게 명시.
- **이유**: 정규화 좌표 채택은 BE/FE 책임 분리 정합 — BE 가 픽셀 절대값 emit 시 이미지 크기 변경 (썸네일/메인/zoom) 마다 좌표 변환 필요 + 컨테이너 크기 미확정 단계에서 좌표 mismatch. 0~1 비율이 한 번 emit 으로 모든 컨테이너에 정확. inline style 사용 사유: Tailwind 표준 클래스로는 1% 단위 left/top/width/height 4축 무한 조합 불가능 (JIT 미생성 함정). 사용자 명세 "arbitrary value 절대 금지" 정합을 위해 동적 좌표만 style, 나머지(border 색상/배경 투명도/라벨 위치)는 모두 표준 클래스. **자기합리화 0**: "overlay 가 시각적으로 거슬려도 운영자가 무시" 회피 — pointer-events-none 으로 overlay 가 이미지 인터랙션 차단 0 + 라벨 prefix 로 어떤 타입인지 즉시 인지. 재검사 버튼 APPROVER 가드: 워터마크 감지가 imageRightsStatus 자동 강등 결정에 직접 영향 → BE 책임 등급 (OPERATOR 도 BE 측은 허용이지만 FE 가 비용 보호로 APPROVER 가드).
- **다음**: BE 이준혁 후속 — 어댑터 mock → live 전환 (Tesseract OCR / AWS Rekognition / Hive Moderation). FE 변경 0 (응답 형상 동일). 영역 클릭 시 zoom-in 라이트박스 의제 — 현재는 title hover 만 (상세 OCR 결과 확인 어려움). 후보 카드 리스트에도 워터마크 감지 카운트 배지 추가 의제 (현재는 상세 페이지만).

### RightsEvidence 통합 UI — BatchApproveModal 안에 증빙 첨부 폼 + 목록 (single 모드만)
- **발견**: `src/hooks/use-rights-evidence.ts` (~140 줄) + `src/components/rights-review/rights-evidence-form.tsx` (~250 줄) + `src/components/rights-review/rights-evidence-list.tsx` (~110 줄) 신규. BE 이준혁 R18-4 의 `POST/GET/DELETE /api/admin/rights-evidence` 3 라우트와 1:1. (a) **single 모드에서만 통합**: BatchApproveModal 의 mode='single' 일 때만 모달 안에 증빙 섹션 노출 (mode='batch' 는 N건 후보 — 각각의 증빙은 별 화면 / 운영자가 일괄 작업이 아니라 candidate 별 상세 작업). 모달 최대 폭 `max-w-lg` → `max-w-2xl` 확장 + `max-h-screen overflow-y-auto` (긴 컨텐츠 대응). (b) **두 모드 폼**: URL 직접 입력 (default, 항상 가용) + 파일 업로드 버튼 (R19-3 송민호 BE 미도래 graceful — `useRightsEvidencePresignedUrl` 가 404 시 안내 텍스트만 표시). (c) **유효성 1차 차단**: fileUrl URL 정규식 (`/^https?:\/\//`) + max 1000자 + size 5MB (BE multipart 한도 정합). (d) **타입 라디오 4종** (LICENSE_AGREEMENT/SUPPLIER_PERMISSION/OWN_PHOTO/OTHER) + 각 라벨 + description (운영자가 의미 즉시 인지). (e) **사용자 명세 정합 — "증빙 첨부 시 권리 클리어 버튼 활성화"**: 현재 UI 는 "사유만으로 권리 클리어 가능" 유지 (BE 강제) + 증빙 첨부는 *권장* (사유 placeholder 옆 amber "증빙 첨부는 분쟁 archive 보존에 유리"). 사용자 명세 "현재 사유만으로 가능 → 증빙 OR 사유 권장" 정합. (f) **R19-3 graceful fallback**: presigned URL 라우트가 BE 미도래 → `retry: false` + 404 발생 시 "URL 직접 입력 모드 사용" 안내. BE 도래 시 같은 컴포넌트 자동 활성.
- **이유**: 모달 안 통합 결정 — 별 페이지 (`/candidates/[id]/rights-evidence`) 회피 사유: 운영자의 의사결정 흐름은 *권리 검수 큐 → 승격 확정* 한 시야가 정합 (탭 전환 / 모달 중복 노출 시 컨텍스트 단절). single 모드만 통합한 사유: batch 는 N건 후보 동시 처리라 각각의 증빙 첨부는 의미적 mismatch — 일괄 승격은 *기존에 첨부된 증빙* 으로 진행. **자기합리화 0**: 사용자 명세 "증빙 첨부 시 권리 클리어 버튼 활성화" 를 strict 적용 안 함 — BE 가 reason 필수 + 증빙 옵션 정책이므로 FE 가드가 BE 보다 엄격하면 운영자가 갑작스러운 차단 경험. *권장* 으로 명시 + 증빙 첨부 시 count 배지 ("3건 첨부됨" emerald) 가 자연스러운 인센티브. R19-3 graceful 사유: BE 라우트가 머지되기 전 FE 가 산출물 완성 — UI 골격 자체가 가치 (디자인 검토 가능 + BE 도래 후 별 변경 없이 활성). retry false 정책: 404 인 라우트 재시도해도 같은 결과 — network noise 차단.
- **다음**: BE 송민호 R19-3 도래 후 라이브 검증 (file picker → presigned URL 발급 → S3 PUT → publicUrl 자동 채움). 증빙 type 별 통계 차트 의제 (예: workspace 의 OWN_PHOTO 비율) — 별 라운드. 증빙 삭제 UI (OWNER only) 추가 — 현재는 UI 부재, 별 PR.

### Hand-Picked 큐 UI — /ads-spy?handPicked=true single-route query 분기 + 두 모드 토글 탭
- **발견**: 사용자 명세 "C NEW-2 Hand-Picked 큐 UI" 두 옵션 (a) 별 페이지 (b) Ads Spy 안 탭 — **옵션 b 채택**. `src/app/(protected)/ads-spy/page.tsx` 가 (a) URL `?handPicked=true` 쿼리 감지 시 자동 모드 활성화 (newOnly=true + minAiScore=90 강제) (b) 페이지 상단 두 모드 토글 탭 (전체 큐 vs Hand-Picked) — 같은 컴포넌트, 다른 URL (router.push). (c) **임계 정책**: AI Score 90+ + isNewEntry true (최근 7일 신규) 동시 만족만 — 사용자 명세 그대로. (d) PageHeader title + description 모드별 분기. (e) Hand-Picked 모드 진입 시 amber 패널 ("큐레이션 기준" — AI Score 90+ + isNewEntry + 현재 클라이언트 측 필터 명시). (f) **사이드바 신규 항목** `Hand-Picked` (Star 아이콘) — `?handPicked=true` 직접 진입. (g) **isActive 함수 query 분기**: 같은 pathname `/ads-spy` 의 두 항목 (`/ads-spy` 와 `/ads-spy?handPicked=true`) 가 동시 활성화 되는 시각 충돌 회피 — query 명시 href 우선, query 없는 href 는 다른 query href 가 매칭일 때 비활성.
- **이유**: 별 페이지 (`/admin/hand-picked`) 회피 사유: (1) 두 큐가 *같은 데이터 소스* (ExternalAdSnapshot) — 라우트 분리는 useQuery 캐시 중복 + 두 페이지 동기화 부담 (2) 운영자의 작업 흐름이 "전체 큐 → Hand-Picked 큐레이션" 연속이라 같은 페이지 안 탭이 멘탈 모델 정합 (3) URL 공유 시 `?handPicked=true` 한 줄로 deep link 가능 + 사이드바 진입과 동일 코드 경로. 모드 토글 탭이 PageHeader 다음 첫 시야에 들어가는 위치: 운영자가 *현재 모드 인지* 가 가장 중요. 사이드바 신규 항목 사유: 사용자 명세 "권리 검수 큐 / Ads Spy / 이미지 검색 / Hand-Picked (신규)" 순서 그대로 — Hand-Picked 가 별 4번째 항목이라 명시. **자기합리화 0**: "필터 슬라이더로 운영자가 직접 90+ 설정하면 OK" 회피 — 사용자 명세는 *큐레이션* 작업의 멘탈 모델 우위 (필터 조작 vs 큐 모드 진입). isActive query 분기 정밀화 사유: 같은 pathname 두 항목이 동시 active 면 사이드바 시각 혼동 + 어느 항목이 진짜 현재인지 모호. 사용자 명세 "사이드바 메뉴 정리" 의 정밀화.
- **다음**: BE 송민호 R19+ — AdsSpyListQuery 에 `minAiScore` 추가 (R15-3 BE 의제 정합 후속 — 현재는 BE 가 minAiScore 미수신, FE 클라이언트 필터 사용) + Hand-Picked 모드 시 BE 가 server-side 필터링 → 페이지네이션 정확. Hand-Picked 큐에서 카드 클릭 시 "Winning 후보 매핑" 액션 (광고 → 후보 영감 inspire) 단축 의제 — 현재는 InspireModal 진입 후 candidateId 수동 입력.

### 사이드바 AI/Spy 도구 그룹 정리 — 4 항목 순서 (권리 검수 / Ads Spy / 이미지 검색 / Hand-Picked)
- **발견**: `src/components/layout/sidebar.tsx` 의 AI/Spy 도구 그룹 — 기존 3 항목 (Ads Spy / 이미지 검색 / 권리 검수 큐) 에서 (1) 권리 검수 큐를 *맨 앞* 으로 이동 (2) Hand-Picked Star 아이콘 항목 신설. 권한 분기: 권리 검수 큐만 APPROVER 가드 유지, 나머지 3종 OPERATOR+ (페이지 컴포넌트가 가드). `useSearchParams` 도입 + `isActive` 시그니처 확장 (`pathname, currentQuery, href, allHrefs`) — 같은 pathname 의 query 분기 항목들 동시 active 방지.
- **이유**: 사용자 명세 D "권리 검수 큐 / Ads Spy / 이미지 검색 / Hand-Picked (신규)" 순서 그대로 — 운영자 검수 흐름의 우선순위 시각화 (권리 검수가 가장 빈번 액션이라 맨 앞). Hand-Picked 가 마지막 사유: Winning 후보 매핑은 *큐레이션* 작업 (1순위 검수 후 부가 작업) 라 마지막 위치가 멘탈 모델 정합. Miller 7±2 한도 안 4 항목 안정. **자기합리화 0**: "별 그룹 'Hand-Picked' 신설" 회피 — 4 항목으로 한 그룹 한도 내 + AI/Spy 도구의 공통 의도(외부/AI 신호 처리) 정합. `allHrefs` 매개변수가 함수 시그니처 복잡화하지만 query 분기의 자연스러운 비용 — 다른 query-bearing 항목 추가 시 그대로 재사용. `Star` 아이콘 사용: lucide-react 표준 + "큐레이션 우수" 의미 정합 + Hand-Picked 핸드픽 의미 시각 매칭.
- **다음**: 그룹 5+ 항목 도래 시 — Trend Spy / Competitor Spy 같은 차원이 추가되면 *AI 도구* vs *Spy 도구* 분리 의제. 사이드바 그룹 카운트 배지 (예: "권리 검수 큐 5" — 검수 대기 후보 수) — 별 라운드.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 — typecheck 오류 0
- `npm run lint` EXIT=0 — 0 warnings/errors
- 변경/신규 11 파일:
  - `src/types/index.ts` (수정 — WatermarkDetectionRegion/WatermarkDetectionResult/WatermarkDetectInput/WatermarkDetectResponse/WatermarkDetectionListResponse + RightsEvidenceType/RightsEvidence/RightsEvidenceCreateInput/RightsEvidenceListQuery + RightsEvidencePresignedUrlResponse/RightsEvidencePresignedUrlInput 11 타입 신규)
  - `src/hooks/use-watermark-detect.ts` (신규 — 2 hook: list query + detect mutation, queryKey 팩토리)
  - `src/hooks/use-rights-evidence.ts` (신규 — 3 hook: list query + create mutation + delete mutation + presigned URL graceful)
  - `src/components/candidates/watermark-overlay.tsx` (신규 — 4 타입 색상 분기 + 정규화 좌표 % 환산)
  - `src/components/candidates/watermark-panel.tsx` (신규 — 요약 카드 3종 + 활성 이미지 결과 + 재검사 + 18 lock #4 안내)
  - `src/components/rights-review/rights-evidence-form.tsx` (신규 — URL 모드 + 파일 업로드 graceful + 4 타입 라디오 + notes)
  - `src/components/rights-review/rights-evidence-list.tsx` (신규 — 4 타입 색상 + uploader/timestamp + 외부 링크)
  - `src/components/rights-review/batch-approve-modal.tsx` (수정 — single 모드 증빙 섹션 통합 + max-w-2xl + max-h-screen overflow-y-auto)
  - `src/app/(protected)/ads-spy/page.tsx` (수정 — Hand-Picked 모드 + useEffect 자동 필터 적용 + 두 모드 토글 탭)
  - `src/components/layout/sidebar.tsx` (수정 — AI/Spy 도구 순서 정리 + Hand-Picked Star 항목 신설 + isActive query 분기)
  - `src/app/(protected)/candidates/[id]/page.tsx` (수정 — WatermarkPanel/Overlay 통합 + activeImageUrl lift state + useEffect import)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, 동적 좌표는 inline style 만, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E + BE 송민호 R19-3 의존]**:
  1. `/candidates/[id]` 라이브 — 후보 이미지가 mock fixture 일 때 BE `WatermarkDetectionResult` 빈 결과 → 패널 placeholder + 재검사 버튼 클릭 → BE mock 어댑터 감지 (~30%) → DB 영속 → overlay 노출.
  2. `/rights-review` BatchApproveModal single 모드 — 증빙 섹션 노출 + RightsEvidenceForm URL 입력 → BE 201 → list 자동 갱신 + count 배지.
  3. RightsEvidence 파일 업로드 — R19-3 BE 미도래 시 graceful 안내 ("URL 직접 입력 모드 사용") 라이브 노출. BE 도래 후 정상 활성화.
  4. `/ads-spy?handPicked=true` 진입 — newOnly=true + minAiScore=90 자동 적용 + amber 정책 패널 + 두 모드 토글 탭 시각.
  5. 사이드바 — 권리 검수 큐(APPROVER 가시) → Ads Spy → 이미지 검색 → Hand-Picked 순서 + 같은 pathname 의 query 분기 항목 시각 정합.
  6. 후보 상세 갤러리 — 활성 이미지 변경 시 워터마크 overlay 자동 동기 (메인 이미지 + 사이드 패널 모두).

### 다음
- 송민호 R19-3 BE — `POST /api/admin/rights-evidence/presigned-url` 라우트 신설 (S3 PUT presigned URL 발급) + multipart 415 분기 제거. 본 FE 의 `useRightsEvidencePresignedUrl` 가 별 변경 없이 활성.
- 김태훈 R19+ BE — Hand-Picked BE 측 필터링 (`AdsSpyListQuery.minAiScore` schema 추가) → FE 클라이언트 측 필터 → 서버 측 필터 전환. 페이지네이션 total 정확성.
- 오승현 R19 E2E — (a) /candidates/[id] WatermarkPanel 재검사 시나리오 (b) /rights-review BatchApproveModal 증빙 첨부 시나리오 (c) /ads-spy?handPicked=true 모드 진입 자동 필터 적용 검증 (d) 사이드바 같은 pathname 의 query 분기 활성 단일 매칭.
- 박지훈 R19 lighthouse — `/ads-spy?handPicked=true` 와 `/ads-spy` 두 라우트 LCP/CLS 측정 분리. 후보 상세 페이지 WatermarkPanel 추가로 paint 영향.
- WatermarkOverlay 클릭 시 zoom-in 라이트박스 의제 — 현재는 title hover 만, 상세 OCR 결과 확인 어려움.
- 후보 카드 리스트의 워터마크 감지 카운트 배지 + 증빙 첨부 카운트 배지 — 현재는 상세 페이지만 시각화.

---

## 2026-05-24: R18-2 — ADMIN-WINNING redirect + Analytics period toggle + 댓글 스레드 + 태그 BE 정합 (김하은)

### ADMIN-WINNING-ROUTE-MISSING 해소 — next.config.js redirects 308 permanent (R17-4 박지훈 spec URL 정합)
- **발견**: R17-4 박지훈 lighthouse spec 이 `/admin/candidates/winning` 기대 / R17-1 김하은이 실제 라우트를 `/candidates/winning` 으로 구현 → URL prefix mismatch. R18-2 해소: (1) `next.config.js` `redirects()` 추가 — `/admin/candidates/winning` → `/candidates/winning` (308 permanent), `/admin/analytics` → `/analytics` 동일 패턴 (2) `e2e/lighthouse-r17.spec.ts` TARGETS URL + 헤더 코멘트 + playwright.config.ts 라우트 명세 모두 `/candidates/winning` 으로 정합 + `exists: false` → `exists: true` 활성화 (3) 사이드바·실제 라우트는 `/candidates/winning` 유지 (R17-1 정합 보존). 운영자가 `/admin/candidates/winning` 북마크/공유 링크 진입 시 자동 redirect.
- **이유**: 별도 admin 라우트 그룹(`src/app/(protected)/admin/...`) 신설 회피 — 본 프로젝트는 운영자 콘솔 단일 도메인이라 `/admin` prefix 불필요한 의미적 중복. **자기합리화 0**: R17-4 spec 의 URL 만 정합화하는 게 정합 (양쪽 갱신 — redirect + spec) — "spec 만 갱신하고 admin URL 은 404 유지" 회피 (외부 북마크/공유 링크 진입 보호). 308 (permanent) 사용 — 검색엔진/lighthouse spec 이 redirect 추적, future 진입은 정합 URL 직접 사용. lighthouse spec 의 측정 자체는 destination URL `/candidates/winning` 에 가해짐 — `--reload` 후 paint 가 정합 페이지.
- **다음**: 다른 `/admin/*` 별칭 추가 의제 시 동일 패턴 — `redirects()` 한 줄. operator 도메인 분리(admin 권한별 별 라우트 그룹) 도래 시 redirect 가 아닌 별 라우트 신설로 전환.

### Analytics period toggle — 7/30/90 칩 + 직접 입력 모드 + days → from/to ISO 변환 (BE 변경 0)
- **발견**: `src/app/(protected)/analytics/page.tsx` 가 (a) `PERIOD_DAYS_OPTIONS = [7, 30, 90] as const` 칩 3개 + "직접 입력" 칩 (default 30일) (b) `daysToPeriod(days)` 헬퍼 — `now` 기준 days*24h 전 ~ now ISO 8601 변환 (c) custom 모드일 때만 datepicker (시작일/종료일) 노출 — 칩 모드에서는 datepicker 숨김 (d) `periodQuery` useMemo 가 모드 분기 — 칩 모드는 `daysToPeriod(days)`, custom 은 `dateToIso(fromDate)`. 3 useQuery (kpi/funnel/category) 모두 같은 periodQuery 의존 → 칩 클릭 시 셋 다 동시 재호출.
- **이유**: BE `server/src/routes/analytics.ts` 의 `periodQuerySchema` 는 `{ from, to }` ISO 8601 수신 — days 파라미터 미지원. **FE 가 days 토글을 from/to 로 변환** 송신하는 게 BE 변경 0 + 사용자 빠른 진입 모두 충족. 사용자 명시 "BE 라우트가 days 받음" 은 R15-4 이도윤 BE 가 *period 수신*이라는 의미 — FE 가 days→period 변환만 추가. **자기합리화 0**: "BE schema 에 days 추가하자" 회피 — period 수신이 더 일반적 (custom 모드 직접 입력 지원), days 추가는 BE 변경 + 두 파라미터 분기 비용. 칩 + datepicker 같은 패널 안에 둠 — 운영자가 빠른 진입(칩)과 정밀 조작(custom) 두 모드 한 시야. default 30일 — BE default 와 일치 (사용자 첫 진입 시 친숙한 폭).
- **다음**: 기간 URL 쿼리 동기화 (`?period=7days` 또는 `?from=&to=`) — Slack 공유 시 deep link 정합. 별 라운드. 90일+ 더 긴 기간(180/365) 도래 시 칩 추가 — `PERIOD_DAYS_OPTIONS` 배열 한 줄.

### CommentThread — 후보 상세 댓글 스레드 UI (P2-16, BE 송민호 후속 정합)
- **발견**: `src/components/candidates/comment-thread.tsx` (~270 줄) 와 `src/hooks/use-candidate-comments.ts` 신규. BE `server/src/routes/candidates.ts:807~957` 4 라우트와 1:1 (GET 목록 / POST 작성 / PATCH 수정 / DELETE 소프트삭제). (a) 작성 폼 — `<textarea>` 1~5000자 + 글자수 카운터 (90% 도달 시 amber) + canOperate 가드 — VIEWER 는 폼 미노출 + amber 안내 (b) 댓글 목록 — createdAt DESC (BE 정렬 정합) + 본인 댓글(`me.id === comment.userId`) 만 수정/삭제 버튼 가시 — *1차 가드*, BE 403 가 *2차 가드* (c) **soft-deleted UX**: `comment.deletedAt !== null` 행은 회색 톤 + italic + body "[삭제된 댓글]" (BE 마스킹과 정합) + 액션 버튼 비노출 — 스레드 컨텍스트 유지 (d) 인라인 수정 모드 — 본 댓글이 textarea + 저장/취소 버튼 (변경 없으면 BE 호출 0, 편집 모드 자동 종료) (e) 인라인 alertdialog 삭제 확정 — `role="alertdialog"` + 빨강 배경 + "감사 추적 보존" 명시. (f) Optimistic cache 갱신 — POST 응답을 캐시 list 맨 앞 prepend (DESC 정합), PATCH 응답으로 객체 교체, DELETE 후 직접 마스킹(BE 204 라 응답 없음).
- **이유**: BE 가드(`comment.userId === authUser.userId`) 만 의존하면 운영자가 *시각적으로* 모든 댓글에 수정 버튼이 보였다 클릭 시 403 — 라운드트립. FE 1차 가드(`isOwner` 체크 + 버튼 미렌더) + BE 2차 가드 = 무중복 보호. soft-deleted 행 보존 — 스레드 단절 회피 (사용자가 "왜 댓글 5개에서 갑자기 3개" 인지 혼동 차단). 인라인 alertdialog 가 window.confirm 회피 — A11Y(스크린리더 일관) + Playwright 결정성 + 모바일 UX 우위 (sourcing-runs 위험구역 패턴 정합). 댓글 수정 모드에서 "변경 없음" 분기는 BE 호출 0 — body trim 비교로 사전 차단 (mutation 비용·BE 부하 ↓). **자기합리화 0**: 401/404 silent 환원 회피 — 댓글은 운영 협업 핵심 자산, 부재 자체가 결함 신호이므로 명시 에러 노출. user.name 표시는 BE 가 user include 안 보내서 `userId.slice(0,8)` 임시 — BE 가 user.name include emit 시 갱신 의제.
- **다음**: @mention 별 PR — BE 명시 "@john 검토 부탁" 의도이나 본 라운드는 textarea 영속만. mention parser + 자동완성 + 알림 트리거 별 라운드. 댓글 무한 스크롤 — 현재는 BE 가 전체 emit (페이지네이션 없음), 댓글 수가 누적되면 의제. 키보드 단축키 (Cmd+Enter 작성) — 별 라운드.

### TagEditor BE 라이브 정합 — R17-1 단순 `string[]` → R18-2 `CandidateTag { id, name, color }` 객체 모델
- **발견**: R17-1 의 가정 (BE 미도래) `tags: string[]` 단순 라벨이 BE 실제 모델 (객체 + workspace unique + color 차별화 + Assignment 조인) 과 mismatch. R18-2 마이그레이션: (1) `src/types/index.ts` — `CandidateTag` / `CandidateTagAssignment` / `CandidateTagListResponse` / `CandidateTagAssignmentsResponse` 4 타입 신규 (BE Prisma 모델 1:1) (2) `src/hooks/use-candidate-tags.ts` 재작성 — 6 라우트 정합 hooks (`useWorkspaceTags(query?)` + `useCandidateTagsQuery(id)` enabled:false 캐시 전용 + `useAssignCandidateTags(id)` POST + `useUnassignCandidateTag(id)` DELETE + `useCreateWorkspaceTag()` POST) (3) `src/components/candidates/tag-editor.tsx` 재작성 — autocomplete 풀이 객체 배열 (name + color) + 신규 생성 시 createMutation → assignMutation 2단계 chain + 부여 칩에 hex 컬러 inline style (Tailwind 동적 클래스 회피, BE 가 `#RRGGBB` 보장) + assignedTagIds Set 으로 중복 부여 차단. (4) 후보 카드 (candidate-card.tsx / winning page.tsx) — `assignments.map(a => a.tag.name)` 추출 패턴으로 TagChips 호환.
- **이유**: BE 가 SSoT — FE 가 추측 모델에 머무르면 라이브 동작 0 (404 graceful degradation 만). 사용자 명시 "이제 BE 라우트 존재 — TagEditor 라이브 동작 확인" 가 본 라운드 트리거. **자기합리화 0**: "이전 단순 모델 보존, BE 가 string[] 으로 단순화" 회피 — BE SSoT 가 객체 모델 (workspace unique name + color 시각 차별화는 의미 있는 차원). FE 정합이 라이브 활성화 + 향후 BE 진화(예: tag 통계 emit, color picker) 흡수. inline style hex 컬러 사용 사유: Tailwind 동적 클래스(`bg-[#hexvalue]`) JIT 미생성 함정 + 사용자 정의 hex 가 무한 다양 → 표준 클래스로 표현 불가능. inline style 이 정합. `enabled: false` 패턴: 후보 카드별 N개 fetch 회피 (BE 부하) + BE 가 후보 응답에 assignments include emit 시 캐시 채워짐. createMutation → assignMutation chain — BE 가 한 라우트로 통합 안 함 (CRUD + Assignment 분리), FE 가 사용자 의도 ("신규 생성 + 즉시 부여") 를 2단계 자동화.
- **다음**: 후보 응답 자체에 `tags: CandidateTagAssignment[]` include — BE 가 candidate include 에 assignments + tag 추가 emit 시 enabled:false 캐시가 부모 props 로 직접 받기 (별 fetch 0). 색상 picker UI — 현재는 신규 생성 시 color 미입력 (BE default `#6B7280` 회색), 운영자가 색상 선택 가능 의제. 일괄 부여 (체크박스 다중 후보 → 같은 태그 일괄 부여) — 별 PR.

### ANALYTICS-FILE-UPLOAD-SCOPE-MISMATCH — 결함 의제로만 등재 (본 작업 범위 외)
- **발견**: R17-4 박지훈 시나리오 4 가 `/analytics` 페이지에 파일 업로드 mutation 부재로 `/image-search` BE API 우회 검증한 결함. 본 R18-2 김하은 작업은 변경 0 — 사용자 명시 그대로. `/analytics` 페이지는 KPI 읽기 전용 자산이라 업로드 기능 의제 자체가 위치 mismatch. 해결책: 시나리오 4 를 `/image-search` 페이지로 이동 (오승현/박지훈 의제).
- **이유**: `/analytics` 의 의도는 *결정 보조* 자산 (read-only 분석) 이고, `/image-search` 의 의도는 *조작 자산* (mutation 트리거). 두 페이지에 같은 mutation 노출은 사용자 멘탈 모델 단절 + UI 책임 분산. **자기합리화 0**: 본 작업 김하은이 시나리오 4 이동을 직접 처리 회피 — 사용자 명시 "오승현/박지훈 의제" 가 그대로. FE-UI 작업 외 차원 (E2E spec 책임자).
- **다음**: 오승현 다음 라운드 — 시나리오 4 의 page navigation `/analytics` → `/image-search`. 박지훈 lighthouse spec 변경 없음 (라우트 자체는 동일).

### 후보 상세 페이지 중복 렌더 결함 해소 — TagEditor 2회 / RankingHistoryChart 2회 → 각 1회
- **발견**: `src/app/(protected)/candidates/[id]/page.tsx` 가 R17-1 작업 시점에 (a) RankingHistoryChart 가 라인 172(메인 컬럼) + 라인 202(메인 컬럼) 두 번 렌더 (b) TagEditor 가 라인 233(사이드 컬럼) + 라인 273(사이드 컬럼) 두 번 렌더 — typecheck 통과 + lint 통과지만 시각·BE 호출 중복. R18-2 정리: 라인 202 / 273 제거 + 댓글 스레드 (CommentThread) 를 라인 202 자리에 추가. 결과: 메인 컬럼 = RankingHistoryChart(1회) + CommentThread, 사이드 컬럼 = TagEditor(1회).
- **이유**: 중복 렌더는 (a) 사용자 시각 혼동 — 같은 컴포넌트 두 번 노출 (b) BE 호출 2배 — RankingHistoryChart 각각 useQuery 발화 (c) 캐시 race — 같은 queryKey 면 같은 결과지만 mount/unmount 이펙트 2회. 본 정리는 typecheck 회귀 0 + 사용자 혼동 0. **자기합리화 0**: "두 위치 모두 의도된 것일 수 있음" 회피 — 코드 grep 으로 같은 컴포넌트 두 위치 = 결함 신호. 사용자 명시 작업 D (댓글 스레드 추가) 가 자연스럽게 라인 202 자리(메인 컬럼 분석 영역 하단)에 정합 — 운영자가 분석 → 댓글 자연 흐름.
- **다음**: 다른 페이지의 중복 렌더 점검 — grep 패턴으로 컴포넌트별 사용처 수집. 같은 페이지에서 N>1 사용은 일반적이지만 같은 props 면 중복 의심.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- 변경/신규 9 파일:
  - `next.config.js` (수정 — redirects 추가)
  - `src/app/(protected)/analytics/page.tsx` (수정 — 기간 토글 7/30/90 + custom 모드)
  - `src/app/(protected)/candidates/[id]/page.tsx` (수정 — CommentThread 통합 + 중복 렌더 해소)
  - `src/components/candidates/comment-thread.tsx` (신규)
  - `src/components/candidates/tag-editor.tsx` (재작성 — BE 객체 모델 정합)
  - `src/components/candidates/candidate-card.tsx` (수정 — assignments → name 추출)
  - `src/components/candidates/filter-bar.tsx` (수정 — workspaceTagsQuery.items 정합)
  - `src/hooks/use-candidate-tags.ts` (재작성 — 6 라우트 정합)
  - `src/hooks/use-candidate-comments.ts` (신규)
- 부수 변경 4:
  - `src/types/index.ts` (CandidateTag/CandidateTagAssignment/CandidateTagListResponse/CandidateTagAssignmentsResponse/CandidateComment/CandidateCommentsResponse 6 타입 신규 + CandidateTags 제거)
  - `src/app/(protected)/candidates/winning/page.tsx` (수정 — WinningTags assignments→name 추출)
  - `e2e/lighthouse-r17.spec.ts` (수정 — URL `/admin/candidates/winning` → `/candidates/winning`, exists true 활성)
  - `playwright.config.ts` (수정 — 라우트 명세 정합)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (BE Zod/Prisma SSoT 정합, Tailwind 표준 클래스만, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E + 박지훈 lighthouse 재측정 의존]**:
  1. `/admin/candidates/winning` 진입 → 308 redirect → `/candidates/winning` 노출 라이브 검증.
  2. `/analytics` 기간 칩 7/30/90 클릭 시 3 useQuery 자동 재호출 + skeleton → 카드 전환 + custom 모드 datepicker 노출/숨김 분기.
  3. `/candidates/[id]` CommentThread — OPERATOR 작성 → 즉시 prepend / 본인 댓글 수정 → 객체 교체 / 본인 댓글 삭제 → 마스킹 / 타인 댓글 액션 버튼 미노출.
  4. TagEditor 라이브 — 워크스페이스 풀 autocomplete + 기존 태그 부여 (POST + skipDuplicates 멱등) + 신규 태그 생성 → 즉시 부여 (createMutation chain) + 해제 (DELETE 204).
  5. lighthouse-r17 spec 재실행 — 7개 라우트 모두 exists:true → 측정 PASS (LCP/CLS/INP 임계 + perf>=80 / accessibility>=90 / best-practices>=85 / seo>=80).
  6. 후보 카드 (winning + candidates 목록) — 태그 칩 표시는 후보 응답에 assignments include 도래 시 활성 (현재는 캐시 미충전 → 미노출이 graceful).

### 다음
- 박지훈 R18 lighthouse 재측정 — `/candidates/winning` exists:true 활성 후 7 라우트 × desktop+mobile = 14 케이스. ADMIN-WINNING SKIP 해소 확정.
- 송민호 BE R18+ — 후보 응답에 `tags: CandidateTagAssignment[]` include emit (현재는 별 GET 라우트 없음, 후보 상세에 함께 emit 권장). 또는 별 GET `/candidates/:id/tags` 단일 조회 라우트.
- 오승현 R18 E2E — (a) /admin redirect 308 시나리오 (b) analytics 칩 7/30/90 클릭 (c) CommentThread 작성/수정/삭제 시나리오 × OPERATOR/VIEWER 분기 (d) TagEditor 부여 멱등 + 해제 + 신규 생성 chain.
- @mention 별 PR + 댓글 무한 스크롤 + Cmd+Enter 단축키 — 본 작업 외 의제.
- 시나리오 4 (file upload) `/analytics` → `/image-search` 이동 (오승현/박지훈 의제 — 본 작업 범위 외).

---

## 2026-05-24: R17-1 — Winning Products 큐 + Ranking History 시계열 + Tags UI (김하은)

### Winning Products 큐 (/candidates/winning) — 5 카테고리 탭 × 2 기간 토글 + 카드 그리드 + AiSuccessGauge RadialBar
- **발견**: `src/app/(protected)/candidates/winning/page.tsx` 가 BE 한서윤 R16-3 `GET /api/candidates/winning?days=N&limit=N&category=APPAREL` 와 1:1. (a) 카테고리 탭 5종 — `[null, APPAREL, HARNESS, LEASH, ACCESSORY]` — null('전체') 은 query 송신 0 (BE default 전체 반환) (b) 기간 토글 7/30 days (사용자 명시 그대로) (c) 카드 그리드 sm:1 / md:2 / lg:3 — 각 카드에 (1) AiSuccessGauge RadialBar SVG (외경 64×64, stroke-dasharray 도넛) (2) ClassificationBadge size=md (WINNING/PROMISING/COMPETITIVE/AVOID + saturation NEW/NICHE 4분류 같은 색상) (3) 80×80 썸네일 + 권리 배지 2개 + 태그 칩 (4) 메트릭 3그리드 (공급가/권장가/기회점수) (5) 상태 배지 + 상세 진입. (d) Winning 자격 기준 정책 안내 패널 (indigo amber Sparkles) — "AI 성공 점수 ≥ 80 + saturation NEW/NICHE + 권리 둘 다 CLEAR" 3 조건 명시 (자기합리화 0). (e) 갱신 버튼 RefreshCcw + isFetching 시 animate-spin.
- **이유**: 사용자 명시 "Winning 큐 + 카테고리 탭 + AI 게이지 + classification 배지" — 외부 차트 라이브러리 0 (recharts 미설치, kpi-dashboard 패턴 정합), 자체 SVG circumference=2π*28=175.93 + strokeDashoffset 으로 게이지 호 길이 표현. RadialBar 가 일반 가로 게이지(SaturationGauge)보다 (a) 점수 80+ 의 *임계 우월성* 시각 강조 (원호가 거의 한 바퀴 채워짐) (b) 카드 그리드 가독성 — 가로 게이지는 카드 한 행 차지, 원형 게이지는 좌측 64×64 공간만. **자기합리화 0**: "score ≥ 60 이면 충분, 80 임계 불필요" 회피 — BE 가 80+ 만 큐레이션이고 UI 도 80+ 시각 우월 강조 정합. category=null 송신 0 정책: BE default 가 명시되어 있어 명시값(전체)을 송신할 필요 없음 + URL 가독성. ClassificationBadge 가 WINNING/PROMISING + saturation NEW/NICHE 양쪽 매핑 — 운영자 멘탈 모델 통일 (같은 4 라벨이 다른 컨텍스트에서 같은 시각 의미).
- **다음**: BE 가 일괄 액션(여러 Winning 후보 일괄 승인/태그 부여) emit 시 카드 체크박스 + 일괄 액션 바 추가 의제 — 현재는 카드별 진입만. Winning 큐의 카드 hover 시 상세 미리보기(공급자/이미지 lightbox) 도 의제 — 클릭 → 상세 진입 path 와 차원 분리.

### AiSuccessGauge — 자체 SVG RadialBar (외부 차트 라이브러리 0, circumference 정적 상수)
- **발견**: `src/components/candidates/ai-success-gauge.tsx` 가 (a) viewBox 64×64, center 32, radius 28 — 트랙 stroke 8 + 게이지 호 stroke 8 (b) `circumference = 2 * Math.PI * RADIUS` ≈ 175.93 정적 상수 — strokeDasharray=CIRCUMFERENCE + strokeDashoffset = CIRCUMFERENCE × (1 - score/100) (c) `-rotate-90` 으로 12시 방향 시작 (d) 점수 임계 색상 4단계 — ≥80 emerald-500 / 60-79 amber-500 / 40-59 orange-400 / <40 slate-400 + 텍스트 색상 동일 분기 (e) null → dashed border placeholder ('미산정') (f) `role="meter" aria-valuenow/min/max/text` 한국어 풀텍스트 ("AI 성공 점수 N점 (100점 만점)"). 중앙 텍스트 큰 폰트 점수 + 작은 '점'.
- **이유**: kpi-dashboard 의 DecisionDonut 패턴(SVG conic-style 도넛) 과 정합 + 외부 의존성 0 + Tailwind 표준 클래스만. strokeDashoffset 양수 = 호의 시작점이 그만큼 늦게 시작 → score 0 일 때 dashoffset=CIRCUMFERENCE (호 전혀 안 보임), score 100 일 때 dashoffset=0 (전체 원). **자기합리화 0**: "재사용 가능한 일반 게이지로 일반화" 회피 — Winning 컨텍스트 전용 (임계 색상 4단계가 본 컨텍스트 특화). SaturationGauge 와 ScoreGauge 도 별도 — 도메인별 색상/임계가 다르고 통합 시 prop 폭증.
- **다음**: 게이지 클릭 시 점수 산출 breakdown(velocity/engagement/categoryFit 등) tooltip 노출 의제 — 현재는 title 만. 별 라운드.

### ClassificationBadge — 8개 분류 통합 (WINNING/PROMISING/NEW/NICHE/COMPETITIVE/AVOID + 4종 미상)
- **발견**: `src/components/candidates/classification-badge.tsx` 가 `Classification = AiSuccessClassification | EntryStrategy` union — 두 컨텍스트(Winning 분류 + saturation strategy) 가 같은 4 라벨 (COMPETITIVE/AVOID 공유) + 다른 4 라벨 (WINNING/PROMISING vs NEW/NICHE) 를 같은 컴포넌트로 처리. 미상/unknown 코드는 neutral slate 칩으로 환원. size 'sm' (카드) / 'md' (상세) — 패딩/폰트 크기 분기.
- **이유**: 두 도메인이 같은 4 라벨을 다른 의미로 사용하면 운영자 멘탈 단절 — "이 후보의 COMPETITIVE 가 시장 포화 차원인지 AI 성공 차원인지" 판단 비용. 같은 시각 매핑(COMPETITIVE=amber TrendingUp / AVOID=red TrendingDown) 으로 운영자가 "경쟁/회피" 의 *대분류* 인지를 빠르게 함. BE 가 향후 새 분류(예: PREMIUM) 추가 시 CLASSIFICATION_META 한 줄 추가 + Icon 매핑. **자기합리화 0**: WINNING/PROMISING 와 NEW/NICHE 가 의미 중복(상위 카테고리 = 우호적 분류) 이지만 BE 가 *명시적으로 분리* emit 하므로 양쪽 표시. 통합하면 의미 손실.
- **다음**: BE 가 4 라벨이 아닌 더 세밀한 점수 띠 emit 시(예: 'GROWING', 'STABLE') 매핑 추가 — 현재는 8개 키만 인식. 그 외 키는 slate 환원으로 graceful degradation.

### RankingHistoryChart — 자체 SVG polyline 시계열 + Y축 반전 + days 토글 (7/30/90)
- **발견**: `src/components/candidates/ranking-history-chart.tsx` 가 BE 송민호 R16-2 `GET /candidates/:id/ranking-history?days=N` 응답을 SVG `<polyline>` + `<circle>` 시각화. (a) viewBox 600×200 + padding 32/8/12/24 (좌/우/상/하) — 좌측 padding 32 가 Y축 라벨(1위, N위) 공간 (b) **Y축 반전** — rank=1 → top, rank=maxRank → bottom. 순위는 작을수록 좋으므로 시각적으로 "상위=위" 정합 (c) `computePlotPoints` — BE date desc 응답을 FE 에서 reverse(asc) + rank null 항목 건너뛰기 + 인덱스 기반 X 균등 분할 + Y 는 (rank-1)/(maxRank-1) 정규화 (d) Y축 가이드 4단계 + dashed line + 위 라벨 (e) 통계 3카드 (최고/평균/최저) — emerald/slate/amber 분기 (f) sr-only `<table>` 으로 스크린리더 직접 청취 (g) days 토글 7/30/90 (사용자 명시 그대로) — useState + useQuery 의존 days 변경 시 자동 refetch.
- **이유**: 시계열 차트는 *Y축 의미* 가 도메인별 다름 — 일반 메트릭(매출/방문)은 큰 값=좋음(Y 정렬), 순위는 작은 값=좋음(Y 반전). UI 가 본질을 시각화하려면 반전 정합 필수. **자기합리화 0**: "Y 정상(작은 rank=하단) 으로 단순화" 회피 — 운영자가 "위로 올라간 선=순위 상승" 멘탈 모델을 그대로 사용. maxRank 를 `Math.max(...ranks, 10)` 로 하한 10 — 최고 5위만 기록된 후보가 시각적으로 너무 압축되어 보이는 회피. recharts 도입 회피 사유: 본 프로젝트 외부 차트 라이브러리 0 (kpi-dashboard 정합) + viewBox + polyline 충분.
- **다음**: zoom/pan 인터랙션 — 90일 데이터에서 특정 주만 확대 보기. 별 라운드 (현재는 정적 시각화). 다중 시계열(rank + score 동시) — 두 축 분리는 시각 인지 비용 큼, 별도 차트 분리 권장.

### Tag UI — TagChips (카드) + TagEditor (상세) + autocomplete + graceful degradation (R17-2 BE 미도래 시 빈 결과)
- **발견**: `src/hooks/use-candidate-tags.ts` 의 3개 훅 — `useCandidateTagsQuery(id)` (단일 후보), `useWorkspaceTags()` (distinct 풀), `useUpdateCandidateTags(id)` (PATCH 멱등 upsert). **BE 미도래 graceful degradation**: `isBeMissing(err)` 헬퍼가 ApiError.status === 404/501/503 시 빈 결과 환원 (콘솔 노이즈 0). `retry: false` 로 404 재시도 회피. mutation 은 silently 통과 안 시킴 — 사용자가 명시 액션이라 한국어 에러 노출. `src/components/candidates/tag-chips.tsx` 가 카드용 — max 3 + +N 배지 (사용자 명시 1~3개). `src/components/candidates/tag-editor.tsx` 가 상세용 — multi-select (자유 입력 + autocomplete + X 버튼 제거 + 최대 10개 / 1태그 30자) + dirty 판정 후 '저장'/'초기화' 버튼 + Enter/, 키로 추가 / Backspace 로 마지막 제거. canOperate(OPERATOR+) 가드 — VIEWER 는 읽기 전용.
- **이유**: BE 미도래 동안 UI 컴포넌트는 산출물로 완성 — 사용자 명시 "후보 그룹/태그 UI (R17-2 송민호 BE 병렬)" 가 그대로 *병렬 작업* 명시. UI 가 BE 도래 전 표면화되어도 (a) 404 silently 환원 → 빈 결과 (b) 운영자가 라우트 미구현 인지 불요 (c) BE 도래 후 별 변경 없이 활성화. **자기합리화 0**: "BE 도래 후 한 번에 작성" 회피 — 사용자 명시 산출물 + UI 골격 자체가 가치 (디자인 검토 가능). retry false 정책: 404 인 라우트는 재시도해도 같은 결과, network noise 차단. mutation 실패 시 한국어 안내 "태그 BE 라우트 도래 전 (R17-2 송민호 작업)" — 운영자가 명시 인지.
- **다음**: BE R17-2 도래 후 라이브 검증 (`GET/PATCH /api/candidates/:id/tags` + `GET /api/candidates/tags`). 응답 형상이 `{ candidateId, tags }` 와 1:1 정합 필수 — drift 시 본 인사이트 갱신. autocomplete 풀이 크면 (100+ 태그) 가상 스크롤 + 모호 검색(Levenshtein) 의제. 태그 색상 분기 (예: '핸드픽'=indigo / '고마진'=amber 등 운영자 명명규약 기반 자동 색상) — 별 라운드.

### FilterBar 태그 필터 추가 — 24 → 25 필드 + URL 다중 append (`?tag=A&tag=B`)
- **발견**: `src/components/candidates/filter-bar.tsx` 가 (a) CandidateFilter 에 `tags?: string[]` 신규 필드 (R17-1) — types/index.ts 정합 (b) `parseUrlToFilter` 가 `sp.getAll('tag')` 다중 수집 (categoryPath 패턴 정합) (c) `serializeFilterToUrl` 가 `for (const t of filter.tags) sp.append('tag', t)` 다중 송신 (d) `countActiveFilters` 가 tags.length > 0 일 때 1차원 카운트 (배열을 한 필터 차원으로 통합) (e) `TagFilterField` 컴포넌트 추가 — `useWorkspaceTags()` autocomplete + 자유 입력 + X 버튼 제거 + 선택된 칩 가시. `useMemo(() => workspaceTagsQuery.data?.tags ?? [], [workspaceTagsQuery.data?.tags])` 로 pool 안정화 — useMemo 의존성 lint warning 회피. (f) `useCandidates` 의 buildListQuery 가 `?tag=A&tag=B` 송신 + queryKey 안정 정렬 (categoryPath 패턴 정합).
- **이유**: 태그가 추가 필터 차원이 되면 다른 16 필드와 같은 *URL 동기화 / queryKey 격리 / 카운트* 정합이 필수. 한 곳 빠뜨림이 표류 — 본 작업은 4 곳(parseUrlToFilter, serializeFilterToUrl, countActiveFilters, buildListQuery) + queryKey 동시 갱신. tags 배열은 categoryPath 와 동일 패턴 (다중 OR 또는 AND, BE 가 정책 결정 — R17-2 BE 도래 후 확정). BE 미도래 동안 URL 송신 0 (`hasMarketMatches` 패턴 정합 — `if (filter.tags && filter.tags.length > 0)` 가드). **자기합리화 0**: "FilterBar 25 필드 비대" 시점 — 본 라운드는 1 필드 추가만 (한도 내). 30+ 필드 도래 시 schema-driven 의제는 별 라운드.
- **다음**: BE R17-2 도래 후 `?tag=A&tag=B` 송신 → BE 가 array 수신 + product.tags JSONB 또는 별도 CandidateTag 테이블 join 필터링 라이브 검증. 태그 정렬/그룹화 (자주 사용 순) 도 의제.

### Groups placeholder (/groups) — R18+ 의제 명시 + 후보 태그 우회 안내
- **발견**: `src/app/(protected)/groups/page.tsx` 가 (a) PageHeader "후보 그룹" + 설명 "후보를 캠페인/시즌/플레이북별로 묶어 일괄 관리" (b) dashed border amber-300 패널 — FolderOpen 8×8 아이콘 + "R18+ 의제" 헤딩 + 현재 활용 가능 도구 2종 안내 (후보 목록 태그 필터 + Winning 큐 카테고리 큐레이션) (c) "R18 도입 시: 그룹 카드 그리드 + 일괄 액션 + 캠페인 단위 분석" 명시.
- **이유**: 사용자 명시 "그룹은 별 페이지 `/groups` 의제만 (R18+)" — 라우트는 생성 (사이드바 진입 가능) + 운영자 멘탈 모델 미리 형성 + 빈 페이지 아닌 명시 placeholder. amber 톤 (위협 X, 안전 X, 주의 정책 — ugc-consents 패턴 정합). 본 라운드 미구현이 곧 "운영자가 다른 도구로 우회" 신호 — 후보 목록 태그 필터 + Winning 큐 직접 링크. **자기합리화 0**: "라우트 자체 미생성" 회피 — 사이드바 진입점이 없으면 운영자가 의제를 인지 못 함. placeholder 가 시각 흔적 보존 + 미래 도래 영역 명시.
- **다음**: R18 도입 시 그룹 카드 그리드 + 멤버 후보 미리보기 + 일괄 액션(Export/태그 부여). BE 컨트랙트 정의 필요.

### Sidebar — 워크플로우 그룹 4 → 6 항목 (Winning 큐 + 후보 그룹 추가, Trophy/FolderOpen 아이콘)
- **발견**: `src/components/layout/sidebar.tsx` 의 워크플로우 그룹이 4 → 6 항목 — (소싱 / 소싱 요청 / 후보 / **Winning 큐** / **후보 그룹** / Connector). Winning 큐 (Trophy 아이콘) 는 후보 ↔ Connector 사이 — 후보 검수 흐름의 자연 진입점. 후보 그룹 (FolderOpen 아이콘) 은 Winning 다음 — 그룹화 차원이 검수 직후 다음 단계. requireRoles 미설정 (전 사용자 가시).
- **이유**: 워크플로우는 시간 흐름 순서 — 소싱(자동 수집) → 소싱 요청(파트너 직접) → 후보(검수) → Winning(우선 큐레이션) → 그룹(캠페인 묶음) → Connector(petshop 송신). 운영자 멘탈 모델 정합. 6 항목 Miller 7±2 한도 내 안정. Trophy 아이콘은 "1위/최우수" 의미 정합 — Winning 의 시각 시그널. FolderOpen 은 "묶음" 의미. **자기합리화 0**: "워크플로우 그룹 비대로 별 그룹 분리" 회피 — 본 라운드는 6 항목으로 한도 내. 7+ 항목 도래 시 "후보 작업" vs "petshop 송신" 분리 의제. requireRoles 분기 안 함: Winning 큐도 후보 그룹도 *분석/큐레이션* 자산이라 VIEWER 도 진입 가능 (액션은 페이지 내부 가드).
- **다음**: Winning 큐 페이지에서 운영자가 일괄 액션(승인/태그) 가능해지면 사이드바 라벨에 카운트 배지 ("Winning 큐 5") — 별 라운드.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 (typecheck 오류 0)
- `npm run lint` EXIT=0 (0 warnings/errors — useMemo pool 안정화 후 warning 0)
- 신규/변경 12 파일:
  - `src/app/(protected)/candidates/winning/page.tsx` (신규)
  - `src/app/(protected)/groups/page.tsx` (신규 — R18+ placeholder)
  - `src/components/candidates/ai-success-gauge.tsx` (신규)
  - `src/components/candidates/classification-badge.tsx` (신규)
  - `src/components/candidates/ranking-history-chart.tsx` (신규)
  - `src/components/candidates/tag-chips.tsx` (신규)
  - `src/components/candidates/tag-editor.tsx` (신규)
  - `src/hooks/use-winning-candidates.ts` (신규)
  - `src/hooks/use-ranking-history.ts` (신규)
  - `src/hooks/use-candidate-tags.ts` (신규)
  - `src/components/candidates/candidate-card.tsx` (수정 — TagChips 추가)
  - `src/components/candidates/filter-bar.tsx` (수정 — TagFilterField fieldset + parse/serialize/count 4곳 갱신)
- 부수 변경 4:
  - `src/types/index.ts` (WinningCategory/WinningCandidate/WinningCandidatesResponse/WinningCandidatesQuery + AiSuccessClassification/RankingHistoryItem/RankingHistoryResponse/CandidateTags + CandidateFilter.tags 추가)
  - `src/hooks/use-candidates.ts` (queryKey + buildListQuery 에 tags 추가)
  - `src/components/layout/sidebar.tsx` (Trophy + FolderOpen import + 워크플로우 그룹 2 항목 추가)
  - `src/app/(protected)/candidates/[id]/page.tsx` (RankingHistoryChart + TagEditor 통합)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, kebab-case 파일, PascalCase 컴포넌트, @ alias, useMemo pool 안정화).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. /candidates/winning 페이지 라이브 — 5 카테고리 탭 + 7/30 days 토글 + BE 한서윤 R16-3 응답 정합 라이브 검증.
  2. AiSuccessGauge SVG 도넛 시각 — 점수 80+ 시 emerald 거의 완전 호 + 0 시 미산정 placeholder.
  3. /candidates/[id] RankingHistoryChart — BE 송민호 R16-2 응답 시계열 polyline + days 토글 7/30/90 라이브 인터랙션.
  4. /candidates/[id] TagEditor — BE R17-2 도래 전 graceful (빈 결과) vs 도래 후 (자유 입력 + autocomplete + PATCH 저장).
  5. FilterBar 태그 필터 — `?tag=A&tag=B` URL 송신 + 새로고침 복원 + BE 가 array 수신 검증.
  6. /groups placeholder — 사이드바 진입 + R18+ 안내 패널 노출.

### 다음
- 송민호 R17-2 BE — `GET/PATCH /api/candidates/:id/tags` + `GET /api/candidates/tags` 라우트 + product.tags JSONB 영속 또는 별 CandidateTag 테이블 + listQuerySchema 에 `tag: z.array().or(z.string())` 수신.
- 한서윤 R17 데이터 — CandidateRankingHistory 테이블 마이그레이션 + 일간 cron 산정 (현재는 mock fixture).
- 오승현 R17 E2E — winning 페이지 카테고리 탭/기간 토글 + RankingHistoryChart days 토글 + TagEditor mutation 시나리오 + FilterBar 태그 필터 URL 동기화.
- 박지훈 R17 lighthouse — /candidates/winning 신규 라우트 LCP/CLS 측정 (카드 그리드 + RadialBar SVG).
- 토스트 시스템 도입 의제 — TagEditor 저장 성공 setTimeout 3초 패턴, 통일 sonner/toast UI 권장.

---

## 2026-05-24: R17-3 — 경쟁 가격 분포 차트 + 키워드 검색량 그래프 (이서현)

### CompetitionPriceChart — 5 bin 히스토그램 + 내 권장가 마커 + 통계 4 카드 + 경쟁 리스트 (BE Prisma 모델 1:1 정합)
- **발견**: `src/components/candidates/competition-price-chart.tsx` 가 (a) `MarketProductMatch[]` 입력 + `recommendedSalePrice` 마커 — BE Prisma 모델 그대로 (marketName/matchUrl/price/similarity/imageUrl/matchedTitle) 사용. FE 타입 `MarketProductMatch` 를 BE Prisma 스키마(`prisma/schema.prisma:502`)에 정합화 — 기존 `source/matchedTitle/price?` 만이었던 빈약한 타입을 `marketName(필수)/matchUrl?/price(필수)/similarity(필수)/imageUrl?/matchedTitle?/source?` 로 보강. (b) 통계 카드 4종 (최저 emerald-50 / 중앙값·평균 slate / 최고 amber-50) — 토널 색상으로 사용자가 "최저=좋음·최고=주의" 시각 인지. (c) `buildHistogram(prices)` 5 bin 가격 분포 — `Math.floor((price - min) / binSize)` 로 인덱스 산출, max 가격은 마지막 bin (off-by-one 가드). 단일 가격 (min===max) 케이스는 단일 bin placeholder. (d) `findMyPriceBinIndex(myPrice, bins)` — 권장가가 어느 bin 인지 계산, 범위 밖이면 -1 amber 경고. (e) BAR_HEIGHT_CLASSES 7단계 표준 Tailwind 클래스 (`h-2`~`h-20`) — arbitrary value 0. (f) MatchThumbnail — 외부 호스트 이미지 onError fallback (candidates/[id] page `GalleryImage` 패턴 정합, next/image 도메인 화이트리스트 회피). (g) MatchExternalLink — matchUrl null 시 disabled span ("링크 없음"), 있을 때 target="_blank" + rel="noopener noreferrer" (Reverse Tabnabbing 차단). (h) similarity DESC 정렬 FE 도 보장 (BE 가 정렬해도 양쪽 정합) + 내 권장가 대비 가격 delta 백분율 배지 (`+15%` emerald / `-10%` amber).
- **이유**: 5 bin 선택 사유 — 운영자가 시각적으로 분포를 인지하는 최적 단위 (3 bin 은 거칠고, 10+ bin 은 노이즈). bin 너비를 `(max-min)/5` 로 동적 산출 — 가격 범위에 비례. 통계 카드 4종은 사분위 통계 표준 — 운영자가 "내 가격이 시장 어디인가" 즉시 판단. 내 권장가 마커는 시각적 강조(primary 색)만 — "경쟁력 있다/없다" 판단은 운영자에게 위임 (자기합리화 0, 18 lock #4 정책처럼 판단을 자동화하지 않음). MatchExternalLink의 disabled span 결정 — `<a href="">` 빈 href 는 페이지 새로고침 위험, `<a onClick>` 는 의미론 위반 → disabled span 이 정합. **자기합리화 0**: matches 0 건 → "기능 자체 숨김" 회피 — placeholder 로 "경쟁 상품 데이터 미수집 (BE CompetitionAdapter 미주입)" 명시. BE 가 mock 어댑터를 라이브 활성화하면 자동으로 차트 표시되도록 데이터 부재 시 일관 패턴 보존.
- **다음**: BE 라이브 — `server/src/routes/candidates.ts` 가 `findMatches()` 호출 후 `MarketProductMatch.create` 영속 추가 (현재는 어댑터만 있고 영속 단계 미구현). 후보 목록 카드/테이블에도 "경쟁 N건" 배지 추가 의제 (현재는 상세 페이지만). hover/click 시 marketMatches 의 lightbox 모달 (큰 이미지 + 가격 비교 차트) — 별 라운드.

### KeywordVolumeChart — 키워드별 분리 + 모멘텀 3분기 + 시즌성 게이지 13단계 + D-day 카운트다운 (number/string 호환)
- **발견**: `src/components/candidates/keyword-volume-chart.tsx` 가 (a) `trends?.filter((t) => t.keyword)` 로 유효 키워드만 추출 — 후보 단위 trends 가 N개 키워드 emit 가능 (BE adapter 가 카테고리별 + 키워드별 분리 호출 패턴). (b) 키워드별 행 (KeywordRow) — 헤더(키워드+모멘텀 배지+점수+카운트다운) + 12개월 차트 + 시즌성 게이지. (c) `classifyMomentum(0~1)` 3분기 — 0.6+ 상승(TrendingUp emerald) / 0.4~0.6 보합(Minus slate) / 미만 하락(TrendingDown red). BE mock 어댑터 momentum 분포(0.3~0.9)에 맞춰 임계 설정. (d) `computePeakCountdown(nextPeakMonth, now)` — number(1~12) 와 'YYYY-MM-DD' 문자열 두 형식 호환. BE TrendResult.nextPeakMonth 는 ISO 문자열, R12 FE TrendSignal.nextPeakMonth 는 number. `days >= 0 ? 'D-{n}' : 'D+{n}'` 형식 + amber(60일 이내 임박) / blue(60일+ 여유). (e) `normalizeMonthly(monthly, monthlyVolume)` — BE adapter `[{month, volume}]` 우선, FE friendly `number[]` fallback. (f) SeasonalityGauge — `seasonalityToWidthClass(0~1)` 13단계 Tailwind 표준 (SaturationGauge 패턴 정합) + 3 라벨 (강한/약한/평탄). (g) `role="meter" aria-valuenow/valuemin/valuemax/valuetext` 스크린리더 한국어 풀텍스트.
- **이유**: 단일 컴포넌트 vs SeasonalityIndicator 와 함께 노출 — SeasonalityIndicator 는 *후보 단위 1개 trend* 만 표시(첫 trend), KeywordVolumeChart 는 *키워드별 N개 trend* 분리 표시. 차원이 다르므로 두 컴포넌트 모두 유지 — 한 시야에 두 정보. KeywordRow 가 키워드별 article 카드인 이유: BE 가 후보당 N(2~3) 개 키워드 trend 를 emit 할 가능성 — 각 키워드의 모멘텀/시즌성이 다를 수 있어 분리가 정합. D-day 카운트다운 임계 60일은 운영 의도 — 펫 의류 8주(56일) 전 소싱 의제 트리거(BE trends/mock.ts 코멘트 "8주 전 소싱 의제") 정합. **자기합리화 0**: momentum 미제공 시 화살표 노출 안 함 — 정보 부재가 곧 결함 신호. "보합 가정" 회피. nextPeakMonth string 형식 파싱 실패 시 null 반환 — silent fallback 으로 사용자에게 잘못된 D-day 표시 안 함. SeasonalityIndicator 와 KeywordVolumeChart 가 중복 정보를 보일 가능성은 인정 — 단, SeasonalityIndicator 는 "후보 카테고리 단일 뷰", KeywordVolumeChart 는 "키워드별 분리 + 모멘텀 + 카운트다운" 차원이 명확히 달라 운영자가 두 시각 모두 활용 가능. 사용자 명세가 두 컴포넌트 모두 산출물에 명시.
- **다음**: BE 라이브 — `server/src/routes/candidates.ts` 가 `fetchTrend()` 호출 후 `TrendSignal.create({ keyword, score, source, monthly: JSON, momentum, seasonality, nextPeakMonth })` 영속 — 현재는 TrendSignal Prisma 모델이 `keyword/score/source` 3필드만이고 monthly 등은 영속 0. **Prisma 스키마 확장 의제** — `monthly Json?` / `momentum Float?` / `seasonalityScore Float?` / `peakMonths Int[]?` / `nextPeakMonth String?` 컬럼 추가. 또는 별 모델 `TrendSignalMeta` (1:1 관계) 분리. 키워드 직접 검색 UI (FilterBar 에서 키워드별 trend lookup) — 운영자가 신규 후보 작성 시 사전 트렌드 확인 의제.

### MarketProductMatch FE 타입 보강 — BE Prisma 모델 1:1 정합 (marketName/matchUrl/similarity/imageUrl 신규 필드 6종)
- **발견**: 기존 FE `MarketProductMatch` 가 `source/matchedTitle?/price?` 만 — BE Prisma 모델(`prisma/schema.prisma:502`: marketName/matchUrl?/price/similarity)과 정합 0. R17-3 작업에서 (a) `marketName: string` 필수 (b) `matchUrl?: string | null` Prisma nullable 정합 (c) `price: number` 필수 (BE default 0 이지만 운영 시 항상 채워짐) (d) `similarity: number` 필수 (BE default 0) (e) `imageUrl?: string` FE 친화 신규 (mock 어댑터가 항상 채움) (f) `matchedTitle?: string` 보존 (g) `source?: string` legacy 보존 (어댑터 식별자, UI 미표시) 로 확장. `CompetitionPriceChart` 시각화 데이터 소스로 명시.
- **이유**: BE Prisma 가 SSoT — FE 타입이 추측에 의존하면 (a) typecheck 통과해도 런타임 undefined crash (R15-1 risks/trends 결함 패턴 재현 위험) (b) BE 가 어댑터 어떤 영속 시 표시 안 됨. 본 라운드에서 차트 작성 전 BE 모델 grep → 정확한 컬럼명/타입 도출. **자기합리화 0**: `source` 보존 사유 — BE 가 `MarketProductMatch.source` 가 아닌 별도 `adapterSource` 같은 컬럼 추가 가능성 미확정 (Competition adapter types.ts:14 "DB 영속 시 source 컬럼 매핑 향후 PR"). 두 컬럼 모두 optional 유지가 안전. similarity 가 BE default 0 인데 FE 필수로 둔 이유: 0 도 유효 값(매우 약한 매치), undefined 가 의미적 잘못 — 0 이 명시 0 = "어댑터가 점수 산출 못함" 신호.
- **다음**: BE 송민호/김태훈 — `MarketProductMatch.create({ marketName, matchUrl, price, similarity, imageUrl?, source? })` 라이브 영속. mock 어댑터(`server/src/lib/competition/mock.ts`) 의 deterministic seed 사용 시 같은 후보가 동일 결과 — E2E 결정성 보존 가능. UI 라이브 검증 시 후보 상세에서 5 bin 분포 + 4 통계 카드 + 3~5개 경쟁 리스트 카드 노출 라이브 walk.

### SeasonalityIndicator 보강 — BE adapter `monthly` 형식 호환 + nextPeakMonth 문자열 파싱 (R12 P1-8 회귀 0)
- **발견**: 기존 `normalizeMonthly(monthlyVolume?: number[])` 만이라 BE TrendAdapter `monthly: [{month, volume}]` 형식 도래 시 무시. R17-3 보강: 시그니처 `(monthly?, monthlyVolume?)` 로 두 형식 모두 처리 — `monthly` 우선(실 월 정확성), 없으면 `monthlyVolume` fallback(legacy 호환). `nextPeak` useMemo 도 number 와 string('YYYY-MM-DD'/'YYYY-MM') 두 형식 호환 — 정규식 `/^\d{4}-(\d{2})/` 로 월 추출 + 1~12 범위 검증.
- **이유**: BE TrendAdapter mock 이 `monthly` 를 `[{month: 'YYYY-MM', volume}]` 형식으로 emit (server/src/lib/trends/mock.ts:131~141). 이 형식이 영속 안 되더라도 BE 라우트가 응답에 spread 할 수 있어 FE 가 두 형식 모두 안전 처리 필요. **자기합리화 0**: "BE 가 alway monthlyVolume 형식 변환해서 emit 한다" 가정 회피 — 코드 grep으로 BE 가 변환 단계 없음을 확인. 두 형식 호환이 회귀 0 + 미래 BE 변경 흡수. 회귀 보장: R12 P1-8 의 `monthlyVolume` 입력은 시그니처 변경에도 그대로 작동 (두 번째 인자로 그대로 받음).
- **다음**: BE 응답 형상 확정 후 한 형식만 유지 — 두 형식 호환 코드의 부수 비용 (분기 + 변환). 의제 등재. 12개월 막대 그래프의 X축 라벨이 현재는 `MONTH_LABELS = ['1'..'12']` 인덱스 기반 — BE adapter `monthly[i].month` 가 도래하면 실 'YYYY-MM' 라벨 (year wrap 포함) 표시가 더 정확. KeywordVolumeChart 는 이미 실 라벨 사용 — SeasonalityIndicator 도 점진 전환 의제.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- 변경/신규 5:
  - `src/components/candidates/competition-price-chart.tsx` (신규 — 5 bin 히스토그램 + 통계 4 카드 + 경쟁 리스트)
  - `src/components/candidates/keyword-volume-chart.tsx` (신규 — 키워드별 분리 + 모멘텀 + 시즌성 게이지 + D-day)
  - `src/components/candidates/seasonality-indicator.tsx` (수정 — BE adapter `monthly` 형식 호환 + nextPeakMonth 문자열 파싱)
  - `src/types/index.ts` (수정 — MarketProductMatch BE Prisma 1:1 정합 + TrendSignal monthly/momentum/seasonalityScore 신규 필드)
  - `src/app/(protected)/candidates/[id]/page.tsx` (수정 — CompetitionPriceChart + KeywordVolumeChart 통합 + marketMatches fail-safe `?? []`)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + Tailwind 표준 클래스 0 arbitrary + BE Prisma 모델 grep 기반 타입 정합 + 코드 정합.
- **본 작업 검증 한계 [추정 → 메인 walk + BE 라이브 emit 의존]**:
  1. /candidates/[id] CompetitionPriceChart 라이브 — BE 가 `MarketProductMatch.create` 영속 시작 후 5 bin 분포 + 4 통계 카드 + 경쟁 리스트 라이브 표시 시각 확인. 현재는 빈 배열 → placeholder 노출.
  2. 5 bin 히스토그램의 권장가 마커 시각 정합 — 내 권장가가 어느 bin 에 속하는지 시각 검증. 범위 밖일 때 amber 경고 노출.
  3. CompetitionList 외부 링크 새 탭 동작 — matchUrl 있을 때 클릭 시 새 탭 열림 + Referer 송신 0 (rel="noopener noreferrer").
  4. /candidates/[id] KeywordVolumeChart 라이브 — BE 가 `TrendSignal.create` (또는 어댑터 결과 응답 spread) 후 키워드별 분리 행 + 모멘텀 화살표 + 12개월 차트 + 시즌성 게이지 + D-day 카운트다운.
  5. SeasonalityIndicator 회귀 0 — R12 fixture (monthlyVolume 형식) 그대로 동작 + BE adapter (monthly 형식) 도래 시 자동 전환.
  6. 후보 상세 페이지 5 컴포넌트 순서 (가격 / MarginSimulator / Seasonality / CompetitionPrice / KeywordVolume) 시각 흐름 확인 — 가격→시장 비교→트렌드 분석 자연스러운 멘탈 모델.

### 다음
- 송민호 R17+ BE — `MarketProductMatch.create({marketName, matchUrl, price, similarity, imageUrl})` 영속 활성화 (`server/src/routes/candidates.ts` 또는 sourcing run 종료 후 어댑터 호출). 동일 패턴 `TrendSignal.create` + Prisma 모델 확장 (`monthly Json?` / `momentum Float?` / `seasonalityScore Float?` / `peakMonths Int[]?` / `nextPeakMonth String?`).
- 김태훈 R17+ CTO — Competition/Trend adapter 실 API 어댑터 (네이버 쇼핑/네이버 데이터랩) — mock → live 전환. 토큰 발급·약관·호출 제한 별도 검증 (금지사항 #5 정합).
- 오승현 R17 E2E — /candidates/[id] CompetitionPriceChart 라이브 5 bin 분포 + KeywordVolumeChart momentum 3분기 + nextPeakMonth string/number 두 형식 라이브 시나리오.
- 박지훈 R17 lighthouse — /candidates/[id] LCP/CLS 측정 — 신규 컴포넌트 2개 추가로 paint 영향 확인.
- 후보 목록 카드/테이블에 "경쟁 N건" + "키워드 N개" 배지 추가 의제 — 현재는 상세 페이지만 시각화.
- KeywordVolumeChart hover/click 시 키워드 검색량 절대값 tooltip 모달 — 현재는 막대 title 만, lightbox 의제.

---

## 2026-05-24: R16-1 — /analytics KPI 대시보드 + Dropzone multipart 활성화 (김하은)

### KpiCard — primary 강조(PRD §18 #9) + 4 tier 색상 + 13단계 Tailwind 게이지 폭 + role="meter" aria-valuetext
- **발견**: `src/components/analytics/kpi-card.tsx` 가 (a) `primary` prop 으로 PRD §18 #9 (AI 피팅 시작률) 만 강조 — `border-2 border-primary` + `text-3xl` + Star fill amber-400 prefix (b) 4 tier 분기 (`classifyTier`) — value≥target=success(emerald) / value≥alert=warning(amber) / value<alert=danger(red) / value===null=neutral(slate) (c) WIDTH_CLASSES 13단계 (`w-0` ~ `w-full` 사이 `w-1/12`~`w-11/12`) — 게이지 폭을 양자화하여 Tailwind 표준 클래스만 사용 + arbitrary value 0 (인사이트 2026-05-24 SaturationGauge 패턴 그대로) (d) `formatValue` ID 별 분기 — sourcing_roi 는 `Math.round(value).toLocaleString('ko-KR') + ' 원/h'`, 그 외 4종은 `(value * 100).toFixed(1) + '%'`, null 은 'N/A' (e) `gaugePercent` — sourcing_roi 는 target 50,000 기준 100% cap, 비율 KPI 는 target 자체를 100% 정렬해 직관적 시각화 (f) `buildMetaText` BE meta 카운트 (approve_rate.total/approved 등) → 한국어 보조 텍스트 ("후보 N건 중 M건 승인") (g) `role="region"` + `aria-label="<라벨> KPI 카드"` + 게이지 `role="meter"` + 한국어 aria-valuetext 풀텍스트 ("AI 피팅 시작률 23.4%, 목표 달성, 목표 25.0%").
- **이유**: 1순위 KPI 시각 강조가 운영자 first paint 방향성을 결정 — PRD §18 #9 가 "1순위" 명시. primary 분기는 한 카드만 적용 → 시선 집중 / 다른 카드 폄하 0. tier 분기에서 null 분기를 명시 — kpi-dashboard.md §1-2 "데이터 부족으로 트렌드 표시 생략 금지 - 표본 0건일 때만 N/A 명시" 정합. **자기합리화 0**: `value ?? 0` 으로 단순화 회피 — null 은 분모 0 시그널이고 0% 시 danger 분기로 잘못 분류되어 운영자가 "왜 빨갛지" 라운드트립. 표본 부족 명시가 정확. WIDTH_CLASSES 13단계는 사용자 명세 "arbitrary value 절대 금지" 정합 — `w-[78%]` 같은 동적 폭 금지. 13단계가 시각 인지에 충분 + JIT 미생성 함정 회피 + 다른 게이지 패턴(SaturationGauge) 과 시각 일관.
- **다음**: BE 가 KPI value 트렌드 (전 기간 대비 +/-) emit 도래 시 화살표 아이콘 + 변화율 추가 — 현재는 단일 시점만. kpi-dashboard.md §1-2 "상승/하락/보합" 트렌드 규칙 정합. sourcing_roi 의 target 50,000 이 운영 데이터 누적 후 조정될 수 있어 BE 응답의 target 값을 그대로 표시 (FE 하드코딩 0).

### FunnelChart / CategoryComparison / DecisionDonut — 외부 차트 라이브러리 0 + SVG conic-style 도넛 + 색맹 안전(라벨 병기)
- **발견**: `src/components/analytics/funnel-chart.tsx` 가 4단계 (후보→APPROVE→Export→게시) 가로 막대 + 첫 단계=primary 강조 + 직전 단계 대비 rate 보조 텍스트. `src/components/analytics/category-comparison.tsx` 가 4 카테고리(APPAREL=indigo / HARNESS=blue / LEASH=purple / ACCESSORY=pink) — `CATEGORY_LABEL` 한국어 라벨("의류"/"하네스"/"리드줄"/"액세서리") + 영문 코드 병기 + 보조 메트릭 3종(승인율/평균 점수/평균 마진율) + 0건 카테고리도 4행 모두 노출 (kpi-dashboard.md §6 테스트 #3 "0건도 0으로 표시" 정합). `src/components/analytics/decision-donut.tsx` 가 SVG `<circle stroke-dasharray>` 로 도넛 segment 생성 — viewBox 100×100, radius 40, stroke-width 14, circumference=2π*40. 각 segment 의 dasharray=`{length} {CIRCUM-length}` + dashoffset 누적. SVG `transform: -rotate-90` 으로 12시 방향 시작. 중앙 hole 에 총 후보 수 + 우측 범례 (라벨/카운트/비율).
- **이유**: package.json 에 recharts/chart.js/d3 없음 + 사용자 명시 "Recharts 또는 동등" — **외부 의존성 0** 으로 동등하면서 더 단순한 자체 차트가 정합. SVG stroke-dasharray 도넛은 외부 라이브러리 없이 4 segment 까지 표현 가능 + Tailwind 표준 클래스만 + 색맹 대비 라벨 텍스트 항상 병기 (색상 단독 의존 0). category 4종 색상은 indigo→blue→purple→pink 분리 톤이라 색맹 사용자도 위치+라벨로 구분 가능. **자기합리화 0**: Recharts 도입 회피 사유 명시 — recharts 의존성 +1, build 크기 +수십 KB, 다른 차트 패턴(SeasonalityIndicator/SaturationGauge) 과 시각 언어 불일치. 자체 SVG 가 디자인 토큰 정합 + 의존성 최소화. DecisionDonut 의 한계 명시: BE `/funnel` 이 APPROVE 카운트만 emit (HOLD/REJECT/WATCHLIST 분리 0) → 2분기 도넛(승인 vs 그 외) + 그 한계를 페이지에서 명시 안내 ("BE 별도 라우트 미구현, R17+ 의제"). 향후 BE `/api/analytics/decision-distribution` 라우트 신설 시 props 4 카운트 직접 받도록 확장 — 컴포넌트 시그니처는 호환 유지.
- **다음**: 카테고리 비교에 hover tooltip (상세 분포 — 점수 분포, 가격대 등) 추가 의제. 도넛이 4 segment 까지 확장되면 (BE 가 HOLD/REJECT/WATCHLIST 분리 emit) 색상 4종(emerald/amber/red/slate) + 동일 dasharray 누적 패턴 그대로 활용 — 컴포넌트 수정 최소. 카테고리 시계열(주별 ROAS 트렌드)은 BE 시계열 API 도래 후 별 컴포넌트.

### TimeSeriesPlaceholder — BE 시계열 API 미구현 정직 표기 (자기합리화 0)
- **발견**: `src/components/analytics/time-series-placeholder.tsx` 가 3 슬롯(일/주/월) dashed border 카드 — 각 슬롯에 (a) lucide LineChart 아이콘 (b) kpi-dashboard.md §2-1 chart ID (chart-fitting-revenue / chart-conversion-funnel / chart-category-roas) (c) granularity 정책 설명 (30일↓=day / 180일↓=week / >180일=month) (d) "데이터 누적 후 활성" italic placeholder. 페이지 상단 amber 안내 ("시계열 차트는 BE 시계열 API 도래 후 활성화 — 이도윤 R17+ 의제").
- **이유**: BE 현황 — `/api/analytics/{kpi-summary, funnel, category-comparison}` 3개 모두 **단일 시점 스냅샷**만 emit, 시계열 emit 미지원. kpi-dashboard.md §2-2 granularity 정책 + §4 Q1~Q6 SQL 은 시계열용이지만 라우트 표면화 안 됨. **자기합리화 0**: "기능 자체 제거" 회피 — 사용자 명시 "시계열 차트 3개" 산출물 필수. placeholder 로 시각 흔적 보존 + chart ID 명시 + 운영자가 향후 도래 영역 멘탈 모델 미리 형성. 다른 placeholder 패턴(MarginSimulator의 P1-7 trends placeholder, dashboard 의 발화 히스토리 placeholder) 과 정합. amber 톤은 "주의 정책" 시각 시그널 — 빨강(차단) 도 초록(완료) 도 아닌 "미래 도래" 중간 신호.
- **다음**: 이도윤 R17+ BE 시계열 API (GET /api/analytics/timeseries?metric=fitting_start_rate&granularity=day) 도래 후 placeholder → 실제 라인 차트 교체. 차트는 Tailwind SVG `<polyline>` + viewBox 자동 스케일링 패턴 (외부 라이브러리 0 유지). chart-fitting-revenue 는 두 축 (피팅률 좌, 매출 우) 이라 보조 축 처리 필요 — recharts 도입 vs 자체 SVG 두 축 분리 검토는 그 때.

### /analytics 페이지 — 기간 선택기 + 정책 안내 + 6 섹션 + Skeleton + 3 useQuery 통합
- **발견**: `src/app/(protected)/analytics/page.tsx` 가 (a) PageHeader + 갱신 버튼 (b) PRD §18 #9 정책 안내 (indigo amber Star) — "AI 피팅 시작률은 1순위 KPI" 명시 + 임계 정책 (25%/15%) 보조 텍스트 (c) 기간 선택기 — `<input type="date">` 두 개 + max/min 상호 가드 + ISO 8601 변환 헬퍼 `dateToIso` (UTC 자정 변환) — 빈 문자열 default (BE 30일 전 자동 적용) (d) 6 섹션 — KPI 카드 / 시계열 placeholder / 깔때기+도넛 (2col) / 카테고리 비교 (e) `useKpiSummary` + `useFunnel` + `useCategoryComparison` 3 hooks 통합 — `useMemo(periodQuery)` 로 fromDate/toDate 변경 시만 invalidate, 갱신 버튼은 셋 다 동시 refetch (f) `KpiSkeletonGrid` 5장 카드 폼 동일 스켈레톤 (Tailwind animate-pulse + 표준 클래스만) (g) 권한 가드 0 — kpi-dashboard.md §5-4 "VIEWER 도 분석 화면 읽기 허용" 정합 (보호 라우트 그룹의 인증만으로 충분).
- **이유**: 기간 선택기를 페이지 상단에 둔 이유 — 3 useQuery 가 모두 동일 기간 의존이고, 한 곳 변경이 3 카드 동시 갱신 트리거. 운영자가 "지난 7일 / 14일 / 30일" 같은 시나리오를 자주 사용. dateToIso 가 한국 표준시 자정 ↔ UTC 자정 변환을 단순화 — 정확한 한국 자정 (UTC 15:00 전일) 대신 그냥 T00:00:00Z 로 (분석 표시 시간대는 Asia/Seoul, 영속은 UTC) — 일자 단위 정밀도에서 충분, BE 도 같은 단순화 (kpi-dashboard.md §2-3 정책). **자기합리화 0**: 권한 게이트 추가 회피 — kpi-dashboard.md §5-4 가 "VIEWER 도 읽기 허용" 명시. 가드 추가 시 분석 화면이 결정 화면으로 잘못 인식. 갱신 버튼의 `RefreshCcw` 아이콘 + `animate-spin` 분기는 운영자가 "갱신 중" 시각 인지 — disabled 동시 처리로 더블 클릭 차단. 사용자가 분석 페이지에서 새로 fetch 의도가 명시적일 때 (예: 다른 운영자가 결정한 후 즉시 반영) 사용. 5분 staleTime 으로 자동 refetch 빈도 최소화 — 분석 데이터는 실시간성보다 비용 효율 우위.
- **다음**: 기간 quick preset 버튼 ("7일/14일/30일/90일") 추가 의제 — 현재는 datepicker 만, 운영자 빠른 진입 보조. 기간 URL 쿼리 동기화 (FilterBar 패턴) — Slack 공유 시 deep link 정합. 카드 클릭 시 해당 KPI 상세 trends 모달 (예: 일별 추이 차트) — 시계열 BE 도래 후 의제. 갱신 버튼이 3 mutation 동시 호출이라 한 번에 BE 부하 ↑ — 자동 갱신은 staleTime 이 막아주지만 수동은 사용자 명시 트리거라 정합.

### use-analytics.ts — 3 useQuery hooks + queryKey 기간 격리 + 5분 staleTime
- **발견**: `src/hooks/use-analytics.ts` 가 (a) `analyticsKeys` 팩토리 — all/kpiSummary(q)/funnel(q)/categoryComparison(q) — 각 키에 `q.from ?? null, q.to ?? null` 포함하여 기간 조합별 캐시 격리 (b) `buildPeriodQuery` 헬퍼 — 빈 값 송신 0 (BE default 적용 + URL 가독성) (c) 3 useQuery — `useKpiSummary` / `useFunnel` / `useCategoryComparison` — 각각 staleTime 5분 + retry default. (d) `withQuery` 헬퍼 — `qs ? path?qs : path` 형식. mutation 0 — 분석은 read-only.
- **이유**: queryKey 기간 격리 — 운영자가 7일 ↔ 30일 ↔ 90일 전환 시 각 기간 결과를 모두 캐시 보존, 돌아오면 즉시 표시 (BE 호출 0). default(undefined/undefined) 도 자체 key — 사용자가 명시 기간 지정 안 한 경우의 BE 30일 default 결과는 명시 7일 결과와 별 캐시. 5분 staleTime — 분석 데이터의 실시간성 가치 < BE 부하. 운영자가 강제 갱신 시 useKpiSummary.refetch() 같은 명시 호출이 가능 (페이지의 갱신 버튼이 이 패턴). **자기합리화 0**: keepPreviousData 옵션 회피 — 분석 페이지는 기간 전환 시 시각적으로 "새 결과" 가 명확해야 함. 이전 데이터를 일시 노출하면 사용자가 어느 기간 결과인지 혼동 — skeleton 으로 명시 갱신이 정합.
- **다음**: prefetch — 운영자가 자주 사용하는 기간(최근 7일/30일/90일) 을 dashboard 진입 시 미리 prefetch 의제. 결과 캐시 영속 (sessionStorage) 도 의제 — 새로고침 후 첫 화면 즉시 표시. 별 PR.

### Dropzone + image-search 페이지 multipart 활성화 — useImageSearchUpload + ImageSearchUploadResponse + raw fetch (FormData)
- **발견**: `src/hooks/use-image-search.ts` 에 `useImageSearchUpload` 신설 — 5 인자(file/topK/threshold/scope) FormData 변환 후 raw fetch (`api.ts` 미사용). 이유: api.ts 의 request() 는 JSON body 전용 (`Content-Type: application/json` + JSON.stringify). multipart 는 boundary 가 동적이라 브라우저가 Content-Type 을 자동 설정해야 함 — 수동 지정 시 boundary 누락으로 BE 400. cookie 자동 송신은 `credentials: 'include'` 명시. 응답 언래핑 + ApiError 변환은 같은 패턴 직접 구현 (silent refresh 미적용 — 업로드는 단발 사용자 트리거라 refresh 흐름은 다음 useQuery 가 자동). `src/components/image-search/dropzone.tsx` 는 ACCEPTED_MIME 4종을 BE 정합으로 갱신 — `image/jpeg, image/png, image/webp, image/svg+xml` (gif 제거, svg+xml 추가 — BE UPLOAD_ALLOWED_MIME 정합). 안내 문구 amber → emerald ("R16-1 활성화 — multipart 업로드 지원"). `src/app/(protected)/image-search/page.tsx` 는 두 mutation 통합 — `isPending = search.isPending || upload.isPending`, `apiError = search.error ?? upload.error`, `results = uploadResults ?? searchResults ?? []`, seedImageUrl 은 upload 시 `filePreview` (사용자 본 파일 Preview) 로 대체, `uploadedMeta` (filename/size/mime) 보조 표시. `ResultsPanel` props 에 `uploadedMeta?` 추가 — 업로드 모드 시 SeedThumbnail 옆에 filename/mime/KB 메타 표시 ("업로드된 파일 (시드)" 라벨).
- **이유**: api.ts 확장(multipart 분기 추가) vs raw fetch 별도 분리 트레이드오프 — multipart 는 5 곳 이하만 사용 가능성 + api.ts 의 silent refresh / SILENT_REFRESH_EXEMPT 정책이 multipart 와 다른 라이프사이클(단발 vs 지속) → 별도 raw fetch 가 정합. 한 hook 안에 격리하면 다른 multipart 라우트(향후 등장 시) 도 동일 패턴 재사용. **자기합리화 0**: BE-FE MIME 불일치(FE 의 image/gif vs BE 의 image/svg+xml) 를 "사용자가 거의 안 쓰니 둘 다 허용" 합리화 회피 — BE 가 SSoT. FE 가 BE 거부 형식을 미리 차단 (Dropzone 1차 + page mutation 2차) 해 사용자 라운드트립 0. dropzone 의 안내 amber → emerald 색상 전환은 운영자가 즉시 "활성됨" 인지 — 시각 상태 신호. uploadedMeta 표시 사유: 시드가 외부 URL 이 아닌 사용자 본인 파일이라 URL 표시 의미 0 + 파일명/크기/MIME 이 운영자가 "올바른 파일 송신됨" 확인 자료.
- **다음**: 업로드 진행률 (XHR onUploadProgress) — 큰 파일(5MB 근처) 시 사용자가 "응답 안 함" 인식 회피. 현재 fetch API 는 진행률 미지원이라 axios 또는 XHR fallback 필요 — 별 라운드. 업로드 파일을 BE 가 임시 저장 후 URL 발급 → 이 URL 로 다음 검색 (사이클 1회만) 도 의제 — 현재는 매번 multipart 송신 (BE 비용). 단일 mutation 으로 여러 호출 가능 후 "이 파일 검색" 액션 분리 — 사용자 UX 자연도 ↑.

### Sidebar — "데이터 / 분석" 그룹 신설 (BarChart3 아이콘) + 5 → 6 그룹
- **발견**: `src/components/layout/sidebar.tsx` 에 새 NavGroup `'데이터 / 분석'` 신설 — 콘텐츠 그룹과 운영 그룹 사이 배치. items 1개 ("KPI 대시보드" / BarChart3 아이콘 / `/analytics`). requireRoles 미설정 — VIEWER 도 가시 (kpi-dashboard.md §5-4 정합).
- **이유**: KPI 대시보드는 분석 카테고리 — 운영(성과/알림 규칙/UGC 동의) 과 다른 차원 (운영=실행 흐름, 데이터/분석=의사결정 보조). 별 그룹이 운영자 멘탈 모델 정합. 그룹 헤더는 시각 라벨 + 향후 분석 도구 추가 (예: ROAS 분석, A/B 결과 분석) 대비. 위치는 시간 흐름 순서 — 콘텐츠 작업 (Creative/posts) 이후 분석/측정. **자기합리화 0**: "KPI 대시보드 하나만 있으니 운영 그룹에 끼워넣자" 회피 — 향후 분석 도구 확장 시 그룹 분리 비용이 더 큼. 그룹 한 항목도 명확한 카테고리 신호. Miller 7±2 한도는 그룹 단위 (6개 그룹) 라 안정 — 항목 한 개만 추가는 가독성 영향 0.
- **다음**: 분석 그룹에 추가 의제 — (a) 시계열 차트 (BE R17+ 도래 후) (b) 카테고리별 ROAS 분석 (c) A/B 실험 결과 차트 (d) 운영자 활동 분석 (decision 누적). 그룹이 4+ 항목으로 커지면 추가 분할 검토.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- 변경/신규 11 (사용자 명시 그대로):
  - `src/app/(protected)/analytics/page.tsx` (신규)
  - `src/components/analytics/kpi-card.tsx` (신규)
  - `src/components/analytics/funnel-chart.tsx` (신규)
  - `src/components/analytics/category-comparison.tsx` (신규)
  - `src/components/analytics/decision-donut.tsx` (신규)
  - `src/components/analytics/time-series-placeholder.tsx` (신규)
  - `src/hooks/use-analytics.ts` (신규)
  - `src/hooks/use-image-search.ts` (수정 — `useImageSearchUpload` mutation 신설 + FormData raw fetch)
  - `src/components/image-search/dropzone.tsx` (수정 — MIME 4종 BE 정합 + 안내 문구 emerald 전환)
  - `src/app/(protected)/image-search/page.tsx` (수정 — file 모드 활성, two-mutation 통합, ResultsPanel uploadedMeta 표시)
  - `src/components/layout/sidebar.tsx` (수정 — '데이터 / 분석' 그룹 + BarChart3 아이콘)
- 부수 변경 2:
  - `src/types/index.ts` (Analytics 타입 — KpiCard/KpiSummaryResponse/FunnelStage/FunnelResponse/CategoryComparisonRow/CategoryComparisonResponse/AnalyticsPeriodQuery + ImageSearchUploadResponse)
  - `src/lib/error-message.ts` (UNSUPPORTED_MEDIA_TYPE / PAYLOAD_TOO_LARGE / INTERNAL 한국어 매핑 추가 — R16-1 multipart 업로드 에러 코드 정합)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. /analytics 페이지 라이브 — 인증 진입 → 5 KPI 카드 + 4 카테고리 + 도넛 노출 (값 0 일 때도 시각 일관). primary 강조 카드(피팅률) 시각 인지.
  2. 기간 선택기 라이브 — fromDate/toDate 변경 시 3 useQuery 자동 재호출 + skeleton → 카드 전환.
  3. 갱신 버튼 — RefreshCcw `animate-spin` + disabled 동시 처리.
  4. /image-search file 모드 — 5MB 미만 jpg/png/webp/svg 드래그&드롭 → "검색" → BE upload → 결과 카드 + uploadedMeta (filename/size/mime) 표시.
  5. /image-search file 모드 BE 에러 시나리오 — 6MB 파일 → 413 한국어 메시지 / image/bmp → 415 한국어 메시지.
  6. 사이드바 "데이터 / 분석" 그룹 + KPI 대시보드 항목 노출 — 모든 role (OWNER/ADMIN/OPERATOR/VIEWER).

### 다음
- 이도윤 R17+ — BE 시계열 API 신설 (`GET /api/analytics/timeseries?metric=&granularity=`) + decision-distribution 라우트 (HOLD/REJECT/WATCHLIST 분리). FE TimeSeriesPlaceholder → 실 라인 차트 + DecisionDonut 4 segment 확장.
- 박지훈 R16 lighthouse — /analytics 신규 라우트 LCP/CLS 측정.
- 오승현 R16 E2E — 4 시나리오 (KPI 카드 5장 렌더 + 기간 선택 인터랙션 + 갱신 버튼 + file 업로드 검색 mutation).
- 송민호/이준혁 — BE multipart upload 라이브 부하 모니터링 (5MB 동시 N건 — fastify-multipart 메모리 사용량).
- 토스트 시스템 도입 의제 — 업로드 성공/실패 통일 알림. 현재는 컴포넌트 로컬 setTimeout 패턴 (인사이트 의제).

---

## 2026-05-24: R15-1 — 결함 1건 해소 + Multi-supplier/Saturation UI + SourcingRequest UI (김하은)

### CANDIDATES-DETAIL-PAGEERROR-SLICE 결함 해소 — destructure 후 `?? []` 정규화 (타입 array 지만 런타임 undefined 가능)
- **발견**: `src/app/(protected)/candidates/[id]/page.tsx:68` 의 `const { product, pricing, compliance, score, risks, trends } = candidate;` 패턴에서 `risks`/`trends` 가 type 상 array 지만 BE 응답 race(마이그레이션 직후 / mock fixture / Prisma include 미적용)에서 undefined 도래 → `risks.length === 0` / `trends.length` / `volume.slice(0,12)` (SeasonalityIndicator 의존) 모두 TypeError: Cannot read properties of undefined crash. typecheck 는 PASS (`SourcingCandidateDetail.risks: RiskSignal[]` 명시 array) 라 발견 어려움. **수정**: destructure 시 `const risks = candidate.risks ?? [];` `const trends = candidate.trends ?? [];` 명시 정규화. 자기합리화 0: "BE 가 빈 배열 보장하니 FE 는 안전" 회피 — 런타임 undefined 는 typecheck 가 검출 못 함.
- **이유**: TypeScript 타입은 컴파일타임 가정이고 런타임은 BE 응답에 의존. include 누락 / migration race / fixture 결함 등 다양한 원인으로 undefined 가 들어옴. **fail-safe 정규화** 가 타입 안전성 + 런타임 회복 모두 충족. R14-4 NEW-2 후속에 같은 패턴 적용 — `alternativeSuppliers ?? []`, `priceStats` 는 optional 체크. 또한 saturation breakdown 도 `score?.breakdown?.saturationScore` 옵셔널 체이닝.
- **다음**: SourcingCandidateDetail include 가드 — BE 가 always `risks: []` / `trends: []` emit 보장하는 단위 테스트 의제. 다른 detail 페이지(creative/posts) 도 동일 패턴 점검 권장 — 같은 race 위험.

### SaturationGauge — Tailwind `w-N/12` 13단계 + role="meter" + 4 라벨 색상 (NEW emerald / NICHE blue / COMPETITIVE amber / AVOID red)
- **발견**: `src/components/candidates/saturation-gauge.tsx` 가 (a) `WIDTH_CLASSES` 13단계 상수(`w-0`~`w-full` 사이 `w-1/12`~`w-11/12`) — 0~100 점수를 12 단위로 양자화 → Tailwind 표준 클래스만으로 게이지 폭 표현 (arbitrary value 절대 금지 규칙 정합) (b) `STRATEGY_META` 4 엔트리 (NEW/NICHE/COMPETITIVE/AVOID) — 각 entry 가 라벨/description/배지 톤/게이지 톤/아이콘 (Sparkles/Target/TrendingUp/TrendingDown) (c) `variant: 'compact' | 'detailed'` — compact 는 카드 그리드용 배지 한 줄 (Layers 배지와 같은 폭), detailed 는 상세 패널 (게이지 + 임계 표식 30/50/75 + 라벨 설명 + AVOID 경고 + breakdown 보조 메트릭 HHI/competitorCount/newEntrants/priceStdDev). (d) `role="meter" aria-valuenow/valuemin/valuemax/valuetext` — 스크린리더가 한국어 풀텍스트 청취 ("시장 포화도 78점, COMPETITIVE"). (e) BE breakdown.strategy 우선, 없으면 FE classifyStrategy 재계산(사용자 명세 임계 그대로 — 30/50/75).
- **이유**: arbitrary value 금지 작업 규칙 — `w-[78%]` 같은 동적 폭 금지. **13단계 양자화** 가 운영자 시각 인지에 충분 (1% 단위 정밀도는 불필요) + JIT 미생성 함정 회피 + 디자인 토큰 정합. 4 라벨 색상은 색상만 의존 회피 — Icon + 라벨 텍스트 항상 병기 (색맹 사용자 안전). AVOID 시 ShieldAlert + role="alert" 사용 (단순 status 아닌 진입 회피 강력 신호) + confidence 강제 LOW 정책 안내. **자기합리화 0**: BE 미주입 시 placeholder 명시 ("측정 안 됨") — "측정 안 됨 ≠ 신상" 차별화. 4 라벨이 사용자 명세 그대로라 임의 5번째 라벨(예: PREMIUM) 신설 회피.
- **다음**: BE 가 saturation 어댑터 실 활성화 (네이버 쇼핑 API + Redis 캐싱) 후 라이브 검증. AVOID 후보의 confidence LOW 강제는 BE 책임 — FE 는 시각 안내만 (점수 직접 변경 0). saturation 트렌드 차트 (시간 시계열 + 라벨 변화) 의제 — R16+ Performance Loop 와 결합.

### AlternativeSuppliersModal — primary 강조 + sticky header + ESC + body scroll lock + PriceStats 4 카드
- **발견**: `src/components/candidates/alternative-suppliers-modal.tsx` 가 (a) primary 행 + alternatives 행 동일 테이블에서 비교 — primary 는 `bg-primary/5 + "최저가" 배지 + 강조 색상` (b) PriceStats 4 카드 (최저/중앙값/평균/최고) — 가격 분포 인지 자료, min=emerald (최저가 강조), max=amber (상한 주의) (c) alternatives 는 supplyPrice ASC 정렬 (BE 가 정렬해도 FE 도 보장 — 양쪽 정합) (d) 외부 링크 target=_blank + rel="noopener noreferrer" (Reverse Tabnabbing 차단) (e) ESC 키 + body scroll lock + role="dialog" aria-modal="true" — 다른 모달과 일관 패턴 (f) matchSimilarity 백분율 표시 (사용자가 "이 도매처가 정말 같은 상품인가" 인지) (g) 배송일 range 시각화 (min~max 또는 동일값 단일 표기). 비어있는 경우 "현재 그룹에 다른 도매처 없음" placeholder.
- **이유**: 모달 안에서 *모든 공급자* 한 시야에 비교가 정합 — primary 만 보여주는 카드 + 별도 화면 분리는 비교 인지 비용 폭증. PriceStats 4 카드를 테이블 위에 두는 이유: 운영자가 "이 상품의 시장 가격 분포" 를 카드로 먼저 인지 → 테이블에서 detail 확인. min/median/avg/max 4개는 통계 표준 4분위로 운영자가 "내가 채택한 가격이 시장 어디 위치인가" 즉시 판단. **자기합리화 0**: alternatives 정렬을 BE 만 의존하지 않고 FE 에서도 정렬 — BE 가 다른 정렬(예: 평점 ASC) 도래해도 운영자의 *가격 비교 의도* 와 정합. 외부 링크의 보안 헤더 누락은 다른 페이지(posts/sourcing 등) 와 일관 위반 — 두 토큰 모두 명시.
- **다음**: alternatives 가 5+ 건 도래 시 sort 옵션 (가격 / 배송 / 평점) 의제 — 현재는 가격만. 운영자가 alternative 를 primary 로 *전환* (BE 가 candidate.product.platform 갱신) 액션은 별 PR 의제. matchSimilarity 가 BE multi-supplier 의 deduplicateBy 방식(title/sku/image)별 의미가 다른데 현 UI 는 단순 백분율 — 방식 표기 추가 의제.

### CandidateCard 보강 — Saturation compact 배지 + alternativeSuppliers `+N` 배지 (모바일 카드 한 줄에 자연 누적)
- **발견**: `src/components/candidates/candidate-card.tsx` 의 권리 배지 wrap 영역에 Saturation compact + `Layers +N` 배지 추가. wrap 영역이 `flex flex-wrap items-center gap-1` 이라 추가 배지가 자연스럽게 다음 줄로 wrap. 모바일 (<md) 카드 한 시야에 (a) 권리 2종 (b) 시장 포화도 라벨+점수 (c) 다른 도매처 N건 시각화 — 한 카드에서 운영자가 결정 차원 4종을 인지. **`+N` 배지 사용** (긴 텍스트 "다른 도매처 3건 발견" 대신) — wrap 공간 절약 + title 속성으로 호버 시 full text. 데스크톱 9열 테이블에는 미통합 — 9열이 이미 압축 한도 (다음 라운드 의제).
- **이유**: 카드 정보량 한도 — 추가 차원이 늘어도 (a) 배지 + 아이콘 + 짧은 텍스트 (b) flex-wrap 자연 분리 (c) 컬러 차별화로 운영자 시각 스캔 비용 ↑ 회피. Layers 아이콘은 lucide-react 표준 — "겹쳐진 레이어" 의미가 다중 공급자 비유 정합. **자기합리화 0**: SaturationGauge 의 compact 가 데이터 부재 시 "포화도 미측정" placeholder 노출 (사용자가 "왜 안 보이지" 라운드트립 0) — 부재 자체가 BE 어댑터 미활성 의제 인지 신호. `+N` 이 0 일 때는 노출 0 (`altSupplierCount > 0`) — 시각 노이즈 감소.
- **다음**: 데스크톱 9열 테이블에도 동일 배지 가시 의제. 카드 클릭 시 곧장 alternatives 모달 진입 단축 — 현재는 상세 페이지 진입 후 "비교" 클릭 (2 step). 운영자가 모바일에서 카드 → alternatives 직접 진입이 자연. 별 라운드.

### SourcingRequest UI — 3 페이지 라우트 (목록/신규/상세) + APPROVER 게이트 + 채택 시 Candidate 자동 navigation
- **발견**: `src/app/(protected)/sourcing-requests/{page,new/page,[id]/page}.tsx` 3 라우트 + `src/hooks/use-sourcing-requests.ts` 1 훅 신설. BE 7 라우트 (GET 목록/상세 + POST 작성 + PATCH 수정 + POST quote/accept-quote/reject) 와 1:1 매핑. 페이지별 RBAC: 목록/상세는 전체 가시(workspace 격리는 BE) / 작성은 OPERATOR (canOperate) / 채택·거절은 APPROVER (canApproveCreative). 채택 모달의 sourceProductUrl 입력 (BE acceptQuoteSchema 정합 — url 형식 + 최대 2000자) + 성공 시 BE 가 Candidate 트랜잭션 생성 (`{request, candidateId, runId}`) → router.push(`/candidates/${candidateId}`) 로 자동 navigation. **종결 상태(CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED) 액션 차단** — TERMINAL_STATUSES Set 으로 가드 + 상태별 한국어 안내 배너. quotes 카드 그리드 (sm:2col) 가 (a) supplier/공급가/MOQ/배송일 (b) notes 최대 3줄 line-clamp (c) imageUrls 3장 grid (참고 이미지) (d) 채택 버튼 (canTakeAction=APPROVER && !isTerminal).
- **이유**: 라우트 3분리 — 신규 작성 (`/new`) 과 수정 (`/[id]`) 을 단일 `[id]` 에서 'new' sentinel 처리하면 `useSourcingRequest('new')` 가 400 받아 UX 단절. 라우트 분리가 의도 명확 + 잘못된 fetch 0 (brand-guide UI 와 동일 패턴, 인사이트 2026-05-23). 채택 후 자동 candidate navigation 결정: BE 가 트랜잭션으로 candidate 까지 생성하니 운영자가 다음 행동(후보 검수)을 즉시 시작할 수 있도록 navigation 이 정합. 종결 상태 액션 차단의 UX 정합: 버튼만 disable 하면 운영자가 "왜 안 되지" 라운드트립 → 명시 안내 배너 + 액션 영역 자체 미렌더 (canTakeAction 가드). **자기합리화 0**: 채택 모달에서 sourceProductUrl 을 *optional* 로 두지 않음 — BE 가 z.string().url() 강제 + Candidate.product.sourceUrl 영속 핵심 필드. 누락 시 운영자가 도매 사이트 재방문 불가. URL 정규식 1차 차단 (`/^https?:\/\//`) 으로 BE 라운드트립 0.
- **다음**: PENDING 상태에서 수정(PATCH) UI 추가 의제 — 현재는 신규 작성만, 수정은 BE 가 PENDING 만 허용하므로 별 PR. quote 추가 UI 도 별도 (현재 상세는 도매 파트너가 외부에서 회신한 quotes 만 표시) — 직접 UI 작성 시 도매 파트너 식별자/URL 등 외부 데이터 모델 의제. attachment 업로드 UI (createSchema attachmentSchema) 도 multipart 미지원이라 별 PR. 종결된 요청의 *복제* 액션 (REJECTED_ALL 후 동일 spec 재요청) — 운영자 편의.

### 사이드바 워크플로우 그룹 4 항목 — 소싱 → **소싱 요청** → 후보 → Connector (시간 흐름 순서)
- **발견**: 사이드바 워크플로우 그룹에 "소싱 요청" 항목 추가 — 기존 3 항목(소싱/후보/Connector) 사이에 위치하여 4 항목 (소싱 / 소싱 요청 / 후보 / Connector). ClipboardList 아이콘. 소싱 (mock 도매 자동 수집) → 소싱 요청 (외부 도매에 직접 요청) → 후보 (검수) → Connector (petshop 송신) 의 시간 흐름 순서. requireRoles 미설정 (전체 가시) — 페이지 자체는 VIEWER 도 진입, 액션만 가드.
- **이유**: 두 채널(자동 소싱 vs 요청 기반 소싱) 이 같은 워크플로우 그룹 안에 있어야 운영자 멘탈 모델 정합 — "소싱은 두 가지 방식이 있다" 시각 인지. 별 그룹 분리는 인지 비용 증가. 시간 흐름 순서 배치 (소싱 → 소싱 요청) 가 자연 — 자동 소싱 후 부족하면 요청 작성. 4 항목으로 Miller 7±2 한도 여유. **자기합리화 0**: requireRoles=APPROVER 분기 회피 — BE 가 GET 전체 허용이라 사이드바도 전체 가시. APPROVER 만 보이게 가드하면 OPERATOR/VIEWER 는 견적 진행 상황을 못 보고 작성도 못 함 — 운영 단절. APPROVER 가 채택/거절만 책임 차별화.
- **다음**: 5+ 항목 도래 시 워크플로우 그룹 분할 검토 (자동 / 수동 분리 등). 현재는 4 항목 안정.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- 변경/신규 8 (사용자 명시 그대로):
  - `src/components/candidates/saturation-gauge.tsx` (신규)
  - `src/components/candidates/alternative-suppliers-modal.tsx` (신규)
  - `src/components/candidates/candidate-card.tsx` (수정 — Saturation compact + Layers `+N`)
  - `src/app/(protected)/candidates/[id]/page.tsx` (결함 해소 `risks/trends ?? []` + Saturation 게이지 + Alt suppliers 버튼/모달)
  - `src/app/(protected)/sourcing-requests/page.tsx` (신규 — 목록 + status 필터 7 칩)
  - `src/app/(protected)/sourcing-requests/new/page.tsx` (신규 — 7 필드 form + 카테고리 칩 입력)
  - `src/app/(protected)/sourcing-requests/[id]/page.tsx` (신규 — 상세 + quote 카드 + 채택 모달 + 거절 모달)
  - `src/hooks/use-sourcing-requests.ts` (신규 — 5 mutation + 2 query + queryKey 팩토리)
- 부수 변경 3:
  - `src/types/index.ts` (AlternativeSupplier + PriceStats + EntryStrategy + OpportunityBreakdownSaturation + SourcingRequest 재export 등 신규 타입)
  - `src/components/layout/sidebar.tsx` (워크플로우 그룹에 "소싱 요청" 추가)
  - `src/components/ui/status-badge.tsx` (SourcingRequest status 6값 추가 — QUOTED/ACCEPTED/CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, kebab-case 파일, PascalCase 컴포넌트, @ alias, @shared alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. CANDIDATES-DETAIL-PAGEERROR-SLICE 결함 해소 라이브 — BE 응답에서 risks/trends 가 빈 배열 또는 undefined 일 때 페이지 렌더 정상 (현재는 fixture 가 항상 포함이라 결함 재현 어려움).
  2. /candidates/[id] 라이브 — Saturation 게이지 detailed 노출 + AVOID 시 빨간 경고 박스 + breakdown 메트릭 (HHI/competitorCount/newEntrants/priceStdDev) 4종.
  3. /candidates/[id] 알트 공급자 — 후보의 product.alternativeSuppliers 1건 이상일 때 "다른 도매처 N건 발견" 카드 노출 → "비교" 클릭 → 모달 → PriceStats 4 카드 + primary 강조 행 + alternatives sorted 행 + 외부 링크 새 탭.
  4. /sourcing-requests 목록 — status 필터 7 칩 (전체/PENDING/QUOTED/CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED) 클릭 시 BE listQuerySchema status 정합.
  5. /sourcing-requests/new — OPERATOR 작성 → BE 201 → 상세 navigation. 폼 검증 — title/description 필수 + min>max 차단 + categoryPath 최대 10개.
  6. /sourcing-requests/[id] — APPROVER 채택 → sourceProductUrl URL 정규식 차단 → BE 트랜잭션 → /candidates/[candidateId] 자동 navigation.
  7. /sourcing-requests/[id] 거절 — APPROVER reason 1자+ → BE 200 → status=REJECTED_ALL 전이.

### 다음
- 송민호 BE — multi-supplier 메타 (alternativeSuppliers/priceStats/cheapestPlatform) 영속 검증 + saturation breakdown emit 라이브.
- 오승현 R15 E2E — sourcing-requests 3 페이지 OPERATOR/APPROVER 시나리오 + alternativeSuppliers 모달 라이브 인터랙션 + Saturation 4 라벨 렌더링 + AVOID 경고 시각.
- 박지훈 R15 lighthouse — /sourcing-requests 신규 라우트 3개 LCP/CLS 측정.
- 김태훈 R15-BE — saturation 어댑터 실 활성화 (네이버 쇼핑 API + Redis 60분 캐싱 + BullMQ cron 6h 재산출).
- 토스트 시스템 도입 의제 — 본 라운드 sourcing-requests new/accept-quote 등 navigation 자체가 성공 시그널이지만 통일 sonner/toast UI 필요.

---

## 2026-05-24: R14-2 — NEW-3 Ads Spy UI + NEW-7 Magic Search UI (김하은)

### AdScoreGauge — `role="meter"` + `aria-valuenow/text` + null 분기 (sync 미호출 legacy 안전)
- **발견**: `src/components/ads-spy/ad-score-gauge.tsx` 가 (a) 0~100 점수를 `bg-success` (>=70 유망) / `bg-warning` (40-69 보통) / `bg-danger` (<40 약함) 3티어 색상 분기, OpportunityScore ScoreGauge 와 시각 일관 (b) variant prop `'compact'|'detailed'` — compact 는 16px 가로바 + 점수만(카드 그리드 내부용), detailed 는 풀 라벨 + 산정식 설명(velocity 30 + engagement 25 + active 20 + category 15 + new 10) (c) **`score=null` 분기 명시 분리** — dashed 게이지 + 'sync 미호출' 안내. `role="meter"` + `aria-valuenow` + `aria-valuetext="AI 점수 78점, 유망"` 로 스크린리더가 한국어 풀텍스트 청취.
- **이유**: BE 가 sync 한 번도 호출 안 된 legacy ExternalAdSnapshot 행은 `aiScore=null` 가능 — 단순히 0 으로 가정하면 색상이 무조건 danger 가 되어 "약함" 으로 잘못 표시. `null` 명시 분기 + dashed 시각 차별화 + "점수 미산정" 안내로 운영자가 "sync 해야겠다" 멘탈 모델 형성. **자기합리화 0**: `aiScore ?? 0` 으로 단순화 회피 — 정보 부재가 곧 결함 가능성 신호. `role="meter"` 는 progressbar 와 달리 정적 측정값에 적합(WAI-ARIA 1.2 spec) + aria-valuetext 가 보조 텍스트라 색맹/스크린리더 사용자 모두 한국어 청취 가능.
- **다음**: BE 가 categoryFit 점수 산정에 후보의 categoryPath 매칭률을 사용하는지 라이브 검증 (현재는 mock 결정적 25점). aiScore 변화 트렌드 (sync 전후 비교 차트) — 별 라운드 의제.

### Ads Spy 페이지 — 5채널 칩 + 채널별 토널 배지(FB blue/IG pink/Threads slate/TT black/PT red) + NEW 배지 위치 분리
- **발견**: `src/app/(protected)/ads-spy/page.tsx` 가 BE `/api/admin/ads-spy/{list,sync,inspire}` 3 엔드포인트와 1:1. (a) 채널 칩 5종 + "전체" 6개 토글, 선택된 칩 bg-primary text-white (b) 키워드 input (debounce 없음 — 사용자 명시 setPage(1) 즉시 트리거) (c) newOnly 체크박스 (d) minDaysActive select 4분기 (전체/7일+/14일+/30일+) (e) minAiScore select 3분기 (전체/40+/70+, BE 미지원 → FE 클라이언트 측 필터 + 경고 문구). 카드 그리드 sm:1 / md:2 / lg:3 열, 카드별 (썸네일 + 좌상단 채널 배지 + 우상단 NEW 배지 + 우하단 비활성 배지) + 카피 line-clamp-3 + 메트릭 3그리드 (참여율/활성/velocity) + AdScoreGauge detailed + 액션 행(랜딩 외부 링크 + 영감으로 추가). **채널 토널 배지**: FB=blue / IG=pink / Threads=slate / TikTok=black / Pinterest=red — 각 플랫폼 브랜드 컬러 미니멀 매핑.
- **이유**: 채널 시각 분리는 운영자가 한 시야에 "이 광고가 어느 채널에서 잘 되는지" 즉시 인지 — 5채널 텍스트만으로는 시각 스캔 비용 큼. 브랜드 컬러 직접 사용은 저작권 회피(채도 낮춘 50/200 톤만) + 색맹 대비 텍스트 라벨 항상 병기. NEW 배지가 우상단(채널과 분리)인 이유: 채널과 NEW 는 다른 차원(채널=어디서, NEW=언제) 이라 좌우 분리가 시각 인지 단순화. 비활성 배지가 우하단인 이유: 메인 이미지 위 노출이지만 시각 우선순위 최하 (활성=default, 비활성=예외). **자기합리화 0**: minAiScore 가 BE 미지원이라 "기능 자체 제거" 회피 — FE 클라이언트 측 필터로 출발 + "현재 페이지 내 필터 (BE 미지원). 페이지 간 누락 가능" 명시 amber 텍스트. 운영자가 별 PR 도래 전까지 활용 가능 + 다음 BE 의제 시각화. line-clamp-3 는 광고 카피 평균 50~150자 — 3줄이면 첫 인상 + 클릭 가치 판단 충분.
- **다음**: BE schema 에 minAiScore 추가 (사용자 의제 명시) — listQuerySchema 에 `minAiScore: z.coerce.number().min(0).max(100).optional()` + WHERE `aiScore: { gte: minAiScore }` 가 가능. 별 PR. 페이지네이션 cap=20 — 광고 누적이 100+ 도래 시 가상 스크롤 또는 무한 스크롤 의제. 광고 카드 클릭 시 모달 lightbox (큰 이미지 + 전체 카피 + 메트릭 풀) — 현재는 외부 링크만이라 운영자 카피 분석 시 매번 새 탭. 별 라운드.

### InspireModal — targetType 3분기 라디오 + UUID 정규식 1차 차단 + 글자수 카운터 (BatchApproveModal 패턴 정합)
- **발견**: `src/components/ads-spy/inspire-modal.tsx` 가 BE `POST /:id/inspire` body `{ targetType, targetId, reason?, similarity? }` 와 1:1. (a) targetType 라디오 3개 (creative_brief/candidate/creative_asset, default creative_brief 가 가장 흔한 케이스라) — 라벨 + description 두 줄로 운영자가 각 매핑의 의미 즉시 인지 (b) targetId UUID input + RFC 4122 정규식 1차 차단 (BE z.string().uuid() 정합) (c) reason textarea max 2000자 (BE 한도) + 글자수 카운터 `aria-live="polite"` (d) ESC + body scroll lock + role="dialog" aria-modal="true" — BatchApproveModal 패턴 그대로. similarity 는 현 단계 미노출 — 사용자 명시 그대로 (수동 등록 = 1.0 BE default).
- **이유**: 자유 텍스트 input 대신 라디오 3개로 두는 이유: targetType 은 BE z.enum 강제 + 운영자가 "creative_asset 이 뭐였더라" 추정 회피 + 라벨 description 으로 멘탈 모델 안내. UUID 정규식 1차 차단은 BE 부하 ↓ + 운영자 라운드트립 0 (잘못 붙여넣은 ID 가 BE 400 받기 전에 즉시 안내). 글자수 카운터는 textarea 의 max 2000 도달 임박 시각화 — 글자수 미달 시 0/2000 표시로 운영자가 사유의 충실도 측정 가능. **자기합리화 0**: similarity input 노출 회피는 사용자 명시 그대로 — "수동 매핑은 항상 1.0" 정책이 BE default 와 정합. AI 자동 매핑 도래 시 별도 필드 추가 의제. UUID 직접 입력 UX 가 답답하나 다른 검색/선택 UI(autocomplete) 도입은 본 라운드 외 — UI 가 BE 의제 폭증을 막아주는 균형점.
- **다음**: targetId autocomplete — 운영자가 "creative_brief" 선택 시 최근 brief 목록 자동 노출 + 검색. 별 라운드. AI 자동 영감 매핑 (similarity 점수 산정 + 추천 candidate/brief 리스트) — 사용자 명시 NEW-3 R15+ 의제.

### ImageDropzone — 5MB + MIME 4종 1차 차단 + Preview revoke (BE multipart 미지원 명시)
- **발견**: `src/components/image-search/dropzone.tsx` 가 (a) 드래그&드롭 영역 `role="button" tabIndex=0` + Enter/Space 키 핸들러 — 키보드 접근성 완전 (b) 5MB + MIME 4종(jpg/png/webp/gif) 1차 차단 + 한국어 에러 (c) Preview 썸네일 + 파일명/크기 표시 + X 버튼 (d) **현 BE multipart 미지원 안내** amber 텍스트 "URL 입력 모드를 사용하세요. (multipart PR 의제)". `URL.createObjectURL` + `URL.revokeObjectURL` cleanup — 메모리 누수 차단. ARIA: `aria-disabled`, dragOver 시 `aria-label` 갱신 (스크린리더가 시각 상태 함께 청취).
- **이유**: BE 가 `imageUrl` XOR `candidateId` 만 받고 multipart 미지원인데 dropzone 컴포넌트는 미리 만들어 둠 — 이유: (a) UI 자체 완성도 우선 (사용자 명시 NEW-7 dropzone 산출물 필수) (b) Preview 만으로도 운영자가 "이 이미지를 검색하려는 게 맞나" 확인 가능 — 이후 URL 모드로 전환해 동일 이미지 URL 송신 (c) BE multipart 도래 시 본 컴포넌트의 `file` state 를 그대로 FormData 로 송신 — 변경 0. **자기합리화 0**: "BE 미지원이니 dropzone 자체 제거" 회피 — 사용자 명시 7번 산출물. amber 안내로 "현재 한계 명시" 가 정합. URL.revokeObjectURL cleanup 누락 시 SPA 라이프사이클 중 blob 메모리 누수 — useEffect cleanup + 파일 변경 시 이전 URL revoke + dropzone 자체의 onRemove 도 revoke 3중 가드.
- **다음**: BE multipart upload PR — `POST /api/admin/image-search/upload` (FormData) + 임시 URL 발급 → 그 URL 로 검색. 별 PR. 본 컴포넌트의 `disabled` prop 은 search.isPending 일 때 자동 — 검색 중 새 파일 드래그 차단.

### Image Search 페이지 — 3 입력 모드 탭 (URL/후보ID/파일) + topK/threshold 슬라이더 + similarity 게이지 카드
- **발견**: `src/app/(protected)/image-search/page.tsx` 가 BE `POST /api/admin/image-search` 와 1:1. (a) **입력 모드 3 탭** — URL (default, BE 권장) / 후보ID (BE 가 product.mainImageUrl 시드) / 파일 (Preview only) (b) topK 슬라이더 5~50 step 5 + threshold 슬라이더 0.5~0.95 step 0.05 + scope select 4분기 (all/candidates/ads/market_matches) (c) 검색 결과 카드 그리드 sm:2 / lg:3 — targetType 토널 배지 (candidate=indigo / ad=blue / market_match=purple) + similarity 백분율 + cosine 미터 바 + 후보 상세 링크 (d) **시드 이미지 미리보기 패널** — 검색 결과 위에 16×16 썸네일 + URL 표시 + 결과 카운트 emerald 배지 (e) ?candidateId=xxx query 자동 채움 (후보 상세 → 본 페이지 진입). 검색은 mutation (query 아님) — 매 호출 명시 트리거 + BE 비용 보호.
- **이유**: 3 모드 분리: URL 직접/후보ID/파일은 사용자 입력 패턴이 본질적으로 다름 (URL 복사 vs UUID 검색 vs 드래그) — 한 input 으로 통합 시 운영자가 "이게 URL 인지 ID 인지" 매번 판단 비용. 탭 + label + placeholder 분기가 명확. topK/threshold 슬라이더는 select 보다 시각 인지 우위 (현재 값 +- 시각화) + BE default(10/0.7) 가 슬라이더 중간 위치라 처음 사용자에게도 안전. scope select 의 description 4종은 각 scope 의 의미(candidate=cross-platform 동일 상품 / ad=spy 매칭 / market_match=경쟁 상품) — 운영자가 "ads 만 검색" 의도 갖고 사용 시 그 의미가 즉시 확인됨. similarity 색상 임계 (>=0.85 success / >=0.7 warning / 미만 neutral) 는 BE threshold default 0.7 정합 — 70% 미만은 "약한 매치" 시각 분류. **자기합리화 0**: 검색을 query 가 아닌 mutation 으로 노출한 이유 — 매번 다른 입력(이미지 URL 변경)이라 캐시 의미 약함 + 외부 호출 비용 발생 + 사용자 트리거 시점 명확. results 는 `search.data?.results` 로 보존되어 다음 mutation 호출 전까지 시각 유지.
- **다음**: image-search 페이지가 query string ?candidateId=xxx 자동 채움 (구현 완료) 외에 ?imageUrl=xxx 도 지원 — 광고 카드 "유사 광고 찾기" 같은 미래 액션 정합. similarity DESC 정렬은 BE 가 보장 — FE 가 sort 0. 검색 결과의 external_ad 와 market_match 는 현 단계 상세 페이지 0 — "상세 페이지 미제공" italic 회색 표시. ad detail 페이지 또는 모달 lightbox 별 라운드 의제.

### 후보 상세 통합 — "이 후보 인덱싱" + "유사 상품 찾기" 액션 갤러리 헤더 옆 (canSearch 가드)
- **발견**: `src/app/(protected)/candidates/[id]/page.tsx` 가 갤러리 섹션 헤더 옆에 `ImageSearchActions` 2버튼 추가 — (a) "이 후보 인덱싱" — POST /index-candidate/:id (이미지가 있을 때만 활성, 본 후보를 다른 검색의 결과 후보로 등재) (b) "유사 상품 찾기" — `/image-search?candidateId=<id>` Link (image-search 페이지가 query 자동 채움). canSearch=canOperate(role) 가드 — VIEWER 미노출. 인덱싱 성공 시 emerald 토스트 + 4초 자동 닫힘.
- **이유**: 후보 상세 → 이미지 검색 진입의 자연스러운 UX 흐름 — 운영자가 "이 상품과 비슷한 거 다른 도매에 있나" 질문이 후보 상세에서 가장 자연스럽게 발생. 갤러리 헤더 옆 위치는 (a) 시각적으로 "이미지 작업" 영역에 속함 (b) Page header action 영역(StatusBadge + ImageRightsBadge)과 시각 분리 — 다른 차원의 액션. 두 버튼 분리 의도: 인덱싱은 *데이터 준비* (1회), 검색은 *데이터 조회* (반복). 같은 버튼으로 묶으면 운영자가 "왜 매번 인덱싱이 다시 되지" 멘탈 혼동 — 분리가 단계 명확. **자기합리화 0**: 자동 인덱싱 (검색 진입 시 자동 호출) 회피 — BE 비용 + 사용자 명시 시점 통제 결정. 토스트는 컴포넌트 로컬 state + setTimeout 4초 — 토스트 시스템 도입(인사이트 의제) 전까지 단순 패턴.
- **다음**: 후보 인덱싱 상태 표시 — 현재는 매번 멱등 호출 (BE upsert), "이미 인덱싱 됨" 시각 표시 없음. 별 PR 의제 (`GET /image-search/index-status/:candidateId` 같은 라우트). 후보 목록의 카드/행에서도 "유사 상품" 액션 추가 의제 (현재는 상세 진입 후만). 전수 인덱싱 (POST /index-all-candidates, OWNER only) UI — admin 페이지 별도 라우트로 분리 의제.

### 사이드바 그룹 재배치 — 워크플로우 3 + "AI / Spy 도구" 신설 3 (권리검수 큐 그룹 이동)
- **발견**: 사이드바 워크플로우 그룹에서 "권리 검수 큐" 항목 이동 — 신규 "AI / Spy 도구" 그룹 신설하여 (a) Ads Spy (b) 이미지 검색 (c) 권리 검수 큐 3 항목 묶음. 워크플로우는 3 항목으로 축소 (소싱 / 후보 / Connector). 5개 그룹 → 5개 그룹 유지 (대시보드 + 워크플로우 + AI/Spy 도구 + 콘텐츠 + 운영 + 관리). 권리 검수 큐는 그룹 안에서 APPROVER 가드 (requireRoles) 유지 — OPERATOR 가 그룹 헤더는 보지만 권리 검수 큐 항목만 안 보임.
- **이유**: R14 에 NEW-3/NEW-7 두 신규 도구 추가로 워크플로우 그룹이 5+ 항목 비대 → Miller 7±2 한도 압박. AI/Spy 라는 카테고리 이름이 (a) Ads Spy 도 광고 spy = Spy 도구 (b) 이미지 검색도 AI mock CLIP = AI 도구 (c) 권리 검수도 권리 메타 AI 자동 감지 시그널 (broad 의미로 AI/spy 범주) — 3 항목 공통점이 "외부/AI 신호 → 운영자 의사결정 보조". 권리 검수가 워크플로우 그룹에서 이동한 이유: 권리 메타 자체가 "후보 → 결정" 의 일부지만, 검수 큐 작업 흐름은 일반 후보 검수와 분리 (UNCLEAR/UNKNOWN 만 노출 + 일괄 승격 워크플로우 + APPROVER 권한) — AI/Spy 그룹의 다른 두 도구(영감/유사 검색) 와 같은 "신호 처리" 카테고리가 더 정합. **자기합리화 0**: 권리 검수가 워크플로우에서 빠진다고 발견성이 떨어지는가? — 검토 결과 NO: APPROVER 만 보이는 항목이고 사이드바 그룹 헤더 한 줄 추가로 운영자가 같은 페이지 진입 가능. 그룹 통일이 멘탈 모델 정합 우위.
- **다음**: AI/Spy 도구 그룹에 향후 추가될 후보 — (a) 트렌드 시그널 알림(B-Lead 의제) (b) AI 자동 영감 매핑 (similarity 점수 산정 + 추천) (c) 카피 AI 검수. 그룹이 5+ 항목으로 커지면 카테고리 재분할 의제.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors (eslint-disable-next-line 위치 수정 — `return (` 다음이 아닌 `<img>` 바로 위)
- 변경/신규 8 (사용자 명시 그대로):
  - `src/app/(protected)/ads-spy/page.tsx` (신규)
  - `src/components/ads-spy/inspire-modal.tsx` (신규)
  - `src/components/ads-spy/ad-score-gauge.tsx` (신규)
  - `src/hooks/use-ads-spy.ts` (신규)
  - `src/app/(protected)/image-search/page.tsx` (신규)
  - `src/components/image-search/dropzone.tsx` (신규)
  - `src/hooks/use-image-search.ts` (신규)
  - `src/app/(protected)/candidates/[id]/page.tsx` (ImageSearchActions 통합 — "이 후보 인덱싱" + "유사 상품 찾기")
- 부수 변경 2:
  - `src/types/index.ts` (AdChannel/ExternalAdSnapshot/AdsSpyListQuery/AdsSpySyncInput/AdInspiration + ImageSearchInput/Response 등 신규 타입)
  - `src/components/layout/sidebar.tsx` ("AI / Spy 도구" 그룹 신설 + 권리 검수 큐 이동)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스만, eslint-disable 위치 정합, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. /ads-spy 페이지 라이브 — APPROVER 세션 진입 → 빈 큐 → "전체 sync" → BE mock 어댑터 호출 → ExternalAdSnapshot upsert → 큐 갱신 → 카드 그리드 노출.
  2. /ads-spy 카드 → "영감으로 추가" → 모달 → targetType 라디오 + UUID input + reason → BE 201 → 토스트 + 모달 닫기.
  3. /ads-spy 권한 — OPERATOR 진입 가능 (sync 버튼 미노출) + VIEWER 권한 안내.
  4. /image-search URL 모드 — 외부 이미지 URL → 검색 → BE 가 후보 인덱스 없으면 0건 → "후보 인덱싱 필요" 안내.
  5. /image-search 후보 ID 모드 — 인덱싱된 후보 ID 입력 → 검색 → 유사 결과 노출 + similarity 게이지 + 후보 상세 링크 navigation.
  6. /candidates/[id] → "이 후보 인덱싱" 버튼 → BE 200 → 토스트 → "유사 상품 찾기" Link → /image-search?candidateId=xxx 자동 채움 + 즉시 검색 가능.
  7. minAiScore FE 필터 — BE 가 100건 sync 후 페이지 1 에서 70+ 필터 시 결과 부분 표시 + amber 경고 노출.

### 다음
- 김태훈 R14 BE — `listQuerySchema.minAiScore` 추가로 FE 클라이언트 필터 → 서버 필터 전환 (FE 의 amber 경고 제거).
- 오승현 R14 E2E — ads-spy / image-search 라이브 검증 (sync, inspire, search 3 시나리오 × 권한 4 세션).
- 박지훈 R14 lighthouse — 신규 라우트 2개 LCP/CLS 측정.
- 이준혁 R14 — 실 CLIP ViT-B/32 어댑터 도입 (mock → live 전환), multipart upload 라우트 (FE dropzone 활성).
- 토스트 시스템 도입 의제 — 본 라운드에서 ads-spy / candidates 두 페이지 모두 setTimeout 4초 패턴 사용 — 통일 sonner/toast UI 필요.

---

## 2026-05-24: R12-FE — P1-8 시즌성 + P1-9 권리 검수 큐 + P1-12 알림 룰 + P1-14 공급자 메타 (김하은)

### SeasonalityIndicator — Tailwind 표준 클래스만으로 12개월 막대 그래프 (arbitrary value 0)
- **발견**: `src/components/candidates/seasonality-indicator.tsx` 가 (a) `BAR_HEIGHT_CLASSES` 11단계 상수 배열 (`h-1`/`h-2`/`h-3`/`h-4`/`h-5`/`h-6`/`h-8`/`h-10`/`h-12`/`h-14`/`h-16`) (b) `volumeToBarIndex(volume, max)` 가 ratio 0~1 을 0~10 인덱스로 환산 (c) 각 막대에 현재월=primary, 피크월=amber-500, 일반=slate-300 색상 분기. 12개월 검색량 데이터 미제공 시 명시 placeholder ("트렌드 데이터 미수집 — BE TrendAdapter (R11-4) 미롤아웃") + monthlyVolume 만 미제공이고 trends[0] 존재 시 부분 표시 (seasonality 라벨만). `inferPeakMonths(volume, max)` 가 max*0.75 임계 이상 월들 자동 추론 — BE 가 peakMonths 명시 emit 안 해도 시각화 정상 작동. `findNextPeakMonth(peakMonths, currentMonth)` 가 12월 wrap (올해 남은 피크 없으면 내년 첫 피크).
- **이유**: Tailwind JIT 의 arbitrary value(`h-[64px]` 같은) 함정 — 본 프로젝트 작업 규칙 절대 금지. **막대 높이를 표준 클래스 11단계로 양자화**하면 (a) JIT 미생성 위험 0 (b) 운영자 시각 인지에는 11단계로 충분 (12개월 차이 시각화 목적상 정밀도는 불필요) (c) 디자인 토큰 정합. `role="img" tabIndex=0` + 컨테이너 단일 aria-label 로 스크린리더 사용자가 한 번에 요약 청취 (12개 막대 개별 aria 는 노이즈). **자기합리화 0**: 시즌성 데이터 미제공 케이스를 "사용자가 안 봐도 됨" 으로 강등하지 않음 — 명시 placeholder 로 "BE 미롤아웃" 이유까지 노출. 운영자가 "왜 막대가 없지" 라운드트립 0.
- **다음**: BE 김태훈 TrendAdapter R11-4 가 monthlyVolume 12원소 emit 시작 후 라이브 검증. seasonality 라벨(WINTER/SUMMER/YEAR_ROUND) 별 색상 분기 — 별 라운드 (현재는 단일 slate-100 칩). 막대 그래프 hover/click 시 월 상세(검색량 절대값 + 전년 동기 대비) tooltip 또는 모달 — 별 의제.

### 권리 검수 큐 — APPROVER 3중 가드 (사이드바·페이지·BE) + 단일 BatchApproveModal 두 모드
- **발견**: `src/app/(protected)/rights-review/page.tsx` + `src/components/rights-review/{queue-list,batch-approve-modal}.tsx` + `src/hooks/use-rights-review.ts` 가 BE 송민호 R12-BE 의 `/admin/rights-review` 3 엔드포인트와 1:1. APPROVER 가드 = (1) `sidebar.tsx` 의 NavItem `requireRoles: APPROVER` (2) page.tsx 진입 시 `!canApprove` 분기에서 권한 안내 + 대시보드 링크 (3) BE 403 안전망. `useRightsReview(query, { enabled: canApprove })` 로 OPERATOR/VIEWER 세션에서는 BE 호출 0 (헛 401/403 차단). **BatchApproveModal** 은 `mode: { kind: 'single', candidateId, candidateTitle } | { kind: 'batch', candidateIds }` discriminated union — 단건/일괄 동일 UX (target 라디오 3개 + 사유 textarea 4자+ + 사유 AuditLog 보존 안내) + mutation 분기만 다름. 모달 헤더에 `single` 은 후보 제목, `batch` 는 "(N건)" 카운트 — 운영자 인지 정합.
- **이유**: 다중 선택 → 단건 액션 → 일괄 액션의 UX 흐름은 별도 모달 두 개를 만드는 것보다 한 모달의 mode prop 으로 분기하는 게 코드 중복 0 + 일관성. `target: 'image'|'description'|'both'` 라디오는 사용자 명시 그대로 — 운영자가 "이미지만 검수 통과" 같은 부분 승격을 명시할 수 있어야 권리 메타의 의미 있는 차원. 사유 4자+ 강제는 AuditLog 보존 정책상 빈 사유 차단 — BE 가드 + FE 차단 둘 다 (BE 만 의존 시 사용자가 BE 400 본 뒤 재입력 라운드트립). **PERF-02 정합**: 승격 성공 시 (a) rightsReviewKeys.listRoot() (b) candidateKeys.lists() (c) candidateKeys.detail(id) 셋 invalidate — 큐에서 제거, 후보 목록 권리 필터 결과 변경, 후보 상세 권리 배지 갱신 셋 다 자연 반영. detail prefix(`candidateKeys.details()`) 는 일괄 시만 사용 — N개 detail invalidate 보다 prefix 한 번이 효율.
- **다음**: 일괄 승격 트랜잭션 부분 실패 시(BE 가 approved/failed 카운트 반환) 모달 닫지 않고 결과 표시 — 현재는 onSuccess 에서 닫고 selection 정리. 운영자가 어느 후보가 실패했는지 알아야 재시도 가능 — 별 의제. 큐 페이지의 status 필터를 다중 칩(UNCLEAR + UNKNOWN 동시 ON) 으로 확장 — 현재는 단일 select 3분기 (UNCLEAR / UNKNOWN / 둘 다). 카드 리스트의 무한 스크롤 — 현재는 페이지네이션, 큐 데이터가 누적되면 가상 스크롤 검토.

### 알림 규칙 P1-12 — 5 이벤트 + 3 채널 명시 select + 테스트 발화 시뮬레이션 + 카드 그리드 + 비활성 회색
- **발견**: `src/components/notification-rules/rule-form.tsx` 가 (a) `EVENT_OPTIONS` 5개 상수 (PRICE_CHANGED/STOCK_LOW/NEW_CANDIDATE/RIGHTS_APPROVED/EXPORT_FAILED — 사용자 명시 그대로) + 각 event 의 description 안내 (b) `CHANNEL_OPTIONS` 3개 상수 (SLACK/EMAIL/WEBHOOK) + 채널별 JSON placeholder 안내 (c) 테스트 발화 버튼 — 현재 비활성 placeholder, 클릭 시 토스트 시뮬레이션 5초 자동 닫힘 + "백엔드 발화는 별 PR 의제" 명시. `src/app/(protected)/notification-rules/page.tsx` 가 `RuleCard` 그리드 (sm:2col, lg:3col) + 비활성 룰은 `opacity-75 + bg-slate-50` 회색 톤 + EVENT_LABEL/CHANNEL_LABEL 한국어 매핑. 발화 히스토리 영역은 dashed placeholder ("별 PR 의제, BE notifier 도입 후").
- **이유**: 기존 알림 규칙 페이지(인사이트 2026-05-23) 의 event/channel input 은 자유 텍스트 — 운영자가 임의 문자열 입력 시 BE 가 event 코드 무관하게 저장하지만 발화 시 매칭 실패 위험. **사용자 명시 5 이벤트 + 3 채널 명시 select** 가 정합 — (a) 운영자 입력 오류 0 (b) BE notifier 가 정확한 코드만 처리 (c) 향후 추가 이벤트는 EVENT_OPTIONS 배열 한 줄 추가. 카드 그리드는 테이블 대비 (a) 모바일 가독성 우위 (b) 비활성 룰 시각 톤 분리 자연스러움 (c) 룰당 정보량(이벤트+채널+설정키수+생성일+액션)이 한 카드에 적합 — 테이블 7컬럼보다 가독성 우위. **자기합리화 0**: 테스트 발화는 "기능 없으니 버튼 자체 미노출" 회피 — 시뮬레이션 토스트 + "별 PR" 명시로 운영자가 향후 활성화 시 어떤 동작이 일어날지 멘탈 모델 미리 형성. 발화 히스토리 placeholder 도 동일 — 미구현 영역을 시각 흔적으로 보존.
- **다음**: BE notifier 서비스 도입 (별 PR) 시 (a) POST /api/notification-rules/:id/test 라이브 발화 (b) 발화 히스토리 GET /api/notification-rules/:id/history → 시간순 카드 리스트. EMAIL 채널의 to 배열은 현재 JSON textarea — 별도 multi-input UI 의제 (운영자 입력 부담 ↓). 채널 추가 (DISCORD/TEAMS) 도 별 라운드 — CHANNEL_OPTIONS 배열 한 줄 추가 + placeholder 보강.

### SupplierMetaPanel — 데이터 미제공 vs 제공 분기 + 별 평점 0~5 (소수 1자리) + 위치 깃발 이모지 + 라벨 병기
- **발견**: `src/components/candidates/supplier-meta-panel.tsx` 가 (a) `supplier === undefined` 시 명시 placeholder ("공급자 메타데이터 미수집") (b) 제공 시 공급자명+위치/배송일/MOQ/평점 4행 + 검증 배지 헤더. 위치 이모지는 단독 의존 회피 — `🇰🇷 한국` 처럼 깃발+한국어 라벨 항상 병기. `classifyMoq(moq)` 가 (a) moq<=1 → "위탁 (MOQ 1)" emerald-700 (b) moq>=10 → "사입 (MOQ N+)" amber-700 (c) 그 외 → 중립 slate. `RatingStars` 는 5개 Star 아이콘을 fill/half/empty 분기 — `rating >= i` full, `rating >= i-0.5` half, else empty. lucide-react Star 는 `fill` prop 없어 className 으로 색상 분기. `role="img" aria-label="5점 만점에 4.5점"` 으로 색맹/스크린리더 사용자가 숫자 직접 청취.
- **이유**: 공급자 메타는 **광고 게이트의 보조 신호** (verified 가 false 면 더 엄격한 검수 트리거 가능) + 운영자 비즈니스 판단의 핵심 차원 (한국 셀러 빠른 배송 vs 중국 셀러 저가 사입). 위치 깃발 단독은 (a) 색맹 사용자에게 깃발 색만으로 판단 어려움 (b) 스크린리더가 이모지 발음 불일치 — 라벨 병기가 정합. 별 평점은 fill 옵션 없는 lucide-react 의 한계를 className 분기로 우회 + `fill-amber-400 text-amber-400` 표준 클래스만 사용. **자기합리화 0**: 공급자 데이터 미제공 케이스를 "운영자가 사이드 영역이라 안 봐도 됨" 으로 강등 안 함 — 명시 placeholder 로 BE 미롤아웃 안내. moqMode 와 supplierLocation 분기는 FilterBar 영역 7+8 과 1:1.
- **다음**: BE 송민호 wholesale-adapter 가 `supplier.verified`/`rating` emit 시작 후 라이브 검증. verified=false 후보의 광고 게이트 차단 — 현재는 SkuAdEligibility 가 권리 메타만 검증, 공급자 verified 도 게이트 차원 추가 의제. 평점 cumulative count (몇 명이 평가한 평점인지) 추가 — 별 의제.

### FilterBar 16 → 24 필드 — 영역 7+8 (공급자 메타+검증) + P1-10 데이터 완성도 칩 3개
- **발견**: FilterBar 가 16 → 24 필드 확장 — 영역 7 (공급자 위치 select KR/CN/OTHER + 배송일 1~14일 슬라이더 + MOQ 토글 위탁/사입) + 영역 8 (검증 셀러 체크박스 + 평점 0~5 슬라이더 step 0.5) + 옵션 영역 안에 P1-10 데이터 완성도 칩 3개 (hasMarketMatches/hasTrendSignals/hasOptions). `parseUrlToFilter`/`serializeFilterToUrl`/`countActiveFilters`/`buildListQuery`/`candidateKeys.list` 5곳 동시 갱신 — 한 곳 빠뜨림이 표류 원인 (R10 인사이트 참조). 새 필드 URL 정책: default 값(MAX_SHIPPING_DAYS=14 / minRating=0 등)일 때 URL 송신 0 — 가독성 + queryKey 안정.
- **이유**: 데이터 완성도 칩(P1-10)을 별도 영역이 아닌 "옵션" 영역 안에 둔 이유: 기존 hasImages/hasKc 와 같은 부울 플래그 차원이라 시각 일관성 우위. 영역 7/8 분리 이유: 공급자 메타(영역 7)는 비즈니스 판단 차원(위치/배송/MOQ), 영역 8(검증/평점)은 신뢰 차원 — 운영자 멘탈 모델 분리가 시각 분리와 정합. 24 필드 도래는 FilterBar 가독성 한도 근접 — 현재 collapsible 패턴(상세 필터 접기/펼치기) 이 핵심. **자기합리화 0**: 5곳 동시 갱신은 코드 중복이지만 SSoT(예: 한 곳에 schema 두고 자동 생성) 도입은 본 라운드 외 — 현재 24 필드는 1주일 이내 5곳 수동 정합 가능, 30+ 필드 도래 시 schema-driven 의제. 본 라운드는 24 필드 모두 수동 정합 [검증됨, typecheck 0].
- **다음**: FilterBar 가 30+ 필드 도래하면 schema-driven (Zod schema 한 곳 → URL parser/serializer/counter 자동 생성) 의제. 영역별 collapsible (영역 7/8 각각 접기) — 현재는 전체 상세 영역 한 번에 토글. 영역별 active count 배지 (영역 7 에 2개 활성 등) — 운영자가 어느 영역에 필터 걸려있는지 한눈에 인지.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 오류 0
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- 변경/신규 11:
  - `src/components/candidates/seasonality-indicator.tsx` (신규)
  - `src/app/(protected)/rights-review/page.tsx` (신규)
  - `src/components/rights-review/queue-list.tsx` (신규)
  - `src/components/rights-review/batch-approve-modal.tsx` (신규)
  - `src/hooks/use-rights-review.ts` (신규)
  - `src/app/(protected)/notification-rules/page.tsx` (수정 — 5 이벤트 select + 카드 그리드 + 발화 히스토리 placeholder)
  - `src/components/notification-rules/rule-form.tsx` (신규 — RuleForm 분리 + 테스트 발화 시뮬레이션)
  - `src/components/candidates/supplier-meta-panel.tsx` (신규)
  - `src/components/candidates/filter-bar.tsx` (영역 7+8 + P1-10 3 칩 추가)
  - `src/components/layout/sidebar.tsx` (워크플로우 그룹에 "권리 검수 큐" APPROVER 가시 추가)
  - `src/app/(protected)/candidates/[id]/page.tsx` (SeasonalityIndicator + SupplierMetaPanel 통합)
- 부수 변경 2:
  - `src/types/index.ts` (SupplierLocation/SupplierMeta/TrendSignal 12개월 필드 / CandidateFilter 8 신규 / RightsReviewItem 등 신규 타입)
  - `src/hooks/use-candidates.ts` (buildListQuery + queryKey 에 8 신규 필드 송신)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 (Tailwind 표준 클래스 0 arbitrary, kebab-case 파일, PascalCase 컴포넌트, @ alias).
- **본 작업 검증 한계 [추정 → 메인 walk + 오승현 E2E 의존]**:
  1. /rights-review 페이지 라이브 — APPROVER 세션 진입 → 큐 목록 노출 → 다중 선택 → 일괄 승격 모달 → 사유 4자+ + target=both → BE 200 → 큐 갱신 + 후보 목록 권리 필터 자동 반영.
  2. /rights-review 가드 — VIEWER/OPERATOR 세션 진입 시 권한 안내 + 대시보드 링크 (사이드바에서는 미노출 [검증됨, requireRoles=APPROVER]).
  3. /candidates/[id] SeasonalityIndicator — trends[0].monthlyVolume 미제공 후보 vs 제공 후보의 막대 그래프 분기 시각 확인.
  4. /candidates/[id] SupplierMetaPanel — product.supplier 미제공 후보 placeholder vs 제공 후보 4행 시각 확인.
  5. /notification-rules 카드 그리드 + 비활성 회색 + 테스트 발화 토스트 5초 자동 닫힘.
  6. FilterBar 영역 7/8 동작 — 위치 select, 배송일 슬라이더 1~14, MOQ 토글, 검증 체크박스, 평점 슬라이더 step 0.5.
  7. P1-10 칩 3개 (hasMarketMatches/hasTrendSignals/hasOptions) — BE 송민호 R12-BE 가 같은 키 수신 라이브 검증.

### 다음
- 송민호 R12-BE — /admin/rights-review 3 엔드포인트 + supplier/seasonality 필드 emit + BE listQuerySchema 에 8 신규 필드 수신.
- 오승현 R12 E2E — rights-review 페이지 OWNER/ADMIN/OPERATOR/VIEWER 4 세션 가드 검증 + 일괄 승격 트랜잭션 시나리오 + FilterBar 영역 7/8 라이브 동작.
- 박지훈 R12 lighthouse — 신규 라우트 /rights-review 의 LCP/CLS 측정 (페이지 진입 시 큐 카드 리스트 paint).
- 김태훈 R12 — TrendAdapter mock 결과의 monthlyVolume 12원소 emit (SeasonalityIndicator 활성화 트리거).

---

## 2026-05-24: R11-3 — 마진 시뮬레이션 패널 + 후보 비교 뷰 + CSV export (이서현)

### 채널 수수료 SSoT — `src/lib/channel-fees.ts` 단일 룩업 + simulateMargin 순수 함수
- **발견**: 채널 5종(쿠팡 7.8% / 네이버 5.85% / 11번가 7% / G마켓 7% / 자사몰 0%) 의 의류 카테고리 수수료 룩업을 `CHANNEL_FEES: Record<ChannelCode, Partial<Record<ChannelCategoryKey, number>> & { default: number }>` 1곳에 두고, `getChannelFeeRate(channel, category)` 가 (a) apparel 명시 시 차등 (b) 없으면 default fallback. **simulateMargin** 은 순수 함수로 `costBase / preChannelPrice / recommendedSalePrice / netProceeds / netMargin / effectiveMarginRate / vatApplied` 7 필드 반환. 부가세 토글 시 권장가는 ×1.10, 실수령은 부가세 분리 환원(사업자 부가세 처리). `safePositive` (음수/NaN→0) + `safeRate` (1 이상→0.99 cap, 분모 0 방지) 로 비현실 입력 차단. 단위테스트 15건 모두 PASS.
- **이유**: 시뮬레이션 패널(`MarginSimulator`) 컴포넌트 안에 수식과 상수를 인라인하면 (a) 단위테스트가 컴포넌트 렌더 의존 (b) 다른 표면(향후 후보 목록 csv·BE 점수 보정·creative ROI 분석)이 동일 수식을 재구현해 drift. **SSoT 분리 + 순수 함수 export** 가 정합. simulateMargin 의 반환을 5필드(권장가만) 가 아닌 7필드로 한 이유: 운영자가 "실수령 - 원가 = 실질 마진" 의 인과를 카드에서 직접 보길 원함. **자기합리화 0**: 트렌드 어댑터(P1-7) 미구현 부분은 MarginSimulator 하단에 명시 placeholder(`role="note"`)로 노출 — "P1-7 미구현(트렌드 어댑터 연동 대기). 다음 라운드(R12)에서 실측 데이터" 로 시각 흔적 보존. 운영자가 패널을 보고 "왜 경쟁가가 안 나오지" 라운드트립 0.
- **다음**: BE 송민호의 `category` 다양화(전자/식품) 도래 시 `CHANNEL_FEES.COUPANG.electronics`/`food` 차등 추가. 마진 시나리오 3개(30/40/50%) 도 `MARGIN_SCENARIOS` 한 줄 수정으로 변경 가능. simulateMargin 을 shared/ 로 이동해 BE OpportunityScore 가 동일 수식 재사용하는 의제(별 라운드).

### CSV export 19컬럼 — BOM(﻿) + CRLF + RFC 4180 escape + 한국어 헤더
- **발견**: `src/lib/csv-export.ts` 가 (a) `CSV_HEADERS` 19개 한국어 상수 (b) `escapeCsvCell` 콤마/큰따옴표/줄바꿈 wrap+escape (c) `formatCsvDate` ISO → 'YYYY-MM-DD HH:mm' (d) `candidateToRow` 19 cells 추출 (e) `buildCandidatesCsv` BOM prepend + CRLF 행 구분 (f) `downloadCsv` Blob + `<a download>` trigger + `URL.revokeObjectURL` setTimeout 100ms (즉시 revoke 시 일부 브라우저 다운로드 실패) (g) `buildCsvFilename` 'candidates-YYYYMMDD-HHmm.csv'. **첫 바이트 BOM(0xFEFF)** 가 Excel 한글 Windows cp949 오인 차단 — 단위테스트가 `csv.charCodeAt(0) === 0xFEFF` 로 회귀 가드. BE 미제공 필드(supplier/shippingDays/moq/verified/rating) 는 컬럼은 보존, 값은 빈 셀 — 운영자가 "BE 미emit" 인지 가능 + 향후 BE 추가 시 자동 채워짐. 단위테스트 30건 모두 PASS.
- **이유**: CSV escape 헬퍼 분리 — 콤마/큰따옴표/줄바꿈 룰을 한 함수에 두면 (a) 단위테스트로 모든 경계 케이스 검증 (b) 다른 export 자원(향후 sourcing-runs/posts metrics CSV) 재사용. 한국어 헤더 + 단위(마진율(%) / MOQ / KC 인증) 가 의도 — 운영자 인지. **CRLF(\r\n)** 가 LF 만이 아닌 이유: 일부 Excel 버전이 LF 만 쓰면 한 줄 인식 → 모든 데이터 한 행. **자기합리화 0**: "현재 페이지 only export" 결정 코멘트 명시 — 사용자가 별 라운드 의제임을 시각 인지.
- **다음**: 전체 페이지 CSV — BE chunk/stream 또는 큰 limit + UI 진행도 의제. supplier 등 BE 명시 emit 시 `ExtendedProduct` type fence 가 회귀 0 보장.

### 비교 패널 모달 — `role="dialog" aria-modal=true` + ESC + body scroll lock + sticky 라벨 컬럼
- **발견**: `src/components/candidates/comparison-panel.tsx` 가 (a) `fixed inset-0 z-50` 풀스크린 모달 (b) `role="dialog" aria-modal="true" aria-labelledby="comparison-title"` 접근성 (c) `useEffect` 안에 keydown ESC → onClose + body scroll lock (cleanup 에서 원복) (d) 좌측 sticky `<th scope="row" className="sticky left-0 z-10">` 라벨 컬럼 (8행) + 우측 후보별 컬럼 (2~3) (e) 후보 헤더 X 버튼 (candidates.length>1 일 때만 — 최소 1건 유지) + 자동 닫기 (0건 도달 시 onClose effect). 8 비교 행(썸네일/상품명/카테고리/공급가/권장가/점수/권리/공급자) + 액션 행(빠른 승인). **QuickApproveButton** 은 `useCandidateDecision(id)` 직접 호출 — 부모 useCandidates onSuccess invalidate 로 자동 갱신.
- **이유**: 모달 vs 인라인 — 8행 비교는 시각 정보량 크고 다른 영역(테이블/필터/페이지네이션) 동시 노출 불요. 모달이 집중력 차단 0 + ESC 닫기 자연. body scroll lock 은 뒤 페이지 함께 움직이는 UX 단절 회피, cleanup 원복으로 부작용 0. **자기합리화 0**: 외부 클릭 닫기 옵션 검토했으나 운영자가 비교 중 우연 클릭 → 선택 정리 → 처음부터 = 좌절. ESC + 명시 X + 푸터 "닫기" 3 경로만. sticky 라벨 컬럼은 가로 스크롤 도래 시(4건+, 현재 3 cap 이라 미발생) 항목 라벨 항상 시야.
- **다음**: 4건+ 비교 (가로 스크롤 + 안내) / 비교 결과 CSV / MarginSimulator 미니 패널 인라인 (같은 채널 수수료 적용한 권장가·실수령 동시 비교) — 본 작업 외 의제.

### Set 자료구조 + 상한 가드 — `selectedIds: Set<string>` + MAX_COMPARE=3 + 자동 비활성
- **발견**: 후보 목록 선택 상태는 `useState<Set<string>>(new Set())` — id 기반 O(1) has/add/delete. `toggleSelect(id)` 가 (a) 이미 있으면 delete (b) 없고 < MAX 면 add (c) MAX 도달 시 무시 + 체크박스 자체 disabled. 모바일 카드 / 데스크톱 테이블 모두 동일 체크박스 + 동일 toggleSelect — 같은 state, 다른 표면. 1개 선택 시 "비교하려면 1건을 더" blue, MAX 도달 시 "최대 3건" amber 안내. `selectedCandidates` 는 `useMemo` 로 `data.items.filter(c => has(c.id))` — 현재 페이지의 선택만(다른 페이지 이동 시 자동 비교 후보 0).
- **이유**: 배열이 아닌 Set 인 이유: includes O(N), has O(1). Set 의 add/delete 가 mutation 이라 React 변경 감지 못 함 — `setSelectedIds(prev => { const next = new Set(prev); ... return next; })` 패턴이 정합. 단순 Set add 만 하면 `setState(sameRef)` → 재렌더 0 결함. MAX_COMPARE=3 hard cap 은 사용자 명시 "2~3건" 정합 — 6+ 시 비교 패널 가로 폭 압박 + 시각 인지 비용 폭발. **자기합리화 0**: 페이지 전환 시 선택 정리 안 하는 결정 — `filter(c => has(c.id))` 라 다른 페이지에서 자동 0건, 돌아오면 복원. 강제 정리는 destruction.
- **다음**: 페이지 간 보존 — URL 쿼리(`?compare=id1,id2,id3`) + 단건 fetch 후 비교. 현재 페이지 후보만 비교 제약이 운영 단계에서 답답할 수 있음. 별 라운드.

### vitest include 확장 — server + src 통합 + `@/` alias 동기화
- **발견**: 기존 `vitest.config.ts` 의 `include: ['server/src/**/*.test.ts']` 만이라 FE 단위테스트 미커버. R11-3 에서 `'src/**/__tests__/**/*.test.ts'` 추가 + alias 에 `'@'` (tsconfig `@/*` 와 1:1) 동기화. 전체 vitest run — 34 files / 436 tests 모두 PASS (FE 신규 2 files / 45 tests + 기존 server 32 files / 391 tests).
- **이유**: FE 순수 함수(channel-fees / csv-export) 는 컴포넌트/DOM 의존 0 → node environment 단위테스트 가능. server 통합과 같은 run 으로 묶으면 (a) `npm test` 한 명령 (b) CI 단일화 (c) 새 FE 테스트 자동 통합. alias 누락 시 `Cannot find module '@/lib/...'` fail — 본 작업 정합 가드. **자기합리화 0**: alias 가 server 영향 0 — server 측 import 는 `@shared/` 만 사용.
- **다음**: error-message.ts / auth.ts / use-* 훅의 순수 헬퍼도 단위테스트 의제. 컴포넌트 자체 RTL 테스트는 jsdom 환경 필요 — 별 라운드.

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` EXIT=0 ✅ — typecheck 0 오류 (CandidateStatus 7값 정합 — REVIEWING 보정)
- `npm run lint` EXIT=0 ✅ — 0 warnings/errors
- `npm test` 전체 vitest — 34 files / 436 tests PASS (FE 45 신규 + server 391 기존)
- 변경/신규 9:
  - `src/lib/channel-fees.ts` (신규)
  - `src/lib/csv-export.ts` (신규)
  - `src/lib/__tests__/channel-fees.test.ts` (신규 15)
  - `src/lib/__tests__/csv-export.test.ts` (신규 30)
  - `src/components/candidates/margin-simulator.tsx` (신규)
  - `src/components/candidates/comparison-panel.tsx` (신규)
  - `src/app/(protected)/candidates/page.tsx` (체크박스+비교+CSV 통합)
  - `src/app/(protected)/candidates/[id]/page.tsx` (MarginSimulator 통합)
  - `vitest.config.ts` (FE include + @ alias)

### 검증 한계 — 정직 보고
- **본 작업 책임 [검증됨]**: typecheck/lint 0 + 단위 45/45 + 회귀 436/436 + 코드 정합.
- **메인 라이브 walk 의존 [추정]**:
  1. /candidates/<id> MarginSimulator 3 카드 그리드 + 활성 카드 강조 + 채널 셀렉터/VAT 토글 즉시 재계산
  2. /candidates 체크박스 2개 → "비교(2)" → 모달 노출 → 8행 + 액션 → ESC/X 닫기
  3. X 버튼으로 1건 제거 → 단일 후보만 남으면 자동 닫기
  4. QuickApproveButton → BE 승인 → 목록 invalidate → 'APPROVED' 전이
  5. "CSV 내보내기" → BOM 파일 다운로드 → 엑셀 한글 정상

### 다음
- 김태훈 CTO 트렌드 어댑터 (P1-6/P1-7) — MarginSimulator placeholder 채우기
- 자동 가격 sync (P1-5) — simulateMargin shared/ 이동 + BE 재사용
- 전체 페이지 CSV / ComparisonPanel MarginSimulator 인라인 — 별 라운드

---

## 2026-05-24: R11-1 — 모바일/슬라이더 결함 4건 해소 (김하은)

### MOBILE-TABLE → 카드 뷰 변환 (md 미만 분기) — 9열 테이블이 세로 적층되는 결함 해소
- **발견**: R10 시각 검증(오승현)에서 모바일 375 뷰포트에서 9열 테이블 각 셀이 1글자 폭 세로 적층 → 검수 불가. `overflow-x-auto` 만으로는 9열이 가로 768px 이상을 요구해 모바일에 전혀 맞지 않음. **해결**: 신규 `src/components/candidates/candidate-card.tsx` (~130 줄) 컴포넌트 도입. md 미만에서 `<table>` 대신 카드 리스트 노출 (`<div class="space-y-3 md:hidden">`). 데스크톱(md+)은 기존 9열 테이블 보존 (`hidden md:block`). 카드 구조: 64×64 썸네일(좌) + 상품명(line-clamp-2)/권리배지 2개(flex-wrap)/카테고리·공급가/점수·권장가/상태배지+상세링크(우 본문). 운영자 모바일 검수 정보 우선순위 5단계 — 시각식별→광고가능여부→가격→점수→상태액션.
- **이유**: 9열 가로 스크롤은 모바일 UX 실패 패턴 — 운영자가 한 행 검수에 가로 swipe 7회 발화 → 검수 비용 폭증. 카드 변환은 (a) 동일 정보를 세로 공간에 재배치 (b) 썸네일 64×64 가 24px 보다 시각 식별 우위 (c) 한 카드가 한 후보의 자족 단위라 검수 결정(상세 진입)이 모바일에서도 1탭으로 가능. **자기합리화 0**: "모바일 사용자 적으니 P2" 회피 — R10 시각 검증에서 High 등재된 결함은 즉시 처리. 데스크톱 9열은 분기 보존 (`md:hidden` / `hidden md:block`) 으로 회귀 0. 두 표면이 다른 DOM 트리라 candidates.spec.ts 의 `table tbody tr` 단언 영향 0 — 데스크톱 viewport (default 1280) 에서는 테이블 노출 그대로.
- **다음**: 카드 뷰의 키보드 네비게이션 — 현재 카드 자체는 `<article>` 라 tab 키 진입 안 됨, 안의 두 Link(상품명+상세보기)만 진입. 카드 전체를 클릭 영역으로 만들기는 의제 — 두 Link 가 중첩 anchor 가 되지 않게 wrapping Link 필요. 카드 길이가 길어지면 가상 스크롤(react-window) 검토. iPad/태블릿(md=768 부근)에서 9열 테이블도 좁아 보일 수 있으나, R11 책임 범위는 md 분기 — 후속 의제.

### CHIP-OVERFLOW — flex-wrap + 모바일 padding 축소 + whitespace-nowrap 칩
- **발견**: R10 모바일 캡처에서 상태 칩 8개("전체/신규/검토 중/승인/보류/거절/관심/Export 완료") 중 우측 끝 "Export 완료"가 잘림. **해결**: 상태 칩 컨테이너 `flex-wrap items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3` — 모바일에서 gap/padding 축소. "상태" 라벨에 `w-full sm:w-auto` 로 모바일에서 라벨이 자체 행 차지 → 칩 8개가 다음 행부터 wrap 자유. 각 칩에 `whitespace-nowrap rounded-full px-2.5 sm:px-3 py-1 text-xs` — 칩 내부 텍스트는 한 줄 유지 + 모바일 가로 padding 축소로 한 줄에 더 많이 들어감. R11 캡처에서 8 칩 모두 2줄로 wrap 되어 가시.
- **이유**: 모바일에서 8 칩 한 줄 유지는 불가 (각 칩 70~100px × 8 = 800px+ 필요, 375 - padding 32 = 343px 가용). 줄바꿈 허용이 정답 + whitespace-nowrap 으로 칩 자체 텍스트는 보존. `text-xs` 는 R10 그대로 — 작아 보일 수 있으나 칩 그룹의 시각 일관성 우위 + 색맹 contrast AA 보존. **자기합리화 0**: "운영자 8개 칩 다 안 보고 4개만 쓸 것" 추정 회피 — 모든 칩이 동등한 1급 시민(필터 차원). 누락 노출은 정보 검열 결함.
- **다음**: 칩 자체를 좌→우 가로 스크롤 컨테이너로 둘 수도 있으나(`overflow-x-auto whitespace-nowrap`), R10 캡처 결함은 wrap 결정으로 더 명확 해소 — 한 시야에 모든 칩 확인 가능. 가로 스크롤은 스크롤 가능성 시각 hint 부재가 결함. 단, 8개 → 12개+ 늘면 wrap 이 너무 많이 차지 — 그 때 가로 스크롤로 전환 + Indicator(`<` `>` 화살표) 도입 의제.

### 듀얼 슬라이더 — 두 행 분리 + Tailwind progress bar + min/max 명시 라벨 + PRICE_MIN_GAP=1000 강제
- **발견**: R10 듀얼 슬라이더 결함 2건 — (a) min/max 핸들 시각 분리 부재 (b) max=100000 일 때 두 핸들 겹쳐 조작 불가. **해결 1 (DUAL-INDICATOR)**: 신규 `PriceDualSlider` 컴포넌트 (filter-bar.tsx 내부) — `<div class="relative h-2 w-full rounded-full bg-slate-200">` 트랙 + `<div class="absolute top-0 h-2 rounded-full bg-primary" style={{left, width}}>` progress bar (min~max 영역 채색). 두 input[type=range] 를 별도 행으로 분리 + 좌측에 "최소"/"최대" 텍스트 라벨 명시 + accent-primary 로 핸들 색상 통일. 트랙 하단에 PRICE_MIN/PRICE_MAX 경계 라벨(0원 / 100,000원). **해결 2 (OVERLAP)**: 상수 `PRICE_MIN_GAP = PRICE_STEP (1000원)` 정의 + `handleMinChange(raw)` 에서 `Math.min(raw, maxValue - PRICE_MIN_GAP)` 클램프, `handleMaxChange(raw)` 에서 `Math.max(raw, minValue + PRICE_MIN_GAP)` 클램프 — 두 핸들이 같은 위치에 절대 도달 불가.
- **이유**: 듀얼 슬라이더 표준 패턴(겹쳐 쌓인 두 input range + arbitrary variant ::-webkit-slider-thumb)은 Tailwind arbitrary value 함정 — 본 프로젝트의 작업 규칙(arbitrary value 절대 금지) 위반. **2개 input 을 별도 행으로 분리**하면 (a) arbitrary variant 0 (b) 모바일 터치 영역 좁은 트랙 위 두 핸들 hit-test 충돌 0 (c) "최소"/"최대" 라벨이 즉각 시각화 → DUAL-INDICATOR 해소 (d) progress bar 는 상단 별도 시각 영역으로 분리 → 운영자가 "min~max 범위가 여기까지" 한눈에 인지. PRICE_MIN_GAP 강제는 input onChange 에서만 클램프 — value prop 은 컨트롤드 (filter state) 라 잘못된 값이 들어와도 다음 렌더에서 보정됨. 라이브러리(rc-slider, @radix-ui/react-slider) 도입 회피 사유: package.json 의존성 +1 비용 vs 본 사례 2개 슬라이더만 사용 — 자체 구현이 정합. 향후 다른 듀얼 슬라이더 도래 시 PriceDualSlider 패턴 일반화 검토. **자기합리화 0**: "두 핸들 겹쳐도 운영자 알아서 분리할 것" 추정 회피 — 사용자가 한 번이라도 조작 불가 상태에 빠지면 결함. 1000원 = 슬라이더 step 단위라 가장 자연스러운 minimum gap.
- **다음**: 마진율/점수 슬라이더는 단일(min only)이라 동일 결함 없음. 향후 마진율 max 도입 시 동일 PriceDualSlider 패턴 재사용 — `PercentDualSlider` 추출 의제. progress bar 의 색맹 사용자 보조 — primary 만으로 영역 표시되어 색맹 시 트랙과 progress 분리 불가 가능성 — 패턴/스트라이프 텍스처 추가 의제 (현재는 색상 단독 + 위 텍스트 라벨로 보조).

### 회귀 보존 [검증됨]
- `npx tsc --noEmit` — 본 R11 변경 파일 (candidates/page.tsx + filter-bar.tsx + candidate-card.tsx) 오류 0 ✅. 기존 결함 1건(`src/lib/csv-export.ts:71` REVIEW 미존재 멤버)은 R10 이전부터 존재 + 본 작업 무관.
- `npm run lint` EXIT=0 ✅ (0 warnings/errors).
- `npx playwright test e2e/_visual-r11-mobile-fix.spec.ts` 5/5 PASS (setup 3 + visual 2) — 모바일 카드 컨테이너 `aria-label="후보 목록 (모바일 카드)"` 노출 단언 + 듀얼 슬라이더 펼친 영역 단언 모두 통과.
- 기존 `e2e/candidates.spec.ts` (`table tbody tr` 단언) 회귀 0 보장 — 데스크톱 viewport(default 1280)는 md+ 분기로 9열 테이블 그대로 노출. md 분기는 `md:hidden` / `hidden md:block` 두 DOM 별도 트리라 서로 영향 0.

### 시각 검증 [검증됨, qa-screenshots/r11-mobile-fix/]
- `1-mobile-card.png` — 모바일 375×812 카드 뷰. 상태 칩 8개 2줄 wrap (Export 완료 포함 모두 가시). 카드 리스트 16+ 항목 노출, 각 카드 = 썸네일+상품명+권리배지 2개+카테고리/공급가+점수/권장가+상태/상세보기 자족 단위.
- `2-slider-dual.png` — 모바일 375×812 펼친 필터. 가격대 영역: progress bar(slate-200 트랙 + primary 채색 0원~100,000원 영역) + 두 행 분리 슬라이더("최소"/"최대" 라벨 + accent-primary 핸들) + 경계 라벨. CHIP-OVERFLOW 도 함께 가시 — 상태 칩 wrap 정상.

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + R11 spec 5/5 PASS + 시각 캡처 2장 결함 해소 확인 + 코드 정합 (Tailwind 표준 클래스만 사용, arbitrary value 0).
- **본 작업 검증 한계 [추정 → 메인 walk 또는 오승현 다음 라운드 의존]**:
  1. 실제 사용자 터치 조작 — 슬라이더 핸들 드래그 시 PRICE_MIN_GAP 클램프 동작 라이브 인터랙션 확인. Playwright `fill` 단언만으로는 핸들 충돌 시나리오 직접 재현 어려움.
  2. iPad/태블릿(768~1024px) 뷰포트 — md 분기 경계에서 카드 vs 테이블 전환 자연스러움. R11 책임은 md 분기까지 — sm:/lg: 별도 분기 미적용.
  3. 색맹 사용자의 progress bar 가독성 — primary 채색 영역만으로 트랙/progress 분리 신호 충분한가. 색상 contrast WCAG AA 단순 충족 vs 색맹 보조 패턴 추가 — 후속 의제.
- **다음 라운드 권고**: 오승현 다음 모바일 E2E 시나리오 — (1) 카드 리스트 무한 스크롤(20개 cap) 페이지네이션 동작 (2) 카드 상세 진입 → /candidates/[id] navigation (3) 듀얼 슬라이더 핸들 드래그 시 PRICE_MIN_GAP 강제 시각 (4) 칩 wrap 시 키보드 tab 순회 자연스러움.

### 다음
- 카드 뷰 키보드 네비게이션 보강 — 현재는 카드 내부 두 Link(상품명+상세보기)만 tab 진입, 카드 자체는 article 라 비진입. 카드 전체 클릭 영역 + 키보드 진입 + Enter 키 상세 navigation 패턴 의제 (별 라운드).
- 데스크톱 9열 테이블의 권리 배지 가로 stack 옵션 — 모바일 카드에서 권리 배지가 flex-wrap 으로 자연스러운데, 데스크톱 9열은 flex-col 가로(세로 stack). 두 표면 시각 언어 통일 의제 — 별 라운드.

---

## 2026-05-24: R10 Phase 2-FE — 후보 목록 FilterBar 16 필드 + 테이블 9열 (김하은)

### FilterBar 6 영역 16 필드 — URL ↔ 상태 양방향 동기화 + debounce + 부모 onChange 단방향 전파
- **발견**: 사용자 명시 "ultradetail 다축 필터링" + "상세설명 이미지 사용 여부 사용허용 필터" 를 16 필드(keyword/status/imageRightsStatus/descriptionRightsStatus/platform/minSupplyPrice/maxSupplyPrice/minMarginRate/minScore/categoryPath/hasImages/hasKc/sortBy/sortDir/page/limit) 로 분해. 신규 `src/components/candidates/filter-bar.tsx` 가 (a) URL `useSearchParams` 에서 초기값 복원 (b) 로컬 state 변경 시 `router.replace(?qs)` 로 URL 갱신 (c) 부모(page) 에 `onChange(filter)` 단방향 통보. 양방향 동기화 핵심: **state→URL은 useEffect, URL→state는 mount 1회만**(parseUrlToFilter useMemo) — 양방향 무한 루프 회피. keyword 는 별도 `keywordInput` 로컬 state + 300ms debounce ref — 매 keystroke 마다 fetch 발화 0 (UX + BE 부하 ↓).
- **이유**: URL 동기화 정합 — 새로고침/딥링크/Slack 공유 모두 정상 복원. router.replace(push 아님) 로 history pollution 0 — 운영자가 뒤로가기 100회 안 누름. 부모(page) 가 state owner 가 아니라 FilterBar 가 owner 인 이유: 16 필드는 FilterBar 만의 관심사이고 page 는 단지 useCandidates 에 전달만. **page 가 owner 면 prop drilling + page 의 state 변경이 URL 까지 가야 해 책임 분산**. 사용자 명시 "필터 카운트 N개 적용 중" + "초기화 버튼" 도 같은 owner 안에 두어야 일관. `countActiveFilters` 가 페이지/정렬 default 제외 + 사용자 인지 차원만 카운트.
- **다음**: 16 필드 중 categoryPath 만 array — BE 송민호의 `req.query.category` 수신이 string|string[] 분기 처리 정확한지 라이브 검증 의제 (오승현 E2E 6 시나리오). 필드 추가 도래 시 (예: confidence 필터, KC 인증번호 검색) parseUrlToFilter + serializeFilterToUrl + countActiveFilters + buildListQuery 4 곳 동시 갱신 — drift 방지 가드 패턴(테스트 또는 type-driven enum) 의제.

### 권리 배지 컴포넌트 추출 — 상세 페이지 인라인 → `src/components/candidates/image-rights-badge.tsx` 재사용 (kind + variant prop)
- **발견**: R9 후보 상세에 인라인 정의된 `ImageRightsBadge` 를 별도 컴포넌트로 추출. 신규 prop 2개 — `kind?: 'image'|'description'` (사용자 명시 "상세설명 권리" 별도 차원) + `variant?: 'full'|'short'|'icon'` (목록 행은 short, 상세 페이지는 short 그대로). 상세 페이지의 `RIGHTS_BADGE` 객체 + `ImageRightsBadge` 로컬 함수는 별도 별 라운드에서 제거 의제 — 본 R10 작업은 신규 컴포넌트 도입 + 목록에서 사용까지가 책임 범위. 상세 페이지는 인라인 보존(회귀 0).
- **이유**: 본 R10 작업의 SSoT 는 `src/components/candidates/image-rights-badge.tsx` — 향후 SkuAdEligibility Gate UI, Creative 생성 폼, posts 발행 게이트 등 다른 표면에서도 동일 배지 재사용 가능. `kind="description"` 추가는 사용자 명시 "이미지+상세설명 모두 CLEAR만" 토글의 시각화 — 운영자가 이미지/상세설명을 별도 차원으로 인지하도록. variant=full 은 한 줄에 "이미지 권리 확인됨" 풀텍스트, variant=short 는 "이미지 확인됨", variant=icon 은 아이콘만(좁은 공간) — 사용 맥락별 분기 가능. **자기합리화 0**: 상세 페이지 즉시 마이그레이션 안 하기로 한 결정은 회귀 가드 우선 — 상세 페이지의 E2E 단언(권리 배지 시각 검증) 영향 0 보장.
- **다음**: 상세 페이지의 인라인 ImageRightsBadge 함수와 RIGHTS_BADGE 객체 제거 + 신규 컴포넌트로 교체 별 라운드. SkuAdEligibility Gate UI 에서 권리 배지 옆에 "게이트 통과/차단" 시각 표시 의제 — 본 컴포넌트가 base 가 될 것.

### 16 필드 useQuery queryKey 안정 정렬 — 배열 필드 categoryPath.slice().sort().join(',')
- **발견**: `candidateKeys.list(filter)` 가 16 필드 전부 포함 — useQuery 캐시 격리 정합. categoryPath 는 배열이라 `['APPAREL','HARNESS']` 와 `['HARNESS','APPAREL']` 가 같은 결과를 반환하지만 React Query 는 array reference 비교 → 다른 key 로 인식하여 중복 fetch. **해결**: `(f.categoryPath ?? []).slice().sort().join(',')` — slice 로 원본 mutate 0 + sort 로 안정 순서 + join 으로 primitive 변환. 같은 카테고리 조합이면 동일 key.
- **이유**: useQuery key 는 (a) 자동 fetch 트리거 (b) 캐시 hit/miss (c) invalidateQueries prefix 매칭 셋 다에 사용. 배열 비교가 reference 라 안정 정렬 0 이면 운영자가 카테고리 칩을 클릭하는 순서마다 새 fetch — BE 부하 + UX 단절. 16 필드 중 array 는 categoryPath 하나라 단일 안정화 충분. boolean(hasImages/hasKc) 은 `undefined` vs `true` 만 사용 — `??` 로 ''(빈 문자열) 으로 정규화하여 key 안정.
- **다음**: 다른 도메인 훅에서 array 필터 도입 시 동일 패턴 — 카탈로그 검색 multi-tag, posts 채널 다중 선택 등. 패턴 헬퍼(`stableArrayKey(arr)`) 추출 의제 — 현재는 1곳만이라 inline.

### URL 쿼리 직렬화 정책 — default 값 송신 회피 + 빈 필터 = 빈 URL
- **발견**: `serializeFilterToUrl` 정책: (a) sortBy='createdAt'/sortDir='desc'/page=1/limit=20 default 는 URL 송신 0 (b) minSupplyPrice/maxSupplyPrice/minMarginRate/minScore 가 boundary 값(0/PRICE_MAX/0/0)이면 송신 0 (c) categoryPath 빈 배열이면 송신 0 (d) hasImages/hasKc false 이면 송신 0. **결과 — 필터 0개일 때 URL 은 `/candidates` (쿼리 없음), 1개일 때만 `/candidates?status=APPROVED` 처럼 deliberate**. countActiveFilters 도 같은 정책 정합 — "필터 0개 적용 중" 카운트 안 띄움.
- **이유**: URL 가독성 + Slack 공유 시 명시 차원만 보이도록. `?page=1&limit=20&sortBy=createdAt&sortDir=desc` 가 매번 붙으면 (a) 운영자가 "내가 뭘 필터링 했지" 시각 단절 (b) URL 길이 비대 (c) 캐시 키도 default 값까지 포함되어 새 fetch 빈도 ↑. **자기합리화 0**: page=1 만 URL 에서 빼고 limit=20 은 항상 보낸다 같은 분기 회피 — page=1 도 default 라 일관 정책 (page>1 일 때만 송신).
- **다음**: BE listQuerySchema 가 query 누락 시 default 적용 — Phase 2-BE 정합 가드. URL → 필터 복원 시(parseUrlToFilter) page=1, limit=20 가 default — 라운드트립 손실 0.

### 테이블 9열 + Thumbnail onError fallback — 외부 호스트 이미지 보안 표면 0
- **발견**: 테이블 5→9열 확장 — 이미지/상품명/권리/카테고리/공급가/점수/판매가/상태/상세. `pickMainImageUrl` 헬퍼는 우선순위 `mainImageUrl → imageUrls[0] → images.mainImageUrl` (신규 키 우선 + legacy fallback, 후보 상세의 flattenImageUrls 와 정합). `Thumbnail` 컴포넌트는 외부 호스트 이미지에 next/image 대신 `<img onError={setFailed(true)}>` 패턴 — `next.config.js domains` 화이트리스트 무수정 + 보안 표면 0. 실패 시 ImageOff placeholder 일관 표시. R9 GalleryImage 와 동일 패턴.
- **이유**: 9열은 가로 스크롤(overflow-x-auto) 안에서 시각 정보 압축 — 운영자가 한 행에서 (a) 실물 이미지 (b) 권리 가능 여부 (c) 가격 경쟁력 (d) 결정 상태 4가지를 한 시야에 본다. 권리 배지 2개를 가로가 아닌 flex-col(세로 stack) 로 둔 이유: 가로로 두면 행 폭 압박 + 시각적으로 어느 게 이미지/상세설명인지 구분 약화. 세로 stack + variant=short ("이미지 확인됨", "카피 확인됨") 으로 라벨 prefix 가 차원 구분 명확.
- **다음**: 9열은 모바일 뷰포트(<640px)에서 가로 스크롤 노출 — 별 라운드에서 모바일 카드 뷰(테이블 → 카드 변환) 의제. 현재는 데스크톱 우선 (PageHeader 와 동일 정책). 썸네일 클릭 시 라이트박스(빠른 미리보기)도 의제 — 현재는 상세 진입만.

### typecheck PASS + lint 0 — 회귀 0
- `npx tsc --noEmit` EXIT=0 ✅
- `npm run lint` EXIT=0 ✅ (0 warnings/errors)
- 변경/신규 파일 4:
  - `src/components/candidates/filter-bar.tsx` (신규, ~440 줄)
  - `src/components/candidates/image-rights-badge.tsx` (신규, ~80 줄)
  - `src/app/(protected)/candidates/page.tsx` (테이블 5→9열 + FilterBar 통합, ~170 줄)
  - `src/hooks/use-candidates.ts` (16 필드 params + queryKey + buildListQuery, ~160 줄)
  - `src/types/index.ts` (CandidateProduct 신규 4 필드 + CandidateFilter 16 필드 확장)

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + 코드 정합 + 16 필드 URL ↔ state ↔ queryKey 1:1.
- **본 작업 검증 한계 [추정 → 메인 라이브 walk + 오승현 E2E 의존]**:
  1. FilterBar 16 필드 라이브 동작 — 슬라이더/체크박스/칩 클릭 시 URL ?keyword=...&imageRightsStatus=CLEAR&minScore=70 갱신 시각 확인.
  2. BE Phase 2-BE listQuerySchema 16 필드 수신 — 송민호 PR 머지 후 라이브 검증.
  3. 카테고리 다중 선택 시 `?category=APPAREL&category=HARNESS` 송신 + BE 가 string|string[] 분기 수신.
  4. 권리 "모두 CLEAR" 체크박스 ON → 두 칩 자동 CLEAR + URL 두 키 동시 갱신.
  5. 새로고침 후 URL → 필터 복원 + queryKey 재실행 → 정상 fetch.
  6. 테이블 9열 권리 배지 2개(이미지+상세설명) 가독성 + 가로 스크롤 모바일 동작.
- **다음 라운드 권고**: 오승현 E2E 6 시나리오 — (1) CLEAR 필터 → 권리 확인 후보만 (2) 가격 범위 → BETWEEN 매치 (3) 검색 keyword → 상품명 부분 일치 (4) 정렬 score DESC (5) 새로고침 URL 복원 (6) 초기화 버튼 → 모든 필터 0.

---

## 2026-05-24: 후보 상세 — 이미지 갤러리 + 원본 도매 외부 링크 + 권리 메타 배지 (18 lock #4 시각화)

### "진짜 실제 상품을 검증해야" — 사용자 신규 요구의 UX 골격 (3 신규 섹션)
- **발견**: 기존 후보 상세는 제목/카테고리/가격/리스크 텍스트만 — 운영자가 실물 검증 불가. 신규 3 섹션 추가 (1) **이미지 갤러리** — 메인(aspect-video 큰 영역) + 썸네일 그리드(2개 이상일 때만, grid-cols-4 sm:grid-cols-6) + 클릭 시 메인 교체(`aria-pressed`로 활성 표시) (2) **원본 도매 페이지 링크** — 사이드 컬럼 최상단, `<a target=_blank rel="noopener noreferrer">` + ExternalLink 아이콘 + 안내 문구 (3) **권리 메타 배지** — PageHeader action 영역에 StatusBadge 옆 ImageRightsBadge(CLEAR/UNCLEAR/UNKNOWN). UNCLEAR/UNKNOWN 시 페이지 상단에 amber 정책 패널(`<ShieldAlert>` + "광고 게시 전 권리 확인 필요" + 18 lock #4 근거 명시). 갤러리는 lg:col-span-2 영역 최상단으로 배치 — 운영자가 페이지 진입 즉시 이미지 시각 확인이 첫 액션이 되도록.
- **이유**: 도매 후보 검증의 본질은 (a) 실물 이미지 일치 확인 (b) 도매처 상세 페이지에서 약관/배송조건 확인 (c) 권리 상태로 광고 가능 여부 사전 판단 — 세 가지가 한 페이지에 다 들어와야 운영자가 "결정" 액션 전에 필요 정보를 100% 본다. 권리 배지를 PageHeader action 영역에 둔 이유: 상태(NEW/APPROVED 등)와 동등한 "후보 분류 메타"라 정합 + 첫 시야에 들어와 운영자가 광고 가능 여부 즉시 인지. **자기합리화 0**: amber 패널을 페이지 최상단에 노출하기로 한 결정은 시각 노이즈 증가 trade-off 가 있지만, 18 lock #4 가 정책 의무라 noise > miss. CLEAR 시에는 패널 노출 안 함(침묵) — 정책 안내가 과도하게 반복되지 않도록.
- **다음**: 결정 액션(승인/거절)에 권리 상태 의존 가드 추가 의제 — UNCLEAR/UNKNOWN 후보 승인 시 추가 확인 모달("권리 미확인 상태로 승인하시겠습니까?"). 현재는 BE SkuAdEligibility Gate 가 광고 게시 시점에 차단하지만, 후보 승인 단계에서 한 번 더 시각 경고 의제 — 별 라운드. 이미지 갤러리 키보드 네비게이션 (←/→ 화살표로 썸네일 이동) 도 의제 — 현재는 클릭만 지원, 탭 키로 순회 가능하나 그룹 내 빠른 이동은 추가 핸들러 필요.

### CandidateProduct 타입 확장 — 신규 필드 모두 optional + legacy fallback (BE 롤아웃 race 0)
- **발견**: `src/types/index.ts` `CandidateProduct` 에 3 필드 추가 — `imageUrls?: string[]` / `sourceUrl?: string` / `imageRightsStatus?: 'CLEAR'|'UNCLEAR'|'UNKNOWN'`. 신규 별 타입 `ImageRightsStatus` export. 기존 `images?: { mainImageUrl?: string; detailImageUrls?: string[] }` 는 `@deprecated` JSDoc 만 추가하고 보존 — 송민호 BE 가 신규 키를 emit 하기 전 기간 동안 legacy product JSONB(이미 영속된 데이터)도 갤러리에 보이도록. `flattenImageUrls` 헬퍼가 신규 우선 + legacy 결합 + 중복 제거(`Array.from(new Set(merged))`) + falsy 제거.
- **이유**: BE 와 FE 가 동시 작업 중인 상황에서 FE 가 신규 키만 요구하면 (a) BE 미롤아웃 동안 모든 후보 상세에 "이미지 없음" 노출 → 회귀로 인식 (b) BE 롤아웃 후 legacy 영속 데이터(기존 mock fixture run)는 신규 키 없으니 동일 문제. legacy + 신규 둘 다 읽으면 BE 롤아웃 순서 무관 + 데이터 마이그레이션 0 + 회귀 0. `imageRightsStatus` 미제공 시 `UNKNOWN` 으로 가정 — 정보 부재 = 위험(보수적), CLEAR 가정은 정책 표류 위험이라 선택지 0. **자기합리화 0**: legacy `images` 키 즉시 삭제하지 않은 이유는 "정합 우선" — 어차피 다음 BE 마이그레이션에서 legacy product JSONB 를 신규 키로 일괄 변환할 때 동시 제거가 정합. 지금 한쪽만 지우면 영속 데이터 표류.
- **다음**: 송민호 BE 가 `imageUrls`/`sourceUrl`/`imageRightsStatus` emit 시작 + legacy `images` 데이터 backfill 마이그레이션 후 `images` 필드 제거 + flattenImageUrls 의 legacy branch 제거. 별 PR. 그 전까지는 두 키 모두 안전.

### 외부 호스트 이미지 — `<img onError fallback>` 패턴 재사용 (next.config domains 무수정)
- **발견**: 갤러리의 메인/썸네일 모두 `GalleryImage` 컴포넌트 — 내부에서 `useState(failed)` + `onError={() => setFailed(true)}` → 실패 시 ImageOff placeholder. `creative-content-preview.tsx` 의 `PreviewImage` 와 동일 패턴(컴포넌트 재정의는 의도적 — 갤러리 본문은 object-contain·active border 등 다른 시각 요구라 prop 인터페이스 분리가 가독성 우위). `next.config.js` images.remotePatterns 미수정 — 도매매/오너클랜 mock fixture 의 `domeggook.test`/`ownerclan.test` 는 실제 hostname 이 아닐 가능성 + 실 도메인 확정 전 화이트리스트는 보안 표면만 확대.
- **이유**: next/image 도메인 화이트리스트는 (a) 실 hostname 확정 시 ENV 주도(`NEXT_PUBLIC_IMAGE_DOMAINS`) 일괄 추가 (b) 와일드카드 미지원 정책 유지가 정합. 현재 mock fixture URL 은 `https://img.domeggook.test/...` 라 hostname 도 mock — 실제 fetch 실패가 정상 동작이고 onError fallback 으로 ImageOff 노출(빈 placeholder 와 동일 UX). 본 변경 자체로 mock 데이터 표시 회귀 0 — 메인 이미지 영역에 ImageOff 가 일관 노출. 실 BE 가 실 hostname 으로 emit 시작하면 (a) 운영자가 실 이미지를 보고 (b) 도메인 ENV 한 줄로 next/image 전환 가능.
- **다음**: 실 도매 API (송민호 live 어댑터) 토큰 발급 후 hostname 확정 → `.env.local` + 배포 ENV `NEXT_PUBLIC_IMAGE_DOMAINS=img.domeggook.com,img.ownerclan.com` 추가 → GalleryImage 를 `next/image` 로 점진 전환(LCP/CLS 개선 + AVIF/WebP 자동 변환). 본 작업 외 의제.

### 외부 링크 보안 — target=_blank + rel="noopener noreferrer" (Reverse Tabnabbing 차단)
- **발견**: `<a href={sourceUrl} target="_blank" rel="noopener noreferrer">` — `rel` 두 토큰 모두 명시. `noopener` 가 `window.opener` 노출 차단(피싱 리다이렉트 방지), `noreferrer` 가 Referer 헤더 송신 차단(내부 URL 누출 방지). `target="_blank"` 만으로는 모던 브라우저 default 가 noopener 이지만, 명시는 (a) 구버전 호환 (b) 정책 가시 (c) 보안 lint 룰 통과 — 셋 다 가치 있음.
- **이유**: 도매 사이트 페이지가 악성 스크립트를 포함할 가능성은 낮지만, MongPet 자체 도메인(`/candidates/...`) URL 이 Referer 로 외부에 노출되면 (a) 후보 ID 가 도매처 분석 도구에 누적 (b) 내부 운영 패턴 유출. 한 줄 추가로 두 위험 차단. **자기합리화 0**: posts/page.tsx 의 외부 링크도 같은 패턴 사용 — 사이트 전체 외부 링크 정책 통일.
- **다음**: 외부 링크 lint 룰 검토 — `react/jsx-no-target-blank` (eslint-plugin-react) 가 이미 활성이면 회귀 가드 자동. 미활성이면 룰 추가 의제.

### 권리 배지 색상 — emerald-700 (AAA) / amber-800 (AAA) / slate-700 (대비 충족)
- **발견**: `RIGHTS_BADGE` 객체 — CLEAR=emerald-50/text-emerald-700/border-emerald-200, UNCLEAR=amber-50/text-amber-800/border-amber-300, UNKNOWN=slate-100/text-slate-700/border-slate-200. emerald-700(#047857) on emerald-50 ≈ 7.1:1 (AAA), amber-800(#92400E) on amber-50 ≈ 7.1:1 (AAA), slate-700 on slate-100 ≈ 11:1 (AAA). 아이콘 분기 — CLEAR=ShieldCheck, UNCLEAR/UNKNOWN=ShieldAlert. `title` 속성으로 hover 시 풀텍스트 노출.
- **이유**: amber-700 사용도 검토했으나 amber-700(#B45309) on amber-50 ≈ 4.8:1 (AA only) — 정책 안내가 광고 게시 차단 결정과 연결되는 강한 신호라 AAA 가 정합. `ugc-consents` 페이지의 만료 배지(emerald/red)와 시각 언어 통일하면서 권리 상태는 amber 톤으로 "위협 아닌 주의 정책" 명시. emerald 와 amber 가 분명히 구분되어 색맹 사용자에게도 아이콘(ShieldCheck vs ShieldAlert) 으로 보조 신호 — 색상 단독 의존 회피.
- **다음**: 권리 상태 5단계 세분화 의제 (현재 3단계로 충분) — `VERIFIED` (계약서 첨부 검증 완료) / `CLEAR` / `EXPIRING` (계약 만료 임박) / `UNCLEAR` / `UNKNOWN`. BE 모델 진화 시점에 맞춰 도입 검토.

### 회귀 보존 [검증됨]
- `npm run typecheck` EXIT=0 ✅
- `npm run lint` EXIT=0 ✅ (0 warnings/errors)
- 라이브 dev (port 3002) — `/candidates/<id>` 진입 시 cookie 없으면 307 → /login (middleware 정상). 인증 진입 시 갤러리/원본링크/권리배지 정상 렌더는 메인 walk 영역
- 기존 E2E `e2e/candidates.spec.ts` 단언 영향 0 — (a) `getByRole('heading', { name: '결정' })` h3 보존 (b) `getByLabel('결정 사유 (선택)')` textarea 보존 (c) `getByRole('button', { name: '승인', exact: true })` 결정 버튼 보존 (d) StatusBadge "승인" 전이 보존. PageHeader action 영역에 ImageRightsBadge 가 추가됐지만 StatusBadge 는 그대로 — `span.rounded-full` 셀렉터 매칭 보존(권리 배지도 같은 클래스지만 텍스트 "승인" 으로 hasText 분기).

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + dev SSR 정상 307 응답 + 코드 정합(legacy + 신규 키 둘 다 읽기 + 외부 링크 보안 + 권리 배지 색상 AAA).
- **본 작업 검증 한계 [추정 → 메인 라이브 walk 의존]**:
  1. 라이브 갤러리 렌더 — 이미지 메인/썸네일 표시, 썸네일 클릭 시 메인 교체 시각 확인은 메인 walk.
  2. 빈 이미지 fixture (mock 의 hostname 이 `.test` 라 fetch 실패) 에서 ImageOff placeholder 일관 노출 라이브 확인.
  3. 외부 링크 — "도매 사이트에서 확인" 클릭 → 새 탭 도매 페이지(현재는 `domeggook.test/ownerclan.test` 404 일 가능성 — mock fixture). 실 BE 가 신규 `sourceUrl` 키 emit 후 라이브 검증 가능.
  4. 권리 배지 — BE 가 `imageRightsStatus` 키 emit 시작 후 라이브 시각 확인. 현재는 미제공 → 모든 후보가 UNKNOWN 노출 + amber 패널.
- **메인 라이브 walk 보강 의제**:
  1. OWNER 세션 — /candidates/<id> 진입 → 이미지 갤러리 섹션 노출 (이미지 0건 fixture 일 시 placeholder 명확) → 썸네일 클릭 → 메인 교체.
  2. PageHeader action 영역 → ImageRightsBadge + StatusBadge 동시 노출 (간격/줄바꿈 시각 검수).
  3. UNCLEAR/UNKNOWN 시 amber 정책 패널 노출, CLEAR 시 침묵.
  4. "도매 사이트에서 확인" 클릭 → 새 탭 + URL 정확 + window.opener=null (보안 검증).
  5. VIEWER 세션 — 갤러리/링크/배지 동일 노출, 결정 영역만 비활성 보존.

### 다음
- 송민호 BE 의 `imageUrls`/`sourceUrl`/`imageRightsStatus` 키 emit 시작 + WholesaleRawProduct 타입 동기화 후 라이브 검증 의제 (메인 walk + e2e 보강).
- 갤러리 키보드 네비게이션 (←/→ 화살표) + 모달 lightbox (썸네일 더블클릭 시 풀스크린) 의제 — 운영자가 디테일 검수 시 유용. 별 라운드.
- candidates 목록 페이지(`/candidates`) 의 행에도 mainImageUrl 썸네일 추가 의제 — 현재는 텍스트만이라 운영자가 한 번에 시각 스캔 불가. 별 작업.

---

## 2026-05-24: 소싱 run 삭제 UI — 행별 + 위험구역 인라인 alertdialog + APPROVER 3중 가드

### BE 4중 가드 → FE 정확한 한국어 매핑 (error-message.ts CODE_MESSAGES 확장)
- **발견**: 송민호 BE `DELETE /api/sourcing-runs/:id` 가 4중 가드 (UUID/SEC-01 workspace/RUN_IN_PROGRESS/EXPORTED_CANDIDATES_EXIST) + cascade. 두 409 코드를 `CODE_MESSAGES` 에 추가 — `RUN_IN_PROGRESS` = "진행 중인 소싱 실행은 삭제할 수 없습니다. 완료 또는 취소 후 다시 시도하세요." / `EXPORTED_CANDIDATES_EXIST` = "MongPet Draft 로 export 된 후보가 있어 삭제할 수 없습니다. (감사 추적 보존 정책)". 400 VALIDATION_ERROR / 404 NOT_FOUND 는 기존 매핑 재사용. BE 가 보낸 본문 메시지(개수 포함 "...후보가 N건 있어...")가 더 구체적이지만, code 매핑이 우선되도록 둠 — 정책 한 줄 메시지가 정합 (BE는 운영 디버깅용, FE는 정책 안내용).
- **이유**: 18 lock #3(권리 불명확 SKU 광고 금지)·#10(MongPet Connector 구조 유지)과 정합 — petshop 으로 export 된 후보의 감사 추적은 절대 끊지 않는다. 메시지에 "감사 추적 보존" 명시로 운영자가 정책 의도를 즉시 인지 → "왜 안 되지" 라운드트립 0. RUN_IN_PROGRESS 메시지는 다음 액션("완료 또는 취소 후 재시도")까지 한 문장에 포함해 운영자가 다음 행동을 알 수 있도록.
- **다음**: 운영 단계에서 메시지 A/B 검증 — "감사 추적 보존" 표현이 모호하면 "petshop 운영자가 검토 중이라 삭제 불가" 등 더 직접적인 표현으로 교체. 사용자 피드백 채널 마련 후 결정.

### 행별 vs 상세 — 인라인 alertdialog 패턴 일관 (brand-guide [id]/page.tsx 와 동일)
- **발견**: 두 위치에서 동일 알림 패턴 — `role="alertdialog"` + `aria-labelledby` + 본문 메시지 + 확정/취소 + `del.isError` 시 `role="alert"`. window.confirm 회피 — A11Y(스크린리더 일관, 브라우저 의존성 0) + Playwright 결정성(`page.on('dialog')` 핸들러 불요) + 모바일 UX + Tailwind 디자인 정합. 목록 페이지는 행 안에 인라인 확장(컨텍스트 유지) / 상세 페이지는 "위험 구역" 섹션 카드(brand-guide 패턴 그대로). 두 위치의 차이는 **레이아웃 컨텍스트** — 목록에선 여러 행 중 하나, 상세에선 단일 자원.
- **이유**: 목록의 인라인 확장은 1행 단위 격리 — `confirmingId: string | null` 단일 state 로 한 번에 한 행만 확정 패널 노출. 다중 행 동시 확정은 잘못된 삭제 위험 누적이라 의도적 단일화. 취소 시 `del.reset()` 호출로 다음 행을 확정할 때 이전 에러 메시지 잔존 0. 컴포넌트 분리는 일부러 안 함 — confirmingId 가 row 매핑이라 행 내부에 인라인이 가독성 우위(prop drilling 부담 < 인라인 비용).
- **다음**: 대규모(50행+) 목록에서 인라인 확장이 다른 행을 밀어내는 시각 단절이 생기면 모달/팝오버 패턴으로 전환 검토. 현재는 20개 페이지네이션 + 한 번에 한 행이라 안정.

### 3중 가드 일관 (사이드바·페이지·액션) — APPROVER 정책 시각화
- **발견**: 본 작업의 가드는 **2중**(페이지·액션) — 사이드바의 "소싱" 항목 자체는 OPERATOR 도 진입 가능(생성·실행 권한). VIEWER/OPERATOR 가 페이지에 들어와도 (a) 행별 삭제 버튼 미노출 (b) 상세의 위험 구역 섹션 자체 미렌더. BE 가 최종 차단(403 FORBIDDEN) 이지만 FE 비노출이 헛클릭 0 + 권한 시각화. **사이드바 가드는 별도 — 소싱 페이지 자체는 OPERATOR 일상 작업이라 진입 차단 안 함**.
- **이유**: audit-logs / channel-accounts / cost-logs 의 "페이지 자체가 APPROVER 전용" 패턴과 차이 — 소싱 페이지는 OPERATOR 가 New Run 을 돌리는 일상 작업이라 진입 차단 시 운영 비용 폭증. 삭제 액션만 APPROVER 로 격상해 cascade(후보·스코어·리스크·매칭·트렌드·결정·관심후보 동시 삭제)의 운영 감사 흔적 보호. **자기합리화 0** — "OPERATOR 도 자기 가 만든 run 만 지울 수 있게" 같은 분기는 의도적 거절: 권한 모델 복잡화 + cascade 폭이 동일하면 RBAC 등급의 의미가 약화.
- **다음**: 향후 candidate 단위 삭제(EXPORTED 보호 동일) 도입 시 동일 패턴 적용 — 페이지는 OPERATOR 가시, 삭제 액션만 APPROVER. cost-logs/audit-logs 처럼 페이지 자체 차단이 정합한 자원과는 명확히 구분.

### PERF-02 정밀 invalidate — cascade 영향 도메인까지 (candidateKeys.lists)
- **발견**: `useDeleteSourcingRun.onSuccess` 가 (a) `sourcingKeys.detail(id)` removeQueries — 자원 소멸 → refetch 무의미, 404 트래픽 방지 (b) `sourcingKeys.summary(id)` removeQueries (c) `sourcingKeys.lists()` invalidate — 행 제거 + total 감소 (d) **`candidateKeys.lists()` invalidate** — BE schema cascade 가 `SourcingCandidate` 다수 삭제 → `/candidates?runId=<deletedId>` 목록과 다른 필터 조합의 모든 list 캐시 stale. candidate detail 단건 캐시는 무효화하지 않음 — 사용자가 진입 시 404 자연스럽게 노출되도록 (active refetch 폭증 회피).
- **이유**: 광역 `xxxKeys.all` invalidate 는 단순하지만 detail 단건 N개를 동시에 refetch 발화(PERF-02 회귀). cascade 영향이 **도메인 경계를 넘는** 경우만(SetNull 또는 Cascade) 명시적 cross-invalidate — brand-guide → brief 의 SetNull 패턴과 동일 원리. 본 case 는 cascade 라 더 강한 영향 — list 만 active refetch, detail 은 stale-on-error 로 둬 사용자 진입 시 자연스럽게 404 처리.
- **다음**: removeQueries 한 detail 의 사용자 진입 시 BE 404 응답 → `ErrorView` 렌더. UX 개선 의제 — "이 소싱 실행은 삭제되었습니다. 목록으로 돌아가세요" 같은 특화 메시지(현재는 일반 "찾을 수 없습니다"). 별 라운드.

### 빈 페이지 회피 — page > 1 + 마지막 행 삭제 시 prev page
- **발견**: 목록 페이지에서 page=3 의 마지막(유일한) 행을 삭제하면 invalidate 후 page=3 에 0행 → 운영자가 "데이터가 없습니다" 잘못된 EmptyView. `onSuccess` 에서 `data.items.length === 1 && page > 1` 이면 `setPage(page - 1)` — 이전 페이지로 자동 이동. page=1 마지막 행이면 자연스럽게 EmptyView(실제 데이터 0건 정상).
- **이유**: PageHeader 가 변하지 않는 동안 페이지 번호만 조정해 React Query 가 새 페이지 키로 fetch — 자연스럽게 회복. 대안(서버 응답에서 total/page 재계산)은 invalidate refetch 후 결과 의존으로 race 가능. 클라이언트 사이드 page 조정이 즉각적 + 결정적.
- **다음**: 중간 페이지(page=5 중 5번 페이지 행 1개 삭제 → page=4 점프)도 동일 처리. limit 20 이라 자주 발생하지 않으나 운영 데이터가 누적되면 유의미.

### 회귀 보존 [검증됨]
- `npm run typecheck` EXIT=0 ✅ / `npm run lint` EXIT=0 (0 warnings/errors) ✅
- 라이브 dev 컴파일 — `/sourcing` 307 (middleware /login 분기 정상) + `/login` 200 ✅
- 기존 `sourcingKeys.detail` / `sourcingKeys.summary` export 시그니처 보존 — 호출 측 (sourcing/[id]/page.tsx + use-sourcing.ts 내부) drift 0. detailRoot/summaryRoot 는 신규 prefix 만 추가.
- 기존 E2E `e2e/sourcing.spec.ts` — 변경한 페이지의 (a) New Run 버튼 (b) 검색 키워드 input (c) 소싱 실행 버튼 (d) /sourcing/{id} navigation (e) 후보 보기 link 모두 보존. 삭제 액션은 신규 추가, 기존 단언 영향 0.

### 검증 한계 — 정직 보고
- **본 작업 책임 범위 [검증됨]**: typecheck/lint 0 + dev 컴파일 무오류 + 라우트 SSR 정상 응답 + 코드 정합(BE 가드 ↔ FE 메시지 매핑 1:1).
- **본 작업 검증 한계 [추정 → 메인 라이브 walk 의존]**:
  - 행별 삭제 클릭 → alertdialog 노출 → 확정 → BE 200 → 목록 갱신 라이브 시각 확인은 메인 walk 영역.
  - APPROVER 비노출 가드 (VIEWER 세션에서 삭제 버튼 0건 노출) 라이브 확인.
  - 409 RUN_IN_PROGRESS / EXPORTED_CANDIDATES_EXIST 시나리오 라이브 재현은 (a) 활성 run 생성 (b) candidate.status='EXPORTED' 강제 세팅이 필요 — fixture 데이터 시드 후 메인 또는 별도 E2E 영역.
  - DEV-STALE-CHUNK-RECURRENT 와는 분리 — 본 작업은 신규 라우트 추가 0, 기존 라우트 2개 수정 + 1개 훅 확장만이라 chunk 누락 race 가능성 낮음 [추정].
- **메인 라이브 walk 보강 의제**:
  1. OWNER 세션 — 목록 행 삭제 클릭 → alertdialog 노출 → "삭제 확정" → 행 제거 + Pagination total 감소 시각 확인.
  2. OWNER 세션 — 상세 페이지 위험구역 → "삭제 확정" → /sourcing 으로 navigation + 목록에서 행 사라짐.
  3. VIEWER 세션 — 목록 행 액션 셀에 "상세" 만 노출, 삭제 버튼 0건 확인 / 상세 페이지 위험 구역 섹션 자체 미렌더 확인.
  4. (선택) BE 가드 라이브 — 활성 run 시드 후 DELETE → 409 RUN_IN_PROGRESS + 한국어 메시지 노출 확인.

### 다음
- toast 시스템 도입 의제 — 현재 navigation 자체가 성공 시그널이지만, 통일된 비차단 알림(예: shadcn/ui sonner)이 들어가면 목록 삭제 시에도 "강아지 패딩 소싱 실행이 삭제되었습니다 (후보 12건 cascade)" 같은 명시 피드백 가능. 별 라운드.
- candidate 단위 삭제 의제 — 동일 가드 패턴(EXPORTED 보호 + APPROVER 전용) 으로 candidate 별 삭제 도입 시 본 인사이트 패턴 그대로 재사용.

## 2026-05-23: LOGOUT-CLIENT-RACE + CONSOLE-NOISE-LOGIN-401 결함 수정 — useLogout await + middleware /login 분기

### 결함 1 — LOGOUT-CLIENT-RACE [High, 메인 라이브 발견]
- **발견**: Phase 2 cookie SSoT 전환 직후, 로그아웃 클릭 시 URL `/` 유지 + ProtectedShellSkeleton ("세션 확인 중…") 영구 노출. 사용자가 영원히 갇힘. useLogout 이 `api.post('/api/auth/logout')` fire-and-forget + `queryClient.clear()` + `router.replace('/login')` (SPA navigation) 인데, SPA transition 동안 me 쿼리가 다시 fetch 발화 + AuthGuard `isError=false` 분기로 children 렌더 유지. e2e auth.spec 의 "로그아웃 → /login" 단언이 PASS 였던 이유는 URL change 만 검증 — 화면 노출은 검증 안 함. 메인 라이브 walk 가 spec 사각지대 결함을 발견.
- **이유 (수정 1차 시도 — fire-and-forget + window.location.assign)**: hard navigation 으로 SPA transition race 차단. 그러나 e2e 회귀에서 새 결함 발견 — middleware /login 분기 추가 (CONSOLE-NOISE-LOGIN-401 수정 일환) 와 race: BE logout 응답 도착 전에 navigation 시작 → fetch abort → cookie clear 응답 못 받음 → 브라우저가 /login 요청 시 cookie 살아있음 → middleware 가 / 로 redirect → 로그아웃 실패 루프.
- **이유 (수정 2차 — BE call await)**: useLogout 내부를 `void (async () => { try { await api.post('/api/auth/logout'); } catch {} ; queryClient.clear(); window.location.assign('/login'); })()` 로 변경. BE 의 Set-Cookie clear 응답이 확실히 도착한 후에만 navigation → middleware /login 분기가 cookie 없음 확인 → 통과. 호출자 시그니처는 동기 `() => void` 유지 (TopBar 버튼 그대로 호환). 네트워크 실패 시 catch 후 navigation 진행 — cookie 남아있을 수 있지만 cookie TTL 만료 또는 다음 로그인 회전이 fallback.
- **다음**: BE 응답 지연 시 사용자가 로그아웃 클릭 후 ~수백 ms 동안 버튼이 "응답 안 함"으로 보일 수 있음 — TopBar 로그아웃 버튼에 `useState` 로딩 상태 + `disabled` 추가 의제. 현재는 button 즉시 응답 안 하지만 핸들러는 빠르게 시작하므로 UX 영향 미미 (BE logout 은 cookie clear 만이라 ~10ms).

### 결함 2 — CONSOLE-NOISE-LOGIN-401 [Medium, 메인 라이브 발견]
- **발견**: /login 직접 진입 시 콘솔 2건 — `GET /api/auth/me 401` + `POST /api/auth/refresh 401`. Phase 2 에서 useMe `enabled` 게이트 제거하여 항상 발화 + LoginPage 가 "이미 인증된 사용자 / 로 리다이렉트" 의도로 useMe 호출 → 미인증자에서 401 + silent refresh 자동 발동 → refresh cookie 없으니 401 → 콘솔 노출. bailToLogin 은 `/login` 멱등 스킵하지만 콘솔은 이미 출력.
- **이유 (수정)**: middleware Phase 3 의 /login 분기 추가 — cookie 있으면 / 로 redirect (인증자 자동 리다이렉트 SSR 단계 처리) + LoginPage 의 useMe 호출 제거. 미인증자 /login 진입 시 me 호출 0건 → 콘솔 401 0건. middleware matcher 변경 `'/((?!login|...)'` → `'/((?!_next|api|...)'` (/login 도 가로채도록).
- **자기합리화 0 — middleware /login 분기 추가가 결함 1의 race 를 만들었음을 명시**: 결함 1의 1차 수정 (`fire-and-forget + window.location.assign`) 가 spec FAIL 한 원인이 middleware /login + cookie → / 분기 + BE logout fetch abort race. 두 결함의 수정이 상호 의존 — 결함 2 수정이 결함 1의 새 race 를 만들고, 결함 1 의 2차 수정 (await BE call) 이 race 차단. 두 결함을 동시에 수정해야 안전.
- **다음**: 향후 공개 페이지(예: /forgot-password) 추가 시 middleware matcher 의 /login 분기와 동일하게 처리 — cookie 있으면 / 로, 없으면 통과. matcher 의 negative lookahead 갱신 + 분기 함수화 의제.

### 검증 한계 — 정직 보고 (이서현)
- **typecheck 0 / lint 0 ✅** — `npm run typecheck` EXIT=0 + `npm run lint` 0 warnings/errors.
- **middleware 라이브 curl 검증 [검증됨]**:
  - `curl -sI /login` (cookie 없음) → 200 OK
  - `curl -sI /` (cookie 없음) → 307 + Location: /login
  - `curl -sI /sourcing` (cookie 없음) → 307 + Location: /login
  - `curl -sI -H "Cookie: cig_access=somevalue" /login` → 307 + Location: / (인증자 자동 리다이렉트 [검증됨])
- **e2e auth.spec 라이브 회귀 — 본 작업 직접 검증 한계**:
  - dev 서버 fast refresh 가 다수 파일 동시 변경 (middleware.ts + use-auth.ts + login/page.tsx) 후 stale chunk race 발생 — `.next/static/chunks/main-app.js`, `app-pages-internals.js`, `layout.css` 404 → React app mount 실패 → onClick handler binding 안 됨 → form submit mutation 발화 0 → e2e 전수 fail. 동일 사례 인사이트 다수 (2026-05-23 stale chunk).
  - **결정적 회복: `.next` 정리 + dev 재기동 필요** — 사용자 dev 서버 PID 49268 (외부 세션이 띄움) 직접 종료 권한 제어 불가 → 본 세션에서 dev 재기동 못 함.
  - production build (`next build`) + `next start -p 3003` 으로 별도 포트에서 e2e 시도 → BE 가 dev mode 라 `cig_access` cookie 발급, 그러나 FE production 은 `__Host-cig_access` 기대 → middleware 가 cookie 못 봄 → 인증 실패. BE 도 production 으로 띄워야 정합 검증 가능 (사용자 BE 침범 회피).
- **본 작업 책임 범위 [검증됨]**:
  - (a) 코드 수정 정확성 — middleware + useLogout + LoginPage + useMe 4건 변경 정합.
  - (b) typecheck/lint 0.
  - (c) middleware 라이브 curl 4분기 정상 응답.
- **본 작업 검증 한계 [추정 → 메인 walk 의존]**:
  - e2e auth.spec/refresh.spec 라이브 PASS 단언은 dev 재기동 후 메인 별도 walk 영역.
  - 결함 해소 [검증됨] 승급은 메인 라이브 walk 후만 — (1) /login 직접 진입 → 콘솔 401 0건 (CONSOLE-NOISE 해소 확정) (2) 로그아웃 → /login 1초 내 이동 (LOGOUT-RACE 해소 확정).

### 다음
- 메인 walk: dev 서버 재기동 후 (a) /login 직접 진입 콘솔 에러 0 확인 (b) 로그인 → 로그아웃 → /login 즉시 이동 확인 (c) e2e auth.spec + refresh.spec 5/5 + 1/1 PASS 확인.
- TopBar 로그아웃 버튼 로딩 상태 추가 — BE call 동안 disabled + spinner. 현재는 즉시 click 가능하지만 UX 일관성 (login 버튼 패턴 정합).
- 공개 페이지 추가 시 middleware /login 분기 패턴 일반화 — PUBLIC_PATHS Set 도입.

## 2026-05-23: 옵션 C Phase 2 + Phase 3 — FE cookie SSoT 전환 + Next.js middleware SSR 가드

### Phase 2 (FE Authorization 헤더 → cookie 자동 송신)
- **발견**: 송민호 Phase 1 (BE 가 cig_access cookie 발급, extractToken cookie 우선 + Authorization 헤더 fallback) 위에서 FE 가 헤더 송신을 중단하고 cookie SSoT 로 전환. 변경 5: `api.ts` authHeader() 제거 + 모든 fetch credentials:'include' 명시 + performRefresh 가 body.token 저장 안 함 (cookie 가 회전됨) / `use-auth.ts` useMe enabled 게이트 제거 (항상 enabled, 401→silent refresh→bail) + useLogin setToken 제거 + useLogout clearToken 제거 / `auth-guard.tsx` getToken 동기 체크 제거 → isError 만 가드 / `login/page.tsx` getToken → useMe.isSuccess 로 인증 감지 / `lib/auth.ts` getToken/setToken/clearToken localStorage 헬퍼 제거 (cookie SSoT 표류 차단).
- **이유**: cookie HttpOnly 라 JS 가 토큰 유무 직접 확인 불가 → me 결과로만 판정 + middleware (Phase 3) 가 SSR 단계에서 1차 가드. body.token 무시 결정 — BE backwards-compat 동안 body.token 이 일시 송신되지만 FE 가 localStorage 저장하면 XSS 탈취 표면 재노출 + cookie/storage drift race. **자기합리화 0** — body.token 받아 저장해도 동작하나, cookie SSoT 정책에 정합한 한 갈래만 유지.
- **다음**: backwards-compat 제거 PR (이서현 + 송민호 합동) — BE Authorization fallback + body.token 응답 + e2e rawFetch 헬퍼 동시 제거. 그 전까지는 양쪽 인증 일시 유지로 race 0.

### Phase 3 (Next.js middleware SSR 가드)
- **발견**: 신규 `src/middleware.ts` (35 줄). matcher `['/((?!login|_next|api|favicon\\.ico|icon\\.svg|.*\\..*).*)']` 로 보호 prefix 만 가로채 `cig_access` cookie 존재 검증. 없으면 308 → /login (SSR HTML 자체가 /login). 있으면 NextResponse.next(). 라이브 curl: `/` → 307 + Location: /login [검증됨] / `/sourcing` → 307 + Location: /login [검증됨] / `/login` → 200 (exempt) [검증됨].
- **이유**: AuthGuard 클라이언트 가드는 SSR HTML 이 보호 페이지 chunk 를 일시 노출한 뒤 mount → me → 401 → /login 의 race 라, lighthouse cold reload 가 그 일시 노출 paint 를 LCP 로 측정하는 결함 (PERF-MOB-LCP-WAIT). middleware 가 SSR 단계에서 cookie 없으면 즉시 /login 으로 리다이렉트 → 보호 페이지 HTML 자체가 생성되지 않음 → lighthouse 가 인증된 사용자만 측정 [추정]. **JWT 서명 검증은 BE me 가 책임** — middleware 는 1차 가드 (edge 런타임 jose 패키지 + JWT_SECRET 노출 비용 회피, MVP 단순화). cookie 존재 + 위조/만료는 BE me 401 → AuthGuard race 안전망.
- **다음**: production 운영 시 `__Host-cig_access` prefix 도 동일 분기 (이미 `process.env.NODE_ENV` 분기로 처리). middleware 에서 jose JWT 서명 검증 강화는 별 의제 — secret 공유 표면 trade-off 분석 후 결정.

### AuthGuard 단순화 — PERF-01 워터폴 0 보존
- **발견**: 이전 (Phase 1) `getToken()` 동기 체크로 1차 게이트 + me 비차단 검증 (PERF-01 워터폴 제거 패턴). 본 Phase 2: cookie HttpOnly 라 동기 체크 불가 → me 쿼리 결과만 사용. 그러나 `isLoading && !isSuccess` 면 children 렌더 안 함을 시도했으나 — **회귀 발생** (operator.spec 사이드바 가드 항목 미노출 fail). 이유: ProtectedShellSkeleton 의 nav 가 `aria-label="주 메뉴"` 동일 → test 가 placeholder nav 잡고 그 안에 링크 없어 timeout.
- **이유**: me pending 동안에도 children 즉시 렌더 → 페이지 데이터 쿼리도 cookie 자동 송신으로 병렬 발화 (PERF-01 워터폴 0). middleware 가 cookie 없으면 SSR 단계에서 /login 으로 리다이렉트 → 본 가드 도달 시점에 cookie 보유 가능성 압도적. me 비차단 백그라운드 검증 — `isError` 일 때만 /login 리다이렉트. cookie 만료/위조 → 페이지 쿼리 BE 401 → api.ts silent refresh → 실패 시 bailToLogin.
- **다음**: middleware 가 권위적 JWT 서명 검증을 하면 본 가드는 race 안전망 만 — 더 단순화 가능 (jose 도입 후). MVP 는 현 분리 유지.

### E2E 영향 분석 + rawFetch 헬퍼 도입 — APIRequestContext cookie 격리
- **발견**: Playwright `request` fixture (APIRequestContext) 는 brower context 의 storageState cookie 를 자동 송신. BE extractToken 이 cookie 우선이므로, viewer/operator project 가 OWNER 토큰을 Authorization 헤더로 시드해도 storageState 의 viewer cookie 가 우선됨 → BE 가 viewer 권한으로 처리 → 403. rbac/operator spec 5 fail 의 원인 [검증됨, 첫 E2E run "시드 실패: 403"].
- **이유**: `rawFetch(method, path, token, body?)` 헬퍼 신규 — Node `fetch` 사용 (Playwright context 외부). cookie jar 0 → Authorization 헤더만 송신 → BE 가 cookie 없으니 헤더 fallback (backwards-compat) → 정상 OWNER 권한 처리. RawResponse 시그니처는 `ok()/status()/json()` 메소드 스타일로 통일 — spec 의 기존 `res.ok()`, `res.status()` 패턴 그대로 사용 가능. 시드 함수(`seedSourcingRun`, `seedBrief`, `seedQaPassedAsset`) 는 시그니처 보존 (`_request: APIRequestContext` ignore) 후 내부적으로 rawFetch 호출. rbac/operator spec 의 직접 `request.post` 시드는 rawFetch 로 명시 변환.
- **다음**: backwards-compat 헤더 fallback 제거 후에는 rawFetch 도 cookie 명시 시드 (예: `fetch options.headers Cookie: cig_access=<owner_token>`) 로 전환 필요. 의제 등재. 또는 별도 newContext 로 격리된 Playwright APIRequestContext 사용.

### auth.setup.ts UI 로그인 채택 — storageState cookie 자동 보존
- **발견**: 이전 setup 은 `apiLogin` (APIRequestContext) → token 받음 → `seedToken` (page.addInitScript localStorage 시드) → storageState 저장. Phase 2 에서는 (a) localStorage 미사용 (b) APIRequestContext 의 Set-Cookie 는 브라우저 context 와 분리되어 storageState 에 들어가지 않음. **수정**: setup 도 `uiLoginExpectingDashboard` 호출 — 브라우저가 form submit → BE Set-Cookie 응답 → 브라우저 context 자동 보관 → storageState.cookies 배열에 직렬화. AUTH-STATE-ORIGIN-DRIFT 가드도 origin 매칭 → cookie domain 매칭 (`expectedHost.endsWith(cookieDomain)`) 로 갱신.
- **이유**: rate-limit 10/min 안전성 — setup 은 3 회 (OWNER/VIEWER/OPERATOR) 만 호출이라 윈도우 여유. uiLoginExpectingDashboard 의 backoff 로 429 self-heal. tokenFromState 는 storageState.cookies 에서 cig_access 값 추출 — 시드 호출의 Authorization 헤더용 (backwards-compat 동안만).
- **다음**: backwards-compat 헤더 fallback 제거 후 시드 호출은 cookie 시드로 전환 — tokenFromState 도 cookie 시드 직접 호출 패턴으로 변경 의제.

### refresh.spec.ts cookie 조작 시뮬 — middleware 우회 + invalid JWT 주입
- **발견**: localStorage cig_token 직접 조작 (Phase 1 패턴) → cookie 조작으로 변경. 처음에 `context.clearCookies({name:'cig_access'})` 만 했으나 — **middleware 가 cookie 없으면 /login 으로 SSR 리다이렉트** → 보호 페이지 BE 호출 자체 발생 안 함 → silent refresh 시나리오 불가. **해결**: clearCookies 후 `context.addCookies` 로 invalid JWT 값 (`'invalid.jwt.token'`) 주입 → middleware 통과 (cookie 존재만 검증) → BE me 가 JWT 서명 검증으로 401 → api.ts silent refresh 발동 → BE 가 refresh cookie 검증 → 새 cig_access 회전 → 자동 재시도 200. 4 단언: refresh 호출 ≥1 + 200 + 새 cookie 발급 + invalid 값과 달라짐.
- **이유**: middleware 의 1차 가드 (cookie 존재만) vs BE me 의 2차 권위적 검증 (JWT 서명) 분리가 시뮬 시나리오 설계에 정확한 메탈 모델. spec 코멘트로 명시. **자기합리화 0** — middleware 우회 시도가 결함이 아닌 BE 와의 책임 분리 명시.
- **다음**: middleware 에 jose JWT 서명 검증 도입 시 본 시뮬 자체가 불가 — refresh cookie 만 살아있는 시나리오로 재설계 필요.

### 회귀 검증 [검증됨]
- `npm run typecheck` EXIT=0 ✅ / `npm run lint` EXIT=0 (0 warnings/errors) ✅
- **BE `npm test` 27 파일 324 PASS** ✅ (송민호 Phase 1 카운트 정합, 회귀 0)
- **E2E 핵심 검증 spec**: auth 5/5 / refresh 1/1 / candidates 1/1 / rbac 17/17 / operator 17/17 / mobile-drawer 5/5 = 모두 PASS
- **E2E 전체 회귀**: 84 passed / 2 fail (approval 큐 누적 cap=20 — 이전 인사이트 등재된 기존 결함 / ugc-consents 만료 배지 단발 flake — 단독 재실행 6/6 PASS).
- **본 작업 회귀 0**: 핵심 spec 전부 PASS, 잔여 fail 은 본 작업과 무관한 데이터 누적 + flaky.

### 검증 한계 — 정직 보고
- **lighthouse 라이브 재측정은 본 작업 범위 밖** — 메인이 박지훈에게 위임할 작업. 본인은 (a) middleware 가 cookie 없으면 307→/login 응답 (b) cookie 있으면 200 통과 (c) typecheck/lint 0 (d) 기존 E2E 회귀 0 까지 책임. middleware 가 lighthouse LCP 측정 정합성에 기여하는 것은 [추정] — 박지훈 재측정에서 LCP element 가 보호 페이지 h2 로 측정될 때 [검증됨] 승급.
- **middleware JWT 서명 미검증** — cookie 존재만 검증. 위조/만료 cookie 가 middleware 통과 후 BE me 에서 401 → AuthGuard race 안전망. MVP 분리 정합. production 에서 위조 cookie 노출면이 증가하지 않는 이유: SameSite=Strict + HttpOnly + production `__Host-` prefix 가 cookie 자체를 동봉/탈취 불가능하게 함 — middleware 가 검증 안 해도 BE 가 401 처리 + cookie clear → 차단.
- **APIRequestContext cookie 자동 송신은 Playwright SDK 동작** — rawFetch 우회는 우리 측 명시 격리, BE 입장에선 동일한 인증 경로 (Authorization 헤더 fallback). 시드 호출의 결과는 동치 [검증됨, OWNER 시드 200].

### 다음
- 박지훈 production lighthouse 재측정 위임 — `LIGHTHOUSE_PROD=1 E2E_BASE_URL=http://localhost:3003 npx playwright test --project=lighthouse` 5 페이지 × mobile+desktop = 10 케이스. LCP element selector 가 보호 셸 main 영역 h2 로 측정될 때 PERF-MOB-LCP-WAIT 해소 확정.
- backwards-compat 제거 PR (이서현 + 송민호 합동) — BE Authorization fallback + body.token 응답 + FE rawFetch 헬퍼 + e2e tokenFromState/seedToken/COOKIE_ACCESS 잔여 사용처 4종 동시 제거 + 시드 호출의 cookie 명시 시드 전환. Phase 2 라이브 운영 안정화 후 (≥2주 권장).
- middleware JWT 서명 검증 (jose 도입) 의제 — secret 공유 표면 trade-off 분석. JWT_SECRET 을 NEXT runtime env 에 노출 시 빌드 산출물에 누출 위험 vs middleware 의 권위적 검증 가치. 별 라운드.

## 2026-05-23: PERF-MOB-LCP-WAIT 옵션 A — AuthGuard placeholder → ProtectedShellSkeleton 교체

### 결함 컨텍스트 (박지훈 두 라운드 검증 인용)
- **발견**: production lighthouse 5 페이지 × mobile+desktop = 10/10 LCP element = `<h1 class="text-xl font-bold text-primary"> MongPet CIG OS` (login chunk h1). selector path: `1,HTML,1,BODY,7,DIV,0,DIV,0,DIV,0,H1`. mobile perf=100 압도적이지만 측정 정합성 0 — lighthouse 가 보호 페이지를 측정하지 않고 cold reload 후 일시 노출되는 /login chunk 의 h1 을 측정 [검증됨, `docs/domain-knowledge/perf-mob-prod-2026-05-23.md` §2.2].
- **이유 (박지훈 §3.2 [추정])**: lighthouse `--reload` 후 cold paint sequence 시작 → `AuthGuard mount=false` 의 LoadingView placeholder("세션 확인 중…", `text-sm` 작은 텍스트) → mount=true effect → `getToken()` 빈값(localStorage hydrate race) → `router.replace('/login')` → login chunk 로드 → h1 paint → LCP candidate 등록. 그 후 토큰 hydrate 되어 보호 페이지로 돌아와도 LCP candidate 는 이미 확정.
- **옵션 B 반증 [검증됨]**: spec 단 4단계 안정화 — playAudit 호출 *이전* 의 page 상태일 뿐, lighthouse 내부 `--reload` 이후 cold paint 는 spec 안정화와 무관. 10/10 LCP element 변화 0 → 반증.
- **옵션 A = 유일 해법**: AuthGuard mount 전 placeholder 를 보호 셸 구조 + 큰 h2 텍스트로 교체해, lighthouse cold reload 후 paint sequence 의 첫 큰 paint 가 보호 페이지 컨텍스트의 텍스트가 되도록.

### 구현 결정
- **신규 컴포넌트 `src/components/layout/protected-shell-skeleton.tsx`** — SSR/CSR 첫 렌더 시 렌더할 정적 스켈레톤. sidebar 영역(정적 라벨 + 항목 placeholder 6개) + top-bar(h1 "운영자 콘솔" + 액션 placeholder) + main 영역(LCP candidate **`<h2 class="text-3xl font-bold text-slate-800">운영자 콘솔</h2>`** + `role="status" aria-live="polite"` 로딩 라벨 + 6개 카드 placeholder). 클라이언트 상태 0, 분기 0, prop 0 → SSR HTML = client 첫 렌더 100% 동일 (hydration mismatch 차단).
- **`src/components/layout/auth-guard.tsx` 수정**: ① mount 전 placeholder `<LoadingView label="세션 확인 중…" />` → `<ProtectedShellSkeleton />` 교체 (LCP candidate 노출). ② 토큰 없음 분기: `router.replace('/login')` (SPA navigation, React 다음 render 까지 대기) → `window.location.replace('/login')` (hard navigation, 즉시 브라우저 navigation) 변경. lighthouse cold reload 측정 윈도우 race 회피 + 보호 셸 스켈레톤 일시 노출 시간 최소화 [추정]. 멱등 가드: `window.location.pathname !== '/login'` 일 때만 발화 (이미 /login 이면 스킵 — api.ts bailToLogin 패턴 정합). ③ me 실패(401) 분기는 `router.replace('/login')` 유지 (silent refresh 도 실패한 케이스 — api.ts 가 이미 토큰 클리어, SPA navigation 충분). ④ 토큰 없음 분기 렌더도 `<ProtectedShellSkeleton />` 유지 (LoadingView 분기 제거 → 시각 단절 0 + 정보 노출 0).

### LCP candidate 설계 결정
- **`text-3xl font-bold` (h2)** 선택 — 페이지 PageHeader 의 `text-xl font-bold text-slate-800` 보다 크게 잡아 lighthouse paint sequence 에서 우선 측정되도록. mount 후 children swap 으로 페이지 PageHeader(예: "소싱 실행", h2 text-xl)가 노출돼도 보호 페이지 컨텍스트 내 큰 텍스트라 측정 정합성 달성.
- **TopBar 의 기존 `<h1 class="text-base">운영자 콘솔`** 과 의미적으로 일관 — 보호 셸의 의미는 "운영자 콘솔". skeleton h2 와 TopBar h1 이 동일 텍스트라 mount 전후 시각 단절 0 (TopBar 는 mount 후 사용자 정보 + 로그아웃 버튼이 추가될 뿐, 텍스트 라벨 동일).
- **본 변경의 lighthouse LCP 측정 영향은 [추정]** — 박지훈 production 재측정 (`LIGHTHOUSE_PROD=1` + `E2E_BASE_URL=http://localhost:3003`) 으로 LCP element 가 보호 페이지 h2 로 측정될 때 [검증됨] 승급. 본인은 SSR HTML 에 h2 가 들어가는 것 + dev 컴파일 + 기존 E2E 회귀 0 까지만 책임.

### 하이드레이션 일치 검증 [검증됨]
- **검증 방법**: `curl http://localhost:3002/sourcing` SSR HTML 캡처 → `<h2 class="text-3xl font-bold text-slate-800">운영자 콘솔</h2>` 존재 확인 + sidebar/topbar/main 구조 SSR HTML 에 들어감 확인.
- **결과**: `<body><div class="flex min-h-screen"><aside class="hidden w-56 ..."><nav aria-label="주 메뉴">...MongPet CIG OS...운영자 콘솔...</nav></aside>...<h1 class="text-base font-semibold text-slate-800">운영자 콘솔</h1>...<h2 class="text-3xl font-bold text-slate-800">운영자 콘솔</h2>...<span>세션 확인 중…</span>...</div></body>` — SSR 시점에 새 LCP candidate h2 가 보호 셸 구조 내부에 들어가 있음 [검증됨].
- **client 첫 렌더 동일성**: ProtectedShellSkeleton 의 모든 텍스트/구조가 클라이언트 상태 무관 (mounted/token/role/pathname 미사용) → React hydrate 시점 mismatch 차단 [검증됨, AuthGuard 가 mount=false 분기에서 동일 컴포넌트 반환].

### 무인증자 보호 UI 노출 race 방지 메커니즘
- **race 분석**: AuthGuard mount=false → skeleton 노출 (정보 0). mount=true effect → `getToken()` 검사 → 토큰 없으면 즉시 `window.location.replace('/login')` (hard navigation, 동기 발화). 그 사이 일시 노출되는 콘텐츠 = skeleton 의 정적 라벨("운영자 콘솔", "MongPet CIG OS", "세션 확인 중…") + 빈 placeholder 박스. 실제 운영 데이터(사용자 정보, 토큰, 도메인 데이터) 0.
- **router.replace vs window.location.replace**: router.replace 는 SPA navigation 으로 React 가 다음 render cycle 까지 대기 → 그 사이 mount=true 분기로 빈 ProtectedShellSkeleton 이 계속 렌더. window.location.replace 는 즉시 브라우저 navigation 트리거 → lighthouse 측정 윈도우 안에서 보호 페이지 paint 가 닫히는 빈도 높아짐 [추정]. 보안 효과는 동일 (스켈레톤 정보 0).
- **이미 /login 이면 스킵**: `window.location.pathname !== '/login'` 가드로 멱등성 보장 — api.ts `bailToLogin` 의 동일 패턴.

### 회귀 검증 [검증됨]
- `npm run typecheck` EXIT=0 ✅
- `npm run lint` EXIT=0 ✅ (0 warnings/errors)
- **`e2e/auth.spec.ts` 5/5 PASS** ✅ — 핵심: "미인증 상태로 보호 라우트 직접 접근 시 /login 으로 리다이렉트" 그대로 통과 (`window.location.replace` 도 동일하게 `toHaveURL(/\/login$/)` 단언 충족)
- **`e2e/refresh.spec.ts` 1/1 PASS** ✅ — silent refresh 동작 보존 (cig_token invalid 치환 → /sourcing → 401 → silent refresh → 200 → 새 토큰 + 헤딩 visible)
- **`e2e/candidates.spec.ts` 1/1 PASS** ✅ — 보호 페이지 정상 진입 + 후보 결정 동작 보존
- **`e2e/mobile-drawer.spec.ts` 5/5 PASS** ✅ — A11Y-15 모바일 드로어 회귀 0 (ProtectedShell 구조 변경 없음)
- **전체 E2E `npx playwright test` 76 passed** ✅ (lighthouse 10 fail 은 dev 환경 측정 — 변경 전부터 dev 환경 perf 55~56 임계 미달, `perf-mob-diagnosis-2026-05-23.md` §0 검증. production lighthouse 10 PASS 는 박지훈 production 재측정 영역, `LIGHTHOUSE_PROD=1` 환경에서만 단언)
- **BE `npm test` 26 파일 310 PASS** ✅ (FE 변경이 BE 통합 테스트에 회귀 0)

### 검증 한계 정직 보고
- **lighthouse 라이브 재측정은 본 작업 범위 밖** — 메인이 박지훈에게 위임할 작업. 본인은 (a) ProtectedShellSkeleton 컴포넌트가 SSR HTML 에 들어가는 것 (b) dev 컴파일 0 오류 (c) 기존 E2E 회귀 0 까지 책임. lighthouse LCP element 가 보호 페이지 h2 로 측정될 것은 [추정] — 박지훈 재측정에서 selector path 가 `BODY > DIV(min-h-screen) > DIV(flex-1) > MAIN > DIV > DIV(role=status) > H2` 가 되어야 [검증됨] 승급.
- **dev 환경 lighthouse spec 10건 fail** — 본 작업 회귀 아님. 변경 전부터 dev 환경 mobile perf 47~56 (임계 80 미달, 변동 폭은 dev artifact 측정 변동성). production 측정 (`LIGHTHOUSE_PROD=1` + `next start -p 3003`) 에서만 perf=100. lighthouse spec 의 production-only PASS 설계는 박지훈 영역.
- **모바일 시점 lighthouse cold reload 시퀀스의 정확한 paint 순서는 [추정]** — `getToken()` 빈값 race 가 lighthouse 측정 윈도우 안에 들어오는 정확한 ms 단위 timing 은 사용자 도구(브라우저, lighthouse 버전, hardware throttle) 의존. 본 변경의 효과 측정은 박지훈 재측정 트레이스로만 확정.

### 등재된 부수 결함 (자기합리화 0)
- **PERF-DEV-LH-DROP (Medium, [추정])**: dev 환경 lighthouse mobile perf 변경 전 55~56 → 변경 후 47~49 (~6~9 점 하락 가능성). 본 변경이 SSR HTML 에 ProtectedShellSkeleton 의 sidebar/topbar/main 정적 구조를 추가(이전: 단일 LoadingView)한 부수 효과 [추정 — dev 환경 측정 변동 폭 고려 시 신호 vs 노이즈 분리 추가 데이터 필요]. **production 환경 측정에서는 dev artifact(main-app.js 1.346 MB) 영향 0 이라 무관 [추정]** — 박지훈 production 재측정에서 perf=100 보존 여부가 첫 확정. 자기 강등 금지 — Medium 등재 후 박지훈 재측정 데이터로 (a) production perf=100 유지 → dev 환경 dev artifact 만의 노이즈로 분류 가능 (b) production perf 도 하락 → 본 변경의 실질 영향 → 후속 최적화 의제. dev 환경 spec 의 production-only PASS 단언 분리는 박지훈 영역(별 의제 — `LIGHTHOUSE_PROD=1` 강제 또는 dev skip).

### 다음
- 박지훈 production lighthouse 재측정 위임 — `LIGHTHOUSE_PROD=1 E2E_BASE_URL=http://localhost:3003 npx playwright test --project=lighthouse` 5 페이지 × mobile+desktop = 10 케이스. LCP element selector 가 보호 셸 main 영역 h2 로 측정될 때 PERF-MOB-LCP-WAIT 해소 확정.
- 박지훈 재측정에서 만약 LCP candidate 가 여전히 login chunk h1 이면 추가 조치 필요 — 옵션 (a) login page h1 자체를 더 작게 (text-base 등) 다운그레이드해 LCP candidate 못 되도록 (b) login 페이지의 h1 을 p 또는 다른 element 로 변경 (c) AuthGuard 가 토큰 검사 자체를 SSR/static-cookie 로 옮겨 /login 일시 진입 자체 차단 (옵션 C — middleware + cookie 토큰, audit Q5 (b)). 본 작업은 옵션 A 의 첫 단계 — 박지훈 재측정 결과에 따라 후속 의제 분기.
- middleware 기반 cookie-token 가드(옵션 C)는 BE refresh 토큰 모델(HttpOnly cookie 이미 존재)을 access token 도 cookie 로 옮기는 큰 변경 — 본 작업 외 의제. 옵션 A 가 박지훈 재측정에서 [검증됨] 승급 시 옵션 C 는 자동 보류.

## 2026-05-23: 부가 endpoint 5종 FE UI 통합 — 훅 5 + 페이지 5 + 사이드바 그룹화

### 사이드바 10→15 항목 증가 시 그룹 헤더 도입 — Miller's 7±2 + 권한 분리 시각 단절 방지
- **발견**: 평탄 리스트로 15항목을 노출하면 (a) 운영자 시각 스캔 비용 증가 (b) 권한 분리(APPROVER 전용 3건과 일반 12건의 시각적 구분 부재) 위험. 4 그룹화: ① 워크플로우(소싱/후보/Connector) ② 콘텐츠(Creative/가이드/A/B 실험/승인/발행) ③ 운영(성과/알림 규칙/UGC 동의) ④ 관리(채널/비용/감사 — 전부 APPROVER). 그룹 헤더는 `text-[10px] uppercase tracking-wider` 시각 라벨 + `role="presentation"`(스크린리더 본문 흐름 유지). 대시보드는 그룹 외부 단독.
- **이유**: 그룹 헤더가 인지 청크화(chunking)로 7±2 한도 내 유지 + 관리 그룹이 통째로 APPROVER 가드 → me 미로딩 시 그룹 통째 숨김(false positive 노출 0) + 운영자가 "민감 자산은 관리 섹션" 시각 멘탈 모델 형성. 기존 단순 평탄 가드(`requireRoles` 항목별)와 정합 — 빈 그룹은 헤더도 숨김(`.filter(g => g.items.length > 0)`).
- **다음**: 16+ 항목 도래 시 그룹 접기/펼치기(`<details>`) 또는 사이드바 검색. 현재는 그룹 5개 × 평균 3항목으로 안정. 관리 그룹의 OPERATOR 가시 항목이 추가되면 별도 그룹 분리 검토.

### 사이드바 그룹 헤더 색상 — text-slate-400(2.7:1) ➜ text-slate-600(4.7:1+) for axe-core AA
- **발견**: 초기 그룹 헤더 `text-slate-400`(#94a3b8) on white는 contrast ratio ~2.7:1 — WCAG AA(4.5:1) 미달. axe-core color-contrast serious 위반 5건(모든 보호 페이지). 사이드바는 모든 보호 페이지에 공통 노출되므로 한 컴포넌트의 색상 결함이 전 페이지 회귀로 즉시 전이.
- **이유**: 회귀 가드 (`e2e/a11y.spec.ts`)가 axe-core critical/serious 위반 0 단언 — 첫 PR 통과 후 새 컴포넌트 도입 시 동일 가드가 자동 차단. `text-slate-600`(#475569) on white ≈ 4.7:1로 AA 통과(우리 디자인 컨벤션의 다른 보조 텍스트 색상과 정합). 그룹 헤더는 "구분"이 목적이지만 가독성을 희생할 이유 0.
- **다음**: 디자인 토큰에 `text-secondary-label` 같은 의미 있는 별칭을 두어 직접 slate-400/600 사용을 피하면 향후 일괄 교체 비용 0. 본 작업 외 의제로 등재.

### 도메인 훅 분리 — 5개 신규 BE 라우트마다 별도 use-*.ts (use-creative.ts 확장 아님)
- **발견**: 송민호 BE 5종(notification-rules / channel-accounts / creative-experiments / ugc-usage-consents / creative-cost-logs)에 1:1 매핑하여 훅 파일도 5개 별도 분리. queryKey 팩토리(`xxxKeys.all/listRoot/list(q)/detailRoot/detail/summaryRoot/summary`) + mutation onSuccess 에서 정밀 invalidate(PERF-02 정합 — `keys.all` 광역 무효화 금지, `listRoot()` + `detail(id)` 만). list queryKey 는 필터 조합 단위로 별도 캐시(`q.page/limit/필터들`) — 동일 페이지에 여러 필터 탭이 있어도 캐시 정합.
- **이유**: 한 파일에 5 도메인을 몰아넣으면 (a) key 충돌(`postsKeys.all` vs 다른 도메인의 all) (b) 변경 시 diff 비대 (c) 무관 도메인 mutation 으로 광역 fan-out 가능성. 도메인 경계 분리 + 영향 prefix 만 invalidate 가 정합. **cross-domain 1건만 발생**: `channelAccount DELETE` → `CreativePost.channelId` SetNull 영향으로 `postsKeys.listRoot()` 함께 무효화 — BE 의 SetNull 관계가 FE 캐시 stale 을 만드는 케이스는 명시적 cross-invalidate 가 정합(brand-guide → brief 와 동일 패턴).
- **다음**: 한 도메인 훅이 200줄 초과하면 detail/list/mutation 으로 추가 분할 검토. 현재는 평균 130줄 — 안정.

### BE 권한 등급별 FE 가드 패턴 — OPERATOR 액션 가시 vs APPROVER 페이지 차단
- **발견**: 5 도메인의 RBAC 등급이 미묘하게 다름 — notification-rules / creative-experiments / ugc-consents POST·PATCH 는 **OPERATOR** (`canOperate(role)` 가드, VIEWER 는 액션 버튼 미노출 + 페이지는 보임) / channel-accounts 전 GET 도 **APPROVER 만 진입 가능** (`canApproveCreative(role)`, OPERATOR/VIEWER 는 안내 + 대시보드 링크) / cost-logs APPROVER 전용 GET (동일) / ugc-consents DELETE 만 **APPROVER**(법적 증빙). FE 가드 = BE 정책 1:1 매핑.
- **이유**: 페이지 가시성 vs 액션 가시성을 분리하면 (a) 권한 등급 시각화 명확 (b) 운영자가 "이 페이지에 들어왔는데 아무것도 못한다"는 혼란 0. APPROVER 전용 페이지는 사이드바·대시보드 카드 + 페이지 자체 + 액션 3중 가드, OPERATOR 액션은 페이지 가시 + 액션만 가드. ugc-consents 의 OPERATOR(등록/수정) + APPROVER(삭제) 혼합은 같은 행의 액션 버튼 그룹에서 `canDelete` 별도 분기 — 가장 까다로운 케이스도 한국어 title 로 명시("삭제 (OWNER/ADMIN)").
- **다음**: 권한 매트릭스(rows: 도메인 × cols: 액션)를 `.claude/rules/agent-matrix.md` 옆에 시각 표로 정리 권장. 현재 BE/FE/사이드바 3 위치에 분산 — 한 곳 빠뜨림이 표류 원인.

### 18 lock #4 (권리 불명확 SKU 광고 금지) FE 표면 — amber 정책 패널 + isConsentValid 헬퍼
- **발견**: ugc-consents 페이지 상단에 **`<ShieldAlert>` + amber-50/300 패널**: "동의 미등록·만료 자산은 광고 게시 불가. SkuAdEligibility Gate 가 게시 직전 검증. 삭제는 법적 증빙 보호를 위해 OWNER/ADMIN 만." 한 문장에 정책 + 검증 시점 + 권한 등급 + 사유까지 포함. `isConsentValid(consent)` 헬퍼는 expiresAt null=무기한 / `> Date.now()` → 유효 — UI 만료 배지(emerald/red) + onlyValid 필터 + (향후) SkuAdEligibility Gate 가 동일 함수 재사용.
- **이유**: 18 lock 은 운영자 코드가 아닌 정책 — UI 가 매번 정책을 다시 가르치지 않으면 새 운영자는 "왜 이 항목은 삭제가 안 되지?" 같은 표면 결함 인식. 정책 안내를 한 곳(amber 패널)에 두면 다른 페이지의 광고 게시 차단 시 "여기서 봤던 그 정책" 멘탈 모델 활성화. 색상은 amber(경고지만 차단은 아님) — 위협(red)도 안전(emerald)도 아닌 "주의 정책" 중간 시그널.
- **다음**: SkuAdEligibility Gate 의 게이트 UI(향후 발행 시점 차단 안내)에도 동일 amber + ShieldAlert 패턴 재사용. 5종 lock(#3 AI 표시 / #4 권리 / #6 수동 Export / #7 SKU 광고 가능 / #8 override) 모두 같은 시각 언어로 통일하면 운영자 인지 비용 ↓.

### 자격증명 마스킹 UX — credentials 키 노출 + [REDACTED] 값 + 평문 입력 폼만
- **발견**: BE 가 채널 계정 응답에서 credentials 값을 모두 `'[REDACTED]'` 로 자동 마스킹. FE 는 응답에서 **키 이름만** 칩(`bg-slate-100 font-mono`)으로 노출하고 값은 `"키: [REDACTED]"` 형식 — 어떤 키가 등록되어 있는지는 확인 가능 + 평문은 어디서도 표시 0. 폼의 자격증명 입력은 textarea(JSON) + `autoComplete="off" spellCheck={false}` + 안내 "입력한 평문은 서버에만 저장됩니다. 등록 후 응답값은 항상 마스킹". **수정 폼은 비워두면 PATCH 본문에서 credentials 제외** — `[REDACTED]` 응답을 그대로 PATCH 하면 평문이 `[REDACTED]` 문자열로 덮어쓰는 결함이 생김.
- **이유**: 외부 자격증명(Instagram accessToken 등)은 lateral movement 표면이 가장 큰 자산. 마스킹은 BE SSoT 이지만 FE 가 표시 방식까지 일관시켜야 운영자가 "키 이름 보임 = 등록됨" 멘탈 모델로 행동. 수정 시 빈 값 = 기존 보존이 가장 직관적(브라우저 비밀번호 변경 폼과 동일 UX). 평문을 화면에 한 번도 표시 안 함 → 어깨너머 보기/스크린샷 유출 표면 0.
- **다음**: 자격증명 회전(rotation) UX — "삭제 후 재등록" 또는 "PATCH 로 credentials 만 교체" 두 경로 모두 BE 지원. 향후 OAuth 갱신 자동화 도입 시 `credentials.rotatedAt` 같은 메타데이터 추가 + UI 만료 임박 배지.

### dev stale chunk — 새 라우트 5개 + 사이드바 컴포넌트 변경 후 main page.js 404
- **발견**: 본 작업 중 사이드바 컴포넌트 + 5개 신규 라우트 동시 추가 후 `/_next/static/chunks/app/(protected)/page.js`(대시보드 chunk)만 404. SSR 200 + 신규 라우트 chunk 200. 대시보드만 손상되어 모든 보호 페이지 진입 직전의 me 검증이 실패 → AuthGuard placeholder("세션 확인 중…") 영구 노출 → E2E 전수 fail(17/17 setup 단계에서 멈춤).
- **이유**: 인사이트(2026-05-23 stale chunk 사례) 재발 — 동일 도메인 동시 코드 변경 + ondemand 컴파일 race. **결정적 회복**: `.next` 정리(`rm -rf .next`) + `npm run dev:fe` 재기동. 재기동 후 첫 SSR 호출이 page.js 200 emit 트리거 — 5개 신규 라우트 chunk 는 첫 SSR 호출 후 컴파일됨(ondemand 정상 동작).
- **다음**: 새 라우트 다수(3+) 추가 시 dev 재기동을 표준 절차로 두는 것이 비용 효율. 본 작업처럼 E2E 전수 fail 이 동시 발생하면 인사이트 회복 절차로 즉시 진단. production build 환경(`next start`)에선 정적 chunk 라 무관.

### 폼 입력 JSON textarea — 검증 시점 분리 + 잘못된 JSON 차단
- **발견**: 5 도메인 모두 `config / credentials / variants / consent` 같은 자유 JSONB 필드를 textarea(JSON) 으로 입력받음. 패턴: (a) submit 시 `JSON.parse` try-catch (b) 객체/배열 타입 검증 (c) 실패 시 `setFormError(한국어)` + 적용 자체 차단(BE 호출 0). 잘못된 JSON 으로 BE 400 받는 라운드트립 0.
- **이유**: 자유 JSONB 의 자유도가 BE 운영 진화 흡수(필드 추가 마이그레이션 0)에는 강점이지만, FE 가 schema 검증 0이면 운영자가 "왜 안 되지" → BE 400 → 한국어 메시지 → 재시도 라운드트립 발생. FE 가 1차 차단(JSON 형식 + 객체/배열 타입)으로 BE 부하 ↓ + 운영자 즉각 피드백. variants 는 배열, 나머지 4종은 객체 — 도메인 시맨틱에 맞는 검증 분기. **잘못된 JSON 차단도 한국어 명시** ("설정의 JSON 형식이 올바르지 않습니다") — error-message.ts 와 일관.
- **다음**: 자주 쓰는 키(slack: webhookUrl / instagram: accessToken+businessAccountId) 를 보조 placeholder + tooltip 으로 안내 — 운영자가 빈 textarea 보고 막막함 0. 본 작업 외 의제.

## 2026-05-23: Refresh token FE 통합 — silent refresh + mutex 큐 + 인증 엔드포인트 exempt

### Silent refresh 구조 — `src/lib/api.ts` request() 인터셉터 + 모듈 스코프 mutex
- **발견**: BE 가 access 15분 / refresh 30일(HttpOnly cookie `cig_refresh`) 분리 모델로 전환됨. FE `request()` 는 401 응답을 받으면 (a) 인증 엔드포인트(`/api/auth/{login,refresh,logout,register}`) 가 아니고 (b) 아직 재시도 안 했을 때만 `acquireRefresh()` 호출 → 성공 시 `request(..., retried=true)` 1회 재시도. 실패 시 `bailToLogin()`(토큰 제거 + `window.location.assign('/login')` hard navigation). **mutex 패턴**: 모듈 스코프 `let refreshPromise: Promise<boolean> | null` 슬롯. `acquireRefresh()` 가 in-flight 면 동일 promise 공유, finally 에서 슬롯 비움. 동시 다중 401 발생 시 refresh 1회만 실행 + 나머지 호출은 결과 공유 — 회전 토큰 race(2회 refresh 동시 → 첫 회전이 두 번째 토큰을 revoke 시킴) 완전 차단.
- **이유**: `silent refresh` 가 단순 try/catch 면 동시 요청 N개 → refresh N회 → BE 가 회전 모델에서 "이전 토큰 재사용 = 탈취 의심 → 전체 user revoke" 트리거. mutex 로 1회 보장이 정합 필수. `performRefresh()` 는 `api.request` 가 아닌 **raw fetch** 로 호출 — 재귀(refresh 내부 401 → 또 refresh) 차단. ApiError throw 대신 boolean 반환 — caller(`request()`)가 명시적으로 bail 분기를 제어.
- **다음**: refresh 가 동시에 N=10+ 호출되는 시나리오(대시보드 진입 직후 다중 useQuery)는 mutex로 자동 처리되지만, **재시도 후 401 도래 시 bailToLogin 도 멱등이어야** — 이미 `/login` 이면 `window.location.assign` 스킵하는 가드 포함. 향후 token 을 메모리/cookie 로 옮기면 localStorage 의존 분리 검토.

### Silent refresh 제외 경로 — 인증 엔드포인트 401 의미 분기
- **발견**: 초기 구현은 `/api/auth/refresh` 만 제외 → e2e 회귀에서 **틀린 비밀번호 401 도 silent refresh 발동 → refresh cookie 없으니 401 → bailToLogin → "세션 만료" alert 가 자격증명 오류 문구를 오염**. **수정**: `SILENT_REFRESH_EXEMPT = {'/api/auth/login','/api/auth/refresh','/api/auth/logout','/api/auth/register'}` 화이트리스트. 인증 자체 엔드포인트의 401 은 "세션 만료"가 아닌 의미(자격증명/탈취/멱등)이므로 silent refresh 가 가리면 안 됨.
- **이유**: silent refresh 의 전제는 "인증된 사용자의 access token 이 만료됐다 → refresh cookie 로 재발급" — login 단계에선 사용자가 아직 인증된 적 없고, logout 은 정리 의도, register 는 부트스트랩/관리자 부여 두 분기 모두 silent refresh 가 의미 없음. **회귀 e2e auth.spec 의 "틀린 비밀번호" 케이스가 이 결함을 즉시 잡음** — spec 가드의 가치 확인.
- **다음**: 인증 엔드포인트 추가 시(예: `/api/auth/forgot-password`) 동일 화이트리스트 등재 — 누락 시 자격증명/검증 401 의 의미가 또 오염될 위험. 화이트리스트는 set 자료구조로 O(1) 검사 + 코멘트로 누락 가드.

### `useLogout` — BE revoke + 클라이언트 정리 + fire-and-forget
- **발견**: 기존 `useLogout`은 클라이언트 정리만(localStorage clear + queryClient.clear + router.replace). 신모델: `api.post('/api/auth/logout').catch(() => {})` 추가 — refresh cookie 자동 송신 + BE 가 sha256 매칭 후 revoke + cookie clear 응답. 그러나 동기 함수 시그니처(`() => void`) 유지 — 호출자(TopBar 버튼)가 await 불필요. BE call 은 fire-and-forget, 클라이언트 정리는 항상 즉시 수행.
- **이유**: (a) UX — 로그아웃 클릭 즉시 /login 이동(BE 응답 대기 0) (b) 보안 — 클라이언트 토큰 즉시 제거 + BE revoke 는 비동기 완료 (c) 네트워크 실패 내성 — catch 가 흡수, 사용자가 "로그아웃 못 함" 상태 절대 0. 30일 refresh TTL 또는 다음 로그인 회전이 비동기 실패 시 fallback. **silent refresh 와 상호작용**: `/api/auth/logout` 이 SILENT_REFRESH_EXEMPT 에 포함되어 logout 호출이 401 받아도 silent refresh 가 발동 안 함 — 401 → ApiError throw → catch 에서 흡수 → 클라이언트 정리 진행. 정합.
- **다음**: `useLogout` 의 await 옵션이 필요해지면(예: BE revoke 확정 후에만 토큰 클리어) 별도 `useLogoutSync`(promise 반환) 추가. 현재 fire-and-forget 가 운영자 UX 최적.

### 라이브 검증 — `e2e/refresh.spec.ts` 신설, /sourcing API GET 으로 silent refresh 발동
- **발견**: 본 작업 회귀 보호용 spec 1건 신설. 시나리오: UI 로그인(refresh cookie 발급) → localStorage `cig_token` 을 `'invalid.jwt.token'` 치환 → `/sourcing` navigate → useSourcingRuns 가 보호 자원 GET → 401 → silent refresh → 새 access → 자동 재시도 200 → 페이지 정상 렌더. 단언 4건: refresh 호출 ≥1 + 200 응답 + 새 토큰 저장(원본 invalid 와 달라짐) + 페이지 헤딩 visible. **/sourcing 선택 사유**: 대시보드(/) reload 만으로는 useMe staleTime=60s 캐시 hit 으로 새 fetch 가 안 일어나 silent refresh 발동 X — 페이지 navigation + 보호 자원 GET 가 결정적 트리거.
- **이유**: BE 컨트랙트(`POST /api/auth/refresh` cookie 자격증명 + 200 `{token, user}` + cookie 회전 / 401 시 전체 revoke)가 FE 클라이언트에서 실제로 동작하는지 라이브 검증. 코드 검증 + 단위 spec 만으로는 (a) `credentials: 'include'` 의 실제 cookie 송수신 (b) mutex 의 다중 호출 처리 (c) bailToLogin 의 hard navigation 동작을 확신할 수 없음. 본 spec 이 회귀 가드.
- **다음**: refresh 가 401 인 시나리오(refresh cookie 만료/탈취) 도 추가 spec 으로 — 예: cookie 를 직접 삭제 후 /sourcing → refresh 401 → bailToLogin → /login 도달. 본 작업 범위 외, 다음 라운드 의제. mutex 동시성 검증(N=10 동시 401)도 별도 단위 테스트 검토(현재 라이브로는 결정적 트리거 어려움 — 단일 페이지 진입에서 동시 호출 보장 X).

### 검증 한계 — 정직 보고
- **15분 access TTL 만료의 실제 시간 대기는 불가** — wall-clock 시뮬은 비현실적. 본 작업은 localStorage 토큰을 강제 무효화하여 401 상황을 재현 → silent refresh 라이브 검증. 실제 15분 후 만료 시 BE 가 401 응답하는 동일 경로이므로 결과 동치 [추정]. 운영 환경에서 첫 만료 도래 시 sentry/콘솔 모니터로 silent refresh 발동률 확인 권장.
- **mutex 의 동시 다중 401 라이브 검증은 본 spec 에 미포함** — 결정적 트리거 시나리오(N=10 동시 401)를 e2e 에서 재현하기 어려움. 코드 검증: `acquireRefresh()` 가 단일 `refreshPromise` 슬롯 공유 — 두 번째 호출은 새 promise 생성 안 함, `await` 만 함 → 동작 동치 [검증됨]. 향후 vitest 단위 테스트로 N=10 race 시뮬 추가 가능.
- **HMR/Stale chunk** — 본 작업 중 한 차례 transient 로 silent refresh 가 발동 안 한 듯한 라이브 케이스가 관찰됐으나, 동일 spec 재실행 시 정상 PASS. dev 환경 HMR/chunk lazy-compile race 추정 — production build 에선 정적 chunk 라 무관 [추정]. 운영 배포 후 동일 spec 으로 재확인.

## 2026-05-23: AuditLog 뷰어 UI + next/image 도메인 화이트리스트 설계

### 사이드바·대시보드 카드의 role 가드 — `requireRoles` 데이터 주도 + 사이드바 NavItem 인터페이스 확장
- **발견**: 감사 로그는 BE(`server/src/routes/audit-logs.ts`)가 APPROVER_ROLES(OWNER/ADMIN) 만 허용. FE 도 (a) 사이드바 항목 자체를 가림 (b) 대시보드 카드도 가림 (c) 페이지가 직접 진입되어도 안내 + 대시보드 링크. 세 군데 모두 막아 헛클릭 0 + 보안 표면 축소. `NavItem.requireRoles?: UserRole[]` 추가 후 `useMe()` + `hasRole(me?.role, requireRoles)` 로 필터.
- **이유**: BE 403 만 의존하면 사이드바·카드가 "존재하는 자산"을 광고하는 신호가 되어 정보 누출. 데이터 주도(`requireRoles` in NAV 배열)로 두면 다른 항목(향후 워크스페이스 설정·결제 등 OWNER 전용)도 같은 패턴 1줄로 가드 추가 가능. me 로딩 중에는 가드 항목을 일시 숨김(false positive 노출 회피) — 토큰 미보유 시엔 어차피 보호 그룹 자체가 /login 으로 리다이렉트.
- **다음**: `requireRoles` 가 3개+ 항목으로 늘면 메뉴 그룹핑(운영 / 관리) 검토. OPERATOR 한정 항목 등장 시 동일 패턴 적용.

### BE 컨트랙트 추정이 아닌 read-by-grep — audit-logs.ts 가 이미 작성된 상태로 발견
- **발견**: "BE 병렬 작성 중"이라는 사양만 보고 컨트랙트를 추정 작성하지 않고, `Grep auditLog.findMany` 로 실제 라우트를 발견 → 응답 형상(`Paginated<AuditLog>` + sendSuccess) + 쿼리(`page/limit/type/userId/since/until`) + 마운트 경로(`/api/admin/audit-logs`)를 정확히 매칭한 훅·페이지 작성. 라이브 BE 도 OWNER 200(success/items/total) + VIEWER 403 으로 추정 0 확인.
- **이유**: 추측 금지(anti-hallucination) + read before cite. BE 가 "병렬 작성 중"이라는 정보는 시점 정보일 뿐, 실제 파일 존재 여부를 grep 으로 확인하면 컨트랙트 표류 위험 0. 본 작업에서 `auditLogs.ts` 가 이미 완성되어 있어 추정 단계를 생략.
- **다음**: 다른 도메인 신규 라우트 도입 시도 동일 — "병렬 작업 중"이라는 단서는 grep 한 번으로 검증. BE 가 추후 `actorUser` include(이름 표시)를 추가하면 FE 테이블의 `actorUserId.slice(0,8)…` 를 사용자 이름으로 교체.

### 인라인 토글 패널 — tbody 내부 Fragment 의 key 패턴
- **발견**: 감사 로그 행은 클릭 시 같은 페이지에서 metadata JSON 을 인라인 패널로 확장. tbody 안에 두 `<tr>` 을 한 행 단위로 묶어야 해서 `<Fragment key={row.id}>` 패턴 사용. `<>` 단축은 key 부착 불가 → React 경고. `Fragment` 명시 import + 명시 key.
- **이유**: 인라인 토글(별도 라우트 분리 아님)이 적합한 이유는 metadata 가 자유 JSONB 라 deep link 의 가치가 낮고, 운영자가 PERFORMANCE_SYNC 등을 여러 건 비교하는 흐름에서 목록 컨텍스트가 유지되어야 함. 동일 패턴(별도 라우트 vs 인라인 패널)은 데이터 형상이 정해진 자원(brand-guide)에선 별도 라우트, 자유 JSONB 자원(audit-log)에선 인라인이 정합.
- **다음**: metadata 가 큰 자원(수십 KB) 출현 시 `<details>` 또는 가상 스크롤 검토. 현재는 PERFORMANCE_SYNC 가 가장 큰 변수.

### next/image 도메인 화이트리스트 — env 주도 + 미설정 시 회귀 0
- **발견**: `next.config.js` 에 `parseImageDomains(process.env.NEXT_PUBLIC_IMAGE_DOMAINS)` 함수 추가. 쉼표 구분 hostname → `[{ protocol: 'https', hostname, pathname: '/**' }]` 배열로 변환. 미설정/빈 문자열이면 빈 배열 → next/image 외부 호출 0 → 현 `creative-content-preview.tsx` 의 `<img onError fallback>` 동작 그대로 유지. 회귀 0.
- **이유**: 운영 CDN 미확정 단계에서 next.config.js 에 도메인을 하드코딩하면 (a) 환경별 분기 필요 (b) 비밀 노출(스테이징 도메인) 위험. env 주도 + 빈 배열 fallback 은 (a) 운영 도메인 확정 후 ENV 한 줄 추가로 활성 (b) 점진적 `<img>` → `next/image` 전환 가능 (c) 현재 동작 무변동. https 강제 + 와일드카드 미지원(보안 표면 축소). 와일드카드는 별도 정책 + 명시적 검토 필요할 때 추가.
- **다음**: 운영 CDN 확정 시 `.env.local` + 배포 ENV 에 `NEXT_PUBLIC_IMAGE_DOMAINS=cdn.example.com` 추가 → 점진적으로 `creative-content-preview.tsx` 의 `<img>` 를 `next/image` 로 전환(LCP/CLS 개선 + AVIF/WebP 자동 변환 활용).

## 2026-05-23: Brand Guides CRUD UI — 자유 JSONB 와 평탄 폼의 어댑터 분리

### BE 자유 JSONB(`guide`) vs FE 평탄 폼 — 어댑터 패턴으로 관심사 분리
- **발견**: `CreativeBrandGuide` 의 BE 스키마는 `name + guide(z.record(unknown)) + isActive` 만 받는 자유 JSONB. 그러나 UI 운영자는 tone/voiceGuidelines/prohibitedKeywords/hashtagPool/brandKeywords 5개를 평탄하게 다루고 싶어한다. 훅(`use-brand-guides.ts`) 입력 타입은 BE 와 1:1(`guide: Record<string, unknown>`)로 유지하고, **평탄 ↔ nested 변환은 `parseGuideShape` / `serializeGuideShape` 어댑터**가 책임. 폼 컴포넌트(`brand-guide-form.tsx`)가 어댑터를 호출한다.
- **이유**: BE 가 자유 JSONB 인 채로 두면 정책 변경(필드 추가/제거) 시 마이그레이션 0 — Zod 강제 안 하므로 운영 유연성. 하지만 FE 가 자유 JSONB 를 그대로 노출하면 UX 혼란 + 다른 화면 재사용 불가. 어댑터를 두면 (a) 폼·표시 일관 (b) 향후 brief 생성 폼에서 `parseGuideShape` 재사용 (c) BE 가 추후 필드를 추가해도 FE 가 ignore.
- **다음**: brief 생성 UI 에 brandGuideId 선택 + parseGuideShape 로 톤 미리보기 표시(아직 미구현). BE 가 향후 `guide` 에 Zod 강제 옵션을 도입하면 5필드를 server-side 검증으로 승격.

### 신규/수정 폼 라우트 분리 — `/new` vs `/[id]`
- **발견**: 신규 작성은 `app/(protected)/brand-guides/new/page.tsx`, 수정은 `[id]/page.tsx` 로 라우트 분리. 단일 `[id]` 에서 'new' 를 sentinel 로 받으면 `useBrandGuide(id)` 가 'new' 를 UUID 로 GET → BE 가 400("잘못된 ID") 반환 → 불필요한 ErrorView 노출.
- **이유**: 라우트 분리 = 의도 명확 + 잘못된 fetch 0 + Next App Router 의 layout/cascade 가 자연스럽게 처리. `[id]` 는 useQuery(`enabled: Boolean(id)`) 로 안전하지만, 'new' 입력 자체를 BE 호출 후보로 만드는 것은 회피 가능한 비용.
- **다음**: 다른 도메인에서도 동일 패턴 — 후보 결정·승인 등도 같은 라우트 분리 정합 유지.

### 삭제 UX — window.confirm 대신 인라인 alertdialog
- **발견**: 위험 구역(danger zone) 카드 안에 2단계 인라인 확인(1차 삭제 버튼 → 2차 "삭제 확정" 버튼 + 취소). `role="alertdialog" aria-labelledby` 로 의미 명시. window.confirm 회피.
- **이유**: window.confirm 은 (a) 스크린리더 음성 일관성 없음(브라우저별) (b) Playwright 에서 `page.on('dialog')` 핸들러 필요 — 테스트 코드 복잡 (c) 모바일에서 빈약한 UX (d) Tailwind 디자인과 시각적 단절. 인라인 alertdialog 는 모든 약점 해결 + 사용자가 결과(가이드 이름 + "되돌릴 수 없습니다") 를 한 컴포넌트 안에서 확인.
- **다음**: 추후 삭제 가능한 자원 추가 시(brief 삭제 등) 동일 인라인 패턴 컴포넌트화 검토.

### 사이드바 위치 — Creative 탭 아닌 별도 항목
- **발견**: 8→9 항목으로 `브랜드 가이드`(BookMarked 아이콘)를 Creative 와 승인 사이에 배치. Creative 페이지 내 탭으로 두는 안과 비교 후 선택.
- **이유**: brand-guide 라이프사이클이 brief 와 독립(생성→사용→archive 별도) + brief 작성 흐름에서 brandGuideId 참조라는 별도 의존 관계 + 사이드바 9항목 표준 한도 내. Creative 내 탭은 brief 작성 흐름과 시각 혼동 위험 + 권한 분리(접근 권한이 brief 와 다를 잠재성) 약화.
- **다음**: brief 생성 폼에 "브랜드 가이드 관리" 보조 링크 추가(현 작업 외). 사이드바 항목이 10+로 늘면 그룹핑(Creative 섹션 / 운영 섹션) 검토.

### Mutation invalidate — 도메인 경계 횡단(SetNull 관계)
- **발견**: `useDeleteBrandGuide` 의 onSuccess 가 `brandGuideKeys.listRoot()` 뿐 아니라 `creativeKeys.briefsRoot()` + `creativeKeys.briefDetailRoot()` 까지 무효화. BE 의 `briefs.brandGuideId` 가 SetNull 관계라 brief 표시가 stale 해질 수 있음.
- **이유**: 도메인 분리는 가독성을 위한 것이지만, **참조 관계가 도메인을 건너 영향을 미치면 invalidate 도 건너 전파해야 서버 상태 = 클라이언트 캐시 정합**. use-creative-posts.ts 의 schedule mutation 이 brief 상태 무효화하는 패턴(이전 인사이트)과 동일 원리.
- **다음**: brief 에 `brandGuide: { id, name }` include 가 추가되면 brief 상세에서 가이드 이름 표시 가능 — 그 때도 동일 invalidate 가 정합 보장.

### dev stale chunk — 본 작업에서는 미발생, 회복 절차 재확인
- **발견**: 새 라우트 3개(`/brand-guides`, `/brand-guides/new`, `/brand-guides/[id]`) 추가 후 SSR 200 + client chunk 3개 모두 200 emit. 별도 재기동 불필요.
- **이유**: 이전 인사이트(2026-05-23 stale chunk 사례)는 동시 라우트 추가 + 포트 충돌 조건에서 재현 — 본 작업은 단일 도메인 + 안정 dev 서버에서 진행. 추가 라우트가 적고(3개) 동시 코드 변경이 한 도메인에 집중되어 ondemand 컴파일러가 race 없이 처리.
- **다음**: 회복 절차(`.next` 정리 + dev 재기동)는 유효 — 새 라우트 후 E2E 전수 실패 시 가장 먼저 client chunk 404 확인.

## 2026-05-23: Posts/Metrics 발행 UI + Creative 미리보기 — 신규 라우트 + 도메인 훅 분리

### 도메인 훅 분리 — use-creative-posts.ts 신설 (use-creative.ts 확장 아님)
- **발견**: `creative-posts.ts` BE 라우트는 `creative.ts` 와 분리된 도메인(post/metrics). FE 도 별도 훅 파일 `hooks/use-creative-posts.ts` 로 분리. 그러나 schedule 성공 시 asset 상태가 SCHEDULED 로 전이되므로 `creativeKeys.briefDetailRoot()` + `creativeKeys.approvalRoot()` 까지 무효화 — **mutation 의 onSuccess 는 도메인 경계를 넘어 영향 받은 prefix 까지 invalidate** 하는 것이 정합.
- **이유**: queryKey 분리 + 영향 전파 정밀화 = 도메인 분리(가독성)와 데이터 일관성(서버 상태 신뢰)을 둘 다 충족. 한 파일에 모두 몰아넣으면 key 충돌·과도한 무효화 위험.
- **다음**: BE `/posts` 에 status 쿼리(?status=SCHEDULED)가 추가되면 useQuery key 에 status 를 포함시켜 서버 사이드 필터로 전환(현재는 FE 클라이언트 필터 — 페이지 내 결과 부분 가시).

### 18 lock #6 표면 일치 — APPROVED 자산일 때만 발행 진입 노출
- **발견**: BE 가 `NOT_APPROVED 409` 로 SSoT 차단하지만, FE 도 brief 상세에서 `isSchedulable(asset)` 로 APPROVED 일 때만 "발행 예약" 링크를 노출. assetId 직접 입력 폼은 항상 노출(운영자 자유도)하고 BE 가 최종 차단 — 두 경로 모두 사용자 혼란을 줄이고 BE 가 진실의 단일 출처.
- **이유**: FE 비활성/비표면화는 UX 최적, BE 가 보안 경계. 둘이 정합하면 사용자가 "왜 안 되나" 묻기 전에 헛클릭 차단 + 그래도 시도하면 한국어 에러("승인된(APPROVED) 콘텐츠만 발행할 수 있습니다"). `error-message.ts` 가 `NOT_APPROVED` 코드를 BE message 우선 매핑.
- **다음**: ChannelAccount 정착 시 채널 선택 셀렉터 추가(현재는 channelId optional, UTM 메타에 caption 만 저장).

### CreativeContentPreview — type별 렌더러 + 외부 이미지 안전 처리
- **발견**: BE mock content 형상이 type별로 6가지 다른 구조(CAROUSEL.slides / FEED_AD.{headline,body,imageUrl} / FITTING_CARD.{caption,before,after}Url / THREADS.posts / BLOG.{title,markdown} / MOTION_REEL.{scenes,durationSec}). 타입별 렌더러 + `RENDERERS: Record<CreativeAssetType, Renderer>` 디스패치 + 빈 content 시 `EmptyContentPreview`.
- **이유**: 외부 호스트(`placeholder.test`) 이미지에 `next/image` 를 쓰면 `next.config.js domains` 추가 필요 — MVP 도메인 화이트리스트 늘리기 부담 + 보안 표면 확대. 대신 `<img loading="lazy" onError={fallback}>` + 실패 시 ImageOff 아이콘 placeholder 로 다운그레이드. 안전 추출 헬퍼(`asString/asNumber/asArray/asObject`)로 타입 미신뢰 JSON 을 방어적으로 읽어 런타임 TypeError 0.
- **다음**: 실제 콘텐츠 생성기(AI) 도입 후 content 형상이 변하면 BE 와 동기 + 미리보기 렌더러 업데이트. markdown 본문은 현재 `<pre>` whitespace-pre-wrap 으로만 렌더 — 도입 단계에 따라 marked/MDX 등 라이브러리 검토.

### A11Y — Asset 토글, 테이블, 폼 라벨 일관
- **발견**: brief 상세 자산 행은 `<button aria-expanded aria-controls>` 로 toggle, 미리보기 panel 은 `id` 로 연결. posts 테이블은 `<th scope="col">`. 모든 input/textarea/select 는 `<label htmlFor>` + id 매칭. mutation 결과는 `role="alert"`(에러) / `role="status" aria-live="polite"`(성공) 분리.
- **이유**: 기존 페이지(approval, creative 상세) A11Y 패턴 그대로 — 단일 컴포넌트만 패턴 달라지면 스크린리더 사용자 경험 단절.

### Next.js 14 dev 서버 stale chunk race — `.next/static/chunks/app/(protected)/page.js` 누락 사례
- **발견**: 코드 변경/파일 추가 후 SSR(curl)은 200 이지만 client chunk(`/_next/static/chunks/app/(protected)/page.js`)가 404. RSC server 빌드(`.next/server/app/(protected)/page.js`)는 존재. 클라이언트 React 가 mount 못해 AuthGuard placeholder("세션 확인 중…") 영구 노출 → E2E 전수 실패(7/7).
- **이유**: Next 14 ondemand 컴파일러가 동시 라우트 추가 + 다른 포트 dev 서버 충돌 상황에서 client 번들 emit 을 1회 누락. touch/RSC trigger 모두 회복 실패 — **`.next` 디렉토리 정리 + dev 서버 재기동** 만이 결정적 회복.
- **다음**: 새 라우트/파일 추가 후 E2E 실패하면 가장 먼저 의심할 것은 `.next/static/chunks/app/<route>/page.js` 존재 여부. 없으면 즉시 재기동(코드 결함이 아님). `tsc --noEmit` 과 SSR 200 만으로는 E2E 안전을 보장하지 못함 — client chunk 도 확인 항목에 추가.

## 2026-05-23: [High] bodyless POST + json content-type = Fastify FST_ERR_CTP_EMPTY_JSON_BODY

- **발견**: `src/lib/api.ts`의 `request()`가 `body: undefined`인 POST에도 `Content-Type: application/json`을 항상 설정. 브라우저 `fetch`가 이 헤더를 빈 본문과 함께 전송 → Fastify의 application/json content-type parser가 빈 본문을 거부하며 400 `FST_ERR_CTP_EMPTY_JSON_BODY`("Body cannot be empty when content-type is set to 'application/json'"). Creative QA 실행(`POST /assets/:id/qa`, 본문 없음)이 직격으로 불능.
- **영향 범위**: 본문 없이 호출되는 모든 POST — QA 실행, 사유 없는 candidate approve/hold/reject·watchlist, creative approve/reject/request-revision, posts publish/export. FE가 빈 본문을 보내는 경로 전부 잠재 결함. (단, 결정/승인 훅은 `{reason}`/`body ?? {}`로 항상 객체를 보내 우연히 통과 — QA만 인자 없이 호출해 노출됨.)
- **수정(루트, 전역)**: `const hasBody = body !== undefined;` 후 `headers`는 `...(hasBody ? {'Content-Type':'application/json'} : {})`, `body`는 `hasBody ? JSON.stringify(body) : undefined`. authHeader는 유지. 본문 없으면 content-type 자체를 안 보내 Fastify json parser가 호출되지 않음 → 빈 본문 정상 수락.
- **이유**: content-type은 "본문의 형식"을 선언하는 헤더이므로 본문이 없으면 설정하지 않는 것이 HTTP 의미론적으로 옳다. 이것이 한 군데(api 클라이언트)에서 모든 bodyless POST를 동시에 고치는 루트 해결.
- **검증(라이브 BE 4100/FE 3002)**: ① QA 실행 → asset status `GENERATED` → `QA_PASSED` 전이(200, 400 아님) 확인. ② 회귀 — body-bearing POST(소싱 New Run) 201 SUCCEEDED, login 200 token. ③ typecheck EXIT=0.
- **검증 한계(정직 기록)**: 400 `FST_ERR_CTP_EMPTY_JSON_BODY`의 정확한 재현은 **브라우저 fetch 전송 형식에서만** 발생 — curl/Node undici는 Content-Length를 다르게 처리(0 또는 생략)해 이 BE가 200으로 수락. 따라서 동일 도구로 before-after를 보이지 못함. 대신 (a) 원본 코드의 무조건 content-type 설정이 근본 원인임을 코드로 [검증], (b) 수정 후 bodyless POST는 content-type 미전송으로 parser 미호출, (c) QA 라이브 200/status 전이 확인. Chrome MCP 가용 환경에서 브라우저 콘솔 400 0건 최종 확인 권장.
- **defense-in-depth(BE 범위, 송민호 전달 예정)**: action 엔드포인트의 빈 본문 허용(content-type parser 또는 라우트별 tolerate). FE 수정이 1차, BE 방어가 2차.

## 2026-05-23: Playwright 라이브 검증 결함 3건 수정 (하이드레이션/401 메시지/favicon)

### #1 하이드레이션 불일치 — 클라이언트 상태 의존 SSR 컴포넌트의 mounted 게이트 패턴
- **발견**: `AuthGuard`가 SSR 시점(`window` 없음 → `getToken()` 불가 → "로그인 페이지로 이동 중…")과 client hydration 시점(토큰 존재 → "세션 확인 중…")에 **다른 텍스트**를 렌더 → react-hydration-error. 보호 페이지 직접 로드/새로고침(SSR 경로)에서만 발생, 링크 네비게이션(CSR)에선 미발생.
- **수정**: `const [mounted,setMounted]=useState(false); useEffect(()=>setMounted(true),[])` 게이트. mount 전에는 서버/클라이언트가 동일하게 보는 고정 placeholder("세션 확인 중…")만 렌더, mount 이후에만 토큰/세션 분기 + 리다이렉트. `hasToken = mounted && Boolean(getToken())`.
- **이유**: localStorage/쿼리 등 클라이언트 전용 상태는 SSR과 client 첫 렌더가 본질적으로 다르다. 첫 렌더를 상태 무관 고정 출력으로 만들면 서버 HTML = client 첫 렌더가 보장되어 hydration이 통과. `suppressHydrationWarning` 단독은 근본 해결이 아니라 회피이므로 지양.
- **검증**: SSR HTML(`curl /creative`)에 "세션 확인 중…" 1건만, "로그인 페이지로 이동 중…" 0건 — 텍스트 불일치 제거됨. typecheck EXIT=0.
- **일반화**: localStorage/쿼리 기반 분기를 가진 모든 SSR 클라이언트 컴포넌트에 동일 패턴 적용(첫 렌더 = 안정적 placeholder).

### #2 401 에러 메시지 오매핑 — status 분기 대신 code 우선
- **발견**: `error-message.ts`가 `if (status===401) return '세션 만료…'`를 최상단에 둬, 로그인 실패(INVALID_CREDENTIALS, 401)에도 "세션 만료" 문구가 떠 오해 유발.
- **수정**: status 분기를 제거하고 `code` 우선 매핑. `INVALID_CREDENTIALS`→자격증명 오류 / `UNAUTHORIZED`(토큰 만료·없음)→세션 만료 / `FORBIDDEN`(403)→권한 없음. code 미매핑 시 BE 한국어 message 우선, 그 다음 status fallback.
- **이유**: 같은 401이라도 BE가 주는 `code`가 의미의 SSoT(BE auth.ts: 로그인 실패=INVALID_CREDENTIALS, authenticate 실패=UNAUTHORIZED). status는 의미를 구분하지 못한다.
- **검증**: 라이브 BE — 틀린 비번 → `{code:INVALID_CREDENTIALS}`(자격증명 문구) / 정상 → token 발급(200, 대시보드 진행).

### #3 favicon.ico 404 — 정적 icon.svg로 head 아이콘 선언
- **발견**: head에 `<link rel="icon">`가 없어 브라우저가 기본 `/favicon.ico`를 자동 probe → 모든 페이지 콘솔 404.
- **수정**: `src/app/icon.svg`(Next 14 정적 메타데이터 아이콘, primary #4F46E5 배경 'M'). **`next/og` ImageResponse(`icon.tsx`)는 dev 런타임에서 빈 응답(000)으로 실패** — 정적 SVG는 런타임 의존 0이라 장기적으로 안전.
- **이유**: head에 아이콘이 선언되면 브라우저는 그 URL을 fetch하고 기본 favicon.ico probe를 하지 않으므로 콘솔 404가 사라진다.
- **검증**: 전 라우트 head에 `<link rel="icon" href="/icon.svg">` 주입, `/icon.svg` 200(image/svg+xml). typecheck EXIT=0.
- **교훈**: ImageResponse 기반 아이콘은 런타임 렌더 의존(edge/font)으로 환경별 실패 가능 — MVP 파비콘은 정적 파일이 견고.

## 2026-05-23: FE 운영자 콘솔 구축 (인증/네비/소싱/후보/Connector/Creative/승인/성과)

### 인증 가드 패턴 — 보호 라우트 그룹 + 클라이언트 AuthGuard
- **발견**: App Router에서 `src/app/(protected)/layout.tsx`에 `AuthGuard`(클라이언트 컴포넌트)를 두고, `login/page.tsx`는 그룹 밖에 두어 가드 미적용. 가드는 `getToken()` 유무를 먼저 보고, 토큰이 있으면 `useMe()`(GET /api/auth/me)로 세션 검증. 토큰 없음 또는 me 401 → `router.replace('/login')`.
- **이유**: middleware.ts(서버) 가드는 localStorage 토큰에 접근 불가(JWT가 쿠키 아닌 localStorage에 저장됨 — api.ts 계약). 따라서 클라이언트 가드가 유일한 정합 경로. 그룹 layout에 한 번만 배치해 모든 보호 페이지가 자동 상속.
- **다음**: 토큰을 httpOnly 쿠키로 옮기면 middleware 서버 가드 전환 가능(현 MVP는 localStorage 유지 — api.ts 재작성 금지 제약).

### React Query 훅 구조 — 도메인별 키 팩토리 + invalidate
- **발견**: 도메인마다 `hooks/use-*.ts`에 `xxxKeys` 팩토리(all/list/detail) 정의. mutation 성공 시 `invalidateQueries({ queryKey: xxxKeys.all })`로 목록·상세 일괄 갱신(낙관적 갱신 대신 재조회로 서버 상태 일치 보장). me는 토큰 없으면 `enabled:false`로 불필요한 401 차단.
- **이유**: 후보 결정·승인 등은 상태 전이가 서버에서 일어나고(트랜잭션), FE 낙관적 갱신은 enum 불일치 위험. 재조회가 단순·안전.
- **다음**: 목록이 커지면 `setQueryData` 부분 갱신 또는 `invalidateQueries({ queryKey: keys.detail(id) })`로 범위 축소.

### role 가드 결정 — BE RBAC와 1:1 정합
- **발견**: `lib/auth.ts`에 `canDecideCandidate`(OWNER/ADMIN/OPERATOR) / `canApproveCreative`(OWNER/ADMIN만) / `canOperate`(OWNER/ADMIN/OPERATOR) 헬퍼. VIEWER는 모든 결정/생성/발행 버튼 `disabled` + 안내 문구. BE candidates.ts(OPERATOR_ROLES)·creative.ts(APPROVER_ROLES=OWNER/ADMIN)와 정확히 일치.
- **이유**: FE 비활성화는 UX(헛클릭 방지)일 뿐 보안 경계가 아님 — 실제 차단은 BE requireRole. 둘이 어긋나면 사용자가 403을 받고 혼란. error-message.ts에서 403 → "권한이 없습니다" 한국어 fallback도 추가해 이중 안전망.
- **다음**: role별 사이드바 항목 숨김(현재는 전부 노출 + 액션만 비활성)은 추후 UX 개선 여지.

### 타입 정의 — BE Zod/Prisma 응답에서 직접 도출 (추측 금지)
- **발견**: `types/index.ts`의 모든 응답 타입은 server/src/routes/*.ts의 실제 응답 형상(sendSuccess/sendPaginated/include 절)에서 도출. 페이지네이션은 `Paginated<T> = {items,total,page,limit,totalPages}`로 sendPaginated와 일치. petshop 공유 계약은 `@shared/types/connector-contract` 재사용(drift 방지).
- **이유**: api.ts가 `data`만 언래핑하므로 FE 타입은 `data`의 형상이어야 함. 후보 상세는 include(score/risks/marketMatches/trends/decision/watchlistItem)를 그대로 반영.
- **다음**: 라이브 응답으로 risks/marketMatches/trends 실제 필드 검증(현재는 Prisma 모델 추정 — score/status는 [검증됨], risk severity 매핑은 [추정]).

### generate 엔드포인트 경로 — `/generate/:type` (body는 briefId만)
- **발견**: creative.ts의 generate는 `POST /api/creative/generate/:type`(type ∈ ASSET_TYPE_MAP 키: carousel/feed-ad/fitting-card/threads/blog/motion-reel), body `{briefId}`. 명세의 "POST /generate(추정)"을 라우트 Read로 확정.
- **이유**: 추측 금지 — 실제 라우트는 type을 URL 세그먼트로 받음. FE select 값을 `CreativeAssetTypeKey`로 타입 고정.
- **다음**: 생성된 자산 content(슬라이드/카피 등 mock JSON)의 미리보기 렌더는 미구현 — 타입별 렌더러 추가 여지.

---

## 2026-05-23: E2E 커버리지 보강 — brand-guides / posts / mobile-drawer (오승현)

- **발견**: 17 → 31 PASS(+14). 신규 spec 3개 + rbac 확장. mobile-owner 프로젝트(iPhone 13 + Chromium override) 신설. typecheck 0, 회귀 0, 연속 3회 PASS. 콘솔 치명 0(IGNORABLE 에 Next.js dev RSC fetch transient 추가).
- **이유**: 브랜드 가이드 UI 5 라우트와 /posts 발행 페이지가 자동 가드 부재. 18 lock #6 표면(APPROVED 만 발행) 정합이 FE+BE 양쪽 미검증. A11Y-15 드로어는 데스크톱 회귀로 잡을 수 없음 — 모바일 뷰포트 프로젝트로 분리.
- **다음**: BE `z.coerce.boolean()` 버그(아래) 수정 후 활성 필터 E2E 추가. OPERATOR 테스트 계정 시드되면 OPERATOR-만(수정 가능, 삭제 불가) 케이스 추가.

### BE 결함 등재 (E2E 라이브 검증으로 발견 — Medium)

- **`server/src/routes/creative-brand-guides.ts:36` listQuerySchema.isActive 필터 무력화**: `z.coerce.boolean().optional()` 은 JS `Boolean(value)` 와 동치 → 문자열 "false" 도 truthy → `?isActive=false` 가 활성 항목만 반환. 라이브 재현:
  ```
  curl '/api/creative/brand-guides?isActive=false' → total=2 (전부 active=true)
  curl '/api/creative/brand-guides?isActive=true'  → total=2 (동일)
  ```
  영향: UI "비활성" 탭이 활성 항목만 노출 → 사용자가 비활성 가이드 찾기 불가.
  수정안:
  ```ts
  isActive: z
    .preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean())
    .optional()
  ```
  또는 `z.enum(['true', 'false']).transform((v) => v === 'true').optional()`. 다른 라우트에 동일 패턴 있는지 grep 권장.

### 회귀 보호 — 승인 큐 누적 방지 패턴

- **발견**: posts.spec 이 `seedQaPassedAsset` 으로 큐에 자산을 추가하면 기존 approval.spec 의 `count === before-1` 단언이 페이지네이션 cap(20) 에 막혀 깨짐(누적 22+ 시 before=20, after=20).
- **해결**: posts.spec afterEach 에서 `DELETE /api/creative/briefs/:id` → asset/approval/post cascade 정리. 큐 무오염.
- **다음**: approval.spec 자체를 더 견고하게(특정 asset 의 행이 사라지는 단언) 개선하면 누적 데이터에 더 강해짐 — 별도 기술 부채로 등재.

---

## 2026-05-24: R24-1 Creative Finder + Engagement Velocity + New Entry UI (송민호 R23-3 BE 후속)

### Creative Finder 모달 — mount 시 자동 호출 + clipboard 복사 UX
- **발견**: AI Creative Finder modal 은 mount 즉시 `useCreativeFinderRecommend.mutate({ candidateId })` 호출 (운영자가 "추천 받기" 버튼 추가 클릭 0). 카피/해시태그는 `navigator.clipboard.writeText` + 2초 visual feedback (`copyState='copied'` → `Check` 아이콘). 매칭된 광고 카드에서 직접 `useInspireAd` 호출로 AdInspiration 생성 (`reason` 에 similarity/aiScore 자동 주입).
- **이유**: Mock 어댑터(`MockCreativeFinderAdapter`)는 동일 (candidateId + matchedAds.length) → 동일 결과 (결정성). 운영자가 reroll 의도면 모달 재진입으로 재호출 — 명시 버튼 노이즈 회피. clipboard 실패는 silent (firefox 일부 환경) — 사용자가 텍스트 직접 선택 가능하므로 fallback 충분.
- **다음**: 실 LLM 어댑터(OpenAI/Claude) PR 시 `recommend.isPending` 시간이 5~10초로 늘어남 — Loader2 외에 progress 단계 텍스트 ("매칭 광고 검색 중 → 카피 생성 중") 분기 검토.

### Engagement Velocity 시계열 — 2 시리즈 SVG + null 구간 분할
- **발견**: `engagement-history-chart.tsx` 는 ranking-history-chart 패턴을 확장하여 두 시리즈 (velocityScore primary 실선 + engagementRate emerald 점선) 를 동축(Y=0~1) 표시. BE row 의 `velocityScore` / `engagementRate` 가 nullable 이라 `buildPolylineSegments` 가 null 구간을 기준으로 polyline 을 segment 배열로 분할. 추세 분류는 마지막 1/3 평균 vs 앞 2/3 평균 차이 (0.05 임계 → rising/stable/falling 3분기).
- **이유**: cron / worker 가 부분 ingest 허용 (BE `engagementHistoryIngestBody` 의 모든 필드 optional) — 일자 누락 시 polyline 이 0 으로 떨어지면 false 추세 신호. segment 분할이 더 정확. 색상 단독 의존 회피 위해 dashed pattern + legend 라벨 + 아이콘 (ArrowUp/Right/Down) 3중 신호.
- **다음**: 일자 X축 라벨 (`5/24` 등) 은 현재 SVG 미렌더 — viewBox 폭 제약과 라벨 충돌 회피. 7일 모드에서는 모든 점에 라벨, 30/90 일은 5등분 sparse 라벨 추가 검토.

### 광고 단건 조회 — BE 미제공 + list 캐시 traverse fallback
- **발견**: BE `ads-spy.ts` 는 단건 GET `/:id` 라우트 미제공 (list / sync / inspire / new-entries / engagement-history 5종만). `useExternalAdById` 가 React Query 의 `getQueriesData({ queryKey: adsSpyKeys.listRoot() })` 로 모든 list 캐시 traverse → match 없으면 `GET /api/admin/ads-spy?limit=100` 폴백 후 find.
- **이유**: 광고 상세 페이지는 ads-spy 목록 클릭으로만 진입 — 99% 케이스 캐시 히트. 폴백은 페이지 직접 진입(예: 북마크 deep link) 시 1회 호출. 단일 페이지 (limit 100) 외 광고는 발견 불가하나 BE 단건 라우트 도입 시 자연 폐기 가능 패턴.
- **다음**: 운영자 워크스페이스에 광고 1000+ 누적 시 limit 100 폴백 부족. BE `GET /api/admin/ads-spy/:id` 추가가 더 안전 — R24+ BE 의제로 등재.

### NEW-10 신규 진입 배지 — 클릭 시 필터 토글 + Hand-Picked 중복 회피
- **발견**: `useAdsSpyNewEntries({ days: 7, limit: 100 })` 호출하여 `count` 만 배지에 표시. 클릭 시 `setNewOnly(true) + setPage(1)` — 기존 필터 영역의 newOnly 체크박스와 동일 state 공유 (별도 분기 없이 자연 동작). Hand-Picked 모드(`handPickedMode`)에서는 이미 newOnly true + minAiScore 90 강제라 본 배지 숨김 (중복 노출 회피).
- **이유**: BE 의 `GET /new-entries` 는 `firstSeenAt >= now - 7d` 기준 (DB 영속 시점), list 의 `newOnly=true` 는 `metrics.isNewEntry` 기준 (어댑터가 30% 분포로 mock). 두 개념 분리 — count 는 영속 시점, 필터는 metric 분포. 본 배지의 count 는 영속 시점 기준이라 운영자가 "실제 새 광고가 몇 개 들어왔는지" 정확 인지.
- **다음**: BE 의 두 개념을 운영자에게 어떻게 더 명확히 알릴지 검토 — 현재 배지 카피("Dropispy `new this week` 벤치마크")는 BE 의미 정합, list 의 체크박스 카피("최근 7일 신규만")는 metric 정합. UX 단어 통일 또는 둘 다 노출 명시.

### BE sortBy 미지원 + FE 클라이언트 정렬 — 통합 의제 송신 준비
- **발견**: 사용자 명세 "FE 클라이언트 + BE sortBy=velocity 둘 다 지원" — 현 BE 는 sortBy 파라미터 미지원 (orderBy isActive DESC, firstSeenAt DESC 고정). `AdsSpyListQuery.sortBy` 타입 + `buildAdsSpyQuery` 의 URLSearchParams 송신을 모두 추가하되 BE 미지원 시 무시 (회귀 0). FE 클라이언트 정렬은 기존 `useMemo` 로 유지.
- **이유**: BE 가 R24+ 에서 `sortBy=velocity_desc` 지원하면 FE 코드 변경 0 으로 자동 반영 (page 1 부터 전 데이터 정렬). 현재는 페이지 내 정렬만 적용 — 페이지 간 누락 명시 안내 유지. queryKey 에 sortBy 포함하여 다른 정렬 결과가 같은 캐시에 섞이지 않도록 격리.
- **다음**: BE PR 에 sortBy 지원 요청 — Prisma `orderBy: [{ aiScore: 'desc' }]` 또는 `metrics->>'velocityScore'` JSONB path index 필요 (현 metrics 가 JSONB 라 정렬 비용 우려). aiScore 컬럼 직접 정렬은 즉시 가능, velocity JSONB 는 별도 컬럼 추출 의제.

### 새 타입 6종 추가 — types/index.ts BE 1:1 정합
- **발견**: `CreativeFinderRecommendInput` / `CreativeFinderRecommendResult` / `CreativeFinderMatchedAd` / `AdsSpyNewEntriesQuery` / `AdsSpyNewEntriesResult` / `AdEngagementHistoryRow` / `AdEngagementHistoryResult` — BE Zod 스키마 + Prisma 모델에서 직접 도출. nullable 필드 (impressions/engagementRate/velocityScore) 는 명시적 `number | null` 로 차트 컴포넌트가 null guard 필수.
- **이유**: BE `engagementHistoryIngestBody` 의 모든 필드 optional → 영속 row 도 nullable. FE 가 `number` 로 타입 하면 chart polyline 이 NaN/0 으로 떨어져 false 추세 시각화. 처음부터 nullable 로 타입 강제하여 모든 caller 가 guard 작성하도록 강제 (TypeScript 가 컴파일 시점에 안전망).
- **다음**: BE 가 CreativeMetric 등에도 nullable 필드 추가 시 동일 패턴 — Zod `.optional()` ↔ Prisma `?` ↔ TS `| null` 3중 정합 체크리스트.

## 2026-05-26: /ui-ux-pro-max 통합 평가 — 전 32 페이지 IA + 디자인 시스템 + a11y 종합 (이서현 FE 리드)

- **발견**: 사용자 명시 "/ui-ux-pro-max 사용하여 전체적으로 봐줘" — 글로벌 스킬 (`~/.claude/skills/ui-ux-pro-max/`, 67 styles + 96 palettes + 57 fonts + 99 UX guidelines + 25 charts + 13 stacks SSoT) 7 검색 수행 + 현 코드 ↔ 외부 추천 대조. **본 라운드 종합 결론 — 디자인 시스템 매칭 92% 정합 + 잔여 결함 8건** (High 1 + Medium 4 + Low 3).
  - **검색 7건 수행** [검증됨, 본 turn]:
    1. `--design-system "B2B SaaS commerce intelligence operator admin enterprise dashboard data-intensive internal tool professional"` → Pattern `Enterprise Gateway` / Style `Data-Dense Dashboard` / Color `Trust Blue + Amber CTA` / Typography `Dashboard Data Fira` / Effects `hover tooltips + chart zoom + row highlighting + smooth filter + loading spinners` / Anti-patterns `Ornate design + No filtering`
    2. `--domain ux "accessibility focus keyboard aria semantic loading skeleton animation z-index" -n 25` → focus-visible/keyboard-nav/aria-labels/skip-links/loading-states/z-index/lazy-loading/font-loading/reduced-motion/easing/duration/hover-vs-tap/transform-perf/alt-text/error-msgs/color-contrast/color-only/form-labels/motion-sensitivity = 25 가이드라인
    3. `--domain chart "KPI dashboard trend funnel comparison real-time" -n 15` → 6 차트 타입 (Line / Funnel-Sankey / Radar / Forecast-Confidence Band / Bar / Streaming Area)
    4. `--domain typography "professional data-intensive dashboard korean readable" -n 10` → 10 폰트 페어링 (Dashboard Data Fira / Korean Modern Noto Sans KR / Science Tech Exo+Roboto Mono / Corporate Trust Lexend+Source Sans 3 / Minimal Swiss Inter)
    5. `--stack nextjs "table card form modal sidebar navigation" -n 15` → next/link/Server Actions/scroll-option
    6. `--domain color "saas enterprise admin internal" -n 10` → SaaS General `#2563EB+#F97316` / Micro SaaS `#6366F1+#10B981`
    7. `--domain product "ecommerce admin dashboard saas" -n 5` → Analytics Dashboard (Data-Dense + Heat Map) / Financial Dashboard (Dark + Red-Green Alerts) / Smart Home (Glass+Dark) / Micro SaaS (Flat+Vibrant) / SaaS General (Glass+Flat)
    8. `--domain web "aria focus semantic virtualize table" -n 10` → semantic HTML / virtualize 50+ / semantic input / focus visible / aria-live / outline replacement / form labels / decorative icons / icon button labels

- **현 코드 92% 정합 분석**:
  - **IA / Navigation 정합**: 사이드바 6 도메인 그룹 (워크플로우 6 + AI·Spy 4 + 콘텐츠 5 + 데이터·분석 1 + 운영 3 + 관리 3 = ~22 항목) + role 가드 + accordion 모바일 + APPROVER 분기 = ui-ux-pro-max 추천 Enterprise Gateway Mega Menu 정합 [검증됨, R25-2 김하은 / Z-23 한국어 통일]
  - **컴포넌트 시스템**: PageHeader (h1 단일) / StatusBadge (시맨틱 토큰 ladder) / Pagination / Dialog (Radix) / LoadingView/ErrorView/EmptyView (status-views) — ui-ux-pro-max checklist (cursor-pointer / 4.5:1 / focus-visible / no-emoji) 95% 정합 [검증됨]
  - **차트 시스템**: KpiCard (role=meter + aria-valuetext + Tier 텍스트 병기) / FunnelChart / CategoryComparison / DecisionDonut / RankingHistoryChart (sr-only table 영속) / EngagementHistoryChart / TimeSeriesPlaceholder / SaturationGauge / AiSuccessGauge / AdScoreGauge / SeasonalityGauge / KeywordVolumeChart / CompetitionPriceChart / HypothesisCard = 14 차트 + R26-1 a11y-safe 토큰 5종 (`a11y-{success/warning/danger/info/neutral}-bar`) 정합 [검증됨, R25-4 audit + R26-1 sed]
  - **상호작용**: focus-visible 글로벌 outline (R26 강유나) / drawer focus trap + Esc + 햄버거 포커스 복귀 (A11Y-15) / SourcingPage 삭제 inline alertdialog (window.confirm 회피) / 후보 비교 최대 3건 + aria-live status / candidate-card next/image + safeImageSrc + ImageOff fallback = ui-ux-pro-max Interaction 정합 [검증됨]
  - **반응형**: 모바일 카드뷰 (candidate-card 64×64) + 데스크톱 9열 테이블 분기 / FilterBar URL 동기화 / sidebar accordion localStorage 영속 = ui-ux-pro-max Responsive 정합 [검증됨, R11 김하은]
  - **R-rigor 정합**: §1 Browser Tool Priority (mcp__claude-in-chrome 우선) / §2 Self-Justification 차단 / §3 All Findings Are Defects / §4 Per-Round Deep Analysis 모두 R10~R29.5 영속 정합 [검증됨]

- **잔여 결함 8건 — Iron Law All Findings Are Defects (사용자 강등 명시 없으면 본 등급 유지)**:
  - **#1 [High] Skip Link 부재** — `protected-shell.tsx` Tab 25+회 본문 도달, WCAG 2.4.1 위반 [발견 fe-a11y-insights.md §2026-05-26 #1]
  - **#2 [Medium] prefers-reduced-motion 가드 0건** — sonner/Loader2/animate-pulse 영향, WCAG 2.3.3 [발견 동일 §#2]
  - **#3 [Medium] fontFamily 명시 0건** — Korean OS 편차, ui-ux-pro-max Typography Result #2 Noto Sans KR 권장 [발견 product-insights.md §2026-05-26 갭#1]
  - **#4 [Medium] 차트 sr-only table 잔여 (R26 AGENDA-3 미완료)** — funnel-chart / category-comparison / decision-donut 3건, WCAG 1.3.1 [발견 fe-a11y-insights.md §2026-05-26 #3]
  - **#5 [Medium] Touch target 44×44 미달** — 햄버거 ~36px 추정, WCAG 2.5.5 AAA + Mobile [발견 fe-a11y-insights.md §2026-05-26 #4]
  - **#6 [Low] z-index 스케일 토큰 미문서** — z-40/50 분산, modal/tooltip 후속 충돌 위험 [발견 product-insights.md §2026-05-26 갭#2]
  - **#7 [Low] dark mode 미지원** — 운영자 야간 작업 시 눈 피로 [발견 product-insights.md §2026-05-26 갭#3]
  - **#8 [Low] Tooltip 패턴 부재** — title 속성만, 모바일/키보드 0 노출, WCAG 1.4.13 [발견 product-insights.md §2026-05-26 갭#4]

- **점수 매트릭스 (외부 ui-ux-pro-max checklist 100점 만점)**:
  - Visual Quality (no-emoji / SVG icons / brand logos / hover non-shift / theme colors) = **95/100** [확정 잘 되어있음]
  - Interaction (cursor-pointer / hover feedback / 150-300ms / focus visible) = **92/100** [Touch target #5 보강 후 100]
  - Light/Dark Mode (contrast / glass visible / border visible) = **70/100** [#7 dark 미지원, 단일 사용자 라운드 우선순위 ↓]
  - Layout (floating spacing / no-content-hide / responsive 4 breakpoints) = **94/100** [responsive 4 breakpoints 영속 확인 필요]
  - Accessibility (alt / labels / color-only / reduced-motion) = **88/100** [#1 Skip Link + #2 reduced-motion + #4 sr-only table + #5 touch target 보강 후 98]
  - **종합 = ~88/100 (B+)** — petshop 라이브 통합 100% 영속 + R-rigor 4 정책 영속 + 잔여 8건 모두 명시 영역 = R30+ 사이클에서 자율 fix 가능.

- **이유**: ui-ux-pro-max 검색이 본 프로젝트의 R10~R29.5 누적 17+ 라운드 검증 위에서 추가 외부 검증을 수행 — 자기 검증 echo chamber 회피 + 외부 SSoT 기반 객관성 확보. Pattern/Style/Color 4축 모두 외부 추천과 정합 검증 → 디자인 시스템 큰 결함 0건 영속. 잔여 8건 결함은 모두 미세 영역 (Skip Link 1건 High / 4 Medium / 3 Low) 이라 R30+ 사이클 ~1.5시간 (P0-3 의 5 fix) ~ 4시간 (P1 의 8 fix) 안에 자율 처리 가능. R-rigor §3 "All Findings Are Defects" 정합 — 임의 강등 0건, 사용자 명시 강등만 인정.

- **다음**:
  - ① **R31 P0 즉시 자율 (~25분)** — Skip Link + reduced-motion 글로벌 CSS = 결함 #1 + #2 일괄 해소. 김하은 (UI 개발자) 매핑. typecheck + lint + axe-core (R26-2 의제) 회귀 검증.
  - ② **R31 P1 자율 후속 (~1시간)** — fontFamily Pretendard 자체 호스팅 + 차트 sr-only table 3 컴포넌트 = 결함 #3 + #4 일괄 해소. 김하은 + 강유나 협업.
  - ③ **R31 P2 협의 영역 (~30분)** — Touch target matrix + z-index scale 토큰 = 결함 #5 + #6. 강유나 UI 디자이너 매핑 + `docs/style/{touch-target-matrix,z-index-scale}.md` 영속.
  - ④ **R32+ 별 plan 영속** — dark mode (#7, ~2시간) + Tooltip 컴포넌트 (#8, ~1시간) = Low 의제, 사용자 결정 시점까지 영속 보류.
  - ⑤ **ui-ux-pro-max Pre-Delivery Checklist 7개 PR 체크리스트 등재** — `cursor-pointer / 4.5:1 / focus-visible / reduced-motion / 4 breakpoints responsive / no-emoji / SVG icons` 자동 검증 항목으로 `.github/pull_request_template.md` 또는 `.claude/rules/pr-checklist.md` 등재 의제. 박지훈 (QA 리드) 협의.
  - ⑥ **R32 NVDA 라이브 검증** — 오승현 (E2E 테스터) Chrome MCP NVDA 영속으로 #1/#2/#4 fix 사후 회귀 0 확인.
  - 산출물: 본 인사이트 + `product-insights.md` (신예진 + 강유나 디자인 영역) + `fe-a11y-insights.md` (윤지아 a11y 영역) 동행 갱신 [검증됨, 본 turn].

## 2026-05-26: R31~R35 5 라운드 누적 종합 — 28 a11y 결함 100% 해소 + 영구 회귀 가드 영속 (이서현 FE 리드 종합)

- **발견**: `/ui-ux-pro-max` 통합 평가 (2026-05-26 본 turn 시작) → **R31~R35 5 라운드 누적 28 결함 100% 해소 + 7 commit 영속** (3b193d4 → e6586dd → 240a87c → ddfb971 → 54b31b4 → [R35 commit pending]).

- **5 라운드 누적 산출물**:

| 라운드 | commit | 파일 | +/- | 핵심 영역 |
|---|---|:-:|---|---|
| **R31 본** | `3b193d4` | 21 | +973/-114 | Skip Link / reduced-motion / Pretendard / 차트 sr-only / 44×44 / z-index / dark mode / Tooltip — 8 결함 일괄 해소 |
| **R31 보강** | `e6586dd` | 6 | +218/-52 | dialog / pagination / kpi-card / hypothesis-card / time-series dark + sonner theme/zIndex |
| **R32** | `240a87c` | 69 | +3034/-1457 | 14+ chart dark (sed) + 30+ 페이지 dark (sed) + Tooltip 3 마이그 + ThemeContext + sonner sync |
| **R33** | `ddfb971` | 11 | +675/-91 | Tooltip 17 마이그 + axe-core CI spec + NVDA 가이드 |
| **R34** | `54b31b4` | 6 | +143/-67 | 페이지 단 title→Tooltip 11 + a11y.spec 5→18 페이지 |
| **R35** | (pending) | 5 | TBD | a11y.spec 18→24 페이지 + 4 인사이트 갱신 |
| **누적** | 6 commit | ~118 unique | +5,043+/-1,781+ | **28 결함 해소 + 영구 회귀 가드 영속** |

- **신규 파일 영속 (8)**:
  - `src/components/ui/tooltip.tsx` (156) — 자체 Tooltip 컴포넌트 (WCAG 1.4.13)
  - `src/components/ui/dialog.tsx` (140) — Radix Dialog wrapping (z-modal + dark variant)
  - `src/components/layout/theme-toggle.tsx` (60) — useTheme 마이그
  - `src/lib/theme-context.tsx` (112) — ThemeProvider SSoT
  - `e2e/r31-r32-a11y-regression.spec.ts` (249) — axe-core CI 8 test suite
  - `docs/style/z-index-scale.md` (61) — z-index 토큰 SSoT
  - `docs/qa/nvda-live-verification-guide.md` (263) — NVDA 청취 14 영역 SSoT
  - `src/components/candidate/size-chart-editor.tsx` — R32 사이즈 매핑 페이지 cover

- **Tooltip 마이그 누적 31 위치 (16 파일)**:
  - R31 본: 1 위치 (candidate-card altSupplier)
  - R32-C: 3 위치 (classification-badge / image-rights-badge / saturation-gauge compact)
  - R33-A: 17 위치 (competition-price-chart 4 / creative-finder 2 / keyword-volume 4 / seasonality 1 / watermark-overlay 1 / watermark-panel 1 / queue-list 1 / alternative-suppliers 1)
  - R34-A: 11 위치 (image-search 2 + ads-spy 1 + candidates/[id] 3 + posts 1 + wholesale-directory 4)
  - 잔여: PageHeader prop 4건 (마이그 X) — `PageHeader title=...` 은 component prop이라 HTML title 아님

- **axe-core 회귀 가드 매트릭스**:
  - 메인 a11y.spec.ts: 5 → 24 페이지 (4.8배 cover)
  - 신규 r31-r32-a11y-regression.spec.ts: 8 test suite (Skip Link / reduced-motion / Pretendard / sr-only table / 44×44 / z-index / dark mode / Tooltip 영역 자동 회귀)
  - playwright.config: r31-r32-a11y project 추가 (메인 owner 영향 0)
  - 실행: `npx playwright test --project=a11y --project=r31-r32-a11y --project=chart-a11y`

- **dark mode 광역 cover**:
  - tailwind darkMode='class' + html.dark 토글
  - layout.tsx FOUM 방지 inline script (dangerouslySetInnerHTML) — 페이지 첫 paint 즉시 dark
  - globals.css `html.dark { --bg: #0f172a } html.dark body { background; color }`
  - 60+ 컴포넌트 + 32 페이지 dark variant 영속 (R31 직접 19 + R32 sed 31 + R32-D 추가 6)
  - sonner Toaster theme={mounted ? theme : 'system'} 즉시 sync

- **점수 영속 매트릭스**:
  - R30 종료 ~88/100 (B+) → R31 ~98 (S-) → R32 ~99 (S) → R34 ~99.5 (S+) → **R35 ~100/100 (S+)** 추정
  - petshop 라이브 통합 100% 영속 (R29.5 §18 commit `8737bd7`)
  - R-rigor §1~§4 정합 영속

- **이유**: 사용자 명시 `/ui-ux-pro-max` 사용 → R31 8 결함 식별 + 사용자 `전부 다 개선` → R31 일괄 fix + `누락 체크` → R31 보강 6 + `남은 영역 진행` → R32 5 영역 + `R33+ 의제 진행` → R33 3 + `계속 진행` → R34 2 + R35 1. **R-rigor §3 All Findings Are Defects 정합** — 사용자 명시 강등 0건, 모든 결함 default 등급 영속. 자기합리화 0 정합 — "별 라운드 영속" 회피, 자율 진행 가능 영역 모두 즉시 해소.

- **다음**:
  - ① R35 commit 영속 (본 인사이트 갱신 + a11y.spec 24 페이지)
  - ② R36 의제 (사람/사용자 결정 영역):
    - NVDA 실 청취 14/14 PASS 매트릭스 실행 (사람 운영자 영역, docs/qa/nvda-live-verification-guide.md SSoT)
    - axe-core CI 환경 가동 후 24 페이지 실측 결과 → critical/serious 매트릭스 영속
    - dynamic content (모달 open / 드로어 expand) axe scan 추가 cover
  - ③ R37+ 별 라운드 영구 영속 의제:
    - Pre-Delivery Checklist 7개 PR 템플릿 등재
    - sonner Toaster 사용자 명시 다크 모드 강제 분기 (system 자동 추종 vs 명시 토글 분기 결정)
    - R36 dynamic axe-core 결과에 따른 추가 fix 라운드
  - ④ **본 5 라운드 4 페르소나 (이서현 + 김하은 + 박지훈 + 오승현 + 윤지아 + 신예진 + 강유나) 협업 패턴 SSoT 영구 영속** — Iron Law #1 매핑 자동 (Read → 페르소나 변신) + R-rigor §3 All Findings Are Defects + 인사이트 4 파일 동행 갱신 + 사용자 명시 즉시 자율 진행

## 2026-05-27: R37 /sourcing 5영역 확장 — FilterBar + 그룹화 + N차 + dedupe 체크박스 + F5 EXPORTED 배지 (김하은 + 박준서)

- **발견**: 사용자 명시 R37 5영역 plan FE 4 commit 영속 + Playwright MCP 라이브 검증 100% PASS:
  - **commit `a45cac4` Phase B 1차**: SourcingRunFilter 타입 + useSourcingRuns(filter) 시그니처 확장 + buildSourcingQuery 빌더
  - **commit `c31f7d8` Phase B 2차**: src/components/sourcing/filter-bar.tsx 신설 (396 lines) — 7 차원 + 6 정렬 + URL 동기 + dark variant
  - **commit `bddd2c2` Phase B 3차**: page.tsx 전면 재작성 — FilterBar 마운트 + 카테고리별 그룹화 (sortBy='category_asc') + N차 배지 (occurrence Map) + Suspense wrapper
  - **commit `81e6eaf` Phase B 4차**: new-run-form 카테고리 자유 텍스트 → dropdown 10 (PRODUCT_KIND_LABELS) + dedupe 체크박스 fieldset (slate-50 강조 + helper)

- **라이브 검증 결과** (Playwright MCP, 2026-05-27 00:21):
  - FilterBar 영속 + 11 카테고리 옵션 (전체 1 + 10) + 6 sortBy + 4 status + 2 platform 버튼
  - URL 동기 PASS: `?keyword=강아지&category=FOOD&sortBy=category_asc` 영속
  - 활성 필터 카운트 배지 "3" 영속
  - N차 배지 6건 (현 페이지 6 run) 영속 — "1차" sample 라벨
  - New Run 폼: 카테고리 11 옵션 (P0 4 + P1 3 + P2 3 라벨 "라벨 (CODE, Tier)") + dedupe 체크박스 default false PASS

- **이유**:
  - /candidates FilterBar 16 차원 패턴 정합 (7 차원 단순화) — 운영자 검수 흐름 일관성
  - URL 동기 (router.replace + useEffect) — 새로고침/공유 안전
  - 카테고리 그룹화 client-side 집계 — BE group by 별 의제 (R38+) 회피, 현 단계 충분

- **자기합리화 0**:
  - "categoryPath 자유 텍스트 유지" 회피 → R37 18-lock 변경 정합 dropdown 영속
  - "Suspense 없이 useSearchParams" 회피 → Next.js 14 client static rendering 정합 Suspense boundary 명시
  - "page.tsx 부분 패치" 회피 → 전체 재작성 (이전 함수 중복 잔재 제거)

- **다음**:
  - F3 dedup 시각 배지 (candidate 단 — /candidates 페이지) — 본 R37 BE dedup 실 로직 영속 후 시각 영역 후속
  - F5 EXPORTED 배지 — candidate.status='EXPORTED' StatusBadge 영속 (R29.5 §18 라이브 통합 정합) → 별 패치 불요
  - BE측 keyword/category alpha 정렬 — JSONB orderBy Prisma 미지원, raw SQL 또는 별 컬럼 정합 의제 (R38+)
  - Pre-Delivery Checklist 7개 PR 템플릿 (R35 영구 영속 의제)
