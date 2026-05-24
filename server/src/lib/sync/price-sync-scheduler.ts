/**
 * 자동 가격 동기화 스케줄러 — 골격 (BullMQ/cron 미연결, 인터페이스만).
 *
 * **R11-4 P1-5 (2026-05-24, 김태훈)** — gap-analysis §4-B P1-5.
 *   - 도매처(도매매/오너클랜) 가격 변동 감지 → snapshot 갱신 → NotificationRule 발화.
 *   - 변동 폭 ±5% 이상 시만 알림 (잡음 회피).
 *   - 매시간 active WatchlistItem 후보의 snapshot 재조회.
 *
 * **본 PR 의 범위**:
 *   - 실 큐 (BullMQ + Redis) 연결 X — 인터페이스 + 단위 함수만.
 *   - 다음 PR 에서 Bull 통합 (별도 R12+).
 *
 * **fail-safe 정책**:
 *   - 어댑터 호출 실패는 silent skip + 로그 (전체 sync 중단 X).
 *   - NotificationRule 발화 실패는 sync 결과에 영향 X (별도 retry queue 의제).
 */
import crypto from 'node:crypto';
import type { WholesaleAdapter } from '../wholesale/types.js';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';

/**
 * 가격 sync 단일 작업 결과 — 후보별 변동 감지 표식.
 */
export interface PriceSyncJobResult {
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  /** 변동 감지 여부 — false 면 알림 발화 안 함. */
  changed: boolean;
  /** 직전 sync 시 priceHistoryHash (null = 최초 sync). */
  previousHash: string | null;
  /** 현재 sync 의 priceHistoryHash. */
  currentHash: string;
  /** 직전 공급가 (KRW) — null = 최초 sync. */
  previousSupplyPrice: number | null;
  /** 현재 공급가 (KRW). */
  currentSupplyPrice: number;
  /** 가격 변동 비율 — (current - previous) / previous. 최초 sync 는 null. */
  changeRate: number | null;
  /** 알림 발화 여부 — changeRate >= 임계 (default 0.05) 일 때만 true. */
  notified: boolean;
  /** 어댑터 호출 실패 시 채움. 실패해도 sync 전체는 계속. */
  error?: string;
}

/**
 * 단일 candidate 의 sync 결정 로직 (순수 함수 — 단위 테스트 가능).
 *
 * @param previousHash 직전 priceHistoryHash (snapshot 영속 값)
 * @param previousSupplyPrice 직전 공급가
 * @param currentSupplyPrice 현재 공급가 (어댑터 응답)
 * @param threshold 알림 발화 임계 (default 0.05 = ±5%)
 * @returns 변동 + 발화 판정
 */
export function evaluatePriceChange(
  previousHash: string | null,
  previousSupplyPrice: number | null,
  currentSupplyPrice: number,
  threshold: number = 0.05,
): { changed: boolean; changeRate: number | null; notified: boolean; currentHash: string } {
  // 현재 해시 — sourceProductId 별 가격 이력 배열 sha256 (mock 은 단순 currentPrice 해시).
  // 실 구현은 직전 N일 가격 배열을 누적 보관 후 sha256.
  const currentHash = crypto
    .createHash('sha256')
    .update(`pricehist-${currentSupplyPrice}`)
    .digest('hex');

  // 최초 sync — 변동 X, 발화 X (이전 baseline 없음).
  if (previousHash === null || previousSupplyPrice === null) {
    return { changed: false, changeRate: null, notified: false, currentHash };
  }

  const changed = currentHash !== previousHash;
  if (!changed) {
    return { changed: false, changeRate: 0, notified: false, currentHash };
  }

  const changeRate =
    previousSupplyPrice > 0
      ? (currentSupplyPrice - previousSupplyPrice) / previousSupplyPrice
      : 0;

  // 잡음 회피 — |changeRate| < threshold 면 변동은 인지하되 알림 발화 X.
  const notified = Math.abs(changeRate) >= threshold;

  return { changed: true, changeRate, notified, currentHash };
}

/**
 * sync 입력 — 후보 한 건의 영속 상태 (DB 쿼리 결과 형태).
 *
 * sourcing.ts/candidates.ts 의 Snapshot/Candidate include 패턴 호환:
 *   candidate.snapshot.platform, candidate.snapshot.sourceProductId,
 *   candidate.snapshot.product.priceHistoryHash, candidate.snapshot.pricing.supplyPrice.
 */
export interface PriceSyncCandidateInput {
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  previousHash: string | null;
  previousSupplyPrice: number | null;
}

/**
 * 단일 candidate sync 실행 — 어댑터 호출 + 변동 평가.
 *
 * @param input 영속된 직전 상태
 * @param adapter 도매처 어댑터 (factory 가 mock/live 결정)
 * @returns sync 결과 (changed + notified 플래그)
 */
export async function syncCandidatePrice(
  input: PriceSyncCandidateInput,
  adapter: WholesaleAdapter,
  threshold: number = 0.05,
): Promise<PriceSyncJobResult> {
  try {
    const product = await adapter.getProduct(input.sourceProductId);
    if (!product) {
      // 도매처에서 상품 사라짐 — 별도 의제 (delisting 이벤트, 향후 PR).
      return {
        candidateId: input.candidateId,
        sourceProductId: input.sourceProductId,
        platform: input.platform,
        changed: false,
        previousHash: input.previousHash,
        currentHash: input.previousHash ?? '',
        previousSupplyPrice: input.previousSupplyPrice,
        currentSupplyPrice: input.previousSupplyPrice ?? 0,
        changeRate: null,
        notified: false,
        error: 'PRODUCT_NOT_FOUND',
      };
    }

    const evaluation = evaluatePriceChange(
      input.previousHash,
      input.previousSupplyPrice,
      product.supplyPrice,
      threshold,
    );

    return {
      candidateId: input.candidateId,
      sourceProductId: input.sourceProductId,
      platform: input.platform,
      changed: evaluation.changed,
      previousHash: input.previousHash,
      currentHash: evaluation.currentHash,
      previousSupplyPrice: input.previousSupplyPrice,
      currentSupplyPrice: product.supplyPrice,
      changeRate: evaluation.changeRate,
      notified: evaluation.notified,
    };
  } catch (err) {
    // fail-safe — 어댑터 throw 시 sync 결과만 error 표식, 전체 중단 X.
    return {
      candidateId: input.candidateId,
      sourceProductId: input.sourceProductId,
      platform: input.platform,
      changed: false,
      previousHash: input.previousHash,
      currentHash: input.previousHash ?? '',
      previousSupplyPrice: input.previousSupplyPrice,
      currentSupplyPrice: input.previousSupplyPrice ?? 0,
      changeRate: null,
      notified: false,
      error: err instanceof Error ? err.message : 'ADAPTER_ERROR',
    };
  }
}

/**
 * 다중 candidate 일괄 sync — 향후 cron worker 가 호출.
 *
 * 호출 정책:
 *   - 매시간 1회 (cron `0 * * * *`) — WatchlistItem 활성 candidate 만.
 *   - 일괄 한도 default 100건/cycle — 도매처 rate limit 보호.
 *   - 변동 감지 시 NotificationRule.event = 'PRICE_CHANGED' 발화 (이 함수 외부 책임).
 *
 * @returns 후보별 결과 배열 — 호출자가 changed+notified 표식으로 알림 처리
 */
export async function syncBatchPrices(
  candidates: PriceSyncCandidateInput[],
  adapterFor: (platform: SourcePlatformCode) => WholesaleAdapter,
  threshold: number = 0.05,
): Promise<PriceSyncJobResult[]> {
  const results: PriceSyncJobResult[] = [];
  for (const c of candidates) {
    const adapter = adapterFor(c.platform);
    const r = await syncCandidatePrice(c, adapter, threshold);
    results.push(r);
  }
  return results;
}

/**
 * 알림 페이로드 — NotificationRule 발화 시 channel 별 worker 가 소비할 형태.
 *
 * **본 PR 의 범위**: 페이로드 형태만 정의. 실 발화는 별도 PR (Slack/Email worker).
 */
export interface PriceChangedNotificationPayload {
  event: 'PRICE_CHANGED';
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  previousSupplyPrice: number;
  currentSupplyPrice: number;
  changeRate: number; // 비율 — UI 에 % 변환 표시
  changedAt: string;  // ISO timestamp
}

/**
 * 결과 → 알림 페이로드 변환 — notified=true 인 것만.
 */
export function buildNotificationPayloads(
  results: PriceSyncJobResult[],
  changedAt: Date = new Date(),
): PriceChangedNotificationPayload[] {
  return results
    .filter((r) => r.notified && r.previousSupplyPrice !== null && r.changeRate !== null)
    .map((r) => ({
      event: 'PRICE_CHANGED' as const,
      candidateId: r.candidateId,
      sourceProductId: r.sourceProductId,
      platform: r.platform,
      previousSupplyPrice: r.previousSupplyPrice!,
      currentSupplyPrice: r.currentSupplyPrice,
      changeRate: r.changeRate!,
      changedAt: changedAt.toISOString(),
    }));
}
