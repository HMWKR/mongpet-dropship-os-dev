'use client';

/**
 * MongPet Connector — Export Job 목록 + 후보 ID 입력으로 dry-run / create-draft.
 *
 * "외부 승인 ≠ MongPet 게시" — create-draft 는 petshop ProductDraft 까지만. 게시는 petshop 운영자.
 * petshop 연결 미설정 시 502(CONNECTOR_ERROR) → 한국어 안내.
 */
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useCreateDraft, useDryRun, useExportJobs } from '@/hooks/use-connector';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

export default function ConnectorPage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [idsText, setIdsText] = useState('');
  const jobs = useExportJobs(page, 20);
  const dryRun = useDryRun();
  const createDraft = useCreateDraft();

  const canExport = canOperate(user?.role);
  const candidateIds = idsText
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        title="MongPet Connector"
        description="후보를 petshop으로 dry-run 검증 후 Product Draft 생성. 외부 승인 ≠ 게시(게시는 petshop 운영자)."
      />

      <section className="rounded-lg border bg-white p-5">
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Export 실행</h3>
        <label htmlFor="export-candidate-ids" className="mb-1 block text-sm font-medium text-slate-700">
          후보 ID 목록
        </label>
        <p id="export-ids-hint" className="mb-2 text-xs text-slate-500">
          후보 ID를 쉼표/공백/줄바꿈으로 구분해 입력하세요 (최대 50개).
        </p>
        <textarea
          id="export-candidate-ids"
          value={idsText}
          onChange={(e) => setIdsText(e.target.value)}
          disabled={!canExport}
          rows={3}
          aria-describedby="export-ids-hint"
          placeholder="candidate-uuid-1, candidate-uuid-2 …"
          className="w-full rounded-md border px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50"
        />
        {!canExport && (
          <p className="mt-2 text-xs text-amber-700">Export 권한이 없습니다 (뷰어).</p>
        )}

        {(dryRun.isError || createDraft.isError) && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {toErrorMessage(dryRun.error ?? createDraft.error)}
          </p>
        )}
        {dryRun.isSuccess && !dryRun.isError && (
          <p role="status" aria-live="polite" className="mt-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
            dry-run 검증 완료. 결과를 확인한 뒤 Draft를 생성하세요.
          </p>
        )}
        {createDraft.isSuccess && !createDraft.isError && (
          <p role="status" aria-live="polite" className="mt-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
            Product Draft 생성 요청 완료. 게시 결정은 petshop 운영자에게 있습니다.
          </p>
        )}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={!canExport || candidateIds.length === 0 || dryRun.isPending}
            onClick={() => dryRun.mutate({ candidateIds })}
            className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {dryRun.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            dry-run 검증
          </button>
          <button
            type="button"
            disabled={!canExport || candidateIds.length === 0 || createDraft.isPending}
            onClick={() => createDraft.mutate({ candidateIds })}
            className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {createDraft.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Draft 생성
          </button>
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-slate-700">Export 작업 이력</h3>
        {jobs.isLoading ? (
          <LoadingView />
        ) : jobs.isError ? (
          <ErrorView error={jobs.error} onRetry={() => void jobs.refetch()} />
        ) : !jobs.data || jobs.data.items.length === 0 ? (
          <EmptyView label="Export 작업이 없습니다." />
        ) : (
          <>
            <div className="overflow-hidden rounded-lg border bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">후보 ID</th>
                    <th scope="col" className="px-4 py-2 font-medium">채널</th>
                    <th scope="col" className="px-4 py-2 font-medium">상태</th>
                    <th scope="col" className="px-4 py-2 font-medium">Draft ID</th>
                    <th scope="col" className="px-4 py-2 font-medium">생성일</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {jobs.data.items.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {job.candidateId.slice(0, 8)}…
                      </td>
                      <td className="px-4 py-3">{job.channel}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={job.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {job.mongpetDraftId ? `${job.mongpetDraftId.slice(0, 8)}…` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(job.createdAt).toLocaleString('ko-KR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={jobs.data.page} totalPages={jobs.data.totalPages} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
