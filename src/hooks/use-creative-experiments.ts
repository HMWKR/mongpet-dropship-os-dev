'use client';

/**
 * CreativeExperiment 훅 — BE /api/creative/experiments CRUD.
 *
 * 설계 메모:
 *  - BE(`server/src/routes/creative-experiments.ts`) OPERATOR_ROLES 쓰기.
 *  - variants 는 자유 형식 배열 — BE schema 강제 0(도메인 진화 흡수). FE 는 페이지에서
 *    [{ assetId, label, metrics? }] 형태로 합의된 운영 컨벤션을 따른다(본 훅은 BE 와 1:1).
 *  - winnerAssetId 는 null 명시(우승자 해제) vs undefined(미변경) 의미 분리 — BE 가 동일 정책.
 *  - PERF-02 정밀 invalidate.
 *  - cross-domain 영향: winnerAssetId 가 CreativeAsset 을 참조하나 schema FK 미설정(BE 검증 0).
 *    asset 캐시 영향 없음 — 별도 cross invalidate 불필요.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Paginated } from '@/types';

// ─── 타입 ────────────────────────────────────────────────────────────────────

export interface CreativeExperiment {
  id: string;
  workspaceId: string;
  name: string;
  /** 자유 형식. 운영 컨벤션: Array<{ assetId, label, metrics? }>. */
  variants: unknown[];
  winnerAssetId: string | null;
  createdAt: string;
}

export interface CreateExperimentInput {
  name: string;
  variants?: unknown[];
  winnerAssetId?: string | null;
}

export type UpdateExperimentInput = Partial<CreateExperimentInput>;

export interface ExperimentListQuery {
  page?: number;
  limit?: number;
  /** true: winnerAssetId IS NOT NULL / false: IS NULL / undefined: 전체. */
  hasWinner?: boolean;
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const experimentKeys = {
  all: ['creative-experiments'] as const,
  listRoot: () => [...experimentKeys.all, 'list'] as const,
  list: (q: ExperimentListQuery) =>
    [
      ...experimentKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.hasWinner ?? null,
    ] as const,
  detailRoot: () => [...experimentKeys.all, 'detail'] as const,
  detail: (id: string) => [...experimentKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useCreativeExperiments(query: ExperimentListQuery = {}) {
  const qs = buildQuery(query);
  return useQuery<Paginated<CreativeExperiment>, ApiError>({
    queryKey: experimentKeys.list(query),
    queryFn: () => api.get<Paginated<CreativeExperiment>>(`/api/creative/experiments?${qs}`),
  });
}

export function useCreativeExperiment(id: string | undefined) {
  return useQuery<CreativeExperiment, ApiError>({
    queryKey: experimentKeys.detail(id ?? ''),
    queryFn: () => api.get<CreativeExperiment>(`/api/creative/experiments/${id}`),
    enabled: Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

export function useCreateCreativeExperiment() {
  const qc = useQueryClient();
  return useMutation<CreativeExperiment, ApiError, CreateExperimentInput>({
    mutationFn: (body) => api.post<CreativeExperiment>('/api/creative/experiments', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: experimentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useUpdateCreativeExperiment() {
  const qc = useQueryClient();
  return useMutation<CreativeExperiment, ApiError, { id: string; body: UpdateExperimentInput }>({
    mutationFn: ({ id, body }) => api.patch<CreativeExperiment>(`/api/creative/experiments/${id}`, body),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: experimentKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: experimentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useDeleteCreativeExperiment() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.delete<{ deleted: boolean }>(`/api/creative/experiments/${id}`),
    onSuccess: (_data, vars) => {
      qc.removeQueries({ queryKey: experimentKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: experimentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function buildQuery(q: ExperimentListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.hasWinner !== undefined) params.set('hasWinner', String(q.hasWinner));
  return params.toString();
}
