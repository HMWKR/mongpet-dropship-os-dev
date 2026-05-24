/**
 * Creative Studio — buildChannelVariants 채널별 카피 생성기.
 *
 * **R23-A2 NEW-5 (2026-05-24, 한서윤)** — 다채널 발행 (gap-analysis-r12 NEW-5 옵션 B) 의 채널별
 * 카피·이미지·UTM·가격·정책 5축 변형 생성기. A1 송민호의 `ChannelVariants` SSoT
 * (`@shared/types/connector-contract`) 를 사용한 builder 어댑터 인터페이스.
 *
 * 운영 의도:
 *   - CIG OS 운영자가 후보 승인 시 채널별 변형을 *AI 가 자동 초안 작성* → 운영자 검수 → petshop 발행.
 *   - mock 어댑터 (본 PR) → LLM 어댑터 (별 PR) swap 가능 — 인터페이스 무변경.
 *   - 채널별 알고리즘 정합 카피 패턴 (R23-NEW-5 사용자 합의):
 *       쿠팡       — SEO 키워드 매칭 (카테고리 토큰 + 규격/색상 노출)
 *       스마트스토어 — 네이버 검색어 + 타겟층 + 핵심혜택 (검색어 친화)
 *       G마켓      — 노출 헤드라인 + 임팩트 (혜택 우선)
 *
 * **자기합리화 회피**: "한 카피 + 채널별 메타만 다름" 차단 — 동일 카피 사용 시 ROAS −50% 추정
 * (각 채널 알고리즘 상이로 매칭 점수 하락). 채널별 *카피 자체 차등* 이 정공법.
 *
 * 어댑터 인터페이스 SSoT — Mock / OpenAI / Claude 등이 동일 인터페이스 구현.
 */

import {
  CHANNEL_FEE_RATES,
  type ChannelVariantPayload,
  type ChannelVariants,
  type SalesChannelCode,
} from '@shared/types/connector-contract.js';

/**
 * 채널별 카피 생성 입력 — Mock / LLM 어댑터 공통 컨텍스트.
 *
 * 정합 규약:
 *   - title/categoryPath/description/recommendedSalePrice 필수 (운영자 승인 시점 SourcingCandidate JSONB 발췌).
 *   - mainImageUrl / detailImageUrls 선택 — 없으면 빈 배열 fallback.
 *   - targetAudience 선택 — 명시 시 스마트스토어 카피에 노출.
 *   - channels 빈 배열 허용 (빈 객체 반환, 회귀 안전).
 */
export interface ChannelVariantBuildInput {
  /** 제품 제목 (한국어, SourcingCandidate.product.title). */
  title: string;
  /** 카테고리 경로 — `["DOG","APPAREL","WINTER"]` 형식 (대문자 토큰, ExportPackage 정합). */
  categoryPath: string[];
  /** 제품 설명 (한국어, 마크다운 허용). 채널 description 변형의 원본. */
  description: string;
  /** 권장 판매가 (원). pricing.feeRate 와 함께 채널별 가격 헤더에 노출. */
  recommendedSalePrice: number;
  /** 메인 이미지 URL — detailImageUrls 가 비면 본 URL 이 fallback. */
  mainImageUrl?: string;
  /** 상세 이미지 URL 배열 — 채널별 images 우선 채움. */
  detailImageUrls?: string[];
  /** 타겟층 — 스마트스토어 카피에 노출 (예: "20-30대 여성, 1인 가구"). */
  targetAudience?: string;
  /** 활성화할 채널 — 빈 배열 허용 (빈 객체 반환). */
  channels: SalesChannelCode[];
}

/**
 * 채널별 카피 생성 어댑터 인터페이스 SSoT.
 *
 * Factory (`createBuildChannelVariantsAdapter`) 가 env 분기로 적절 구현 반환.
 * 본 PR 은 mock 만 — LLM 어댑터는 별 PR.
 */
export interface BuildChannelVariantsAdapter {
  readonly source: 'mock' | 'openai' | 'claude';

  /**
   * 채널별 ChannelVariants 생성.
   *
   * @param input 제품 메타 + 활성화 채널
   * @returns ChannelVariants — input.channels 키만 채워진 객체 (다른 키 undefined)
   */
  build(input: ChannelVariantBuildInput): Promise<ChannelVariants>;
}

/**
 * 카테고리 토큰 추출 — categoryPath 마지막 토큰을 채널 카피 prefix 로 사용.
 *
 * 예) `["DOG","APPAREL","WINTER"]` → `WINTER` (가장 구체적 토큰).
 * 빈 배열/undefined → 빈 문자열 (안전).
 */
function extractCategoryToken(categoryPath: string[] | undefined): string {
  if (!categoryPath || categoryPath.length === 0) return '';
  return categoryPath[categoryPath.length - 1] ?? '';
}

/**
 * UTM 문자열 생성 — `utm_source={채널}&utm_medium=organic&utm_campaign={cat0}-{cat1}` 형식.
 *
 * categoryPath 길이별 fallback:
 *   - 0개: `utm_campaign=unknown`
 *   - 1개: `utm_campaign={cat0}`
 *   - 2개+: `utm_campaign={cat0}-{cat1}` (사양 명시)
 *
 * 모든 토큰은 lowercase + URI-safe (영문자/숫자/하이픈만 가정 — categoryPath 정합).
 */
function buildUtmString(channel: SalesChannelCode, categoryPath: string[]): string {
  const tokens = categoryPath.map((t) => t.toLowerCase());
  let campaign: string;
  if (tokens.length === 0) campaign = 'unknown';
  else if (tokens.length === 1) campaign = tokens[0] ?? 'unknown';
  else campaign = `${tokens[0]}-${tokens[1]}`;
  return `utm_source=${channel}&utm_medium=organic&utm_campaign=${campaign}`;
}

/**
 * 이미지 배열 우선순위 결정.
 *
 * 1. detailImageUrls 비어있지 않으면 그대로 사용.
 * 2. detailImageUrls 비어있고 mainImageUrl 있으면 `[mainImageUrl]`.
 * 3. 둘 다 없으면 `[]` (운영자가 후속 첨부).
 */
function resolveImages(input: ChannelVariantBuildInput): string[] {
  if (input.detailImageUrls && input.detailImageUrls.length > 0) {
    return input.detailImageUrls;
  }
  if (input.mainImageUrl) {
    return [input.mainImageUrl];
  }
  return [];
}

/**
 * 채널별 카피 패턴 — R23-NEW-5 사용자 합의 (사양 §2 명시 그대로).
 *
 * **자기합리화 회피**: 패턴 임의 변경 금지. 채널별 알고리즘 정합 (쿠팡=키워드/네이버=검색어/G마켓=헤드라인) 보존.
 */
function buildCopy(channel: SalesChannelCode, input: ChannelVariantBuildInput): string {
  const categoryToken = extractCategoryToken(input.categoryPath);
  const price = input.recommendedSalePrice;
  const target = input.targetAudience ?? '반려동물 보호자';

  switch (channel) {
    case 'coupang': {
      // SEO 키워드 풍부 — `[카테고리키워드] {제목} [규격/색상] - {추천판매가}원`
      // 사양 §2 그대로 (브랜드 없음 표기는 카테고리 토큰으로 대체).
      return `[${categoryToken}] ${input.title} [규격/색상] - ${price}원`;
    }
    case 'smartstore': {
      // 검색어 친화 — `{제목} | {타겟층} 추천 | {핵심혜택} | {추천판매가}원`
      // 핵심혜택은 description 첫 줄에서 추출 (없으면 기본 문구).
      const benefit = extractFirstLine(input.description) || '데일리 추천';
      return `${input.title} | ${target} 추천 | ${benefit} | ${price}원`;
    }
    case 'gmarket': {
      // 헤드라인 임팩트 — `{핵심혜택} {제목} ★{타겟층}★ {추천판매가}원~`
      const benefit = extractFirstLine(input.description) || '특가';
      return `${benefit} ${input.title} ★${target}★ ${price}원~`;
    }
  }
}

/**
 * description 첫 줄 추출 (마크다운 헤더/리스트 마커 제거).
 *
 * 채널 카피의 "핵심혜택" 슬롯에 노출 — description 의 첫 의미 줄.
 */
function extractFirstLine(description: string): string {
  const lines = description.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) return '';
  // 마크다운 마커 제거: `#`, `-`, `*`, `>` 등.
  return (lines[0] ?? '').replace(/^[#\->*\s]+/, '').trim();
}

/**
 * Mock 어댑터 — 결정적 (동일 입력 → 동일 출력).
 *
 * LLM 호출 0 (테스트 재현성 + 비용 0). 운영자가 LLM 어댑터 미가입 상태에서도 동작.
 *
 * 정합 규약:
 *   - input.channels 가 빈 배열이면 빈 객체 `{}` 반환 (회귀 안전).
 *   - input.channels 의 키만 채움 — 다른 키는 undefined (Partial<Record>).
 *   - pricing.feeRate 는 CHANNEL_FEE_RATES SSoT 사용 (drift 0).
 *   - policy.allowAds 는 항상 true (mock — 운영자 룰은 별 PR 의 SkuAdEligibility Gate 에서 결정).
 *   - throw 안 함. 입력 결손 시 안전한 fallback (빈 문자열/배열).
 */
export class MockBuildChannelVariantsAdapter implements BuildChannelVariantsAdapter {
  readonly source = 'mock' as const;

  async build(input: ChannelVariantBuildInput): Promise<ChannelVariants> {
    const variants: ChannelVariants = {};

    // 중복 채널 제거 — 운영자가 동일 채널 중복 전달해도 1회만 채움.
    const uniqueChannels = Array.from(new Set(input.channels));

    for (const channel of uniqueChannels) {
      variants[channel] = this.buildSingleChannel(channel, input);
    }

    return variants;
  }

  /**
   * 단일 채널 ChannelVariantPayload 생성.
   *
   * 5축 채움:
   *   - copy: 채널별 카피 패턴 (buildCopy)
   *   - images: detailImageUrls 우선 + mainImageUrl fallback
   *   - utm: utm_source/medium/campaign 결합 문자열
   *   - pricing: CHANNEL_FEE_RATES SSoT
   *   - policy: allowAds=true (mock)
   */
  private buildSingleChannel(
    channel: SalesChannelCode,
    input: ChannelVariantBuildInput,
  ): ChannelVariantPayload {
    return {
      copy: buildCopy(channel, input),
      images: resolveImages(input),
      utm: buildUtmString(channel, input.categoryPath),
      pricing: { feeRate: CHANNEL_FEE_RATES[channel] },
      policy: { allowAds: true },
    };
  }
}
