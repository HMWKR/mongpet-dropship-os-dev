'use client';

/**
 * Custom Sourcing Request 훅 — R14 NEW-1 (R15-1, 김하은, 송민호 R14 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/sourcing-requests.ts):
 *   - GET    /api/sourcing-requests?status=&page=&limit=
 *   - GET    /api/sourcing-requests/:id
 *   - POST   /api/sourcing-requests              body CreateSourcingRequestPayload
 *   - PATCH  /api/sourcing-requests/:id          body UpdateSourcingRequestPayload (PENDING 만)
 *   - POST   /api/sourcing-requests/:id/quote    body AddQuotePayload (APPROVER)
 *   - POST   /api/sourcing-requests/:id/accept-quote body AcceptQuotePayload (APPROVER) → Candidate 생성
 *   - POST   /api/sourcing-requests/:id/reject   body RejectRequestPayload (APPROVER)
 *
 * RBAC (BE 정합):
 *   - POST/PATCH (작성/수정)    : OPERATOR 이상
 *   - POST quote/accept/reject  : APPROVER 만 (도매 파트너 측 + Candidate 생성 영향)
 *
 * 정밀 invalidate (PERF-02 정합):
 *   - create/update     → listRoot + detail
 *   - quote 추가        → detail + listRoot (status PENDING → QUOTED 전이)
 *   - accept-quote      → detail + listRoot + candidateKeys.lists (자동 Candidate 생성)
 *   - reject            → detail + listRoot
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { candidateKeys } from '@/hooks/use-candidates';
import type {
  AcceptQuotePayload,
  AcceptQuoteResult,
  AddQuotePayload,
  CreateSourcingRequestPayload,
  Paginated,
  RejectRequestPayload,
  SourcingRequest,
  SourcingRequestListQuery,
  UpdateSourcingRequestPayload,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const sourcingRequestKeys = {
  all: ['sourcing-requests'] as const,
  listRoot: () => [...sourcingRequestKeys.all, 'list'] as const,
  list: (q: SourcingRequestListQuery) =>
    [
      ...sourcingRequestKeys.listRoot(),
      q.status ?? '',
      q.page ?? 1,
      q.limit ?? 20,
    ] as const,
  detailRoot: () => [...sourcingRequestKeys.all, 'detail'] as const,
  detail: (id: string) => [...sourcingRequestKeys.detailRoot(), id] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

function buildListQuery(q: SourcingRequestListQuery): string {
  const params = new URLSearchParams();
  if (q.status) params.set('status', q.status);
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  return params.toString();
}

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useSourcingRequests(query: SourcingRequestListQuery = {}) {
  return useQuery<Paginated<SourcingRequest>, ApiError>({
    queryKey: sourcingRequestKeys.list(query),
    queryFn: () =>
      api.get<Paginated<SourcingRequest>>(`/api/sourcing-requests?${buildListQuery(query)}`),
  });
}

export function useSourcingRequest(id: string | undefined) {
  return useQuery<SourcingRequest, ApiError>({
    queryKey: sourcingRequestKeys.detail(id ?? ''),
    queryFn: () => api.get<SourcingRequest>(`/api/sourcing-requests/${id}`),
    enabled: Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/** 신규 작성 (OPERATOR 이상). */
export function useCreateSourcingRequest() {
  const queryClient = useQueryClient();
  return useMutation<SourcingRequest, ApiError, CreateSourcingRequestPayload>({
    mutationFn: (body) => api.post<SourcingRequest>('/api/sourcing-requests', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.listRoot() });
    },
  });
}

/** 수정 (PENDING 상태만, OPERATOR 이상). */
export function useUpdateSourcingRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingRequest, ApiError, UpdateSourcingRequestPayload>({
    mutationFn: (body) => api.patch<SourcingRequest>(`/api/sourcing-requests/${id}`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.listRoot() });
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.detail(id) });
    },
  });
}

/** 견적 추가 (APPROVER 만). PENDING/QUOTED 에서 가능. */
export function useAddQuote(id: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingRequest, ApiError, AddQuotePayload>({
    mutationFn: (body) => api.post<SourcingRequest>(`/api/sourcing-requests/${id}/quote`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.detail(id) });
      void queryClient.invalidateQueries({
        queryKey: sourcingRequestKeys.listRoot(),
        refetchType: 'active',
      });
    },
  });
}

/**
 * 견적 채택 (APPROVER 만). QUOTED 상태에서만 가능.
 *
 * 성공 시 BE 가 Candidate 자동 생성 (트랜잭션):
 *   1. SourcingRun (origin='sourcing_request')
 *   2. WholesaleSkuSnapshot (platform='DIRECT', isMock=false)
 *   3. SourcingCandidate (status=NEW)
 *   4. OpportunityScore
 *   5. SourcingRequest.status='CONVERTED' + resultCandidateId 갱신
 *
 * 정밀 invalidate:
 *   - sourcingRequestKeys.detail/listRoot — status 전이
 *   - candidateKeys.lists() — 새 candidate 가 목록에 등장
 */
export function useAcceptQuote(id: string) {
  const queryClient = useQueryClient();
  return useMutation<AcceptQuoteResult, ApiError, AcceptQuotePayload>({
    mutationFn: (body) =>
      api.post<AcceptQuoteResult>(`/api/sourcing-requests/${id}/accept-quote`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.listRoot() });
      // 새 candidate 가 목록/필터 결과에 등장 — list prefix 만 invalidate (detail 은 불요).
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists() });
    },
  });
}

/** 거절 (APPROVER 만). reason 필수. */
export function useRejectSourcingRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation<SourcingRequest, ApiError, RejectRequestPayload>({
    mutationFn: (body) => api.post<SourcingRequest>(`/api/sourcing-requests/${id}/reject`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: sourcingRequestKeys.listRoot() });
    },
  });
}
