/**
 * Candidate Comments — 메모/댓글 CRUD + soft delete (R17-2 P2-16, 송민호).
 *
 * 회귀 가드 8 케이스:
 *   (1) GET /candidates/:id/comments → 200 + items + soft-delete 마스킹
 *   (2) GET — SEC-01 타 workspace candidate → 404
 *   (3) POST /candidates/:id/comments → 201 + userId JWT 고정 (SEC-02)
 *   (4) POST — body 빈 문자열/초과 → 400 VALIDATION_ERROR
 *   (5) PATCH /:id/comments/:commentId 본인 → 200
 *   (6) PATCH 타인 댓글 → 403 FORBIDDEN
 *   (7) PATCH soft-deleted 댓글 → 409 CONFLICT
 *   (8) DELETE 본인 → 204 (soft delete, deletedAt 갱신) + 중복 DELETE → 409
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
const COMMENT_A = '44444444-4444-4444-4444-aaaaaaaaaaaa';
const OTHER_USER = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

describe('R17-2 P2-16 — Candidate Comments (메모/댓글)', () => {
  it('(1) GET /candidates/:id/comments → 200 + items + soft-delete 마스킹', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findMany.mockResolvedValue([
      {
        id: COMMENT_A,
        candidateId: CAND_A,
        userId: claimsA.OPERATOR.userId,
        body: '이 후보 KC 미인증 확인 부탁',
        createdAt: new Date('2026-05-24T10:00:00Z'),
        updatedAt: new Date('2026-05-24T10:00:00Z'),
        deletedAt: null,
      },
      {
        id: '44444444-4444-4444-4444-bbbbbbbbbbbb',
        candidateId: CAND_A,
        userId: OTHER_USER,
        body: '진짜 본문 (삭제됨)',
        createdAt: new Date('2026-05-24T09:00:00Z'),
        updatedAt: new Date('2026-05-24T09:00:00Z'),
        deletedAt: new Date('2026-05-24T11:00:00Z'),
      },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/comments`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { candidateId: string; items: Array<{ body: string; deletedAt: string | null }> };
    };
    expect(body.data.candidateId).toBe(CAND_A);
    expect(body.data.items).toHaveLength(2);
    // 활성 댓글 — body 그대로
    expect(body.data.items[0]!.body).toBe('이 후보 KC 미인증 확인 부탁');
    // soft-deleted — body 마스킹
    expect(body.data.items[1]!.body).toBe('[삭제된 댓글]');
    expect(body.data.items[1]!.deletedAt).toBeTruthy();
  });

  it('(2) GET — SEC-01 타 workspace candidate → 404', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'GET',
      url: `/api/candidates/${CAND_A}/comments`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(404);

    // SEC-01 — findFirst 의 where 가 run.workspaceId 스코프
    expect(prismaMock.sourcingCandidate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: CAND_A,
          run: { workspaceId: WS_A },
        }),
      }),
    );
    // findMany 미호출 (가드 통과 차단)
    expect(prismaMock.candidateComment.findMany).not.toHaveBeenCalled();
  });

  it('(3) POST /candidates/:id/comments → 201 + userId JWT 고정 (SEC-02)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.create.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId,
      body: '검수 의견',
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CAND_A}/comments`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        body: '검수 의견',
        // SEC-02 — body 의 userId 위조 시도 무시되어야 함
        userId: OTHER_USER,
      },
    });
    expect(res.statusCode).toBe(201);

    // SEC-02 — create 의 data.userId 가 JWT 의 OPERATOR.userId 로 강제
    expect(prismaMock.candidateComment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          candidateId: CAND_A,
          userId: claimsA.OPERATOR.userId,
          body: '검수 의견',
        }),
      }),
    );
  });

  it('(4) POST — body 빈 문자열/5000초과 → 400 VALIDATION_ERROR', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });

    // (4a) 빈 문자열
    const res1 = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CAND_A}/comments`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { body: '' },
    });
    expect(res1.statusCode).toBe(400);
    expect(prismaMock.candidateComment.create).not.toHaveBeenCalled();

    // (4b) 5001자 초과
    const longBody = 'x'.repeat(5001);
    const res2 = await app.inject({
      method: 'POST',
      url: `/api/candidates/${CAND_A}/comments`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { body: longBody },
    });
    expect(res2.statusCode).toBe(400);
    expect(prismaMock.candidateComment.create).not.toHaveBeenCalled();
  });

  it('(5) PATCH /:id/comments/:commentId 본인 → 200 + body 변경', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findFirst.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId, // 본인
      body: '이전 내용',
      deletedAt: null,
    });
    prismaMock.candidateComment.update.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId,
      body: '수정된 내용',
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/comments/${COMMENT_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { body: '수정된 내용' },
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.candidateComment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: COMMENT_A },
        data: { body: '수정된 내용' },
      }),
    );
  });

  it('(6) PATCH 타인 댓글 → 403 FORBIDDEN', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findFirst.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: OTHER_USER, // 타인 작성
      body: '타인 댓글',
      deletedAt: null,
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/comments/${COMMENT_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { body: '내가 수정 시도' },
    });
    expect(res.statusCode).toBe(403);
    const body = res.json() as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
    expect(prismaMock.candidateComment.update).not.toHaveBeenCalled();
  });

  it('(7) PATCH soft-deleted 댓글 → 409 CONFLICT', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findFirst.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId, // 본인
      body: '삭제된 댓글',
      deletedAt: new Date('2026-05-24T11:00:00Z'), // soft-deleted
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/candidates/${CAND_A}/comments/${COMMENT_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { body: '복원 시도' },
    });
    expect(res.statusCode).toBe(409);
    const body = res.json() as { error: { code: string } };
    expect(body.error.code).toBe('CONFLICT');
    expect(prismaMock.candidateComment.update).not.toHaveBeenCalled();
  });

  it('(8) DELETE 본인 → 204 (soft delete, deletedAt 갱신) + 중복 DELETE → 409', async () => {
    // (8a) 성공 — soft delete
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findFirst.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId,
      body: '삭제할 댓글',
      deletedAt: null,
    });
    prismaMock.candidateComment.update.mockResolvedValue({});

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/candidates/${CAND_A}/comments/${COMMENT_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(204);

    // soft delete — update 의 data.deletedAt 가 Date 인스턴스
    expect(prismaMock.candidateComment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: COMMENT_A },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }),
    );

    // (8b) 중복 DELETE — 이미 soft-deleted → 409
    vi.clearAllMocks();
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({ id: CAND_A });
    prismaMock.candidateComment.findFirst.mockResolvedValue({
      id: COMMENT_A,
      candidateId: CAND_A,
      userId: claimsA.OPERATOR.userId,
      body: '이미 삭제됨',
      deletedAt: new Date('2026-05-24T11:00:00Z'),
    });

    const res2 = await app.inject({
      method: 'DELETE',
      url: `/api/candidates/${CAND_A}/comments/${COMMENT_A}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res2.statusCode).toBe(409);
    expect(prismaMock.candidateComment.update).not.toHaveBeenCalled();
  });
});
