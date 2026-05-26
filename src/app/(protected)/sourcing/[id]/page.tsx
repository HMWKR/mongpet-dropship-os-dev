'use client';

/**
 * 소싱 실행 상세 + summary(후보 수/평균 점수/상태 분포) + 후보 목록 바로가기 + 위험 구역(삭제).
 *
 * 권한 가드 (BE SOURCING_DELETE_ROLES = OWNER/ADMIN 정합):
 *  - 위험 구역 섹션 자체가 canApproveCreative(role) 통과 시에만 렌더 — 사이드바·페이지·액션 3중 가드 중 페이지 단계.
 *  - VIEWER/OPERATOR 는 섹션 자체 비노출. 페이지 자체는 모든 인증 사용자 접근 가능(BE GET 가드 동일).
 *
 * 삭제 UX (목록 페이지의 인라인 alertdialog 와 동일 패턴 — 일관성):
 *  - 1차 "삭제" 버튼 → 인라인 alertdialog 확장 (이름/cascade 설명/확정/취소).
 *  - 성공 시 목록으로 router.push('/sourcing') — toast 시스템 부재 환경에서 navigation 자체가 성공 시그널.
 *  - 409 시 alertdialog 내부에 한국어 메시지 유지 (RUN_IN_PROGRESS / EXPORTED_CANDIDATES_EXIST).
 */
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useDeleteSourcingRun, useSourcingRun, useSourcingRunSummary } from '@/hooks/use-sourcing';
import { canApproveCreative } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { ErrorView, LoadingView } from '@/components/ui/status-views';

export default function SourcingRunDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { data: user } = useMe();
  const run = useSourcingRun(id);
  const summary = useSourcingRunSummary(id);
  const del = useDeleteSourcingRun();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const canDelete = canApproveCreative(user?.role);

  if (run.isLoading) return <LoadingView />;
  if (run.isError) return <ErrorView error={run.error} onRetry={() => void run.refetch()} />;
  if (!run.data) return <ErrorView error={new Error('실행 정보를 찾을 수 없습니다.')} />;

  const r = run.data;

  const handleDelete = () => {
    del.mutate(
      { id: r.id },
      {
        onSuccess: () => {
          router.push('/sourcing');
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="소싱 실행 상세"
        description={r.searchIntent?.keyword ?? '(키워드 없음)'}
        action={
          <Link
            href={`/candidates?runId=${r.id}`}
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            후보 보기
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="상태" value={<StatusBadge status={r.status} />} />
        <StatCard
          label="후보 수"
          value={summary.data ? String(summary.data.candidateCount) : String(r.totalCandidates)}
        />
        <StatCard
          label="평균 기회점수"
          value={summary.data ? summary.data.avgScore.toFixed(1) : '—'}
        />
        <StatCard
          label="완료 시각"
          value={r.completedAt ? new Date(r.completedAt).toLocaleString('ko-KR') : '진행 중'}
        />
      </div>

      <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">상태 분포</h3>
        {summary.isLoading ? (
          <LoadingView label="요약 불러오는 중…" />
        ) : summary.data && Object.keys(summary.data.statusDistribution).length > 0 ? (
          <div className="flex flex-wrap gap-3">
            {Object.entries(summary.data.statusDistribution).map(([status, count]) => (
              <div key={status} className="flex items-center gap-2 rounded-md border px-3 py-1.5">
                <StatusBadge status={status} />
                <span className="text-sm font-medium tabular-nums">{count}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">분포 데이터가 없습니다.</p>
        )}
      </section>

      <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">실행 조건</h3>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <Row label="목표 마진율">
            {r.businessConditions?.targetMarginRate != null
              ? `${(r.businessConditions.targetMarginRate * 100).toFixed(0)}%`
              : '—'}
          </Row>
          <Row label="공급가 범위">
            {r.businessConditions?.minSupplyPrice ?? 0} ~ {r.businessConditions?.maxSupplyPrice ?? '∞'}
          </Row>
          <Row label="카테고리">
            {r.searchIntent?.categoryPath?.join(' / ') ?? '—'}
          </Row>
        </dl>
      </section>

      {canDelete && (
        <section
          aria-labelledby="sourcing-danger-zone-heading"
          className="rounded-lg border border-red-200 bg-red-50 p-5"
        >
          <h3
            id="sourcing-danger-zone-heading"
            className="mb-1 text-sm font-semibold text-red-700"
          >
            위험 구역
          </h3>
          <p className="mb-3 text-xs text-red-700">
            소싱 실행 + 모든 후보·기회점수·리스크·시장매칭·트렌드·결정·관심후보 데이터가 함께 삭제됩니다. 진행 중(RUNNING/PENDING) 또는 petshop 으로 export 된 후보가 있는 실행은 삭제할 수 없습니다.
          </p>
          {!confirmingDelete ? (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={del.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-red-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              소싱 실행 삭제
            </button>
          ) : (
            <div
              role="alertdialog"
              aria-labelledby="sourcing-confirm-delete-heading"
              className="rounded-md border border-red-300 bg-white dark:bg-slate-900 p-3"
            >
              <p
                id="sourcing-confirm-delete-heading"
                className="mb-3 text-sm font-medium text-red-800"
              >
                정말 &quot;{r.searchIntent?.keyword ?? r.id.slice(0, 8)}&quot; 소싱 실행을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={del.isPending}
                  className="flex min-h-11 items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {del.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                  삭제 확정
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDelete(false);
                    del.reset();
                  }}
                  disabled={del.isPending}
                  className="min-h-11 rounded-md border px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  취소
                </button>
              </div>
              {del.isError && (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  {toErrorMessage(del.error)}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <div className="mt-1 text-lg font-semibold text-slate-800 dark:text-slate-100">{value}</div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between border-b py-1.5">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700 dark:text-slate-200">{children}</dd>
    </div>
  );
}
