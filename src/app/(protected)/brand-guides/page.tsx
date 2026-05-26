'use client';

/**
 * 브랜드 가이드 목록 — 활성 필터 + 페이지네이션 + 신규 작성 진입.
 *
 * 정보 자산(CreativeBrandGuide) — brief 생성 시 brandGuideId 로 참조되는 톤·금칙어·해시태그 컨테이너.
 * 18-lock 직접 영향 없음. 권한 정합(canOperate=OPERATOR+ 가 신규 작성, VIEWER 는 조회만).
 */
import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useBrandGuides, parseGuideShape } from '@/hooks/use-brand-guides';
import { canOperate } from '@/lib/auth';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

type ActiveFilter = 'all' | 'active' | 'inactive';

export default function BrandGuidesPage() {
  const { data: user } = useMe();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ActiveFilter>('all');
  const isActive = filter === 'all' ? undefined : filter === 'active';
  const guides = useBrandGuides(page, 20, isActive);
  const canCreate = canOperate(user?.role);

  return (
    <div className="space-y-6">
      <PageHeader
        title="브랜드 가이드"
        description="콘텐츠 생성 일관성 자산 — 톤·금칙어·해시태그·브랜드 키워드. brief 작성 시 참조됩니다."
        action={
          canCreate ? (
            <Link
              href="/brand-guides/new"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 작성
            </Link>
          ) : null
        }
      />

      <fieldset className="flex flex-wrap items-center gap-2 rounded-lg border bg-white dark:bg-slate-900 p-3">
        <legend className="sr-only">활성 필터</legend>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400" aria-hidden>활성 상태:</span>
        {(['all', 'active', 'inactive'] as ActiveFilter[]).map((f) => {
          const label = f === 'all' ? '전체' : f === 'active' ? '활성' : '비활성';
          const selected = filter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
              className={`rounded-md border px-3 py-1 text-xs transition-colors ${
                selected
                  ? 'border-primary bg-indigo-50 font-medium text-primary'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          );
        })}
      </fieldset>

      {guides.isLoading ? (
        <LoadingView />
      ) : guides.isError ? (
        <ErrorView error={guides.error} onRetry={() => void guides.refetch()} />
      ) : !guides.data || guides.data.items.length === 0 ? (
        <EmptyView label="등록된 브랜드 가이드가 없습니다." />
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {guides.data.items.map((g) => {
              const shape = parseGuideShape(g.guide);
              return (
                <li key={g.id}>
                  <Link
                    href={`/brand-guides/${g.id}`}
                    className="block rounded-lg border bg-white dark:bg-slate-900 p-4 transition-colors hover:border-primary"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-slate-800 dark:text-slate-100">{g.name}</p>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                          g.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {g.isActive ? '활성' : '비활성'}
                      </span>
                    </div>
                    {shape.tone && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">톤: {shape.tone}</p>
                    )}
                    <p className="mt-2 text-[11px] text-slate-400">
                      {new Date(g.updatedAt).toLocaleString('ko-KR')}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination page={guides.data.page} totalPages={guides.data.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
