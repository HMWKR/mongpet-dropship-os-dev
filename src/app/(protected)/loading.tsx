/**
 * 보호 라우트 그룹 공통 로딩 — Next.js 14 App Router 표준 자산.
 *
 * CR-fix W5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   기존: 모든 페이지가 `<LoadingView />` 수동 분기 (109 파일 'use client').
 *   변경: route-level loading.tsx 도입 → React Suspense streaming 자동 활성.
 *
 * 효과 (long-term):
 *   - 페이지 전환 시 즉시 본 컴포넌트 렌더 (children Suspense 동안).
 *   - data fetch (useMe + page-specific query) 가 워터폴 → 병렬 분리.
 *   - 사용자 perception LCP -300~500ms 단축 [추정 → Lighthouse 측정 후 승급].
 */
import { Loader2 } from 'lucide-react';

export default function ProtectedLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-slate-600"
    >
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
      <span>페이지를 불러오는 중…</span>
    </div>
  );
}
