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
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2 } from 'lucide-react';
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

export function NewRunForm({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const router = useRouter();
  const create = useCreateSourcingRun();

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
    },
    mode: 'onBlur',
  });

  const platforms = watch('platforms');

  const togglePlatform = (p: Platform) => {
    const next = platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p];
    setValue('platforms', next, { shouldDirty: true, shouldValidate: true });
  };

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
    'w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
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
          <label htmlFor="category" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            카테고리{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              (R37 펫 종합 10 카테고리 — 18-lock #1 변경 정합)
            </span>
          </label>
          {/* R37 Phase B 4차 (김하은 + 황지원) — 자유 텍스트 → dropdown 10 (PRODUCT_KIND_LABELS SSoT).
              P0 (의류/하네스/리드줄/악세서리) + P1 (사료/간식/케어용품) + P2 (하우스/헬스/장난감) */}
          <select
            id="category"
            {...register('categoryPath')}
            className={inputCls}
            aria-describedby="category-helper"
          >
            <option value="">전체 카테고리 (키워드만 검색)</option>
            {categoryOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({c.value}, {c.tier})
              </option>
            ))}
          </select>
          <p id="category-helper" className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            P0 기존 4 (의류 중심) + P1/P2 신규 6 (사료/간식/케어/하우스/헬스/장난감). petshop SSoT 측 활성 후 dry-run 안전.
          </p>
          {errors.categoryPath && <p className={errCls} role="alert">{errors.categoryPath.message}</p>}
        </div>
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
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            정렬/품절 제외/이미지 의무 필터는 결과 회수 후 후보 페이지에서 적용 가능.
          </p>
        </div>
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
          중복 제외 옵션 (R37 F3)
        </legend>
        <label className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            {...register('dedupe')}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
          />
          <div className="flex-1">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              이전에 소싱한 제품 자동 제외
            </span>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              workspace 전역으로 같은 sourceProductId 매칭 후보를 신규 sourcing 결과에서 제외합니다.
              기본 false 시 시각 배지로 표시 (운영자 수동 결정).
            </p>
          </div>
        </label>
      </fieldset>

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
