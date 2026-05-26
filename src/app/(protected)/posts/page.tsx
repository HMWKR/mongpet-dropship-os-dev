'use client';

/**
 * 발행 (Posts + Metrics) — 작업 1.
 *
 * 구조:
 *  1. Metrics Overview — /api/creative/metrics/overview 카드.
 *  2. Schedule 폼      — APPROVED 자산만(18 lock #6). assetId 직접 입력 또는 brief 상세 "발행 예약" 링크로 prefill.
 *                       NOT_APPROVED/NOT_FOUND 는 BE 가 SSoT — 한국어 메시지 표출.
 *  3. Posts 목록       — status 필터(전체/예약/발행/실패/Export/초안) + 행별 publish/export(OPERATOR+).
 *  4. 행 클릭          — /api/creative/posts/:id/status 상세 패널(metricCount + Import metric 폼).
 *
 * 권한 — VIEWER 에선 schedule/publish/export/import 버튼 disabled + 안내. BE 가 최종 차단.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import {
  useExportPost,
  useImportMetrics,
  useMetricsOverview,
  usePostStatus,
  usePosts,
  usePublishPost,
  useSchedulePost,
} from '@/hooks/use-creative-posts';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { safeExternalHref } from '@/lib/url';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type { CreativePost, CreativePostStatus } from '@/types';

const STATUS_FILTERS: Array<{ value: '' | CreativePostStatus; label: string }> = [
  { value: '', label: '전체' },
  { value: 'DRAFT', label: '초안' },
  { value: 'SCHEDULED', label: '예약' },
  { value: 'PUBLISHED', label: '발행' },
  { value: 'EXPORTED', label: 'Export' },
  { value: 'FAILED', label: '실패' },
];

export default function PostsPage() {
  const { data: user } = useMe();
  const searchParams = useSearchParams();
  const prefillAssetId = searchParams.get('assetId') ?? '';

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'' | CreativePostStatus>('');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const posts = usePosts(page, 20);
  const canAct = canOperate(user?.role);

  // status 필터는 BE 미지원(쿼리는 page/limit 만) → FE 측 필터로 1차 표시.
  // 향후 BE 가 status 쿼리를 받으면 useQuery 키에 포함하여 서버 측 페이지네이션 정합.
  const filteredItems = useMemo(() => {
    if (!posts.data) return [];
    if (!statusFilter) return posts.data.items;
    return posts.data.items.filter((p) => p.status === statusFilter);
  }, [posts.data, statusFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="발행 · Export"
        description="승인된(APPROVED) 자산만 예약·발행할 수 있습니다 (18 lock #6). 외부 게시는 MongPet petshop 게시와 별개."
      />

      <MetricsOverviewSection />

      <ScheduleSection canAct={canAct} defaultAssetId={prefillAssetId} />

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Posts 목록</h3>
          <div>
            <label htmlFor="status-filter" className="mr-2 text-xs text-slate-500 dark:text-slate-400">
              상태
            </label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | CreativePostStatus);
                setPage(1);
              }}
              className="rounded-md border px-3 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value || 'all'} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {posts.isLoading ? (
          <LoadingView />
        ) : posts.isError ? (
          <ErrorView error={posts.error} onRetry={() => void posts.refetch()} />
        ) : filteredItems.length === 0 ? (
          <EmptyView
            label={
              statusFilter
                ? `'${STATUS_FILTERS.find((f) => f.value === statusFilter)?.label}' 상태의 post 가 없습니다.`
                : '발행된 post 가 없습니다. 위 schedule 폼으로 시작하세요.'
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-white dark:bg-slate-900">
            <table className="min-w-full divide-y text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">상태</th>
                  <th scope="col" className="px-3 py-2 text-left">Asset ID</th>
                  <th scope="col" className="px-3 py-2 text-left">예약</th>
                  <th scope="col" className="px-3 py-2 text-left">발행</th>
                  <th scope="col" className="px-3 py-2 text-left">외부 URL</th>
                  <th scope="col" className="px-3 py-2 text-right">액션</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredItems.map((p) => (
                  <PostRow
                    key={p.id}
                    post={p}
                    selected={selectedPostId === p.id}
                    onSelect={() => setSelectedPostId(selectedPostId === p.id ? null : p.id)}
                    canAct={canAct}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {posts.data && (
          <Pagination
            page={posts.data.page}
            totalPages={posts.data.totalPages}
            onPageChange={setPage}
          />
        )}
      </section>

      {selectedPostId && (
        <PostStatusPanel postId={selectedPostId} canAct={canAct} onClose={() => setSelectedPostId(null)} />
      )}
    </div>
  );
}

// ─── Metrics Overview ───────────────────────────────────────────────────────

function MetricsOverviewSection() {
  const overview = useMetricsOverview();
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">콘텐츠 성과 개요</h3>
      {overview.isLoading ? (
        <LoadingView />
      ) : overview.isError ? (
        <ErrorView error={overview.error} onRetry={() => void overview.refetch()} />
      ) : !overview.data || overview.data.metrics.length === 0 ? (
        <EmptyView label="아직 집계된 메트릭이 없습니다. post 별 import 로 입력하세요." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {overview.data.metrics.map((m) => (
            <div key={m.metricType} className="rounded-lg border bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{m.metricType}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                {m.totalValue.toLocaleString('ko-KR')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{m.count}건 집계</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Schedule 폼 ────────────────────────────────────────────────────────────

function ScheduleSection({ canAct, defaultAssetId }: { canAct: boolean; defaultAssetId: string }) {
  const schedule = useSchedulePost();
  const [assetId, setAssetId] = useState(defaultAssetId);
  const [scheduledAt, setScheduledAt] = useState('');
  const [caption, setCaption] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    schedule.mutate(
      {
        assetId: assetId.trim(),
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        // 채널 계정은 추후 도입(ChannelAccount). UTM 슬롯에 caption 메모로 동행.
        utm: caption.trim() ? { caption: caption.trim() } : undefined,
      },
      {
        onSuccess: () => {
          setAssetId('');
          setScheduledAt('');
          setCaption('');
        },
      },
    );
  };

  return (
    <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
      <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">발행 예약</h3>
      {!canAct && (
        <p className="mb-3 text-xs text-amber-700">발행 권한이 없습니다 (뷰어).</p>
      )}
      <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-2">
        <div>
          <label htmlFor="asset-id" className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
            Asset ID (APPROVED 만 가능)
          </label>
          <input
            id="asset-id"
            required
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            placeholder="brief 상세에서 '발행 예약' 클릭으로 자동 입력"
            disabled={!canAct || schedule.isPending}
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
          />
        </div>
        <div>
          <label htmlFor="scheduled-at" className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
            예약 시각 (선택 — 비우면 DRAFT)
          </label>
          <input
            id="scheduled-at"
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            disabled={!canAct || schedule.isPending}
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="caption" className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
            캡션 메모 (선택 — UTM 메타로 저장)
          </label>
          <textarea
            id="caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            disabled={!canAct || schedule.isPending}
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
          />
        </div>
        <div className="md:col-span-2 flex items-center justify-end gap-3">
          {schedule.isError && (
            <p role="alert" className="text-sm text-red-700">
              {toErrorMessage(schedule.error)}
            </p>
          )}
          {schedule.isSuccess && (
            <p role="status" aria-live="polite" className="text-sm text-green-700">
              예약 완료 — 목록에 반영됨.
            </p>
          )}
          <button
            type="submit"
            disabled={!canAct || schedule.isPending}
            className="flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {schedule.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            예약 생성
          </button>
        </div>
      </form>
    </section>
  );
}

// ─── 행 ────────────────────────────────────────────────────────────────────

interface PostRowProps {
  post: CreativePost;
  selected: boolean;
  onSelect: () => void;
  canAct: boolean;
}

function PostRow({ post, selected, onSelect, canAct }: PostRowProps) {
  const publish = usePublishPost();
  const exportMut = useExportPost();
  const publishable = post.status === 'SCHEDULED' || post.status === 'DRAFT';
  const exportable = post.status === 'PUBLISHED' || post.status === 'SCHEDULED' || post.status === 'DRAFT';

  return (
    <tr className={selected ? 'bg-indigo-50/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}>
      <td className="px-3 py-2">
        <button
          type="button"
          onClick={onSelect}
          className="inline-flex items-center"
          aria-pressed={selected}
          aria-label={`post ${post.id} 상세 ${selected ? '닫기' : '열기'}`}
        >
          <StatusBadge status={post.status} />
        </button>
      </td>
      <td className="px-3 py-2 font-mono text-xs text-slate-500 dark:text-slate-400">{post.assetId.slice(0, 8)}…</td>
      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {post.scheduledAt ? new Date(post.scheduledAt).toLocaleString('ko-KR') : '—'}
      </td>
      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {post.publishedAt ? new Date(post.publishedAt).toLocaleString('ko-KR') : '—'}
      </td>
      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드. */}
        {(() => {
          const safe = safeExternalHref(post.externalUrl);
          return safe ? (
            <a
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              열기 ↗
            </a>
          ) : (
            // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip (URL 영속 시만).
            post.externalUrl ? (
              <Tooltip content="유효하지 않은 URL">
                <span
                  tabIndex={0}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label="유효하지 않은 URL"
                >
                  —
                </span>
              </Tooltip>
            ) : (
              <span className="text-slate-400" aria-label="외부 링크 미제공">—</span>
            )
          );
        })()}
      </td>
      <td className="px-3 py-2 text-right">
        <div className="inline-flex gap-1.5">
          <button
            type="button"
            disabled={!canAct || !publishable || publish.isPending}
            onClick={() => publish.mutate({ id: post.id })}
            className="min-h-11 rounded-md border px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
          >
            {publish.isPending ? '…' : '발행'}
          </button>
          <button
            type="button"
            disabled={!canAct || !exportable || exportMut.isPending}
            onClick={() => exportMut.mutate({ id: post.id })}
            className="min-h-11 rounded-md border px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
          >
            {exportMut.isPending ? '…' : 'Export'}
          </button>
        </div>
        {(publish.isError || exportMut.isError) && (
          <p role="alert" className="mt-1 text-[11px] text-red-700">
            {toErrorMessage(publish.error ?? exportMut.error)}
          </p>
        )}
      </td>
    </tr>
  );
}

// ─── 상세 패널 + Metric Import ──────────────────────────────────────────────

function PostStatusPanel({ postId, canAct, onClose }: { postId: string; canAct: boolean; onClose: () => void }) {
  const status = usePostStatus(postId);

  return (
    <section className="rounded-lg border border-indigo-200 bg-white dark:bg-slate-900 p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Post 상세</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          닫기
        </button>
      </div>
      {status.isLoading ? (
        <LoadingView />
      ) : status.isError ? (
        <ErrorView error={status.error} onRetry={() => void status.refetch()} />
      ) : status.data ? (
        <div className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">ID</dt>
              <dd className="font-mono text-xs text-slate-700 dark:text-slate-200">{status.data.id}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">상태</dt>
              <dd>
                <StatusBadge status={status.data.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">집계 메트릭</dt>
              <dd className="tabular-nums text-slate-700 dark:text-slate-200">{status.data.metricCount}건</dd>
            </div>
          </dl>
          <ImportMetricForm postId={postId} canAct={canAct} />
        </div>
      ) : null}
    </section>
  );
}

function ImportMetricForm({ postId, canAct }: { postId: string; canAct: boolean }) {
  const importMut = useImportMetrics();
  const [metricType, setMetricType] = useState('impressions');
  const [value, setValue] = useState<string>('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    importMut.mutate(
      { postId, metrics: [{ metricType: metricType.trim(), value: num }] },
      { onSuccess: () => setValue('') },
    );
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-md border bg-slate-50 dark:bg-slate-800 p-3">
      <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">성과 입력 (수동)</p>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={`mt-${postId}`} className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
            metricType
          </label>
          <input
            id={`mt-${postId}`}
            value={metricType}
            onChange={(e) => setMetricType(e.target.value)}
            disabled={!canAct || importMut.isPending}
            className="w-40 rounded-md border px-2 py-1 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-100 dark:bg-slate-700"
          />
        </div>
        <div>
          <label htmlFor={`v-${postId}`} className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
            value
          </label>
          <input
            id={`v-${postId}`}
            type="number"
            inputMode="numeric"
            value={value}
            required
            onChange={(e) => setValue(e.target.value)}
            disabled={!canAct || importMut.isPending}
            className="w-32 rounded-md border px-2 py-1 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-100 dark:bg-slate-700"
          />
        </div>
        <button
          type="submit"
          disabled={!canAct || importMut.isPending}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {importMut.isPending ? '저장 중…' : '추가'}
        </button>
        {importMut.isError && (
          <p role="alert" className="text-xs text-red-700">
            {toErrorMessage(importMut.error)}
          </p>
        )}
        {importMut.isSuccess && (
          <p role="status" aria-live="polite" className="text-xs text-green-700">
            {importMut.data.imported}건 저장됨
          </p>
        )}
      </div>
    </form>
  );
}
