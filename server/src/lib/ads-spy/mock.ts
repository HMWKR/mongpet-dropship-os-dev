/**
 * 광고 spy Mock 어댑터 — 펫 의류 카테고리 광고 시뮬레이션.
 *
 * **R13-2 NEW-3 (2026-05-24, 김태훈)** — gap-analysis-r12 §3 NEW-3.
 *
 * 시뮬레이션 정책 (사용자 명세):
 *   - 광고 풀: 20개 (5 source × 4 ad).
 *   - velocityScore 다양화: 0.2 ~ 0.95 (해시 결정적).
 *   - isNewEntry 30%: 20개 중 ~6개가 last 7 days 신규.
 *   - categoryPath: APPAREL / HARNESS / LEASH / ACCESSORY 4분류 순환.
 *
 * ⚠️ 모든 결과는 `source: 'mock'` 으로 태깅. 실제 광고로 오인 금지 (금지사항 #5 정합).
 *   externalAdId 는 `mock-<channel>-<idx>` 패턴 — 실 광고 ID 와 충돌 0.
 */
import crypto from 'node:crypto';
import type {
  AdSearchQuery,
  AdsSpyAdapter,
  AdsSpySource,
  AdChannel,
  ExternalAd,
} from './types.js';

/** Mock 광고 풀 채널 — 5종 (Prisma AdSource enum 정합). */
const CHANNELS: AdChannel[] = ['FACEBOOK', 'INSTAGRAM', 'THREADS', 'TIKTOK', 'PINTEREST'];

/** Mock 카테고리 풀 — 펫 의류 4분류 (PRD §1.1 펫 의류 중심). */
const CATEGORIES = [
  ['DOG', 'APPAREL'],
  ['DOG', 'HARNESS'],
  ['DOG', 'LEASH'],
  ['DOG', 'ACCESSORY'],
] as const;

/** Mock 광고주 풀 — 한국 펫 브랜드 시뮬레이션 (가공명, 실 브랜드 무관). */
const ADVERTISERS = [
  '멍펫스튜디오',
  '댕댕이쇼핑',
  '펫프렌즈코리아',
  '브이펫몰',
  '강아지옷가게',
  '핏앤펫',
  '도그앤룩',
  '하운드살롱',
];

/** Mock CTA 텍스트 풀. */
const CTA_TEXTS = ['지금 구매', '더 알아보기', '최대 50% 할인', '오늘만 특가', '주문하기'];

/**
 * 결정적 해시 → [0, 1] 부동소수 (테스트 재현성 — trends-mock 정합).
 */
function deterministicHash01(input: string): number {
  const hex = crypto.createHash('sha256').update(input).digest('hex').slice(0, 8);
  return parseInt(hex, 16) / 0xffffffff;
}

/**
 * 결정적 정수 — [min, max] 범위.
 */
function deterministicInt(input: string, min: number, max: number): number {
  const h = deterministicHash01(input);
  return Math.floor(min + h * (max - min + 1));
}

/**
 * Mock 광고 풀 — 20개 광고 생성 (5 채널 × 4 광고).
 *
 * **결정적**: 동일 인덱스 → 동일 광고. 호출 시점만 firstSeen/lastSeen 일부 변동.
 * **신규 엔트리 정책**: 20개 중 idx % 7 < 2 (idx 0,1,7,8,14,15 → 6개 = 30%).
 */
function buildMockPool(now: Date): ExternalAd[] {
  const pool: ExternalAd[] = [];
  let idx = 0;
  for (const channel of CHANNELS) {
    for (let i = 0; i < 4; i += 1) {
      const seed = `mock-${channel}-${i}`;
      const categoryPath = CATEGORIES[idx % CATEGORIES.length]!;
      const advertiser = ADVERTISERS[idx % ADVERTISERS.length]!;
      const cta = CTA_TEXTS[idx % CTA_TEXTS.length]!;

      // velocityScore: 0.2 ~ 0.95 결정적.
      const velocityScore = 0.2 + deterministicHash01(`${seed}|velocity`) * 0.75;
      // engagementRate: 0.01 ~ 0.12 (현실적 범위 — 1~12%).
      const engagementRate = 0.01 + deterministicHash01(`${seed}|engagement`) * 0.11;
      // impressionsEstimate: 1,000 ~ 500,000.
      const impressionsEstimate = deterministicInt(`${seed}|impressions`, 1000, 500000);
      // activeDays: 1 ~ 90.
      const activeDays = deterministicInt(`${seed}|active`, 1, 90);
      // isNewEntry: idx % 7 < 2 → 30%.
      const isNewEntry = idx % 7 < 2;

      // firstSeen = now - activeDays.
      const firstSeen = new Date(now.getTime() - activeDays * 24 * 60 * 60 * 1000);
      // lastSeen = now - (active 광고는 0~3일 전, 종료된 광고는 7~30일 전 — 단순화로 모두 1일 전).
      const lastSeen = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      pool.push({
        source: channel,
        externalAdId: seed,
        advertiserName: advertiser,
        copy: `${advertiser} 의 ${categoryPath.join('/')} 신상품 — ${cta}`,
        imageUrl: `https://image.${channel.toLowerCase()}.example.test/${seed}/main.jpg`,
        videoUrl: i % 2 === 0
          ? `https://video.${channel.toLowerCase()}.example.test/${seed}/clip.mp4`
          : undefined,
        ctaText: cta,
        landingUrl: `https://${channel.toLowerCase()}.example.test/ad/${seed}`,
        firstSeen,
        lastSeen,
        metrics: {
          impressionsEstimate,
          engagementRate: Math.round(engagementRate * 1000) / 1000,
          activeDays,
          isNewEntry,
          velocityScore: Math.round(velocityScore * 100) / 100,
        },
        categoryPath: [...categoryPath],
      });
      idx += 1;
    }
  }
  return pool;
}

/**
 * Mock 광고 spy 어댑터 구현.
 *
 * 정합 규약:
 *   - 동일 query → 동일 결과 (firstSeen/lastSeen 만 호출 시점에 따라 약간 변동).
 *   - throw 안 함. 매치 없으면 빈 배열.
 *   - limit default 50, 최대 100 (어댑터 단에서 clamp).
 */
export class MockAdsSpyAdapter implements AdsSpyAdapter {
  readonly source: AdsSpySource = 'mock';

  async fetchAds(query: AdSearchQuery): Promise<ExternalAd[]> {
    const now = new Date();
    const pool = buildMockPool(now);

    // 필터 적용 — source/category/keyword/minDaysActive/newOnly.
    let filtered = pool;

    if (query.source) {
      filtered = filtered.filter((ad) => ad.source === query.source);
    }
    if (query.category) {
      const cat = query.category.toUpperCase();
      filtered = filtered.filter((ad) =>
        ad.categoryPath.some((p) => p.toUpperCase().includes(cat)),
      );
    }
    if (query.keyword) {
      const kw = query.keyword.trim().toLowerCase();
      if (kw.length > 0) {
        filtered = filtered.filter(
          (ad) =>
            ad.copy.toLowerCase().includes(kw) ||
            ad.advertiserName.toLowerCase().includes(kw),
        );
      }
    }
    if (typeof query.minDaysActive === 'number') {
      filtered = filtered.filter((ad) => ad.metrics.activeDays >= query.minDaysActive!);
    }
    if (query.newOnly === true) {
      filtered = filtered.filter((ad) => ad.metrics.isNewEntry === true);
    }

    // velocityScore DESC 정렬 (가장 인기 상승 광고 위로).
    filtered.sort((a, b) => b.metrics.velocityScore - a.metrics.velocityScore);

    // limit clamp — default 50, max 100.
    const rawLimit = query.limit ?? 50;
    const limit = Math.max(1, Math.min(100, rawLimit));
    return filtered.slice(0, limit);
  }
}
