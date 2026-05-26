'use client';

/**
 * 승인 대기 큐 — GENERATED/QA_PASSED/QA_FAILED 자산. approve/reject/request-revision.
 *
 * 승인은 OWNER/ADMIN 만 (canApproveCreative). QA_FAILED 승인은 override + 사유 필수(18 lock #8).
 */
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useApprovalDecision, useApprovalQueue } from '@/hooks/use-creative';
import { canApproveCreative } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type { CreativeAsset } from '@/types';

export default function ApprovalPage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const queue = useApprovalQueue(page, 20);
  const canApprove = canApproveCreative(user?.role);

  return (
    <div className="space-y-6">
      <PageHeader
        title="승인 대기"
        description="QA를 거친 콘텐츠 승인/거절/수정 요청. QA 실패 콘텐츠 승인은 override 사유 필수."
      />

      {!canApprove && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-700">
          승인 권한은 소유자/관리자에게만 있습니다. 보기 전용입니다.
        </p>
      )}

      {queue.isLoading ? (
        <LoadingView />
      ) : queue.isError ? (
        <ErrorView error={queue.error} onRetry={() => void queue.refetch()} />
      ) : !queue.data || queue.data.items.length === 0 ? (
        <EmptyView label="승인 대기 중인 콘텐츠가 없습니다." />
      ) : (
        <>
          <div className="space-y-3">
            {queue.data.items.map((asset) => (
              <ApprovalCard key={asset.id} asset={asset} canApprove={canApprove} />
            ))}
          </div>
          <Pagination page={queue.data.page} totalPages={queue.data.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

function ApprovalCard({ asset, canApprove }: { asset: CreativeAsset; canApprove: boolean }) {
  const decide = useApprovalDecision();
  const [note, setNote] = useState('');
  const isFailed = asset.status === 'QA_FAILED';
  const busy = decide.isPending;

  const handleApprove = () => {
    decide.mutate({
      assetId: asset.id,
      action: 'approve',
      body: { note: note || undefined, isOverride: isFailed },
    });
  };

  return (
    <div className="rounded-lg border bg-white dark:bg-slate-900 p-5" data-asset-id={asset.id} data-testid="approval-card">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{asset.type}</span>
          <StatusBadge status={asset.status} />
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(asset.createdAt).toLocaleString('ko-KR')}</span>
      </div>

      {asset.complianceChecks && asset.complianceChecks.length > 0 && (
        <ul className="mt-3 space-y-1">
          {asset.complianceChecks.map((chk) => (
            <li key={chk.id} className="flex items-center gap-2 text-xs">
              <StatusBadge status={chk.status} />
              <span className="text-slate-500 dark:text-slate-400">{chk.guardType}</span>
            </li>
          ))}
        </ul>
      )}

      {isFailed && (
        <p id={`override-hint-${asset.id}`} className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          QA 실패 — 승인하려면 override 사유가 필요합니다 (OverrideLog 기록).
        </p>
      )}

      <label htmlFor={`approval-note-${asset.id}`} className="mb-1 mt-3 block text-sm font-medium text-slate-700 dark:text-slate-200">
        {isFailed ? 'override 사유 (필수)' : '승인 메모 (선택)'}
      </label>
      <textarea
        id={`approval-note-${asset.id}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        disabled={!canApprove}
        rows={2}
        required={isFailed}
        aria-required={isFailed}
        aria-describedby={isFailed ? `override-hint-${asset.id}` : undefined}
        placeholder={isFailed ? 'override 사유를 입력하세요' : '메모를 입력하세요'}
        className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
      />

      {decide.isError && (
        <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {toErrorMessage(decide.error)}
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={!canApprove || busy}
          onClick={handleApprove}
          className="min-h-11 rounded-md bg-green-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
        >
          승인
        </button>
        <button
          type="button"
          disabled={!canApprove || busy}
          onClick={() => decide.mutate({ assetId: asset.id, action: 'reject', body: { note: note || undefined } })}
          className="min-h-11 rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          거절
        </button>
        <button
          type="button"
          disabled={!canApprove || busy}
          onClick={() =>
            decide.mutate({ assetId: asset.id, action: 'request-revision', body: { note: note || undefined } })
          }
          className="min-h-11 rounded-md border px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          수정 요청
        </button>
        {busy && (
          <span role="status" aria-live="polite" className="flex items-center gap-1 self-center text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> 처리 중…
          </span>
        )}
      </div>
    </div>
  );
}
