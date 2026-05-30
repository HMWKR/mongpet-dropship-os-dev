/**
 * /healthz — Health probe + 핵심 테이블 5종 마이그레이션 가드 (R16-2, 송민호).
 *
 * 회귀 가드 5축:
 *   (1) 정상 경로 — 5 테이블 모두 count 성공 → 200 + status='ok' + probes 5건 ok=true
 *   (2) 1 테이블 P2021 (테이블 미존재) → 503 + status='degraded' + 해당 probe error='P2021'
 *   (3) 다수 테이블 실패 → 503 + 각 probe 의 error code 분리 표면
 *   (4) PrismaClientInitializationError → P1001 매핑 (DB 연결 실패 케이스)
 *   (5) 무인증 요청 허용 — /health 와 동일 allowlist 정책 (orchestrator/uptime monitor 호출 가능)
 *
 * 자기합리화 회피:
 *   - "/health 만으로 충분, /healthz 는 중복" 차단 — /health 는 프로세스 liveness, /healthz 는 DB readiness.
 *   - "P2021 만 검증, 다른 에러는 silent" 차단 — 모든 throw 를 degraded 로 표면.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

describe('GET /healthz — 5종 핵심 테이블 마이그레이션 readiness probe', () => {
  it('(1) 모든 테이블 count 성공 → 200 + status=ok + probes 5건 ok=true + count 노출', async () => {
    // 5 테이블 모두 정상 count.
    prismaMock.sourcingCandidate.count.mockResolvedValue(42);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    prismaMock.imageEmbedding.count.mockResolvedValue(100);
    prismaMock.sourcingRequest.count.mockResolvedValue(3);
    prismaMock.opportunityScore.count.mockResolvedValue(42);

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      status: string;
      probes: Array<{ table: string; ok: boolean; count?: number }>;
    };
    expect(body.status).toBe('ok');
    expect(body.probes).toHaveLength(5);

    const tableNames = body.probes.map((p) => p.table);
    expect(tableNames).toEqual([
      'sourcing_candidates',
      'external_ad_snapshots',
      'image_embeddings',
      'sourcing_requests',
      'opportunity_scores',
    ]);
    for (const probe of body.probes) {
      expect(probe.ok).toBe(true);
      expect(typeof probe.count).toBe('number');
    }
  });

  it('(2) image_embeddings P2021 (테이블 미존재) → 503 + 해당 probe error=P2021', async () => {
    prismaMock.sourcingCandidate.count.mockResolvedValue(10);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(5);
    // image_embeddings 마이그레이션 미적용 시뮬레이션.
    prismaMock.imageEmbedding.count.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Table image_embeddings does not exist', {
        code: 'P2021',
        clientVersion: '5.22.0',
      }),
    );
    prismaMock.sourcingRequest.count.mockResolvedValue(2);
    prismaMock.opportunityScore.count.mockResolvedValue(10);

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(503);

    const body = res.json() as {
      status: string;
      probes: Array<{ table: string; ok: boolean; error?: string }>;
    };
    expect(body.status).toBe('degraded');
    const failed = body.probes.find((p) => p.table === 'image_embeddings');
    expect(failed?.ok).toBe(false);
    expect(failed?.error).toBe('P2021');

    // 다른 4 테이블은 정상이어야 함 (격리 가드)
    const others = body.probes.filter((p) => p.table !== 'image_embeddings');
    for (const p of others) {
      expect(p.ok).toBe(true);
    }
  });

  it('(3) 다수 테이블 실패 → 각 probe 의 error code 분리 표면', async () => {
    prismaMock.sourcingCandidate.count.mockResolvedValue(10);
    prismaMock.externalAdSnapshot.count.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('does not exist', {
        code: 'P2021',
        clientVersion: '5.22.0',
      }),
    );
    prismaMock.imageEmbedding.count.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('does not exist', {
        code: 'P2021',
        clientVersion: '5.22.0',
      }),
    );
    prismaMock.sourcingRequest.count.mockResolvedValue(2);
    prismaMock.opportunityScore.count.mockResolvedValue(10);

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(503);

    const body = res.json() as {
      status: string;
      probes: Array<{ table: string; ok: boolean; error?: string }>;
    };
    expect(body.status).toBe('degraded');
    const failures = body.probes.filter((p) => !p.ok);
    expect(failures).toHaveLength(2);
    expect(failures.map((f) => f.table).sort()).toEqual([
      'external_ad_snapshots',
      'image_embeddings',
    ]);
  });

  it('(4) PrismaClientInitializationError → P1001 매핑 (DB 연결 실패)', async () => {
    const initError = new Prisma.PrismaClientInitializationError(
      'Connect failed',
      '5.22.0',
      'P1001',
    );
    prismaMock.sourcingCandidate.count.mockRejectedValue(initError);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    prismaMock.imageEmbedding.count.mockResolvedValue(0);
    prismaMock.sourcingRequest.count.mockResolvedValue(0);
    prismaMock.opportunityScore.count.mockResolvedValue(0);

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(503);

    const body = res.json() as { probes: Array<{ table: string; ok: boolean; error?: string }> };
    const failed = body.probes.find((p) => p.table === 'sourcing_candidates');
    expect(failed?.ok).toBe(false);
    expect(failed?.error).toBe('P1001');
  });

  it('(5) 무인증 호출 허용 — /health 와 동일 allowlist 정책', async () => {
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    prismaMock.imageEmbedding.count.mockResolvedValue(0);
    prismaMock.sourcingRequest.count.mockResolvedValue(0);
    prismaMock.opportunityScore.count.mockResolvedValue(0);

    // 토큰 없이 호출 → 200 (401 아님 — allowlist)
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).not.toBe(401);
    expect(res.statusCode).toBe(200);
  });

  // R24-2 (송민호, 2026-05-24) — /healthz 확장: 최근 cron job 상태 노출.
  it('(6) R24-2 — jobs 키에 4 cron 의 최근 SliSnapshot lastRun 노출', async () => {
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    prismaMock.imageEmbedding.count.mockResolvedValue(0);
    prismaMock.sourcingRequest.count.mockResolvedValue(0);
    prismaMock.opportunityScore.count.mockResolvedValue(0);

    // 4 cron 의 최근 1 회 SliSnapshot mock — name 별로 분리 응답.
    // findFirst 는 단일 mock 이라 호출 순서별로 응답 다른 객체 반환.
    const nowIso = new Date('2026-05-24T10:00:00.000Z');
    prismaMock.sliSnapshot.findFirst
      .mockResolvedValueOnce({
        startedAt: nowIso,
        durationMs: 1234,
        status: 'OK',
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        startedAt: nowIso,
        durationMs: 5678,
        status: 'FAILED',
        errorMessage: 'snapshot DB connection lost',
      })
      .mockResolvedValueOnce(null) // sourcing-request-deadline — 영속 row 없음 (lastRun=null)
      .mockResolvedValueOnce({
        startedAt: nowIso,
        durationMs: 999,
        status: 'OK',
        errorMessage: null,
      });

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      status: string;
      jobs: Array<{
        name: string;
        lastRun: { startedAt: string; durationMs: number; status: string; errorMessage: string | null } | null;
      }>;
    };
    expect(body.jobs).toHaveLength(4);
    expect(body.jobs.map((j) => j.name)).toEqual([
      'price-sync-hourly',
      'candidate-ranking-daily',
      'sourcing-request-deadline',
      'petshop-metrics-pull-hourly',
    ]);
    expect(body.jobs[0]?.lastRun?.status).toBe('OK');
    expect(body.jobs[1]?.lastRun?.status).toBe('FAILED');
    expect(body.jobs[1]?.lastRun?.errorMessage).toBe('snapshot DB connection lost');
    expect(body.jobs[2]?.lastRun).toBeNull();
    expect(body.jobs[3]?.lastRun?.durationMs).toBe(999);
  });

  it('(7) R24-2 — SliSnapshot 테이블 미마이그 시 jobs 의 lastRun=null (격리)', async () => {
    prismaMock.sourcingCandidate.count.mockResolvedValue(0);
    prismaMock.externalAdSnapshot.count.mockResolvedValue(0);
    prismaMock.imageEmbedding.count.mockResolvedValue(0);
    prismaMock.sourcingRequest.count.mockResolvedValue(0);
    prismaMock.opportunityScore.count.mockResolvedValue(0);

    // SliSnapshot 테이블 미마이그 시뮬레이션 — findFirst throw.
    prismaMock.sliSnapshot.findFirst.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Table sli_snapshots does not exist', {
        code: 'P2021',
        clientVersion: '5.22.0',
      }),
    );

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    // probes 5종은 정상이므로 200 (cron 영속 실패는 /healthz 판정에 영향 0 — R24-2 정책).
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      jobs: Array<{ name: string; lastRun: unknown }>;
    };
    expect(body.jobs).toHaveLength(4);
    for (const job of body.jobs) {
      expect(job.lastRun).toBeNull();
    }
  });
});
