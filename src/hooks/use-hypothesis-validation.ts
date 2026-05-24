'use client';

/**
 * 가설 8건 검증 진행 훅 — R22-2 (김하은, 이도윤 R21-4 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/analytics.ts L406-612):
 *   - GET /api/analytics/hypothesis-validation?hypothesisId=NEW-3 → HypothesisValidationResponse
 *   - hypothesisId 1개당 1 응답 — 8 가설 모두 표시하려면 8 호출 병렬화 필요.
 *
 * 권한 (BE 정합):
 *   - VIEWER 도 200 — 분석 화면 정책 (analytics.ts addHook authenticate 만 적용, RBAC 추가 가드 없음).
 *
 * 병렬 fetch 전략 (useQueries):
 *   - React Query v5 `useQueries` 로 8 query 동시 발사 + 단일 React 컴포넌트 lifecycle 흡수.
 *   - 각 query 가 독립 queryKey/캐시 — 일부 실패해도 나머지는 정상 표시.
 *   - 단일 hook 으로 반환하여 호출부 단순화 (page 가 8 hooks 호출 회피).
 *
 * 자기합리화 회피:
 *   - "8 카드를 한 라우트에 합치면 좋겠다" 의제는 별도 — BE 변경 권한 없는 본 작업은 8 호출 병렬로 정합.
 *   - 캐시 staleTime 5분 — 분석 데이터는 실시간성보다 비용 효율 우위 (use-analytics.ts 와 동일 정책).
 *   - retry false: 가설 ID typo 시 BE 400 발생인데 retry 무의미 + network noise 차단.
 *
 * SSoT:
 *   - 8 가설 ID 순서는 R21-4 이도윤 BE z.enum 순서가 아닌, R12 우선순위 (NEW-1 → NEW-7 → INFLUENCER) 적용.
 *   - 운영자의 멘탈 모델이 "NEW-1, NEW-2, ... NEW-7, 인플루언서" 순차 인지 정합.
 */
import { useQueries } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  HypothesisId,
  HypothesisValidationResponse,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const hypothesisValidationKeys = {
  all: ['hypothesis-validation'] as const,
  byId: (id: HypothesisId) =>
    [...hypothesisValidationKeys.all, id] as const,
};

// ─── 가설 8건 ID 순서 (R12 우선순위) ─────────────────────────────────────────

/**
 * 카드 노출 순서 — R12 §11 매출 가설 8건 목록 순서.
 *
 * 즉시 측정 가능 (IMMEDIATE) 4건 먼저: NEW-3 CAC, NEW-4 승인전환, NEW-6 ROAS, NEW-2 공급가.
 * T+30 누적 후 측정 (T_PLUS_30) 4건 후행: NEW-1 ROAS, NEW-7 협상력, NEW-5 매출, INFLUENCER LTV.
 *
 * 운영자가 "지금 측정 가능 vs 대기" 한 시야에서 인지 가능하도록 IMMEDIATE 우선.
 */
export const HYPOTHESIS_IDS_ORDER: readonly HypothesisId[] = [
  'NEW-3',
  'NEW-4',
  'NEW-6',
  'NEW-2',
  'NEW-1',
  'NEW-7',
  'NEW-5',
  'INFLUENCER',
] as const;

// ─── 쿼리 훅 ─────────────────────────────────────────────────────────────────

/**
 * 가설 8건 검증 진행 병렬 fetch.
 *
 * 반환:
 *   - results: 8 query 결과 배열 (HYPOTHESIS_IDS_ORDER 순서)
 *   - isPending: 1건이라도 pending 이면 true
 *   - hasError: 1건이라도 error 이면 true
 *   - successCount: 성공 응답 개수 (운영자에게 진행 표시용)
 *
 * 호출 예 (page):
 *   const { results, isPending, hasError } = useHypothesisValidation();
 *   if (isPending) <Skeleton />;
 *   results.map(({ data }) => data && <HypothesisCard {...data} />);
 */
export function useHypothesisValidation() {
  const queries = useQueries({
    queries: HYPOTHESIS_IDS_ORDER.map((id) => ({
      queryKey: hypothesisValidationKeys.byId(id),
      queryFn: () =>
        api.get<HypothesisValidationResponse>(
          `/api/analytics/hypothesis-validation?hypothesisId=${encodeURIComponent(id)}`,
        ),
      staleTime: 5 * 60 * 1000,
      retry: false as const,
    })),
  });

  const isPending = queries.some((q) => q.isPending);
  const hasError = queries.some((q) => q.error);
  const errors = queries
    .map((q) => q.error)
    .filter((e): e is ApiError => Boolean(e));
  const successCount = queries.filter((q) => q.data).length;

  /**
   * 모두 갱신 — 운영자가 "가설 진행 새로고침" 액션 호출 시.
   * 8 query 병렬 refetch (useQueries 가 각각 refetch 노출).
   */
  const refetchAll = () => {
    queries.forEach((q) => {
      void q.refetch();
    });
  };

  return {
    results: queries,
    isPending,
    hasError,
    errors,
    successCount,
    refetchAll,
  };
}
