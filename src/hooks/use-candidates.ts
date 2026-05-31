/**
 * 소싱 후보 훅 — 목록(16필드 필터/페이지) / 상세 + 결정 액션(approve/hold/reject/watchlist).
 *
 * R10 Phase 2 FE 확장 (2026-05-24, 김하은):
 *   - `CandidateFilter` 16 필드 전부 queryKey + URLSearchParams 송신에 반영.
 *   - 빈 값/undefined 는 URLSearchParams 에 넣지 않음 — BE default 적용 + URL 가독성.
 *   - `categoryPath` 배열은 `category` 키를 다중 반복(`?category=A&category=B`)로 송신 — BE 가 `.array()` 또는
 *     `req.query.category` 의 string|string[] 분기로 수신. 16 필드 중 유일한 배열 필드.
 *
 * 결정 mutation 성공 시 목록 + 해당 상세 invalidate (낙관적 갱신 대신 재조회로 일관성 보장).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  CandidateFilter,
  Paginated,
  SourcingCandidate,
  SourcingCandidateDetail,
} from '@/types';

export const candidateKeys = {
  all: ['candidates'] as const,
  // lists()/details() = 정밀 무효화용 prefix. invalidateQueries 는 queryKey prefix 매칭이므로
  // lists() 하나로 모든 필터/페이지 조합 list 만 좁혀 무효화(detail 은 건드리지 않음).
  lists: () => [...candidateKeys.all, 'list'] as const,
  /**
   * R10 — queryKey 에 16 필드 전부 포함. 필터 조합별 캐시 격리 (다른 탭/필터로 전환 후 돌아와도 즉시 표시).
   * 배열(categoryPath)은 정렬 후 join 으로 안정 key — 같은 값이면 동일 key.
   */
  list: (f: CandidateFilter) =>
    [
      ...candidateKeys.lists(),
      f.runId ?? '',
      f.status ?? '',
      f.keyword ?? '',
      f.imageRightsStatus ?? '',
      f.descriptionRightsStatus ?? '',
      f.copyRightsStatus ?? '',
      f.platform ?? '',
      f.minSupplyPrice ?? '',
      f.maxSupplyPrice ?? '',
      f.minMarginRate ?? '',
      f.minScore ?? '',
      (f.categoryPath ?? []).slice().sort().join(','),
      f.hasImages ?? '',
      f.hasKc ?? '',
      f.hasSourceUrl ?? '',
      // R12 P1-14 — 공급자 메타 (R14-1: BE 키 SSoT)
      f.supplierLocation ?? '',
      f.minShippingDays ?? '',
      f.maxShippingDays ?? '',
      f.moqMode ?? '',
      f.supplierVerified ?? '',
      f.minSupplierRating ?? '',
      // R12 P1-10 — 데이터 완성도
      f.hasMarketMatches ?? '',
      f.hasTrendSignals ?? '',
      f.hasOptions ?? '',
      // R17-1 — 태그 다중 (안정 정렬 join — categoryPath 패턴 동일)
      (f.tags ?? []).slice().sort().join(','),
      f.sortBy ?? 'createdAt',
      f.sortDir ?? 'desc',
      f.page ?? 1,
      f.limit ?? 20,
    ] as const,
  details: () => [...candidateKeys.all, 'detail'] as const,
  detail: (id: string) => [...candidateKeys.details(), id] as const,
};

/**
 * URL 쿼리스트링 빌더 — 16 필드 → URLSearchParams.
 *
 * 정책:
 *   - undefined / 빈 문자열 / 빈 배열 → 송신 0 (BE default 보존)
 *   - boolean → 'true'/'false' 문자열 (BE 가 z.preprocess 또는 .transform 으로 boolean 복원)
 *   - 배열(categoryPath) → 같은 키 다중 append (`?category=APPAREL&category=HARNESS`)
 *   - 숫자 → String(n)
 *   - 페이지/limit 기본값 명시 (1/20)
 */
function buildListQuery(filter: CandidateFilter): string {
  const params = new URLSearchParams();

  // 식별
  if (filter.runId) params.set('runId', filter.runId);

  // 검색
  if (filter.keyword && filter.keyword.trim().length > 0) {
    params.set('keyword', filter.keyword.trim());
  }

  // 상태/권리/플랫폼
  if (filter.status) params.set('status', filter.status);
  if (filter.imageRightsStatus) params.set('imageRightsStatus', filter.imageRightsStatus);
  if (filter.descriptionRightsStatus) {
    params.set('descriptionRightsStatus', filter.descriptionRightsStatus);
  }
  if (filter.copyRightsStatus) params.set('copyRightsStatus', filter.copyRightsStatus);
  if (filter.platform) params.set('platform', filter.platform);

  // 가격 범위 — 0 도 유효값(완전 무료)이라 typeof number 로 분기, NaN 만 회피
  if (typeof filter.minSupplyPrice === 'number' && !Number.isNaN(filter.minSupplyPrice)) {
    params.set('minSupplyPrice', String(filter.minSupplyPrice));
  }
  if (typeof filter.maxSupplyPrice === 'number' && !Number.isNaN(filter.maxSupplyPrice)) {
    params.set('maxSupplyPrice', String(filter.maxSupplyPrice));
  }

  // 수치 임계
  if (typeof filter.minMarginRate === 'number' && filter.minMarginRate > 0) {
    params.set('minMarginRate', String(filter.minMarginRate));
  }
  if (typeof filter.minScore === 'number' && filter.minScore > 0) {
    params.set('minScore', String(filter.minScore));
  }

  // 카테고리 다중
  if (Array.isArray(filter.categoryPath) && filter.categoryPath.length > 0) {
    for (const c of filter.categoryPath) {
      if (c && c.length > 0) params.append('category', c);
    }
  }

  // 부울 — true 일 때만 송신 (false 는 BE default 와 동치)
  if (filter.hasImages) params.set('hasImages', 'true');
  if (filter.hasKc) params.set('hasKc', 'true');
  if (filter.hasSourceUrl) params.set('hasSourceUrl', 'true');

  // R12 P1-14 — 공급자 메타 (R14-1: BE 키 SSoT — supplierVerified/minSupplierRating/minShippingDays)
  if (filter.supplierLocation) params.set('supplierLocation', filter.supplierLocation);
  if (typeof filter.minShippingDays === 'number' && filter.minShippingDays > 0) {
    params.set('minShippingDays', String(filter.minShippingDays));
  }
  if (typeof filter.maxShippingDays === 'number' && filter.maxShippingDays > 0) {
    params.set('maxShippingDays', String(filter.maxShippingDays));
  }
  if (filter.moqMode) params.set('moqMode', filter.moqMode);
  if (filter.supplierVerified) params.set('supplierVerified', 'true');
  if (typeof filter.minSupplierRating === 'number' && filter.minSupplierRating > 0) {
    params.set('minSupplierRating', String(filter.minSupplierRating));
  }
  // R12 P1-10 — 데이터 완성도 칩
  if (filter.hasMarketMatches) params.set('hasMarketMatches', 'true');
  if (filter.hasTrendSignals) params.set('hasTrendSignals', 'true');
  if (filter.hasOptions) params.set('hasOptions', 'true');

  // R17-1 — 태그 다중. BE candidates.ts Zod 키 'tagIds' 정합 (R-HBA: 'tag'→'tagIds' 키 정정).
  if (Array.isArray(filter.tags) && filter.tags.length > 0) {
    for (const t of filter.tags) {
      if (t && t.length > 0) params.append('tagIds', t);
    }
  }

  // 정렬
  if (filter.sortBy && filter.sortBy !== 'createdAt') params.set('sortBy', filter.sortBy);
  if (filter.sortDir && filter.sortDir !== 'desc') params.set('sortDir', filter.sortDir);

  // 페이지/limit (항상 송신 — BE 가 명시값 기대)
  params.set('page', String(filter.page ?? 1));
  params.set('limit', String(filter.limit ?? 20));

  return params.toString();
}

export function useCandidates(filter: CandidateFilter) {
  return useQuery<Paginated<SourcingCandidate>, ApiError>({
    queryKey: candidateKeys.list(filter),
    queryFn: () => api.get<Paginated<SourcingCandidate>>(`/api/candidates?${buildListQuery(filter)}`),
  });
}

export function useCandidate(id: string | undefined) {
  return useQuery<SourcingCandidateDetail, ApiError>({
    queryKey: candidateKeys.detail(id ?? ''),
    queryFn: () => api.get<SourcingCandidateDetail>(`/api/candidates/${id}`),
    enabled: Boolean(id),
  });
}

type DecisionAction = 'approve' | 'hold' | 'reject';

export function useCandidateDecision(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingCandidate, ApiError, { action: DecisionAction; reason?: string }>({
    mutationFn: ({ action, reason }) =>
      api.post<SourcingCandidate>(`/api/candidates/${candidateId}/${action}`, { reason }),
    onSuccess: () => {
      // 결정은 (a) 해당 후보 상세 + (b) 상태 필터 멤버십이 바뀌는 모든 list 에만 영향.
      // active(현재 마운트된) list 만 즉시 재조회하고, 백그라운드 캐시는 stale 표시만.
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: candidateKeys.detail(candidateId) });
    },
  });
}

export type BulkDecisionAction = 'approve' | 'hold' | 'reject';

/** bulk 결정 결과 — BE /api/candidates/bulk/{action} 응답 (부분 성공 보고). */
export interface BulkDecisionResult {
  requested: number;
  applied: number;
  skipped: number;
  action: string;
}

/**
 * HBA O1-B (2026-05-31) — 다중 후보 일괄 결정.
 *   BE 가 applyDecision(SEC-01 workspace 격리) 순차 실행 → 타 workspace/없는 후보는 skipped.
 *   성공 시 list 캐시만 invalidate (선택 해제로 상세는 무관).
 */
export function useBulkDecision() {
  const queryClient = useQueryClient();
  return useMutation<
    BulkDecisionResult,
    ApiError,
    { candidateIds: string[]; action: BulkDecisionAction; reason?: string }
  >({
    mutationFn: ({ candidateIds, action, reason }) =>
      api.post<BulkDecisionResult>(`/api/candidates/bulk/${action}`, { candidateIds, reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
    },
  });
}

/**
 * R29 Step 2-B-1 — channelVariants 편집 mutation.
 *
 * PATCH /api/candidates/:id/channel-variants
 *  - body: { channelVariants: ChannelVariants | null | {} }
 *  - 400 시 ApiError.code='CHANNEL_VARIANTS_INVALID' + details: ChannelVariantError[] (8 에러 코드)
 *  - 성공 시 list + detail 둘 다 invalidate.
 */
export type ChannelVariantPayload = {
  copy: string;
  images: string[];
  utm: string;
  pricing: { feeRate: number };
  policy: { allowAds: boolean };
};
export type ChannelVariants = Partial<Record<'coupang' | 'smartstore' | 'gmarket', ChannelVariantPayload>>;

export function useCandidateChannelVariants(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingCandidate, ApiError, { channelVariants: ChannelVariants }>({
    mutationFn: ({ channelVariants }) =>
      api.patch<SourcingCandidate>(`/api/candidates/${candidateId}/channel-variants`, {
        channelVariants,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: candidateKeys.detail(candidateId) });
    },
  });
}

/**
 * PATCH /api/candidates/:id/size-chart — Stage 4-4 (R30 plan, 2026-05-25, fe-lead).
 *
 * 운영자 수동 사이즈표 오버라이드. SupplierSizeMapping 자동 매핑이 없거나 잘못된 경우.
 *
 *  - body: { sizeChart: { unit, rows[], sourceConfidence? } | null }
 *  - null = 명시 제거 (sizeChart 키 자체 삭제).
 *  - 400 시 ApiError.code='VALIDATION_ERROR'.
 *  - 성공 시 detail invalidate (자동 매핑 후 candidate.product.sizeChart 재조회).
 */
// CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
//   기존 인라인 타입 → shared/types/supplier-size-mapping-schema.ts SSoT 사용.
//   BE/FE Zod SSoT 정합 (sizeChartFormSchema z.infer).
import type {
  SizeChartFormInput,
  SizeChartRowSchemaInput,
} from '@shared/types/supplier-size-mapping-schema';

export type SizeChartRowInput = SizeChartRowSchemaInput;
export type SizeChartInput = SizeChartFormInput | null;

export function useCandidateSizeChart(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingCandidate, ApiError, { sizeChart: SizeChartInput }>({
    mutationFn: ({ sizeChart }) =>
      api.patch<SourcingCandidate>(`/api/candidates/${candidateId}/size-chart`, {
        sizeChart,
      }),
    onSuccess: () => {
      // CR-fix B5-2 (이서현) — list 캐시 invalidate 추가.
      //   useCandidateChannelVariants 동등 패턴 + useCandidateDecision 정합.
      //   향후 candidate 목록 카드가 product.sizeChart 표시 시 stale 회피.
      void queryClient.invalidateQueries({ queryKey: candidateKeys.detail(candidateId) });
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
    },
  });
}

export function useCandidateWatchlist(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingCandidate, ApiError, { reason?: string }>({
    mutationFn: ({ reason }) =>
      api.post<SourcingCandidate>(`/api/candidates/${candidateId}/watchlist`, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: candidateKeys.detail(candidateId) });
    },
  });
}
