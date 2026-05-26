'use client';

/**
 * SourcingFilterBar — /sourcing 페이지 7 차원 필터 (R37 Phase B 김하은 + 박준서, 2026-05-27).
 *
 * 책임:
 *  - URL query string ↔ filter state 양방향 동기 (router.replace, 새로고침/공유 안전)
 *  - 7 차원 FilterBar: 키워드 / 상태 / 플랫폼 / 카테고리 / 후보 수 범위 / 생성일 범위 / 정렬
 *  - reset 버튼 — 모든 필터 초기화
 *  - 적용 버튼 — keyword text 입력 후 명시적 적용 (text input 만 debounce 회피)
 *  - dark variant + focus-visible + ARIA 영속 (R31~R36 a11y 정합)
 *
 * /candidates/filter-bar.tsx 패턴 정합 (16 필드) — 본 컴포넌트는 7 차원 단순 버전.
 *
 * Tailwind 표준 클래스만 — arbitrary value 금지 (김하은 .md 정합).
 */
import { useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, RotateCcw } from 'lucide-react';
import { PRODUCT_KIND_LABELS, type ProductKindCode } from '@shared/types/connector-contract';
import type { SourcingRunFilter, SourcingRunStatus } from '@/types';

interface Props {
  onChange: (filter: SourcingRunFilter) => void;
}

/** 상태 enum 4종 — BE SourcingRunStatus 정합. */
const STATUS_OPTIONS: { value: SourcingRunStatus; label: string }[] = [
  { value: 'PENDING', label: '대기' },
  { value: 'RUNNING', label: '실행 중' },
  { value: 'SUCCEEDED', label: '완료' },
  { value: 'FAILED', label: '실패' },
];

/** 도매 플랫폼 2종 — BE platforms enum 정합. */
const PLATFORM_OPTIONS: { value: 'DOMEGGOOK' | 'OWNERCLAN'; label: string }[] = [
  { value: 'DOMEGGOOK', label: '도매꾹' },
  { value: 'OWNERCLAN', label: '오너클랜' },
];

/** 카테고리 10종 — ProductKindCode 정합 (R37 18-lock #1 변경 정합). */
const CATEGORY_OPTIONS: { value: ProductKindCode; label: string }[] = (
  Object.entries(PRODUCT_KIND_LABELS) as [ProductKindCode, string][]
).map(([value, label]) => ({ value, label }));

/** 정렬 6 옵션 — BE sortBy 정합. */
const SORT_OPTIONS: { value: NonNullable<SourcingRunFilter['sortBy']>; label: string }[] = [
  { value: 'createdAt_desc', label: '생성일 ↓ (최신순)' },
  { value: 'createdAt_asc', label: '생성일 ↑ (오래된순)' },
  { value: 'totalCandidates_desc', label: '후보 수 ↓ (많은순)' },
  { value: 'totalCandidates_asc', label: '후보 수 ↑ (적은순)' },
  { value: 'keyword_asc', label: '키워드 가나다순' },
  { value: 'category_asc', label: '카테고리 가나다순' },
];

/** URL search params → SourcingRunFilter 파싱. */
function parseFilterFromURL(sp: URLSearchParams): SourcingRunFilter {
  const filter: SourcingRunFilter = {};
  const keyword = sp.get('keyword');
  if (keyword) filter.keyword = keyword;
  const status = sp.get('status');
  if (status) filter.status = status.split(',').filter(Boolean) as SourcingRunStatus[];
  const platforms = sp.get('platforms');
  if (platforms)
    filter.platforms = platforms.split(',').filter(Boolean) as Array<'DOMEGGOOK' | 'OWNERCLAN'>;
  const category = sp.get('category');
  if (category) filter.category = category;
  const totalCandidatesMin = sp.get('totalCandidatesMin');
  if (totalCandidatesMin) filter.totalCandidatesMin = Number(totalCandidatesMin);
  const totalCandidatesMax = sp.get('totalCandidatesMax');
  if (totalCandidatesMax) filter.totalCandidatesMax = Number(totalCandidatesMax);
  const dateFrom = sp.get('dateFrom');
  if (dateFrom) filter.dateFrom = dateFrom;
  const dateTo = sp.get('dateTo');
  if (dateTo) filter.dateTo = dateTo;
  const sortBy = sp.get('sortBy');
  if (sortBy) filter.sortBy = sortBy as SourcingRunFilter['sortBy'];
  return filter;
}

/** SourcingRunFilter → URL search params. */
function filterToURL(filter: SourcingRunFilter): string {
  const params = new URLSearchParams();
  if (filter.keyword) params.set('keyword', filter.keyword);
  if (filter.status?.length) params.set('status', filter.status.join(','));
  if (filter.platforms?.length) params.set('platforms', filter.platforms.join(','));
  if (filter.category) params.set('category', filter.category);
  if (filter.totalCandidatesMin !== undefined)
    params.set('totalCandidatesMin', String(filter.totalCandidatesMin));
  if (filter.totalCandidatesMax !== undefined)
    params.set('totalCandidatesMax', String(filter.totalCandidatesMax));
  if (filter.dateFrom) params.set('dateFrom', filter.dateFrom);
  if (filter.dateTo) params.set('dateTo', filter.dateTo);
  if (filter.sortBy) params.set('sortBy', filter.sortBy);
  return params.toString();
}

/** date input 'YYYY-MM-DD' → ISO 8601 UTC datetime. */
function dateToIso(d: string): string | undefined {
  if (!d) return undefined;
  return `${d}T00:00:00.000Z`;
}

/** ISO 8601 datetime → date input 'YYYY-MM-DD'. */
function isoToDate(iso: string | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export function SourcingFilterBar({ onChange }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // URL → 초기 state
  const [filter, setFilter] = useState<SourcingRunFilter>(() =>
    parseFilterFromURL(searchParams ?? new URLSearchParams()),
  );

  // URL ↔ filter state 동기 (양방향)
  useEffect(() => {
    const qs = filterToURL(filter);
    const currentQs = searchParams?.toString() ?? '';
    if (qs !== currentQs) {
      const url = qs ? `?${qs}` : window.location.pathname;
      router.replace(url, { scroll: false });
    }
    onChange(filter);
  }, [filter, onChange, router, searchParams]);

  const reset = useCallback(() => {
    setFilter({});
  }, []);

  const updateField = <K extends keyof SourcingRunFilter>(key: K, value: SourcingRunFilter[K]) => {
    setFilter((prev) => {
      const next = { ...prev };
      if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return next;
    });
  };

  const toggleStatus = (status: SourcingRunStatus) => {
    const current = filter.status ?? [];
    const next = current.includes(status)
      ? current.filter((s) => s !== status)
      : [...current, status];
    updateField('status', next.length > 0 ? next : undefined);
  };

  const togglePlatform = (platform: 'DOMEGGOOK' | 'OWNERCLAN') => {
    const current = filter.platforms ?? [];
    const next = current.includes(platform)
      ? current.filter((p) => p !== platform)
      : [...current, platform];
    updateField('platforms', next.length > 0 ? next : undefined);
  };

  const activeCount = Object.keys(filter).length;

  return (
    <section
      role="region"
      aria-label="소싱 실행 필터"
      className="rounded-lg border bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
    >
      {/* 헤더 — 활성 필터 수 + reset 버튼 */}
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <Search className="h-4 w-4" aria-hidden />
          필터
          {activeCount > 0 && (
            <span
              className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-white"
              aria-label={`활성 필터 ${activeCount}개`}
            >
              {activeCount}
            </span>
          )}
        </h3>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            aria-label="모든 필터 초기화"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            초기화
          </button>
        )}
      </div>

      {/* 7 차원 필터 그리드 */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {/* 키워드 */}
        <div>
          <label
            htmlFor="filter-keyword"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            키워드
          </label>
          <input
            id="filter-keyword"
            type="search"
            value={filter.keyword ?? ''}
            onChange={(e) => updateField('keyword', e.target.value)}
            placeholder="소싱 실행 키워드"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        {/* 카테고리 (10) */}
        <div>
          <label
            htmlFor="filter-category"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            카테고리
          </label>
          <select
            id="filter-category"
            value={filter.category ?? ''}
            onChange={(e) => updateField('category', e.target.value || undefined)}
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">전체 카테고리</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({c.value})
              </option>
            ))}
          </select>
        </div>

        {/* 정렬 (6) */}
        <div>
          <label
            htmlFor="filter-sort"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            정렬
          </label>
          <select
            id="filter-sort"
            value={filter.sortBy ?? 'createdAt_desc'}
            onChange={(e) =>
              updateField('sortBy', e.target.value as NonNullable<SourcingRunFilter['sortBy']>)
            }
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            {SORT_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* 상태 (multi-select 4) */}
        <div>
          <span
            id="filter-status-label"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            상태
          </span>
          <div role="group" aria-labelledby="filter-status-label" className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((s) => {
              const active = filter.status?.includes(s.value) ?? false;
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => toggleStatus(s.value)}
                  aria-pressed={active}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    active
                      ? 'bg-primary text-white'
                      : 'border bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 도매 플랫폼 (multi-select 2) */}
        <div>
          <span
            id="filter-platforms-label"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            도매 플랫폼
          </span>
          <div
            role="group"
            aria-labelledby="filter-platforms-label"
            className="flex flex-wrap gap-1.5"
          >
            {PLATFORM_OPTIONS.map((p) => {
              const active = filter.platforms?.includes(p.value) ?? false;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => togglePlatform(p.value)}
                  aria-pressed={active}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    active
                      ? 'bg-primary text-white'
                      : 'border bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 후보 수 범위 */}
        <div>
          <span
            id="filter-count-label"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            후보 수 범위
          </span>
          <div className="flex items-center gap-2" role="group" aria-labelledby="filter-count-label">
            <input
              type="number"
              min={0}
              value={filter.totalCandidatesMin ?? ''}
              onChange={(e) =>
                updateField('totalCandidatesMin', e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="최소"
              aria-label="후보 수 최소"
              className="w-full min-h-11 rounded-md border px-2 py-1.5 text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
            <span className="text-slate-400 dark:text-slate-500" aria-hidden>
              ~
            </span>
            <input
              type="number"
              min={0}
              value={filter.totalCandidatesMax ?? ''}
              onChange={(e) =>
                updateField('totalCandidatesMax', e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="최대"
              aria-label="후보 수 최대"
              className="w-full min-h-11 rounded-md border px-2 py-1.5 text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* 생성일 범위 */}
        <div className="sm:col-span-2 lg:col-span-1">
          <span
            id="filter-date-label"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            생성일 범위
          </span>
          <div className="flex items-center gap-2" role="group" aria-labelledby="filter-date-label">
            <input
              type="date"
              value={isoToDate(filter.dateFrom)}
              onChange={(e) => updateField('dateFrom', dateToIso(e.target.value))}
              aria-label="생성일 시작"
              className="w-full min-h-11 rounded-md border px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
            <span className="text-slate-400 dark:text-slate-500" aria-hidden>
              ~
            </span>
            <input
              type="date"
              value={isoToDate(filter.dateTo)}
              onChange={(e) => updateField('dateTo', dateToIso(e.target.value))}
              aria-label="생성일 종료"
              className="w-full min-h-11 rounded-md border px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
