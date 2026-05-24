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
    <header className="flex items-center justify-between border-b bg-white px-4 py-3 md:px-6">
      <div className="flex items-center gap-2 md:gap-3">
        {/* 모바일 햄버거 — 데스크톱(≥md) 비노출. 햄버거가 드로어를 열며,
            닫기는 드로어 자체(오버레이/Esc/네비 클릭)가 담당. */}
        <button
          ref={(node) => {
            if (hamburgerRef) hamburgerRef.current = node;
          }}
          type="button"
          onClick={onOpenMobileNav}
          aria-controls="mobile-nav-drawer"
          aria-expanded={mobileNavOpen}
          className="-ml-1 inline-flex items-center justify-center rounded-md p-2 text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden />
          <span className="sr-only">{mobileNavOpen ? '주 메뉴 닫기' : '주 메뉴 열기'}</span>
        </button>
        <h1 className="text-base font-semibold text-slate-800">운영자 콘솔</h1>
      </div>
      <div className="flex items-center gap-4">
        {user && (
          <div className="text-right">
            <p className="text-sm font-medium text-slate-700">{user.name}</p>
            <p className="text-[11px] text-slate-500">
              {ROLE_LABEL[user.role]} · {user.email}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          로그아웃
        </button>
      </div>
    </header>
  );
}
