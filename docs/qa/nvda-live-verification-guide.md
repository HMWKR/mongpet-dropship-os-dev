# NVDA 라이브 검증 가이드 — R31/R32 a11y fix 영역 SSoT

> **작성**: 오승현 (E2E 테스터) + 윤지아 (접근성 전문가) R33-C, 2026-05-26.
> **위상**: R31~R32 누적 14 a11y fix 영역의 실 스크린리더 청취 검증 절차 SSoT. axe-core 자동 검출이 cover 안 하는 영역 (SR 청취 흐름·맥락·자연어) 검증.

---

## 1. 배경

### 1.1 axe-core 자동 검출 한계
- WCAG 2.1 A/AA 자동 검출 영역 = 전체의 약 30~40% (Deque 추정).
- 자동 검출 X 영역: ARIA 의미 정확성·SR 청취 흐름·맥락 일관성·키보드 트랩·focus 순서·동적 콘텐츠 announce 시점 등.
- 예: `aria-label="삭제"` 가 axe-core 통과하지만, 표 row 10건 모두 동일 라벨이면 SR 사용자 식별 불가.

### 1.2 본 가이드 범위
- R31/R32 누적 14 fix 영역 (Skip Link / reduced-motion / Pretendard / 차트 sr-only / Touch 44×44 / z-index / dark mode / Tooltip + R32 후속 5)의 **NVDA 실 청취 흐름 검증**.
- Chrome MCP 보조 spec (`r31-r32-a11y-regression.spec.ts`) 은 DOM/속성 자동 검증, 본 가이드는 **사람 SR 청취 검증**.

---

## 2. NVDA 설치 + 환경 셋업

### 2.1 NVDA 설치 (Windows 전용)
1. <https://www.nvaccess.org/download/> 에서 NVDA 최신 stable 다운로드 (2026-05 기준 2024.4+).
2. 설치 → 부팅 시 자동 실행 옵션 OFF (검증 시점에만 활성).
3. NVDA `Ctrl+Alt+N` 시작 / `Insert+Q` 종료.

### 2.2 Chrome 브라우저 셋업
- Chrome 최신 stable (NVDA 가 가장 잘 호환됨).
- 확장 비활성 — Lighthouse / Stylebot 등 a11y 노이즈 회피.
- 시크릿 모드 권장 — localStorage 영향 격리.

### 2.3 검증 대상 환경
- 로컬: `npm run dev:fe` (3002) + `npm run dev:be` (4100) 양쪽 가동 + OWNER 로그인 영속.
- 또는 staging URL (R30 사용자 트랙) 영속.

---

## 3. 영역별 NVDA 청취 검증 절차 (14 영역)

### 3.1 R31 #1 Skip Link

**검증 시나리오**:
1. `/` (대시보드) 진입.
2. NVDA 활성 → `Tab` 한 번 누름.
3. **기대**: NVDA 가 "본문으로 건너뛰기, 링크" 청취.
4. `Enter` 누름.
5. **기대**: focus 가 `<main id="main-content">` 으로 이동, NVDA 가 "main, 본문 영역" 또는 "regions: main" 청취.
6. 다음 `Tab` 누름.
7. **기대**: focus 가 main 내부 첫 컨트롤로 이동 (사이드바 25+ 항목 건너뜀 영속).

**합격 기준**: 위 6/7 단계 모두 정합 청취.
**불합격 시**: protected-shell.tsx 의 `a[href="#main-content"]` 또는 `<main id="main-content" tabIndex={-1}>` 영속 확인.

### 3.2 R31 #2 prefers-reduced-motion

**검증 시나리오**:
1. Windows 설정 → "디스플레이" → "시각 효과" → "애니메이션 효과 표시" OFF.
2. `/sourcing` 진입 → "New Run" 폼 제출.
3. **기대**: Loader2 회전 애니메이션 즉시 정지 또는 매우 느림 (0.01ms duration).
4. sonner toast 표시 시.
5. **기대**: 슬라이드-in 애니메이션 즉시 표시 (애니메이션 없음).
6. /analytics 시계열 placeholder skeleton `animate-pulse`.
7. **기대**: pulse 애니메이션 정지.

**합격 기준**: 3 위치 모두 애니메이션 정지/즉시 표시.

### 3.3 R31 #3 Pretendard fontFamily

**검증 시나리오**:
1. `/login` 진입.
2. DevTools → Computed → body → font-family 확인.
3. **기대**: `Pretendard Variable, Pretendard, -apple-system, ...` 영속.
4. Network 탭에서 `pretendardvariable-dynamic-subset.min.css` 200 OK 영속.

**합격 기준**: Pretendard 영속 + CDN 로드 성공.

### 3.4 R31 #4 차트 sr-only table

**검증 시나리오 (FunnelChart)**:
1. `/analytics` 진입.
2. NVDA `T` (table 탐색 키) 누름.
3. **기대**: "후보 단계별 깔때기 데이터 표" caption 청취.
4. `Ctrl+Alt+→/←` 으로 셀 이동.
5. **기대**: 각 셀의 단계명/카운트/비율 청취.

**합격 기준**: 3 차트 (funnel-chart / category-comparison / decision-donut) 모두 sr-only table 청취 정합.

### 3.5 R31 #5 Touch target 44×44

**검증 시나리오**:
1. iPhone 13 디바이스 시뮬레이션 (Chrome DevTools).
2. `/` (대시보드) 진입.
3. 햄버거 / ThemeToggle / 로그아웃 컨트롤 터치 시도.
4. **기대**: 모든 3 컨트롤이 1회 터치로 정확히 활성.
5. NVDA tablet 모드.
6. **기대**: 각 컨트롤 청취 + 즉시 활성.

**합격 기준**: 모바일 터치 + SR tablet 모드 모두 정합.

### 3.6 R31 #6 z-index 토큰

**검증 시나리오**:
1. `/` 진입 → 모바일 햄버거 클릭.
2. **기대**: 드로어 (z-drawer 50) 가 오버레이 (z-overlay 40) 위에 영속.
3. 페이지에서 toast 발생 시.
4. **기대**: toast (z-toast 70) 가 드로어보다 위에 영속.
5. R33+ Tooltip 추가 시.
6. **기대**: tooltip (z-tooltip 80) 가 모든 요소 위에 영속.

**합격 기준**: 시각 stacking 정합.

### 3.7 R31 #7 dark mode + R32-D ThemeContext sync

**검증 시나리오**:
1. `/` 진입 → ThemeToggle (Moon 아이콘) 클릭.
2. **기대**: 전 페이지 즉시 dark theme 시각 갱신 (body bg-slate-900 + text-slate-100).
3. NVDA 청취.
4. **기대**: "다크 모드로 전환, 스위치, 체크됨" → 클릭 후 "라이트 모드로 전환, 스위치, 체크 해제됨" 청취 변화.
5. toast 발생.
6. **기대**: toast 시각도 dark theme 정합 (sonner Toaster theme=dark).
7. F5 새로고침.
8. **기대**: localStorage 'mongpet-theme'='dark' 영속 → 페이지 첫 paint 즉시 dark (FOUM 회피, layout.tsx inline script 영속).

**합격 기준**: 토글 + SR 청취 + sonner sync + 영속 4 영역 정합.

### 3.8 R31 #8 + R32-C Tooltip 키보드 접근

**검증 시나리오**:
1. `/candidates` 진입 → 후보 카드 보이는 영역.
2. `Tab` 으로 candidate-card 내부 진입.
3. altSupplier 배지 (+N) focus.
4. **기대**: NVDA 가 배지 라벨 + tooltip content 청취 (aria-describedby 영속).
5. `Escape` 누름.
6. **기대**: tooltip dismiss (WCAG 1.4.13).

**합격 기준**: Tab 진입 + tooltip 노출 + Escape dismiss 3 영역 정합.

R32-C 마이그 3 배지 (classification / image-rights / saturation compact) 모두 동일 시나리오.

### 3.9 R32-A 차트 dark variant

**검증 시나리오**:
1. dark mode 활성 → `/candidates/:id` 진입.
2. saturation-gauge / ad-score-gauge / ai-success-gauge 영역 시각 확인.
3. **기대**: 게이지 배경 트랙 (bg-slate-700 dark) + 텍스트 (slate-200~100) 시각 정합.
4. SVG stroke 색상.
5. **기대**: stroke-slate-700 (dark variant) 영속.

**합격 기준**: 3 차트 dark theme 시각 + SR 청취 정합.

### 3.10 R32-B 페이지 dark variant

**검증 시나리오**:
1. dark mode 활성 → 32 보호 페이지 순회.
2. **기대**: 모든 페이지 본문 wrapper / table / card / form 영역 dark theme 정합.
3. NVDA 청취.
4. **기대**: 의미 텍스트 (PageHeader title / 본문 / footer) 모두 청취 가능 (대비 4.5:1+).

**합격 기준**: 32 페이지 / 각 페이지 ≥ 3 영역 정합.

### 3.11 R32-C title→Tooltip 마이그 (잔여 핵심 + R33-A 추가)

**검증 시나리오**: 3.8 와 동일 시나리오를 다음 13 추가 위치에 적용:
- competition-price-chart: 가격 구간 / matched-title / priceDelta / matchUrl-external 4 위치
- creative-finder-modal: similarity / aiScore 2 위치
- keyword-volume-chart: momentum / trendScore / countdown / monthly bar 4 위치
- seasonality-indicator: 월별 검색량 1 위치
- watermark-panel: region.text 1 위치
- queue-list: UnclearTargetBadge 1 위치
- alternative-suppliers-modal: 잘못된 URL 1 위치

**합격 기준**: 13 위치 모두 Tab 진입 + Tooltip 노출 + Escape dismiss 정합.

### 3.12 R32-D ThemeContext sonner sync (3.7 일부)

3.7 의 sonner toast dark theme 정합 + ThemeToggle 클릭 즉시 sonner 시각 갱신 검증.

### 3.13 R32-E 폼 영역 dark variant

**검증 시나리오**:
1. dark mode 활성 → 5 폼 페이지 순회 (sourcing/new-run-form / brand-guides/new / sourcing-requests/new / notification-rules / supplier-size-mappings).
2. **기대**: input/select/textarea border-slate-700 dark + bg-slate-800 dark + text-slate-100 영속.
3. focus 시.
4. **기대**: focus ring (primary 또는 primary-400) 시각 정합.

**합격 기준**: 5 폼 페이지 / 각 ≥ 3 input 영역 정합.

### 3.14 R32-D ThemeProvider FOUM 회피

**검증 시나리오**:
1. localStorage 'mongpet-theme'='dark' 영속 → F5.
2. **기대**: 페이지 첫 paint 부터 즉시 dark theme (light 깜빡임 0).
3. DevTools Network throttle 'Slow 3G' → F5.
4. **기대**: 여전히 깜빡임 0 (layout.tsx inline script 영속).

**합격 기준**: FOUM 0건.

---

## 4. 체크리스트 (인쇄용)

```
[ ] 3.1 Skip Link Tab → 본문 진입 정합
[ ] 3.2 reduced-motion 3 위치 정합
[ ] 3.3 Pretendard 영속 + CDN 200
[ ] 3.4 차트 sr-only table 3 차트 정합
[ ] 3.5 Touch 44×44 3 컨트롤 정합
[ ] 3.6 z-index stacking 정합
[ ] 3.7 dark mode + sonner sync + 영속 4 영역
[ ] 3.8 Tooltip Tab + Escape dismiss 3 배지
[ ] 3.9 차트 dark variant 3 차트
[ ] 3.10 32 페이지 dark variant
[ ] 3.11 Tooltip 13 추가 위치
[ ] 3.12 sonner sync (3.7 일부)
[ ] 3.13 폼 영역 5 페이지 dark
[ ] 3.14 FOUM 0건
```

**합격 기준**: 14/14 항목 PASS.

---

## 5. 검증 후 인사이트 영속

검증 완료 시 다음 위치에 결과 영속:
- `docs/domain-knowledge/fe-a11y-insights.md` — 윤지아 영역 (NVDA 청취 결과 14/14 PASS 또는 FAIL 매트릭스)
- `docs/domain-knowledge/qa-e2e-insights.md` — 오승현 영역 (Chrome MCP 보조 spec 가드 결과)

형식:
```markdown
## {날짜}: R31~R32 NVDA 라이브 검증 결과
- **발견**: 14/14 영역 청취 결과 ...
- **이유**: ...
- **다음**: ...
```

---

## 6. Chrome MCP 보조 spec 영역

본 가이드와 1:1 정합하는 자동 가드: `e2e/r31-r32-a11y-regression.spec.ts` (R33-B 영속).
- DOM/속성/computed style 단위 자동 검증 (Chrome 헤드리스).
- 회귀 시 CI 즉시 FAIL.
- 사람 NVDA 청취 가이드 (본 문서) 는 자동 검출 X 영역 (자연어 청취 흐름) 보완.

```bash
# axe-core CI regression 단발 실행
npx playwright test --project=r31-r32-a11y

# 전체 a11y + chart-a11y + r31-r32-a11y 통합
npx playwright test --project=a11y --project=chart-a11y --project=r31-r32-a11y
```

---

## 7. 참고

- WCAG 2.1: <https://www.w3.org/TR/WCAG21/>
- NVDA 단축키: <https://www.nvaccess.org/files/nvda/documentation/keyCommands.html>
- ARIA Authoring Practices: <https://www.w3.org/WAI/ARIA/apg/>
- axe-core rules: <https://dequeuniversity.com/rules/axe/>
- Deque 자동 검출 한계: <https://www.deque.com/blog/automated-testing-obstacles/>

---

## 3.15~3.17 — R37 영역 NVDA 청취 절차 (R38-D, 2026-05-27)

R37 commit `df1094f` (5영역 plan 완료) 영속 영역 NVDA 청취 시나리오 추가.

### 3.15 R37 F1+F2 SourcingFilterBar SR 청취

**검증 시나리오**:
1. /sourcing 진입 → NVDA `Tab` 으로 FilterBar 영역 진입.
2. **기대**: NVDA 가 "소싱 실행 필터, 영역" 청취 (role="region" + aria-label).
3. 키워드 input focus.
4. **기대**: "키워드, 검색 편집" 청취 (label htmlFor + type=search).
5. 카테고리 select focus + ↓ 키.
6. **기대**: 11 옵션 청취 ("전체 카테고리 (키워드만 검색)" → "의류 (APPAREL)" → ... → "장난감 (TOY)").
7. 정렬 select focus + ↓ 키.
8. **기대**: 6 옵션 청취 ("생성일 ↓ (최신순)" → "생성일 ↑ (오래된순)" → ... → "카테고리 가나다순").
9. 상태 button group (group role + aria-labelledby) focus.
10. **기대**: "상태, 그룹" 청취 + 각 button "대기 누름" / "실행 중 누르지 않음" 등 aria-pressed 청취.
11. 활성 필터 카운트 배지 (1+ 영속 시).
12. **기대**: "활성 필터 N개" aria-label 청취.

**합격 기준**: 12 단계 모두 정합 청취.

### 3.16 R37 F2 N차 배지 SR 청취

**검증 시나리오**:
1. /sourcing 진입 → 후보 테이블 row 진입.
2. NVDA `T` (table 탐색).
3. **기대**: "키워드 / N차 / 상태 / 후보 수 / 생성일 / 동작" 6 컬럼 헤더 청취.
4. 각 row 의 N차 셀 청취.
5. **기대**: 배지 aria-label "{키워드} N번째 소싱" 청취.
6. 카테고리별 그룹화 시 (sortBy='category_asc').
7. **기대**: 그룹 헤더 (heading level=3) 청취 — "의류 (N건)" / "사료 (N건)" 등.

**합격 기준**: 6 단계 정합 + 그룹화 시 heading 청취.

### 3.17 R37 F3 dedupe 체크박스 + dedup 시각 배지 SR 청취

**dedupe 체크박스 (new-run-form)**:
1. /sourcing → "New Run" 클릭 → 폼 진입.
2. NVDA Tab 으로 dedupe 영역 진입.
3. **기대**: "중복 제외 옵션 (R37 F3), 그룹" 청취 (fieldset legend).
4. checkbox focus.
5. **기대**: "이전에 소싱한 제품 자동 제외, 체크박스, 체크 해제됨" 청취 + helper text "workspace 전역으로 같은 sourceProductId 매칭 후보를 신규 sourcing 결과에서 제외..." 청취.
6. Space 키 활성.
7. **기대**: "체크됨" 청취.

**dedup 시각 배지 (candidate-card)** — R38-C 영속:
1. /candidates 진입 → candidate 카드 영역 진입.
2. NVDA Tab 으로 dedup 시각 배지 (Tooltip trigger span[tabindex=0]) focus.
3. **기대**: "이전 sourcing N회 중복, aria-label" 청취 + Tooltip content "이전 sourcing 에서 N회 등장한 후보 (workspace 전역 중복)" 청취 (aria-describedby).
4. Escape 키.
5. **기대**: Tooltip dismiss (WCAG 1.4.13).

**합격 기준**: 양쪽 시나리오 정합 + Escape dismiss.

---

## 체크리스트 갱신 — 14 → 17 영역

```
[ ] 3.1~3.14 (R31~R32 누적 영역)
[ ] 3.15 R37 F1+F2 FilterBar SR 청취 (12 단계)
[ ] 3.16 R37 F2 N차 배지 + 그룹화 heading SR
[ ] 3.17 R37 F3 dedupe 체크박스 + dedup 시각 배지 SR
```

**합격 기준**: 17/17 영역 PASS.
