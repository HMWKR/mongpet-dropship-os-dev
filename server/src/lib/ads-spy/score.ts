/**
 * AI Success Score 계산 — NEW-4 일부 통합.
 *
 * **R13-2 NEW-3 + NEW-4 일부 (2026-05-24, 김태훈)** — gap-analysis-r12 §3 NEW-3/NEW-4.
 *
 * Minea 의 AI Success Score 벤치마크 — 광고 성공 가능성 0~100.
 * MongPet 자체 계산식 (Minea 의 AI Success Score 와 별도, 독립 신호):
 *   - velocity      30점 (인기 상승률 — Dropispy `engagement velocity` 정합)
 *   - engagement    25점 (참여율 — 0~12% 정규화)
 *   - activeDays    20점 (광고 활성 일수 — 7~90 정규화)
 *   - categoryFit   15점 (펫 의류 카테고리 매칭 가중치)
 *   - newEntry      10점 (last 7 days 신규 등록 — 1 or 0)
 *   합 100점
 *
 * 정합 규약:
 *   - 입력 결손값(undefined/null) → 중립 0 (가산 X).
 *   - 결과는 0~100 정수.
 *   - 펫 의류 카테고리(APPAREL/HARNESS/LEASH/ACCESSORY) 매칭 시 categoryFit 만점.
 */
import type { ExternalAd } from './types.js';

/**
 * 가중치 SSoT — 변경 시 점수 분포 전체에 영향. 사용자 명세 명시 변경 필요.
 *
 * 가중치 합 100 검증은 단위 테스트에서 강제.
 */
export const SCORE_WEIGHTS = {
  velocity: 30,
  engagement: 25,
  activeDays: 20,
  categoryFit: 15,
  newEntry: 10,
} as const;

/**
 * 펫 의류 카테고리 매칭 키워드 (PRD §1.1 펫 의류 중심 + R11 시즌성 정합).
 *
 * 매칭 시 categoryFit 만점 (15점). 미매칭 시 부분 점수 (5점) — 완전 0 회피.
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
  'BANDANA',
  'SHOE',
];

/**
 * AI Success Score 계산 — 0~100 정수.
 *
 * 입력: ExternalAd 한 건.
 * 출력: 정수 [0, 100]. 모든 입력 결손 시 5점 (categoryFit fallback 5).
 */
export function calculateAiScore(ad: ExternalAd): number {
  let total = 0;

  // 1. velocity (30점) — velocityScore [0, 1] → 0~30.
  const velocity = ad.metrics.velocityScore;
  if (typeof velocity === 'number' && Number.isFinite(velocity)) {
    const clamped = Math.max(0, Math.min(1, velocity));
    total += clamped * SCORE_WEIGHTS.velocity;
  }

  // 2. engagement (25점) — engagementRate [0, 0.12] → 0~25 (0.12 = 12% 가 사실상 만점).
  const engagement = ad.metrics.engagementRate;
  if (typeof engagement === 'number' && Number.isFinite(engagement)) {
    const normalized = Math.max(0, Math.min(1, engagement / 0.12));
    total += normalized * SCORE_WEIGHTS.engagement;
  }

  // 3. activeDays (20점) — 7일 미만 0점, 7~90일 선형, 90일 이상 만점.
  const activeDays = ad.metrics.activeDays;
  if (typeof activeDays === 'number' && Number.isFinite(activeDays)) {
    if (activeDays >= 90) {
      total += SCORE_WEIGHTS.activeDays;
    } else if (activeDays >= 7) {
      const normalized = (activeDays - 7) / (90 - 7);
      total += normalized * SCORE_WEIGHTS.activeDays;
    }
    // 7일 미만은 0점 — 노이즈/조기 종료 광고 차단.
  }

  // 4. categoryFit (15점) — 펫 의류 키워드 매칭 → 만점 / 미매칭 부분점수 5.
  const pathUpper = ad.categoryPath.map((p) => p.toUpperCase()).join('/');
  const matched = PET_APPAREL_KEYWORDS.some((kw) => pathUpper.includes(kw));
  if (matched) {
    total += SCORE_WEIGHTS.categoryFit;
  } else {
    // 비펫 카테고리도 일부 점수 (운영자가 영감으로 활용 가능 — 완전 0 회피).
    total += 5;
  }

  // 5. newEntry (10점) — last 7 days 신규 등록 → 만점, 아니면 0.
  if (ad.metrics.isNewEntry === true) {
    total += SCORE_WEIGHTS.newEntry;
  }

  // 정수 반환 — 0~100 clamp.
  return Math.max(0, Math.min(100, Math.round(total)));
}
