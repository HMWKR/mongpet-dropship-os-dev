'use client';

/**
 * 후보 목록 FilterBar — R10 Phase 2 FE (2026-05-24, 김하은).
 *
 * 6 영역 16 필드:
 *   1. 검색창           keyword (debounce 300ms, type=search)
 *   2. 상태 칩 8개       status (NEW/REVIEWING/APPROVED/HOLD/REJECTED/WATCHLIST/EXPORTED + 전체)
 *   3. 권리 칩 그룹      imageRightsStatus + descriptionRightsStatus + allRightsClear 체크박스
 *   4. 플랫폼 칩 2개      platform (DOMEGGOOK/OWNERCLAN)
 *   5. 수치 슬라이더 3   minSupplyPrice/maxSupplyPrice/minMarginRate/minScore
 *   6. 카테고리·옵션·정렬 categoryPath 다중 / hasImages / hasKc / sortBy / sortDir
 *
 * URL 동기화 — useSearchParams 로 초기값 + onChange 시 router.replace 로 URL 쿼리 갱신. 새로고침 후에도 보존.
 * 필터 카운트 — 활성 필터 N개 배지 + 초기화 버튼.
 * 접근성 — 모든 input/button 에 aria-label, type="button", htmlFor/id 매칭.
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 금지 — JIT 미생성 함정 회피).
 */
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Search, Tag, X } from 'lucide-react';
import { useWorkspaceTags } from '@/hooks/use-candidate-tags';
import type {
  CandidateFilter,
  CandidateSortBy,
  CandidateStatus,
  ImageRightsStatus,
  SortDir,
  SupplierLocation,
} from '@/types';
import { PRODUCT_KIND_LABELS } from '@shared/types/connector-contract';

// ─── 옵션 상수 ────────────────────────────────────────────────────────────────

const STATUS_OPTIONS: Array<{ value: CandidateStatus | ''; label: string }> = [
  { value: '', label: '전체' },
  { value: 'NEW', label: '신규' },
  { value: 'REVIEWING', label: '검토 중' },
  { value: 'APPROVED', label: '승인' },
  { value: 'HOLD', label: '보류' },
  { value: 'REJECTED', label: '거절' },
  { value: 'WATCHLIST', label: '관심' },
  { value: 'EXPORTED', label: 'Export 완료' },
];

const RIGHTS_OPTIONS: Array<{ value: ImageRightsStatus; label: string }> = [
  { value: 'CLEAR', label: '확인됨' },
  { value: 'UNCLEAR', label: '불명확' },
  { value: 'UNKNOWN', label: '미확인' },
];

const PLATFORM_OPTIONS: Array<{ value: 'DOMEGGOOK' | 'OWNERCLAN'; label: string }> = [
  { value: 'DOMEGGOOK', label: '도매매' },
  { value: 'OWNERCLAN', label: '오너클랜' },
];

// 카테고리 10종 — PRODUCT_KIND_LABELS SSoT (R-HBA: 하드코딩 4종 → FOOD 등 가시화).
const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = (
  Object.entries(PRODUCT_KIND_LABELS) as [string, string][]
).map(([value, label]) => ({ value, label }));

const SORT_OPTIONS: Array<{ value: CandidateSortBy; label: string }> = [
  { value: 'createdAt', label: '생성일' },
  { value: 'score', label: '기회점수' },
  { value: 'supplyPrice', label: '공급가' },
  { value: 'marginRate', label: '마진율' },
  { value: 'status', label: '상태' },
];

// 가격대 슬라이더 범위 (원). 사용자 명시 0 ~ 100,000원.
const PRICE_MIN = 0;
const PRICE_MAX = 100_000;
const PRICE_STEP = 1000;
/**
 * 듀얼 슬라이더 최소 간격 (원) — R11 [Medium] FILTER-PRICE-SLIDER-RIGHT-HANDLE-OVERLAP 해소.
 * min/max 핸들이 같은 위치에서 겹쳐 조작 불가하는 결함 차단. 최소 1 step (1000원) 간격을 강제.
 */
const PRICE_MIN_GAP = PRICE_STEP;

// 마진율 슬라이더 범위 (%). 사용자 명시 0 ~ 70%.
const MARGIN_MIN_PCT = 0;
const MARGIN_MAX_PCT = 70;

// 점수 슬라이더 범위 (0 ~ 100, OpportunityScore.score 임계).
const SCORE_MIN = 0;
const SCORE_MAX = 100;

// R12 P1-14 — 배송일/평점 슬라이더 범위.
const SHIPPING_DAYS_MIN = 1;
const SHIPPING_DAYS_MAX = 14;
const RATING_MIN = 0;
const RATING_MAX = 5;

// 공급자 위치 옵션 (영역 7).
const LOCATION_OPTIONS: Array<{ value: SupplierLocation; label: string }> = [
  { value: 'KR', label: '🇰🇷 한국' },
  { value: 'CN', label: '🇨🇳 중국' },
  { value: 'OTHER', label: '🌐 기타' },
];

// MOQ 모드 옵션 (영역 7).
const MOQ_OPTIONS: Array<{ value: 'CONSIGNMENT' | 'BULK'; label: string }> = [
  { value: 'CONSIGNMENT', label: '위탁 (MOQ=1)' },
  { value: 'BULK', label: '사입 (MOQ≥10)' },
];

// ─── URL ↔ 필터 상호 변환 ─────────────────────────────────────────────────────

/** URLSearchParams → CandidateFilter — 새로고침/딥링크 진입 시 복원. */
function parseUrlToFilter(sp: URLSearchParams): CandidateFilter {
  const runId = sp.get('runId') ?? undefined;
  const keyword = sp.get('keyword') ?? undefined;
  const status = (sp.get('status') as CandidateStatus | null) ?? undefined;
  const imageRightsStatus = (sp.get('imageRightsStatus') as ImageRightsStatus | null) ?? undefined;
  const descriptionRightsStatus =
    (sp.get('descriptionRightsStatus') as ImageRightsStatus | null) ?? undefined;
  const copyRightsStatus = (sp.get('copyRightsStatus') as ImageRightsStatus | null) ?? undefined;
  const platform = (sp.get('platform') as 'DOMEGGOOK' | 'OWNERCLAN' | null) ?? undefined;

  const numOrUndef = (v: string | null): number | undefined => {
    if (v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isNaN(n) ? undefined : n;
  };

  const minSupplyPrice = numOrUndef(sp.get('minSupplyPrice'));
  const maxSupplyPrice = numOrUndef(sp.get('maxSupplyPrice'));
  const minMarginRate = numOrUndef(sp.get('minMarginRate'));
  const minScore = numOrUndef(sp.get('minScore'));

  const categoryPath = sp.getAll('category');
  const hasImages = sp.get('hasImages') === 'true' ? true : undefined;
  const hasKc = sp.get('hasKc') === 'true' ? true : undefined;
  const hasSourceUrl = sp.get('hasSourceUrl') === 'true' ? true : undefined;

  const sortBy = (sp.get('sortBy') as CandidateSortBy | null) ?? undefined;
  const sortDir = (sp.get('sortDir') as SortDir | null) ?? undefined;
  const page = numOrUndef(sp.get('page'));

  // R12 P1-14 — 공급자 메타 필터 (R14-1: BE 키 표준 — supplierVerified/minSupplierRating/minShippingDays)
  const supplierLocation = (sp.get('supplierLocation') as SupplierLocation | null) ?? undefined;
  const minShippingDays = numOrUndef(sp.get('minShippingDays'));
  const maxShippingDays = numOrUndef(sp.get('maxShippingDays'));
  const moqMode = (sp.get('moqMode') as 'CONSIGNMENT' | 'BULK' | null) ?? undefined;
  const supplierVerified = sp.get('supplierVerified') === 'true' ? true : undefined;
  const minSupplierRating = numOrUndef(sp.get('minSupplierRating'));
  // R12 P1-10 — 데이터 완성도 칩
  const hasMarketMatches = sp.get('hasMarketMatches') === 'true' ? true : undefined;
  const hasTrendSignals = sp.get('hasTrendSignals') === 'true' ? true : undefined;
  const hasOptions = sp.get('hasOptions') === 'true' ? true : undefined;
  // R17-1 — 태그 다중 (R17-2 BE 도래 후 활성)
  const tagsArr = sp.getAll('tag').filter((t) => t.length > 0);
  const tags = tagsArr.length > 0 ? tagsArr : undefined;

  return {
    runId,
    keyword,
    status,
    imageRightsStatus,
    descriptionRightsStatus,
    copyRightsStatus,
    platform,
    minSupplyPrice,
    maxSupplyPrice,
    minMarginRate,
    minScore,
    categoryPath: categoryPath.length > 0 ? categoryPath : undefined,
    hasImages,
    hasKc,
    hasSourceUrl,
    sortBy,
    sortDir,
    page: page && page > 0 ? page : 1,
    supplierLocation,
    minShippingDays,
    maxShippingDays,
    moqMode,
    supplierVerified,
    minSupplierRating,
    hasMarketMatches,
    hasTrendSignals,
    hasOptions,
    tags,
  };
}

/** CandidateFilter → URLSearchParams string — 변경 시 router.replace. */
function serializeFilterToUrl(filter: CandidateFilter): string {
  const sp = new URLSearchParams();
  if (filter.runId) sp.set('runId', filter.runId);
  if (filter.keyword) sp.set('keyword', filter.keyword);
  if (filter.status) sp.set('status', filter.status);
  if (filter.imageRightsStatus) sp.set('imageRightsStatus', filter.imageRightsStatus);
  if (filter.descriptionRightsStatus) sp.set('descriptionRightsStatus', filter.descriptionRightsStatus);
  if (filter.copyRightsStatus) sp.set('copyRightsStatus', filter.copyRightsStatus);
  if (filter.platform) sp.set('platform', filter.platform);
  if (typeof filter.minSupplyPrice === 'number' && filter.minSupplyPrice > PRICE_MIN) {
    sp.set('minSupplyPrice', String(filter.minSupplyPrice));
  }
  if (typeof filter.maxSupplyPrice === 'number' && filter.maxSupplyPrice < PRICE_MAX) {
    sp.set('maxSupplyPrice', String(filter.maxSupplyPrice));
  }
  if (typeof filter.minMarginRate === 'number' && filter.minMarginRate > 0) {
    sp.set('minMarginRate', String(filter.minMarginRate));
  }
  if (typeof filter.minScore === 'number' && filter.minScore > 0) {
    sp.set('minScore', String(filter.minScore));
  }
  if (filter.categoryPath) {
    for (const c of filter.categoryPath) sp.append('category', c);
  }
  if (filter.hasImages) sp.set('hasImages', 'true');
  if (filter.hasKc) sp.set('hasKc', 'true');
  if (filter.hasSourceUrl) sp.set('hasSourceUrl', 'true');
  if (filter.sortBy && filter.sortBy !== 'createdAt') sp.set('sortBy', filter.sortBy);
  if (filter.sortDir && filter.sortDir !== 'desc') sp.set('sortDir', filter.sortDir);
  if (filter.page && filter.page > 1) sp.set('page', String(filter.page));
  // R12 P1-14 — 공급자 메타 필터 (R14-1: BE 키 SSoT 채택)
  if (filter.supplierLocation) sp.set('supplierLocation', filter.supplierLocation);
  if (
    typeof filter.minShippingDays === 'number' &&
    filter.minShippingDays > SHIPPING_DAYS_MIN
  ) {
    sp.set('minShippingDays', String(filter.minShippingDays));
  }
  if (
    typeof filter.maxShippingDays === 'number' &&
    filter.maxShippingDays < SHIPPING_DAYS_MAX
  ) {
    sp.set('maxShippingDays', String(filter.maxShippingDays));
  }
  if (filter.moqMode) sp.set('moqMode', filter.moqMode);
  if (filter.supplierVerified) sp.set('supplierVerified', 'true');
  if (typeof filter.minSupplierRating === 'number' && filter.minSupplierRating > 0) {
    sp.set('minSupplierRating', String(filter.minSupplierRating));
  }
  // R12 P1-10 — 데이터 완성도 칩
  if (filter.hasMarketMatches) sp.set('hasMarketMatches', 'true');
  if (filter.hasTrendSignals) sp.set('hasTrendSignals', 'true');
  if (filter.hasOptions) sp.set('hasOptions', 'true');
  // R17-1 — 태그 다중 (R17-2 BE 도래 후 활성, URL 다중 append)
  if (Array.isArray(filter.tags) && filter.tags.length > 0) {
    for (const t of filter.tags) {
      if (t && t.length > 0) sp.append('tag', t);
    }
  }
  return sp.toString();
}

/** 활성 필터 개수 — 페이지/정렬 디폴트는 제외, 사용자 명시 차원만 카운트. */
function countActiveFilters(f: CandidateFilter): number {
  let n = 0;
  if (f.keyword && f.keyword.length > 0) n++;
  if (f.status) n++;
  if (f.imageRightsStatus) n++;
  if (f.descriptionRightsStatus) n++;
  if (f.copyRightsStatus) n++;
  if (f.platform) n++;
  if (typeof f.minSupplyPrice === 'number' && f.minSupplyPrice > PRICE_MIN) n++;
  if (typeof f.maxSupplyPrice === 'number' && f.maxSupplyPrice < PRICE_MAX) n++;
  if (typeof f.minMarginRate === 'number' && f.minMarginRate > 0) n++;
  if (typeof f.minScore === 'number' && f.minScore > 0) n++;
  if (f.categoryPath && f.categoryPath.length > 0) n++;
  if (f.hasImages) n++;
  if (f.hasKc) n++;
  if (f.hasSourceUrl) n++;
  if (f.sortBy && f.sortBy !== 'createdAt') n++;
  if (f.sortDir && f.sortDir !== 'desc') n++;
  // R12 P1-14 — 공급자 메타 (R14-1: BE 키 SSoT)
  if (f.supplierLocation) n++;
  if (typeof f.minShippingDays === 'number' && f.minShippingDays > SHIPPING_DAYS_MIN) n++;
  if (typeof f.maxShippingDays === 'number' && f.maxShippingDays < SHIPPING_DAYS_MAX) n++;
  if (f.moqMode) n++;
  if (f.supplierVerified) n++;
  if (typeof f.minSupplierRating === 'number' && f.minSupplierRating > 0) n++;
  // R12 P1-10 — 데이터 완성도
  if (f.hasMarketMatches) n++;
  if (f.hasTrendSignals) n++;
  if (f.hasOptions) n++;
  // R17-1 — 태그 다중 (1개 이상 활성 시 1차원으로 카운트)
  if (Array.isArray(f.tags) && f.tags.length > 0) n++;
  return n;
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────────────

interface Props {
  /** 변경된 필터를 부모(페이지)에 통보 — 페이지가 useCandidates 에 전달. */
  onChange: (filter: CandidateFilter) => void;
  /** runId 는 부모(useSearchParams)로 전달받아 본 컴포넌트 외부에서 고정 — FilterBar 는 변경하지 않음. */
  runId?: string;
  /** 현재 필터 결과 수 (data.total) — 헤더에 "결과 N건" 노출 (HBA O1-A, 실시간 결과 피드백). */
  resultCount?: number;
}

export function FilterBar({ onChange, runId, resultCount }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // 초기 값 — URL 에서 복원 (새로고침/딥링크 보존)
  const initialFilter = useMemo(() => {
    const sp = new URLSearchParams(searchParams.toString());
    return parseUrlToFilter(sp);
  }, [searchParams]);

  const [filter, setFilter] = useState<CandidateFilter>(initialFilter);
  const [expanded, setExpanded] = useState(false);
  const [keywordInput, setKeywordInput] = useState(initialFilter.keyword ?? '');

  // keyword debounce (300ms) — 입력 중 매 keystroke 마다 fetch 발화 회피
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setFilter((prev) => ({ ...prev, keyword: keywordInput.trim() || undefined, page: 1 }));
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [keywordInput]);

  // URL 동기화 + 부모 onChange — 필터 변경 시
  useEffect(() => {
    const merged: CandidateFilter = { ...filter, runId };
    const qs = serializeFilterToUrl(merged);
    const targetUrl = qs ? `${pathname}?${qs}` : pathname;
    // history pollution 회피 — replace (push 아님)
    router.replace(targetUrl, { scroll: false });
    onChange(merged);
    // pathname/router/runId/onChange 는 안정적, filter 만 변경에 반응
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, runId]);

  const activeCount = countActiveFilters(filter);

  // ─── 핸들러 ──────────────────────────────────────────────────────────────

  const update = (partial: Partial<CandidateFilter>) => {
    setFilter((prev) => ({ ...prev, ...partial, page: 1 }));
  };

  const reset = () => {
    setKeywordInput('');
    setFilter({ runId, page: 1, limit: 20 });
  };

  const toggleCategory = (value: string) => {
    const cur = filter.categoryPath ?? [];
    const next = cur.includes(value) ? cur.filter((c) => c !== value) : [...cur, value];
    update({ categoryPath: next.length > 0 ? next : undefined });
  };

  // 권리 "모두 CLEAR" 체크박스 — ON 시 두 권리 칩 자동 CLEAR 고정.
  const allRightsClear =
    filter.imageRightsStatus === 'CLEAR' && filter.descriptionRightsStatus === 'CLEAR';

  const toggleAllRightsClear = () => {
    if (allRightsClear) {
      update({ imageRightsStatus: undefined, descriptionRightsStatus: undefined });
    } else {
      update({ imageRightsStatus: 'CLEAR', descriptionRightsStatus: 'CLEAR' });
    }
  };

  // ─── 적용 필터 칩 (HBA O1-A 2026-05-31) — 활성 필터를 개별 제거 가능한 칩으로 분해.
  //   keyword 는 검색창에 이미 가시 → 칩 제외. cross-cluster #1 차용 (Linear/Baymard/Mixpanel).
  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filter.status) {
    const o = STATUS_OPTIONS.find((s) => s.value === filter.status);
    activeChips.push({ key: 'status', label: `상태: ${o?.label ?? filter.status}`, onRemove: () => update({ status: undefined }) });
  }
  if (allRightsClear) {
    activeChips.push({
      key: 'allRights',
      label: '권리: 이미지+상세설명 확인됨',
      onRemove: () => update({ imageRightsStatus: undefined, descriptionRightsStatus: undefined }),
    });
  } else {
    if (filter.imageRightsStatus) {
      const o = RIGHTS_OPTIONS.find((r) => r.value === filter.imageRightsStatus);
      activeChips.push({ key: 'img', label: `이미지: ${o?.label ?? filter.imageRightsStatus}`, onRemove: () => update({ imageRightsStatus: undefined }) });
    }
    if (filter.descriptionRightsStatus) {
      const o = RIGHTS_OPTIONS.find((r) => r.value === filter.descriptionRightsStatus);
      activeChips.push({ key: 'desc', label: `상세설명: ${o?.label ?? filter.descriptionRightsStatus}`, onRemove: () => update({ descriptionRightsStatus: undefined }) });
    }
  }
  if (filter.copyRightsStatus) {
    const o = RIGHTS_OPTIONS.find((r) => r.value === filter.copyRightsStatus);
    activeChips.push({ key: 'copy', label: `카피: ${o?.label ?? filter.copyRightsStatus}`, onRemove: () => update({ copyRightsStatus: undefined }) });
  }
  if (filter.platform) {
    const o = PLATFORM_OPTIONS.find((p) => p.value === filter.platform);
    activeChips.push({ key: 'platform', label: `플랫폼: ${o?.label ?? filter.platform}`, onRemove: () => update({ platform: undefined }) });
  }
  for (const cat of filter.categoryPath ?? []) {
    const o = CATEGORY_OPTIONS.find((c) => c.value === cat);
    activeChips.push({ key: `cat-${cat}`, label: `카테고리: ${o?.label ?? cat}`, onRemove: () => toggleCategory(cat) });
  }
  if (typeof filter.minSupplyPrice === 'number' && filter.minSupplyPrice > PRICE_MIN) {
    activeChips.push({ key: 'minPrice', label: `공급가 ≥ ${filter.minSupplyPrice.toLocaleString('ko-KR')}원`, onRemove: () => update({ minSupplyPrice: undefined }) });
  }
  if (typeof filter.maxSupplyPrice === 'number' && filter.maxSupplyPrice < PRICE_MAX) {
    activeChips.push({ key: 'maxPrice', label: `공급가 ≤ ${filter.maxSupplyPrice.toLocaleString('ko-KR')}원`, onRemove: () => update({ maxSupplyPrice: undefined }) });
  }
  if (typeof filter.minMarginRate === 'number' && filter.minMarginRate > 0) {
    activeChips.push({ key: 'margin', label: `마진율 ≥ ${filter.minMarginRate}%`, onRemove: () => update({ minMarginRate: undefined }) });
  }
  if (typeof filter.minScore === 'number' && filter.minScore > 0) {
    activeChips.push({ key: 'score', label: `기회점수 ≥ ${filter.minScore}`, onRemove: () => update({ minScore: undefined }) });
  }
  if (filter.hasImages) activeChips.push({ key: 'hasImages', label: '이미지 있음', onRemove: () => update({ hasImages: undefined }) });
  if (filter.hasKc) activeChips.push({ key: 'hasKc', label: 'KC 인증', onRemove: () => update({ hasKc: undefined }) });
  if (filter.hasSourceUrl) activeChips.push({ key: 'hasSourceUrl', label: '판매 URL 있음', onRemove: () => update({ hasSourceUrl: undefined }) });

  // ─── 렌더 ────────────────────────────────────────────────────────────────

  return (
    <section
      aria-label="후보 필터"
      className="rounded-lg border bg-white dark:bg-slate-900"
    >
      {/* 헤더 — 검색창 + 토글 + 카운트 + 초기화 */}
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        {/* 검색창 */}
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="search"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="상품명 검색 (예: 패딩, 하네스)"
            aria-label="후보 상품명 검색"
            className="w-full min-h-11 rounded-md border py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* 활성 필터 카운트 */}
        {activeCount > 0 && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-medium text-white"
            aria-label={`필터 ${activeCount}개 적용 중`}
          >
            필터 {activeCount}개 적용 중
          </span>
        )}

        {/* 실시간 결과 수 (HBA O1-A) — 필터 적용 후 몇 건인지 즉시 피드백 (aria-live). */}
        {typeof resultCount === 'number' && (
          <span
            className="text-xs font-medium text-slate-500 dark:text-slate-400"
            role="status"
            aria-live="polite"
          >
            결과 {resultCount.toLocaleString('ko-KR')}건
          </span>
        )}

        {/* 초기화 */}
        {activeCount > 0 && (
          <button
            type="button"
            onClick={reset}
            aria-label="모든 필터 초기화"
            className="inline-flex min-h-11 items-center gap-1 rounded-md border px-3 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" aria-hidden />
            초기화
          </button>
        )}

        {/* R41-K Phase 2 (송민호 + 김하은 + 신예진, 2026-05-27) — new-run-form.tsx Phase 1 정합:
            "상세 필터" → "고급 옵션" (라벨 통일, 토스 simplicity4 정합)
            기존 라벨: "상세 필터" / "접기" → 변경 "고급 옵션" / "고급 옵션 접기"
            aria-expanded + aria-controls 추가 (a11y 정합) */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="filter-bar-detail"
          aria-label={expanded ? '고급 옵션 접기' : '고급 옵션 펼치기'}
          className="inline-flex min-h-11 items-center gap-1 rounded-md border px-3 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3 w-3" aria-hidden />
              고급 옵션 접기
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" aria-hidden />
              고급 옵션
            </>
          )}
        </button>
      </div>

      {/* 적용 필터 칩 (HBA O1-A 2026-05-31) — 활성 필터 개별 제거 가능 칩. cross-cluster #1. */}
      {activeChips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2 sm:px-4"
          aria-label="적용된 필터"
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">적용됨</span>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`${chip.label} 필터 제거`}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {chip.label}
              <X className="h-3 w-3" aria-hidden />
            </button>
          ))}
        </div>
      )}

      {/* 상태 칩 (항상 노출 — 가장 빈도 높은 차원).
          R11 [High] MOBILE-FILTERBAR-CHIP-OVERFLOW 해소 — flex-wrap 으로 줄바꿈 허용 + 모바일 작은 padding +
          whitespace-nowrap 으로 칩 내부 텍스트 보존(예: "Export 완료"). */}
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-3 sm:gap-2 sm:px-4">
        <span className="w-full text-xs font-medium text-slate-500 dark:text-slate-400 sm:w-auto">상태</span>
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value || 'all'}
            type="button"
            onClick={() => update({ status: opt.value || undefined })}
            aria-pressed={(filter.status ?? '') === opt.value}
            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors sm:px-3 ${
              (filter.status ?? '') === opt.value
                ? 'bg-primary text-white'
                : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* 상세 필터 (collapsible) */}
      {expanded && (
        <div id="filter-bar-detail" className="space-y-4 p-4">
          {/* ─── 권리 그룹 ─── */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">권리 메타 (18 lock #4)</legend>

            {/* 모두 CLEAR 토글 (사용자 명시 ★) */}
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={allRightsClear}
                onChange={toggleAllRightsClear}
                aria-label="이미지 및 상세설명 권리 모두 확인된 후보만"
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
              />
              <span>이미지 + 상세설명 모두 확인됨만 (광고 가능 후보)</span>
            </label>

            {/* 이미지 권리 칩 */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">이미지</span>
              <button
                type="button"
                onClick={() => update({ imageRightsStatus: undefined })}
                aria-pressed={!filter.imageRightsStatus}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  !filter.imageRightsStatus
                    ? 'bg-slate-700 text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                전체
              </button>
              {RIGHTS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ imageRightsStatus: opt.value })}
                  aria-pressed={filter.imageRightsStatus === opt.value}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    filter.imageRightsStatus === opt.value
                      ? opt.value === 'CLEAR'
                        ? 'bg-emerald-700 text-white'
                        : opt.value === 'UNCLEAR'
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-600 text-white'
                      : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 상세설명 권리 칩 (사용자 명시 ★) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">상세설명</span>
              <button
                type="button"
                onClick={() => update({ descriptionRightsStatus: undefined })}
                aria-pressed={!filter.descriptionRightsStatus}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  !filter.descriptionRightsStatus
                    ? 'bg-slate-700 text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                전체
              </button>
              {RIGHTS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ descriptionRightsStatus: opt.value })}
                  aria-pressed={filter.descriptionRightsStatus === opt.value}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    filter.descriptionRightsStatus === opt.value
                      ? opt.value === 'CLEAR'
                        ? 'bg-emerald-700 text-white'
                        : opt.value === 'UNCLEAR'
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-600 text-white'
                      : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 카피(광고 문구) 권리 칩 — 사장 ③ (2026-05-31). 도매 API 미제공 → UNKNOWN fail-safe. */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">카피</span>
              <button
                type="button"
                onClick={() => update({ copyRightsStatus: undefined })}
                aria-pressed={!filter.copyRightsStatus}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  !filter.copyRightsStatus
                    ? 'bg-slate-700 text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                전체
              </button>
              {RIGHTS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ copyRightsStatus: opt.value })}
                  aria-pressed={filter.copyRightsStatus === opt.value}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    filter.copyRightsStatus === opt.value
                      ? opt.value === 'CLEAR'
                        ? 'bg-emerald-700 text-white'
                        : opt.value === 'UNCLEAR'
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-600 text-white'
                      : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* ─── 플랫폼 ─── */}
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="mr-2 text-xs font-medium text-slate-500 dark:text-slate-400">플랫폼</legend>
            <button
              type="button"
              onClick={() => update({ platform: undefined })}
              aria-pressed={!filter.platform}
              className={`rounded-full px-3 py-1 text-xs ${
                !filter.platform
                  ? 'bg-slate-700 text-white'
                  : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              전체
            </button>
            {PLATFORM_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update({ platform: opt.value })}
                aria-pressed={filter.platform === opt.value}
                className={`rounded-full px-3 py-1 text-xs ${
                  filter.platform === opt.value
                    ? 'bg-primary text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </fieldset>

          {/* ─── 수치 슬라이더 3 ─── */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">수치 필터</legend>

            {/* 가격대 — min/max 듀얼 슬라이더 + progress bar (R11 [Medium] SLIDER-DUAL 해소) */}
            <PriceDualSlider
              minValue={filter.minSupplyPrice ?? PRICE_MIN}
              maxValue={filter.maxSupplyPrice ?? PRICE_MAX}
              onChange={(min, max) =>
                update({
                  minSupplyPrice: min > PRICE_MIN ? min : undefined,
                  maxSupplyPrice: max < PRICE_MAX ? max : undefined,
                })
              }
            />

            {/* 마진율 — min 만 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="filter-min-margin">최소 마진율</label>
                <span className="tabular-nums">
                  {Math.round((filter.minMarginRate ?? 0) * 100)}%
                </span>
              </div>
              <input
                id="filter-min-margin"
                type="range"
                min={MARGIN_MIN_PCT}
                max={MARGIN_MAX_PCT}
                step={1}
                value={Math.round((filter.minMarginRate ?? 0) * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  update({ minMarginRate: pct > 0 ? pct / 100 : undefined });
                }}
                aria-label="최소 마진율 (퍼센트)"
                className="w-full"
              />
            </div>

            {/* 점수 — min 만 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="filter-min-score">최소 기회점수</label>
                <span className="tabular-nums">{filter.minScore ?? 0}점</span>
              </div>
              <input
                id="filter-min-score"
                type="range"
                min={SCORE_MIN}
                max={SCORE_MAX}
                step={1}
                value={filter.minScore ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  update({ minScore: v > 0 ? v : undefined });
                }}
                aria-label="최소 기회점수"
                className="w-full"
              />
            </div>
          </fieldset>

          {/* ─── 카테고리 ─── */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">카테고리</legend>
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_OPTIONS.map((opt) => {
                const checked = (filter.categoryPath ?? []).includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                      checked ? 'border-primary bg-primary text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategory(opt.value)}
                      aria-label={`카테고리 ${opt.label}`}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* ─── 영역 7 — 공급자 메타 (R12 P1-14) ─── */}
          <fieldset className="space-y-2 border-t pt-3">
            <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">
              공급자 메타 (P1-14)
            </legend>
            {/* 위치 select */}
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="filter-supplier-location" className="text-xs text-slate-500 dark:text-slate-400">
                위치
              </label>
              <select
                id="filter-supplier-location"
                value={filter.supplierLocation ?? ''}
                onChange={(e) =>
                  update({
                    supplierLocation: e.target.value
                      ? (e.target.value as SupplierLocation)
                      : undefined,
                  })
                }
                aria-label="공급자 위치"
                className="rounded-md border px-2 py-1 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">전체</option>
                {LOCATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {/* 최소 배송일 슬라이더 (R14-1 신규 — BE minShippingDays 정합) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="filter-min-shipping-days">최소 배송일</label>
                <span className="tabular-nums">
                  {filter.minShippingDays ?? SHIPPING_DAYS_MIN}일 이상
                </span>
              </div>
              <input
                id="filter-min-shipping-days"
                type="range"
                min={SHIPPING_DAYS_MIN}
                max={SHIPPING_DAYS_MAX}
                step={1}
                value={filter.minShippingDays ?? SHIPPING_DAYS_MIN}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  update({
                    minShippingDays: v > SHIPPING_DAYS_MIN ? v : undefined,
                  });
                }}
                aria-label="최소 배송일(영업일)"
                className="w-full accent-primary"
              />
            </div>
            {/* 최대 배송일 슬라이더 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="filter-max-shipping-days">최대 배송일</label>
                <span className="tabular-nums">
                  {filter.maxShippingDays ?? SHIPPING_DAYS_MAX}일 이내
                </span>
              </div>
              <input
                id="filter-max-shipping-days"
                type="range"
                min={SHIPPING_DAYS_MIN}
                max={SHIPPING_DAYS_MAX}
                step={1}
                value={filter.maxShippingDays ?? SHIPPING_DAYS_MAX}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  update({
                    maxShippingDays: v < SHIPPING_DAYS_MAX ? v : undefined,
                  });
                }}
                aria-label="최대 배송일(영업일)"
                className="w-full accent-primary"
              />
            </div>
            {/* MOQ 토글 */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">MOQ</span>
              <button
                type="button"
                onClick={() => update({ moqMode: undefined })}
                aria-pressed={!filter.moqMode}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  !filter.moqMode
                    ? 'bg-slate-700 text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                전체
              </button>
              {MOQ_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ moqMode: opt.value })}
                  aria-pressed={filter.moqMode === opt.value}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    filter.moqMode === opt.value
                      ? 'bg-primary text-white'
                      : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* ─── 영역 8 — 공급자 검증 (R12 P1-14) ─── */}
          <fieldset className="space-y-2 border-t pt-3">
            <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">
              공급자 검증 (P1-14)
            </legend>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={!!filter.supplierVerified}
                onChange={(e) => update({ supplierVerified: e.target.checked || undefined })}
                aria-label="검증된 셀러만"
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
              />
              <span>검증된 셀러만</span>
            </label>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="filter-min-supplier-rating">최소 평점</label>
                <span className="tabular-nums">{(filter.minSupplierRating ?? 0).toFixed(1)}점 이상</span>
              </div>
              <input
                id="filter-min-supplier-rating"
                type="range"
                min={RATING_MIN}
                max={RATING_MAX}
                step={0.5}
                value={filter.minSupplierRating ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  update({ minSupplierRating: v > 0 ? v : undefined });
                }}
                aria-label="최소 평점"
                className="w-full accent-primary"
              />
            </div>
          </fieldset>

          {/* ─── 옵션 (hasImages / hasKc / R12 P1-10 데이터 완성도) + 정렬 ─── */}
          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">옵션</legend>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={!!filter.hasImages}
                  onChange={(e) => update({ hasImages: e.target.checked || undefined })}
                  aria-label="이미지 있는 후보만"
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                />
                <span>이미지 있는 것만</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={!!filter.hasKc}
                  onChange={(e) => update({ hasKc: e.target.checked || undefined })}
                  aria-label="KC 인증 있는 후보만"
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                />
                <span>KC 인증 있는 것만</span>
              </label>
              {/* 실제 판매/소스 URL 보유 — 사장 ④ (2026-05-31) */}
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={!!filter.hasSourceUrl}
                  onChange={(e) => update({ hasSourceUrl: e.target.checked || undefined })}
                  aria-label="실제 판매 URL 있는 후보만"
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                />
                <span>판매 URL 있는 것만</span>
              </label>
              {/* R12 P1-10 — 데이터 완성도 칩 3개 (송민호 R12-BE 정합) */}
              <div className="border-t pt-2">
                <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">데이터 완성도 (P1-10)</p>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={!!filter.hasMarketMatches}
                    onChange={(e) =>
                      update({ hasMarketMatches: e.target.checked || undefined })
                    }
                    aria-label="경쟁 상품 매칭 있는 후보만"
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                  />
                  <span>경쟁 상품 매칭 있음</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={!!filter.hasTrendSignals}
                    onChange={(e) =>
                      update({ hasTrendSignals: e.target.checked || undefined })
                    }
                    aria-label="트렌드 데이터 있는 후보만"
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                  />
                  <span>트렌드 데이터 있음</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={!!filter.hasOptions}
                    onChange={(e) => update({ hasOptions: e.target.checked || undefined })}
                    aria-label="옵션 있는 후보만"
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
                  />
                  <span>옵션 있음</span>
                </label>
              </div>
            </fieldset>

            {/* ─── R17-1 — 태그 필터 (R17-2 송민호 BE 병렬) ─── */}
            <TagFilterField
              selectedTags={filter.tags ?? []}
              onChange={(tags) => update({ tags: tags.length > 0 ? tags : undefined })}
            />

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-500 dark:text-slate-400">정렬</legend>
              <div className="flex gap-2">
                <select
                  value={filter.sortBy ?? 'createdAt'}
                  onChange={(e) => update({ sortBy: e.target.value as CandidateSortBy })}
                  aria-label="정렬 기준"
                  className="flex-1 min-h-11 rounded-md border px-2 py-1 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  value={filter.sortDir ?? 'desc'}
                  onChange={(e) => update({ sortDir: e.target.value as SortDir })}
                  aria-label="정렬 방향"
                  className="min-h-11 rounded-md border px-2 py-1 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="desc">내림차순</option>
                  <option value="asc">오름차순</option>
                </select>
              </div>
            </fieldset>
          </div>
        </div>
      )}
    </section>
  );
}

// ─── PriceDualSlider — 듀얼 슬라이더 + progress bar (R11 슬라이더 결함 2건 해소) ─────────────

interface PriceDualSliderProps {
  minValue: number;
  maxValue: number;
  onChange: (min: number, max: number) => void;
}

/**
 * 공급가 듀얼 슬라이더 — min/max 두 핸들 + 그 사이 시각 progress bar.
 *
 * R11 해소 결함:
 *   - [Medium] FILTER-PRICE-SLIDER-DUAL-RANGE-INDICATOR — 두 슬라이더 사이 시각 영역(primary/20) +
 *     min/max 라벨 명시로 어느 핸들이 min/max 인지 즉각 식별 가능.
 *   - [Medium] FILTER-PRICE-SLIDER-RIGHT-HANDLE-OVERLAP — onChange 시 PRICE_MIN_GAP(1000원) 강제로
 *     두 핸들이 겹쳐 조작 불가하는 결함 차단.
 *
 * 시각 구조:
 *   - 트랙 = relative h-2 슬레이트 배경
 *   - progress = absolute primary/30 (min~max 영역만 채색)
 *   - 두 input[type=range] 는 트랙 위에 absolute 로 쌓여 핸들만 노출 (라이브러리 미설치 → 순수 구현)
 *
 * 접근성: 각 핸들에 별도 aria-label (최소 공급가 / 최대 공급가).
 */
function PriceDualSlider({ minValue, maxValue, onChange }: PriceDualSliderProps) {
  // 트랙 위 progress bar 의 left/width 계산 (퍼센트)
  const range = PRICE_MAX - PRICE_MIN;
  const leftPct = ((minValue - PRICE_MIN) / range) * 100;
  const widthPct = ((maxValue - minValue) / range) * 100;

  const handleMinChange = (raw: number) => {
    // 최소 간격 강제 — min 이 max-gap 을 넘으면 max-gap 으로 클램프
    const next = Math.min(raw, maxValue - PRICE_MIN_GAP);
    onChange(Math.max(PRICE_MIN, next), maxValue);
  };

  const handleMaxChange = (raw: number) => {
    // 최소 간격 강제 — max 가 min+gap 미만이면 min+gap 으로 클램프
    const next = Math.max(raw, minValue + PRICE_MIN_GAP);
    onChange(minValue, Math.min(PRICE_MAX, next));
  };

  return (
    <div className="space-y-2">
      {/* 라벨 + 현재 값 */}
      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
        <label htmlFor="filter-min-price">공급가</label>
        <span className="tabular-nums">
          <span className="font-medium text-slate-700 dark:text-slate-200">{minValue.toLocaleString('ko-KR')}원</span>
          <span className="mx-1 text-slate-400">~</span>
          <span className="font-medium text-slate-700 dark:text-slate-200">{maxValue.toLocaleString('ko-KR')}원</span>
        </span>
      </div>

      {/* 트랙 + progress + 두 input range 세로 stack.
          arbitrary variants 회피 — 두 input 을 별도 행으로 나누고 progress 시각만 위에 둠.
          좁은 트랙 위에 input 을 stack 하면 thumb hit-test 충돌 + arbitrary variant 필요 →
          두 input 을 위/아래로 분리해 단순 + 표준 클래스만으로 구현. */}
      <div className="relative h-2 w-full rounded-full bg-slate-200">
        <div
          className="absolute top-0 h-2 rounded-full bg-primary"
          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
          aria-hidden
        />
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="w-8 text-xs text-slate-500 dark:text-slate-400">최소</span>
          <input
            id="filter-min-price"
            type="range"
            min={PRICE_MIN}
            max={PRICE_MAX}
            step={PRICE_STEP}
            value={minValue}
            onChange={(e) => handleMinChange(Number(e.target.value))}
            aria-label="최소 공급가"
            className="flex-1 accent-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-8 text-xs text-slate-500 dark:text-slate-400">최대</span>
          <input
            type="range"
            min={PRICE_MIN}
            max={PRICE_MAX}
            step={PRICE_STEP}
            value={maxValue}
            onChange={(e) => handleMaxChange(Number(e.target.value))}
            aria-label="최대 공급가"
            className="flex-1 accent-primary"
          />
        </div>
      </div>

      {/* min/max 경계 라벨 (운영자 가독성 보조) */}
      <div className="flex justify-between text-xs text-slate-400">
        <span>{PRICE_MIN.toLocaleString('ko-KR')}원</span>
        <span>{PRICE_MAX.toLocaleString('ko-KR')}원</span>
      </div>
    </div>
  );
}

// ─── TagFilterField — 태그 다중 선택 + autocomplete (R17-1) ─────────────

interface TagFilterFieldProps {
  selectedTags: string[];
  onChange: (tags: string[]) => void;
}

/**
 * 태그 필터 입력 — 워크스페이스 distinct 태그 autocomplete + 자유 입력.
 *
 * BE 미도래 시 풀이 빈 배열 — autocomplete 0 + 자유 입력 가능 (사용자가 직접 입력한 태그도 URL 송신).
 * 선택된 태그는 칩 + X 버튼으로 제거.
 */
function TagFilterField({ selectedTags, onChange }: TagFilterFieldProps) {
  const workspaceTagsQuery = useWorkspaceTags();
  // R18-2 — BE 라이브 정합. CandidateTag 객체 풀에서 name 만 추출.
  // useMemo 로 pool 안정화 — workspaceTagsQuery.data.items 객체 reference 변경 시
  // name 배열만 추출하여 suggestions 재계산 회피.
  const pool = useMemo<string[]>(
    () => (workspaceTagsQuery.data?.items ?? []).map((t) => t.name),
    [workspaceTagsQuery.data?.items],
  );
  const [input, setInput] = useState('');

  const suggestions = useMemo<string[]>(() => {
    if (input.trim().length === 0) return [];
    const lowered = input.trim().toLowerCase();
    return pool
      .filter(
        (t: string) =>
          t.toLowerCase().includes(lowered) && !selectedTags.includes(t),
      )
      .slice(0, 6);
  }, [pool, input, selectedTags]);

  const add = (raw: string) => {
    const t = raw.trim();
    if (t.length === 0 || selectedTags.includes(t)) return;
    onChange([...selectedTags, t]);
    setInput('');
  };

  const remove = (t: string) => {
    onChange(selectedTags.filter((x) => x !== t));
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
        <Tag className="h-3 w-3 text-indigo-600" aria-hidden />
        태그 (R17-2 BE 병렬)
      </legend>

      {/* 선택된 태그 칩 */}
      {selectedTags.length > 0 && (
        <ul
          className="flex flex-wrap items-center gap-1"
          role="list"
          aria-label={`선택된 태그 ${selectedTags.length}개`}
        >
          {selectedTags.map((t) => (
            <li key={t} role="listitem">
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                <Tag className="h-3 w-3" aria-hidden />
                {t}
                <button
                  type="button"
                  onClick={() => remove(t)}
                  aria-label={`태그 '${t}' 제거`}
                  className="ml-0.5 rounded-full p-0.5 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                >
                  <X className="h-2.5 w-2.5" aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* 입력 + autocomplete */}
      <div className="relative">
        <label htmlFor="filter-tag-input" className="sr-only">
          태그 입력
        </label>
        <input
          id="filter-tag-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(input);
            }
          }}
          placeholder="태그 입력 (Enter 로 추가)"
          maxLength={30}
          autoComplete="off"
          aria-label="태그 검색"
          className="w-full rounded-md border px-2 py-1 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        {suggestions.length > 0 && (
          <ul
            className="absolute left-0 right-0 z-10 mt-1 max-h-40 overflow-y-auto rounded-md border bg-white dark:bg-slate-900 text-xs shadow-lg"
            role="listbox"
            aria-label="태그 제안"
          >
            {suggestions.map((s: string) => (
              <li key={s} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => add(s)}
                  className="flex w-full items-center gap-1 px-2 py-1 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  <Tag className="h-3 w-3 text-indigo-500" aria-hidden />
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {pool.length === 0 && (
        <p className="text-[11px] text-slate-400">
          BE 도래 전 — 자유 입력 가능 (R17-2 송민호).
        </p>
      )}
    </fieldset>
  );
}
