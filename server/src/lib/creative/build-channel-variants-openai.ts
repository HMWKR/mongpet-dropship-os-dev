/**
 * Live BuildChannelVariantsAdapter — OpenAI Chat Completions API 실 호출 어댑터.
 *
 * **R29 Phase 2.7.14 γ (한서윤 ai-gen-engineer, 2026-05-25)** — Module B Creative 채널 카피 LLM 어댑터 실 구현.
 *
 * **배경**:
 *   - 이전: LiveBuildChannelVariantsAdapter 가 NOT_IMPLEMENTED throw → Module B 는 mock 어댑터 외 라이브 경로 없음
 *   - 본 구현: OpenAI GPT 기반 채널별 카피 생성 → 라이브 경로 확보
 *   - 장기: 타 LLM (Claude / Gemini) 어댑터를 동일 인터페이스로 추가 (factory 에서 env 로 교체 가능하게 유지)
 *
 * **OpenAI API 계약**:
 *   - endpoint: `POST https://api.openai.com/v1/chat/completions`
 *   - 인증: `Bearer ${OPENAI_API_KEY}` (env)
 *   - 모델 선택: `OPENAI_TEXT_MODEL` env (default 'gpt-4o-2024-08-06' — JSON mode 지원이 확인된 모델)
 *   - JSON mode: `response_format: { type: 'json_object' }` 로 구조화 응답 강제
 *   - timeout: 60초 (응답 평균 ~5-15초 + buffer)
 *
 * **모델 오버라이드 주의**:
 *   - .env 의 `OPENAI_TEXT_MODEL` 값은 여기서 검증하지 않고 그대로 전달한다
 *   - 존재하지 않는 모델명이면 OpenAI 4xx 응답을 받아 그대로 throw 한다 (모델명 자동 교정 없음)
 *   - 본 어댑터의 기본값 = `gpt-4o-2024-08-06` (JSON mode 안정 동작 확인 기준)
 *
 * **정직 표기**: 이 파일은 실 API 호출 코드이나, 실 키를 사용한 호출 검증은 아직 수행되지 않았다
 * (비용 사유 — session-handoff.md 후속 과제 참조). 라우트 배선도 별도 PR 의제.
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
 * 기본 모델 default — JSON mode 지원이 확인된 안정 모델.
 * env `OPENAI_TEXT_MODEL` 로 오버라이드 가능.
 */
const DEFAULT_MODEL = 'gpt-4o-2024-08-06';

/**
 * fetch timeout — 응답 평균 ~5-15초 + buffer.
 * AbortSignal.timeout 으로 무한 대기를 차단한다 (이전 라운드 결함 #4 정합).
 */
const FETCH_TIMEOUT_MS = 60_000;

/** OpenAI Chat Completions 응답 envelope (loose schema — 실 응답의 미사용 필드는 생략). */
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
 * LLM 기대 응답 schema — JSON mode 로 강제하는 구조.
 *
 * 각 채널 키 아래 카피 필드를 기대한다 (LLM 이 필드명을 다르게 반환할 수 있어 alias 를 허용).
 * `copy` 가 없으면 `headline` / `description` 순으로 폴백한다.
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
    // 빈 채널 방어 — 불필요한 LLM 호출 차단 (비용 + 지연 절약)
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
        // 카피 다양성용 온도 (0.7 = 창의성과 일관성의 절충)
        temperature: 0.7,
        // 최대 응답 토큰 — 채널 3개 카피 + JSON overhead = ~1500 토큰 예상 + 여유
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
      throw new Error('[OpenAI] 응답에 content 없음');
    }

    try {
      return JSON.parse(content) as LlmResponseSchema;
    } catch {
      throw new Error(
        `[OpenAI] JSON 파싱 실패 — content snippet: ${content.slice(0, 200)}`,
      );
    }
  }

  // ─── Prompt 구성 ─────────────────────────────────────────────────────────

  /**
   * System prompt — 채널별 카피 작성 규칙을 고정 지시로 전달.
   *
   * R23-NEW-5 사용자 합의 패턴 준수 (mock 어댑터의 채널별 패턴과 동일 기준):
   *   - 쿠팡: SEO 키워드 우선 (카테고리 + 규격/색상)
   *   - 스마트스토어: 검색어 중심 + 타겟층 + 핵심 혜택
   *   - G마켓: 헤드라인 임팩트 + 가격 강조
   */
  private buildSystemPrompt(): string {
    return [
      '당신은 한국 이커머스 전문 카피라이터입니다.',
      '한국 오픈마켓 채널별 (쿠팡/스마트스토어/G마켓) 알고리즘 특성에 맞는 판매 카피를 작성합니다.',
      '',
      '채널별 카피 작성 규칙:',
      '- coupang: SEO 키워드 우선 ([카테고리키워드] {제목} [규격/색상] - {판매가}원)',
      '- smartstore: 검색어 중심 ({제목} | {타겟층} 추천 | {핵심혜택} | {판매가}원)',
      '- gmarket: 헤드라인 임팩트 ({핵심혜택} {제목} ★{타겟층}★ {판매가}원~)',
      '',
      '응답은 반드시 아래 JSON 형식으로만 작성합니다:',
      '{ "coupang": { "copy": "..." }, "smartstore": { "copy": "..." }, "gmarket": { "copy": "..." } }',
      '',
      'JSON 외의 다른 텍스트는 출력하지 않습니다. 요청에 포함된 channels 의 키만 응답에 포함합니다.',
    ].join('\n');
  }

  private buildUserPrompt(input: ChannelVariantBuildInput, channels: SalesChannelCode[]): string {
    const target = input.targetAudience ?? '반려동물 보호자';
    const categoryToken = input.categoryPath?.[input.categoryPath.length - 1] ?? '';
    const descSnippet = (input.description ?? '').slice(0, 500);

    return [
      `상품 정보:`,
      `- 제목: ${input.title}`,
      `- 카테고리: ${input.categoryPath.join(' > ')} (핵심 토큰: ${categoryToken})`,
      `- 권장 판매가: ${input.recommendedSalePrice}원`,
      `- 타겟층: ${target}`,
      `- 상세 설명:`,
      descSnippet || '(설명 없음)',
      '',
      `카피를 생성할 채널 목록: ${channels.join(', ')}`,
      '',
      `위 규칙에 맞춰 JSON 형식으로 채널별 카피를 작성하세요.`,
    ].join('\n');
  }

  // ─── 응답 → ChannelVariants 조립 ─────────────────────────────────────────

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
        // LLM 응답에 해당 채널 누락 — 부분 결과로 조용히 넘기지 않고 실패시킨다
        throw new Error(
          `[OpenAI] 응답에 ${channel} 채널 카피 없음 (수신 채널: ${Object.keys(llmResponse).join(',')})`,
        );
      }

      const payload: ChannelVariantPayload = {
        copy,
        images,
        utm: this.buildUtmString(channel, input.categoryPath),
        pricing: { feeRate: CHANNEL_FEE_RATES[channel] },
        // policy.allowAds 는 mock 과 동일하게 true 고정 — 실제 광고 가능 여부 차단은 SkuAdEligibility Gate 책임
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
