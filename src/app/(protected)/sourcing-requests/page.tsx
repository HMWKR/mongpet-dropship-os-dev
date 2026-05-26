'use client';

/**
 * Custom Sourcing Request 목록 — R14 NEW-1 (R15-1, 김하은).
 *
 * 외부 도매에 미입고 신상품을 도매 파트너에 직접 요청 → 24~48h 견적 → ROAS +20%.
 * 펫 의류 특화 alt-channel (시즌 트렌드 한복/할로윈 코스튬 등).
 *
 * 시각 구조:
 *   1. PageHeader (제목/설명 + "신규 요청" 버튼)
 *   2. status 필터 칩 7종 (전체/PENDING/QUOTED/CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED)
 *   3. 카드 그리드 — 각 요청 1카드 (제목/카테고리/가격대/MOQ/deadline/상태 배지/quote 수)
 *   4. 페이지네이션
 *
 * RBAC: 전체 접근 — VIEWER 도 목록 가시 (액션만 가드).
 * "신규 요청" 버튼은 OPERATOR 이상 (canOperate).
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Plus, FileQuestion } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useSourcingRequests } from '@/hooks/use-sourcing-requests';
import { canOperate } from '@/lib/auth';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type { SourcingRequest, SourcingRequestStatus } from '@/types';

type StatusFilter = SourcingRequestStatus | 'ALL';

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'ALL', label: '전체' },
  { value: 'PENDING', label: '대기' },
  { value: 'QUOTED', label: '견적 도착' },
  { value: 'CONVERTED', label: '후보 전환' },
  { value: 'REJECTED_ALL', label: '전체 거절' },
  { value: 'EXPIRED', label: '기한 만료' },
  { value: 'CANCELLED', label: '취소' },
];

export default function SourcingRequestsPage() {
  const { data: me } = useMe();
  const canCreate = canOperate(me?.role);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useSourcingRequests({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    page,
    limit: 20,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="소싱 요청"
        description="외부 도매에 없는 신상품을 파트너에 직접 요청. 24~48시간 내 견적 회신."
        action={
          canCreate ? (
            <Link
              href="/sourcing-requests/new"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
              aria-label="신규 소싱 요청 작성"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 요청
            </Link>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              요청 작성 권한이 없습니다 (뷰어).
            </span>
          )
        }
      />

      {/* status 필터 칩 */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-white dark:bg-slate-900 px-3 py-3"
        aria-label="상태 필터"
      >
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">상태</span>
        {STATUS_OPTIONS.map((opt) => {
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              aria-pressed={active}
              className={`min-h-11 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? 'border-primary bg-primary text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 목록 */}
      {isLoading ? (
        <LoadingView />
      ) : isError ? (
        <ErrorView error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyView
          label={
            statusFilter === 'ALL'
              ? '소싱 요청이 없습니다. 우측 상단 "신규 요청" 버튼으로 시작하세요.'
              : `${STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label} 상태의 요청이 없습니다.`
          }
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="소싱 요청 카드 목록">
            {data.items.map((req) => (
              <RequestCard key={req.id} req={req} />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

function RequestCard({ req }: { req: SourcingRequest }) {
  const quoteCount = (req.quotes ?? []).length;
  const categoryLabel = (req.categoryPath ?? []).join(' / ') || '—';
  const priceLabel = formatPriceRange(req.targetMinPrice, req.targetMaxPrice);
  const deadlineLabel = req.deadline ? formatDeadline(req.deadline) : '무기한';

  return (
    <Link
      href={`/sourcing-requests/${req.id}`}
      className="block rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm transition-colors hover:border-primary hover:bg-slate-50 dark:hover:bg-slate-800"
      aria-label={`소싱 요청: ${req.title}`}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <h3 className="line-clamp-2 flex-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{req.title}</h3>
        <StatusBadge status={req.status} />
      </div>
      <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{req.description}</p>
      <dl className="mt-3 space-y-1 border-t pt-2 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">카테고리</dt>
          <dd className="text-right text-slate-700 dark:text-slate-200">{categoryLabel}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">목표 가격</dt>
          <dd className="tabular-nums text-slate-700 dark:text-slate-200">{priceLabel}</dd>
        </div>
        {req.targetMoq && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">MOQ</dt>
            <dd className="tabular-nums text-slate-700 dark:text-slate-200">{req.targetMoq.toLocaleString('ko-KR')}개</dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">기한</dt>
          <dd className="text-slate-700 dark:text-slate-200">{deadlineLabel}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <FileQuestion className="h-3 w-3" aria-hidden /> 견적
          </dt>
          <dd
            className={`tabular-nums ${
              quoteCount > 0 ? 'font-semibold text-primary' : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {quoteCount}건
          </dd>
        </div>
      </dl>
    </Link>
  );
}

function formatPriceRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return '미설정';
  if (min !== null && max !== null) {
    return `₩${min.toLocaleString('ko-KR')} ~ ₩${max.toLocaleString('ko-KR')}`;
  }
  if (min !== null) return `₩${min.toLocaleString('ko-KR')}+`;
  return `~ ₩${max!.toLocaleString('ko-KR')}`;
}

function formatDeadline(deadline: string): string {
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}
