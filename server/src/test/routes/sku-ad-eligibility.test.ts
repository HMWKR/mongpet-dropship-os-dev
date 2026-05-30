/**
 * POST /api/creative/assets/:id/sku-ad-eligibility 통합 테스트.
 *
 * 회귀 가드:
 *  - 성공: 4 boolean 모두 true → PASS
 *  - 실패: imageRightsOk=false → FAIL + IMAGE_RIGHTS_UNCLEAR (18 lock #4 권리 불명확 SKU 광고 금지)
 *  - 실패: 복합 — kcOk=false + inventoryOk=false → FAIL + 2 codes
 *  - upsert 멱등성: 같은 asset 호출 시 upsert(where.assetId) 호출됨
 *  - VALIDATION_ERROR: boolean 누락(kcOk만) → 400
 *  - SEC-01: 타 workspace asset → 404 (findFirst brief.workspaceId 단언)
 *  - RBAC: VIEWER → 403 + upsert 미호출
 *  - 잘못된 UUID → 400
 *  - 무인증 → 401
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

const ASSET_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const PASS_BODY = { kcOk: true, imageRightsOk: true, inventoryOk: true, supplierOk: true };

describe('POST /assets/:id/sku-ad-eligibility — 성공', () => {
  it('4 boolean 모두 true → PASS', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID });
    prismaMock.skuAdEligibility.upsert.mockResolvedValue({
      id: 'sku-1',
      assetId: ASSET_ID,
      status: 'PASS',
      checks: PASS_BODY,
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: PASS_BODY,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('PASS');
    expect(body.data.details).toEqual([]);
    expect(body.data.input).toEqual(PASS_BODY);
    // upsert where.assetId 단언 — assetId @unique 활용
    const upsertArg = prismaMock.skuAdEligibility.upsert.mock.calls[0][0] as {
      where: { assetId: string };
      create: { status: string };
      update: { status: string };
    };
    expect(upsertArg.where.assetId).toBe(ASSET_ID);
    expect(upsertArg.create.status).toBe('PASS');
    expect(upsertArg.update.status).toBe('PASS');
  });

  it('imageRightsOk=false → FAIL + IMAGE_RIGHTS_UNCLEAR (18 lock #4)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID });
    prismaMock.skuAdEligibility.upsert.mockResolvedValue({ id: 'sku-2', status: 'FAIL' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { ...PASS_BODY, imageRightsOk: false },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.status).toBe('FAIL');
    expect(body.data.details).toHaveLength(1);
    expect(body.data.details[0].code).toBe('IMAGE_RIGHTS_UNCLEAR');
  });

  it('kcOk=false + inventoryOk=false → FAIL + 2 codes', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID });
    prismaMock.skuAdEligibility.upsert.mockResolvedValue({ id: 'sku-3', status: 'FAIL' });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { kcOk: false, imageRightsOk: true, inventoryOk: false, supplierOk: true },
    });
    expect(res.statusCode).toBe(200);
    const codes = (res.json().data.details as Array<{ code: string }>).map((d) => d.code);
    expect(codes).toContain('KC_NOT_OK');
    expect(codes).toContain('INVENTORY_INSUFFICIENT');
    expect(codes).toHaveLength(2);
  });
});

describe('POST /assets/:id/sku-ad-eligibility — 실패 경로', () => {
  it('boolean 누락 (kcOk 만 전송) → 400 VALIDATION_ERROR', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({ id: ASSET_ID });
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { kcOk: true },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.skuAdEligibility.upsert).not.toHaveBeenCalled();
  });

  it('타 workspace asset → 404 + findFirst brief.workspaceId 단언 (SEC-01)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: PASS_BODY,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const findArg = prismaMock.creativeAsset.findFirst.mock.calls[0][0] as {
      where: { brief: { workspaceId: string } };
    };
    expect(findArg.where.brief.workspaceId).toBe(WS_A);
    expect(prismaMock.skuAdEligibility.upsert).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 + 핸들러 진입 전 차단 (findFirst·upsert 미호출)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: PASS_BODY,
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.creativeAsset.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.skuAdEligibility.upsert).not.toHaveBeenCalled();
  });

  it('잘못된 UUID → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/not-uuid/sku-ad-eligibility`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: PASS_BODY,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('무인증 → 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/sku-ad-eligibility`,
      payload: PASS_BODY,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});
