'use client';

/**
 * CreativeCostLog 훅 — BE /api/creative/cost-logs (목록 + 상세 + /summary).
 *
 * 설계 메모:
 *  - BE(`server/src/routes/creative-cost-logs.ts`)는 **APPROVER_ROLES(OWNER/ADMIN) 전용 GET**.
 *    POST/PATCH/DELETE 미구현 — 시스템(creative.ts /generate 핸들러)이 비동기 자동 작성.
 *    훅에는 mutation 없음 — 등록 경로 자체가 없다.
 *  - 페이지가 role 가드 책임. 훅 호출이 새어도 BE 403 으로 차단(이중 안전망).
 *  - PERF-02 정합: queryKey 팩토리 + 필터(provider/assetRef/since/until) 별도 캐시.
 *    audit-logs 와 동일 — 읽기 전용 자산이라 invalidate 경로 없음.
 *
 * /summary 응답 — provider 별 합계 + 전체 합계. 대시보드 카드용.
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Paginated } from '@/types';

// ─── 타입 (BE 와 1:1) ────────────────────────────────────────────────────────

export interface CreativeCostLog {
  id: string;
  workspaceId: string;
  assetRef: string | null;
  /** 외부 AI 공급자 식별자(예: openai, gemini, anthropic, fal). */
  provider: string;
  /** 비용(USD). */
  costUsd: number;
  /** 사용된 토큰 수. 없을 수 있음. */
  tokens: number | null;
  createdAt: string;
}

export interface CostLogListQuery {
  page?: number;
  limit?: number;
  provider?: string;
  assetRef?: string;
  /** YYYY-MM-DD (포함). */
  since?: string;
  /** YYYY-MM-DD (포함 — BE 가 다음날 00:00Z 미만 변환). */
  until?: string;
}

export interface CostSummaryQuery {
  since?: string;
  until?: string;
}

export interface CostByProvider {
  provider: string;
  costUsd: number;
  tokens: number;
  count: number;
}

export interface CostSummary {
  totalCostUsd: number;
  totalTokens: number;
  byProvider: CostByProvider[];
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const costLogKeys = {
  all: ['cost-logs'] as const,
  listRoot: () => [...costLogKeys.all, 'list'] as const,
  list: (q: CostLogListQuery) =>
    [
      ...costLogKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.provider ?? null,
      q.assetRef ?? null,
      q.since ?? null,
      q.until ?? null,
    ] as const,
  detailRoot: () => [...costLogKeys.all, 'detail'] as const,
  detail: (id: string) => [...costLogKeys.detailRoot(), id] as const,
  summaryRoot: () => [...costLogKeys.all, 'summary'] as const,
  summary: (q: CostSummaryQuery) =>
    [...costLogKeys.summaryRoot(), q.since ?? null, q.until ?? null] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * 비용 로그 목록.
 * @param enabled role 가드 — APPROVER 미달 시 false 로 호출 차단(페이지 책임).
 */
export function useCostLogs(query: CostLogListQuery = {}, enabled = true) {
  const qs = buildListQuery(query);
  return useQuery<Paginated<CreativeCostLog>, ApiError>({
    queryKey: costLogKeys.list(query),
    queryFn: () => api.get<Paginated<CreativeCostLog>>(`/api/creative/cost-logs?${qs}`),
    enabled,
  });
}

export function useCostLog(id: string | undefined, enabled = true) {
  return useQuery<CreativeCostLog, ApiError>({
    queryKey: costLogKeys.detail(id ?? ''),
    queryFn: () => api.get<CreativeCostLog>(`/api/creative/cost-logs/${id}`),
    enabled: enabled && Boolean(id),
    staleTime: 30_000,
  });
}

/** /summary — provider 별 합계 + 전체 합계. 대시보드 카드용. APPROVER 전용. */
export function useCostSummary(query: CostSummaryQuery = {}, enabled = true) {
  const qs = buildSummaryQuery(query);
  return useQuery<CostSummary, ApiError>({
    queryKey: costLogKeys.summary(query),
    queryFn: () => api.get<CostSummary>(`/api/creative/cost-logs/summary?${qs}`),
    enabled,
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function buildListQuery(q: CostLogListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.provider) params.set('provider', q.provider);
  if (q.assetRef) params.set('assetRef', q.assetRef);
  if (q.since) params.set('since', q.since);
  if (q.until) params.set('until', q.until);
  return params.toString();
}

function buildSummaryQuery(q: CostSummaryQuery): string {
  const params = new URLSearchParams();
  if (q.since) params.set('since', q.since);
  if (q.until) params.set('until', q.until);
  return params.toString();
}
