'use client';

/**
 * UGC 사용 동의 — 18 lock #4 (권리 불명확 SKU 광고 금지)의 핵심 검증 자산.
 *
 * 정합:
 *  - BE: POST/PATCH OPERATOR_ROLES / DELETE APPROVER_ROLES(법적 증빙).
 *  - FE 도 동일 — canOperate 가 등록·수정, canApproveCreative 가 삭제 액션 가시.
 *  - 18 lock #4 표면: 페이지 상단에 "동의 미등록 자산은 광고 게시 불가" 안내 명시.
 *  - 만료 표시 — isConsentValid 헬퍼로 만료 배지 + onlyValid 필터.
 *  - 만료(취소) 처리는 PATCH 로 expiresAt 을 과거 시각으로 설정 → 다음 광고 게이트가 자동 차단.
 */
import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, ShieldAlert, XCircle } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canOperate, canApproveCreative } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import {
  useUgcConsents,
  useCreateUgcConsent,
  useUpdateUgcConsent,
  useDeleteUgcConsent,
  isConsentValid,
  type CreateUgcConsentInput,
  type UgcUsageConsent,
} from '@/hooks/use-ugc-consents';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

type ValidFilter = 'all' | 'valid' | 'expired';
type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; consent: UgcUsageConsent };

export default function UgcConsentsPage() {
  const { data: me } = useMe();
  const canEdit = canOperate(me?.role);
  const canDelete = canApproveCreative(me?.role);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ValidFilter>('all');
  const onlyValid = filter === 'all' ? undefined : filter === 'valid';
  const consents = useUgcConsents({ page, limit: 20, onlyValid });
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="UGC 사용 동의"
        description="고객/반려견 사진 사용 동의 기록. 광고 자산 게시 직전 만료/범위 검증의 근거."
        action={
          canEdit ? (
            <button
              type="button"
              onClick={() => setMode({ kind: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              동의 등록
            </button>
          ) : null
        }
      />

      {/* 18 lock #4 표면 — 정책 안내 */}
      <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          <strong>18 lock #4 정책:</strong> 동의가 등록되지 않았거나 만료된 자산은 광고로 게시할 수
          없습니다. SkuAdEligibility Gate 가 게시 직전 검증합니다. 삭제는 법적 증빙 보호를 위해
          OWNER/ADMIN 만 가능합니다.
        </p>
      </div>

      <fieldset className="flex flex-wrap items-center gap-2 rounded-lg border bg-white dark:bg-slate-900 p-3">
        <legend className="sr-only">유효 상태 필터</legend>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400" aria-hidden>유효 상태:</span>
        {(['all', 'valid', 'expired'] as ValidFilter[]).map((f) => {
          const label = f === 'all' ? '전체' : f === 'valid' ? '유효' : '만료';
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
        <ConsentForm
          initial={mode.kind === 'edit' ? mode.consent : undefined}
          onClose={() => setMode({ kind: 'closed' })}
        />
      )}

      {consents.isLoading ? (
        <LoadingView />
      ) : consents.isError ? (
        <ErrorView error={consents.error} onRetry={() => void consents.refetch()} />
      ) : !consents.data || consents.data.items.length === 0 ? (
        <EmptyView label="등록된 동의 기록이 없습니다." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white dark:bg-slate-900">
            <table className="w-full text-sm">
              <caption className="sr-only">UGC 동의 목록</caption>
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">자산 식별자</th>
                  <th scope="col" className="px-3 py-2 text-left">유효 상태</th>
                  <th scope="col" className="px-3 py-2 text-left">동의일</th>
                  <th scope="col" className="px-3 py-2 text-left">만료일</th>
                  <th scope="col" className="px-3 py-2 text-left">동의 메타</th>
                  {(canEdit || canDelete) && (
                    <th scope="col" className="px-3 py-2 text-right">액션</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {consents.data.items.map((c) => {
                  const valid = isConsentValid(c);
                  return (
                    <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <td className="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-200">
                        {c.assetRef ?? '—'}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] ${
                            valid
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {valid ? '유효' : '만료'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {new Date(c.grantedAt).toLocaleString('ko-KR')}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {c.expiresAt ? new Date(c.expiresAt).toLocaleString('ko-KR') : '무기한'}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {Object.keys(c.consent ?? {}).length === 0
                          ? '—'
                          : `${Object.keys(c.consent).length}개 키`}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && valid && (
                              <button
                                type="button"
                                onClick={() => setRevokeId(c.id)}
                                aria-label="동의 만료(취소)"
                                title="동의 만료(취소)"
                                className="rounded p-1.5 text-amber-600 hover:bg-amber-50"
                              >
                                <XCircle className="h-4 w-4" aria-hidden />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setMode({ kind: 'edit', consent: c })}
                                aria-label={`UGC 동의 ${c.id.slice(0, 8)} 수정`}
                                className="rounded p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-4 w-4" aria-hidden />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                aria-label={`UGC 동의 ${c.id.slice(0, 8)} 삭제`}
                                title="삭제 (OWNER/ADMIN)"
                                className="rounded p-1.5 text-red-500 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={consents.data.page} totalPages={consents.data.totalPages} onPageChange={setPage} />
          <p className="text-xs text-slate-400" aria-live="polite">
            전체 {consents.data.total.toLocaleString('ko-KR')}건
          </p>
        </>
      )}

      {confirmDeleteId && canDelete && (
        <DeleteConfirm id={confirmDeleteId} onClose={() => setConfirmDeleteId(null)} />
      )}
      {revokeId && canEdit && (
        <RevokeConfirm id={revokeId} onClose={() => setRevokeId(null)} />
      )}
    </div>
  );
}

function ConsentForm({
  initial,
  onClose,
}: {
  initial?: UgcUsageConsent;
  onClose: () => void;
}) {
  const isEdit = Boolean(initial);
  const [assetRef, setAssetRef] = useState(initial?.assetRef ?? '');
  const [consentText, setConsentText] = useState(
    initial?.consent ? JSON.stringify(initial.consent, null, 2) : '{}',
  );
  // datetime-local 호환을 위해 'YYYY-MM-DDTHH:mm' 형식 유지.
  const [expiresLocal, setExpiresLocal] = useState(
    initial?.expiresAt ? toLocalInput(initial.expiresAt) : '',
  );
  const [noExpiry, setNoExpiry] = useState(initial ? initial.expiresAt === null : false);
  const [formError, setFormError] = useState<string | null>(null);

  const create = useCreateUgcConsent();
  const update = useUpdateUgcConsent();
  const isPending = create.isPending || update.isPending;
  const apiError = create.error ?? update.error;

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError(null);
    let consent: Record<string, unknown>;
    try {
      const parsed = JSON.parse(consentText || '{}') as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setFormError('동의 메타는 JSON 객체여야 합니다.');
        return;
      }
      consent = parsed as Record<string, unknown>;
    } catch {
      setFormError('동의 메타의 JSON 형식이 올바르지 않습니다.');
      return;
    }
    let expiresAt: string | null | undefined;
    if (noExpiry) {
      expiresAt = null;
    } else if (expiresLocal) {
      const d = new Date(expiresLocal);
      if (Number.isNaN(d.getTime())) {
        setFormError('만료일이 유효한 날짜가 아닙니다.');
        return;
      }
      expiresAt = d.toISOString();
    } else if (isEdit) {
      // 수정 모드에서 입력을 비웠다면 변경 의도 없음.
      expiresAt = undefined;
    } else {
      // 신규에서 미입력 = BE default(null, 무기한).
      expiresAt = undefined;
    }
    const body: CreateUgcConsentInput = {
      consent,
      assetRef: assetRef.trim() ? assetRef.trim() : null,
      ...(expiresAt !== undefined ? { expiresAt } : {}),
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
      aria-label={isEdit ? '동의 수정' : '동의 등록'}
      className="space-y-3 rounded-lg border border-primary/40 bg-indigo-50/30 p-4"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="uc-asset-ref" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          자산 식별자 (선택)
        </label>
        <input
          id="uc-asset-ref"
          type="text"
          value={assetRef}
          onChange={(e) => setAssetRef(e.target.value)}
          placeholder="광고 자산 ID 또는 외부 URL"
          maxLength={200}
          className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="uc-consent" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          동의 메타 (JSON 객체) — 컨벤션: {'{'} source, scope, contact, signature, ... {'}'}
        </label>
        <textarea
          id="uc-consent"
          value={consentText}
          onChange={(e) => setConsentText(e.target.value)}
          rows={6}
          className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none"
          placeholder='{"source": "고객 직접 제공", "scope": ["광고", "콘텐츠"], "contact": "...", "signature": "..."}'
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="uc-expires" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            만료일시 (선택)
          </label>
          <input
            id="uc-expires"
            type="datetime-local"
            value={expiresLocal}
            disabled={noExpiry}
            onChange={(e) => setExpiresLocal(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none disabled:bg-slate-100 dark:bg-slate-700"
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={noExpiry}
              onChange={(e) => {
                setNoExpiry(e.target.checked);
                if (e.target.checked) setExpiresLocal('');
              }}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
            />
            무기한 (만료 없음)
          </label>
        </div>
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
          {isPending ? '저장 중…' : isEdit ? '수정' : '등록'}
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

function RevokeConfirm({ id, onClose }: { id: string; onClose: () => void }) {
  // 취소(만료) — expiresAt 을 지금으로 설정. 기록은 보존, 다음 광고 게이트가 자동 차단.
  const update = useUpdateUgcConsent();
  return (
    <div
      role="alertdialog"
      aria-labelledby="uc-revoke-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl">
        <h3 id="uc-revoke-heading" className="text-base font-semibold text-slate-800 dark:text-slate-100">
          동의 만료 (취소)
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          만료일을 현재 시각으로 설정하여 즉시 무효 처리합니다. 기록은 법적 증빙을 위해 그대로
          보존되며, 다음 광고 게시 검증 시 자동으로 차단됩니다.
        </p>
        {update.error && (
          <p role="alert" className="mt-2 text-xs text-red-700">
            {toErrorMessage(update.error)}
          </p>
        )}
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={update.isPending}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() =>
              update.mutate(
                { id, body: { expiresAt: new Date().toISOString() } },
                { onSuccess: () => onClose() },
              )
            }
            disabled={update.isPending}
            className="rounded-md bg-amber-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:bg-slate-300"
          >
            {update.isPending ? '처리 중…' : '만료 확정'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DeleteConfirm({ id, onClose }: { id: string; onClose: () => void }) {
  const del = useDeleteUgcConsent();
  return (
    <div
      role="alertdialog"
      aria-labelledby="uc-del-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl">
        <h3 id="uc-del-heading" className="text-base font-semibold text-slate-800 dark:text-slate-100">
          동의 기록 삭제
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          <strong className="text-red-700">주의:</strong> 동의 기록은 권리 보유의 법적 증빙입니다.
          삭제 시 추후 권리 분쟁이 발생해도 이 동의를 근거로 방어할 수 없습니다. 일반적으로는
          &quot;만료(취소)&quot; 처리를 권장합니다.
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
            className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:bg-slate-300"
          >
            {del.isPending ? '삭제 중…' : '삭제 확정'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** ISO datetime → 'YYYY-MM-DDTHH:mm' (datetime-local 호환). 로컬 타임존 기준. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
