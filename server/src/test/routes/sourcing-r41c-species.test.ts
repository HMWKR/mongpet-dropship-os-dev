/**
 * R41-C Phase 1 (송민호 + 박지훈, 2026-05-27) — species 분기 (DOG/CAT/BOTH) 회귀 가드.
 *
 * 검증 영역:
 *  - enrichKeywordWithPetPrefix species 영역 영속 (DOG default + CAT + BOTH)
 *  - PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE SSoT 영역
 *  - DOG/CAT 별 카테고리 코드 분리 영속 (13_04_04 vs 13_04_10 사료)
 *  - 공통 카테고리 영역 (패션/이동장/미용/리빙) 동일 영속
 *  - 자기합리화 0 검증 영역
 */
import { describe, it, expect } from 'vitest';
import { enrichKeywordWithPetPrefix } from '../../routes/sourcing.js';
import {
  PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE,
  PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE,
} from '../../lib/wholesale/domeggook.js';

describe('R41-C Phase 1 enrichKeywordWithPetPrefix species 영역', () => {
  describe('DOG (default) — "강아지" prefix', () => {
    it('species 부재 → DOG default → "강아지 사료"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['FOOD']);
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(true);
    });

    it('species=DOG 명시 → "강아지 사료"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['FOOD'], 'DOG');
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(true);
    });

    it('species=DOG + keyword="겨울 패딩" → "강아지 겨울 패딩"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('겨울 패딩', ['APPAREL'], 'DOG');
      expect(enriched).toBe('강아지 겨울 패딩');
      expect(prefixed).toBe(true);
    });
  });

  describe('CAT — "고양이" prefix', () => {
    it('species=CAT + categoryPath=[FOOD] → "고양이 사료"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['FOOD'], 'CAT');
      expect(enriched).toBe('고양이 사료');
      expect(prefixed).toBe(true);
    });

    it('species=CAT + keyword="간식" + categoryPath=[TREAT] → "고양이 간식"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('간식', ['TREAT'], 'CAT');
      expect(enriched).toBe('고양이 간식');
      expect(prefixed).toBe(true);
    });

    it('species=CAT 영속 펫 키워드 이미 있음 → 그대로 (운영자 명시 우선)', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('강아지 사료', ['FOOD'], 'CAT');
      expect(enriched).toBe('강아지 사료');
      expect(prefixed).toBe(false);
    });
  });

  describe('BOTH — "반려" prefix', () => {
    it('species=BOTH + categoryPath=[FOOD] → "반려 사료"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix(undefined, ['FOOD'], 'BOTH');
      expect(enriched).toBe('반려 사료');
      expect(prefixed).toBe(true);
    });

    it('species=BOTH + keyword="장난감" + categoryPath=[TOY] → "반려 장난감"', () => {
      const { enriched, prefixed } = enrichKeywordWithPetPrefix('장난감', ['TOY'], 'BOTH');
      expect(enriched).toBe('반려 장난감');
      expect(prefixed).toBe(true);
    });
  });
});

describe('R41-C PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE SSoT', () => {
  describe('DOG/CAT 분리 영역 (강아지/고양이 별 카테고리)', () => {
    it('FOOD: DOG=13_04_04 강아지사료 / CAT=13_04_10 고양이사료', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.FOOD).toBe('13_04_04_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.FOOD).toBe('13_04_10_00_00');
    });

    it('TREAT: DOG=13_04_01 강아지간식 / CAT=13_04_07 고양이간식', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.TREAT).toBe('13_04_01_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.TREAT).toBe('13_04_07_00_00');
    });

    it('TOY: DOG=13_04_05 강아지장난감/훈련 / CAT=13_04_11 고양이장난감', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.TOY).toBe('13_04_05_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.TOY).toBe('13_04_11_00_00');
    });

    it('HEALTH: DOG=13_04_02 강아지건강 / CAT=13_04_08 고양이건강', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.HEALTH).toBe('13_04_02_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.HEALTH).toBe('13_04_08_00_00');
    });

    it('HOUSE: DOG=13_04_13 리빙용품 (공통) / CAT=13_04_12 캣타워 (전용)', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.HOUSE).toBe('13_04_13_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.HOUSE).toBe('13_04_12_00_00');
    });
  });

  describe('공통 카테고리 영역 (강아지/고양이 동일)', () => {
    it.each([
      ['APPAREL', '13_04_19_00_00'],
      ['HARNESS', '13_04_18_00_00'],
      ['LEASH', '13_04_18_00_00'],
      ['ACCESSORY', '13_04_19_00_00'],
      ['CARE', '13_04_14_00_00'],
    ] as const)('%s: DOG=CAT=%s', (kind, expected) => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG[kind]).toBe(expected);
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT[kind]).toBe(expected);
    });
  });

  describe('하위 호환 영역 — DOG default = PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE', () => {
    it('PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE = DOG 영역 영속 (R41-B 정합)', () => {
      const dogMap = PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG;
      for (const kind of Object.keys(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE) as Array<
        keyof typeof PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE
      >) {
        expect(dogMap[kind]).toBe(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE[kind]);
      }
    });
  });
});

describe('R41-C 자기합리화 0 검증', () => {
  it('CAT 영역 영역 부재 가정 회피 — 모든 10 카테고리 영속', () => {
    const catKinds = Object.keys(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT);
    expect(catKinds).toHaveLength(10);
  });

  it('BOTH 영역 매핑 부재 의도적 영속 — buildListUrl ca 부재 정책 정합', () => {
    expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE).not.toHaveProperty('BOTH');
  });

  it('도매꾹 카테고리 코드 형식 영속 (XX_XX_XX_XX_XX) — DOG + CAT 영역', () => {
    const allCodes = [
      ...Object.values(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG),
      ...Object.values(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT),
    ];
    for (const code of allCodes) {
      expect(code).toMatch(/^13_04_\d{2}_\d{2}_\d{2}$/);
    }
  });
});
