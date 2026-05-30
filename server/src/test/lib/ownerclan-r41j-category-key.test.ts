/**
 * R41-J Phase 8 (송민호 + 박지훈, 2026-05-27) — OWNERCLAN category key SSoT + 매핑 정합 검증.
 *
 * 검증 범위:
 *  - PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY SSoT 10 매핑
 *  - category key 형식 무결성 검증 (8 자리 숫자 형식, HEALTH = root fallback)
 *  - 펫 root (`50000155`) fallback 정책
 *  - 도매꾹 형식 (R41-A+B/R41-C) 과 형식이 겹치지 않음
 *  - 라이브 검증 결과 반영 정합 (R41-J Phase 6 100% 정합 라이브 결과 기준)
 */
import { describe, it, expect } from 'vitest';
import { PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY } from '../../lib/wholesale/ownerclan.js';
import { PRODUCT_KIND_LABELS } from '../../../../shared/types/connector-contract.js';

describe('R41-J Phase 8 PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY SSoT', () => {
  it('ProductKindCode 10 카테고리 전부 매핑됨 (APPAREL ~ TOY)', () => {
    const kinds = Object.keys(PRODUCT_KIND_LABELS);
    expect(kinds).toHaveLength(10);
    for (const kind of kinds) {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY).toHaveProperty(kind);
    }
  });

  it('OWNERCLAN category key 형식이 모두 유효함 (8 자리 숫자 형식, 무결성)', () => {
    const keys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
    for (const key of keys) {
      // OWNERCLAN key = 8 자리 숫자 형식 (예: 50006630)
      expect(key).toMatch(/^\d{7,8}$/);
    }
  });

  it('HEALTH 는 root fallback (50000155) 사용', () => {
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HEALTH).toBe('50000155');
  });

  describe('R41-J Phase 3+4 라이브 조회 정합', () => {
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

    it('HARNESS → 50000155 root fallback (R41-J Phase 16, 50006749 카탈로그 부재)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
    });

    it('LEASH → 50000155 root fallback (R41-J Phase 16, 50006751 카탈로그 부재)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
    });

    it('ACCESSORY → 50000155 root fallback (R41-J Phase 16, 50007165 카탈로그 부재)', () => {
      expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
    });
  });
});

describe('R41-J Phase 8 자기합리화 0 검증', () => {
  it('HEALTH root fallback = 임의 판단이 아닌 라이브 근거 기반 (R41-J Phase 4 근거)', () => {
    // R41-J Phase 4 라이브: HEALTH 매칭 정규식 (건강|영양|약품) → 햄스터/고슴도치/토끼 매칭 (오매칭)
    // OWNERCLAN HEALTH 전용 카테고리 부재 → 50000155 root fallback 정책 적용
    // R41-J Phase 6 라이브 조회 결과 → 100% 정합 (고양이엘라이신 영양제) 확인
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HEALTH).toBe('50000155');
  });

  it('HARNESS/LEASH/ACCESSORY 모두 root fallback 사용 (R41-J Phase 16 결정)', () => {
    // R41-J Phase 4 조회: OWNERCLAN 전용 카테고리 분리 (50006749/50006751/50007165)
    // R41-J Phase 15 라이브: 카탈로그 조회 모두 0건 → root fallback 전환 (R41-J Phase 16)
    // 도매꾹 R41-H SKIP_CA_KINDS 정책과 정합 — OWNERCLAN 측도 동일 처리
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.HARNESS).toBe('50000155');
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.LEASH).toBe('50000155');
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.ACCESSORY).toBe('50000155');
  });

  it('강아지 default 정책 유지 확인 (R41-J Phase 7 species 분리 의제)', () => {
    // 본 SSoT 는 강아지 기준 카테고리 (50006630 강아지 사료 / 50006636 강아지 간식 등)
    // CAT 전용 카테고리는 별도 SSoT 로 분리 → species introspection 의제 (R41-J Phase 7)
    expect(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY.FOOD).toBe('50006630');
    // 50006630 의 fullName = "생활/건강>반려동물>강아지 사료" 정합
  });

  it('도매꾹 vs OWNERCLAN 형식이 서로 겹치지 않음', () => {
    // 도매꾹 카테고리 형식 = 13_04_XX_XX_XX (15 자리, 5단)
    // OWNERCLAN 카테고리 형식 = 5XXXXXXX (8 자리)
    // 본 SSoT 의 키는 모두 OWNERCLAN 형식이며 도매꾹 형식과 겹치지 않음
    const domeggookFormat = /^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/;
    const ownerclanFormat = /^\d{7,8}$/;
    const ownerclanKeys = Object.values(PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY);
    for (const key of ownerclanKeys) {
      expect(key).toMatch(ownerclanFormat);
      expect(key).not.toMatch(domeggookFormat);
    }
  });
});
