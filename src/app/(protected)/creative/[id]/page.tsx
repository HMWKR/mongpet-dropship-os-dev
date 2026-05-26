'use client';

/**
 * Brief 상세 — generate(타입 선택) + 생성된 자산 목록 + 자산별 QA 실행.
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useBrief, useGenerateAsset, useRunQa } from '@/hooks/use-creative';
import { isSchedulable } from '@/hooks/use-creative-posts';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { ErrorView, LoadingView } from '@/components/ui/status-views';
import { CreativeContentPreview } from '@/components/creative/creative-content-preview';
import type { CreativeAsset, CreativeAssetTypeKey } from '@/types';

const ASSET_TYPES: Array<{ key: CreativeAssetTypeKey; label: string }> = [
  { key: 'carousel', label: '캐러셀' },
  { key: 'feed-ad', label: '피드 광고' },
  { key: 'fitting-card', label: '피팅 카드' },
  { key: 'threads', label: 'Threads' },
  { key: 'blog', label: '블로그' },
  { key: 'motion-reel', label: '모션 릴' },
];

export default function BriefDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { data: user } = useMe();
  const { data: brief, isLoading, isError, error, refetch } = useBrief(id);
  const generate = useGenerateAsset();
  const runQa = useRunQa();
  const [type, setType] = useState<CreativeAssetTypeKey>('carousel');

  const canGenerate = canOperate(user?.role);

  if (isLoading) return <LoadingView />;
  if (isError) return <ErrorView error={error} onRetry={() => void refetch()} />;
  if (!brief) return <ErrorView error={new Error('brief를 찾을 수 없습니다.')} />;

  return (
    <div className="space-y-6">
      <PageHeader title={brief.title} description="콘텐츠 생성 후 QA → 승인 큐로 이동" />

      <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">콘텐츠 생성</h3>
        {!canGenerate && (
          <p className="mb-3 text-xs text-amber-700">생성 권한이 없습니다 (뷰어).</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as CreativeAssetTypeKey)}
            disabled={!canGenerate}
            className="min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
          >
            {ASSET_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!canGenerate || generate.isPending}
            onClick={() => generate.mutate({ type, briefId: brief.id })}
            className="flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {generate.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            생성
          </button>
        </div>
        {generate.isError && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {toErrorMessage(generate.error)}
          </p>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">생성된 자산</h3>
        {brief.assets.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            아직 생성된 자산이 없습니다.
          </p>
        ) : (
          <ul className="space-y-3">
            {brief.assets.map((asset) => (
              <AssetRow
                key={asset.id}
                asset={asset}
                canOperate={canGenerate}
                onRunQa={() => runQa.mutate({ assetId: asset.id, briefId: brief.id })}
                runQaPending={runQa.isPending}
              />
            ))}
          </ul>
        )}
        {runQa.isError && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {toErrorMessage(runQa.error)}
          </p>
        )}
        {runQa.isSuccess && runQa.data && (
          <p role="status" aria-live="polite" className="mt-3 rounded-md bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-600 dark:text-slate-300">
            QA 결과: <StatusBadge status={runQa.data.overall} /> — 승인 큐에서 처리하세요.
          </p>
        )}
      </section>
    </div>
  );
}

interface AssetRowProps {
  asset: CreativeAsset;
  canOperate: boolean;
  onRunQa: () => void;
  runQaPending: boolean;
}

function AssetRow({ asset, canOperate: canOp, onRunQa, runQaPending }: AssetRowProps) {
  const [open, setOpen] = useState(false);
  const previewId = `asset-preview-${asset.id}`;
  const schedulable = isSchedulable(asset);

  return (
    <li className="rounded-lg border bg-white dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={previewId}
          className="flex items-center gap-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:text-primary"
        >
          {open ? (
            <ChevronDown className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden />
          )}
          <span className="font-medium">{asset.type}</span>
          <StatusBadge status={asset.status} />
          {asset.aiDisclosed && (
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-600">
              AI 표시
            </span>
          )}
        </button>
        <div className="flex items-center gap-2">
          {/* 18 lock #6 — APPROVED 자산일 때만 발행 진입 표면 노출 */}
          {schedulable && canOp && (
            <Link
              href={`/posts?assetId=${asset.id}`}
              className="min-h-11 rounded-md border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-indigo-50"
            >
              발행 예약
            </Link>
          )}
          <button
            type="button"
            disabled={!canOp || runQaPending}
            onClick={onRunQa}
            className="flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            {runQaPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
            QA 실행
          </button>
        </div>
      </div>
      {open && (
        <div id={previewId} className="border-t bg-slate-50 dark:bg-slate-800 p-4">
          <CreativeContentPreview asset={asset} />
        </div>
      )}
    </li>
  );
}
