'use client';

/**
 * 페이지네이션 — 이전/다음 + 현재/전체 표시. totalPages 0이면 미표시.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, totalPages, onPageChange }: Props) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-4 text-sm">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="flex items-center gap-1 rounded-md border px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        이전
      </button>
      <span className="text-slate-500">
        {page} / {totalPages}
      </span>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="flex items-center gap-1 rounded-md border px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
      >
        다음
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
