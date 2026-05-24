# 접근성 감사 (WCAG 2.1 AA) — MongPet CIG OS 운영자 콘솔

- **감사자**: 윤지아 (접근성 전문가, Evaluator)
- **일자**: 2026-05-23
- **대상**: src/app/login, src/app/(protected)/*, src/components/layout/*, src/components/ui/*
- **방법**: 코드 정적 분석(Read/Grep) + Tailwind 색상 토큰 대비 계산. 라이브 항목은 not_verifiable_from_static 분리.
- **마커**: [검증됨] 코드 확인 / [추정] 패턴 기반 / [미확인] 라이브 필요
- **분류 원칙**: 모든 발견은 결함. 자체 강등 없음.

## 요약 — 페이지별 a11y 점수 추정

| 영역 | 점수(추정) | 비고 |
|---|:--:|---|
| login | 90 | 폼 레이블·role=alert 우수. 색상 대비만 경미 |
| layout(sidebar/top-bar/auth-guard) | 78 | landmark·aria-current 우수. skip link 부재, h1 중복 |
| candidates 목록 | 72 | 테이블 th scope 누락, 필터 상태 그룹 미표기 |
| candidates 상세 | 70 | textarea 레이블 부재, 진행 aria-live 부재, 게이지 의미 미전달 |
| sourcing 목록/상세 | 74 | 테이블 th scope, New Run 토글 aria-expanded 부재 |
| connector | 73 | textarea 레이블 부재, 성공/에러 메시지 live region 부재 |
| creative 목록/상세 | 74 | select 레이블 부재(상세) |
| approval | 72 | textarea 레이블 부재, override 필수 표시 프로그래매틱 미연결 |
| performance | 80 | from/to 레이블 우수. 색상·live region 경미 |

**P0: 0건 · P1: 3건 · P2: 8건 · P3: 6건** (총 17건)

> 콘솔 전반은 시맨틱 HTML 기반(모든 인터랙티브 요소가 button/a/input)으로 키보드 토대 견고. div-onClick 0건 [검증됨]. 결함은 (a) placeholder-only 레이블, (b) 동적 상태 라이브 리전 부재, (c) 테이블 th scope, (d) 회색 메타 텍스트 대비에 집중.

## 가장 시급한 3건

1. **A11Y-03 동적 상태 변화 aria-live 부재 (P1, 4.1.3)** — 결정/Export/동기화/QA 성공·진행 메시지가 SR에 미통지. 핵심 워크플로우 전반 영향.
2. **A11Y-01 textarea 레이블 부재 (P1, 1.3.1/3.3.2/4.1.2)** — 사유/메모/override/후보ID textarea가 placeholder만. override 사유는 감사 로그(18 lock #8) 직결 필수.
3. **A11Y-02 테이블 th scope 누락 (P1, 1.3.1)** — candidates/sourcing/connector th에 scope 없음. 셀-헤더 연관 손실.

---

## 발견 상세

### A11Y-01 — textarea 레이블이 placeholder로만 존재
- evidence_level: [검증됨]
- 위치: candidates/[id]/page.tsx:124-131(사유), approval/page.tsx:100-107(메모/override), connector/page.tsx:44-51(후보ID)
- WCAG: 1.3.1, 3.3.2, 4.1.2
- 문제: label htmlFor/aria-label 없이 placeholder만. placeholder는 accessible name으로 신뢰 불가(입력 시 사라짐, 일부 SR 미독).
- 영향(SR): "편집 텍스트, 비어 있음"으로만 읽혀 목적 불명. override 사유는 OverrideLog 필수라 누락 위험.
- 권고: id + 외부 label htmlFor 연결 또는 aria-label. override 필수는 aria-required 병행.
- 우선순위: P1

### A11Y-02 — 데이터 테이블 th scope 누락
- evidence_level: [검증됨]
- 위치: candidates/page.tsx:80-84, sourcing/page.tsx:59-63, connector/page.tsx:108-112
- WCAG: 1.3.1
- 문제: 헤더 th에 scope="col" 전무. 빈 액션 컬럼 th도 의미 없음.
- 영향(SR): 헤더-데이터 연관 미명시로 컬럼 식별 곤란.
- 권고: 모든 컬럼 헤더 th scope="col". 빈 컬럼은 span sr-only "동작".
- 우선순위: P1

### A11Y-03 — 동적 상태 변화(성공/진행) aria-live 부재
- evidence_level: [검증됨]
- 위치: connector:61-70, performance:85-97, candidates/[id]:163-167, creative/[id]:118-122, approval:142
- WCAG: 4.1.3
- 문제: 성공/진행 메시지가 role=status/aria-live 없이 조건부 렌더. 에러는 role=alert 일관 적용, 성공/진행만 누락.
- 영향(SR): 성공·진행 미인지 → 중복 클릭/오동작.
- 권고: 성공 컨테이너 role="status". 진행 영역 aria-busy={isPending}. ErrorView 패턴을 성공판 StatusView로 복제.
- 우선순위: P1

### A11Y-04 — 진행 로딩 aria-busy/라이브 통지 부재
- evidence_level: [검증됨]
- 위치: components/ui/status-views.tsx:10-17 (LoadingView)
- WCAG: 4.1.3
- 문제: 시각 회전만. aria-busy/live region 전역 0건 [검증됨].
- 영향(SR): 로딩 중 여부 인지 불가.
- 권고: LoadingView 루트 role="status" aria-live="polite". 컨테이너 aria-busy={isLoading}.
- 우선순위: P2

### A11Y-05 — Skip to content 링크 부재
- evidence_level: [검증됨]
- 위치: (protected)/layout.tsx (main 존재, skip 없음), skip/sr-only grep 전역 0건 [검증됨]
- WCAG: 2.4.1
- 문제: 사이드바 7링크+상단바를 매 페이지 Tab 통과해야 본문 도달.
- 영향(키보드): 매 페이지 8+ 정지 후 본문 도달.
- 권고: layout 최상단 a.sr-only.focus:not-sr-only "본문 바로가기" + main id="main". sr-only 유틸 globals.css 추가 필요(미정의 [검증됨]).
- 우선순위: P2

### A11Y-06 — h1 중복 / heading 레벨 불일치
- evidence_level: [검증됨]
- 위치: top-bar.tsx:23(h1 "운영자 콘솔"), login:37(h1), page-header.tsx:17(h2 페이지 제목), (protected)/page.tsx:16(h2)
- WCAG: 1.3.1, 2.4.6
- 문제: TopBar가 모든 보호 페이지 고정 h1 "운영자 콘솔" 출력 → 페이지 고유 제목은 h2. 모든 페이지 h1 동일로 식별성 없음.
- 영향(SR): heading 탐색 시 모든 페이지 "운영자 콘솔"로 시작.
- 권고: TopBar h1 sr-only/일반텍스트 강등, PageHeader 제목 h1 승격. 페이지당 고유 h1 1개.
- 우선순위: P2

### A11Y-07 — 회색 메타 텍스트 대비 미달 (slate-400)
- evidence_level: [검증됨] (계산)
- 위치: top-bar.tsx:28, sidebar.tsx:46, 테이블 날짜/메타(candidates/sourcing/connector), sourcing/[id]:97(StatCard), performance 라벨, creative/page.tsx:62
- WCAG: 1.4.3
- 문제: text-slate-400(#94a3b8) white 2.56:1, slate-50 2.45:1 [검증됨,계산] — 4.5:1 미달. text-[11px]/xs라 더 취약.
- 영향(저시력): 보조 정보 판독 곤란.
- 권고: 정보 전달 보조 텍스트 최소 text-slate-500(#64748b, white 4.76:1 [검증됨]).
- 우선순위: P2

### A11Y-08 — warning/success 버튼 텍스트 대비 미달
- evidence_level: [검증됨] (계산)
- 위치: candidate "보류"(warning) candidates/[id]:191-196 TONE_BTN, approval "승인"(success) approval:120
- WCAG: 1.4.3
- 문제: white on warning #D97706 = 3.19:1, white on success #16A34A = 3.30:1 [검증됨,계산]. text-sm 비굵게(일반텍스트) → 4.5:1 미달. danger(4.83)·primary(6.29) 통과.
- 영향(저시력): 핵심 결정/승인 버튼 라벨 판독 곤란.
- 권고: warning #B45309 / success #15803D로 토큰 조정 또는 라벨 font-semibold+크기 상향(대형텍스트 3:1). 토큰 변경 ux-ui-designer 협의.
- 우선순위: P2

### A11Y-09 — 상태 필터 버튼 그룹 의미·선택상태 미표기
- evidence_level: [검증됨]
- 위치: candidates/page.tsx:47-66
- WCAG: 4.1.2, 1.3.1
- 문제: 토글 선택 상태가 색(bg-primary)으로만 구분, aria-pressed 없음. "상태:" span 미연결.
- 영향(SR/색맹): 활성 필터 미통지.
- 권고: aria-pressed={status===opt.value}. 그룹 role="group" aria-label="상태 필터".
- 우선순위: P2

### A11Y-10 — 폼 토글 버튼 aria-expanded 부재
- evidence_level: [검증됨]
- 위치: sourcing/page.tsx:32-40, creative/page.tsx:31-39
- WCAG: 4.1.2
- 문제: 폼 토글 버튼 aria-expanded/aria-controls 없음(라벨 변경으로 부분 보완).
- 영향(SR): 펼침 관계·상태 미통지.
- 권고: aria-expanded={showForm} + 폼 id 후 aria-controls.
- 우선순위: P3

### A11Y-11 — select(콘텐츠 타입) 레이블 부재
- evidence_level: [검증됨]
- 위치: creative/[id]/page.tsx:52-63
- WCAG: 1.3.1, 3.3.2, 4.1.2
- 문제: 타입 select에 label/aria-label 없음.
- 영향(SR): "콤보박스, 캐러셀"로만 읽혀 목적 불명.
- 권고: label htmlFor="asset-type" sr-only 또는 aria-label="콘텐츠 타입".
- 우선순위: P2

### A11Y-12 — override 사유 "필수"가 프로그래매틱 미연결
- evidence_level: [검증됨]
- 위치: approval/page.tsx:94-107
- WCAG: 3.3.2, 3.3.1
- 문제: 필수 안내는 별도 p, 입력은 placeholder뿐. aria-describedby/aria-required 없음. FE 빈 사유 제출 미차단(note||undefined).
- 영향(SR/감사): 무사유 override 위험(18 lock #8).
- 권고: 안내 p id="override-hint" + textarea aria-describedby aria-required={isFailed}. 빈 사유 차단 + role=alert.
- 우선순위: P2

### A11Y-13 — 기회점수 게이지 색상/폭으로만 의미 전달
- evidence_level: [검증됨]
- 위치: candidates/[id]/page.tsx:175-188 (ScoreGauge)
- WCAG: 1.1.1, 1.4.1
- 문제: 막대 폭+색만, role=progressbar/aria-valuenow 없음(숫자 인접 부분 완화).
- 영향(SR/색맹): 등급 의미 색 외 단서 미전달.
- 권고: role="progressbar" aria-valuenow/min/max + aria-label. 등급 텍스트 병기.
- 우선순위: P3

### A11Y-14 — 리스크 severity 배지 색으로만 구분
- evidence_level: [검증됨]
- 위치: candidates/[id]/page.tsx:93-101
- WCAG: 1.4.1
- 문제: HIGH→FAIL/그외→WARN 배지. 실제 severity 원값 미노출.
- 영향(색맹): 색 구분 의존, 정보 손실.
- 권고: severity 원값 텍스트 병기.
- 우선순위: P3

### A11Y-15 — 모바일에서 사이드바 네비 접근 불가
- evidence_level: [검증됨]
- 위치: (protected)/layout.tsx:15 (aside hidden md:block)
- WCAG: 1.4.10, 2.4.5
- 문제: 사이드바 hidden md:block, 대체 네비 없음 [검증됨].
- 영향(모바일/저시력 확대): 네비 소실.
- 권고: 모바일 토글 드로어(aria-expanded/controls/Escape/포커스 트랩). 단기 TopBar 메뉴 토글.
- 우선순위: P2 (데스크톱 우선이면 P3 강등 가능 — 사용자 명시 필요)

### A11Y-16 — 폼 펼침 시 포커스 이동/복귀 부재
- evidence_level: [검증됨]
- 위치: sourcing/page.tsx, creative/page.tsx (인라인, 모달 아님 → 트랩 불요 [검증됨])
- WCAG: 2.4.3
- 문제: 토글 후 포커스 버튼 잔류, 닫을 때 복귀 없음.
- 영향(키보드): 펼친 폼 도달에 추가 Tab.
- 권고: 열림 시 첫 입력 focus(), 닫힘 시 토글 버튼 복귀.
- 우선순위: P3

### A11Y-17 — 포커스 표시(focus-visible) 일관성
- evidence_level: [검증됨] 입력 / [추정] 버튼·링크
- 위치: 입력류 focus:ring-1 ring-primary [검증됨]. 버튼/링크/페이지네이션/필터는 hover만, focus-visible 전역 0건 [검증됨].
- WCAG: 2.4.7
- 문제: 입력 양호, 나머지 커스텀 포커스 링 없음 → 브라우저 기본 outline 의존(globals.css outline reset 없음 → 유지 가능 [추정]).
- 영향(키보드): 환경별 포커스 위치 불명확 가능.
- 권고: 전역 *:focus-visible 또는 버튼/링크 공통 focus-visible:ring-2 ring-primary ring-offset-2.
- 우선순위: P3
- 라이브 검증 필요: 실제 Tab 포커스 가시성 → not_verifiable_from_static

---

## 라이브 검증 필요 (not_verifiable_from_static)
1. Tab 포커스 순서·가시성(A11Y-17).
2. NVDA/VoiceOver 실독: role=alert 발화 타이밍, 추가할 role=status.
3. 200% 줌·320px reflow 콘텐츠 손실(A11Y-15 연계).
4. date input 네이티브 피커 키보드 접근성.
5. 색상 대비 실제 렌더 색(계산은 Tailwind hex 기준 [검증됨]).

## 잘하고 있는 점 (회귀 방지 기록)
- 모든 인터랙티브 요소 시맨틱 button/a/input — div-onClick 0건 [검증됨].
- login·new-run-form·brief-form 입력 label htmlFor + autoComplete [검증됨].
- 에러 메시지 role="alert" 일관 [검증됨].
- 사이드바 nav aria-label + aria-current="page" [검증됨].
- main landmark, html lang="ko" [검증됨].
- 장식 lucide 아이콘 aria-hidden 일관 [검증됨].
- new-run-form fieldset/legend + 체크박스 label 래핑 [검증됨] — 모범.
- date 입력 from/to label htmlFor 연결 [검증됨].
