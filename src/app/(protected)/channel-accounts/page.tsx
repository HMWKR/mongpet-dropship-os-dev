'use client';

/**
 * 채널 계정 — 발행 채널(Instagram/Threads/Blog/MANUAL_EXPORT) 자격증명 관리.
 *
 * 보안 정합:
 *  - BE 쓰기 APPROVER_ROLES(OWNER/ADMIN). 본 페이지 자체를 APPROVER+ 만 진입 가능.
 *  - VIEWER/OPERATOR: 대시보드 안내 + 사이드바 자체에서도 노출 안 됨(sidebar 가드).
 *  - BE 응답에서 credentials 값은 '[REDACTED]'. 키 이름만 노출 — FE 표시도 키 목록만.
 *  - 18 lock #6 정합: MVP 수동 Export — isActive=false 가 기본. APPROVER 가 명시 활성화 시점에만 true.
 */
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, ShieldAlert } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canApproveCreative } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import {
  useChannelAccounts,
  useCreateChannelAccount,
  useUpdateChannelAccount,
  useDeleteChannelAccount,
  type ChannelAccount,
  type ChannelType,
  type CreateChannelAccountInput,
} from '@/hooks/use-channel-accounts';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';

type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; account: ChannelAccount };

const CHANNEL_TYPES: ChannelType[] = ['INSTAGRAM', 'THREADS', 'BLOG', 'MANUAL_EXPORT'];

export default function ChannelAccountsPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canView = canApproveCreative(me?.role);
  const [page, setPage] = useState(1);
  const accounts = useChannelAccounts({ page, limit: 20 }, canView);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (meLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="채널 계정" />
        <LoadingView />
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="space-y-6">
        <PageHeader title="채널 계정" description="OWNER/ADMIN 권한이 있는 운영자만 열람할 수 있습니다." />
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-5"
        >
          <p className="text-sm text-amber-900">
            채널 계정은 Instagram/Threads/Blog 등 외부 발행 채널의 자격증명을 보관합니다. 자격증명 노출
            방지를 위해 OWNER/ADMIN 등급만 접근할 수 있습니다.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-amber-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-amber-900 hover:bg-amber-100"
          >
            대시보드로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="채널 계정"
        description="Instagram/Threads/Blog/수동 Export — 발행 자격증명. 보안상 응답값은 마스킹됩니다."
        action={
          <button
            type="button"
            onClick={() => setMode({ kind: 'create' })}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" aria-hidden />
            신규 채널
          </button>
        }
      />

      <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          서버 응답의 자격증명 값은 <code className="rounded bg-white dark:bg-slate-900 px-1 py-0.5">[REDACTED]</code> 로
          마스킹됩니다. 평문은 저장 직후 외부로 표시되지 않으며 DB·서버 환경에서만 사용됩니다.
        </p>
      </div>

      {mode.kind !== 'closed' && (
        <AccountForm
          initial={mode.kind === 'edit' ? mode.account : undefined}
          onClose={() => setMode({ kind: 'closed' })}
        />
      )}

      {accounts.isLoading ? (
        <LoadingView />
      ) : accounts.isError ? (
        <ErrorView error={accounts.error} onRetry={() => void accounts.refetch()} />
      ) : !accounts.data || accounts.data.items.length === 0 ? (
        <EmptyView label="등록된 채널 계정이 없습니다." />
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {accounts.data.items.map((a) => (
              <li key={a.id} className="rounded-lg border bg-white dark:bg-slate-900 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{a.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">{a.type}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                      a.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {a.isActive ? '활성' : '비활성'}
                  </span>
                </div>
                <div className="mt-3">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">자격증명 키 (값 마스킹)</p>
                  {Object.keys(a.credentials ?? {}).length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">등록된 키 없음</p>
                  ) : (
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {Object.keys(a.credentials).map((k) => (
                        <li
                          key={k}
                          className="rounded bg-slate-100 dark:bg-slate-700 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          {k}: [REDACTED]
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[11px] text-slate-400">
                    {new Date(a.createdAt).toLocaleString('ko-KR')}
                  </p>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMode({ kind: 'edit', account: a })}
                      aria-label={`채널 계정 ${a.name ?? a.id.slice(0, 8)} 수정`}
                      className="rounded p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(a.id)}
                      aria-label={`채널 계정 ${a.name ?? a.id.slice(0, 8)} 삭제`}
                      className="rounded p-1.5 text-red-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={accounts.data.page} totalPages={accounts.data.totalPages} onPageChange={setPage} />
          <p className="text-xs text-slate-400" aria-live="polite">
            전체 {accounts.data.total.toLocaleString('ko-KR')}건
          </p>
        </>
      )}

      {confirmDeleteId && (
        <DeleteConfirm id={confirmDeleteId} onClose={() => setConfirmDeleteId(null)} />
      )}
    </div>
  );
}

function AccountForm({
  initial,
  onClose,
}: {
  initial?: ChannelAccount;
  onClose: () => void;
}) {
  const isEdit = Boolean(initial);
  const [type, setType] = useState<ChannelType>(initial?.type ?? 'INSTAGRAM');
  const [name, setName] = useState(initial?.name ?? '');
  // 수정 시 BE 가 응답을 [REDACTED] 로 마스킹하므로 기존 값을 그대로 PATCH 하면 평문이 덮어쓰이는 문제 발생.
  // 따라서 credentials 는 항상 빈 텍스트로 시작 — 수정 시 비워두면 PATCH 본문에서 제외하여 기존 값 보존.
  const [credentialsText, setCredentialsText] = useState('');
  const [isActive, setIsActive] = useState(initial?.isActive ?? false);
  const [formError, setFormError] = useState<string | null>(null);

  const create = useCreateChannelAccount();
  const update = useUpdateChannelAccount();
  const isPending = create.isPending || update.isPending;
  const apiError = create.error ?? update.error;

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('채널 이름을 입력해 주세요.');
      return;
    }
    let credentials: Record<string, unknown> | undefined;
    const credentialsTextTrim = credentialsText.trim();
    if (credentialsTextTrim) {
      try {
        const parsed = JSON.parse(credentialsTextTrim) as unknown;
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          setFormError('자격증명은 JSON 객체(예: {"accessToken": "..."}) 여야 합니다.');
          return;
        }
        credentials = parsed as Record<string, unknown>;
      } catch {
        setFormError('자격증명의 JSON 형식이 올바르지 않습니다.');
        return;
      }
    } else if (!isEdit) {
      // 신규 작성 시 빈 자격증명은 허용(나중에 PATCH 로 채울 수 있음) — BE 가 빈 객체 default.
      credentials = {};
    }
    const body: CreateChannelAccountInput = {
      type,
      name: trimmedName,
      ...(credentials !== undefined ? { credentials } : {}),
      isActive,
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
      aria-label={isEdit ? '채널 계정 수정' : '채널 계정 신규'}
      className="space-y-3 rounded-lg border border-primary/40 bg-indigo-50/30 p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="ca-type" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            채널 종류
          </label>
          <select
            id="ca-type"
            value={type}
            onChange={(e) => setType(e.target.value as ChannelType)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          >
            {CHANNEL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="ca-name" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            채널 이름
          </label>
          <input
            id="ca-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: MongPet 공식 인스타"
            maxLength={200}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="ca-credentials" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          자격증명 (JSON 객체){isEdit ? ' — 비워두면 기존 값 유지' : ''}
        </label>
        <textarea
          id="ca-credentials"
          value={credentialsText}
          onChange={(e) => setCredentialsText(e.target.value)}
          rows={5}
          autoComplete="off"
          spellCheck={false}
          className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none"
          placeholder='{"accessToken": "...", "businessAccountId": "..."}'
        />
        <p className="text-[11px] text-amber-700">
          입력한 평문은 서버에만 저장됩니다. 등록 후 응답값은 항상 마스킹되어 표시됩니다.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <input
          id="ca-active"
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
        />
        <label htmlFor="ca-active" className="text-sm text-slate-700 dark:text-slate-200">
          활성 (18 lock #6 정합: MVP는 기본 비활성, API 자동 발행 도입 후 활성화)
        </label>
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
  const del = useDeleteChannelAccount();
  return (
    <div
      role="alertdialog"
      aria-labelledby="ca-del-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl">
        <h3 id="ca-del-heading" className="text-base font-semibold text-slate-800 dark:text-slate-100">
          채널 계정 삭제
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          채널을 삭제해도 이미 발행된 포스트 기록은 보존됩니다(채널 link 만 끊김). 자격증명은 즉시 제거됩니다.
          되돌릴 수 없습니다.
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
