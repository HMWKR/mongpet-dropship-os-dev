/**
 * Dropispy 광고 spy 어댑터 — 호출 골격 (실 호출 X, TODO).
 *
 * **R13-2 NEW-3 (2026-05-24, 김태훈)** — gap-analysis-r12 §3 NEW-3.
 *
 * 본 파일은 *인터페이스 + 호출 골격* 만 제공. 실제 Dropispy API 호출은
 * 다음 조건이 모두 충족된 후 별도 PR 에서 활성화:
 *   1. Dropispy 구독 (Starter $30/월 — `docs/integration/ads-spy-integration.md` 참조)
 *   2. API 키 발급 (Dropispy 대시보드)
 *   3. 약관·호출 제한 검토 (Dropispy 약관 — 별도 PR 에서 재확인)
 *   4. 환경변수 DROPISPY_API_KEY 안전 보관 (12-factor)
 *   5. 응답 캐싱 전략 (Redis TTL 6h 권장 — 광고는 변동 빈도 낮음)
 *
 * **현 단계 동작**: fetchAds 가 항상 빈 배열 반환 → 호출자가 mock fallback.
 *
 * **응답 매핑 의도** (Dropispy API):
 *   - Endpoint: `GET https://api.dropispy.com/v1/ads`
 *   - 쿼리: ?platform=facebook&country=KR&new_this_week=true&limit=50
 *   - 응답: { data: [{ id, advertiser, copy, image, video, cta, landing_url,
 *                      first_seen, impressions, engagement_velocity, active_days, ... }] }
 *     → ExternalAd 로 정규화 (channel = platform.toUpperCase(), source='dropispy')
 *   - velocityScore = engagement_velocity (Dropispy 자체 점수 0~1)
 *   - isNewEntry = (now - first_seen) <= 7 days
 */
import type { AdSearchQuery, AdsSpyAdapter, AdsSpySource, ExternalAd } from './types.js';

/**
 * Dropispy 어댑터 — 현 단계 비활성 (실 API 호출 안 함).
 *
 * 다음 라운드 활성화 체크리스트 (`docs/integration/ads-spy-integration.md` 참조):
 *   [ ] DROPISPY_API_KEY 환경변수 설정
 *   [ ] HTTPS GET 호출 + Authorization 헤더
 *   [ ] 응답 파싱 + ExternalAd 정규화 (camelCase 변환)
 *   [ ] 에러 처리 (4xx/5xx/timeout) — 모두 빈 배열 반환 (fail-safe)
 *   [ ] 캐싱 (Redis or in-memory TTL 6h)
 *   [ ] 호출 제한 모니터링 (Dropispy 플랜별 limit)
 */
export class DropispyAdsSpyAdapter implements AdsSpyAdapter {
  readonly source: AdsSpySource = 'dropispy';

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetchAds(_query: AdSearchQuery): Promise<ExternalAd[]> {
    // TODO(NEW-3 후속 PR) — 실제 호출 활성화:
    //
    // const apiKey = process.env.DROPISPY_API_KEY;
    // if (!apiKey) {
    //   return []; // 환경변수 부재 — fail-safe
    // }
    //
    // const params = new URLSearchParams();
    // if (_query.source) params.set('platform', _query.source.toLowerCase());
    // if (_query.keyword) params.set('q', _query.keyword);
    // if (_query.newOnly) params.set('new_this_week', 'true');
    // if (_query.minDaysActive) params.set('min_active_days', String(_query.minDaysActive));
    // params.set('country', 'KR');
    // params.set('limit', String(Math.min(_query.limit ?? 50, 100)));
    //
    // const response = await fetch(`https://api.dropispy.com/v1/ads?${params.toString()}`, {
    //   headers: { 'Authorization': `Bearer ${apiKey}` },
    // });
    //
    // if (!response.ok) {
    //   return []; // 4xx/5xx — fail-safe
    // }
    //
    // const json = await response.json();
    // const data = json?.data ?? [];
    // if (data.length === 0) return [];
    //
    // const now = Date.now();
    // return data.map((row: any) => {
    //   const firstSeen = new Date(row.first_seen);
    //   const isNewEntry = (now - firstSeen.getTime()) <= 7 * 24 * 60 * 60 * 1000;
    //   return {
    //     source: row.platform.toUpperCase(),
    //     externalAdId: row.id,
    //     advertiserName: row.advertiser ?? 'Unknown',
    //     copy: row.copy ?? '',
    //     imageUrl: row.image,
    //     videoUrl: row.video ?? undefined,
    //     ctaText: row.cta ?? '',
    //     landingUrl: row.landing_url,
    //     firstSeen,
    //     lastSeen: new Date(row.last_seen ?? now),
    //     metrics: {
    //       impressionsEstimate: row.impressions ?? undefined,
    //       engagementRate: row.engagement_rate ?? undefined,
    //       activeDays: row.active_days ?? 0,
    //       isNewEntry,
    //       velocityScore: row.engagement_velocity ?? 0,
    //     },
    //     categoryPath: row.categories ?? [],
    //   };
    // });

    return []; // 실 API 비활성 — 호출자가 mock 또는 빈 배열 fallback 처리.
  }
}
