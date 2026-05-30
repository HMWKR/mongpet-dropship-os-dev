/**
 * Petshop Metrics Puller 단위 테스트 — R22-1 (송민호 BE, 2026-05-24).
 *
 * 회귀 가드 (2 케이스):
 *   7. pullWorkspaceMetrics — 정상 회수 + 5 metric_type 영속 + AuditLog 기록
 *   8. pullWorkspaceMetrics — ConnectorError 502 발생 시 skip + skipReasons 누적
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

// mongpet-connector mock — getProductMetrics 만 stub
const getProductMetricsMock = vi.fn();
vi.mock('../../lib/mongpet-connector.js', async () => {
  const actual = await vi.importActual<typeof import('../../lib/mongpet-connector.js')>(
    '../../lib/mongpet-connector.js',
  );
  return {
    ...actual,
    createMongPetConnectorFromEnv: () => ({
      getProductMetrics: getProductMetricsMock,
    }),
  };
});

import { pullWorkspaceMetrics } from '../../lib/sync/petshop-metrics-puller.js';
import { ConnectorError } from '../../lib/mongpet-connector.js';

const WS_A = '11111111-1111-1111-1111-111111111111';
const FROM = '2026-05-24T00:00:00Z';
const TO = '2026-05-24T01:00:00Z';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  getProductMetricsMock.mockReset();
});

describe('pullWorkspaceMetrics — petshop metrics 회수 + CreativeMetric 영속', () => {
  it('7. 1 brief + 1 published post + petshop 응답 정상 → 5 metric_type 영속 + AuditLog', async () => {
    // 1 brief, mongpetProductId='petshop-prod-1', 1 published post
    prismaMock.creativeBrief.findMany.mockResolvedValue([
      {
        mongpetProductId: 'petshop-prod-1',
        assets: [{ posts: [{ id: 'post-abc' }] }],
      },
    ]);

    getProductMetricsMock.mockResolvedValue({
      productId: 'petshop-prod-1',
      period: { from: FROM, to: TO },
      adSpend: 8500,
      purchases: 4,
      impressions: 12000,
      addToCart: 25,
      clicks: 350,
    });

    prismaMock.creativeMetric.createMany.mockResolvedValue({ count: 5 });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'al-1' });

    const result = await pullWorkspaceMetrics(WS_A, FROM, TO);

    expect(result.briefsConsidered).toBe(1);
    expect(result.pulledOk).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.persistedMetricCount).toBe(5);
    expect(getProductMetricsMock).toHaveBeenCalledWith('petshop-prod-1', FROM, TO);

    // CreativeMetric.createMany 호출 — 5 metric_type
    expect(prismaMock.creativeMetric.createMany).toHaveBeenCalledTimes(1);
    const createArg = prismaMock.creativeMetric.createMany.mock.calls[0]![0] as {
      data: Array<{ postId: string; metricType: string; value: number; source: string }>;
    };
    expect(createArg.data).toHaveLength(5);
    const metricTypes = createArg.data.map((d) => d.metricType).sort();
    expect(metricTypes).toEqual(['ad_spend', 'add_to_cart', 'clicks', 'impressions', 'purchases']);
    // 모두 동일 postId + source
    for (const d of createArg.data) {
      expect(d.postId).toBe('post-abc');
      expect(d.source).toBe('petshop_metrics');
    }

    // AuditLog 영속 — action='PETSHOP_METRICS_PULL', workspaceId=WS_A
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0]![0] as {
      data: { workspaceId: string; action: string; metadata: { pulledOk: number } };
    };
    expect(auditArg.data.workspaceId).toBe(WS_A);
    expect(auditArg.data.action).toBe('PETSHOP_METRICS_PULL');
    expect(auditArg.data.metadata.pulledOk).toBe(1);
  });

  it('8. petshop endpoint 502 ConnectorError → skip + skipReasons 누적 + AuditLog 정상 기록', async () => {
    prismaMock.creativeBrief.findMany.mockResolvedValue([
      {
        mongpetProductId: 'petshop-prod-2',
        assets: [{ posts: [{ id: 'post-xyz' }] }],
      },
    ]);

    getProductMetricsMock.mockRejectedValue(
      new ConnectorError(502, 'BAD_GATEWAY', 'petshop endpoint unavailable'),
    );
    prismaMock.auditLog.create.mockResolvedValue({ id: 'al-2' });

    const result = await pullWorkspaceMetrics(WS_A, FROM, TO);

    expect(result.briefsConsidered).toBe(1);
    expect(result.pulledOk).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.persistedMetricCount).toBe(0);
    expect(result.skipReasons['502:BAD_GATEWAY']).toBe(1);

    // CreativeMetric 영속 안 됨
    expect(prismaMock.creativeMetric.createMany).not.toHaveBeenCalled();

    // AuditLog 는 영속 (skip 사실 추적)
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = prismaMock.auditLog.create.mock.calls[0]![0] as {
      data: { metadata: { skipReasons: Record<string, number> } };
    };
    expect(auditArg.data.metadata.skipReasons['502:BAD_GATEWAY']).toBe(1);
  });
});
