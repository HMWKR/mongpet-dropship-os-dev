/**
 * QA 멱등 재실행 통합테스트 — fastify.inject + prisma mock.
 *
 * POST /api/creative/assets/:id/qa 를 2회 호출해도 ComplianceCheck/GuardResult 가
 * "누적(create N건)"이 아니라 "교체(deleteMany → createMany)"되는지 단언.
 * (be-insights 2026-05-23 'QA 재실행 데이터 위생 — 멱등 교체' 회귀 고정.)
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

import { buildTestApp, claimsA, authHeader } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const ASSET_ID = '77777777-7777-7777-7777-777777777777';

// AI 표시된 FEED_AD 자산 — AI_DISCLOSURE PASS, CLAIM_RISK 는 텍스트에 위험표현 없으면 PASS.
function passingAsset() {
  return {
    id: ASSET_ID,
    type: 'FEED_AD',
    aiDisclosed: true,
    status: 'GENERATED',
    content: { headline: '강아지 옷', body: '편안한 착용감' },
    brief: { spec: {} }, // usesUgc 미지정 → UGC_CONSENT 비적용 (checks 2건 유지)
  };
}

describe('QA 멱등 — deleteMany → createMany (누적 아님)', () => {
  it('단일 호출: deleteMany(2) + createMany(2) 호출, plain create 미사용', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(passingAsset());
    prismaMock.creativeAsset.update.mockResolvedValue({ ...passingAsset(), status: 'QA_PASSED' });

    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/qa`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.overall).toBe('PASS');

    // 교체 시맨틱: 기존 ComplianceCheck/GuardResult 삭제 후 일괄 생성.
    expect(prismaMock.creativeComplianceCheck.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.guardResult.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.creativeComplianceCheck.createMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.guardResult.createMany).toHaveBeenCalledTimes(1);
    // 누적(개별 create) 금지 회귀 가드.
    expect(prismaMock.creativeComplianceCheck.create).not.toHaveBeenCalled();
    expect(prismaMock.guardResult.create).not.toHaveBeenCalled();
    // deleteMany 가 해당 asset 스코프로 호출됨.
    expect(prismaMock.creativeComplianceCheck.deleteMany).toHaveBeenCalledWith({
      where: { assetId: ASSET_ID },
    });
  });

  it('2회 호출: 매번 deleteMany 선행 → 누적 없이 항상 최신 2건만 유지', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(passingAsset());
    prismaMock.creativeAsset.update.mockResolvedValue({ ...passingAsset(), status: 'QA_PASSED' });

    for (let i = 0; i < 2; i++) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/creative/assets/${ASSET_ID}/qa`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: {},
      });
      expect(res.statusCode).toBe(200);
    }

    // 2회 모두 deleteMany 선행 (재실행마다 교체) — 누적이면 deleteMany 가 없거나 createMany 만 늘어남.
    expect(prismaMock.creativeComplianceCheck.deleteMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.guardResult.deleteMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.creativeComplianceCheck.createMany).toHaveBeenCalledTimes(2);
    // 각 createMany 는 guardType 당 1건씩 정확히 2건(AI_DISCLOSURE + CLAIM_RISK) — 누적되지 않음.
    for (const call of prismaMock.creativeComplianceCheck.createMany.mock.calls) {
      const arg = call[0] as { data: unknown[] };
      expect(arg.data).toHaveLength(2);
    }
    // $transaction 으로 원자화 (delete+create 가 한 트랜잭션).
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  });

  it('타 workspace asset → 404 (SEC-01), QA 트랜잭션 미실행', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/qa`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativeComplianceCheck.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('usesUgc 자산 + 동의 없음 → UGC_CONSENT 추가로 createMany 3건 + overall FAIL', async () => {
    const ugcAsset = {
      id: ASSET_ID,
      type: 'FEED_AD',
      aiDisclosed: true,
      status: 'GENERATED',
      content: { headline: '반려견 일상', body: '실사용 후기' },
      brief: { spec: { usesUgc: true } },
    };
    prismaMock.creativeAsset.findFirst.mockResolvedValue(ugcAsset);
    prismaMock.ugcUsageConsent.findFirst.mockResolvedValue(null); // 동의 없음 → UGC_CONSENT FAIL
    prismaMock.creativeAsset.update.mockResolvedValue({ ...ugcAsset, status: 'QA_FAILED' });

    const res = await app.inject({
      method: 'POST',
      url: `/api/creative/assets/${ASSET_ID}/qa`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {},
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.overall).toBe('FAIL');
    // AI_DISCLOSURE + CLAIM_RISK + UGC_CONSENT = 3건 (flag-gated 추가).
    const arg = prismaMock.creativeComplianceCheck.createMany.mock.calls[0][0] as { data: unknown[] };
    expect(arg.data).toHaveLength(3);
  });
});
