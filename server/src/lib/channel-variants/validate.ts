/**
 * channelVariants 검증 SSoT (R29 Step 2-B-1 — 송민호 API 개발자).
 *
 * **추출 사유**: 기존 `server/src/test/petshop-mock/index.ts` 의 `validateChannelVariants` 가
 * test 디렉토리에 있어 production 라우트 코드가 import 못함 → drift 위험. 본 모듈로 추출하여
 * (a) `server/src/routes/candidates.ts` PATCH `/channel-variants` 라우트 + (b) mock petshop
 * 양쪽이 동일 SSoT 사용 (drift 0 보장).
 *
 * **8 에러 코드 SSoT** (`petshop 사본/server/src/routes/admin/import/pipeline/19-channel-variants.ts`
 *  도 1:1 정합 — petshop 측은 별 리포 영속, 본 모듈은 CIG OS 영속, 인용 기반 동기 갱신 의무):
 *   - UNKNOWN_CHANNEL_KEY            : 화이트리스트 외 채널 키
 *   - COPY_MISSING                   : channel payload 가 객체 아님
 *   - COPY_INVALID                   : copy 누락/공백
 *   - IMAGES_MISSING                 : images 배열 아님 또는 비공백 string 아님
 *   - UTM_MISSING                    : utm 누락/공백
 *   - PRICING_MISSING                : pricing 누락 또는 feeRate 누락
 *   - PRICING_FEE_RATE_OUT_OF_RANGE  : feeRate ∉ [0, 0.2]
 *   - POLICY_MISSING                 : policy.allowAds 가 boolean 아님
 *
 * **자기합리화 회피**: "라우트는 Zod 만으로 OK" 차단 — Zod strict 시 5축 누락/feeRate 초과 케이스가
 * 400 SCHEMA_FIELD_INVALID 로 응답되어 8 에러 코드 분기 손실. validateChannelVariants 는
 * 비즈니스 분류 책임 (mock + petshop pipeline 19 정합).
 *
 * 입력: 임의 unknown (Zod passthrough 통과 후 원본).
 *   undefined/null/빈 객체 → 검증 skip (회귀 0 — channelVariants 미설정 동등 의미).
 * 반환: { valid: boolean, errors: ChannelVariantError[] }.
 *   valid=true ⇔ errors=[] 보장. 위반 시 모든 오류 누적 (운영자 일괄 수정 도움).
 */
import type { SalesChannelCode } from '@shared/types/connector-contract.js';
import { CHANNEL_FEE_RATES } from '@shared/types/connector-contract.js';

/** 화이트리스트 — shared/types 의 SalesChannelCode 와 1:1 정합 (CHANNEL_FEE_RATES 키 도출). */
export const ALLOWED_CHANNEL_KEYS = Object.keys(CHANNEL_FEE_RATES) as readonly SalesChannelCode[];

/** feeRate 허용 범위 (Phase A1 SSoT — 0 ~ 20%). */
export const FEE_RATE_MIN = 0;
export const FEE_RATE_MAX = 0.2;

/** 8 에러 코드 사전 — petshop pipeline 19 / mock validateChannelVariants 와 1:1. */
export type ChannelVariantErrorCode =
  | 'UNKNOWN_CHANNEL_KEY'
  | 'COPY_MISSING'
  | 'COPY_INVALID'
  | 'IMAGES_MISSING'
  | 'UTM_MISSING'
  | 'PRICING_MISSING'
  | 'PRICING_FEE_RATE_OUT_OF_RANGE'
  | 'POLICY_MISSING';

export interface ChannelVariantError {
  code: ChannelVariantErrorCode;
  message: string;
  /** 위반 채널 키 — UNKNOWN_CHANNEL_KEY 시 화이트리스트 외 원본 키, 그 외는 'coupang'/'smartstore'/'gmarket'. */
  channel?: string;
}

export interface ValidateResult {
  valid: boolean;
  errors: ChannelVariantError[];
}

/**
 * channelVariants 검증 — 단일 ProductDraft / SourcingCandidate.product 의 channelVariants 필드 검사.
 *
 * 책임 분리:
 *   - 본 모듈: 비즈니스 검증 (8 에러 코드 분류).
 *   - Zod 스키마: 형식 sanity (passthrough).
 *
 * **자기합리화 회피**: "feeRate 누락은 PRICING_FEE_RATE_OUT_OF_RANGE 로 분류" 차단 —
 *   pricing 객체 자체가 5축 필수이므로 feeRate 누락은 PRICING_MISSING (정상 경로의 정합 결함).
 */
export function validateChannelVariants(channelVariants: unknown): ValidateResult {
  const errors: ChannelVariantError[] = [];

  // 객체 타입 보장 — 배열/string/number 등 거부.
  if (
    channelVariants === undefined ||
    channelVariants === null ||
    typeof channelVariants !== 'object' ||
    Array.isArray(channelVariants)
  ) {
    if (channelVariants === undefined || channelVariants === null) {
      // 미설정 — 검증 skip (회귀 0).
      return { valid: true, errors: [] };
    }
    return {
      valid: false,
      errors: [
        {
          code: 'UNKNOWN_CHANNEL_KEY',
          message: 'channelVariants must be an object map of channel → payload',
        },
      ],
    };
  }

  const cv = channelVariants as Record<string, unknown>;
  const keys = Object.keys(cv);

  // 빈 객체 — 검증 skip (channelVariants 미설정 동등 의미).
  if (keys.length === 0) {
    return { valid: true, errors: [] };
  }

  for (const key of keys) {
    // 화이트리스트 검증
    if (!(ALLOWED_CHANNEL_KEYS as readonly string[]).includes(key)) {
      errors.push({
        code: 'UNKNOWN_CHANNEL_KEY',
        message: `channel key '${key}' is not allowed. allowed: ${ALLOWED_CHANNEL_KEYS.join('/')}`,
        channel: key,
      });
      continue;
    }

    const ch = key as SalesChannelCode;
    const payload = cv[key];
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      errors.push({
        code: 'COPY_MISSING',
        message: `${ch} payload must be an object`,
        channel: ch,
      });
      continue;
    }
    const p = payload as Record<string, unknown>;

    // 5축 ① copy
    if (typeof p.copy !== 'string' || (p.copy as string).trim().length === 0) {
      errors.push({ code: 'COPY_INVALID', message: `${ch}.copy must be a non-empty string`, channel: ch });
    }

    // 5축 ② images
    if (!Array.isArray(p.images)) {
      errors.push({ code: 'IMAGES_MISSING', message: `${ch}.images must be an array of URL strings`, channel: ch });
    } else {
      const invalidImg = (p.images as unknown[]).find(
        (u) => typeof u !== 'string' || (u as string).trim().length === 0,
      );
      if (invalidImg !== undefined) {
        errors.push({ code: 'IMAGES_MISSING', message: `${ch}.images contains non-string or empty value`, channel: ch });
      }
    }

    // 5축 ③ utm
    if (typeof p.utm !== 'string' || (p.utm as string).trim().length === 0) {
      errors.push({ code: 'UTM_MISSING', message: `${ch}.utm must be a non-empty string`, channel: ch });
    }

    // 5축 ④ pricing
    const pricing = p.pricing as Record<string, unknown> | undefined;
    if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing)) {
      errors.push({ code: 'PRICING_MISSING', message: `${ch}.pricing required`, channel: ch });
    } else {
      const feeRate = pricing.feeRate;
      if (typeof feeRate !== 'number' || Number.isNaN(feeRate)) {
        errors.push({ code: 'PRICING_MISSING', message: `${ch}.pricing.feeRate (number) required`, channel: ch });
      } else if (feeRate < FEE_RATE_MIN || feeRate > FEE_RATE_MAX) {
        errors.push({
          code: 'PRICING_FEE_RATE_OUT_OF_RANGE',
          message: `${ch}.pricing.feeRate ${feeRate} out of range [${FEE_RATE_MIN}, ${FEE_RATE_MAX}]`,
          channel: ch,
        });
      }
    }

    // 5축 ⑤ policy
    const policy = p.policy as Record<string, unknown> | undefined;
    if (
      !policy ||
      typeof policy !== 'object' ||
      Array.isArray(policy) ||
      typeof policy.allowAds !== 'boolean'
    ) {
      errors.push({ code: 'POLICY_MISSING', message: `${ch}.policy.allowAds (boolean) required`, channel: ch });
    }
  }

  return { valid: errors.length === 0, errors };
}
