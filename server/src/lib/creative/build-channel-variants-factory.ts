/**
 * BuildChannelVariantsAdapter Factory — env 분기.
 *
 * **R23-A2 NEW-5 (2026-05-24, 한서윤)** — 채널별 카피 생성기 어댑터 라우팅 SSoT.
 *
 * 현재 (MVP): 항상 Mock 반환 — LLM 어댑터 (`openai`/`claude`) 는 별 PR 의제.
 *   본 factory 의 분기 골격은 미리 마련 — 별 PR 추가 시 case 만 확장.
 *
 * env 우선순위 (별 PR 시 활성):
 *   1. `BUILD_CHANNEL_VARIANTS_MODE=mock|openai|claude` — 명시 모드 우선.
 *   2. `BUILD_CHANNEL_VARIANTS_MODE` 미설정 + `OPENAI_API_KEY` 존재 → `openai`.
 *   3. 그 외 모두 → `mock`.
 *
 * **자기합리화 회피**: "factory 없이 어댑터 직접 사용" 차단 — 별 PR 의 LLM 어댑터 도입 시
 * 라우트 코드 변경 폭증. factory 골격을 본 PR 에서 마련하여 swap 비용 0.
 */

import {
  MockBuildChannelVariantsAdapter,
  type BuildChannelVariantsAdapter,
} from './build-channel-variants.js';
import { OpenAIBuildChannelVariantsAdapter } from './build-channel-variants-openai.js';

/**
 * 어댑터 동작 모드 — env `BUILD_CHANNEL_VARIANTS_MODE` 값.
 */
export type BuildChannelVariantsMode = 'mock' | 'openai' | 'claude';

/**
 * env 환경에서 어댑터 모드 결정 — factory 내부 헬퍼.
 *
 * 현재는 mock 만 반환 (LLM 어댑터 별 PR). env 가 'openai'/'claude' 라도 mock 으로 강등하지 않고
 * factory 자체에서 case 미구현 throw 가 발생 — 운영자가 명시적으로 인지 가능.
 */
function resolveMode(envMode: string | undefined, openaiKey: string | undefined): BuildChannelVariantsMode {
  if (envMode === 'mock' || envMode === 'openai' || envMode === 'claude') return envMode;
  if (openaiKey && openaiKey.length > 0) return 'openai';
  return 'mock';
}

/**
 * BuildChannelVariantsAdapter Factory — env 기반 어댑터 라우팅.
 *
 * @returns 항상 BuildChannelVariantsAdapter 인스턴스 반환. mock 외 모드는 미구현 시 명시 throw.
 */
export function createBuildChannelVariantsAdapter(): BuildChannelVariantsAdapter {
  const mode = resolveMode(
    process.env.BUILD_CHANNEL_VARIANTS_MODE,
    process.env.OPENAI_API_KEY,
  );

  switch (mode) {
    case 'mock':
      return new MockBuildChannelVariantsAdapter();
    case 'openai': {
      // R29 Phase 2.7.14 γ (한서윤, 2026-05-25) — OpenAI 어댑터 실 구현.
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey || apiKey.length === 0) {
        throw new Error(
          '[BuildChannelVariantsAdapter] openai mode 인데 OPENAI_API_KEY 가 없습니다 — .env 에 키를 설정하세요',
        );
      }
      const model = process.env.OPENAI_TEXT_MODEL;
      return new OpenAIBuildChannelVariantsAdapter(apiKey, model);
    }
    case 'claude':
      throw new Error(
        '[BuildChannelVariantsAdapter] claude mode 는 별 PR 의제 (R23-A2 이후). ' +
          '현재 BUILD_CHANNEL_VARIANTS_MODE=mock 으로 설정 권장.',
      );
  }
}
