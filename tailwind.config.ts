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
  theme: {
    extend: {
      colors: {
        primary: '#4F46E5',
        success: '#16A34A',
        warning: '#D97706',
        danger: '#DC2626',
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
