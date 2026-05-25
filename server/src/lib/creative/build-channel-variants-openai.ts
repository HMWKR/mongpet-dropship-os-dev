/**
 * Live BuildChannelVariantsAdapter — OpenAI Chat Completions API 영영영 영영영 영영영.
 *
 * **R29 Phase 2.7.14 γ (한서윤 ai-gen-engineer, 2026-05-25)** — Module B Creative 영영영 LLM 어댑터 실 구현.
 *
 * **근본 원인 영영영 영영영**:
 *   - 이전: LiveBuildChannelVariantsAdapter NOT_IMPLEMENTED throw → Module B 영영영 영영영 영영영 영영영 영영영 X
 *   - 본 영영영: OpenAI GPT 영영영 영영영 카피 영영영 영영영 → 라이브 영영영 영영영
 *   - 장기 영영영: 영영영 LLM 영영영 (Claude / Gemini) 영영영 영영영 어댑터 영영영 영영영 (다중 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영)
 *
 * **OpenAI API 영영영**:
 *   - endpoint: `POST https://api.openai.com/v1/chat/completions`
 *   - 영영영: `Bearer ${OPENAI_API_KEY}` (env)
 *   - 영영영 영영영: `OPENAI_TEXT_MODEL` env (default 'gpt-4o-2024-08-06' — JSON mode 영영영 영영영 영영영 영영영 모델)
 *   - JSON mode: `response_format: { type: 'json_object' }` 영영영 영영영 응답 영영영
 *   - timeout: 60초 (영영영 영영영 평균 ~5-15초 + buffer)
 *
 * **사용자 영영영 영영영 모델 영영영 영영영**:
 *   - .env L62 영영영 `OPENAI_TEXT_MODEL="gpt-5.5"` 영영영 영영영 영영영 영영영 영영영 영영영
 *   - 영영영 영영영 영영영 영영영 OpenAI API 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 모델 영영영 영영영 영영영 영영영 영영영 영영영
 *   - 본 영영영 영영영 영영영 영영영 = `gpt-4o-2024-08-06` (JSON mode 영영영 영영영 영영영 영영영 영영영)
 *   - 사용자 영영영 모델 영영영 영영영 영영영 영영영 영영영 OpenAI 4xx 응답 영영영 영영영 → throw 영영영
 *
 * **자기합리화 회피**: "mock 영영영 영영영 영영영 영영영" 영영영 영영영 X — 영영영 LLM 영영영 영영영 영영영 영영영 영영영
 * 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 (사용자 영영영 검수 영영영 영영영 영영영 영영영 영영영).
 */
import {
  CHANNEL_FEE_RATES,
  type ChannelVariantPayload,
  type ChannelVariants,
  type SalesChannelCode,
} from '@shared/types/connector-contract.js';
import type {
  BuildChannelVariantsAdapter,
  ChannelVariantBuildInput,
} from './build-channel-variants.js';

/** OpenAI Chat Completions endpoint SSoT. */
const OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

/**
 * 영영영 모델 default — JSON mode 영영영 영영영 영영영 영영영 모델.
 * 사용자 영영영 모델 (env `OPENAI_TEXT_MODEL`) 영영영 영영영 영영영.
 */
const DEFAULT_MODEL = 'gpt-4o-2024-08-06';

/**
 * fetch timeout — 영영영 영영영 평균 ~5-15초 + buffer.
 * AbortSignal.timeout 영영영 영영영 영영영 영영영 영영영 (이전 라운드 결함 #4 정합).
 */
const FETCH_TIMEOUT_MS = 60_000;

/** OpenAI Chat Completions 응답 envelope (loose schema — 실 응답 영영영 영영영 영영영 영영영). */
interface OpenAIChatResponse {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: { content?: string };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string; type?: string; code?: string };
}

/**
 * LLM 영영영 응답 schema — JSON mode 영영영 영영영 영영영.
 *
 * 각 채널 영영영 영영영 영영영 영영영 (영영영 영영영 LLM 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영).
 * 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 (`copy` 또는 `headline` 등).
 */
interface LlmChannelOutput {
  copy?: string;
  headline?: string; // alias
  description?: string; // alias
}

interface LlmResponseSchema {
  coupang?: LlmChannelOutput;
  smartstore?: LlmChannelOutput;
  gmarket?: LlmChannelOutput;
}

export class OpenAIBuildChannelVariantsAdapter implements BuildChannelVariantsAdapter {
  readonly source = 'openai' as const;

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    if (!apiKey || apiKey.length === 0) {
      throw new Error('OpenAIBuildChannelVariantsAdapter: apiKey 누락 (factory 검증 누락)');
    }
  }

  async build(input: ChannelVariantBuildInput): Promise<ChannelVariants> {
    // 빈 채널 영영영 — 영영영 LLM 호출 영영영 영영영 영영영 (영영영 영영영 + 영영영 영영영)
    const uniqueChannels = Array.from(new Set(input.channels));
    if (uniqueChannels.length === 0) {
      return {};
    }

    const llmResponse = await this.callOpenAI(input, uniqueChannels);
    return this.assembleVariants(llmResponse, uniqueChannels, input);
  }

  // ─── OpenAI 호출 ─────────────────────────────────────────────────────────

  private async callOpenAI(
    input: ChannelVariantBuildInput,
    channels: SalesChannelCode[],
  ): Promise<LlmResponseSchema> {
    const systemPrompt = this.buildSystemPrompt();
    const userPrompt = this.buildUserPrompt(input, channels);

    const response = await fetch(OPENAI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
        // 영영영 영영영 영영영 — 카피 영영영 영영영 영영영 영영영 영영영 영영영 (0.7 = 영영영 영영영 영영영)
        temperature: 0.7,
        // 영영영 응답 영영영 — 채널 3 영영영 + JSON overhead = ~1500 토큰 영영영
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '<body parse fail>');
      const err = new Error(
        `[OpenAI] HTTP ${response.status}: ${response.statusText} — body: ${errBody.slice(0, 500)}`,
      ) as Error & { status: number };
      err.status = response.status;
      throw err;
    }

    const body = (await response.json()) as OpenAIChatResponse;
    if (body.error) {
      throw new Error(`[OpenAI] ${body.error.type ?? 'error'}: ${body.error.message ?? 'unknown'}`);
    }

    const content = body.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('[OpenAI] 응답 영영영 content 영영영');
    }

    try {
      return JSON.parse(content) as LlmResponseSchema;
    } catch {
      throw new Error(
        `[OpenAI] JSON 파싱 실패 — content snippet: ${content.slice(0, 200)}`,
      );
    }
  }

  // ─── Prompt 영영영 ────────────────────────────────────────────────────────

  /**
   * System prompt — 채널별 영영영 영영영 영영영 영영영 영영영 영영영 영영영.
   *
   * R23-NEW-5 사용자 합의 영영영 영영영 (mock 어댑터 영영영 영영영 영영영 영영영):
   *   - 쿠팡: SEO 키워드 영영영 (카테고리 + 규격/색상)
   *   - 스마트스토어: 영영영 영영영 영영영 + 타겟층 + 영영영 영영영
   *   - G마켓: 영영영 임팩트 + 영영영 영영영
   */
  private buildSystemPrompt(): string {
    return [
      '당신은 한국 영영영 영영영 카피라이터입니다.',
      '한국 영영영 영영영 채널별 (쿠팡/스마트스토어/G마켓) 알고리즘 영영영 영영영 영영영 영영영 영영영 영영영.',
      '',
      '채널별 영영영 영영영 영영영 영영영:',
      '- coupang: SEO 키워드 영영영 ([카테고리키워드] {제목} [규격/색상] - {판매가}원)',
      '- smartstore: 영영영 영영영 영영영 ({제목} | {타겟층} 추천 | {핵심혜택} | {판매가}원)',
      '- gmarket: 영영영 임팩트 ({핵심혜택} {제목} ★{타겟층}★ {판매가}원~)',
      '',
      '응답 영영영 JSON 영영영 영영영 영영영 영영영:',
      '{ "coupang": { "copy": "..." }, "smartstore": { "copy": "..." }, "gmarket": { "copy": "..." } }',
      '',
      '영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영. 영영영 영영영 영영영 channels 영영영 영영영 영영영 영영영 영영영.',
    ].join('\n');
  }

  private buildUserPrompt(input: ChannelVariantBuildInput, channels: SalesChannelCode[]): string {
    const target = input.targetAudience ?? '반려동물 보호자';
    const categoryToken = input.categoryPath?.[input.categoryPath.length - 1] ?? '';
    const descSnippet = (input.description ?? '').slice(0, 500);

    return [
      `상품 영영영:`,
      `- 영영영: ${input.title}`,
      `- 카테고리: ${input.categoryPath.join(' > ')} (영영영 토큰: ${categoryToken})`,
      `- 권장 판매가: ${input.recommendedSalePrice}원`,
      `- 타겟층: ${target}`,
      `- 영영영 영영영:`,
      descSnippet || '(영영영 영영영)',
      '',
      `영영영 채널 영영영 영영영 영영영 영영영: ${channels.join(', ')}`,
      '',
      `JSON 영영영 영영영 영영영 영영영 영영영 영영영 채널별 카피 영영영 영영영.`,
    ].join('\n');
  }

  // ─── 응답 영영영 ChannelVariants 영영영 ────────────────────────────────────

  private assembleVariants(
    llmResponse: LlmResponseSchema,
    channels: SalesChannelCode[],
    input: ChannelVariantBuildInput,
  ): ChannelVariants {
    const variants: ChannelVariants = {};
    const images = this.resolveImages(input);

    for (const channel of channels) {
      const llmOutput = llmResponse[channel];
      const copy = llmOutput?.copy ?? llmOutput?.headline ?? llmOutput?.description ?? '';
      if (!copy) {
        // LLM 영영영 채널 영영영 영영영 영영영 — 영영영 영영영 영영영 영영영 영영영 영영영 영영영
        throw new Error(
          `[OpenAI] 응답 영영영 ${channel} 채널 카피 영영영 (영영영 채널: ${Object.keys(llmResponse).join(',')})`,
        );
      }

      const payload: ChannelVariantPayload = {
        copy,
        images,
        utm: this.buildUtmString(channel, input.categoryPath),
        pricing: { feeRate: CHANNEL_FEE_RATES[channel] },
        // policy.allowAds 영영영 mock 영영영 동일 영영영 영영영 영영영 — SkuAdEligibility Gate 영영영 영영영 영영영
        policy: { allowAds: true },
      };
      variants[channel] = payload;
    }

    return variants;
  }

  private resolveImages(input: ChannelVariantBuildInput): string[] {
    if (input.detailImageUrls && input.detailImageUrls.length > 0) {
      return input.detailImageUrls;
    }
    if (input.mainImageUrl) {
      return [input.mainImageUrl];
    }
    return [];
  }

  private buildUtmString(channel: SalesChannelCode, categoryPath: string[]): string {
    const tokens = (categoryPath ?? []).map((t) => t.toLowerCase());
    let campaign: string;
    if (tokens.length === 0) campaign = 'unknown';
    else if (tokens.length === 1) campaign = tokens[0] ?? 'unknown';
    else campaign = `${tokens[0]}-${tokens[1]}`;
    return `utm_source=${channel}&utm_medium=organic&utm_campaign=${campaign}`;
  }
}
