/**
 * AI Creative Finder 공용 타입 — Minea AI Creative Finder 벤치마크.
 *
 * **R23-3 NEW-9 (2026-05-24, 송민호)** — gap-analysis-r12 §9-B NEW-10.
 *
 * 후보(candidate) + 채널(channel?) → 매칭된 외부 광고 N건 + AI 추천 카피 시안.
 * MongPet Creative Brief 작성 전 *영감 단계* — 운영자가 "어떤 광고를 본떠 작성할까" 의사결정 지원.
 *
 * 본 파일은 LLM 어댑터 인터페이스 SSoT — Mock / OpenAI / Claude 등 어댑터가 동일 인터페이스 구현.
 *
 * ⚠️ 실 LLM API (OpenAI/Claude/Gemini) 는 구독·약관·비용 별도 검증 필요.
 *   본 PR 은 `mock` 만 동작 — 결정적 시드 기반 결과 산출 (테스트 재현성 우선).
 */

import type { AdSource } from '@prisma/client';

/**
 * Creative Finder 추천 입력.
 *
 * 정합 규약:
 *   - candidateId 필수: 매칭 대상 SourcingCandidate (product/pricing JSONB 기반 카테고리 추출).
 *   - channel 선택: 채널 필터 — 미지정 시 전 채널 후보.
 */
export interface CreativeFinderInput {
  candidateId: string;
  channels?: AdSource[];
}

/**
 * 매칭된 광고 한 건 — 응답 matchedAds 배열의 단일 원소.
 */
export interface MatchedAd {
  adSnapshotId: string;
  source: AdSource;
  advertiserName: string | null;
  copy: string;
  imageUrl: string;
  aiScore: number;
  /** 후보 - 광고 유사도 0~1 (펫 의류 카테고리 매칭 + velocityScore 기반). */
  similarity: number;
}

/**
 * 추천 결과 — `POST /admin/creative-finder/recommend` 응답 body.
 *
 * matchedAds: 매칭된 광고 N건 (similarity DESC).
 * suggestedCopy: AI 추천 카피 시안 (한국어, 1-2 문장).
 * suggestedHashtags: 추천 해시태그 5-8개.
 * rationale: 추천 근거 (왜 이 광고들이 매칭됐는지 설명).
 */
export interface CreativeFinderResult {
  matchedAds: MatchedAd[];
  suggestedCopy: string;
  suggestedHashtags: string[];
  rationale: string;
}

/**
 * Creative Finder 어댑터 인터페이스 — Mock / OpenAI / Claude 등 LLM 어댑터 공통 계약.
 *
 * 사용 패턴:
 *   ```typescript
 *   const adapter: CreativeFinderAdapter = getCreativeFinderAdapter(); // factory (현 MVP 는 mock)
 *   const result = await adapter.generate({ candidate, matchedAds });
 *   return result; // { suggestedCopy, suggestedHashtags, rationale }
 *   ```
 *
 * 정합 규약: 절대 throw 안 함. LLM API 실패 시 fallback (mock 결과) 반환.
 */
export interface CreativeFinderAdapter {
  readonly source: 'mock' | 'openai' | 'claude' | 'gemini';

  /**
   * 카피/해시태그/근거 생성.
   *
   * @param input candidate JSONB(product/pricing) + 매칭된 광고 컨텍스트
   * @returns CreativeFinderResult — suggestedCopy/suggestedHashtags/rationale 필드만
   */
  generate(input: CreativeFinderGenerateInput): Promise<Pick<CreativeFinderResult, 'suggestedCopy' | 'suggestedHashtags' | 'rationale'>>;
}

/**
 * LLM 생성 입력 — 어댑터가 사용하는 컨텍스트.
 *
 * candidate.product: SourcingCandidate.product JSONB (title/category/brand 등 발췌).
 * matchedAds: 매칭된 광고 메타 (광고 카피/광고주명/aiScore — LLM 의 영감 컨텍스트).
 */
export interface CreativeFinderGenerateInput {
  candidate: {
    id: string;
    product: Record<string, unknown>;
    pricing?: Record<string, unknown>;
  };
  matchedAds: MatchedAd[];
}

/** 어댑터 동작 모드 — env `CREATIVE_FINDER_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type CreativeFinderAdapterMode = 'mock' | 'live';
