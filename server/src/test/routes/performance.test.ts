/**
 * Performance Loop 통합테스트 (fastify.inject + prisma mock + connector mock).
 *
 * 회귀 가드:
 *  - POST /sync: petshop metrics pull → AuditLog 저장 + feedback signals 생성.
 *      - workspaceId 는 JWT 고정(SEC-02 정합 — AuditLog.workspaceId = authUser.workspaceId).
 *      - connector.getMetricsOverview 호출 인자 (from/to) 전파.
 *      - signals: 반품률 / AI 피팅 불일치 / 피팅 완료율 / 전환율 임계 트리거.
 *      - 임계 위반 0건 시 "현 전략 유지" 단일 signal.
 *      - connector ConnectorError throw → 502 CONNECTOR_ERROR.
 *  - GET /overview: contentMetrics(groupBy CreativeMetric) + lastPetshopSync(AuditLog).
 *      - SEC-01: CreativeMetric 4단계 간접 스코프 + AuditLog 직접 workspaceId 스코프.
 *      - lastSync 없을 때 null.
 *  - RBAC: VIEWER 의 sync → 403, overview → 200 (읽기 허용).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

const { mockConnectorClient } = await vi.hoisted(async () => {
  return {
    mockConnectorClient: {
      dryRun: vi.fn(),
      createDrafts: vi.fn(),
      getMetricsOverview: vi.fn(),
      getProducts: vi.fn(),
      getProduct: vi.fn(),
    },
  };
});
vi.mock('../../lib/mongpet-connector.js', async () => {
  const actual = await vi.importActual<typeof import('../../lib/mongpet-connector.js')>(
    '../../lib/mongpet-connector.js',
  );
  return {
    ...actual,
    createMongPetConnectorFromEnv: () => mockConnectorClient,
  };
});

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';
import { ConnectorError } from '../../lib/mongpet-connector.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

// MetricsOverview fixture — 임계 위반 트리거 시나리오.
function metricsTrigger() {
  return {
    period: { from: '2026-01-01', to: '2026-01-31' },
    fittingStarts: 1000,
    fittingCompletionRate: 0.3, // < 0.5 → 피팅 완료율 signal
    petRegistrations: 50,
    addToCart: 30,
    purchases: 5,
    conversionRate: 0.005, // < 0.02 → 전환율 signal
    returnRate: 0.25, // > 0.2 → 반품률 signal
    returnReasonDistribution: { AI_FITTING_MISMATCH: 3, SIZE_TOO_SMALL: 1 },
  };
}

function metricsHealthy() {
  return {
    period: { from: '2026-01-01', to: '2026-01-31' },
    fittingStarts: 500,
    fittingCompletionRate: 0.7,
    petRegistrations: 80,
    addToCart: 120,
    purchases: 40,
    conversionRate: 0.05,
    returnRate: 0.05,
    returnReasonDistribution: {},
  };
}

// ─── POST /sync ──────────────────────────────────────────────────────────────
describe('POST /api/performance/sync — petshop metrics pull + 피드백 분석', () => {
  it('임계 위반 다수 → 200 + 모든 signal 생성 + AuditLog(workspaceId=JWT)', async () => {
    mockConnectorClient.getMetricsOverview.mockResolvedValue(metricsTrigger());
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { from: '2026-01-01', to: '2026-01-31' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.metrics.returnRate).toBe(0.25);
    expect(body.data.feedback.signals.length).toBeGreaterThanOrEqual(4);
    // 4개 트리거 — 반품률 / AI 피팅 불일치 / 피팅 완료율 / 전환율.
    const sigsJoined = body.data.feedback.signals.join('|');
    expect(sigsJoined).toMatch(/반품률/);
    expect(sigsJoined).toMatch(/AI 피팅 불일치/);
    expect(sigsJoined).toMatch(/피팅 완료율/);
    expect(sigsJoined).toMatch(/전환율/);

    // connector 호출 인자 — from/to 전파.
    expect(mockConnectorClient.getMetricsOverview).toHaveBeenCalledWith('2026-01-01', '2026-01-31');

    // AuditLog — workspaceId 는 JWT(WS_A), action=PERFORMANCE_SYNC.
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    const arg = prismaMock.auditLog.create.mock.calls[0][0] as {
      data: { workspaceId: string; action: string; targetType: string };
    };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.action).toBe('PERFORMANCE_SYNC');
    expect(arg.data.targetType).toBe('metrics');
  });

  it('임계 위반 0건 → 단일 "현 전략 유지" signal', async () => {
    mockConnectorClient.getMetricsOverview.mockResolvedValue(metricsHealthy());
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-h' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { from: '2026-01-01', to: '2026-01-31' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.feedback.signals).toHaveLength(1);
    expect(res.json().data.feedback.signals[0]).toMatch(/현 소싱\/콘텐츠 전략 유지/);
  });

  it('from/to 누락 → 400 VALIDATION_ERROR + connector/auditLog 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { from: '2026-01-01' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(mockConnectorClient.getMetricsOverview).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });

  it('connector ConnectorError → 502 CONNECTOR_ERROR, AuditLog 미저장', async () => {
    mockConnectorClient.getMetricsOverview.mockRejectedValue(
      new ConnectorError(503, 'UPSTREAM_DOWN', 'petshop down'),
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { from: '2026-01-01', to: '2026-01-31' },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('CONNECTOR_ERROR');
    expect(res.json().error.message).toContain('UPSTREAM_DOWN');
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });

  it('VIEWER → 403, connector/auditLog 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/performance/sync',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { from: '2026-01-01', to: '2026-01-31' },
    });
    expect(res.statusCode).toBe(403);
    expect(mockConnectorClient.getMetricsOverview).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});

// ─── GET /overview ──────────────────────────────────────────────────────────
describe('GET /api/performance/overview', () => {
  it('CreativeMetric + AuditLog 동시 조회 → 200 + 가공된 응답', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([
      { metricType: 'IMPRESSIONS', _sum: { value: 12345 }, _count: { _all: 7 } },
    ]);
    prismaMock.auditLog.findFirst.mockResolvedValue({
      id: 'audit-last',
      createdAt: new Date('2026-05-23T01:00:00Z'),
      metadata: { feedback: { signals: ['ok'] } },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/performance/overview',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.contentMetrics).toEqual([
      { metricType: 'IMPRESSIONS', totalValue: 12345, count: 7 },
    ]);
    expect(body.data.lastPetshopSync).not.toBeNull();
    expect(body.data.lastPetshopSync.at).toBeDefined();

    // SEC-01 — CreativeMetric 4단계 간접 스코프.
    expect(prismaMock.creativeMetric.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { post: { asset: { brief: { workspaceId: WS_A } } } },
      }),
    );
    // SEC-01 — AuditLog 직접 workspaceId 스코프 + action 필터.
    expect(prismaMock.auditLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { action: 'PERFORMANCE_SYNC', workspaceId: WS_A },
      }),
    );
  });

  it('lastSync 없음 → lastPetshopSync=null', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([]);
    prismaMock.auditLog.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'GET',
      url: '/api/performance/overview',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.lastPetshopSync).toBeNull();
    expect(res.json().data.contentMetrics).toEqual([]);
  });

  it('workspace B 토큰 → 스코프가 B 로 (회귀 가드)', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([]);
    prismaMock.auditLog.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: '/api/performance/overview',
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.creativeMetric.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { post: { asset: { brief: { workspaceId: WS_B } } } },
      }),
    );
    expect(prismaMock.auditLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { action: 'PERFORMANCE_SYNC', workspaceId: WS_B },
      }),
    );
  });

  it('VIEWER → 200 (읽기 허용)', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([]);
    prismaMock.auditLog.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: '/api/performance/overview',
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
  });
});
