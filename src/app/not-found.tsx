/**
 * 전역 404 페이지 — Next.js 14 App Router 표준 자산.
 *
 * CR-fix W5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   기존: 별도 404 페이지 미존재 — Next.js 기본 404 사용.
 *   변경: 운영자 콘솔 친화 404 + 사이트맵 안내.
 */
import Link from 'next/link';
import { Home, Search } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md text-center space-y-6">
        <p className="text-7xl font-bold text-slate-300">404</p>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-800">페이지를 찾을 수 없습니다</h1>
          <p className="text-sm text-slate-600">
            요청하신 페이지는 이동되었거나 더 이상 존재하지 않습니다.
            <br />
            메인으로 이동하거나 사이드바에서 다른 페이지로 이동하세요.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <Home className="h-4 w-4" aria-hidden />
            메인으로
          </Link>
          <Link
            href="/candidates"
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
          >
            <Search className="h-4 w-4" aria-hidden />
            후보 목록
          </Link>
        </div>
      </div>
    </div>
  );
}
