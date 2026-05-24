'use client';

/**
 * Winning Products 큐 훅 — R17-1 (김하은).
 *
 * BE 한서윤 R16-3 `GET /api/candidates/winning?days=N&limit=N&category=APPAREL` 와 1:1.
 *
 * 운영 의도:
 *   - 매일 아침 운영자가 "오늘 Winning" 큐 조회 → 우선 검수 + 광고 생성 의사결정.
 *   - 카테고리 탭(전체/APPAREL/HARNESS/LEASH/ACCESSORY) × 기간 토글(7/30 days) 조합으로 격리 조회.
 *
 * queryKey 격리:
 *   - 같은 카테고리 × 같은 기간 결과는 캐시 보존 — 운영자가 탭 전환 시 즉시 표시 (BE 호출 0).
 *   - default(7/null) 와 명시(7/APPAREL) 는 별도 캐시.
 *
 * staleTime 60초 — Winning 데이터는 운영자 검수 직후 갱신 의도가 분명 (수동 refetch 권장).
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { WinningCandidatesQuery, WinningCandidatesResponse } from '@/types';

export const winningKeys = {
  all: ['candidates', 'winning'] as const,
  list: (q: WinningCandidatesQuery) =>
    [
      ...winningKeys.all,
      q.days ?? 7,
      q.limit ?? 20,
      q.category ?? null,
    ] as const,
};

/** Winning 쿼리 → URLSearchParams — default 값 송신 0 (BE default 적용 + URL 가독성). */
function buildWinningQuery(q: WinningCandidatesQuery): string {
  const params = new URLSearchParams();
  if (typeof q.days === 'number' && q.days > 0) params.set('days', String(q.days));
  if (typeof q.limit === 'number' && q.limit > 0) params.set('limit', String(q.limit));
  if (q.category) params.set('category', q.category);
  return params.toString();
}

export function useWinningCandidates(query: WinningCandidatesQuery) {
  return useQuery<WinningCandidatesResponse, ApiError>({
    queryKey: winningKeys.list(query),
    queryFn: () => {
      const qs = buildWinningQuery(query);
      const path = qs ? `/api/candidates/winning?${qs}` : '/api/candidates/winning';
      return api.get<WinningCandidatesResponse>(path);
    },
    staleTime: 60_000,
  });
}
