/**
 * POST /api/creative/assets/:id/product-truth-check 통합 테스트.
 *
 * 회귀 가드:
 *  - 성공: body.product 명시 → PASS / 불일치(color) → FAIL + mismatches
 *  - brief.spec.productSnapshot fallback (body.product 미명시 시)
 *  - PRODUCT_SOURCE_MISSING 400 (양쪽 둘 다 없음)
 *  - SEC-01: asset 이 타 workspace brief 소속 → 404 (findFirst where 의 brief.workspaceId 단언)
 *  - RBAC: VIEWER → 403 + productTruthCheck.create 미호출
 *  - 잘못된 UUID → 400
 *  - 멱등 교체: 같은 asset 재호출 시 deleteMany 호출됨 (누적 0 정책)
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

import { buildTestApp, claimsA, authHeader, WS_A } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const ASSET_ID = '99999999-9999-9999-9999-999999999999';
const BRIEF_ID = '88888888-8888-8888-8888-888888888888';

/** asset + brief 의 정상 조합 (workspace A 소속). */
function mockAssetOwned(briefSpec: Record<string, unknown> = {}, assetContent: Record<string, unknown> = {}): void {
  prismaMock.creativeAsset.findFirst.mockResolvedValue({
    id: ASSET_ID,
    briefId: BRIEF_ID,
    type: 'CAROUSEL',
    status: 'GENERATED',
    aiDisclosed: true,
    content: assetContent,
    brief: {
      id: BRIEF_ID,
      workspaceId: WS_A,
      spec: briefSpec,
    },
  });
}

describe('POST /assets/:id/product-truth-check — 성공', () => {
  it('body.product 명시 + 색상 일치 → PASS', async () => {
    mockAssetOwned();
    prismaMock.productTruthCheck.create.mockResolvedValue({
      id: 'pt-1',
      assetId: ASSET_ID,
      status: 'PASS',
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        product: { color: '베이지', sizes: ['S', 'M'] },
        claims: { color: '베이지' },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('PASS');
    expect(body.data.details).toEqual([]);
    expect(prismaMock.productTruthCheck.create).toHaveBeenCalled();
    const createArg = prismaMock.productTruthCheck.create.mock.calls[0][0] as {
      data: { assetId: string; status: string };
    };
    expect(createArg.data.assetId).toBe(ASSET_ID);
    expect(createArg.data.status).toBe('PASS');
  });

  it('body.product 명시 + 색상 불일치 → FAIL + COLOR_MISMATCH', async () => {
    mockAssetOwned();
    prismaMock.productTruthCheck.create.mockResolvedValue({ id: 'pt-2', status: 'FAIL' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        product: { color: '베이지' },
        claims: { color: '핑크' }, // 불일치
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.status).toBe('FAIL');
    expect(body.data.details).toHaveLength(1);
    expect(body.data.details[0].code).toBe('COLOR_MISMATCH');
  });

  it('body.product 없음 → brief.spec.productSnapshot fallback (FAIL 예시 — 사이즈 불일치)', async () => {
    mockAssetOwned(
      {
        // brief.spec
        productSnapshot: { color: '카키', sizes: ['S', 'M', 'L'] },
      },
      {
        // asset.content — XL 사이즈를 주장
        sizes: ['XL'],
      },
    );
    prismaMock.productTruthCheck.create.mockResolvedValue({ id: 'pt-3', status: 'FAIL' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('FAIL');
    expect(res.json().data.details[0].code).toBe('SIZE_MISMATCH');
    expect(res.json().data.product.color).toBe('카키');
  });
});

describe('POST /assets/:id/product-truth-check — 실패 경로', () => {
  it('body.product 없음 + brief.spec.productSnapshot 없음 → 400 PRODUCT_SOURCE_MISSING', async () => {
    mockAssetOwned({}, {});
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('PRODUCT_SOURCE_MISSING');
    expect(prismaMock.productTruthCheck.create).not.toHaveBeenCalled();
  });

  it('타 workspace asset → 404 + findFirst where 의 brief.workspaceId 단언 (SEC-01)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { product: { color: 'x' } },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const findArg = prismaMock.creativeAsset.findFirst.mock.calls[0][0] as {
      where: { brief: { workspaceId: string } };
    };
    expect(findArg.where.brief.workspaceId).toBe(WS_A);
    expect(prismaMock.productTruthCheck.create).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 + handler 진입 전 차단 (asset.findFirst 미호출)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { product: { color: 'x' } },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.creativeAsset.findFirst).not.toHaveBeenCalled();
  });

  it('잘못된 UUID → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/not-a-uuid/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { product: { color: 'x' } },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('무인증 → 401 (전 라우트 authenticate hook)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      payload: { product: {} },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('멱등 교체 — 같은 asset 호출 시 deleteMany 가 create 전에 호출됨', async () => {
    mockAssetOwned();
    prismaMock.productTruthCheck.create.mockResolvedValue({ id: 'pt-4', status: 'PASS' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/product-truth-check`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { product: { color: 'beige' }, claims: { color: 'beige' } },
    });
    expect(res.statusCode).toBe(200);
    // $transaction 배열 첫 요소 = deleteMany, 두 번째 = create
    expect(prismaMock.productTruthCheck.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { assetId: ASSET_ID } }),
    );
    expect(prismaMock.productTruthCheck.create).toHaveBeenCalled();
  });
});
