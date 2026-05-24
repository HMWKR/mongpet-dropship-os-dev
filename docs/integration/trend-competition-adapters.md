# 트렌드·경쟁·가격 sync 어댑터 설계 SSoT

> **작성자**: 김태훈 (CTO/AI-ML Lead)
> **R11-4 (2026-05-24)** — gap-analysis-2026-05-24 §4-B P1-5/P1-6/P1-7 통합 설계.
> **범위**: 어댑터 인터페이스 + Mock 구현 + 스케줄러 골격. 실 API 활성화는 별도 PR.

---

## 0. 한 줄 요약

`OpportunityScore.trendScore` / `competitionCount` 가 사실상 항상 undefined → 점수 신뢰도 저하 문제를
**TrendAdapter + CompetitionAdapter 인터페이스 + Mock 구현체 + Score enrichment 함수** 로 해소한다.
도매처 가격 변동은 **price-sync-scheduler 골격** 으로 NotificationRule 발화 경로를 마련한다.

---

## 1. 어댑터 인터페이스 SSoT

### 1-A. TrendAdapter (`server/src/lib/trends/types.ts`)

```typescript
interface TrendAdapter {
  readonly source: 'naver-datalab' | 'itemscout' | 'pandarank' | 'mock';
  fetchTrend(keyword: string, category?: string): Promise<TrendResult | null>;
}

interface TrendResult {
  keyword: string;
  trendScore: number;       // [0, 1] 정규화
  momentum: number;         // [0, 1] 급상승 정도
  monthly: Array<{ month: string; volume: number }>;
  seasonality: number;      // [0, 1] 변동계수
  nextPeakMonth?: string;   // YYYY-MM-DD (seasonality >= 0.5)
  collectedAt: Date;
}
```

**핵심 계약**:
- 절대 throw 안 함 (실패 → null 반환, fail-safe).
- 결정적 (mock) — 동일 입력 → 동일 출력 (테스트 안정성).
- `OpportunityScore.trendScore` 입력 가능 형태로 정규화.

### 1-B. CompetitionAdapter (`server/src/lib/competition/types.ts`)

```typescript
interface CompetitionAdapter {
  readonly source: 'naver-shopping' | 'coupang' | 'pandarank' | 'mock';
  findMatches(input: CompetitionSearchInput): Promise<MarketMatch[]>;
}

interface MarketMatch {
  marketName: string;
  matchUrl: string;
  price: number;       // KRW 정수
  similarity: number;  // [0, 1]
  imageUrl?: string;
}
```

**핵심 계약**:
- 절대 throw 안 함 (실패 → 빈 배열).
- similarity DESC 정렬 보장.
- `OpportunityScore.competitionCount` = matches.length.

### 1-C. 가격 sync (`server/src/lib/sync/price-sync-scheduler.ts`)

- 순수 함수 `evaluatePriceChange` — 직전 해시·가격 + 현재 가격 → 변동 + 발화 판정.
- `syncCandidatePrice` — 단일 후보, 어댑터 호출 흡수 (try/catch).
- `syncBatchPrices` — 다중 후보 배치.
- `buildNotificationPayloads` — notified=true 만 추출.

**알림 임계**: default `±5%` (변동 폭 미만은 잡음 회피). 환경변수로 조절 가능 (향후).

---

## 2. 어댑터별 매핑 의도

### 2-A. 트렌드 어댑터

| 어댑터 | 데이터 소스 | 비용·호출 제한 | 인증 |
|---|---|---|---|
| **Mock** | 펫 의류 시즌성 시뮬레이션 (가을·겨울 / 봄·여름 / 사계절 분류) | 무료, 무제한 | 없음 |
| **Naver Datalab** | 검색어 트렌드 v1 API (`/v1/datalab/search`) | **무료 1,000회/일** [추정 — 공식 재확인 필요] | Client ID/Secret 헤더 |
| **아이템스카우트** | 키워드 분석 + 카테고리 인기 + 실시간 랭킹 | **유료** (월 구독 — 공식 가격 별도 확인) | API key (계약 후 발급) |
| **판다랭크** | 키워드 검색량 + 경쟁도 + 전환 가능성 | **유료** [추정 — 공식 확인 필요] | API key |

### 2-B. 경쟁 매칭 어댑터

| 어댑터 | 데이터 소스 | 비용·호출 제한 | 인증 |
|---|---|---|---|
| **Mock** | 카테고리 기준가 ± 30% 시뮬레이션 (3~5건) | 무료 | 없음 |
| **Naver Shopping** | 검색 API (`/v1/search/shop.json`) | 무료 25,000회/일 [추정] | Client ID/Secret |
| **Coupang Partners** | 상품 검색 + 가격 비교 | **수익공유형** (제휴 계약) | Access Key + Secret HMAC |
| **판다랭크** | 동일 상품 매칭 + 가격 분포 | 유료 | API key |

---

## 3. Score Enrichment 통합 (`server/src/lib/opportunity-score.ts`)

신규 `computeOpportunityScoreWithEnrichment` 함수 — 기존 동기 `computeOpportunityScore` 는 보존 (회귀 0).

```typescript
const result = await computeOpportunityScoreWithEnrichment(
  { marginRate: 0.4, hasSizeChart: true, hasKcInfo: false },
  { keyword: '강아지 패딩', categoryPath: ['DOG', 'APPAREL', 'WINTER'] },
  { trend: getTrendAdapter(), competition: getCompetitionAdapter() },
);
// result.enrichment = { trendUsed: true, competitionUsed: true, matchCount: 4, seasonality: 0.65, nextPeakMonth: '2026-10-01' }
// result.confidence = 'HIGH' (4축 모두 데이터)
```

**fail-safe**:
- 어댑터 throw → catch → trendScore undefined 유지 → 0.5 중립 fallback (기존 정합).
- 호출자 입력의 명시값 우선 → 어댑터 호출 생략 (덮어쓰기 회피).

---

## 4. Mock → Live 전환 체크리스트

### 4-A. 네이버 데이터랩 트렌드 활성화

- [ ] 네이버 개발자 센터 어플리케이션 등록
- [ ] Client ID/Secret 발급 + `.env.production` 안전 보관
- [ ] 약관 검토 (검색어 트렌드 + 쇼핑인사이트 별도 약관)
- [ ] 호출 제한 검증 — 1,000회/일 → 일 평균 N개 후보 × 호출수 산출
- [ ] Redis 캐싱 도입 (TTL 24h 권장, 동일 키워드 반복 회피)
- [ ] `NaverDatalabTrendAdapter.fetchTrend` 의 TODO 블록 활성화 (이미 호출 골격 작성됨)
- [ ] `TREND_ADAPTER_MODE=live` env 분기 + factory 도입
- [ ] 통합 테스트 (실 API 1회 호출 — 응답 형식 회귀)
- [ ] 에러 분류 (4xx → null, 5xx → null + 알림, timeout → null)
- [ ] 모니터링 (호출수 / 캐시 히트율 / 4xx5xx 빈도)

### 4-B. 네이버 쇼핑 경쟁 매칭 활성화

- [ ] 동일 4-A 1~3 단계 (어플리케이션 + 토큰 + 약관)
- [ ] `/v1/search/shop.json` 호출 골격 작성 (현재 미작성 — 별도 PR)
- [ ] 응답 → MarketMatch 매핑 (title/link/lprice/image)
- [ ] 유사도 계산 — 텍스트 자카드 + 카테고리 매칭 (이미지 유사도는 향후)
- [ ] 25,000회/일 분할 — 가격 sync 별도 호출과 합산 모니터링
- [ ] `COMPETITION_ADAPTER_MODE=live` env 분기

### 4-C. 가격 sync BullMQ 통합

- [ ] Redis 인스턴스 추가 (또는 Supabase Realtime 대안 검토)
- [ ] BullMQ 워커 별도 프로세스 또는 server 프로세스 내 worker thread
- [ ] cron `0 * * * *` 매시간 — `syncBatchPrices` 호출
- [ ] WatchlistItem JOIN — 활성 candidate 만 sync 대상
- [ ] NotificationRule.event = 'PRICE_CHANGED' workspace별 dispatch
- [ ] Slack/Email worker 별도 PR (현재 페이로드 형태만 정의)
- [ ] 일괄 한도 100건/cycle — 도매처 rate limit 보호
- [ ] 변동 알림 dedup (24h 내 동일 candidate 중복 알림 회피)

---

## 5. 알려진 한계 (honest)

1. **Mock 어댑터는 결정적이지만 실 데이터 아님** — fixture 분포 (가을·겨울 피크 등) 는 도메인 추정.
   실 네이버 데이터랩 응답과 분포가 다를 수 있음 → 4-A 전환 시 mock 분포 보정 필요.
2. **이미지 유사도 미구현** — `MarketMatch.imageUrl` 입력은 있으나 mock 은 텍스트·카테고리만 활용.
   실 어댑터에서는 CLIP/이미지 임베딩 도입 검토 (P2 의제).
3. **NotificationRule 발화 채널 worker 미구현** — 페이로드 형태만 정의. Slack/Email worker 는
   별도 PR (R12+ 의제).
4. **가격 sync 의 priceHistoryHash 단순화** — 본 PR mock 은 `sha256(currentPrice)` 단순.
   실 구현은 직전 N일 가격 배열 누적 보관 후 sha256 (영속 모델 별도 PR).

---

## 6. 변경 파일 (9)

| 경로 | 종류 |
|---|---|
| `server/src/lib/trends/types.ts` | 신규 (인터페이스) |
| `server/src/lib/trends/mock.ts` | 신규 (Mock 구현) |
| `server/src/lib/trends/naver-datalab.ts` | 신규 (스텁 + TODO) |
| `server/src/lib/competition/types.ts` | 신규 |
| `server/src/lib/competition/mock.ts` | 신규 |
| `server/src/lib/opportunity-score.ts` | 수정 (enrichment 함수 추가, 기존 함수 보존) |
| `server/src/lib/sync/price-sync-scheduler.ts` | 신규 (골격) |
| `server/src/test/lib/trends-mock.test.ts` | 신규 (10 케이스) |
| `server/src/test/lib/competition-mock.test.ts` | 신규 (14 케이스) |

---

## 7. 출처 (gap-analysis §1 인용)

- 네이버 데이터랩 검색어 트렌드 v1: <https://developers.naver.com/docs/serviceapi/datalab/search/search.md>
- 네이버 쇼핑 검색: <https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md>
- 아이템스카우트: <https://itemscout.io/>
- 판다랭크: <https://pandarank.net/>
- Spocket Winning Products: <https://www.spocket.co/blogs/features-of-spocket-dropshipping>
- AliExpress DC product analytics: <https://www.dsers.com/blog/find-products-aliexpress-dropshipping-center/>
