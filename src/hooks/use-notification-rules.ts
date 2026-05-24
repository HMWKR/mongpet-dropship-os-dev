'use client';

/**
 * NotificationRule 훅 — BE /api/notification-rules CRUD.
 *
 * 설계 메모 (brand-guides 정합 패턴 — 도메인 분리 + 정밀 invalidate):
 *  - BE(`server/src/routes/notification-rules.ts`)는 OPERATOR_ROLES(OWNER/ADMIN/OPERATOR) 쓰기.
 *    훅에는 role 가드 두지 않음 — 페이지/액션 버튼이 책임. 호출이 새어도 BE 403 으로 차단.
 *  - PERF-02 정합: `notificationRuleKeys` 팩토리 + mutation 성공 시 listRoot/detail 정밀 무효화.
 *    keys.all 광역 invalidate 금지(`refetchType: 'active'` 로 백그라운드 폭주 0).
 *  - FK 없음 — 다른 도메인 캐시 영향 0. brand-guide 의 brief invalidate 같은 cross-domain 전파 불필요.
 *
 * config(JSONB) — slack webhook URL, 이메일 수신자 등 채널별 자유 형식. BE 가 schema 강제 0,
 * FE 도 페이지에서 textarea(JSON) 또는 channel 별 분기 폼으로 다룬다(본 훅은 BE 와 1:1).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Paginated } from '@/types';

// ─── 타입 (BE 와 1:1) ────────────────────────────────────────────────────────

export interface NotificationRule {
  id: string;
  workspaceId: string;
  /** 이벤트 코드(예: EXPORT_FAILED, WATCHLIST_TRIGGERED, QA_FAIL). BE 가 강제 enum 0 — 운영 진화 흡수. */
  event: string;
  /** 채널 종류(예: slack, email, webhook). BE 가 강제 enum 0. */
  channel: string;
  /** 채널별 자유 JSONB. slack: { webhookUrl } / email: { to: string[] } / webhook: { url, headers } 등. */
  config: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
}

/** POST 입력. workspaceId 는 BE 가 JWT 로 고정(SEC-02) — body 무시. */
export interface CreateNotificationRuleInput {
  event: string;
  channel: string;
  config?: Record<string, unknown>;
  isActive?: boolean;
}

/** PATCH 입력 — 부분 갱신. */
export type UpdateNotificationRuleInput = Partial<CreateNotificationRuleInput>;

export interface NotificationRuleListQuery {
  page?: number;
  limit?: number;
  event?: string;
  channel?: string;
  isActive?: boolean;
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const notificationRuleKeys = {
  all: ['notification-rules'] as const,
  listRoot: () => [...notificationRuleKeys.all, 'list'] as const,
  list: (q: NotificationRuleListQuery) =>
    [
      ...notificationRuleKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.event ?? null,
      q.channel ?? null,
      q.isActive ?? null,
    ] as const,
  detailRoot: () => [...notificationRuleKeys.all, 'detail'] as const,
  detail: (id: string) => [...notificationRuleKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useNotificationRules(query: NotificationRuleListQuery = {}) {
  const qs = buildQuery(query);
  return useQuery<Paginated<NotificationRule>, ApiError>({
    queryKey: notificationRuleKeys.list(query),
    queryFn: () => api.get<Paginated<NotificationRule>>(`/api/notification-rules?${qs}`),
  });
}

export function useNotificationRule(id: string | undefined) {
  return useQuery<NotificationRule, ApiError>({
    queryKey: notificationRuleKeys.detail(id ?? ''),
    queryFn: () => api.get<NotificationRule>(`/api/notification-rules/${id}`),
    enabled: Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

export function useCreateNotificationRule() {
  const qc = useQueryClient();
  return useMutation<NotificationRule, ApiError, CreateNotificationRuleInput>({
    mutationFn: (body) => api.post<NotificationRule>('/api/notification-rules', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notificationRuleKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useUpdateNotificationRule() {
  const qc = useQueryClient();
  return useMutation<NotificationRule, ApiError, { id: string; body: UpdateNotificationRuleInput }>({
    mutationFn: ({ id, body }) => api.patch<NotificationRule>(`/api/notification-rules/${id}`, body),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: notificationRuleKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: notificationRuleKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useDeleteNotificationRule() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.delete<{ deleted: boolean }>(`/api/notification-rules/${id}`),
    onSuccess: (_data, vars) => {
      qc.removeQueries({ queryKey: notificationRuleKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: notificationRuleKeys.listRoot(), refetchType: 'active' });
    },
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function buildQuery(q: NotificationRuleListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.event) params.set('event', q.event);
  if (q.channel) params.set('channel', q.channel);
  if (q.isActive !== undefined) params.set('isActive', String(q.isActive));
  return params.toString();
}
