'use client';

/**
 * 소싱 실행 목록 + New Run 폼 + 행별 삭제(APPROVER 전용).
 *
 * R37 Phase B 3차 (김하은 + 박준서 + 황지원, 2026-05-27):
 *  - SourcingFilterBar 마운트 (F1 7 차원 + F2 6 정렬 + URL 동기)
 *  - 카테고리별 그룹화 (sortBy='category_asc' 시)
 *  - N차 배지 (같은 keyword 의 N번째 — workspace 전역 client 집계)
 *  - useSourcingRuns(filter) 시그니처 정합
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
import { Suspense, useCallback, useMemo, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { PRODUCT_KIND_LABELS } from '@shared/types/connector-contract';
import { useMe } from '@/hooks/use-auth';
import { useDeleteSourcingRun, useSourcingRuns } from '@/hooks/use-sourcing';
import { canApproveCreative, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { SourcingFilterBar } from '@/components/sourcing/filter-bar';
import { NewRunForm } from './new-run-form';
import type { SourcingRun, SourcingRunFilter } from '@/types';

/**
 * R37 Phase B 3차 — useSearchParams 의존성 격리 Suspense wrapper.
 *
 * Next.js 14 useSearchParams 는 client static rendering 시 Suspense boundary 영속 필요.
 * SourcingFilterBar 영역 내부 useSearchParams 호출 → Suspense fallback 영속.
 */
function SourcingPageInner() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);

  // R37 Phase B — FilterBar state 통합. FilterBar 가 URL 동기 + onChange 콜백.
  const [filter, setFilter] = useState<SourcingRunFilter>({});
  const onFilterChange = useCallback((next: SourcingRunFilter) => {
    setFilter(next);
    setPage(1); // 필터 변경 시 1 페이지 리셋 (운영자 의도 정합)
  }, []);

  // hook 호출 — filter + page 통합
  const { data, isLoading, isError, error, refetch } = useSourcingRuns({
    ...filter,
    page,
    limit: 20,
  });

  /**
   * R37 F2 — 카테고리별 그룹화 + N차 표시 (client-side 집계).
   *
   *  - 카테고리: run.searchIntent.categoryPath[0] 또는 'UNCATEGORIZED'
   *  - N차: 같은 keyword 의 정렬 순서 N번째 (현 페이지 results 한정)
   *  - sortBy='category_asc' 시 카테고리 그룹 헤더 추가, 그 외 평탄 리스트
   *
   * BE 측 group by 의제는 R38+ 영속 (현 단계 client 측 충분).
   */
  const grouped = useMemo(() => {
    if (!data?.items) return { groups: [], occurrence: new Map<string, number[]>() };
    const occurrence = new Map<string, number[]>();
    data.items.forEach((run, idx) => {
      const kw = run.searchIntent?.keyword ?? '(키워드 없음)';
      const arr = occurrence.get(kw) ?? [];
      arr.push(idx);
      occurrence.set(kw, arr);
    });

    if (filter.sortBy === 'category_asc') {
      const byCategory = new Map<string, SourcingRun[]>();
      for (const run of data.items) {
        const cat = (run.searchIntent?.categoryPath?.[0] as string | undefined) ?? 'UNCATEGORIZED';
        const arr = byCategory.get(cat) ?? [];
        arr.push(run);
        byCategory.set(cat, arr);
      }
      const sortedCats = Array.from(byCategory.keys()).sort();
      return {
        groups: sortedCats.map((cat) => ({
          category: cat,
          label: (PRODUCT_KIND_LABELS as Record<string, string>)[cat] ?? cat,
          runs: byCategory.get(cat) ?? [],
        })),
        occurrence,
      };
    }

    return {
      groups: [{ category: null as string | null, label: '전체', runs: data.items }],
      occurrence,
    };
  }, [data?.items, filter.sortBy]);

  /** 특정 run 의 N차 번호 — 같은 keyword 의 정렬 순서 기준. */
  const getRunOccurrence = useCallback(
    (run: SourcingRun, idx: number): number => {
      const kw = run.searchIntent?.keyword ?? '(키워드 없음)';
      const list = grouped.occurrence.get(kw) ?? [];
      return list.indexOf(idx) + 1;
    },
    [grouped.occurrence],
  );

  // 같은 한 행만 확정 패널 노출.
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const del = useDeleteSourcingRun();

  const canRun = canOperate(user?.role);
  const canDelete = canApproveCreative(user?.role);

  const handleDelete = (id: string) => {
    del.mutate(
      { id },
      {
        onSuccess: () => {
          setConfirmingId(null);
          if (data && data.items.length === 1 && page > 1) {
            setPage(page - 1);
          }
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="소싱 실행"
        description="도매 어댑터 검색 → 후보·기회점수 생성. R37 7 차원 필터 + 카테고리별 그룹화 + N차 표시 + dedupe 옵션."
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

      {/* R37 Phase B FilterBar 마운트 (F1 7 차원 + F2 6 정렬 + URL 동기) */}
      <SourcingFilterBar onChange={onFilterChange} />

      {isLoading ? (
        <LoadingView />
      ) : isError ? (
        <ErrorView error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyView label="조건에 맞는 소싱 실행이 없습니다." />
      ) : (
        <>
          {grouped.groups.map((group) => (
            <div key={group.category ?? '__flat'} className="space-y-2">
              {/* 카테고리 그룹 헤더 — category_asc 정렬 시만 노출 */}
              {group.category !== null && (
                <h3
                  role="heading"
                  aria-level={3}
                  className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                >
                  {group.label}{' '}
                  <span className="text-slate-400 dark:text-slate-500">({group.runs.length}건)</span>
                </h3>
              )}
              <div className="overflow-hidden rounded-lg border bg-white dark:border-slate-700 dark:bg-slate-900">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-medium">키워드</th>
                      <th scope="col" className="px-4 py-2 font-medium">N차</th>
                      <th scope="col" className="px-4 py-2 font-medium">상태</th>
                      <th scope="col" className="px-4 py-2 font-medium">후보 수</th>
                      <th scope="col" className="px-4 py-2 font-medium">생성일</th>
                      <th scope="col" className="px-4 py-2">
                        <span className="sr-only">동작</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700">
                    {group.runs.map((run) => {
                      const idx = data.items.findIndex((r) => r.id === run.id);
                      const nth = getRunOccurrence(run, idx);
                      const isConfirming = confirmingId === run.id;
                      const isPendingThisRow = del.isPending && confirmingId === run.id;
                      return (
                        <tr
                          key={run.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800 align-top"
                        >
                          <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                            {run.searchIntent?.keyword ?? '(키워드 없음)'}
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            <span
                              className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-200"
                              aria-label={`${run.searchIntent?.keyword ?? '키워드'} ${nth}번째 소싱`}
                            >
                              {nth}차
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={run.status} />
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-200">
                            {run.totalCandidates}
                          </td>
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
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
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
                                className="inline-block rounded-md border border-red-300 bg-red-50 p-2 text-left dark:border-red-900/50 dark:bg-red-950/30"
                              >
                                <p
                                  id={`confirm-delete-${run.id}`}
                                  className="mb-2 text-xs font-medium text-red-800 dark:text-red-300"
                                >
                                  &quot;{run.searchIntent?.keyword ?? run.id.slice(0, 8)}&quot;
                                  소싱 실행과 모든 후보·점수·결정 데이터를 삭제합니다. 되돌릴 수
                                  없습니다.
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
                                    className="rounded-md border px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 disabled:opacity-60 dark:border-slate-600"
                                  >
                                    취소
                                  </button>
                                </div>
                                {del.isError && confirmingId === run.id && (
                                  <p
                                    role="alert"
                                    className="mt-2 text-xs text-red-700 dark:text-red-300"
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
            </div>
          ))}
          <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export default function SourcingPage() {
  return (
    <Suspense fallback={<LoadingView />}>
      <SourcingPageInner />
    </Suspense>
  );
}
