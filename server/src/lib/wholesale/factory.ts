/**
 * 도매 어댑터 Factory — env 기반 mock/live 라우팅 + live 모드 env 검증.
 *
 * `WHOLESALE_ADAPTER_MODE` (env, default `mock`):
 *   - `mock`: Mock fixture 어댑터 반환 (`./mock.ts`).
 *   - `live`: 실 API 어댑터 반환 (`./domeggook.ts`/`./ownerclan.ts`) + 플랫폼별 credentials env 필수.
 *
 * **fail-fast 정책**: live 모드 + credentials 누락 시 어댑터 생성 자체를 거부(throw). 운영 부팅 단계에서
 * 즉시 결함 visible — 라우트 호출 시점이 아니라 어댑터 생성 시점 차단(소싱 run 도중 부분 실패 회피).
 *
 * **R29 Phase 2.7.7 (송민호 be-api-developer, 2026-05-25)**:
 *   - Live 어댑터는 `BaseWholesaleSourcingAdapter` 상속 — Circuit Breaker + Retry + Rate Limit.
 *   - 어댑터 생성자 = `(AdapterCredentials, FastifyBaseLogger)` 2 인자.
 *   - `log` 인자 = optional (caller 영향 0). 부재 시 pino default instance 생성.
 *
 * **장기적 설계 의도**:
 *   - `getWholesaleAdapter(platform)` 시그니처 = 기존 caller 호환. 신규 caller 는 log 명시 권장.
 *   - 신규 플랫폼(예: 1688) 추가 시 본 factory switch 한 곳만 갱신 + 새 어댑터 파일.
 *   - 실 호출이 막혀있는 상태에서도 mock 회귀가 보호되도록, `getMode()` 헬퍼로 테스트가 모드를 인스펙트 가능.
 */
import type { FastifyBaseLogger } from 'fastify';
import { pino } from 'pino';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import type { WholesaleAdapter, WholesaleAdapterMode } from './types.js';
import { ADAPTER_ENV } from './types.js';
import { MockDomeggookAdapter, MockOwnerclanAdapter } from './mock.js';
import { DomeggookAdapter } from './domeggook.js';
import { OwnerclanAdapter } from './ownerclan.js';

const VALID_MODES: WholesaleAdapterMode[] = ['mock', 'live'];

/** Fastify pino logger default instance — caller 가 log 인자 미전달 시 fallback. */
let _defaultLog: FastifyBaseLogger | null = null;
function getDefaultLog(): FastifyBaseLogger {
  if (!_defaultLog) {
    _defaultLog = pino({ level: process.env.LOG_LEVEL ?? 'info' }) as unknown as FastifyBaseLogger;
  }
  return _defaultLog;
}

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
 * @param log Fastify base logger (선택). 부재 시 pino default instance.
 * @returns 어댑터 인스턴스. mock 모드 = fixture, live 모드 = 실 API 호출 (Circuit Breaker 적용).
 * @throws live 모드에서 플랫폼별 credentials 누락 시.
 * @throws 지원하지 않는 platform 일 때.
 */
export function getWholesaleAdapter(
  platform: SourcePlatformCode,
  log?: FastifyBaseLogger,
): WholesaleAdapter {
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
  const adapterLog = log ?? getDefaultLog();

  switch (platform) {
    case 'DOMEGGOOK': {
      // petshop 사본 정합: `WHOLESALE_DOMEGGOOK_API_KEY` (Bearer)
      const apiKey = process.env.WHOLESALE_DOMEGGOOK_API_KEY;
      if (!apiKey) {
        throw new Error(
          'WHOLESALE_ADAPTER_MODE=live 이지만 WHOLESALE_DOMEGGOOK_API_KEY 가 미설정 — 부팅 거부 (PRD §18, 금지사항 #5)',
        );
      }
      return new DomeggookAdapter(
        {
          platform: 'DOMEGGOOK',
          apiKey,
          baseUrl: ADAPTER_ENV.DOMEGGOOK_BASE_URL,
          authType: 'query',
          rateLimit: 60,
        },
        adapterLog,
      );
    }
    case 'OWNERCLAN': {
      // petshop 사본 정합 (정정 2026-05-21): JWT only (ID/PW + /auth → token). API key 발급 없음.
      const username = process.env.WHOLESALE_OWNERCLAN_USERNAME;
      const password = process.env.WHOLESALE_OWNERCLAN_PASSWORD;
      if (!username || !password) {
        throw new Error(
          'WHOLESALE_ADAPTER_MODE=live 이지만 WHOLESALE_OWNERCLAN_USERNAME/PASSWORD 가 미설정 — 부팅 거부 (PRD §18, 금지사항 #5)',
        );
      }
      const authMode = ADAPTER_ENV.OWNERCLAN_AUTH_MODE;
      // petshop 사본 정합 = baseUrl 단일 (sandbox 시점 별도 endpoint 갱신 = 별 의제, T-30~T-7).
      const baseUrl = ADAPTER_ENV.OWNERCLAN_BASE_URL;
      const authUrl =
        authMode === 'sandbox'
          ? ADAPTER_ENV.OWNERCLAN_AUTH_URL_SANDBOX
          : ADAPTER_ENV.OWNERCLAN_AUTH_URL_PRODUCTION;
      return new OwnerclanAdapter(
        {
          platform: 'OWNERCLAN',
          username,
          password,
          baseUrl,
          authUrl,
          authType: 'jwt',
          service: ADAPTER_ENV.OWNERCLAN_SERVICE,
          userType: ADAPTER_ENV.OWNERCLAN_USER_TYPE,
          rateLimit: 30,
        },
        adapterLog,
      );
    }
    default:
      throw new Error(`지원하지 않는 도매 플랫폼: ${platform}`);
  }
}
