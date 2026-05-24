'use client';

/**
 * Creative Posts + Metrics 훅 — 발행/예약/Export + 성과 overview/import.
 *
 * 별도 파일로 분리(use-creative.ts 확장이 아닌 이유):
 *  - creative.ts 는 brief/asset/QA/승인 도메인. posts/metrics 는 별개 BE 라우트(creative-posts.ts).
 *  - queryKey 도 분리하여 mutation 무효화가 도메인 경계 밖으로 새지 않음(PERF-02 정밀 무효화).
 *  - APPROVED 자산만 발행 가능(18 lock #6) — schedule 실패(NOT_APPROVED, 409) 시 한국어 메시지가 error-message 매핑으로 자동 표출.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  CreativeAsset,
  CreativeMetricsOverview,
  CreativePost,
  Paginated,
} from '@/types';
import { creativeKeys } from '@/hooks/use-creative';

export const postsKeys = {
  all: ['creative-posts'] as const,
  listRoot: () => [...postsKeys.all, 'list'] as const,
  list: (page: number, limit: number) => [...postsKeys.listRoot(), page, limit] as const,
  statusRoot: () => [...postsKeys.all, 'status'] as const,
  status: (id: string) => [...postsKeys.statusRoot(), id] as const,
  metricsRoot: () => [...postsKeys.all, 'metrics'] as const,
  metricsOverview: () => [...postsKeys.metricsRoot(), 'overview'] as const,
};

// ─── 목록 / 상세 ────────────────────────────────────────────────────────────

export function usePosts(page = 1, limit = 20) {
  return useQuery<Paginated<CreativePost>, ApiError>({
    queryKey: postsKeys.list(page, limit),
    queryFn: () => api.get<Paginated<CreativePost>>(`/api/creative/posts?page=${page}&limit=${limit}`),
  });
}

export interface PostStatusDetail {
  id: string;
  status: string;
  publishedAt: string | null;
  metricCount: number;
}

export function usePostStatus(id: string | undefined) {
  return useQuery<PostStatusDetail, ApiError>({
    queryKey: postsKeys.status(id ?? ''),
    queryFn: () => api.get<PostStatusDetail>(`/api/creative/posts/${id}/status`),
    enabled: Boolean(id),
    staleTime: 10_000,
  });
}

// ─── 발행 액션 (OPERATOR+) ──────────────────────────────────────────────────

export interface ScheduleInput {
  assetId: string;
  channelId?: string;
  scheduledAt?: string; // ISO. 미지정 시 DRAFT.
  utm?: Record<string, string>;
}

export function useSchedulePost() {
  const queryClient = useQueryClient();
  return useMutation<CreativePost, ApiError, ScheduleInput>({
    mutationFn: (body) => api.post<CreativePost>('/api/creative/posts/schedule', body),
    onSuccess: () => {
      // 새 post 생성 → 목록만 영향. asset status 도 SCHEDULED 로 전이되므로 brief 상세도 무효화.
      void queryClient.invalidateQueries({ queryKey: postsKeys.listRoot(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.briefDetailRoot() });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.approvalRoot(), refetchType: 'active' });
    },
  });
}

export interface PublishInput {
  id: string;
  externalUrl?: string;
}

export function usePublishPost() {
  const queryClient = useQueryClient();
  return useMutation<CreativePost, ApiError, PublishInput>({
    mutationFn: ({ id, externalUrl }) =>
      api.post<CreativePost>(
        `/api/creative/posts/${id}/publish`,
        externalUrl ? { externalUrl } : undefined,
      ),
    onSuccess: (_data, vars) => {
      // post 상태/asset 상태 전이 → 목록 + 상세 status 무효화.
      void queryClient.invalidateQueries({ queryKey: postsKeys.listRoot(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: postsKeys.status(vars.id) });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.briefDetailRoot() });
    },
  });
}

export function useExportPost() {
  const queryClient = useQueryClient();
  return useMutation<CreativePost, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.post<CreativePost>(`/api/creative/posts/${id}/export`),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: postsKeys.listRoot(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: postsKeys.status(vars.id) });
    },
  });
}

// ─── Metrics ────────────────────────────────────────────────────────────────

export function useMetricsOverview() {
  return useQuery<CreativeMetricsOverview, ApiError>({
    queryKey: postsKeys.metricsOverview(),
    queryFn: () => api.get<CreativeMetricsOverview>('/api/creative/metrics/overview'),
  });
}

export interface ImportMetricInput {
  postId: string;
  metrics: Array<{ metricType: string; value: number; source?: string }>;
}

export function useImportMetrics() {
  const queryClient = useQueryClient();
  return useMutation<{ imported: number }, ApiError, ImportMetricInput>({
    mutationFn: (body) => api.post<{ imported: number }>('/api/creative/metrics/import', body),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: postsKeys.metricsOverview() });
      void queryClient.invalidateQueries({ queryKey: postsKeys.status(vars.postId) });
    },
  });
}

// 발행 가능 자산 판정 — APPROVED 만(18 lock #6). BE 가 SSoT(NOT_APPROVED 409 거부)이고
// FE 는 표면(UI 노출)에서 정합 — 둘 다 같은 규칙으로 단일 진실.
export function isSchedulable(asset: Pick<CreativeAsset, 'status'> | undefined | null): boolean {
  return asset?.status === 'APPROVED';
}
