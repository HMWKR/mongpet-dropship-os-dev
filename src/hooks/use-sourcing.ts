/**
 * 소싱 실행(SourcingRun) 훅 — 목록/단건/요약 조회 + New Run 생성 + 삭제(APPROVER).
 *
 * PERF-02 정합: queryKey 팩토리 + mutation 성공 시 영향 prefix 만 invalidate.
 * delete 는 단건 detail/summary 캐시는 removeQueries (자원 자체가 사라짐) + lists 만 invalidate.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { candidateKeys } from '@/hooks/use-candidates';
import type {
  CreateSourcingRunInput,
  Paginated,
  SourcingRun,
  SourcingRunFilter,
  SourcingRunSummary,
} from '@/types';

export const sourcingKeys = {
  all: ['sourcing-runs'] as const,
  lists: () => [...sourcingKeys.all, 'list'] as const,
  /**
   * R37 Phase B (김하은 + 황지원, 2026-05-27) — queryKey filter 영역 확장.
   *   기존: list(page, limit) — 2 키 단일 변형
   *   확장: list(filter) — filter 객체 직렬화 변형. React Query 가 deep equality 로 캐시 분리.
   *   회귀 안전: 기존 호출처 0건 (use-sourcing 내부 hook 만 sourcingKeys.list 사용).
   */
  list: (filter: SourcingRunFilter) => [...sourcingKeys.lists(), filter] as const,
  detailRoot: () => [...sourcingKeys.all, 'detail'] as const,
  detail: (id: string) => [...sourcingKeys.detailRoot(), id] as const,
  summaryRoot: () => [...sourcingKeys.all, 'summary'] as const,
  summary: (id: string) => [...sourcingKeys.summaryRoot(), id] as const,
};

/**
 * R37 Phase B (김하은, 2026-05-27) — SourcingRunFilter → URL search params 빌드.
 *
 * /candidates buildCandidateQuery 패턴 정합 — 모든 필드 optional 처리.
 * BE listQuerySchema 정합:
 *   - status: string array → comma-separated
 *   - platforms: string array → comma-separated
 *   - 기타: 단일 값 그대로
 */
function buildSourcingQuery(filter: SourcingRunFilter): string {
  const params = new URLSearchParams();
  if (filter.page !== undefined) params.set('page', String(filter.page));
  if (filter.limit !== undefined) params.set('limit', String(filter.limit));
  if (filter.keyword && filter.keyword.trim().length > 0) params.set('keyword', filter.keyword.trim());
  if (filter.status && filter.status.length > 0) params.set('status', filter.status.join(','));
  if (filter.platforms && filter.platforms.length > 0) params.set('platforms', filter.platforms.join(','));
  if (filter.category) params.set('category', filter.category);
  if (filter.totalCandidatesMin !== undefined) params.set('totalCandidatesMin', String(filter.totalCandidatesMin));
  if (filter.totalCandidatesMax !== undefined) params.set('totalCandidatesMax', String(filter.totalCandidatesMax));
  if (filter.dateFrom) params.set('dateFrom', filter.dateFrom);
  if (filter.dateTo) params.set('dateTo', filter.dateTo);
  if (filter.sortBy) params.set('sortBy', filter.sortBy);
  return params.toString();
}

/**
 * Z-20 fix (2026-05-26) — D-Z-CIG-026/027 sourcing 진행 중 자동 polling.
 *
 * **운영 시맨틱**:
 *   - PENDING/RUNNING 상태인 run 이 있는 동안 5초 마다 list/detail/summary refetch.
 *   - 완료(SUCCEEDED/PARTIAL/FAILED/CANCELLED) 후 polling 중단.
 *   - 사장 페어 walk 결함: "진행 중 자동 polling 부재 → 사장 직접 reload 의무" 해소.
 *
 * **선택 이유**:
 *   - React Query `refetchInterval` 함수형 → query 응답 기반 동적 결정 가능.
 *   - polling 종료 자동화 (RUNNING → SUCCEEDED 전환 시 자동 중단) → 부하 최소.
 */
const RUN_ACTIVE_STATUSES = ['PENDING', 'RUNNING'] as const;
const POLLING_INTERVAL_MS = 5_000;

function isRunActive(status: string | undefined): boolean {
  return Boolean(status && (RUN_ACTIVE_STATUSES as readonly string[]).includes(status));
}

/**
 * R37 Phase B (김하은 + 황지원, 2026-05-27) — useSourcingRuns 시그니처 확장.
 *
 * 이전: useSourcingRuns(page, limit) — 2 파라미터
 * 이후: useSourcingRuns(filter: SourcingRunFilter) — filter 객체 단일 (page/limit 포함)
 *
 * 호환성: 모든 기존 호출처는 page/limit 만 영속이라 `{ page, limit }` 형태로 호출 영역 변경 필요.
 *   본 R37 라운드에서 sourcing/page.tsx 호출처도 함께 변경 영속.
 */
export function useSourcingRuns(filter: SourcingRunFilter = { page: 1, limit: 20 }) {
  // default 영역 영속: page/limit 미명시 시 1/20
  const normalized: SourcingRunFilter = { page: 1, limit: 20, ...filter };
  const queryString = buildSourcingQuery(normalized);
  return useQuery<Paginated<SourcingRun>, ApiError>({
    queryKey: sourcingKeys.list(normalized),
    queryFn: () => api.get<Paginated<SourcingRun>>(`/api/sourcing-runs?${queryString}`),
    // Z-20: list 응답에 PENDING/RUNNING 1+개 있으면 5초 polling.
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasActive = data.items.some((r) => isRunActive(r.status as string));
      return hasActive ? POLLING_INTERVAL_MS : false;
    },
  });
}

export function useSourcingRun(id: string | undefined) {
  return useQuery<SourcingRun, ApiError>({
    queryKey: sourcingKeys.detail(id ?? ''),
    queryFn: () => api.get<SourcingRun>(`/api/sourcing-runs/${id}`),
    enabled: Boolean(id),
    // Z-20: run 상세 — PENDING/RUNNING 시 5초 polling.
    refetchInterval: (query) => (isRunActive(query.state.data?.status as string) ? POLLING_INTERVAL_MS : false),
  });
}

export function useSourcingRunSummary(id: string | undefined) {
  return useQuery<SourcingRunSummary, ApiError>({
    queryKey: sourcingKeys.summary(id ?? ''),
    queryFn: () => api.get<SourcingRunSummary>(`/api/sourcing-runs/${id}/summary`),
    enabled: Boolean(id),
    // Z-20: summary — 같은 run 진행 중 candidate 수 갱신.
    refetchInterval: (query) => (isRunActive(query.state.data?.status as string) ? POLLING_INTERVAL_MS : false),
  });
}

export function useCreateSourcingRun() {
  const queryClient = useQueryClient();
  return useMutation<SourcingRun, ApiError, CreateSourcingRunInput>({
    mutationFn: (body) => api.post<SourcingRun>('/api/sourcing-runs', body),
    onSuccess: () => {
      // 신규 run 생성 → runs 목록만 영향(기존 run 상세/요약은 불변).
      void queryClient.invalidateQueries({ queryKey: sourcingKeys.lists(), refetchType: 'active' });
    },
  });
}

/**
 * BE 응답 형상 (server/src/routes/sourcing.ts DELETE /:id):
 *   { deleted: true, runId, cascadedCandidates }
 *
 * 가드(BE 4중):
 *   - 400 VALIDATION_ERROR        : UUID 형식 오류
 *   - 404 NOT_FOUND               : 존재하지 않거나 타 워크스페이스
 *   - 409 RUN_IN_PROGRESS         : RUNNING/PENDING 상태
 *   - 409 EXPORTED_CANDIDATES_EXIST: petshop export 된 후보 존재 (감사 추적 보존)
 *
 * onSuccess 정밀 무효화 (PERF-02):
 *   - removeQueries: 단건 detail/summary 캐시 — 자원 자체가 사라졌으므로 refetch 무의미
 *   - invalidate: lists() — 목록에서 행 제거 + total 감소 반영
 *   - invalidate: candidateKeys.lists() — cascade 로 SourcingCandidate 행 다수 삭제됨,
 *                   /candidates?runId={deletedId} 목록과 다른 필터 조합 list 캐시 모두 stale.
 *                   candidate detail 은 cascade 제거되었으나 단건 직접 GET 시 BE 가 404 응답하므로
 *                   기존 detail 캐시는 무효화 없이 둠 (사용자가 진입 시 404 자연스럽게 노출).
 */
export function useDeleteSourcingRun() {
  const queryClient = useQueryClient();
  return useMutation<
    { deleted: boolean; runId: string; cascadedCandidates: number },
    ApiError,
    { id: string }
  >({
    mutationFn: ({ id }) =>
      api.delete<{ deleted: boolean; runId: string; cascadedCandidates: number }>(
        `/api/sourcing-runs/${id}`,
      ),
    onSuccess: (_data, vars) => {
      // 단건 detail/summary 는 자원 소멸 → 캐시 제거 (refetch 무의미, 404 트래픽 방지).
      queryClient.removeQueries({ queryKey: sourcingKeys.detail(vars.id) });
      queryClient.removeQueries({ queryKey: sourcingKeys.summary(vars.id) });
      // 목록만 갱신 (행 제거 + total 감소).
      void queryClient.invalidateQueries({
        queryKey: sourcingKeys.lists(),
        refetchType: 'active',
      });
      // cascade — 동 run 후보 목록 캐시 stale. runId 필터 조합을 포함한 모든 list 무효화.
      void queryClient.invalidateQueries({
        queryKey: candidateKeys.lists(),
        refetchType: 'active',
      });
    },
  });
}
