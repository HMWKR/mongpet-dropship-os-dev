'use client';

/**
 * A/B 실험 — 콘텐츠 변형(variants) 비교 → 우승자 선정.
 *
 * 정합:
 *  - BE 쓰기 OPERATOR_ROLES. FE canOperate 로 액션 가시.
 *  - variants 는 자유 형식 — 운영 컨벤션: [{ assetId, label, metrics? }]. UI 는 textarea(JSON) 입력.
 *  - winnerAssetId 미설정 = 진행 중, 설정 = 종료. hasWinner 필터로 분리.
 *  - 신규 진입 다이얼로그 — 페이지 전환 부담 없는 빠른 등록.
 */
import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import {
  useCreativeExperiments,
  useCreateCreativeExperiment,
  useUpdateCreativeExperiment,
  useDeleteCreativeExperiment,
  type CreateExperimentInput,
  type CreativeExperiment,
} from '@/hooks/use-creative-experiments';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

type WinnerFilter = 'all' | 'inProgress' | 'finished';
type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; exp: CreativeExperiment };

export default function CreativeExperimentsPage() {
  const { data: me } = useMe();
  const canEdit = canOperate(me?.role);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<WinnerFilter>('all');
  const hasWinner = filter === 'all' ? undefined : filter === 'finished';
  const exps = useCreativeExperiments({ page, limit: 20, hasWinner });
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="A/B 실험"
        description="콘텐츠 변형 비교 — 동일 brief 의 자산 다수를 변형으로 묶고 우승자(winnerAssetId) 선정."
        action={
          canEdit ? (
            <button
              type="button"
              onClick={() => setMode({ kind: 'create' })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 실험
            </button>
          ) : null
        }
      />

      <fieldset className="flex flex-wrap items-center gap-2 rounded-lg border bg-white dark:bg-slate-900 p-3">
        <legend className="sr-only">진행 상태 필터</legend>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400" aria-hidden>진행 상태:</span>
        {(['all', 'inProgress', 'finished'] as WinnerFilter[]).map((f) => {
          const label = f === 'all' ? '전체' : f === 'inProgress' ? '진행 중' : '종료';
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

      {mode.kind !== 'closed' && (
        <ExperimentForm
          initial={mode.kind === 'edit' ? mode.exp : undefined}
          onClose={() => setMode({ kind: 'closed' })}
        />
      )}

      {exps.isLoading ? (
        <LoadingView />
      ) : exps.isError ? (
        <ErrorView error={exps.error} onRetry={() => void exps.refetch()} />
      ) : !exps.data || exps.data.items.length === 0 ? (
        <EmptyView label="등록된 실험이 없습니다." />
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {exps.data.items.map((e) => (
              <li key={e.id} className="rounded-lg border bg-white dark:bg-slate-900 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-slate-800 dark:text-slate-100">{e.name}</p>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                      e.winnerAssetId
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {e.winnerAssetId ? '종료' : '진행 중'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  변형 {Array.isArray(e.variants) ? e.variants.length : 0}건
                </p>
                {e.winnerAssetId && (
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    우승: {e.winnerAssetId.slice(0, 8)}…
                  </p>
                )}
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[11px] text-slate-400">
                    {new Date(e.createdAt).toLocaleString('ko-KR')}
                  </p>
                  {canEdit && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMode({ kind: 'edit', exp: e })}
                        aria-label={`실험 ${e.name ?? e.id.slice(0, 8)} 수정`}
                        className="rounded p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(e.id)}
                        aria-label={`실험 ${e.name ?? e.id.slice(0, 8)} 삭제`}
                        className="rounded p-1.5 text-red-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={exps.data.page} totalPages={exps.data.totalPages} onPageChange={setPage} />
          <p className="text-xs text-slate-400" aria-live="polite">
            전체 {exps.data.total.toLocaleString('ko-KR')}건
          </p>
        </>
      )}

      {confirmDeleteId && canEdit && (
        <DeleteConfirm id={confirmDeleteId} onClose={() => setConfirmDeleteId(null)} />
      )}
    </div>
  );
}

function ExperimentForm({
  initial,
  onClose,
}: {
  initial?: CreativeExperiment;
  onClose: () => void;
}) {
  const isEdit = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [variantsText, setVariantsText] = useState(
    initial?.variants ? JSON.stringify(initial.variants, null, 2) : '[]',
  );
  const [winnerAssetId, setWinnerAssetId] = useState(initial?.winnerAssetId ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  const create = useCreateCreativeExperiment();
  const update = useUpdateCreativeExperiment();
  const isPending = create.isPending || update.isPending;
  const apiError = create.error ?? update.error;

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('실험 이름을 입력해 주세요.');
      return;
    }
    let variants: unknown[];
    try {
      const parsed = JSON.parse(variantsText || '[]') as unknown;
      if (!Array.isArray(parsed)) {
        setFormError('변형은 JSON 배열이어야 합니다.');
        return;
      }
      variants = parsed;
    } catch {
      setFormError('변형의 JSON 형식이 올바르지 않습니다.');
      return;
    }
    // winnerAssetId UUID 형식 검증 (BE z.string().uuid()).
    const trimmedWinner = winnerAssetId.trim();
    let winnerField: string | null | undefined;
    if (trimmedWinner) {
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!UUID_RE.test(trimmedWinner)) {
        setFormError('우승자 자산 ID 가 UUID 형식이 아닙니다.');
        return;
      }
      winnerField = trimmedWinner;
    } else if (isEdit && initial?.winnerAssetId) {
      // 수정 모드에서 입력을 비웠다면 명시적 null(우승자 해제) 의도.
      winnerField = null;
    } else {
      // 신규 + 미입력은 undefined(미설정).
      winnerField = undefined;
    }
    const body: CreateExperimentInput = {
      name: trimmedName,
      variants,
      ...(winnerField !== undefined ? { winnerAssetId: winnerField } : {}),
    };
    if (isEdit && initial) {
      update.mutate({ id: initial.id, body }, { onSuccess: () => onClose() });
    } else {
      create.mutate(body, { onSuccess: () => onClose() });
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-label={isEdit ? '실험 수정' : '실험 신규'}
      className="space-y-3 rounded-lg border border-primary/40 bg-indigo-50/30 p-4"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="ex-name" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          실험 이름
        </label>
        <input
          id="ex-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="예: 가을 시즌 캐러셀 vs 피팅카드"
          maxLength={200}
          className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="ex-variants" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          변형 (JSON 배열) — 컨벤션: [{'{'} &quot;assetId&quot;, &quot;label&quot; {'}'}, …]
        </label>
        <textarea
          id="ex-variants"
          value={variantsText}
          onChange={(e) => setVariantsText(e.target.value)}
          rows={6}
          className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none"
          placeholder='[{"assetId": "...", "label": "A"}, {"assetId": "...", "label": "B"}]'
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="ex-winner" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          우승자 자산 ID (UUID, 선택)
        </label>
        <input
          id="ex-winner"
          type="text"
          value={winnerAssetId}
          onChange={(e) => setWinnerAssetId(e.target.value)}
          placeholder="예: 6a4f...e2c (실험 종료 시 입력)"
          className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
        />
        {isEdit && initial?.winnerAssetId && (
          <p className="text-[11px] text-amber-700">비워두면 우승자 해제(진행 중 상태로 복원)됩니다.</p>
        )}
      </div>
      {formError && (
        <p role="alert" className="text-xs text-red-700">
          {formError}
        </p>
      )}
      {apiError && (
        <p role="alert" className="text-xs text-red-700">
          {toErrorMessage(apiError)}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-11 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:bg-slate-300"
        >
          {isPending ? '저장 중…' : isEdit ? '수정' : '추가'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          취소
        </button>
      </div>
    </form>
  );
}

function DeleteConfirm({ id, onClose }: { id: string; onClose: () => void }) {
  const del = useDeleteCreativeExperiment();
  return (
    <div
      role="alertdialog"
      aria-labelledby="ex-del-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl">
        <h3 id="ex-del-heading" className="text-base font-semibold text-slate-800 dark:text-slate-100">
          실험 삭제
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          실험 자료가 영구 삭제됩니다. 의사결정 근거 자료가 필요한 경우 별도 백업을 권장합니다.
        </p>
        {del.error && (
          <p role="alert" className="mt-2 text-xs text-red-700">
            {toErrorMessage(del.error)}
          </p>
        )}
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={del.isPending}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => del.mutate({ id }, { onSuccess: () => onClose() })}
            disabled={del.isPending}
            className="min-h-11 rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:bg-slate-300"
          >
            {del.isPending ? '삭제 중…' : '삭제 확정'}
          </button>
        </div>
      </div>
    </div>
  );
}
