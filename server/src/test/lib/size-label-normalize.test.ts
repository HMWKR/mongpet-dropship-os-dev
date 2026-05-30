/**
 * size-label-normalize 단위테스트 — P1 LIVE-2 (송민호, 2026-05-29).
 *
 * 검증 매트릭스 (설계 입력 confidencePolicy/edgeCases 정합):
 *   - 캐노니컬 한글 (소형/중형/대형/소/중/대) → S/M/L/XL/2XL (CANONICAL 0.6)
 *   - 캐노니컬 영문 (S~2XL, XS/XXL 흡수) → CANONICAL 0.6
 *   - 호수 (1호~5호) → S~2XL (HOSU 0.4)
 *   - 측정값 (가슴38/목20/등30/복합/40cm) → MEASURE (0.9 / bare 0.7)
 *   - FREE/단일/onesize → M (CANONICAL 0.6)
 *   - 빈문자/공백/숫자만 → NONE (0)
 *   - 대소문자/전각/괄호복합 정규화
 *   - 범위 가드 위반 → 무효화
 */
import { describe, it, expect } from 'vitest';
import { normalizeSizeLabel } from '../../lib/size-label-normalize.js';

describe('normalizeSizeLabel — 캐노니컬 한글', () => {
  it('소형 → S (CANONICAL 0.6)', () => {
    const r = normalizeSizeLabel('소형');
    expect(r).toMatchObject({ canonical: 'S', source: 'CANONICAL', confidence: 0.6 });
  });
  it('소 → S', () => {
    expect(normalizeSizeLabel('소')).toMatchObject({ canonical: 'S', source: 'CANONICAL' });
  });
  it('중형 → M', () => {
    expect(normalizeSizeLabel('중형')).toMatchObject({ canonical: 'M', source: 'CANONICAL', confidence: 0.6 });
  });
  it('중 → M', () => {
    expect(normalizeSizeLabel('중')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('대형 → L', () => {
    expect(normalizeSizeLabel('대형')).toMatchObject({ canonical: 'L', source: 'CANONICAL', confidence: 0.6 });
  });
  it('대 → L', () => {
    expect(normalizeSizeLabel('대')).toMatchObject({ canonical: 'L', source: 'CANONICAL' });
  });
  it('특대 → XL', () => {
    expect(normalizeSizeLabel('특대')).toMatchObject({ canonical: 'XL', source: 'CANONICAL' });
  });
  it('초대형 → 2XL', () => {
    expect(normalizeSizeLabel('초대형')).toMatchObject({ canonical: '2XL', source: 'CANONICAL' });
  });
});

describe('normalizeSizeLabel — 캐노니컬 영문 (XS~2XL 흡수)', () => {
  it('S → S', () => {
    expect(normalizeSizeLabel('S')).toMatchObject({ canonical: 'S', source: 'CANONICAL' });
  });
  it('M → M', () => {
    expect(normalizeSizeLabel('M')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('L → L', () => {
    expect(normalizeSizeLabel('L')).toMatchObject({ canonical: 'L', source: 'CANONICAL' });
  });
  it('XL → XL', () => {
    expect(normalizeSizeLabel('XL')).toMatchObject({ canonical: 'XL', source: 'CANONICAL' });
  });
  it('XS → S (최소 버킷 흡수)', () => {
    expect(normalizeSizeLabel('XS')).toMatchObject({ canonical: 'S', source: 'CANONICAL' });
  });
  it('XXL → 2XL (정확매칭, XL 로 오흡수 X)', () => {
    expect(normalizeSizeLabel('XXL')).toMatchObject({ canonical: '2XL', source: 'CANONICAL' });
  });
  it('2XL → 2XL', () => {
    expect(normalizeSizeLabel('2XL')).toMatchObject({ canonical: '2XL', source: 'CANONICAL' });
  });
  it('large → L', () => {
    expect(normalizeSizeLabel('large')).toMatchObject({ canonical: 'L', source: 'CANONICAL' });
  });
  it('medium → M', () => {
    expect(normalizeSizeLabel('medium')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('extra large → XL', () => {
    expect(normalizeSizeLabel('extra large')).toMatchObject({ canonical: 'XL', source: 'CANONICAL' });
  });
});

describe('normalizeSizeLabel — 호수 (1호~5호, conf 0.4)', () => {
  it('1호 → S (HOSU 0.4)', () => {
    expect(normalizeSizeLabel('1호')).toMatchObject({ canonical: 'S', source: 'HOSU', confidence: 0.4 });
  });
  it('2호 → M', () => {
    expect(normalizeSizeLabel('2호')).toMatchObject({ canonical: 'M', source: 'HOSU', confidence: 0.4 });
  });
  it('3호 → L', () => {
    expect(normalizeSizeLabel('3호')).toMatchObject({ canonical: 'L', source: 'HOSU', confidence: 0.4 });
  });
  it('4호 → XL', () => {
    expect(normalizeSizeLabel('4호')).toMatchObject({ canonical: 'XL', source: 'HOSU', confidence: 0.4 });
  });
  it('5호 → 2XL', () => {
    expect(normalizeSizeLabel('5호')).toMatchObject({ canonical: '2XL', source: 'HOSU', confidence: 0.4 });
  });
  it('70호 → NONE (매핑표 밖 호수, cm 직변환 금지)', () => {
    expect(normalizeSizeLabel('70호')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('3 호 (공백) → L (HOSU, 호수 우선)', () => {
    // '3 호' 는 호수 정규식이 공백 허용. 단 노이즈 제거 후 '3 호' → HOSU_REGEX 매칭.
    expect(normalizeSizeLabel('3 호')).toMatchObject({ canonical: 'L', source: 'HOSU' });
  });
});

describe('normalizeSizeLabel — 측정값 추출 (MEASURE)', () => {
  it('가슴38 → measures.chest 38 (0.9)', () => {
    const r = normalizeSizeLabel('가슴38');
    expect(r).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE', confidence: 0.9 });
  });
  it('가슴 38 (공백) → chest 38', () => {
    expect(normalizeSizeLabel('가슴 38')).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE' });
  });
  it('chest 40 → chest 40', () => {
    expect(normalizeSizeLabel('chest 40')).toMatchObject({ measures: { chest: 40 }, source: 'MEASURE' });
  });
  it('흉위:42cm → chest 42', () => {
    expect(normalizeSizeLabel('흉위:42cm')).toMatchObject({ measures: { chest: 42 }, source: 'MEASURE' });
  });
  it('목 20 → neck 20', () => {
    expect(normalizeSizeLabel('목 20')).toMatchObject({ measures: { neck: 20 }, source: 'MEASURE' });
  });
  it('목둘레28 → neck 28', () => {
    expect(normalizeSizeLabel('목둘레28')).toMatchObject({ measures: { neck: 28 }, source: 'MEASURE' });
  });
  it('등30 → back 30', () => {
    expect(normalizeSizeLabel('등30')).toMatchObject({ measures: { back: 30 }, source: 'MEASURE' });
  });
  it('등길이 35 → back 35', () => {
    expect(normalizeSizeLabel('등길이 35')).toMatchObject({ measures: { back: 35 }, source: 'MEASURE' });
  });
  it('40cm (bare) → chest 40, conf 0.7 강등', () => {
    expect(normalizeSizeLabel('40cm')).toMatchObject({ measures: { chest: 40 }, source: 'MEASURE', confidence: 0.7 });
  });
  it('35cm (bare) → chest 35, 0.7', () => {
    expect(normalizeSizeLabel('35cm')).toMatchObject({ measures: { chest: 35 }, source: 'MEASURE', confidence: 0.7 });
  });
  it('혼합 M사이즈 가슴38 → 측정 우선 chest 38 (0.9)', () => {
    expect(normalizeSizeLabel('M사이즈 가슴38')).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE' });
  });
});

describe('normalizeSizeLabel — FREE/단일/onesize → M', () => {
  it('FREE → M (conf 0.5 — 실측 불명확 강등)', () => {
    expect(normalizeSizeLabel('FREE')).toMatchObject({ canonical: 'M', source: 'CANONICAL', confidence: 0.5 });
  });
  it('단일 → M', () => {
    expect(normalizeSizeLabel('단일')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('단일사이즈 → M (노이즈 size 제거 후 단일)', () => {
    expect(normalizeSizeLabel('단일사이즈')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('onesize → M', () => {
    expect(normalizeSizeLabel('onesize')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('free size → M', () => {
    expect(normalizeSizeLabel('free size')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
});

describe('normalizeSizeLabel — 실패 케이스 (NONE)', () => {
  it('빈문자 → NONE', () => {
    expect(normalizeSizeLabel('')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('공백만 → NONE', () => {
    expect(normalizeSizeLabel('   ')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('탭/개행 → NONE', () => {
    expect(normalizeSizeLabel('\t\n')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('숫자만 40 (단위無) → NONE (단위 모호)', () => {
    expect(normalizeSizeLabel('40')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('숫자만 2.5 → NONE', () => {
    expect(normalizeSizeLabel('2.5')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('완전 비표준 데일리룩 → NONE', () => {
    expect(normalizeSizeLabel('데일리룩')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('null 안전 → NONE', () => {
    expect(normalizeSizeLabel(null as unknown as string)).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('undefined 안전 → NONE', () => {
    expect(normalizeSizeLabel(undefined as unknown as string)).toMatchObject({ source: 'NONE', confidence: 0 });
  });
});

describe('normalizeSizeLabel — 대소문자/공백/괄호/전각 정규화', () => {
  it('소문자 s → S', () => {
    expect(normalizeSizeLabel('s')).toMatchObject({ canonical: 'S', source: 'CANONICAL' });
  });
  it('양끝 공백 " M " → M (trim)', () => {
    expect(normalizeSizeLabel(' M ')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('내부 연속 공백 "가슴  38" → chest 38 (공백 축약)', () => {
    expect(normalizeSizeLabel('가슴  38')).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE' });
  });
  it('괄호복합 "M(중형)" → M (측정 없음 → 캐노니컬)', () => {
    expect(normalizeSizeLabel('M(중형)')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('"중형 M" → M (토큰 분해 매칭)', () => {
    expect(normalizeSizeLabel('중형 M')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('전각 "Ｍ" → M (NFKC)', () => {
    expect(normalizeSizeLabel('Ｍ')).toMatchObject({ canonical: 'M', source: 'CANONICAL' });
  });
  it('전각 "４０ｃｍ" → chest 40 (NFKC bare cm)', () => {
    expect(normalizeSizeLabel('４０ｃｍ')).toMatchObject({ measures: { chest: 40 }, source: 'MEASURE', confidence: 0.7 });
  });
  it('노이즈 "사이즈: 대형" → L (노이즈 제거)', () => {
    expect(normalizeSizeLabel('사이즈: 대형')).toMatchObject({ canonical: 'L', source: 'CANONICAL' });
  });
});

describe('normalizeSizeLabel — 범위 가드 위반', () => {
  it('가슴 120 → 범위 밖, NONE (다른 축 없음)', () => {
    expect(normalizeSizeLabel('가슴 120')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('chest 8 (8cm) → 범위 밖, NONE', () => {
    expect(normalizeSizeLabel('chest 8')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
  it('목 99 → 범위 밖, NONE', () => {
    expect(normalizeSizeLabel('목 99')).toMatchObject({ source: 'NONE', confidence: 0 });
  });
});

// ── 적대적 리뷰 회귀 (2026-05-29 parsing/realism FAIL/CONCERNS fix) ───────────────────
describe('normalizeSizeLabel — 적대적 리뷰 회귀', () => {
  // [parsing High #1] '가슴둘레' = 한국 펫의류 가슴 축 최빈 표기. 이전엔 chest 미추출.
  it("'가슴둘레 38cm' → chest 38 (MEASURE)", () => {
    expect(normalizeSizeLabel('가슴둘레 38cm')).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE' });
  });
  it("'가슴둘레38' → chest 38", () => {
    expect(normalizeSizeLabel('가슴둘레38')).toMatchObject({ measures: { chest: 38 }, source: 'MEASURE' });
  });
  it("'등둘레 30' → back 30", () => {
    expect(normalizeSizeLabel('등둘레 30')).toMatchObject({ measures: { back: 30 }, source: 'MEASURE' });
  });
  // [parsing High #2] 발목/손목 → neck 오탐 차단 (부정 룩비하인드).
  it("'발목 20' → neck 미추출 (오탐 차단)", () => {
    expect(normalizeSizeLabel('발목 20').measures?.neck).toBeUndefined();
  });
  it("'손목 18' → neck 미추출", () => {
    expect(normalizeSizeLabel('손목 18').measures?.neck).toBeUndefined();
  });
  // [parsing High #3] 3자리 prefix-truncation 차단 (부정 룩어헤드).
  it("'목 100' → neck 미추출 (truncation 차단)", () => {
    expect(normalizeSizeLabel('목 100').measures?.neck).toBeUndefined();
  });
  it("'등 1300' → back 미추출", () => {
    expect(normalizeSizeLabel('등 1300').measures?.back).toBeUndefined();
  });
  // [parsing Medium #4] 길이 상한 가드 (ReDoS 1차 방어).
  it('64자 초과 라벨 → NONE', () => {
    expect(normalizeSizeLabel('가슴' + ' '.repeat(70) + 'x')).toMatchObject({ source: 'NONE' });
  });
  // [realism Medium] 초대형 동의어 + 호수 6/7 보강.
  it("'3XL' → 2XL", () => {
    expect(normalizeSizeLabel('3XL')).toMatchObject({ canonical: '2XL', source: 'CANONICAL' });
  });
  it("'6호' → 2XL (HOSU clamp)", () => {
    expect(normalizeSizeLabel('6호')).toMatchObject({ canonical: '2XL', source: 'HOSU', confidence: 0.4 });
  });
  it("'빅' → XL (최대치 의미)", () => {
    expect(normalizeSizeLabel('빅')).toMatchObject({ canonical: 'XL', source: 'CANONICAL' });
  });
  // [realism Low] FREE → M 이되 conf 0.5 강등.
  it("'FREE' → M, confidence 0.5", () => {
    expect(normalizeSizeLabel('FREE')).toMatchObject({ canonical: 'M', confidence: 0.5 });
  });
  // [realism] 대형견 가슴 95~110 허용 (guard 상한 확장).
  it("'가슴 105cm' → chest 105 (대형견)", () => {
    expect(normalizeSizeLabel('가슴 105cm')).toMatchObject({ measures: { chest: 105 }, source: 'MEASURE' });
  });
});
