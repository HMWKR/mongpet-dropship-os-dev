'use client';

/**
 * Connector(Export) 훅 — Export Job 목록/단건 + dry-run/create-draft.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { ExportJob, Paginated } from '@/types';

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
  return useMutation<unknown, ApiError, { candidateIds: string[] }>({
    mutationFn: (body) => api.post('/api/export/mongpet/dry-run', body),
  });
}

export function useCreateDraft() {
  const queryClient = useQueryClient();
  return useMutation<unknown, ApiError, { candidateIds: string[] }>({
    mutationFn: (body) => api.post('/api/export/mongpet/create-draft', body),
    onSuccess: () => {
      // create-draft → Export Job 목록에 신규 job 진입(상세 키 없음).
      void queryClient.invalidateQueries({ queryKey: connectorKeys.lists(), refetchType: 'active' });
    },
  });
}
