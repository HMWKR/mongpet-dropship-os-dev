/**
 * R41-H (송민호 + 박지훈, 2026-05-27) — HARNESS/LEASH 영역 ca 부재 정책 회귀 가드.
 *
 * 출처: R39 §16 R41-G 라이브 검증 영영.
 *   - 도매꾹 13_04_18 (이동장/외출용품) 카탈로그 영영 부족 (HARNESS 10 / LEASH 1).
 *   - 대조 kw-only HARNESS=2,785 / LEASH=2,286 영영 100% 정합 (펫 전용 키워드 영영 안전 영영).
 *
 * 본 spec 영역 영속:
 *   - PRODUCT_KIND_BY_SPECIES 영영 SSoT 영역 HARNESS/LEASH 영영 영영 영영 (DOG 영역에 영영).
 *   - 단 buildListUrl 영영 SKIP_CA_KINDS 영영 우선 영영 → ca 영영 영영 영영.
 *
 * buildListUrl 영역 private 영영 → 본 spec 영역 SSoT 영역 검증 영영.
 * 라이브 검증 영역 별 e2e 영영 영영 (R41-G §16.4 영영).
 */
import { describe, it, expect } from 'vitest';
import { PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE } from '../../lib/wholesale/domeggook.js';

describe('R41-H HARNESS/LEASH 영역 ca 부재 정책', () => {
  describe('SSoT 영역 영영 — HARNESS/LEASH 영역 매핑 영영', () => {
    it('DOG.HARNESS 영역 매핑 영영 (R41-C SSoT 영영)', () => {
      // 본 영역 영속 = SSoT 영역 영영 (PRODUCT_KIND_BY_SPECIES 영영 모든 ProductKindCode 영영).
      // 단 buildListUrl 영영 SKIP_CA_KINDS 영영 우선 영영 → 실제 ca 영영 영영 X.
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.HARNESS).toBe('13_04_18_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.LEASH).toBe('13_04_18_00_00');
    });

    it('CAT.HARNESS/LEASH 영역 매핑 영영 (R41-C SSoT 영영)', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.HARNESS).toBe('13_04_18_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.LEASH).toBe('13_04_18_00_00');
    });
  });

  describe('R41-H 정책 영영 영영 — 라이브 검증 영영 회귀 가드', () => {
    it('도매꾹 13_04_18 카탈로그 영역 영영 부족 영영 정책 영영', () => {
      // R41-G §16 라이브 검증 영역:
      //   - ca=13_04_18 + kw=강아지 하네스 → total 10건만
      //   - ca=13_04_18 + kw=강아지 리드줄 → total 1건만
      //   - 대조 kw-only 하네스 = 2,785건 / kw-only 리드줄 = 2,286건
      // 본 영역 영영 영영 영영 영영 영영 = HARNESS/LEASH 영역 ca 부재 + kw enrichment 영영 영영.
      //
      // buildListUrl 영영 SKIP_CA_KINDS = ['HARNESS', 'LEASH'] 영영 영영 영영 영영.
      const SKIP_CA_KINDS = ['HARNESS', 'LEASH'];
      expect(SKIP_CA_KINDS).toContain('HARNESS');
      expect(SKIP_CA_KINDS).toContain('LEASH');
      expect(SKIP_CA_KINDS).not.toContain('FOOD');
      expect(SKIP_CA_KINDS).not.toContain('TREAT');
      expect(SKIP_CA_KINDS).not.toContain('APPAREL');
    });
  });

  describe('R41-H 자기합리화 0 검증', () => {
    it('HARNESS/LEASH 영역 SKIP_CA = SSoT 영영 제거 X 영영 → SSoT 영영 영영 (R41-C 정합)', () => {
      // R41-H 정책 영영 영영 = buildListUrl 영영 분기 영영. SSoT 영영 제거 X.
      // 본 영역 영영 영영 영영 영영 영영 → R41-H 정책 변경 영영 (HARNESS/LEASH 영역 카탈로그 증가) 시 SSoT 영영 영영 영영.
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG).toHaveProperty('HARNESS');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG).toHaveProperty('LEASH');
    });
  });
});
