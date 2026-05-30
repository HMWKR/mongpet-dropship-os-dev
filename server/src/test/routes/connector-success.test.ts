/**
 * Connector 성공경로 E2E — CIG OS BE (4100 inject) + petshop mock (실 listen) 종단 검증.
 *
 * 목적: petshop 실연동 토큰 없이도 Connector(dry-run/create-draft)의 6 헤더 HMAC 흐름과
 *      ImportResult → ExportJob/Candidate 상태 전이를 종단 간 검증한다. (audit §16 권고)
 *
 * 격리 전략 (test pollution 회피):
 *   1. prisma 는 mock — 다른 라우트 통합테스트와 동일 패턴, 실 DB 비의존.
 *   2. petshop mock 은 **실제 TCP listen** — connector 클라이언트는 global fetch 로 호출하므로
 *      MSW/undici intercept 없이 실 HTTP 라운드트립으로 HMAC 서명 정합을 검증.
 *   3. 포트는 0(OS 자동 할당) 으로 띄워 4099/4000 등 외부 포트 충돌 회피 + 병렬 vitest 안전.
 *   4. vi.stubEnv 로 MONGPET_BASE_URL / TOKEN / HMAC_SECRET 만 오버라이드 → 다른 테스트의
 *      env 영향 0 (afterAll 에서 unstubAllEnvs).
 *   5. 본 파일은 단일 describe 라 vitest test isolation(default) 으로 다른 파일과 분리됨.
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

const MOCK_HMAC_SECRET = 'e2e-test-secret-do-not-use-in-prod';
const MOCK_BEARER_TOKEN = 'e2e-test-bearer';
const MOCK_SOURCE = 'mongpet-cig-os';

let mockServer: FastifyInstance;
let mockBaseUrl: string;
let cigApp: FastifyInstance;

beforeAll(async () => {
  // 1) petshop mock 을 임의 포트(0)로 실 listen — connector 가 fetch 로 도달.
  mockServer = await buildPetshopMock({
    hmacSecret: MOCK_HMAC_SECRET,
    bearerToken: MOCK_BEARER_TOKEN,
    sourceCode: MOCK_SOURCE,
  });
  await mockServer.listen({ port: 0, host: '127.0.0.1' });
  const addr = mockServer.server.address() as AddressInfo;
  mockBaseUrl = `http://127.0.0.1:${addr.port}`;

  // 2) connector 클라이언트가 읽는 env 를 mock 서버로 향하게 stub.
  //    createMongPetConnectorFromEnv 는 라우트 핸들러 호출 시점에 env 를 읽으므로
  //    beforeAll 에서 stub 해두면 충분(테스트 간 변경 불필요).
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

// ─── candidate fixture — buildExportPackage 가 읽는 JSONB 형상 정합 ──────────
const CAND_ID_1 = '77777777-7777-7777-7777-777777777771';
const CAND_ID_2 = '77777777-7777-7777-7777-777777777772';

function makeCandidateRow(id: string) {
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
      options: [
        { size: 'S', color: 'BEIGE', supplyPrice: 8000, stock: 10 },
        { size: 'M', color: 'BEIGE', supplyPrice: 8000, stock: 5 },
      ],
      // P4-③ 광고 적격성 게이트 통과 — 권리 양 차원 CLEAR (export 적격 fixture).
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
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
      decidedAt: new Date('2026-05-23T00:00:00Z'),
    },
  };
}

describe('Connector 성공경로 E2E — dry-run', () => {
  it('OWNER 토큰 + 유효 candidate → 200 + ImportResult(mode=DRY_RUN) — mock 6 헤더 HMAC 검증 통과', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.mode).toBe('DRY_RUN');
    expect(json.data.result).toBe('SUCCESS');
    expect(json.data.summary).toEqual({ received: 1, accepted: 1, rejected: 0 });
    expect(json.data.items[0].externalDecisionId).toBe(CAND_ID_1);
    expect(json.data.items[0].status).toBe('VALIDATED');
    // dry-run 은 ExportJob 영속 없음(코드 경로 확인 — upsert 미호출).
    expect(prismaMock.exportJob.upsert).not.toHaveBeenCalled();
    // SEC-01 — findFirst 가 workspace 스코프(run: { workspaceId })로 조회.
    expect(prismaMock.sourcingCandidate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: CAND_ID_1,
          run: { workspaceId: WS_A },
        }),
      }),
    );
  });

  it('복수 candidate dry-run → items 길이 일치 + 각 VALIDATED', async () => {
    prismaMock.sourcingCandidate.findFirst
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_1))
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_2));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1, CAND_ID_2] },
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.data.summary.received).toBe(2);
    expect(json.data.items).toHaveLength(2);
    expect(json.data.items.map((i: { status: string }) => i.status)).toEqual(['VALIDATED', 'VALIDATED']);
  });
});

describe('Connector 성공경로 E2E — create-draft', () => {
  it('OWNER 토큰 + 유효 candidate → 201 + ExportJob upsert + candidate→EXPORTED', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-1', candidateId: CAND_ID_1 });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_1, status: 'EXPORTED' });

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.data.mode).toBe('COMMIT');
    expect(json.data.items[0].status).toBe('DRAFTED');
    expect(json.data.items[0].productDraftId).toMatch(/^draft_/);

    // ExportJob upsert 호출(candidate 별 idempotencyKey 포함).
    expect(prismaMock.exportJob.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      where: { idempotencyKey: string };
      create: { candidateId: string; channel: string; status: string; mongpetDraftId: string };
    };
    expect(upsertArg.where.idempotencyKey).toContain(`:${CAND_ID_1}`);
    expect(upsertArg.create.candidateId).toBe(CAND_ID_1);
    expect(upsertArg.create.channel).toBe('MONGPET');
    expect(upsertArg.create.status).toBe('DRAFT_CREATED');
    expect(upsertArg.create.mongpetDraftId).toMatch(/^draft_/);

    // candidate.status → EXPORTED.
    expect(prismaMock.sourcingCandidate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CAND_ID_1 },
        data: { status: 'EXPORTED' },
      }),
    );
  });

  it('동일 candidateIds 재요청 → 동일 idempotencyKey(정렬·해시) — 멱등 안전', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    prismaMock.exportJob.upsert.mockResolvedValue({ id: 'job-x' });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID_1, status: 'EXPORTED' });

    const payload = { candidateIds: [CAND_ID_1] };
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

    // 두 호출의 upsert idempotencyKey prefix(candidate 정렬 해시) 가 동일해야 함.
    const k1 = (prismaMock.exportJob.upsert.mock.calls[0][0] as { where: { idempotencyKey: string } }).where
      .idempotencyKey;
    const k2 = (prismaMock.exportJob.upsert.mock.calls[1][0] as { where: { idempotencyKey: string } }).where
      .idempotencyKey;
    expect(k1).toBe(k2);
    // mock 서버의 idempotency 캐시도 동일 productDraftId 반환.
    expect(r1.json().data.items[0].productDraftId).toBe(r2.json().data.items[0].productDraftId);
  });
});

describe('Connector E2E — 실패 케이스 graceful 처리', () => {
  it('mock 이 401 INVALID_SIGNATURE 반환 시 → CIG OS 502 CONNECTOR_ERROR', async () => {
    // HMAC secret 을 다른 값으로 stub → 클라이언트가 잘못된 서명 송신 → mock 401.
    vi.stubEnv('MONGPET_HMAC_SECRET', 'WRONG-SECRET-FORCES-401');
    // app 재빌드(env 가 connector 호출 시점에 읽히긴 하지만 명시적 재기동으로 안전).
    await cigApp.close();
    cigApp = await buildTestApp();

    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('CONNECTOR_ERROR');
    // 응답 message 에 mock 의 INVALID_SIGNATURE 코드가 ConnectorError 로 전파.
    expect(res.json().error.message).toContain('INVALID_SIGNATURE');

    // 정상값 복구(다른 테스트 영향 0).
    vi.stubEnv('MONGPET_HMAC_SECRET', MOCK_HMAC_SECRET);
  });

  it('mock 이 schemaVersion mismatch 400 반환 시 → CIG OS 502 CONNECTOR_ERROR', async () => {
    // schemaVersion 헤더를 의도적으로 다른 값으로 — env 로 클라이언트가 송신할 값을 변경.
    vi.stubEnv('MONGPET_SCHEMA_VERSION', '2099-12-31');
    await cigApp.close();
    cigApp = await buildTestApp();

    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('CONNECTOR_ERROR');
    // CR-fix #8 (2026-05-26) — petshop-mock 이 'SCHEMA_VERSION_UNSUPPORTED' 로 정렬됨 (계약 SSoT).
    expect(res.json().error.message).toContain('SCHEMA_VERSION_UNSUPPORTED');

    // F11 (R30 code-review max, 2026-05-26) — 정상값 복구.
    //   MONGPET_SCHEMA_VERSION constant ('2026-06-15') 와 일치시켜 후속 테스트 회귀 차단.
    //   이전 '2026-05-22' stub 은 deprecated 윈도우 안이긴 하나 strict-equal mock 영역에서 false 위반 위험.
    vi.stubEnv('MONGPET_SCHEMA_VERSION', '2026-06-15');
  });

  it('candidate 없음 → 404 NOT_FOUND (mock 미호출)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await cigApp.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(cigApp, claimsA.OWNER),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // ExportJob/candidate.update 부수효과 0.
    expect(prismaMock.exportJob.upsert).not.toHaveBeenCalled();
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });
});
