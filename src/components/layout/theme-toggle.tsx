'use client';

/**
 * ThemeToggle — 라이트/다크 모드 토글 버튼.
 *
 * R31 #7 (강유나 + 김하은, 2026-05-26):
 *   tailwind darkMode: 'class' 영속. `<html class="dark">` 토글 시 활성.
 *   localStorage 영속 + prefers-color-scheme initial value.
 *
 * 책임:
 *  - mount 시점에 localStorage 'mongpet-theme' 읽기 → 'light' | 'dark' | null
 *  - null 이면 `window.matchMedia('(prefers-color-scheme: dark)').matches` 로 system 결정
 *  - 결과를 `<html>` element 의 class 에 적용 ('dark' 추가/제거)
 *  - 토글 클릭 시 localStorage 갱신 + class 갱신 + state 갱신
 *
 * 접근성:
 *  - role="switch" + aria-checked + aria-label (한국어 풀텍스트)
 *  - 키보드 Space/Enter 활성 (button 기본 동작)
 *  - 44×44 터치 타겟 (min-h-11 min-w-11) — R31 #5 정합
 *
 * SSR 안전:
 *  - mount 전에는 'light' 가정 (서버 렌더 안정). mount 후 localStorage/system 동기화.
 *  - flash of unstyled mode (FOUM) 회피를 위해 향후 layout.tsx 에 inline script 도입 의제.
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const THEME_STORAGE_KEY = 'mongpet-theme';
type Theme = 'light' | 'dark';

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    // 미저장 — system 선호 따름
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');
  const [mounted, setMounted] = useState(false);

  // mount 시점에 localStorage / system 동기화
  useEffect(() => {
    const initial = readInitialTheme();
    setTheme(initial);
    applyTheme(initial);
    setMounted(true);
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // QuotaExceededError / 시크릿 모드 — silent fallback (메모리 상태로 유지)
    }
  };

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
