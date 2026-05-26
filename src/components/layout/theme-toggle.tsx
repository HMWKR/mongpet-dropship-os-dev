'use client';

/**
 * ThemeToggle — 라이트/다크 모드 토글 버튼.
 *
 * R31 #7 (강유나 + 김하은, 2026-05-26):
 *   tailwind darkMode: 'class' 영속. `<html class="dark">` 토글 시 활성.
 *
 * R32-D (강유나 + 김하은, 2026-05-26): ThemeContext SSoT 마이그.
 *   자체 state/localStorage 영역 제거 → useTheme hook 으로 ThemeProvider 구독.
 *   sonner Toaster / 향후 다른 컴포넌트와 동일 context 공유 → 즉시 sync.
 *
 * 접근성:
 *  - role="switch" + aria-checked + aria-label (한국어 풀텍스트)
 *  - 키보드 Space/Enter 활성 (button 기본 동작)
 *  - 44×44 터치 타겟 (min-h-11 min-w-11) — R31 #5 정합
 *
 * SSR 안전:
 *  - mount 전에는 ThemeContext.mounted=false → 'light' 아이콘 (Moon) 렌더 (SSR 정합).
 *  - mount 후 ThemeContext.mounted=true 시 실 theme 반영.
 *  - layout.tsx 의 inline script 가 mount 전 dark class 적용 — FOUM 회피.
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme-context';

export function ThemeToggle() {
  const { theme, toggle, mounted } = useTheme();
  // mount 전에는 light 아이콘 (SSR 정합). mount 후 실제 상태 반영.
  const isDark = mounted && theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
      onClick={toggle}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {isDark ? (
        <Sun className="h-5 w-5" aria-hidden />
      ) : (
        <Moon className="h-5 w-5" aria-hidden />
      )}
    </button>
  );
}
