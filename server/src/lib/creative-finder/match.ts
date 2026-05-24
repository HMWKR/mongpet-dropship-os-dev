/**
 * Creative Finder 매칭 산출 — candidate ↔ ExternalAdSnapshot 유사도 + 정렬.
 *
 * **R23-3 NEW-9 (2026-05-24, 송민호)** — gap-analysis-r12 §9-B NEW-10.
 *
 * 유사도 가중치 (합 1.0):
 *   - categoryFit  0.5 — candidate.product.category 와 ad.categoryPath 의 키워드 일치 비율.
 *   - velocityHint 0.3 — ad.metrics.velocityScore (높을수록 유사도 가산 — 인기 광고는 영감 가치 큼).
 *   - scoreHint    0.2 — ad.aiScore 정규화 (0~100 → 0~1).
 *
 * 정합 규약:
 *   - 입력 결손 → 중립 0 (가산 X).
 *   - 결과는 [0, 1] 실수.
 *   - DB matchedAds.findMany 결과를 적용 후 similarity DESC 정렬.
 */

import type { AdSource } from '@prisma/client';

/**
 * 유사도 가중치 SSoT — 변경 시 매칭 분포 전체에 영향. 사용자 명세 명시 변경 필요.
 * 가중치 합 1.0 검증은 단위 테스트에서 강제.
 */
export const MATCH_WEIGHTS = {
  categoryFit: 0.5,
  velocityHint: 0.3,
  scoreHint: 0.2,
} as const;

/**
 * 펫 의류 카테고리 매칭 키워드 (PRD §1.1 펫 의류 중심 + ads-spy/score.ts 정합).
 */
const PET_APPAREL_KEYWORDS = [
  'APPAREL',
  'HARNESS',
  'LEASH',
  'ACCESSORY',
  'COAT',
  'PADDING',
  'KNIT',
  'VEST',
];

/**
 * candidate.product JSONB 에서 카테고리/태그 키워드 추출.
 *
 * product 의 가능한 필드:
 *   - category: string | string[]   — 단일 또는 배열
 *   - categories: string[]          — 배열
 *   - tags: string[]                — 태그 배열
 *   - title: string                 — 제품명 (한국어/영어 혼재)
 *
 * 모두 안전 옵셔널 — 결손 시 빈 배열.
 */
export function extractCandidateKeywords(product: Record<string, unknown>): string[] {
  const keywords: string[] = [];

  const cat = product.category;
  if (typeof cat === 'string') keywords.push(cat);
  else if (Array.isArray(cat)) {
    for (const c of cat) {
      if (typeof c === 'string') keywords.push(c);
    }
  }

  const cats = product.categories;
  if (Array.isArray(cats)) {
    for (const c of cats) {
      if (typeof c === 'string') keywords.push(c);
    }
  }

  const tags = product.tags;
  if (Array.isArray(tags)) {
    for (const t of tags) {
      if (typeof t === 'string') keywords.push(t);
    }
  }

  const title = product.title;
  if (typeof title === 'string') keywords.push(title);

  return keywords.map((k) => k.toUpperCase());
}

/**
 * categoryFit 계산 — candidate 키워드 ↔ ad.categoryPath 키워드 교집합 비율.
 *
 * 양쪽 모두 펫 의류 키워드일 때 만점.
 * 한쪽만 매칭하면 부분 점수.
 */
export function calculateCategoryFit(
  candidateKeywords: string[],
  adCategoryPath: string[],
): number {
  if (candidateKeywords.length === 0 || adCategoryPath.length === 0) return 0;

  const adUpper = adCategoryPath.map((p) => p.toUpperCase());
  // 교집합 (간이 — 부분 문자열 포함 기준).
  let hits = 0;
  for (const kw of candidateKeywords) {
    const kwUpper = kw.toUpperCase();
    if (adUpper.some((p) => p.includes(kwUpper) || kwUpper.includes(p))) {
      hits += 1;
    }
  }
  // 펫 의류 키워드 매칭 보너스 (양쪽 모두 펫 의류 도메인일 때 가산).
  const candidateIsApparel = candidateKeywords.some((k) =>
    PET_APPAREL_KEYWORDS.some((p) => k.includes(p)),
  );
  const adIsApparel = adUpper.some((p) =>
    PET_APPAREL_KEYWORDS.some((kw) => p.includes(kw)),
  );

  // 매칭 비율 (0~1) — candidateKeywords 길이 기준 hit 비율.
  const hitRatio = candidateKeywords.length > 0 ? hits / candidateKeywords.length : 0;

  if (candidateIsApparel && adIsApparel) {
    // 양쪽 모두 펫 의류 — hitRatio 그대로 + 최소 0.5 보장 (도메인 일치 보너스).
    return Math.max(0.5, Math.min(1, hitRatio));
  }
  return Math.min(1, hitRatio);
}

/**
 * AdSnapshot DB row 부분집합 — 유사도 계산에 필요한 최소 필드.
 */
export interface AdSnapshotForMatch {
  id: string;
  source: AdSource;
  advertiserName: string | null;
  payload: { copy?: string; imageUrl?: string } | Record<string, unknown>;
  metrics: { velocityScore?: number } | Record<string, unknown>;
  aiScore: number | null;
  categoryPath: string[];
}

/**
 * 유사도 계산 — 단일 광고 1건.
 *
 * @param product candidate.product JSONB
 * @param ad     ExternalAdSnapshot DB row 부분집합
 * @returns 0~1 실수 (1=완전 일치)
 */
export function calculateSimilarity(
  product: Record<string, unknown>,
  ad: AdSnapshotForMatch,
): number {
  const candidateKeywords = extractCandidateKeywords(product);
  const categoryFit = calculateCategoryFit(candidateKeywords, ad.categoryPath);

  const velocityScore =
    typeof (ad.metrics as { velocityScore?: number }).velocityScore === 'number'
      ? Math.max(0, Math.min(1, (ad.metrics as { velocityScore: number }).velocityScore))
      : 0;

  const aiScoreNorm =
    typeof ad.aiScore === 'number' ? Math.max(0, Math.min(1, ad.aiScore / 100)) : 0;

  const total =
    categoryFit * MATCH_WEIGHTS.categoryFit +
    velocityScore * MATCH_WEIGHTS.velocityHint +
    aiScoreNorm * MATCH_WEIGHTS.scoreHint;

  return Math.max(0, Math.min(1, total));
}
