'use client';

/**
 * ProtectedShellSkeleton — 보호 라우트 그룹의 SSR/CSR 첫 렌더 스켈레톤.
 *
 * 목적 (PERF-MOB-LCP-WAIT 옵션 A, 2026-05-23 이서현):
 *  - 기존 AuthGuard 의 mount 전 placeholder 는 LoadingView 의 작은 텍스트("세션 확인 중…")였다.
 *    이 placeholder 가 lighthouse 측정에서 LCP candidate 가 되지 못해, mount 직후 router.replace
 *    가 발생한 /login 페이지의 `<h1 class="text-xl font-bold text-primary">MongPet CIG OS`
 *    가 모든 보호 페이지의 mobile LCP element 로 측정되었다 (박지훈 두 라운드 검증 — 10/10 일관).
 *  - 본 스켈레톤은 mount 전(SSR + client 첫 렌더)에 (a) 큰 h2 텍스트("운영자 콘솔") 를 main 영역에
 *    노출해 lighthouse 가 그것을 LCP candidate 로 잡도록 + (b) 데이터 0 의 빈 placeholder 구조만
 *    렌더해 정보 노출 0 + (c) SSR HTML 과 client 첫 렌더가 100% 동일하도록 모든 동적 분기 제거
 *    (mounted, token, role, pathname 등 클라이언트 상태 0).
 *
 * 하이드레이션 일치 보장 (PERF-MOB-LCP-WAIT § 회귀 가드):
 *  - 본 컴포넌트는 입력 prop 0 + 클라이언트 상태 0 + 분기 0.
 *  - SSR 렌더 결과 === client 첫 렌더 결과 (React hydration mismatch 차단).
 *  - mount 이후 AuthGuard 가 토큰/me 분기로 re-render — 그 시점부터 SSR-CSR 일치 의무 해제.
 *
 * 무인증자 race 가드:
 *  - 스켈레톤은 빈 박스 + 정적 라벨만 — 실제 운영 데이터/사용자 식별 정보 0.
 *  - 무인증자가 보호 URL 직접 접근 시 노출되는 정보는 "운영자 콘솔" 라벨뿐 (login 페이지에 노출된 정보와 동일).
 *
 * LCP candidate 설계 결정:
 *  - main 영역 상단 큰 h2 ("운영자 콘솔", `text-3xl font-bold`) — 페이지 PageHeader 의 title (text-xl) 보다
 *    크게 잡아 lighthouse 가 cold reload 후 paint sequence 에서 우선 측정하도록.
 *  - mount 후 children 으로 swap 되면 페이지의 PageHeader h2 가 다시 LCP candidate 가 되지만,
 *    이미 보호 페이지 컨텍스트 내의 큰 텍스트이므로 측정 정합성 달성 (login chunk h1 회피).
 *  - 박지훈 재측정으로 [검증됨] 승급 대기 — 본 코드 변경이 lighthouse cold reload 시점의 LCP candidate
 *    선정에 영향을 줄 것이라는 점은 [추정], 실제 측정 결과는 박지훈 lighthouse 재측정 후 확정.
 */
import { Loader2 } from 'lucide-react';

export function ProtectedShellSkeleton() {
  return (
    <div className="flex min-h-screen">
      {/* 데스크톱 사이드바 스켈레톤 — 정적 라벨 + 항목 placeholder. mount 후 실제 Sidebar 로 교체. */}
      <aside className="hidden w-56 shrink-0 border-r bg-white dark:bg-slate-900 md:block">
        <nav aria-label="주 메뉴" className="flex h-full flex-col gap-1 p-3">
          <div className="px-2 py-3">
            <p className="text-sm font-bold text-primary">MongPet CIG OS</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">운영자 콘솔</p>
          </div>
          {/* 항목 자리 placeholder — 데이터 0, 시각 구조만 유지 */}
          <div aria-hidden="true" className="flex flex-col gap-2 px-3 py-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-7 rounded-md bg-slate-100 dark:bg-slate-700" />
            ))}
          </div>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* 상단 바 스켈레톤 — 정적 라벨만, 사용자 정보 0. */}
        <header className="flex items-center justify-between border-b bg-white dark:bg-slate-900 px-4 py-3 md:px-6">
          <h1 className="text-base font-semibold text-slate-800 dark:text-slate-100">운영자 콘솔</h1>
          <div aria-hidden="true" className="h-8 w-24 rounded-md bg-slate-100 dark:bg-slate-700" />
        </header>

        {/* main 영역 — LCP candidate. 페이지 PageHeader(text-xl) 보다 큰 text-3xl 로 잡아 lighthouse
            cold reload 후 paint 시퀀스에서 우선 측정되도록.
            role="status" + aria-live="polite" 로 SR 사용자가 로딩 컨텍스트 인지 + 시각적으로는
            보호 페이지 헤딩과 동일 위계의 h2 노출 (정보 0, 라벨만). */}
        <main className="flex-1 px-6 py-6">
          <div className="mx-auto max-w-6xl space-y-6">
            <div role="status" aria-live="polite" className="space-y-2">
              <h2 className="text-3xl font-bold text-slate-800 dark:text-slate-100">운영자 콘솔</h2>
              <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                <span>세션 확인 중…</span>
              </p>
            </div>
            {/* 본문 placeholder 카드들 — 시각 구조만, 데이터 0. */}
            <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-28 rounded-lg border bg-white dark:bg-slate-900" />
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
