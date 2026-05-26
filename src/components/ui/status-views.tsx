'use client';

/**
 * 로딩 / 에러 / 빈 상태 공통 뷰 — 모든 데이터 페이지에서 일관된 상태 처리.
 */
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { toErrorMessage } from '@/lib/error-message';

export function LoadingView({ label = '불러오는 중…' }: { label?: string }) {
  // CR-fix W3-4 (윤지아) — role="status" + aria-live="polite" + aria-busy.
  //   SR 사용자가 비동기 로딩 인지 가능 (WCAG 4.1.3 Status Messages AA).
  // R31 #7 (강유나) — dark variant.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600 dark:text-slate-300"
    >
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  // R31 #7 (강유나) — dark variant. red 컬러는 dark mode 에서 saturate 낮춤.
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 py-12 text-center dark:border-red-900/50 dark:bg-red-950/30"
    >
      <AlertCircle className="h-6 w-6 text-danger dark:text-red-400" aria-hidden />
      <p className="text-sm text-red-700 dark:text-red-300">{toErrorMessage(error)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50"
        >
          다시 시도
        </button>
      )}
    </div>
  );
}

export function EmptyView({ label = '데이터가 없습니다.', action }: { label?: string; action?: ReactNode }) {
  // CR-fix W3-4 정합 잔여 (윤지아) — role="status" 로 빈 상태 SR 안내.
  //   S3-2 정합 — text-slate-500 → -600 (대비 7.32:1 AAA).
  // R31 #7 (강유나) — dark variant.
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center text-slate-600 dark:border-slate-700 dark:text-slate-400"
    >
      <Inbox className="h-7 w-7" aria-hidden />
      <p className="text-sm">{label}</p>
      {action}
    </div>
  );
}
