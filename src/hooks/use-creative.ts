'use client';

/**
 * Creative 훅 — briefs CRUD + generate + QA + approval-queue + 승인 액션.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  ApprovalInput,
  CreateBriefInput,
  CreativeAsset,
  CreativeAssetTypeKey,
  CreativeBrief,
  GenerateResult,
  Paginated,
  QaResult,
} from '@/types';

export const creativeKeys = {
  all: ['creative'] as const,
  // prefix 헬퍼 — invalidateQueries 의 queryKey prefix 매칭으로 영역별 정밀 무효화.
  briefsRoot: () => [...creativeKeys.all, 'briefs'] as const,
  briefs: (page: number, limit: number) => [...creativeKeys.briefsRoot(), page, limit] as const,
  briefDetailRoot: () => [...creativeKeys.all, 'brief'] as const,
  brief: (id: string) => [...creativeKeys.briefDetailRoot(), id] as const,
  approvalRoot: () => [...creativeKeys.all, 'approval-queue'] as const,
  approvalQueue: (page: number, limit: number) =>
    [...creativeKeys.approvalRoot(), page, limit] as const,
};

export function useBriefs(page = 1, limit = 20) {
  return useQuery<Paginated<CreativeBrief>, ApiError>({
    queryKey: creativeKeys.briefs(page, limit),
    queryFn: () => api.get<Paginated<CreativeBrief>>(`/api/creative/briefs?page=${page}&limit=${limit}`),
  });
}

export function useBrief(id: string | undefined) {
  return useQuery<CreativeBrief & { assets: CreativeAsset[] }, ApiError>({
    queryKey: creativeKeys.brief(id ?? ''),
    queryFn: () => api.get<CreativeBrief & { assets: CreativeAsset[] }>(`/api/creative/briefs/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateBrief() {
  const queryClient = useQueryClient();
  return useMutation<CreativeBrief, ApiError, CreateBriefInput>({
    mutationFn: (body) => api.post<CreativeBrief>('/api/creative/briefs', body),
    onSuccess: () => {
      // 신규 brief 생성 → briefs 목록만 영향(상세/승인큐 무관).
      void queryClient.invalidateQueries({ queryKey: creativeKeys.briefsRoot(), refetchType: 'active' });
    },
  });
}

export function useGenerateAsset() {
  const queryClient = useQueryClient();
  return useMutation<GenerateResult, ApiError, { type: CreativeAssetTypeKey; briefId: string }>({
    mutationFn: ({ type, briefId }) =>
      api.post<GenerateResult>(`/api/creative/generate/${type}`, { briefId }),
    onSuccess: (_data, vars) => {
      // 에셋 생성 → 해당 brief 상세(assets[]) + 승인큐(신규 에셋 진입)만 영향.
      void queryClient.invalidateQueries({ queryKey: creativeKeys.brief(vars.briefId) });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.approvalRoot(), refetchType: 'active' });
    },
  });
}

export function useRunQa() {
  const queryClient = useQueryClient();
  return useMutation<QaResult, ApiError, { assetId: string; briefId?: string }>({
    mutationFn: ({ assetId }) => api.post<QaResult>(`/api/creative/assets/${assetId}/qa`),
    onSuccess: (_data, vars) => {
      // QA 실행 → 에셋 QA 상태 변경. 해당 brief 상세 + 승인큐(자격 변동)만 영향.
      if (vars.briefId) void queryClient.invalidateQueries({ queryKey: creativeKeys.brief(vars.briefId) });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.approvalRoot(), refetchType: 'active' });
    },
  });
}

export function useApprovalQueue(page = 1, limit = 20) {
  return useQuery<Paginated<CreativeAsset>, ApiError>({
    queryKey: creativeKeys.approvalQueue(page, limit),
    queryFn: () => api.get<Paginated<CreativeAsset>>(`/api/creative/approval-queue?page=${page}&limit=${limit}`),
  });
}

type ApprovalAction = 'approve' | 'reject' | 'request-revision';

export function useApprovalDecision() {
  const queryClient = useQueryClient();
  return useMutation<CreativeAsset, ApiError, { assetId: string; action: ApprovalAction; body?: ApprovalInput }>({
    mutationFn: ({ assetId, action, body }) =>
      api.post<CreativeAsset>(`/api/creative/assets/${assetId}/${action}`, body ?? {}),
    onSuccess: () => {
      // 승인 결정 → 에셋이 승인큐를 떠나고, 소유 brief 상세(assets[] 상태)가 갱신됨.
      // 변이 vars 에 briefId 가 없어 단일 brief 특정 불가 → brief 상세 prefix 만 무효화
      // (briefs 목록/타 도메인은 미영향이므로 제외). briefId 가 vars 에 추가되면 단건으로 좁힐 것.
      void queryClient.invalidateQueries({ queryKey: creativeKeys.approvalRoot(), refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: creativeKeys.briefDetailRoot() });
    },
  });
}
