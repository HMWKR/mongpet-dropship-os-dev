'use client';

/**
 * 알림 규칙 — R12 P1-12 확장 (김하은).
 *
 * 변경사항:
 *   - RuleForm 분리 → src/components/notification-rules/rule-form.tsx (5 이벤트 select, 3 채널 select,
 *     테스트 발화 버튼 시뮬레이션).
 *   - 활성 룰 카드 그리드 + 비활성 룰 회색 처리 (사용자 명시 그대로).
 *   - 발화 히스토리 placeholder (별 PR 의제 — backend notifier 도입 후 활성).
 *
 * 정합:
 *  - BE 쓰기 OPERATOR_ROLES. FE 도 동일 — canOperate(role) 로 신규/수정/삭제 액션 가시.
 *  - VIEWER 는 조회만(액션 버튼 미노출). 호출이 새어도 BE 403.
 *  - config 는 자유 JSONB — UI 는 채널별 placeholder 안내 + JSON 검증.
 */
import { useState } from 'react';
import { History, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import {
  useNotificationRules,
  useDeleteNotificationRule,
  type NotificationRule,
} from '@/hooks/use-notification-rules';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { RuleForm } from '@/components/notification-rules/rule-form';

type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; rule: NotificationRule };

/** 5 이벤트 라벨 매핑 — 카드 표시용. RuleForm 의 EVENT_OPTIONS 와 정합. */
const EVENT_LABEL: Record<string, string> = {
  PRICE_CHANGED: '가격 변동',
  STOCK_LOW: '재고 부족',
  NEW_CANDIDATE: '신규 후보',
  RIGHTS_APPROVED: '권리 클리어 승격',
  EXPORT_FAILED: 'Export 실패',
};

/** 3 채널 라벨 — 카드 표시용. */
const CHANNEL_LABEL: Record<string, string> = {
  SLACK: '슬랙',
  EMAIL: '이메일',
  WEBHOOK: '웹훅',
};

export default function NotificationRulesPage() {
  const { data: me } = useMe();
  const canEdit = canOperate(me?.role);
  const [page, setPage] = useState(1);
  const rules = useNotificationRules({ page, limit: 20 });
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="알림 규칙"
        description="5종 이벤트(가격 변동/재고 부족/신규 후보/권리 클리어/Export 실패) 를 슬랙·이메일·웹훅 3채널로 라우팅합니다."
        action={
          canEdit ? (
            <button
              type="button"
              onClick={() => setMode({ kind: 'create' })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 규칙
            </button>
          ) : null
        }
      />

      {mode.kind !== 'closed' && (
        <RuleForm
          initial={mode.kind === 'edit' ? mode.rule : undefined}
          onClose={() => setMode({ kind: 'closed' })}
        />
      )}

      {rules.isLoading ? (
        <LoadingView />
      ) : rules.isError ? (
        <ErrorView error={rules.error} onRetry={() => void rules.refetch()} />
      ) : !rules.data || rules.data.items.length === 0 ? (
        <EmptyView label="등록된 알림 규칙이 없습니다." />
      ) : (
        <>
          {/* 활성 룰 카드 그리드 (사용자 명시) — 비활성은 회색 처리. */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rules.data.items.map((r) => (
              <RuleCard
                key={r.id}
                rule={r}
                canEdit={canEdit}
                onEdit={() => setMode({ kind: 'edit', rule: r })}
                onDelete={() => setConfirmDeleteId(r.id)}
              />
            ))}
          </div>

          <Pagination
            page={rules.data.page}
            totalPages={rules.data.totalPages}
            onPageChange={setPage}
          />
          <p className="text-xs text-slate-400" aria-live="polite">
            전체 {rules.data.total.toLocaleString('ko-KR')}건
          </p>
        </>
      )}

      {/* 발화 히스토리 placeholder — 별 PR 의제 (자기합리화 0, 명시 placeholder) */}
      <section
        aria-label="발화 히스토리"
        className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-4"
      >
        <div className="flex items-start gap-3">
          <History className="mt-0.5 h-5 w-5 flex-shrink-0 text-slate-400" aria-hidden />
          <div className="text-sm text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-700 dark:text-slate-200">발화 히스토리 (별 PR 의제)</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              알림 룰이 실제로 발화한 이벤트의 시간순 히스토리는 BE notifier 서비스가 도입된 후
              활성화됩니다. 현재 라운드(R12)에서는 룰 CRUD + 테스트 발화 시뮬레이션만 제공합니다.
              발화 이벤트가 누적되면 본 영역에 카드 리스트로 표시될 예정입니다.
            </p>
          </div>
        </div>
      </section>

      {confirmDeleteId && canEdit && (
        <DeleteConfirm id={confirmDeleteId} onClose={() => setConfirmDeleteId(null)} />
      )}
    </div>
  );
}

// ─── 룰 카드 (활성 그리드 + 비활성 회색) ─────────────────────────────────────

interface RuleCardProps {
  rule: NotificationRule;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

function RuleCard({ rule, canEdit, onEdit, onDelete }: RuleCardProps) {
  const eventLabel = EVENT_LABEL[rule.event] ?? rule.event;
  const channelLabel = CHANNEL_LABEL[rule.channel] ?? rule.channel;
  const configKeyCount = Object.keys(rule.config ?? {}).length;

  // 비활성 룰은 회색 톤 — 사용자 명시 "비활성 룰은 회색"
  const containerTone = rule.isActive
    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-primary/40'
    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 opacity-75';
  const headingTone = rule.isActive ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400';

  return (
    <article
      className={`rounded-lg border p-4 shadow-sm transition-colors ${containerTone}`}
      aria-label={`알림 규칙: ${eventLabel} → ${channelLabel}`}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className={`text-sm font-semibold ${headingTone}`}>{eventLabel}</h3>
          <p className="font-mono text-[11px] text-slate-400">{rule.event}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            rule.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-500 dark:text-slate-400'
          }`}
        >
          {rule.isActive ? '활성' : '비활성'}
        </span>
      </div>

      <dl className="space-y-1 text-xs">
        <div className="flex justify-between">
          <dt className="text-slate-500 dark:text-slate-400">채널</dt>
          <dd className="font-medium text-slate-700 dark:text-slate-200">{channelLabel}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500 dark:text-slate-400">설정 키</dt>
          <dd className="font-mono text-slate-600 dark:text-slate-300">
            {configKeyCount === 0 ? '—' : `${configKeyCount}개`}
          </dd>
        </div>
        <div className="flex justify-between border-t pt-1">
          <dt className="text-slate-500 dark:text-slate-400">생성</dt>
          <dd className="text-[10px] text-slate-400">
            {new Date(rule.createdAt).toLocaleDateString('ko-KR')}
          </dd>
        </div>
      </dl>

      {canEdit && (
        <div className="mt-3 flex items-center justify-end gap-1 border-t pt-2">
          <button
            type="button"
            onClick={onEdit}
            aria-label={`${eventLabel} 규칙 수정`}
            className="inline-flex min-h-11 items-center gap-1 rounded p-1.5 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            수정
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`${eventLabel} 규칙 삭제`}
            className="inline-flex min-h-11 items-center gap-1 rounded p-1.5 text-xs text-red-500 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            삭제
          </button>
        </div>
      )}
    </article>
  );
}

// ─── 삭제 확인 (인라인 모달) ─────────────────────────────────────────────────

function DeleteConfirm({ id, onClose }: { id: string; onClose: () => void }) {
  const del = useDeleteNotificationRule();
  return (
    <div
      role="alertdialog"
      aria-labelledby="nr-del-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl">
        <h3 id="nr-del-heading" className="text-base font-semibold text-slate-800 dark:text-slate-100">
          알림 규칙 삭제
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          이 규칙을 삭제하면 해당 이벤트의 알림이 더 이상 전송되지 않습니다. 되돌릴 수 없습니다.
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
