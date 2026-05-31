'use client';

/**
 * New Run 폼 — 키워드/카테고리/마진율/가격범위/플랫폼 → POST /api/sourcing-runs.
 *
 * CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   기존: useState 6개 + 수동 검증 + 인라인 transform.
 *   변경: RHF + zodResolver(NewRunFormSchema) — 검증 룰 명시 SSoT.
 *     - %→0~1 변환, 쉼표 구분 categoryPath 파싱은 onSubmit transform 단계.
 *     - register/handleSubmit/formState 활용.
 *
 * categoryPath 는 쉼표 구분 입력(예: DOG,APPAREL,WINTER). targetMarginRate 는 % 입력 → 0~1 변환.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { PRODUCT_KIND_LABELS, PRODUCT_KIND_TIER, type ProductKindCode } from '@shared/types/connector-contract';
import { useCreateSourcingRun } from '@/hooks/use-sourcing';
import { toErrorMessage } from '@/lib/error-message';

type Platform = 'DOMEGGOOK' | 'OWNERCLAN';

// CR-fix S5-1 — 폼 입력 스키마 (DOM input 단위 string + %, post-submit 변환).
//
// D-Z-CIG-016 fix (2026-05-26, Z-10 HIGH) — marginPct input 제거 (소싱 단계 부적합).
//   이전: marginPct 가 소싱 폼에 노출 → 판매 시점 결정 (판매가 - 공급가 - 수수료) 영역과 혼동.
//   fix : marginPct 제거 + BE default 0.4 (40%) 자동 적용. 운영자는 /candidates 마진 시뮬레이션에서 검토.
// D-Z-CIG-017b (2026-05-26, Z-11 HIGH) — categoryPath input 자체 부적합.
//   이전: 자유 텍스트 → 도매매/오너클랜 카테고리 enum 통합 정합 정합 안 됨.
//   fix : optional + helper text 강화 — 빈 값 가능, 키워드만으로 검색 가능. 별 PR 에서 플랫폼별 dropdown.
const formSchema = z
  .object({
    keyword: z.string().trim().max(200).optional(),
    categoryPath: z.string().trim().max(200).optional(), // Z-11: optional 강제 (자유 입력)
    minPrice: z.string().optional(),
    maxPrice: z.string().optional(),
    platforms: z.array(z.enum(['DOMEGGOOK', 'OWNERCLAN'])).min(1, '최소 1개 플랫폼 선택'),
    // Z-19 fix (2026-05-26) — D-Z-CIG-020 결과 개수 (limit) 신규.
    //   default 50 (어댑터 정합), max 200. 운영자가 한 sourcing run 의 회수 부하 조절 가능.
    limit: z.number().int().min(1).max(200).default(50),
    // R37 Phase B 4차 (송민호 + 황지원 + 김하은, 2026-05-27) — F3 dedupe 옵션.
    //   true 시 신규 sourcing 결과에서 이전 sourceProductId 매칭 후보 자동 제외 (workspace 전역).
    dedupe: z.boolean().default(false),
    // R41-C Phase 2 (송민호 + 김하은 + 신예진, 2026-05-27) — species 분기 영역.
    //   DOG (default): 강아지 카테고리 (13_04_04 사료 등) + "강아지" prefix
    //   CAT: 고양이 카테고리 (13_04_10 사료 등) + "고양이" prefix
    //   BOTH: ca 부재 + "반려" prefix (도매꾹 single category 제약)
    species: z.enum(['DOG', 'CAT', 'BOTH']).default('DOG'),
    // 권리/판매 URL 사전 필터 4종 (사장 2026-05-31) — 소싱 시점 후보 진입 전 필터. localStorage 영속.
    requireImageRights: z.boolean().default(false),
    requireDescriptionRights: z.boolean().default(false),
    requireCopyRights: z.boolean().default(false),
    requireSourceUrl: z.boolean().default(false),
  })
  // Z-28 fix (2026-05-26) — D-Z-CIG-011/014 키워드 또는 카테고리 최소 1개 require.
  //   이전: keyword + categoryPath 양쪽 optional → 빈 입력 sourcing run → "(키워드 없음)" 13/17 결함.
  //   fix : superRefine 으로 cross-field 검증. 둘 다 비어있으면 keyword 영역에 error 표시.
  .superRefine((val, ctx) => {
    const hasKeyword = (val.keyword?.trim().length ?? 0) > 0;
    const hasCategory = (val.categoryPath?.trim().length ?? 0) > 0;
    if (!hasKeyword && !hasCategory) {
      ctx.addIssue({
        path: ['keyword'],
        code: z.ZodIssueCode.custom,
        message: '검색 키워드 또는 카테고리 중 1개 이상 입력 필수',
      });
    }
  });
type FormValues = z.infer<typeof formSchema>;

// 권리/판매 URL 필터 localStorage 키 + 필드 타입 (선택이 다음 소싱에도 유지되도록 영속).
const RIGHTS_FILTER_KEY = 'mongpet-sourcing-new-run-rights-filters';
type RightsFilterField =
  | 'requireImageRights'
  | 'requireDescriptionRights'
  | 'requireCopyRights'
  | 'requireSourceUrl';

export function NewRunForm({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const router = useRouter();
  const create = useCreateSourcingRun();

  // R41-K (송민호 + 김하은 + 신예진, 2026-05-27) — Progressive Disclosure 적용.
  //   토스 simplicity4 "Design that needs no explanation" 정합:
  //   1단계 (기본): keyword + category + species — 처음부터 항상 노출
  //   2단계 (고급): 가격 + 플랫폼 + 결과 개수 + 중복 제외 — collapse 로 숨김
  const [showAdvanced, setShowAdvanced] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      keyword: '',
      // R37 (2026-05-27) — Z-11 변경: 자유 텍스트 input → 카테고리 dropdown 10 (default 비움).
      categoryPath: '',
      minPrice: '',
      maxPrice: '',
      platforms: ['DOMEGGOOK', 'OWNERCLAN'],
      // Z-19 (2026-05-26) — 결과 개수 default 50.
      limit: 50,
      // R37 Phase B 4차 — F3 dedupe default false (시각 배지 영속).
      dedupe: false,
      // R41-C Phase 2 — species default DOG (18-lock #1 펫 종합 영역 중 강아지 우선).
      species: 'DOG',
      // 권리/판매 URL 사전 필터 — default false (mount 시 localStorage 로 마지막 선택 복원).
      requireImageRights: false,
      requireDescriptionRights: false,
      requireCopyRights: false,
      requireSourceUrl: false,
    },
    mode: 'onBlur',
  });

  const platforms = watch('platforms');

  const togglePlatform = (p: Platform) => {
    const next = platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p];
    setValue('platforms', next, { shouldDirty: true, shouldValidate: true });
  };

  // 권리/판매 URL 필터 영속 (사장 2026-05-31) — 선택이 다음 소싱에도 유지되도록 localStorage.
  const reqImage = watch('requireImageRights');
  const reqDesc = watch('requireDescriptionRights');
  const reqCopy = watch('requireCopyRights');
  const reqUrl = watch('requireSourceUrl');
  // 저장 effect 가 mount 초기값(false)으로 localStorage 를 덮어쓰지 않도록 첫 실행 skip (복원 clobber race 방지).
  const skipFirstRightsSaveRef = useRef(true);
  // mount 시 마지막 선택 복원 (SSR 가드 + try-catch).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(RIGHTS_FILTER_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<Record<RightsFilterField, boolean>>;
      if (typeof saved.requireImageRights === 'boolean') setValue('requireImageRights', saved.requireImageRights);
      if (typeof saved.requireDescriptionRights === 'boolean')
        setValue('requireDescriptionRights', saved.requireDescriptionRights);
      if (typeof saved.requireCopyRights === 'boolean') setValue('requireCopyRights', saved.requireCopyRights);
      if (typeof saved.requireSourceUrl === 'boolean') setValue('requireSourceUrl', saved.requireSourceUrl);
    } catch {
      // 손상된 저장값 무시 (기본값 유지).
    }
  }, [setValue]);
  // 변경 시 저장 (primitive deps → 안정, setItem idempotent).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    // 첫 실행(mount)은 skip — 복원(load) 전 초기값 false 로 저장값을 덮어쓰는 race 방지.
    if (skipFirstRightsSaveRef.current) {
      skipFirstRightsSaveRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(
        RIGHTS_FILTER_KEY,
        JSON.stringify({
          requireImageRights: reqImage,
          requireDescriptionRights: reqDesc,
          requireCopyRights: reqCopy,
          requireSourceUrl: reqUrl,
        }),
      );
    } catch {
      // 저장 실패는 UX 비차단.
    }
  }, [reqImage, reqDesc, reqCopy, reqUrl]);

  const onSubmit = handleSubmit((values) => {
    // R37 Phase B 4차 — categoryPath 단일 dropdown 값 → 1-element array (BE searchIntent.categoryPath 정합).
    const category = values.categoryPath?.trim();
    const categories = category ? [category] : undefined;
    create.mutate(
      {
        workspaceId,
        searchIntent: {
          keyword: values.keyword?.trim() || undefined,
          categoryPath: categories,
          // Z-19 (2026-05-26) — 결과 개수 BE 전달.
          limit: values.limit,
          // R41-C Phase 2 — species 영역 BE 전달.
          species: values.species,
          // 권리/판매 URL 사전 필터 (사장 2026-05-31) — true 인 것만 전송 (BE 미설정=false).
          requireImageRights: values.requireImageRights || undefined,
          requireDescriptionRights: values.requireDescriptionRights || undefined,
          requireCopyRights: values.requireCopyRights || undefined,
          requireSourceUrl: values.requireSourceUrl || undefined,
        },
        businessConditions: {
          // Z-10 (2026-05-26) — marginPct UI 제거. BE default 0.4 자동 적용.
          //   운영자 검토는 /candidates 마진 시뮬레이션 영역에서 진행 (판매 시점 결정).
          targetMarginRate: 0.4,
          minSupplyPrice: values.minPrice ? Number(values.minPrice) : undefined,
          maxSupplyPrice: values.maxPrice ? Number(values.maxPrice) : undefined,
        },
        platforms: values.platforms.length ? values.platforms : ['DOMEGGOOK', 'OWNERCLAN'],
        // R37 Phase B 4차 — F3 dedupe 옵션 BE 전달.
        dedupe: values.dedupe,
      },
      {
        onSuccess: (run) => {
          onDone();
          router.push(`/sourcing/${run.id}`);
        },
      },
    );
  });

  // R37 Phase B 4차 — 카테고리 10 옵션 (PRODUCT_KIND_LABELS SSoT).
  const categoryOptions = (Object.entries(PRODUCT_KIND_LABELS) as [ProductKindCode, string][]).map(
    ([value, label]) => ({ value, label, tier: PRODUCT_KIND_TIER[value] }),
  );

  const inputCls =
    'w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
  const errCls = 'text-xs text-red-700 mt-1';

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border bg-white dark:bg-slate-900 p-5" aria-busy={isSubmitting || create.isPending}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="keyword" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            검색 키워드
          </label>
          <input
            id="keyword"
            {...register('keyword')}
            placeholder="예: 강아지 패딩"
            className={inputCls}
          />
          {errors.keyword && <p className={errCls} role="alert">{errors.keyword.message}</p>}
        </div>
        <div>
          {/* R40-P0-1 (R39-S1, 신예진 + 김하은, 2026-05-27) — 토스 "Design that needs no explanation" 정합:
              label 간소화 (subtext 제거) + helper 제거 (option 자체로 P0/P1/P2 직관 영속). */}
          <label htmlFor="category" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            카테고리
          </label>
          <select
            id="category"
            {...register('categoryPath')}
            className={inputCls}
          >
            <option value="">전체 (키워드만 검색)</option>
            {categoryOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {errors.categoryPath && <p className={errCls} role="alert">{errors.categoryPath.message}</p>}
        </div>
        {/* R41-C Phase 2 (송민호 + 김하은 + 신예진, 2026-05-27) — species 분기 radio.
            토스 "Design that needs no explanation" 정합: label 자체로 직관 (강아지/고양이/반려).
            BOTH=반려 영역은 도매꾹 single category 제약으로 ca 부재 + kw 영역만 영속. */}
        <div className="sm:col-span-2">
          <fieldset>
            <legend className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">
              반려동물 종류
            </legend>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="반려동물 종류">
              {([
                { value: 'DOG', label: '강아지' },
                { value: 'CAT', label: '고양이' },
                { value: 'BOTH', label: '반려 (전체)' },
              ] as const).map((opt) => (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-md border bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-primary has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:checked]:text-primary"
                >
                  <input
                    type="radio"
                    value={opt.value}
                    {...register('species')}
                    className="h-4 w-4 cursor-pointer accent-primary"
                    aria-label={opt.label}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </div>

      {/* R41-K (송민호 + 김하은 + 신예진, 2026-05-27) — Progressive Disclosure 적용.
          토스 simplicity4 "Design that needs no explanation" 정합:
          1단계 기본 = keyword + category + species (항상 노출되는 필수 입력).
          2단계 고급 (advanced collapse) = 가격 + 플랫폼 + 결과 개수 + 중복 제외.
          default 접힘 상태 (showAdvanced=false) — 사용자가 필요 시에만 펼쳐서 사용. */}
      <button
        type="button"
        onClick={() => setShowAdvanced(!showAdvanced)}
        className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        aria-expanded={showAdvanced}
        aria-controls="advanced-options"
      >
        <span>고급 옵션</span>
        {showAdvanced ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
      </button>

      {showAdvanced && (
        <div id="advanced-options" className="space-y-4">
          {/* Z-10 fix (2026-05-26) — 마진율 input 제거. 판매 시점 결정 (판매가-공급가-수수료) → /candidates 검토. */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              {/* Z-27 fix (2026-05-26) — D-Z-CIG-018 가격 단위 "(원)" 명시. */}
              <label htmlFor="minPrice" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
                최소 공급가 (원)
              </label>
              <input
                id="minPrice"
                type="number"
                min={0}
                {...register('minPrice')}
                className={inputCls}
                placeholder="예: 5000"
              />
            </div>
            <div>
              <label htmlFor="maxPrice" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
                최대 공급가 (원)
              </label>
              <input
                id="maxPrice"
                type="number"
                min={0}
                {...register('maxPrice')}
                className={inputCls}
                placeholder="예: 50000"
              />
            </div>
          </div>
          {/* Z-19 fix (2026-05-26) — D-Z-CIG-020 결과 개수 (limit) dropdown. */}
          <div>
            <label htmlFor="limit" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              결과 개수
            </label>
            <select
              id="limit"
              {...register('limit', { valueAsNumber: true })}
              className={inputCls}
            >
              <option value={10}>10건</option>
              <option value={25}>25건</option>
              <option value={50}>50건 (권장)</option>
              <option value={100}>100건</option>
              <option value={200}>200건 (대량)</option>
            </select>
          </div>

          <fieldset>
            <legend className="mb-1 text-sm font-medium text-slate-700 dark:text-slate-200">도매 플랫폼</legend>
            <div className="flex gap-4">
              {(['DOMEGGOOK', 'OWNERCLAN'] as Platform[]).map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={platforms.includes(p)}
                    onChange={() => togglePlatform(p)}
                  />
                  {p === 'DOMEGGOOK' ? '도매매' : '오너클랜'}
                </label>
              ))}
            </div>
            {errors.platforms && <p className={errCls} role="alert">{errors.platforms.message}</p>}
          </fieldset>

          {/* R37 Phase B 4차 — F3 dedupe 옵션 체크박스 (김하은 + 황지원). */}
          <fieldset className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
            <legend className="px-1 text-sm font-medium text-slate-700 dark:text-slate-200">
              중복 제외
            </legend>
            <label className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                {...register('dedupe')}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <div className="flex-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  이전에 본 상품 자동 제외
                </span>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  체크 시 신규 결과만. 해제 시 시각 배지로 표시.
                </p>
              </div>
            </label>
          </fieldset>

          {/* 권리/판매 URL 사전 필터 (사장 2026-05-31) — 소싱 시점 후보 진입 전 필터. 선택은 다음 소싱에도 유지. */}
          <fieldset className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
            <legend className="px-1 text-sm font-medium text-slate-700 dark:text-slate-200">
              권리 / 판매 사전 필터
            </legend>
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
              체크한 조건을 만족하는 상품만 소싱 단계에서 후보로 수집합니다. 선택은 다음 소싱에도 유지됩니다.
            </p>
            <div className="space-y-2">
              {(
                [
                  { name: 'requireImageRights', label: '이미지 권리 확인됨만', note: null },
                  { name: 'requireSourceUrl', label: '판매 URL 있는 것만', note: null },
                  {
                    name: 'requireDescriptionRights',
                    label: '상세설명 권리 확인됨만',
                    note: '도매 API 미제공 — 켜면 결과 0건일 수 있음 (소싱 후 권리검수에서 확정)',
                  },
                  {
                    name: 'requireCopyRights',
                    label: '카피 권리 확인됨만',
                    note: '도매 API 미제공 — 켜면 결과 0건일 수 있음 (소싱 후 권리검수에서 확정)',
                  },
                ] as const
              ).map((opt) => (
                <label key={opt.name} className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    {...register(opt.name)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <div className="flex-1">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{opt.label}</span>
                    {opt.note && (
                      <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-500">⚠ {opt.note}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      {create.isError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {toErrorMessage(create.error)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="rounded-md border px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={isSubmitting || create.isPending}
          className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-60"
        >
          {(isSubmitting || create.isPending) && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          소싱 실행
        </button>
      </div>
    </form>
  );
}
