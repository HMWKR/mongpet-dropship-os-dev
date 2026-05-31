'use client';

/**
 * BulkActionBar — HBA O1-B (2026-05-31). 후보 다중 선택 시 sticky 일괄 결정 바.
 *
 * 레퍼런스 차용(Retool/Eleken bulk-action 가이드): 선택이 생겼을 때만 노출 + 'N건 선택' 카운트.
 * 거절(파괴적 성격)은 사유 입력 + 확인 2단계, 승인/보류는 즉시 적용 (확인 피로 회피).
 * 권리 불명확(이미지/상세설명 != CLEAR) 포함 시 주의 문구 — 승인은 가능하나 광고는 SKU 적격 게이트 통과 후(18-lock #4).
 */
import { useState } from 'react';
import { Check, Clock, Loader2, X } from 'lucide-react';
import type { BulkDecisionAction } from '@/hooks/use-candidates';

interface Props {
  selectedCount: number;
  /** 선택 후보 중 권리 불명확(이미지 or 상세설명 != CLEAR) 건수 — 광고 부적격 주의 표시용. */
  unclearCount: number;
  pending: boolean;
  onDecision: (action: BulkDecisionAction, reason?: string) => void;
  onClear: () => void;
}

export function BulkActionBar({ selectedCount, unclearCount, pending, onDecision, onClear }: Props) {
  const [rejectMode, setRejectMode] = useState(false);
  const [reason, setReason] = useState('');

  if (selectedCount === 0) return null;

  const btn =
    'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-offset-1';

  return (
    <div
      className="sticky bottom-0 z-20 rounded-lg border bg-white dark:bg-slate-900 px-4 py-3 shadow-lg"
      role="region"
      aria-label="일괄 결정"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200" aria-live="polite">
          {selectedCount}건 선택
        </span>
        {unclearCount > 0 && (
          <span className="text-xs text-amber-700 dark:text-amber-400">
            ⚠ 권리 불명확 {unclearCount}건 포함 — 승인해도 광고는 SKU 적격 게이트 통과 후 가능 (18-lock #4)
          </span>
        )}

        {!rejectMode ? (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onDecision('approve')}
              disabled={pending}
              className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-600`}
            >
              <Check className="h-4 w-4" aria-hidden /> 승인
            </button>
            <button
              type="button"
              onClick={() => onDecision('hold')}
              disabled={pending}
              className={`${btn} bg-amber-600 text-white hover:bg-amber-700 focus:ring-amber-600`}
            >
              <Clock className="h-4 w-4" aria-hidden /> 보류
            </button>
            <button
              type="button"
              onClick={() => setRejectMode(true)}
              disabled={pending}
              className={`${btn} border border-red-300 bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-slate-800 focus:ring-red-600`}
            >
              <X className="h-4 w-4" aria-hidden /> 거절
            </button>
            <button
              type="button"
              onClick={onClear}
              disabled={pending}
              className={`${btn} border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 focus:ring-primary`}
            >
              선택 해제
            </button>
            {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden />}
          </div>
        ) : (
          <div className="ml-auto flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="거절 사유 (선택 입력)"
              aria-label="일괄 거절 사유"
              className="min-h-11 min-w-0 flex-1 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => {
                onDecision('reject', reason.trim() || undefined);
                setRejectMode(false);
                setReason('');
              }}
              disabled={pending}
              className={`${btn} bg-red-600 text-white hover:bg-red-700 focus:ring-red-600`}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
              {selectedCount}건 거절 확인
            </button>
            <button
              type="button"
              onClick={() => {
                setRejectMode(false);
                setReason('');
              }}
              disabled={pending}
              className={`${btn} border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 focus:ring-primary`}
            >
              취소
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
