/**
 * Guardrail 5종 (PRD §13) — 콘텐츠/상품 검증 순수 함수 (DB 무관, 단위 테스트 대상).
 *
 * 13.1 Product Truth  — 콘텐츠가 실제 상품과 일치 (왜곡 방지)
 * 13.2 AI Disclosure  — AI 생성 이미지 표시 (18 lock #5 의무)
 * 13.3 Claim Risk     — 금지/과장 광고 문구 (전상법/표시광고법)
 * 13.4 SKU Ad Eligibility — Product/Supplier/Inventory/KC/ImageRights 게이트 (18 lock #7)
 * 13.5 UGC Consent    — 고객/반려견 사진 사용 동의
 *
 * status: PASS(통과) / WARN(경고, 통과 가능) / FAIL(차단).
 */

export type GuardStatusResult = 'PASS' | 'WARN' | 'FAIL';

export interface GuardCheckResult {
  status: GuardStatusResult;
  details: Array<{ code: string; message: string }>;
}

function result(status: GuardStatusResult, details: Array<{ code: string; message: string }> = []): GuardCheckResult {
  return { status, details };
}

// ─── 13.1 Product Truth ─────────────────────────────────────────────────────
export interface ProductTruthInput {
  /** 콘텐츠가 주장하는 속성 (색상/소재/사이즈/기능) */
  claims: { color?: string; material?: string; sizes?: string[] };
  /** 실제 상품 속성 */
  product: { color?: string; material?: string; sizes?: string[] };
}

export function checkProductTruth(input: ProductTruthInput): GuardCheckResult {
  const mismatches: Array<{ code: string; message: string }> = [];
  const { claims, product } = input;
  if (claims.color && product.color && claims.color !== product.color) {
    mismatches.push({ code: 'COLOR_MISMATCH', message: `색상 불일치: 콘텐츠 '${claims.color}' vs 상품 '${product.color}'` });
  }
  if (claims.material && product.material && claims.material !== product.material) {
    mismatches.push({ code: 'MATERIAL_MISMATCH', message: `소재 불일치: '${claims.material}' vs '${product.material}'` });
  }
  if (claims.sizes && product.sizes) {
    const invalid = claims.sizes.filter((s) => !product.sizes!.includes(s));
    if (invalid.length > 0) {
      mismatches.push({ code: 'SIZE_MISMATCH', message: `존재하지 않는 사이즈 주장: ${invalid.join(', ')}` });
    }
  }
  return mismatches.length > 0 ? result('FAIL', mismatches) : result('PASS');
}

// ─── 13.2 AI Disclosure ─────────────────────────────────────────────────────
const AI_VISUAL_TYPES = new Set(['CAROUSEL', 'FEED_AD', 'FITTING_CARD', 'MOTION_REEL']);

export function checkAiDisclosure(asset: { type: string; aiDisclosed: boolean }): GuardCheckResult {
  // AI 착용/피팅/생성 이미지 포함 타입은 표시 의무 (18 lock #5)
  if (AI_VISUAL_TYPES.has(asset.type) && !asset.aiDisclosed) {
    return result('FAIL', [{ code: 'AI_DISCLOSURE_MISSING', message: 'AI 생성 이미지 표시(disclosure)가 누락되었습니다' }]);
  }
  return result('PASS');
}

// ─── 13.3 Claim Risk ────────────────────────────────────────────────────────
/** 금지/과장 문구 (전상법/표시광고법 — 의학적 효능·절대 표현). */
const BANNED_CLAIM_PATTERNS = [
  '100%', '완벽', '부작용 없', '치료', '의학', '효능', '완치', '유일', '최고', '세계 최초',
  '무조건', '평생', '영구', '확실히 낫',
];

export function checkClaimRisk(text: string): GuardCheckResult {
  const hits = BANNED_CLAIM_PATTERNS.filter((p) => text.includes(p));
  if (hits.length > 0) {
    return result(
      'FAIL',
      hits.map((h) => ({ code: 'BANNED_CLAIM', message: `금지/과장 표현: '${h}'` })),
    );
  }
  return result('PASS');
}

// ─── 13.4 SKU Ad Eligibility Gate ───────────────────────────────────────────
export interface SkuAdEligibilityInput {
  kcOk: boolean;
  imageRightsOk: boolean;
  inventoryOk: boolean;
  supplierOk: boolean;
}

export function checkSkuAdEligibility(input: SkuAdEligibilityInput): GuardCheckResult {
  const blockers: Array<{ code: string; message: string }> = [];
  if (!input.kcOk) blockers.push({ code: 'KC_NOT_OK', message: 'KC 인증 미확인 (광고 불가)' });
  // 18 lock #4: 권리 불명확 SKU 광고 금지
  if (!input.imageRightsOk) blockers.push({ code: 'IMAGE_RIGHTS_UNCLEAR', message: '이미지 사용권 불명확 (광고 금지)' });
  if (!input.inventoryOk) blockers.push({ code: 'INVENTORY_INSUFFICIENT', message: '재고 부족' });
  if (!input.supplierOk) blockers.push({ code: 'SUPPLIER_INACTIVE', message: '공급사 비활성' });
  return blockers.length > 0 ? result('FAIL', blockers) : result('PASS');
}

// ─── 13.5 UGC Consent ───────────────────────────────────────────────────────
export function checkUgcConsent(input: { hasConsent: boolean; expiresAt?: Date | null }): GuardCheckResult {
  if (!input.hasConsent) {
    return result('FAIL', [{ code: 'UGC_CONSENT_MISSING', message: 'UGC 사용 동의가 없습니다' }]);
  }
  if (input.expiresAt && input.expiresAt.getTime() < Date.now()) {
    return result('FAIL', [{ code: 'UGC_CONSENT_EXPIRED', message: 'UGC 사용 동의가 만료되었습니다' }]);
  }
  return result('PASS');
}

/**
 * UGC 동의 게이트 적용 여부 — brief.spec.usesUgc === true 자산만 검사 대상 (R-HBA, 2026-05-31).
 *
 * flag-gating 으로 회귀 0 보장: 순수 AI 그래픽(UGC 미사용) 자산은 동의가 없어도 FAIL 하지 않는다.
 * 실제 인간/반려견 사진을 사용하는(usesUgc) 자산만 UGC_CONSENT 검사를 받는다.
 */
export function isUgcApplicable(spec: unknown): boolean {
  return !!spec && typeof spec === 'object' && (spec as Record<string, unknown>).usesUgc === true;
}
