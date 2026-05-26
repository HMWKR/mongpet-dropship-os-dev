'use client';

/**
 * MongPet Connector — Export Job 목록 + 후보 ID 입력으로 dry-run / create-draft.
 *
 * "외부 승인 ≠ MongPet 게시" — create-draft 는 petshop ProductDraft 까지만. 게시는 petshop 운영자.
 * petshop 연결 미설정 시 502(CONNECTOR_ERROR) → 한국어 안내.
 */
import { Fragment, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useCreateDraft, useDryRun, useExportJobs } from '@/hooks/use-connector';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type { ImportResult } from '@shared/types/connector-contract';

/**
 * D-Z-CIG-040/047/050 (Z-3 CRITICAL, 2026-05-26) — BE ImportResult 매트릭스 시각화.
 *
 * **분기**:
 *   - SUCCESS + rejected=0 → green (성공 메시지 그대로)
 *   - PARTIAL_SUCCESS → amber + "N건 거절: <첫 실패 사유>"
 *   - FAILED → red + "전체 실패: <첫 실패 사유>"
 *
 * **첫 실패 사유 추출**: items[*].errors[0].message (BLOCKER 우선, 없으면 첫 error).
 */
function ResultBanner({ result, successLabel }: { result: ImportResult; successLabel: string }) {
  const firstFailure = result.items.find((i) => i.errors && i.errors.length > 0);
  const firstError = firstFailure?.errors?.find((e) => e.severity === 'BLOCKER') ?? firstFailure?.errors?.[0];
  const reasonText = firstError ? `${firstError.code}: ${firstError.message}` : '사유 미상';

  if (result.result === 'SUCCESS' && result.summary.rejected === 0) {
    return (
      <p role="status" aria-live="polite" className="mt-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
        {successLabel} <span className="text-xs text-green-600">(승인 {result.summary.accepted}건)</span>
      </p>
    );
  }
  if (result.result === 'PARTIAL_SUCCESS') {
    return (
      <p role="status" aria-live="polite" className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
        일부 성공 — 승인 {result.summary.accepted}건 / 거절 {result.summary.rejected}건.
        <span className="ml-1 text-xs">첫 실패: {reasonText}</span>
      </p>
    );
  }
  // FAILED
  return (
    <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      전체 실패 — 거절 {result.summary.rejected}건.
      <span className="ml-1 text-xs">첫 실패: {reasonText}</span>
    </p>
  );
}

export default function ConnectorPage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [idsText, setIdsText] = useState('');
  // D-Z-CIG-048 fix (2026-05-26, Z-9 HIGH) — drill-down 행 상태.
  //   이전: 실패 row 클릭 정합 정합 안 됨 → 운영자 디버깅 차단.
  //   fix : 행 클릭 → 아래 inline panel toggle → exportPackage JSON 표시 (전체 메타 회수).
  const [openJobId, setOpenJobId] = useState<string | null>(null);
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

      <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
        <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Export 실행</h3>
        <label htmlFor="export-candidate-ids" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
          후보 ID 목록
        </label>
        <p id="export-ids-hint" className="mb-2 text-xs text-slate-500 dark:text-slate-400">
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
          className="w-full rounded-md border px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
        />
        {!canExport && (
          <p className="mt-2 text-xs text-amber-700">Export 권한이 없습니다 (뷰어).</p>
        )}

        {(dryRun.isError || createDraft.isError) && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {toErrorMessage(dryRun.error ?? createDraft.error)}
          </p>
        )}
        {/*
          D-Z-CIG-040/047/050 fix (2026-05-26, Z-3 CRITICAL) — BE result 매트릭스 검증.
            이전: isSuccess 만 보고 success Toast → BE 가 PARTIAL_SUCCESS/FAILED 반환해도 거짓 성공.
            fix : data.result + summary.rejected + items[*].errors 매트릭스 분기:
              - SUCCESS + rejected=0 → green success
              - PARTIAL_SUCCESS → amber warning + 거절 N건 + 첫 실패 사유
              - FAILED → red destructive + 첫 실패 사유
        */}
        {dryRun.isSuccess && !dryRun.isError && dryRun.data && (
          <ResultBanner result={dryRun.data} successLabel="dry-run 검증 완료. 결과를 확인한 뒤 Draft를 생성하세요." />
        )}
        {createDraft.isSuccess && !createDraft.isError && createDraft.data && (
          <ResultBanner
            result={createDraft.data}
            successLabel="Product Draft 생성 요청 완료. 게시 결정은 petshop 운영자에게 있습니다."
          />
        )}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={!canExport || candidateIds.length === 0 || dryRun.isPending}
            onClick={() => dryRun.mutate({ candidateIds })}
            className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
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
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Export 작업 이력</h3>
        {jobs.isLoading ? (
          <LoadingView />
        ) : jobs.isError ? (
          <ErrorView error={jobs.error} onRetry={() => void jobs.refetch()} />
        ) : !jobs.data || jobs.data.items.length === 0 ? (
          <EmptyView label="Export 작업이 없습니다." />
        ) : (
          <>
            <div className="overflow-hidden rounded-lg border bg-white dark:bg-slate-900">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">후보 ID</th>
                    <th scope="col" className="px-4 py-2 font-medium">채널</th>
                    <th scope="col" className="px-4 py-2 font-medium">상태</th>
                    <th scope="col" className="px-4 py-2 font-medium">Draft ID</th>
                    <th scope="col" className="px-4 py-2 font-medium">생성일</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {jobs.data.items.map((job) => {
                    const isOpen = openJobId === job.id;
                    const isFailed = job.status === 'DRY_RUN_FAILED' || job.status === 'PARTIAL';
                    return (
                      <Fragment key={job.id}>
                        <tr
                          className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 ${isOpen ? 'bg-slate-50 dark:bg-slate-800' : ''}`}
                          onClick={() => setOpenJobId(isOpen ? null : job.id)}
                          aria-expanded={isOpen}
                        >
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                            {job.candidateId.slice(0, 8)}…
                          </td>
                          <td className="px-4 py-3">{job.channel}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={job.status} />
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                            {job.mongpetDraftId ? `${job.mongpetDraftId.slice(0, 8)}…` : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                            {new Date(job.createdAt).toLocaleString('ko-KR')}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50 dark:bg-slate-800">
                            <td colSpan={5} className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              <div className="space-y-2">
                                <div className="flex flex-wrap gap-x-4 gap-y-1">
                                  <span><b>Job ID:</b> <span className="font-mono">{job.id}</span></span>
                                  <span><b>후보 ID:</b> <span className="font-mono">{job.candidateId}</span></span>
                                  {job.mongpetJobId && (
                                    <span><b>petshop Job ID:</b> <span className="font-mono">{job.mongpetJobId}</span></span>
                                  )}
                                </div>
                                {isFailed && (
                                  <p className="rounded bg-amber-50 px-2 py-1 text-amber-800">
                                    실패 사유 — petshop import 거절. 아래 exportPackage 의 옵션/카테고리/권리 영역 확인 권장.
                                  </p>
                                )}
                                <details className="rounded border bg-white dark:bg-slate-900 p-2">
                                  <summary className="cursor-pointer text-slate-700 dark:text-slate-200">Export Package (JSON)</summary>
                                  <pre className="mt-2 max-h-96 overflow-auto text-[10px] leading-relaxed text-slate-600 dark:text-slate-300">
{JSON.stringify(job.exportPackage ?? {}, null, 2)}
                                  </pre>
                                </details>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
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
