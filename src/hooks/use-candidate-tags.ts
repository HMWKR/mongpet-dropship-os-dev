'use client';

/**
 * 후보 태그 훅 — R18-2 (김하은) BE 라이브 검증 후 갱신.
 *
 * **R17-1 → R18-2 변경 이력**:
 *   R17-1: BE 미도래 가정 `tags: string[]` (단순 라벨 배열). 404 graceful degradation.
 *   R18-2: BE 송민호 R17-2 도래 — 실제 모델은 `CandidateTag { id, name, color }` + `CandidateTagAssignment` 조인.
 *          API 라우트 6종 (CRUD + 일괄 부여/해제) 와 1:1 정합.
 *
 * **BE 컨트랙트 (server/src/routes/candidate-tags.ts)**:
 *   - GET    /api/candidate-tags                  → { items: CandidateTag[] }      (워크스페이스 풀)
 *   - POST   /api/candidate-tags { name, color? } → 201 CandidateTag                 (신규 태그)
 *   - PATCH  /api/candidate-tags/:id              → 200 CandidateTag                 (rename/color)
 *   - DELETE /api/candidate-tags/:id              → 204                              (cascade assignments)
 *   - POST   /api/candidates/:id/tags { tagIds }  → { candidateId, assignments }     (일괄 부여 — 멱등 skipDuplicates)
 *   - DELETE /api/candidates/:id/tags/:tagId      → 204                              (1건 해제)
 *
 * **권한**: OPERATOR+ (생성/부여/해제). VIEWER 는 읽기 전용.
 *
 * 자기합리화 0:
 *   - "BE 모델은 단순 string[] 로 단순화" 회피 — BE 가 객체 + workspace unique + color 채택.
 *     FE 가 BE SSoT 로 정합 보장.
 *   - "이전 hook 시그니처 보존" 회피 — TagEditor 도 BE 모델로 마이그레이션 (라이브 동작 우선).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  CandidateTag,
  CandidateTagAssignmentsResponse,
  CandidateTagListResponse,
} from '@/types';

export const tagKeys = {
  all: ['candidate-tags'] as const,
  /** 워크스페이스 전체 태그 풀 (autocomplete + 색상 룩업). */
  workspaceList: (query?: string) =>
    [...tagKeys.all, 'workspace', query ?? null] as const,
  /** 단일 후보에 부여된 태그 목록. BE 가 후보 상세에 include 하지만 별도 호출도 가능. */
  candidate: (candidateId: string) =>
    [...tagKeys.all, 'candidate', candidateId] as const,
};

// ─── 워크스페이스 태그 풀 ─────────────────────────────────────────────────────

/**
 * 워크스페이스 distinct 태그 풀 — autocomplete + 색상 룩업.
 *
 * query 가 있으면 ILIKE %query% 부분 일치 (BE 사이드 필터). 빈 풀일 때 BE 는 빈 배열.
 *
 * **graceful degradation**: BE 404/503 시 빈 배열 환원 (legacy 환경 대비 — 현재는 BE 정합).
 */
export function useWorkspaceTags(query?: string) {
  return useQuery<CandidateTagListResponse, ApiError>({
    queryKey: tagKeys.workspaceList(query),
    queryFn: async () => {
      try {
        const path = query
          ? `/api/candidate-tags?query=${encodeURIComponent(query)}`
          : '/api/candidate-tags';
        return await api.get<CandidateTagListResponse>(path);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 503)) {
          return { items: [] };
        }
        throw err;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

// ─── 단일 후보 부여 태그 ──────────────────────────────────────────────────────

/**
 * 단일 후보의 부여 태그 목록 조회.
 *
 * **BE 라우트 없음**: GET /candidates/:id/tags 미구현. 대신 BE 가 후보 상세 응답에 include 가능.
 * 본 hook 은 *부여 액션 응답* 의 캐시 갱신 + invalidate 만 처리하고, 초기 데이터는
 * 후보 상세의 응답(candidate.tags 같은 필드) 또는 BE 라우트 도래 시 활성화.
 *
 * 현재는 빈 배열 placeholder — TagEditor 가 부여 mutation 후 응답으로 직접 데이터 보유.
 */
export function useCandidateTagsQuery(candidateId: string | undefined) {
  return useQuery<CandidateTagAssignmentsResponse, ApiError>({
    queryKey: tagKeys.candidate(candidateId ?? ''),
    queryFn: async () => {
      // BE 가 GET /candidates/:id/tags 단일 조회 라우트 미제공.
      // 대안: 후보 상세 응답에 assignments include 또는 별 PR. 현재 빈 결과 환원.
      return { candidateId: candidateId ?? '', assignments: [] };
    },
    enabled: false, // 명시 호출 0 — TagEditor 가 부여 응답 setQueryData 로 캐시 채움
    staleTime: 60_000,
  });
}

// ─── 후보-태그 부여/해제 ─────────────────────────────────────────────────────

/**
 * 후보에 태그 일괄 부여 — POST /api/candidates/:id/tags { tagIds: string[] }.
 *
 * **idempotency**: BE 가 skipDuplicates 처리 — 동일 (candidateId, tagId) 중복 부여 무시.
 * **응답**: { candidateId, assignments } — 현재 부여된 *전체* 태그 (idempotent UX).
 *
 * onSuccess: 캐시 직접 갱신 (tagKeys.candidate) + 워크스페이스 풀 invalidate (신규 태그 가능성).
 */
export function useAssignCandidateTags(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CandidateTagAssignmentsResponse,
    ApiError,
    { tagIds: string[] }
  >({
    mutationFn: ({ tagIds }) =>
      api.post<CandidateTagAssignmentsResponse>(
        `/api/candidates/${candidateId}/tags`,
        { tagIds },
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(tagKeys.candidate(candidateId), data);
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
  });
}

/**
 * 후보에서 태그 1건 해제 — DELETE /api/candidates/:id/tags/:tagId.
 *
 * BE 는 204 (no body). 본 hook 은 캐시에서 해당 assignment 제거.
 */
export function useUnassignCandidateTag(candidateId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, { tagId: string }>({
    mutationFn: async ({ tagId }) => {
      await api.delete<void>(`/api/candidates/${candidateId}/tags/${tagId}`);
    },
    onSuccess: (_, { tagId }) => {
      // 캐시 갱신 — assignments 에서 제거
      queryClient.setQueryData<CandidateTagAssignmentsResponse | undefined>(
        tagKeys.candidate(candidateId),
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            assignments: prev.assignments.filter((a) => a.tagId !== tagId),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
  });
}

// ─── 워크스페이스 태그 CRUD ──────────────────────────────────────────────────

/**
 * 워크스페이스 신규 태그 생성 — POST /api/candidate-tags { name, color? }.
 *
 * **409 CONFLICT**: P2002 unique 위반 (동일 name) — 한국어 에러 노출.
 * **400 VALIDATION_ERROR**: name 1~50자, color #RRGGBB 정규식.
 *
 * 본 mutation 은 TagEditor 의 "신규 태그 생성 → 즉시 부여" 흐름에서 사용 — onSuccess 후
 * useAssignCandidateTags 를 연쇄 호출하는 패턴이 정합 (TagEditor 가 통합).
 */
export function useCreateWorkspaceTag() {
  const queryClient = useQueryClient();
  return useMutation<CandidateTag, ApiError, { name: string; color?: string }>({
    mutationFn: (body) => api.post<CandidateTag>('/api/candidate-tags', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
  });
}
