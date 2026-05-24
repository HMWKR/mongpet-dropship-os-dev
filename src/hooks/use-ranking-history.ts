'use client';

/**
 * 후보 순위 시계열 훅 — R17-1 (김하은).
 *
 * BE 송민호 R16-2 `GET /api/candidates/:id/ranking-history?days=N` 와 1:1.
 *
 * 운영 의도:
 *   - 후보 상세 페이지에서 "이 후보가 며칠 동안 상위권 유지" / "어제 5위 → 오늘 12위 급락" 트렌드 인지.
 *   - days 토글 (7/30/90) — UI 가 사용자 명시 그대로.
 *
 * queryKey 격리:
 *   - candidateId × days 조합별 캐시 — 다른 기간 토글 후 돌아오면 즉시 표시.
 *
 * staleTime 5분 — 시계열 데이터는 일 단위 변경이라 실시간성 가치 낮음.
 *
 * BE 가 365일 cap 적용 — UI 는 사용자 명시 7/30/90 만 노출 (cap 통과 보장).
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { RankingHistoryResponse } from '@/types';

export const rankingHistoryKeys = {
  all: ['candidates', 'ranking-history'] as const,
  detail: (candidateId: string, days: number) =>
    [...rankingHistoryKeys.all, candidateId, days] as const,
};

export function useRankingHistory(
  candidateId: string | undefined,
  days: number,
) {
  return useQuery<RankingHistoryResponse, ApiError>({
    queryKey: rankingHistoryKeys.detail(candidateId ?? '', days),
    queryFn: () =>
      api.get<RankingHistoryResponse>(
        `/api/candidates/${candidateId}/ranking-history?days=${days}`,
      ),
    enabled: Boolean(candidateId),
    staleTime: 5 * 60_000,
  });
}
