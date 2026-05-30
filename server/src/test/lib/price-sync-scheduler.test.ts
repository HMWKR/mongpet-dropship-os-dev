/**
 * price-sync-scheduler — 단위 테스트 (P4-① OS 신선도 실가동).
 *
 * 회귀 가드:
 *   (1) evaluatePriceChange — 최초 sync / 무변동 / 임계 미만 / 임계 초과
 *   (2) syncCandidatePrice — 성공 / PRODUCT_NOT_FOUND / 어댑터 throw fail-safe
 *   (3) buildNotificationPayloads — notified=true 만 필터
 *   (4) runHourlyPriceSync — 전 워크스페이스 순회 + sync 추적 영속 + 변동 시 pricing 전파 + 부분 실패 격리
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

// 도매처 어댑터 mock — getProduct 만 사용 (price-sync 가격 경로).
const mockGetProduct = vi.fn();
vi.mock('../../lib/wholesale/factory.js', () => ({
  getWholesaleAdapter: () => ({ getProduct: mockGetProduct }),
}));

import {
  evaluatePriceChange,
  syncCandidatePrice,
  buildNotificationPayloads,
  runHourlyPriceSync,
  type PriceSyncJobResult,
} from '../../lib/sync/price-sync-scheduler.js';

beforeEach(() => {
  vi.clearAllMocks();
});

const WS_A = '11111111-1111-1111-1111-111111111111';

// ─── (1) evaluatePriceChange (순수 함수) ─────────────────────────────────────
describe('evaluatePriceChange', () => {
  it('최초 sync (previousHash=null) → 변동 X, 발화 X', () => {
    const r = evaluatePriceChange(null, null, 10000);
    expect(r.changed).toBe(false);
    expect(r.notified).toBe(false);
    expect(r.changeRate).toBeNull();
    expect(r.currentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('무변동 (동일 가격 → 동일 해시) → changed=false', () => {
    const first = evaluatePriceChange(null, null, 10000);
    const r = evaluatePriceChange(first.currentHash, 10000, 10000);
    expect(r.changed).toBe(false);
    expect(r.notified).toBe(false);
  });

  it('임계 미만 변동 (+3% < 5%) → changed=true, notified=false (잡음 회피)', () => {
    const first = evaluatePriceChange(null, null, 10000);
    const r = evaluatePriceChange(first.currentHash, 10000, 10300, 0.05);
    expect(r.changed).toBe(true);
    expect(r.changeRate).toBeCloseTo(0.03, 5);
    expect(r.notified).toBe(false);
  });

  it('임계 초과 변동 (+10% >= 5%) → changed=true, notified=true', () => {
    const first = evaluatePriceChange(null, null, 10000);
    const r = evaluatePriceChange(first.currentHash, 10000, 11000, 0.05);
    expect(r.changed).toBe(true);
    expect(r.changeRate).toBeCloseTo(0.1, 5);
    expect(r.notified).toBe(true);
  });
});

// ─── (2) syncCandidatePrice ──────────────────────────────────────────────────
describe('syncCandidatePrice', () => {
  const input = {
    candidateId: 'c1',
    sourceProductId: 'sp1',
    platform: 'DOMEGGOOK' as const,
    previousHash: null,
    previousSupplyPrice: null,
  };

  it('성공 — 어댑터 supplyPrice 반영', async () => {
    const adapter = { getProduct: vi.fn().mockResolvedValue({ supplyPrice: 12000 }) };
    const r = await syncCandidatePrice(input, adapter as never);
    expect(r.currentSupplyPrice).toBe(12000);
    expect(r.error).toBeUndefined();
  });

  it('PRODUCT_NOT_FOUND — 도매처 상품 사라짐(delisting)', async () => {
    const adapter = { getProduct: vi.fn().mockResolvedValue(null) };
    const r = await syncCandidatePrice(input, adapter as never);
    expect(r.error).toBe('PRODUCT_NOT_FOUND');
    expect(r.changed).toBe(false);
  });

  it('어댑터 throw → fail-safe error 표식 (전체 중단 X)', async () => {
    const adapter = { getProduct: vi.fn().mockRejectedValue(new Error('rate limited')) };
    const r = await syncCandidatePrice(input, adapter as never);
    expect(r.error).toBe('rate limited');
    expect(r.changed).toBe(false);
  });
});

// ─── (3) buildNotificationPayloads ───────────────────────────────────────────
describe('buildNotificationPayloads', () => {
  it('notified=true + previous/changeRate 존재 건만 payload', () => {
    const results: PriceSyncJobResult[] = [
      { candidateId: 'c1', sourceProductId: 's1', platform: 'DOMEGGOOK', changed: true, previousHash: 'h', currentHash: 'h2', previousSupplyPrice: 10000, currentSupplyPrice: 11000, changeRate: 0.1, notified: true },
      { candidateId: 'c2', sourceProductId: 's2', platform: 'DOMEGGOOK', changed: true, previousHash: 'h', currentHash: 'h2', previousSupplyPrice: 10000, currentSupplyPrice: 10200, changeRate: 0.02, notified: false },
    ];
    const payloads = buildNotificationPayloads(results);
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({ event: 'PRICE_CHANGED', candidateId: 'c1', changeRate: 0.1 });
  });
});

// ─── (4) runHourlyPriceSync (cron 진입점) ────────────────────────────────────
describe('runHourlyPriceSync', () => {
  const NOW = new Date('2026-05-30T00:00:00Z');

  function candidateRow(over: Record<string, unknown> = {}) {
    return {
      id: 'c1',
      pricing: { supplyPrice: 10000 },
      priceHistoryHash: null,
      lastSyncedSupplyPrice: null,
      delistedAt: null,
      snapshot: { sourceProductId: 'sp1', platform: 'DOMEGGOOK' },
      ...over,
    };
  }

  it('watchlist candidate 가격 재조회 → sync 추적 영속 (최초 sync, 무변동)', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([candidateRow()]);
    prismaMock.sourcingCandidate.update.mockResolvedValue({});
    mockGetProduct.mockResolvedValue({ supplyPrice: 10000 });

    const results = await runHourlyPriceSync(NOW);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ workspaceId: WS_A, scanned: 1, synced: 1, failed: 0 });
    const updateArg = prismaMock.sourcingCandidate.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: 'c1' });
    expect(updateArg.data).toMatchObject({ lastSyncedSupplyPrice: 10000, lastPriceSyncedAt: NOW });
    expect(updateArg.data.priceHistoryHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('가격 변동(+10%) → pricing.supplyPrice 신선도 전파 + notified', async () => {
    const firstHash = evaluatePriceChange(null, null, 10000).currentHash;
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      candidateRow({ priceHistoryHash: firstHash, lastSyncedSupplyPrice: 10000 }),
    ]);
    prismaMock.sourcingCandidate.update.mockResolvedValue({});
    prismaMock.notificationRule.findMany.mockResolvedValue([{ id: 'rule1' }]);
    mockGetProduct.mockResolvedValue({ supplyPrice: 11000 });

    const results = await runHourlyPriceSync(NOW);

    expect(results[0]).toMatchObject({ changed: 1, notified: 1, notificationPayloads: 1 });
    const updateArg = prismaMock.sourcingCandidate.update.mock.calls[0][0];
    expect(updateArg.data.pricing).toMatchObject({ supplyPrice: 11000 });
  });

  it('일시 어댑터 실패(throw) → failed 집계, 추적 미갱신 (다음 tick 재시도)', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([candidateRow()]);
    mockGetProduct.mockRejectedValue(new Error('rate limited')); // 일시 장애(단종 아님)

    const results = await runHourlyPriceSync(NOW);

    expect(results[0]).toMatchObject({ scanned: 1, synced: 0, delisted: 0, failed: 1 });
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  // ─── P4-④ delisting ───
  it('PRODUCT_NOT_FOUND → 단종 표식(delistedAt) + PRODUCT_DELISTED 알림 (신규 단종)', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([candidateRow()]); // delistedAt: null
    prismaMock.sourcingCandidate.update.mockResolvedValue({});
    prismaMock.notificationRule.findMany.mockResolvedValue([{ id: 'rule-delist' }]);
    mockGetProduct.mockResolvedValue(null); // 도매처 상품 사라짐

    const results = await runHourlyPriceSync(NOW);

    expect(results[0]).toMatchObject({ scanned: 1, delisted: 1, failed: 0, delistingPayloads: 1 });
    const updateArg = prismaMock.sourcingCandidate.update.mock.calls[0][0];
    expect(updateArg.data).toMatchObject({ delistedAt: NOW });
  });

  it('이미 단종 표식된 candidate → 멱등(재알림 X, update X)', async () => {
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }]);
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      candidateRow({ delistedAt: new Date('2026-05-29T00:00:00Z') }),
    ]);
    mockGetProduct.mockResolvedValue(null);

    const results = await runHourlyPriceSync(NOW);

    expect(results[0]).toMatchObject({ delisted: 1, delistingPayloads: 0 });
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  it('워크스페이스 부분 실패 격리 — 한 ws 실패가 다른 ws 차단 X', async () => {
    const WS_B = '22222222-2222-2222-2222-222222222222';
    prismaMock.workspace.findMany.mockResolvedValue([{ id: WS_A }, { id: WS_B }]);
    prismaMock.sourcingCandidate.findMany
      .mockRejectedValueOnce(new Error('ws A query 실패'))
      .mockResolvedValueOnce([]);

    const results = await runHourlyPriceSync(NOW);

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ workspaceId: WS_A, failed: 1 });
    expect(results[1]).toMatchObject({ workspaceId: WS_B, scanned: 0 });
  });
});
