'use client';

/**
 * Performance Loop 훅 — overview 조회 + petshop 성과 sync.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { PerformanceOverview, PerformanceSyncInput, PerformanceSyncResult } from '@/types';

export const performanceKeys = {
  all: ['performance'] as const,
  overview: () => [...performanceKeys.all, 'overview'] as const,
};

export function usePerformanceOverview() {
  return useQuery<PerformanceOverview, ApiError>({
    queryKey: performanceKeys.overview(),
    queryFn: () => api.get<PerformanceOverview>('/api/performance/overview'),
  });
}

export function usePerformanceSync() {
  const queryClient = useQueryClient();
  return useMutation<PerformanceSyncResult, ApiError, PerformanceSyncInput>({
    mutationFn: (body) => api.post<PerformanceSyncResult>('/api/performance/sync', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: performanceKeys.overview() });
    },
  });
}
