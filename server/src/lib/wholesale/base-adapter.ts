/**
 * 도매 sourcing 어댑터 베이스 — Circuit Breaker + Retry + Rate Limit 공통 인프라.
 *
 * R29 Phase 2.7.3 (송민호 be-api-developer, 2026-05-25).
 *
 * **petshop 사본 정합**: `petshop - 복사본/server/src/lib/wholesale/base-adapter.ts` (588줄) 의 인프라를
 *   *sourcing 도메인* (search / getProduct) 으로 단순화. 발주 영역 (dispatch / tracking / inventory)
 *   제외 — CIG OS scope 정합 (PRD §1.1: CIG OS = 분점 기획실, 발주는 petshop).
 *
 * **자식 어댑터 구현 의무 (Template Method)**:
 *   - executeSearch(query): Promise<WholesaleRawProduct[]>
 *   - executeGetProduct(sourceProductId): Promise<WholesaleRawProduct | null>
 *   - (Optional) executeHealthCheck(): Promise<boolean>
 *
 * **공통 메서드 (BaseWholesaleSourcingAdapter)**:
 *   - search / getProduct: Circuit Breaker + Retry + Rate Limit 래핑
 *   - healthCheck / getCircuitState
 *
 * **Circuit Breaker 머신**:
 *   CLOSED → 5분 내 3건 실패 → OPEN (30분) → HALF_OPEN (1건 probe) → CLOSED 복귀 또는 OPEN 재개
 *
 * **Retry 정책** (429 / 5xx / network only — 4xx 즉시 throw):
 *   1s → 2s → 4s exponential. 4회차 즉시 throw.
 */

import type { FastifyBaseLogger } from 'fastify';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import {
  ADAPTER_ENV,
  CircuitOpenError,
  type AdapterCredentials,
  type CircuitState,
  type WholesaleAdapter,
  type WholesaleRawProduct,
  type WholesaleSearchQuery,
} from './types.js';

/** Retry 지연 (ms) — 1s / 2s / 4s. 4회차부터 throw. */
const RETRY_DELAYS_MS = [1_000, 2_000, 4_000];

/**
 * Circuit Breaker 상태 객체 — 어댑터 인스턴스 내부에 보유.
 *
 * 인스턴스 재생성 시 상태 초기화 — Phase 2.7.7 factory 가 인스턴스 캐싱 의무.
 */
interface CircuitBreaker {
  state: CircuitState;
  failureCount: number;
  /** 첫 실패 시각 (5분 윈도우 시작). */
  firstFailureAt: Date | null;
  /** OPEN 진입 시각 (30분 만료 계산). */
  openedAt: Date | null;
  /** HALF_OPEN probe 진행 중 flag. */
  probing: boolean;
}

/**
 * Sourcing 어댑터 베이스 — DomeggookAdapter / OwnerclanAdapter 상속.
 *
 * MockDomeggookAdapter / MockOwnerclanAdapter 는 BaseMockAdapter (mock.ts) 와 별도 — Circuit Breaker
 * 무관 (즉시 fixture 반환). live 어댑터만 본 base 상속.
 */
export abstract class BaseWholesaleSourcingAdapter implements WholesaleAdapter {
  public abstract readonly platform: SourcePlatformCode;

  protected readonly credentials: AdapterCredentials;
  protected readonly log: FastifyBaseLogger;

  private readonly circuit: CircuitBreaker = {
    state: 'CLOSED',
    failureCount: 0,
    firstFailureAt: null,
    openedAt: null,
    probing: false,
  };

  /** Rate limit 추적 — 응답 헤더에서 갱신. default credentials.rateLimit (없으면 60/min). */
  private rateLimitRemaining: number;

  constructor(credentials: AdapterCredentials, log: FastifyBaseLogger) {
    this.credentials = credentials;
    this.log = log;
    this.rateLimitRemaining = credentials.rateLimit ?? 60;
  }

  // ─── 추상 메서드 (자식 구현 의무) ────────────────────────────────────────────

  /**
   * 실 HTTP 검색 호출 — 자식이 구현.
   *
   * 도매꾹: `GET {baseUrl}?mode=getItemList&kw=...&market=supply&om=json` + 응답 매핑.
   * 오너클랜: GraphQL `query allItems(...)` + 응답 매핑.
   *
   * @throws 4xx (즉시) / 5xx / network — base 가 Retry/Circuit 적용
   */
  protected abstract executeSearch(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]>;

  /**
   * 실 HTTP 단일 상품 조회 — 자식이 구현.
   *
   * 도매꾹: `GET {baseUrl}?mode=getItemView&no=...&om=json`.
   * 오너클랜: GraphQL `query item(key: ID!)`.
   *
   * @returns WholesaleRawProduct 또는 null (대상 미존재)
   */
  protected abstract executeGetProduct(
    sourceProductId: string,
  ): Promise<WholesaleRawProduct | null>;

  /**
   * 헬스체크 — 자식이 구현 (Optional, default true).
   *
   * 도매꾹: base URL ping 또는 trivial query.
   * 오너클랜: GraphQL `query { __typename }`.
   */
  protected executeHealthCheck(): Promise<boolean> {
    return Promise.resolve(true);
  }

  // ─── 공통 메서드 (WholesaleAdapter 인터페이스 구현) ──────────────────────────

  public async search(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    this.checkCircuit();
    try {
      const result = await this.executeWithRetry(() => this.executeSearch(query), 'search');
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  public async getProduct(sourceProductId: string): Promise<WholesaleRawProduct | null> {
    this.checkCircuit();
    try {
      const result = await this.executeWithRetry(
        () => this.executeGetProduct(sourceProductId),
        'getProduct',
      );
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      return await this.executeHealthCheck();
    } catch (err) {
      this.log.warn({ platform: this.platform, err }, 'healthCheck 실패');
      return false;
    }
  }

  public getCircuitState(): CircuitState {
    // OPEN 만료 → HALF_OPEN 자동 전이 (lazy).
    if (this.circuit.state === 'OPEN' && this.circuit.openedAt) {
      const elapsed = Date.now() - this.circuit.openedAt.getTime();
      if (elapsed >= ADAPTER_ENV.CIRCUIT_OPEN_DURATION_MS) {
        this.circuit.state = 'HALF_OPEN';
        this.circuit.probing = false;
        this.log.info(
          { platform: this.platform },
          'Circuit Breaker OPEN → HALF_OPEN 전이 (30분 만료)',
        );
      }
    }
    return this.circuit.state;
  }

  // ─── 보호 헬퍼 (자식 활용) ────────────────────────────────────────────────────

  /**
   * 응답 body 안전 파싱 — JSON parse 실패해도 throw 안 함.
   *
   * Content-Type 분기: `application/json` → json, 그 외 → text.
   */
  protected async safeParseBody(response: Response): Promise<unknown> {
    const contentType = response.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        return await response.json();
      } catch {
        return null;
      }
    }
    try {
      return await response.text();
    } catch {
      return null;
    }
  }

  /**
   * Rate limit 응답 헤더 기반 갱신 — 임계 10% 미만 시 log.warn.
   */
  protected updateRateLimit(response: Response): void {
    const remaining = response.headers.get('X-RateLimit-Remaining');
    if (remaining) {
      this.rateLimitRemaining = Number(remaining);
    }
    const threshold = (this.credentials.rateLimit ?? 60) * 0.1;
    if (this.rateLimitRemaining > 0 && this.rateLimitRemaining < threshold) {
      this.log.warn(
        { platform: this.platform, remaining: this.rateLimitRemaining },
        'Rate limit 10% 미만 — 일시 폴백 필요',
      );
    }
  }

  // ─── Circuit Breaker 내부 로직 ────────────────────────────────────────────────

  /**
   * Circuit Breaker 상태 검증 — OPEN throw / HALF_OPEN probe 1건 허용.
   */
  private checkCircuit(): void {
    const state = this.getCircuitState();
    if (state === 'OPEN') {
      const elapsed = this.circuit.openedAt
        ? Date.now() - this.circuit.openedAt.getTime()
        : 0;
      const retryAfter = Math.max(0, ADAPTER_ENV.CIRCUIT_OPEN_DURATION_MS - elapsed);
      throw new CircuitOpenError(
        this.platform,
        this.circuit.openedAt ?? new Date(),
        retryAfter,
      );
    }
    if (state === 'HALF_OPEN') {
      if (this.circuit.probing) {
        throw new CircuitOpenError(
          this.platform,
          this.circuit.openedAt ?? new Date(),
          ADAPTER_ENV.CIRCUIT_OPEN_DURATION_MS,
        );
      }
      this.circuit.probing = true;
    }
  }

  /**
   * 성공 기록 — failureCount reset + HALF_OPEN → CLOSED 복귀.
   */
  private recordSuccess(): void {
    this.circuit.failureCount = 0;
    this.circuit.firstFailureAt = null;
    if (this.circuit.state === 'HALF_OPEN') {
      this.circuit.state = 'CLOSED';
      this.circuit.openedAt = null;
      this.log.info(
        { platform: this.platform },
        'Circuit Breaker HALF_OPEN → CLOSED (probe 성공)',
      );
    }
    this.circuit.probing = false;
  }

  /**
   * 실패 기록 — 5분 내 3건 누적 시 OPEN 전이.
   */
  private recordFailure(errorMessage: string): void {
    const now = new Date();

    // 5분 윈도우 초과 → 카운트 reset.
    if (
      this.circuit.firstFailureAt &&
      now.getTime() - this.circuit.firstFailureAt.getTime() >
        ADAPTER_ENV.FAILOVER_THRESHOLD_TIMEOUT_MS
    ) {
      this.circuit.failureCount = 0;
      this.circuit.firstFailureAt = null;
    }

    if (this.circuit.failureCount === 0) {
      this.circuit.firstFailureAt = now;
    }
    this.circuit.failureCount += 1;

    this.log.warn(
      {
        platform: this.platform,
        failureCount: this.circuit.failureCount,
        threshold: ADAPTER_ENV.FAILOVER_THRESHOLD_FAILURES,
        errorMessage,
      },
      'Circuit Breaker 실패 기록',
    );

    if (this.circuit.failureCount >= ADAPTER_ENV.FAILOVER_THRESHOLD_FAILURES) {
      this.circuit.state = 'OPEN';
      this.circuit.openedAt = now;
      this.circuit.probing = false;
      this.log.error(
        {
          platform: this.platform,
          failureCount: this.circuit.failureCount,
          openDurationMs: ADAPTER_ENV.CIRCUIT_OPEN_DURATION_MS,
        },
        'Circuit Breaker OPEN — 30분 차단 시작',
      );
    }

    if (this.circuit.state === 'HALF_OPEN') {
      // probe 실패 → OPEN 재진입.
      this.circuit.state = 'OPEN';
      this.circuit.openedAt = now;
      this.circuit.probing = false;
    }
  }

  // ─── Retry 로직 ───────────────────────────────────────────────────────────────

  /**
   * 재시도 wrapper — 429 / 5xx / network only (4xx 즉시 throw).
   *
   * 1s → 2s → 4s exponential. 4회차 즉시 throw.
   */
  private async executeWithRetry<T>(
    fn: () => Promise<T>,
    operation: 'search' | 'getProduct',
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        return await fn();
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        // 4xx (429 제외) 즉시 throw — 재시도 의미 없음 (잘못된 입력).
        const status = (err as { status?: number }).status;
        if (status && status >= 400 && status < 500 && status !== 429) {
          throw lastError;
        }

        // 429 / 5xx / network → 재시도 (마지막 시도 제외).
        if (attempt < RETRY_DELAYS_MS.length) {
          this.log.warn(
            {
              platform: this.platform,
              operation,
              attempt: attempt + 1,
              status,
              delayMs: RETRY_DELAYS_MS[attempt],
              err: lastError.message,
            },
            'HTTP 재시도',
          );
          await this.delay(RETRY_DELAYS_MS[attempt]);
          continue;
        }
      }
    }

    if (lastError) {
      throw lastError;
    }
    throw new Error(`재시도 소진 — ${this.platform} ${operation}`);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
