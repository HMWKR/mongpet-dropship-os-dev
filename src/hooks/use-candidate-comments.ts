'use client';

/**
 * 후보 댓글 훅 — R18-2 P2-16 (김하은).
 *
 * **BE 컨트랙트** (server/src/routes/candidates.ts:807~957):
 *   GET    /api/candidates/:id/comments               → { candidateId, items: CandidateComment[] }
 *   POST   /api/candidates/:id/comments { body }       → 201 CandidateComment
 *   PATCH  /api/candidates/:id/comments/:cid { body }  → 200 CandidateComment
 *   DELETE /api/candidates/:id/comments/:cid           → 204 (soft delete)
 *
 * **soft delete**: BE 가 row 보존 + deletedAt 갱신. 응답에서 body 는 "[삭제된 댓글]" 마스킹.
 *
 * **권한**:
 *   - 조회: VIEWER 이상 (인증만)
 *   - 작성: OPERATOR+
 *   - 수정/삭제: 본인 댓글만 (BE 403 가드)
 *
 * **본인 검증**: BE 가 comment.userId === authUser.userId 검증 → 타인 댓글 수정/삭제 시 403.
 *   FE 는 me.id 와 비교하여 버튼 가시성 차원에서 1차 가드 (서버 가드와 2중).
 *
 * 자기합리화 0:
 *   - "401/404 시 빈 결과로 silent 환원" 회피 — 댓글은 운영 협업 핵심 데이터, 부재가 결함 신호.
 *   - 실패 시 한국어 에러 명시 노출.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { CandidateComment, CandidateCommentsResponse } from '@/types';

export const commentKeys = {
  all: ['candidate-comments'] as const,
  list: (candidateId: string) => [...commentKeys.all, 'list', candidateId] as const,
};

/**
 * 댓글 목록 조회 — BE `GET /candidates/:id/comments`.
 *
 * 응답 `items` 는 createdAt DESC 정렬 (최신 우선). soft-deleted 댓글도 row 보존 — body 마스킹.
 */
export function useCandidateComments(candidateId: string | undefined) {
  return useQuery<CandidateCommentsResponse, ApiError>({
    queryKey: commentKeys.list(candidateId ?? ''),
    queryFn: () =>
      api.get<CandidateCommentsResponse>(`/api/candidates/${candidateId}/comments`),
    enabled: Boolean(candidateId),
    staleTime: 30_000,
  });
}

/**
 * 신규 댓글 작성 — POST /candidates/:id/comments { body }.
 *
 * body 한도 1~5000자 (BE Zod). 응답은 201 + created comment.
 * onSuccess: 캐시 list 의 items 맨 앞에 추가 (BE 의 createdAt DESC 정렬과 정합).
 */
export function useCreateComment(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<CandidateComment, ApiError, { body: string }>({
    mutationFn: (body) =>
      api.post<CandidateComment>(`/api/candidates/${candidateId}/comments`, body),
    onSuccess: (created) => {
      queryClient.setQueryData<CandidateCommentsResponse | undefined>(
        commentKeys.list(candidateId),
        (prev) => {
          if (!prev) return { candidateId, items: [created] };
          return { ...prev, items: [created, ...prev.items] };
        },
      );
    },
  });
}

/**
 * 본인 댓글 수정 — PATCH /candidates/:id/comments/:commentId { body }.
 *
 * BE 가드:
 *   - 본인 검증: comment.userId !== authUser.userId → 403 FORBIDDEN
 *   - soft-deleted: deletedAt != null → 409 CONFLICT
 *
 * onSuccess: 캐시 list 의 해당 댓글 객체 교체.
 */
export function useUpdateComment(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CandidateComment,
    ApiError,
    { commentId: string; body: string }
  >({
    mutationFn: ({ commentId, body }) =>
      api.patch<CandidateComment>(
        `/api/candidates/${candidateId}/comments/${commentId}`,
        { body },
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData<CandidateCommentsResponse | undefined>(
        commentKeys.list(candidateId),
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((c) => (c.id === updated.id ? updated : c)),
          };
        },
      );
    },
  });
}

/**
 * 본인 댓글 소프트 삭제 — DELETE /candidates/:id/comments/:commentId.
 *
 * BE 가 row 보존 + deletedAt 갱신 → 응답 204 (no body).
 *
 * FE 캐시 처리: BE 가 onSuccess 응답 마스킹 안 보내므로 (204), FE 가 직접 deletedAt 채우고
 * body 를 "[삭제된 댓글]" 로 치환 (BE 응답 형식 정합). invalidate 대신 직접 setQueryData —
 * BE 라운드트립 0.
 */
export function useDeleteComment(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, { commentId: string }>({
    mutationFn: async ({ commentId }) => {
      await api.delete<void>(`/api/candidates/${candidateId}/comments/${commentId}`);
    },
    onSuccess: (_, { commentId }) => {
      queryClient.setQueryData<CandidateCommentsResponse | undefined>(
        commentKeys.list(candidateId),
        (prev) => {
          if (!prev) return prev;
          const now = new Date().toISOString();
          return {
            ...prev,
            items: prev.items.map((c) =>
              c.id === commentId
                ? { ...c, body: '[삭제된 댓글]', deletedAt: now }
                : c,
            ),
          };
        },
      );
    },
  });
}
