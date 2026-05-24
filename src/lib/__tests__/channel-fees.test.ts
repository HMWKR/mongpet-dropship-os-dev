/**
 * channel-fees 단위테스트 (R11-3, 이서현).
 *
 * 회귀 보호:
 *   - 채널 5종 수수료 룩업 정확
 *   - apparel 차등 (쿠팡/네이버) vs default (11번가/G마켓/자사몰)
 *   - 미지정 카테고리 → default fallback
 *   - simulateMargin 수식 — 권장가/실수령/실질마진/실질마진율
 *   - 부가세 토글 시 부가세 별도 처리
 *   - safePositive / safeRate — 음수/NaN/Infinity 안전 정규화
 */
import { describe, it, expect } from 'vitest';
import {
  CHANNEL_FEES,
  CHANNEL_LABELS,
  getChannelFeeRate,
  simulateMargin,
  VAT_RATE,
} from '@/lib/channel-fees';

describe('channel-fees / 룩업 테이블', () => {
  it('채널 5종 모두 default 수수료 정의', () => {
    expect(CHANNEL_FEES.COUPANG.default).toBe(0.078);
    expect(CHANNEL_FEES.NAVER.default).toBe(0.0585);
    expect(CHANNEL_FEES.ELEVENST.default).toBe(0.07);
    expect(CHANNEL_FEES.GMARKET.default).toBe(0.07);
    expect(CHANNEL_FEES.OWN.default).toBe(0);
  });

  it('apparel 차등 — 쿠팡/네이버만 명시', () => {
    expect(CHANNEL_FEES.COUPANG.apparel).toBe(0.078);
    expect(CHANNEL_FEES.NAVER.apparel).toBe(0.0585);
    // 11번가/G마켓/자사몰은 apparel 미명시 → default fallback
    expect(CHANNEL_FEES.ELEVENST.apparel).toBeUndefined();
    expect(CHANNEL_FEES.GMARKET.apparel).toBeUndefined();
    expect(CHANNEL_FEES.OWN.apparel).toBeUndefined();
  });

  it('CHANNEL_LABELS 5종 모두 한국어 라벨', () => {
    expect(CHANNEL_LABELS.COUPANG).toBe('쿠팡');
    expect(CHANNEL_LABELS.NAVER).toBe('네이버 스마트스토어');
    expect(CHANNEL_LABELS.ELEVENST).toBe('11번가');
    expect(CHANNEL_LABELS.GMARKET).toBe('G마켓');
    expect(CHANNEL_LABELS.OWN).toBe('자사몰');
  });
});

describe('getChannelFeeRate', () => {
  it('카테고리 미지정 → default 적용', () => {
    expect(getChannelFeeRate('COUPANG')).toBe(0.078);
    expect(getChannelFeeRate('NAVER')).toBe(0.0585);
    expect(getChannelFeeRate('OWN')).toBe(0);
  });

  it('apparel 명시 — 쿠팡/네이버 차등', () => {
    expect(getChannelFeeRate('COUPANG', 'apparel')).toBe(0.078);
    expect(getChannelFeeRate('NAVER', 'apparel')).toBe(0.0585);
  });

  it('apparel 미정의 채널은 default fallback', () => {
    expect(getChannelFeeRate('ELEVENST', 'apparel')).toBe(0.07);
    expect(getChannelFeeRate('GMARKET', 'apparel')).toBe(0.07);
    expect(getChannelFeeRate('OWN', 'apparel')).toBe(0);
  });

  it('미정의 카테고리(electronics) → default fallback', () => {
    expect(getChannelFeeRate('COUPANG', 'electronics')).toBe(0.078);
    expect(getChannelFeeRate('NAVER', 'electronics')).toBe(0.0585);
  });
});

describe('simulateMargin / 부가세 미포함', () => {
  it('공급가 10000원 + 배송비 0 + 마진 40% + 쿠팡 의류(7.8%) 기준', () => {
    const r = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 0,
      marginRate: 0.4,
      channelFeeRate: 0.078,
      includeVat: false,
    });
    // 원가 10000, 1차가격 14000, 권장가 14000 / 0.922 = 15184.38 → round 15184
    expect(r.costBase).toBe(10000);
    expect(r.preChannelPrice).toBe(14000);
    expect(r.recommendedSalePrice).toBe(15184);
    // 실수령 = 권장가 × (1-0.078) = 15184 × 0.922 ≈ 13999.65 → round 14000
    expect(r.netProceeds).toBeCloseTo(14000, -1); // 반올림 오차 1원 허용
    // 실질 마진 = netProceeds - 원가 ≈ 4000원, 마진율 ≈ 40%
    expect(r.netMargin).toBeCloseTo(4000, -1);
    expect(r.effectiveMarginRate).toBeCloseTo(0.4, 2);
    expect(r.vatApplied).toBe(false);
  });

  it('OWN 채널(수수료 0) — 권장가 = 1차 가격, 실수령 = 권장가', () => {
    const r = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 2500,
      marginRate: 0.3,
      channelFeeRate: 0,
      includeVat: false,
    });
    // 원가 12500, 1차가격 16250, 권장가 16250(수수료 0이라 동일), 실수령 16250
    expect(r.costBase).toBe(12500);
    expect(r.preChannelPrice).toBe(16250);
    expect(r.recommendedSalePrice).toBe(16250);
    expect(r.netProceeds).toBe(16250);
    expect(r.netMargin).toBe(3750);
    expect(r.effectiveMarginRate).toBeCloseTo(0.3, 4);
  });

  it('50% 마진 시나리오 — 실질 마진율도 50% 유지', () => {
    const r = simulateMargin({
      supplyPrice: 5000,
      shippingFee: 0,
      marginRate: 0.5,
      channelFeeRate: 0.0585, // 네이버
      includeVat: false,
    });
    // 원가 5000, 1차 7500, 권장 7500/0.9415 ≈ 7964
    expect(r.preChannelPrice).toBe(7500);
    expect(r.netMargin).toBeCloseTo(2500, -1); // 5000 × 0.5
    expect(r.effectiveMarginRate).toBeCloseTo(0.5, 2);
  });
});

describe('simulateMargin / 부가세 포함', () => {
  it('VAT 10% 적용 시 권장가는 1.10배, 실수령은 부가세 분리하여 동일', () => {
    const base = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 0,
      marginRate: 0.4,
      channelFeeRate: 0.078,
      includeVat: false,
    });
    const withVat = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 0,
      marginRate: 0.4,
      channelFeeRate: 0.078,
      includeVat: true,
    });
    // 권장가는 정확히 base × 1.10 (round 오차 1원 허용)
    expect(withVat.recommendedSalePrice).toBeCloseTo(base.recommendedSalePrice * (1 + VAT_RATE), -1);
    // 실수령은 부가세를 분리 환원하므로 base 실수령과 유사 (round 오차)
    expect(withVat.netProceeds).toBeCloseTo(base.netProceeds, -1);
    expect(withVat.vatApplied).toBe(true);
    expect(base.vatApplied).toBe(false);
  });
});

describe('simulateMargin / 안전성', () => {
  it('음수 공급가 → 0 으로 정규화', () => {
    const r = simulateMargin({
      supplyPrice: -1000,
      shippingFee: 0,
      marginRate: 0.4,
      channelFeeRate: 0.078,
    });
    expect(r.costBase).toBe(0);
    expect(r.recommendedSalePrice).toBe(0);
  });

  it('NaN 입력 → 0 으로 정규화', () => {
    const r = simulateMargin({
      supplyPrice: Number.NaN,
      shippingFee: Number.NaN,
      marginRate: 0.4,
      channelFeeRate: 0.078,
    });
    expect(r.costBase).toBe(0);
    expect(r.effectiveMarginRate).toBe(0);
  });

  it('수수료율 1 이상 → 0.99 로 cap (분모 0 방지)', () => {
    const r = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 0,
      marginRate: 0.4,
      channelFeeRate: 1.5, // 비현실 입력
    });
    // 0.99 cap 적용 → 분모 0.01
    expect(r.recommendedSalePrice).toBeGreaterThan(0);
    expect(Number.isFinite(r.recommendedSalePrice)).toBe(true);
  });

  it('마진율 음수 → 0 정규화', () => {
    const r = simulateMargin({
      supplyPrice: 10000,
      shippingFee: 0,
      marginRate: -0.1,
      channelFeeRate: 0.078,
    });
    // 마진율 0 → 1차가격 = 원가 10000
    expect(r.preChannelPrice).toBe(10000);
    expect(r.netMargin).toBeLessThanOrEqual(0); // 실수령 - 원가 = -손실(수수료만큼)
  });
});
