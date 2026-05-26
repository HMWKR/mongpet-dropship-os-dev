import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'MongPet CIG OS',
  description: 'MongPet Commerce Intelligence & Growth OS — 소싱·콘텐츠 운영자 콘솔',
};

/**
 * R31 #7 FOUM (Flash Of Unstyled Mode) 방지 inline script (강유나 + 김하은, 2026-05-26):
 *   hydration 전에 localStorage 'mongpet-theme' 또는 system prefers-color-scheme 을 즉시 읽어
 *   `<html>` 에 'dark' class 를 미리 적용. 다크모드 사용자가 페이지 진입 시 light → dark 깜빡임 0.
 *
 *   inline script 안전성:
 *    - try/catch 영속 — localStorage 차단 (시크릿 모드 / disabled cookies) silent fallback.
 *    - dangerouslySetInnerHTML 사용 (Next.js hydration mismatch 회피).
 *    - CSP nonce 도입 시 strict-dynamic 정책에 inline-script 영역 등재 의제 (별 plan).
 */
const themeInitScript = `
(function() {
  try {
    var stored = window.localStorage.getItem('mongpet-theme');
    var theme = stored === 'dark' || stored === 'light'
      ? stored
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
