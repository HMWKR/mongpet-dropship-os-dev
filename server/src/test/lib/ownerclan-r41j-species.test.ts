/**
 * R41-J Phase 10 (송민호 + 박지훈, 2026-05-27) — OWNERCLAN species 분리 SSoT 검증.
 *
 * 검증 범위:
 *  - PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY SSoT (DOG + CAT 분리)
 *  - DOG/CAT 카테고리 분리 매핑 (5/10) — FOOD/TREAT/CARE/HOUSE/TOY
 *  - CAT 전용 분리 없음 (5/10) — APPAREL/HARNESS/LEASH/ACCESSORY/HEALTH = DOG/공통 fallback
 *  - 도매꾹 R41-C species 분기 정합
 *
 * 출처: OWNERCLAN `category(50000155)` descendants 라이브 조회 (2026-05-27 02:23 KST).
 */
import { describe, it, expect } from 'vitest';
import {
  PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY,
  PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY,
} from '../../lib/wholesale/ownerclan.js';

describe('R41-J Phase 10 PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY SSoT', () => {
  describe('DOG 매핑 — PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY 기존 정합', () => {
    it('DOG 매핑 = DOG default 카테고리 동일', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG).toBe(
        PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY,
      );
    });
  });

  describe('CAT 전용 카테고리 분리 매핑 (5/10)', () => {
    it('FOOD: DOG=50006630 강아지사료 / CAT=50006678 고양이사료', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.FOOD).toBe('50006630');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.FOOD).toBe('50006678');
    });

    it('TREAT: DOG=50006636 강아지간식 / CAT=50006684 고양이간식', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.TREAT).toBe('50006636');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.TREAT).toBe('50006684');
    });

    it('CARE: DOG=50006646 강아지배변용품 / CAT=50006694 고양이배변용품', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.CARE).toBe('50006646');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.CARE).toBe('50006694');
    });

    it('HOUSE: DOG=50006724 리빙용품 / CAT=50006724 리빙용품 fallback (R41-J Phase 13)', () => {
      // R41-J Phase 11 라이브: CAT 캣타워 50006717 → count=0 (카탈로그 부족)
      // R41-J Phase 13 fix: CAT.HOUSE = 카탈로그 부족으로 분리 불가 → 50006724 (DOG 리빙용품 fallback)
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.HOUSE).toBe('50006724');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.HOUSE).toBe('50006724');
    });

    it('TOY: DOG=50006673 강아지장난감/훈련 / CAT=50006718 고양이장난감', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.TOY).toBe('50006673');
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.TOY).toBe('50006718');
    });
  });

  describe('CAT 전용 분리 없음 — DOG/공통 fallback (5/10)', () => {
    it.each([
      ['APPAREL', '50006728', '패션용품 (공통, 라이브 100%)'],
      ['HARNESS', '50000155', 'root fallback (R41-J Phase 16, 50006749 카탈로그 부족)'],
      ['LEASH', '50000155', 'root fallback (R41-J Phase 16, 50006751 카탈로그 부족)'],
      ['ACCESSORY', '50000155', 'root fallback (R41-J Phase 16, 50007165 카탈로그 부족)'],
      ['HEALTH', '50000155', '반려동물 root (별도 분리 없음)'],
      ['HOUSE', '50006724', '리빙용품 (R41-J Phase 13 fallback)'],
    ] as const)('%s: DOG=CAT=%s (%s)', (kind, expected, _label) => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).toBe(expected);
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind]).toBe(expected);
    });
  });

  describe('SSoT 구조 무결성 검증', () => {
    it('DOG 매핑 10 카테고리 전부 존재', () => {
      expect(Object.keys(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG)).toHaveLength(10);
    });

    it('CAT 매핑 10 카테고리 전부 존재', () => {
      expect(Object.keys(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT)).toHaveLength(10);
    });

    it('BOTH 키 존재하지 않음 — buildItemsVariables 에서 category 부재 처리', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY).not.toHaveProperty('BOTH');
    });
  });
});

describe('R41-J Phase 10 자기합리화 0 검증', () => {
  it('CAT 분리 카테고리 검증 (FOOD/TREAT/CARE/TOY) — 라이브 조회 정합', () => {
    // OWNERCLAN allCategories 라이브 조회 (Phase 7) 결과:
    // - 강아지/고양이 카테고리 분리 존재 = FOOD/TREAT/CARE/HOUSE/TOY (5개, 라이브 매칭 확인)
    // - R41-J Phase 13 fix: HOUSE 는 분리 카탈로그 부족 (CAT 캣타워 50006717 매칭 0건) → DOG 리빙용품 fallback
    // - 공통 카테고리 = APPAREL/HARNESS/LEASH/ACCESSORY (4개, 강아지/고양이 공유 매핑)
    // - HEALTH = 별도 분리 없음 → root fallback (1개)
    const catSeparated = ['FOOD', 'TREAT', 'CARE', 'TOY'];
    for (const kind of catSeparated) {
      expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG[kind]).not.toBe(
        PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT[kind],
      );
    }
  });

  it('도매꾹 R41-C 정합 비교 — 도매꾹/OWNERCLAN species 분리 차이 확인', () => {
    // 도매꾹 R41-C: DOG/CAT 전 카테고리 분리 (5+5 = 전체 분리 매핑)
    // OWNERCLAN R41-J Phase 7: DOG/CAT 부분 분리 (5/10 만 분리 존재)
    // 본 케이스 검증 = OWNERCLAN 공통 카테고리 동작 확인 (강아지/고양이 카테고리 분리 없음)
    expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.APPAREL).toBe(
      PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.DOG.APPAREL,
    );
  });

  it('CAT HEALTH 는 root fallback 처리 — 별도 분리 없음 확인', () => {
    // R41-J Phase 7 라이브 조회: CAT HEALTH 매칭 0건 → root fallback (50000155)
    // 도매꾹 R41-C: CAT HEALTH = 13_04_08 고양이건강/관리용품 (분리) ↔ OWNERCLAN = root fallback (미분리)
    expect(PRODUCT_KIND_BY_SPECIES_TO_OWNERCLAN_CATEGORY_KEY.CAT.HEALTH).toBe('50000155');
  });
});
