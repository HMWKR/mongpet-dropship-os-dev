import type { ReactNode } from 'react';

/**
 * 페이지 헤더 — 제목 + 설명 + 우측 액션 영역.
 *
 * CR-fix W3-2 (frontend-review 2026-05-26, 윤지아):
 *   기존 `<h2>` → `<h1>` 격상. App Router 페이지마다 최상위 헤딩 1개 (WCAG 1.3.1 / 2.4.6 정합).
 *   protected-shell 의 사이드바·헤더는 `<h2>` 이하 사용 가정 — SR navigation H 키로 페이지 주제 즉시 인지.
 * CR-fix S3-3 (윤지아) — description 색상 -500 → -600 (대비 4.83 → 7.32:1, AAA).
 */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
