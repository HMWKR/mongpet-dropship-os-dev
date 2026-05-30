/**
 * Candidate Tags — CRUD + assign/unassign (R17-2 P2-15, 송민호).
 *
 * 회귀 가드 8 케이스:
 *   (1) GET /candidate-tags → 200 + workspace 격리 (SEC-01)
 *   (2) GET /candidate-tags?query=겨울 → ILIKE 부분 검색 단언
 *   (3) POST /candidate-tags → 201 + workspaceId JWT 고정 (SEC-02)
 *   (4) POST /candidate-tags 중복 name → 409 CONFLICT
 *   (5) PATCH /candidate-tags/:id → 200 + rename + workspace 격리 단언
 *   (6) DELETE /candidate-tags/:id 타 workspace → 404
 *   (7) POST /candidates/:id/tags 일괄 부여 → 200 + createMany skipDuplicates + cross-workspace 가드
 *   (8) DELETE /candidates/:id/tags/:tagId → 204 (성공) / 부여 안 됨 → 404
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
const TAG_A = '11111111-1111-1111-1111-aaaaaaaaaaaa';
const TAG_B = '11111111-1111-1111-1111-bbbbbbbbbbbb';
const CAND_A = '33333333-3333-3333-3333-333333333333';

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

describe('R17-2 P2-15 — Candidate Tags CRUD', () => {
  it('(1) GET /candidate-tags → 200 + workspace 격리 (SEC-01)', async () => {
    prismaMock.candidateTag.findMany.mockResolvedValue([
      { id: TAG_A, workspaceId: WS_A, name: '겨울 시즌', color: '#1E3A8A', createdAt: new Date() },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidate-tags',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { items: Array<{ name: string }> } };
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]!.name).toBe('겨울 시즌');

    // SEC-01 — findMany 의 where 가 workspaceId 스코프
    expect(prismaMock.candidateTag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: WS_A }),
      }),
    );
  });

  it('(2) GET /candidate-tags?query=겨울 → ILIKE 부분 검색 + autocomplete', async () => {
    prismaMock.candidateTag.findMany.mockResolvedValue([]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/candidate-tags?query=겨울',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);

    // findMany 의 where.name.contains 단언
    expect(prismaMock.candidateTag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: WS_A,
          name: { contains: '겨울', mode: 'insensitive' },
        }),
      }),
    );
  });

  it('(3) POST /candidate-tags → 201 + workspaceId JWT 고정 (SEC-02)', async () => {
    prismaMock.candidateTag.create.mockResolvedValue({
      id: TAG_A,
      workspaceId: WS_A,
      name: '프리미엄',
      color: '#F59E0B',
      createdAt: new Date(),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/candidate-tags',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        name: '프리미엄',
        color: '#F59E0B',
        // SEC-02 — body 의 workspaceId 위조 시도 무시되어야 함
        workspaceId: '99999999-9999-9999-9999-999999999999',
      },
    });
    expect(res.statusCode).toBe(201);

    // SEC-02 — create 의 data.workspaceId 가 JWT 의 WS_A 로 강제
    expect(prismaMock.candidateTag.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workspaceId: WS_A,
          name: '프리미엄',
          color: '#F59E0B',
        }),
      }),
    );
  });

  it('(4) POST /candidate-tags 중복 name → 409 CONFLICT (P2002 매핑)', async () => {
    // Prisma P2002 unique 위반 시뮬레이션
    const p2002Error = { code: 'P2002', name: 'PrismaClientKnownRequestError' };
    prismaMock.candidateTag.create.mockRejectedValue(p2002Error);

    const res = await app.inject({
      method: 'POST',
      url: '/api/candidate-tags',
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { name: '중복 태그' },
    });
    expect(res.statusCode).toBe(409);
    const body = res.json() as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('CONFLICT');
  });

  it('(5) PATCH /candidate-tags/:id → 200 + rename + workspace 격리 단언', async () => {
    prismaMock.candidateTag.findFirst.mockResolvedValue({ id: TAG_A });
    prismaMock.candidateTag.update.mockResolvedValue({
      id: TAG_A,
      workspaceId: WS_A,
      name: '겨울 시즌 (업데이트)',
      color: '#0EA5E9',
      createdAt: new Date(),
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidate-tags/${TAG_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { name: '겨울 시즌 (업데이트)', color: '#0EA5E9' },
    });
    expect(res.statusCode).toBe(200);

    // SEC-01 — findFirst 의 where 가 workspaceId 스코프
    expect(prismaMock.candidateTag.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: TAG_A, workspaceId: WS_A }),
      }),
    );

    // update 가 호출됨 (workspace 검증 통과 후)
    expect(prismaMock.candidateTag.update).toHaveBeenCalled();
  });

  it('(6) DELETE /candidate-tags/:id 타 workspace → 404 + delete 미호출 (SEC-01)', async () => {
    // findFirst 가 null 반환 (타 workspace)
    prismaMock.candidateTag.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/candidate-tags/${TAG_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(404);
    const body = res.json() as { success: boolean; error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');

    // SEC-01 — delete 미호출
    expect(prismaMock.candidateTag.delete).not.toHaveBeenCalled();
  });

  it('(7) POST /candidates/:id/tags 일괄 부여 → 200 + cross-workspace 가드', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    // 첫 호출: 태그 2개 모두 워크스페이스 소속 통과
    prismaMock.candidateTag.findMany.mockResolvedValueOnce([
      { id: TAG_A }, { id: TAG_B },
    ]);
    prismaMock.candidateTagAssignment.createMany.mockResolvedValue({ count: 2 });
    prismaMock.candidateTagAssignment.findMany.mockResolvedValue([
      {
        candidateId: CAND_A,
        tagId: TAG_A,
        assignedBy: claimsA.OPERATOR.userId,
        createdAt: new Date(),
        tag: { id: TAG_A, name: '겨울 시즌', color: '#1E3A8A' },
      },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CAND_A}/tags`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { tagIds: [TAG_A, TAG_B] },
    });
    expect(res.statusCode).toBe(200);

    // createMany 가 skipDuplicates: true 로 호출
    expect(prismaMock.candidateTagAssignment.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          { candidateId: CAND_A, tagId: TAG_A, assignedBy: claimsA.OPERATOR.userId },
          { candidateId: CAND_A, tagId: TAG_B, assignedBy: claimsA.OPERATOR.userId },
        ],
        skipDuplicates: true,
      }),
    );

    // 태그 workspace 검증 — findMany 의 where 가 workspaceId 스코프
    expect(prismaMock.candidateTag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: [TAG_A, TAG_B] },
          workspaceId: WS_A,
        }),
      }),
    );

    // cross-workspace 가드 (#7b) — tagIds 중 하나가 타 workspace 면 400
    vi.clearAllMocks();
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateTag.findMany.mockResolvedValue([{ id: TAG_A }]); // 1개만 매칭 (cross-workspace TAG_B 누락)

    const res2 = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CAND_A}/tags`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { tagIds: [TAG_A, TAG_B] },
    });
    expect(res2.statusCode).toBe(400);
    expect(prismaMock.candidateTagAssignment.createMany).not.toHaveBeenCalled();
  });

  it('(8) DELETE /candidates/:id/tags/:tagId → 204 (성공) + 부여 안 됨 → 404', async () => {
    // (8a) 성공 케이스
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateTagAssignment.findUnique.mockResolvedValue({
      candidateId: CAND_A,
      tagId: TAG_A,
      assignedBy: claimsA.OPERATOR.userId,
      createdAt: new Date(),
    });
    prismaMock.candidateTagAssignment.delete.mockResolvedValue({});

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/candidates/${CAND_A}/tags/${TAG_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(204);
    expect(prismaMock.candidateTagAssignment.delete).toHaveBeenCalledWith({
      where: { candidateId_tagId: { candidateId: CAND_A, tagId: TAG_A } },
    });

    // (8b) 부여되지 않은 태그 → 404
    vi.clearAllMocks();
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateTagAssignment.findUnique.mockResolvedValue(null);

    const res2 = await app.inject({
      method: 'DELETE',
      url: `/api/candidates/${CAND_A}/tags/${TAG_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res2.statusCode).toBe(404);
    expect(prismaMock.candidateTagAssignment.delete).not.toHaveBeenCalled();
  });
});
