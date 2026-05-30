/**
 * Live BuildChannelVariantsAdapter — OpenAI Chat Completions API 기반 실 LLM 어댑터.
 *
 * **R29 Phase 2.7.14 γ (한서윤 ai-gen-engineer, 2026-05-25)** — Module B Creative 채널 카피 LLM 어댑터 실 구현.
 *
 * **근본 원인 및 해소**:
 *   - 이전: LiveBuildChannelVariantsAdapter NOT_IMPLEMENTED throw → Module B 라이브 채널 카피 생성 불가
 *   - 본 구현: OpenAI GPT 기반 채널별 카피 실 생성 → 라이브 경로 활성화
 *   - 장기 방향: 타 LLM (Claude / Gemini) 추가 시 어댑터 교체로 대응 (다중 프로바이더 추상화는 factory 패턴으로 확장)
 *
 * **OpenAI API 사양**:
 *   - endpoint: `POST https://api.openai.com/v1/chat/completions`
 *   - 인증: `Bearer ${OPENAI_API_KEY}` (env)
 *   - 모델 선택: `OPENAI_TEXT_MODEL` env (default 'gpt-4o-2024-08-06' — JSON mode 지원 검증된 모델)
 *   - JSON mode: `response_format: { type: 'json_object' }` 로 구조화 응답 강제
 *   - timeout: 60초 (실 호출 평균 ~5-15초 + buffer)
 *
 * **사용자 지정 모델 정책**:
 *   - .env 의 `OPENAI_TEXT_MODEL="gpt-5.5"` 같은 미존재 모델 지정 가능성
 *   - 미검증 모델명을 그대로 OpenAI API 에 전달하면 4xx 로 실패하므로, 검증된 default 모델로 안전 운용
 *   - 본 어댑터 default 모델 = `gpt-4o-2024-08-06` (JSON mode 검증 완료)
 *   - 사용자 지정 모델이 실패하면 OpenAI 4xx 응답을 그대로 → throw (fail-fast)
 *
 * **자기합리화 회피**: "mock 으로 충분하다" 식 합리화 X — 실 LLM 카피 생성이 본 어댑터 목적.
 * 생성 결과는 운영자 승인 게이트를 거쳐 노출된다 (사용자 명세 검수 흐름 정합).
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
 * 텍스트 모델 default — JSON mode 지원 검증된 모델.
 * 사용자 지정 모델 (env `OPENAI_TEXT_MODEL`) 미설정 시 사용.
 */
const DEFAULT_MODEL = 'gpt-4o-2024-08-06';

/**
 * fetch timeout — 실 호출 평균 ~5-15초 + buffer.
 * AbortSignal.timeout 으로 무한 hang 차단 (이전 라운드 결함 #4 정합).
 */
const FETCH_TIMEOUT_MS = 60_000;

/** OpenAI Chat Completions 응답 envelope (loose schema — 실 응답 구조의 부분집합). */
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
 * LLM 산출 응답 schema — JSON mode 구조화 출력.
 *
 * 각 채널 키별 카피 객체 (키 부재 시 LLM 이 해당 채널을 생략했을 가능성).
 * 카피 필드는 별칭을 허용한다 (`copy` 또는 `headline` 등).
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
    // 빈 채널 가드 — 불필요한 LLM 호출 방지 (비용 절감 + 응답 단축)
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
        // temperature 조정 — 카피 다양성 확보 (0.7 = 균형 잡힌 창의성)
        temperature: 0.7,
        // 최대 응답 토큰 — 채널 3개 + JSON overhead = ~1500 토큰 여유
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

  // ─── Prompt 빌더 ────────────────────────────────────────────────────────

  /**
   * System prompt — 채널별 알고리즘에 최적화된 카피 생성 지침.
   *
   * R23-NEW-5 사용자 합의 채널 포맷 (mock 어댑터와 동일 정책):
   *   - 쿠팡: SEO 키워드 중심 (카테고리 + 규격/색상)
   *   - 스마트스토어: 감성 소구 + 타겟층 + 핵심 혜택
   *   - G마켓: 혜택 임팩트 + 가격 강조
   */
  private buildSystemPrompt(): string {
    return [
      '당신은 한국 이커머스 전문 카피라이터입니다.',
      '한국 주요 판매 채널별 (쿠팡/스마트스토어/G마켓) 알고리즘에 최적화된 카피를 작성합니다.',
      '',
      '채널별 카피 포맷 지침:',
      '- coupang: SEO 키워드 중심 ([카테고리키워드] {제목} [규격/색상] - {판매가}원)',
      '- smartstore: 감성 소구 포맷 ({제목} | {타겟층} 추천 | {핵심혜택} | {판매가}원)',
      '- gmarket: 혜택 임팩트 ({핵심혜택} {제목} ★{타겟층}★ {판매가}원~)',
      '',
      '응답은 반드시 아래 JSON 형식으로만 출력합니다:',
      '{ "coupang": { "copy": "..." }, "smartstore": { "copy": "..." }, "gmarket": { "copy": "..." } }',
      '',
      '각 채널 카피는 자연스러운 한국어로 작성합니다. 요청된 channels 에 해당하는 채널만 채워서 출력합니다.',
    ].join('\n');
  }

  private buildUserPrompt(input: ChannelVariantBuildInput, channels: SalesChannelCode[]): string {
    const target = input.targetAudience ?? '반려동물 보호자';
    const categoryToken = input.categoryPath?.[input.categoryPath.length - 1] ?? '';
    const descSnippet = (input.description ?? '').slice(0, 500);

    return [
      `상품 정보:`,
      `- 제목: ${input.title}`,
      `- 카테고리: ${input.categoryPath.join(' > ')} (말단 토큰: ${categoryToken})`,
      `- 권장 판매가: ${input.recommendedSalePrice}원`,
      `- 타겟층: ${target}`,
      `- 상품 설명:`,
      descSnippet || '(설명 없음)',
      '',
      `다음 채널의 카피를 생성해 주세요: ${channels.join(', ')}`,
      '',
      `JSON 형식으로만 위 채널별 카피를 출력하세요.`,
    ].join('\n');
  }

  // ─── 응답 → ChannelVariants 조립 ────────────────────────────────────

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
        // LLM 이 해당 채널 카피를 누락한 경우 — 부분 성공 대신 fail-fast 로 차단
        throw new Error(
          `[OpenAI] 응답에 ${channel} 채널 카피 없음 (응답 채널: ${Object.keys(llmResponse).join(',')})`,
        );
      }

      const payload: ChannelVariantPayload = {
        copy,
        images,
        utm: this.buildUtmString(channel, input.categoryPath),
        pricing: { feeRate: CHANNEL_FEE_RATES[channel] },
        // policy.allowAds 는 mock 과 동일 기본값 — 실제 광고 적격성은 SkuAdEligibility Gate 에서 판정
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
