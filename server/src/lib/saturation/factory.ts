/**
 * Saturation 어댑터 Factory — env 기반 mock/live 라우팅 + live 모드 env 검증.
 *
 * **R14-4 NEW-6 (2026-05-24, 김태훈)**.
 *
 * `SATURATION_ADAPTER_MODE` (env, default `mock`):
 *   - `mock`: MockSaturationAdapter 반환 (`./mock.ts`).
 *   - `live`: NaverShoppingSaturationAdapter 반환 + `NAVER_SHOPPING_CLIENT_ID`/`CLIENT_SECRET` env 필수.
 *
 * **fail-fast 정책**: live 모드 + env 누락 시 어댑터 생성 자체를 거부(throw). 운영 부팅 단계에서 누락이
 * 즉시 드러나도록 — 라우트 호출 시점이 아니라 어댑터 생성 시점에 차단.
 *
 * **wholesale/factory.ts 정합 패턴** — 동일 SSoT.
 */
import type { SaturationAdapter, SaturationAdapterMode } from './types.js';
import { MockSaturationAdapter } from './mock.js';
import { NaverShoppingSaturationAdapter } from './naver-shopping.js';

const VALID_MODES: SaturationAdapterMode[] = ['mock', 'live'];

/** 현재 어댑터 모드(env). 기본 `mock`. 잘못된 값은 fail-fast (mock fallback 회피). */
export function getSaturationAdapterMode(): SaturationAdapterMode {
  const raw = (process.env.SATURATION_ADAPTER_MODE ?? 'mock').toLowerCase();
  if (!VALID_MODES.includes(raw as SaturationAdapterMode)) {
    throw new Error(
      `SATURATION_ADAPTER_MODE 값이 올바르지 않음: '${process.env.SATURATION_ADAPTER_MODE}'. 허용: mock | live`,
    );
  }
  return raw as SaturationAdapterMode;
}

/**
 * Saturation 어댑터 인스턴스 반환 — opportunity-score.ts 가 호출하는 유일한 진입점.
 *
 * @returns 어댑터 인스턴스. mock 모드에서는 시뮬레이션, live 모드에서는 실 API 호출 스켈레톤(TODO).
 * @throws live 모드에서 env 누락 시.
 */
export function getSaturationAdapter(): SaturationAdapter {
  const mode = getSaturationAdapterMode();

  if (mode === 'mock') {
    return new MockSaturationAdapter();
  }

  // mode === 'live'
  const clientId = process.env.NAVER_SHOPPING_CLIENT_ID;
  const clientSecret = process.env.NAVER_SHOPPING_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      'SATURATION_ADAPTER_MODE=live 이지만 NAVER_SHOPPING_CLIENT_ID/CLIENT_SECRET 가 미설정 — 부팅 거부 (PRD §18, 금지사항 #5)',
    );
  }
  return new NaverShoppingSaturationAdapter({
    clientId,
    clientSecret,
    baseUrl: process.env.NAVER_SHOPPING_BASE_URL,
  });
}
