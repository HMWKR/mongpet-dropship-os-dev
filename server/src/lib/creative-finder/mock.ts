/**
 * AI Creative Finder Mock 어댑터 — Minea AI Creative Finder 벤치마크.
 *
 * **R23-3 NEW-9 (2026-05-24, 송민호)** — gap-analysis-r12 §9-B NEW-10.
 *
 * 시뮬레이션 정책:
 *   - 결정적 (candidate.id + matchedAds.length 해시 시드) — 테스트 재현성 우선.
 *   - 한국어 카피 풀 (5종) + 해시태그 풀 (12종) 순환 선택.
 *   - rationale: 매칭된 광고의 카피/광고주 명 N건 인용 (LLM 이 영감 받은 컨텍스트 명시).
 *
 * ⚠️ 모든 결과는 mock — 실 LLM (OpenAI/Claude) 호출 0. `source: 'mock'` 태깅.
 *   실 어댑터 swap 시 본 인터페이스 (`CreativeFinderAdapter.generate`) 그대로 사용.
 */

import crypto from 'node:crypto';
import type {
  CreativeFinderAdapter,
  CreativeFinderGenerateInput,
  CreativeFinderResult,
} from './types.js';

/** Mock 카피 시안 풀 — 한국어 펫 의류 도메인. */
const COPY_TEMPLATES = [
  '겨울 패딩으로 따뜻하고 멋스럽게 — 우리 강아지에게 어울리는 한 벌.',
  '산책길이 더 즐거워지는 데일리 룩. 부드러운 소재로 편안한 착용감.',
  '특별한 날에도 일상에도, 우리 댕댕이를 빛내는 시그니처 아이템.',
  '계절을 즐기는 멋쟁이 강아지 — 트렌디한 디자인과 실용성을 한 번에.',
  '반려동물도 패션을 즐길 권리가 있죠. MongPet 사이즈 가이드로 딱 맞게.',
];

/** Mock 해시태그 풀 — 한국어 + 영어 펫 의류 관련. */
const HASHTAG_POOL = [
  '#강아지옷',
  '#반려동물패션',
  '#댕댕이코디',
  '#펫스타그램',
  '#멍멍이옷',
  '#dogfashion',
  '#petstyle',
  '#dogcoat',
  '#강아지패딩',
  '#반려견의류',
  '#MongPetFit',
  '#사이즈가이드',
];

/**
 * 결정적 해시 — [0, n-1] 정수 (테스트 재현성).
 */
function deterministicPickIndex(seed: string, n: number): number {
  const hex = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return parseInt(hex, 16) % n;
}

/**
 * Mock AI Creative Finder 어댑터 구현.
 *
 * 정합 규약:
 *   - 동일 (candidateId + matchedAds.length) → 동일 결과 (재현성).
 *   - throw 안 함. 입력 결손 시 fallback 카피/태그.
 */
export class MockCreativeFinderAdapter implements CreativeFinderAdapter {
  readonly source = 'mock' as const;

  async generate(
    input: CreativeFinderGenerateInput,
  ): Promise<Pick<CreativeFinderResult, 'suggestedCopy' | 'suggestedHashtags' | 'rationale'>> {
    const matchCount = input.matchedAds.length;
    const seed = `${input.candidate.id}|${matchCount}`;

    // 카피 시안: 결정적 1개 선택.
    const copyIdx = deterministicPickIndex(`${seed}|copy`, COPY_TEMPLATES.length);
    const suggestedCopy = COPY_TEMPLATES[copyIdx]!;

    // 해시태그: 결정적 5개 선택 (중복 없음).
    const hashtagSet = new Set<string>();
    let tryCount = 0;
    while (hashtagSet.size < 5 && tryCount < 100) {
      const idx = deterministicPickIndex(`${seed}|tag|${tryCount}`, HASHTAG_POOL.length);
      hashtagSet.add(HASHTAG_POOL[idx]!);
      tryCount += 1;
    }
    const suggestedHashtags = Array.from(hashtagSet);

    // rationale: 매칭된 광고 N건 인용 (LLM 영감 컨텍스트 명시).
    let rationale: string;
    if (matchCount === 0) {
      rationale =
        '매칭된 광고가 없어 일반 펫 의류 도메인 기반 카피를 추천했습니다. ' +
        '광고 spy 데이터를 sync 한 뒤 재호출하면 영감 매칭이 향상됩니다.';
    } else {
      const topAd = input.matchedAds[0]!;
      const otherCount = matchCount - 1;
      const otherSuffix =
        otherCount > 0 ? ` 외 ${otherCount}건의 유사 광고` : '';
      rationale =
        `매칭된 ${matchCount}건의 광고 중 가장 유사한 '${topAd.advertiserName ?? topAd.source}' 의 ` +
        `카피 ("${topAd.copy.slice(0, 50)}${topAd.copy.length > 50 ? '...' : ''}")${otherSuffix} 를 ` +
        `참고하여 카피/해시태그를 생성했습니다. (AI Score 평균 ${Math.round(
          input.matchedAds.reduce((sum, ad) => sum + ad.aiScore, 0) / matchCount,
        )}점)`;
    }

    return { suggestedCopy, suggestedHashtags, rationale };
  }
}
