/**
 * R41-A + R41-B (송민호 be-api-developer, 2026-05-27) — 도매꾹 categoryPath → ca 파라미터 영속.
 *
 * 검증 영역:
 *  - PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE SSoT 10 매핑 영속
 *  - 도매꾹 카테고리 코드 형식 (5단 숫자쌍 XX_XX_XX_XX_XX) 영속
 *  - 반려동물 영역 (`13_04_*`) 영속 — `mode=getCategoryList` ver=1.0 라이브 회수 정합
 *
 * 본 spec 은 SSoT 상수 영역 직접 검증 — buildListUrl (private) 영역은 e2e/라이브 spec 의제 (R41-D).
 */
import { describe, it, expect } from 'vitest';
import { PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE } from '../../lib/wholesale/domeggook.js';
import { PRODUCT_KIND_LABELS } from '../../../../shared/types/connector-contract.js';

describe('R41-B PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE SSoT', () => {
  it('ProductKindCode 10 카테고리 전부 영속 (APPAREL ~ TOY)', () => {
    const kinds = Object.keys(PRODUCT_KIND_LABELS);
    expect(kinds).toHaveLength(10);
    for (const kind of kinds) {
      expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE).toHaveProperty(kind);
    }
  });

  it('도매꾹 카테고리 코드 형식 영속 (XX_XX_XX_XX_XX 5단 숫자쌍)', () => {
    const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
    for (const code of codes) {
      expect(code).toMatch(/^\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/);
    }
  });

  it('반려동물 영역 (`13_04_*`) 영속 — getCategoryList 라이브 회수 정합', () => {
    const codes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
    for (const code of codes) {
      expect(code).toMatch(/^13_04_/);
    }
  });

  it('FOOD → 강아지사료 (13_04_04_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.FOOD).toBe('13_04_04_00_00');
  });

  it('TREAT → 강아지간식 (13_04_01_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.TREAT).toBe('13_04_01_00_00');
  });

  it('CARE → 미용/목욕 (13_04_14_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.CARE).toBe('13_04_14_00_00');
  });

  it('HOUSE → 리빙용품 (13_04_13_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.HOUSE).toBe('13_04_13_00_00');
  });

  it('HEALTH → 강아지건강/관리용품 (13_04_02_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.HEALTH).toBe('13_04_02_00_00');
  });

  it('TOY → 강아지장난감/훈련 (13_04_05_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.TOY).toBe('13_04_05_00_00');
  });

  it('APPAREL → 패션용품 (13_04_19_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.APPAREL).toBe('13_04_19_00_00');
  });

  it('HARNESS + LEASH → 이동장/외출용품 (13_04_18_00_00) 영속 (R41-C species 의제)', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.HARNESS).toBe('13_04_18_00_00');
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.LEASH).toBe('13_04_18_00_00');
  });

  it('ACCESSORY → 패션용품 (13_04_19_00_00) 영속', () => {
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.ACCESSORY).toBe('13_04_19_00_00');
  });
});

describe('R41-B 자기합리화 0 검증 영역', () => {
  it('알려진 카테고리 코드 영역 ↔ 도매꾹 라이브 카테고리 트리 정합 검증', () => {
    // 도매꾹 mode=getCategoryList 라이브 회수 23 반려동물 영역 (R39 §11.2 영속) — 본 5건 영속
    const knownDomeggookPetCodes = new Set([
      '13_04_01_00_00', // 강아지간식
      '13_04_02_00_00', // 강아지건강/관리용품
      '13_04_04_00_00', // 강아지사료
      '13_04_05_00_00', // 강아지장난감/훈련
      '13_04_13_00_00', // 리빙용품
      '13_04_14_00_00', // 미용/목욕
      '13_04_18_00_00', // 이동장/외출용품
      '13_04_19_00_00', // 패션용품
    ]);
    const mappedCodes = Object.values(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE);
    for (const code of mappedCodes) {
      expect(knownDomeggookPetCodes).toContain(code);
    }
  });

  it('R41-C species 분기 의제 영속 — 강아지 default (고양이 별 매핑 부재)', () => {
    // FOOD = 13_04_04_00_00 (강아지사료) — 13_04_10_00_00 (고양이사료) 부재 = R41-C 의제 영속
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.FOOD).not.toBe('13_04_10_00_00');
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.TREAT).not.toBe('13_04_07_00_00');
    // 강아지 default 영속 확인
    expect(PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE.FOOD).toBe('13_04_04_00_00');
  });
});
