'use client';

/**
 * 로딩 / 에러 / 빈 상태 공통 뷰 — 모든 데이터 페이지에서 일관된 상태 처리.
 */
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { toErrorMessage } from '@/lib/error-message';

export function LoadingView({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 py-12 text-center"
    >
      <AlertCircle className="h-6 w-6 text-danger" aria-hidden />
      <p className="text-sm text-red-700">{toErrorMessage(error)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-100"
        >
          다시 시도
        </button>
      )}
    </div>
  );
}

export function EmptyView({ label = '데이터가 없습니다.', action }: { label?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center text-slate-500">
      <Inbox className="h-7 w-7" aria-hidden />
      <p className="text-sm">{label}</p>
      {action}
    </div>
  );
}
