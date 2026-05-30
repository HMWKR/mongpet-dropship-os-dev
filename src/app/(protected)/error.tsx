'use client';

/**
 * 보호 라우트 그룹 공통 에러 boundary — Next.js 14 App Router 표준 자산.
 *
 * CR-fix W5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   기존: 모든 페이지가 `<ErrorView />` 수동 분기.
 *   변경: route-level error.tsx 도입 → React Error Boundary 자동 활성.
 *
 * 효과 (long-term):
 *   - children 컴포넌트의 렌더링 throw 가 페이지 전체 crash 회피.
 *   - reset() 호출로 동일 라우트 재시도 가능 (운영자 워크플로우 보호).
 *   - Sentry/error tracking 통합 별 PR 의제 (logErrorToService).
 *
 * Iron Law:
 *   - 페이지별 error.tsx 추가는 향후 라운드 의제 (candidates/[id]/error.tsx 등 — 무거운 라우트 우선).
 *   - 본 라우트 그룹 fallback 으로 충분 — 임의 판단 0.
 */
import { useEffect } from 'react';
import { AlertCircle, RotateCw } from 'lucide-react';
import { toErrorMessage } from '@/lib/error-message';

export default function ProtectedError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // 운영 환경 에러 로깅 (Sentry 등) 별 PR — 본 라운드는 console 만.
    console.error('[ProtectedError]', error);
  }, [error]);

  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-4 rounded-lg border border-red-200 bg-red-50 py-12 px-6 text-center"
    >
      <AlertCircle className="h-8 w-8 text-danger" aria-hidden />
      <div>
        <h2 className="text-base font-semibold text-red-700">페이지 로딩 중 오류가 발생했습니다</h2>
        <p className="mt-2 text-sm text-red-700">{toErrorMessage(error)}</p>
        {error.digest && (
          <p className="mt-1 text-xs text-red-600">에러 코드: {error.digest}</p>
        )}
      </div>
      <button
        type="button"
        onClick={reset}
        className="inline-flex items-center gap-2 rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
      >
        <RotateCw className="h-4 w-4" aria-hidden />
        다시 시도
      </button>
    </div>
  );
}
