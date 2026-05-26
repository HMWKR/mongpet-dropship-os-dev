'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState, type ReactNode } from 'react';
import { ThemeProvider } from '@/lib/theme-context';

/**
 * QueryClient + Devtools + Theme provider.
 *
 * CR-fix W5-7 (frontend-review 2026-05-26, 이서현):
 *   30+ hooks 가 React Query 사용 — devtools 부재로 디버깅 비용 ↑.
 *   `@tanstack/react-query-devtools` 는 dev 의존성 → production 번들 영향 0
 *   (Next.js 가 `process.env.NODE_ENV === 'production'` 분기로 자동 tree-shake).
 *   조건부 마운트로 명시적 dev-only.
 *
 * R32-D (강유나 + 김하은, 2026-05-26): ThemeProvider 영속.
 *   `<html class="dark">` 토글 + localStorage 'mongpet-theme' + useTheme hook SSoT.
 *   sonner Toaster + ThemeToggle 모두 동일 context 구독 → 즉시 sync.
 *   ThemeProvider 가 가장 바깥 — QueryClientProvider 안에 있어도 무관, 단 React Query Devtools 의
 *   dark mode 도 ThemeProvider 영향 받으려면 안에 영속.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000 },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        {children}
        {process.env.NODE_ENV !== 'production' && (
          <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-right" />
        )}
      </ThemeProvider>
    </QueryClientProvider>
  );
}
