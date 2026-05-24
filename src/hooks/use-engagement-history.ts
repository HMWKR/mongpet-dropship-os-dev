'use client';

/**
 * Engagement Velocity 시계열 훅 — R24-1 NEW-11 (김하은, 송민호 R23-3 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/ads-spy.ts):
 *   - GET /api/admin/ads-spy/:id/engagement-history?days=30
 *     → `{ adSnapshotId, days, items: AdEngagementHistoryRow[], count }`
 *
 * 권한 (BE 정합):
 *   - OPERATOR 이상 (일상 트렌드 모니터링).
 *   - VIEWER 가드는 호출 측 페이지 책임.
 *
 * 정책:
 *   - days 7/30/90 토글 — BE max 365 까지 허용하나 UI 는 운영자 인지 가능한 3분기.
 *   - cache: adSnapshotId + days 별 격리. enabled false 시 401 차단.
 *   - 시계열은 DESC 정렬(BE) — FE 차트가 ASC 필요 시 컴포넌트 측에서 정렬.
 *   - invalidate 없음 — ingest 는 cron/worker 책임 (FE 가 영속 mutation 안 가짐).
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { AdEngagementHistoryResult } from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const engagementHistoryKeys = {
  all: ['engagement-history'] as const,
  detail: (adSnapshotId: string, days: number) =>
    [...engagementHistoryKeys.all, adSnapshotId, days] as const,
};

/**
 * 광고별 engagement 시계열 조회 — OPERATOR 이상 호출 가능.
 *
 * @param adSnapshotId — ExternalAdSnapshot.id (UUID)
 * @param days — 최근 N일 (default 30, max 365)
 * @param options — `enabled` 미지정 시 항상 호출. 권한 가드는 페이지 컴포넌트 책임.
 */
export function useEngagementHistory(
  adSnapshotId: string,
  days = 30,
  options?: { enabled?: boolean },
) {
  return useQuery<AdEngagementHistoryResult, ApiError>({
    queryKey: engagementHistoryKeys.detail(adSnapshotId, days),
    queryFn: () =>
      api.get<AdEngagementHistoryResult>(
        `/api/admin/ads-spy/${adSnapshotId}/engagement-history?days=${days}`,
      ),
    enabled: options?.enabled ?? Boolean(adSnapshotId),
  });
}
