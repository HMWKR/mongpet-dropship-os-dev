'use client';

/**
 * InspireModal — R14-FE NEW-3 영감 매핑 모달 (김하은).
 *
 * 광고 카드의 "Creative Brief 영감으로 추가" 버튼 → 본 모달 → POST /:id/inspire.
 *
 * 모달 구조:
 *   - targetType select 3분기 (candidate / creative_brief / creative_asset)
 *   - targetId 입력 (UUID, BE z.string().uuid() 강제)
 *   - reason textarea (선택, max 2000자 — BE 한도와 정합)
 *   - 푸터: 취소 / 매핑 확정 (mutation pending 상태)
 *   - 에러 메시지 role=alert
 *
 * 접근성 (BatchApproveModal 패턴 정합):
 *   - role="dialog" aria-modal="true" + ESC 닫기 + body scroll lock
 *   - 첫 진입 시 select 에 자동 focus
 *   - 사유 textarea aria-required="false" + 글자수 카운터
 *
 * UUID 정규식 — BE Zod z.string().uuid() 와 동일한 RFC 4122 형식.
 * FE 1차 차단 후 BE 가 최종 검증 (방어적 이중 가드).
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useInspireAd } from '@/hooks/use-ads-spy';
import { toErrorMessage } from '@/lib/error-message';
import type { AdInspirationTargetType, ExternalAdSnapshot } from '@/types';

interface Props {
  /** 영감 매핑 대상 광고. */
  ad: ExternalAdSnapshot;
  onClose: () => void;
  /** 성공 후 콜백 (토스트 등). */
  onSuccess?: () => void;
}

const TARGET_OPTIONS: ReadonlyArray<{
  value: AdInspirationTargetType;
  label: string;
  description: string;
}> = [
  {
    value: 'creative_brief',
    label: 'Creative Brief',
    description: '광고 → 새 콘텐츠 브리프 영감 매핑. 가장 흔한 케이스.',
  },
  {
    value: 'candidate',
    label: '소싱 후보 (Candidate)',
    description: '광고 → 도매 후보 영감. 광고가 후보 발굴 의사결정에 기여한 흔적.',
  },
  {
    value: 'creative_asset',
    label: 'Creative Asset',
    description: '광고 → 이미 생성된 자산. 자산 메타에 영감 출처 기록.',
  },
] as const;

/** RFC 4122 UUID 정규식 (BE z.string().uuid() 정합). */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_REASON_LENGTH = 2000;

export function InspireModal({ ad, onClose, onSuccess }: Props) {
  const [targetType, setTargetType] = useState<AdInspirationTargetType>('creative_brief');
  const [targetId, setTargetId] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const inspire = useInspireAd();
  const isPending = inspire.isPending;
  const apiError = inspire.error;

  // ESC 닫기 + body scroll lock (BatchApproveModal 패턴 정합)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, isPending]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTargetId = targetId.trim();
    if (!UUID_PATTERN.test(trimmedTargetId)) {
      setFormError('대상 ID 는 UUID 형식이어야 합니다. (예: 8자리-4자리-4자리-4자리-12자리)');
      return;
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length > MAX_REASON_LENGTH) {
      setFormError(`사유는 ${MAX_REASON_LENGTH}자 이내로 입력해 주세요.`);
      return;
    }

    inspire.mutate(
      {
        adSnapshotId: ad.id,
        body: {
          targetType,
          targetId: trimmedTargetId,
          reason: trimmedReason.length > 0 ? trimmedReason : undefined,
        },
      },
      {
        onSuccess: () => {
          onSuccess?.();
          onClose();
        },
      },
    );
  };

  const headingId = 'inspire-modal-heading';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-lg rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl"
      >
        {/* 헤더 */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" aria-hidden />
            <h3 id={headingId} className="text-base font-semibold text-slate-800 dark:text-slate-100">
              영감 매핑
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            aria-label="모달 닫기"
            className="min-h-11 min-w-11 rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 disabled:cursor-not-allowed"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* 대상 광고 안내 */}
        <p className="mb-4 rounded-md bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-100">{ad.advertiserName}</span> ·{' '}
          {ad.source} 광고를 매핑합니다.
        </p>

        {/* targetType select */}
        <fieldset className="mb-4 space-y-2">
          <legend className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">매핑 대상 타입</legend>
          {TARGET_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 ${
                targetType === opt.value
                  ? 'border-primary bg-primary/5'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <input
                type="radio"
                name="target-type"
                value={opt.value}
                checked={targetType === opt.value}
                onChange={() => setTargetType(opt.value)}
                className="mt-0.5 h-4 w-4 text-primary focus:ring-primary"
              />
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{opt.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.description}</p>
              </div>
            </label>
          ))}
        </fieldset>

        {/* targetId 입력 */}
        <div className="mb-3">
          <label
            htmlFor="inspire-target-id"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            대상 ID (UUID) <span className="text-red-600">*</span>
          </label>
          <input
            id="inspire-target-id"
            type="text"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            placeholder="예: 8400e29b-41d4-a716-4466-554400000000"
            required
            aria-required="true"
            aria-invalid={formError && formError.includes('UUID') ? 'true' : undefined}
            className="w-full rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            매핑할 자원의 UUID (후보 / 브리프 / 자산). 상세 페이지 URL 에서 복사하세요.
          </p>
        </div>

        {/* 사유 */}
        <div className="mb-3">
          <label
            htmlFor="inspire-reason"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            매핑 사유 (선택)
          </label>
          <textarea
            id="inspire-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 광고 카피 톤이 유사. velocityScore 0.85 로 유망."
            rows={3}
            maxLength={MAX_REASON_LENGTH}
            className="w-full rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>매핑 의도 메모. AuditLog 에 보존됩니다.</span>
            <span aria-live="polite" className="tabular-nums">
              {reason.length} / {MAX_REASON_LENGTH}
            </span>
          </p>
        </div>

        {/* 에러 */}
        {formError && (
          <p role="alert" className="mb-3 text-xs text-red-700">
            {formError}
          </p>
        )}
        {apiError && (
          <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            {toErrorMessage(apiError)}
          </p>
        )}

        {/* 푸터 */}
        <div className="flex items-center justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:bg-slate-300"
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            {isPending ? '매핑 중…' : '영감 매핑'}
          </button>
        </div>
      </form>
    </div>
  );
}
