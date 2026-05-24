/**
 * Wholesale 어댑터 진입점 — 외부에서는 본 barrel 만 import 한다.
 *
 *   import { getWholesaleAdapter, type WholesaleRawProduct } from '../lib/wholesale/index.js';
 *
 * 내부 분리:
 *   - `./types.ts`     공용 타입 (WholesaleAdapter / WholesaleRawProduct / WholesaleSearchQuery)
 *   - `./mock.ts`      Mock fixture 어댑터 (MVP 기본)
 *   - `./domeggook.ts` 도매매 Live 어댑터 스켈레톤 (실 호출 TODO)
 *   - `./ownerclan.ts` 오너클랜 Live 어댑터 스켈레톤
 *   - `./factory.ts`   env 기반 라우팅 + live 모드 API_KEY 검증
 */
export type {
  ImageRightsStatus,
  WholesaleAdapter,
  WholesaleAdapterMode,
  WholesaleRawOption,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './types.js';
export { MockDomeggookAdapter, MockOwnerclanAdapter } from './mock.js';
export { DomeggookAdapter } from './domeggook.js';
export { OwnerclanAdapter } from './ownerclan.js';
export { getWholesaleAdapter, getWholesaleAdapterMode } from './factory.js';
// R29 Phase 2.7.2~2.7.6 (송민호, 2026-05-25) — wholesale infrastructure 통합.
export {
  ADAPTER_ENV,
  CircuitOpenError,
  type AdapterCredentials,
  type CircuitState,
} from './types.js';
export { BaseWholesaleSourcingAdapter } from './base-adapter.js';
// R14-4 NEW-2 (2026-05-24, 김태훈) — Multi-supplier 통합 검색.
export {
  multiSupplierSearch,
  computeGroupHash,
  type MultiSupplierQuery,
  type MultiSupplierResult,
  type AlternativeSupplier,
  type DeduplicateMethod,
  type ImageSimilarityProbe,
} from './multi-supplier.js';
