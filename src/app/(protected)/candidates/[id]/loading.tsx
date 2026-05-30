/**
 * candidate 상세 페이지 전용 로딩 — 무거운 라우트 (13+ 컴포넌트 정적 import).
 *
 * CR-fix W5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   /candidates/[id] 는 17 컴포넌트 + react-markdown + Radix Dialog + sonner 정적 import 으로
 *   초기 페인트 비용이 가장 크다. route-level loading skeleton 으로 즉시 시각 피드백.
 */
import { Loader2 } from 'lucide-react';

export default function CandidateDetailLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      {/* 페이지 헤더 skeleton */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-64 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
        </div>
        <div className="h-9 w-24 animate-pulse rounded bg-slate-200" />
      </div>

      {/* 본문 skeleton */}
      <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
        <span>후보 상세 정보를 불러오는 중…</span>
      </div>
    </div>
  );
}
