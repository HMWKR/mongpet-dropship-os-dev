'use client';

/**
 * SizeChartEditor — Stage 4-4 FE (R30 plan, 2026-05-25, fe-lead).
 *
 * candidate 상세 페이지에서 사이즈표 수동 오버라이드.
 *
 * 표시 영역: 현재 candidate.product.sizeChart 의 rows 표 노출.
 *   - 자동 매핑 (SupplierSizeMapping → Stage 4-2) 결과거나 운영자 수동 입력 결과.
 *   - 없으면 "사이즈표 미설정 — petfit 발행 시 BLOCKER 가능" 안내.
 *
 * 편집: OPERATOR+ 만. 모달 내부에서 rows 추가/삭제 + chest/neck/back/weight 입력 → PATCH /size-chart.
 *
 * petfit 정합: pipeline:494-499 chest 필수 → 모든 row 에 chest 입력 필수 (Zod + 클라이언트 검증).
 */
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2, Ruler } from 'lucide-react';
import { useCandidateSizeChart } from '@/hooks/use-candidates';
import { toErrorMessage } from '@/lib/error-message';
import type { SizeChart, SourcePlatformCode } from '@shared/types/connector-contract';
import { sizeChartFormSchema, type SizeChartFormInput } from '@shared/types/supplier-size-mapping-schema';
import { AppDialog } from '@/components/ui/dialog';
import { toast } from 'sonner';

// CR-fix MEGA-4 (frontend-review 2026-05-26, fe-lead) — SizeChartView 로컬 타입 제거.
//   petshop SSoT (shared/types/connector-contract.ts `SizeChart`) 직접 사용 → 형상 drift 컴파일러 감지.

// CR-fix B1-2 (frontend-review 2026-05-26, 신예진/강유나) — 도메인 라벨 사전.
//   영어 raw 토큰 (chest/neck/back) 을 운영자(40대 도매 사업자) 인지 가능한 한국어로 1차 표기,
//   API 정합용 영어는 괄호 보조 표시. petfit pipeline 정합 영어 키 (chest/neck/back/weightKg) 보존.
const SIZE_AXIS_LABELS = {
  chest: '가슴둘레',
  neck: '목둘레',
  back: '등길이',
  weightKgMin: '체중 최소',
  weightKgMax: '체중 최대',
} as const;

export function SizeChartEditor({
  candidateId,
  sizeChart,
  supplierPlatform,
  canEdit,
}: {
  candidateId: string;
  sizeChart?: SizeChart | null;
  /** R30 MEGA-5 (deep link) — 자동 매핑 등록 페이지 query param 시드용. */
  supplierPlatform?: SourcePlatformCode;
  canEdit: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const hasRows = sizeChart && sizeChart.rows && sizeChart.rows.length > 0;

  return (
    <section className="rounded-lg border bg-white dark:bg-slate-900 p-6 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <Ruler className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden />
          사이즈표 {sizeChart?.unit ? `(${sizeChart.unit})` : ''}
        </h3>
        {canEdit && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="text-xs text-blue-600 hover:text-blue-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 px-2 py-0.5"
            aria-label="사이즈표 편집"
          >
            {hasRows ? '편집' : '입력'}
          </button>
        )}
      </div>

      {!hasRows && (
        // CR-fix W1-6 (frontend-review 2026-05-26, 윤지아) — 정적 정책 안내는 role="status".
        //   페이지 진입 시 SR 가 즉시 alert 로 청취 안 함. WAI-ARIA 권고 (alert = 즉시 중요/실패만).
        // CR-fix B1-4 / MEGA-5 (신예진) — 자동 매핑 자산 발견성 복원.
        //   기존: "운영자 입력 권장" 만 → 300건/일 수동 입력 dark pattern.
        //   변경: 두 액션 분기 — (a) 본 후보만 수동 입력 (b) 공급사 default 등록 후 자동 매핑.
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-2"
        >
          <p className="font-medium">
            사이즈표 미설정 — petfit 발행 시 SIZE_AXIS_INSUFFICIENT BLOCKER 발생 가능.
          </p>
          {canEdit && (
            <p className="text-amber-700">
              조치 옵션:
              {' '}
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="underline hover:text-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-1"
              >
                본 후보만 수동 입력
              </button>
              {' '}또는{' '}
              <Link
                href={
                  supplierPlatform
                    ? `/supplier-size-mappings?supplierPlatform=${supplierPlatform}`
                    : '/supplier-size-mappings'
                }
                className="underline hover:text-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-1"
              >
                공급사 사이즈 default 등록 (자동 매핑)
              </Link>
            </p>
          )}
        </div>
      )}

      {hasRows && (
        // CR-fix W3-6 (윤지아) — table caption (SR 청취용 sr-only) + scope=row 첫 컬럼.
        // CR-fix B1-2 (신예진) — 도메인 한국어 라벨 + API 영어 키 괄호 보조 + unit 동적 (sizeChart!.unit).
        <table className="w-full text-xs">
          <caption className="sr-only">사이즈표 — 라벨별 가슴/목/등 둘레 + 체중 범위 ({sizeChart!.unit} 단위)</caption>
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th scope="col" className="text-left py-1">라벨</th>
              <th scope="col" className="text-right py-1">{SIZE_AXIS_LABELS.chest} (chest, {sizeChart!.unit})</th>
              <th scope="col" className="text-right py-1">{SIZE_AXIS_LABELS.neck} (neck)</th>
              <th scope="col" className="text-right py-1">{SIZE_AXIS_LABELS.back} (back)</th>
              <th scope="col" className="text-right py-1">체중 kg</th>
            </tr>
          </thead>
          <tbody>
            {sizeChart!.rows.map((r, i) => (
              // CR-fix W4-3/W5-3 — key 안정성: label + index 결합 (라벨 중복 안전, 인덱스 단독보다 안전).
              <tr key={`${r.label}-${i}`} className="border-t">
                <th scope="row" className="py-1.5 font-medium text-left">{r.label}</th>
                <td className="py-1.5 text-right">{r.chest ?? '—'}</td>
                <td className="py-1.5 text-right text-slate-600 dark:text-slate-300">{r.neck ?? '—'}</td>
                <td className="py-1.5 text-right text-slate-600 dark:text-slate-300">{r.back ?? '—'}</td>
                <td className="py-1.5 text-right text-slate-600 dark:text-slate-300">
                  {/* F12 (R30 code-review max, 2026-05-26) — only-Max case 추가 ('≤N' 표시). */}
                  {r.weightKgMin !== undefined && r.weightKgMax !== undefined
                    ? `${r.weightKgMin}~${r.weightKgMax}`
                    : r.weightKgMin !== undefined
                    ? `${r.weightKgMin}+`
                    : r.weightKgMax !== undefined
                    ? `≤${r.weightKgMax}`
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isEditing && canEdit && (
        <EditModal
          candidateId={candidateId}
          initial={hasRows ? sizeChart!.rows.map((r) => ({
            label: r.label,
            chest: r.chest ?? 0,
            neck: r.neck ?? null,
            back: r.back ?? null,
            weightKgMin: r.weightKgMin ?? null,
            weightKgMax: r.weightKgMax ?? null,
          })) : [
            { label: 'S', chest: 0, neck: null, back: null, weightKgMin: null, weightKgMax: null },
            { label: 'M', chest: 0, neck: null, back: null, weightKgMin: null, weightKgMax: null },
            { label: 'L', chest: 0, neck: null, back: null, weightKgMin: null, weightKgMax: null },
          ]}
          initialUnit={sizeChart?.unit ?? 'cm'}
          onClose={() => setIsEditing(false)}
        />
      )}
    </section>
  );
}

// CR-fix S5-1 EditModal (frontend-review 2026-05-26, 이서현 fe-lead):
//   기존: useState 5개 + rowRefs + pendingFocusRow + liveAnnounce + 수동 onSubmit 검증 (~110 LOC 보일러플레이트).
//   변경: useForm + useFieldArray + zodResolver(sizeChartFormSchema) — BE/FE Zod SSoT 공유.
//     - rows.append() / rows.remove() / rows.fields RHF 자동 관리 (stable key 자동, key={i} 결함 해소).
//     - mode: 'onBlur' — 입력 후 blur 시 검증, 사용자 입력 흐름 보호.
//     - errors.rows[i].chest.message 등 RHF 가 row 별 인라인 에러 자동 제공.
//     - 자동 unit 변경 confirm 은 register 의 onChange 콜백 또는 watch 활용.
function EditModal({
  candidateId,
  initial,
  initialUnit,
  onClose,
}: {
  candidateId: string;
  initial: SizeChartFormInput['rows'];
  initialUnit: string;
  onClose: () => void;
}) {
  const m = useCandidateSizeChart(candidateId);
  const [liveAnnounce, setLiveAnnounce] = useState<string>('');
  const [pendingFocusRow, setPendingFocusRow] = useState<number | null>(null);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<SizeChartFormInput>({
    resolver: zodResolver(sizeChartFormSchema),
    defaultValues: {
      unit: initialUnit,
      rows: initial,
      sourceConfidence: 1.0,
    },
    mode: 'onBlur',
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'rows',
  });

  const unit = watch('unit');

  // CR-fix B3-4 (윤지아) — 행 추가된 직후 첫 input 포커스 이동.
  useEffect(() => {
    if (pendingFocusRow !== null) {
      // RHF fields 갱신 후 DOM 업데이트 완료 시점에 포커스.
      // shouldFocus: true (append 옵션) 사용 가능하나 명시적 microtask + label input 으로 정밀 제어.
      queueMicrotask(() => {
        const el = document.getElementById(`sc-row-${pendingFocusRow}-label`);
        if (el instanceof HTMLInputElement) el.focus();
        setPendingFocusRow(null);
      });
    }
  }, [pendingFocusRow, fields.length]);

  function addRow() {
    append({ label: '', chest: 0, neck: null, back: null, weightKgMin: null, weightKgMax: null });
    setPendingFocusRow(fields.length); // 새 행 인덱스 = 현 길이.
    setLiveAnnounce(`${fields.length + 1}번째 행이 추가되었습니다`);
  }

  function removeRow(i: number) {
    const removedLabel = fields[i]?.label || `${i + 1}번 행`;
    remove(i);
    setLiveAnnounce(`${removedLabel} 행이 삭제되었습니다`);
  }

  // CR-fix W1-1 (신예진) — unit 변경 시 값 보존 confirm.
  function handleUnitChange(next: string) {
    const currentValues = watch('rows');
    const hasValues = currentValues.some(
      (r) => r.chest > 0 || (r.neck ?? 0) > 0 || (r.back ?? 0) > 0,
    );
    if (next !== unit && hasValues) {
      const ok = window.confirm(
        `단위를 ${unit} → ${next} 로 변경합니다.\n\n` +
          '입력된 숫자 값은 그대로 유지됩니다 (자동 환산 X).\n' +
          '실수로 변경한 경우 취소하고, 환산이 필요하면 직접 재입력하세요.',
      );
      if (!ok) return;
    }
    setValue('unit', next, { shouldDirty: true });
  }

  const onSubmit = handleSubmit(async (values) => {
    try {
      await m.mutateAsync({ sizeChart: values });
      // CR-fix W1-3 (신예진) — sonner toast 통합.
      toast.success('사이즈표가 저장되었습니다');
      onClose();
    } catch (err) {
      setError('root', { message: toErrorMessage(err) });
    }
  });

  async function onClear() {
    try {
      await m.mutateAsync({ sizeChart: null });
      toast.success('사이즈표가 제거되었습니다');
      onClose();
    } catch (err) {
      setError('root', { message: toErrorMessage(err) });
    }
  }

  return (
    // CR-fix MEGA-1 (frontend-review 2026-05-26, fe-lead) — raw div modal → AppDialog (Radix Dialog SSoT).
    //   해소되는 결함 누적: B3-1 Esc 닫기 / B3-2 focus trap / S4-7 body scroll lock /
    //   W3-1 aria-describedby / W3-7 aria-busy / S6-3 모달 우회 방어.
    //   Radix Dialog 가 Esc·focus trap·body scroll lock·Title/Description aria 모두 자동 처리.
    <AppDialog
      open={true}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="사이즈표 편집"
      description={`petfit pipeline 요구: 각 행에 ${SIZE_AXIS_LABELS.chest}(chest) 필수. 단위는 모든 행에 동일 적용됩니다.`}
      size="xl"
    >
      <form onSubmit={onSubmit} aria-busy={isSubmitting} className="space-y-4">
        {/* CR-fix B3-4 (윤지아) — 행 추가/삭제 SR 라이브 영역. visible 영역 영향 0. */}
        <div role="status" aria-live="polite" className="sr-only">{liveAnnounce}</div>
        <div className="flex items-center justify-end gap-2">
          <label htmlFor="size-chart-unit" className="text-xs text-slate-600 dark:text-slate-300">
            단위:
          </label>
          <select
            id="size-chart-unit"
            value={unit}
            onChange={(e) => handleUnitChange(e.target.value)}
            className="rounded border-slate-300 dark:border-slate-600 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            <option value="cm">cm</option>
            <option value="inch">inch</option>
          </select>
        </div>
        {errors.unit && <p className="text-xs text-red-700" role="alert">{errors.unit.message}</p>}
        {/* CR-fix B2-3 (강유나) — 모바일 6열 + w-20 고정 → overflow-x-auto 래핑 (375px viewport 대응). */}
        <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">사이즈표 편집 — 행 추가/삭제 + 라벨별 치수 입력</caption>
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th scope="col" className="text-left py-2">라벨</th>
              <th scope="col" className="text-right py-2">{SIZE_AXIS_LABELS.chest} (chest) *</th>
              <th scope="col" className="text-right py-2">{SIZE_AXIS_LABELS.neck} (neck)</th>
              <th scope="col" className="text-right py-2">{SIZE_AXIS_LABELS.back} (back)</th>
              <th scope="col" className="text-right py-2">체중 Min</th>
              <th scope="col" className="text-right py-2">체중 Max</th>
              <th scope="col" className="text-right py-2"><span className="sr-only">동작</span></th>
            </tr>
          </thead>
          <tbody>
            {fields.map((field, i) => {
              const rowErrs = errors.rows?.[i];
              return (
                // RHF useFieldArray 의 field.id 가 stable key — IME/focus drift 자동 해소 (W4-3/W5-3 정합).
                <tr key={field.id} className="border-t">
                  <td className="py-1.5">
                    <input
                      id={`sc-row-${i}-label`}
                      type="text"
                      {...register(`rows.${i}.label` as const)}
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs"
                      aria-label={`행 ${i + 1} 라벨`}
                      aria-invalid={rowErrs?.label ? 'true' : 'false'}
                    />
                    {rowErrs?.label && <p className="text-[10px] text-red-700">{rowErrs.label.message}</p>}
                  </td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      {...register(`rows.${i}.chest` as const, { valueAsNumber: true })}
                      required
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs text-right"
                      aria-label={`행 ${i + 1} chest`}
                      aria-invalid={rowErrs?.chest ? 'true' : 'false'}
                    />
                    {rowErrs?.chest && <p className="text-[10px] text-red-700">{rowErrs.chest.message}</p>}
                  </td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      {...register(`rows.${i}.neck` as const, { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs text-right"
                      aria-label={`행 ${i + 1} neck`}
                    />
                  </td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      {...register(`rows.${i}.back` as const, { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs text-right"
                      aria-label={`행 ${i + 1} back`}
                    />
                  </td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      {...register(`rows.${i}.weightKgMin` as const, { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs text-right"
                      aria-label={`행 ${i + 1} weight Min`}
                      aria-invalid={rowErrs?.weightKgMin ? 'true' : 'false'}
                    />
                    {rowErrs?.weightKgMin && <p className="text-[10px] text-red-700">{rowErrs.weightKgMin.message}</p>}
                  </td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      {...register(`rows.${i}.weightKgMax` as const, { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
                      className="w-20 rounded border-slate-300 dark:border-slate-600 text-xs text-right"
                      aria-label={`행 ${i + 1} weight Max`}
                    />
                  </td>
                  <td className="py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => removeRow(i)}
                      className="min-h-11 min-w-11 text-red-600 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1 rounded"
                      aria-label={`행 ${i + 1} 삭제`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {errors.rows && typeof errors.rows.message === 'string' && (
          <p className="text-xs text-red-700" role="alert">{errors.rows.message}</p>
        )}
        <button
          type="button"
          onClick={addRow}
          className="inline-flex min-h-11 items-center gap-1 text-xs text-blue-600 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 rounded"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          행 추가
        </button>
        {errors.root && <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{errors.root.message}</div>}
        <div className="flex justify-between gap-2 pt-2">
          <button
            type="button"
            onClick={onClear}
            disabled={isSubmitting}
            className="min-h-11 rounded-md border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1 disabled:opacity-50"
          >
            모두 제거
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-md border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-11 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 disabled:opacity-50"
            >
              {isSubmitting ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      </form>
    </AppDialog>
  );
}
