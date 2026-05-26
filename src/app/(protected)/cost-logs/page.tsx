'use client';

/**
 * AI 생성 비용 로그 — APPROVER+ 전용.
 *
 * 정합:
 *  - BE 전 GET 이 APPROVER_ROLES(OWNER/ADMIN) 전용. POST/PATCH/DELETE 없음(시스템 자동 작성).
 *  - FE 도 동일 — 페이지 자체 진입 차단(canApproveCreative). 사이드바도 가드.
 *  - Summary 카드 — provider 별 합계 + 전체 합계. 운영 비용 가시성.
 *  - 필터: provider / since / until.
 *  - 18 lock 직접 영향 없음(가시성 자산).
 */
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { DollarSign, Coins, BarChart3 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canApproveCreative } from '@/lib/auth';
import {
  useCostLogs,
  useCostSummary,
  type CostLogListQuery,
} from '@/hooks/use-cost-logs';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function CostLogsPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canView = canApproveCreative(me?.role);

  const [applied, setApplied] = useState<CostLogListQuery>({ page: 1, limit: 20 });
  const [page, setPage] = useState(1);
  const [providerInput, setProviderInput] = useState('');
  const [sinceInput, setSinceInput] = useState('');
  const [untilInput, setUntilInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query: CostLogListQuery = useMemo(() => ({ ...applied, page }), [applied, page]);
  const logs = useCostLogs(query, canView);
  const summary = useCostSummary(
    { since: applied.since, until: applied.until },
    canView,
  );

  if (meLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="비용 로그" />
        <LoadingView />
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="space-y-6">
        <PageHeader title="비용 로그" description="OWNER/ADMIN 권한이 있는 운영자만 열람할 수 있습니다." />
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-5"
        >
          <p className="text-sm text-amber-900">
            AI 생성 비용은 운영 원가에 영향을 미치는 민감 지표입니다. OWNER/ADMIN 등급만 접근할 수 있습니다.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-amber-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-amber-900 hover:bg-amber-100"
          >
            대시보드로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  const onApply = (e: FormEvent): void => {
    e.preventDefault();
    setFormError(null);
    const next: CostLogListQuery = { page: 1, limit: 20 };
    const p = providerInput.trim();
    const s = sinceInput.trim();
    const u = untilInput.trim();
    if (p) next.provider = p;
    if (s) {
      if (!DATE_ONLY_RE.test(s)) {
        setFormError('시작일은 YYYY-MM-DD 형식이어야 합니다.');
        return;
      }
      next.since = s;
    }
    if (u) {
      if (!DATE_ONLY_RE.test(u)) {
        setFormError('종료일은 YYYY-MM-DD 형식이어야 합니다.');
        return;
      }
      next.until = u;
    }
    if (next.since && next.until && next.since > next.until) {
      setFormError('시작일이 종료일보다 늦습니다.');
      return;
    }
    setPage(1);
    setApplied(next);
  };

  const onReset = (): void => {
    setProviderInput('');
    setSinceInput('');
    setUntilInput('');
    setFormError(null);
    setPage(1);
    setApplied({ page: 1, limit: 20 });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="비용 로그"
        description="AI 생성 API 비용 추적 (provider · USD · tokens). 시스템 자동 작성. OWNER/ADMIN 전용."
      />

      {/* Summary 카드 */}
      <section aria-label="비용 요약" className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          icon={<DollarSign className="h-5 w-5" aria-hidden />}
          label="총 비용 (USD)"
          value={
            summary.isLoading
              ? '…'
              : summary.isError
                ? '—'
                : `$${(summary.data?.totalCostUsd ?? 0).toFixed(4)}`
          }
        />
        <SummaryCard
          icon={<Coins className="h-5 w-5" aria-hidden />}
          label="총 토큰"
          value={
            summary.isLoading
              ? '…'
              : summary.isError
                ? '—'
                : (summary.data?.totalTokens ?? 0).toLocaleString('ko-KR')
          }
        />
        <SummaryCard
          icon={<BarChart3 className="h-5 w-5" aria-hidden />}
          label="공급자"
          value={
            summary.isLoading
              ? '…'
              : summary.isError
                ? '—'
                : `${summary.data?.byProvider.length ?? 0}곳`
          }
        />
      </section>

      {summary.data && summary.data.byProvider.length > 0 && (
        <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">공급자별 합계</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {summary.data.byProvider.map((p) => (
              <li
                key={p.provider}
                className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <span className="font-mono text-xs text-slate-700 dark:text-slate-200">{p.provider}</span>
                <span className="text-slate-600 dark:text-slate-300">
                  ${p.costUsd.toFixed(4)} · {p.tokens.toLocaleString('ko-KR')}t · {p.count}건
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form
        onSubmit={onApply}
        className="flex flex-wrap items-end gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4"
        aria-label="비용 로그 필터"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="cl-provider" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            공급자
          </label>
          <input
            id="cl-provider"
            type="text"
            placeholder="예: openai / gemini"
            value={providerInput}
            onChange={(e) => setProviderInput(e.target.value)}
            maxLength={50}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="cl-since" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            시작일
          </label>
          <input
            id="cl-since"
            type="date"
            value={sinceInput}
            onChange={(e) => setSinceInput(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="cl-until" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            종료일
          </label>
          <input
            id="cl-until"
            type="date"
            value={untilInput}
            onChange={(e) => setUntilInput(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="min-h-11 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
          >
            적용
          </button>
          <button
            type="button"
            onClick={onReset}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            초기화
          </button>
        </div>
        {formError && (
          <p role="alert" className="w-full text-xs text-red-700">
            {formError}
          </p>
        )}
      </form>

      {logs.isLoading ? (
        <LoadingView />
      ) : logs.isError ? (
        <ErrorView error={logs.error} onRetry={() => void logs.refetch()} />
      ) : !logs.data || logs.data.items.length === 0 ? (
        <EmptyView label="조건에 해당하는 비용 로그가 없습니다." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white dark:bg-slate-900">
            <table className="w-full text-sm">
              <caption className="sr-only">AI 생성 비용 로그</caption>
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">발생 시각</th>
                  <th scope="col" className="px-3 py-2 text-left">공급자</th>
                  <th scope="col" className="px-3 py-2 text-right">비용 (USD)</th>
                  <th scope="col" className="px-3 py-2 text-right">토큰</th>
                  <th scope="col" className="px-3 py-2 text-left">자산 식별자</th>
                </tr>
              </thead>
              <tbody>
                {logs.data.items.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {new Date(row.createdAt).toLocaleString('ko-KR')}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-200">{row.provider}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-slate-700 dark:text-slate-200">
                      ${row.costUsd.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-slate-600 dark:text-slate-300">
                      {row.tokens?.toLocaleString('ko-KR') ?? '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {row.assetRef ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={logs.data.page} totalPages={logs.data.totalPages} onPageChange={setPage} />
          <p className="text-xs text-slate-400" aria-live="polite">
            전체 {logs.data.total.toLocaleString('ko-KR')}건
          </p>
        </>
      )}
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}
