'use client';

/**
 * ChannelAccount 훅 — BE /api/channel-accounts CRUD.
 *
 * 설계 메모:
 *  - BE(`server/src/routes/channel-accounts.ts`) **APPROVER_ROLES(OWNER/ADMIN)** 만 쓰기.
 *    GET 도 페이지 자체를 APPROVER+ 로 막아 자격증명 키 이름 누출 표면 축소 (페이지 책임 — 본 훅은 1:1).
 *  - BE 가 응답에서 `credentials` 값을 `'[REDACTED]'` 로 자동 마스킹 — 평문은 DB·env 만.
 *    FE 는 마스킹된 키 목록만 표시(보안 표면 추가 축소 0 — 평문 보유 0).
 *  - PERF-02 정밀 invalidate. CreativePost.channelId 는 SetNull 관계라 채널 삭제 시
 *    posts 캐시도 stale 가능 — onSuccess(delete) 에서 `creative-posts` listRoot 함께 무효화.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { postsKeys } from '@/hooks/use-creative-posts';
import type { Paginated } from '@/types';

// ─── 타입 (BE Prisma ChannelType + 마스킹된 응답) ─────────────────────────────

export type ChannelType = 'INSTAGRAM' | 'THREADS' | 'BLOG' | 'MANUAL_EXPORT';

export interface ChannelAccount {
  id: string;
  workspaceId: string;
  type: ChannelType;
  name: string;
  /** BE 가 모든 값을 '[REDACTED]' 로 마스킹 — 키 이름만 노출. 평문은 DB·env 만에서. */
  credentials: Record<string, string>;
  isActive: boolean;
  createdAt: string;
}

/** POST 입력 — workspaceId 는 BE JWT 고정. credentials 평문은 BE 가 받지만 GET 응답에서는 마스킹. */
export interface CreateChannelAccountInput {
  type: ChannelType;
  name: string;
  /** 채널별 자유 키. INSTAGRAM: { accessToken, businessAccountId } / THREADS: { accessToken } / BLOG: { apiKey, blogId } 등. */
  credentials?: Record<string, unknown>;
  isActive?: boolean;
}

export type UpdateChannelAccountInput = Partial<CreateChannelAccountInput>;

export interface ChannelAccountListQuery {
  page?: number;
  limit?: number;
  type?: ChannelType;
  isActive?: boolean;
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const channelAccountKeys = {
  all: ['channel-accounts'] as const,
  listRoot: () => [...channelAccountKeys.all, 'list'] as const,
  list: (q: ChannelAccountListQuery) =>
    [
      ...channelAccountKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.type ?? null,
      q.isActive ?? null,
    ] as const,
  detailRoot: () => [...channelAccountKeys.all, 'detail'] as const,
  detail: (id: string) => [...channelAccountKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useChannelAccounts(query: ChannelAccountListQuery = {}, enabled = true) {
  const qs = buildQuery(query);
  return useQuery<Paginated<ChannelAccount>, ApiError>({
    queryKey: channelAccountKeys.list(query),
    queryFn: () => api.get<Paginated<ChannelAccount>>(`/api/channel-accounts?${qs}`),
    enabled,
  });
}

export function useChannelAccount(id: string | undefined, enabled = true) {
  return useQuery<ChannelAccount, ApiError>({
    queryKey: channelAccountKeys.detail(id ?? ''),
    queryFn: () => api.get<ChannelAccount>(`/api/channel-accounts/${id}`),
    enabled: enabled && Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

export function useCreateChannelAccount() {
  const qc = useQueryClient();
  return useMutation<ChannelAccount, ApiError, CreateChannelAccountInput>({
    mutationFn: (body) => api.post<ChannelAccount>('/api/channel-accounts', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: channelAccountKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useUpdateChannelAccount() {
  const qc = useQueryClient();
  return useMutation<ChannelAccount, ApiError, { id: string; body: UpdateChannelAccountInput }>({
    mutationFn: ({ id, body }) => api.patch<ChannelAccount>(`/api/channel-accounts/${id}`, body),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: channelAccountKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: channelAccountKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useDeleteChannelAccount() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.delete<{ deleted: boolean }>(`/api/channel-accounts/${id}`),
    onSuccess: (_data, vars) => {
      qc.removeQueries({ queryKey: channelAccountKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: channelAccountKeys.listRoot(), refetchType: 'active' });
      // CreativePost.channelId SetNull — 채널 삭제 시 게시 이력의 channelId 가 NULL 로 전이됨.
      // posts 목록/상세 캐시가 stale 해질 수 있어 함께 무효화 (cross-domain 정합).
      void qc.invalidateQueries({ queryKey: postsKeys.listRoot(), refetchType: 'active' });
    },
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function buildQuery(q: ChannelAccountListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.type) params.set('type', q.type);
  if (q.isActive !== undefined) params.set('isActive', String(q.isActive));
  return params.toString();
}
