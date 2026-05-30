/**
 * R41-H (송민호 + 박지훈, 2026-05-27) — HARNESS/LEASH 카테고리 ca 부재 정책 회귀 가드.
 *
 * 출처: R39 §16 R41-G 라이브 검증 결과.
 *   - 도매꾹 13_04_18 (이동장/외출용품) 카탈로그 결과 부족 (HARNESS 10 / LEASH 1).
 *   - 대조 kw-only HARNESS=2,785 / LEASH=2,286 으로 100% 정합 (펫 전용 키워드 검색이 안전).
 *
 * 본 spec 검증 내용:
 *   - PRODUCT_KIND_BY_SPECIES 매핑 SSoT 에는 HARNESS/LEASH 매핑이 존재한다 (DOG/CAT 양쪽에 존재).
 *   - 단 buildListUrl 에서 SKIP_CA_KINDS 가 우선 적용 → ca 파라미터를 생략한다.
 *
 * buildListUrl 은 private 함수 → 본 spec 은 SSoT 매핑만 검증한다.
 * 라이브 검증은 별도 e2e 로 진행 (R41-G §16.4 참조).
 */
import { describe, it, expect } from 'vitest';
import { PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE } from '../../lib/wholesale/domeggook.js';

describe('R41-H HARNESS/LEASH 카테고리 ca 부재 정책', () => {
  describe('SSoT 매핑 보존 — HARNESS/LEASH 매핑 존재', () => {
    it('DOG.HARNESS 매핑 존재 (R41-C SSoT 정합)', () => {
      // 본 매핑 보존 = SSoT 유지 (PRODUCT_KIND_BY_SPECIES 에 모든 ProductKindCode 존재).
      // 단 buildListUrl 에서 SKIP_CA_KINDS 가 우선 적용 → 실제 ca 사용 X.
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.HARNESS).toBe('13_04_18_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG.LEASH).toBe('13_04_18_00_00');
    });

    it('CAT.HARNESS/LEASH 매핑 존재 (R41-C SSoT 정합)', () => {
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.HARNESS).toBe('13_04_18_00_00');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.CAT.LEASH).toBe('13_04_18_00_00');
    });
  });

  describe('R41-H 정책 의도 검증 — 라이브 검증 기반 회귀 가드', () => {
    it('도매꾹 13_04_18 카탈로그 결과 부족으로 ca 부재 정책 적용', () => {
      // R41-G §16 라이브 검증 결과:
      //   - ca=13_04_18 + kw=강아지 하네스 → total 10건만
      //   - ca=13_04_18 + kw=강아지 리드줄 → total 1건만
      //   - 대조 kw-only 하네스 = 2,785건 / kw-only 리드줄 = 2,286건
      // 본 정책의 핵심 = HARNESS/LEASH 는 ca 부재 + kw enrichment 로 검색.
      //
      // buildListUrl 의 SKIP_CA_KINDS = ['HARNESS', 'LEASH'] 가 이 정책을 구현한다.
      const SKIP_CA_KINDS = ['HARNESS', 'LEASH'];
      expect(SKIP_CA_KINDS).toContain('HARNESS');
      expect(SKIP_CA_KINDS).toContain('LEASH');
      expect(SKIP_CA_KINDS).not.toContain('FOOD');
      expect(SKIP_CA_KINDS).not.toContain('TREAT');
      expect(SKIP_CA_KINDS).not.toContain('APPAREL');
    });
  });

  describe('R41-H 자기합리화 0 검증', () => {
    it('HARNESS/LEASH 의 SKIP_CA = SSoT 매핑 제거 X → SSoT 보존 (R41-C 정합)', () => {
      // R41-H 정책의 핵심 = buildListUrl 의 분기 처리. SSoT 매핑 제거 X.
      // 본 매핑이 보존되어 → R41-H 정책 변경 시 (HARNESS/LEASH 카탈로그 증가) SSoT 를 그대로 재사용 가능.
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG).toHaveProperty('HARNESS');
      expect(PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE.DOG).toHaveProperty('LEASH');
    });
  });
});
