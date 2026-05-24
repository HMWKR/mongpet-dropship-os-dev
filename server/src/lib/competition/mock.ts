/**
 * 경쟁 상품 매칭 Mock 어댑터 — 카테고리·키워드 기반 유사 상품 시뮬레이션.
 *
 * **R11-4 P1-7 (2026-05-24, 김태훈)** — gap-analysis §4-B P1-7.
 *
 * 시뮬레이션 정책 (사용자 명세):
 *   - 매치 수: 3~5건 (카테고리·키워드 해시 결정적).
 *   - 가격 분포: 후보 권장판매가 추정 ± 30% (mock 은 후보 가격 모르므로 키워드 해시로 기준 가격 산출).
 *   - 유사도: 0.4~0.95 다양화 (첫 매치는 0.85~0.95, 점진 감소).
 *   - marketName: "네이버 쇼핑" / "쿠팡" / "11번가" 순환.
 *
 * ⚠️ 모든 결과는 `source: 'mock'`. 실제 시장 데이터로 오인 금지 (금지사항 #5).
 */
import crypto from 'node:crypto';
import type {
  CompetitionAdapter,
  CompetitionSearchInput,
  CompetitionSource,
  MarketMatch,
} from './types.js';

/** Mock 시장 이름 풀 — 순환 배정. */
const MARKET_NAMES = ['네이버 쇼핑', '쿠팡', '11번가', 'G마켓', '옥션'] as const;

/**
 * 결정적 해시 → [0, 1] 부동소수 (테스트 재현성).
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
 * 카테고리 → 기준 가격대 (KRW) — 펫 의류 도메인 가격 분포 추정.
 *
 * 출처: gap-analysis §4-B P0-2 "펫 의류 가격대 5천원~5만원 폭넓음" 인용.
 */
function basePriceForCategory(categoryPath: string[]): number {
  const path = categoryPath.join('/').toUpperCase();
  if (/PADDING|COAT|WINTER|KNIT/.test(path)) return 25000; // 패딩·코트·니트 고가
  if (/HARNESS|LEASH|VEST/.test(path)) return 15000;       // 하네스·리쉬·조끼 중가
  if (/SHOE|RAIN/.test(path)) return 10000;                // 신발·우비 중저가
  if (/BANDANA|ACCESSORY/.test(path)) return 5000;         // 액세서리 저가
  return 12000;                                            // 기타 일반 펫 의류 평균
}

/**
 * Mock 경쟁 매칭 어댑터 구현.
 *
 * 결정적: 동일 (title, categoryPath) 입력 → 동일 매치 배열.
 */
export class MockCompetitionAdapter implements CompetitionAdapter {
  readonly source: CompetitionSource = 'mock';

  async findMatches(input: CompetitionSearchInput): Promise<MarketMatch[]> {
    const { title, categoryPath } = input;
    const titleTrim = title.trim();
    if (!titleTrim) {
      return [];
    }

    const seed = `${titleTrim}|${categoryPath.join('/')}`;
    // 매치 수 3~5건 결정적.
    const matchCount = deterministicInt(seed, 3, 5);
    const basePrice = basePriceForCategory(categoryPath);

    const matches: MarketMatch[] = [];
    for (let i = 0; i < matchCount; i += 1) {
      const matchSeed = `${seed}|m${i}`;
      // 가격 분포: 기준가 ± 30%.
      const priceVariance = (deterministicHash01(`${matchSeed}|price`) - 0.5) * 0.6; // [-0.3, +0.3]
      const price = Math.round(basePrice * (1 + priceVariance));

      // 유사도: 첫 매치 0.85~0.95, 이후 0.4~0.85 점진.
      let similarity: number;
      if (i === 0) {
        similarity = 0.85 + deterministicHash01(`${matchSeed}|sim`) * 0.1;
      } else {
        // 인덱스 증가 → 유사도 점진 감소.
        const baseSim = 0.4 + (1 - i / matchCount) * 0.45;
        const jitter = (deterministicHash01(`${matchSeed}|sim`) - 0.5) * 0.1;
        similarity = Math.max(0.4, Math.min(0.95, baseSim + jitter));
      }

      const marketName = MARKET_NAMES[i % MARKET_NAMES.length]!;
      // mock URL — *.test TLD 로 실 도메인 오인 회피 (wholesale mock 정합).
      const matchId = crypto
        .createHash('sha256')
        .update(matchSeed)
        .digest('hex')
        .slice(0, 8);
      const matchUrl = `https://${marketName.replace(/\s+/g, '').toLowerCase()}.example.test/product/${matchId}`;
      const imageUrl = `https://image.${marketName.replace(/\s+/g, '').toLowerCase()}.example.test/${matchId}/main.jpg`;

      matches.push({
        marketName,
        matchUrl,
        price,
        similarity: Math.round(similarity * 100) / 100, // 소수점 2자리
        imageUrl,
      });
    }

    // similarity DESC 정렬 (계약 명시).
    matches.sort((a, b) => b.similarity - a.similarity);
    return matches;
  }
}
