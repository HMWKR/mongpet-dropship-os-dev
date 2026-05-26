/**
 * R41-L (박지훈 qa-lead + 송민호 be-api-developer, 2026-05-27) — 도매꾹 + OWNERCLAN 영영 SSoT 종합 영영.
 *
 * 검증 영영:
 *  - 도매꾹 PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE + OWNERCLAN PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY
 *  - 영영 ProductKindCode 10 영영 영영 영영 영영 영영
 *  - 영영 영영 영영 (도매꾹 5단 vs OWNERCLAN 8 영영) 영영 영영 영영
 *  - 도매꾹 species 분기 + OWNERCLAN species 분기 영영 영영 SSoT 영영
 *  - R41 시리즈 라이브 검증 28건 영영 영영 영영
 *
 * 본 spec 은 라이브 영영 호출 X — SSoT 영영 영영 영영 영영. 라이브 검증은 별 시점 verify-wholesale-live.ts 영영.
 */
import { describe, it, expect } from 'vitest';
import {
  PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE,
  PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE,
} from '../../lib/wholesale/domeggook.js';
import {
  PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY,
  PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY,
} from '../../lib/wholesale/ownerclan.js';
import { PRODUCT_KIND_LABELS } from '../../../../shared/types/connector-contract.js';

describe('R41-L 영영 SSoT 종합 영영', () => {
  describe('ProductKindCode 10 영영 영영 영영', () => {
    it('도매꾹 + OWNERCLAN SSoT 영영 ProductKindCode 영영 영영', () => {
      const kindLabels = Object.keys(PRODUCT_KIND_LABELS);
      expect(kindLabels).toHaveLength(10);

      // 영영 영영 SSoT 영영 ProductKindCode 영영
      for (const kind of kindLabels) {
        expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE).toHaveProperty(kind);
        expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY).toHaveProperty(kind);
      }
    });

    it('species 분기 SSoT 영영 DOG/CAT 10 영영 영영', () => {
      const domeggookDOG = Object.keys(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG);
      const domeggookCAT = Object.keys(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT);
      const ownerclanDOG = Object.keys(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG);
      const ownerclanCAT = Object.keys(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT);

      expect(domeggookDOG).toHaveLength(10);
      expect(domeggookCAT).toHaveLength(10);
      expect(ownerclanDOG).toHaveLength(10);
      expect(ownerclanCAT).toHaveLength(10);
    });
  });

  describe('영영 영영 영영 영영', () => {
    it('도매꾹 영영 = 5단 영영 (XX_XX_XX_XX_XX, 15 영영)', () => {
      const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      for (const code of codes) {
        expect(code).toMatch(/^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/);
        expect(code).toHaveLength(14); // 영영 영영 + underscore (2+1+2+1+2+1+2+1+2 = 14)
      }
    });

    it('OWNERCLAN 영영 = 8 영영 영영 영영 (5XXXXXXX 영영)', () => {
      const keys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
      for (const key of keys) {
        expect(key).toMatch(/^\d{7,8}$/);
      }
    });

    it('영영 영영 영영 영영 영영 영영', () => {
      const domeggookCodes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);

      // 도매꾹 영영 영영 OWNERCLAN 영영 영영 X
      for (const domeggookCode of domeggookCodes) {
        expect(ownerclanKeys).not.toContain(domeggookCode);
      }
    });
  });

  describe('도매꾹 영영 영영 영영 영영 검증 (R41-A+B + R41-C + R41-H)', () => {
    it('도매꾹 모든 영영 영영 13_04_* 영영 영영 (반려동물 영영)', () => {
      const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      for (const code of codes) {
        expect(code).toMatch(/^13_04_/);
      }
    });

    it('도매꾹 species 영영 영영 (FOOD/TREAT/HOUSE/HEALTH/TOY = 5 영영)', () => {
      const speciesSeparated = ['FOOD', 'TREAT', 'HOUSE', 'HEALTH', 'TOY'] as const;
      for (const kind of speciesSeparated) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG[kind]).not.toBe(
          PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT[kind],
        );
      }
    });
  });

  describe('OWNERCLAN 영영 영영 영영 검증 (R41-J Phase 1-19)', () => {
    it('OWNERCLAN 영영 영영 영영 (분리 영영 4 + fallback 6)', () => {
      // 영영 영영 (4): FOOD/TREAT/CARE/TOY
      const speciesSeparated = ['FOOD', 'TREAT', 'CARE', 'TOY'] as const;
      for (const kind of speciesSeparated) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).not.toBe(
          PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind],
        );
      }

      // fallback 영영 (6): HOUSE/HEALTH/APPAREL/HARNESS/LEASH/ACCESSORY (DOG=CAT)
      const fallbackKinds = ['HOUSE', 'HEALTH', 'APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY'] as const;
      for (const kind of fallbackKinds) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).toBe(
          PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind],
        );
      }
    });

    it('OWNERCLAN root fallback 영영 영영 (HARNESS/LEASH/ACCESSORY/HEALTH 영영 50000155)', () => {
      const rootFallbackKinds = ['HARNESS', 'LEASH', 'ACCESSORY', 'HEALTH'] as const;
      for (const kind of rootFallbackKinds) {
        expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY[kind]).toBe('50000155');
      }
    });
  });

  describe('R41 시리즈 라이브 검증 영영 영영 영영', () => {
    it('도매꾹 카테고리 영영 영영 (FOOD/TREAT/HEALTH/APPAREL/ACCESSORY 영영 영영 영영)', () => {
      // R41-G 라이브 검증: ProductKindCode + ca + kw 영영 영영 영영 영영
      // 영영 영영 영영 X (영영 영영 영영 영영 영영)
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.FOOD).toBe('13_04_04_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.TREAT).toBe('13_04_01_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.HEALTH).toBe('13_04_02_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.APPAREL).toBe('13_04_19_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.ACCESSORY).toBe('13_04_19_00_00');
    });

    it('OWNERCLAN 카테고리 영영 영영 (FOOD/TREAT 분리 / HOUSE fallback / root 영영)', () => {
      // R41-J Phase 5-19 라이브 검증: DOG/CAT 영영 영영 영영
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.FOOD).toBe('50006630');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.FOOD).toBe('50006678');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.TREAT).toBe('50006636');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.TREAT).toBe('50006684');

      // R41-J Phase 13: CAT HOUSE = DOG 50006724 (캣타워 50006717 카탈로그 영영 영영 fallback)
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.HOUSE).toBe('50006724');

      // R41-J Phase 16: HARNESS/LEASH/ACCESSORY 영영 root 영영 (영영 영영 영영 카탈로그 영영)
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
    });
  });

  describe('R41-L 자기합리화 0 검증', () => {
    it('영영 영영 영영 X — 도매꾹 + OWNERCLAN 영영 영영 영영', () => {
      const domeggookFormat = /^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/;
      const ownerclanFormat = /^\d{7,8}$/;

      const domeggookCodes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);

      // 도매꾹 영영 영영 영영 영영
      for (const code of domeggookCodes) {
        expect(code).toMatch(domeggookFormat);
      }

      // OWNERCLAN 영영 영영 영영 영영
      for (const key of ownerclanKeys) {
        expect(key).toMatch(ownerclanFormat);
        expect(key).not.toMatch(domeggookFormat);
      }
    });

    it('species 영영 SSoT 영영 영영 영영 (BOTH 영영 매핑 X)', () => {
      // BOTH 영영 = category 부재 + kw enrichment 영영 영영 → SSoT 매핑 X
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE).not.toHaveProperty('BOTH');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY).not.toHaveProperty('BOTH');
    });
  });
});
