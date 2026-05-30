/**
 * Sourcing — P2-3 MarketProductMatch + P2-9 TrendSignal 영속 회귀 가드 (R18-3, 송민호).
 *
 * 회귀 가드 4 케이스 (사용자 명세):
 *   (1) COMPETITION_ENRICHMENT_ENABLED=true + ENRICHMENT_ENABLED=true
 *       → marketProductMatch.createMany 호출 + 매치 3~5건 영속 (mock 어댑터 분포).
 *   (2) ENRICHMENT_ENABLED=true (COMPETITION_ENRICHMENT_ENABLED 미설정)
 *       → marketProductMatch 미호출 (영속 비활성 회귀 안전) + trendSignal 은 영속.
 *   (3) ENRICHMENT_ENABLED 미설정 → 두 모델 모두 미호출 (회귀 0 케이스).
 *   (4) ENRICHMENT_ENABLED=true → trendSignal.create 호출 + 5 신규 컬럼 (monthly/momentum/seasonalityScore/nextPeakMonth/peakMonths) 영속.
 *
 * 자기합리화 회피:
 *   - "lib 단계 어댑터 테스트만 충분" 차단 — sourcing.ts 의 영속 분기가 enriched.matches/trendResult 를
 *     정확히 매핑하는지 별도 회귀 가드 필요. silent gap (어댑터 출력 정상이나 sourcing.ts 매핑 누락) 차단.
 *   - "test 분기는 ENRICHMENT_ENABLED=true 케이스만" 차단 — 회귀 안전 케이스 (미설정/단일 토글) 도 필수.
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
let originalEnrichEnv: string | undefined;
let originalCompetitionEnv: string | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  originalEnrichEnv = process.env.ENRICHMENT_ENABLED;
  originalCompetitionEnv = process.env.COMPETITION_ENRICHMENT_ENABLED;
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
  // 정확 복원 패턴 (be-insights R15-3 인사이트 정합).
  if (originalEnrichEnv === undefined) delete process.env.ENRICHMENT_ENABLED;
  else process.env.ENRICHMENT_ENABLED = originalEnrichEnv;
  if (originalCompetitionEnv === undefined) delete process.env.COMPETITION_ENRICHMENT_ENABLED;
  else process.env.COMPETITION_ENRICHMENT_ENABLED = originalCompetitionEnv;
});

/**
 * 공통 prisma mock 설정 + POST /api/sourcing-runs 호출.
 *
 * 반환:
 *   - status: 응답 코드
 *   - marketMatchCreateCalls: marketProductMatch.createMany 호출 인자 배열
 *   - trendSignalCreateCalls: trendSignal.create 호출 인자 배열
 */
async function runAndCaptureEnrichment(
  keyword: string,
  platforms: Array<'DOMEGGOOK' | 'OWNERCLAN'> = ['DOMEGGOOK'],
): Promise<{
  status: number;
  marketMatchCreateCalls: Array<{ data: unknown[] }>;
  trendSignalCreateCalls: Array<{ data: Record<string, unknown> }>;
}> {
  prismaMock.sourcingRun.create.mockResolvedValue({
    id: 'run-persist',
    workspaceId: WS_A,
    status: 'RUNNING',
  });
  prismaMock.sourcingRun.update.mockResolvedValue({
    id: 'run-persist',
    workspaceId: WS_A,
    status: 'SUCCEEDED',
    totalCandidates: 5,
  });
  prismaMock.wholesaleSkuSnapshot.create.mockImplementation(async (args: unknown) => ({
    id: `snap-${(args as { data: { sourceProductId: string } }).data.sourceProductId}`,
  }));
  prismaMock.sourcingCandidate.create.mockImplementation(async (args: unknown) => ({
    id: `cand-${(args as { data: { snapshotId: string } }).data.snapshotId}`,
  }));
  prismaMock.opportunityScore.create.mockResolvedValue(undefined);
  prismaMock.marketProductMatch.createMany.mockResolvedValue({ count: 0 });
  prismaMock.trendSignal.create.mockResolvedValue(undefined);

  const res = await app.inject({
    method: 'POST',
    url: '/api/sourcing-runs',
    headers: authHeader(app, claimsA.OPERATOR),
    payload: {
      searchIntent: { keyword },
      businessConditions: { targetMarginRate: 0.4 },
      platforms,
    },
  });

  return {
    status: res.statusCode,
    marketMatchCreateCalls: prismaMock.marketProductMatch.createMany.mock.calls.map(
      (c) => c[0] as { data: unknown[] },
    ),
    trendSignalCreateCalls: prismaMock.trendSignal.create.mock.calls.map(
      (c) => c[0] as { data: Record<string, unknown> },
    ),
  };
}

describe('Sourcing — P2-3/P2-9 enrichment 영속 회귀 가드 (R18-3)', () => {
  // ─── (1) ENRICHMENT_ENABLED + COMPETITION_ENRICHMENT_ENABLED 양쪽 활성 ─────────
  it('(1) ENRICHMENT + COMPETITION_ENRICHMENT 양쪽 활성 → MarketProductMatch 영속 (3~5건 mock 분포)', async () => {
    process.env.ENRICHMENT_ENABLED = 'true';
    process.env.COMPETITION_ENRICHMENT_ENABLED = 'true';

    const { status, marketMatchCreateCalls } = await runAndCaptureEnrichment('강아지 패딩', ['DOMEGGOOK']);
    expect(status).toBe(201);
    // 모든 candidate 별로 createMany 호출 (mock fixture title 매칭 후보 ≥ 1).
    expect(marketMatchCreateCalls.length).toBeGreaterThanOrEqual(1);

    for (const call of marketMatchCreateCalls) {
      const rows = call.data;
      // mock CompetitionAdapter 3~5건 분포.
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(rows.length).toBeLessThanOrEqual(5);
      for (const row of rows as Array<{
        candidateId: string;
        marketName: string;
        matchUrl: string;
        price: number;
        similarity: number;
      }>) {
        expect(typeof row.candidateId).toBe('string');
        expect(row.candidateId.startsWith('cand-')).toBe(true);
        // marketName ∈ {네이버 쇼핑/쿠팡/11번가/G마켓/옥션}
        expect(['네이버 쇼핑', '쿠팡', '11번가', 'G마켓', '옥션']).toContain(row.marketName);
        // matchUrl 실 도메인 패턴
        expect(row.matchUrl).toMatch(/^https:\/\/.+example\.test\/product\/[0-9a-f]+$/);
        // similarity ∈ [0.4, 0.95] (계약 명시 + 정렬)
        expect(row.similarity).toBeGreaterThanOrEqual(0.4);
        expect(row.similarity).toBeLessThanOrEqual(0.95);
        // price 양수 정수
        expect(Number.isInteger(row.price)).toBe(true);
        expect(row.price).toBeGreaterThan(0);
      }
    }
  });

  // ─── (2) ENRICHMENT_ENABLED 만 (COMPETITION 미설정) ─────────────────────────────
  it('(2) ENRICHMENT만 활성 + COMPETITION_ENRICHMENT 미설정 → MarketProductMatch 영속 0 + TrendSignal 영속', async () => {
    process.env.ENRICHMENT_ENABLED = 'true';
    delete process.env.COMPETITION_ENRICHMENT_ENABLED;

    const { status, marketMatchCreateCalls, trendSignalCreateCalls } = await runAndCaptureEnrichment(
      '강아지 패딩',
      ['DOMEGGOOK'],
    );
    expect(status).toBe(201);

    // P2-3 영속 비활성 — createMany 호출 0 (회귀 안전 분기)
    expect(marketMatchCreateCalls.length).toBe(0);

    // P2-9 영속은 ENRICHMENT 단독으로 활성 (별도 토글 없음)
    expect(trendSignalCreateCalls.length).toBeGreaterThanOrEqual(1);
  });

  // ─── (3) ENRICHMENT_ENABLED 미설정 (회귀 안전 동기 경로) ─────────────────────────
  it('(3) ENRICHMENT 미설정 → 동기 경로 → 두 모델 모두 미호출 (회귀 0)', async () => {
    delete process.env.ENRICHMENT_ENABLED;
    delete process.env.COMPETITION_ENRICHMENT_ENABLED;

    const { status, marketMatchCreateCalls, trendSignalCreateCalls } = await runAndCaptureEnrichment(
      '강아지 패딩',
      ['DOMEGGOOK'],
    );
    expect(status).toBe(201);

    // 동기 경로 — enrichment 메타 자체가 없음 → 영속 분기 진입 0.
    expect(marketMatchCreateCalls.length).toBe(0);
    expect(trendSignalCreateCalls.length).toBe(0);
  });

  // ─── (4) ENRICHMENT_ENABLED=true → TrendSignal 신규 5 컬럼 영속 ───────────────
  it('(4) ENRICHMENT 활성 → TrendSignal.create 호출 + 5 신규 컬럼 (monthly/momentum/seasonalityScore/nextPeakMonth/peakMonths) 영속', async () => {
    process.env.ENRICHMENT_ENABLED = 'true';

    // 강아지 패딩 → mock TrendAdapter 가 WINTER_PEAK 프로필 매칭 → seasonality ≥ 0.5
    //   → nextPeakMonth 채워짐 + peakMonths 도 채워짐.
    const { status, trendSignalCreateCalls } = await runAndCaptureEnrichment('강아지 패딩', ['DOMEGGOOK']);
    expect(status).toBe(201);
    expect(trendSignalCreateCalls.length).toBeGreaterThanOrEqual(1);

    for (const call of trendSignalCreateCalls) {
      const data = call.data;
      // 기존 컬럼 — keyword/score/source
      expect(typeof data.keyword).toBe('string');
      expect(typeof data.score).toBe('number');
      expect(data.score).toBeGreaterThanOrEqual(0);
      expect(data.score).toBeLessThanOrEqual(1);
      expect(typeof data.source).toBe('string');

      // R18-3 신규 컬럼 5종 — 모두 영속 검증.
      // 1) monthly 배열 12개월 (Mock 어댑터 산출).
      expect(Array.isArray(data.monthly)).toBe(true);
      expect((data.monthly as unknown[]).length).toBe(12);
      for (const m of data.monthly as Array<{ month: string; volume: number }>) {
        expect(typeof m.month).toBe('string');
        expect(/^\d{4}-\d{2}$/.test(m.month)).toBe(true);
        expect(typeof m.volume).toBe('number');
        expect(m.volume).toBeGreaterThanOrEqual(0);
      }

      // 2) momentum ∈ [0.3, 0.9] (mock 어댑터 결정적 범위).
      expect(typeof data.momentum).toBe('number');
      expect(data.momentum as number).toBeGreaterThanOrEqual(0.3);
      expect(data.momentum as number).toBeLessThanOrEqual(0.9);

      // 3) seasonalityScore ∈ [0, 1].
      expect(typeof data.seasonalityScore).toBe('number');
      expect(data.seasonalityScore as number).toBeGreaterThanOrEqual(0);
      expect(data.seasonalityScore as number).toBeLessThanOrEqual(1);

      // 4) nextPeakMonth — WINTER_PEAK 키워드라 seasonality >= 0.5 → 채워짐.
      //    또는 null (seasonality 약한 경우) — 둘 다 정합.
      if (data.nextPeakMonth !== null) {
        expect(typeof data.nextPeakMonth).toBe('string');
        expect(/^\d{4}-\d{2}-\d{2}$/.test(data.nextPeakMonth as string)).toBe(true);
      }

      // 5) peakMonths — 시즌성 강하면 배열 길이 ≥ 1, 약하면 빈 배열. 둘 다 array.
      expect(Array.isArray(data.peakMonths)).toBe(true);
    }
  });
});
