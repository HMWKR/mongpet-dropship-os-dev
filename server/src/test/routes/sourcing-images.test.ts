/**
 * 후보 검증 채널 — mock 어댑터 이미지/sourceUrl 풍부화 + sourcing.ts JSONB 영속 회귀 테스트.
 *
 * 사용자 요구사항 (2026-05-24, 송민호):
 *   "진짜 실제 상품을 우리가 여기서 소싱한 다음 검증을 해야"
 *   - 상품 이미지(여러 장) 시각 확인       → imageUrls ≥ 3 장
 *   - 원본 상세페이지 URL                  → sourceUrl (도매매/오너클랜 실 URL 패턴)
 *   - 권리 메타 (이미지/카피 권리 명확성)  → imageRightsStatus (CLEAR/UNCLEAR/UNKNOWN 다양성)
 *
 * 회귀 가드 (3축):
 *   (A) Mock 어댑터 fixture 직접 단언 — imageUrls 보유 + sourceUrl 도메인 정합 + 권리 상태 분포
 *   (B) POST /api/sourcing-runs 라이브 호출 — 후보 생성 시 candidate.product JSONB 에
 *       imageUrls/sourceUrl/imageRightsStatus 3 키 영속 단언
 *   (C) 18 lock #4 표면 — UNCLEAR/UNKNOWN fixture 존재 (향후 SkuAdEligibility Gate 통합 시 게이트 fail 시드)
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
import {
  MockDomeggookAdapter,
  MockOwnerclanAdapter,
  type WholesaleRawProduct,
  type ImageRightsStatus,
} from '../../lib/wholesale/index.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

// ─── (A) Mock 어댑터 fixture 직접 단언 — 풍부화 회귀 가드 ─────────────────────────
describe('Mock 어댑터 fixture — imageUrls/sourceUrl/imageRightsStatus 풍부화', () => {
  it('MockDomeggookAdapter: 모든 fixture 가 imageUrls ≥ 1 + sourceUrl 보유', async () => {
    const adapter = new MockDomeggookAdapter();
    const products = await adapter.search({});
    expect(products.length).toBeGreaterThanOrEqual(3); // 풍부화로 ≥3 장 (기존 2 → 5)

    for (const p of products) {
      // imageUrls 최소 1 (main 포함). 다수 fixture 는 3+ 장.
      expect(p.imageUrls).toBeDefined();
      expect(Array.isArray(p.imageUrls)).toBe(true);
      expect(p.imageUrls.length).toBeGreaterThanOrEqual(1);
      // imageUrls[0] 은 mainImageUrl 과 일치 (UI 첫 장 = 대표)
      expect(p.imageUrls[0]).toBe(p.mainImageUrl);

      // sourceUrl 정합 — 도매매 실 URL 패턴
      expect(p.sourceUrl).toMatch(/^https:\/\/domeggook\.com\/main\/product\/product\.php\?no=/);

      // imageRightsStatus 유효값
      expect(['CLEAR', 'UNCLEAR', 'UNKNOWN']).toContain(p.imageRightsStatus);
    }
  });

  it('MockDomeggookAdapter: 최소 1개 이상 fixture 가 imageUrls ≥ 3 장 (검증 채널 풍부)', async () => {
    const adapter = new MockDomeggookAdapter();
    const products = await adapter.search({});
    const rich = products.filter((p) => p.imageUrls.length >= 3);
    expect(rich.length).toBeGreaterThanOrEqual(1);
  });

  it('MockDomeggookAdapter: imageRightsStatus 분포 다양성 (CLEAR + UNCLEAR + UNKNOWN 각 ≥ 1)', async () => {
    const adapter = new MockDomeggookAdapter();
    const products = await adapter.search({});
    const statuses = new Set(products.map((p) => p.imageRightsStatus));
    expect(statuses.has('CLEAR')).toBe(true);
    expect(statuses.has('UNCLEAR')).toBe(true); // 18 lock #4 차단 시드
    expect(statuses.has('UNKNOWN')).toBe(true); // fail-safe fallback 시드
  });

  it('MockOwnerclanAdapter: 모든 fixture 가 imageUrls 보유 + sourceUrl V2 mall 패턴', async () => {
    const adapter = new MockOwnerclanAdapter();
    const products = await adapter.search({});
    expect(products.length).toBeGreaterThanOrEqual(2);

    for (const p of products) {
      expect(p.imageUrls.length).toBeGreaterThanOrEqual(1);
      expect(p.imageUrls[0]).toBe(p.mainImageUrl);
      expect(p.sourceUrl).toMatch(/^https:\/\/ownerclan\.com\/V2\/product\/item\.html\?prodCode=/);
      expect(['CLEAR', 'UNCLEAR', 'UNKNOWN']).toContain(p.imageRightsStatus);
    }
  });

  it('MockOwnerclanAdapter: imageRightsStatus 분포 (CLEAR 와 UNCLEAR 양립 — 18 lock #4 시뮬레이션)', async () => {
    const adapter = new MockOwnerclanAdapter();
    const products = await adapter.search({});
    const statuses = new Set(products.map((p) => p.imageRightsStatus));
    expect(statuses.has('CLEAR')).toBe(true);
    expect(statuses.has('UNCLEAR')).toBe(true);
  });

  it('sourceProductUrl 과 sourceUrl 동일 (backwards-compat — 두 키 동시 채움)', async () => {
    const adapter = new MockDomeggookAdapter();
    const products = await adapter.search({});
    for (const p of products) {
      expect(p.sourceProductUrl).toBe(p.sourceUrl);
    }
  });

  it('detailImageUrls 와 imageUrls 동시 채움 (backwards-compat — 기존 FE 코드 무영향)', async () => {
    const adapter = new MockDomeggookAdapter();
    const products = await adapter.search({});
    for (const p of products) {
      expect(Array.isArray(p.detailImageUrls)).toBe(true);
      // imageUrls 는 main + detail 합본 → length 가 detailImageUrls 보다 같거나 많아야 함
      expect(p.imageUrls.length).toBeGreaterThanOrEqual(p.detailImageUrls.length);
    }
  });

  it('이미지 URL 이 data URI SVG (외부 호스트 의존 0 — MOCK-FIXTURE-EXTERNAL-IMAGE-DNS 해소)', async () => {
    // R13-1 (2026-05-24, 오승현) — 외부 호스트 도메인 패턴 단언 → data URI prefix 단언으로 재작성.
    //   기존 단언은 mock fixture 이미지 URL 이 image.domeggook.com / image.ownerclan.com 패턴이어야 한다고
    //   강제 → E2E 환경 DNS 해소 실패로 console.error 누적(MOCK-FIXTURE-EXTERNAL-IMAGE-DNS-LIVE-RECURRENCE).
    //   R13-1 mock.ts 변경으로 외부 호스트 → 인라인 SVG data URI 전환. 본 단언도 동기 갱신.
    //   sourceUrl/sourceProductUrl 의 도매처 패턴은 여전히 실 호스트 패턴 모사 유지 (운영자 직접 확인 채널).
    const dg = await new MockDomeggookAdapter().search({});
    for (const p of dg) {
      for (const url of p.imageUrls) {
        expect(url).toMatch(/^data:image\/svg\+xml;base64,/);
      }
    }
    const oc = await new MockOwnerclanAdapter().search({});
    for (const p of oc) {
      for (const url of p.imageUrls) {
        expect(url).toMatch(/^data:image\/svg\+xml;base64,/);
      }
    }
  });
});

// ─── (B) sourcing.ts 라이브 호출 — candidate.product JSONB 영속 단언 ──────────────
describe('POST /api/sourcing-runs — candidate.product JSONB 에 imageUrls/sourceUrl/imageRightsStatus 영속', () => {
  it('OPERATOR 토큰으로 run 생성 시 mock 어댑터 후보가 product.imageUrls/sourceUrl/imageRightsStatus 저장', async () => {
    // 실 어댑터 fixture 가 prisma.sourcingCandidate.create 호출로 흘러간다.
    // mock prisma 가 호출 인자(data.product)를 캡처해 단언.
    prismaMock.sourcingRun.create.mockResolvedValue({
      id: 'run-1',
      workspaceId: WS_A,
      status: 'RUNNING',
    });
    prismaMock.sourcingRun.update.mockResolvedValue({
      id: 'run-1',
      workspaceId: WS_A,
      status: 'SUCCEEDED',
      totalCandidates: 8,
    });
    prismaMock.wholesaleSkuSnapshot.create.mockImplementation(async (args: unknown) => ({
      id: `snap-${(args as { data: { sourceProductId: string } }).data.sourceProductId}`,
    }));
    prismaMock.sourcingCandidate.create.mockImplementation(async (args: unknown) => ({
      id: `cand-${(args as { data: { snapshotId: string } }).data.snapshotId}`,
    }));
    prismaMock.opportunityScore.create.mockResolvedValue(undefined);

    const res = await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        // R37 Z-28 fix: keyword 또는 categoryPath 필수 (검색어 → '강아지' 지정)
        searchIntent: { keyword: '강아지' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK', 'OWNERCLAN'],
      },
    });

    expect(res.statusCode).toBe(201);

    // candidate.create 호출 인자 단언 — product JSONB 안에 신규 3 키 필수
    const calls = prismaMock.sourcingCandidate.create.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(3); // 5 도매매 + 3 오너클랜 = 8 후보
    for (const call of calls) {
      const data = (call[0] as { data: { product: Record<string, unknown> } }).data;
      const product = data.product as {
        imageUrls: string[];
        sourceUrl: string;
        imageRightsStatus: ImageRightsStatus;
        images: { mainImageUrl: string; detailImageUrls: string[] };
      };

      // 사용자 요구사항 3축
      expect(Array.isArray(product.imageUrls)).toBe(true);
      expect(product.imageUrls.length).toBeGreaterThanOrEqual(1);
      expect(typeof product.sourceUrl).toBe('string');
      expect(product.sourceUrl.length).toBeGreaterThan(0);
      expect(['CLEAR', 'UNCLEAR', 'UNKNOWN']).toContain(product.imageRightsStatus);

      // backwards-compat — 기존 images 키 동시 영속
      expect(product.images).toBeDefined();
      expect(typeof product.images.mainImageUrl).toBe('string');
    }
  });

  it('candidate.product 안에 UNCLEAR 권리 후보가 최소 1건 영속 (18 lock #4 게이트 시드)', async () => {
    prismaMock.sourcingRun.create.mockResolvedValue({ id: 'run-2', workspaceId: WS_A, status: 'RUNNING' });
    prismaMock.sourcingRun.update.mockResolvedValue({ id: 'run-2', status: 'SUCCEEDED', totalCandidates: 8 });
    prismaMock.wholesaleSkuSnapshot.create.mockResolvedValue({ id: 'snap-x' });
    prismaMock.sourcingCandidate.create.mockResolvedValue({ id: 'cand-x' });
    prismaMock.opportunityScore.create.mockResolvedValue(undefined);

    await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        // R37 Z-28 fix: keyword 또는 categoryPath 필수
        searchIntent: { keyword: '강아지' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK', 'OWNERCLAN'],
      },
    });

    const calls = prismaMock.sourcingCandidate.create.mock.calls;
    const statuses = calls.map((c) => {
      const data = (c[0] as { data: { product: { imageRightsStatus: ImageRightsStatus } } }).data;
      return data.product.imageRightsStatus;
    });
    // UNCLEAR 가 최소 1건 영속 → SkuAdEligibility Gate 통합 시 광고 차단 시드
    expect(statuses).toContain('UNCLEAR');
    // CLEAR 도 최소 1건 → 정상 광고 통과 시드 (게이트 통과 회귀 가드)
    expect(statuses).toContain('CLEAR');
  });

  it('sourceUrl 이 도매매·오너클랜 실 URL 패턴으로 영속 (운영자 직접 확인 채널 보존)', async () => {
    prismaMock.sourcingRun.create.mockResolvedValue({ id: 'run-3', workspaceId: WS_A, status: 'RUNNING' });
    prismaMock.sourcingRun.update.mockResolvedValue({ id: 'run-3', status: 'SUCCEEDED', totalCandidates: 8 });
    prismaMock.wholesaleSkuSnapshot.create.mockResolvedValue({ id: 'snap-x' });
    prismaMock.sourcingCandidate.create.mockResolvedValue({ id: 'cand-x' });
    prismaMock.opportunityScore.create.mockResolvedValue(undefined);

    await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        // R37 Z-28 fix: keyword 또는 categoryPath 필수
        searchIntent: { keyword: '강아지' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK', 'OWNERCLAN'],
      },
    });

    const calls = prismaMock.sourcingCandidate.create.mock.calls;
    const urls = calls.map((c) => {
      const data = (c[0] as { data: { product: { sourceUrl: string } } }).data;
      return data.product.sourceUrl;
    });
    // 두 플랫폼 URL 패턴이 모두 영속됨
    expect(urls.some((u) => u.includes('domeggook.com/main/product/product.php?no='))).toBe(true);
    expect(urls.some((u) => u.includes('ownerclan.com/V2/product/item.html?prodCode='))).toBe(true);
  });
});

// ─── (C) WholesaleSkuSnapshot.rawData — 신규 필드 raw 보존 단언 ────────────────────
describe('WholesaleSkuSnapshot.rawData — 신규 필드 raw 보존 (실 어댑터 응답 추적성)', () => {
  it('snapshot.rawData JSONB 에 imageUrls/sourceUrl/imageRightsStatus 원본 키 포함', async () => {
    prismaMock.sourcingRun.create.mockResolvedValue({ id: 'run-4', workspaceId: WS_A, status: 'RUNNING' });
    prismaMock.sourcingRun.update.mockResolvedValue({ id: 'run-4', status: 'SUCCEEDED' });
    prismaMock.wholesaleSkuSnapshot.create.mockResolvedValue({ id: 'snap-x' });
    prismaMock.sourcingCandidate.create.mockResolvedValue({ id: 'cand-x' });
    prismaMock.opportunityScore.create.mockResolvedValue(undefined);

    await app.inject({
      method: 'POST',
      url: '/api/sourcing-runs',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        searchIntent: { keyword: '코트' },
        businessConditions: { targetMarginRate: 0.4 },
        platforms: ['DOMEGGOOK'],
      },
    });

    const snapshotCalls = prismaMock.wholesaleSkuSnapshot.create.mock.calls;
    expect(snapshotCalls.length).toBeGreaterThanOrEqual(1);
    const rawData = (snapshotCalls[0][0] as { data: { rawData: WholesaleRawProduct } }).data.rawData;
    // raw 자체에 신규 키 보존 — 실 어댑터 응답 형식 추적성 보장
    expect(rawData.imageUrls).toBeDefined();
    expect(rawData.sourceUrl).toBeDefined();
    expect(rawData.imageRightsStatus).toBeDefined();
    expect(rawData.isMock).toBe(true);
  });
});
