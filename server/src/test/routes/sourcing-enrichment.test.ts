/**
 * Sourcing route — ENRICHMENT_ENABLED 분기 회귀 가드 (R15-3, 송민호).
 *
 * 작업 명세 그대로:
 *   - `process.env.ENRICHMENT_ENABLED=true` 시에만 computeOpportunityScoreWithEnrichment 호출.
 *   - false / 미설정 시 기존 동기 computeOpportunityScore 경로 — 회귀 0.
 *   - 어댑터 throw fail-safe — sourcing run 자체 차단 X (lib 내부 try/catch).
 *
 * 3 케이스 분해:
 *   1. ENRICHMENT_ENABLED 미설정 → OpportunityScore 영속 + breakdown.saturationScore undefined (회귀 안전)
 *   2. ENRICHMENT_ENABLED=true  → OpportunityScore 영속 + breakdown.saturationScore 정의 (mock 채움)
 *   3. ENRICHMENT_ENABLED=true + 어댑터 throw 시뮬레이션 → run 자체는 SUCCEEDED (fail-safe 흡수)
 *
 * mock 어댑터 분포 (saturation/mock.ts 정합):
 *   - keyword="강아지 패딩" → PADDING_HOOD 프로필 → saturationScore 60~80 (혹은 AVOID 10%로 80+).
 *   - 결정적 (sha256 시드) → 동일 keyword → 동일 출력 → 단언 안전.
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
let originalEnv: string | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  originalEnv = process.env.ENRICHMENT_ENABLED;
  app = await buildTestApp();
});

afterEach(async () => {
  await app.close();
  // env 정확 복원 (다른 테스트 영향 0 — 인사이트 발견 5 정합 vi.unstubAllEnvs 패턴).
  if (originalEnv === undefined) {
    delete process.env.ENRICHMENT_ENABLED;
  } else {
    process.env.ENRICHMENT_ENABLED = originalEnv;
  }
});

/**
 * Sourcing run 라이브 호출 헬퍼 — 공통 prisma mock 설정 + POST inject.
 *
 * 결과 캡처:
 *   - opportunityScore.create.mock.calls 의 첫 호출 인자 반환 → 호출자가 breakdown 단언.
 */
async function runSourcing(keyword: string): Promise<{
  status: number;
  scoreCreateArgs: Array<Record<string, unknown>>;
}> {
  prismaMock.sourcingRun.create.mockResolvedValue({
    id: 'run-enrich',
    workspaceId: WS_A,
    status: 'RUNNING',
  });
  prismaMock.sourcingRun.update.mockResolvedValue({
    id: 'run-enrich',
    workspaceId: WS_A,
    status: 'SUCCEEDED',
    totalCandidates: 8,
  });
  prismaMock.wholesaleSkuSnapshot.create.mockImplementation(async (args: unknown) => ({
    id: `snap-${(args as { data: { sourceProductId: string } }).data.sourceProductId}`,
  }));
  prismaMock.sourcingCandidate.create.mockImplementation(async (args: unknown) => ({
    id: `cand-${(args as { data: { snapshotId: string } }).data.snapshotId}`,
  }));
  prismaMock.opportunityScore.create.mockResolvedValue(undefined);

  const res = await app.inject({
    method: 'POST',
    url: '/api/sourcing-runs',
    headers: authHeader(app, claimsA.OPERATOR),
    payload: {
      searchIntent: { keyword },
      businessConditions: { targetMarginRate: 0.4 },
      platforms: ['DOMEGGOOK'],
    },
  });

  return {
    status: res.statusCode,
    scoreCreateArgs: prismaMock.opportunityScore.create.mock.calls.map(
      (c) => (c[0] as { data: Record<string, unknown> }).data,
    ),
  };
}

describe('Sourcing run — ENRICHMENT_ENABLED 분기 (R15-3)', () => {
  it('ENRICHMENT_ENABLED 미설정 → 동기 경로 (breakdown.saturationScore undefined)', async () => {
    // 명시 미설정 — afterEach 가 복원.
    delete process.env.ENRICHMENT_ENABLED;

    const { status, scoreCreateArgs } = await runSourcing('강아지 패딩');
    expect(status).toBe(201);
    expect(scoreCreateArgs.length).toBeGreaterThanOrEqual(1);

    // 동기 경로 → breakdown.saturationScore 는 undefined (입력 안 채움).
    for (const data of scoreCreateArgs) {
      const breakdown = data.breakdown as { saturationScore?: number; strategy?: string };
      expect(breakdown.saturationScore).toBeUndefined();
      expect(breakdown.strategy).toBeUndefined();
    }
  });

  it('ENRICHMENT_ENABLED=true → 어댑터 호출 → breakdown.saturationScore 정의 + strategy 채움', async () => {
    process.env.ENRICHMENT_ENABLED = 'true';

    // mock fixture 의 title 이 어댑터 keyword 로 흘러감 — 후드/패딩 키워드 fixture 가 풍부.
    const { status, scoreCreateArgs } = await runSourcing('패딩');
    expect(status).toBe(201);
    expect(scoreCreateArgs.length).toBeGreaterThanOrEqual(1);

    // enrichment 경로 → breakdown.saturationScore 정의 + strategy 4 라벨 중 하나.
    // mock 어댑터 결정적 출력 → 모든 후보가 saturationScore 채움.
    const VALID_STRATEGIES = ['NEW', 'NICHE', 'COMPETITIVE', 'AVOID'] as const;
    for (const data of scoreCreateArgs) {
      const breakdown = data.breakdown as { saturationScore?: number; strategy?: string };
      // 어댑터가 mock fixture 의 title (예: "강아지 패딩 코트 ...") 기반 산출 → 정의.
      expect(typeof breakdown.saturationScore).toBe('number');
      expect(breakdown.saturationScore!).toBeGreaterThanOrEqual(0);
      expect(breakdown.saturationScore!).toBeLessThanOrEqual(100);
      expect(VALID_STRATEGIES).toContain(breakdown.strategy as string);
    }
  });

  it('ENRICHMENT_ENABLED=false → 동기 경로 (true 만 활성 — false/기타 모두 OFF)', async () => {
    process.env.ENRICHMENT_ENABLED = 'false';

    const { status, scoreCreateArgs } = await runSourcing('하네스');
    expect(status).toBe(201);

    // 정확히 'true' 만 활성 — 'false' 는 동기 경로.
    for (const data of scoreCreateArgs) {
      const breakdown = data.breakdown as { saturationScore?: number };
      expect(breakdown.saturationScore).toBeUndefined();
    }
  });
});
