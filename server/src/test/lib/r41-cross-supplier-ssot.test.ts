/**
 * R41-L (박지훈 qa-lead + 송민호 be-api-developer, 2026-05-27) — 도매꾹 + OWNERCLAN 크로스 공급사 SSoT 종합 검증.
 *
 * 검증 대상:
 *  - 도매꾹 PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE + OWNERCLAN PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY
 *  - 두 공급사 ProductKindCode 10종 매핑 완전성 정합
 *  - 카테고리 코드 포맷 (도매꾹 5단 vs OWNERCLAN 8자리) 상호 구분 검증
 *  - 도매꾹 species 분기 + OWNERCLAN species 분기 양 공급사 SSoT 정합
 *  - R41 시리즈 라이브 검증 28건 매핑 값 정합
 *
 * 본 spec 은 라이브 API 호출 X — SSoT 상수 정합만 검증한다. 라이브 검증은 별도 시점 verify-wholesale-live.ts 담당.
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

describe('R41-L 크로스 공급사 SSoT 종합 검증', () => {
  describe('ProductKindCode 10종 매핑 완전성', () => {
    it('도매꾹 + OWNERCLAN SSoT 양쪽 ProductKindCode 전수 매핑', () => {
      const kindLabels = Object.keys(PRODUCT_KIND_LABELS);
      expect(kindLabels).toHaveLength(10);

      // 모든 종류가 양 SSoT 에서 ProductKindCode 매핑 보유
      for (const kind of kindLabels) {
        expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE).toHaveProperty(kind);
        expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY).toHaveProperty(kind);
      }
    });

    it('species 분기 SSoT 양쪽 DOG/CAT 각 10종 매핑', () => {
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

  describe('카테고리 코드 포맷 구분', () => {
    it('도매꾹 코드 = 5단 포맷 (XX_XX_XX_XX_XX, 14자)', () => {
      const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      for (const code of codes) {
        expect(code).toMatch(/^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/);
        expect(code).toHaveLength(14); // 숫자 10 + underscore (2+1+2+1+2+1+2+1+2 = 14)
      }
    });

    it('OWNERCLAN 키 = 8자리 숫자 키 (5XXXXXXX 포맷)', () => {
      const keys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
      for (const key of keys) {
        expect(key).toMatch(/^\d{7,8}$/);
      }
    });

    it('두 공급사 코드 포맷 상호 비충돌', () => {
      const domeggookCodes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);

      // 도매꾹 코드는 OWNERCLAN 키와 중복 X
      for (const domeggookCode of domeggookCodes) {
        expect(ownerclanKeys).not.toContain(domeggookCode);
      }
    });
  });

  describe('도매꾹 카테고리 코드 무결성 검증 (R41-A+B + R41-C + R41-H)', () => {
    it('도매꾹 모든 코드가 13_04_* 접두사 (반려동물 대분류)', () => {
      const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      for (const code of codes) {
        expect(code).toMatch(/^13_04_/);
      }
    });

    it('도매꾹 species 분리 매핑 (FOOD/TREAT/HOUSE/HEALTH/TOY = 5종)', () => {
      const speciesSeparated = ['FOOD', 'TREAT', 'HOUSE', 'HEALTH', 'TOY'] as const;
      for (const kind of speciesSeparated) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG[kind]).not.toBe(
          PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT[kind],
        );
      }
    });
  });

  describe('OWNERCLAN 카테고리 키 무결성 검증 (R41-J Phase 1-19)', () => {
    it('OWNERCLAN 매핑 분리 정합 (분리 매핑 4 + fallback 6)', () => {
      // 분리 매핑 (4): FOOD/TREAT/CARE/TOY
      const speciesSeparated = ['FOOD', 'TREAT', 'CARE', 'TOY'] as const;
      for (const kind of speciesSeparated) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).not.toBe(
          PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind],
        );
      }

      // fallback 매핑 (6): HOUSE/HEALTH/APPAREL/HARNESS/LEASH/ACCESSORY (DOG=CAT)
      const fallbackKinds = ['HOUSE', 'HEALTH', 'APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY'] as const;
      for (const kind of fallbackKinds) {
        expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).toBe(
          PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind],
        );
      }
    });

    it('OWNERCLAN root fallback 키 정합 (HARNESS/LEASH/ACCESSORY/HEALTH 모두 50000155)', () => {
      const rootFallbackKinds = ['HARNESS', 'LEASH', 'ACCESSORY', 'HEALTH'] as const;
      for (const kind of rootFallbackKinds) {
        expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY[kind]).toBe('50000155');
      }
    });
  });

  describe('R41 시리즈 라이브 검증 매핑 값 정합', () => {
    it('도매꾹 카테고리 매핑 값 (FOOD/TREAT/HEALTH/APPAREL/ACCESSORY 코드 값 정합)', () => {
      // R41-G 라이브 검증: ProductKindCode + ca + kw 조합 매핑 값 정합
      // 임의 변경 금지 (라이브 검증으로 확정된 값)
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.FOOD).toBe('13_04_04_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.TREAT).toBe('13_04_01_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.HEALTH).toBe('13_04_02_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.APPAREL).toBe('13_04_19_00_00');
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.ACCESSORY).toBe('13_04_19_00_00');
    });

    it('OWNERCLAN 카테고리 매핑 값 (FOOD/TREAT 분리 / HOUSE fallback / root 키)', () => {
      // R41-J Phase 5-19 라이브 검증: DOG/CAT 분기 키 값 정합
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.FOOD).toBe('50006630');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.FOOD).toBe('50006678');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.TREAT).toBe('50006636');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.TREAT).toBe('50006684');

      // R41-J Phase 13: CAT HOUSE = DOG 50006724 (캣타워 50006717 카탈로그 부재로 DOG fallback)
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.HOUSE).toBe('50006724');

      // R41-J Phase 16: HARNESS/LEASH/ACCESSORY 모두 root 키 (세부 하위 카탈로그 부재)
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
    });
  });

  describe('R41-L 자기합리화 0 검증', () => {
    it('포맷 혼동 가능성 X — 도매꾹 + OWNERCLAN 포맷 완전 분리', () => {
      const domeggookFormat = /^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/;
      const ownerclanFormat = /^\d{7,8}$/;

      const domeggookCodes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
      const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);

      // 도매꾹 코드는 도매꾹 포맷만
      for (const code of domeggookCodes) {
        expect(code).toMatch(domeggookFormat);
      }

      // OWNERCLAN 키는 OWNERCLAN 포맷만
      for (const key of ownerclanKeys) {
        expect(key).toMatch(ownerclanFormat);
        expect(key).not.toMatch(domeggookFormat);
      }
    });

    it('species 분기 SSoT 에 BOTH 키 부재 (BOTH 종류 매핑 X)', () => {
      // BOTH 종류 = category 부재 + kw enrichment 처리 대상 → SSoT 매핑 X
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE).not.toHaveProperty('BOTH');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY).not.toHaveProperty('BOTH');
    });
  });
});
