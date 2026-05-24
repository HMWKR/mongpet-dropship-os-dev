/**
 * 트렌드 Mock 어댑터 — 펫 의류 카테고리 시즌성 시뮬레이션.
 *
 * **R11-4 P1-6 (2026-05-24, 김태훈)** — gap-analysis §4-B P1-6.
 *
 * 시즌성 매핑 (사용자 명세 — 변경 시 사용자 명시 필요):
 *   - 후드/패딩/우비: 가을·겨울 피크 (Sep~Jan, 월 9~1)
 *   - 하네스/리쉬:    봄·여름 피크 (Apr~Jul, 월 4~7)
 *   - 신발:           사계절 (시즌성 약함)
 *   - 기타:           사계절 (평탄)
 *
 * 모멘텀: 0.3~0.9 결정적 (키워드 해시 기반 — 테스트 재현성 확보).
 *
 * ⚠️ 모든 결과는 `source: 'mock'` 으로 태깅. 실제 검색량으로 오인 금지 (금지사항 #5 정합).
 */
import crypto from 'node:crypto';
import type { TrendAdapter, TrendResult, TrendSource } from './types.js';

/** 카테고리 시즌성 분류 — 키워드 매칭 우선순위 (위에서부터 매칭). */
type SeasonProfile = 'WINTER_PEAK' | 'SUMMER_PEAK' | 'FLAT';

/**
 * 키워드 → 시즌 프로필 매핑.
 * 한국어 키워드 부분 일치 (대소문자 무관, 공백 무시).
 */
function classifyKeyword(keyword: string, category?: string): SeasonProfile {
  const normalized = `${keyword} ${category ?? ''}`.toLowerCase().replace(/\s+/g, '');
  // 가을·겨울 키워드
  if (/패딩|코트|우비|레인|니트|스웨터|방한|겨울|가을|winter|coat|hood/.test(normalized)) {
    return 'WINTER_PEAK';
  }
  // 봄·여름 키워드
  if (/하네스|리쉬|리드줄|산책|harness|leash|봄|여름|summer|spring/.test(normalized)) {
    return 'SUMMER_PEAK';
  }
  // 신발은 사계절 + 다른 모든 미분류도 평탄
  return 'FLAT';
}

/**
 * 시즌 프로필 → 월별 가중치 12개 (1월~12월).
 * 합이 12 가 되도록 정규화 (평균 1.0).
 */
function seasonWeights(profile: SeasonProfile): number[] {
  // 인덱스 0=1월, 11=12월
  if (profile === 'WINTER_PEAK') {
    // 9~1월 피크 (인덱스 8,9,10,11,0)
    return [1.6, 0.8, 0.4, 0.3, 0.3, 0.4, 0.5, 0.7, 1.4, 1.8, 1.9, 1.9];
  }
  if (profile === 'SUMMER_PEAK') {
    // 4~7월 피크 (인덱스 3,4,5,6)
    return [0.4, 0.5, 0.8, 1.6, 1.8, 1.9, 1.8, 1.4, 0.7, 0.5, 0.4, 0.3];
  }
  // FLAT — 약한 변동 (모두 1.0 ± 0.1)
  return [1.0, 1.05, 0.95, 1.0, 1.05, 1.0, 0.95, 1.0, 1.05, 1.0, 0.95, 1.0];
}

/**
 * 시즌성 점수 계산 — 월별 가중치의 변동 계수 기반.
 * stddev / mean → clamp [0, 1].
 */
function computeSeasonality(weights: number[]): number {
  const mean = weights.reduce((a, b) => a + b, 0) / weights.length;
  const variance =
    weights.reduce((acc, w) => acc + (w - mean) * (w - mean), 0) / weights.length;
  const stddev = Math.sqrt(variance);
  const cv = stddev / mean; // coefficient of variation
  return Math.max(0, Math.min(1, cv));
}

/**
 * 다음 피크 진입 시점 추정 — 현재 시점 기준 다음 가장 큰 가중치의 월.
 *
 * @param weights 월별 가중치 12개 (인덱스 0=1월)
 * @param now 현재 시각
 * @returns YYYY-MM-DD 또는 undefined (seasonality 약하면 호출자가 검사)
 */
function computeNextPeakMonth(weights: number[], now: Date): string {
  const currentMonth = now.getUTCMonth(); // 0~11
  let bestIdx = currentMonth;
  let bestWeight = -1;
  // 다음 12개월 중 가장 큰 가중치 월 찾기 (현재 월 제외 — strictly after)
  for (let offset = 1; offset <= 12; offset += 1) {
    const idx = (currentMonth + offset) % 12;
    if (weights[idx]! > bestWeight) {
      bestWeight = weights[idx]!;
      bestIdx = idx;
    }
  }
  const year = now.getUTCFullYear() + (bestIdx <= currentMonth ? 1 : 0);
  const monthStr = String(bestIdx + 1).padStart(2, '0');
  return `${year}-${monthStr}-01`;
}

/**
 * 키워드 결정적 해시 → [0, 1] 정규화 부동소수.
 * sha256 의 첫 8 hex 자리 → uint32 → / 0xFFFFFFFF.
 *
 * 테스트 재현성: 동일 키워드 → 동일 값 (랜덤 X — gap-analysis §7-A 정합).
 */
function deterministicHash01(input: string): number {
  const hex = crypto.createHash('sha256').update(input).digest('hex').slice(0, 8);
  return parseInt(hex, 16) / 0xffffffff;
}

/**
 * Mock 트렌드 어댑터 구현.
 *
 * 정합 규약:
 *   - 동일 (keyword, category) 입력 → 동일 출력 (결정적, 테스트 안정성).
 *   - throw 안 함. 입력이 빈 문자열이면 null 반환.
 *   - collectedAt 만 호출 시점 — 다른 모든 필드는 결정적.
 */
export class MockTrendAdapter implements TrendAdapter {
  readonly source: TrendSource = 'mock';

  async fetchTrend(keyword: string, category?: string): Promise<TrendResult | null> {
    const trimmed = keyword.trim();
    if (!trimmed) {
      return null;
    }

    const profile = classifyKeyword(trimmed, category);
    const weights = seasonWeights(profile);
    const seasonality = computeSeasonality(weights);

    // 기준 검색량 — 키워드 해시 기반 100~10,000 결정적 분포.
    const hashBase = deterministicHash01(trimmed);
    const baseVolume = Math.round(100 + hashBase * 9900);

    // 월별 검색량 — 가중치 × 기준 검색량.
    const now = new Date();
    const monthly: Array<{ month: string; volume: number }> = [];
    for (let offset = 11; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
      const weight = weights[d.getUTCMonth()]!;
      monthly.push({
        month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
        volume: Math.round(baseVolume * weight),
      });
    }

    // 트렌드 점수 — 최근 3개월 평균을 12개월 최대로 정규화.
    const recentAvg =
      monthly.slice(-3).reduce((a, b) => a + b.volume, 0) / 3;
    const maxVolume = Math.max(...monthly.map((m) => m.volume));
    const trendScore = maxVolume > 0 ? Math.max(0, Math.min(1, recentAvg / maxVolume)) : 0.5;

    // 모멘텀 — 0.3~0.9 결정적 (해시 두 번째 슬라이스).
    const momentumHash = deterministicHash01(`${trimmed}-momentum`);
    const momentum = 0.3 + momentumHash * 0.6;

    const result: TrendResult = {
      keyword: trimmed,
      trendScore,
      momentum,
      monthly,
      seasonality,
      collectedAt: now,
    };

    // 시즌성 강할 때만 nextPeakMonth 채움.
    if (seasonality >= 0.5) {
      result.nextPeakMonth = computeNextPeakMonth(weights, now);
    }

    return result;
  }
}
