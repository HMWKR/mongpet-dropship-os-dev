# Z-Index 스케일 토큰 SSoT (R31 #6, 2026-05-26)

> **작성**: 강유나 (UI 디자이너) + 김하은 (UI 개발자) — `/ui-ux-pro-max` 통합 평가 R31 결함 #6 정합.
> **위상**: `tailwind.config.ts` `zIndex` 토큰 정의 ↔ 본 문서 1:1 SSoT. 신규 z-index 레이어 추가 시 양쪽 동시 갱신.

---

## 1. 배경 — 기존 z-index 분산

R31 이전: `src/components/layout/protected-shell.tsx` 의 `z-40` (overlay) + `z-50` (drawer) 단 2 위치만 영속. sonner Toaster 는 라이브러리 기본 `z-index: 9999`. 향후 Tooltip / Dropdown / Modal 도입 시:

- `z-[9999]` 같은 arbitrary 값 사용 위험 — JIT CSS 미생성 함정 + ui-ux-pro-max anti-pattern.
- 스택 컨텍스트 (stacking context) 충돌 — toast 가 modal 아래 깔리는 등.
- 의미 불명 — 코드 리뷰 시 `z-40` 이 overlay 인지 drawer 인지 즉시 인지 0.

## 2. 스케일 정의 (의미 기반 8단계)

| 토큰 | 값 | 용도 | 사용처 (현재 / 계획) |
|---|:-:|---|---|
| `z-sticky` | 10 | sticky header / 페이지 상단 고정 헤더 | 향후 TopBar sticky 도입 시 |
| `z-overlay-fade` | 20 | 페이지 내 backdrop fade (예: 이미지 확대 dim) | 향후 candidate detail image modal 등 |
| `z-dropdown` | 30 | FilterBar dropdown / select / autocomplete panel | 향후 FilterBar 16 필드 dropdown |
| `z-overlay` | 40 | drawer/modal backdrop | 현 `protected-shell.tsx:136` mobile overlay |
| `z-drawer` | 50 | 모바일 사이드바 드로어 | 현 `protected-shell.tsx:149` mobile-nav-drawer |
| `z-modal` | 60 | Dialog (Radix) / inline alertdialog | 향후 `ui/dialog.tsx` Radix Dialog wrapping |
| `z-toast` | 70 | sonner Toaster | 현 `protected-shell.tsx:162` (sonner 기본 9999 → 70 토큰 정합 의제) |
| `z-tooltip` | 80 | Tooltip 컴포넌트 (R31 #8 신설) | 향후 candidate-card title→Tooltip 마이그 |

## 3. 사용 규칙

### 3.1 의무
- **Tailwind 표준 토큰 클래스만 사용** — `className="z-overlay"` ✅, `className="z-40"` ❌ (raw 분산 회피), `className="z-[40]"` ❌ (JIT 함정).
- **신규 z-index 레이어 추가 시 양쪽 동시 갱신** — `tailwind.config.ts` zIndex 토큰 + 본 문서 표.
- **Stacking context 인식** — `transform`, `opacity < 1`, `filter`, `position: fixed` 등이 새 스택 컨텍스트를 만든다는 점 인지. 부모가 새 스택 컨텍스트면 자식 z-index 는 부모 내부에서만 작동.

### 3.2 금지
- **arbitrary value** (`z-[9999]`, `z-[12345]` 등) — JIT CSS 미생성 위험 + 의미 불명.
- **raw 숫자 분산** — `className="z-40"` 같이 토큰 없는 raw 값을 신규 추가하는 것 금지. 기존 `z-40` / `z-50` 등 표준 Tailwind 값은 `z-overlay` / `z-drawer` 로 마이그 (R31 본 라운드 완료).
- **sonner Toaster 기본 9999 의존** — 라이브러리 기본값 그대로 두면 z-index 시스템 분리. `<Toaster style={{ zIndex: 70 }}>` 또는 라이브러리 prop 으로 토큰 정합 (별 plan 의제).

## 4. R31 마이그 영역 [검증됨]

| 위치 | 변경 |
|---|---|
| `tailwind.config.ts` extend.zIndex | 8 토큰 신설 |
| `src/components/layout/protected-shell.tsx:136` | `z-40` → `z-overlay` |
| `src/components/layout/protected-shell.tsx:149` | `z-50` → `z-drawer` |
| `src/components/layout/protected-shell.tsx` Skip Link | `focus:z-toast` (Skip Link 가 토스트 동등 시각 우위) |

## 5. R32+ 후속 의제

1. **sonner Toaster z-index 정합** — `<Toaster style={{ zIndex: 70 }}>` 또는 `--mongpet-toast-z-index` CSS 변수 영속.
2. **Tooltip 컴포넌트 신설** (R31 #8) — `z-tooltip` (80) 토큰 사용.
3. **Radix Dialog wrapping** — `ui/dialog.tsx` 가 Radix Dialog 영속이면 portal z-index 정합 검증.
4. **stacking context 매트릭스** — `transform`/`opacity`/`filter` 사용 컴포넌트 (`SaturationGauge` `AiSuccessGauge` 등) 가 새 스택 컨텍스트를 만드는지 audit + z-index 작동 여부 검증.

## 6. 참고

- ui-ux-pro-max UX Result #6 (`Stacking Context`, Medium) + Result #8 (`Z-Index Management`, High) 정합.
- Tailwind 공식: <https://tailwindcss.com/docs/z-index>
- MDN Stacking Context: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioning/Understanding_z-index/The_stacking_context>
