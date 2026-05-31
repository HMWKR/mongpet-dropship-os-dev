/**
 * Connector channelVariants E2E — R26 Phase A4 (박지훈 QA/DevOps).
 *
 * 목적: NEW-5 옵션 B (petshop 다채널 메타데이터 위임) 의 다채널 변형 정합을 종단 간 검증한다.
 *      CIG OS connector route → mongpet-connector 클라이언트 → petshop mock (HMAC) → ExportJob 영속까지의
 *      전체 시퀀스에서 channelVariants 가 올바르게 전달·검증·영속되는지 확인 — 단위 테스트 (Phase A1)
 *      만으로는 부족한 회귀 가드.
 *
 * 검증 시나리오 6건 (사용자 명시, R23-NEW-5 합의 그대로):
 *   1. 3 채널 모두 활성 → dryRun PASS → createDraft PASS → ExportJob.exportPackage 에 channelVariants 영속
 *   2. coupang 만 활성 → dryRun PASS → createDraft PASS
 *   3. 잘못된 채널 키 (예: naverpay) → dryRun REJECTED → ExportJob.status=DRY_RUN_FAILED + errorMessage
 *   4. feeRate 범위 외 (예: 0.5 / -0.1) → dryRun REJECTED → 동일 처리
 *   5. channelVariants 미설정 → 기존 동작 정합 (회귀 0, channelVariantsValid 키 자체 미노출)
 *   6. 멱등성 — 동일 idempotencyKey 두 번 createDraft → 두 번째는 mock 캐시 응답 재사용 (동일 productDraftId)
 *
 * 격리 전략 (connector-success.test.ts 와 동일 — pollution 0):
 *   - prisma mock (vi.hoisted)
 *   - petshop mock 실 listen (port 0)
 *   - vi.stubEnv 로 connector 환경 오버라이드 (afterAll 정리)
 *
 * 자기합리화 회피:
 *   "Phase A1 단위 테스트가 직렬화 검증함, e2e 불요" 차단 — 단위는 client.dryRun 한 단계만.
 *   route → connector 전체 시퀀스 + ExportJob.exportPackage JSONB 영속까지 검증 필요.
 *
 *   "시나리오 3/4 의 mock REJECTED 가 곧 route 502" 추정 차단 — mock 은 200 + items[].status=REJECTED 반환
 *   (HMAC/계약 위반 아님). route 는 200 응답을 받고 ExportJob.status=DRY_RUN_FAILED 로 영속해야 함.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AddressInfo } from 'node:net';

// ─── prisma mock (다른 라우트 테스트와 동일 패턴, vi.hoisted) ─────────────────
const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildPetshopMock } from '../petshop-mock/index.js';
import { buildTestApp, claimsA, authHeader, WS_A } from '../helpers/build-app.js';

/**
 * R26 Phase A1 (송민호 SSoT 확정, 2026-05-24) — 본 e2e 의 channelVariants 페이로드는 *primitive 5축* 정합:
 *   copy: string (비공백), images: string[] (URL 배열), utm: string (UTM 쿼리),
 *   pricing: { feeRate: number ∈ [0, 0.2] }, policy: { allowAds: boolean }
 *
 * mock 의 validateChannelVariants 도 본 Phase A1 SSoT 정합으로 동기 갱신됨 (petshop-mock/index.ts).
 * 본 fixture 는 박지훈 Phase A4 의 6 시나리오 (3 채널/coupang만/잘못된 키/feeRate 범위 외/회귀/멱등) 의도를
 * 보존하면서 5축 내부 표기만 SSoT 정합으로 일괄 갱신함.
 *
 * **fixture 형식 회귀 가드**: Phase A4 정합 결함 ("mock 객체형 ↔ types 문자열형 불일치") 해소.
 * 본 PR 부터 mock ↔ types ↔ e2e fixture 가 한 형식 (primitive) 으로 통일됨.
 */
type MockChannelPayload = {
  copy?: string;
  images?: string[];
  utm?: string;
  pricing?: { feeRate?: number };
  policy?: { allowAds?: boolean };
};
type MockChannelVariants = {
  coupang?: MockChannelPayload;
  smartstore?: MockChannelPayload;
  gmarket?: MockChannelPayload;
  [k: string]: MockChannelPayload | undefined;
};

const MOCK_HMAC_SECRET = 'e2e-channel-variants-secret';
const MOCK_BEARER_TOKEN = 'e2e-channel-variants-bearer';
const MOCK_SOURCE = 'mongpet-cig-os';

let mockServer: FastifyInstance;
let mockBaseUrl: string;
let cigApp: FastifyInstance;

beforeAll(async () => {
  mockServer = await buildPetshopMock({
    hmacSecret: MOCK_HMAC_SECRET,
    bearerToken: MOCK_BEARER_TOKEN,
    sourceCode: MOCK_SOURCE,
  });
  await mockServer.listen({ port: 0, host: '127.0.0.1' });
  const addr = mockServer.server.address() as AddressInfo;
  mockBaseUrl = `http://127.0.0.1:${addr.port}`;

  vi.stubEnv('MONGPET_BASE_URL', mockBaseUrl);
  vi.stubEnv('MONGPET_TOKEN', MOCK_BEARER_TOKEN);
  vi.stubEnv('MONGPET_HMAC_SECRET', MOCK_HMAC_SECRET);
  vi.stubEnv('MONGPET_SOURCE_CODE', MOCK_SOURCE);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await mockServer.close();
});

beforeEach(async () => {
  vi.clearAllMocks();
  cigApp = await buildTestApp();
});

afterEach(async () => {
  await cigApp.close();
});

// ─── fixture helpers ────────────────────────────────────────────────────────
//
// 시나리오별 candidate ID 분리 — petshop mock 의 idempotency 캐시 적중 회피.
// mock 캐시 키 = X-MongPet-Idempotency-Key = sha256(sorted candidateIds).
// 같은 ID 를 여러 시나리오에서 commit 호출하면 첫 응답이 다른 시나리오로 누출됨 (test pollution).
const CAND_ID_S1 = '88888888-8888-8888-8888-888888888001'; // 시나리오 1 — 3 채널 활성
const CAND_ID_S2 = '88888888-8888-8888-8888-888888888002'; // 시나리오 2 — coupang 만
const CAND_ID_S3_A = '88888888-8888-8888-8888-888888888031'; // 시나리오 3 dryRun
const CAND_ID_S3_B = '88888888-8888-8888-8888-888888888032'; // 시나리오 3 commit
const CAND_ID_S4_A = '88888888-8888-8888-8888-888888888041'; // 시나리오 4 dryRun feeRate 0.5
const CAND_ID_S4_B = '88888888-8888-8888-8888-888888888042'; // 시나리오 4 commit feeRate -0.1
const CAND_ID_S5 = '88888888-8888-8888-8888-888888888005'; // 시나리오 5 — 미설정
const CAND_ID_S6 = '88888888-8888-8888-8888-888888888006'; // 시나리오 6 — 멱등성 단일 candidate
const CAND_ID_S6_PARTIAL_OK = '88888888-8888-8888-8888-888888888061'; // 시나리오 6 부분 실패 OK
const CAND_ID_S6_PARTIAL_BAD = '88888888-8888-8888-8888-888888888062'; // 시나리오 6 부분 실패 BAD

/** R26 Phase A1 SSoT (primitive 5축) 정합 유효 페이로드. mock 검증 룰 + types 통일 정합. */
const validCoupang = {
  copy: '쿠팡 키워드 헤드라인',
  images: ['https://cdn.mongpet/coupang/thumb.jpg'],
  utm: 'utm_source=coupang&utm_medium=cpc',
  pricing: { feeRate: 0.078 },
  policy: { allowAds: true },
};
const validSmartstore = {
  copy: '스마트스토어 검색 키워드',
  images: ['https://cdn.mongpet/naver/thumb.jpg'],
  utm: 'utm_source=smartstore&utm_medium=organic',
  pricing: { feeRate: 0.0585 },
  policy: { allowAds: true },
};
const validGmarket = {
  copy: 'G마켓 헤드라인',
  images: ['https://cdn.mongpet/gmarket/thumb.jpg'],
  utm: 'utm_source=gmarket&utm_medium=cpc',
  pricing: { feeRate: 0.07 },
  policy: { allowAds: true },
};

function makeCandidateRow(id: string, channelVariants?: unknown) {
  return {
    id,
    workspaceId: WS_A,
    status: 'APPROVED',
    snapshot: {
      snapshotHash: `hash-${id}`,
      platform: 'DOMEGGOOK',
      sourceSkuCode: `SKU-${id.slice(-4)}`,
      sourceProductId: `src-${id.slice(-4)}`,
    },
    product: {
      title: '겨울 강아지 코트',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      kind: 'APPAREL',
      options: [{ size: 'S', color: 'BEIGE', supplyPrice: 8000, stock: 10 }],
      // P4-③ 광고 적격성 게이트 통과 — 권리 양 차원 CLEAR (export 적격 fixture).
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
      // R26 Phase A4 — channelVariants 가 channelVariants JSONB 일부로 candidate.product 에 영속.
      ...(channelVariants !== undefined ? { channelVariants } : {}),
    },
    pricing: {
      supplyPrice: 8000,
      shippingFee: 3000,
      recommendedSalePrice: 19900,
      targetMarginRate: 0.4,
    },
    compliance: {
      kcNumber: 'KC-12345-67890', // P4-③ KC 게이트 통과 (export 적격 fixture)
      material: '폴리에스터',
      manufacturer: 'MongPetCo',
      countryOfOrigin: 'KR',
    },
    score: { score: 75, confidence: 'HIGH' },
    decision: {
      userId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      decidedAt: new Date('2026-05-24T00:00:00Z'),
    },
  };
}

// ─── 시나리오 1: 3 채널 모두 활성 ─────────────────────────────────────────────
describe('Phase A4 시나리오 1 — 3 채널 모두 활성', () => {
  it('dryRun PASS → createDraft PASS → ExportJob.exportPackage 에 channelVariants 영속', async () => {
    const channelVariants: MockChannelVariants = {
      coupang: validCoupang,
      smartstore: validSmartstore,
      gmarket: validGmarket,
    };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S1, channelVariants));

    // dryRun
    const dryRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S1] },
    });
    expect(dryRes.statusCode).toBe(200);
    const dryJson = dryRes.json();
    expect(dryJson.data.result).toBe('SUCCESS');
    expect(dryJson.data.items[0].status).toBe('VALIDATED');
    // mock 이 channelVariants 검증 통과 → channelVariantsValid=true 노출.
    expect(dryJson.data.items[0].channelVariantsValid).toBe(true);

    // createDraft
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S1, channelVariants));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-1', candidateId: CAND_ID_S1 });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_S1, status: 'EXPORTED' });

    const commitRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S1] },
    });
    expect(commitRes.statusCode).toBe(201);
    const commitJson = commitRes.json();
    expect(commitJson.data.items[0].status).toBe('DRAFTED');
    expect(commitJson.data.items[0].channelVariantsValid).toBe(true);
    expect(commitJson.data.items[0].productDraftId).toMatch(/^draft_/);

    // ExportJob.exportPackage JSONB 영속 — channelVariants 3 채널 모두 포함.
    expect(prismaMock.exportJob.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { exportPackage: { channelVariants?: MockChannelVariants } };
    };
    expect(upsertArg.create.exportPackage.channelVariants).toBeDefined();
    expect(upsertArg.create.exportPackage.channelVariants?.coupang?.pricing?.feeRate).toBe(0.078);
    expect(upsertArg.create.exportPackage.channelVariants?.smartstore?.pricing?.feeRate).toBe(0.0585);
    expect(upsertArg.create.exportPackage.channelVariants?.gmarket?.pricing?.feeRate).toBe(0.07);
  });
});

// ─── 시나리오 2: coupang 만 활성 ──────────────────────────────────────────────
describe('Phase A4 시나리오 2 — coupang 만 활성', () => {
  it('dryRun PASS → createDraft PASS (다른 채널 키 미포함 — 부분 발행)', async () => {
    const channelVariants: MockChannelVariants = { coupang: validCoupang };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S2, channelVariants));

    const dryRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S2] },
    });
    expect(dryRes.statusCode).toBe(200);
    expect(dryRes.json().data.items[0].status).toBe('VALIDATED');
    expect(dryRes.json().data.items[0].channelVariantsValid).toBe(true);

    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S2, channelVariants));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-2', candidateId: CAND_ID_S2 });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_S2, status: 'EXPORTED' });

    const commitRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S2] },
    });
    expect(commitRes.statusCode).toBe(201);
    expect(commitRes.json().data.items[0].status).toBe('DRAFTED');

    // ExportJob.exportPackage 의 channelVariants 에 coupang 만, 다른 키 부재.
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { exportPackage: { channelVariants?: MockChannelVariants } };
    };
    expect(upsertArg.create.exportPackage.channelVariants?.coupang).toBeDefined();
    expect(upsertArg.create.exportPackage.channelVariants?.smartstore).toBeUndefined();
    expect(upsertArg.create.exportPackage.channelVariants?.gmarket).toBeUndefined();
  });
});

// ─── 시나리오 3: 잘못된 채널 키 ──────────────────────────────────────────────
describe('Phase A4 시나리오 3 — 잘못된 채널 키 (UNKNOWN_CHANNEL_KEY)', () => {
  it('dryRun REJECTED (mock 200 + status=REJECTED, route 200 그대로 전달 — items 단위 결함)', async () => {
    // 화이트리스트 외 키 'naverpay' — mock 측에서 UNKNOWN_CHANNEL_KEY 위반.
    const invalidVariants: MockChannelVariants = {
      naverpay: validCoupang, // 페이로드는 5축 유효하지만 채널 키 자체가 차단.
    };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S3_A, invalidVariants));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S3_A] },
    });
    // route 는 mock 200 (계약 자체는 유효) → 200 그대로 응답.
    expect(res.statusCode).toBe(200);
    const json = res.json();
    // result 는 FAILED (모든 item rejected) — mock buildResult 정합.
    expect(json.data.result).toBe('FAILED');
    expect(json.data.summary).toEqual({ received: 1, accepted: 0, rejected: 1 });
    expect(json.data.items[0].status).toBe('REJECTED');
    expect(json.data.items[0].channelVariantsValid).toBe(false);
    // errors[]에 UNKNOWN_CHANNEL_KEY + naverpay 채널 명시.
    const errs = json.data.items[0].errors as Array<{ code: string; message: string }>;
    expect(errs.some((e) => e.code === 'UNKNOWN_CHANNEL_KEY')).toBe(true);
    expect(errs.some((e) => e.message.includes('naverpay'))).toBe(true);
  });

  it('createDraft REJECTED → ExportJob.status=DRY_RUN_FAILED + mongpetDraftId=null', async () => {
    const invalidVariants: MockChannelVariants = { naverpay: validCoupang };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S3_B, invalidVariants));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-rej-1' });

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S3_B] },
    });
    expect(res.statusCode).toBe(201);

    // ExportJob.status — REJECTED 분기에서 connector.ts 는 'DRAFTED' 아닐 시 'DRY_RUN_FAILED' 영속.
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { status: string; mongpetDraftId: string | null; errorMessage: string | null; mongpetResult: unknown };
    };
    expect(upsertArg.create.status).toBe('DRY_RUN_FAILED');
    expect(upsertArg.create.mongpetDraftId).toBeNull();
    // 2026-05-31 fix 검증 — REJECTED item 의 거부 사유가 errorMessage + mongpetResult(JSONB)에 영속되는지.
    //   (이전엔 둘 다 누락 → DB DRY_RUN_FAILED 3건 모두 NULL → 운영자가 거부 원인 확인 불가/재시도 깜깜이.)
    expect(upsertArg.create.errorMessage).toBeTruthy();
    expect(upsertArg.create.errorMessage).toContain('UNKNOWN_CHANNEL_KEY');
    expect(upsertArg.create.mongpetResult).toBeTruthy();
    // candidate.status 는 EXPORTED 로 변경되면 안 됨 (DRAFTED 가 아니므로).
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });
});

// ─── 시나리오 4: feeRate 범위 외 ────────────────────────────────────────────
describe('Phase A4 시나리오 4 — feeRate 범위 외 (PRICING_FEE_RATE_OUT_OF_RANGE)', () => {
  it('feeRate 0.5 (20% 초과) → dryRun REJECTED', async () => {
    const variants: MockChannelVariants = {
      coupang: { ...validCoupang, pricing: { feeRate: 0.5 } },
    };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S4_A, variants));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S4_A] },
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.data.items[0].status).toBe('REJECTED');
    expect(json.data.items[0].channelVariantsValid).toBe(false);
    const errs = json.data.items[0].errors as Array<{ code: string; message: string }>;
    expect(errs.some((e) => e.code === 'PRICING_FEE_RATE_OUT_OF_RANGE')).toBe(true);
  });

  it('feeRate -0.1 (음수) → createDraft REJECTED + ExportJob.status=DRY_RUN_FAILED', async () => {
    const variants: MockChannelVariants = {
      coupang: { ...validCoupang, pricing: { feeRate: -0.1 } },
    };
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S4_B, variants));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-rej-2' });

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S4_B] },
    });
    expect(res.statusCode).toBe(201);

    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { status: string };
    };
    expect(upsertArg.create.status).toBe('DRY_RUN_FAILED');
  });
});

// ─── 시나리오 5: channelVariants 미설정 (회귀 가드) ─────────────────────────
describe('Phase A4 시나리오 5 — channelVariants 미설정 (회귀 0)', () => {
  it('dryRun PASS → response 에 channelVariantsValid 키 자체 미노출 + ExportPackage 에 channelVariants 키 부재', async () => {
    // channelVariants 미설정 — undefined 전달.
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S5 /* no variants */));

    const dryRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S5] },
    });
    expect(dryRes.statusCode).toBe(200);
    const json = dryRes.json();
    expect(json.data.items[0].status).toBe('VALIDATED');
    // channelVariantsValid 키 자체 부재 — mock 의 omit 정책 준수.
    expect('channelVariantsValid' in json.data.items[0]).toBe(false);

    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S5));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-3' });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_S5, status: 'EXPORTED' });

    const commitRes = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S5] },
    });
    expect(commitRes.statusCode).toBe(201);
    expect(commitRes.json().data.items[0].status).toBe('DRAFTED');

    // ExportJob.exportPackage 에 channelVariants 키 자체 부재 — 기존 행 형상 회귀 0.
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { exportPackage: Record<string, unknown> };
    };
    expect('channelVariants' in upsertArg.create.exportPackage).toBe(false);
  });
});

// ─── 시나리오 6: 멱등성 ─────────────────────────────────────────────────────
describe('Phase A4 시나리오 6 — 멱등성 (동일 idempotencyKey 두 번 createDraft)', () => {
  it('두 번째 createDraft 는 mock 캐시 응답 재사용 (동일 productDraftId + 동일 channelVariantsValid)', async () => {
    const channelVariants: MockChannelVariants = {
      coupang: validCoupang,
      smartstore: validSmartstore,
    };
    // 두 번 호출되므로 mockResolvedValue 로 항상 같은 행 반환.
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_S6, channelVariants));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-idem' });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_S6, status: 'EXPORTED' });

    const payload = { candidateIds: [CAND_ID_S6] };
    const r1 = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload,
    });
    const r2 = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload,
    });
    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(201);

    // 두 응답 모두 동일 productDraftId — mock idempotency 캐시 적중.
    const draft1 = r1.json().data.items[0].productDraftId;
    const draft2 = r2.json().data.items[0].productDraftId;
    expect(draft1).toBeTruthy();
    expect(draft1).toBe(draft2);
    expect(r1.json().data.items[0].channelVariantsValid).toBe(true);
    expect(r2.json().data.items[0].channelVariantsValid).toBe(true);

    // CIG OS upsert idempotencyKey prefix 정합 — 두 호출 동일.
    const k1 = (prismaMock.exportJob.upsert.mock.calls[0][0] as { where: { idempotencyKey: string } })
      .where.idempotencyKey;
    const k2 = (prismaMock.exportJob.upsert.mock.calls[1][0] as { where: { idempotencyKey: string } })
      .where.idempotencyKey;
    expect(k1).toBe(k2);
  });

  it('복수 candidate 부분 실패 — 1개 PASS + 1개 REJECTED → PARTIAL_SUCCESS', async () => {
    const variantsOk: MockChannelVariants = { coupang: validCoupang };
    const variantsBad: MockChannelVariants = { naverpay: validCoupang };
    prismaMock.sourcingCandidate.findFirst
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_S6_PARTIAL_OK, variantsOk))
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_S6_PARTIAL_BAD, variantsBad));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-partial' });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_S6_PARTIAL_OK, status: 'EXPORTED' });

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_S6_PARTIAL_OK, CAND_ID_S6_PARTIAL_BAD] },
    });
    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.data.result).toBe('PARTIAL_SUCCESS');
    expect(json.data.summary.accepted).toBe(1);
    expect(json.data.summary.rejected).toBe(1);

    // 두 candidate 모두 upsert 호출 — 하나는 DRAFT_CREATED, 다른 하나는 DRY_RUN_FAILED.
    expect(prismaMock.exportJob.upsert).toHaveBeenCalledTimes(2);
    const statuses = (prismaMock.exportJob.upsert.mock.calls as Array<
      [{ create: { status: string } }]
    >).map((c) => c[0].create.status);
    expect(statuses).toContain('DRAFT_CREATED');
    expect(statuses).toContain('DRY_RUN_FAILED');
  });
});
