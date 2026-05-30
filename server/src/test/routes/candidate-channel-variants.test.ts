/**
 * Candidate channelVariants 편집 — PATCH /api/candidates/:id/channel-variants
 * (R29 Step 2-B-1b, 송민호).
 *
 * 회귀 가드 8 케이스:
 *   (1) PATCH valid 3채널 → 200 + product.channelVariants 갱신 + AuditLog 생성
 *   (2) PATCH invalid channel key (naverpay) → 400 + UNKNOWN_CHANNEL_KEY
 *   (3) PATCH feeRate 0.5 → 400 + PRICING_FEE_RATE_OUT_OF_RANGE
 *   (4) PATCH copy 공백 → 400 + COPY_INVALID
 *   (5) PATCH 빈 객체 {} → 200 (검증 skip — 회귀 0)
 *   (6) PATCH body 누락 → 400 + VALIDATION_ERROR
 *   (7) PATCH VIEWER role → 403 FORBIDDEN
 *   (8) PATCH 타 workspace candidate → 404 NOT_FOUND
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
const CAND_A = '33333333-3333-3333-3333-333333333333';

const VALID_3CH = {
  coupang: {
    copy: '강아지 패딩 - 겨울 방한',
    images: ['https://cdn.example.com/a.jpg'],
    utm: 'utm_source=coupang&utm_medium=organic&utm_campaign=dog-apparel',
    pricing: { feeRate: 0.078 },
    policy: { allowAds: true },
  },
  smartstore: {
    copy: '강아지 패딩 검색어',
    images: ['https://cdn.example.com/a.jpg'],
    utm: 'utm_source=smartstore',
    pricing: { feeRate: 0.0585 },
    policy: { allowAds: true },
  },
  gmarket: {
    copy: '강아지 패딩 헤드라인',
    images: ['https://cdn.example.com/a.jpg'],
    utm: 'utm_source=gmarket',
    pricing: { feeRate: 0.07 },
    policy: { allowAds: true },
  },
};

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

describe('R29 Step 2-B-1b — Candidate channelVariants 편집 (PATCH)', () => {
  it('(1) PATCH valid 3채널 → 200 + product.channelVariants 갱신 + AuditLog 생성', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CAND_A,
      product: { title: '강아지 패딩', imageUrls: ['https://cdn.example.com/a.jpg'] },
    });
    prismaMock.sourcingCandidate.update.mockResolvedValue({
      id: CAND_A,
      product: { title: '강아지 패딩', imageUrls: ['https://cdn.example.com/a.jpg'], channelVariants: VALID_3CH },
    });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    prismaMock.$transaction.mockImplementation(async (calls) => {
      if (Array.isArray(calls)) return Promise.all(calls);
      return calls(prismaMock);
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { channelVariants: VALID_3CH },
    });
    expect(res.statusCode).toBe(200);

    // product 키 보존 + channelVariants merge
    expect(prismaMock.sourcingCandidate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CAND_A },
        data: expect.objectContaining({
          product: expect.objectContaining({
            title: '강아지 패딩',
            imageUrls: ['https://cdn.example.com/a.jpg'],
            channelVariants: VALID_3CH,
          }),
        }),
      }),
    );

    // AuditLog 생성 (R8 컨벤션)
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workspaceId: WS_A,
          actorUserId: claimsA.OPERATOR.userId,
          action: 'CANDIDATE_CHANNEL_VARIANTS_UPDATED',
          targetType: 'sourcing_candidate',
          targetId: CAND_A,
          metadata: expect.objectContaining({
            candidateId: CAND_A,
            channelKeys: ['coupang', 'smartstore', 'gmarket'],
          }),
        }),
      }),
    );
  });

  it('(2) PATCH invalid channel key (naverpay) → 400 + UNKNOWN_CHANNEL_KEY', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        channelVariants: { ...VALID_3CH, naverpay: { copy: 'x', images: [], utm: 'x', pricing: { feeRate: 0.08 }, policy: { allowAds: true } } },
      },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: { code: string; details: Array<{ code: string; channel?: string }> } };
    expect(body.error.code).toBe('CHANNEL_VARIANTS_INVALID');
    expect(body.error.details.some((e) => e.code === 'UNKNOWN_CHANNEL_KEY' && e.channel === 'naverpay')).toBe(true);
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  it('(3) PATCH feeRate 0.5 → 400 + PRICING_FEE_RATE_OUT_OF_RANGE', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        channelVariants: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, pricing: { feeRate: 0.5 } } },
      },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: { details: Array<{ code: string }> } };
    expect(body.error.details.some((e) => e.code === 'PRICING_FEE_RATE_OUT_OF_RANGE')).toBe(true);
  });

  it('(4) PATCH copy 공백 → 400 + COPY_INVALID', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        channelVariants: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, copy: '   ' } },
      },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: { details: Array<{ code: string }> } };
    expect(body.error.details.some((e) => e.code === 'COPY_INVALID')).toBe(true);
  });

  it('(5) PATCH 빈 객체 {} → 200 (검증 skip — 회귀 0)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CAND_A,
      product: { title: '강아지 패딩' },
    });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_A });
    prismaMock.auditLog.create.mockResolvedValue({ id: 'audit-2' });
    prismaMock.$transaction.mockImplementation(async (calls) => {
      if (Array.isArray(calls)) return Promise.all(calls);
      return calls(prismaMock);
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { channelVariants: {} },
    });
    expect(res.statusCode).toBe(200);
  });

  it('(6) PATCH body 누락 → 400 + VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('(7) PATCH VIEWER role → 403 FORBIDDEN', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { channelVariants: VALID_3CH },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  it('(8) PATCH 타 workspace candidate → 404 NOT_FOUND', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/channel-variants`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { channelVariants: VALID_3CH },
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });
});
