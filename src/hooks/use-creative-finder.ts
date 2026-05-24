'use client';

/**
 * AI Creative Finder 훅 — R24-1 NEW-9 (김하은, 송민호 R23-3 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/creative-finder.ts):
 *   - POST /api/admin/creative-finder/recommend
 *       body { candidateId, channels?: AdChannel[] }
 *     → `{ matchedAds: CreativeFinderMatchedAd[], suggestedCopy, suggestedHashtags, rationale }`
 *
 * 권한 (BE 정합):
 *   - OPERATOR 이상 (일상 영감 탐색 작업).
 *   - VIEWER 등 가드는 호출 측 페이지 책임 (canOperate).
 *
 * 패턴 정합:
 *   - useMutation 사용 — 추천 호출이 비용 발생 행위 (LLM 어댑터, mock 단계는 결정적이나 인터페이스 정합).
 *   - queryKey 캐시 0 — 같은 candidateId 라도 광고 풀 갱신 후 재호출 시 다른 결과 (matchedAds 가 DB 영속 변화 반영).
 *   - invalidate 없음 — 추천 자체는 read-only 결과, AdInspiration 매핑은 별 mutation (useInspireAd).
 */
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  CreativeFinderRecommendInput,
  CreativeFinderRecommendResult,
} from '@/types';

/**
 * AI Creative Finder 추천 — OPERATOR 이상 호출 가능.
 *
 * 사용 패턴:
 *   ```tsx
 *   const recommend = useCreativeFinderRecommend();
 *   recommend.mutate(
 *     { candidateId, channels: ['INSTAGRAM', 'THREADS'] },
 *     { onSuccess: (data) => { ... }, onError: ... },
 *   );
 *   ```
 */
export function useCreativeFinderRecommend() {
  return useMutation<
    CreativeFinderRecommendResult,
    ApiError,
    CreativeFinderRecommendInput
  >({
    mutationFn: (body) =>
      api.post<CreativeFinderRecommendResult>(
        `/api/admin/creative-finder/recommend`,
        body,
      ),
  });
}
