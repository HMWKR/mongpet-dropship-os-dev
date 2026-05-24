/**
 * buildChannelVariants 채널별 카피 생성기 — 단위 테스트 (R23-A2 NEW-5, 한서윤).
 *
 * 검증 축 (사용자 명세 8 케이스 — 사양 §4 그대로):
 *   ① 3 채널 모두 활성 → 3 키 채움
 *   ② coupang 만 → coupang 키만 + 다른 키 undefined
 *   ③ smartstore + gmarket → 2 키만
 *   ④ 빈 channels[] → 빈 객체 반환
 *   ⑤ 채널별 카피 패턴 검증 (쿠팡 SEO / 스마트스토어 검색어 / G마켓 헤드라인)
 *   ⑥ utm 형식 검증 (`utm_source={채널}&utm_medium=organic&utm_campaign={cat0}-{cat1}`)
 *   ⑦ 결정성 — 동일 입력 2회 호출 → 동일 출력 (deep equal)
 *   ⑧ feeRate SSoT 정합 — CHANNEL_FEE_RATES 와 동일 값
 *
 * **자기합리화 회피**: "mock 이라 패턴 검증 생략" 차단 — 채널별 카피 패턴 (쿠팡: 키워드 prefix /
 * 스마트스토어: 타겟층 노출 / G마켓: 임팩트 헤드라인) 은 R23-NEW-5 사용자 합의 사항 → 회귀 가드 필수.
 */

import { describe, it, expect } from 'vitest';
import {
  MockBuildChannelVariantsAdapter,
  type ChannelVariantBuildInput,
} from '../../lib/creative/build-channel-variants.js';
import { CHANNEL_FEE_RATES } from '@shared/types/connector-contract.js';

// ── 공용 입력 — 의류 도메인 + 풍부한 메타 (모든 슬롯 채움) ──────────────────
const BASE_INPUT: ChannelVariantBuildInput = {
  title: '겨울 패딩 베스트',
  categoryPath: ['DOG', 'APPAREL', 'WINTER'],
  description: '따뜻한 겨울 산책 필수템\n부드러운 소재로 편안한 착용감',
  recommendedSalePrice: 25000,
  mainImageUrl: 'https://cdn.mongpet.io/main.jpg',
  detailImageUrls: [
    'https://cdn.mongpet.io/detail-1.jpg',
    'https://cdn.mongpet.io/detail-2.jpg',
  ],
  targetAudience: '20-30대 여성, 1인 가구',
  channels: ['coupang', 'smartstore', 'gmarket'],
};

describe('MockBuildChannelVariantsAdapter (R23-A2)', () => {
  // ── ① 3 채널 모두 활성 → 3 키 채움 ─────────────────────────────
  it('① 3 채널 모두 활성 시 coupang/smartstore/gmarket 3 키 채움', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build(BASE_INPUT);

    expect(Object.keys(result).sort()).toEqual(['coupang', 'gmarket', 'smartstore']);
    expect(result.coupang).toBeDefined();
    expect(result.smartstore).toBeDefined();
    expect(result.gmarket).toBeDefined();

    // 각 채널 5축 슬롯 모두 채워졌는지 확인.
    for (const channel of ['coupang', 'smartstore', 'gmarket'] as const) {
      const v = result[channel]!;
      expect(typeof v.copy).toBe('string');
      expect(v.copy.length).toBeGreaterThan(0);
      expect(Array.isArray(v.images)).toBe(true);
      expect(typeof v.utm).toBe('string');
      expect(typeof v.pricing.feeRate).toBe('number');
      expect(typeof v.policy.allowAds).toBe('boolean');
    }
  });

  // ── ② coupang 만 활성 → coupang 키만 ─────────────────────────────
  it('② coupang 만 활성 시 coupang 키만 채움, 나머지 undefined', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build({ ...BASE_INPUT, channels: ['coupang'] });

    expect(result.coupang).toBeDefined();
    expect(result.smartstore).toBeUndefined();
    expect(result.gmarket).toBeUndefined();
    expect(Object.keys(result)).toEqual(['coupang']);
  });

  // ── ③ smartstore + gmarket 2 채널 → 2 키만 ──────────────────────────
  it('③ smartstore + gmarket 2 채널 활성 시 해당 2 키만 채움', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build({
      ...BASE_INPUT,
      channels: ['smartstore', 'gmarket'],
    });

    expect(result.coupang).toBeUndefined();
    expect(result.smartstore).toBeDefined();
    expect(result.gmarket).toBeDefined();
    expect(Object.keys(result).sort()).toEqual(['gmarket', 'smartstore']);
  });

  // ── ④ 빈 channels[] → 빈 객체 ─────────────────────────────────
  it('④ channels 빈 배열 → 빈 객체 `{}` 반환 (회귀 안전)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build({ ...BASE_INPUT, channels: [] });

    expect(result).toEqual({});
    expect(Object.keys(result)).toHaveLength(0);
  });

  // ── ⑤ 채널별 카피 패턴 검증 (R23-NEW-5 사용자 합의 SSoT) ──────────────────
  it('⑤ 채널별 카피 패턴 — 쿠팡: SEO 키워드 prefix / 스마트스토어: 타겟층 노출 / G마켓: 임팩트 헤드라인', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build(BASE_INPUT);

    // 쿠팡 — `[카테고리키워드] {제목} [규격/색상] - {추천판매가}원`
    // 사용자 명세: "[카테고리] [브랜드 없음] {제목} [규격/색상] - {가격}원"
    expect(result.coupang!.copy).toBe('[WINTER] 겨울 패딩 베스트 [규격/색상] - 25000원');
    expect(result.coupang!.copy).toContain('[WINTER]'); // SEO 키워드 prefix
    expect(result.coupang!.copy).toContain('25000원'); // 가격 노출

    // 스마트스토어 — `{제목} | {타겟층} 추천 | {핵심혜택} | {추천판매가}원`
    expect(result.smartstore!.copy).toBe(
      '겨울 패딩 베스트 | 20-30대 여성, 1인 가구 추천 | 따뜻한 겨울 산책 필수템 | 25000원',
    );
    expect(result.smartstore!.copy).toContain('20-30대 여성, 1인 가구 추천'); // 타겟층
    expect(result.smartstore!.copy).toContain('따뜻한 겨울 산책 필수템'); // 핵심혜택 (description 첫 줄)

    // G마켓 — `{핵심혜택} {제목} ★{타겟층}★ {추천판매가}원~`
    expect(result.gmarket!.copy).toBe(
      '따뜻한 겨울 산책 필수템 겨울 패딩 베스트 ★20-30대 여성, 1인 가구★ 25000원~',
    );
    expect(result.gmarket!.copy).toContain('★20-30대 여성, 1인 가구★'); // 임팩트 데코
    expect(result.gmarket!.copy).toContain('25000원~'); // 가격 ~ 접미사
  });

  // ── ⑥ utm 형식 검증 ─────────────────────────────────────────
  it('⑥ utm 형식 — `utm_source={채널}&utm_medium=organic&utm_campaign={cat0}-{cat1}`', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build(BASE_INPUT);

    // categoryPath = ['DOG','APPAREL','WINTER'] → utm_campaign=dog-apparel (cat0-cat1 만 사용)
    expect(result.coupang!.utm).toBe(
      'utm_source=coupang&utm_medium=organic&utm_campaign=dog-apparel',
    );
    expect(result.smartstore!.utm).toBe(
      'utm_source=smartstore&utm_medium=organic&utm_campaign=dog-apparel',
    );
    expect(result.gmarket!.utm).toBe(
      'utm_source=gmarket&utm_medium=organic&utm_campaign=dog-apparel',
    );

    // 단일 카테고리 fallback
    const single = await adapter.build({ ...BASE_INPUT, categoryPath: ['DOG'] });
    expect(single.coupang!.utm).toBe(
      'utm_source=coupang&utm_medium=organic&utm_campaign=dog',
    );

    // 빈 카테고리 fallback
    const empty = await adapter.build({ ...BASE_INPUT, categoryPath: [] });
    expect(empty.coupang!.utm).toBe(
      'utm_source=coupang&utm_medium=organic&utm_campaign=unknown',
    );
  });

  // ── ⑦ 결정성 — 동일 입력 2회 → 동일 출력 ───────────────────────────
  it('⑦ 결정성 — 동일 입력 2회 호출 시 deep equal (테스트 재현성)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const a = await adapter.build(BASE_INPUT);
    const b = await adapter.build(BASE_INPUT);

    expect(a).toEqual(b);
    // 핵심 필드 개별 확인 (deep equal 보강)
    expect(a.coupang!.copy).toBe(b.coupang!.copy);
    expect(a.smartstore!.copy).toBe(b.smartstore!.copy);
    expect(a.gmarket!.copy).toBe(b.gmarket!.copy);
    expect(a.coupang!.utm).toBe(b.coupang!.utm);
    expect(a.coupang!.images).toEqual(b.coupang!.images);
  });

  // ── ⑧ feeRate SSoT 정합 ───────────────────────────────────────
  it('⑧ pricing.feeRate — CHANNEL_FEE_RATES SSoT 와 동일 값 (drift 0)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build(BASE_INPUT);

    expect(result.coupang!.pricing.feeRate).toBe(CHANNEL_FEE_RATES.coupang); // 0.078
    expect(result.smartstore!.pricing.feeRate).toBe(CHANNEL_FEE_RATES.smartstore); // 0.0585
    expect(result.gmarket!.pricing.feeRate).toBe(CHANNEL_FEE_RATES.gmarket); // 0.07

    // 절대값 회귀 가드 (CHANNEL_FEE_RATES 변경 시 본 테스트도 갱신 필요)
    expect(result.coupang!.pricing.feeRate).toBe(0.078);
    expect(result.smartstore!.pricing.feeRate).toBe(0.0585);
    expect(result.gmarket!.pricing.feeRate).toBe(0.07);
  });

  // ── 보조 ⑨ — images 우선순위 (detailImageUrls 우선, fallback mainImageUrl) ─
  it('⑨ images 우선순위 — detailImageUrls 우선, 없으면 mainImageUrl fallback, 없으면 빈 배열', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();

    // detailImageUrls 존재 → 그대로 사용
    const withDetail = await adapter.build(BASE_INPUT);
    expect(withDetail.coupang!.images).toEqual([
      'https://cdn.mongpet.io/detail-1.jpg',
      'https://cdn.mongpet.io/detail-2.jpg',
    ]);

    // detailImageUrls 비고 mainImageUrl 만 → [mainImageUrl]
    const onlyMain = await adapter.build({ ...BASE_INPUT, detailImageUrls: [] });
    expect(onlyMain.coupang!.images).toEqual(['https://cdn.mongpet.io/main.jpg']);

    // 둘 다 없음 → []
    const noImages = await adapter.build({
      ...BASE_INPUT,
      detailImageUrls: undefined,
      mainImageUrl: undefined,
    });
    expect(noImages.coupang!.images).toEqual([]);
  });

  // ── 보조 ⑩ — policy.allowAds 항상 true (mock 정책) ─────────────────────
  it('⑩ policy.allowAds — mock 정책상 항상 true (운영자 룰은 별 PR SkuAdEligibility Gate)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build(BASE_INPUT);

    expect(result.coupang!.policy.allowAds).toBe(true);
    expect(result.smartstore!.policy.allowAds).toBe(true);
    expect(result.gmarket!.policy.allowAds).toBe(true);
  });

  // ── 보조 ⑪ — 중복 채널 정규화 (운영자가 중복 전달해도 1회만 채움) ────────────
  it('⑪ 중복 채널 전달 — coupang 2회 전달해도 1 키만 채움 (Set 정규화)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build({
      ...BASE_INPUT,
      channels: ['coupang', 'coupang', 'smartstore'],
    });

    expect(Object.keys(result).sort()).toEqual(['coupang', 'smartstore']);
    expect(result.gmarket).toBeUndefined();
  });

  // ── 보조 ⑫ — description 빈 문자열 fallback ────────────────────────
  it('⑫ description 빈 문자열 시 핵심혜택 fallback (스마트스토어/G마켓 카피 안전)', async () => {
    const adapter = new MockBuildChannelVariantsAdapter();
    const result = await adapter.build({ ...BASE_INPUT, description: '' });

    // 스마트스토어 fallback: '데일리 추천'
    expect(result.smartstore!.copy).toContain('데일리 추천');
    // G마켓 fallback: '특가'
    expect(result.gmarket!.copy).toContain('특가');
  });
});
