/**
 * ChannelAccount CRUD 통합테스트.
 *
 * 회귀 가드: CRUD + SEC-01/02 + APPROVER 가드 (OPERATOR 쓰기 차단) + **credentials 마스킹** (응답에서 평문 비노출).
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

import { buildTestApp, claimsA, authHeader, WS_A, WS_B } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const ACC_ID = '99999999-9999-9999-9999-999999999999';
const BASE = '/api/channel-accounts';

describe('ChannelAccount — CRUD + 보안 + 마스킹', () => {
  it('POST / (OWNER) — 201 + create.data.workspaceId 가 JWT(A), body 위조 무시 (SEC-02)', async () => {
    prismaMock.channelAccount.create.mockResolvedValue({
      id: ACC_ID,
      workspaceId: WS_A,
      type: 'INSTAGRAM',
      name: 'MongPet IG',
      credentials: { accessToken: 'secret-token-xxx' },
      isActive: false,
    });
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: {
        workspaceId: WS_B, // 위조
        type: 'INSTAGRAM',
        name: 'MongPet IG',
        credentials: { accessToken: 'secret-token-xxx' },
      },
    });
    expect(res.statusCode).toBe(201);
    const arg = prismaMock.channelAccount.create.mock.calls[0][0] as { data: { workspaceId: string; type: string } };
    expect(arg.data.workspaceId).toBe(WS_A);
    expect(arg.data.type).toBe('INSTAGRAM');
    // 응답 마스킹 — 평문 'secret-token-xxx' 가 보이면 결함
    expect(res.json().data.credentials).toEqual({ accessToken: '[REDACTED]' });
  });

  it('GET / — 200 + 모든 응답 항목의 credentials 가 마스킹', async () => {
    prismaMock.channelAccount.findMany.mockResolvedValue([
      { id: ACC_ID, workspaceId: WS_A, type: 'INSTAGRAM', name: 'a', credentials: { token: 'plaintext1', apiKey: 'k1' } },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', workspaceId: WS_A, type: 'THREADS', name: 'b', credentials: { secret: 'plaintext2' } },
    ]);
    prismaMock.channelAccount.count.mockResolvedValue(2);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{ credentials: Record<string, string> }>;
    expect(items.length).toBe(2);
    // 모든 항목의 credentials 값이 [REDACTED] 인지 단언
    expect(items[0].credentials).toEqual({ token: '[REDACTED]', apiKey: '[REDACTED]' });
    expect(items[1].credentials).toEqual({ secret: '[REDACTED]' });
    // 평문이 직렬화에 포함되지 않았는지 raw payload 단언
    expect(res.payload).not.toContain('plaintext1');
    expect(res.payload).not.toContain('plaintext2');
  });

  it('GET / + type 필터 — INSTAGRAM 만 조회', async () => {
    prismaMock.channelAccount.findMany.mockResolvedValue([]);
    prismaMock.channelAccount.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}?type=INSTAGRAM`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.channelAccount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: WS_A, type: 'INSTAGRAM' } }),
    );
  });

  it('GET /:id — 200 + credentials 마스킹 + SEC-01 where 단언', async () => {
    prismaMock.channelAccount.findFirst.mockResolvedValue({
      id: ACC_ID,
      workspaceId: WS_A,
      type: 'BLOG',
      name: 'naver',
      credentials: { username: 'mongpet', password: 'secret-pw' },
    });
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/${ACC_ID}`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.credentials).toEqual({ username: '[REDACTED]', password: '[REDACTED]' });
    expect(res.payload).not.toContain('secret-pw');
    const callArg = prismaMock.channelAccount.findFirst.mock.calls[0][0] as { where: { workspaceId: string } };
    expect(callArg.where.workspaceId).toBe(WS_A);
  });

  it('OPERATOR POST → 403 (APPROVER 전용 — 외부 자격증명)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { type: 'INSTAGRAM', name: 'x' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(prismaMock.channelAccount.create).not.toHaveBeenCalled();
  });

  it('OPERATOR PATCH/DELETE → 403', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: `${BASE}/${ACC_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { name: 'x' },
    });
    expect(patch.statusCode).toBe(403);
    expect(prismaMock.channelAccount.update).not.toHaveBeenCalled();

    const del = await app.inject({
      method: 'DELETE',
      url: `${BASE}/${ACC_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(del.statusCode).toBe(403);
    expect(prismaMock.channelAccount.delete).not.toHaveBeenCalled();
  });

  it('OPERATOR GET — 200 (읽기 허용, 마스킹된 응답)', async () => {
    prismaMock.channelAccount.findMany.mockResolvedValue([]);
    prismaMock.channelAccount.count.mockResolvedValue(0);
    const res = await app.inject({
      method: 'GET',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(200);
  });

  it('POST / 잘못된 type (enum 밖) → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OWNER),
      payload: { type: 'TWITTER', name: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect(prismaMock.channelAccount.create).not.toHaveBeenCalled();
  });
});
