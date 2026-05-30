/**
 * ProductKind 분류 헬퍼 (P1 도메인적합성 감사, 2026-05-29 추출).
 *
 * 배경:
 *   기존 deriveKind 는 sourcing.ts 내부 private 함수로, 영문 토큰('FOOD'/'APPAREL'…) only 매칭이었다.
 *   그러나 도매꾹/오너클랜 응답 categoryPath 는 한글 카테고리명이라 매칭 전부 실패 → default APPAREL
 *   추락 → 비의류(택배봉투 등)가 의류로 오분류 → petshop export SIZE_CHART_MISSING 100% 실패 (LIVE-2).
 *   sourcing-requests.ts 도 동일하게 kind:'APPAREL' 하드코딩이었다.
 *
 * 정정:
 *   - 영문 토큰 + 한글 카테고리명 양쪽 매칭.
 *   - operator 검색 카테고리(searchCategoryPath)를 권위 1순위로.
 *   - default = ACCESSORY (사이즈표/KC 비대상). APPAREL 오분류 회피.
 *
 * petshop 정합: ProductKindCode 10종 ↔ petshop enum ProductKind 10종 (마이그 147).
 */
import type { ProductKindCode } from '@shared/types/connector-contract.js';

/**
 * categoryPath 토큰(영문 ProductKindCode + 도매 한글 카테고리명) → ProductKindCode 매칭.
 * 매칭 실패 시 undefined.
 */
export function matchKindTokens(path: string[] | undefined): ProductKindCode | undefined {
  if (!path || path.length === 0) return undefined;
  const en = path.join(' ').toUpperCase();
  const ko = path.join(' ');
  const has = (token: string, ...kos: string[]): boolean =>
    en.includes(token) || kos.some((k) => ko.includes(k));
  // 구체 카테고리 우선 (P1/P2 신규)
  if (has('FOOD', '사료')) return 'FOOD';
  if (has('TREAT', '간식', '트릿', '져키')) return 'TREAT';
  if (has('CARE', '케어', '위생', '미용', '목욕', '배변')) return 'CARE';
  if (has('HEALTH', '영양제', '영양', '건강')) return 'HEALTH';
  if (has('HOUSE', '하우스', '방석', '쿠션', '울타리')) return 'HOUSE';
  if (has('TOY', '장난감', '토이', '노즈워크')) return 'TOY';
  // P0 기존 4 — HARNESS 를 LEASH 보다 먼저(하네스줄 우선)
  if (has('HARNESS', '하네스', '가슴줄')) return 'HARNESS';
  if (has('LEASH', '리드줄', '목줄', '리드')) return 'LEASH';
  if (
    has('APPAREL', '의류', '의상', '원피스', '코스튬', '패딩', '티셔츠', '후드', '맨투맨', '니트', '우비', '레인코트', '조끼')
  )
    return 'APPAREL';
  if (has('ACCESSORY', '액세서리', '악세', '봉투', '포장', '이름표', '방울', '넥카라')) return 'ACCESSORY';
  return undefined;
}

/**
 * categoryPath → ProductKind 매칭.
 *
 * 우선순위:
 *   1. searchCategoryPath — operator 가 검색 시 고른 카테고리(영문 ProductKindCode). 가장 권위.
 *   2. 제품 categoryPath — 영문 토큰 + 도매 한글 카테고리명 매칭.
 *   3. default = ACCESSORY (사이즈표/KC 비대상, 오분류해도 export 차단 0).
 */
export function deriveKind(categoryPath: string[], searchCategoryPath?: string[]): ProductKindCode {
  return matchKindTokens(searchCategoryPath) ?? matchKindTokens(categoryPath) ?? 'ACCESSORY';
}

/** 사이즈표/KC 규제 대상 여부 (petshop isKcRegulated 정합 — APPAREL/HARNESS 만 true). */
export function kindRequiresSizeChart(kind: ProductKindCode): boolean {
  return kind === 'APPAREL' || kind === 'HARNESS';
}
