/**
 * Saturation Mock 어댑터 — 펫 의류 카테고리 결정적 시뮬레이션.
 *
 * **R14-4 NEW-6 (2026-05-24, 김태훈)** — gap-analysis R12-Research NEW-6 P1.
 *
 * 카테고리별 포화도 분포 (사용자 명세 그대로 — 변경 시 사용자 명시 필요):
 *   - 후드/패딩      : 60~80 (포화)         → COMPETITIVE/AVOID
 *   - 한복/시즌 신상 : 10~30 (신상)          → NEW
 *   - 하네스         : 40~50 (보통)          → NICHE
 *   - 기타           : 30~50 분포            → NICHE/COMPETITIVE
 *
 * AVOID 분포 10% (사용자 명세) — 1/10 키워드는 80+ saturation 으로 AVOID 라벨 부여.
 *
 * **결정성**: sha256(keyword + category) 슬라이스 기반 — 동일 입력 → 동일 출력 (테스트 재현성).
 *
 * ⚠️ 모든 결과는 `source: 'mock'`. 실제 시장 데이터로 오인 금지 (금지사항 #5).
 */
import crypto from 'node:crypto';
import {
  classifyStrategy,
  type SaturationAdapter,
  type SaturationInput,
  type SaturationResult,
  type SaturationSource,
} from './types.js';

/** 카테고리 시즌성 분류 — saturation 범위 매핑 우선순위. */
type CategoryProfile = 'PADDING_HOOD' | 'SEASONAL_NEW' | 'HARNESS' | 'OTHER';

/**
 * 키워드 + 카테고리 → 카테고리 프로필 매핑.
 * 한국어 키워드 부분 일치 (대소문자 무관, 공백 무시).
 */
function classifyCategory(keyword: string, category: string): CategoryProfile {
  const normalized = `${keyword} ${category}`.toLowerCase().replace(/\s+/g, '');
  // 후드/패딩 — 포화 (60~80) — 펫 의류 가장 경쟁 심한 카테고리
  if (/후드|패딩|코트|패드|hood|coat|padding/.test(normalized)) {
    return 'PADDING_HOOD';
  }
  // 한복/시즌 신상 — 신상 (10~30)
  if (/한복|시즌|신상|새|뉴|new|hanbok|seasonal/.test(normalized)) {
    return 'SEASONAL_NEW';
  }
  // 하네스 — 보통 (40~50)
  if (/하네스|리쉬|리드줄|harness|leash/.test(normalized)) {
    return 'HARNESS';
  }
  return 'OTHER';
}

/**
 * 결정적 해시 → [0, 1] 부동소수 (테스트 재현성).
 *
 * sha256 첫 8 hex → uint32 → / 0xFFFFFFFF. trends-mock / competition-mock 정합 패턴.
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
 * 카테고리 프로필 → saturationScore 분포 (min, max).
 *
 * 사용자 명세 매핑 (변경 시 사용자 명시):
 *   - PADDING_HOOD : 60~80
 *   - SEASONAL_NEW : 10~30
 *   - HARNESS      : 40~50
 *   - OTHER        : 30~50
 */
function saturationRange(profile: CategoryProfile): { min: number; max: number } {
  switch (profile) {
    case 'PADDING_HOOD':
      return { min: 60, max: 80 };
    case 'SEASONAL_NEW':
      return { min: 10, max: 30 };
    case 'HARNESS':
      return { min: 40, max: 50 };
    case 'OTHER':
      return { min: 30, max: 50 };
  }
}

/**
 * AVOID 분포 시뮬레이션 — 10% 확률로 80+ saturation 강제.
 *
 * 사용자 명세: "AVOID 분포 10%".
 * 키워드 해시 기반 결정적 — 같은 키워드 → 같은 AVOID 여부.
 */
function isAvoidCandidate(keyword: string, category: string): boolean {
  const h = deterministicHash01(`${keyword}|${category}|avoid-roll`);
  return h < 0.1; // 10% 확률
}

/**
 * HHI 시뮬레이션 — saturationScore 와 양의 상관.
 *
 * 운영 시맨틱:
 *   - saturationScore 낮음 (신상) → HHI 낮음 (소수 셀러 분산).
 *   - saturationScore 높음 (포화) → HHI 높음 (대기업 독과점).
 *
 * 산식: hhi ≈ saturationScore × 80 + jitter (200~800)
 *   → saturationScore=10 → hhi ≈ 800~1600 (비집중 ~ 보통).
 *   → saturationScore=80 → hhi ≈ 6400~7200 (고집중).
 */
function simulateHhi(saturationScore: number, seed: string): number {
  const jitter = deterministicHash01(`${seed}|hhi`) * 600 + 200; // 200~800
  return Math.round(saturationScore * 80 + jitter);
}

/**
 * 가격대 표준편차 시뮬레이션 — 카테고리별 기준 가격 ± 분포.
 *
 * 운영 시맨틱:
 *   - 펫 의류 표준 분포 ≈ 3,000~8,000원 stddev.
 *   - saturationScore 낮을수록 가격 차별화 여지 = stddev 큼.
 *   - saturationScore 높을수록 표준화 상품 = stddev 작음.
 */
function simulatePriceStdDev(saturationScore: number, seed: string): number {
  const base = 8000 - (saturationScore / 100) * 5000; // 8000~3000
  const jitter = deterministicHash01(`${seed}|stddev`) * 1000;
  return Math.round(base + jitter);
}

/**
 * 신규 진입 셀러 수 시뮬레이션 — saturationScore 와 음의 상관.
 *
 * 운영 시맨틱:
 *   - 신상 (saturationScore < 30) → 최근 6개월 신규 진입 많음 (20~40 셀러).
 *   - 포화 (saturationScore > 75) → 신규 진입 거의 없음 (0~5 셀러).
 */
function simulateNewEntrantsLast6m(saturationScore: number, seed: string): number {
  const inverseRatio = (100 - saturationScore) / 100; // 신상이면 1, 포화면 0
  const base = inverseRatio * 35 + 2; // 2~37
  const jitter = deterministicHash01(`${seed}|newentrants`) * 5;
  return Math.round(base + jitter);
}

/**
 * Mock Saturation 어댑터 구현.
 *
 * 정합 규약:
 *   - 동일 (keyword, category) 입력 → 동일 출력 (결정적, 테스트 안정성).
 *   - throw 안 함. 빈 키워드면 null 반환.
 *   - collectedAt 만 호출 시점 — 다른 모든 필드는 결정적.
 *   - strategy 는 classifyStrategy 위임 (SSoT 일관성 — types.ts 단일 정의).
 */
export class MockSaturationAdapter implements SaturationAdapter {
  readonly source: SaturationSource = 'mock';

  async calculate(input: SaturationInput): Promise<SaturationResult | null> {
    const trimmedKeyword = input.keyword.trim();
    if (!trimmedKeyword) {
      return null;
    }

    const profile = classifyCategory(trimmedKeyword, input.category);
    const seed = `${trimmedKeyword}|${input.category}`;

    // AVOID 분포 10% — 카테고리 무관 우선순위로 적용.
    const avoidCandidate = isAvoidCandidate(trimmedKeyword, input.category);
    let saturationScore: number;
    if (avoidCandidate) {
      // 80~95 범위 강제 (AVOID 임계 75 이상)
      saturationScore = deterministicInt(`${seed}|avoid-score`, 80, 95);
    } else {
      const range = saturationRange(profile);
      saturationScore = deterministicInt(`${seed}|range-score`, range.min, range.max);
    }

    // 보조 메트릭 산출 — saturationScore 기반 상관 시뮬레이션.
    const competitorCount = deterministicInt(`${seed}|competitors`, 5, 80);
    const newEntrantsLast6m = simulateNewEntrantsLast6m(saturationScore, seed);
    const hhi = simulateHhi(saturationScore, seed);
    const priceStdDev = simulatePriceStdDev(saturationScore, seed);

    return {
      saturationScore,
      competitorCount,
      newEntrantsLast6m,
      hhi,
      priceStdDev,
      strategy: classifyStrategy(saturationScore),
      collectedAt: new Date(),
    };
  }
}
