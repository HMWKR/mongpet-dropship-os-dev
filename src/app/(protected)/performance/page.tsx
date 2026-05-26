'use client';

/**
 * Performance Loop — petshop 성과 sync(기간 입력) + overview(콘텐츠 메트릭 + 마지막 sync 신호).
 *
 * sync 는 OWNER/ADMIN/OPERATOR. petshop 토큰 미설정 시 502(CONNECTOR_ERROR) → 한국어 안내.
 */
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { usePerformanceOverview, usePerformanceSync } from '@/hooks/use-performance';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

function defaultRange(): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 7);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { from: fmt(from), to: fmt(to) };
}

export default function PerformancePage() {
  const { data: user } = useMe();
  const overview = usePerformanceOverview();
  const sync = usePerformanceSync();
  const [range, setRange] = useState(defaultRange);

  const canSync = canOperate(user?.role);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Loop"
        description="petshop 성과 동기화 → 소싱/콘텐츠 점수 피드백. 1순위 지표: AI 피팅 시작률."
      />

      <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">petshop 성과 동기화</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="from" className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              시작일
            </label>
            <input
              id="from"
              type="date"
              value={range.from}
              onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
              disabled={!canSync}
              className="min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label htmlFor="to" className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              종료일
            </label>
            <input
              id="to"
              type="date"
              value={range.to}
              onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
              disabled={!canSync}
              className="min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <button
            type="button"
            disabled={!canSync || sync.isPending}
            onClick={() => sync.mutate(range)}
            className="flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {sync.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            동기화
          </button>
        </div>
        {!canSync && <p className="mt-2 text-xs text-amber-700">동기화 권한이 없습니다 (뷰어).</p>}
        {sync.isError && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {toErrorMessage(sync.error)}
          </p>
        )}
        {sync.isSuccess && sync.data && (
          <div role="status" aria-live="polite" className="mt-3 rounded-md bg-slate-50 dark:bg-slate-800 p-3">
            <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">피드백 신호</p>
            <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
              {sync.data.feedback.signals.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-primary">•</span>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">콘텐츠 성과 개요</h3>
        {overview.isLoading ? (
          <LoadingView />
        ) : overview.isError ? (
          <ErrorView error={overview.error} onRetry={() => void overview.refetch()} />
        ) : !overview.data || overview.data.contentMetrics.length === 0 ? (
          <EmptyView label="집계된 콘텐츠 메트릭이 없습니다." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {overview.data.contentMetrics.map((m) => (
              <div key={m.metricType} className="rounded-lg border bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">{m.metricType}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {m.totalValue.toLocaleString('ko-KR')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{m.count}건 집계</p>
              </div>
            ))}
          </div>
        )}
        {overview.data?.lastPetshopSync && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            마지막 petshop 동기화: {new Date(overview.data.lastPetshopSync.at).toLocaleString('ko-KR')}
          </p>
        )}
      </section>
    </div>
  );
}
