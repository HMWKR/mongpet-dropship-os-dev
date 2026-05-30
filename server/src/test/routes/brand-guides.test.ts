/**
 * Brand Guides CRUD 통합테스트 (fastify.inject + prisma mock).
 *
 * 회귀 가드:
 *  - 기본 CRUD: 생성(201) / 목록(200) / 상세(200) / 수정(200) / 삭제(200)
 *  - SEC-01: 단건 GET/PATCH/DELETE 의 findFirst where 에 workspaceId 스코프 단언, 타 workspace 자원은 404
 *  - SEC-02: 생성 시 body 위조 workspaceId 무시, create 의 data.workspaceId 는 JWT(WS_A)
 *  - RBAC:
 *      * VIEWER → POST/PATCH/DELETE 403, prisma.create/update/delete 미호출(핸들러 진입 전 차단)
 *      * OPERATOR → POST/PATCH 통과(201/200), DELETE 만 APPROVER 전용 → 403
 *      * OWNER/ADMIN → 전 액션 통과
 *  - 검증: 누락 name → 400 VALIDATION_ERROR · 잘못된 UUID → 400
 *
 * (auth.test/rbac.test/workspace-isolation.test 동일 호이스트 패턴.)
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

import { buildTestApp, claimsA, claimsB, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const GUIDE_ID = '77777777-7777-7777-7777-777777777777';
const BASE = '/api/creative/brand-guides';

describe('Brand Guides — 기본 CRUD (OWNER)', () => {
  it('POST / — 201 + create.data.workspaceId 가 JWT(A)', async () => {
    prismaMock.creativeBrandGuide.create.mockResolvedValue({
      id: GUIDE_ID,
      workspaceId: WS_A,
      name: 'MongPet 톤가이드',
      guide: { tone: 'friendly' },
      isActive: true,
    });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: { name: 'MongPet 톤가이드', guide: { tone: 'friendly', forbidden: ['최저가'] } },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().success).toBe(true);
    expect(res.json().data.id).toBe(GUIDE_ID);
    const arg = prismaMock.creativeBrandGuide.create.mock.calls[0][0] as { data: { workspaceId: string; name: string } };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.name).toBe('MongPet 톤가이드');
  });

  it('GET / — 200 + workspace 스코프 where + pagination 포맷', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([{ id: GUIDE_ID, workspaceId: WS_A, name: 'g1' }]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(1);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?page=1&limit=20`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.items.length).toBe(1);
    expect(body.data.total).toBe(1);
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(20);
    expect(body.data.totalPages).toBe(1);
    expect(prismaMock.creativeBrandGuide.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A } }),
    );
  });

  it('GET /:id — 200 + where 에 id+workspaceId 스코프', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue({ id: GUIDE_ID, workspaceId: WS_A, name: 'g1' });
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(GUIDE_ID);
    expect(prismaMock.creativeBrandGuide.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: GUIDE_ID, workspaceId: WS_A } }),
    );
  });

  it('PATCH /:id — 200 + 소유검증(findFirst) 선행 → update', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue({ id: GUIDE_ID });
    prismaMock.creativeBrandGuide.update.mockResolvedValue({
      id: GUIDE_ID,
      workspaceId: WS_A,
      name: '톤가이드 v2',
      guide: { tone: 'pro' },
      isActive: true,
    });
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { name: '톤가이드 v2', guide: { tone: 'pro' } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.name).toBe('톤가이드 v2');
    // 소유검증(findFirst) 이 update 보다 먼저 호출됨
    expect(prismaMock.creativeBrandGuide.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: GUIDE_ID, workspaceId: WS_A } }),
    );
    expect(prismaMock.creativeBrandGuide.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: GUIDE_ID } }),
    );
  });

  it('DELETE /:id (OWNER) — 200 + 소유검증 선행 → delete', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue({ id: GUIDE_ID });
    prismaMock.creativeBrandGuide.delete.mockResolvedValue({ id: GUIDE_ID });
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ deleted: true });
    expect(prismaMock.creativeBrandGuide.delete).toHaveBeenCalledWith({ where: { id: GUIDE_ID } });
  });
});

describe('Brand Guides — SEC-01 workspace 격리 (404 + where 스코프)', () => {
  it('GET /:id — 타 workspace 자원은 404 (mock null) + where 스코프 단언', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const callArg = prismaMock.creativeBrandGuide.findFirst.mock.calls[0][0] as { where: { workspaceId: string } };
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('PATCH /:id — 타 workspace 수정 차단(404), update 미호출', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
      payload: { name: '시도' },
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativeBrandGuide.update).not.toHaveBeenCalled();
  });

  it('DELETE /:id — 타 workspace 삭제 차단(404), delete 미호출', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue(null);
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(404);
    expect(prismaMock.creativeBrandGuide.delete).not.toHaveBeenCalled();
  });

  it('GET / (workspace B 토큰) — findMany where 가 B 로 스코프', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsB),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.creativeBrandGuide.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_B } }),
    );
  });
});

describe('Brand Guides — SEC-02 body workspaceId 위조 무시 (JWT 고정)', () => {
  it('POST / — body 의 workspaceId(WS_B) 위조해도 create 는 JWT(WS_A)', async () => {
    prismaMock.creativeBrandGuide.create.mockResolvedValue({ id: GUIDE_ID, workspaceId: WS_A });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        // 스키마에 없는 위조 필드 — 핸들러가 무시해야 함
        workspaceId: WS_B,
        name: '위조시도',
        guide: {},
      },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.creativeBrandGuide.create.mock.calls[0][0] as { data: { workspaceId: string } };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.workspaceId).not.toBe(WS_B);
  });
});

describe('Brand Guides — RBAC', () => {
  it('VIEWER POST → 403 + create 미호출 (핸들러 진입 전 차단)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { name: 'x' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.creativeBrandGuide.create).not.toHaveBeenCalled();
  });

  it('VIEWER PATCH → 403 + update 미호출', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { name: 'x' },
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.creativeBrandGuide.update).not.toHaveBeenCalled();
  });

  it('VIEWER DELETE → 403', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.creativeBrandGuide.delete).not.toHaveBeenCalled();
  });

  it('VIEWER GET 목록 → 200 (읽기 허용)', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
  });

  it('OPERATOR POST → 201 (쓰기 통과)', async () => {
    prismaMock.creativeBrandGuide.create.mockResolvedValue({ id: GUIDE_ID, workspaceId: WS_A, name: 'g' });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { name: 'g' },
    });
    expect(res.statusCode).toBe(201);
  });

  it('OPERATOR DELETE → 403 (APPROVER 전용 — 정보 자산 일관성)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.creativeBrandGuide.delete).not.toHaveBeenCalled();
  });

  it('ADMIN DELETE → 200 (APPROVER 통과)', async () => {
    prismaMock.creativeBrandGuide.findFirst.mockResolvedValue({ id: GUIDE_ID });
    prismaMock.creativeBrandGuide.delete.mockResolvedValue({ id: GUIDE_ID });
    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${GUIDE_ID}`,
      headers: authHeader(app, claimsA.ADMIN),
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('Brand Guides — 검증', () => {
  it('POST / 누락 name → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: { guide: {} },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.creativeBrandGuide.create).not.toHaveBeenCalled();
  });

  it('GET /:id 잘못된 UUID → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/not-a-uuid`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('무인증 GET / → 401 (전 라우트 authenticate hook)', async () => {
    const res = await app.inject({ method: 'GET', url: BASE });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── isActive 쿼리 파라미터 정확성 회귀 가드 ──────────────────────────────────
// 결함 사례 (Medium, 오승현 E2E 2026-05-23): `z.coerce.boolean()` 시맨틱이
// Boolean(value) 라 `?isActive=false` 가 truthy 로 강제되어 비활성 탭이 활성을 노출.
// 수정: `z.enum(['true','false']).transform(v => v === 'true').optional()`.
// 회귀 가드는 prisma.findMany 호출 인자의 where.isActive 가 실제 boolean (true/false)
// 인지 단언 — 라우트가 query → boolean 변환을 정확히 수행하는지 검증.
describe('Brand Guides — isActive 쿼리 변환 정확성 (Medium 결함 회귀)', () => {
  it('?isActive=true → findMany where.isActive === true', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?isActive=true`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeBrandGuide.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; isActive?: boolean };
    };
    expect(callArg.where.isActive).toBe(true);
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('?isActive=false → findMany where.isActive === false (회귀 핵심)', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?isActive=false`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeBrandGuide.findMany.mock.calls[0][0] as {
      where: { workspaceId: string; isActive?: boolean };
    };
    // `z.coerce.boolean()` 시절에는 이게 true 였음(Boolean('false') === true). false 단언이 핵심 회귀 가드.
    expect(callArg.where.isActive).toBe(false);
    expect(callArg.where.isActive).not.toBe(true);
  });

  it('파라미터 없음 → findMany where 에 isActive 키 자체가 없음 (필터 미적용)', async () => {
    prismaMock.creativeBrandGuide.findMany.mockResolvedValue([]);
    prismaMock.creativeBrandGuide.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const callArg = prismaMock.creativeBrandGuide.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    // optional 이므로 undefined 면 spread 에서 빠져 where 에 키 자체가 없어야 함.
    expect('isActive' in callArg.where).toBe(false);
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('?isActive=yes (잘못된 값) → 400 VALIDATION_ERROR + findMany 미호출', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?isActive=yes`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.creativeBrandGuide.findMany).not.toHaveBeenCalled();
  });

  it('?isActive=1 (잘못된 값 — 숫자 표기) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?isActive=1`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.creativeBrandGuide.findMany).not.toHaveBeenCalled();
  });

  it('?isActive= (빈 값) → 400 (silent ignore 금지 정책)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?isActive=`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.creativeBrandGuide.findMany).not.toHaveBeenCalled();
  });
});
