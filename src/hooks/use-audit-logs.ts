'use client';

/**
 * 감사 로그 훅 — BE GET /api/admin/audit-logs (목록) + /:id (상세).
 *
 * 설계 메모:
 *  - BE 가 APPROVER_ROLES(OWNER/ADMIN) 만 허용 — 페이지 컴포넌트가 role 가드로 호출 자체를 차단(`enabled` + 안내).
 *    훅 자체에는 role 가드를 두지 않는다 — 페이지의 책임. 호출이 새어나가도 BE 403 으로 최종 차단.
 *  - PERF-02 정합: queryKey 팩토리 + 필터 조합 단위로 별도 캐시. 감사 로그는 **읽기 전용 자산**이라
 *    mutation 무효화 경로가 없다(생성은 다른 도메인 라우트가 자율적으로 prisma.auditLog.create 호출).
 *  - 필터 조합이 곧 queryKey — page/limit/type/userId/since/until 모두 키에 포함하여 캐시 정합.
 *  - since/until 은 YYYY-MM-DD (시각 부분 없음). BE 가 UTC 자정 기준으로 해석.
 *  - 상세는 단건 캐시(`staleTime: 30s`) — 로그는 불변 자산이라 longer stale 적합. 다만 30s 로
 *    페이지 머무를 때 다시 fetch 되지 않게 절제(메인 사용 패턴: 행 클릭 → 메타데이터 확인 → 닫기).
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { AuditLogListQuery, AuditLogRow, Paginated } from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const auditLogKeys = {
  all: ['audit-logs'] as const,
  listRoot: () => [...auditLogKeys.all, 'list'] as const,
  list: (q: AuditLogListQuery) =>
    [
      ...auditLogKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.type ?? null,
      q.userId ?? null,
      q.since ?? null,
      q.until ?? null,
    ] as const,
  detailRoot: () => [...auditLogKeys.all, 'detail'] as const,
  detail: (id: string) => [...auditLogKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * 감사 로그 목록.
 *
 * @param query 필터 + 페이지네이션. 미설정 키는 BE 가 무시 (전체 조회).
 * @param enabled role 가드 — APPROVER 미달이면 false 로 호출 차단 (페이지 책임).
 */
export function useAuditLogs(query: AuditLogListQuery, enabled = true) {
  const qs = buildAuditLogsQuery(query);
  return useQuery<Paginated<AuditLogRow>, ApiError>({
    queryKey: auditLogKeys.list(query),
    queryFn: () => api.get<Paginated<AuditLogRow>>(`/api/admin/audit-logs?${qs}`),
    enabled,
  });
}

/**
 * 감사 로그 단건 — 행 클릭 시 metadata 전체를 표시할 때 사용.
 *
 * @param id 로그 UUID. undefined 면 쿼리 비활성.
 * @param enabled role 가드 — APPROVER 미달이면 false.
 */
export function useAuditLog(id: string | undefined, enabled = true) {
  return useQuery<AuditLogRow, ApiError>({
    queryKey: auditLogKeys.detail(id ?? ''),
    queryFn: () => api.get<AuditLogRow>(`/api/admin/audit-logs/${id}`),
    enabled: enabled && Boolean(id),
    staleTime: 30_000,
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

/** AuditLogListQuery → URLSearchParams 문자열. 빈 값은 생략하여 BE 가 "필터 없음"으로 인식. */
export function buildAuditLogsQuery(q: AuditLogListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.type) params.set('type', q.type);
  if (q.userId) params.set('userId', q.userId);
  if (q.since) params.set('since', q.since);
  if (q.until) params.set('until', q.until);
  return params.toString();
}
