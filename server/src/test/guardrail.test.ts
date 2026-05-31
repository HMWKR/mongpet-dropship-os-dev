/**
 * Guardrail 5종 단위 테스트 (PRD §13) — 점진 검증.
 */
import { describe, it, expect } from 'vitest';
import {
  checkProductTruth,
  checkAiDisclosure,
  checkClaimRisk,
  checkSkuAdEligibility,
  checkUgcConsent,
  isUgcApplicable,
} from '../lib/guardrail.js';

describe('checkProductTruth', () => {
  it('속성 일치 → PASS', () => {
    const r = checkProductTruth({
      claims: { color: '베이지', sizes: ['S', 'M'] },
      product: { color: '베이지', sizes: ['S', 'M', 'L'] },
    });
    expect(r.status).toBe('PASS');
  });
  it('색상 불일치 → FAIL', () => {
    const r = checkProductTruth({ claims: { color: '레드' }, product: { color: '베이지' } });
    expect(r.status).toBe('FAIL');
    expect(r.details[0].code).toBe('COLOR_MISMATCH');
  });
  it('존재하지 않는 사이즈 주장 → FAIL', () => {
    const r = checkProductTruth({ claims: { sizes: ['XL'] }, product: { sizes: ['S', 'M'] } });
    expect(r.status).toBe('FAIL');
    expect(r.details[0].code).toBe('SIZE_MISMATCH');
  });
});

describe('checkAiDisclosure', () => {
  it('visual + disclosed → PASS', () => {
    expect(checkAiDisclosure({ type: 'FITTING_CARD', aiDisclosed: true }).status).toBe('PASS');
  });
  it('visual + 미disclosed → FAIL (18 lock #5)', () => {
    const r = checkAiDisclosure({ type: 'FEED_AD', aiDisclosed: false });
    expect(r.status).toBe('FAIL');
    expect(r.details[0].code).toBe('AI_DISCLOSURE_MISSING');
  });
  it('non-visual(BLOG) 미disclosed → PASS', () => {
    expect(checkAiDisclosure({ type: 'BLOG', aiDisclosed: false }).status).toBe('PASS');
  });
});

describe('checkClaimRisk', () => {
  it('정상 카피 → PASS', () => {
    expect(checkClaimRisk('우리 강아지에게 딱 맞는 따뜻한 코트').status).toBe('PASS');
  });
  it('금지/과장 표현(100%, 치료) → FAIL', () => {
    const r = checkClaimRisk('100% 안전하며 피부병을 치료합니다');
    expect(r.status).toBe('FAIL');
    expect(r.details.length).toBeGreaterThanOrEqual(2);
  });
});

describe('checkSkuAdEligibility', () => {
  it('전부 OK → PASS', () => {
    expect(
      checkSkuAdEligibility({ kcOk: true, imageRightsOk: true, inventoryOk: true, supplierOk: true }).status,
    ).toBe('PASS');
  });
  it('이미지 권리 불명확 → FAIL (18 lock #4)', () => {
    const r = checkSkuAdEligibility({ kcOk: true, imageRightsOk: false, inventoryOk: true, supplierOk: true });
    expect(r.status).toBe('FAIL');
    expect(r.details[0].code).toBe('IMAGE_RIGHTS_UNCLEAR');
  });
  it('복수 차단 사유 누적', () => {
    const r = checkSkuAdEligibility({ kcOk: false, imageRightsOk: false, inventoryOk: false, supplierOk: false });
    expect(r.status).toBe('FAIL');
    expect(r.details.length).toBe(4);
  });
});

describe('checkUgcConsent', () => {
  it('유효 동의 → PASS', () => {
    expect(checkUgcConsent({ hasConsent: true }).status).toBe('PASS');
    expect(
      checkUgcConsent({ hasConsent: true, expiresAt: new Date(Date.now() + 86400000) }).status,
    ).toBe('PASS');
  });
  it('미동의 → FAIL', () => {
    expect(checkUgcConsent({ hasConsent: false }).status).toBe('FAIL');
  });
  it('만료 동의 → FAIL', () => {
    const r = checkUgcConsent({ hasConsent: true, expiresAt: new Date(Date.now() - 86400000) });
    expect(r.status).toBe('FAIL');
    expect(r.details[0].code).toBe('UGC_CONSENT_EXPIRED');
  });
});

describe('isUgcApplicable (flag-gating)', () => {
  it('spec.usesUgc === true → 적용(true)', () => {
    expect(isUgcApplicable({ usesUgc: true })).toBe(true);
  });
  it('usesUgc 미지정/false/비객체 → 미적용(false)', () => {
    expect(isUgcApplicable({ usesUgc: false })).toBe(false);
    expect(isUgcApplicable({})).toBe(false);
    expect(isUgcApplicable(null)).toBe(false);
    expect(isUgcApplicable(undefined)).toBe(false);
    expect(isUgcApplicable('usesUgc')).toBe(false);
  });
});
