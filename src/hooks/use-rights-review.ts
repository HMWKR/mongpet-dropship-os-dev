'use client';

/**
 * 권리 검수 큐 훅 — R12 P1-9 (김하은, 송민호 R12-BE 와 1:1).
 *
 * BE 계약 (송민호 R12-BE 가 병렬 신설):
 *   - GET  `/admin/rights-review?status=UNCLEAR&page=1&limit=20`
 *     → `{ items: RightsReviewItem[], total, page, totalPages }`
 *   - POST `/admin/rights-review/:candidateId/approve-rights`
 *       body `{ reason, target: 'image'|'description'|'both' }`
 *     → 단건 권리 클리어. BE 가 SourcingCandidate.product.imageRightsStatus/descriptionRightsStatus
 *       를 'CLEAR' 로 갱신 + AuditLog 기록 (검수 사유 보존).
 *   - POST `/admin/rights-review/batch-approve`
 *       body `{ candidateIds, reason, target }`
 *     → 일괄 권리 클리어. BE 가 트랜잭션으로 다수 후보 갱신.
 *
 * 권한 (BE 정합):
 *   - GET 큐: APPROVER_ROLES (OWNER/ADMIN) — 사이드바·페이지 자체 가드. Operator/Viewer 진입 시 안내.
 *   - POST 승격: APPROVER_ROLES — 권리 메타는 광고 게이트의 신뢰 경계라 강한 등급.
 *
 * 정밀 invalidate (PERF-02 정합):
 *   - 승격 성공 시 (a) rightsReviewKeys.listRoot() (b) candidateKeys.lists() (c) candidateKeys.details()
 *     셋 다 invalidate — 권리 상태가 후보 목록 필터·후보 상세에도 즉시 반영.
 *   - listRoot/details 는 prefix 매칭이라 모든 필터 조합 list / 모든 detail 단건 캐시 한 번에 stale.
 *     active 만 refetch 로 PERF-02 회귀 방지.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { candidateKeys } from '@/hooks/use-candidates';
import type {
  Paginated,
  RightsApproveInput,
  RightsBatchApproveInput,
  RightsReviewItem,
  RightsReviewListQuery,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const rightsReviewKeys = {
  all: ['rights-review'] as const,
  listRoot: () => [...rightsReviewKeys.all, 'list'] as const,
  list: (q: RightsReviewListQuery) =>
    [
      ...rightsReviewKeys.listRoot(),
      q.status ?? null,
      q.page ?? 1,
      q.limit ?? 20,
    ] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

function buildRightsReviewQuery(q: RightsReviewListQuery): string {
  const params = new URLSearchParams();
  if (q.status) params.set('status', q.status);
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  return params.toString();
}

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * 권리 검수 큐 목록 — APPROVER 만 호출 의도(BE 403 차단).
 *
 * `enabled` 옵션은 호출 측 useRightsReview(query, { enabled: canApprove }) 패턴으로 전달.
 * 본 훅은 항상 enabled — APPROVER 검증은 페이지 컴포넌트 책임 (헛호출 0).
 */
export function useRightsReview(query: RightsReviewListQuery = {}, options?: { enabled?: boolean }) {
  return useQuery<Paginated<RightsReviewItem>, ApiError>({
    queryKey: rightsReviewKeys.list(query),
    queryFn: () =>
      api.get<Paginated<RightsReviewItem>>(
        `/api/admin/rights-review?${buildRightsReviewQuery(query)}`,
      ),
    enabled: options?.enabled ?? true,
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/** 단건 권리 클리어. */
export function useApproveRights() {
  const qc = useQueryClient();
  return useMutation<
    { approved: boolean },
    ApiError,
    { candidateId: string; body: RightsApproveInput }
  >({
    mutationFn: ({ candidateId, body }) =>
      api.post<{ approved: boolean }>(
        `/api/admin/rights-review/${candidateId}/approve-rights`,
        body,
      ),
    onSuccess: (_data, vars) => {
      // 큐 목록: 단건이 제거되거나 status 가 바뀌어 stale → active list refetch.
      void qc.invalidateQueries({
        queryKey: rightsReviewKeys.listRoot(),
        refetchType: 'active',
      });
      // 후보 목록: imageRightsStatus / descriptionRightsStatus 필터 결과 변화 가능.
      void qc.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
      // 후보 상세: 해당 candidateId 단건 캐시 stale.
      void qc.invalidateQueries({ queryKey: candidateKeys.detail(vars.candidateId) });
    },
  });
}

/** 일괄 권리 클리어 — 다중 candidateId 트랜잭션. */
export function useBatchApproveRights() {
  const qc = useQueryClient();
  return useMutation<
    { approved: number; failed: number },
    ApiError,
    RightsBatchApproveInput
  >({
    mutationFn: (body) =>
      api.post<{ approved: number; failed: number }>(
        `/api/admin/rights-review/batch-approve`,
        body,
      ),
    onSuccess: () => {
      // 일괄 — N개 detail invalidate 비용보다 details prefix 한 번이 정합.
      void qc.invalidateQueries({
        queryKey: rightsReviewKeys.listRoot(),
        refetchType: 'active',
      });
      void qc.invalidateQueries({ queryKey: candidateKeys.lists(), refetchType: 'active' });
      void qc.invalidateQueries({ queryKey: candidateKeys.details() });
    },
  });
}
