# Multi-supplier 통합 + Saturation Score 설계 SSoT

> **R14-4 (2026-05-24, 김태훈 — CTO/AI-ML 리드)** — gap-analysis R12-Research NEW-2 + NEW-6 P1.
>
> AutoDS 500M+ SKU + Sell The Trend NEXUS + Ecomhunt 벤치마크. 한 검색에서 여러 도매 통합 + 시장 포화도 측정.

---

## 1. NEW-2 Multi-supplier 통합

### 1.1 벤치마크

| 솔루션 | 규모 | 핵심 가치 | 적용 의의 |
|---|---|---|---|
| **AutoDS** (드롭십) | 500M+ SKU, AliExpress/Amazon/CJ 통합 | "한 검색에서 최저가 자동 선별" | MongPet 도 도매매+오너클랜+(향후 1688/CJ) 통합 → 운영자 수동 비교 부하 0 |
| **Spocket** | 100M+ SKU, 유럽/미국 중심 | "검증된 supplier 만 노출" | supplierVerified 필드 활용도 향상 — alternativeSuppliers 우선순위 정렬 시 |
| **Inventory Source** | 4M+ SKU, 230+ supplier | "supplier 간 가격 sync + 재고 동기화" | priceHistoryHash + 가격 통계 (priceStats) 영속이 sync 의제 시드 |

**핵심 가치 (사용자 명세)**:
- **공급가 -7%** (AutoDS 평균 절감률). 한 도매에서 5,000원에 사는 상품이 다른 도매에서 4,650원에 팔리는 경우 자동 발견.
- **마진 즉시 향상**. 권장 판매가 동일 가정 시 절감분이 그대로 마진 증가.

### 1.2 데이터 모델

```typescript
interface MultiSupplierResult {
  // 그룹 내 최저가 공급자 (primary 채택)
  product: WholesaleRawProduct;

  // 그룹 내 나머지 공급자 (primary 제외) — UI 의 "다른 도매처 N건 더보기"
  alternativeSuppliers: Array<{
    platform: SourcePlatformCode;
    sourceProductId: string;
    sourceSkuCode: string;
    sourceUrl: string;
    supplyPrice: number;
    shippingFee: number;
    shippingDays?: { min: number; max: number };
    supplierRating?: number;
    matchSimilarity: number; // 매칭 시 산출된 유사도 (sku 모드는 1.0)
  }>;

  // 편의 표면 (= product 의 동일 필드)
  cheapestSupplyPrice: number;
  cheapestPlatform: SourcePlatformCode;

  // 그룹 내 모든 공급자 가격 분포
  priceStats: {
    min: number;
    max: number;
    avg: number;
    median: number;
  };
}
```

### 1.3 중복 제거 3 방식 비교

사용자 명세 그대로 — 변경 시 사용자 명시 필요.

| 방식 | 임계값 | 정확도 | 호출 비용 | 권장 사용처 |
|---|:---:|:---:|:---:|---|
| **title** (default) | Levenshtein 정규화 0.8+ | 중 (펫 의류 한국어 변동 큼) | 0 (인메모리) | MVP / 기본 정책. 공급자 SKU 표준화 안 됐을 때. |
| **sku** | 정확 매칭 | 매우 높음 (도매처 SKU 표준화 시) | 0 (인메모리) | 도매처들이 동일 SKU 사용 협의된 카테고리 (희소). |
| **image_similarity** | cosine 0.85+ (CLIP) | 매우 높음 (시각 기반) | 외부 API (CLIP-vit-b32 0.0001$/image) | 최고 정확도 필요 + image embedding 사전 인덱싱된 경우. NEW-7 Magic Search 어댑터 (이준혁 R13-3) 통합. |

**Levenshtein 정규화 산식**:
```
similarity = 1 - (distance / max(len(a), len(b)))
```
- "강아지 패딩 코트 겨울 방한" vs "강아지 패딩 코트 겨울방한" → distance=1, max_len=15 → similarity ≈ 0.93 (그룹화)
- "강아지 하네스" vs "반려견 하네스" → distance=3, max_len=7 → similarity ≈ 0.57 (별개)

### 1.4 알고리즘 — 그룹화 + 최저가 선별

```
1. platforms 배열의 모든 어댑터 병렬 호출 (Promise.allSettled — 한 어댑터 실패 흡수).
2. 전체 products 배열에 대해 greedy 그룹화:
   for i in 0..N-1:
     if groupIds[i] != -1: skip
     currentGroup = new group
     groupIds[i] = currentGroup
     for j in i+1..N-1:
       sim = computeSimilarity(products[i], products[j], method)
       if sim >= threshold: groupIds[j] = currentGroup
3. 각 그룹 내 supplyPrice ASC 정렬 → 첫 원소 = primary.
4. 나머지 → alternativeSuppliers 배열.
5. 가격 통계 산출 (정렬 후 min/max/avg/median).
```

**복잡도**: O(N²) — N=100 이하 일반적 → < 10ms. N=1,000 시 SKU 모드는 hash map O(N) 으로 최적화 가능 (별도 PR).

### 1.5 영속 정책

- 1차 Snapshot 은 **primary 공급자만** 영속 (group 내 최저가). 영속 폭 통제.
- `candidate.product.alternativeSuppliers` JSONB 키로 그룹 내 나머지 공급자 메타 영속.
- `candidate.product.priceStats` + `cheapestPlatform` 도 동일 JSONB 영속.
- 그룹 1개 (alternative 0 건) 시에도 빈 배열 영속 — UI 분기 단순화.

### 1.6 운영 흐름

```
1. 운영자 POST /sourcing-runs { platforms: ['DOMEGGOOK', 'OWNERCLAN'], deduplicateBy: 'title' }
2. sourcing.ts 가 multiSupplierSearch 호출
3. 어댑터 병렬 호출 → 그룹화 → 최저가 선별
4. 그룹당 1개 candidate 생성 (primary 메타 + alternatives JSONB)
5. UI 가 candidate.product.alternativeSuppliers 노출 → 운영자 다른 도매처 선택 가능
```

---

## 2. NEW-6 Saturation Score

### 2.1 벤치마크

| 솔루션 | 핵심 가치 | 적용 의의 |
|---|---|---|
| **Sell The Trend NEXUS** | "신상 카테고리 ROAS +30%" 검증 — 100만+ 셀러 표본 | 신상 카테고리 진입 시 ROAS 가설 (사용자 명세) |
| **Ecomhunt** | "winning products" 큐레이션 + saturation 라벨 (NEW/AVOID) | 4 라벨 분류 (NEW/NICHE/COMPETITIVE/AVOID) 정합 |
| **Niche Scraper** | "Sell The Trend lite" — 가격 분포 + HHI 표시 | HHI / priceStdDev 보조 메트릭 |

### 2.2 데이터 모델

```typescript
interface SaturationResult {
  saturationScore: number;          // 0~100, 0=신상, 100=완전 포화
  competitorCount: number;          // 동일 키워드 상위 N개 셀러 수
  newEntrantsLast6m: number;        // 최근 6개월 신규 진입 셀러 수
  hhi?: number;                     // Herfindahl-Hirschman Index (0~10000)
  priceStdDev?: number;             // 가격대 표준편차 (KRW)
  strategy: 'NEW' | 'NICHE' | 'COMPETITIVE' | 'AVOID';
  collectedAt: Date;
}
```

### 2.3 4 라벨 매핑 — 사용자 명세 임계 그대로

| 라벨 | saturationScore | 운영 시맨틱 |
|---|:---:|---|
| **NEW** | 0~30 | 신상 카테고리. ROAS +30% 가설 적용 대상. 우선 진입 권장. |
| **NICHE** | 30~50 | 틈새 시장. 추천 진입 — 차별화 콘텐츠로 진입 가능. |
| **COMPETITIVE** | 50~75 | 경쟁 시장. 차별화 콘텐츠 + 광고 비용 증가 예상. |
| **AVOID** | 75~100 | 완전 포화. 진입 회피. **confidence 강제 LOW**. |

### 2.4 HHI (Herfindahl-Hirschman Index)

산출:
```
HHI = sum((mall_share)²) × 10000
```

해석:
- HHI < 1,500: 비집중 (영세 셀러 분산)
- HHI 1,500~2,500: 보통 집중
- HHI 2,500+: 고집중 (대기업 독과점)

**자기합리화 회피 (competitionCount 와의 차이)**:
- competitionCount = 단순 매치 *밀도* (수). 20개 이상이면 0점, 적으면 가점.
- saturationScore = 시장 *구조* (HHI + 신규 진입 + 가격 분포).
- 동일 매치 수 (예: 50개) 라도 ① 대기업 2~3 곳 독점 (HHI 8000+) → 진입 어려움 vs ② 영세 50 셀러 분산 (HHI 200) → 진입 용이.
- 두 지표 *서로 보완* — competitionCount = 밀도, saturationScore = 구조.

### 2.5 OpportunityScore 통합

```
score = marginPts (40) + trendPts (25) + compPts (20) + sizePts (15) = 100
```

본 가중치는 **변경 없음**. saturationScore 는 점수에 직접 가산하지 않고:
- `breakdown.saturationScore` + `breakdown.strategy` 노출 (운영자 UI 게이지)
- `strategy === 'AVOID'` 시 `confidence` 강제 LOW (운영자 경고 시각화)

이유: 점수 합 100 SSoT 보존 (R11-4/R12 정합) + saturation 은 *진입 의사결정 보조* 지표.

### 2.6 네이버 쇼핑 검색 API 호출 제한 + 비용

- **공식 API**: `https://openapi.naver.com/v1/search/shop.json`
- **인증**: `X-Naver-Client-Id` / `X-Naver-Client-Secret` 헤더
- **호출 제한**: 25,000 회/일 (개인용 application default). 분당 100 회.
- **비용**: 무료 (기본 quota 내). 추가 quota 신청 시 application 검토.
- **응답 schema**: `total` + `items[]` (mallName, lprice, hprice, category1~4)

**Phase 1 활성화 체크리스트**:
- [ ] 네이버 개발자 센터 application 신청 + clientId/clientSecret 발급
- [ ] 약관 검토 — "비상업적 사용 제한" 확인 (현재 MongPet 은 운영자 내부 도구이므로 분석 가능 — 사용자 검토 필요)
- [ ] Redis 캐싱 (60분 TTL — 동일 키워드 반복 호출 회피)
- [ ] BullMQ cron `0 */6 * * *` — 6시간 마다 sourcing run 들의 saturation 재산출
- [ ] 통합 테스트 — fixture JSON → `mapResponseToResult` 매핑 검증

### 2.7 Mock 어댑터 정책

사용자 명세 그대로 (변경 시 사용자 명시):
- **후드/패딩**: 60~80 (포화)
- **한복/시즌 신상**: 10~30 (신상)
- **하네스**: 40~50 (보통)
- **AVOID 분포**: 10% (1/10 키워드은 80+ saturation 으로 AVOID 라벨)

결정성: sha256(keyword + category) 슬라이스 — 동일 입력 → 동일 출력 (테스트 재현성).

---

## 3. 통합 적용 흐름

```
운영자 POST /sourcing-runs
       ↓
sourcing.ts ─ multiSupplierSearch (NEW-2)
       ↓
       그룹화 + 최저가 선별
       ↓
       각 그룹 → createCandidateFromProduct
            ↓
            Snapshot + Candidate 영속 (alternativeSuppliers + priceStats JSONB)
            ↓
            computeOpportunityScore (현 단계 동기)
              — 별도 PR (R15+) computeOpportunityScoreWithEnrichment 통합:
                SaturationAdapter.calculate → saturationScore + strategy
                AVOID 시 confidence LOW 강제
       ↓
응답 → 운영자 FE 가 candidate 카드 표시
       — alternativeSuppliers 더보기 (NEW-2 FE — R15 김하은)
       — Saturation 게이지 (NEW-6 FE — R15 김하은)
       — AVOID 경고 배지
```

---

## 4. 후속 의제

### R15+ FE (김하은)
- candidate 카드에 alternativeSuppliers 더보기 모달 (그룹 내 N개 공급자 비교)
- Saturation 게이지 (0~100, 4 라벨 색상)
- AVOID 경고 배지 + 운영자 진입 회피 confirm

### R15+ BE
- sourcing.ts → `computeOpportunityScoreWithEnrichment` 전환 (saturation adapter 통합)
- `OpportunityScore.saturationSource` 컬럼 신규 (영속)
- BullMQ cron `0 */6 * * *` saturation 재산출

### R16+ Performance Loop (이수진)
- candidate.product.alternativeSuppliers 로 전환한 운영자 vs 미전환 운영자 — 마진 비교 (공급가 -7% 가설 검증)
- saturation NEW 라벨 후보 vs COMPETITIVE/AVOID 후보 — ROAS 비교 (+30% 가설 검증)

### R17+ 실 어댑터 활성화
- 1688 / CJ 어댑터 추가 (multi-supplier 인터페이스 무수정)
- 네이버 쇼핑 Saturation 실 API 활성화 + Redis 캐싱
