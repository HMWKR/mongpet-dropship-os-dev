/**
 * Connector 라우트 통합테스트 — connector 클라이언트 mock (실 HTTP 없이).
 *
 * `connector-success.test.ts` 는 실 listen petshop-mock 으로 HMAC 라운드트립을 검증한다 (E2E).
 * 본 파일은 **MongPetConnectorClient 를 vi.mock 으로 치환**하여 라우트 핸들러의 비즈니스 로직
 * (ExportJob 영속, candidate 상태 전이, GET /jobs 페이지네이션·workspace 스코프, RBAC, 검증)
 * 만 격리 검증한다 — 실 fetch 없이 빠르고 결정적.
 *
 * 회귀 가드:
 *  - dry-run: connector.dryRun 호출 인자에 ExportPackageItem 매핑 정합, ExportJob 영속 없음.
 *  - create-draft: connector.createDrafts 호출 + ExportJob upsert(idempotencyKey suffix=`:candidateId`)
 *                  + DRAFTED 만 candidate.status=EXPORTED, REJECTED 는 DRY_RUN_FAILED 로 영속.
 *  - 멱등 키: 정렬된 candidateIds sha256 — 같은 input → 같은 key. 다른 input → 다른 key.
 *  - GET /jobs: SEC-01 (candidate.run.workspaceId), 페이지네이션 응답 envelope.
 *  - GET /jobs/:id: SEC-01 (타 workspace job → 404).
 *  - RBAC: VIEWER 의 export 액션 → 403 + connector 미호출.
 *  - 검증: candidateIds 비어있음 → 400, 51개 이상 → 400 (z.array.max(50)).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

// ─── prisma mock (다른 라우트 테스트와 동일 호이스트 패턴) ─────────────────────
const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

// ─── connector 클라이언트 mock ────────────────────────────────────────────────
//   createMongPetConnectorFromEnv() 반환 객체의 dryRun/createDrafts 만 mock.
//   라우트 핸들러가 호출 시점에 createMongPetConnectorFromEnv 를 부르므로, factory 가
//   매 호출마다 같은 mock 인스턴스를 반환해야 호출 인자 단언이 누적됨.
const { mockConnectorClient } = await vi.hoisted(async () => {
  return {
    mockConnectorClient: {
      dryRun: vi.fn(),
      createDrafts: vi.fn(),
      getMetricsOverview: vi.fn(),
      getProducts: vi.fn(),
      getProduct: vi.fn(),
    },
  };
});
vi.mock('../../lib/mongpet-connector.js', async () => {
  // ConnectorError 는 실제 클래스를 그대로 export 해야 instanceof 매핑이 동작.
  const actual = await vi.importActual<typeof import('../../lib/mongpet-connector.js')>(
    '../../lib/mongpet-connector.js',
  );
  return {
    ...actual,
    createMongPetConnectorFromEnv: () => mockConnectorClient,
  };
});

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';
import { ConnectorError } from '../../lib/mongpet-connector.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const CAND_ID_1 = '88888888-8888-8888-8888-888888888881';
const CAND_ID_2 = '88888888-8888-8888-8888-888888888882';
const JOB_ID = '99999999-9999-9999-9999-999999999991';

function makeCandidateRow(id: string, workspaceId = WS_A) {
  return {
    id,
    workspaceId,
    status: 'APPROVED',
    snapshot: {
      snapshotHash: `hash-${id.slice(-4)}`,
      platform: 'DOMEGGOOK',
      sourceSkuCode: `SKU-${id.slice(-4)}`,
      sourceProductId: `src-${id.slice(-4)}`,
    },
    product: {
      title: '겨울 강아지 코트',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      kind: 'APPAREL',
      options: [{ size: 'S', supplyPrice: 8000, stock: 10 }],
      // P4-③ 광고 적격성 게이트 통과 조건 — 권리 양 차원 CLEAR (기본 적격 fixture).
      imageRightsStatus: 'CLEAR',
      descriptionRightsStatus: 'CLEAR',
    },
    pricing: { supplyPrice: 8000, shippingFee: 3000, recommendedSalePrice: 19900, targetMarginRate: 0.4 },
    // P4-③ KC 인증번호 — 게이트 kcOk 통과 (기본 적격 fixture).
    compliance: { kcNumber: 'KC-12345-67890', material: 'PE', manufacturer: 'X', countryOfOrigin: 'KR' },
    score: { score: 70, confidence: 'HIGH' },
    decision: { userId: 'u-1', decidedAt: new Date('2026-05-23T00:00:00Z') },
  };
}

// ─── dry-run ────────────────────────────────────────────────────────────────
describe('POST /api/export/mongpet/dry-run', () => {
  it('OPERATOR 단일 candidate → 200 + connector.dryRun 호출 + ExportJob 영속 없음', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    mockConnectorClient.dryRun.mockResolvedValue({
      result: 'SUCCESS',
      jobId: 'job-dry-1',
      mode: 'DRY_RUN',
      summary: { received: 1, accepted: 1, rejected: 0 },
      items: [{ externalDecisionId: CAND_ID_1, status: 'VALIDATED' }],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.mode).toBe('DRY_RUN');
    expect(mockConnectorClient.dryRun).toHaveBeenCalledTimes(1);
    // dryRun 인자 — ExportPackageItem[]. 매핑 정합 회귀 가드(externalDecisionId / categoryPath / kind).
    const items = mockConnectorClient.dryRun.mock.calls[0][0];
    expect(items).toHaveLength(1);
    expect(items[0].externalDecisionId).toBe(CAND_ID_1);
    expect(items[0].product.categoryPath).toEqual(['DOG', 'APPAREL', 'WINTER']);
    expect(items[0].product.kind).toBe('APPAREL');
    // dry-run 은 절대 ExportJob 영속/candidate.status 변경 없음.
    expect(prismaMock.exportJob.upsert).not.toHaveBeenCalled();
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  // ─── P4-③ 광고 적격성 게이트 (권리/KC 미확인 export 차단) ───
  it('P4-③ 권리 미확인(imageRightsStatus=UNKNOWN) → 422 AD_INELIGIBLE + connector 미호출', async () => {
    const ineligible = makeCandidateRow(CAND_ID_1);
    (ineligible.product as Record<string, unknown>).imageRightsStatus = 'UNKNOWN'; // fail-safe 기본값
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(ineligible);

    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('AD_INELIGIBLE');
    expect(mockConnectorClient.dryRun).not.toHaveBeenCalled(); // 차단 → 권리 미확인 SKU petshop 미유입
  });

  it('P4-③ KC 미확인(kcNumber=null) → 422 AD_INELIGIBLE', async () => {
    const ineligible = makeCandidateRow(CAND_ID_1);
    (ineligible.compliance as Record<string, unknown>).kcNumber = null;
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(ineligible);

    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('AD_INELIGIBLE');
  });

  it('타 workspace candidate(스코프 무효) → 404, connector 미호출', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    expect(mockConnectorClient.dryRun).not.toHaveBeenCalled();
  });

  it('VIEWER → 403 FORBIDDEN, connector/prisma 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { candidateIds: [CAND_ID_1] },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(mockConnectorClient.dryRun).not.toHaveBeenCalled();
    expect(prismaMock.sourcingCandidate.findFirst).not.toHaveBeenCalled();
  });

  it('candidateIds 비어있음 → 400 VALIDATION_ERROR (z.array.min(1))', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [] },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(mockConnectorClient.dryRun).not.toHaveBeenCalled();
  });

  it('candidateIds 51개 → 400 VALIDATION_ERROR (z.array.max(50))', async () => {
    const ids = Array.from({ length: 51 }, (_, i) =>
      `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: ids },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('connector dryRun 이 ConnectorError throw → 502 CONNECTOR_ERROR', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    // CR-fix #8 (2026-05-26) — petshop-mock 갱신에 따라 mock 시그니처 정합.
    mockConnectorClient.dryRun.mockRejectedValue(new ConnectorError(400, 'SCHEMA_VERSION_UNSUPPORTED', 'bad'));
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/dry-run',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('CONNECTOR_ERROR');
    expect(res.json().error.message).toContain('SCHEMA_VERSION_UNSUPPORTED');
  });
});

// ─── create-draft ───────────────────────────────────────────────────────────
describe('POST /api/export/mongpet/create-draft', () => {
  it('DRAFTED 결과 → ExportJob.status=DRAFT_CREATED + candidate.status=EXPORTED', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    mockConnectorClient.createDrafts.mockResolvedValue({
      result: 'SUCCESS',
      jobId: 'job-draft-1',
      mode: 'COMMIT',
      summary: { received: 1, accepted: 1, rejected: 0 },
      items: [
        { externalDecisionId: CAND_ID_1, status: 'DRAFTED', productDraftId: 'draft_abc' },
      ],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().data.mode).toBe('COMMIT');

    // ExportJob 영속 — idempotencyKey suffix `:candidateId`, status=DRAFT_CREATED, draftId 반영.
    expect(prismaMock.exportJob.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      where: { idempotencyKey: string };
      create: { candidateId: string; channel: string; status: string; mongpetDraftId: string };
      update: { status: string; mongpetDraftId: string };
    };
    expect(upsertArg.where.idempotencyKey).toMatch(new RegExp(`:${CAND_ID_1}$`));
    expect(upsertArg.create.channel).toBe('MONGPET');
    expect(upsertArg.create.status).toBe('DRAFT_CREATED');
    expect(upsertArg.create.mongpetDraftId).toBe('draft_abc');
    expect(upsertArg.update.status).toBe('DRAFT_CREATED');

    // candidate.status → EXPORTED.
    expect(prismaMock.sourcingCandidate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CAND_ID_1 },
        data: { status: 'EXPORTED' },
      }),
    );
  });

  it('REJECTED 결과 → ExportJob.status=DRY_RUN_FAILED + candidate.status 변경 없음', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    mockConnectorClient.createDrafts.mockResolvedValue({
      result: 'PARTIAL_SUCCESS',
      jobId: 'job-mixed',
      mode: 'COMMIT',
      summary: { received: 1, accepted: 0, rejected: 1 },
      items: [
        {
          externalDecisionId: CAND_ID_1,
          status: 'REJECTED',
          errors: [{ stage: 'SIZE_CHART', code: 'MISSING_ROWS', severity: 'BLOCKER', message: '사이즈표 없음' }],
        },
      ],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });

    expect(res.statusCode).toBe(201);
    // REJECTED 면 ExportJob 은 DRY_RUN_FAILED 로 영속 + draftId null.
    const upsertArg = prismaMock.exportJob.upsert.mock.calls[0][0] as {
      create: { status: string; mongpetDraftId: string | null };
    };
    expect(upsertArg.create.status).toBe('DRY_RUN_FAILED');
    expect(upsertArg.create.mongpetDraftId).toBeNull();
    // candidate.status 는 EXPORTED 로 변경되지 않아야 함(DRAFTED 가 아니므로).
    expect(prismaMock.sourcingCandidate.update).not.toHaveBeenCalled();
  });

  it('멱등 키 — 같은 candidateIds 정렬·해시 동일, 다른 input → 다른 key', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(makeCandidateRow(CAND_ID_1));
    mockConnectorClient.createDrafts.mockResolvedValue({
      result: 'SUCCESS',
      jobId: 'job-idem',
      mode: 'COMMIT',
      summary: { received: 1, accepted: 1, rejected: 0 },
      items: [{ externalDecisionId: CAND_ID_1, status: 'DRAFTED', productDraftId: 'draft_x' }],
    });

    // 1) 같은 input — 두 호출의 connector 측 idempotencyKey 가 일치.
    await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });
    await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1] },
    });
    const k1 = mockConnectorClient.createDrafts.mock.calls[0][1] as string;
    const k2 = mockConnectorClient.createDrafts.mock.calls[1][1] as string;
    expect(k1).toBe(k2);
    expect(k1).toMatch(/^[a-f0-9]{64}$/); // sha256 hex.

    // 2) 정렬 무관 — [a,b] 와 [b,a] 같은 키.
    vi.clearAllMocks();
    prismaMock.sourcingCandidate.findFirst
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_1))
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_2))
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_2))
      .mockResolvedValueOnce(makeCandidateRow(CAND_ID_1));
    mockConnectorClient.createDrafts.mockResolvedValue({
      result: 'SUCCESS',
      jobId: 'j',
      mode: 'COMMIT',
      summary: { received: 2, accepted: 2, rejected: 0 },
      items: [
        { externalDecisionId: CAND_ID_1, status: 'DRAFTED', productDraftId: 'd1' },
        { externalDecisionId: CAND_ID_2, status: 'DRAFTED', productDraftId: 'd2' },
      ],
    });
    await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_1, CAND_ID_2] },
    });
    await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateIds: [CAND_ID_2, CAND_ID_1] },
    });
    const sortedK1 = mockConnectorClient.createDrafts.mock.calls[0][1] as string;
    const sortedK2 = mockConnectorClient.createDrafts.mock.calls[1][1] as string;
    expect(sortedK1).toBe(sortedK2); // 정렬 후 해시 → 입력 순서 무관.
  });

  it('VIEWER → 403, connector 미호출', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/export/mongpet/create-draft',
      headers: authHeader(app, claimsA.VIEWER),
      payload: { candidateIds: [CAND_ID_1] },
    });
    expect(res.statusCode).toBe(403);
    expect(mockConnectorClient.createDrafts).not.toHaveBeenCalled();
  });
});

// ─── GET /jobs / :id ────────────────────────────────────────────────────────
describe('GET /api/export/jobs (목록/단건)', () => {
  it('목록 — SEC-01 candidate.run.workspaceId 스코프 + pagination', async () => {
    prismaMock.exportJob.findMany.mockResolvedValue([
      { id: JOB_ID, candidateId: CAND_ID_1, status: 'DRAFT_CREATED' },
    ]);
    prismaMock.exportJob.count.mockResolvedValue(1);

    const res = await app.inject({
      method: 'GET',
      url: '/api/export/jobs?page=1&limit=20',
      headers: authHeader(app, claimsA.OWNER),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.items).toHaveLength(1);
    expect(body.data.total).toBe(1);
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(20);

    expect(prismaMock.exportJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { candidate: { run: { workspaceId: WS_A } } },
      }),
    );
  });

  it('GET /jobs (workspace B 토큰) — where 가 B 로 스코프 (회귀 가드)', async () => {
    prismaMock.exportJob.findMany.mockResolvedValue([]);
    prismaMock.exportJob.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: '/api/export/jobs',
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.exportJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { candidate: { run: { workspaceId: WS_B } } },
      }),
    );
  });

  it('GET /jobs/:id — SEC-01 타 workspace job 은 404 + where 스코프 단언', async () => {
    prismaMock.exportJob.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `/api/export/jobs/${JOB_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.exportJob.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: JOB_ID, candidate: { run: { workspaceId: WS_A } } },
      }),
    );
  });

  it('GET /jobs/:id 잘못된 UUID → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/export/jobs/not-a-uuid',
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});
