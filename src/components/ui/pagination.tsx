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
    // CR-fix W3-3 (윤지아) — <nav aria-label> landmark + 현재 페이지 aria-current.
    //   SR landmark navigation (D 키) 으로 페이지네이션 발견 가능. ARIA Authoring Practices Pagination pattern 정합.
    // R31 #7 (강유나, 2026-05-26) — dark variant.
    <nav
      aria-label="페이지 탐색"
      className="flex items-center justify-center gap-3 pt-4 text-sm"
    >
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        aria-label="이전 페이지"
        className="flex min-h-11 items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        이전
      </button>
      <span className="text-slate-600 dark:text-slate-300">
        <span className="sr-only">현재 </span>
        <span aria-current="page">{page}</span> / {totalPages}
        <span className="sr-only"> 페이지</span>
      </span>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        aria-label="다음 페이지"
        className="flex min-h-11 items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        다음
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </nav>
  );
}
