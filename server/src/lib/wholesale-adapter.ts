/**
 * @deprecated 본 모듈은 `./wholesale/` 디렉토리로 분리됐다. 새 코드는 `./wholesale/index.js` 를 import 한다.
 *
 * 본 파일은 **이전 import path 호환용 re-export shim** 으로만 유지된다. 회귀 위험 0(외부 사용 시그니처
 * 무변경) + 점진적 마이그레이션 허용. 사용처 0 인 것이 확인되면 다음 PR 에서 삭제.
 *
 * 신규 사용처:
 *   import { getWholesaleAdapter, type WholesaleRawProduct } from '../lib/wholesale/index.js';
 *
 * 변경 사유:
 *   1) live 어댑터(domeggook/ownerclan) 인터페이스 + 매핑 스켈레톤 추가로 단일 파일이 비대화.
 *   2) factory 의 env 분기(`WHOLESALE_ADAPTER_MODE=mock|live`) + API_KEY fail-fast 검증을 한 곳에 집중.
 *   3) 신규 플랫폼 추가 시 factory + 새 파일 1개만 — 본 파일은 손대지 않게.
 *
 * 본 shim 은 `createWholesaleAdapter(platform)` 라는 기존 이름을 `getWholesaleAdapter` 로 위임하여
 * 사용처가 그대로 동작하게 한다.
 */
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import { getWholesaleAdapter as _getWholesaleAdapter } from './wholesale/index.js';

export type {
  WholesaleAdapter,
  WholesaleAdapterMode,
  WholesaleRawOption,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './wholesale/index.js';
export { MockDomeggookAdapter, MockOwnerclanAdapter } from './wholesale/index.js';
export { getWholesaleAdapter, getWholesaleAdapterMode } from './wholesale/index.js';

/**
 * @deprecated `getWholesaleAdapter` 로 명칭 통일. 동작 동일.
 */
export function createWholesaleAdapter(platform: SourcePlatformCode) {
  return _getWholesaleAdapter(platform);
}
