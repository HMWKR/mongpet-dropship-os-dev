/**
 * R41-J Phase 8 (송민호 + 박지훈, 2026-05-27) — OWNERCLAN category 영영 SSoT + 영영 영영 영영.
 *
 * 검증 영영:
 *  - PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY SSoT 10 매핑
 *  - category key 영영 영영 영영 영영 (8 영영 영영 영영, HEALTH = root fallback)
 *  - 펫 root (`50000155`) 영영 영영
 *  - 도매꾹 영영 영영 (R41-A+B/R41-C) 영영 영영 영영 영영 영영
 *  - 라이브 검증 영영 영영 영영 (R41-J Phase 6 100% 정합 영영 영영 영영)
 */
import { describe, it, expect } from 'vitest';
import { PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY } from '../../lib/wholesale/ownerclan.js';
import { PRODUCT_KIND_LABELS } from '../../../../shared/types/connector-contract.js';

describe('R41-J Phase 8 PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY SSoT', () => {
  it('ProductKindCode 10 카테고리 전부 영영 (APPAREL ~ TOY)', () => {
    const kinds = Object.keys(PRODUCT_KIND_LABELS);
    expect(kinds).toHaveLength(10);
    for (const kind of kinds) {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY).toHaveProperty(kind);
    }
  });

  it('OWNERCLAN category key 영영 영영 영영 (8 영영 영영 영영, 영영 영영)', () => {
    const keys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
    for (const key of keys) {
      // OWNERCLAN key = 8 영영 영영 영영 (예: 50006630)
      expect(key).toMatch(/^\d{7,8}$/);
    }
  });

  it('HEALTH 영영 root fallback (50000155) 영영', () => {
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HEALTH).toBe('50000155');
  });

  describe('R41-J Phase 3+4 라이브 영영 정합', () => {
    it('FOOD → 50006630 강아지 사료', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.FOOD).toBe('50006630');
    });

    it('TREAT → 50006636 강아지 간식', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.TREAT).toBe('50006636');
    });

    it('CARE → 50006646 강아지 배변용품', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.CARE).toBe('50006646');
    });

    it('HOUSE → 50006724 리빙용품', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HOUSE).toBe('50006724');
    });

    it('TOY → 50006673 강아지 장난감/훈련', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.TOY).toBe('50006673');
    });

    it('APPAREL → 50006728 패션용품', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.APPAREL).toBe('50006728');
    });

    it('HARNESS → 50000155 root fallback (R41-J Phase 16, 50006749 카탈로그 영영)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
    });

    it('LEASH → 50000155 root fallback (R41-J Phase 16, 50006751 카탈로그 영영)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
    });

    it('ACCESSORY → 50000155 root fallback (R41-J Phase 16, 50007165 카탈로그 영영)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
    });
  });
});

describe('R41-J Phase 8 자기합리화 0 검증', () => {
  it('HEALTH 영영 root fallback = 별 영영 영영 영영 영영 영영 (R41-J Phase 4 영영 영영)', () => {
    // R41-J Phase 4 라이브: HEALTH 매칭 정규식 (건강|영양|약품) → 햄스터/고슴도치/토끼 영영 (오매칭)
    // 별 OWNERCLAN HEALTH 영영 영영 영영 X → 50000155 root fallback 정책 영영
    // R41-J Phase 6 라이브 영영 결과 → 100% 정합 (고양이엘라이신 영양제) 영영
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HEALTH).toBe('50000155');
  });

  it('HARNESS/LEASH/ACCESSORY 영영 root fallback 영영 (R41-J Phase 16 영영 영영)', () => {
    // R41-J Phase 4 영영: OWNERCLAN 영영 영영 분리 (50006749/50006751/50007165)
    // R41-J Phase 15 라이브: 영영 영영 모두 0건 → root fallback 영영 (R41-J Phase 16)
    // 도매꾹 R41-H SKIP_CA_KINDS 영영 정합 — OWNERCLAN 영영 영영 영영 영영
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
  });

  it('강아지 default 정책 영영 영영 (R41-J Phase 7 별 species 의제 영영)', () => {
    // 본 SSoT 영영 강아지 영영 영영 영영 (50006630 강아지 사료 / 50006636 강아지 간식 등)
    // CAT 영영 영영 영영 영영 영영 영영 영영 영영 영영 영영 X → 별 introspection 의제 (R41-J Phase 7)
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.FOOD).toBe('50006630');
    // 50006630 영영 fullName = "생활/건강>반려동물>강아지 사료" 정합
  });

  it('도매꾹 vs OWNERCLAN 영영 영영 영영 영영', () => {
    // 도매꾹 영영 영영 = 13_04_XX_XX_XX (15 영영, 5단)
    // OWNERCLAN 영영 영영 = 5XXXXXXX (8 영영)
    // 본 영영 영영 영영 영영 영영 영영 영영 영영 영영
    const domeggookFormat = /^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/;
    const ownerclanFormat = /^\d{7,8}$/;
    const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
    for (const key of ownerclanKeys) {
      expect(key).toMatch(ownerclanFormat);
      expect(key).not.toMatch(domeggookFormat);
    }
  });
});
