/**
 * 동시성 기본 케이스 — Promise.all + prisma mock 으로 시뮬레이션.
 *
 * 한계 명시: prisma mock 은 in-memory 동기 실행이라 실 DB 의 row-lock / lost-update / write skew
 * 같은 동시성 결함을 직접 재현하지 못한다. 대신 **API 핸들러가 동시 호출에 대해 의도한 멱등/원자성
 * 시맨틱을 유지하는지** 를 호출 인자/op 순서/트랜잭션 묶음 단위로 단언한다.
 *
 * 검증 대상:
 *  1) 같은 candidate 에 동시 approve 2건:
 *     - 두 호출 모두 200 + 동일 status(APPROVED) 응답 (멱등 보장).
 *     - 각 호출이 자기 $transaction 콜백을 실행 → decision.upsert + candidate.update 각 2회 호출.
 *     - upsert 의 where.candidateId 가 동일 (실 DB 의 unique 제약 + upsert 시맨틱이 race 를 흡수).
 *     - **변경 의도가 같으면 race 결과도 같음** — type/status 가 두 호출에서 동일.
 *
 *  2) 같은 candidate 에 충돌하는 결정 (approve vs reject) 동시:
 *     - 두 호출 모두 200 (각 핸들러는 자기 transaction 으로 응답).
 *     - 최종 상태는 mock 순서에 의존(실 DB 도 동일 — 마지막 commit 이 승) — 두 응답 중 한 쪽의 status 가
 *       유효 — 테스트는 "두 호출 모두 자기 분기 실행"을 단언(decision.upsert 2회 + candidate.update 2회).
 *
 *  3) 같은 asset 에 동시 QA 2건:
 *     - 각 호출이 단일 $transaction([deleteMany, deleteMany, createMany, createMany, update])
 *       배열형으로 실행 → 원자성 회귀 가드(트랜잭션 외부에 plain create 가 끼지 않음).
 *     - 두 호출 모두 200 PASS/PASS — 멱등 교체 시맨틱으로 누적 0.
 *     - $transaction 호출 횟수 = 호출 수 (각 호출이 자기 원자 단위).
 *     - 트랜잭션 배열에 plain create 가 절대 들어가지 않음(누적 회귀 차단).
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

const CAND_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const ASSET_ID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

// ─── 동시 approve — 멱등 시맨틱 ────────────────────────────────────────────
describe('candidate 동시 approve 2건 — Decision upsert 멱등', () => {
  it('두 호출 모두 200 + 동일 status(APPROVED) + 각자 자기 $transaction 실행', async () => {
    // findFirst 는 두 동시 호출에서 같은 candidate row 반환(mock 은 호출자 무관 동일 응답).
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CAND_ID,
      status: 'NEW',
      run: { workspaceId: claimsA.OWNER.workspaceId },
    });
    // upsert / update 는 idempotent 한 응답 — 두 호출 모두 APPROVED 상태.
    prismaMock.decision.upsert.mockResolvedValue({ id: 'd-1', candidateId: CAND_ID, type: 'APPROVE' });
    prismaMock.sourcingCandidate.update.mockResolvedValue({ id: CAND_ID, status: 'APPROVED' });

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/candidates/${CAND_ID}/approve`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: { reason: '동시 1' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/candidates/${CAND_ID}/approve`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: { reason: '동시 2' },
      }),
    ]);

    // 두 호출 모두 200 — 동시 멱등.
    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    // 최종 응답 status 는 둘 다 APPROVED (의도 일치 시 race 결과도 일치).
    expect(r1.json().data.status).toBe('APPROVED');
    expect(r2.json().data.status).toBe('APPROVED');

    // 각 호출이 자기 $transaction 콜백을 실행 (콜백형이라 함수 1회 호출에 transaction 1건).
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);

    // decision.upsert / candidate.update 각 2회 — 같은 candidateId 로.
    expect(prismaMock.decision.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.sourcingCandidate.update).toHaveBeenCalledTimes(2);
    const upsertWheres = prismaMock.decision.upsert.mock.calls.map(
      (c) => (c[0] as { where: { candidateId: string } }).where.candidateId,
    );
    expect(upsertWheres.every((w) => w === CAND_ID)).toBe(true);

    // upsert 의 create 와 update 양쪽 모두 type='APPROVE' — 의도 일치.
    const upsertArgs = prismaMock.decision.upsert.mock.calls.map(
      (c) => c[0] as { create: { type: string }; update: { type: string } },
    );
    expect(upsertArgs.every((a) => a.create.type === 'APPROVE' && a.update.type === 'APPROVE')).toBe(true);
  });

  it('동시 approve + reject (충돌 의도) — 두 호출 모두 200, 마지막 commit 이 최종', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CAND_ID,
      status: 'NEW',
      run: { workspaceId: claimsA.OWNER.workspaceId },
    });
    prismaMock.decision.upsert.mockResolvedValue({ id: 'd-x', candidateId: CAND_ID });
    // 충돌하는 두 결정 — mock 은 호출 순서에 따라 두 응답 반환.
    prismaMock.sourcingCandidate.update
      .mockResolvedValueOnce({ id: CAND_ID, status: 'APPROVED' })
      .mockResolvedValueOnce({ id: CAND_ID, status: 'REJECTED' });

    const [rApprove, rReject] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/candidates/${CAND_ID}/approve`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: {},
      }),
      app.inject({
        method: 'POST',
        url: `/api/candidates/${CAND_ID}/reject`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: {},
      }),
    ]);

    // 각 호출은 자기 트랜잭션에서 응답 — 둘 다 200.
    expect(rApprove.statusCode).toBe(200);
    expect(rReject.statusCode).toBe(200);

    // 두 핸들러 모두 자기 트랜잭션을 끝까지 실행 (decision.upsert 2회 + candidate.update 2회).
    expect(prismaMock.decision.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.sourcingCandidate.update).toHaveBeenCalledTimes(2);
    // 두 upsert 의 type 이 서로 다름(의도 충돌) — 실 DB 에서는 마지막 commit 이 최종.
    const types = prismaMock.decision.upsert.mock.calls.map(
      (c) => (c[0] as { update: { type: string } }).update.type,
    );
    expect(new Set(types)).toEqual(new Set(['APPROVE', 'REJECT']));
  });
});

// ─── 동시 QA — 트랜잭션 원자성 + 멱등 교체 ───────────────────────────────────
describe('asset 동시 QA 2건 — $transaction 원자성 + deleteMany→createMany 멱등 교체', () => {
  it('두 호출 모두 200 + 각자 단일 $transaction 배열로 실행 + plain create 미사용', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({
      id: ASSET_ID,
      type: 'FEED_AD',
      aiDisclosed: true,
      status: 'GENERATED',
      content: { headline: '코트', body: '편안' },
      brief: { spec: {} }, // usesUgc 미지정 → UGC 비적용 (checks 2건 유지)
    });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID, status: 'QA_PASSED' });

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/creative/assets/${ASSET_ID}/qa`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: {},
      }),
      app.inject({
        method: 'POST',
        url: `/api/creative/assets/${ASSET_ID}/qa`,
        headers: authHeader(app, claimsA.OPERATOR),
        payload: {},
      }),
    ]);

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r1.json().data.overall).toBe('PASS');
    expect(r2.json().data.overall).toBe('PASS');

    // 각 호출이 자기 $transaction 한 번씩 — 배열형(qa 라우트는 배열 $transaction 사용).
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    // 트랜잭션 인자는 배열(Promise[]) — 콜백형 아님.
    for (const call of prismaMock.$transaction.mock.calls) {
      const arg = call[0];
      expect(Array.isArray(arg)).toBe(true);
      // 배열 길이는 5 (deleteMany×2 + createMany×2 + update) — 누적 회귀 가드.
      expect(arg.length).toBe(5);
    }

    // plain create 가 절대 호출되지 않음 — QA 결과는 createMany 로만 일괄 저장(누적 회귀 가드).
    expect(prismaMock.creativeComplianceCheck.create).not.toHaveBeenCalled();
    expect(prismaMock.guardResult.create).not.toHaveBeenCalled();

    // deleteMany 가 호출 수만큼 실행(매 호출마다 교체 — 누적 0).
    expect(prismaMock.creativeComplianceCheck.deleteMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.guardResult.deleteMany).toHaveBeenCalledTimes(2);
    // createMany 도 동일 — 각 트랜잭션 내 1회씩.
    expect(prismaMock.creativeComplianceCheck.createMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.guardResult.createMany).toHaveBeenCalledTimes(2);

    // 각 createMany 의 data 길이 = 2 (guardType 당 1) — 누적되지 않음.
    for (const call of prismaMock.creativeComplianceCheck.createMany.mock.calls) {
      const arg = call[0] as { data: unknown[] };
      expect(arg.data).toHaveLength(2);
    }
  });

  it('동시 QA 3건 — 모든 트랜잭션이 자기 원자 단위로 실행 (누적 폭주 0)', async () => {
    prismaMock.creativeAsset.findFirst.mockResolvedValue({
      id: ASSET_ID,
      type: 'FEED_AD',
      aiDisclosed: true,
      status: 'GENERATED',
      content: { headline: 'x', body: 'y' },
      brief: { spec: {} }, // usesUgc 미지정 → UGC 비적용 (checks 2건 유지)
    });
    prismaMock.creativeAsset.update.mockResolvedValue({ id: ASSET_ID, status: 'QA_PASSED' });

    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/creative/assets/${ASSET_ID}/qa`,
          headers: authHeader(app, claimsA.OPERATOR),
          payload: {},
        }),
      ),
    );
    for (const r of results) expect(r.statusCode).toBe(200);

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(3);
    // 매 호출마다 createMany.data 길이가 정확히 2 — 누적 폭주 없음(QA P2 핵심 회귀 가드).
    for (const call of prismaMock.creativeComplianceCheck.createMany.mock.calls) {
      const arg = call[0] as { data: unknown[] };
      expect(arg.data).toHaveLength(2);
    }
  });
});
