'use client';

/**
 * Ads Spy 훅 — R14-FE NEW-3 (김하은, 김태훈 R13-2 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/ads-spy.ts):
 *   - GET  /api/admin/ads-spy?source=&keyword=&category=&newOnly=&minDaysActive=&page=&limit=
 *     → `{ items: ExternalAdSnapshot[], total, page, limit, totalPages }`
 *   - POST /api/admin/ads-spy/sync
 *       body { source?, category?, keyword?, newOnly?, minDaysActive?, limit? }
 *     → `{ synced: number, items: [...] }` (어댑터 호출 + DB upsert)
 *   - POST /api/admin/ads-spy/:id/inspire
 *       body { targetType, targetId, reason?, similarity? }
 *     → AdInspiration (201)
 *
 * 권한 (BE 정합):
 *   - GET 큐 조회 : OPERATOR 이상 (일상 영감 탐색).
 *   - POST sync   : APPROVER 전용 (외부 API 호출 + 비용 발생 행위 — 운영 등급 분리).
 *   - POST inspire: OPERATOR 이상 (영감 매핑은 일상 콘텐츠 기획 작업).
 *
 * 정밀 invalidate (PERF-02 정합):
 *   - sync 성공 시 adsSpyKeys.listRoot() 만 invalidate — 모든 필터 조합 list stale, detail 캐시 없음.
 *   - inspire 성공 시 별도 invalidate 없음 — 광고 자체 변화 0, AdInspiration 은 향후 별 라우트.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  AdInspireInput,
  AdInspiration,
  AdsSpyListQuery,
  AdsSpyNewEntriesQuery,
  AdsSpyNewEntriesResult,
  AdsSpySyncInput,
  AdsSpySyncResult,
  ExternalAdSnapshot,
  Paginated,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const adsSpyKeys = {
  all: ['ads-spy'] as const,
  listRoot: () => [...adsSpyKeys.all, 'list'] as const,
  /**
   * queryKey 에 7 필드 전부 포함. 필터 조합별 캐시 격리.
   * boolean 은 false 도 명시 — undefined 와 다른 키 (BE 가 false 명시 시 newOnly=false 송신).
   */
  list: (q: AdsSpyListQuery) =>
    [
      ...adsSpyKeys.listRoot(),
      q.source ?? '',
      q.keyword ?? '',
      q.category ?? '',
      q.newOnly ?? '',
      q.minDaysActive ?? '',
      // R24-1 — sortBy 도 캐시 격리 (BE sortBy 통합 의제 — 미지원 시 동일 결과지만 키는 분리).
      q.sortBy ?? '',
      q.page ?? 1,
      q.limit ?? 20,
    ] as const,
  /** R24-1 NEW-10 (송민호 R23-3 BE) — 새 광고 진입 큐 (firstSeenAt DESC). */
  newEntriesRoot: () => [...adsSpyKeys.all, 'new-entries'] as const,
  newEntries: (q: AdsSpyNewEntriesQuery) =>
    [
      ...adsSpyKeys.newEntriesRoot(),
      q.days ?? 7,
      q.minAiScore ?? '',
      q.source ?? '',
      q.limit ?? 20,
    ] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

/**
 * 필터 → URLSearchParams.
 *
 * 정책:
 *   - undefined / 빈 문자열 → 송신 0 (BE default)
 *   - boolean → 'true' 만 송신 (false 는 default 와 동치)
 *   - 숫자 → String(n) (0 은 의미 있는 값이라 송신)
 *   - 페이지/limit 는 항상 명시 (BE 가 명시 기대)
 */
function buildAdsSpyQuery(q: AdsSpyListQuery): string {
  const params = new URLSearchParams();
  if (q.source) params.set('source', q.source);
  if (q.keyword && q.keyword.trim().length > 0) params.set('keyword', q.keyword.trim());
  if (q.category && q.category.trim().length > 0) params.set('category', q.category.trim());
  if (q.newOnly === true) params.set('newOnly', 'true');
  if (typeof q.minDaysActive === 'number' && q.minDaysActive > 0) {
    params.set('minDaysActive', String(q.minDaysActive));
  }
  // R24-1 — BE sortBy 통합 의제 (BE 미지원 시 무시, 향후 R24+ 자동 반영).
  if (q.sortBy && q.sortBy !== 'default') {
    params.set('sortBy', q.sortBy);
  }
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  return params.toString();
}

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * Ads Spy 큐 목록 — OPERATOR 이상 호출 가능.
 *
 * `enabled` 미지정 시 항상 호출. 권한 가드(VIEWER 차단)는 페이지 컴포넌트 책임.
 */
export function useAdsSpy(query: AdsSpyListQuery = {}, options?: { enabled?: boolean }) {
  return useQuery<Paginated<ExternalAdSnapshot>, ApiError>({
    queryKey: adsSpyKeys.list(query),
    queryFn: () =>
      api.get<Paginated<ExternalAdSnapshot>>(`/api/admin/ads-spy?${buildAdsSpyQuery(query)}`),
    enabled: options?.enabled ?? true,
  });
}

// ─── R24-1 NEW-11 — 광고 단건 조회 (캐시 우선 + fallback list) ─────────────────

/**
 * 광고 ID 로 단건 조회 — BE 가 단건 GET /:id 미제공이라 list 캐시 + fallback 으로 환원.
 *
 * 전략:
 *   1. React Query 의 list 캐시들을 traverse 하여 해당 ID 가 이미 있으면 그것 반환.
 *   2. 캐시 미스 시 BE GET /api/admin/ads-spy?limit=100 호출하여 find.
 *
 * 한계:
 *   - 단일 페이지(limit 100) 외에 있는 광고는 발견 불가 — BE 가 단건 라우트 추가 시 자연 폐기.
 *   - 본 fallback 은 광고 상세 페이지 mount 시 1회 호출 — 비용 안전.
 */
export function useExternalAdById(
  adSnapshotId: string | undefined,
  options?: { enabled?: boolean },
) {
  const qc = useQueryClient();
  return useQuery<ExternalAdSnapshot | null, ApiError>({
    queryKey: [...adsSpyKeys.all, 'detail-by-id', adSnapshotId ?? ''],
    queryFn: async () => {
      if (!adSnapshotId) return null;

      // 1. 기존 list 캐시 traverse — listRoot 하위 모든 캐시 검사.
      const cached = qc.getQueriesData<Paginated<ExternalAdSnapshot>>({
        queryKey: adsSpyKeys.listRoot(),
      });
      for (const [, data] of cached) {
        if (!data) continue;
        const found = data.items.find((ad) => ad.id === adSnapshotId);
        if (found) return found;
      }

      // 2. fallback — 큰 list 호출 후 find.
      const params = new URLSearchParams({ page: '1', limit: '100' });
      const list = await api.get<Paginated<ExternalAdSnapshot>>(
        `/api/admin/ads-spy?${params.toString()}`,
      );
      const match = list.items.find((ad) => ad.id === adSnapshotId);
      return match ?? null;
    },
    enabled: options?.enabled ?? Boolean(adSnapshotId),
  });
}

// ─── R24-1 NEW-10 — 새 광고 진입 큐 (송민호 R23-3 BE 와 1:1) ───────────────────

/**
 * 새 광고 진입 큐 쿼리스트링 빌더 — 4 필드 전부 명시.
 *
 * - days 미지정 시 BE default 7 (FE 도 default 7 송신해 명시성 우선).
 * - minAiScore 0/undefined 는 송신 0 (BE 미설정 시 전체 반환).
 */
function buildNewEntriesQuery(q: AdsSpyNewEntriesQuery): string {
  const params = new URLSearchParams();
  params.set('days', String(q.days ?? 7));
  if (typeof q.minAiScore === 'number' && q.minAiScore > 0) {
    params.set('minAiScore', String(q.minAiScore));
  }
  if (q.source) params.set('source', q.source);
  if (typeof q.limit === 'number') params.set('limit', String(q.limit));
  return params.toString();
}

/**
 * 새 광고 진입 큐 — Dropispy `new this week` 벤치마크 (송민호 R23-3 NEW-10).
 *
 * `firstSeenAt >= now - days` 후보를 시간순(DESC) 반환. 운영자가 시즌 트렌드 신호 +
 * 경쟁사 신상 push 광고를 추적. BE max days 30 (1개월 이상은 *진입* 의미 희석).
 *
 * 사용 패턴:
 *   ```tsx
 *   const newEntries = useAdsSpyNewEntries({ days: 7 });
 *   const badge = newEntries.data?.count ?? 0;
 *   ```
 */
export function useAdsSpyNewEntries(
  query: AdsSpyNewEntriesQuery = {},
  options?: { enabled?: boolean },
) {
  return useQuery<AdsSpyNewEntriesResult, ApiError>({
    queryKey: adsSpyKeys.newEntries(query),
    queryFn: () =>
      api.get<AdsSpyNewEntriesResult>(
        `/api/admin/ads-spy/new-entries?${buildNewEntriesQuery(query)}`,
      ),
    enabled: options?.enabled ?? true,
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/**
 * 전체 sync — APPROVER 전용 (외부 API 비용 발생). 어댑터 호출 → ExternalAdSnapshot upsert.
 *
 * 성공 시 listRoot() invalidate — 모든 필터 조합 list 새 결과 노출.
 */
export function useAdsSpySync() {
  const qc = useQueryClient();
  return useMutation<AdsSpySyncResult, ApiError, AdsSpySyncInput>({
    mutationFn: (body) =>
      api.post<AdsSpySyncResult>(`/api/admin/ads-spy/sync`, body ?? {}),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: adsSpyKeys.listRoot(),
        refetchType: 'active',
      });
      // R24-1 — sync 가 새 광고를 영속하면 new-entries 큐도 변동 (firstSeenAt 신규 진입).
      void qc.invalidateQueries({
        queryKey: adsSpyKeys.newEntriesRoot(),
        refetchType: 'active',
      });
    },
  });
}

/**
 * AdInspiration 매핑 — 광고 → 후보/브리프/자산.
 *
 * BE 가 201 + AdInspiration 반환. 별도 invalidate 없음 (광고 자체 변화 0).
 * 본 mutation 의 onSuccess 후 호출 측이 토스트/모달 닫기 책임.
 */
export function useInspireAd() {
  return useMutation<
    AdInspiration,
    ApiError,
    { adSnapshotId: string; body: AdInspireInput }
  >({
    mutationFn: ({ adSnapshotId, body }) =>
      api.post<AdInspiration>(`/api/admin/ads-spy/${adSnapshotId}/inspire`, body),
  });
}
