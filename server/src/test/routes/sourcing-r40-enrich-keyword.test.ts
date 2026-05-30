/**
 * R40-P2-1 (박지훈 + 송민호, 2026-05-27) — enrichKeywordWithPetPrefix 4 분기 회귀 가드.
 *
 * 검증 영역 (R40-NEW-1 Critical 해소 정합):
 *  - 분기 1: keyword + 펫 키워드 이미 있음 → 그대로 (운영자 명시 우선)
 *  - 분기 2: keyword + 펫 키워드 부재 + categoryPath 영속 → "강아지 ${keyword}"
 *  - 분기 3: keyword 부재 + categoryPath 영속 → "강아지 ${categoryLabel}"
 *  - 분기 4: categoryPath 부재 → keyword 그대로 (분기 미적용)
 *  - 펫 키워드 매칭 9건 (강아지/고양이/펫/반려/댕댕이/냥이/dog/cat/pet)
 *  - 카테고리 라벨 매핑 10건 (APPAREL→의류 ~ TOY→장난감)
 *
 * 본 spec 은 BE 단위만 — 라이브 sourcing run 검증은 별 verify-wholesale-live.ts 영역 또는
 * playwright e2e 별 spec 영속 (R40-P2-2 의제).
 */
import { describe, it, expect } from 'vitest';
import { enrichKeywordWithPetPrefix, PET_KEYWORDS } from '../../routes/sourcing.js';

describe('R40-P2-1 enrichKeywordWithPetPrefix — 4 분기', () => {
  describe('분기 1: 펫 키워드 이미 있음 → 그대로 (운영자 명시 우선)', () => {
    it.each([
      '강아지 사료',
      '고양이 간식',
      '펫 케어',
      '반려동물 영양제',
      '댕댕이 장난감',
      '냥이 하우스',
      'dog food',
      'cat treats',
      'pet care',
    ])('keyword=%s + categoryPath=[FOOD] → 그대로', (keyword) => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(keyword, ['FOOD']);
      expect(enriched).toBe(keyword);
      expect(prefixed).toBe(false);
    });

    it('대소문자 무관 매칭 — "DOG FOOD" → 그대로', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('DOG FOOD', ['FOOD']);
      expect(enriched).toBe('DOG FOOD');
      expect(prefixed).toBe(false);
    });
  });

  describe('분기 2: keyword 영속 + 펫 키워드 부재 + categoryPath 영속 → "강아지 ${keyword}"', () => {
    it('keyword="사료" + categoryPath=[FOOD] → "강아지 사료"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('사료', ['FOOD']);
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(true);
    });

    it('keyword="겨울 패딩" + categoryPath=[APPAREL] → "강아지 겨울 패딩"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('겨울 패딩', ['APPAREL']);
      expect(enriched).toBe('강아지 겨울 패딩');
      expect(prefixed).toBe(true);
    });

    it('keyword 공백 영속 → trim 후 prefix', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('  간식  ', ['TREAT']);
      expect(enriched).toBe('강아지 간식');
      expect(prefixed).toBe(true);
    });
  });

  describe('분기 3: keyword 부재 + categoryPath 영속 → "강아지 ${categoryLabel}"', () => {
    it.each([
      [['APPAREL'], '강아지 의류'],
      [['HARNESS'], '강아지 하네스'],
      [['LEASH'], '강아지 리드줄'],
      [['ACCESSORY'], '강아지 악세서리'],
      [['FOOD'], '강아지 사료'],
      [['TREAT'], '강아지 간식'],
      [['CARE'], '강아지 케어'],
      [['HOUSE'], '강아지 하우스'],
      [['HEALTH'], '강아지 영양제'],
      [['TOY'], '강아지 장난감'],
    ])('categoryPath=%o → enriched=%s', (categoryPath, expected) => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, categoryPath);
      expect(enriched).toBe(expected);
      expect(prefixed).toBe(true);
    });

    it('keyword 빈 문자열 + categoryPath 영속 → "강아지 ${categoryLabel}"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('', ['FOOD']);
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(true);
    });
  });

  describe('분기 4: categoryPath 부재 → keyword 그대로 (분기 미적용)', () => {
    it('keyword="사료" + categoryPath=undefined → "사료" 그대로 (분기 미적용)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('사료', undefined);
      expect(enriched).toBe('사료');
      expect(prefixed).toBe(false);
    });

    it('keyword="사료" + categoryPath=[] → "사료" 그대로 (빈 array)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('사료', []);
      expect(enriched).toBe('사료');
      expect(prefixed).toBe(false);
    });

    it('keyword=undefined + categoryPath=undefined → undefined 그대로 (Z-28 영역)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, undefined);
      expect(enriched).toBeUndefined();
      expect(prefixed).toBe(false);
    });
  });

  describe('PET_KEYWORDS 영속 영역', () => {
    it('PET_KEYWORDS 9건 영속 (강아지/고양이/펫/반려/댕댕이/냥이/dog/cat/pet)', () => {
      expect(PET_KEYWORDS).toHaveLength(9);
      expect(PET_KEYWORDS).toContain('강아지');
      expect(PET_KEYWORDS).toContain('고양이');
      expect(PET_KEYWORDS).toContain('펫');
      expect(PET_KEYWORDS).toContain('반려');
      expect(PET_KEYWORDS).toContain('dog');
      expect(PET_KEYWORDS).toContain('cat');
      expect(PET_KEYWORDS).toContain('pet');
    });
  });

  describe('자기합리화 0 검증 영역', () => {
    it('"펫" 부분 매칭 — "스마트펫토이" → 그대로 (펫 키워드 contains)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('스마트펫토이', ['TOY']);
      expect(enriched).toBe('스마트펫토이');
      expect(prefixed).toBe(false);
    });

    it('"펫"이 단어 끝에 영속 — "프리미엄펫" → 그대로 (펫 키워드 substring)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('프리미엄펫', ['FOOD']);
      expect(enriched).toBe('프리미엄펫');
      expect(prefixed).toBe(false);
    });

    it('카테고리 매칭 우선순위 — categoryPath=[FOOD, APPAREL] → FOOD 우선 ("강아지 사료")', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['FOOD', 'APPAREL']);
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(true);
    });

    it('알 수 없는 카테고리 → deriveKind fallback ACCESSORY → "강아지 악세서리" (P1 LIVE-2 기본값 정합)', () => {
      // P1 LIVE-2 fix (2026-05-29): deriveKind 미매칭 기본값 = APPAREL → ACCESSORY 정정
      //   (의류/하네스 토큰 미매칭 상품을 의류로 오분류하던 결함 — 액세서리 기본이 안전).
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['UNKNOWN_CAT']);
      expect(enriched).toBe('강아지 악세서리');
      expect(prefixed).toBe(true);
    });
  });
});
