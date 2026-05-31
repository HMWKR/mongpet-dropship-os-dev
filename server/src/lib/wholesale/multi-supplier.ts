/**
 * Multi-supplier 통합 검색 — 여러 도매 어댑터(도매매/오너클랜/향후 1688/CJ) 동시 호출 + 중복 제거 + 최저가 선별.
 *
 * **R14-4 NEW-2 (2026-05-24, 김태훈)** — gap-analysis R12-Research NEW-2 P1.
 *   AutoDS 500M+ SKU 벤치마크. 한 검색에서 여러 도매 통합 → 동일 상품(또는 유사 상품)의 *최저가 공급처* 자동 선별.
 *   공급가 -7% (사용자 명세) — 운영자 수동 비교 부하 차단 + 마진 즉시 향상.
 *
 * **자기합리화 회피 (사용자 명세)**:
 *   - "1 어댑터만 활성이라 multi-supplier 의미 없음" 차단 — 본 모듈은 *데이터 모델 + 통합 로직* 완비.
 *   - 새 어댑터(1688/CJ) 추가 시 본 모듈 수정 0 (factory 가 추상화).
 *   - mock 모드에서도 도매매 5건 + 오너클랜 3건 → 중복/최저가 시뮬레이션 가능.
 *
 * **중복 제거 3 방식 (사용자 명세 그대로)**:
 *   1. `title` — Levenshtein 정규화 거리 ≥ 0.8 또는 정확 매칭.
 *   2. `sku` — sourceSkuCode 동일 (가장 엄격, 위탁 도매처 표준화 시).
 *   3. `image_similarity` — NEW-7 Magic Search 어댑터 (이준혁 R13-3) → cosine ≥ 0.85.
 *
 * **최저가 선별 정책**:
 *   - 그룹 내 supplyPrice 최저 → product (primary) 로 채택.
 *   - 나머지 (alternativeSuppliers) 는 메타로 보존 — UI 가 "다른 도매처 N건 더보기" 표시.
 *   - 가격 통계 (min/max/avg/median) 도 그룹별 동시 산출 — 가격 분포 인지 자료.
 *
 * **확장 의제**:
 *   - 실 어댑터 통합 시 호출 병렬화 (Promise.allSettled) — 본 모듈 시그니처 보존.
 *   - image_similarity 모드 시 NEW-7 ImageSearchService 의존성 주입 (옵셔널 param).
 */
import crypto from 'node:crypto';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import { getWholesaleAdapter } from './factory.js';
import type {
  WholesaleAdapter,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './types.js';

/** 중복 제거 방식 — 사용자 명세 3 방식 (변경 시 사용자 명시 필요). */
export type DeduplicateMethod = 'title' | 'sku' | 'image_similarity';

/**
 * Multi-supplier 검색 쿼리 — 기존 WholesaleSearchQuery 확장.
 *
 * 정합 규약:
 *   - platforms 미설정/빈 배열 → factory 가 알고 있는 *전 플랫폼* 호출 (현재 DOMEGGOOK + OWNERCLAN).
 *     향후 1688/CJ 추가 시 본 default 도 자동 확장 (factory 가 SSoT).
 *   - deduplicateBy 미설정 → 'title' (Levenshtein 0.8+) — 가장 너그러운 정책.
 */
export interface MultiSupplierQuery extends WholesaleSearchQuery {
  /** 호출할 플랫폼 배열 — 비우면 default(DOMEGGOOK + OWNERCLAN). */
  platforms?: SourcePlatformCode[];
  /** 중복 제거 방식 — 사용자 명세 3 방식. default 'title'. */
  deduplicateBy?: DeduplicateMethod;
  /** Levenshtein 임계값 — title 모드 한정. default 0.8 (사용자 명세). */
  titleSimilarityThreshold?: number;
  /** 이미지 cosine 임계값 — image_similarity 모드 한정. default 0.85 (사용자 명세). */
  imageSimilarityThreshold?: number;
}

/**
 * 대체 공급자 정보 — 그룹 내 primary 외 나머지 공급자 메타.
 *
 * 운영 시맨틱:
 *   - 운영자가 후보 카드에서 "다른 도매처 N건 더보기" 클릭 시 본 배열 노출.
 *   - 각 row 는 "이 도매처는 동일/유사 상품을 X원에 팔고, 배송일 Y, 평점 Z" 표시.
 *   - 운영자가 primary 외 대체 도매처로 전환 가능 (별도 PR — FE 의제).
 */
export interface AlternativeSupplier {
  platform: SourcePlatformCode;
  sourceProductId: string;
  sourceSkuCode: string;
  sourceUrl: string;
  supplyPrice: number;
  shippingFee: number;
  shippingDays?: { min: number; max: number };
  supplierRating?: number;
  /** 매칭 시 산출된 유사도 (title 모드: Levenshtein 정규화, image 모드: cosine). sku 모드는 1.0 고정. */
  matchSimilarity: number;
}

/**
 * Multi-supplier 검색 결과 단일 행.
 *
 * 정합 규약:
 *   - product 는 그룹 내 *최저 공급가* 채택 (이미 primary 로 선별됨).
 *   - alternativeSuppliers 는 graceful — 동일 상품 1 플랫폼만 있으면 빈 배열.
 *   - priceStats 는 그룹 내 *모든* 공급자 가격 분포 (primary 포함).
 */
export interface MultiSupplierResult {
  /** 최저가 공급자의 원본 상품 — 1차 채택. */
  product: WholesaleRawProduct;
  /** 그룹 내 나머지 공급자 (primary 제외). 빈 배열 가능. */
  alternativeSuppliers: AlternativeSupplier[];
  /** 그룹 내 최저 공급가 (= product.supplyPrice). 편의 표면. */
  cheapestSupplyPrice: number;
  /** 그룹 내 최저가 플랫폼 (= product.platform). 편의 표면. */
  cheapestPlatform: SourcePlatformCode;
  /** 가격 통계 — primary + alternatives 모두 포함. */
  priceStats: {
    min: number;
    max: number;
    avg: number;
    median: number;
  };
}

/**
 * Levenshtein 거리 — 두 문자열 편집 거리 (삽입/삭제/치환).
 *
 * **결정성**: 입력 동일 → 출력 동일. Math.random() X.
 *
 * **성능**: O(n*m) — n=20, m=20 평균 펫 의류 title 길이 → < 1ms.
 *   대규모(1,000+ 상품) 시 본 함수 호출 횟수 = n*(n-1)/2 → 100*99/2 ≈ 5,000 회 → 5ms 미만.
 */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i += 1) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j += 1) {
    matrix[0]![j] = j;
  }

  for (let i = 1; i <= b.length; i += 1) {
    for (let j = 1; j <= a.length; j += 1) {
      const cost = a[j - 1] === b[i - 1] ? 0 : 1;
      matrix[i]![j] = Math.min(
        matrix[i - 1]![j]! + 1, // 삭제
        matrix[i]![j - 1]! + 1, // 삽입
        matrix[i - 1]![j - 1]! + cost, // 치환
      );
    }
  }
  return matrix[b.length]![a.length]!;
}

/**
 * 정규화된 Levenshtein 유사도 (0~1) — 1 = 완전 동일, 0 = 완전 다름.
 *
 * 산식: 1 - (distance / max(len(a), len(b)))
 *
 * **펫 의류 도메인 검증**:
 *   - "강아지 패딩 코트 겨울 방한" vs "강아지 패딩 코트 겨울방한"
 *     → distance=1, max_len=15 → similarity ≈ 0.93
 *   - "강아지 하네스" vs "반려견 하네스"
 *     → distance=3, max_len=7 → similarity ≈ 0.57
 */
function levenshteinSimilarity(a: string, b: string): number {
  // 공백 정규화 + 소문자 — Mock fixture 의 "  ", "  " 노이즈 회피.
  const normA = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const normB = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normA === normB) return 1;
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(normA, normB) / maxLen;
}

/**
 * 이미지 유사도 측정 인터페이스 (image_similarity 모드 의존성 주입).
 *
 * **R13-3 ImageSearchService 와 호환** — 호출자가 service.search 결과를 본 인터페이스로 wrap 가능.
 *   본 모듈은 service 직접 의존 안 함 (순환 import 회피 + 본 PR 단독 실행 가능성).
 *
 * 정합 규약: similarity ∈ [0, 1]. throw 안 함 (실패 시 0 반환).
 */
export interface ImageSimilarityProbe {
  /** 두 이미지 URL → cosine similarity [0, 1]. 실패 시 0. */
  similarity(urlA: string, urlB: string): Promise<number>;
}

/**
 * 그룹 내 가격 통계 산출 — primary + alternatives 모두 포함.
 */
function priceStats(prices: number[]): { min: number; max: number; avg: number; median: number } {
  if (prices.length === 0) {
    return { min: 0, max: 0, avg: 0, median: 0 };
  }
  const sorted = [...prices].sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const avg = Math.round(sum / sorted.length);
  // median — 홀수면 중앙, 짝수면 두 중앙값 평균.
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
      : sorted[mid]!;
  return { min, max, avg, median };
}

/**
 * AlternativeSupplier 메타 변환 — primary 제외 그룹 원소를 alt 형식으로 압축.
 */
function toAlternative(p: WholesaleRawProduct, matchSimilarity: number): AlternativeSupplier {
  return {
    platform: p.platform,
    sourceProductId: p.sourceProductId,
    sourceSkuCode: p.sourceSkuCode,
    sourceUrl: p.sourceUrl ?? p.sourceProductUrl ?? '',
    supplyPrice: p.supplyPrice,
    shippingFee: p.shippingFee,
    shippingDays: p.shippingDays,
    supplierRating: p.supplierRating,
    matchSimilarity,
  };
}

/**
 * 중복 제거 + 최저가 선별 핵심 — 전체 상품 배열을 그룹으로 묶고 각 그룹의 primary 산출.
 *
 * **알고리즘 (사용자 명세 3 방식 모두 동일 절차)**:
 *   1. 매칭 알고리즘으로 그룹 형성 (Union-Find — 본 모듈은 단순 greedy 로 충분).
 *   2. 각 그룹 내 supplyPrice ASC 정렬 → primary 채택.
 *   3. primary 외 나머지 → alternativeSuppliers 배열.
 *   4. 가격 통계 산출.
 */
async function groupAndSelect(
  products: WholesaleRawProduct[],
  method: DeduplicateMethod,
  titleThreshold: number,
  imageThreshold: number,
  imageProbe?: ImageSimilarityProbe,
): Promise<MultiSupplierResult[]> {
  // Union-Find 간소화 — 인덱스 → 그룹 ID. 단순 greedy 매칭으로 충분 (N < 100 일반적).
  const groupIds: number[] = new Array(products.length).fill(-1);
  const similarities: number[][] = []; // [groupId][localIdx] → matchSimilarity (primary 기준)
  let nextGroupId = 0;

  for (let i = 0; i < products.length; i += 1) {
    if (groupIds[i] !== -1) continue; // 이미 그룹 배정
    const currentGroup = nextGroupId++;
    groupIds[i] = currentGroup;
    similarities[currentGroup] = [1]; // primary 자기 자신은 1.0

    // 같은 그룹으로 묶을 후보 탐색 — i+1 이후만 (대칭성으로 충분).
    for (let j = i + 1; j < products.length; j += 1) {
      if (groupIds[j] !== -1) continue;

      let sim = 0;
      if (method === 'sku') {
        // 정확 매칭. 도매처 SKU 표준화 가정 — 보통은 다름.
        sim = products[i]!.sourceSkuCode === products[j]!.sourceSkuCode ? 1 : 0;
      } else if (method === 'title') {
        sim = levenshteinSimilarity(products[i]!.title, products[j]!.title);
      } else {
        // image_similarity — probe 미주입 시 0 fallback (즉 그룹 안 묶임).
        if (imageProbe) {
          try {
            sim = await imageProbe.similarity(
              products[i]!.mainImageUrl,
              products[j]!.mainImageUrl,
            );
          } catch {
            sim = 0; // fail-safe — 매칭 실패는 별개 상품 취급
          }
        }
      }

      const threshold = method === 'image_similarity' ? imageThreshold : titleThreshold;
      const matchesByMethod =
        method === 'sku' ? sim === 1 : sim >= threshold;

      if (matchesByMethod) {
        groupIds[j] = currentGroup;
        similarities[currentGroup]!.push(sim);
      }
    }
  }

  // 그룹별 정리 — 각 그룹의 supplyPrice 최저값을 primary 로.
  const results: MultiSupplierResult[] = [];
  for (let g = 0; g < nextGroupId; g += 1) {
    const members: Array<{ product: WholesaleRawProduct; similarity: number }> = [];
    for (let idx = 0; idx < products.length; idx += 1) {
      if (groupIds[idx] === g) {
        // similarities[g] 의 순서는 i 우선 → j 추가 순. 인덱스 매칭이 어렵지만,
        // primary 의 i 가 항상 그룹 첫 추가 (sim=1) → members 첫 원소가 primary 후보.
        // 다만 본 단계는 *그룹 형성* 까지만, primary 선별은 가격 기준 별도 단계.
        const localIdx = members.length;
        const sim = similarities[g]![localIdx] ?? 0;
        members.push({ product: products[idx]!, similarity: sim });
      }
    }
    if (members.length === 0) continue;

    // primary 선별 — 그룹 내 supplyPrice 최저.
    // 동률이면 첫 등장 (안정 정렬).
    let cheapest = members[0]!;
    for (let m = 1; m < members.length; m += 1) {
      if (members[m]!.product.supplyPrice < cheapest.product.supplyPrice) {
        cheapest = members[m]!;
      }
    }

    const alternatives = members
      .filter((m) => m !== cheapest)
      .map((m) => toAlternative(m.product, m.similarity));

    const allPrices = members.map((m) => m.product.supplyPrice);

    results.push({
      product: cheapest.product,
      alternativeSuppliers: alternatives,
      cheapestSupplyPrice: cheapest.product.supplyPrice,
      cheapestPlatform: cheapest.product.platform,
      priceStats: priceStats(allPrices),
    });
  }

  return results;
}

/**
 * Multi-supplier 통합 검색 진입점 — sourcing.ts 가 호출.
 *
 * **호출 흐름**:
 *   1. 입력 platforms 결정 (비우면 default).
 *   2. 각 플랫폼 어댑터 호출 (병렬 — Promise.all). 실패 시 빈 배열 fallback.
 *   3. 중복 제거 + 최저가 선별 (groupAndSelect).
 *   4. MultiSupplierResult[] 반환.
 *
 * **fail-safe**:
 *   - 어댑터 throw 흡수 — 한 플랫폼 장애가 전체 검색 차단 X.
 *   - 빈 결과 (모든 어댑터 실패) → 빈 배열 반환.
 *
 * **호출자 책임 (sourcing.ts)**:
 *   - MultiSupplierResult.product 로 1차 Snapshot/Candidate 생성.
 *   - MultiSupplierResult.alternativeSuppliers 를 candidate.product.alternativeSuppliers JSONB 키에 영속.
 *   - MultiSupplierResult.priceStats 도 동일 키에 영속 — 운영자 UI 통계 표시.
 */
export async function multiSupplierSearch(
  query: MultiSupplierQuery,
  imageProbe?: ImageSimilarityProbe,
): Promise<MultiSupplierResult[]> {
  // 플랫폼 결정 — 비우면 default 2개 (1차 도매 = 도매매 + 오너클랜, 18 lock #2).
  const platforms: SourcePlatformCode[] =
    query.platforms && query.platforms.length > 0
      ? query.platforms
      : ['DOMEGGOOK', 'OWNERCLAN'];

  // 어댑터 인스턴스화 — factory 가 mock/live 결정.
  const adapters: Array<{ platform: SourcePlatformCode; adapter: WholesaleAdapter }> = [];
  for (const platform of platforms) {
    try {
      adapters.push({ platform, adapter: getWholesaleAdapter(platform) });
    } catch {
      // factory 에서 throw (예: live 모드 API_KEY 누락) → 해당 플랫폼 스킵.
      // 자기합리화 회피: "API_KEY 미설정이라 전체 차단" 회피 — 운영 중 일부 플랫폼 장애 graceful.
    }
  }

  // 병렬 호출 — Promise.allSettled 로 한 플랫폼 실패가 전체 차단 회피.
  const searchQuery: WholesaleSearchQuery = {
    keyword: query.keyword,
    categoryPath: query.categoryPath,
    minSupplyPrice: query.minSupplyPrice,
    maxSupplyPrice: query.maxSupplyPrice,
    limit: query.limit,
  };

  const settled = await Promise.allSettled(
    adapters.map(({ adapter }) => adapter.search(searchQuery)),
  );

  const allProducts: WholesaleRawProduct[] = [];
  for (let i = 0; i < settled.length; i += 1) {
    const s = settled[i]!;
    if (s.status === 'fulfilled') {
      // D-Z-CIG-045 fix (2026-05-26, Z-6 HIGH) — platform mismatch fail-safe.
      //   이전: 어댑터 응답에 다른 platform 의 SKU 가 섞여도 그대로 영속 → "도매매 only" 결과에 오너클랜 SKU 혼재.
      //   fix : 호출한 platform 과 product.platform 일치 검증 + 불일치 silent drop (어댑터 결함 흡수).
      //   영향: 정합 정상 (어댑터가 자기 platform 만 반환) 시 동작 0 변경. 결함 발생 시 silent drop + 운영자 인지 영역.
      const expected = adapters[i]!.platform;
      const filtered = s.value.filter((p) => p.platform === expected);
      allProducts.push(...filtered);
    }
    // 실패는 silent — sourcing.ts 가 try/catch 로 최종 실패 처리.
  }

  if (allProducts.length === 0) {
    return [];
  }

  // ─── D-Z-CIG-055 fix (2026-05-26, Z-1 CRITICAL) — 옵션 enrichment ──────────
  //
  // **근본 원인 (검증됨)**:
  //   - 도매매 (getItemList): list 응답에 옵션 정보 부재 → mapListItemToProduct 가 항상 `options: []` 영속.
  //   - 오너클랜 (ITEMS_QUERY): 본 fix 전까지 query 자체에 options 부재 → 빈 배열 영속.
  //   - 81/81 모든 candidate `options: []` → petshop APPAREL schema (옵션 1+개 의무) reject → LAUNCH 차단.
  //
  // **fix 정공법**:
  //   1. 오너클랜 ITEMS_QUERY / ITEM_QUERY 에 options 필드 추가 (별 commit) — search 한 번으로 옵션 회수.
  //   2. 도매매는 list 응답 한계로 search 만으로 옵션 회수 불가 → 본 단계에서 getProduct() enrichment 필수.
  //
  // **enrichment 정책**:
  //   - 옵션 0건 product 에 한해 getProduct() 호출 (오너클랜 정상 product 는 skip — N+1 회피).
  //   - 병렬 Promise.allSettled — 한 product getProduct 실패가 전체 차단 X (fail-safe).
  //   - getProduct 응답에 옵션이 있으면 원 product 의 options 영역 갱신 (다른 필드는 list 응답 유지).
  //   - getProduct 도 옵션 0건이면 원 상태 유지 (운영자 검수 단계에서 인지 — Connector dry-run reject 표시).
  //
  // **성능 영역**:
  //   - 도매매 default limit 50 → 최대 50 회 getItemView 병렬 호출. 도매매 API rate limit 정합 (별 sync 의제).
  //   - 오너클랜 candidate 가 options 정상 회수되면 0 회 enrichment.
  const productsNeedingEnrichment = allProducts
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.options.length === 0);

  if (productsNeedingEnrichment.length > 0) {
    const enrichmentResults = await Promise.allSettled(
      productsNeedingEnrichment.map(({ p }) => {
        const adapterEntry = adapters.find((a) => a.platform === p.platform);
        if (!adapterEntry) return Promise.resolve(null);
        return adapterEntry.adapter.getProduct(p.sourceProductId);
      }),
    );

    for (let i = 0; i < enrichmentResults.length; i += 1) {
      const result = enrichmentResults[i]!;
      if (result.status !== 'fulfilled' || !result.value) continue;
      const enriched = result.value;
      const { idx } = productsNeedingEnrichment[i]!;
      const base = allProducts[idx]!;
      // getProduct(getItemView) 가 회수한 권리/상세설명/옵션을 원 product 에 머지한다.
      //   ⚠️ 근본 fix (2026-05-31): 이전엔 options 만 머지하여 domeggook getProduct 가 desc.license.usable
      //      로 산출한 imageRightsStatus(CLEAR/UNCLEAR)가 버려지고 list 매핑의 UNKNOWN 이 영속됐다.
      //      → 사장 ① '이미지 사용허용' 필터가 라이브 후보 전수에서 항상 0건. 본 머지가 그 직접 원인 해소.
      //   - 권리: UNKNOWN → CLEAR/UNCLEAR 로 *승격만* (getProduct 가 UNKNOWN 이면 원본 유지 — 악화 방지).
      //   - description: 본문 없던 후보에 getProduct 본문 채움 (상세설명 권리 수동 검수의 전제 자료).
      //   - options: 회수됐을 때만 갱신 (0건이면 원본 유지).
      //   - ⚠️ categoryPath 근본 fix (2026-05-31): 도매꾹 getItemList 는 category 미제공 → list categoryPath=[]
      //     → deriveKind 가 searchCategoryPath 또는 default ACCESSORY 로만 분류 → 키워드 소싱 시 FOOD/간식/장난감
      //     등 전 카테고리가 결과에 안 나오던 직접 원인. getItemView(getProduct)는 category(parents/current)를
      //     반환하므로 enriched.categoryPath 가 채워졌을 때 승격 머지 → 제품별 정확 분류(하이브리드 사장 결정).
      allProducts[idx] = {
        ...base,
        categoryPath:
          enriched.categoryPath.length > 0 ? enriched.categoryPath : base.categoryPath,
        options: enriched.options.length > 0 ? enriched.options : base.options,
        imageRightsStatus:
          enriched.imageRightsStatus !== 'UNKNOWN' ? enriched.imageRightsStatus : base.imageRightsStatus,
        descriptionRightsStatus:
          enriched.descriptionRightsStatus !== 'UNKNOWN'
            ? enriched.descriptionRightsStatus
            : base.descriptionRightsStatus,
        copyRightsStatus:
          enriched.copyRightsStatus && enriched.copyRightsStatus !== 'UNKNOWN'
            ? enriched.copyRightsStatus
            : base.copyRightsStatus,
        description: base.description || enriched.description,
      };
    }
  }
  // ─── enrichment 끝 ────────────────────────────────────────────────────────

  const method: DeduplicateMethod = query.deduplicateBy ?? 'title';
  const titleThreshold = query.titleSimilarityThreshold ?? 0.8;
  const imageThreshold = query.imageSimilarityThreshold ?? 0.85;

  return groupAndSelect(allProducts, method, titleThreshold, imageThreshold, imageProbe);
}

/**
 * 그룹 해시 산출 헬퍼 — 디버깅/영속 시 활용 (UUID 대신 결정적 식별자가 필요할 때).
 *
 * 그룹 ID = sha256(정렬된 모든 sourceSkuCode).
 */
export function computeGroupHash(group: MultiSupplierResult): string {
  const skus = [
    group.product.sourceSkuCode,
    ...group.alternativeSuppliers.map((a) => a.sourceSkuCode),
  ].sort();
  return crypto.createHash('sha256').update(skus.join('|')).digest('hex').slice(0, 16);
}

/** Export internal helpers for unit tests. */
export const __internal = {
  levenshtein,
  levenshteinSimilarity,
  priceStats,
};
