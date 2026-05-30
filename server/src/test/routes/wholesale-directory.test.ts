/**
 * Wholesale Directory 라우트 통합테스트 (R19-3 P2, 송민호).
 *
 * **검증 축 (4 케이스)**:
 *   ① GET — OPERATOR + country=KR + verifiedOnly=true → 200 + items 반환 + SEC-01 OR (workspaceId=null OR JWT)
 *   ② GET — category 필터 후처리 매칭 (categoryPath JSONB hierarchy 부분 검색)
 *   ③ POST — OPERATOR → 403 (Owner only)
 *   ④ POST — OWNER + 유효 body → 201 + workspaceId=JWT 고정 (전역 NULL 영속 차단)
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

describe('GET /api/wholesale-directory — 디렉토리 검색', () => {
  it('① OPERATOR + country=KR + verifiedOnly=true → 200 + SEC-01 OR (NULL OR JWT) 단언', async () => {
    prismaMock.wholesaleDirectoryEntry.findMany.mockResolvedValue([
      {
        id: 'e1',
        workspaceId: null,
        name: '도매매',
        categoryPath: [['펫의류', '강아지옷']],
        countryCode: 'KR',
        website: 'https://domeggook.com',
        phone: '1544-5755',
        verifiedAt: new Date(),
        metadata: { moqRange: [1, 100] },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ] as never);
    prismaMock.wholesaleDirectoryEntry.count.mockResolvedValue(1 as never);

    const res = await app.inject({
      method: 'GET',
      url: '/api/wholesale-directory?country=KR&verifiedOnly=true',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.items).toHaveLength(1);
    expect(data.items[0].name).toBe('도매매');

    // SEC-01 — OR (workspaceId=NULL [전역] OR workspaceId=JWT [사설]) 단언.
    const findManyArg = prismaMock.wholesaleDirectoryEntry.findMany.mock.calls[0][0] as {
      where: {
        OR: Array<{ workspaceId: string | null }>;
        countryCode?: string;
        verifiedAt?: { not: null };
      };
    };
    expect(findManyArg.where.OR).toHaveLength(2);
    expect(findManyArg.where.OR[0].workspaceId).toBeNull();
    expect(findManyArg.where.OR[1].workspaceId).toBe(WS_A);
    expect(findManyArg.where.countryCode).toBe('KR');
    expect(findManyArg.where.verifiedAt).toEqual({ not: null });
  });

  it('② GET — category 필터 후처리 매칭 (JSONB hierarchy 부분 검색)', async () => {
    // mock 3개 — "강아지옷" 매칭 1건, "리드줄" 매칭 1건, 매칭 0건 1건.
    prismaMock.wholesaleDirectoryEntry.findMany.mockResolvedValue([
      {
        id: 'e1',
        workspaceId: null,
        name: '도매매',
        categoryPath: [['펫의류', '강아지옷']],
        countryCode: 'KR',
        website: 'https://domeggook.com',
        verifiedAt: new Date(),
        metadata: {},
      },
      {
        id: 'e2',
        workspaceId: null,
        name: '오너클랜',
        categoryPath: [['펫의류'], ['펫용품', '리드줄']],
        countryCode: 'KR',
        website: 'https://ownerclan.com',
        verifiedAt: new Date(),
        metadata: {},
      },
      {
        id: 'e3',
        workspaceId: null,
        name: '온채널',
        categoryPath: [['펫용품', '간식']],
        countryCode: 'KR',
        website: 'https://onch3.co.kr',
        verifiedAt: new Date(),
        metadata: {},
      },
    ] as never);
    prismaMock.wholesaleDirectoryEntry.count.mockResolvedValue(3 as never);

    const res = await app.inject({
      method: 'GET',
      url: '/api/wholesale-directory?category=강아지옷',
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    // "강아지옷" 매칭 1건만 (도매매).
    expect(data.items).toHaveLength(1);
    expect(data.items[0].name).toBe('도매매');
    // total 은 DB count (3) — category 후처리 전 총합 (페이지네이션 정확성 트레이드오프 명시).
    expect(data.total).toBe(3);
  });

  it('③ POST — OPERATOR → 403 FORBIDDEN (Owner only — 시드 무결성 보호)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/wholesale-directory',
      headers: { ...authHeader(app, claimsA.OPERATOR), 'content-type': 'application/json' },
      payload: {
        name: '신규 도매처',
        categoryPath: [['펫의류']],
        countryCode: 'KR',
        website: 'https://example.test',
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    // RBAC 차단 — DB 호출 0.
    expect(prismaMock.wholesaleDirectoryEntry.create).not.toHaveBeenCalled();
  });

  it('④ POST — OWNER + 유효 body → 201 + workspaceId=JWT 고정 (전역 NULL 영속 차단)', async () => {
    prismaMock.wholesaleDirectoryEntry.create.mockResolvedValue({
      id: 'new-id',
      workspaceId: WS_A,
      name: '신규 도매처',
      categoryPath: [['펫의류', '겨울']],
      countryCode: 'KR',
      website: 'https://example.test',
      phone: '010-1234-5678',
      verifiedAt: new Date(),
      metadata: { specialty: '겨울 의류' },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const res = await app.inject({
      method: 'POST',
      url: '/api/wholesale-directory',
      headers: { ...authHeader(app, claimsA.OWNER), 'content-type': 'application/json' },
      payload: {
        name: '신규 도매처',
        categoryPath: [['펫의류', '겨울']],
        countryCode: 'KR',
        website: 'https://example.test',
        phone: '010-1234-5678',
        verified: true,
        metadata: { specialty: '겨울 의류' },
      },
    });
    expect(res.statusCode).toBe(201);
    const data = res.json().data;
    expect(data.name).toBe('신규 도매처');

    // SEC-02 — workspaceId 가 JWT 고정 (body 위조 무시 — 전역 NULL 영속 차단).
    const createArg = prismaMock.wholesaleDirectoryEntry.create.mock.calls[0][0] as {
      data: {
        workspaceId: string;
        name: string;
        countryCode: string;
        verifiedAt?: Date;
      };
    };
    expect(createArg.data.workspaceId).toBe(WS_A);
    expect(createArg.data.name).toBe('신규 도매처');
    expect(createArg.data.countryCode).toBe('KR');
    // verified=true 시 verifiedAt 즉시 영속.
    expect(createArg.data.verifiedAt).toBeInstanceOf(Date);
  });
});
