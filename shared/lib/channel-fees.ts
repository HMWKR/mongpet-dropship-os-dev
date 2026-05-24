/**
 * 채널 수수료 룩업 + 마진 시뮬레이션 — FE/BE 공유 SSoT.
 *
 * **R12 (2026-05-24, 송민호)** — 기존 `src/lib/channel-fees.ts` (FE 전용) 에서 `shared/lib/` 로 승격:
 *   - FE: `src/lib/channel-fees.ts` 가 본 파일을 re-export (외부 import 경로 무회귀).
 *   - BE: `server/src/lib/opportunity-score.ts` 가 본 파일 의 `getChannelFeeRate` + `simulateMargin` 호출하여
 *         *진짜 마진* (채널 수수료 차감 후 실수령 기준 마진율) 으로 Score 계산.
 *   - 두 사용처에서 같은 함수/같은 상수를 쓰므로 drift 0 — 채널 수수료 정책 변경 시 본 파일만 수정.
 *
 * 운영자 의사결정 표면:
 *   - FE 후보 상세의 마진 시뮬레이션 패널(P1-3) — 사용자가 채널/부가세 토글하면서 권장 판매가 즉시 확인.
 *   - BE Opportunity Score 계산 — 동일 마진율 (예: 40%) 이라도 자사몰 vs 쿠팡 의류 에서 실수령 차이로
 *     점수가 달라짐 (자기합리화 회피: "마진율만 보면 OK" 차단, 채널 수수료 차감 *진짜* 마진).
 *
 * 채널별 의류(apparel) 수수료 — 2026-05-24 기준 공개 가이드 수치 [추정]:
 *   - COUPANG    (쿠팡)          : 7.8% (의류 카테고리)
 *   - NAVER      (스마트스토어)   : 5.85% (의류 카테고리)
 *   - ELEVENST   (11번가)         : 7%   (평균)
 *   - GMARKET    (G마켓)          : 7%   (평균)
 *   - OWN        (자사몰)         : 0%
 *
 * 수수료 룩업 구조:
 *   - default : 카테고리 미지정 시 적용. 모든 채널 필수.
 *   - apparel : 의류 카테고리 명시 시 적용. 일부 채널만(쿠팡/네이버) 차등 수수료 제공.
 *   - electronics / food 등 : 향후 확장. 현재 비어있어도 default fallback 동작.
 *
 * MVP — 의류 위주이므로 의류만 차등 명시. 다른 카테고리는 default 로 fallback.
 *
 * 단위테스트:
 *   - FE: `src/lib/__tests__/channel-fees.test.ts` — 룩업/수식/안전성 핵심 회귀 (R11-3).
 *   - BE: `server/src/test/lib/opportunity-score-channel-fee.test.ts` — Score 통합 회귀 (R12).
 */

/** 채널 코드 — `<select>` value 와 1:1. */
export type ChannelCode = 'COUPANG' | 'NAVER' | 'ELEVENST' | 'GMARKET' | 'OWN';

/** 채널 코드 union 의 모든 값 — sortable iteration / type-guard 헬퍼용. */
export const ALL_CHANNEL_CODES: readonly ChannelCode[] = [
  'COUPANG',
  'NAVER',
  'ELEVENST',
  'GMARKET',
  'OWN',
] as const;

/** 카테고리 키 — 향후 확장 위한 union. 현재는 의류만 차등. */
export type ChannelCategoryKey = 'default' | 'apparel' | 'electronics' | 'food';

/**
 * 채널별 수수료 테이블 (소수 — 7.8% → 0.078).
 *
 * 운영 변경 시 본 상수만 수정 + 단위테스트 회귀 가드.
 */
export const CHANNEL_FEES: Record<ChannelCode, Partial<Record<ChannelCategoryKey, number>> & { default: number }> = {
  COUPANG: { default: 0.078, apparel: 0.078 },
  NAVER: { default: 0.0585, apparel: 0.0585 },
  ELEVENST: { default: 0.07 },
  GMARKET: { default: 0.07},
  OWN: { default: 0 },
} as const;

/** 채널 표시 라벨 (UI 셀렉터·테이블 컬럼). */
export const CHANNEL_LABELS: Record<ChannelCode, string> = {
  COUPANG: '쿠팡',
  NAVER: '네이버 스마트스토어',
  ELEVENST: '11번가',
  GMARKET: 'G마켓',
  OWN: '자사몰',
};

/**
 * 한국 사업자 부가세율 — 시뮬레이션 토글용.
 *
 * BE Opportunity Score 통합 시 — 부가세 포함 가정은 사용자가 명시 선택할 때만(default false).
 * 일반적으로 사업자가 부가세를 분리 납부하므로 *실수령* 기준 마진 산출 시 부가세 미포함이 정합.
 */
export const VAT_RATE = 0.1;

/** 의류 (apparel) 카테고리 식별자 — categoryPath 가 'APPAREL' 포함 여부로 BE 가 판정. */
export const APPAREL_CATEGORY_TOKEN = 'APPAREL';

/**
 * 채널 + 카테고리 → 수수료율 룩업.
 *
 * 카테고리 미명시 / 채널이 해당 카테고리 차등 미제공 → default fallback.
 * 알 수 없는 채널 코드는 0 (안전한 디폴트, 호출자가 ChannelCode 만 허용하면 발생 안 함).
 */
export function getChannelFeeRate(channel: ChannelCode, category: ChannelCategoryKey = 'default'): number {
  const table = CHANNEL_FEES[channel];
  if (!table) return 0;
  const value = table[category];
  if (typeof value === 'number') return value;
  return table.default;
}

/**
 * categoryPath 배열 → ChannelCategoryKey 추론 (BE 통합용).
 *
 * 18 lock #1 (펫 의류 중심) 정합 — categoryPath 가 'APPAREL' 토큰을 포함하면 'apparel',
 * 그 외 모두 'default'. 향후 카테고리 차원 추가 시 본 함수 + CHANNEL_FEES 양쪽 동시 확장.
 *
 * **자기합리화 회피**: "categoryPath 무관하게 default 만 사용" 차단 — 운영자가 의류 후보의
 * 실수령을 정확히 보려면 의류 차등 수수료가 반영되어야 한다.
 */
export function inferChannelCategoryKey(categoryPath: readonly string[] | undefined): ChannelCategoryKey {
  if (!categoryPath || categoryPath.length === 0) return 'default';
  // 대소문자 안전 — categoryPath 토큰이 'apparel' / 'APPAREL' 둘 다 허용.
  const upper = categoryPath.map((c) => (typeof c === 'string' ? c.toUpperCase() : ''));
  if (upper.includes(APPAREL_CATEGORY_TOKEN)) return 'apparel';
  return 'default';
}

/** 시뮬레이션 입력. */
export interface MarginSimulationInput {
  /** 공급가 (원, 도매가). 0 이상. */
  supplyPrice: number;
  /** 배송비 (원). 0 이상. */
  shippingFee: number;
  /** 목표 마진율 (0.3 = 30%). 0 ≤ x < 1. */
  marginRate: number;
  /** 채널 수수료율 (0.078 = 7.8%). 0 ≤ x < 1. */
  channelFeeRate: number;
  /** 부가세 포함 여부 (사업자 부가세 처리). default false. */
  includeVat?: boolean;
}

/** 시뮬레이션 결과. */
export interface MarginSimulationResult {
  /** 원가(공급가 + 배송비). */
  costBase: number;
  /** 부가세 없이 마진 적용한 권장 판매가 (1차). */
  preChannelPrice: number;
  /** 채널 수수료까지 보정한 최종 권장 판매가 (운영자에 표시). */
  recommendedSalePrice: number;
  /** 채널 수수료 차감 후 실수령액. */
  netProceeds: number;
  /** 실수령액 - 원가 (실질 마진 금액). */
  netMargin: number;
  /** 실수령 기준 실질 마진율(소수). */
  effectiveMarginRate: number;
  /** 부가세 적용 여부 (입력 그대로). */
  vatApplied: boolean;
}

/**
 * 권장 판매가 + 실수령 계산.
 *
 * 수식 (부가세 미포함):
 *   원가 = 공급가 + 배송비
 *   1차 가격 = 원가 × (1 + 마진율)
 *   채널 보정 = 1차 가격 / (1 - 채널수수료율)   ← 운영자 노출 권장 판매가
 *   실수령 = 채널 보정 × (1 - 채널수수료율) = 1차 가격
 *   실질마진 = 실수령 - 원가 = 원가 × 마진율
 *
 * 부가세 포함 시 — 권장 판매가에 부가세 10% 추가, 실수령은 채널수수료 차감 후 부가세 제외 환원
 * (사업자가 부가세를 분리해 별도 납부하므로 실수령은 부가세 미포함액).
 *
 * 음수/NaN 입력은 0 또는 안전한 fallback 으로 정규화 (UI 의 잘못된 값 차단).
 */
export function simulateMargin(input: MarginSimulationInput): MarginSimulationResult {
  const supplyPrice = safePositive(input.supplyPrice);
  const shippingFee = safePositive(input.shippingFee);
  const marginRate = safeRate(input.marginRate);
  const channelFeeRate = safeRate(input.channelFeeRate);
  const includeVat = Boolean(input.includeVat);

  const costBase = supplyPrice + shippingFee;
  const preChannelPrice = costBase * (1 + marginRate);

  // 채널 수수료 보정 — 100% 인 경우(invalid) 는 1 - 0.99 로 보호 (실무상 발생 X)
  const denom = Math.max(1 - channelFeeRate, 0.01);
  let recommendedSalePrice = preChannelPrice / denom;
  if (includeVat) recommendedSalePrice = recommendedSalePrice * (1 + VAT_RATE);

  // 실수령액 = 운영자 노출 권장가에서 채널 수수료 차감 (부가세 처리 시 부가세 분리)
  const grossAfterFee = recommendedSalePrice * (1 - channelFeeRate);
  const netProceeds = includeVat ? grossAfterFee / (1 + VAT_RATE) : grossAfterFee;

  const netMargin = netProceeds - costBase;
  const effectiveMarginRate = costBase > 0 ? netMargin / costBase : 0;

  return {
    costBase: round(costBase),
    preChannelPrice: round(preChannelPrice),
    recommendedSalePrice: round(recommendedSalePrice),
    netProceeds: round(netProceeds),
    netMargin: round(netMargin),
    effectiveMarginRate,
    vatApplied: includeVat,
  };
}

/** 0 이상으로 정규화. NaN/Infinity/음수 → 0. */
function safePositive(v: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return v;
}

/** 0 이상 0.99 이하로 정규화 (1 이상은 채널 수수료 100% — 비현실). */
function safeRate(v: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  if (v >= 1) return 0.99;
  return v;
}

/** 원 단위 반올림. */
function round(v: number): number {
  return Math.round(v);
}
