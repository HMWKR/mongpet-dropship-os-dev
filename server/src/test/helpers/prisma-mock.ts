/**
 * Prisma mock 팩토리 — 라우트 통합테스트용(실 DB 비의존).
 *
 * routes 는 `import { prisma } from '../lib/prisma.js'` 로 싱글톤을 쓴다.
 * 각 테스트 파일 상단에서 `vi.mock('../../lib/prisma.js', ...)` 로 이 팩토리 산출물을 주입한다.
 * (vi.mock 은 호이스팅되며 해석된 모듈 경로로 매칭되므로, 라우트의 상대 specifier 와 무관하게 적용됨.)
 *
 * 각 모델 메서드는 vi.fn() 이라 테스트에서 mockResolvedValue / 호출 인자 단언이 가능하다.
 * $transaction 은 배열형(prisma.$transaction([...]))과 콜백형(async (tx) => ...) 둘 다 지원.
 */
import { vi } from 'vitest';

// schema.prisma 36 모델 중 라우트에서 실제 호출되는 모델 목록.
const MODEL_NAMES = [
  'user',
  'workspace',
  'role',
  'refreshToken',
  'sourcingRun',
  'sourcingCandidate',
  'opportunityScore',
  'wholesaleSkuSnapshot',
  'decision',
  'watchlistItem',
  'creativeBrief',
  'creativeBrandGuide',
  'creativeAsset',
  'creativeGenerationJob',
  'creativeComplianceCheck',
  'creativeApproval',
  'creativeMetric',
  'creativePost',
  'guardResult',
  'overrideLog',
  'auditLog',
  'exportJob',
  'channelAccount',
  'notificationRule',
  'creativeExperiment',
  'ugcUsageConsent',
  'creativeCostLog',
  // product-truth-check / sku-ad-eligibility endpoint 추가 (송민호, 2026-05-23)
  'productTruthCheck',
  'skuAdEligibility',
  // R13-3 NEW-7 이미지 Magic Search (이준혁, 2026-05-24)
  'imageEmbedding',
  // R13 NEW-3 Ads Spy (김태훈, 2026-05-24) — image-search 가 광고 메타 lookup 시 필요
  'externalAdSnapshot',
  // R13-2 NEW-3 Ads Spy — 영감 매핑 (광고 → 후보/자산/브리프 다형 참조)
  'adInspiration',
  // MarketProductMatch — image-search 가 market_match 메타 lookup 시 필요
  // R18-3 (송민호) — P2-3 sourcing.ts 영속도 추가 활용.
  'marketProductMatch',
  // R18-3 (송민호, 2026-05-24) — P2-9 TrendSignal sourcing.ts 영속.
  'trendSignal',
  // R14 NEW-1 Custom Sourcing Request (송민호, 2026-05-24)
  'sourcingRequest',
  // R16-2 P2-10 (송민호, 2026-05-24) — 후보 일간 순위 시계열
  'candidateRankingHistory',
  // R17-2 P2-15/P2-16 (송민호, 2026-05-24) — 후보 태그 + 메모/댓글
  'candidateTag',
  'candidateTagAssignment',
  'candidateComment',
  // R18-4 P2-6/P2-7 (이준혁, 2026-05-24) — 워터마크 감지 결과 + 라이선스 증빙 archive.
  'watermarkDetectionResult',
  'rightsEvidence',
  // R19-3 P2 (송민호, 2026-05-24) — 800+ 도매 디렉토리 (셀러나우 벤치마크).
  'wholesaleDirectoryEntry',
  // R23-3 NEW-11 (송민호, 2026-05-24) — engagement velocity 시계열 (Niche Scraper 벤치마크).
  'adEngagementHistory',
  // R24-2 (송민호, 2026-05-24) — SLI Snapshot (cron job 시계열).
  'sliSnapshot',
  // Stage 4-3 (R30 plan, 2026-05-25) — Supplier Size Mapping (petfit SIZE_AXIS 근본 fix).
  'supplierSizeMapping',
] as const;

// 모델당 mock 으로 둘 메서드 (Prisma delegate API 부분집합).
const METHOD_NAMES = [
  'findUnique',
  'findFirst',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
] as const;

export type PrismaMock = {
  [K in (typeof MODEL_NAMES)[number]]: {
    [M in (typeof METHOD_NAMES)[number]]: ReturnType<typeof vi.fn>;
  };
} & {
  $transaction: ReturnType<typeof vi.fn>;
  $queryRaw: ReturnType<typeof vi.fn>;
};

/**
 * 새 Prisma mock 인스턴스 생성. 기본적으로 모든 메서드는 undefined 를 resolve.
 * 테스트에서 필요한 메서드만 mockResolvedValue 로 시나리오를 채운다.
 */
export function createPrismaMock(): PrismaMock {
  const mock = {} as Record<string, unknown>;

  for (const model of MODEL_NAMES) {
    const delegate: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of METHOD_NAMES) {
      // Prisma 실제 동작 정합 기본값 (P4-② 회귀 fix): findMany→[] / count→0 / 그 외→undefined.
      //   findMany 가 undefined 면 호출부 `for (const x of rows)` 가 throw → 미mock 테스트가 0 후보로 실패.
      //   (SupplierSizeMapping prefetch sourcing.ts:418 등 — 신규 findMany 추가 시 구 테스트 회귀 차단.)
      const defaultValue = method === 'findMany' ? [] : method === 'count' ? 0 : undefined;
      delegate[method] = vi.fn().mockResolvedValue(defaultValue);
    }
    mock[model] = delegate;
  }

  // $transaction — 배열형: 각 요소(이미 호출되어 Promise/값)를 Promise.all 로 해소.
  //                콜백형: fn(tx) 를 mock 자신을 tx 로 넘겨 실행.
  mock.$transaction = vi.fn((arg: unknown) => {
    if (typeof arg === 'function') {
      return (arg as (tx: unknown) => unknown)(mock);
    }
    return Promise.all(arg as unknown[]);
  });

  // $queryRaw — 시계열(DATE_TRUNC) 등 raw SQL 라우트용. 기본 [] (미사용 테스트 무영향).
  mock.$queryRaw = vi.fn().mockResolvedValue([]);

  return mock as PrismaMock;
}
