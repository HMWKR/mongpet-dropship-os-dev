'use client';

/**
 * ThemeContext — 라이트/다크 모드 SSoT context.
 *
 * R32-D (강유나 + 김하은, 2026-05-26):
 *   R31 #7 ThemeToggle 영속 + sonner Toaster theme prop 즉시 sync.
 *   localStorage('mongpet-theme') + prefers-color-scheme initial + class 토글 + 외부 sonner sync.
 *
 * 책임:
 *  - mount 시점에 localStorage 'mongpet-theme' 읽기 → 'light' | 'dark' | null
 *  - null 이면 `window.matchMedia('(prefers-color-scheme: dark)')` 로 system 결정
 *  - 결과를 `<html>` element 의 class 에 적용 + state 갱신
 *  - setTheme 호출 시 localStorage 갱신 + class 갱신 + state 갱신
 *  - useTheme hook 으로 ThemeToggle / sonner Toaster / 다른 컴포넌트가 theme 구독
 *
 * SSR 안전:
 *  - mount 전에는 'light' 가정 (서버 렌더 안정).
 *  - layout.tsx 의 inline script 가 mount 전에 dark class 적용 — FOUM 회피.
 *  - mount 시점에 inline script 결과와 state 동기화.
 *
 * sonner Toaster sync:
 *  - useTheme().theme 를 protected-shell 의 <Toaster theme={theme}> 에 직접 전달.
 *  - 'light'/'dark' 명시 → sonner 가 ThemeToggle 클릭 즉시 시각 갱신.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const THEME_STORAGE_KEY = 'mongpet-theme';
export type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
  /** mount 완료 여부 — SSR/CSR 분기 안전. */
  mounted: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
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

export function ThemeProvider({ children }: { children: ReactNode }) {
  // mount 전: 'light' 가정 (SSR/inline script와 일관). mount 시 readInitialTheme 동기화.
  const [theme, setThemeState] = useState<Theme>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readInitialTheme();
    setThemeState(initial);
    applyTheme(initial);
    setMounted(true);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // QuotaExceededError / 시크릿 모드 — silent fallback
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggle, mounted }}>
      {children}
    </ThemeContext.Provider>
  );
}

/**
 * useTheme — ThemeContext 구독 hook.
 *
 * ThemeProvider 외부에서 호출 시 fallback ('light' / no-op) 영속 — 단위 테스트 안전.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // dev only — Provider 외부 호출 fallback (Storybook / 단위 테스트 환경 안전)
    return {
      theme: 'light',
      setTheme: () => {},
      toggle: () => {},
      mounted: false,
    };
  }
  return ctx;
}
