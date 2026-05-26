'use client';

/**
 * ProtectedShell — 보호 라우트 그룹의 인터랙티브 셸.
 *
 * 책임 분리:
 * - `(protected)/layout.tsx` 는 server 로 유지(메타데이터/RSC 친화).
 * - 본 컴포넌트가 client 측 상태(모바일 사이드바 토글)와 키보드/포커스 제어를 담당.
 *
 * 모바일 사이드바 (A11Y-15):
 * - 데스크톱(≥md): aside 가 항상 노출(기존 E2E 회귀 0).
 * - 모바일(<md): TopBar 햄버거 → off-canvas 드로어. 오버레이 클릭 / Esc / 네비 링크 클릭 시 닫힘.
 * - 열린 동안: body 스크롤 잠금 + Tab 포커스 트랩(내부 순환) + 초기 포커스 드로어 진입.
 * - 닫힐 때: 햄버거 버튼으로 포커스 복귀.
 *
 * 상태 위치 결정: layout 내 useState (Context 미사용).
 * - 범위가 TopBar/Sidebar 2 컴포넌트뿐. Context/Zustand 는 다른 모달이 추가될 때 의제.
 * - SSR/CSR 일치를 위해 초기값은 무조건 false (토큰 상태와 무관).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Toaster } from 'sonner';
import { AuthGuard } from '@/components/layout/auth-guard';
import { Sidebar } from '@/components/layout/sidebar';
import { TopBar } from '@/components/layout/top-bar';
import { useTheme } from '@/lib/theme-context';

export function ProtectedShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pathname = usePathname();
  // R32-D (강유나 + 김하은) — sonner Toaster 즉시 sync 위해 useTheme 구독.
  //   ThemeToggle 클릭 시 theme state 갱신 → 본 컴포넌트 re-render → Toaster theme prop 재전달.
  const { theme, mounted } = useTheme();

  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const closeNav = useCallback(() => setMobileNavOpen(false), []);
  const openNav = useCallback(() => setMobileNavOpen(true), []);

  // 경로 변경 시 드로어 자동 닫기 — 네비 링크 클릭으로 라우트가 바뀌면 닫힘.
  // (Link 자체에 onClick 을 다는 대신 pathname 변화를 신호로 사용 — 일관성 ↑)
  const lastPathRef = useRef(pathname);
  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname;
      setMobileNavOpen(false);
    }
  }, [pathname]);

  // body 스크롤 잠금 — 드로어 열려 있는 동안만.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileNavOpen]);

  // 키보드 — Esc 닫기 + Tab 포커스 트랩(드로어 내부 순환).
  useEffect(() => {
    if (!mobileNavOpen) return;
    const drawer = drawerRef.current;
    if (!drawer) return;

    const focusables = () =>
      Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

    // 진입 시 드로어 내부 첫 포커서블에 포커스 — SR 사용자가 dialog 컨텍스트 인지.
    const initial = focusables();
    initial[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeNav();
        return;
      }
      if (event.key !== 'Tab') return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (active === first || !drawer.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen, closeNav]);

  // 닫힐 때 햄버거로 포커스 복귀 — 키보드/SR 사용자 컨텍스트 보존.
  // (열려 있다가 false 로 전이된 직후만 호출 — 초기 마운트 시 자동 포커스 방지)
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (wasOpenRef.current && !mobileNavOpen) {
      hamburgerRef.current?.focus();
    }
    wasOpenRef.current = mobileNavOpen;
  }, [mobileNavOpen]);

  return (
    <AuthGuard>
      {/*
        R31 #1 Skip Link (윤지아 + 김하은, 2026-05-26):
          WCAG 2.4.1 Bypass Blocks AA — 키보드/SR 사용자가 사이드바 25+ 항목 우회.
          sr-only 영속, focus 시만 visible (focus:not-sr-only) + 상단 좌측 픽스드.
          href="#main-content" — 본 ProtectedShell `<main id="main-content">` 정합.
          z-toast (70) — 다른 컨트롤보다 시각 우위 + 토스트와 동등 레이어.
      */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      >
        본문으로 건너뛰기
      </a>
      <div className="flex min-h-screen">
        {/* 데스크톱 사이드바 — 기존 회귀 보호(md 이상에서만 노출) */}
        <aside className="hidden w-56 shrink-0 border-r bg-white md:block dark:border-slate-700 dark:bg-slate-900">
          <Sidebar />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            mobileNavOpen={mobileNavOpen}
            onOpenMobileNav={openNav}
            hamburgerRef={hamburgerRef}
          />
          {/*
            R31 #1 Skip Link target — id="main-content" 영속.
            tabIndex={-1} : 점프 후 focus 가 main 영역에 머무름 (SR 컨텍스트 안정성).
          */}
          <main id="main-content" tabIndex={-1} className="flex-1 px-6 py-6 focus:outline-none">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>

        {/* 모바일 드로어 — md 미만에서만 사용. 닫힌 동안엔 시각/포커스 모두 비활성. */}
        <div className="md:hidden">
          {/* 오버레이 — 클릭 시 닫힘. 시각 장식이라 SR 에 노출 안 함.
              R31 #6 z-overlay (40) — 토큰화 정합 (이전 raw z-40). */}
          <div
            aria-hidden="true"
            onClick={closeNav}
            className={`fixed inset-0 z-overlay bg-slate-900/50 transition-opacity ${
              mobileNavOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          />
          {/* 드로어 — role=dialog. 닫힘 시 SR/포커스 모두 차단(aria-hidden + pointer-events-none + translate-x-full).
              id 는 TopBar 햄버거의 aria-controls 매핑 대상.
              R31 #6 z-drawer (50) — 토큰화 정합 (이전 raw z-50).
              R31 #7 dark mode — bg-white / border 색상 dark variant 영속. */}
          <div
            ref={drawerRef}
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="주 메뉴"
            aria-hidden={mobileNavOpen ? undefined : true}
            className={`fixed inset-y-0 left-0 z-drawer w-64 transform border-r bg-white shadow-xl transition-transform dark:border-slate-700 dark:bg-slate-900 ${
              mobileNavOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
            }`}
          >
            <Sidebar />
          </div>
        </div>
      </div>
      {/*
        R29 Phase 2.4 (이서현 fe-lead, 2026-05-24) — sonner Toaster 글로벌 mount.
        ChannelVariantsEditor onSuccess 등 protected route 전체에서 toast 사용 가능.
        portal mount 라 position 만 명시 — top-right 운영자 UI 표준 정합.
        R31 #6/#7 (강유나 + 김하은, 2026-05-26) — z-toast(70) 토큰 정합.
        R32-D (강유나 + 김하은, 2026-05-26) — ThemeContext useTheme 즉시 sync.
          mount 전: theme='system' (prefers-color-scheme 따름, FOUM 회피).
          mount 후: theme='light'/'dark' 명시 → ThemeToggle 클릭 즉시 시각 갱신.
      */}
      <Toaster
        position="top-right"
        theme={mounted ? theme : 'system'}
        richColors
        closeButton
        toastOptions={{ style: { zIndex: 70 } }}
      />
    </AuthGuard>
  );
}
