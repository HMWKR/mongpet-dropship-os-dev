/**
 * 네이버 쇼핑 Live Saturation 어댑터 — 실 API 호출 골격 (Phase 0: 인터페이스 + 매핑 스켈레톤).
 *
 * **R14-4 NEW-6 (2026-05-24, 김태훈)** — gap-analysis R12-Research NEW-6 P1.
 *
 * ⚠️ **본 어댑터는 아직 실 호출하지 않는다.** factory 가 `SATURATION_ADAPTER_MODE=live` 로 호출하면
 *    인스턴스화는 가능하나 `calculate()` 는 명시적으로 `Error('NOT_IMPLEMENTED — ...')` 를 throw 하여
 *    "실 토큰·약관 검증 전 호출"을 fail-fast 로 차단한다(PRD 금지사항 #5).
 *
 * **현재 단계의 책임 (인터페이스 + 매핑 함수만)**:
 *   1) 생성자에서 env(`NAVER_SHOPPING_CLIENT_ID`/`NAVER_SHOPPING_CLIENT_SECRET`) 보관 (검증은 factory).
 *   2) `mapResponseToResult()` — 네이버 쇼핑 검색 API 응답(JSON) → 공용 `SaturationResult` 매핑 함수(TODO).
 *      네이버 쇼핑 검색 API spec: https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md
 *      - 상위 40개 상품 정보 (mallName / lprice / hprice / category1~4) 파싱 가능.
 *      - HHI 산출: 동일 mallName 그룹화 → 점유율 제곱합 × 10000.
 *      - newEntrantsLast6m: 별도 API (네이버 쇼핑 인사이트) 호출 필요 — Phase 1+ 의제.
 *   3) `calculate()` 본문은 TODO + Error throw.
 *
 * **호출 제한 (네이버 검색 API 공식)**:
 *   - default 25,000 회/일 (개인용 application).
 *   - 분당 100 회 제한 — 광량 캠페인 시 Redis 토큰 버킷 필요.
 *
 * **비용**:
 *   - 무료 (기본 quota 내).
 *   - 추가 quota 신청 시 application 검토 — 운영 단계 별도 PR.
 *
 * **장기적 결정 근거**:
 *   - "Mock 만 있고 live 골격 0" 상태에서 토큰 발급 후 별도 PR 작성 시, 인터페이스·매핑·env 키 이름·factory
 *     라우팅 같은 *기반 결정* 을 동시에 해야 해서 PR 크기가 폭주한다. 본 PR 에서 골격을 미리 마련해두면
 *     실 호출 PR 은 "TODO 영역 채우기 + 실 API 응답 매핑 단위 테스트" 만으로 축소된다.
 *   - mock 모드는 영향 0 — factory 가 MockSaturationAdapter 반환. 회귀 위험 0.
 */
import type {
  SaturationAdapter,
  SaturationInput,
  SaturationResult,
  SaturationSource,
} from './types.js';

export interface NaverShoppingConfig {
  /** 네이버 쇼핑 검색 API Client ID (env `NAVER_SHOPPING_CLIENT_ID`). */
  clientId: string;
  /** 네이버 쇼핑 검색 API Client Secret (env `NAVER_SHOPPING_CLIENT_SECRET`). */
  clientSecret: string;
  /** API base URL — env override 가능, 기본값 공식 호스트. */
  baseUrl?: string;
}

const DEFAULT_BASE_URL = 'https://openapi.naver.com/v1/search/shop.json';

export class NaverShoppingSaturationAdapter implements SaturationAdapter {
  readonly source: SaturationSource = 'naver-shopping';
  // cfg 는 향후 실 호출 PR 에서 사용 — 현 단계는 보관만 (noUnused* 통과).
  protected readonly cfg: Required<NaverShoppingConfig>;

  constructor(cfg: NaverShoppingConfig) {
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new Error(
        'NaverShoppingSaturationAdapter: clientId/clientSecret 가 비어있음 (factory 검증 누락)',
      );
    }
    this.cfg = { baseUrl: DEFAULT_BASE_URL, ...cfg };
  }

  async calculate(_input: SaturationInput): Promise<SaturationResult | null> {
    // TODO(live 호출):
    //   1. GET `${baseUrl}?query=${keyword}&display=40&sort=sim`
    //      헤더:
    //        X-Naver-Client-Id: ${clientId}
    //        X-Naver-Client-Secret: ${clientSecret}
    //   2. 응답 schema:
    //      {
    //        total: number,           // 전체 매치 수 → competitorCount 후보
    //        start: number, display: number,
    //        items: Array<{
    //          mallName: string,      // 셀러 이름 (HHI 산출 핵심)
    //          lprice: string,        // 최저가 (priceStdDev 산출)
    //          hprice: string,        // 최고가
    //          category1: string,     // 카테고리 1차
    //          ...
    //        }>
    //      }
    //   3. HHI 산출:
    //      - mallName 그룹화 → 각 셀러의 매치 수.
    //      - shareSquared = (count / total) ^ 2.
    //      - HHI = sum(shareSquared) × 10000.
    //   4. priceStdDev 산출:
    //      - lprice 배열 (parseInt). stddev = sqrt(variance).
    //   5. saturationScore 산출:
    //      - HHI 0~10000 정규화 (HHI / 100 = 0~100) + 보정.
    //      - 단순 1차 산식: saturationScore = clamp(HHI / 100, 0, 100).
    //      - Phase 1+: HHI + newEntrants + priceStdDev 가중치 모델.
    //   6. classifyStrategy(saturationScore) → 4 라벨 매핑.
    //   7. retry/backoff, 429 처리, 응답 schema Zod 검증.
    //   8. Redis 캐싱 (60분 TTL — 동일 키워드 반복 호출 회피).
    throw new Error(
      'NaverShoppingSaturationAdapter.calculate NOT_IMPLEMENTED — 실 API 호출은 토큰 발급/약관 검증 완료 후 별도 PR (PRD §18, 금지사항 #5)',
    );
  }

  /**
   * 네이버 쇼핑 검색 API 응답 → 공용 SaturationResult 매핑.
   *
   * 실 응답 스키마는 API 문서 확정 후 정의 — 현 단계는 **타입 시그니처 + source:'naver-shopping' 만** 보장.
   * 실 호출 PR 에서 이 함수를 단위 테스트(fixture JSON → 매핑 결과 단언)와 함께 채운다.
   *
   * @param raw 네이버 쇼핑 검색 API 응답 JSON (any — 스키마 미확정. 실 PR 에서 Zod 검증 추가).
   */
  static mapResponseToResult(_raw: unknown): SaturationResult {
    throw new Error(
      'NaverShoppingSaturationAdapter.mapResponseToResult NOT_IMPLEMENTED — 응답 스키마 확정 후 작성',
    );
    // 참고용 매핑 의도 (향후 PR 채울 영역):
    // const items = raw.items ?? [];
    // const total = Number(raw.total ?? 0);
    //
    // // mallName 그룹화 → HHI 산출
    // const mallCounts = new Map<string, number>();
    // for (const item of items) {
    //   const mall = String(item.mallName ?? 'UNKNOWN');
    //   mallCounts.set(mall, (mallCounts.get(mall) ?? 0) + 1);
    // }
    // const hhi = Array.from(mallCounts.values())
    //   .map((c) => Math.pow(c / items.length, 2))
    //   .reduce((a, b) => a + b, 0) * 10000;
    //
    // // priceStdDev 산출
    // const prices = items.map((i) => Number(i.lprice)).filter((p) => p > 0);
    // const meanPrice = prices.reduce((a, b) => a + b, 0) / Math.max(prices.length, 1);
    // const variance = prices.reduce((acc, p) => acc + (p - meanPrice) ** 2, 0) / Math.max(prices.length, 1);
    // const priceStdDev = Math.round(Math.sqrt(variance));
    //
    // // saturationScore — 1차 산식 (HHI / 100 기반).
    // const saturationScore = Math.max(0, Math.min(100, Math.round(hhi / 100)));
    //
    // return {
    //   saturationScore,
    //   competitorCount: total,
    //   newEntrantsLast6m: 0, // 별도 API (네이버 쇼핑 인사이트) — Phase 1+
    //   hhi: Math.round(hhi),
    //   priceStdDev,
    //   strategy: classifyStrategy(saturationScore),
    //   collectedAt: new Date(),
    // };
  }
}
