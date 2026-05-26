'use client';

/**
 * Supplier Size Mapping 관리 — Stage 4-3 FE (R30 plan, 2026-05-25, fe-lead).
 *
 * 목적: petfit pipeline:494-499 SIZE_AXIS_INSUFFICIENT BLOCKER 근본 fix.
 *   공급사 (DOMEGGOOK/OWNERCLAN/ONCH) × 사이즈 라벨 (S/M/L 등) 별 default 치수 1회 등록.
 *   이후 sourcing.ts createCandidateFromProduct 가 자동 매핑 → candidate.product.sizeChart 자동 채움.
 *
 * RBAC:
 *  - 페이지 진입:    OPERATOR+ (사이드바 가드 + 페이지 내부 안내).
 *  - 쓰기(POST/PATCH): OPERATOR+.
 *  - 삭제(DELETE):     APPROVER (OWNER/ADMIN) — 자동 매핑 일관성 영향.
 */
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2, Pencil, ShieldAlert } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { canApproveCreative, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import {
  useSizeMappings,
  useCreateSizeMapping,
  useUpdateSizeMapping,
  useDeleteSizeMapping,
  type SupplierSizeMapping,
  type CreateSizeMappingInput,
} from '@/hooks/use-supplier-size-mappings';
import type { SourcePlatformCode } from '@shared/types/connector-contract';
import { createSupplierSizeMappingSchema } from '@shared/types/supplier-size-mapping-schema';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { AppDialog } from '@/components/ui/dialog';
import { toast } from 'sonner';

type Mode = { kind: 'closed' } | { kind: 'create'; defaultPlatform?: SourcePlatformCode } | { kind: 'edit'; mapping: SupplierSizeMapping };

// F8 정합 (R30 code-review max, 2026-05-26) — BE 5종 (DOMEGGOOK/OWNERCLAN/ONCH/DIRECT/OTHER) 전부 노출.
// CR-fix MEGA-4/S5-3 (frontend-review 2026-05-26, fe-lead) — petshop SSoT (SourcePlatformCode) 직접 사용.
const PLATFORMS: SourcePlatformCode[] = ['DOMEGGOOK', 'OWNERCLAN', 'ONCH', 'DIRECT', 'OTHER'];

// CR-fix B1-2 (신예진/강유나) — 운영자(40대 도매 사업자) 인지 가능한 한국어 라벨 + API 키 괄호 보조.
const PLATFORM_LABELS: Record<SourcePlatformCode, string> = {
  DOMEGGOOK: '도매꾹 (DOMEGGOOK)',
  OWNERCLAN: '오너클랜 (OWNERCLAN)',
  ONCH: '온채널 (ONCH)',
  DIRECT: '직거래 (DIRECT)',
  OTHER: '기타 (OTHER)',
};

const SIZE_AXIS_LABELS = {
  chest: '가슴둘레',
  neck: '목둘레',
  back: '등길이',
} as const;

export default function SupplierSizeMappingsPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canWrite = canOperate(me?.role); // OPERATOR+ 쓰기
  const canDelete = canApproveCreative(me?.role); // APPROVER (OWNER/ADMIN) 삭제

  // CR-fix MEGA-5 (신예진/이서현) — candidate 상세 페이지의 deep link query param 수신.
  //   ?supplierPlatform=DOMEGGOOK → 필터 자동 적용 + 신규 폼 default 시드.
  // CR-fix S1-4 (신예진) — query param 우선, 없으면 localStorage 마지막 선택값 복원.
  //   장기적: OWNERCLAN 5건 연속 입력 시 매번 DOMEGGOOK 리셋 회피.
  const searchParams = useSearchParams();
  const platformParam = searchParams.get('supplierPlatform');
  const initialFilter: SourcePlatformCode | undefined =
    platformParam && (PLATFORMS as readonly string[]).includes(platformParam)
      ? (platformParam as SourcePlatformCode)
      : undefined;

  const [page, setPage] = useState(1);
  // CR-fix W1-7 (신예진) — 공급사 필터 (훅이 이미 supplierPlatform query 지원, UI 만 연결).
  // CR-fix S1-4 (신예진) — localStorage 복원은 mount 후 useEffect (SSR 안전).
  const [filterPlatform, setFilterPlatform] = useState<SourcePlatformCode | ''>(initialFilter ?? '');
  useEffect(() => {
    if (initialFilter) return; // query param 우선
    try {
      const stored = window.localStorage.getItem('supplier-mapping-last-platform');
      if (stored && (PLATFORMS as readonly string[]).includes(stored)) {
        setFilterPlatform(stored as SourcePlatformCode);
      }
    } catch {
      // localStorage 접근 실패 (시크릿 모드 등) — silent fallback.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mappings = useSizeMappings({
    page,
    limit: 20,
    ...(filterPlatform ? { supplierPlatform: filterPlatform } : {}),
  });
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // CR-fix MEGA-5 (이서현) — deep link 진입 시 신규 매핑 폼 자동 오픈 + default platform 시드.
  //   query param 'autoCreate=1' 명시 또는 supplierPlatform 단독 + 기존 매핑 없음 등 분기는 별 라운드 의제.
  //   본 라운드는 필터만 자동 적용. 운영자가 "신규 매핑" 버튼 클릭하면 default platform 사용.

  // F15 (R30 code-review max, 2026-05-26) — page clamp.
  //   delete 후 또는 외부 변동으로 totalPages 가 page 보다 작아질 때, EmptyView 가 가짜 "0건" 표시 회피.
  //   totalPages 가 1 미만이면 page=1 유지 (빈 상태 정상).
  useEffect(() => {
    const totalPages = mappings.data?.totalPages ?? 0;
    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [mappings.data?.totalPages, page]);

  if (meLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="공급사 사이즈 매핑" />
        <LoadingView />
      </div>
    );
  }

  if (!canWrite) {
    return (
      <div className="space-y-6">
        <PageHeader title="공급사 사이즈 매핑" />
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-700 mt-0.5" aria-hidden />
            <div>
              <h3 className="font-semibold text-amber-900">권한이 필요합니다</h3>
              <p className="text-sm text-amber-800 mt-1">
                공급사 사이즈 매핑은 OPERATOR 이상만 접근 가능합니다. 관리자에게 문의하세요.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="공급사 사이즈 매핑"
        description="공급사 × 사이즈 라벨 별 default 치수 등록. 신규 후보 영속 시 자동 매핑."
        action={
          mode.kind === 'closed' ? (
            <button
              type="button"
              // CR-fix MEGA-5 (이서현) — deep link 필터 platform 이 시드값. 사용자 직접 선택 가능.
              onClick={() => setMode({ kind: 'create', defaultPlatform: filterPlatform || undefined })}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 매핑
            </button>
          ) : undefined
        }
      />

      {/* CR-fix W1-7 (신예진) — 공급사 필터 select. useSizeMappings 훅이 이미 query 지원. */}
      <div className="flex items-center gap-3">
        <label className="text-sm text-slate-700 dark:text-slate-200" htmlFor="filter-supplier-platform">
          공급사 필터:
        </label>
        <select
          id="filter-supplier-platform"
          value={filterPlatform}
          onChange={(e) => {
            const next = e.target.value as SourcePlatformCode | '';
            setFilterPlatform(next);
            setPage(1);
            // CR-fix S1-4 — 마지막 선택값 영속 (다음 진입 시 복원).
            try {
              if (next) {
                window.localStorage.setItem('supplier-mapping-last-platform', next);
              } else {
                window.localStorage.removeItem('supplier-mapping-last-platform');
              }
            } catch {
              // silent
            }
          }}
          className="min-h-11 rounded-md border-slate-300 dark:border-slate-600 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
        >
          <option value="">전체</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>
          ))}
        </select>
      </div>

      {mode.kind !== 'closed' && (
        // F15 (R30 code-review max, 2026-05-26) — key 로 mode 전환 시 컴포넌트 인스턴스 재생성.
        //   같은 MappingForm 인스턴스가 edit→edit 전환 시 useState 가 이전 row 데이터 보존하여
        //   PATCH 시 wrong row 의 body 로 다른 row id 갱신하는 silent corruption 차단.
        // CR-fix W1-4 (신예진) — 모드 전환 시 폼으로 자동 스크롤 (모바일 시선 jump 보강).
        <div ref={(el) => { if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
          <MappingForm
            key={mode.kind === 'edit' ? `edit:${mode.mapping.id}` : 'create'}
            mode={mode}
            onClose={() => setMode({ kind: 'closed' })}
          />
        </div>
      )}

      <div className="rounded-lg border bg-white dark:bg-slate-900">
        {mappings.isLoading && <LoadingView />}
        {mappings.isError && <ErrorView error={mappings.error} />}
        {mappings.data && mappings.data.items.length === 0 && (
          <EmptyView label="등록된 매핑이 없습니다. 신규 매핑 버튼으로 시작하세요." />
        )}
        {mappings.data && mappings.data.items.length > 0 && (
          // CR-fix W3-6 (윤지아) — caption + scope=row 첫 컬럼 + B1-2 한국어 라벨 + S3-2 text-slate-500 dark:text-slate-400 → -600.
          // CR-fix W1-1 정합 잔여 (신예진) — 헤더 'cm' 하드코딩 제거. row 별 m.unit 동적 표시.
          <table className="w-full text-sm">
            <caption className="sr-only">공급사 사이즈 매핑 — 공급사·사이즈 라벨별 default 치수</caption>
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">공급사</th>
                <th scope="col" className="px-4 py-3 text-left font-medium">사이즈 라벨</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">{SIZE_AXIS_LABELS.chest} (chest)</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">{SIZE_AXIS_LABELS.neck} (neck)</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">{SIZE_AXIS_LABELS.back} (back)</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">단위</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">체중 (kg)</th>
                <th scope="col" className="px-4 py-3 text-right font-medium"><span className="sr-only">동작</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {mappings.data.items.map((m) => (
                <tr key={m.id}>
                  <th scope="row" className="px-4 py-3 font-medium text-left">{PLATFORM_LABELS[m.supplierPlatform as SourcePlatformCode] ?? m.supplierPlatform}</th>
                  <td className="px-4 py-3">{m.sizeLabel}</td>
                  <td className="px-4 py-3 text-right">{m.chest}</td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">{m.neck ?? '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">{m.back ?? '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300 font-mono text-xs">{m.unit}</td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">
                    {/* F12 (R30 code-review max, 2026-05-26) — only-Max case 추가 ('≤N' 표시). */}
                    {m.weightKgMin !== null && m.weightKgMax !== null
                      ? `${m.weightKgMin}~${m.weightKgMax}`
                      : m.weightKgMin !== null
                      ? `${m.weightKgMin}+`
                      : m.weightKgMax !== null
                      ? `≤${m.weightKgMax}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMode({ kind: 'edit', mapping: m })}
                        className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 px-1 py-0.5"
                        aria-label={`${m.sizeLabel} 수정`}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        수정
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(m.id)}
                          className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1 px-1 py-0.5"
                          aria-label={`${m.sizeLabel} 삭제`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          삭제
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {mappings.data && mappings.data.total > 20 && (
        <Pagination page={page} totalPages={mappings.data.totalPages} onPageChange={setPage} />
      )}

      {confirmDeleteId && (() => {
        const target = mappings.data?.items.find((m) => m.id === confirmDeleteId);
        return (
          <DeleteConfirm
            id={confirmDeleteId}
            mapping={target}
            onClose={() => setConfirmDeleteId(null)}
          />
        );
      })()}
    </div>
  );
}

// CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead) — RHF + zodResolver 마이그레이션.
//   기존: useState 8개 + 수동 검증 + dirty state 수동 추적 (~150 LOC 보일러플레이트).
//   변경: useForm + zodResolver(createSupplierSizeMappingSchema) → BE 와 동일 Zod SSoT 사용.
//     - register/handleSubmit/formState.{errors,isDirty,isSubmitting} 활용 (보일러플레이트 -60%).
//     - 필드별 onChange 부분 setter 제거 (RHF 가 자동 관리, 매 키스트로크 spread X).
//     - 검증 룰 BE/FE drift 0 (shared SSoT).
//     - blur 시점 검증 (mode: 'onBlur') — 사용자 입력 흐름 보호.
function MappingForm({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const isEdit = mode.kind === 'edit';
  const createM = useCreateSizeMapping();
  const updateM = useUpdateSizeMapping(isEdit ? mode.mapping.id : '');

  // CR-fix MEGA-5 (이서현) — create 모드에서 defaultPlatform (deep link query 시드).
  const defaultValues: CreateSizeMappingInput =
    mode.kind === 'edit'
      ? {
          supplierPlatform: mode.mapping.supplierPlatform,
          sizeLabel: mode.mapping.sizeLabel,
          chest: mode.mapping.chest,
          neck: mode.mapping.neck,
          back: mode.mapping.back,
          weightKgMin: mode.mapping.weightKgMin,
          weightKgMax: mode.mapping.weightKgMax,
          unit: mode.mapping.unit,
          notes: mode.mapping.notes,
        }
      : {
          supplierPlatform: mode.kind === 'create' && mode.defaultPlatform ? mode.defaultPlatform : 'DOMEGGOOK',
          sizeLabel: '',
          chest: 0,
          unit: 'cm',
        };

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
    setError,
  } = useForm<CreateSizeMappingInput>({
    resolver: zodResolver(createSupplierSizeMappingSchema),
    defaultValues,
    mode: 'onBlur',
  });

  function handleCancel() {
    // CR-fix B1-3 (신예진) — RHF isDirty 자동 추적 → confirm.
    if (isDirty && !window.confirm('저장하지 않은 변경 사항이 있습니다. 취소하시겠습니까?')) {
      return;
    }
    onClose();
  }

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (isEdit) {
        await updateM.mutateAsync(values);
        toast.success('매핑이 수정되었습니다');
      } else {
        await createM.mutateAsync(values);
        toast.success('신규 매핑이 저장되었습니다');
      }
      onClose();
    } catch (err) {
      // RHF setError root — 폼 상단 알림.
      setError('root', { message: toErrorMessage(err) });
    }
  });

  // 공통 input className (focus ring 정합).
  const inputCls =
    'w-full min-h-11 rounded-md border-slate-300 dark:border-slate-600 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1';
  const errCls = 'text-xs text-red-700 mt-1';

  return (
    <form onSubmit={onSubmit} className="rounded-lg border bg-white dark:bg-slate-900 p-6 space-y-4" aria-busy={isSubmitting}>
      <h3 className="text-lg font-semibold">{isEdit ? '매핑 수정' : '신규 매핑'}</h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <label htmlFor="mf-supplier-platform" className="block text-sm font-medium text-slate-700 dark:text-slate-200">공급사</label>
          <select
            id="mf-supplier-platform"
            {...register('supplierPlatform')}
            className={inputCls}
            aria-invalid={errors.supplierPlatform ? 'true' : 'false'}
          >
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>
            ))}
          </select>
          {errors.supplierPlatform && <p className={errCls} role="alert">{errors.supplierPlatform.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-size-label" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            사이즈 라벨 <span className="text-red-600" aria-hidden>*</span>
          </label>
          <input
            id="mf-size-label"
            type="text"
            {...register('sizeLabel')}
            aria-required="true"
            aria-invalid={errors.sizeLabel ? 'true' : 'false'}
            autoFocus
            maxLength={50}
            className={inputCls}
            placeholder="예: S, M, L, XL, 1호 등"
          />
          {errors.sizeLabel && <p className={errCls} role="alert">{errors.sizeLabel.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-chest" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            {SIZE_AXIS_LABELS.chest} (chest, cm) <span className="text-red-600" aria-hidden>*</span>
          </label>
          <input
            id="mf-chest"
            type="number"
            step="0.5"
            min="0.1"
            {...register('chest', { valueAsNumber: true })}
            aria-required="true"
            aria-invalid={errors.chest ? 'true' : 'false'}
            className={inputCls}
          />
          {errors.chest && <p className={errCls} role="alert">{errors.chest.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-neck" className="block text-sm font-medium text-slate-700 dark:text-slate-200">{SIZE_AXIS_LABELS.neck} (neck, cm, 선택)</label>
          <input
            id="mf-neck"
            type="number"
            step="0.5"
            min="0.1"
            {...register('neck', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
            aria-invalid={errors.neck ? 'true' : 'false'}
            className={inputCls}
          />
          {errors.neck && <p className={errCls} role="alert">{errors.neck.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-back" className="block text-sm font-medium text-slate-700 dark:text-slate-200">{SIZE_AXIS_LABELS.back} (back, cm, 선택)</label>
          <input
            id="mf-back"
            type="number"
            step="0.5"
            min="0.1"
            {...register('back', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
            aria-invalid={errors.back ? 'true' : 'false'}
            className={inputCls}
          />
          {errors.back && <p className={errCls} role="alert">{errors.back.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-weight-min" className="block text-sm font-medium text-slate-700 dark:text-slate-200">체중 Min (kg, 선택)</label>
          <input
            id="mf-weight-min"
            type="number"
            step="0.5"
            min="0.1"
            {...register('weightKgMin', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
            aria-invalid={errors.weightKgMin ? 'true' : 'false'}
            className={inputCls}
          />
          {errors.weightKgMin && <p className={errCls} role="alert">{errors.weightKgMin.message}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="mf-weight-max" className="block text-sm font-medium text-slate-700 dark:text-slate-200">체중 Max (kg, 선택)</label>
          <input
            id="mf-weight-max"
            type="number"
            step="0.5"
            min="0.1"
            {...register('weightKgMax', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
            aria-invalid={errors.weightKgMax ? 'true' : 'false'}
            className={inputCls}
          />
          {errors.weightKgMax && <p className={errCls} role="alert">{errors.weightKgMax.message}</p>}
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor="mf-notes" className="block text-sm font-medium text-slate-700 dark:text-slate-200">메모 (선택)</label>
        <textarea
          id="mf-notes"
          {...register('notes', { setValueAs: (v) => (v === '' || v === null ? null : v) })}
          maxLength={500}
          rows={2}
          className={inputCls}
          placeholder="예: 도매꾹은 호수 단위, 1호 ≈ chest 22cm"
        />
        {errors.notes && <p className={errCls} role="alert">{errors.notes.message}</p>}
      </div>
      {errors.root && <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{errors.root.message}</div>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={handleCancel}
          className="min-h-11 rounded-md border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-11 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isSubmitting ? '저장 중...' : isEdit ? '수정' : '저장'}
        </button>
      </div>
    </form>
  );
}

function DeleteConfirm({ id, mapping, onClose }: { id: string; mapping?: SupplierSizeMapping; onClose: () => void }) {
  const deleteM = useDeleteSizeMapping();
  const [error, setError] = useState<string | null>(null);

  async function onConfirm() {
    setError(null);
    try {
      await deleteM.mutateAsync(id);
      // CR-fix W1-3 (신예진) — sonner toast 통합 (기존 candidates ChannelVariantsEditor 패턴 정합).
      toast.success('매핑이 삭제되었습니다');
      onClose();
    } catch (err) {
      setError(toErrorMessage(err));
    }
  }

  // CR-fix W1-5 (신예진) — 영향 범위 명시 (어떤 매핑 / 기존/신규 후보 영향 분리).
  const targetLabel = mapping
    ? `${PLATFORM_LABELS[mapping.supplierPlatform as SourcePlatformCode] ?? mapping.supplierPlatform} × ${mapping.sizeLabel}`
    : '대상 매핑';

  return (
    // CR-fix MEGA-1 (이서현) — raw div → AppDialog (Radix Dialog SSoT, role="alertdialog").
    //   해소: B3-1 Esc / B3-2 focus trap / S4-7 body scroll lock / W3-1 describedby / S3-3 autoFocus.
    <AppDialog
      open={true}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="매핑 삭제 확인"
      tone="alert"
      size="md"
      showCloseButton={false}
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-700 dark:text-slate-200">
          <strong>{targetLabel}</strong> 매핑을 삭제하시겠습니까?
        </p>
        <ul className="text-xs text-slate-600 dark:text-slate-300 list-disc pl-5 space-y-1">
          <li>기존 후보의 사이즈표는 보존됩니다 (이미 영속된 product.sizeChart 유지).</li>
          <li>신규 후보부터 자동 매핑이 사라져 운영자 수동 입력이 필요합니다.</li>
          <li>petfit 발행 시 SIZE_AXIS_INSUFFICIENT BLOCKER 가능 — 동일 공급사 다른 라벨 매핑 영속 여부 확인 권장.</li>
        </ul>
      </div>
      {error && <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{error}</div>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="min-h-11 rounded-md border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={deleteM.isPending}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {deleteM.isPending ? '삭제 중...' : '삭제'}
        </button>
      </div>
    </AppDialog>
  );
}
