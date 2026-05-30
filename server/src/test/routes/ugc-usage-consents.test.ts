/**
 * UgcUsageConsent CRUD 통합테스트.
 *
 * 회귀 가드: CRUD + SEC-01/02 + RBAC (DELETE 만 APPROVER, 법적 증빙) + onlyValid 필터 (광고 게이트 친화).
 * 18 lock #4 연관 — 동의 기록의 권리 검증 흐름.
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

import { buildTestApp, claimsA, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const CONSENT_ID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const BASE = '/api/ugc-usage-consents';

describe('UgcUsageConsent — CRUD + 보안 + 18 lock #4 흐름', () => {
  it('POST / (OPERATOR) — 201 + SEC-02 (workspaceId 위조 무시)', async () => {
    prismaMock.ugcUsageConsent.create.mockResolvedValue({
      id: CONSENT_ID,
      workspaceId: WS_A,
      consent: { source: 'instagram-dm', scope: 'product-ads' },
      assetRef: 'asset-12345',
      grantedAt: new Date('2026-05-23T00:00:00Z'),
      expiresAt: null,
    });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        workspaceId: WS_B, // 위조
        consent: { source: 'instagram-dm', scope: 'product-ads' },
        assetRef: 'asset-12345',
      },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.ugcUsageConsent.create.mock.calls[0][0] as {
      data: { workspaceId: string; consent: unknown; assetRef?: string | null };
    };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.assetRef).toBe('asset-12345');
  });

  it('POST / — expiresAt 명시 시 Date 객체로 prisma 호출', async () => {
    prismaMock.ugcUsageConsent.create.mockResolvedValue({ id: CONSENT_ID });
    const expiresAt = '2027-12-31T23:59:59.000Z';
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { consent: {}, expiresAt },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.ugcUsageConsent.create.mock.calls[0][0] as { data: { expiresAt?: Date | null } };
    expect(arg.data.expiresAt).toBeInstanceOf(Date);
    expect((arg.data.expiresAt as Date).toISOString()).toBe(expiresAt);
  });

  it('GET /?onlyValid=true → OR ([expiresAt null, expiresAt gt now])', async () => {
    prismaMock.ugcUsageConsent.findMany.mockResolvedValue([]);
    prismaMock.ugcUsageConsent.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?onlyValid=true`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.ugcUsageConsent.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; OR?: Array<{ expiresAt: null | { gt: Date } }> };
    };
    expect(callArg.where.workspaceId).toBe(WS_A);
    expect(Array.isArray(callArg.where.OR)).toBe(true);
    expect(callArg.where.OR?.length).toBe(2);
    expect(callArg.where.OR?.[0]).toEqual({ expiresAt: null });
    // 두 번째 분기는 `{ expiresAt: { gt: <Date> } }`
    const second = callArg.where.OR?.[1] as { expiresAt: { gt: Date } };
    expect(second.expiresAt.gt).toBeInstanceOf(Date);
  });

  it('GET /?onlyValid=false → where.expiresAt = { lte: <now> } (만료된 것만)', async () => {
    prismaMock.ugcUsageConsent.findMany.mockResolvedValue([]);
    prismaMock.ugcUsageConsent.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?onlyValid=false`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.ugcUsageConsent.findMany.mock.calls[0][0] as {
      where: { expiresAt?: { lte: Date } };
    };
    expect(callArg.where.expiresAt).toBeDefined();
    expect(callArg.where.expiresAt?.lte).toBeInstanceOf(Date);
  });

  it('GET /?assetRef=asset-12345 → where.assetRef 정확일치', async () => {
    prismaMock.ugcUsageConsent.findMany.mockResolvedValue([]);
    prismaMock.ugcUsageConsent.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?assetRef=asset-12345`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.ugcUsageConsent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A, assetRef: 'asset-12345' } }),
    );
  });

  it('OPERATOR DELETE → 403 (APPROVER 전용 — 법적 증빙 자산)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${CONSENT_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.ugcUsageConsent.delete).not.toHaveBeenCalled();
  });

  it('OWNER DELETE → 200 (APPROVER 통과)', async () => {
    prismaMock.ugcUsageConsent.findFirst.mockResolvedValue({ id: CONSENT_ID });
    prismaMock.ugcUsageConsent.delete.mockResolvedValue({ id: CONSENT_ID });
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${CONSENT_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ deleted: true });
  });

  it('POST / 잘못된 expiresAt(비-ISO 문자열) → 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { consent: {}, expiresAt: '2027/12/31' },
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.ugcUsageConsent.create).not.toHaveBeenCalled();
  });
});
