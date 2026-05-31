/**
 * Admin Metrics Ingest 라우트 통합테스트 — R22-1 (송민호 BE, 2026-05-24).
 *
 * 회귀 가드 (7 케이스):
 *   1. HMAC 정상 + 단일 → 201 PERSISTED + creativeMetric.create 호출 검증
 *   2. HMAC 정상 + 배치(3건) → 201 + 3건 영속 + skipped/errors 분리
 *   3. HMAC 실패 (서명 불일치) → 401 INVALID_SIGNATURE
 *   4. Bearer 토큰 누락 → 401 AUTH_REQUIRED
 *   5. (R-HBA P0-E) 화이트리스트 허용 workspace → PERSISTED
 *   6. (R-HBA P0-E) 화이트리스트 비허용 workspace → WORKSPACE_NOT_ALLOWED (create 0)
 *   7. (R-HBA P0-E) production + 화이트리스트 미설정 → 503 INGEST_WHITELIST_MISSING
 */
import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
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

import { buildTestApp } from '../helpers/build-app.js';

const TEST_HMAC_SECRET = 'test-ingest-secret-r22-1';
const TEST_BEARER_TOKEN = 'test-ingest-bearer-r22-1';

let app: FastifyInstance;

beforeAll(() => {
  vi.stubEnv('INGEST_HMAC_SECRET', TEST_HMAC_SECRET);
  vi.stubEnv('INGEST_BEARER_TOKEN', TEST_BEARER_TOKEN);
});

afterAll(() => {
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});

afterEach(async () => {
  await app.close();
});

const BASE = '/api/admin/metrics';
const SCHEMA_VERSION = '2026-05-22';
/** R-HBA P0-E — 화이트리스트 테스트용 workspace UUID. */
const WS_DEV = '48928ace-3363-42b9-9f90-2623b179c49d';
const WS_OTHER = '99999999-9999-9999-9999-999999999999';

/** 라우트 호출용 HMAC 서명 헤더 빌더 — petshop-mock 의 verifyAuth 와 동일 canonical. */
function buildIngestHeaders(method: 'POST', path: string, rawBody: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const canonical = `${timestamp}.${method.toUpperCase()}.${path}.${bodyHash}`;
  const signature = crypto.createHmac('sha256', TEST_HMAC_SECRET).update(canonical).digest('hex');
  return {
    authorization: `Bearer ${TEST_BEARER_TOKEN}`,
    'x-mongpet-source': 'coupang-ads',
    'x-mongpet-schema-version': SCHEMA_VERSION,
    'x-mongpet-timestamp': timestamp,
    'x-mongpet-signature': signature,
    'content-type': 'application/json',
  };
}

describe('POST /api/admin/metrics/ingest — HMAC + 단일/배치 영속', () => {
  const POST_ID_1 = '88888888-8888-8888-8888-888888888881';
  const POST_ID_2 = '88888888-8888-8888-8888-888888888882';
  const UNKNOWN_POST_ID = '88888888-8888-8888-8888-888888888899';

  it('1. HMAC 정상 + 단일 → 201 PERSISTED + creativeMetric.create 호출', async () => {
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID_1,
      asset: { brief: { workspaceId: WS_DEV } },
    });
    prismaMock.creativeMetric.create.mockResolvedValue({
      id: 'metric-1',
      postId: POST_ID_1,
      metricType: 'ad_spend',
      value: 12500,
      source: 'coupang_ads',
      collectedAt: new Date(),
    });

    const body = {
      postId: POST_ID_1,
      metricType: 'ad_spend',
      value: 12500,
      source: 'coupang_ads',
    };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/ingest`,
      headers,
      payload: rawBody,
    });

    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.received).toBe(1);
    expect(json.data.persisted).toBe(1);
    expect(json.data.skipped).toBe(0);
    expect(prismaMock.creativeMetric.create).toHaveBeenCalledTimes(1);
    const createArg = prismaMock.creativeMetric.create.mock.calls[0]![0] as {
      data: { postId: string; metricType: string; value: number; source: string };
    };
    expect(createArg.data.postId).toBe(POST_ID_1);
    expect(createArg.data.metricType).toBe('ad_spend');
    expect(createArg.data.value).toBe(12500);
    expect(createArg.data.source).toBe('coupang_ads');
  });

  it('2. HMAC 정상 + 배치 3건 (1 PERSISTED + 1 SKIP + 1 PERSIST_FAILED) → 분리 결과', async () => {
    // post 1 / 2 존재, unknown 미존재
    prismaMock.creativePost.findFirst
      .mockResolvedValueOnce({ id: POST_ID_1, asset: { brief: { workspaceId: WS_DEV } } })
      .mockResolvedValueOnce(null) // unknown → SKIP
      .mockResolvedValueOnce({ id: POST_ID_2, asset: { brief: { workspaceId: WS_DEV } } });

    // post 1 정상, post 2 throw → PERSIST_FAILED
    const { Prisma } = await import('@prisma/client');
    prismaMock.creativeMetric.create
      .mockResolvedValueOnce({ id: 'm1' })
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('FK fail', {
          code: 'P2003',
          clientVersion: '5',
        }),
      );

    const body = {
      items: [
        { postId: POST_ID_1, metricType: 'purchases', value: 7, source: 'petshop_metrics' },
        { postId: UNKNOWN_POST_ID, metricType: 'ad_spend', value: 500, source: 'naver_ads' },
        { postId: POST_ID_2, metricType: 'impressions', value: 12000, source: 'coupang_ads' },
      ],
    };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/ingest`,
      headers,
      payload: rawBody,
    });

    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.data.received).toBe(3);
    expect(json.data.persisted).toBe(1);
    expect(json.data.skipped).toBe(1);
    expect(json.data.errors).toHaveLength(1);
    expect(json.data.errors[0].code).toBe('P2003');
    expect(json.data.items).toHaveLength(3);
    expect(json.data.items[0].status).toBe('PERSISTED');
    expect(json.data.items[1].status).toBe('POST_NOT_FOUND');
    expect(json.data.items[2].status).toBe('PERSIST_FAILED');
  });

  it('3. HMAC 실패 (서명 불일치) → 401 INVALID_SIGNATURE', async () => {
    const body = {
      postId: POST_ID_1,
      metricType: 'ad_spend',
      value: 100,
      source: 'coupang_ads',
    };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);
    // 서명 변조 — 한 글자 변경
    const tampered = headers['x-mongpet-signature']!.replace(/.$/, (c) =>
      c === 'f' ? '0' : 'f',
    );
    headers['x-mongpet-signature'] = tampered;

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/ingest`,
      headers,
      payload: rawBody,
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_SIGNATURE');
    // 본문 영속 안 됨
    expect(prismaMock.creativeMetric.create).not.toHaveBeenCalled();
  });

  it('4. Bearer 토큰 누락 → 401 AUTH_REQUIRED', async () => {
    const body = {
      postId: POST_ID_1,
      metricType: 'ad_spend',
      value: 100,
      source: 'coupang_ads',
    };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);
    // Authorization 헤더 제거
    delete (headers as Record<string, string | undefined>)['authorization'];

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/ingest`,
      headers,
      payload: rawBody,
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('AUTH_REQUIRED');
    expect(prismaMock.creativeMetric.create).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/metrics/ingest — R-HBA P0-E 워크스페이스 화이트리스트', () => {
  const POST_ID_1 = '88888888-8888-8888-8888-888888888881';

  it('5. 화이트리스트 허용 workspace → PERSISTED', async () => {
    vi.stubEnv('INGEST_ALLOWED_WORKSPACES', WS_DEV);
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID_1,
      asset: { brief: { workspaceId: WS_DEV } },
    });
    prismaMock.creativeMetric.create.mockResolvedValue({ id: 'metric-5' });

    const body = { postId: POST_ID_1, metricType: 'fitting_starts', value: 80, source: 'manual' };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);

    const res = await app.inject({ method: 'POST', url: `${BASE}/ingest`, headers, payload: rawBody });

    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.data.persisted).toBe(1);
    expect(json.data.rejected).toBe(0);
    expect(prismaMock.creativeMetric.create).toHaveBeenCalledTimes(1);
  });

  it('6. 화이트리스트 비허용 workspace → WORKSPACE_NOT_ALLOWED (create 0)', async () => {
    vi.stubEnv('INGEST_ALLOWED_WORKSPACES', WS_DEV);
    prismaMock.creativePost.findFirst.mockResolvedValue({
      id: POST_ID_1,
      asset: { brief: { workspaceId: WS_OTHER } },
    });

    const body = { postId: POST_ID_1, metricType: 'impressions', value: 1000, source: 'coupang_ads' };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);

    const res = await app.inject({ method: 'POST', url: `${BASE}/ingest`, headers, payload: rawBody });

    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.data.persisted).toBe(0);
    expect(json.data.rejected).toBe(1);
    expect(json.data.items[0].status).toBe('WORKSPACE_NOT_ALLOWED');
    expect(prismaMock.creativeMetric.create).not.toHaveBeenCalled();
  });

  it('7. production + 화이트리스트 미설정 → 503 INGEST_WHITELIST_MISSING', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('INGEST_HMAC_SECRET', TEST_HMAC_SECRET);
    vi.stubEnv('INGEST_BEARER_TOKEN', TEST_BEARER_TOKEN);
    vi.stubEnv('INGEST_ALLOWED_WORKSPACES', ''); // 빈 문자열 → null(미설정)

    const body = { postId: POST_ID_1, metricType: 'clicks', value: 10, source: 'manual' };
    const rawBody = JSON.stringify(body);
    const headers = buildIngestHeaders('POST', '/api/admin/metrics/ingest', rawBody);

    const res = await app.inject({ method: 'POST', url: `${BASE}/ingest`, headers, payload: rawBody });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('INGEST_WHITELIST_MISSING');
    expect(prismaMock.creativeMetric.create).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'test'); // 누수 방지 복원
  });
});
