/**
 * Creative Finder 라우트 통합테스트 — R23-3 NEW-9 (송민호, 2026-05-24).
 *
 * gap-analysis-r12 §9-B NEW-10 — Minea AI Creative Finder 벤치마크.
 *
 * 회귀 가드 (5 케이스):
 *   1. POST /recommend OPERATOR — 200 + matchedAds + suggestedCopy/hashtags/rationale + SEC-01
 *   2. POST /recommend candidate 없음 (다른 워크스페이스 candidate) → 404 NOT_FOUND (SEC-01)
 *   3. POST /recommend VIEWER → 403 (OPERATOR 이상만)
 *   4. POST /recommend body 검증 실패 (candidateId 누락) → 400 VALIDATION_ERROR
 *   5. POST /recommend channels=[FACEBOOK] 필터 → where.source.in 단언 + matchedAds 빈 배열도 정상 응답 (rationale 분기)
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

const CANDIDATE_ID = 'aaaaaaaa-1111-2222-3333-444444444444';
const AD_ID_1 = 'cccccccc-cccc-cccc-cccc-cccccccccc01';
const AD_ID_2 = 'cccccccc-cccc-cccc-cccc-cccccccccc02';
const BASE = '/api/admin/creative-finder';

describe('Creative Finder — POST /recommend (R23-3 NEW-9)', () => {
  it('OPERATOR → 200 + matchedAds + suggestedCopy/hashtags/rationale (SEC-01 candidate 워크스페이스 격리)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CANDIDATE_ID,
      product: { title: '겨울 패딩 강아지옷', category: 'APPAREL', tags: ['COAT', 'PADDING'] },
      pricing: { supplyPrice: 12000 },
    });
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([
      {
        id: AD_ID_1,
        source: 'FACEBOOK',
        advertiserName: '멍펫스튜디오',
        payload: { copy: '겨울 패딩 신상품 - 따뜻함 + 패션', imageUrl: 'https://img.example/1.jpg' },
        metrics: { velocityScore: 0.85 },
        aiScore: 80,
        categoryPath: ['DOG', 'APPAREL', 'COAT'],
      },
      {
        id: AD_ID_2,
        source: 'INSTAGRAM',
        advertiserName: '댕댕이쇼핑',
        payload: { copy: '강아지 액세서리 모음', imageUrl: 'https://img.example/2.jpg' },
        metrics: { velocityScore: 0.4 },
        aiScore: 50,
        categoryPath: ['DOG', 'ACCESSORY'],
      },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/recommend`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateId: CANDIDATE_ID },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as {
      matchedAds: Array<{ adSnapshotId: string; similarity: number; aiScore: number }>;
      suggestedCopy: string;
      suggestedHashtags: string[];
      rationale: string;
    };

    // matchedAds — similarity DESC, 첫 광고가 더 유사 (categoryFit + velocity 모두 높음).
    expect(body.matchedAds.length).toBe(2);
    expect(body.matchedAds[0]!.adSnapshotId).toBe(AD_ID_1);
    expect(body.matchedAds[0]!.similarity).toBeGreaterThanOrEqual(body.matchedAds[1]!.similarity);

    // suggestedCopy/hashtags/rationale 영속
    expect(typeof body.suggestedCopy).toBe('string');
    expect(body.suggestedCopy.length).toBeGreaterThan(0);
    expect(Array.isArray(body.suggestedHashtags)).toBe(true);
    expect(body.suggestedHashtags.length).toBe(5);
    expect(typeof body.rationale).toBe('string');
    expect(body.rationale.length).toBeGreaterThan(0);

    // SEC-01 단언: candidate 조회 시 run.workspaceId 가 호출자 WS_A.
    const findFirstArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0][0] as {
      where: { id: string; run: { workspaceId: string } };
    };
    expect(findFirstArg.where.id).toBe(CANDIDATE_ID);
    expect(findFirstArg.where.run.workspaceId).toBe(WS_A);

    // SEC-01 단언: ads.findMany 시 workspaceId 호출자 WS_A.
    const adsFindArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { workspaceId: string };
    };
    expect(adsFindArg.where.workspaceId).toBe(WS_A);
  });

  it('candidate 없음 (다른 워크스페이스 candidate) → 404 NOT_FOUND', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/recommend`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateId: CANDIDATE_ID },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // ads.findMany 호출 안 됨 (조기 종결).
    expect(prismaMock.externalAdSnapshot.findMany).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 FORBIDDEN (OPERATOR 이상만)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/recommend`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { candidateId: CANDIDATE_ID },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('body 검증 실패 (candidateId 누락) → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/recommend`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {}, // candidateId 누락
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('channels=[FACEBOOK] 필터 → where.source.in=[FACEBOOK] + matchedAds 빈 배열일 때도 정상 rationale', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CANDIDATE_ID,
      product: { title: '특이 상품', category: 'TOY' }, // 비-펫의류 — 매칭 어려움
      pricing: {},
    });
    prismaMock.externalAdSnapshot.findMany.mockResolvedValue([]); // 매칭 후보 없음

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/recommend`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateId: CANDIDATE_ID, channels: ['FACEBOOK'] },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data as {
      matchedAds: unknown[];
      suggestedCopy: string;
      rationale: string;
    };
    expect(body.matchedAds).toEqual([]);
    expect(body.suggestedCopy.length).toBeGreaterThan(0);
    // rationale 분기 — 매칭 없을 때 안내 문구.
    expect(body.rationale).toContain('매칭된 광고가 없');

    const adsFindArg = prismaMock.externalAdSnapshot.findMany.mock.calls[0][0] as {
      where: { source?: { in?: string[] } };
    };
    expect(adsFindArg.where.source).toEqual({ in: ['FACEBOOK'] });
  });
});
