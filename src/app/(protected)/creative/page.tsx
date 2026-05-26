'use client';

/**
 * Creative Studio — brief 목록 + 생성. 상세에서 generate/QA.
 */
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useBriefs, useCreateBrief } from '@/hooks/use-creative';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

export default function CreativePage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const briefs = useBriefs(page, 20);
  const canCreate = canOperate(user?.role);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Creative Studio"
        description="승인 상품 + AI 피팅 IP 기반 콘텐츠 brief 생성·생성·QA. 모든 AI 콘텐츠는 AI 표시 의무."
        action={
          canCreate ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              {showForm ? '폼 닫기' : 'New Brief'}
            </button>
          ) : null
        }
      />

      {showForm && canCreate && user && (
        <BriefForm workspaceId={user.workspaceId} onDone={() => setShowForm(false)} />
      )}

      {briefs.isLoading ? (
        <LoadingView />
      ) : briefs.isError ? (
        <ErrorView error={briefs.error} onRetry={() => void briefs.refetch()} />
      ) : !briefs.data || briefs.data.items.length === 0 ? (
        <EmptyView label="아직 brief가 없습니다." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {briefs.data.items.map((b) => (
              <Link
                key={b.id}
                href={`/creative/${b.id}`}
                className="block rounded-lg border bg-white dark:bg-slate-900 p-4 transition-colors hover:border-primary"
              >
                <p className="font-medium text-slate-800 dark:text-slate-100">{b.title}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {new Date(b.createdAt).toLocaleString('ko-KR')}
                  {b.mongpetProductId ? ` · 상품 ${b.mongpetProductId}` : ''}
                </p>
              </Link>
            ))}
          </div>
          <Pagination page={briefs.data.page} totalPages={briefs.data.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

function BriefForm({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const create = useCreateBrief();
  const [title, setTitle] = useState('');
  const [productId, setProductId] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      {
        workspaceId,
        title: title.trim(),
        mongpetProductId: productId.trim() || undefined,
      },
      { onSuccess: () => onDone() },
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border bg-white dark:bg-slate-900 p-5">
      <div>
        <label htmlFor="title" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
          brief 제목
        </label>
        <input
          id="title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: 겨울 패딩 캐러셀 광고"
          className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>
      <div>
        <label htmlFor="productId" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
          MongPet 상품 ID (선택)
        </label>
        <input
          id="productId"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>
      {create.isError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {toErrorMessage(create.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="min-h-11 rounded-md border px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
          취소
        </button>
        <button
          type="submit"
          disabled={create.isPending}
          className="flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {create.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          생성
        </button>
      </div>
    </form>
  );
}
