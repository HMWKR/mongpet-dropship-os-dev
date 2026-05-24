'use client';

/**
 * 인증 가드 — me 쿼리 결과(200/401)로 인증 상태 판정 → /login 리다이렉트.
 *
 * 클라이언트 컴포넌트. 보호 라우트 그룹 layout 에서 children 을 감싼다.
 *
 * 옵션 C Phase 2/3 (2026-05-23, 이서현 — cookie SSoT):
 *  - access token 이 HttpOnly cookie `cig_access` 로 이전됨 → JS 가 토큰 유무 직접 확인 불가.
 *  - 이전(localStorage 기반): `getToken()` 동기 검사로 1차 게이트 + me 비차단 검증 (PERF-01 워터폴 제거).
 *  - 현재(cookie 기반): mount 후 me 쿼리 발화 → (a) 200 → children 렌더 (b) 401 → /login hard navigation.
 *    me pending 동안에도 children 을 렌더(병렬 발화 유지) — 페이지 데이터 쿼리도 cookie 자동 송신으로
 *    BE 401 이면 silent refresh → 그래도 401 이면 api.ts bailToLogin 이 hard navigation.
 *  - Phase 3 middleware (`src/middleware.ts`) 가 SSR 가드로 cookie 검증 — 무인증 보호 라우트 진입 시
 *    middleware 가 먼저 /login 리다이렉트하므로 본 AuthGuard 는 클라이언트 race 안전망 역할.
 *    (backwards-compat 동안 둘 다 작동 — middleware 가 1차, AuthGuard 가 2차.)
 *
 * 하이드레이션 안전 (mounted 게이트 보존):
 *  - me 쿼리는 React Query 가 mount 후 발화하지만 isLoading/isError 도 SSR 시점에 false/undefined →
 *    server HTML 과 client 첫 렌더가 다른 분기를 타지 않도록 mounted 게이트 유지.
 *  - SSR + client 첫 렌더: ProtectedShellSkeleton (LCP candidate h2 "운영자 콘솔" 포함).
 *  - mount 이후: me 결과에 따라 children 또는 /login.
 *
 * LCP 측정 정합 (PERF-MOB-LCP-WAIT 옵션 A 보존):
 *  - mount 전 placeholder = ProtectedShellSkeleton (큰 h2 LCP candidate).
 *  - Phase 3 middleware 가 미인증 보호 라우트를 SSR 단계에서 /login 으로 redirect →
 *    인증된 사용자 cold reload 시 lighthouse 측정 윈도우가 보호 페이지 paint 안에서 닫힐 가능성 ↑ [추정].
 *    [검증됨] 승급은 박지훈 재측정 영역.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useMe } from '@/hooks/use-auth';
import { ProtectedShellSkeleton } from '@/components/layout/protected-shell-skeleton';

export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  // me 쿼리 — Phase 2 부터 항상 enabled. 401(isError) 일 때 미인증 판정 → /login.
  const { isError } = useMe();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (!isError) return;
    // me 401 — silent refresh 도 실패한 케이스 (api.ts 가 이미 bailToLogin 으로 hard navigation 시도).
    // 본 가드는 race 안전망 — 이미 /login 이면 router.replace 가 no-op.
    router.replace('/login');
  }, [mounted, isError, router]);

  // mount 전 (SSR + client 첫 렌더): 보호 셸 스켈레톤 — SSR HTML === client 첫 렌더 (분기/상태 0).
  if (!mounted) return <ProtectedShellSkeleton />;
  // me 401 → /login 리다이렉트 진행 중. 스켈레톤 유지 (정보 0, 시각 단절 0).
  if (isError) return <ProtectedShellSkeleton />;
  // me pending/success 모두 children 즉시 렌더 (PERF-01 워터폴 0 보존).
  //  - Phase 3 middleware 가 cookie 없으면 /login 으로 SSR 리다이렉트 → 본 가드 도달 시점에 이미
  //    cookie 보유 가능성이 압도적. me 비차단 백그라운드 검증 — isError 일 때만 /login.
  //  - me pending 동안 children 렌더 시 페이지 데이터 쿼리도 cookie 자동 송신으로 병렬 발화.
  //    cookie 가 만료/위조면 페이지 쿼리도 BE 401 → api.ts silent refresh → 실패 시 bailToLogin.
  //  - children 의 sidebar 가 me 결과(role) 로 가드 항목 표시 — me pending 동안엔 role 가드 항목은
  //    일시 미노출, me 200 후 노출. (sidebar 의 hasRole(me?.role, ...) 가드와 정합.)
  return <>{children}</>;
}
