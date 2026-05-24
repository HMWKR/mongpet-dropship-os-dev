/**
 * 보호 라우트 그룹 레이아웃 — server. 인터랙티브 셸은 client `ProtectedShell` 로 분리.
 *
 * 이 그룹 하위 모든 페이지는 인증 필요. /login 은 그룹 밖에 있어 가드 미적용.
 * 모바일 사이드바 토글 등 client 상태는 ProtectedShell 에서 관리(A11Y-15).
 */
import type { ReactNode } from 'react';
import { ProtectedShell } from '@/components/layout/protected-shell';

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return <ProtectedShell>{children}</ProtectedShell>;
}
