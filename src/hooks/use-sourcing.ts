'use client';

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
  SourcingRunSummary,
} from '@/types';

export const sourcingKeys = {
  all: ['sourcing-runs'] as const,
  lists: () => [...sourcingKeys.all, 'list'] as const,
  list: (page: number, limit: number) => [...sourcingKeys.lists(), page, limit] as const,
  detailRoot: () => [...sourcingKeys.all, 'detail'] as const,
  detail: (id: string) => [...sourcingKeys.detailRoot(), id] as const,
  summaryRoot: () => [...sourcingKeys.all, 'summary'] as const,
  summary: (id: string) => [...sourcingKeys.summaryRoot(), id] as const,
};

export function useSourcingRuns(page = 1, limit = 20) {
  return useQuery<Paginated<SourcingRun>, ApiError>({
    queryKey: sourcingKeys.list(page, limit),
    queryFn: () => api.get<Paginated<SourcingRun>>(`/api/sourcing-runs?page=${page}&limit=${limit}`),
  });
}

export function useSourcingRun(id: string | undefined) {
  return useQuery<SourcingRun, ApiError>({
    queryKey: sourcingKeys.detail(id ?? ''),
    queryFn: () => api.get<SourcingRun>(`/api/sourcing-runs/${id}`),
    enabled: Boolean(id),
  });
}

export function useSourcingRunSummary(id: string | undefined) {
  return useQuery<SourcingRunSummary, ApiError>({
    queryKey: sourcingKeys.summary(id ?? ''),
    queryFn: () => api.get<SourcingRunSummary>(`/api/sourcing-runs/${id}/summary`),
    enabled: Boolean(id),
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
