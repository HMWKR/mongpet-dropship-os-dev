'use client';

/**
 * 소싱 실행 목록 + New Run 폼 + 행별 삭제(APPROVER 전용).
 *
 * 권한 가드 (BE SOURCING_DELETE_ROLES = OWNER/ADMIN 정합):
 *  - 행별 "삭제" 버튼은 canApproveCreative(role) 통과 시에만 렌더.
 *  - VIEWER/OPERATOR: 액션 셀에 "상세" 링크만 노출 — 버튼 자체 비노출(헛클릭 0).
 *
 * 삭제 UX (brand-guide [id]/page.tsx 와 동일 인라인 alertdialog 패턴):
 *  - 1차 클릭 → 행 확장 아닌 같은 행 내 confirm/cancel 2버튼 즉시 노출 (목록 컨텍스트 유지).
 *  - window.confirm 회피 — A11Y(스크린리더 일관) + Playwright 결정성 + 모바일 UX + Tailwind 디자인 정합.
 *  - 409 응답 시 한국어 메시지 행 하단에 role="alert" — 가드별 메시지는 error-message.ts CODE_MESSAGES.
 *
 * 동시 삭제 1행 제한 — `confirmingId` 단일 state 로 한 번에 한 행만 확정 패널 노출.
 * 다중 행 동시 확정은 잘못된 삭제 위험이 누적되므로 의도적 단일화.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useDeleteSourcingRun, useSourcingRuns } from '@/hooks/use-sourcing';
import { canApproveCreative, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { NewRunForm } from './new-run-form';

export default function SourcingPage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  // R37 Phase B (김하은) — useSourcingRuns 시그니처 확장 (page, limit 2 인자 → filter 객체).
  //   본 라운드는 페이지네이션만 유지 (FilterBar 마운트는 Phase B 후속 영역).
  const { data, isLoading, isError, error, refetch } = useSourcingRuns({ page, limit: 20 });

  // 같은 한 행만 확정 패널 노출. null = 어떤 행도 확정 단계 아님.
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const del = useDeleteSourcingRun();

  const canRun = canOperate(user?.role);
  const canDelete = canApproveCreative(user?.role);

  const handleDelete = (id: string) => {
    del.mutate(
      { id },
      {
        onSuccess: () => {
          // 다음 행 확정 패널이 잘못 열린 상태로 남지 않도록 닫는다.
          setConfirmingId(null);
          // 페이지의 마지막 행을 삭제했고 page > 1 이면 이전 페이지로 — 빈 페이지 노출 회피.
          if (data && data.items.length === 1 && page > 1) {
            setPage(page - 1);
          }
        },
        // onError 는 행 하단 alert 가 toErrorMessage 로 표시 — 패널은 그대로 둬 재시도 가능.
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="소싱 실행"
        description="도매 어댑터 검색 → 후보·기회점수 생성. (MVP: WHOLESALE_ADAPTER_MODE=mock)"
        action={
          canRun ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              {showForm ? '폼 닫기' : 'New Run'}
            </button>
          ) : null
        }
      />

      {showForm && canRun && user && (
        <NewRunForm workspaceId={user.workspaceId} onDone={() => setShowForm(false)} />
      )}

      {isLoading ? (
        <LoadingView />
      ) : isError ? (
        <ErrorView error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyView label="아직 소싱 실행이 없습니다." />
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border bg-white dark:bg-slate-900">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">키워드</th>
                  <th scope="col" className="px-4 py-2 font-medium">상태</th>
                  <th scope="col" className="px-4 py-2 font-medium">후보 수</th>
                  <th scope="col" className="px-4 py-2 font-medium">생성일</th>
                  <th scope="col" className="px-4 py-2">
                    <span className="sr-only">동작</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((run) => {
                  const isConfirming = confirmingId === run.id;
                  const isPendingThisRow = del.isPending && confirmingId === run.id;
                  return (
                    <tr key={run.id} className="hover:bg-slate-50 dark:hover:bg-slate-800 align-top">
                      <td className="px-4 py-3">
                        {run.searchIntent?.keyword ?? '(키워드 없음)'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="px-4 py-3 tabular-nums">{run.totalCandidates}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {new Date(run.createdAt).toLocaleString('ko-KR')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!isConfirming ? (
                          <div className="flex items-center justify-end gap-3">
                            <Link
                              href={`/sourcing/${run.id}`}
                              className="text-sm font-medium text-primary hover:underline"
                            >
                              상세
                            </Link>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmingId(run.id)}
                                disabled={del.isPending}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                                aria-label={`소싱 실행 ${run.searchIntent?.keyword ?? run.id.slice(0, 8)} 삭제`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                삭제
                              </button>
                            )}
                          </div>
                        ) : (
                          <div
                            role="alertdialog"
                            aria-labelledby={`confirm-delete-${run.id}`}
                            className="inline-block rounded-md border border-red-300 bg-red-50 p-2 text-left"
                          >
                            <p
                              id={`confirm-delete-${run.id}`}
                              className="mb-2 text-xs font-medium text-red-800"
                            >
                              &quot;{run.searchIntent?.keyword ?? run.id.slice(0, 8)}&quot; 소싱 실행과 모든 후보·점수·결정 데이터를 삭제합니다. 되돌릴 수 없습니다.
                            </p>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleDelete(run.id)}
                                disabled={isPendingThisRow}
                                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                              >
                                {isPendingThisRow && (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                                )}
                                삭제 확정
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingId(null);
                                  del.reset();
                                }}
                                disabled={isPendingThisRow}
                                className="rounded-md border px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 disabled:opacity-60"
                              >
                                취소
                              </button>
                            </div>
                            {del.isError && confirmingId === run.id && (
                              <p
                                role="alert"
                                className="mt-2 text-xs text-red-700"
                              >
                                {toErrorMessage(del.error)}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
