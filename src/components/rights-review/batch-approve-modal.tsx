'use client';

/**
 * BatchApproveModal — R12 P1-9 권리 일괄 승격 모달 (김하은).
 *
 * 사용 분기:
 *   1) 다중 선택 + "선택 일괄 승격" → mode='batch', candidateIds: [...]
 *   2) 단건 카드 "권리 클리어" 버튼 → mode='single', candidateId: string
 *
 * 모달 구조 (모든 경로 동일 UX):
 *   - 헤더: 대상 후보 수 또는 후보명
 *   - target 라디오 3개 (image/description/both) — 사용자 명시 그대로
 *   - 사유 textarea (필수, 최소 4자) — 빈 사유 차단 + 한국어 안내
 *   - 푸터: 취소 / 승격 확정 (mutation pending 상태)
 *   - 에러 메시지 role=alert
 *
 * 접근성:
 *   - role="dialog" aria-modal="true" + ESC 닫기 + body scroll lock
 *   - 첫 진입 시 라디오 그룹에 자동 focus (운영자 키보드 흐름)
 *   - 사유 textarea 에 aria-required, 빈 사유 시 aria-invalid + 메시지
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useApproveRights, useBatchApproveRights } from '@/hooks/use-rights-review';
import { useRightsEvidenceList } from '@/hooks/use-rights-evidence';
import { toErrorMessage } from '@/lib/error-message';
import { RightsEvidenceForm } from '@/components/rights-review/rights-evidence-form';
import { RightsEvidenceList } from '@/components/rights-review/rights-evidence-list';

type Target = 'image' | 'description' | 'both';

type Mode =
  | { kind: 'single'; candidateId: string; candidateTitle: string }
  | { kind: 'batch'; candidateIds: string[] };

interface Props {
  mode: Mode;
  onClose: () => void;
  /** 성공 후 콜백 (선택 정리 등). */
  onSuccess?: () => void;
}

const MIN_REASON_LENGTH = 4;

export function BatchApproveModal({ mode, onClose, onSuccess }: Props) {
  const [target, setTarget] = useState<Target>('both');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const approveSingle = useApproveRights();
  const approveBatch = useBatchApproveRights();
  const isPending = approveSingle.isPending || approveBatch.isPending;
  const apiError = approveSingle.error ?? approveBatch.error;

  // R19-4 — single 모드에서만 증빙 목록 조회 (batch 는 N건 후보 — 각각의 증빙은 별 화면).
  const singleCandidateId = mode.kind === 'single' ? mode.candidateId : undefined;
  const evidenceQuery = useRightsEvidenceList(
    { candidateId: singleCandidateId ?? '', page: 1, limit: 50 },
    { enabled: Boolean(singleCandidateId) },
  );
  const evidenceCount = evidenceQuery.data?.items.length ?? 0;

  // ESC 닫기 + body scroll lock (comparison-panel.tsx 패턴 정합)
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

    const trimmedReason = reason.trim();
    if (trimmedReason.length < MIN_REASON_LENGTH) {
      setFormError(`검수 사유를 ${MIN_REASON_LENGTH}자 이상 입력해 주세요.`);
      return;
    }

    const onDone = () => {
      onSuccess?.();
      onClose();
    };

    if (mode.kind === 'single') {
      approveSingle.mutate(
        { candidateId: mode.candidateId, body: { reason: trimmedReason, target } },
        { onSuccess: onDone },
      );
    } else {
      approveBatch.mutate(
        { candidateIds: mode.candidateIds, reason: trimmedReason, target },
        { onSuccess: onDone },
      );
    }
  };

  const headingId = 'rights-approve-heading';
  const targetCount = mode.kind === 'batch' ? mode.candidateIds.length : 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <form
        onSubmit={onSubmit}
        className="max-h-screen w-full max-w-2xl overflow-y-auto rounded-lg bg-white dark:bg-slate-900 p-5 shadow-xl"
      >
        {/* 헤더 */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden />
            <h3 id={headingId} className="text-base font-semibold text-slate-800 dark:text-slate-100">
              {mode.kind === 'batch'
                ? `권리 일괄 승격 (${targetCount}건)`
                : '권리 클리어'}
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

        {/* 대상 안내 */}
        {mode.kind === 'single' && (
          <p className="mb-3 rounded-md bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-800 dark:text-slate-100">{mode.candidateTitle}</span> 후보의 권리를
            CLEAR 로 승격합니다.
          </p>
        )}
        {mode.kind === 'batch' && (
          <p className="mb-3 rounded-md bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            선택한 <span className="font-semibold text-slate-800 dark:text-slate-100">{targetCount}</span>건의 권리를
            CLEAR 로 일괄 승격합니다. 트랜잭션 중 일부 실패 시 BE 가 부분 성공/실패를 보고합니다.
          </p>
        )}

        {/* target 라디오 */}
        <fieldset className="mb-4 space-y-2">
          <legend className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            승격 대상 권리
          </legend>
          <label
            className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 ${
              target === 'image'
                ? 'border-primary bg-primary/5'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <input
              type="radio"
              name="rights-target"
              value="image"
              checked={target === 'image'}
              onChange={() => setTarget('image')}
              className="mt-0.5 h-4 w-4 text-primary focus:ring-primary"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">이미지 권리만</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                상품 사진 사용권 확인 — 광고 이미지 게시 가능.
              </p>
            </div>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 ${
              target === 'description'
                ? 'border-primary bg-primary/5'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <input
              type="radio"
              name="rights-target"
              value="description"
              checked={target === 'description'}
              onChange={() => setTarget('description')}
              className="mt-0.5 h-4 w-4 text-primary focus:ring-primary"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">상세설명(카피) 권리만</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                상품 설명 카피 사용권 확인 — 광고 카피 생성 가능.
              </p>
            </div>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 ${
              target === 'both'
                ? 'border-primary bg-primary/5'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <input
              type="radio"
              name="rights-target"
              value="both"
              checked={target === 'both'}
              onChange={() => setTarget('both')}
              className="mt-0.5 h-4 w-4 text-primary focus:ring-primary"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">둘 다 (이미지 + 상세설명)</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                두 권리 모두 CLEAR — 광고 게이트 전체 통과.
              </p>
            </div>
          </label>
        </fieldset>

        {/* 사유 */}
        <div className="mb-3">
          <label
            htmlFor="approve-reason"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            검수 사유 <span className="text-red-600">*</span>
          </label>
          <textarea
            id="approve-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 도매처 라이선스 계약 확인 완료, 운영자 검수 통과"
            rows={3}
            required
            aria-required="true"
            aria-invalid={formError ? 'true' : undefined}
            className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            사유는 AuditLog 에 보존됩니다. 운영 감사 추적 정책상 명확한 근거를 기재해 주세요.
            {mode.kind === 'single' && (
              <>
                {' '}
                <span className="text-amber-700">
                  증빙 첨부는 분쟁 archive 보존에 유리합니다.
                </span>
              </>
            )}
          </p>
        </div>

        {/* R19-4 — single 모드에서만 증빙 자료 통합. batch 는 N건 후보별 화면 분리. */}
        {mode.kind === 'single' && (
          <div className="mb-4 space-y-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                권리 증빙 자료
                {evidenceCount > 0 && (
                  <span className="ml-1.5 inline-flex items-center rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {evidenceCount}건 첨부됨
                  </span>
                )}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">PicDefense / DMCA Defense Kit</span>
            </div>

            <RightsEvidenceList candidateId={mode.candidateId} />

            <RightsEvidenceForm candidateId={mode.candidateId} />
          </div>
        )}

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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:bg-slate-300"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden />
            {isPending ? '승격 중…' : '승격 확정'}
          </button>
        </div>
      </form>
    </div>
  );
}
