/**
 * Minea 광고 spy 어댑터 — 호출 골격 (실 호출 X, TODO).
 *
 * **R13-2 NEW-3 (2026-05-24, 김태훈)** — gap-analysis-r12 §3 NEW-3.
 *
 * Minea 특징 (벤치마크):
 *   - 921M ads 다채널 (FB / TikTok / Pinterest / Instagram / Snapchat / Google Shopping)
 *   - 25 메트릭 (impressions / engagement / velocity / shares / saves / comments / ...)
 *   - AI Success Score (Minea 자체 점수 0~100) — MongPet score.ts 와 별도, 참고용 수집
 *
 * 본 파일은 *인터페이스 + 호출 골격* 만 제공. 실제 Minea API 호출은
 * 다음 조건이 모두 충족된 후 별도 PR 에서 활성화:
 *   1. Minea 구독 (Starter $49/월 — `docs/integration/ads-spy-integration.md` 참조)
 *   2. API 키 발급 (Minea 대시보드)
 *   3. 약관·호출 제한 검토 (Minea 약관 — 별도 PR 에서 재확인)
 *   4. 환경변수 MINEA_API_KEY 안전 보관
 *   5. 응답 캐싱 전략 (Redis TTL 6h)
 *
 * **현 단계 동작**: fetchAds 가 항상 빈 배열 반환 → 호출자가 mock fallback.
 *
 * **응답 매핑 의도** (Minea API):
 *   - Endpoint: `POST https://api.minea.com/v2/ads/search`
 *   - body: { filters: { channel, keyword, isNew, minDaysActive }, limit }
 *   - 응답: { ads: [{ id, advertiser, copy, media: { image, video }, cta, landing,
 *                     metrics: { impressions, engagement_rate, days_active, ai_success_score, ... } }] }
 *   - ai_success_score 는 Minea 자체 점수 (0~100) — `ExternalAd.metrics` 에 별도 보존 가능
 */
import type { AdSearchQuery, AdsSpyAdapter, AdsSpySource, ExternalAd } from './types.js';

/**
 * Minea 어댑터 — 현 단계 비활성 (실 API 호출 안 함).
 *
 * 다음 라운드 활성화 체크리스트 (`docs/integration/ads-spy-integration.md` 참조):
 *   [ ] MINEA_API_KEY 환경변수 설정
 *   [ ] HTTPS POST 호출 + Authorization 헤더
 *   [ ] 응답 파싱 + ExternalAd 정규화 (camelCase 변환 + media 객체 분해)
 *   [ ] 25 메트릭 → MongPet 5 메트릭 정규화 (impressions/engagement/active/new/velocity)
 *   [ ] AI Success Score (Minea) 보존 → ExternalAdSnapshot.aiScore 와 별도로 metrics 에 저장
 *   [ ] 에러 처리 (4xx/5xx/timeout) — 모두 빈 배열 반환 (fail-safe)
 *   [ ] 캐싱 (Redis or in-memory TTL 6h)
 */
export class MineaAdsSpyAdapter implements AdsSpyAdapter {
  readonly source: AdsSpySource = 'minea';

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetchAds(_query: AdSearchQuery): Promise<ExternalAd[]> {
    // TODO(NEW-3 후속 PR) — 실제 호출 활성화:
    //
    // const apiKey = process.env.MINEA_API_KEY;
    // if (!apiKey) {
    //   return []; // 환경변수 부재 — fail-safe
    // }
    //
    // const body = {
    //   filters: {
    //     channel: _query.source?.toLowerCase(),
    //     keyword: _query.keyword,
    //     isNew: _query.newOnly === true,
    //     minDaysActive: _query.minDaysActive,
    //     country: 'KR',
    //   },
    //   limit: Math.min(_query.limit ?? 50, 100),
    // };
    //
    // const response = await fetch('https://api.minea.com/v2/ads/search', {
    //   method: 'POST',
    //   headers: {
    //     'Authorization': `Bearer ${apiKey}`,
    //     'Content-Type': 'application/json',
    //   },
    //   body: JSON.stringify(body),
    // });
    //
    // if (!response.ok) {
    //   return []; // 4xx/5xx — fail-safe
    // }
    //
    // const json = await response.json();
    // const ads = json?.ads ?? [];
    // if (ads.length === 0) return [];
    //
    // const now = Date.now();
    // return ads.map((row: any) => {
    //   const firstSeen = new Date(row.first_seen);
    //   const isNewEntry = (now - firstSeen.getTime()) <= 7 * 24 * 60 * 60 * 1000;
    //   return {
    //     source: row.channel.toUpperCase(),
    //     externalAdId: row.id,
    //     advertiserName: row.advertiser ?? 'Unknown',
    //     copy: row.copy ?? '',
    //     imageUrl: row.media?.image ?? '',
    //     videoUrl: row.media?.video ?? undefined,
    //     ctaText: row.cta ?? '',
    //     landingUrl: row.landing,
    //     firstSeen,
    //     lastSeen: new Date(row.last_seen ?? now),
    //     metrics: {
    //       impressionsEstimate: row.metrics?.impressions ?? undefined,
    //       engagementRate: row.metrics?.engagement_rate ?? undefined,
    //       activeDays: row.metrics?.days_active ?? 0,
    //       isNewEntry,
    //       velocityScore: row.metrics?.velocity ?? 0,
    //       // mineaAiScore 는 별도 보존 (MongPet 자체 aiScore 와 구분):
    //       // mineaAiScore: row.metrics?.ai_success_score,
    //     },
    //     categoryPath: row.categories ?? [],
    //   };
    // });

    return []; // 실 API 비활성 — 호출자가 mock 또는 빈 배열 fallback 처리.
  }
}
