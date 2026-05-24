/**
 * 도매 어댑터 Factory 단위 테스트 — env 라우팅 + live 모드 fail-fast 검증.
 *
 * 회귀 가드:
 *   - mock 모드(기본/명시) → Mock 어댑터 반환, fixture 동작
 *   - live 모드 + API_KEY 누락 → throw (운영 부팅 단계 즉시 차단)
 *   - live 모드 + API_KEY 설정 → 어댑터 인스턴스화 성공 (단, search/getProduct 호출은 NOT_IMPLEMENTED throw)
 *   - 잘못된 mode → throw (fallback 으로 mock 으로 살리지 않음, fail-fast)
 *   - 지원하지 않는 platform → throw
 *
 * vi.stubEnv 사용: afterEach unstubAllEnvs 로 다른 테스트 영향 0.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getWholesaleAdapter,
  getWholesaleAdapterMode,
  MockDomeggookAdapter,
  MockOwnerclanAdapter,
  DomeggookAdapter,
  OwnerclanAdapter,
} from '../../lib/wholesale/index.js';

beforeEach(() => {
  // env 깨끗이 — 누가 미리 설정해뒀어도 본 테스트가 결정적이 되도록.
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('getWholesaleAdapterMode — env 파싱', () => {
  it('env 미설정(delete) → 기본 mock', () => {
    // vi.stubEnv 는 빈 문자열도 process.env 에 빈 문자열로 박는다 — 진짜 미설정과 다름.
    // factory 의 `?? 'mock'` 은 nullish 만 catch 하므로 진짜 미설정 시뮬레이션은 delete 필요.
    delete process.env.WHOLESALE_ADAPTER_MODE;
    expect(getWholesaleAdapterMode()).toBe('mock');
  });

  it('env 빈 문자열("") → throw (fail-fast, mock fallback 하지 않음 — 혼동 차단)', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', '');
    expect(() => getWholesaleAdapterMode()).toThrow(/올바르지 않음/);
  });

  it('mode=mock → mock', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'mock');
    expect(getWholesaleAdapterMode()).toBe('mock');
  });

  it('mode=live → live (대소문자 정규화)', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'LIVE');
    expect(getWholesaleAdapterMode()).toBe('live');
  });

  it('잘못된 mode (예: development) → throw (fail-fast)', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'development');
    expect(() => getWholesaleAdapterMode()).toThrow(/허용: mock \| live/);
  });
});

describe('getWholesaleAdapter — mock 모드', () => {
  beforeEach(() => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'mock');
  });

  it('DOMEGGOOK → MockDomeggookAdapter', () => {
    const a = getWholesaleAdapter('DOMEGGOOK');
    expect(a).toBeInstanceOf(MockDomeggookAdapter);
    expect(a.platform).toBe('DOMEGGOOK');
  });

  it('OWNERCLAN → MockOwnerclanAdapter', () => {
    const a = getWholesaleAdapter('OWNERCLAN');
    expect(a).toBeInstanceOf(MockOwnerclanAdapter);
    expect(a.platform).toBe('OWNERCLAN');
  });

  it('mock 어댑터 search() fixture 동작 (회귀 — sourcing.ts 가 의존)', async () => {
    const a = getWholesaleAdapter('DOMEGGOOK');
    const products = await a.search({});
    expect(products.length).toBeGreaterThanOrEqual(1);
    expect(products[0].platform).toBe('DOMEGGOOK');
    expect(products[0].isMock).toBe(true); // 금지사항 #5 — 실 데이터 오인 방지
  });

  it('mock 어댑터 keyword 필터', async () => {
    const a = getWholesaleAdapter('DOMEGGOOK');
    const results = await a.search({ keyword: '하네스' });
    expect(results.length).toBe(1);
    expect(results[0].title).toContain('하네스');
  });
});

describe('getWholesaleAdapter — live 모드 (credentials fail-fast, petshop 사본 정합)', () => {
  beforeEach(() => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'live');
  });

  it('DOMEGGOOK + WHOLESALE_DOMEGGOOK_API_KEY 누락 → throw', () => {
    vi.stubEnv('WHOLESALE_DOMEGGOOK_API_KEY', '');
    expect(() => getWholesaleAdapter('DOMEGGOOK')).toThrow(/WHOLESALE_DOMEGGOOK_API_KEY 가 미설정/);
  });

  it('OWNERCLAN + USERNAME 또는 PASSWORD 누락 → throw (JWT 필수)', () => {
    vi.stubEnv('WHOLESALE_OWNERCLAN_USERNAME', '');
    vi.stubEnv('WHOLESALE_OWNERCLAN_PASSWORD', '');
    expect(() => getWholesaleAdapter('OWNERCLAN')).toThrow(
      /WHOLESALE_OWNERCLAN_USERNAME\/PASSWORD/,
    );
  });

  it('DOMEGGOOK + WHOLESALE_DOMEGGOOK_API_KEY 설정 → DomeggookAdapter 인스턴스화 성공', () => {
    vi.stubEnv('WHOLESALE_DOMEGGOOK_API_KEY', 'dummy-domeggook-key-123');
    const a = getWholesaleAdapter('DOMEGGOOK');
    expect(a).toBeInstanceOf(DomeggookAdapter);
    expect(a.platform).toBe('DOMEGGOOK');
  });

  it('OWNERCLAN + USERNAME/PASSWORD 설정 → OwnerclanAdapter 인스턴스화 성공', () => {
    vi.stubEnv('WHOLESALE_OWNERCLAN_USERNAME', 'dummy-ownerclan-user');
    vi.stubEnv('WHOLESALE_OWNERCLAN_PASSWORD', 'dummy-ownerclan-pass');
    const a = getWholesaleAdapter('OWNERCLAN');
    expect(a).toBeInstanceOf(OwnerclanAdapter);
    expect(a.platform).toBe('OWNERCLAN');
  });

  // R29 Phase 2.7.5/2.7.6/2.7.11 (송민호, 2026-05-25):
  //   - DomeggookAdapter 실 fetch + OwnerclanAdapter 실 GraphQL+JWT 구현 완료.
  //   - 라이브 호출 검증 = `server/scripts/verify-wholesale-live.ts` (사용자 .env 영속 후 실 실행).
  //   - 본 factory 단위 test 영역 = 인스턴스화 + credentials fail-fast 검증만.
});

describe('getWholesaleAdapter — 입력 검증', () => {
  it('지원하지 않는 platform (mock) → throw', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'mock');
    // 타입 시스템 우회 — 런타임 검증을 단언
    expect(() => getWholesaleAdapter('UNKNOWN' as never)).toThrow(/지원하지 않는 도매 플랫폼/);
  });

  it('지원하지 않는 platform (live) → throw', () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'live');
    vi.stubEnv('DOMEGGOOK_API_KEY', 'x');
    expect(() => getWholesaleAdapter('UNKNOWN' as never)).toThrow(/지원하지 않는 도매 플랫폼/);
  });
});

describe('backwards-compat shim (wholesale-adapter.ts) — sourcing.ts 회귀 차단', () => {
  it('createWholesaleAdapter (deprecated) → getWholesaleAdapter 와 동등', async () => {
    vi.stubEnv('WHOLESALE_ADAPTER_MODE', 'mock');
    // shim 경로로 직접 import — 기존 외부 호출자 시뮬레이션
    const { createWholesaleAdapter } = await import('../../lib/wholesale-adapter.js');
    const a = createWholesaleAdapter('DOMEGGOOK');
    expect(a).toBeInstanceOf(MockDomeggookAdapter);
    expect(a.platform).toBe('DOMEGGOOK');
  });
});
