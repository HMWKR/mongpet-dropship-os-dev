/**
 * Saturation 어댑터 진입점 — 외부에서는 본 barrel 만 import 한다.
 *
 *   import { getSaturationAdapter, type SaturationResult } from '../lib/saturation/index.js';
 *
 * 내부 분리:
 *   - `./types.ts`           공용 타입 (SaturationAdapter / SaturationResult / EntryStrategy / classifyStrategy)
 *   - `./mock.ts`            Mock 어댑터 (MVP 기본)
 *   - `./naver-shopping.ts`  네이버 쇼핑 Live 어댑터 스켈레톤 (실 호출 TODO)
 *   - `./factory.ts`         env 기반 라우팅 + live 모드 env 검증
 */
export type {
  EntryStrategy,
  SaturationAdapter,
  SaturationAdapterMode,
  SaturationInput,
  SaturationResult,
  SaturationSource,
} from './types.js';
export { classifyStrategy } from './types.js';
export { MockSaturationAdapter } from './mock.js';
export {
  NaverShoppingSaturationAdapter,
  type NaverShoppingConfig,
} from './naver-shopping.js';
export { getSaturationAdapter, getSaturationAdapterMode } from './factory.js';
