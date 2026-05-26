'use client';

/**
 * 상단 바 — 현재 사용자 이름/role 표시 + 로그아웃 + (모바일) 햄버거 토글.
 *
 * 모바일 햄버거 (A11Y-15):
 * - `md:hidden` 으로 데스크톱 비노출(기존 데스크톱 E2E 회귀 0).
 * - aria-controls/aria-expanded 로 사이드바 드로어 상태 노출.
 * - 텍스트 라벨은 `sr-only` 로 시각 화면엔 숨기되 SR 에는 발화.
 *
 * 토글 상태는 부모(ProtectedShell)에서 관리하고 props 로 전달(단일 SoT).
 */
import type { MutableRefObject } from 'react';
import { LogOut, Menu } from 'lucide-react';
import { useLogout, useMe } from '@/hooks/use-auth';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import type { UserRole } from '@/types';

const ROLE_LABEL: Record<UserRole, string> = {
  OWNER: '소유자',
  ADMIN: '관리자',
  OPERATOR: '운영자',
  VIEWER: '뷰어',
};

interface TopBarProps {
  mobileNavOpen: boolean;
  onOpenMobileNav: () => void;
  hamburgerRef?: MutableRefObject<HTMLButtonElement | null>;
}

export function TopBar({ mobileNavOpen, onOpenMobileNav, hamburgerRef }: TopBarProps) {
  const { data: user } = useMe();
  const logout = useLogout();

  return (
    <header className="flex items-center justify-between border-b bg-white px-4 py-3 md:px-6 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-center gap-2 md:gap-3">
        {/* 모바일 햄버거 — 데스크톱(≥md) 비노출. 햄버거가 드로어를 열며,
            닫기는 드로어 자체(오버레이/Esc/네비 클릭)가 담당.
            R31 #5 (윤지아 + 김하은, 2026-05-26): min-h-11 min-w-11 영속 — WCAG 2.5.5 AAA + Apple HIG 44pt.
              기존 `p-2` (~36px) 대비 ~44px 클릭 영역. 시각 Menu 아이콘 h-5 w-5 (20px) 유지. */}
        <button
          ref={(node) => {
            if (hamburgerRef) hamburgerRef.current = node;
          }}
          type="button"
          onClick={onOpenMobileNav}
          aria-controls="mobile-nav-drawer"
          aria-expanded={mobileNavOpen}
          className="-ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:hidden dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" aria-hidden />
          <span className="sr-only">{mobileNavOpen ? '주 메뉴 닫기' : '주 메뉴 열기'}</span>
        </button>
        {/* Z-16 fix (2026-05-26) — D-Z-CIG-009 h1 충돌 해소.
            이전: top-bar 가 `<h1>운영자 콘솔</h1>` + PageHeader 도 `<h1>` → 페이지 내 h1 2개 충돌 (WCAG 위반).
            fix : top-bar 는 site-wide banner 라벨 → `<p>` (시각 동일, h1 자격 X).
            PageHeader 가 페이지마다 유일한 h1 영역. */}
        <p className="text-base font-semibold text-slate-800 dark:text-slate-100">운영자 콘솔</p>
      </div>
      <div className="flex items-center gap-2 md:gap-4">
        {user && (
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{user.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {ROLE_LABEL[user.role]} · {user.email}
            </p>
          </div>
        )}
        {/* R31 #7 ThemeToggle (강유나 + 김하은, 2026-05-26) — 다크/라이트 모드 토글. */}
        <ThemeToggle />
        {/* R31 #5 — 로그아웃 버튼도 min-h-11 영속 (모바일 touch 안정성).
            R36 R35-LIVE-001 (윤지아 + 강유나 + 김하은, 2026-05-26): min-w-11 추가.
              라이브 검증 발견: 모바일 (sm 미만) 에서 텍스트 sr-only 분기 시 width=41px (44-3 미달, WCAG 2.5.5 AAA).
              min-w-11 (44px) 강제 — sm 이상 텍스트 노출 시도 영향 0 (px-3+text 결합 폭이 44px 초과).
              justify-center 추가 — sm 미만 아이콘만 노출 시 가운데 정렬 안정. */}
        <button
          type="button"
          onClick={logout}
          className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">로그아웃</span>
          <span className="sr-only sm:hidden">로그아웃</span>
        </button>
      </div>
    </header>
  );
}
