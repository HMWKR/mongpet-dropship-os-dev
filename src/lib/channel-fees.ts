/**
 * FE 채널 수수료 + 마진 시뮬레이션 — `shared/lib/channel-fees.ts` SSoT 의 re-export.
 *
 * **R12 (2026-05-24, 송민호)** — 본 파일은 FE 외부 import 경로 backwards-compat 만 유지.
 *   실 구현은 `shared/lib/channel-fees.ts` 로 이동(BE Opportunity Score 통합과 SSoT 공유).
 *
 * R11-3 (이서현) 의 FE 단위테스트(`src/lib/__tests__/channel-fees.test.ts`) 는 본 파일을 import 하여
 * 무회귀로 동일 모듈을 검증.
 *
 * **변경 시 정책**: 채널 수수료 / 부가세 / 시뮬레이션 수식은 본 파일이 아니라 `shared/lib/channel-fees.ts`
 * 본체를 수정. 본 파일은 export 추가/제거만.
 */
export {
  CHANNEL_FEES,
  CHANNEL_LABELS,
  VAT_RATE,
  ALL_CHANNEL_CODES,
  APPAREL_CATEGORY_TOKEN,
  getChannelFeeRate,
  inferChannelCategoryKey,
  simulateMargin,
} from '@shared/lib/channel-fees';
export type {
  ChannelCode,
  ChannelCategoryKey,
  MarginSimulationInput,
  MarginSimulationResult,
} from '@shared/lib/channel-fees';
