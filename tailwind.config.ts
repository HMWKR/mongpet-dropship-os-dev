import type { Config } from 'tailwindcss';

/**
 * MongPet CIG OS Tailwind 설정.
 *
 * R26-1 (이서현, 2026-05-24): 윤지아 R25-4 audit AGENDA-5 결정 — a11y-safe 차트 색상 토큰 추가.
 *
 * 배경:
 *   - 기존 `success #16A34A` (emerald-600 동등) 은 white 대비 3.30:1 → 일반 텍스트 4.5:1 미달.
 *   - 기존 `warning #D97706` (amber-600 동등) 은 white 대비 3.19:1 → 일반 텍스트 4.5:1 미달.
 *   - 14 chart 컴포넌트의 `bg-amber-500` / `bg-emerald-500` / `stroke-amber-500` 등은
 *     bg-slate-100 트랙 위에서 1.65~2.21:1 → WCAG 1.4.11 graphic 3:1 미달.
 *
 * 신규 토큰 (`a11y-{tier}-bar`) — 게이지/막대/stroke 전용. 텍스트 4.5:1 + 그래픽 3:1 양쪽 보장.
 *   - bg-slate-100 (#f1f5f9) 트랙 위 3:1+ 확보. white 위에서도 4.5:1+ 확보.
 *
 *   | 토큰                  | hex     | 출처            | on white | on slate-100 |
 *   |---|---|---|:--:|:--:|
 *   | a11y-success-bar     | #047857 | emerald-700     | 5.95:1   | 5.50:1       |
 *   | a11y-warning-bar     | #B45309 | amber-700       | 4.95:1   | 4.57:1       |
 *   | a11y-danger-bar      | #B91C1C | red-700         | 6.40:1   | 5.91:1       |
 *   | a11y-info-bar        | #1D4ED8 | blue-700        | 7.49:1   | 6.92:1       |
 *   | a11y-neutral-bar     | #475569 | slate-600       | 7.32:1   | 6.77:1       |
 *
 * 사용처: bg-a11y-*-bar (게이지 fill), stroke-a11y-*-bar (SVG stroke).
 * 기존 success/warning/danger 토큰은 보존 — 배지 등 다른 사용처 회귀 0.
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  /*
   * R31 #7 dark mode (강유나 + 김하은, 2026-05-26):
   *   class 전략 — `<html class="dark">` 토글 시 활성. system prefers-color-scheme 초기값은 ThemeToggle 측 영속.
   *   media 전략 안 채택 이유 — 사용자 명시 토글 (TopBar) 요구 + system 무관 사용자 선택 우선 가능.
   */
  darkMode: 'class',
  theme: {
    extend: {
      /*
       * R31 #3 fontFamily Pretendard (강유나 + 김하은, 2026-05-26):
       *   Pretendard variable subset (~95kb woff2) → -apple-system → BlinkMacSystemFont → Apple SD Gothic Neo → Pretendard JP → Noto Sans KR → sans-serif.
       *   본 토큰은 Tailwind 기본 fontFamily.sans 를 덮어쓰며, 모든 utility (font-sans 등) 자동 적용.
       *   기존 컴포넌트 코드 변경 0 — globals.css 의 Pretendard CDN 로드 + 본 토큰만으로 전 페이지 영속.
       */
      fontFamily: {
        sans: [
          'Pretendard Variable',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          'Roboto',
          'Helvetica Neue',
          'Segoe UI',
          'Apple SD Gothic Neo',
          'Noto Sans KR',
          'Malgun Gothic',
          'sans-serif',
        ],
      },
      /*
       * R31 #6 z-index 스케일 토큰 (강유나 + 김하은, 2026-05-26):
       *   기존 raw z-40 / z-50 분산 + sonner 라이브러리 기본값 / 향후 modal·tooltip 도입 시 충돌 위험.
       *   docs/style/z-index-scale.md 와 1:1 정합. 의미 기반 토큰 사용 (z-sticky / z-drawer / z-modal 등).
       *   raw 값은 보존 (회귀 0) — Tailwind 기본 z-0/10/20/30/40/50 와 공존.
       */
      zIndex: {
        sticky: '10', // sticky header / 페이지 상단 고정
        'overlay-fade': '20', // 페이지 내 backdrop fade
        dropdown: '30', // FilterBar dropdown / select
        overlay: '40', // drawer/modal backdrop (현 protected-shell 모바일 overlay)
        drawer: '50', // 모바일 사이드바 드로어 (현 protected-shell mobile-nav-drawer)
        modal: '60', // Dialog (Radix) / inline alertdialog
        toast: '70', // sonner Toaster (라이브러리 기본 9999 → 70 토큰 정합)
        tooltip: '80', // R31 Tooltip 컴포넌트 신설
      },
      colors: {
        // CR-fix MEGA-2 (frontend-review 2026-05-26, 강유나 UI 디자이너):
        //   기존 primary `#4F46E5` (indigo-600) 단일 토큰 → ladder 확장 (50/100/500/600/700/800).
        //   사이드바 active `bg-primary-50` (indigo-50), 본문 CTA `bg-primary` (= DEFAULT 600), hover `hover:bg-primary-700` 통합.
        //   기존 `bg-primary` 표현은 DEFAULT 로 해석되어 100% 호환.
        //   `bg-blue-600` 51 파일 raw 우회 → `bg-primary` 일괄 치환 별 PR 의제 (lint deny-list 동반).
        primary: {
          DEFAULT: '#4F46E5', // indigo-600 (기존 호환)
          50: '#EEF2FF', // indigo-50 — 사이드바 active 배경
          100: '#E0E7FF',
          500: '#6366F1',
          600: '#4F46E5', // = DEFAULT
          700: '#4338CA', // hover:bg-primary-700
          800: '#3730A3',
        },
        // CR-fix S2-1 (강유나) — success/warning/danger ladder 확장.
        //   현재 단일값은 0건 사용 (dead tokens). ladder 도입 + status-badge / alert / destructive 일괄 치환 별 PR 의제.
        //   기존 `bg-success` 표현은 DEFAULT 로 해석 — 100% 호환.
        success: {
          DEFAULT: '#16A34A',
          50: '#F0FDF4',
          100: '#DCFCE7',
          600: '#16A34A',
          700: '#15803D',
        },
        warning: {
          DEFAULT: '#D97706',
          50: '#FFFBEB',
          100: '#FEF3C7',
          600: '#D97706',
          700: '#B45309',
        },
        danger: {
          DEFAULT: '#DC2626',
          50: '#FEF2F2',
          100: '#FEE2E2',
          600: '#DC2626',
          700: '#B91C1C',
        },
        // R26-1 a11y-safe 차트/게이지 토큰 — graphic 3:1 + 텍스트 4.5:1 양립
        'a11y-success-bar': '#047857', // emerald-700
        'a11y-warning-bar': '#B45309', // amber-700
        'a11y-danger-bar': '#B91C1C', // red-700
        'a11y-info-bar': '#1D4ED8', // blue-700
        'a11y-neutral-bar': '#475569', // slate-600 — graphic 3:1 + 텍스트 4.5:1 모두 통과
      },
    },
  },
  plugins: [],
};

export default config;
