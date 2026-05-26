'use client';

/**
 * 감사 로그 뷰어 — OWNER/ADMIN 전용. 운영자 의사결정·연동 이벤트의 사후 검증 자산.
 *
 * 보안 정합:
 *  - BE(`server/src/routes/audit-logs.ts`)가 APPROVER_ROLES(OWNER/ADMIN) 만 허용.
 *  - FE 도 동일 등급 가드 — APPROVER 미달이면 (a) 쿼리 비활성(BE 호출 0) (b) 안내 + 대시보드 링크.
 *    canApproveCreative() 헬퍼 재사용 (auth.ts의 OWNER/ADMIN 판정 — 정확히 일치).
 *  - 사이드바도 동일 가드로 노출 차단 — 두 경로 모두 막아 헛클릭 방지 + 보안 표면 축소.
 *
 * 필터:
 *  - type   : action 정확 일치 텍스트 입력 (예: PERFORMANCE_SYNC). 운영자가 BE 코드를 알 때 사용.
 *  - since  : YYYY-MM-DD <date input>. 그날 포함.
 *  - until  : YYYY-MM-DD <date input>. 그날 포함 (BE 가 다음날 00:00Z 미만으로 변환).
 *  - userId 는 UI 미노출 (UUID 입력 UX 부담 + 사용자 목록 API 미보유). 추후 사용자 선택 셀렉터 도입 시 활성.
 *
 * 행 상세:
 *  - 클릭 시 동일 페이지 내 패널 토글(인라인) — 별도 라우트 분리 없음. metadata 가 자유 JSONB 라
 *    별도 라우트의 가치(deep link)가 낮고, 목록 ↔ 상세 사이 컨텍스트 유지가 더 유용 (PERFORMANCE_SYNC
 *    여러 건을 비교하는 흐름).
 */
import Link from 'next/link';
import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useAuditLog, useAuditLogs } from '@/hooks/use-audit-logs';
import { canApproveCreative } from '@/lib/auth';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type { AuditLogListQuery } from '@/types';

// YYYY-MM-DD 정규식 — BE 와 동일. 잘못된 형식은 적용 자체를 차단(헛 BE 호출 방지).
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function AuditLogsPage() {
  const { data: user, isLoading: meLoading } = useMe();
  const canView = canApproveCreative(user?.role);

  // 적용된 필터 — 입력 폼과 분리하여 "적용" 클릭 시점에만 쿼리 갱신 (불필요한 fetch 방지).
  const [applied, setApplied] = useState<AuditLogListQuery>({ page: 1, limit: 20 });
  const [page, setPage] = useState(1);

  // 폼 입력 상태(미적용).
  const [typeInput, setTypeInput] = useState('');
  const [sinceInput, setSinceInput] = useState('');
  const [untilInput, setUntilInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query: AuditLogListQuery = useMemo(() => ({ ...applied, page }), [applied, page]);
  const logs = useAuditLogs(query, canView);

  // 행 토글 — 선택된 id 의 metadata 상세를 인라인 패널로 표시.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const detail = useAuditLog(expandedId ?? undefined, canView);

  // role 로딩 대기 — me 가 아직 안 오면 안내 노출 없이 단순 로딩 (false positive 안내 회피).
  if (meLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="감사 로그" />
        <LoadingView />
      </div>
    );
  }

  // APPROVER 미달 — 안내 + 대시보드 링크. BE 호출 0.
  if (!canView) {
    return (
      <div className="space-y-6">
        <PageHeader title="감사 로그" description="OWNER/ADMIN 권한이 있는 운영자만 열람할 수 있습니다." />
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-5"
        >
          <p className="text-sm text-amber-900">
            감사 로그는 운영 의사결정·petshop 연동 이벤트의 민감 메타데이터를 포함하므로 OWNER/ADMIN
            등급만 접근할 수 있습니다.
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
    const next: AuditLogListQuery = { page: 1, limit: 20 };
    const t = typeInput.trim();
    const s = sinceInput.trim();
    const u = untilInput.trim();
    if (t) next.type = t;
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
    setTypeInput('');
    setSinceInput('');
    setUntilInput('');
    setFormError(null);
    setPage(1);
    setApplied({ page: 1, limit: 20 });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="감사 로그"
        description="운영자 의사결정·petshop 연동 이벤트 추적. OWNER/ADMIN 전용."
      />

      <form
        onSubmit={onApply}
        className="flex flex-wrap items-end gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4"
        aria-label="감사 로그 필터"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="audit-type" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            액션 (type)
          </label>
          <input
            id="audit-type"
            type="text"
            placeholder="예: PERFORMANCE_SYNC"
            value={typeInput}
            onChange={(e) => setTypeInput(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
            maxLength={100}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="audit-since" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            시작일
          </label>
          <input
            id="audit-since"
            type="date"
            value={sinceInput}
            onChange={(e) => setSinceInput(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="audit-until" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            종료일
          </label>
          <input
            id="audit-until"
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
        <EmptyView label="조건에 해당하는 감사 로그가 없습니다." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white dark:bg-slate-900">
            <table className="w-full text-sm">
              <caption className="sr-only">감사 로그 목록</caption>
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="w-8 px-2 py-2"></th>
                  <th scope="col" className="px-3 py-2 text-left">발생 시각</th>
                  <th scope="col" className="px-3 py-2 text-left">액션</th>
                  <th scope="col" className="px-3 py-2 text-left">대상</th>
                  <th scope="col" className="px-3 py-2 text-left">행위자</th>
                </tr>
              </thead>
              <tbody>
                {logs.data.items.map((row) => {
                  const expanded = expandedId === row.id;
                  const panelId = `audit-row-panel-${row.id}`;
                  return (
                    <Fragment key={row.id}>
                      <tr
                        className={`border-t border-slate-100 ${expanded ? 'bg-indigo-50/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                      >
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-controls={panelId}
                            aria-label={expanded ? '상세 닫기' : '상세 열기'}
                            onClick={() => setExpandedId(expanded ? null : row.id)}
                            className="min-h-11 min-w-11 rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200"
                          >
                            {expanded ? (
                              <ChevronDown className="h-4 w-4" aria-hidden />
                            ) : (
                              <ChevronRight className="h-4 w-4" aria-hidden />
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {new Date(row.createdAt).toLocaleString('ko-KR')}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-200">{row.action}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          <span className="font-mono text-xs">{row.targetType}</span>
                          {row.targetId && (
                            <span className="ml-2 font-mono text-[11px] text-slate-400">
                              {row.targetId.slice(0, 8)}…
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {row.actorUserId ? `${row.actorUserId.slice(0, 8)}…` : '—'}
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="border-t border-slate-100 bg-indigo-50/40">
                          <td></td>
                          <td colSpan={4} className="px-3 py-3" id={panelId}>
                            {detail.isLoading ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">상세를 불러오는 중…</p>
                            ) : detail.isError ? (
                              <p role="alert" className="text-xs text-red-700">
                                상세를 불러오지 못했습니다.
                              </p>
                            ) : (
                              <pre className="whitespace-pre-wrap break-all rounded-md bg-white dark:bg-slate-900 p-3 text-[11px] text-slate-700 dark:text-slate-200">
                                {JSON.stringify(detail.data?.metadata ?? row.metadata, null, 2)}
                              </pre>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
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

