/**
 * 도매 어댑터 Factory — env 기반 mock/live 라우팅 + live 모드 env 검증.
 *
 * `WHOLESALE_ADAPTER_MODE` (env, default `mock`):
 *   - `mock`: Mock fixture 어댑터 반환 (`./mock.ts`).
 *   - `live`: 실 API 어댑터 반환 (`./domeggook.ts`/`./ownerclan.ts`) + 플랫폼별 API_KEY env 필수.
 *
 * **fail-fast 정책**: live 모드 + API_KEY 누락 시 어댑터 생성 자체를 거부(throw). 운영 부팅 단계에서 누락이
 * 즉시 드러나도록 — 라우트 호출 시점이 아니라 어댑터 생성 시점에 차단(소싱 run 도중 부분 실패 회피).
 *
 * **장기적 설계 의도**:
 *   - `getWholesaleAdapter(platform)` 시그니처가 기존 `createWholesaleAdapter(platform)` 과 의미 동치 →
 *     sourcing.ts 의 한 곳 import 만 갱신하면 됨. 회귀 위험 최소.
 *   - 신규 플랫폼(예: 1688) 추가 시 본 factory switch 한 곳만 갱신 + 새 어댑터 파일.
 *   - 실 호출이 막혀있는 상태에서도 mock 회귀가 보호되도록, `getMode()` 헬퍼로 테스트가 모드를 인스펙트 가능.
 */
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import type { WholesaleAdapter, WholesaleAdapterMode } from './types.js';
import { MockDomeggookAdapter, MockOwnerclanAdapter } from './mock.js';
import { DomeggookAdapter } from './domeggook.js';
import { OwnerclanAdapter } from './ownerclan.js';

const VALID_MODES: WholesaleAdapterMode[] = ['mock', 'live'];

/** 현재 어댑터 모드(env). 기본 `mock`. 잘못된 값은 무효 → mock fallback 대신 fail-fast(혼동 차단). */
export function getWholesaleAdapterMode(): WholesaleAdapterMode {
  const raw = (process.env.WHOLESALE_ADAPTER_MODE ?? 'mock').toLowerCase();
  if (!VALID_MODES.includes(raw as WholesaleAdapterMode)) {
    throw new Error(
      `WHOLESALE_ADAPTER_MODE 값이 올바르지 않음: '${process.env.WHOLESALE_ADAPTER_MODE}'. 허용: mock | live`,
    );
  }
  return raw as WholesaleAdapterMode;
}

/**
 * 플랫폼별 도매 어댑터 인스턴스 반환 — sourcing.ts 가 호출하는 유일한 진입점.
 *
 * @param platform 'DOMEGGOOK' | 'OWNERCLAN' (18 lock #2, 1차 도매 소스)
 * @returns 어댑터 인스턴스. mock 모드에서는 fixture, live 모드에서는 실 API 호출 스켈레톤(TODO).
 * @throws live 모드에서 플랫폼별 API_KEY 누락 시.
 * @throws 지원하지 않는 platform 일 때.
 */
export function getWholesaleAdapter(platform: SourcePlatformCode): WholesaleAdapter {
  const mode = getWholesaleAdapterMode();

  if (mode === 'mock') {
    switch (platform) {
      case 'DOMEGGOOK':
        return new MockDomeggookAdapter();
      case 'OWNERCLAN':
        return new MockOwnerclanAdapter();
      default:
        throw new Error(`지원하지 않는 도매 플랫폼: ${platform} (1차 = 도매매/오너클랜, 18 lock #2)`);
    }
  }

  // mode === 'live'
  switch (platform) {
    case 'DOMEGGOOK': {
      const apiKey = process.env.DOMEGGOOK_API_KEY;
      if (!apiKey) {
        throw new Error(
          'WHOLESALE_ADAPTER_MODE=live 이지만 DOMEGGOOK_API_KEY 가 미설정 — 부팅 거부 (PRD §18, 금지사항 #5)',
        );
      }
      return new DomeggookAdapter({
        apiKey,
        baseUrl: process.env.DOMEGGOOK_BASE_URL,
      });
    }
    case 'OWNERCLAN': {
      const apiKey = process.env.OWNERCLAN_API_KEY;
      if (!apiKey) {
        throw new Error(
          'WHOLESALE_ADAPTER_MODE=live 이지만 OWNERCLAN_API_KEY 가 미설정 — 부팅 거부 (PRD §18, 금지사항 #5)',
        );
      }
      return new OwnerclanAdapter({
        apiKey,
        baseUrl: process.env.OWNERCLAN_BASE_URL,
      });
    }
    default:
      throw new Error(`지원하지 않는 도매 플랫폼: ${platform}`);
  }
}
