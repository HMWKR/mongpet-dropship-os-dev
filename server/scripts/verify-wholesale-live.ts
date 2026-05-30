/**
 * 도매 어댑터 라이브 sandbox 호출 검증 — R29 Phase 2.7.9 (송민호, 2026-05-25).
 *
 * **사용법** (사용자 .env 영속 후):
 *   tsx --env-file=.env server/scripts/verify-wholesale-live.ts DOMEGGOOK [keyword]
 *   tsx --env-file=.env server/scripts/verify-wholesale-live.ts OWNERCLAN [keyword]
 *
 * Node 20+ `--env-file` flag 사용 (dotenv 의존성 0).
 *
 * **사전 조건**:
 *   - `.env` 에 자격증명 영속:
 *       DOMEGGOOK_API_KEY=... (+ DOMEGGOOK_USER_ID, DOMEGGOOK_SOURCE_IP)
 *       OWNERCLAN_USERNAME=... + OWNERCLAN_PASSWORD=... + OWNERCLAN_AUTH_MODE=sandbox
 *   - `WHOLESALE_ADAPTER_MODE=live` 영속 (또는 본 스크립트가 자동 강제)
 *
 * **검증 영역**:
 *   1. 어댑터 인스턴스화 (factory 검증)
 *   2. healthCheck() — endpoint 가동 확인
 *   3. search() 1회 — 응답 수 + 권리 status 분포 + 가격 분포
 *   4. getProduct(첫 결과 ID) 1회 — 메타 풍부도 확인
 *   5. Circuit Breaker 상태 (CLOSED 영속 확인)
 *
 * **출력**: stdout = 검증 결과 JSON. exit code 0 (PASS) / 1 (FAIL).
 *
 * **보안 주의**: API key / password 절대 출력 X. 응답 본문도 출력 0건 (메타 통계만).
 */
import { pino } from 'pino';
import { getWholesaleAdapter } from '../src/lib/wholesale/factory.js';
import type { ImageRightsStatus } from '../src/lib/wholesale/types.js';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const VALID_PLATFORMS = ['DOMEGGOOK', 'OWNERCLAN'] as const;
type Platform = (typeof VALID_PLATFORMS)[number];

async function main() {
  const [, , rawPlatform, keyword = '강아지', categoryKind, rawSpecies] = process.argv;
  if (!rawPlatform || !VALID_PLATFORMS.includes(rawPlatform as Platform)) {
    console.error('사용법: tsx server/scripts/verify-wholesale-live.ts <DOMEGGOOK|OWNERCLAN> [keyword] [categoryKind] [species=DOG|CAT|BOTH]');
    process.exit(2);
  }
  const platform = rawPlatform as Platform;
  // R41-J Phase 6 — categoryPath 필터 추가 (옵션) — ProductKindCode 단일 값을 배열로 전달.
  const categoryPath = categoryKind ? [categoryKind] : undefined;
  // R41-J Phase 11 — species 필터 추가 (옵션, default DOG) — DOG/CAT/BOTH.
  const species = (rawSpecies as 'DOG' | 'CAT' | 'BOTH' | undefined) ?? 'DOG';

  // mode 자동 강제 — verify 의도 명시
  if (process.env.WHOLESALE_ADAPTER_MODE !== 'live') {
    log.warn(`WHOLESALE_ADAPTER_MODE=${process.env.WHOLESALE_ADAPTER_MODE} → live 강제 적용 (verify scope)`);
    process.env.WHOLESALE_ADAPTER_MODE = 'live';
  }

  log.info(`[${platform}] 라이브 sandbox 호출 검증 시작 (keyword: "${keyword}")`);

  // 1. 어댑터 인스턴스화
  let adapter;
  try {
    adapter = getWholesaleAdapter(platform, log as never);
  } catch (err) {
    log.error({ err }, `[${platform}] 어댑터 인스턴스화 실패 — .env 자격증명 확인 필요`);
    process.exit(1);
  }

  // 2. healthCheck
  const healthOk = await adapter.healthCheck?.();
  log.info(`[${platform}] healthCheck = ${healthOk ?? 'N/A'}`);
  if (healthOk === false) {
    log.error(`[${platform}] endpoint 비가동 — 검증 중단`);
    process.exit(1);
  }

  // 3. search
  log.info(`[${platform}] search({ keyword: "${keyword}", categoryPath: ${JSON.stringify(categoryPath)}, species: "${species}", limit: 10 }) 호출...`);
  let searchResults;
  try {
    searchResults = await adapter.search({ keyword, categoryPath, species, limit: 10 });
  } catch (err) {
    log.error({ err }, `[${platform}] search 실패`);
    process.exit(1);
  }

  // 권리 status 분포
  const rightsDistribution: Record<ImageRightsStatus, number> = {
    CLEAR: 0,
    UNCLEAR: 0,
    UNKNOWN: 0,
  };
  const priceRange = { min: Infinity, max: 0 };
  for (const p of searchResults) {
    rightsDistribution[p.imageRightsStatus]++;
    if (p.supplyPrice < priceRange.min) priceRange.min = p.supplyPrice;
    if (p.supplyPrice > priceRange.max) priceRange.max = p.supplyPrice;
  }

  log.info(
    {
      count: searchResults.length,
      rights: rightsDistribution,
      price: priceRange.min === Infinity ? null : priceRange,
      firstTitle: searchResults[0]?.title?.slice(0, 50),
    },
    `[${platform}] search PASS`,
  );

  // 4. getProduct (첫 결과)
  if (searchResults.length > 0 && searchResults[0].sourceProductId) {
    const firstId = searchResults[0].sourceProductId;
    log.info(`[${platform}] getProduct("${firstId}") 호출...`);
    try {
      const detail = await adapter.getProduct(firstId);
      if (!detail) {
        log.warn(`[${platform}] getProduct(${firstId}) → null (404 또는 basis 부재)`);
      } else {
        log.info(
          {
            sourceProductId: detail.sourceProductId,
            title: detail.title.slice(0, 50),
            supplyPrice: detail.supplyPrice,
            imageRightsStatus: detail.imageRightsStatus,
            descriptionRightsStatus: detail.descriptionRightsStatus,
            categoryDepth: detail.categoryPath.length,
            imageCount: detail.imageUrls.length,
            hasDescription: !!detail.description,
            optionsCount: detail.options.length,
          },
          `[${platform}] getProduct PASS`,
        );
      }
    } catch (err) {
      log.error({ err }, `[${platform}] getProduct 실패`);
      process.exit(1);
    }
  }

  // 5. Circuit Breaker 상태
  const circuit = adapter.getCircuitState?.();
  log.info(`[${platform}] Circuit Breaker = ${circuit ?? 'N/A'}`);
  if (circuit && circuit !== 'CLOSED') {
    log.error(`[${platform}] Circuit ${circuit} — 다음 호출 차단됨. 30분 후 재시도.`);
    process.exit(1);
  }

  log.info(`[${platform}] 라이브 sandbox 검증 PASS ✓`);
  process.exit(0);
}

main().catch((err) => {
  log.error({ err }, '예외 발생 — 검증 중단');
  process.exit(1);
});
