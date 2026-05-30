/**
 * Connector(Export) 훅 — Export Job 목록/단건 + dry-run/create-draft.
 *
 * **D-Z-CIG-040/047/050 fix (2026-05-26, Z-3 CRITICAL)** — BE result 매트릭스 typed.
 *   이전: 응답 `unknown` → FE 가 isSuccess 만 보고 Toast 노출 → silent fail.
 *   fix : `ImportResult` 타입 import + result/summary/items 매트릭스 정확 전달.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { ExportJob, Paginated } from '@/types';
import type { ImportResult } from '@shared/types/connector-contract';

export const connectorKeys = {
  all: ['export-jobs'] as const,
  lists: () => [...connectorKeys.all, 'list'] as const,
  list: (page: number, limit: number) => [...connectorKeys.lists(), page, limit] as const,
};

export function useExportJobs(page = 1, limit = 20) {
  return useQuery<Paginated<ExportJob>, ApiError>({
    queryKey: connectorKeys.list(page, limit),
    queryFn: () => api.get<Paginated<ExportJob>>(`/api/export/jobs?page=${page}&limit=${limit}`),
  });
}

export function useDryRun() {
  return useMutation<ImportResult, ApiError, { candidateIds: string[] }>({
    mutationFn: (body) => api.post<ImportResult>('/api/export/mongpet/dry-run', body),
  });
}

export function useCreateDraft() {
  const queryClient = useQueryClient();
  return useMutation<ImportResult, ApiError, { candidateIds: string[] }>({
    mutationFn: (body) => api.post<ImportResult>('/api/export/mongpet/create-draft', body),
    onSuccess: () => {
      // create-draft → Export Job 목록에 신규 job 진입(상세 키 없음).
      void queryClient.invalidateQueries({ queryKey: connectorKeys.lists(), refetchType: 'active' });
    },
  });
}
