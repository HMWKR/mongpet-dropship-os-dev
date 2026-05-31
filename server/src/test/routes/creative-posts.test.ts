/**
 * Creative Posts + Metrics 통합테스트 (fastify.inject + prisma mock).
 *
 * 회귀 가드:
 *  - schedule: APPROVED 자산만 발행 가능 (18 lock #6). DRAFT/GENERATED/QA_PASSED 등 → 409 NOT_APPROVED.
 *               post.create + asset.update(SCHEDULED) 영속.
 *  - publish: 승인(APPROVED/SCHEDULED) 게이트 + UGC 재검증(usesUgc) + Guardrail FAIL override
 *             (Owner/Admin + 사유 + AuditLog) 통과 시에만 PUBLISHED + publishedAt + externalUrl. asset.status=PUBLISHED.
 *  - export: post 상태 EXPORTED.
 *  - status: 단건 조회 + metricCount 집계.
 *  - metrics/overview: groupBy(metricType) — SEC-01 4단계 간접 스코프(post.asset.brief.workspaceId).
 *  - metrics/import: createMany — 모든 metric 동일 postId.
 *  - SEC-01: 타 workspace post 는 모두 404, post.findFirst where 가 4단계 간접 스코프 포함.
 *  - RBAC: VIEWER 의 schedule/publish/export/import → 403. 읽기(status/overview/list)는 200.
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

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const ASSET_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1';
const POST_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee2';
const CHANNEL_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee3';

// ─── POST /posts/schedule ────────────────────────────────────────────────────
describe('POST /api/creative/posts/schedule (18 lock #6 — APPROVED 만)', () => {
  it('APPROVED asset → 201 + post.create + asset.update(SCHEDULED)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({
      id: ASSET_ID,
      status: 'APPROVED',
    });
    prismaMock.creativePost.create.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      status: 'SCHEDULED',
    });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID, status: 'SCHEDULED' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        assetId: ASSET_ID,
        channelId: CHANNEL_ID,
        scheduledAt: '2026-06-01T10:00:00Z',
        utm: { source: 'ig', medium: 'feed' },
      },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().data.id).toBe(POST_ID);

    // SEC-01 — findFirst 가 asset.brief.workspaceId 로 스코프.
    expect(prismaMock.creativeAsset.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: ASSET_ID,
          brief: { workspaceId: WS_A },
        }),
      }),
    );

    // scheduledAt 있을 때 status=SCHEDULED.
    const createArg = prismaMock.creativePost.create.mock.calls[0][0] as {
      data: { status: string; assetId: string; channelId: string };
    };
    expect(createArg.data.status).toBe('SCHEDULED');
    expect(createArg.data.assetId).toBe(ASSET_ID);
    expect(createArg.data.channelId).toBe(CHANNEL_ID);

    // asset.update — SCHEDULED 반영.
    expect(prismaMock.creativeAsset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: { status: 'SCHEDULED' },
    });
  });

  it('GENERATED asset → 409 NOT_APPROVED (18 lock #6 게이트)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID, status: 'GENERATED' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { assetId: ASSET_ID },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_APPROVED');
    // 미승인 자산은 post.create 시도 자체 차단.
    expect(prismaMock.creativePost.create).not.toHaveBeenCalled();
    expect(prismaMock.creativeAsset.update).not.toHaveBeenCalled();
  });

  it('QA_PASSED asset (승인 전) → 409 NOT_APPROVED', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID, status: 'QA_PASSED' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { assetId: ASSET_ID },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_APPROVED');
  });

  it('scheduledAt 미지정 → status=DRAFT (즉시 발행 전 임시 저장)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID, status: 'APPROVED' });
    prismaMock.creativePost.create.mockResolvedValue({ id: POST_ID, status: 'DRAFT' });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID });

    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { assetId: ASSET_ID },
    });
    expect(res.statusCode).toBe(201);
    const createArg = prismaMock.creativePost.create.mock.calls[0][0] as { data: { status: string } };
    expect(createArg.data.status).toBe('DRAFT');
  });

  it('타 workspace asset → 404 NOT_FOUND, post.create 미호출', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { assetId: ASSET_ID },
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativePost.create).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 FORBIDDEN, prisma 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/posts/schedule',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { assetId: ASSET_ID },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.creativeAsset.findFirst).not.toHaveBeenCalled();
  });
});

// ─── POST /posts/:id/publish ────────────────────────────────────────────────
describe('POST /api/creative/posts/:id/publish', () => {
  it('정상 → 200 + post.status=PUBLISHED + publishedAt + externalUrl', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'SCHEDULED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue(null);
    prismaMock.creativePost.update.mockResolvedValue({
      id: POST_ID,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      externalUrl: 'https://example.com/post/1',
    });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID, status: 'PUBLISHED' });

    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { externalUrl: 'https://example.com/post/1' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('PUBLISHED');

    // SEC-01 — 4단계 간접 스코프(asset.brief.workspaceId).
    expect(prismaMock.creativePost.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: POST_ID, asset: { brief: { workspaceId: WS_A } } },
      }),
    );

    const updateArg = prismaMock.creativePost.update.mock.calls[0][0] as {
      data: { status: string; publishedAt: Date; externalUrl: string };
    };
    expect(updateArg.data.status).toBe('PUBLISHED');
    expect(updateArg.data.publishedAt).toBeInstanceOf(Date);
    expect(updateArg.data.externalUrl).toBe('https://example.com/post/1');

    // asset 도 PUBLISHED 로 갱신.
    expect(prismaMock.creativeAsset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: { status: 'PUBLISHED' },
    });
  });

  it('externalUrl 누락 → 200 (선택 필드, undefined 그대로 update)', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue(null);
    prismaMock.creativePost.update.mockResolvedValue({ id: POST_ID, status: 'PUBLISHED' });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID });

    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
  });

  it('타 workspace post → 404, update 미호출', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });

  it('VIEWER → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });

  // ── 발행 게이트 (R-HBA Phase 2 — QA mandatory gate + Guardrail FAIL override) ──
  it('미승인(GENERATED) 자산 발행 → 409 NOT_APPROVED, update 미호출', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'GENERATED', brief: { spec: {} } },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_APPROVED');
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });

  it('Guardrail FAIL + override 아님 → 409 GUARDRAIL_FAILED', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue({ guardType: 'CLAIM_RISK' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OWNER),
      payload: {},
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('GUARDRAIL_FAILED');
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });

  it('Guardrail FAIL + OPERATOR override → 403 OVERRIDE_FORBIDDEN', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue({ guardType: 'CLAIM_RISK' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { isOverride: true, overrideReason: '운영자 판단' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('OVERRIDE_FORBIDDEN');
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });

  it('Guardrail FAIL + OWNER override + 사유 없음 → 400 OVERRIDE_REASON_REQUIRED', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue({ guardType: 'AI_DISCLOSURE' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { isOverride: true },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('OVERRIDE_REASON_REQUIRED');
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });

  it('Guardrail FAIL + OWNER override + 사유 → 200 + OverrideLog + AuditLog', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: {} } },
    });
    prismaMock.guardResult.findFirst.mockResolvedValue({ guardType: 'CLAIM_RISK' });
    prismaMock.creativePost.update.mockResolvedValue({ id: POST_ID, status: 'PUBLISHED' });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID, status: 'PUBLISHED' });
    prismaMock.overrideLog.create.mockResolvedValue({ id: 'ovr-1' });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'aud-1' });

    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { isOverride: true, overrideReason: 'Owner 책임 발행' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('PUBLISHED');
    expect(prismaMock.overrideLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ targetType: 'creative_asset', guardType: 'CLAIM_RISK', reason: 'Owner 책임 발행' }),
      }),
    );
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'CREATIVE_PUBLISH_OVERRIDE', targetType: 'creative_post' }),
      }),
    );
  });

  it('usesUgc 자산 + 동의 없음 → 409 UGC_CONSENT_INVALID', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      assetId: ASSET_ID,
      asset: { status: 'APPROVED', brief: { spec: { usesUgc: true } } },
    });
    prismaMock.ugcUsageConsent.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/publish`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('UGC_CONSENT_INVALID');
    expect(prismaMock.creativePost.update).not.toHaveBeenCalled();
  });
});

// ─── POST /posts/:id/export ─────────────────────────────────────────────────
describe('POST /api/creative/posts/:id/export (18 lock #6 MVP 수동)', () => {
  it('정상 → 200 + post.status=EXPORTED', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({ id: POST_ID });
    prismaMock.creativePost.update.mockResolvedValue({ id: POST_ID, status: 'EXPORTED' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/export`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('EXPORTED');
    const updateArg = prismaMock.creativePost.update.mock.calls[0][0] as { data: { status: string } };
    expect(updateArg.data.status).toBe('EXPORTED');
  });

  it('VIEWER → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/posts/${POST_ID}/export`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });
});

// ─── GET /posts/:id/status ──────────────────────────────────────────────────
describe('GET /api/creative/posts/:id/status', () => {
  it('정상 → 200 + metricCount', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID,
      status: 'PUBLISHED',
      publishedAt: new Date('2026-05-23T00:00:00Z'),
      metrics: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }],
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/creative/posts/${POST_ID}/status`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.metricCount).toBe(3);
    expect(res.json().data.status).toBe('PUBLISHED');
  });

  it('VIEWER 도 200 (읽기 허용)', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({ id: POST_ID, status: 'DRAFT', metrics: [] });
    const res = await app.inject({
      method: 'GET',
      url: `/api/creative/posts/${POST_ID}/status`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
  });

  it('타 workspace post → 404', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `/api/creative/posts/${POST_ID}/status`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
  });
});

// ─── GET /metrics/overview ──────────────────────────────────────────────────
describe('GET /api/creative/metrics/overview', () => {
  it('groupBy 결과 → 가공된 overview 반환 + SEC-01 4단계 간접 스코프', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([
      { metricType: 'IMPRESSIONS', _sum: { value: 10000 }, _count: { _all: 5 } },
      { metricType: 'CLICKS', _sum: { value: 500 }, _count: { _all: 5 } },
    ]);
    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/metrics/overview',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.metrics).toEqual([
      { metricType: 'IMPRESSIONS', totalValue: 10000, count: 5 },
      { metricType: 'CLICKS', totalValue: 500, count: 5 },
    ]);

    // SEC-01 — groupBy where 가 post.asset.brief.workspaceId (4단계 간접).
    expect(prismaMock.creativeMetric.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['metricType'],
        where: { post: { asset: { brief: { workspaceId: WS_A } } } },
      }),
    );
  });

  it('workspace B 토큰 — where 가 B 로 스코프', async () => {
    prismaMock.creativeMetric.groupBy.mockResolvedValue([]);
    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/metrics/overview',
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.creativeMetric.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { post: { asset: { brief: { workspaceId: WS_B } } } },
      }),
    );
  });
});

// ─── POST /metrics/import ───────────────────────────────────────────────────
describe('POST /api/creative/metrics/import', () => {
  it('정상 → 201 + createMany 의 모든 row 가 동일 postId', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({ id: POST_ID });
    prismaMock.creativeMetric.createMany.mockResolvedValue({ count: 2 });

    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/metrics/import',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        postId: POST_ID,
        metrics: [
          { metricType: 'IMPRESSIONS', value: 1000, source: 'instagram' },
          { metricType: 'CLICKS', value: 50 },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.imported).toBe(2);

    const arg = prismaMock.creativeMetric.createMany.mock.calls[0][0] as {
      data: Array<{ postId: string; metricType: string; value: number; source: string }>;
    };
    expect(arg.data).toHaveLength(2);
    expect(arg.data.every((m) => m.postId === POST_ID)).toBe(true);
    // source 기본값 'manual' 적용 회귀 가드.
    expect(arg.data[1].source).toBe('manual');
  });

  it('metrics 빈 배열 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/metrics/import',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { postId: POST_ID, metrics: [] },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.creativeMetric.createMany).not.toHaveBeenCalled();
  });

  it('타 workspace post → 404, createMany 미호출', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/metrics/import',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        postId: POST_ID,
        metrics: [{ metricType: 'IMPRESSIONS', value: 1 }],
      },
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativeMetric.createMany).not.toHaveBeenCalled();
  });

  it('VIEWER → 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/creative/metrics/import',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { postId: POST_ID, metrics: [{ metricType: 'X', value: 1 }] },
    });
    expect(res.statusCode).toBe(403);
  });
});

// ─── GET /posts ─────────────────────────────────────────────────────────────
describe('GET /api/creative/posts (목록)', () => {
  it('정상 → 200 + SEC-01 간접 스코프(asset.brief.workspaceId)', async () => {
    prismaMock.creativePost.findMany.mockResolvedValue([{ id: POST_ID, status: 'PUBLISHED' }]);
    prismaMock.creativePost.count.mockResolvedValue(1);

    const res = await app.inject({
      method: 'GET',
      url: '/api/creative/posts?page=1&limit=20',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.total).toBe(1);

    expect(prismaMock.creativePost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { asset: { brief: { workspaceId: WS_A } } },
      }),
    );
  });
});
