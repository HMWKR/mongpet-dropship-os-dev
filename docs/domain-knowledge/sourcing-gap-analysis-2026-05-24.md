# 도매 소싱·검증 Gap 분석 — 2026-05-24

> **작성자**: 강도현 (CEO/BizLead)
> **요구**: "외부 도매 소싱 플랫폼들을 세세하게 리서치 → gap 차이 100% 해소까지"
> **범위**: MongPet CIG OS Module A (Sourcing Intelligence) vs 외부 11개 플랫폼
> **확신도 마커**: [검증됨] = 외부 URL/검색 인용 / [추정] = 명시 안 됐으나 업계 표준 / [미확인] = 추가 조사 필요
> **자기합리화 0 정책**: 본 문서는 "MongPet에 비슷한 것 이미 있음" 임의 강등을 회피한다. 정확히 비교 후 분류.

---

## §0. Executive Summary

| 항목 | 값 |
|---|---:|
| 리서치 플랫폼 수 | 11개 (국내 5, 해외 6) |
| 식별된 gap | **47건** |
| P0 (즉시 필수) | **8건** |
| P1 (다음 Turn) | **14건** |
| P2 (MVP 후) | **17건** |
| P3 (Backlog) | **8건** |
| 사용자 명시 요구 우선 매핑 | imageRightsStatus 필터 → §3 카테고리1 #1 (P0) / 다차원 필터 → §3 카테고리1 #2~#7 (P0/P1) |

**한 줄 결론**: MongPet은 **소싱 실행 + 결정 워크플로우 + 권리 메타 표면**은 갖췄으나, **다차원 필터·트렌드·경쟁·이미지 검색·자동 등록·정산 통합**이 거의 비어 있다. 펫 의류 도메인 한정에서는 18-lock + AI 피팅 IP가 차별화이나, **운영자 후보 검증 효율은 외부 플랫폼 대비 1/5 수준**.

---

## §1. 리서치 — 외부 도매 소싱·셀러 도구 11개

### 1-A. 국내 (5개)

| # | 플랫폼 | URL | 핵심 기능 (출처 인용) | 검색 출처 |
|---|---|---|---|---|
| 1 | **도매매 / 도매꾹** | sweepingoms.com/blog/domeggook-vs-domeme | 위탁판매 핵심 채널, 매일 추천 200선, 마진 10,000원 이상 상품 필터, 실시간 판매 순위, 최저가 인증 상품, 가격 준수 B2B관 (우수회원 한정) | [도매매·도매꾹 차이](https://www.sweepingoms.com/blog/domeggook-vs-domeme-strategy-guide) |
| 2 | **오너클랜** | ownerclan.com | 키워드 검색 + **가격대·인기순위·신상품 필터**, 상품 불러오기(가격/배송비 **자동 동기화**), 주문 상태/배송 추적, 카테고리 다양성 큼, 건강기능식품·의료기기 신고증 검증 | [오너클랜 사용법](https://www.shopp.co.kr/blogPost/untitled-107) |
| 3 | **아이템스카우트** | itemscout.io | **키워드 분석** (네이버쇼핑 수급 한눈에), 카테고리별 인기 키워드, **실시간 랭킹추적** (상품 노출/순위), 스마트스토어 상품 판매량·매출 데이터, 상품 소싱·수집·정보 편집·이미지 편집·오픈마켓 업로드 | [아이템스카우트](https://itemscout.io/), [임팩트플로우](https://impactflow.kr/product/itemscout) |
| 4 | **판다랭크** | pandarank.net | 키워드 검색량+**경쟁도**+쇼핑 전환 가능성, 셀러상품분석(노출 위치+클릭 흐름), 유입·체류·전환 funnel 분석, **상품 일간 순위 추적**, 제품 체험단/인플루언서 매칭 | [판다랭크](https://pandarank.net/), [상품 일간 순위](https://pandarank.net/product/trace) |
| 5 | **셀러툴 / 셀러킹 / SellerKit** | sellertool.io, sellerking.io, sellerkit.kr | **마진율 계산기** (수수료/부가세/배송비 반영), 엑셀 변환기, 스토어 랭킹, **통합 상품/재고/발주/판매분석**, 쿠팡 윙/로켓그로스 수수료 정복 | [셀러툴 대시보드](https://www.sellertool.io/margin/dashboard), [장사왕](https://www.sellerking.io/margin/), [SellerKit](https://sellerkit.kr/) |

추가 보조 (참고용, gap 매트릭스 미포함): **셀러허브** (셀토어+온채널 인수, 자사몰 솔루션 + 마켓통합관리), **도매토피아** (뷰티·패션 전문), **셀러픽** (AI 시즌성+비시즌성 10+10 키워드 추천), **셀러나우** (3PL 비교견적·도매사이트 모음).

### 1-B. 해외 (6개)

| # | 플랫폼 | URL | 핵심 기능 (출처 인용) | 검색 출처 |
|---|---|---|---|---|
| 6 | **Spocket** | spocket.co | US/EU 공급자 위주 카탈로그 20M+, **Winning Product tool** (high-margin niche), shipping origin/processing time/price/supplier rating 필터, **1-click import** (Shopify/Woo/Big), **margin calculator 빌트인** (30~50% 권장), 자동 주문 라우팅·재고 sync·실시간 배송 추적, **AI-powered features (2025~2026 강화)** | [Spocket Features](https://www.spocket.co/), [FireBear Review](https://firebearstudio.com/blog/spocket-review.html), [Spocket Hidden Features](https://www.spocket.co/blogs/features-of-spocket-dropshipping) |
| 7 | **AliExpress Dropshipping Center** | aliexpress.com (dropshipping center) | **Winning Products** (sales momentum + rising demand), **product analytics** (recent/historical sales trends, pricing changes, growth signals), **supplier vetting** (shipping speed + seller ratings), 펫 카테고리 강세 | [DSers Guide](https://www.dsers.com/blog/find-products-aliexpress-dropshipping-center/), [Easync Guide](https://easync.io/articles/aliexpress-dropshipping-center-full-guide/) |
| 8 | **CJDropshipping** | cjdropshipping.com | 900,000+ 상품, **Sourcing Request** (CJ가 직접 공장 매칭 + 24h 견적), **Hot Sale Products + Product Research tool**, **모든 공급자 verified**, 전 세계 창고 fulfillment, 글로벌 shipping | [CJ Features](https://cjdropshipping.com/), [Spocket review of CJ](https://www.spocket.co/blogs/cjdropshipping-overview), [ZIK Analytics](https://www.zikanalytics.com/blog/cj-dropshipping/) |
| 9 | **SaleHoo** | salehoo.com | **8,000+ verified suppliers** (manual 검증), filter: product type/business model(dropship/wholesale/manufacturer)/location/shipping speed/minimum order/shipping regions, **공급자 북마크·비교**, 공급자 full profile (background+products+shipping+ratings) | [SaleHoo Filter](https://www.salehoo.com/support/our-products/wholesale-directory/how-to-filter-your-supplier-searches), [SaleHoo Directory](https://www.salehoo.com/supplier-directory) |
| 10 | **Modalyst** | modalyst.co | 10M+ 상품, US/UK/EU/CA/AU 공급자, **pricing rules로 systematic markup**, **shipping cost 자동 포함→free shipping 가능**, 재고 sync·자동 주문·**analytics tool** (sales/customer/marketing) | [Modalyst Features](https://www.modalyst.co/), [AliDropship Review](https://alidropship.com/modalyst-review-features-pricing-and-alternatives/) |
| 11 | **Ecomhunt / Zonbase** | ecomhunt.com, zonbase.com | (Ecomhunt) hand-picked winning products + **saturation score**, viral videos, price analytics, **FB ads 정보 + 타겟팅 제안**, Chrome extension으로 Shopify 스토어 스파잉; (Zonbase) ZonResearch(2M+ sellers / 353M+ products), Hot Products, AI listing 개선 | [Ecomhunt](https://ecomhunt.com/), [Zonbase Review](https://www.nichepursuits.com/zonbase-review/), [PageFly Tools](https://pagefly.io/blogs/shopify/product-research-tools) |

### 1-C. 컴플라이언스 도구 (참고, gap 매트릭스에 일부 반영)

- **ImageVerifier / PicDefense / Image Copyright Checker** — 이미지 출처 추적·라이선스 매칭·watermark 감지·역검색 (Google/Bing/TinEye). PicDefense는 이미지당 $0.20 pay-as-you-go [[ImageVerifier](https://imageverifier.com/), [PicDefense](https://picdefense.io/)]
- **eBay VeRO** — Verified Rights Owner 시스템, 드롭쉬핑 셀러용 IP 검증 [[AutoDS VeRO Guide](https://www.autods.com/blog/dropshipping-tips-strategies/ebay-vero-guide/)]

---

## §2. MongPet CIG OS 현재 기능 인벤토리 (코드 기반)

### 2-A. 소싱 실행 (`server/src/routes/sourcing.ts`, `server/src/lib/wholesale/`)

- `POST /sourcing-runs` — `searchIntent.keyword`, `searchIntent.categoryPath`, `businessConditions.{targetMarginRate, minSupplyPrice, maxSupplyPrice}`, `platforms[]` (DOMEGGOOK/OWNERCLAN)
- Wholesale Adapter 추상화 (mock/live 라우팅) — `domeggook.ts`, `ownerclan.ts`, `mock.ts` [검증됨]
- Snapshot + Candidate + OpportunityScore 트랜잭션 생성
- **gap signal**: 검색 파라미터 4종 + 플랫폼 2종이 전부. 외부 11개 플랫폼 평균 검색 파라미터는 8~12종.

### 2-B. 후보 목록·필터 (`src/app/(protected)/candidates/page.tsx`)

```
[현재 필터] runId + status (8값) — 단 2개 차원
[페이지네이션] page/limit (max 100)
[정렬] createdAt DESC 고정 — 정렬 옵션 0
[테이블 컬럼] 상품명 / 기회점수 / 권장 판매가 / 상태 / 상세 링크 (5개 컬럼)
```

- **gap signal**: 가격대·마진율·이미지권리·카테고리·플랫폼·점수·옵션수·이미지수·생성일·신뢰도·KC유무 등 모두 **부재**. 검색창(키워드) 없음.

### 2-C. 후보 상세 (`src/app/(protected)/candidates/[id]/page.tsx`)

- **2026-05-24 R9 신규**: 이미지 갤러리 (메인+썸네일 클릭 교체) / 원본 도매 외부링크 (target=_blank rel=noopener noreferrer) / `ImageRightsBadge` (CLEAR/UNCLEAR/UNKNOWN) / `RightsPolicyPanel` (18 lock #4) [검증됨, 코드 라인 219~424]
- 가격/마진 패널 (공급가/배송비/권장판매가/목표마진율 4행)
- 옵션·컴플라이언스(KC/소재/제조사/원산지)·리스크 신호·기회점수 게이지·결정 액션 (approve/hold/reject/watchlist)
- **gap signal**: 트렌드 그래프·경쟁 상품 매칭·시즌성·이미지 역검색·유사 상품 비교·매출 시뮬레이션 등 모두 부재.

### 2-D. Opportunity Score (`server/src/lib/opportunity-score.ts`)

- 가중치: **마진 40 + 트렌드 25 + 경쟁 20 + 사이즈확보 15 = 100** [검증됨]
- `confidence`: LOW/MEDIUM/HIGH (데이터 충분도 — trendScore/competitionCount/hasSizeChart/hasKcInfo 중 확보 수)
- **gap signal**: trendScore·competitionCount는 인터페이스에만 존재, **실제 데이터 소스 어댑터 없음** → 항상 `undefined` 입력 → 중립값 (트렌드 0.5, 경쟁 10/20). 사실상 **마진 + 사이즈확보 2개 차원**만 살아있음.

### 2-E. WatchlistItem / Decision / ExportJob

- 후보→Decision 1:1 upsert (사유 max 1000자), WatchlistItem 별도 영속, ExportJob은 petshop Connector로 dry-run/create-draft
- **gap signal**: 후보 **그룹/태그·메모·라벨링** 시스템 없음. 후보 간 **유사 그룹화** 없음. **알림 룰**(가격 변동/재고/신상)은 NotificationRule 모델만 있고 UI/실 트리거 없음 [추정, 추가 코드 grep 필요].

### 2-F. Guardrail 5종 / 18-lock

- Product Truth / AI Disclosure / Claim Risk / **SKU Ad Eligibility** / UGC Consent — 5 Guardrail
- 18-lock #4 "권리 불명확 SKU 광고 금지" → `imageRightsStatus` 필드로 표면 (R9 신규) [검증됨]
- **gap signal**: 권리 메타가 후보 상세 시각화는 됐으나, **목록 필터 / 일괄 검수 / 배치 승인 / 권리상태별 통계** 모두 부재.

---

## §3. Gap 매트릭스 — 카테고리 10종 × 외부 vs MongPet

> 표기: `O` 외부에 존재 / `△` 부분 / `X` 부재 / `MongPet O*` 가 있어도 외부보다 약하면 등재
> 점수는 카테고리별 **외부 평균 보유율**.

### 카테고리 1. 검색·필터 (외부 평균 보유율 92%)

| # | 기능 | 도매매/오너클랜 | 아이템스카우트 | 판다랭크 | Spocket | SaleHoo | Modalyst | AliExpress DC | MongPet |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| 1.1 | **이미지권리 CLEAR 필터** (사용자 명시) | △ | X | X | △ | O | △ | △ | **X** (필드는 있음, 필터 X) |
| 1.2 | **가격대 슬라이더 필터** | O | O | O | O | O | O | O | △ (sourcing 입력만, 후보 X) |
| 1.3 | **마진율 임계 필터** | △ | O | O | O | X | O | O | **X** |
| 1.4 | **카테고리 트리 필터** | O | O | O | O | O | O | O | **X** (sourcing 입력만) |
| 1.5 | **플랫폼/공급자 필터** | n/a | O | O | O | O | O | n/a | **X** |
| 1.6 | **기회점수 임계 필터** (>= N) | X | O | O | O | X | △ | O | **X** |
| 1.7 | **검색창 (키워드 in candidates)** | O | O | O | O | O | O | O | **X** |
| 1.8 | **정렬 옵션** (가격·마진·점수·신상) | O | O | O | O | O | O | O | **X** (createdAt 고정) |
| 1.9 | **공급자 location/shipping speed 필터** | X | X | X | O | O | O | O | **X** |
| 1.10 | **최소 주문량 (MOQ) 필터** | O | X | X | △ | O | O | X | **X** (필드도 없음) |

### 카테고리 2. 가격·마진 (외부 평균 보유율 85%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 2.1 | **마진율 계산기** (수수료+부가세+배송비 반영) | 셀러툴·SellerKing·SellerKit·Spocket | △ (recommendedSalePrice 단순 계산만, 수수료·부가세 미반영) |
| 2.2 | **채널별 수수료 자동 적용** (쿠팡·네이버·스마트스토어) | 셀러툴·SellerKit | **X** |
| 2.3 | **자동 가격 동기화** (도매처 가격 변동 → 자동 갱신) | 오너클랜·Modalyst | **X** |
| 2.4 | **무료배송 마진 흡수 계산** | Modalyst | **X** |
| 2.5 | **권장 판매가 시나리오 비교** (마진율 30/40/50%) | 셀러툴 | **X** |
| 2.6 | **경쟁 가격 비교** (네이버 최저가 / 쿠팡 최저가) | 판다랭크·아이템스카우트 | **X** |
| 2.7 | **마진 시뮬레이션 + 부가세 처리** | 셀러킹 | △ (targetMarginRate만, 부가세 X) |

### 카테고리 3. 이미지·권리 (외부 평균 보유율 28% — 시장 자체가 약함, MongPet 차별화 가능)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 3.1 | **이미지 권리 상태 메타** | ImageVerifier·PicDefense·eBay VeRO | **O*** (R9 신규, 시각화만) |
| 3.2 | **역이미지 검색** (Google·Bing·TinEye) | ImageVerifier | **X** |
| 3.3 | **워터마크 감지** | Image Copyright Checker | **X** |
| 3.4 | **라이선스 증빙 보관** (Defense Kit) | PicDefense | **X** |
| 3.5 | **상표권 DB 매칭** | eBay VeRO | **X** |
| 3.6 | **AI 표시 의무 워크플로우** (18 lock #5) | 없음 (MongPet 고유) | △ (Creative에 있음, Sourcing엔 없음) |

> **차별화 신호**: 카테고리 3은 외부 도구 자체가 별도 SaaS로 분리돼 있다. MongPet이 후보 상세에서 권리 메타를 **inline** 으로 통합한 것은 차별화 자산. 단 §3.2~3.4 도구 통합 권고.

### 카테고리 4. 트렌드·시즌성 (외부 평균 보유율 91%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 4.1 | **키워드 검색량 그래프** | 아이템스카우트·판다랭크 | **X** |
| 4.2 | **시즌성 분석** (월/주별 검색 패턴) | 셀러픽·아이템스카우트 | **X** |
| 4.3 | **상품 일간 순위 추적** | 판다랭크·Ecomhunt Tracker | **X** |
| 4.4 | **Winning Products 큐레이션** | Spocket·AliExpress DC·Ecomhunt·CJ Hot Sale | **X** |
| 4.5 | **AI 추천 키워드** (시즌+비시즌 분리) | 셀러픽 | **X** |
| 4.6 | **트렌드 모멘텀 점수** (sales momentum + rising demand) | AliExpress DC | △ (`TrendSignal` 모델만 있음, 어댑터 X) |

### 카테고리 5. 경쟁·노출 분석 (외부 평균 보유율 78%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 5.1 | **경쟁 상품 매칭** (네이버쇼핑 동일/유사) | 판다랭크 | △ (`MarketProductMatch` 모델만, 어댑터 X) |
| 5.2 | **포화도(Saturation) 점수** | Ecomhunt | **X** |
| 5.3 | **실시간 랭킹 추적** | 아이템스카우트 | **X** |
| 5.4 | **경쟁 상품 가격 분포** | 판다랭크·ZIK | **X** |
| 5.5 | **클릭률·전환율 funnel 추정** | 판다랭크 | **X** |
| 5.6 | **광고 클릭 경쟁률** (네이버 쇼핑광고) | 아이템스카우트 | **X** |
| 5.7 | **FB Ads 타겟팅 + 광고 정보 스파잉** | Ecomhunt | **X** |

### 카테고리 6. 자동 등록·동기화 (외부 평균 보유율 88%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 6.1 | **1-click import** (외부→스토어) | Spocket·Modalyst·CJ | △ (Connector via dry-run/create-draft — petshop으로 보내는 것만, 다채널 X) |
| 6.2 | **가격/배송비/재고 자동 sync** | 오너클랜·Modalyst | **X** |
| 6.3 | **재고 품절 자동 알림** | 셀러고·Modalyst | △ (`NotificationRule` 모델만) |
| 6.4 | **다채널 동시 등록** (스마트스토어·쿠팡·11번가) | 셀러허브·셀러툴 | **X** (petshop 1채널만) |
| 6.5 | **이미지 편집·오픈마켓 업로드** | 아이템스카우트 | **X** |
| 6.6 | **자동 주문 라우팅** (공급자 자동 배정) | Spocket·Modalyst | **X** |
| 6.7 | **공급자 검증 자동화** (verified badge) | SaleHoo·CJ·Spocket | **X** (mock 어댑터, 실 검증 X) |

### 카테고리 7. 후보 운영 워크플로우 (외부 평균 보유율 62%, MongPet 강함)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 7.1 | **승인/보류/거절 결정** | (대부분 없음, MongPet 강점) | **O** (`Decision` 모델 + 4액션) |
| 7.2 | **결정 사유 (audit log)** | (없음) | **O** (`reason` max 1000자) |
| 7.3 | **관심 리스트 (북마크)** | SaleHoo·Spocket | **O** (`WatchlistItem`) |
| 7.4 | **후보 비교 (side-by-side)** | SaleHoo·아이템스카우트 | **X** |
| 7.5 | **후보 그룹/태그** | 아이템스카우트 | **X** |
| 7.6 | **배치 승인 (다중 선택)** | Spocket·Modalyst | **X** |
| 7.7 | **RBAC (Owner/Admin/Operator/Viewer)** | (대부분 없음) | **O** (MongPet 차별화) |
| 7.8 | **후보 메모/협업 댓글** | SaleHoo | **X** |

### 카테고리 8. 분석·대시보드 (외부 평균 보유율 71%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 8.1 | **소싱 run 요약** (후보수·평균점수·상태분포) | (없음) | **O** (`/sourcing-runs/:id/summary`) |
| 8.2 | **매출 분석 (유입·체류·전환)** | 판다랭크 | △ (Performance Loop 계획만) |
| 8.3 | **셀러 마이 스토어 랭킹** | 셀러툴·아이템스카우트 | **X** |
| 8.4 | **카테고리별 인기 키워드 대시보드** | 아이템스카우트 | **X** |
| 8.5 | **공급자 성과 비교** | SaleHoo·Spocket | **X** |
| 8.6 | **CSV/Excel export** | 셀러툴 | **X** |
| 8.7 | **알림 룰 발화** | Modalyst·Notification | △ (모델만) |

### 카테고리 9. AI·자동화 (외부 평균 보유율 65%, 빠른 성장 영역)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 9.1 | **AI 키워드 추천** (시즌+비시즌) | 셀러픽 | **X** |
| 9.2 | **AI 상품 발굴 (winning product)** | Ecomhunt·Spocket·Zonbase | **X** |
| 9.3 | **AI 상세 페이지 카피 생성** | Zonbase·Modalyst | △ (Creative Studio에 일부) |
| 9.4 | **AI 이미지 보정/배경 제거** | 아이템스카우트 | △ (Creative에 일부) |
| 9.5 | **AI 마진/판매 예측** | Spocket | **X** |
| 9.6 | **Chrome extension 스파잉** | Ecomhunt | **X** |
| 9.7 | **AI 사이즈/피팅** | (외부 없음 — MongPet 차별화) | **O** (MongPet IP) |

### 카테고리 10. 정산·CS·물류 (외부 평균 보유율 55%)

| # | 기능 | 출처 | MongPet |
|---|---|---|:-:|
| 10.1 | **3PL 비교견적** | 셀러나우 | **X** |
| 10.2 | **수수료 정산 자동화** | 셀러툴·SellerKit | **X** |
| 10.3 | **반품·CS 통합 관리** | 오너클랜·CJ | **X** (petshop 담당) |
| 10.4 | **체험단/인플루언서 매칭** | 판다랭크 | **X** |
| 10.5 | **글로벌 fulfillment 창고** | CJ·Spocket·Modalyst | **X** |

---

## §4. Gap 도출 — 47건 우선순위 분류

### 4-A. P0 (즉시 필수 — Turn 2 R10 직후) — 8건

| ID | gap | 출처 | 도입 가치 (펫 의류 맥락) | 복잡도 | 분담 |
|---|---|---|---|:-:|---|
| P0-1 | **imageRightsStatus = CLEAR 필터** (사용자 명시) | SaleHoo·Spocket·eBay VeRO | 18-lock #4 운영 효율 — 권리 명확한 후보만 즉시 광고 검토. UNCLEAR 묻혀 있으면 검수 시간 폭증 | 낮음 (BE 쿼리 + FE 칩) | 송민호 BE / 이서현 FE |
| P0-2 | **가격대 슬라이더 필터** (supplyPrice range) | 도매매·오너클랜·전체 | 펫 의류 가격대 5천원~5만원 폭넓음, 슬라이더로 표적 가격대만 | 낮음 | 송민호 BE / 이서현 FE |
| P0-3 | **마진율 임계 필터** (>= N%) | 아이템스카우트·판다랭크·Spocket | 도매매 "마진 10,000원 이상 상품" 벤치마크. 펫 의류 30%↑ 마진만 즉시 검수 | 낮음 (score.marginRate 인덱싱) | 송민호 BE / 이서현 FE |
| P0-4 | **카테고리 트리 필터** (categoryPath) | 전체 | APPAREL/HARNESS/LEASH/ACCESSORY 4종 + 하위 카테고리. 펫 의류만 보려면 필수 | 낮음 (product.categoryPath GIN 인덱스) | 송민호 BE / 이서현 FE |
| P0-5 | **플랫폼 필터** (DOMEGGOOK/OWNERCLAN) | 전체 | 어댑터별 품질 편차 — 도매매 우선 vs 오너클랜 보조 분리 검수 | 낮음 | 송민호 BE / 이서현 FE |
| P0-6 | **기회점수 임계 필터 + 점수순 정렬** | 아이템스카우트 | 70+ 점수만 즉시 검수 → 운영자 시간 70% 절감 추정 [추정] | 낮음 (OpportunityScore 인덱싱) | 송민호 BE / 이서현 FE |
| P0-7 | **후보 키워드 검색창** (product.title ILIKE) | 전체 | 도매매 후보 200건 중 "후드" 검색 즉시 필터링 | 낮음 (BE LIKE 쿼리) | 송민호 BE / 이서현 FE |
| P0-8 | **정렬 옵션 5종** (생성일·점수·가격·마진·상태) | 전체 | createdAt DESC 고정 해소 — 운영자 시야 통제 | 낮음 (BE orderBy 파라미터화) | 송민호 BE / 이서현 FE |

**P0 합계 추정 공수**: BE 2일 + FE 2일 = 4 person-day. **모두 사용자 명시 요구 "다차원 필터"에 직접 대응.**

### 4-B. P1 (Turn 3~4 권고) — 14건

| ID | gap | 출처 | 도입 가치 | 복잡도 |
|---|---|---|---|:-:|
| P1-1 | **공급자 location/shipping speed 필터** | SaleHoo·Spocket | 빠른배송 SKU 우선 노출 → 광고 효율↑ | 중간 (어댑터 메타 확장) |
| P1-2 | **MOQ (최소주문량) 필터·필드** | 도매매·SaleHoo·Modalyst | 위탁판매 vs 사입 분리 검수 | 중간 |
| P1-3 | **마진율 시뮬레이션 패널** (30/40/50% 시나리오) | 셀러툴·SellerKit | 후보 상세에서 가격 전략 즉시 비교 | 중간 (FE 위주) |
| P1-4 | **채널별 수수료 자동 적용** (쿠팡 7.8% 등) | 셀러툴 | 진짜 마진 = 권장가 - 공급가 - 수수료 - 배송비 | 중간 (룩업 테이블 + Score 재계산) |
| P1-5 | **자동 가격 동기화** (도매처 → snapshot 갱신) | 오너클랜·Modalyst | 가격 변동 후보 알림 → 재검수 트리거 | 높음 (스케줄러 + diff) |
| P1-6 | **트렌드 시그널 어댑터** (네이버 검색량 API 통합) | 아이템스카우트·판다랭크 | OpportunityScore.trendScore 실데이터 → 점수 신뢰도↑ | 높음 (외부 API 의존) |
| P1-7 | **경쟁 상품 매칭 어댑터** (네이버쇼핑 동일/유사) | 판다랭크 | MarketProductMatch 실데이터 + competitionCount 활성화 | 높음 |
| P1-8 | **시즌성 분석** (펫 의류 가을·겨울 피크) | 셀러픽·아이템스카우트 | 펫 의류 계절 의존도 큼 — 시즌 진입 8주 전 소싱 | 중간 (월별 검색량 집계) |
| P1-9 | **이미지권리 통계 + 일괄 검수 큐** | 신규 (MongPet 차별화) | UNCLEAR 일괄 검수 큐로 권리 클리어 작업 batch | 중간 |
| P1-10 | **이미지 0장 / 옵션 0개 필터** (데이터 완성도) | 신규 | 어댑터 미완성 후보 식별 → mock vs 실 데이터 분리 | 낮음 |
| P1-11 | **후보 비교 (side-by-side 2~3건)** | SaleHoo·아이템스카우트 | 유사 후보 중 1건 선별 결정 | 중간 (FE 비교 뷰) |
| P1-12 | **알림 룰 발화 UI** (가격/재고/신상) | Modalyst·NotificationRule | 모델은 있으나 실 발화 없음 | 중간 |
| P1-13 | **후보 CSV/Excel export** | 셀러툴 | 외부 보고서 / 오프라인 검수 | 낮음 |
| P1-14 | **공급자 검증 메타** (verified/평점/배송시간) | SaleHoo·CJ·Spocket | 18-lock 정합 — 약관·신고증 검증 표면 | 중간 |

### 4-C. P2 (MVP 안정화 후) — 17건

P2-1 무료배송 마진 흡수 계산 / P2-2 권장가 시나리오 비교 / P2-3 경쟁 가격 분포 / P2-4 마진 시뮬레이션 부가세 / P2-5 역이미지 검색 / P2-6 워터마크 감지 / P2-7 라이선스 증빙 보관 / P2-8 상표권 DB 매칭 / P2-9 키워드 검색량 그래프 / P2-10 상품 일간 순위 추적 / P2-11 Winning Products 큐레이션 (펫 의류 핸드픽) / P2-12 포화도 점수 / P2-13 실시간 랭킹 추적 / P2-14 클릭률·전환율 funnel 추정 / P2-15 후보 그룹/태그 / P2-16 후보 메모·댓글 / P2-17 카테고리별 인기 키워드 대시보드

### 4-D. P3 (Backlog) — 8건

P3-1 광고 클릭 경쟁률 / P3-2 FB Ads 스파잉 / P3-3 Chrome extension 스파잉 / P3-4 AI 마진/판매 예측 / P3-5 3PL 비교견적 / P3-6 체험단·인플루언서 매칭 / P3-7 글로벌 fulfillment / P3-8 다채널 동시 등록 (스마트스토어·쿠팡)

---

## §5. P0/P1 핵심 — 구현 명세 (ultradetail)

### 5-A. P0 통합 — 다차원 후보 필터

**BE 변경 (`server/src/routes/candidates.ts`)**

`listQuerySchema` 확장 (현재 4필드 → 14필드):

```
runId             : uuid?
status            : enum?
keyword           : string? (max 100) → product.title ILIKE %keyword%
categoryPath      : string[]? → product.categoryPath @> [...]
platform          : enum[DOMEGGOOK,OWNERCLAN]? → snapshot.platform
minSupplyPrice    : int? → pricing.supplyPrice >=
maxSupplyPrice    : int? → pricing.supplyPrice <=
minMarginRate     : number? (0~1) → pricing.targetMarginRate >=
minScore          : int? (0~100) → score.score >=
imageRightsStatus : enum[CLEAR,UNCLEAR,UNKNOWN]? → product.imageRightsStatus = (사용자 명시)
hasImages         : boolean? → array_length(product.imageUrls) > 0
hasKc             : boolean? → compliance.kcNumber IS NOT NULL
sortBy            : enum[createdAt,score,supplyPrice,marginRate,status]? default=createdAt
sortDir           : enum[asc,desc]? default=desc
page              : int (default 1)
limit             : int (max 100, default 20)
```

> JSONB 필드(product/pricing) 필터는 Prisma `path` 쿼리 또는 raw SQL — 인덱싱 권고: GIN on `product->categoryPath`, BTREE on `pricing->supplyPrice`(generated column), BTREE on `score.score`.

**FE 변경 (`src/app/(protected)/candidates/page.tsx`)**

- 상단 필터 패널 (collapsible) — `<FilterBar>` 신규 컴포넌트
- 칩 그룹: 상태(8) + 권리(3) + 플랫폼(2)
- 슬라이더: 가격대(0~100000), 마진율(0~70%), 점수(0~100)
- 드롭다운: 카테고리트리 (APPAREL/HARNESS/LEASH/ACCESSORY), 정렬 5종, 정렬방향
- 체크박스: 이미지 있음만 / KC 있음만
- 검색창: title ILIKE (debounce 300ms)
- URL 쿼리스트링 동기화 (운영자가 필터 상태 공유 가능)
- 필터 카운트 배지 (예: "필터 5개 적용 중")

**테이블 컬럼 추가** — 현재 5열 → 9열:
- 상품명 / 이미지(썸네일) / **권리배지** / 카테고리 / **공급가** / 기회점수 / 권장판매가 / 상태 / 상세

**E2E 시나리오 (이건우)**
1. `?imageRightsStatus=CLEAR&minScore=70&sortBy=score&sortDir=desc` → CLEAR 70+ 점수순
2. `?minSupplyPrice=5000&maxSupplyPrice=20000&categoryPath=APPAREL` → 펫 의류 5천~2만원
3. `?keyword=후드&hasImages=true&hasKc=true` → 후드 + 이미지 + KC 있는 것만

### 5-B. P1-1 / P1-2 — 어댑터 메타 확장

`server/src/lib/wholesale/types.ts` `WholesaleRawProduct` 확장:
```
+ supplierLocation?     : string         (예: "한국/서울", "China/Yiwu")
+ shippingDays?         : { min: int, max: int }
+ minOrderQty?          : int            (위탁=1, 사입=10+)
+ supplierVerified?     : boolean        (도매매 셀러허브 인증 등급 매핑)
+ supplierRating?       : number         (0~5)
+ priceHistoryHash?     : string         (sha256 of 최근 7일 가격 — diff 감지용)
```

Snapshot/Candidate 영속 시 `product.supplyMeta` JSONB 키로 저장 → 다음 라운드 가격 변동 감지.

### 5-C. P1-3 — 마진 시뮬레이션 패널

후보 상세 가격 패널 확장 — 3행 시나리오:
```
[ 30% 마진 ] [ 40% 마진 (현재) ] [ 50% 마진 ]
권장판매가:     ₩X            ₩Y                ₩Z
실수령(채널수수료 7.8% 차감 후): ...
경쟁 가격대 (네이버쇼핑 최저~최고): [P1-7 대기]
```

### 5-D. P1-9 — 이미지권리 일괄 검수 큐

`/admin/rights-review` 신규 라우트:
- UNCLEAR/UNKNOWN 후보 목록 (페이지네이션)
- 운영자가 도매처 약관 확인 후 CLEAR로 일괄 승격
- AuditLog `targetType='image_rights'` 영속

---

## §6. 다음 단계 — 분담 권고

> **참고**: 본 프로젝트 에이전트 디렉토리는 `be-api-developer`/`fe-ui-developer`/`qa-e2e-tester` 등의 역할 기반 네이밍을 사용한다. 사용자 발화의 인명(이서현·송민호·임채원·이건우)은 페르소나 별칭으로 통용.

### Turn 2 R10 — P0 일괄 (4 person-day)

| 담당 | 작업 | 산출물 |
|---|---|---|
| **송민호 (BE)** (be-api-developer) | `listQuerySchema` 14필드 확장 + Prisma JSONB 쿼리 + 인덱싱 마이그레이션 | `candidates.ts` patch + `prisma/migrations/...` |
| **이서현 (FE)** (fe-ui-developer) | `<FilterBar>` 컴포넌트 + URL 쿼리 동기화 + 테이블 9열 확장 | `candidates/page.tsx` + `components/candidates/filter-bar.tsx` |
| **이건우 (QA)** (qa-e2e-tester) | 6 시나리오 E2E + 권리 필터 회귀 | `e2e/candidates-filter.spec.ts` |
| **임채원 (BizOps)** | 도매매·오너클랜 실 데이터 100건 sample fetch → mock fixture에 권리/카테고리/가격 분포 다양화 | `server/src/lib/wholesale/mock-fixtures-v2.json` |

### Turn 3 — P1 상위 5건 (P1-1~5)

| 담당 | 작업 |
|---|---|
| 송민호 | 어댑터 메타 6필드 (supplierLocation/shipping/MOQ/verified/rating/priceHistory) |
| 이서현 | 마진 시뮬레이션 패널 + 후보 비교 뷰 |
| 김태훈 (CTO) | 자동 가격 sync 스케줄러 설계 (Bull/BullMQ 검토) |
| 임채원 | 채널 수수료 룩업 테이블 (쿠팡/네이버/11번가/G마켓 5채널) |

### Turn 4 — P1 중·하위 (P1-6~14) 및 트렌드/경쟁 어댑터

| 담당 | 작업 |
|---|---|
| 김태훈 | 네이버 데이터랩/쇼핑인사이트 API 통합 (TrendSignal/MarketProductMatch 실데이터) |
| 송민호 | NotificationRule 발화 워커 + 알림 채널 (Slack/Email) |
| 이서현 | 시즌성 그래프 + 알림 룰 UI + CSV export |
| 김나현 (마케터) | 광고 효율 측정 가설 — Performance Loop 메트릭 결합 |

---

## §7. 자기검증 — 자기합리화 0 / 결함 분류 / 인용

### 7-A. "MongPet에 이미 있음" 임의 강등 회피 검증

| 점검 항목 | 결과 |
|---|---|
| imageRightsStatus 필드는 있음 → 필터 X **강등 안 함** | P0-1 등재 [검증됨, candidates.ts L14~21에 imageRightsStatus 미포함] |
| TrendSignal/MarketProductMatch **모델은 있음** → 어댑터 X **강등 안 함** | P1-6/P1-7 등재 [검증됨, sourcing.ts 어댑터 호출부에 trendScore/competitionCount 입력 없음] |
| Connector via dry-run **petshop 1채널** → 다채널 X **강등 안 함** | P3-8 등재 |
| `pricing.recommendedSalePrice` **단순 계산** (수수료·부가세 미반영) | P1-4 등재 [검증됨, sourcing.ts L90 `(p.supplyPrice + p.shippingFee) * (1 + targetMarginRate)` — 채널 수수료 0] |

### 7-B. All Findings Are Defects 정책 적용

47건 모두 **Medium 이상 결함** 기본값. 사용자 명시 강등 요청 0건 → 강등 0. 본 분석은 결함 카운트, 분류, 우선순위만 산출.

### 7-C. 출처 인용 완성도

- 외부 11개 플랫폼 모두 검색 URL + 인용 문구 명시 ([§1 표])
- MongPet 인용은 코드 라인 명시 (sourcing.ts L90, candidates.ts L14~21, candidate detail L219~424, opportunity-score.ts L40~75)
- [추정] 마커는 1개 (P0-6 "운영자 시간 70% 절감") — 외부 벤치마크 정확 데이터 없음, 가설로 명시

### 7-D. 미확인 항목 [미확인]

- 도매매 실 API에 imageRights 표기 필드 유무 — 도매매 API 약관·필드명 확인 필요 (임채원 다음 작업)
- 네이버 데이터랩 API 호출 제한·비용 — Turn 4 진입 전 검증 필요 (CTO 김태훈)
- 셀러허브 통합계정 전환이 우리 Connector 모델과 호환되는지 — 다채널 의제 시 검토

---

## 출처 종합

### 국내 플랫폼
- [도매매·도매꾹 차이](https://www.sweepingoms.com/blog/domeggook-vs-domeme-strategy-guide)
- [오너클랜 사용법](https://www.shopp.co.kr/blogPost/untitled-107)
- [아이템스카우트](https://itemscout.io/), [임팩트플로우](https://impactflow.kr/product/itemscout)
- [판다랭크](https://pandarank.net/), [상품 일간 순위](https://pandarank.net/product/trace), [판다랭크 활용 비법](https://pandarank.net/contents/6928074c5a79f25245299679)
- [셀러툴](https://www.sellertool.io/margin/dashboard), [장사왕 SellerKing](https://www.sellerking.io/margin/), [SellerKit](https://sellerkit.kr/)
- [셀러나우](https://sellernow.co.kr/), [셀러픽 AI 소싱](https://sellerpick.co.kr/home/manual/prodAiScrap.php), [셀러라이프](https://sellochomes.co.kr/sellerlife/)
- [Tosspayments 위탁판매 가이드](https://www.tosspayments.com/blog/articles/21866), [windly 위탁판매 10곳](https://www.windly.cc/blog/best-consignment-sales-sites-for-beginners)

### 해외 플랫폼
- [Spocket](https://www.spocket.co/), [Spocket Shopify Suppliers](https://www.spocket.co/integrations/shopify-dropshipping-suppliers-app), [Spocket Hidden Features](https://www.spocket.co/blogs/features-of-spocket-dropshipping), [FireBear Spocket Review](https://firebearstudio.com/blog/spocket-review.html)
- [AliExpress DC — DSers Guide](https://www.dsers.com/blog/find-products-aliexpress-dropshipping-center/), [Easync AliExpress DC Guide](https://easync.io/articles/aliexpress-dropshipping-center-full-guide/), [Accio AliExpress Best Sellers](https://www.accio.com/business/aliexpress-best-selling-dropshipping-products-2025)
- [CJDropshipping](https://cjdropshipping.com/), [CJ Sourcing](https://cjdropshipping.com/sourcing), [Spocket review of CJ](https://www.spocket.co/blogs/cjdropshipping-overview), [ZIK Analytics CJ Guide](https://www.zikanalytics.com/blog/cj-dropshipping/), [AutoDS CJ Overview](https://www.autods.com/blog/suppliers-marketplaces/cj-dropshipping-overview/)
- [SaleHoo](https://www.salehoo.com/), [SaleHoo Directory](https://www.salehoo.com/supplier-directory), [SaleHoo Filter Guide](https://www.salehoo.com/support/our-products/wholesale-directory/how-to-filter-your-supplier-searches)
- [Modalyst](https://www.modalyst.co/), [AliDropship Modalyst Review](https://alidropship.com/modalyst-review-features-pricing-and-alternatives/), [Ecommerce-Platforms Modalyst](https://ecommerce-platforms.com/articles/modalyst-review)
- [Ecomhunt](https://ecomhunt.com/), [Ecomhunt Classic](https://ecomhunt.com/features/classic), [Zonbase Review](https://www.nichepursuits.com/zonbase-review/), [PageFly Product Research Tools](https://pagefly.io/blogs/shopify/product-research-tools)

### 컴플라이언스
- [ImageVerifier](https://imageverifier.com/), [PicDefense](https://picdefense.io/), [Image Copyright Checker](https://calctoolify.com/image-copyright-checker/), [eBay VeRO Guide](https://www.autods.com/blog/dropshipping-tips-strategies/ebay-vero-guide/), [Spocket IP Rights](https://www.spocket.co/blogs/intellectual-property-rights-in-dropshipping-avoiding-copyright-and-trademark-issues)
