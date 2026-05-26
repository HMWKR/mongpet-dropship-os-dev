# MongPet Commerce Intelligence & Growth OS — 통합 프로젝트 PRD/UIUX/운영 설계서

> 작성일: 2026-05-22  
> 목적: 업로드된 두 프로젝트 묶음인 **External Sourcing Engine**과 **MongPet Creative OS**를 하나의 실행 가능한 프로젝트로 통합할지 판단하고, 통합할 경우 개발·디자인·운영자가 그대로 사용할 수 있는 통합 MD 기준 문서를 제공한다.  
> 핵심 결론: **하나의 우산형 프로젝트로 진행하되, 내부 기능은 두 개의 독립 모듈로 분리한다.**  
> 중요한 원칙: 이 문서는 MongPet Production 자체를 합치자는 문서가 아니다. MongPet Production은 계속 별도이며, 이 통합 OS는 MongPet과 API, Draft, read-only data, metrics로 연결된다.

---

## 0. 소스 문서 검토 범위

이 문서는 아래 업로드 파일을 기준으로 작성되었다. 중복 파일도 원문 부록에 보존했다.

| 구분 | 파일명 | 라인 수 | SHA-256 앞 16자리 |
|---|---|---:|---|
| 원문 | `MongPet_External_Sourcing_Project_Ultra_PRD_UIUX_v1.md` | 3333 | `a08bd6019a6a9c8b` |
| 원문 | `MongPet_External_Sourcing_Project_Planning_v1.md` | 1425 | `14c1001a8e7be4bb` |
| 원문 | `MongPet_External_Sourcing_Claude_Design_Prompt_v1.md` | 231 | `7789ce72727e12a1` |
| 원문 | `mongpet_creative_os_full_plan.md` | 4451 | `7e30228c4e9ef52b` |
| 원문 | `claude_design_prompt_mongpet_creative_os.md` | 418 | `f9098aab1614477d` |
| 원문 | `claude_design_prompt_mongpet_creative_os (1).md` | 418 | `f9098aab1614477d` |


중복 확인:

- `claude_design_prompt_mongpet_creative_os.md`와 `claude_design_prompt_mongpet_creative_os (1).md`는 동일한 내용이다.
- 그래도 사용자가 “빠짐없이 포함”을 요구했기 때문에, 원문 부록에는 둘 다 별도 파일로 보존했다.

---

## 1. 객관적 판단: 합칠까, 분리할까?

### 1.1 결론

**완전히 따로 진행하는 것보다, 하나의 상위 프로젝트로 묶는 것이 낫다.**  
다만 이것은 “두 기능을 한 화면에 섞는다”는 뜻이 아니다.

정확한 구조는 다음이다.

```text
MongPet Commerce Intelligence & Growth OS
├─ Module A. Sourcing Intelligence
│  └─ 도매 상품 수집, 시장 조사, 마진 계산, 리스크 분석, 상품 후보 승인
│
├─ Module B. Creative Growth Studio
│  └─ 승인 상품과 AI 피팅 IP를 기반으로 콘텐츠, 광고 소재, 카드뉴스, Threads, 블로그 생성
│
├─ Shared Guardrail & Workflow Layer
│  └─ 권한, 승인, 감사 로그, 금지 문구, AI 표시, 상품 사실성, SKU 광고 가능성, UGC 동의
│
└─ MongPet Connector
   └─ MongPet Production과 직접 DB 결합 없이 Draft, read-only data, metrics로 연결
```

즉, **프로젝트는 하나로 묶고, 제품 내부 모듈은 분리하는 방식**이 가장 안전하다.

---

## 2. 왜 완전 분리가 아니라 통합이 나은가?

### 2.1 두 프로젝트는 역할이 다르지만 데이터 흐름이 이어진다

External Sourcing Engine은 “무엇을 팔 것인가”를 결정한다.  
Creative OS는 “그 상품과 AI 피팅 가치를 어떻게 고객에게 알릴 것인가”를 결정한다.

흐름상 두 시스템은 아래처럼 연결된다.

```text
도매 상품 수집
→ 시장성/마진/리스크 분석
→ Candidate 승인
→ MongPet Dry-run
→ Product Draft 생성
→ MongPet 최종 검수
→ 게시 가능한 상품/SKU 확보
→ SKU Ad Eligibility Gate
→ 콘텐츠 브리프 생성
→ 캐러셀/광고/Threads/AI 피팅 카드 생성
→ Product Truth / Claim / AI Disclosure 검수
→ 승인 후 발행
→ AI 피팅 시작률/구매/반품 성과 수집
→ 소싱 점수와 콘텐츠 전략에 피드백
```

이 흐름 때문에 두 프로젝트를 완전히 따로 만들면 다음 문제가 생긴다.

| 문제 | 완전 분리 시 발생 가능성 |
|---|---|
| 상품 데이터 중복 | 소싱 쪽 Candidate와 Creative 쪽 Product/SKU 상태가 따로 관리됨 |
| 승인 기준 중복 | Sourcing Approval, SKU Ad Eligibility, Creative Approval이 서로 다른 규칙으로 움직일 위험 |
| 리스크 규칙 중복 | 금지 문구, KC, 이미지 권리, AI 표시, 상품 사실성 규칙이 흩어짐 |
| 성과 루프 단절 | 어떤 소싱 후보가 어떤 콘텐츠 성과로 이어졌는지 추적이 어려움 |
| 운영자 피로 증가 | 두 개의 관리자 화면, 두 개의 설정, 두 개의 승인 큐를 오가야 함 |

따라서 상위 운영체제는 하나가 좋다.

---

## 3. 왜 완전 통합 단일 모놀리식 서비스는 위험한가?

두 프로젝트의 UX 성격이 다르기 때문이다.

| 영역 | Sourcing Intelligence | Creative Growth Studio |
|---|---|---|
| 본질 | 상품 의사결정 보조 시스템 | B2C 콘텐츠·광고 생성 운영체제 |
| 주요 화면 | 테이블, 필터, 점수, 비교, 리스크 | 모바일 미리보기, 카드뉴스, 카피, 승인 큐, 캘린더 |
| 주요 사용자 질문 | 이 상품을 팔아도 되는가? | 이 콘텐츠를 게시해도 되는가? |
| 핵심 지표 | Opportunity Score, Confidence, Margin, Risk, Dry-run Pass | AI 피팅 시작률, 저장률, 공유율, 클릭률, 구매전환 |
| 위험 | 점수 과신, 자동 등록, API/약관 리스크 | 상품 왜곡, AI 표시 누락, 가짜 UGC, 무검수 게시 |

그래서 “하나의 메뉴 안에 다 때려 넣는” 방식은 좋지 않다.  
대신 **공통 Shell + 독립 모듈 + 공유 규칙** 구조가 맞다.

---

## 4. 최종 추천 이름

### 4.1 프로젝트명 후보

| 후보 | 판단 |
|---|---|
| MongPet Commerce Intelligence OS | 가장 균형적. 상품 판단과 성장 운영을 모두 포함 |
| MongPet Growth Operating System | 마케팅 쪽 느낌이 강하고 소싱이 약해짐 |
| MongPet Product & Growth OS | 실무적으로 명확하지만 브랜드감은 약함 |
| MongPet Commerce Intelligence & Growth OS | 길지만 현재 두 프로젝트를 가장 정확히 표현 |

### 4.2 권장 이름

```text
MongPet Commerce Intelligence & Growth OS
```

짧은 내부명:

```text
MongPet CIG OS
```

모듈명:

```text
Sourcing Intelligence
Creative Growth Studio
Guardrail Center
MongPet Connector
Performance Loop
```

---

## 5. 한 줄 정의

```text
MongPet Commerce Intelligence & Growth OS는 도매 상품을 수집·분석해 판매 후보를 고르고, 검증된 상품과 MongPet의 AI 피팅·사이즈 IP를 소비자용 콘텐츠와 광고 소재로 변환하며, 사람이 검수·승인한 뒤 발행·측정·개선하는 내부 커머스 의사결정 및 성장 자동화 운영체제다.
```

---

## 6. 제품의 본질

이 프로젝트는 다음 세 가지를 한 흐름으로 묶는 시스템이다.

```text
1. 팔 만한 상품을 찾는다.
2. 고객에게 안전하게 노출 가능한 상품 초안으로 만든다.
3. 그 상품과 AI 피팅 가치를 콘텐츠·광고로 전환한다.
```

단, 절대 다음이 아니다.

```text
자동 판매 시스템
무검수 자동 상품 등록 시스템
SNS 봇
자동 좋아요/팔로우/댓글/DM 도구
가짜 리뷰/가짜 UGC 생성기
MongPet Production DB 직접 조작 도구
주문/결제/정산/CS/반품 처리 시스템
```

---

## 7. 시스템 경계

### 7.1 포함하는 것

```text
Sourcing Run 생성
도매매/오너클랜 등 도매 상품 수집
상품 원본 Snapshot 저장
상품 정규화
시장 가격 비교
트렌드/키워드 분석
마진 계산
Opportunity Score / Confidence 산출
Risk Analyzer
후보 승인/보류/반려/Watchlist
MongPet Export Package 생성
MongPet Dry-run
MongPet Product Draft 생성
상품명/키워드 초안 생성
Creative Brief 생성
Instagram Carousel 생성
Feed Ad Image/Copy 생성
AI Fitting Demo Card 생성
Threads 초안 생성
Blog Draft 생성
Motion Reel 설계
Product Truth Guard
AI Disclosure Guard
Claim Risk Guard
SKU Ad Eligibility Gate
UGC Consent Guard
Approval Queue
Publishing Calendar
Manual Export
Performance Dashboard
Learning Loop
Audit Log
RBAC
Rules Center
```

### 7.2 포함하지 않는 것

```text
MongPet Production DB 직접 insert/update
MongPet 고객 개인정보 저장
결제/주문/정산/CS 처리
외부 쇼핑몰 무단 크롤링
외부 승인 즉시 판매중 상품 자동 게시
검증 없는 자동 가격 변경
검증 없는 자동 상품 등록
자동 좋아요
자동 팔로우/언팔로우
자동 댓글 대량 작성
자동 DM 대량 발송
가짜 리뷰 생성
가짜 UGC 생성
AI 표시 없는 AI 착용 이미지 게시
실제 상품과 다른 AI 착용 이미지 게시
운영 안정화 전 대량 구매전환 광고 자동 집행
```

---

## 8. 전체 데이터 흐름

```text
[Wholesale Sources]
도매매 / 오너클랜 / 온채널 후보 / 직접 공급사
        ↓
[Sourcing Intelligence]
Sourcing Run
WholesaleSkuSnapshot
Candidate
Market Match
Trend Signal
Margin Calculator
Opportunity Score
Risk Signal
        ↓
[Decision Workflow]
Approve / Hold / Reject / Watchlist
        ↓
[MongPet Connector]
Local Validation
Export Package
Dry-run
Product Draft
MongPet Admin Review
        ↓
[MongPet Production]
Published Product
SupplierSku
SizeChart
FittingResult
Inventory
Order / Conversion Aggregate
        ↓ read-only / aggregate only
[Creative Growth Studio]
Creative Brief
Carousel / Feed Ad / Threads / Blog / Fitting Card / Motion Reel
        ↓
[Guardrail Center]
Product Truth
AI Disclosure
Claim Risk
SKU Ad Eligibility
UGC Consent
Brand Tone
        ↓
[Approval Queue]
Human Review
Schedule / Export / Publish
        ↓
[Performance Loop]
SNS Metrics
UTM Clicks
Fitting Starts
Pet Registrations
Fitting Completes
Add to Cart
Purchase
Return Rate
        ↓
[Learning Loop]
Sourcing Score 개선
Supplier Score 개선
Creative Hook 개선
Ad Candidate 추천
Next Week Plan
```

---

## 9. 정보 구조 IA

### 9.1 Global Shell

```text
MongPet CIG OS
├─ Home
├─ Sourcing Intelligence
├─ Creative Growth Studio
├─ Guardrail Center
├─ MongPet Connector
├─ Metrics & Learning
└─ Settings
```

### 9.2 Sourcing Intelligence IA

```text
Sourcing Intelligence
├─ Dashboard
│  ├─ Running Runs
│  ├─ Recommended Candidates
│  ├─ Need Review
│  ├─ Export Failed
│  └─ Watchlist Alerts
│
├─ Sourcing Runs
│  ├─ New Run Wizard
│  ├─ Run List
│  ├─ Run Detail
│  └─ Run Report
│
├─ Candidates
│  ├─ Candidate List
│  ├─ Candidate Detail
│  ├─ Candidate Compare
│  ├─ Recommended
│  ├─ Review Needed
│  ├─ Watchlist
│  ├─ Rejected
│  └─ Export Ready
│
├─ Market Research
│  ├─ Similar Products
│  ├─ Price Benchmark
│  ├─ Trend Explorer
│  └─ Keyword Explorer
│
└─ Sourcing Rules
   ├─ Scoring Policy
   ├─ Risk Policy
   ├─ Supplier Rules
   └─ Category Mapping
```

### 9.3 Creative Growth Studio IA

```text
Creative Growth Studio
├─ Creative Dashboard
├─ Weekly Planner
├─ Creative Briefs
├─ Generate
│  ├─ Carousel Factory
│  ├─ Feed Ad Generator
│  ├─ AI Fitting Demo Card Builder
│  ├─ Threads Generator
│  ├─ Blog Draft Generator
│  └─ Motion Reel Builder
│
├─ Approval Queue
├─ Publishing Calendar
├─ Asset Library
├─ Metrics Dashboard
└─ Creative Rules
   ├─ Brand Guide
   ├─ Tone of Voice
   ├─ Claim Rules
   ├─ AI Disclosure Rules
   ├─ Product Truth Rules
   └─ UGC Consent Rules
```

### 9.4 Guardrail Center IA

```text
Guardrail Center
├─ Product Truth Guard
├─ AI Disclosure Guard
├─ Claim Risk Guard
├─ SKU Ad Eligibility Gate
├─ UGC Consent Guard
├─ Compliance Rules
├─ Override Policy
└─ Guard Audit Log
```

### 9.5 MongPet Connector IA

```text
MongPet Connector
├─ Export Queue
├─ Dry-run Results
├─ Product Drafts
├─ Failed Imports
├─ Import History
├─ Connector Settings
└─ Import Gateway Contract
```

### 9.6 Metrics & Learning IA

```text
Metrics & Learning
├─ Sourcing KPIs
├─ Creative KPIs
├─ Product Performance
├─ Fitting Funnel
├─ Supplier Performance
├─ Return / Fit Mismatch
├─ Content to Product Attribution
└─ Weekly Recommendation
```

---

## 10. 핵심 사용자 플로우

### Flow 1. 상품 소싱에서 Product Draft까지

```text
1. 사용자가 New Sourcing Run 생성
2. 카테고리, 키워드, 가격대, 최소 마진율, 대상 채널 선택
3. 시스템이 도매 상품 수집
4. Snapshot 저장
5. 정규화/중복 제거
6. 유사 상품 가격 조사
7. 트렌드/키워드 분석
8. 마진 계산
9. Opportunity Score / Confidence / Risk 산출
10. Candidate List에서 비교
11. Candidate Detail에서 근거 확인
12. 승인/보류/반려/Watchlist 결정
13. 승인 상품 Export Package 생성
14. MongPet Local Validation
15. Dry-run 실행
16. 통과 시 Product Draft 생성
17. MongPet 운영자 최종 검수
```

### Flow 2. 승인 상품을 콘텐츠로 전환

```text
1. Product Draft 또는 Published Product가 Creative에서 사용 가능 상태가 됨
2. SKU Ad Eligibility Gate 실행
3. 상품 이미지 권리, 재고, 공급사 상태, KC, 배송 SLA 확인
4. Creative Brief 생성
5. Carousel / Feed Ad / Threads / Blog / AI Fitting Card 생성
6. Product Truth Guard 실행
7. AI Disclosure Guard 실행
8. Claim Risk Guard 실행
9. UGC Consent Guard 실행
10. QA 통과 시 Approval Queue 이동
11. 운영자가 승인/수정/반려
12. Manual Export 또는 API 예약 발행
```

### Flow 3. 성과 기반 피드백 루프

```text
1. 게시물 성과 수집
2. UTM 클릭 수집
3. AI 피팅 시작률 연결
4. 펫 등록률, 피팅 완료율, 장바구니율, 구매전환율 집계
5. 상품별 반품률과 fit mismatch rate 집계
6. 좋은 콘텐츠 Hook은 다음 Weekly Planner에 반영
7. 판매/반품 성과는 Opportunity Score와 Supplier Score 보정에 반영
8. 광고 후보와 Watchlist 재검토 후보 추천
```

---

## 11. 주요 화면 상세

## 11.1 Home Dashboard

### 목적

두 모듈의 오늘 해야 할 일을 한 화면에서 보여준다.

### 섹션

```text
- Sourcing Action Required
- Creative Action Required
- Export Failed
- QA Failed
- Top Opportunities
- Top Performing Creatives
- Fitting Funnel Snapshot
- Connector Health
```

### 핵심 질문

```text
오늘 검토해야 할 상품 후보는 무엇인가?
MongPet Export가 막힌 상품은 무엇인가?
오늘 승인해야 할 콘텐츠는 무엇인가?
AI 피팅 시작률이 높은 콘텐츠는 무엇인가?
어떤 상품/콘텐츠가 다음 액션 대상인가?
```

---

## 11.2 Sourcing Dashboard

### 목적

소싱 Run, 후보 상품, Export 상태를 요약한다.

### 주요 카드

```text
Running Runs
Recommended Candidates
Need Review
Export Failed
Watchlist Triggered
Dry-run Pass Rate
Draft Creation Success Rate
```

### 주요 액션

```text
새 Sourcing Run 만들기
추천 후보 보기
Export 실패 보기
Watchlist 보기
```

---

## 11.3 New Sourcing Run Wizard

### Step 1. Search Intent

```text
Run Name
Main Category
Keywords
Exclude Keywords
Season
Target Customer
```

### Step 2. Business Conditions

```text
Wholesale Price Range
Target Sale Price Range
Minimum Margin Rate
Minimum Stock
Expected Ad Cost
Expected Return Cost
Supplier Exclusion
```

### Step 3. Market Research Scope

```text
Naver Shopping Search 사용 여부
Naver DataLab 사용 여부
Trend Period
Internal Sales Data 사용 여부
```

### Step 4. Target Channel

```text
MongPet
CSV
SmartStore 후보
Coupang 후보
No Export
```

### Step 5. Review & Run

```text
조건 요약
예상 수집 개수
API 사용량 예상
실행 전 경고
```

---

## 11.4 Candidate List

### 목적

수백 개 후보를 빠르게 비교하고 승인/보류/반려/Watchlist 처리한다.

### 필수 컬럼

```text
Image
Product Name
Source
Supplier
Wholesale Price
Recommended Sale Price
Margin Rate
Opportunity Score
Confidence
Trend
Competition
Risks
MongPet Fit
Decision
Export Status
```

### 필수 UX

```text
테이블 중심
고정 컬럼: Image, Product Name, Score, Risk, Decision
필터: 추천만, 리스크 없음, MongPet Export 가능, 마진율 30% 이상, Confidence High, 사이즈표 있음, 이미지 품질 좋음
Bulk Action은 가능하되 Bulk Approve에는 확인 모달 필수
Risk Blocker가 있는 상품은 승인 버튼 비활성화
Confidence Low는 점수 과신 방지를 위해 설명 표시
```

---

## 11.5 Candidate Detail

### 목적

한 상품을 실제로 팔지 말지 판단할 근거를 모두 보여준다.

### 탭

```text
Overview
Pricing & Margin
Market Comparison
Trend & Keywords
Risks
Supplier
MongPet Fit
Export
Raw Source
Audit
```

### MongPet Fit 탭

```text
Pet Category Fit
Size Chart Completeness: neck/chest/back/weight
Breed Compatibility
AI Fitting Readiness
Return Risk
Required Fixes
```

### Export 탭

```text
Export Target
Dry-run Status
Missing Fields
MongPet Import Job ID
Draft Status
Last Error
Retry Action
```

---

## 11.6 MongPet Export Queue

### 목적

MongPet으로 보낼 상품의 검증/전송/실패 상태를 관리한다.

### 상태 흐름

```text
EXPORT_READY
→ DRY_RUN_REQUESTED
→ DRY_RUN_PASSED / DRY_RUN_FAILED
→ DRAFT_CREATE_REQUESTED
→ DRAFT_CREATED / DRAFT_FAILED
→ MONGPET_REVIEW_PENDING
→ PUBLISHED / REJECTED_BY_MONGPET
```

### 컬럼

```text
Candidate
Decision
Dry-run
Required Fixes
Draft Status
MongPet Job ID
Last Error
Action
```

---

## 11.7 Creative Dashboard

### 목적

오늘 해야 할 콘텐츠 업무와 위험 상태를 한눈에 보여준다.

### 섹션

```text
Today Queue
Weekly Content Status
Creative Risk Alerts
Top Performing Content
Next Recommended Actions
```

### 주요 경고

```text
AI 표시 누락
상품 왜곡 위험
SKU 광고 불가
UGC 동의 없음
금지 문구 사용
토큰 만료 예정
발행 실패
```

---

## 11.8 Weekly Planner

### 목적

주간 콘텐츠 캘린더를 자동 생성하고 승인한다.

### 입력

```text
이번 주 목표
우선 채널
우선 견종
우선 콘텐츠 축
광고 가능 상품
금지 상품
시즌 키워드
운영 리스크 메모
```

### 출력

```text
요일별 콘텐츠 계획
채널별 콘텐츠 수
콘텐츠 축 분포
AI 피팅 CTA 포함 여부
예상 작업량
위험 콘텐츠 표시
```

---

## 11.9 Creative Brief Builder

### 목적

생성 전에 AI가 무엇을 만들지 정확히 정의한다.

### 필드

```text
Objective
Channel
Format
Content Pillar
Target Breed
Target Problem
Product
Fitting Result
Key Message
CTA
Risk Level
AI Disclosure Required
Landing URL
UTM Campaign
```

### Validation

```text
Product Curation이면 productId 필수
AI Fitting Demo이면 fittingResultId 또는 demoMode 필수
Ad이면 landingUrl과 UTM 필수
Product 포함이면 SKU Eligibility 검사 필수
AI Generated이면 AI Disclosure Rule 필수
```

---

## 11.10 Carousel Factory

### 목적

인스타 캐러셀을 생성·수정·QA·승인 큐 이동까지 처리한다.

### 기능

```text
카드별 카피 생성
카드별 이미지 방향 생성
이미지 생성 또는 수동 업로드
카드 순서 변경
카피만 재생성
이미지만 재생성
전체 재생성
QA 실행
승인 큐로 보내기
```

---

## 11.11 Feed Ad Generator

### 목적

광고용 피드 이미지와 카피 variant를 생성한다.

### 필수 Gate

```text
상품 포함 광고는 SKU Ad Eligibility Gate를 먼저 통과해야 한다.
Unknown 또는 Ineligible이면 구매전환 광고 생성 버튼을 비활성화한다.
```

### Variant 전략

```text
문제 제기형
AI 피팅 체험형
견종별 팁형
상품 큐레이션형
```

---

## 11.12 AI Fitting Demo Card Builder

### 목적

AI 피팅 결과를 소비자용 콘텐츠 카드로 변환한다.

### 입력

```text
상품
견종
피팅 결과 또는 demo mode
추천 사이즈
주의 축
confidence
```

### 출력

```text
Instagram Feed Card
Story Card
3장 Carousel
Threads 설명글
Ad Copy
```

### 주의

```text
AI 피팅 결과는 구매 전 참고용으로 표시한다.
실제 착용감 보장 표현을 금지한다.
고객/반려견 사진 사용 시 UGC 동의 필수.
```

---

## 11.13 Approval Queue

### 목적

AI가 만든 콘텐츠를 사람이 검수하고 승인/반려/수정 요청한다.

### 필터

```text
All
QA Passed
QA Failed
AI Disclosure Required
Product Truth Warning
SKU Ineligible
UGC Consent Missing
Ready to Schedule
Ad Candidate
```

### 액션

```text
Approve
Reject
Request Revision
Regenerate Copy
Regenerate Image
Run QA Again
Schedule
Export
```

### Override 정책

```text
QA FAIL은 기본 승인 불가.
Owner/Admin만 사유 입력 후 override 가능.
Override는 Audit Log 필수.
```

---

## 11.14 Metrics Dashboard

### 목적

콘텐츠 성과와 상품 성과를 함께 본다.

### 지표

```text
Reach
Impressions
Saves
Shares
Clicks
Fitting Starts
Pet Registrations
Fitting Completes
Add to Cart
Purchase
Revenue
Return Rate
Fit Mismatch Rate
```

### 핵심 분석

```text
콘텐츠 축별 AI 피팅 시작률
채널별 저장률
견종별 반응
Hook별 클릭률
CTA별 전환율
상품별 콘텐츠 성과
Sourcing Candidate별 판매/반품 성과
```

---

## 12. 핵심 컴포넌트

### Sourcing 컴포넌트

```text
ScoreBadge
ConfidenceBadge
RiskChip
MarginCell
SourceTag
ChannelTag
DecisionButtonGroup
ExportStatusBadge
DataCoverageBar
EvidenceDrawer
FixRequiredPanel
ProductImageGallery
ComparisonTable
JobProgress
```

### Creative 컴포넌트

```text
CreativePreviewCard
MobilePostPreview
CarouselPreview
ApprovalActionBar
RiskBadge
StatusBadge
QACheckList
ProductTruthPanel
AIDisclosureBadge
SKUEligibilityPanel
ClaimRiskPanel
UgcConsentPanel
MetricCard
FunnelMetricCard
ContentCalendar
BriefSummaryCard
PromptViewer
VersionHistory
UTMBox
ChannelAccountCard
AssetGrid
RuleEditor
```

### Shared 컴포넌트

```text
AuditLogTable
RolePermissionMatrix
RuleVersionHistory
OverrideReasonModal
BlockingErrorPanel
ConnectorHealthCard
ApiCredentialCard
```

---

## 13. Guardrail 설계

## 13.1 Product Truth Guard

목적:

```text
AI 이미지나 광고 소재가 실제 상품과 다르게 보이지 않도록 검사한다.
```

검사 항목:

```text
색상 일치
패턴 일치
소재/형태 일치
없는 후드/리본/장식 생성 여부
민소매가 긴팔처럼 변형 여부
실제 착용컷처럼 오인될 가능성
상세페이지 이미지와 충돌 여부
```

결과:

```text
PASS: 게시 가능
WARNING: 수정 또는 표시 필요
FAIL: 승인 불가
```

---

## 13.2 AI Disclosure Guard

목적:

```text
AI 생성 이미지/영상/피팅 예시에는 필요한 표시를 자동 삽입한다.
```

예시 문구:

```text
AI 생성 이미지 · AI 피팅 예시
본 이미지는 AI로 생성된 예시 이미지입니다.
실제 상품 상세와 사이즈 정보는 상세페이지를 확인해 주세요.
```

---

## 13.3 Claim Risk Guard

금지 표현:

```text
100% 맞아요
무조건 맞아요
반품 걱정 끝
사이즈 실패 없음
AI가 정확히 보장
수의사가 추천
전문가 인증
당일 배송 보장
최저가 보장
```

권장 표현:

```text
구매 전 핏 확인을 도와드립니다
사이즈 선택을 도와드립니다
실측값과 상품 사이즈표를 기준으로 추천합니다
AI 피팅 결과는 구매 전 참고용입니다
```

---

## 13.4 SKU Ad Eligibility Gate

검사 항목:

```text
상품 승인 완료
SupplierSku 매핑 존재
재고/발주 가능성 확인
공급사 API 상태 정상
KC 필요 시 검수 완료
상품 이미지 사용권 확인
반품률 과다 아님
배송 SLA 정상
AI 피팅 가능 또는 피팅 자산 존재
```

결과:

```text
Eligible
Warning
Ineligible
Unknown
```

원칙:

```text
Unknown 또는 Ineligible이면 구매전환 광고 생성 불가.
```

---

## 13.5 UGC Consent Guard

```text
고객 또는 반려견 사진이 포함된 콘텐츠는 마케팅 활용 동의가 있어야 한다.
동의 없으면 export/게시 불가.
AI 학습 동의와 마케팅 활용 동의는 분리한다.
```

---

## 14. 데이터 모델 요약

### 14.1 Sourcing

```text
SourcingRun
WholesaleSkuSnapshot
SourcingCandidate
OpportunityScore
RiskSignal
MarketProductMatch
TrendSignal
Decision
ExportJob
WatchlistItem
AuditLog
```

### 14.2 Creative

```text
CreativeBrandGuide
CreativeBrief
CreativePrompt
CreativeAsset
CreativeComplianceCheck
ProductTruthCheck
SkuAdEligibility
CreativeApproval
ChannelAccount
CreativePost
CreativeMetric
CreativeExperiment
UgcUsageConsent
CreativeCostLog
CreativeGenerationJob
```

### 14.3 Shared

```text
Workspace
User
Role
Permission
RuleSet
RuleVersion
GuardResult
OverrideLog
ConnectorCredential
NotificationRule
```

---

## 15. API 설계 요약

### 15.1 Sourcing API

```text
POST   /api/sourcing-runs
GET    /api/sourcing-runs
GET    /api/sourcing-runs/:id
POST   /api/sourcing-runs/:id/cancel
POST   /api/sourcing-runs/:id/retry
GET    /api/sourcing-runs/:id/progress
GET    /api/sourcing-runs/:id/summary

GET    /api/candidates
GET    /api/candidates/:id
POST   /api/candidates/:id/approve
POST   /api/candidates/:id/hold
POST   /api/candidates/:id/reject
POST   /api/candidates/:id/watchlist
POST   /api/candidates/bulk-action
GET    /api/candidates/:id/market-matches
GET    /api/candidates/:id/risks
GET    /api/candidates/:id/score
GET    /api/candidates/:id/audit
```

### 15.2 MongPet Connector API

```text
POST   /api/export/mongpet/dry-run
POST   /api/export/mongpet/create-draft
GET    /api/export/jobs
GET    /api/export/jobs/:id
POST   /api/export/jobs/:id/retry
POST   /api/export/jobs/:id/cancel
GET    /api/export/jobs/:id/errors
```

### 15.3 Creative API

```text
GET    /admin/creative/briefs
POST   /admin/creative/briefs
GET    /admin/creative/briefs/:id
PATCH  /admin/creative/briefs/:id
DELETE /admin/creative/briefs/:id

POST   /admin/creative/generate/carousel
POST   /admin/creative/generate/feed-ad
POST   /admin/creative/generate/fitting-card
POST   /admin/creative/generate/threads
POST   /admin/creative/generate/blog
POST   /admin/creative/generate/motion-reel

POST   /admin/creative/assets/:id/qa
POST   /admin/creative/assets/:id/product-truth-check
POST   /admin/creative/assets/:id/claim-check
POST   /admin/creative/assets/:id/ai-disclosure-check

GET    /admin/creative/approval-queue
POST   /admin/creative/assets/:id/approve
POST   /admin/creative/assets/:id/reject
POST   /admin/creative/assets/:id/request-revision

POST   /admin/creative/posts/schedule
POST   /admin/creative/posts/publish
POST   /admin/creative/posts/export
GET    /admin/creative/posts/:id/status

GET    /admin/creative/metrics/overview
GET    /admin/creative/metrics/posts
POST   /admin/creative/metrics/import
POST   /admin/creative/metrics/sync
```

---

## 16. MVP 범위

### 16.1 Phase 0 — 계약/데이터/규칙 검증

```text
도매매 API 확인
오너클랜 API 확인
네이버 API 사용 범위 확인
MongPet Import Gateway 계약 확정
상품 이미지 사용권 정책 확정
AI 표시 정책 확정
고객/반려견 사진 마케팅 동의 정책 확정
점수 산식 v1 확정
Claim Rules 작성
Product Truth Rules 작성
```

### 16.2 Phase 1 — Sourcing Intelligence MVP

```text
로그인/RBAC 기본
Sourcing Dashboard
New Sourcing Run
도매 상품 수집 adapter 기본
Snapshot 저장
Candidate List
Candidate Detail
마진 계산
Opportunity Score v1
Risk Analyzer v1
승인/보류/반려/Watchlist
MongPet Export Package
MongPet Dry-run
Product Draft 생성
Export Queue
Audit Log
```

### 16.3 Phase 2 — Creative Growth Studio MVP

```text
Brand Guide
Claim Rules
Creative Brief Builder
Carousel Factory
Feed Ad Generator
AI Fitting Demo Card Builder
Product Truth Guard
AI Disclosure Guard
SKU Ad Eligibility Gate
Approval Queue
Manual Export
Weekly Planner 기본
```

### 16.4 Phase 3 — Metrics & Learning Loop

```text
UTM 관리
Creative Metrics Import
AI Fitting Start 연결
Product Performance Aggregates
Sourcing Feedback Loop
Ad Candidate Recommendation
Weekly Report
```

### 16.5 Phase 4 — API 발행/고도화

```text
Instagram API
Threads API
Publishing Calendar 자동 예약
Motion Reel Builder
Meta Ads Draft 후보
```

---

## 17. 성공 기준

### 17.1 Sourcing

```text
사용자가 카테고리 입력 후 Run 실행 가능
도매 상품 후보 수집 가능
추천 점수와 마진 표시 가능
후보 상세에서 추천 이유와 리스크 확인 가능
상품 승인/보류/반려 가능
승인 상품을 MongPet Dry-run에 보낼 수 있음
Dry-run 통과 상품은 Product Draft로 생성됨
실패 사유가 사용자가 수정 가능한 문장으로 표시됨
```

### 17.2 Creative

```text
주간 콘텐츠 초안 20개 이상 생성
인스타 캐러셀 3개 이상 생성
Threads 글 10개 이상 생성
광고용 피드 이미지 3개 이상 생성
AI 표시 누락 0건
상품 왜곡 FAIL 게시 0건
금지 문구 게시 0건
UGC 동의 없는 사진 사용 0건
SKU 광고 불가 상품 광고 0건
콘텐츠별 AI 피팅 시작률 측정 가능
```

### 17.3 Integrated Loop

```text
승인 상품 → 콘텐츠 생성까지 연결 가능
콘텐츠 성과 → 상품/소싱 점수 개선 후보로 연결 가능
반품률/fit mismatch → MongPet Fit Score 보정 가능
저장률 높은 콘텐츠 → 광고 후보 추천 가능
```

---

## 18. 구현 전 필수 결정 사항

```text
1. 1차 대상 카테고리는 펫 의류만인가, 일반 펫 용품도 포함인가?
2. 1차 도매 소스는 도매매/오너클랜만인가?
3. MongPet Import Gateway 스키마는 확정되었는가?
4. 도매 공급사 이미지의 SNS/광고 사용권은 확인되었는가?
5. AI 생성 이미지 표시는 모든 AI 착용/피팅 예시에 적용할 것인가?
6. 초기 발행은 수동 Export인가, 공식 API 예약 발행인가?
7. 광고 가능 SKU 기준은 Product/Supplier/Inventory/KC/ImageRights 기준으로 확정되었는가?
8. QA FAIL 콘텐츠 override 권한자는 Owner/Admin으로 제한할 것인가?
9. 성과 지표 1순위는 AI 피팅 시작률로 확정할 것인가?
10. External Sourcing의 장기 SaaS화 가능성을 열어둘 것인가?
```

권장 답변:

```text
1. 1차는 펫 종합 (의류 P0 + 사료/간식/케어 P1 + 하우스/헬스/장난감 P2 = 10 카테고리).
   ─ R37 (2026-05-27, 사장 명시 옵션 a) — 이전 "펫 의류 중심" 정책 변경.
   ─ ProductKindCode SSoT: APPAREL/HARNESS/LEASH/ACCESSORY/FOOD/TREAT/CARE/HOUSE/HEALTH/TOY 10종.
   ─ petshop SSoT 측 ProductKindCode 확장 별 PR 합의 의제 영속 (R29 "petshop SSoT" 정합).
2. 1차는 도매매/오너클랜 중심, 온채널은 참고/후순위.
3. Dry-run / Product Draft 계약 먼저 확정.
4. 권리 불명확 SKU는 광고 금지.
5. AI 착용/피팅/생성 이미지는 표시.
6. MVP는 수동 Export, 이후 Instagram/Threads API.
7. SKU Ad Eligibility Gate로 통제.
8. Owner/Admin만 override, 사유와 Audit Log 필수.
9. AI 피팅 시작률 1순위.
10. 구조는 범용 Sourcing Engine + MongPet Connector로 유지.
```

---

## 19. 최종 권고

두 프로젝트는 **각각의 프로젝트로 완전히 따로 만들기보다 하나의 상위 프로젝트로 묶는 게 맞다.**  
하지만 잘못 합치면 오히려 복잡해진다.

따라서 최종 구조는 다음이다.

```text
하나의 프로젝트: MongPet Commerce Intelligence & Growth OS
두 개의 핵심 모듈:
- Sourcing Intelligence
- Creative Growth Studio
공유 계층:
- Guardrail Center
- Approval / Audit / RBAC
- MongPet Connector
- Metrics & Learning Loop
MongPet Production:
- 별도 유지
- Draft/API/read-only/aggregate metrics로만 연결
```

이 구조가 가장 현실적이다.

이유:

```text
상품을 고르는 일과 콘텐츠를 만드는 일은 다르다.
하지만 MongPet에서는 결국 같은 Growth loop 안에서 움직인다.
소싱에서 고른 상품이 콘텐츠와 광고의 재료가 되고,
콘텐츠 성과와 판매/반품 데이터가 다시 소싱 점수와 광고 가능성 판단으로 돌아온다.
```

---

# 부록 A. 원문 전체 보존

아래 부록은 업로드된 MD 파일들의 원문을 보존하기 위한 섹션이다.  
통합 설계 본문은 위에 정리했고, 원문 내용은 누락 방지를 위해 그대로 이어붙였다.



---

# 원문 부록 — MongPet_External_Sourcing_Project_Ultra_PRD_UIUX_v1.md

<!-- SOURCE_ORIGINAL_START: MongPet_External_Sourcing_Project_Ultra_PRD_UIUX_v1.md -->


# MongPet 외부 소싱 프로젝트 통합 기획서 v2.0

> 문서 목적: 외부 소싱 프로젝트를 실제 구현 직전 수준으로 정의한다. 이 문서는 PRD, IA, UI/UX 설계, Claude 디자인용 프롬프트, 시스템 아키텍처, 데이터 모델, API 계약, 운영 정책, 보안, 리스크, 테스트 계획을 하나로 통합한다.  
> 기준일: 2026-05-22  
> 작성 범위: 코드 구현 전 단계까지의 전체 기획/설계  
> 핵심 결론: 외부 프로젝트는 MongPet 본체가 아니라 **상품 소싱·시장조사·상품 판단 엔진**이다. MongPet은 이 프로젝트의 여러 Export Channel 중 하나로 취급한다.  
> 중요한 전제: 이 문서는 개발 구현을 바로 시작하기 위한 기준 문서이지만, 도매매·오너클랜·네이버·쿠팡·기타 외부 API는 실제 계정, 계약, 약관, 호출 제한, 데이터 사용 범위를 반드시 별도 검증해야 한다.

---

## 0. 최종 결론

외부 소싱 프로젝트는 `MongPet Production` 내부에 넣는 기능이 아니라 별도 프로젝트로 분리해야 한다.

올바른 구조는 다음과 같다.

```text
External Sourcing Project
= 도매 상품 수집 + 시장 조사 + 트렌드 분석 + 마진 계산 + 상품 점수화 + 사용자의 최종 결정 + 채널별 Export

MongPet Production
= 실제 고객 노출 + 상품 카탈로그 + AI 피팅 + 주문/결제 + 발주 + 송장 + 정산 + CS/반품

MongPet Connector
= 외부 프로젝트에서 승인한 상품을 MongPet Product Draft로 안전하게 보내는 연결 계층
```

즉, 외부 프로젝트의 역할은 다음이다.

```text
좋은 상품을 찾는다.
왜 좋은지 근거를 만든다.
팔면 안 되는 상품을 걸러낸다.
사용자가 최종 결정을 하게 돕는다.
승인된 상품을 MongPet 또는 다른 판매 채널로 보낼 수 있는 패키지로 만든다.
```

반대로 외부 프로젝트가 하면 안 되는 일은 다음이다.

```text
MongPet 프로덕션 DB 직접 접근
MongPet 고객 개인정보 저장
결제/주문/정산/CS 처리
외부 쇼핑몰 무단 크롤링
외부 승인 즉시 MongPet 판매중 상품 자동 게시
검증 없는 자동 가격 변경
검증 없는 자동 상품 등록
```

초기 자동화 수준은 아래가 가장 안전하다.

```text
외부 프로젝트에서 상품 소싱
→ 사용자가 최종 승인
→ MongPet Dry-run 검증
→ MongPet Product Draft 자동 생성
→ MongPet 운영자센터에서 최종 검수
→ 1클릭 게시
→ 고객에게 노출
```

나중에 데이터와 검증 체계가 안정되면 일부 조건을 만족하는 상품만 자동 게시를 허용할 수 있다. 하지만 1차 버전에서 외부 프로젝트가 MongPet 프로덕션에 직접 판매중 상품을 생성하는 구조는 비추천이다.

---

## 1. 문서 사용 방법

이 문서는 네 가지 대상자가 함께 볼 수 있도록 설계되었다.

| 대상 | 이 문서에서 봐야 할 부분 |
|---|---|
| 대표/기획자 | 0~8장, 15~19장, 26~30장 |
| 디자이너/Claude 디자인 작업자 | 9~14장, 31장 |
| 프론트엔드 개발자 | 9~14장, 20~23장, 27장 |
| 백엔드 개발자 | 15~25장, 27~29장 |
| QA/운영자 | 26~30장 |

이 문서는 코드 구현 문서가 아니다. 다만 코드 구현 전 다음이 모두 정해진 상태를 목표로 한다.

```text
무엇을 만들지
왜 만들지
누가 쓰는지
어떤 화면이 필요한지
어떤 데이터가 필요한지
어떤 API가 필요한지
어떤 점수와 판단 기준을 쓸지
어떤 리스크를 막아야 하는지
어떤 실패 케이스가 있는지
MongPet과 어떻게 연결할지
Claude 디자인 산출물은 어떤 기준으로 뽑을지
```

---

## 2. 프로젝트 정의

### 2.1 프로젝트명 후보

| 후보 | 장점 | 단점 | 판단 |
|---|---|---|---|
| MongPet Sourcing Engine | MongPet 연계가 명확함 | 범용 SaaS 확장성이 약해 보임 | 내부용 이름으로 적합 |
| Product Sourcing Engine | 범용성이 좋음 | 브랜드성이 약함 | 추천 |
| Commerce Opportunity Engine | 상품 기회 발굴 느낌이 좋음 | 다소 추상적 | 장기 SaaS명 후보 |
| Wholesale Intelligence OS | 도매 분석 강조 | 이름이 길고 무거움 | B2B 도구 느낌 |
| Sourcing OS | 간결하고 확장 가능 | 기능이 넓어 보일 수 있음 | 장기 브랜드 후보 |

이 문서에서는 임시로 `External Sourcing Engine`이라고 부른다.

### 2.2 한 줄 정의

`External Sourcing Engine`은 도매 상품과 시장 데이터를 결합해 판매 가능성이 높은 상품 후보를 발굴하고, 마진·경쟁·트렌드·공급사·리스크·채널 적합성을 점수화해 사용자가 상품 소싱 결정을 빠르고 근거 있게 내릴 수 있도록 돕는 웹 기반 상품 의사결정 시스템이다.

### 2.3 핵심 사용 목적

```text
도매 상품을 빠르게 찾는다.
시장에서 이미 비슷한 상품이 어떻게 팔리고 있는지 확인한다.
대략적인 판매가와 마진을 계산한다.
경쟁이 너무 심한 상품을 피한다.
트렌드가 죽은 상품을 피한다.
공급사/재고/배송/정책 리스크를 사전에 본다.
MongPet에 올릴 만한 상품인지 판단한다.
최종 승인한 상품을 MongPet Product Draft로 보낸다.
```

### 2.4 해결하려는 문제

| 문제 | 현재 방식의 한계 | 시스템으로 해결할 방법 |
|---|---|---|
| 도매 상품이 너무 많다 | 사람이 도매몰을 일일이 검색해야 함 | 도매 API/수집기로 후보 자동 수집 |
| 실제로 팔릴지 판단이 어렵다 | 감으로 고름 | 유사 상품, 가격, 리뷰, 트렌드, 경쟁 강도 기반 점수화 |
| 가격 비교가 번거롭다 | 여러 쇼핑몰을 수동 검색 | 허용된 API/공개 데이터 기반 시장 가격 비교 |
| 마진 계산이 누락된다 | 도매가만 보고 판단 | 배송비, 수수료, 광고비, 반품 비용까지 반영 |
| 상품 리스크가 늦게 발견된다 | 등록 직전 또는 판매 후 발견 | KC, 사이즈표, 이미지, 재고, 공급사 리스크를 사전 체크 |
| 좋은 후보와 나쁜 후보가 섞인다 | 운영자가 전체를 검토해야 함 | 추천/보류/제외/Watchlist 상태로 분류 |
| 승인 후 등록까지 끊긴다 | 선택한 상품을 다시 수동 등록 | Export Package 생성, MongPet Draft 자동 생성 |
| 결정 근거가 남지 않는다 | 나중에 왜 선택했는지 모름 | Recommendation Snapshot/Audit 저장 |
| 결과가 학습되지 않는다 | 팔린 결과가 다음 소싱에 반영되지 않음 | MongPet 성과 피드백 루프 연결 |

### 2.5 이 프로젝트의 본질

이 프로젝트는 단순한 `상품 검색기`가 아니다.

이 프로젝트의 본질은 다음이다.

```text
상품 의사결정 보조 시스템
```

따라서 가장 중요한 것은 검색 결과가 많은 것이 아니라, 사용자가 다음 결정을 빠르게 할 수 있는 것이다.

```text
이 상품을 승인할 것인가?
보류할 것인가?
거절할 것인가?
가격을 추적할 것인가?
MongPet으로 보낼 것인가?
다른 채널로 보낼 것인가?
```

---

## 3. 전략적 구조 판단

### 3.1 MongPet 전용으로 만들지, 범용으로 만들지

객관적으로는 `범용 Sourcing Engine + MongPet Connector`가 맞다.

| 구조 | 장점 | 단점 | 최종 판단 |
|---|---|---|---|
| MongPet 전용 소싱 도구 | 빠르게 만들 수 있음, 펫 의류 특화가 쉬움 | 일반 상품/타 채널 확장이 어려움 | 단기 내부 도구라면 가능 |
| 범용 소싱 엔진 + MongPet Connector | 장기 확장성 좋음, SaaS화 가능, 채널 확장 가능 | 초기 구조가 조금 복잡함 | 추천 |
| MongPet 본체 내부 기능 | 연결은 쉬움 | 프로덕션 복잡도/장애 리스크 커짐 | 비추천 |

추천 구조는 다음이다.

```text
Core Sourcing Engine
├─ Wholesale Collector
├─ Market Research Collector
├─ Trend Analyzer
├─ Similar Product Matcher
├─ Margin Calculator
├─ Opportunity Scoring Engine
├─ Risk Analyzer
├─ Decision Workflow
├─ Report Builder
└─ Channel Connectors
   ├─ MongPet Connector
   ├─ CSV Export
   ├─ SmartStore Connector 후보
   ├─ Coupang Connector 후보
   └─ Custom API Connector 후보
```

### 3.2 MongPet Connector의 역할

MongPet Connector는 외부 프로젝트와 MongPet 프로덕션 사이의 안전한 연결 계층이다.

MongPet Connector가 해야 하는 일은 다음이다.

```text
MongPet에 보낼 수 있는 상품인지 사전 검증한다.
MongPet 전용 필수 필드를 채운다.
MongPet Dry-run API를 호출한다.
오류가 있으면 사용자에게 수정할 항목을 보여준다.
통과하면 Product Draft 생성 API를 호출한다.
MongPet Import Job 상태를 추적한다.
MongPet에서 반려된 이유를 다시 받아 저장한다.
```

MongPet Connector가 하면 안 되는 일은 다음이다.

```text
MongPet DB 직접 insert/update
MongPet 고객 개인정보 접근
MongPet 주문/결제/정산 처리
MongPet 운영자 권한 우회
검증 없이 바로 판매중 게시
```

### 3.3 왜 Product Draft 방식이어야 하는가

외부 프로젝트에서 승인한 상품은 `판매할 만한 상품`이지, `MongPet 프로덕션에 즉시 노출해도 되는 상품`은 아니다.

두 판단은 다르다.

| 판단 | 의미 | 담당 시스템 |
|---|---|---|
| 소싱 승인 | 이 상품은 시장성/마진/트렌드상 검토 가치가 있다 | 외부 프로젝트 |
| 판매 게시 승인 | 이 상품은 MongPet 고객에게 노출해도 안전하다 | MongPet |

따라서 초기 구조는 다음이어야 한다.

```text
Sourcing Decision APPROVED
→ Export Package CREATED
→ MongPet Dry-run PASSED
→ Product Draft CREATED
→ MongPet Admin Review
→ PUBLISHED
```

---

## 4. 프로젝트 범위

### 4.1 반드시 포함할 범위

| 영역 | 기능 | 설명 |
|---|---|---|
| 도매 상품 수집 | 도매매/오너클랜 상품 수집 | API 또는 허용된 데이터 방식으로 상품 후보 수집 |
| 원본 스냅샷 | 상품 원본 저장 | 도매가, 옵션, 재고, 이미지, 공급사, 상세 정보 저장 |
| 검색 조건 | 카테고리/키워드/가격/마진 조건 | 사용자가 조건을 넣어 Run 생성 |
| 시장 가격 비교 | 유사 상품 가격대 분석 | 네이버쇼핑 등 허용된 데이터 기반 비교 |
| 트렌드 분석 | 검색/쇼핑 클릭 추이 | 시즌성, 상승 키워드, 카테고리 추이 확인 |
| 경쟁 강도 | 유사 상품 수/상위 상품 분석 | 경쟁이 너무 심한지 판단 |
| 마진 계산 | 예상 판매가/순마진 계산 | 도매가, 배송비, 수수료, 광고비, 반품비 반영 |
| 점수화 | Opportunity Score | 판매 가능성 점수와 confidence 제공 |
| 리스크 분석 | Risk Signals | 품절, 낮은 마진, 이미지 저품질, KC, 사이즈표 등 |
| 결정 워크플로우 | 승인/보류/반려/Watchlist | 사용자의 최종 선택 관리 |
| 리포트 | 카테고리/Run 리포트 | 의사결정용 요약 문서 |
| Export | MongPet/CSV Export | 승인 상품을 외부 채널로 보낼 수 있게 함 |
| Audit | 결정/점수/수정 로그 | 왜 선택했는지 추적 가능하게 함 |

### 4.2 1차 MVP에서 제외할 범위

| 제외 기능 | 이유 |
|---|---|
| 외부 승인 즉시 MongPet 프로덕션 게시 | 검수 리스크 큼 |
| 외부 프로젝트의 MongPet DB 직접 접근 | 보안/무결성 리스크 |
| 외부 쇼핑몰 무단 크롤링 | 정책/법적/차단 리스크 |
| 실제 판매량 단정 | 대부분 외부에서 정확히 알 수 없음 |
| 자동 광고 집행 | 별도 프로젝트급 기능 |
| 자동 가격 변경 | 고객 신뢰/마진/프로모션 리스크 |
| 자동 주문 처리 | MongPet 본체 영역 |
| 자동 CS/반품 처리 | MongPet 본체 영역 |
| 자동 정산 지급 | MongPet 본체 영역 |
| 복잡한 ML 수요예측 모델 | 초기 데이터 부족, 설명 가능성 낮음 |

### 4.3 나중에 확장 가능한 범위

| 확장 기능 | 조건 |
|---|---|
| 조건부 자동 게시 | 검증 정확도와 공급사 신뢰도가 충분히 쌓인 뒤 |
| 스마트스토어 Export | 네이버 커머스API 계약/정책 검증 후 |
| 쿠팡 Export | 쿠팡 Open API 계약/정책 검증 후 |
| 다중 채널 점수화 | 채널별 수수료/경쟁/정책 데이터 확보 후 |
| 자동 가격 추적 | 안정적 시장 데이터 수집 후 |
| 판매 성과 기반 추천 보정 | 충분한 판매/반품 데이터 누적 후 |
| SaaS 워크스페이스/구독 기능 | 내부 도구 검증 후 |

---

## 5. 사용자와 권한

### 5.1 사용자 유형

| 사용자 | 역할 | 주요 행동 |
|---|---|---|
| Owner | 최종 의사결정자 | Run 생성, 상품 승인, MongPet Export 승인 |
| Sourcing Manager | 상품 소싱 담당자 | 후보 검토, 보류/반려, Watchlist 관리 |
| Operator | 등록 준비 담당자 | 상품명/가격/옵션/이미지 검토, Export Package 보완 |
| Analyst | 분석 담당자 | 리포트 확인, 점수 산식 개선 제안 |
| Admin | 시스템 관리자 | API 키, 채널, 권한, 정책 설정 |
| Read-only Viewer | 조회자 | 리포트/후보 목록만 확인 |

### 5.2 권한 매트릭스

| 기능 | Owner | Sourcing Manager | Operator | Analyst | Admin | Viewer |
|---|---:|---:|---:|---:|---:|---:|
| Run 생성 | O | O | △ | △ | O | X |
| 후보 조회 | O | O | O | O | O | O |
| 후보 승인 | O | △ | X | X | O | X |
| 후보 반려 | O | O | △ | X | O | X |
| Watchlist 추가 | O | O | O | △ | O | X |
| 점수 산식 설정 | △ | X | X | O | O | X |
| API 키 설정 | X | X | X | X | O | X |
| MongPet Export | O | △ | △ | X | O | X |
| 자동 게시 정책 설정 | O | X | X | X | O | X |
| Audit Log 조회 | O | X | X | △ | O | X |

범례:

```text
O = 가능
△ = 정책에 따라 가능
X = 불가
```

### 5.3 권한 관련 원칙

```text
상품 승인과 MongPet Export는 분리한다.
MongPet Export는 2단계 확인을 둔다.
자동 게시 정책은 Owner/Admin만 변경 가능하다.
API Credential은 Admin만 접근한다.
일반 사용자는 secret 값을 볼 수 없다.
모든 결정은 Audit Log에 저장한다.
```

---

## 6. 핵심 사용자 흐름

### 6.1 기본 소싱 흐름

```text
1. 사용자가 새 Sourcing Run 생성
2. 카테고리, 키워드, 가격대, 마진 조건, 판매 채널 선택
3. 시스템이 도매 상품 수집
4. 시스템이 원본 상품을 정규화하고 중복을 제거
5. 시스템이 유사 상품과 시장 가격을 조사
6. 시스템이 트렌드/키워드 데이터를 수집
7. 시스템이 마진과 리스크를 계산
8. 시스템이 Opportunity Score와 Confidence를 생성
9. 추천/보류/제외 후보 목록 제공
10. 사용자가 후보 상세 확인
11. 사용자가 승인/보류/반려/Watchlist 선택
12. 승인 상품은 Export 준비 상태가 됨
```

### 6.2 MongPet Export 흐름

```text
1. 사용자가 승인 상품에서 “MongPet으로 보내기” 선택
2. 시스템이 MongPet 전용 필드 검증
3. 부족한 필드를 사용자에게 표시
4. 사용자가 필드 보완
5. 시스템이 MongPet Dry-run API 호출
6. MongPet이 검증 결과 반환
7. 오류가 있으면 수정 큐로 이동
8. 통과하면 Product Draft 생성 API 호출
9. MongPet Import Job ID 저장
10. 상태가 DRAFT_CREATED로 변경
11. MongPet 운영자센터에서 최종 게시
```

### 6.3 Watchlist 흐름

```text
1. 사용자가 후보 상품을 Watchlist에 추가
2. 추적 조건 설정
   - 가격 하락
   - 재고 증가
   - 키워드 상승
   - 경쟁 상품 감소
   - 공급사 점수 개선
3. 시스템이 주기적으로 데이터 업데이트
4. 조건 충족 시 알림 생성
5. 사용자가 재검토
6. 승인/반려/계속 추적 결정
```

### 6.4 반려 흐름

```text
1. 사용자가 후보를 반려
2. 반려 사유 선택
3. 필요 시 메모 작성
4. 동일 상품/유사 상품 재추천 방지 정책 적용
5. 반려 사유가 점수 산식 개선 데이터로 저장
```

반려 사유 예시:

```text
마진 부족
경쟁 과다
이미지 품질 낮음
상품명/상세 정보 부실
KC/표시사항 리스크
사이즈표 불충분
공급사 불안정
재고 부족
배송비 과다
MongPet 카테고리에 부적합
중복 상품
브랜드 톤과 맞지 않음
```

---

## 7. 정보 구조 IA

### 7.1 1차 IA

```text
Dashboard
├─ Overview
├─ Recent Runs
├─ Top Opportunities
├─ Alerts
└─ Export Status

Sourcing Runs
├─ New Run
├─ Run List
├─ Run Detail
├─ Candidate List
└─ Candidate Detail

Candidates
├─ Recommended
├─ Review Needed
├─ Watchlist
├─ Rejected
└─ Export Ready

Market Research
├─ Trend Explorer
├─ Keyword Explorer
├─ Similar Products
└─ Price Benchmark

MongPet Export
├─ Export Queue
├─ Dry-run Results
├─ Draft Created
├─ Failed Imports
└─ Export History

Reports
├─ Run Report
├─ Category Report
├─ Supplier Report
├─ Trend Report
└─ Export Report

Settings
├─ Workspace
├─ Users & Roles
├─ API Credentials
├─ Data Sources
├─ Scoring Policy
├─ Risk Policy
├─ Channel Connectors
├─ Notification Rules
└─ Audit Logs
```

### 7.2 메뉴 우선순위

1차 MVP에서는 메뉴를 너무 많이 보여주면 안 된다. 아래 6개만 1차 네비게이션으로 둔다.

```text
Dashboard
Sourcing Runs
Candidates
Watchlist
MongPet Export
Settings
```

`Market Research`와 `Reports`는 초기에는 Run Detail 안의 탭으로 넣어도 충분하다.

---

## 8. UX 원칙

### 8.1 핵심 UX 원칙

| 원칙 | 설명 |
|---|---|
| 결정 중심 | 사용자가 결국 승인/보류/반려를 빠르게 하도록 설계 |
| 근거 중심 | 점수만 보여주지 말고 왜 그런 점수인지 표시 |
| 리스크 우선 | 추천 이유보다 위험 요소를 더 눈에 띄게 표시 |
| 신뢰도 표시 | 데이터 부족 시 확신하지 않고 Confidence를 낮게 표시 |
| 비교 가능성 | 후보 간 가격/마진/경쟁/리스크를 쉽게 비교 |
| 수정 가능성 | Export 전 부족한 필드를 바로 보완 가능하게 함 |
| 추적 가능성 | 왜 추천했고 왜 승인했는지 로그로 남김 |
| 채널 분리 | MongPet용 판단과 일반 채널 판단을 섞지 않음 |

### 8.2 좋지 않은 UX 방향

```text
점수만 크게 보여주고 근거가 없는 화면
추천 상품만 나열하고 리스크가 숨겨진 화면
외부 판매량을 실제처럼 단정하는 화면
승인과 게시를 한 버튼에 묶는 화면
MongPet Export 실패 사유를 기술 에러로만 보여주는 화면
모든 상품을 카드형으로만 보여줘 비교가 어려운 화면
도매 원본/시장 비교/마진 계산이 서로 분리되어 맥락이 끊기는 화면
```

### 8.3 좋은 UX 방향

```text
리스트에서는 비교가 쉽도록 테이블 중심
상세에서는 판단 근거를 탭과 카드로 구조화
추천/주의/차단 사유를 색상과 레이블로 분리
Confidence와 Data Coverage를 명확히 표시
Export 전 필수 누락 항목을 체크리스트로 표시
실패 사유는 사용자가 바로 수정할 수 있는 문장으로 표시
```

---

## 9. UI/UX 상세 설계

### 9.1 공통 레이아웃

#### Desktop Layout

```text
┌─────────────────────────────────────────────────────────────┐
│ Top Bar: Workspace / Search / Notifications / User          │
├───────────────┬─────────────────────────────────────────────┤
│ Sidebar       │ Main Content                                │
│               │                                             │
│ Dashboard     │ Page Header                                 │
│ Runs          │ Filters / Actions                           │
│ Candidates    │ Primary Content                             │
│ Watchlist     │ Secondary Panels                            │
│ MongPet Export│                                             │
│ Settings      │                                             │
└───────────────┴─────────────────────────────────────────────┘
```

#### Mobile Layout

모바일은 주요 의사결정 보조용으로만 설계한다.

```text
모바일에서 허용할 기능
- 후보 목록 확인
- 후보 상세 확인
- Watchlist 추가
- 간단 승인/보류/반려
- 알림 확인

모바일에서 제한할 기능
- 대량 Run 생성
- API Credential 설정
- 자동 게시 정책 설정
- 복잡한 점수 산식 편집
```

### 9.2 공통 컴포넌트

| 컴포넌트 | 목적 | 필수 상태 |
|---|---|---|
| Score Badge | 판매 가능성 점수 표시 | high/medium/low/blocked |
| Confidence Badge | 데이터 신뢰도 표시 | high/medium/low/unknown |
| Risk Chip | 리스크 요약 | warning/critical/blocker |
| Margin Cell | 예상 마진 표시 | healthy/low/loss |
| Source Tag | 도매 소스 표시 | 도매매/오너클랜/온채널/기타 |
| Channel Tag | 대상 채널 표시 | MongPet/CSV/SmartStore/Coupang |
| Decision Button Group | 승인/보류/반려 | default/selected/disabled |
| Export Status Badge | Export 상태 표시 | ready/sent/failed/draft_created |
| Data Coverage Bar | 데이터 확보율 표시 | 0~100% |
| Evidence Drawer | 점수 근거 표시 | opened/closed |
| Fix Required Panel | Export 전 수정 필요 항목 | blocking/non-blocking |
| Product Image Gallery | 상품 이미지 보기 | loading/error/empty |
| Comparison Table | 후보 비교 | selectable/sortable |
| Job Progress | Run 진행률 | queued/running/completed/failed |

### 9.3 시각적 우선순위

후보 목록에서 가장 중요한 정보 순서는 다음이다.

```text
1. 상품 이미지와 상품명
2. 최종 추천 등급
3. Opportunity Score
4. 예상 마진율
5. 리스크 개수와 blocker 여부
6. Confidence
7. 예상 판매가
8. 공급사/도매 소스
9. Export 가능 여부
10. 사용자 결정 액션
```

---

## 10. 화면별 상세 설계

## 10.1 Dashboard

### 목적

오늘 사용자가 봐야 할 소싱 상황을 한 화면에서 요약한다.

### 핵심 질문

```text
지금 검토해야 할 상품이 몇 개인가?
추천 점수가 높은 상품은 무엇인가?
MongPet Export가 실패한 상품은 무엇인가?
Watchlist에서 다시 볼 상품이 있는가?
최근 Run의 성과는 어떤가?
```

### 주요 섹션

| 섹션 | 내용 |
|---|---|
| KPI Cards | 진행 중 Run, 추천 후보, 승인 대기, Export 실패 |
| Top Opportunities | 점수 높은 후보 TOP 5 |
| Action Required | 필수 수정 필요 항목 |
| Recent Runs | 최근 실행한 소싱 Run |
| Watchlist Alerts | 가격/재고/트렌드 조건 충족 |
| Export Status | MongPet 전송 상태 |

### 와이어프레임

```text
[Dashboard]

KPI Cards
┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│ Running Runs │ │ Recommended  │ │ Need Review  │ │ Export Failed│
│ 3            │ │ 42           │ │ 18           │ │ 2            │
└──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘

Top Opportunities
┌────┬─────────────┬───────┬────────┬─────────┬────────────┐
│Img │ Product     │ Score │ Margin │ Risk    │ Action     │
├────┼─────────────┼───────┼────────┼─────────┼────────────┤
│    │ 플리스...   │ 86    │ 38%    │ 1 warn  │ Review     │
└────┴─────────────┴───────┴────────┴─────────┴────────────┘

Action Required
- 2개 상품: MongPet Export 실패
- 5개 상품: 사이즈표 부족
- 3개 상품: 공급사 매핑 필요
```

### Empty State

```text
아직 실행한 소싱 Run이 없습니다.
첫 번째 Run을 만들어 도매 상품을 분석해보세요.
[새 Sourcing Run 만들기]
```

### Error State

```text
최근 Run 데이터를 불러오지 못했습니다.
네트워크 또는 서버 상태를 확인한 뒤 다시 시도하세요.
[다시 시도]
```

---

## 10.2 New Sourcing Run 화면

### 목적

사용자가 원하는 상품군과 조건을 입력해 분석 작업을 시작한다.

### UX 원칙

1차 버전은 복잡한 전문가 폼보다 Wizard가 좋다.

```text
Step 1: 무엇을 찾을 것인가
Step 2: 어떤 조건으로 거를 것인가
Step 3: 어떤 시장 데이터를 볼 것인가
Step 4: 어느 채널로 보낼 것인가
Step 5: 실행 전 확인
```

### Step 1. Search Intent

| 필드 | 설명 | 예시 |
|---|---|---|
| Run Name | 실행 이름 | 2026 겨울 강아지 플리스 소싱 |
| Main Category | 핵심 카테고리 | 강아지 겨울옷 |
| Keywords | 검색 키워드 | 플리스, 올인원, 패딩 |
| Exclude Keywords | 제외 키워드 | 고양이, 대형견 전용 |
| Season | 시즌 | 겨울 |
| Target Customer | 타깃 | 소형견 보호자 |

### Step 2. Business Conditions

| 필드 | 설명 | 기본값 |
|---|---|---|
| Wholesale Price Range | 도매가 범위 | 3,000~30,000원 |
| Target Sale Price Range | 판매가 범위 | 9,900~59,000원 |
| Minimum Margin Rate | 최소 마진율 | 30% |
| Include Shipping Fee | 배송비 반영 | Yes |
| Expected Ad Cost | 예상 광고비 | 선택 |
| Expected Return Cost | 예상 반품 비용 | 선택 |
| Minimum Stock | 최소 재고 | 20개 |
| Supplier Exclusion | 제외 공급사 | 선택 |

### Step 3. Market Research Scope

| 필드 | 설명 |
|---|---|
| Naver Shopping Search | 유사 상품 검색 |
| Naver DataLab Shopping Insight | 쇼핑 클릭 추이 |
| Internal Sales Data | MongPet 성과 데이터 사용 여부 |
| Review Proxy | 리뷰 수/평점 대체 지표 사용 |
| Trend Period | 7일/30일/90일/1년 |

### Step 4. Target Channel

| 채널 | 설명 |
|---|---|
| MongPet | 펫 의류/펫 상품 전용 검증 추가 |
| CSV | 범용 Export |
| SmartStore 후보 | 추후 확장 |
| Coupang 후보 | 추후 확장 |
| No Export | 분석만 수행 |

### Step 5. Review & Run

실행 전 요약을 보여준다.

```text
카테고리: 강아지 겨울옷
키워드: 플리스, 올인원, 패딩
도매 소스: 도매매, 오너클랜
최소 마진율: 30%
대상 채널: MongPet
예상 수집 개수: 최대 500개
예상 분석 시간: 시스템 내부 표시
```

### 실행 후 상태

```text
QUEUED
→ COLLECTING_WHOLESALE
→ NORMALIZING
→ MARKET_RESEARCHING
→ SCORING
→ COMPLETED
```

---

## 10.3 Sourcing Run List

### 목적

과거 실행한 Run을 조회하고 상태를 관리한다.

### 컬럼

| 컬럼 | 설명 |
|---|---|
| Run Name | 실행 이름 |
| Category | 카테고리 |
| Sources | 도매 소스 |
| Target Channel | MongPet/CSV 등 |
| Status | 진행 상태 |
| Collected | 수집 상품 수 |
| Candidates | 후보 수 |
| Recommended | 추천 수 |
| Approved | 승인 수 |
| Exported | Export 수 |
| Created By | 생성자 |
| Created At | 생성일 |

### 필터

```text
상태
카테고리
대상 채널
생성자
생성일
추천 상품 있음/없음
Export 실패 있음/없음
```

---

## 10.4 Sourcing Run Detail

### 목적

하나의 Run에서 수집/분석/추천 결과를 종합적으로 확인한다.

### 탭 구조

```text
Overview
Candidates
Market Signals
Trend Signals
Risk Summary
Decision Summary
Export Summary
Raw Data
Logs
```

### Overview 탭

| 섹션 | 내용 |
|---|---|
| Run Conditions | 입력 조건 요약 |
| Progress Summary | 수집/분석/점수화 상태 |
| Funnel | 수집 → 정규화 → 후보 → 추천 → 승인 수 |
| Score Distribution | 점수 구간별 분포 |
| Risk Distribution | 리스크 유형별 분포 |
| Top Suppliers | 추천 후보 공급사 |
| Top Keywords | 추천 키워드 |

### Funnel 예시

```text
수집 500개
→ 정규화 성공 462개
→ 중복 제거 후 318개
→ 필터 통과 124개
→ 추천 32개
→ 사용자 승인 7개
→ MongPet Draft 생성 4개
```

---

## 10.5 Candidate List

### 목적

후보 상품을 비교하고 최종 결정을 내린다.

### 리스트 뷰 원칙

카드형보다 테이블형이 기본이어야 한다. 상품 비교가 핵심이기 때문이다.

### 필수 컬럼

| 컬럼 | 설명 |
|---|---|
| Image | 대표 이미지 |
| Product Name | 상품명 |
| Source | 도매 소스 |
| Supplier | 공급사 |
| Wholesale Price | 도매가 |
| Recommended Sale Price | 추천 판매가 |
| Margin Rate | 예상 마진율 |
| Opportunity Score | 판매 가능성 점수 |
| Confidence | 데이터 신뢰도 |
| Trend | 트렌드 상태 |
| Competition | 경쟁 강도 |
| Risks | 리스크 요약 |
| MongPet Fit | MongPet 적합성, 대상 채널이 MongPet일 때 |
| Decision | 승인/보류/반려 |
| Export Status | Export 가능/실패/완료 |

### Quick Filters

```text
추천만 보기
리스크 없는 상품
MongPet Export 가능
마진율 30% 이상
Confidence 높음
사이즈표 있음
KC 정보 있음
이미지 품질 좋음
중복 의심 제외
Watchlist 상품
```

### Row Action

```text
상세 보기
승인
보류
반려
Watchlist 추가
MongPet Export 준비
비교에 추가
```

### Bulk Action

```text
선택 상품 승인
선택 상품 Watchlist 추가
선택 상품 반려
선택 상품 CSV Export
선택 상품 MongPet Dry-run
```

Bulk 승인에는 경고가 필요하다.

```text
선택한 12개 상품을 승인하시겠습니까?
승인은 Export 가능 상태로 변경되지만, MongPet에 자동 게시되지는 않습니다.
[취소] [승인]
```

---

## 10.6 Candidate Detail

### 목적

한 상품을 실제로 팔지 말지 판단할 수 있는 모든 근거를 보여준다.

### 화면 구조

```text
Candidate Detail
├─ Header
│  ├─ 이미지
│  ├─ 상품명
│  ├─ 소스/공급사
│  ├─ 점수/신뢰도/추천 등급
│  └─ 주요 액션
│
├─ Decision Summary
│  ├─ 추천 이유
│  ├─ 주의 이유
│  ├─ 차단 이유
│  └─ 다음 액션
│
├─ Tabs
│  ├─ Overview
│  ├─ Pricing & Margin
│  ├─ Market Comparison
│  ├─ Trend & Keywords
│  ├─ Risks
│  ├─ Supplier
│  ├─ MongPet Fit
│  ├─ Export
│  ├─ Raw Source
│  └─ Audit
```

### Header 필수 요소

```text
상품명
대표 이미지
도매 소스
공급사
도매가
추천 판매가
예상 마진율
Opportunity Score
Confidence
추천 등급
Decision 상태
Export 상태
```

### Decision Summary 예시

```text
추천 등급: 추천
점수: 84점
신뢰도: 중간

추천 이유
- 겨울 시즌 키워드와 적합합니다.
- 유사 상품 평균가 대비 판매가 설정 여지가 있습니다.
- 도매가와 배송비 반영 후 예상 마진율이 38%입니다.
- 이미지 품질이 상품 상세 구성에 충분합니다.

주의
- 체중 기준 사이즈표가 누락되어 MongPet Fit Score 신뢰도가 중간입니다.
- 공급사 출고 이력 데이터가 부족합니다.

차단 사유
- 없음
```

### Pricing & Margin 탭

| 항목 | 설명 |
|---|---|
| Wholesale Price | 도매가 |
| Shipping Fee | 배송비 |
| Payment Fee | 결제 수수료 |
| Platform Fee | 채널 수수료 |
| Expected Ad Cost | 예상 광고비 |
| Expected Return Cost | 예상 반품 비용 |
| Recommended Sale Price | 추천 판매가 |
| Break-even Price | 손익분기 가격 |
| Gross Margin | 총마진 |
| Net Margin | 순마진 |
| Margin Rate | 마진율 |

### Market Comparison 탭

| 항목 | 설명 |
|---|---|
| Similar Products | 유사 상품 목록 |
| Price Range | 최저/중간/상위 가격 |
| Review Proxy | 리뷰 수/평점 대체 지표 |
| Keyword Match | 검색 키워드 일치도 |
| Image Similarity | 이미지 유사도 |
| Title Similarity | 상품명 유사도 |
| Competition Level | 낮음/중간/높음 |

### Trend & Keywords 탭

```text
대표 키워드
연관 키워드
상승 키워드
시즌성
최근 추이
카테고리 클릭 추이
상품명 후보
SEO 키워드 후보
```

### Risks 탭

리스크는 다음 레벨로 나눈다.

| 레벨 | 의미 | 예시 |
|---|---|---|
| Blocker | Export/승인을 막아야 함 | 판매가가 손익분기 이하, 필수 공급사 SKU 없음 |
| Critical | 강한 주의 필요 | KC 정보 누락, 이미지 사용권 불확실 |
| Warning | 검토 필요 | 경쟁 많음, 사이즈표 일부 누락 |
| Info | 참고 | 공급사 신규, 데이터 부족 |

### MongPet Fit 탭

MongPet 채널을 선택한 경우만 노출한다.

| 항목 | 설명 |
|---|---|
| Pet Category Fit | MongPet 카테고리에 맞는지 |
| Size Chart Completeness | 목/가슴/등/체중 축 충족 여부 |
| Breed Compatibility | 주요 견종 적합성 |
| AI Fitting Readiness | 이미지/의류 형태의 피팅 가능성 |
| Return Risk | 사이즈 불일치 반품 위험 |
| Required Fixes | MongPet Export 전 수정 필요 항목 |

### Export 탭

```text
Export Target: MongPet
Dry-run Status: Not Started / Passed / Failed
Missing Fields: sizeChart.weight, compliance.kcNumber
MongPet Import Job: MP-IMP-20260522-001
Draft Status: Created / Pending / Failed
```

---

## 10.7 Candidate Compare 화면

### 목적

여러 후보를 나란히 비교한다.

### 비교 항목

```text
상품 이미지
상품명
도매가
추천 판매가
마진율
점수
Confidence
리스크 수
트렌드 점수
경쟁 점수
공급사 점수
재고 안정성
MongPet Fit Score
Export 가능 여부
```

### UX 원칙

```text
최대 5개까지만 비교한다.
가장 좋은 값은 강조한다.
가장 위험한 값은 경고한다.
비교 화면에서도 승인/보류/반려 가능해야 한다.
```

---

## 10.8 Watchlist 화면

### 목적

지금은 승인하지 않지만 계속 추적할 상품을 관리한다.

### 상태

```text
WATCHING_PRICE
WATCHING_STOCK
WATCHING_TREND
WATCHING_SUPPLIER
WATCHING_COMPETITION
READY_FOR_REVIEW
```

### 알림 조건

| 조건 | 예시 |
|---|---|
| 가격 하락 | 도매가 10% 이상 하락 |
| 재고 증가 | 재고 50개 이상 회복 |
| 트렌드 상승 | 키워드 클릭 추이 20% 이상 증가 |
| 경쟁 완화 | 유사 상품 수 감소 |
| 공급사 개선 | 출고 SLA 점수 개선 |
| 마진 개선 | 최소 마진율 기준 통과 |

---

## 10.9 MongPet Export Queue

### 목적

MongPet으로 보낼 상품의 검증/전송/실패 상태를 관리한다.

### 상태 흐름

```text
EXPORT_READY
→ DRY_RUN_REQUESTED
→ DRY_RUN_PASSED / DRY_RUN_FAILED
→ DRAFT_CREATE_REQUESTED
→ DRAFT_CREATED / DRAFT_FAILED
→ MONGPET_REVIEW_PENDING
→ PUBLISHED / REJECTED_BY_MONGPET
```

### 화면 컬럼

| 컬럼 | 설명 |
|---|---|
| Candidate | 상품 |
| Decision | 외부 프로젝트 승인 상태 |
| Dry-run | 검증 결과 |
| Required Fixes | 수정 필요 항목 |
| Draft Status | MongPet Draft 상태 |
| MongPet Job ID | Import Job ID |
| Last Error | 마지막 오류 |
| Action | 수정/재시도/취소 |

### 오류 표시 예시

좋은 오류 문구:

```text
MongPet에 보낼 수 없습니다.
이유: sizeChart.chest 값이 누락되었습니다.
조치: 상품 옵션별 가슴둘레 값을 입력하거나 사이즈표 OCR을 다시 실행하세요.
```

나쁜 오류 문구:

```text
Validation failed: field missing
```

---

## 10.10 Settings 화면

### 주요 탭

```text
Workspace
Users & Roles
Data Sources
API Credentials
Scoring Policy
Risk Policy
Channel Connectors
Notifications
Audit Logs
```

### API Credentials

보여주면 안 되는 것:

```text
API Secret 전체값
Refresh Token 전체값
Webhook Secret 전체값
```

보여줄 수 있는 것:

```text
연결 상태
마지막 성공 호출 시각
마지막 실패 사유
만료 예정일
호출량 사용률
권한 범위
```

### Scoring Policy

사용자가 조정할 수 있는 항목:

```text
최소 마진율
리스크 가중치
경쟁 강도 감점 기준
트렌드 가중치
공급사 신뢰도 가중치
MongPet Fit Score 가중치
자동 제외 조건
```

단, 산식을 완전히 자유롭게 수정하게 하면 위험하다. 초기에는 preset 중심으로 간다.

```text
Preset 1: 안전형
Preset 2: 균형형
Preset 3: 공격형
Preset 4: MongPet 펫 의류형
```

---

## 11. 디자인 시스템 방향

### 11.1 디자인 톤

```text
B2B SaaS
신뢰감
데이터 중심
복잡하지만 정돈된 화면
감성 쇼핑몰이 아니라 의사결정 도구
```

### 11.2 피해야 할 톤

```text
너무 귀여운 펫 쇼핑몰 스타일
과한 그라데이션
불필요한 일러스트 중심
데이터보다 카드 이미지가 큰 화면
점수가 과장되어 보이는 카지노/게임식 UI
```

### 11.3 권장 화면 스타일

```text
좌측 사이드바 + 상단 검색/알림
테이블 중심의 후보 비교
상세 페이지는 카드 + 탭 구조
리스크는 뚜렷한 배지
점수는 숫자 + 등급 + confidence 함께 표시
```

### 11.4 색상 의미 체계

실제 색상값은 Claude 디자인 산출물 또는 디자인 시스템에서 정하되, 의미는 고정한다.

| 의미 | 사용처 |
|---|---|
| Success | 추천, 통과, Export 성공 |
| Warning | 검토 필요, 리스크 있음 |
| Critical | 강한 주의, 차단 직전 |
| Blocked | 자동 제외, Export 불가 |
| Neutral | 일반 정보 |
| Primary | 주요 액션 |

### 11.5 접근성 원칙

```text
색상만으로 상태를 구분하지 않는다.
모든 Badge에는 텍스트 레이블을 포함한다.
테이블은 키보드 탐색이 가능해야 한다.
모달/Drawer는 focus trap을 적용한다.
텍스트 대비를 충분히 확보한다.
위험 액션은 확인 단계를 둔다.
```

---

## 12. Claude 디자인용 프롬프트

> 이 섹션은 사용자가 Claude에 직접 전달해 UI/UX 디자인 산출물을 만들기 위한 프롬프트다.  
> 목적은 코드 생성이 아니라, 디자인 방향·화면 구조·컴포넌트·UX 플로우·상태 설계를 받는 것이다.

### 12.1 Claude 디자인용 메인 프롬프트

```text
너는 B2B SaaS 제품 디자이너이자 UX 아키텍트다.

나는 “External Sourcing Engine”이라는 상품 소싱/시장조사/상품 판단 웹 서비스를 만들고 있다.
이 서비스는 도매매·오너클랜 같은 도매 상품 데이터를 수집하고, 네이버쇼핑/트렌드/유사 상품/마진/리스크 데이터를 결합해 판매 가능성이 높은 상품 후보를 추천한다.
사용자는 최종적으로 상품을 승인/보류/반려/Watchlist 처리할 수 있으며, 승인된 상품은 MongPet이라는 실제 커머스 프로젝트에 Product Draft 형태로 보낼 수 있다.

중요한 전제:
- 이 서비스는 쇼핑몰이 아니라 상품 의사결정 도구다.
- 감성적인 쇼핑몰 UI보다 데이터 기반 B2B SaaS UI가 필요하다.
- 핵심 UX는 “상품을 빠르게 비교하고, 근거를 보고, 승인/보류/반려를 결정하는 것”이다.
- 외부 프로젝트에서 승인된 상품이 바로 MongPet 프로덕션에 게시되면 안 된다.
- MongPet으로 보낼 때는 Dry-run 검증 → Product Draft 생성 → MongPet 운영자 최종 검수 흐름이 필요하다.
- Claude는 코드를 작성하지 말고, UI/UX 디자인 산출물을 만들어야 한다.

디자인 목표:
1. 사용자가 수백 개의 도매 상품 후보 중 판매 가능성이 높은 상품을 빠르게 찾을 수 있어야 한다.
2. 상품별 Opportunity Score, Confidence, 예상 마진, 경쟁 강도, 리스크, 공급사 신뢰도, MongPet Fit Score를 쉽게 비교할 수 있어야 한다.
3. 점수만 보여주지 말고, 추천 이유와 리스크 근거를 함께 보여줘야 한다.
4. 사용자가 승인/보류/반려/Watchlist를 빠르게 결정할 수 있어야 한다.
5. MongPet Export 전에 누락 필드와 검증 실패 사유를 명확하게 보여줘야 한다.
6. 복잡한 데이터를 보여주되 화면이 지저분하지 않아야 한다.

필수 화면:
1. Dashboard
2. New Sourcing Run Wizard
3. Sourcing Run List
4. Sourcing Run Detail
5. Candidate List
6. Candidate Detail
7. Candidate Compare
8. Watchlist
9. MongPet Export Queue
10. Settings

각 화면에 대해 다음을 작성해줘:
- 화면 목적
- 사용자가 이 화면에서 해결해야 하는 핵심 질문
- 주요 섹션
- 정보 우선순위
- 주요 액션
- Empty State
- Loading State
- Error State
- 위험 액션 확인 UX
- 모바일에서는 어떤 기능을 유지하고 어떤 기능을 제한할지

디자인 시스템도 제안해줘:
- 전체 디자인 톤
- 레이아웃 원칙
- 테이블/카드 사용 기준
- Badge 상태 체계
- Score 표현 방식
- Risk 표현 방식
- Confidence 표현 방식
- 버튼 계층
- Drawer/Modal 사용 기준
- 알림/Toast/Inline Error 기준
- 접근성 고려사항

특히 Candidate List와 Candidate Detail은 가장 중요하다.
Candidate List는 상품 비교와 빠른 결정을 위한 테이블 중심 UI로 설계해줘.
Candidate Detail은 추천 이유, 리스크, 가격/마진, 시장 비교, 트렌드, 공급사, MongPet Fit, Export 상태를 탭 구조로 설계해줘.

MongPet Export Queue는 반드시 다음 상태를 포함해야 한다:
- EXPORT_READY
- DRY_RUN_REQUESTED
- DRY_RUN_PASSED
- DRY_RUN_FAILED
- DRAFT_CREATE_REQUESTED
- DRAFT_CREATED
- DRAFT_FAILED
- MONGPET_REVIEW_PENDING
- PUBLISHED
- REJECTED_BY_MONGPET

주의:
- 실제 판매량을 단정하는 표현은 쓰지 마라. 외부 데이터는 판매 가능성 추정으로 표현한다.
- AI 추천이 절대 정답처럼 보이면 안 된다. 항상 confidence와 근거를 표시한다.
- 자동 게시를 기본 UX로 만들지 마라. 기본은 Product Draft 생성과 검수다.
- 너무 예쁜 쇼핑몰 화면처럼 만들지 마라. B2B 분석 도구처럼 설계해라.
- 코드 구현은 하지 마라. 디자인/UX 문서와 화면 설계만 작성해라.

결과물 형식:
1. 제품 디자인 컨셉 요약
2. IA/Sitemap
3. 핵심 사용자 플로우
4. 화면별 상세 UX 설계
5. 주요 컴포넌트 목록
6. 디자인 시스템 가이드
7. Empty/Loading/Error State 가이드
8. Figma 작업자가 바로 옮길 수 있는 화면 구성 설명
9. 최종 디자인 체크리스트
```

### 12.2 Claude 디자인 검수용 프롬프트

```text
아래 UI/UX 설계를 검수해줘.

검수 기준:
1. 이 제품이 쇼핑몰처럼 보이지 않고 B2B 상품 의사결정 도구처럼 보이는가?
2. 사용자가 수백 개 후보를 빠르게 비교할 수 있는가?
3. 추천 점수, confidence, 추천 이유, 리스크가 함께 표시되는가?
4. AI가 정답처럼 보이지 않고 판단 보조 도구처럼 보이는가?
5. Candidate List에서 상품 비교가 쉬운가?
6. Candidate Detail에서 의사결정에 필요한 정보가 빠짐없이 있는가?
7. MongPet Export 흐름이 안전하게 설계되어 있는가?
8. 외부 승인 즉시 프로덕션 게시처럼 위험한 UX가 없는가?
9. Empty/Loading/Error/Failed Export 상태가 충분히 고려되었는가?
10. 모바일에서 복잡한 기능을 무리하게 넣지 않았는가?
11. 색상만으로 상태를 구분하지 않는가?
12. 리스크와 blocker가 눈에 잘 띄는가?
13. 사용자가 다음 액션을 명확히 알 수 있는가?

문제가 있으면 항목별로 지적하고, 더 나은 대안을 제안해줘.
```

### 12.3 Claude 화면별 디테일 확장 프롬프트

```text
이제 Candidate List와 Candidate Detail 화면만 더 깊게 설계해줘.

전제:
- Candidate List는 수백 개 상품을 비교하는 화면이다.
- 사용자는 Opportunity Score, Confidence, 예상 마진율, 리스크, 경쟁 강도, 공급사, MongPet Fit Score를 보고 승인/보류/반려를 결정한다.
- Candidate Detail은 한 상품의 모든 판단 근거를 보여주는 화면이다.

Candidate List에 대해:
- 테이블 컬럼 설계
- 컬럼 우선순위
- 고정 컬럼/가로 스크롤 처리
- 필터/정렬/검색 UX
- Bulk Action UX
- 위험한 Bulk Approve 방지 UX
- 점수/마진/리스크 표시 방식
- 리스크가 있는 상품의 row 표현 방식
- 데이터 부족 상품의 표현 방식
- 모바일 대체 화면

Candidate Detail에 대해:
- Header 정보 구조
- Decision Summary 카드
- Pricing & Margin 탭
- Market Comparison 탭
- Trend & Keywords 탭
- Risks 탭
- Supplier 탭
- MongPet Fit 탭
- Export 탭
- Raw Source 탭
- Audit 탭
- 승인/보류/반려 액션 위치
- Export 전 필수 수정 항목 UX
- AI 추천 근거 표시 방식

코드는 작성하지 말고, Figma 또는 디자인 문서로 바로 옮길 수 있는 수준으로 작성해줘.
```

### 12.4 Claude 디자인 산출물 품질 기준

Claude에서 디자인 산출물을 받을 때 다음 기준을 충족해야 한다.

| 기준 | 통과 여부 |
|---|---|
| 화면 목적이 명확한가 |  |
| 각 화면의 핵심 질문이 있는가 |  |
| 사용자 액션이 명확한가 |  |
| Empty/Loading/Error State가 있는가 |  |
| Candidate List가 비교 중심인가 |  |
| Candidate Detail이 근거 중심인가 |  |
| 점수와 Confidence가 함께 표시되는가 |  |
| 리스크와 차단 사유가 명확한가 |  |
| MongPet Export가 안전한 검증 흐름인가 |  |
| 자동 게시가 기본값이 아닌가 |  |
| 모바일 범위가 과하지 않은가 |  |
| 접근성 고려가 있는가 |  |
| 실제 구현자가 이해할 수 있는가 |  |

---

## 13. 기능 모듈 상세

## 13.1 Wholesale Collector

### 목적

도매매, 오너클랜 등 도매 소스에서 상품 후보를 수집한다.

### 1차 대상

| 소스 | 1차 포함 | 비고 |
|---|---:|---|
| 도매매 | O | 실제 API 계약/응답 shape 확인 필요 |
| 오너클랜 | O | 실제 API 계약/응답 shape 확인 필요 |
| 온채널 | △ | MongPet 자동 발주 대상은 아님, 소싱 참고용 가능 |
| 기타 도매몰 | △ | API/약관 검증 후 |

### 수집 필드

| 필드 | 설명 | 필수 여부 |
|---|---|---:|
| sourcePlatform | 도매 소스 | 필수 |
| sourceProductId | 외부 상품 ID | 필수 |
| sourceSkuCode | 외부 SKU 코드 | 필수 |
| title | 원본 상품명 | 필수 |
| description | 원본 상세 | 선택 |
| category | 원본 카테고리 | 필수 |
| images | 이미지 URL 목록 | 필수 |
| options | 색상/사이즈/옵션 | 필수 |
| wholesalePrice | 도매가 | 필수 |
| shippingFee | 배송비 | 필수 |
| stock | 재고 | 가능하면 필수 |
| supplierName | 공급사명 | 필수 |
| supplierId | 공급사 ID | 가능하면 필수 |
| origin | 원산지 | 선택 |
| manufacturer | 제조사 | 선택 |
| material | 소재 | 선택 |
| kcInfo | KC/인증 정보 | 상품군에 따라 필수 |
| returnPolicy | 반품 정책 | 가능하면 필수 |
| deliveryPolicy | 배송 정책 | 가능하면 필수 |
| collectedAt | 수집 시각 | 필수 |

### 정규화 규칙

```text
가격은 KRW integer로 저장한다.
재고는 null과 0을 구분한다.
이미지 URL은 접근 가능 여부를 검사한다.
옵션은 색상/사이즈/기타 옵션으로 나눈다.
같은 상품의 중복 옵션은 병합한다.
원본 텍스트는 수정하지 않고 snapshot으로 보존한다.
```

### 원본 스냅샷을 저장해야 하는 이유

```text
도매가가 바뀔 수 있다.
재고가 바뀔 수 있다.
이미지가 바뀔 수 있다.
상세 설명이 바뀔 수 있다.
추천 당시 근거를 나중에 확인해야 한다.
분쟁이나 검수 시점 확인이 필요할 수 있다.
```

---

## 13.2 Category Expansion

### 목적

사용자가 입력한 카테고리를 더 구체적인 검색 키워드와 하위 카테고리로 확장한다.

### 예시

사용자 입력:

```text
강아지 겨울옷
```

확장:

```text
강아지 플리스
강아지 패딩
강아지 올인원
강아지 니트
강아지 후리스 조끼
강아지 방한복
소형견 겨울옷
말티즈 겨울옷
푸들 겨울옷
비숑 겨울옷
```

### 확장 기준

| 기준 | 설명 |
|---|---|
| 시즌 | 봄/여름/가을/겨울 |
| 소재 | 플리스, 니트, 패딩, 쿨링 등 |
| 형태 | 올인원, 조끼, 티셔츠, 원피스 등 |
| 타깃 | 소형견, 중형견, 대형견 등 |
| 견종 | 말티즈, 푸들, 포메, 비숑 등 |
| 기능 | 방수, 방한, 하네스형, 야광 등 |
| 가격대 | 저가/중가/프리미엄 |

---

## 13.3 Market Research Collector

### 목적

후보 상품과 유사한 시장 상품의 가격, 키워드, 리뷰 대체 지표, 경쟁 강도를 수집한다.

### 데이터 수집 원칙

```text
공식 API가 있으면 공식 API를 우선 사용한다.
약관상 허용되지 않는 무단 크롤링은 하지 않는다.
외부 판매량을 실제 판매량처럼 단정하지 않는다.
리뷰 수, 노출 순위, 가격대, 키워드 추이 같은 대체 지표를 사용한다.
데이터 출처와 수집 시각을 저장한다.
```

### 1차 데이터 소스 후보

| 데이터 | 후보 소스 | 사용 목적 | 주의 |
|---|---|---|---|
| 쇼핑 검색 결과 | 네이버 쇼핑 검색 API | 유사 상품 가격/상품명/몰명 | 호출 제한, 정책 확인 필요 |
| 쇼핑 클릭 추이 | 네이버 데이터랩 쇼핑인사이트 | 카테고리/키워드 트렌드 | 실제 판매량 아님 |
| 검색어 추이 | 네이버 데이터랩 검색어 트렌드 | 키워드 상승/하락 | 검색 관심도임 |
| 스마트스토어 상품/주문 | 네이버 커머스API | 추후 채널 연동 | 권한/계정/정책 확인 필요 |
| 쿠팡 Open API | 쿠팡 개발자 포털 | 추후 채널 연동 | 권한/계정/정책 확인 필요 |
| MongPet 내부 성과 | MongPet Feedback API | 추천 점수 보정 | 개인정보 제외, 집계 데이터만 |

### 조사 항목

```text
유사 상품 수
가격 최저/중간/상위 구간
대표 상품명 패턴
주요 키워드
리뷰 수 대체 지표
상위 상품 가격대
배송비 패턴
경쟁 강도
검색/클릭 트렌드
```

### 주의 표현

올바른 표현:

```text
유사 상품의 시장 가격대는 18,900~29,900원으로 추정됩니다.
검색 클릭 추이는 최근 30일 상승세입니다.
리뷰 수와 노출 결과를 기준으로 경쟁 강도는 높음으로 판단됩니다.
```

피해야 할 표현:

```text
이 상품은 월 1,000개 팔립니다.
이 상품은 무조건 잘 팔립니다.
네이버에서 실제 판매량이 확인되었습니다.
```

---

## 13.4 Trend Analyzer

### 목적

카테고리와 키워드의 상승/하락, 시즌성, 채널별 관심도를 분석한다.

### 분석 항목

| 항목 | 설명 |
|---|---|
| Trend Direction | 상승/하락/정체 |
| Seasonality | 계절성 여부 |
| Peak Period | 예상 피크 시기 |
| Keyword Momentum | 키워드 상승률 |
| Category Momentum | 카테고리 상승률 |
| Device Split | PC/모바일 비중, 가능할 경우 |
| Demographic Split | 성별/연령, 가능할 경우 |
| Confidence | 데이터량과 출처에 따른 신뢰도 |

### 출력 예시

```text
키워드: 강아지 플리스
최근 30일 추이: 상승
최근 90일 추이: 상승 초입
시즌성: 겨울 시즌 강함
추천 해석: 지금 등록하면 시즌 초입 수요를 노릴 수 있음
주의: 실제 판매량이 아니라 검색/쇼핑 클릭 추이 기반 추정임
```

---

## 13.5 Similar Product Matcher

### 목적

도매 후보 상품과 시장의 유사 상품을 매칭한다.

### 매칭 기준

| 기준 | 설명 | 가중치 예시 |
|---|---|---:|
| Title Similarity | 상품명 유사도 | 30% |
| Keyword Overlap | 주요 키워드 겹침 | 20% |
| Image Similarity | 이미지 유사도 | 25% |
| Category Match | 카테고리 일치 | 15% |
| Price Band | 가격대 유사성 | 10% |

### 유사도 결과

```text
exact_duplicate
high_similarity
medium_similarity
weak_similarity
not_similar
```

### 주의

유사 상품 매칭은 완벽하지 않다. 따라서 Candidate Detail에서는 “유사 상품 추정”으로 표현하고, 사용자가 원본 링크/출처를 확인할 수 있어야 한다.

---

## 13.6 Margin Calculator

### 목적

상품을 팔았을 때 남는 금액을 현실적으로 계산한다.

### 입력값

| 항목 | 설명 |
|---|---|
| 도매가 | 공급가 |
| 배송비 | 공급사 또는 고객 부담 |
| 포장비 | 필요 시 |
| 결제 수수료 | PG 수수료 |
| 플랫폼 수수료 | 채널별 수수료 |
| 예상 광고비 | CPC/CPA 또는 건당 추정 |
| 예상 반품 비용 | 반품률 기반 |
| 쿠폰/할인 | 예상 할인액 |
| 판매가 | 추천 또는 사용자 입력 |

### 계산 예시

```text
grossRevenue = salePrice
baseCost = wholesalePrice + shippingCost + packagingCost
feeCost = salePrice * paymentFeeRate + salePrice * platformFeeRate
marketingCost = expectedAdCost
returnCost = expectedReturnCost
netProfit = grossRevenue - baseCost - feeCost - marketingCost - returnCost
marginRate = netProfit / grossRevenue
breakEvenPrice = baseCost + feeCost + marketingCost + returnCost
```

### 출력값

```text
추천 판매가
최소 판매가
손익분기 가격
예상 순마진
예상 마진율
가격 민감도
마진 위험 등급
```

---

## 13.7 Opportunity Scoring Engine

### 목적

상품별 판매 가능성과 운영 적합성을 점수화한다.

### 1차 버전 원칙

초기에는 복잡한 머신러닝보다 설명 가능한 규칙 기반 점수로 시작한다.

```text
점수는 정답이 아니다.
점수는 의사결정 보조다.
항상 세부 점수와 근거를 함께 보여준다.
데이터가 부족하면 confidence를 낮춘다.
```

### 기본 점수 항목

| 항목 | 비중 예시 | 설명 |
|---|---:|---|
| Trend Score | 15% | 키워드/카테고리 상승세 |
| Market Price Score | 10% | 유사 상품 대비 가격 설정 가능성 |
| Margin Score | 18% | 순마진과 마진율 |
| Competition Score | 12% | 경쟁 강도, 유사 상품 수 |
| Supplier Score | 12% | 공급사 신뢰도 |
| Inventory Score | 8% | 재고 안정성 |
| Content Quality Score | 8% | 이미지/상세 품질 |
| Risk Score | 10% | 운영/규제/가격 리스크 |
| Channel Fit Score | 7% | 대상 채널 적합성 |

MongPet 채널일 경우 추가 또는 대체 가중치:

| 항목 | 비중 예시 | 설명 |
|---|---:|---|
| MongPet Fit Score | 12% | 펫 사이즈/견종/AI 피팅 적합성 |
| Compliance Precheck | 감점/차단 | KC/Dual Label/표시사항 |

### 추천 등급

| 점수 | 등급 | 의미 |
|---:|---|---|
| 85~100 | Strong Recommend | 적극 검토 |
| 70~84 | Recommend | 검토 가치 있음 |
| 55~69 | Watch | 조건 개선 시 검토 |
| 40~54 | Weak | 우선순위 낮음 |
| 0~39 | Reject | 판매 비추천 |
| Blocked | Blocked | 필수 조건 미충족 |

### Confidence

| Confidence | 의미 |
|---|---|
| High | 도매/시장/트렌드/가격/리스크 데이터가 충분함 |
| Medium | 일부 데이터는 충분하지만 일부는 추정 |
| Low | 핵심 데이터가 부족함 |
| Unknown | 점수 산출 불가 또는 데이터 오류 |

Confidence를 낮추는 조건:

```text
유사 상품 매칭이 적음
트렌드 데이터 없음
재고 데이터 없음
공급사 이력 없음
이미지 접근 실패
도매 원본 필드 누락
MongPet 사이즈표 부족
```

---

## 13.8 Risk Analyzer

### 목적

팔면 안 되는 상품 또는 조심해야 하는 상품을 걸러낸다.

### 리스크 유형

| 유형 | 설명 |
|---|---|
| Margin Risk | 마진 부족 또는 손실 가능성 |
| Competition Risk | 유사 상품 과다, 가격 경쟁 심함 |
| Inventory Risk | 재고 부족/품절 변동 큼 |
| Supplier Risk | 공급사 신뢰도 낮음 |
| Shipping Risk | 배송비 과다/출고 지연 |
| Content Risk | 이미지/상세 품질 낮음 |
| Compliance Risk | KC/표시사항/원산지 등 누락 |
| Fit Risk | MongPet 사이즈/견종 적합성 낮음 |
| Duplicate Risk | 이미 등록 또는 유사 상품 과다 |
| Data Quality Risk | 핵심 데이터 부족 |
| Policy Risk | 외부 데이터/이미지 사용권 불확실 |

### 자동 제외 조건 예시

```text
예상 마진율이 0 이하
판매가가 손익분기 가격보다 낮음
대표 이미지 없음
도매가 없음
공급사 식별 불가
MongPet 대상인데 펫 카테고리가 아님
MongPet 대상인데 필수 사이즈표가 전혀 없음
KC 필수 상품인데 인증/표시 정보가 전혀 없음
동일 sourceProductId가 이미 반려/등록됨
```

---

## 13.9 Keyword & Title Generator

### 목적

승인 후보의 상품명, 검색 키워드, 태그, 간단 설명을 생성한다.

### 입력 데이터

```text
도매 원본 상품명
카테고리
유사 상품명 패턴
트렌드 키워드
채널 정책
MongPet 브랜드 톤
금지어 목록
상품 특징
```

### 출력 예시

```text
상품명 후보 1: 강아지 플리스 올인원 겨울 산책복
상품명 후보 2: 소형견 방한 플리스 올인원 강아지 옷
상품명 후보 3: 말티즈 푸들 겨울 플리스 강아지 실내복

키워드:
강아지겨울옷, 강아지플리스, 소형견옷, 강아지올인원, 반려견방한복

주의:
의학적 효과, 과장 표현, 확인되지 않은 방수/보온 성능 표현은 사용하지 않음
```

### LLM 사용 주의

```text
LLM은 상품명/설명 초안을 만들 수 있다.
LLM은 확인되지 않은 기능을 만들어내면 안 된다.
LLM 생성 문구는 원본 데이터와 근거 필드에 기반해야 한다.
금지어/과장 표현 검사를 반드시 거친다.
```

---

## 13.10 Decision Workflow

### 목적

사용자의 의사결정을 상태로 관리한다.

### 상태

```text
UNREVIEWED
RECOMMENDED
WATCHLISTED
APPROVED
REJECTED
EXPORT_READY
EXPORTED
ARCHIVED
```

### 액션

| 액션 | 설명 |
|---|---|
| Approve | 판매 후보로 승인 |
| Hold | 검토 보류 |
| Reject | 판매하지 않음 |
| Add to Watchlist | 조건부 추적 |
| Request Fix | 정보 보완 요청 |
| Prepare Export | Export Package 생성 |
| Export to MongPet | MongPet Dry-run/Draft 생성 |
| Archive | 더 이상 보지 않음 |

### 승인 시 저장해야 할 것

```text
승인자
승인 시각
승인 사유
승인 당시 점수
승인 당시 도매가
승인 당시 추천 판매가
승인 당시 마진율
승인 당시 리스크
승인 당시 원본 스냅샷 ID
승인 대상 채널
```

---

## 13.11 MongPet Connector

### 목적

승인된 상품을 MongPet Product Draft로 보낸다.

### 처리 흐름

```text
APPROVED Candidate
→ Build Export Package
→ Local Validation
→ MongPet Dry-run
→ Fix Required or Passed
→ Create Product Draft
→ Track Import Job
→ Store Result
```

### Local Validation

| 항목 | 설명 |
|---|---|
| product.title | 상품명 존재 |
| product.category | MongPet 카테고리 매핑 가능 |
| images.main | 대표 이미지 존재 |
| options | 옵션 존재 |
| pricing | 판매가/도매가/마진 존재 |
| supplier | 공급사 또는 외부 공급사 매핑 존재 |
| supplierSku | SupplierSku 생성 가능 정보 |
| sizeChart | 펫 의류일 경우 사이즈표 |
| compliance | KC/Dual Label 사전 정보 |
| sourceSnapshot | 원본 스냅샷 연결 |
| decision | 사용자 승인 정보 |

### Export Package

```json
{
  "schemaVersion": "1.0",
  "externalDecisionId": "dec_20260522_001",
  "sourceSnapshotHash": "sha256:...",
  "targetChannel": "MONGPET",
  "source": {
    "platform": "DOME",
    "sourceProductId": "DOME-12345",
    "sourceSkuCode": "SKU-001",
    "supplierExternalId": "SUP-123"
  },
  "product": {
    "title": "강아지 플리스 올인원 겨울 산책복",
    "category": "DOG_APPAREL_OUTER",
    "descriptionMarkdown": "...",
    "tags": ["강아지겨울옷", "플리스", "올인원"]
  },
  "images": {
    "mainImageUrl": "https://example.com/main.jpg",
    "detailImageUrls": ["https://example.com/detail1.jpg"]
  },
  "options": [
    {
      "optionSku": "SKU-001-S-BEIGE",
      "color": "베이지",
      "size": "S",
      "supplyPrice": 7800,
      "stock": 43
    }
  ],
  "pricing": {
    "supplyPrice": 7800,
    "shippingFee": 3000,
    "recommendedSalePrice": 19900,
    "expectedMarginRate": 0.34
  },
  "sizeChart": {
    "sourceConfidence": "MEDIUM",
    "rows": [
      {
        "size": "S",
        "neckCm": 22,
        "chestCm": 34,
        "backCm": 25,
        "weightKgMin": 2.5,
        "weightKgMax": 4.0
      }
    ]
  },
  "compliance": {
    "kcRequired": true,
    "kcNumber": null,
    "dualLabelRequired": true,
    "material": "폴리에스터",
    "countryOfOrigin": "중국"
  },
  "sourcingDecision": {
    "score": 84,
    "confidence": "MEDIUM",
    "approvedBy": "owner@example.com",
    "approvedAt": "2026-05-22T00:00:00+09:00",
    "recommendationReason": [
      "겨울 시즌 키워드 적합",
      "예상 마진율 34%",
      "유사 상품 가격대 대비 판매가 여지 있음"
    ],
    "riskReasons": [
      "KC 번호 최종 확인 필요",
      "체중 기준 일부 누락"
    ]
  }
}
```

---

## 13.12 Performance Feedback Loop

### 목적

MongPet 판매 성과를 외부 프로젝트의 점수 개선에 반영한다.

### 원칙

```text
고객 개인정보는 받지 않는다.
주문 원본을 받지 않는다.
상품별/카테고리별 집계 데이터만 받는다.
펫 사진/AI 피팅 원본은 받지 않는다.
반품 사유도 개인 식별 없이 집계로 받는다.
```

### 받을 수 있는 데이터

| 데이터 | 설명 |
|---|---|
| productId | MongPet 상품 ID |
| externalDecisionId | 외부 결정 ID |
| category | 카테고리 |
| sourcePlatform | 도매 소스 |
| unitsSold | 판매 수량 |
| viewCount | 조회수 |
| cartRate | 장바구니율 |
| purchaseRate | 구매전환율 |
| returnRate | 반품률 |
| fitMismatchRate | 사이즈/AI 피팅 불일치 반품률 |
| grossMarginRate | 실제 마진율 |
| stockoutCount | 품절 횟수 |
| supplierDelayRate | 공급사 지연률 |
| csIssueCount | CS 이슈 수 |

### 반영 예시

```text
반품률이 높으면 Risk Score 보정
AI 피팅 불일치가 높으면 MongPet Fit Score 보정
판매전환율이 높으면 Trend/Channel Fit 가중치 보정
공급사 지연률이 높으면 Supplier Score 감점
품절이 잦으면 Inventory Score 감점
```

---

## 14. 데이터 모델

## 14.1 Workspace / User

### Workspace

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 워크스페이스 ID |
| name | string | 워크스페이스명 |
| plan | enum | internal/pro/enterprise |
| createdAt | datetime | 생성일 |
| updatedAt | datetime | 수정일 |

### User

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 사용자 ID |
| email | string | 이메일 |
| name | string | 이름 |
| role | enum | owner/admin/manager/operator/analyst/viewer |
| mfaEnabled | boolean | MFA 여부 |
| status | enum | active/invited/disabled |
| createdAt | datetime | 생성일 |

## 14.2 SourcingRun

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | Run ID |
| workspaceId | string | 워크스페이스 |
| name | string | Run 이름 |
| mainCategory | string | 입력 카테고리 |
| keywords | string[] | 검색 키워드 |
| excludeKeywords | string[] | 제외 키워드 |
| targetChannel | enum | MONGPET/CSV/SMARTSTORE/COUPANG/NONE |
| status | enum | queued/running/completed/failed/cancelled |
| conditions | json | 가격/마진/소스 조건 |
| progress | json | 단계별 진행률 |
| createdBy | string | 생성자 |
| createdAt | datetime | 생성일 |
| completedAt | datetime | 완료일 |

## 14.3 WholesaleSkuSnapshot

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 스냅샷 ID |
| runId | string | Run ID |
| sourcePlatform | enum | DOME/OWNERCLAN/ONCH/OTHER |
| sourceProductId | string | 외부 상품 ID |
| sourceSkuCode | string | 외부 SKU |
| rawPayload | json | 원본 데이터 |
| normalizedPayload | json | 정규화 데이터 |
| title | string | 상품명 |
| category | string | 카테고리 |
| wholesalePrice | integer | 도매가 |
| shippingFee | integer | 배송비 |
| stock | integer/null | 재고 |
| supplierExternalId | string | 외부 공급사 ID |
| imageUrls | string[] | 이미지 |
| hash | string | 중복/변경 감지 hash |
| collectedAt | datetime | 수집 시각 |

## 14.4 SourcingCandidate

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 후보 ID |
| runId | string | Run ID |
| snapshotId | string | 원본 스냅샷 |
| status | enum | unreviewed/recommended/watchlisted/approved/rejected/export_ready/exported |
| title | string | 표시 상품명 |
| representativeImageUrl | string | 대표 이미지 |
| normalizedCategory | string | 정규화 카테고리 |
| recommendedSalePrice | integer | 추천 판매가 |
| expectedMarginRate | decimal | 예상 마진율 |
| opportunityScore | integer | 0~100 |
| confidence | enum | high/medium/low/unknown |
| riskLevel | enum | none/warning/critical/blocked |
| createdAt | datetime | 생성일 |
| updatedAt | datetime | 수정일 |

## 14.5 OpportunityScore

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 점수 ID |
| candidateId | string | 후보 ID |
| totalScore | integer | 총점 |
| trendScore | integer | 트렌드 점수 |
| marginScore | integer | 마진 점수 |
| competitionScore | integer | 경쟁 점수 |
| supplierScore | integer | 공급사 점수 |
| inventoryScore | integer | 재고 점수 |
| contentQualityScore | integer | 콘텐츠 품질 점수 |
| channelFitScore | integer | 채널 적합 점수 |
| mongPetFitScore | integer/null | MongPet 점수 |
| confidence | enum | 신뢰도 |
| explanation | json | 근거 |
| scoreVersion | string | 점수 산식 버전 |
| createdAt | datetime | 생성일 |

## 14.6 RiskSignal

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 리스크 ID |
| candidateId | string | 후보 ID |
| type | enum | margin/competition/inventory/supplier/shipping/content/compliance/fit/duplicate/policy/data_quality |
| severity | enum | info/warning/critical/blocker |
| title | string | 리스크 제목 |
| description | string | 설명 |
| evidence | json | 근거 데이터 |
| fixSuggestion | string | 수정 제안 |
| createdAt | datetime | 생성일 |

## 14.7 MarketProductMatch

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 매칭 ID |
| candidateId | string | 후보 ID |
| source | string | 시장 데이터 소스 |
| externalProductId | string | 외부 상품 ID |
| title | string | 상품명 |
| price | integer | 가격 |
| mallName | string | 몰명 |
| productUrl | string | 상품 URL |
| imageUrl | string | 이미지 |
| titleSimilarity | decimal | 상품명 유사도 |
| imageSimilarity | decimal | 이미지 유사도 |
| overallSimilarity | decimal | 종합 유사도 |
| collectedAt | datetime | 수집일 |

## 14.8 TrendSignal

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 트렌드 ID |
| runId | string | Run ID |
| candidateId | string/null | 후보 ID |
| keyword | string | 키워드 |
| source | string | 데이터 소스 |
| period | string | 분석 기간 |
| direction | enum | rising/stable/falling/unknown |
| momentum | decimal | 상승/하락 지표 |
| seasonality | string | 시즌성 |
| rawData | json | 원본 추이 |
| collectedAt | datetime | 수집일 |

## 14.9 Decision

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 결정 ID |
| candidateId | string | 후보 ID |
| decision | enum | approve/hold/reject/watchlist |
| reasonCode | string | 사유 코드 |
| memo | string | 메모 |
| decidedBy | string | 결정자 |
| decidedAt | datetime | 결정일 |
| scoreSnapshot | json | 결정 당시 점수 |
| sourceSnapshotId | string | 원본 스냅샷 |

## 14.10 ExportJob

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | Export Job ID |
| candidateId | string | 후보 ID |
| targetChannel | enum | MONGPET/CSV/SMARTSTORE/COUPANG |
| status | enum | ready/dry_run_requested/dry_run_passed/dry_run_failed/draft_create_requested/draft_created/draft_failed/cancelled |
| exportPackage | json | Export 데이터 |
| externalJobId | string | MongPet Import Job ID 등 |
| errorCode | string | 오류 코드 |
| errorMessage | string | 오류 메시지 |
| createdBy | string | 생성자 |
| createdAt | datetime | 생성일 |
| updatedAt | datetime | 수정일 |

## 14.11 AuditLog

| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 로그 ID |
| workspaceId | string | 워크스페이스 |
| actorId | string | 사용자 |
| action | string | 액션 |
| entityType | string | 대상 타입 |
| entityId | string | 대상 ID |
| before | json | 변경 전 |
| after | json | 변경 후 |
| ipAddress | string | IP |
| userAgent | string | User Agent |
| createdAt | datetime | 생성일 |

---

## 15. API 설계

## 15.1 Sourcing Run API

```text
POST   /api/sourcing-runs
GET    /api/sourcing-runs
GET    /api/sourcing-runs/:id
POST   /api/sourcing-runs/:id/cancel
POST   /api/sourcing-runs/:id/retry
GET    /api/sourcing-runs/:id/progress
GET    /api/sourcing-runs/:id/summary
```

### Create Run Request

```json
{
  "name": "2026 겨울 강아지 플리스 소싱",
  "mainCategory": "강아지 겨울옷",
  "keywords": ["플리스", "올인원", "패딩"],
  "excludeKeywords": ["고양이", "대형견 전용"],
  "targetChannel": "MONGPET",
  "sources": ["DOME", "OWNERCLAN"],
  "conditions": {
    "wholesalePriceMin": 3000,
    "wholesalePriceMax": 30000,
    "minimumMarginRate": 0.3,
    "minimumStock": 20,
    "season": "WINTER"
  },
  "marketResearch": {
    "useNaverShoppingSearch": true,
    "useNaverDataLab": true,
    "trendPeriod": "90D"
  }
}
```

## 15.2 Candidate API

```text
GET    /api/candidates
GET    /api/candidates/:id
POST   /api/candidates/:id/approve
POST   /api/candidates/:id/hold
POST   /api/candidates/:id/reject
POST   /api/candidates/:id/watchlist
POST   /api/candidates/bulk-action
GET    /api/candidates/:id/market-matches
GET    /api/candidates/:id/risks
GET    /api/candidates/:id/score
GET    /api/candidates/:id/audit
```

## 15.3 Watchlist API

```text
GET    /api/watchlist
POST   /api/watchlist
PATCH  /api/watchlist/:id
DELETE /api/watchlist/:id
POST   /api/watchlist/:id/recheck
GET    /api/watchlist/alerts
```

## 15.4 MongPet Export API

```text
POST   /api/export/mongpet/dry-run
POST   /api/export/mongpet/create-draft
GET    /api/export/jobs
GET    /api/export/jobs/:id
POST   /api/export/jobs/:id/retry
POST   /api/export/jobs/:id/cancel
GET    /api/export/jobs/:id/errors
```

### Dry-run Request

```json
{
  "candidateId": "cand_123",
  "targetChannel": "MONGPET",
  "exportPackageVersion": "1.0"
}
```

### Dry-run Response

```json
{
  "status": "FAILED",
  "blockingErrors": [
    {
      "field": "sizeChart.rows[0].chestCm",
      "code": "MISSING_REQUIRED_FIELD",
      "message": "가슴둘레 값이 누락되었습니다.",
      "fixSuggestion": "사이즈표를 보완하거나 OCR을 다시 실행하세요."
    }
  ],
  "warnings": [
    {
      "field": "compliance.kcNumber",
      "code": "KC_CONFIRM_REQUIRED",
      "message": "KC 번호 최종 확인이 필요합니다."
    }
  ]
}
```

## 15.5 Settings API

```text
GET    /api/settings/workspace
PATCH  /api/settings/workspace
GET    /api/settings/users
POST   /api/settings/users/invite
PATCH  /api/settings/users/:id/role
GET    /api/settings/data-sources
PATCH  /api/settings/data-sources/:id
GET    /api/settings/scoring-policy
PATCH  /api/settings/scoring-policy
GET    /api/settings/risk-policy
PATCH  /api/settings/risk-policy
GET    /api/settings/audit-logs
```

---

## 16. 시스템 아키텍처

### 16.1 전체 구조

```text
Frontend Web App
  │
  ▼
Backend API Server
  │
  ├─ Auth / RBAC
  ├─ Sourcing Run API
  ├─ Candidate API
  ├─ Decision API
  ├─ Export API
  ├─ Settings API
  │
  ├─ Job Queue
  │   ├─ Wholesale Collect Job
  │   ├─ Normalize Job
  │   ├─ Market Research Job
  │   ├─ Trend Analysis Job
  │   ├─ Scoring Job
  │   ├─ Watchlist Refresh Job
  │   └─ Export Job
  │
  ├─ External Integrations
  │   ├─ Dome Collector
  │   ├─ Ownerclan Collector
  │   ├─ Naver Shopping Search Adapter
  │   ├─ Naver DataLab Adapter
  │   ├─ MongPet Connector
  │   └─ Future Connectors
  │
  ├─ Scoring Engine
  ├─ Risk Analyzer
  ├─ LLM Assistant Layer
  └─ Audit Logger
  │
  ▼
Database / Object Storage / Cache
```

### 16.2 권장 기술 구조

기술 스택은 최종 개발 환경에 따라 달라질 수 있으나, 구조는 아래를 권장한다.

```text
Frontend: Next.js 또는 React 기반 Admin UI
Backend: Node.js/NestJS 또는 FastAPI
Database: PostgreSQL
Queue: BullMQ/Redis, 또는 cloud queue
Object Storage: S3 호환 저장소
Cache: Redis
Search: PostgreSQL full-text 또는 OpenSearch 후보
LLM: 상품명/요약/리스크 설명 생성에 제한적으로 사용
Observability: Sentry + structured logs + metrics
```

### 16.3 왜 Queue가 필요한가

소싱 작업은 즉시 응답형 API로 처리하면 안 된다.

```text
도매 상품 수집은 시간이 걸린다.
시장 조사 API 호출은 호출 제한이 있다.
유사 상품 매칭은 비용이 든다.
점수화는 다수 후보에 반복 적용된다.
Watchlist는 주기적으로 갱신된다.
Export는 실패/재시도가 필요하다.
```

따라서 Run 생성 API는 Job만 만들고, 실제 수집/분석은 비동기 Worker가 처리한다.

---

## 17. Job / Worker 설계

### 17.1 Job 목록

| Job | 목적 | 트리거 |
|---|---|---|
| collectWholesaleProducts | 도매 상품 수집 | Run 생성 |
| normalizeProducts | 상품 정규화 | 수집 완료 |
| deduplicateProducts | 중복 제거 | 정규화 완료 |
| collectMarketResearch | 시장 데이터 수집 | 후보 생성 후 |
| analyzeTrends | 트렌드 분석 | 후보 생성 후 |
| matchSimilarProducts | 유사 상품 매칭 | 시장 데이터 수집 후 |
| calculateMargins | 마진 계산 | 후보 생성 후 |
| scoreCandidates | 점수 산출 | 분석 완료 후 |
| analyzeRisks | 리스크 산출 | 점수 산출 전/후 |
| refreshWatchlist | Watchlist 재검토 | 스케줄 |
| mongPetDryRun | MongPet Dry-run 호출 | Export 요청 |
| mongPetCreateDraft | Product Draft 생성 | Dry-run 통과 후 |
| syncExportStatus | Export 상태 확인 | 스케줄/수동 |

### 17.2 재시도 정책

| 상황 | 재시도 |
|---|---|
| 외부 API 일시 오류 | exponential backoff |
| 인증 오류 | 재시도하지 않고 Admin 알림 |
| rate limit | 다음 window까지 지연 |
| 데이터 validation 실패 | 재시도하지 않고 Fix Required |
| 네트워크 timeout | 제한 횟수 재시도 |
| MongPet Dry-run 실패 | 데이터 수정 전 재시도 금지 |

### 17.3 Idempotency

다음 작업에는 idempotency key가 필수다.

```text
Sourcing Run 생성
도매 스냅샷 저장
Candidate 생성
Decision 저장
MongPet Dry-run
MongPet Draft 생성
CSV Export
```

---

## 18. 외부 API / 데이터 소스 검증

### 18.1 검증해야 할 항목

| 항목 | 설명 |
|---|---|
| API 사용 권한 | 계정/계약/승인 필요 여부 |
| 호출 제한 | 일/분/초 단위 제한 |
| 허용 데이터 | 수집/저장/재가공 가능 범위 |
| 상업적 사용 | 서비스 내 활용 가능 여부 |
| 응답 shape | 실제 필드와 문서 일치 여부 |
| 인증 방식 | API Key/OAuth/HMAC 등 |
| 장애 대응 | timeout, retry, rate limit |
| 데이터 보존 | 원본 저장 가능 기간 |
| 이미지 사용권 | 이미지 다운로드/재사용 가능 여부 |
| 약관 변경 | 변경 감지/재검토 절차 |

### 18.2 네이버 관련 참고

네이버 데이터랩 쇼핑인사이트는 네이버 통합검색 쇼핑 영역과 네이버쇼핑의 검색 클릭 추이를 JSON 형식으로 반환하는 API이며, 공식 문서상 쇼핑 분야/키워드별 추이를 조회할 수 있다.  
네이버 쇼핑 검색 API는 네이버 검색의 쇼핑 검색 결과를 XML 또는 JSON으로 반환하는 API다.  
네이버 커머스API는 스마트스토어의 주요 기능 또는 콘텐츠를 HTTP API로 호출할 수 있도록 제공되는 API다.

> 공식 문서는 반드시 구현 직전에 다시 확인한다. 호출 한도, 권한, 데이터 사용 범위는 변경될 수 있다.

### 18.3 쿠팡 관련 참고

쿠팡 Open API는 쿠팡 개발자 포털의 문서를 기준으로 연동 여부를 판단한다. 상품/주문/반품/정산 등 기능은 계정 권한과 정책에 따라 접근 범위가 다를 수 있다.

### 18.4 도매매/오너클랜 관련 검증

기존 구상에서 도매매/오너클랜은 핵심 도매 소스다. 하지만 실제 구현 전 반드시 아래를 확인해야 한다.

```text
상품 검색 API 존재 여부
카테고리 검색 방식
옵션/재고/가격 필드 구조
공급사 식별자 구조
상품 상세 이미지 제공 방식
발주 API와 상품 API의 SKU 매핑 방식
sandbox 제공 여부
rate limit
인증 방식
오류 응답 shape
품절/가격 변경 확인 방식
```

### 18.5 크롤링 관련 원칙

```text
약관상 금지된 크롤링은 하지 않는다.
robots.txt만 보고 허용이라고 단정하지 않는다.
공식 API가 있으면 공식 API를 우선한다.
HTML scraping을 해야 한다면 법무/약관 검토 후 제한적으로 한다.
사용자에게 실제 판매량처럼 보이는 표현을 하지 않는다.
출처와 수집 시각을 저장한다.
```

---

## 19. LLM / AI 사용 정책

### 19.1 LLM을 써도 되는 영역

| 영역 | 사용 가능 여부 | 설명 |
|---|---:|---|
| 상품명 후보 생성 | O | 원본 데이터 기반 |
| 키워드 정리 | O | 수집된 키워드 기반 |
| 추천 이유 요약 | O | 점수/근거 기반 |
| 리스크 설명 문장화 | O | RiskSignal 기반 |
| 리포트 요약 | O | 분석 결과 기반 |
| 카테고리 확장 | O | 검증 가능한 후보 생성 |
| 실제 판매량 추정 단정 | X | 할루시네이션 위험 |
| KC/법률 판단 최종 결정 | X | 사람 검토 필요 |
| 상품 자동 승인 | X | 최종 결정은 사용자 |

### 19.2 LLM Guardrail

```text
LLM 출력에는 source/evidence ID를 연결한다.
원본 데이터에 없는 성능/효과/소재를 만들어내지 않는다.
의학적 효과, 방수, 방한 성능 등은 원본 근거가 있을 때만 쓴다.
실제 판매량을 단정하지 않는다.
신뢰도 낮은 데이터는 낮다고 표시한다.
LLM 결과는 자동으로 최종 게시되지 않는다.
```

### 19.3 LLM 결과 저장

LLM 출력은 다음과 함께 저장한다.

```text
promptVersion
modelName
inputHash
outputText
sourceEvidenceIds
createdAt
reviewStatus
```

---

## 20. 보안 / 개인정보 / 권한

### 20.1 저장하면 안 되는 데이터

외부 소싱 프로젝트에는 다음 데이터를 저장하지 않는다.

```text
MongPet 고객 이름
전화번호
주소
결제정보
개별 주문 원본
개별 반품 상세 원본
펫 사진 원본
AI 피팅 이미지 원본
MongPet 운영자 비밀번호
MongPet 공급사 API Secret 원문
```

### 20.2 저장 가능한 데이터

```text
상품별 판매량 집계
상품별 조회수 집계
상품별 반품률 집계
상품별 마진율 집계
상품별 품절 횟수
상품별 공급사 지연률
카테고리별 성과 집계
익명화된 fit mismatch rate
```

### 20.3 Secret 관리

```text
API Secret은 암호화 저장한다.
UI에 Secret 전체값을 다시 보여주지 않는다.
Secret은 마지막 4자리만 표시한다.
키 변경/삭제는 Audit Log에 남긴다.
권한 없는 사용자는 Credential 화면 접근 불가.
```

### 20.4 RBAC 원칙

```text
조회 권한과 승인 권한을 분리한다.
승인 권한과 Export 권한을 분리한다.
자동 게시 정책 권한은 Owner/Admin만 가진다.
API Credential 권한은 Admin만 가진다.
```

### 20.5 Audit Log 필수 액션

```text
Run 생성/취소/재시도
상품 승인/보류/반려
Bulk Action
Export 요청
MongPet Draft 생성
자동 게시 정책 변경
API Credential 변경
Scoring Policy 변경
Risk Policy 변경
사용자 권한 변경
```

---

## 21. 운영 정책

### 21.1 데이터 보존

| 데이터 | 권장 보존 |
|---|---|
| 도매 원본 스냅샷 | 최소 1년, 정책에 따라 조정 |
| 추천 점수 스냅샷 | 최소 1년 |
| 사용자 결정 로그 | 최소 3년 또는 내부 정책 |
| Export 로그 | 최소 3년 또는 내부 정책 |
| API 호출 로그 | 90~180일 |
| 오류 로그 | 180일 |
| LLM 출력 | 최소 1년, 민감 데이터 제외 |

### 21.2 알림 정책

알림이 필요한 상황:

```text
Run 완료
Run 실패
추천 상품 수가 기준 이상
Watchlist 조건 충족
MongPet Dry-run 실패
MongPet Draft 생성 성공
MongPet Draft 생성 실패
API Credential 만료 임박
외부 API 호출 한도 초과
공급사 데이터 수집 실패 반복
```

### 21.3 장애 대응

| 장애 | 대응 |
|---|---|
| 도매 API 장애 | 해당 소스 일시 중지, Run 부분 완료 처리 |
| 시장 데이터 API 장애 | Trend/Market confidence 낮춤 |
| LLM 장애 | 상품명/요약 생성 생략, 핵심 점수는 유지 |
| MongPet API 장애 | Export Queue에 pending/failed 기록, 재시도 |
| DB 장애 | 전체 서비스 read/write 제한, 알림 |
| Queue 장애 | Run 생성 제한, 진행 중 job 재처리 |

---

## 22. 성공 지표 KPI

### 22.1 소싱 효율 KPI

| KPI | 설명 |
|---|---|
| Time to Shortlist | 후보 shortlist까지 걸리는 시간 |
| Candidate Review Time | 후보 1개 검토 평균 시간 |
| Approved per Run | Run당 승인 상품 수 |
| Rejected by Rule | 자동 제외 비율 |
| Manual Search Reduction | 수동 조사 시간 절감률 |

### 22.2 추천 품질 KPI

| KPI | 설명 |
|---|---|
| Approval Rate | 추천 상품 중 승인 비율 |
| Export Success Rate | Export 성공률 |
| Post-listing Conversion | 등록 후 구매전환율 |
| Return Rate | 등록 상품 반품률 |
| Gross Margin Realization | 예상 마진 대비 실제 마진 |
| Stockout Rate | 품절 발생률 |
| Supplier Delay Rate | 공급사 지연률 |

### 22.3 MongPet 연동 KPI

| KPI | 설명 |
|---|---|
| Dry-run Pass Rate | MongPet 검증 통과율 |
| Draft Creation Success Rate | Draft 생성 성공률 |
| Draft to Publish Rate | Draft가 게시까지 간 비율 |
| Import Error Rate | Import 오류율 |
| Required Fix Count | 상품당 수정 필요 항목 수 |

---

## 23. 테스트 계획

### 23.1 단위 테스트

```text
마진 계산
점수 산식
리스크 룰
중복 감지
카테고리 확장
Export Package 생성
권한 체크
Idempotency 처리
```

### 23.2 통합 테스트

```text
Run 생성 → 도매 수집 → 정규화 → 점수화
후보 승인 → Export Package 생성
MongPet Dry-run 실패 → 수정 → 재시도
MongPet Draft 생성 성공
Watchlist 조건 충족 알림
API rate limit 처리
```

### 23.3 E2E 테스트 시나리오

#### 시나리오 1: 정상 소싱

```text
새 Run 생성
도매 상품 100개 수집
추천 상품 10개 생성
사용자 3개 승인
MongPet Dry-run 통과
Product Draft 생성
```

#### 시나리오 2: 필수 필드 누락

```text
상품 승인
MongPet Dry-run 실행
사이즈표 누락 오류 반환
사용자가 사이즈표 보완
재시도 통과
```

#### 시나리오 3: 마진 부족 자동 제외

```text
도매가 높은 상품 수집
판매가 대비 마진율 0 이하
RiskSignal blocker 생성
Candidate 상태 blocked
```

#### 시나리오 4: 외부 API 장애

```text
네이버 API timeout
Market Research 일부 실패
Candidate confidence low
Run은 partial completed
사용자에게 데이터 부족 표시
```

### 23.4 UX 테스트

```text
사용자가 100개 후보 중 TOP 5를 10분 안에 고를 수 있는가?
사용자가 추천 이유와 리스크를 이해하는가?
사용자가 Export 실패 이유를 보고 수정할 수 있는가?
사용자가 점수를 과신하지 않는가?
Candidate List에서 비교가 쉬운가?
Candidate Detail에서 정보가 과하지 않은가?
```

---

## 24. 구현 전 반드시 결정해야 할 사항

### 24.1 비즈니스 결정

| 질문 | 결정 필요 |
|---|---|
| 1차 대상은 펫 의류만인가, 일반 상품도 포함인가 | 필수 |
| MongPet 전용 내부 도구인가, 범용 SaaS 전제인가 | 필수 |
| 1차 Export 대상은 MongPet만인가 | 필수 |
| 자동 게시를 언제부터 허용할 것인가 | 필수 |
| 점수 산식 preset은 몇 개로 시작할 것인가 | 필수 |
| 외부 API 비용 한도는 얼마인가 | 필수 |

### 24.2 기술 결정

| 질문 | 결정 필요 |
|---|---|
| 백엔드 스택 | 필수 |
| Queue 시스템 | 필수 |
| 이미지 유사도 방식 | 선택 |
| LLM 사용 모델 | 선택 |
| Search index 필요 여부 | 선택 |
| Object Storage 사용 여부 | 필수 |
| MongPet API 인증 방식 | 필수 |

### 24.3 운영 결정

| 질문 | 결정 필요 |
|---|---|
| 승인 권한자는 누구인가 | 필수 |
| Export 권한자는 누구인가 | 필수 |
| 반려 상품 재추천 방지 기간 | 필수 |
| Watchlist 갱신 주기 | 필수 |
| API 호출 한도 초과 시 처리 | 필수 |
| 데이터 보존 기간 | 필수 |

### 24.4 법무/정책 결정

| 질문 | 결정 필요 |
|---|---|
| 외부 쇼핑몰 데이터 수집 방식이 약관에 맞는가 | 필수 |
| 이미지 재사용 가능 범위는 무엇인가 | 필수 |
| 도매 상품 상세 설명 재사용 가능 여부 | 필수 |
| 상품명 생성 시 상표권/브랜드명 사용 제한 | 필수 |
| KC/표시사항 최종 책임 프로세스 | 필수 |

---

## 25. 리스크와 대응

| 리스크 | 가능성 | 영향 | 대응 |
|---|---:|---:|---|
| 외부 API 응답 shape 변경 | 중 | 높음 | contract test, schema version |
| 외부 API 호출 제한 초과 | 중 | 중 | rate limit budget, cache |
| 크롤링/약관 문제 | 중 | 높음 | 공식 API 우선, 법무 검토 |
| AI 추천 과신 | 높음 | 중 | confidence, 근거, human approval |
| 상품 자동 게시 사고 | 중 | 높음 | Draft 기본, 자동 게시 제한 |
| 마진 계산 오류 | 중 | 높음 | 계산식 테스트, 수수료 설정 검증 |
| 중복 상품 추천 | 높음 | 중 | 중복 감지, 반려 이력 |
| 공급사 불안정 | 중 | 높음 | Supplier Score, Watchlist |
| MongPet Import 실패 | 중 | 중 | Dry-run, 오류 UX, 재시도 |
| 데이터 부족 상품 오추천 | 높음 | 중 | confidence low, warning |
| 이미지 사용권 문제 | 중 | 높음 | 출처/약관 확인, 이미지 정책 |
| 비용 증가 | 중 | 중 | 호출량/LLM 비용 모니터링 |

---

## 26. MVP 범위

### 26.1 1차 MVP 필수

```text
로그인/RBAC 기본
Dashboard 기본
Sourcing Run 생성
도매매/오너클랜 상품 수집 adapter 기본
상품 원본 스냅샷 저장
상품 정규화
후보 목록
시장 가격 비교 기본
트렌드 데이터 기본
마진 계산
Opportunity Score v1
Risk Analyzer v1
Candidate Detail
승인/보류/반려/Watchlist
MongPet Export Package 생성
MongPet Dry-run 연동
MongPet Product Draft 생성 연동
Export Queue
Audit Log 기본
```

### 26.2 MVP에서 제외

```text
자동 게시
다중 채널 자동 등록
고급 ML 예측
완전 자동 광고
정산/주문/CS 처리
모든 외부 쇼핑몰 실시간 조사
복잡한 이미지 유사도 고도화
SaaS 결제/구독
```

### 26.3 MVP 완료 기준

```text
사용자가 카테고리 입력 후 Run을 실행할 수 있다.
도매 상품 후보가 수집된다.
추천 점수와 마진이 표시된다.
후보 상세에서 추천 이유와 리스크를 볼 수 있다.
사용자가 상품을 승인할 수 있다.
승인 상품을 MongPet Dry-run에 보낼 수 있다.
Dry-run 통과 상품은 MongPet Product Draft로 생성된다.
실패 사유는 사용자가 수정할 수 있는 형태로 표시된다.
```

---

## 27. 로드맵

### Phase 0. 계약/데이터 검증

```text
도매매 상품 API 확인
오너클랜 상품 API 확인
네이버 API 사용 범위 확인
MongPet Import Gateway 계약 확정
데이터 스키마 확정
점수 산식 v1 확정
UI/UX 디자인 확정
```

### Phase 1. Sourcing MVP

```text
Run 생성
도매 상품 수집
정규화
후보 목록/상세
마진 계산
기본 점수
기본 리스크
승인/보류/반려
```

### Phase 2. Market/Trend 고도화

```text
시장 가격 비교
트렌드 분석
유사 상품 매칭
키워드/상품명 추천
리포트
```

### Phase 3. MongPet Connector

```text
Export Package
Local Validation
MongPet Dry-run
Draft 생성
Export Queue
오류 수정 UX
```

### Phase 4. Feedback Loop

```text
MongPet 성과 집계 수신
추천 점수 보정
공급사 신뢰도 보정
반품/핏 불일치 반영
```

### Phase 5. Multi-channel 확장

```text
CSV Export 고도화
SmartStore Connector 후보
Coupang Connector 후보
Workspace/SaaS 기능
고급 권한/조직 관리
```

---

## 28. 개발 착수 전 체크리스트

### 제품/기획

| 체크 | 항목 |
|---|---|
|  | 1차 대상 카테고리 확정 |
|  | 1차 도매 소스 확정 |
|  | 1차 대상 채널 확정 |
|  | 승인/Export 권한 정책 확정 |
|  | 점수 산식 v1 확정 |
|  | 자동 제외 조건 확정 |
|  | MVP 완료 기준 확정 |

### 디자인

| 체크 | 항목 |
|---|---|
|  | Claude 디자인 산출물 생성 |
|  | IA 확정 |
|  | Candidate List 확정 |
|  | Candidate Detail 확정 |
|  | Export Queue 확정 |
|  | Empty/Error State 확정 |
|  | 디자인 시스템 확정 |

### 백엔드

| 체크 | 항목 |
|---|---|
|  | DB 모델 확정 |
|  | Queue 설계 확정 |
|  | 외부 API contract test |
|  | MongPet Import API 계약 확정 |
|  | RBAC 정책 확정 |
|  | Secret 관리 방식 확정 |
|  | Audit Log 설계 확정 |

### 운영/법무

| 체크 | 항목 |
|---|---|
|  | 외부 API 약관 검토 |
|  | 이미지/상세 데이터 사용 범위 검토 |
|  | 개인정보 저장 범위 검토 |
|  | 데이터 보존 정책 확정 |
|  | 장애/알림 정책 확정 |

---

## 29. 최종 권고

이 프로젝트는 처음부터 거대한 AI 자동 판매 시스템으로 만들면 안 된다.

처음 목표는 명확해야 한다.

```text
상품을 자동으로 팔게 하는 시스템이 아니라,
팔 만한 상품을 근거 있게 고르게 해주는 시스템.
```

그리고 MongPet과의 연결도 처음부터 자동 게시가 아니라 Product Draft 방식이어야 한다.

```text
외부 프로젝트 승인
→ MongPet Dry-run
→ Product Draft 생성
→ MongPet 최종 검수
→ 게시
```

이 구조가 가장 안전하고 확장성도 좋다.

장기적으로는 다음 방향으로 발전시킬 수 있다.

```text
1. 내부 소싱 도구
2. MongPet Product Draft 자동화
3. MongPet 성과 피드백 기반 추천 개선
4. 다중 채널 Export
5. 범용 상품 소싱 SaaS
```

즉, 이 프로젝트의 장기 포지션은 다음과 같다.

```text
Commerce Product Intelligence Platform
```

하지만 1차 구현은 아래에 집중해야 한다.

```text
도매 상품 수집
시장 가격/트렌드 분석
마진 계산
리스크 판단
추천 점수
사용자 최종 승인
MongPet Product Draft Export
```

---

## 30. 부록 A: 화면 목록 요약

| 화면 | 1차 MVP | 중요도 |
|---|---:|---:|
| Dashboard | O | 높음 |
| New Sourcing Run | O | 높음 |
| Run List | O | 중간 |
| Run Detail | O | 높음 |
| Candidate List | O | 매우 높음 |
| Candidate Detail | O | 매우 높음 |
| Candidate Compare | △ | 높음 |
| Watchlist | O | 중간 |
| MongPet Export Queue | O | 매우 높음 |
| Report | △ | 중간 |
| Settings | O | 높음 |
| Audit Log | △ | 중간 |

---

## 31. 부록 B: Claude 디자인 산출물 이후 개발 반영 방식

사용자가 Claude 디자인용 프롬프트로 UI/UX 산출물을 받은 뒤, 이 프로젝트에서는 다음 방식으로 반영한다.

```text
1. Claude 디자인 산출물 수령
2. 이 문서의 IA/화면 목록/UX 원칙과 충돌 여부 검토
3. Candidate List, Candidate Detail, Export Queue를 우선 확정
4. 디자인 시스템 토큰 확정
5. 컴포넌트 inventory 작성
6. 프론트엔드 화면 구현 범위 확정
7. 백엔드 API와 화면 데이터 매핑
8. Empty/Loading/Error State 구현 체크리스트 작성
9. QA 시나리오에 디자인 상태 반영
```

주의할 점:

```text
Claude 디자인 결과가 예쁘더라도 제품 구조와 다르면 그대로 쓰면 안 된다.
특히 자동 게시, 점수 과신, 리스크 은폐, 쇼핑몰형 카드 UI 과다 사용은 수정해야 한다.
디자인 결과는 반드시 이 문서의 안전 구조와 맞춰야 한다.
```

---

## 32. 부록 C: 공식 문서 확인 대상

구현 직전 다음 공식 문서를 다시 확인한다.

```text
Naver Developers - DataLab Shopping Insight API
Naver Developers - Search Shopping API
Naver Commerce API Center
Coupang Open API Developer Portal
도매매 API/제휴 문서
오너클랜 API/제휴 문서
온채널 API/제휴 문서, 사용할 경우
MongPet Import Gateway 내부 문서
```

특히 다음은 변경될 수 있으므로 문서 작성 시점의 기억이나 예전 자료를 믿으면 안 된다.

```text
호출 제한
인증 방식
허용 데이터 범위
저장 가능 여부
상업적 사용 가능 여부
이미지/상세 설명 재사용 가능 여부
응답 필드
에러 코드
```

---

## 33. 부록 D: 용어 정의

| 용어 | 의미 |
|---|---|
| Sourcing Run | 특정 조건으로 상품을 수집/분석하는 작업 단위 |
| Candidate | 분석 대상 상품 후보 |
| Snapshot | 수집 시점의 원본 상품 데이터 |
| Opportunity Score | 판매 가능성 점수 |
| Confidence | 점수 신뢰도 |
| Risk Signal | 상품의 위험 요소 |
| Watchlist | 지금은 보류하지만 추적할 상품 |
| Export Package | 외부 채널로 보낼 상품 데이터 묶음 |
| MongPet Connector | MongPet으로 상품 초안을 보내는 연결 모듈 |
| Dry-run | 실제 생성 없이 검증만 하는 과정 |
| Product Draft | 실제 상품 게시 전 초안 |
| Blocker | 승인/Export를 막아야 하는 치명 조건 |
| Feedback Loop | 판매 성과를 다시 점수에 반영하는 구조 |

---

## 34. 최종 한 줄 정리

`External Sourcing Engine`은 상품을 자동으로 판매하는 시스템이 아니라, 상품을 잘 고르게 해주는 시스템이며, MongPet에는 직접 게시가 아니라 검증 가능한 Product Draft로 연결되어야 한다.


<!-- SOURCE_ORIGINAL_END: MongPet_External_Sourcing_Project_Ultra_PRD_UIUX_v1.md -->


---

# 원문 부록 — MongPet_External_Sourcing_Project_Planning_v1.md

<!-- SOURCE_ORIGINAL_START: MongPet_External_Sourcing_Project_Planning_v1.md -->

# MongPet 외부 프로젝트 기획서 v1.0

> 문서 목적: MongPet 본체와 분리된 외부 프로젝트, 즉 도매 상품을 수집하고 시장성·마진·트렌드·경쟁 강도·리스크를 분석해 판매할 만한 상품 후보를 추천하는 시스템을 정의한다.  
> 기준일: 2026-05-22  
> 문서 성격: 개발자 전달용 PRD + 시스템 설계서 + 데이터/점수화 설계서 + MongPet 연동 설계서  
> 핵심 판단: 이 프로젝트는 “MongPet 프로덕션”이 아니라 “상품 판단 엔진”이어야 한다.

---

## 0. 최종 결론

외부 프로젝트는 MongPet 본체와 분리된 상품 소싱·시장조사·의사결정 시스템으로 설계한다.

이 프로젝트의 역할은 다음과 같다.

1. 도매매·오너클랜 등 도매 상품을 수집한다.
2. 사용자가 입력한 카테고리와 조건에 맞는 후보를 찾는다.
3. 유사 상품 가격, 트렌드, 경쟁 강도, 키워드, 마진, 리스크를 분석한다.
4. 상품별 판매 가능성 점수와 추천 이유를 제공한다.
5. 사용자가 최종 승인한 상품을 MongPet 또는 다른 판매 채널로 내보낼 준비를 한다.
6. MongPet으로 보낼 경우, 직접 DB에 쓰지 않고 MongPet Import Gateway를 호출한다.

이 프로젝트는 처음부터 MongPet 전용으로만 만들 수도 있지만, 객관적으로는 범용 Product Sourcing Engine으로 설계하고 MongPet은 하나의 Channel Connector로 두는 편이 더 확장성이 좋다.

```text
외부 프로젝트 = Generic Product Sourcing Engine
MongPet = Channel Connector 중 하나
```

다만 MongPet 전용 기능, 예를 들어 펫 의류 사이즈 적합성, AI 피팅 준비도, 견종 적합성, MongPet Fit Score는 MongPet Connector 내부에 별도 모듈로 둔다.

---

## 1. 프로젝트 정의

### 1.1 프로젝트명 후보

| 후보 | 설명 |
|---|---|
| MongPet Sourcing Engine | MongPet 전용 느낌이 강함 |
| Product Sourcing Engine | 범용 소싱 SaaS로 확장 가능 |
| Commerce Opportunity Engine | 상품 기회 탐색 엔진 느낌 |
| Wholesale Product Intelligence | 도매 상품 분석 강조 |
| Sourcing OS | 운영체제 느낌, 장기 SaaS에 적합 |

이 문서에서는 임시로 `External Sourcing Engine`이라고 부른다.

### 1.2 한 줄 정의

External Sourcing Engine은 도매 상품 API와 시장 데이터를 결합해 판매 가능성이 높은 상품을 발굴하고, 마진·경쟁·트렌드·리스크를 점수화해 사용자가 상품 소싱 결정을 빠르게 내릴 수 있도록 돕는 웹 기반 상품 의사결정 시스템이다.

### 1.3 해결하려는 문제

| 문제 | 설명 |
|---|---|
| 상품이 너무 많다 | 도매매·오너클랜 상품이 많아 사람이 일일이 보기 어렵다 |
| 실제로 팔릴지 모르겠다 | 도매 상품만 보고 판매 가능성을 판단하기 어렵다 |
| 가격 비교가 번거롭다 | 유사 상품의 시장가를 수동으로 조사해야 한다 |
| 트렌드를 놓치기 쉽다 | 시즌성, 인기 키워드, 스타일 변화를 계속 추적해야 한다 |
| 마진 계산이 번거롭다 | 도매가, 배송비, 수수료, 광고비를 따로 계산해야 한다 |
| 경쟁 강도를 보기 어렵다 | 유사 상품이 얼마나 많은지, 상위 상품 특징이 뭔지 알기 어렵다 |
| 상품 등록 전 리스크가 많다 | 재고, 이미지, KC, 사이즈표, 공급사 안정성 등을 따로 봐야 한다 |
| 승인 후 등록 연결이 끊긴다 | 좋은 상품을 골라도 실제 판매 사이트에 올리는 과정이 수동이다 |

### 1.4 핵심 가치

```text
상품 탐색 시간을 줄인다.
상품 판단의 근거를 만든다.
상품 등록 후보의 우선순위를 정한다.
팔면 안 되는 상품을 걸러낸다.
MongPet 또는 다른 채널에 등록 가능한 패키지로 만든다.
```

---

## 2. 프로젝트 범위

### 2.1 포함 범위

| 영역 | 포함 기능 |
|---|---|
| 도매 상품 수집 | 도매매, 오너클랜, 추후 온채널/기타 |
| 카테고리 검색 | 사용자가 입력한 카테고리와 연관 카테고리 확장 |
| 상품 원본 스냅샷 | 도매가, 이미지, 옵션, 재고, 상세, 공급사 정보 저장 |
| 시장 가격 비교 | 유사 상품의 가격대/리뷰/키워드 비교 |
| 트렌드 분석 | 인기 키워드, 시즌성, 상승 카테고리 |
| 경쟁 강도 분석 | 유사 상품 수, 상위 상품 가격·리뷰·키워드 |
| 마진 계산 | 도매가, 배송비, 수수료, 광고비 반영 |
| 판매 가능성 점수 | 트렌드, 마진, 가격, 경쟁, 재고, 공급사 종합 |
| 리스크 분석 | 낮은 마진, 품절, 이미지 품질, KC, 사이즈표, 경쟁 과다 |
| 상품 추천 | TOP 추천, 보류, 제외, Watchlist |
| 키워드/상품명 추천 | SEO/검색 노출용 상품명 후보 |
| 리포트 | 카테고리별 분석 리포트 |
| 의사결정 워크플로우 | 승인/보류/반려/Watchlist |
| MongPet Export | 승인 상품을 MongPet Import Gateway로 전송 |
| 성과 피드백 | MongPet 판매 성과를 받아 점수 개선 |

### 2.2 제외 범위

| 제외 기능 | 제외 이유 |
|---|---|
| MongPet 프로덕션 DB 직접 접근 | 보안·무결성 리스크 |
| 고객 개인정보 저장 | 소싱 판단에 불필요 |
| 결제/주문 처리 | MongPet 본체 영역 |
| CS/반품 처리 | MongPet 본체 영역 |
| 정산 지급 | MongPet 본체 영역 |
| 외부 사이트 무단 크롤링 | 정책·법적·차단 리스크 |
| 완전 자동 상품 게시 | 초기 리스크 큼 |
| 광고 자동 집행 | 별도 프로젝트 수준 |
| 실제 판매량 단정 | 외부에서 정확히 알기 어려움, 대체 지표 사용 |

---

## 3. 구조적 판단

### 3.1 MongPet 전용 vs 범용 SaaS

| 선택지 | 장점 | 단점 | 판단 |
|---|---|---|---|
| MongPet 전용 | 빠르게 만들 수 있고 MongPet Fit Score 반영 쉬움 | 다른 카테고리/셀러 확장 어려움 | 내부 도구라면 가능 |
| 범용 Sourcing Engine + MongPet Connector | 장기 확장성 좋음, 다른 채널 적용 가능 | 초기 설계가 조금 복잡함 | 추천 |

최종 권고는 범용 구조다.

```text
Core Sourcing Engine
├─ Generic scoring
├─ Wholesale collectors
├─ Market research
├─ Decision workflow
└─ Channel connectors
   ├─ MongPet Connector
   ├─ SmartStore Connector 후보
   ├─ Coupang Connector 후보
   └─ CSV Export
```

### 3.2 MongPet Connector의 특수성

MongPet 채널로 보낼 상품은 일반 의류/상품과 다르게 다음 추가 검증이 필요하다.

| MongPet 전용 검증 | 설명 |
|---|---|
| 펫 카테고리 적합성 | 강아지 의류/용품인지 |
| 사이즈표 4축 가능성 | 목둘레, 가슴둘레, 등길이, 체중 |
| 견종 적합성 | 말티즈, 푸들, 포메, 비숑 등 체형 적합도 |
| AI 피팅 준비도 | 의류 이미지 품질, segmentation 가능성 |
| KC/Dual Label | 표시사항·인증 리스크 |
| SupplierSku 매핑 | 주문 후 자동 발주 가능성 |
| 도매 플랫폼 자동화 가능성 | 도매매/오너클랜은 자동, 온채널은 수동 |

---

## 4. 사용자 정의

### 4.1 1차 사용자

| 사용자 | 설명 |
|---|---|
| MongPet 사장/상품 결정자 | MongPet에 올릴 상품 후보를 찾고 승인 |
| 상품 운영자 | 후보 상품을 검토하고 등록 준비 |
| 온라인 쇼핑몰 셀러 | 도매 상품 기반 판매 상품 탐색 |
| 위탁판매 셀러 | 재고 없이 판매할 상품 발굴 |
| 의류 소싱 담당자 | 의류 카테고리별 트렌드/가격 분석 |

### 4.2 사용자가 입력하는 것

| 입력 | 설명 |
|---|---|
| 카테고리 | 예: 강아지 겨울옷, 여성 니트, 남성 반팔 |
| 판매 채널 | MongPet, 스마트스토어, 쿠팡, CSV 등 |
| 도매가 범위 | 최소/최대 도매가 |
| 목표 판매가 | 희망 판매 가격대 |
| 최소 마진율 | 예: 30% 이상 |
| 시즌 | 봄, 여름, 가을, 겨울, 명절 등 |
| 스타일 | 데일리, 프리미엄, 실용, 트렌디 등 |
| 제외 조건 | 특정 공급사, 낮은 마진, 품절 가능성 등 |
| 조사 범위 | 네이버쇼핑, 검색 API, 자체 데이터 등 |
| 추천 개수 | TOP 10, TOP 30 등 |

### 4.3 시스템이 출력하는 것

| 출력 | 설명 |
|---|---|
| 추천 상품 목록 | 판매 가능성이 높은 후보 |
| 상품별 점수 | opportunity score |
| 추천 이유 | 사람이 이해 가능한 근거 |
| 리스크 | 주의해야 할 항목 |
| 예상 판매가 | 시장가와 마진 기반 추천 |
| 예상 마진 | 순이익, 마진율, 손익분기 가격 |
| 경쟁 상품 비교 | 유사 상품 가격/리뷰/키워드 |
| 트렌드 분석 | 인기 키워드, 시즌성, 상승 추세 |
| 상품명/키워드 | 판매 채널별 상품명 후보 |
| 보류/제외 상품 | 당장 팔기 어려운 상품 |
| 리포트 | 의사결정용 문서 |
| Export Package | MongPet 또는 다른 채널 등록용 데이터 |

---

## 5. 핵심 사용자 흐름

### 5.1 기본 소싱 흐름

```text
1. 사용자가 카테고리와 조건을 입력한다.
2. 시스템이 도매 API에서 상품을 수집한다.
3. 상품 원본 스냅샷을 저장한다.
4. 시스템이 상품을 1차 필터링한다.
5. 유사 상품 시장 가격을 조사한다.
6. 키워드/트렌드/경쟁 강도를 분석한다.
7. 마진을 계산한다.
8. 상품별 판매 가능성 점수를 계산한다.
9. 추천/보류/제외로 분류한다.
10. 사용자가 추천 상품을 검토한다.
11. 사용자가 승인/보류/반려한다.
12. 승인 상품을 MongPet 또는 다른 채널로 export한다.
```

### 5.2 MongPet 전송 흐름

```text
1. 사용자가 후보 상품을 MongPet 등록 대상으로 승인한다.
2. 시스템이 MongPet Connector를 실행한다.
3. MongPet 채널 전용 검사를 수행한다.
   - 펫 카테고리 여부
   - 사이즈표 여부
   - AI 피팅 준비도
   - KC/Dual Label 위험
   - SupplierSku 정보
4. 시스템이 MongPet dry-run API를 호출한다.
5. MongPet이 검증 결과를 반환한다.
6. 실패 항목은 수정/보류/반려한다.
7. 통과 상품은 MongPet Product Draft로 생성한다.
8. 외부 프로젝트는 import 결과를 저장한다.
```

### 5.3 Watchlist 흐름

```text
1. 상품은 좋지만 가격/재고/트렌드 조건이 부족하다.
2. 사용자가 Watchlist에 추가한다.
3. 시스템이 가격, 재고, 트렌드 신호를 주기적으로 확인한다.
4. 조건이 좋아지면 재추천한다.
5. 사용자가 승인하면 export한다.
```

---

## 6. 기능 모듈 상세

## 6.1 Wholesale Collector

### 목적

도매 플랫폼에서 상품 데이터를 수집하고 표준화한다.

### 1차 대상

| 플랫폼 | 역할 | 비고 |
|---|---|---|
| 도매매 | 1순위 도매 API | 상품 수집, 발주 연동 후보 |
| 오너클랜 | 2순위 도매 API | 상품 수집, 발주 연동 후보 |
| 온채널 | 후보/수동 | MongPet 자동 발주에는 부적합 가능성 |
| 직접계약 공급사 | 추후 | CSV/API 가능 |

### 수집 필드

| 필드 | 설명 |
|---|---|
| `sourcePlatform` | DOMEGGOOK / OWNERCLAN / ONCH / OTHER |
| `sourceProductId` | 외부 상품 ID |
| `sourceSkuCode` | 외부 SKU |
| `supplierExternalKey` | 외부 공급사 식별자 |
| `title` | 원본 상품명 |
| `categoryPath` | 원본 카테고리 |
| `supplyPrice` | 도매가 |
| `consumerPrice` | 소비자가 |
| `images` | 대표/상세 이미지 |
| `options` | 색상/사이즈/옵션 |
| `stock` | 재고 |
| `shippingFee` | 배송비 |
| `shippingPolicy` | 배송 정책 |
| `returnPolicy` | 반품 정책 |
| `descriptionHtml` | 상세 설명 |
| `kcInfo` | KC/인증 정보 |
| `updatedAtSource` | 원천 업데이트 시점 |

### 표준화 규칙

1. 가격은 원화 integer로 변환한다.
2. 재고는 숫자 또는 `UNKNOWN`으로 표현한다.
3. 옵션은 색상/사이즈/기타 속성으로 분리한다.
4. 이미지 URL은 원본과 cache URL을 모두 저장한다.
5. 카테고리는 내부 표준 카테고리로 매핑한다.
6. source snapshot hash를 생성한다.

### 원본 스냅샷 저장 이유

도매 상품은 가격, 이미지, 재고, 상세 설명이 바뀔 수 있다. 추천 당시 어떤 데이터를 기준으로 판단했는지 추적하려면 원본 스냅샷을 저장해야 한다.

---

## 6.2 Category Expansion

### 목적

사용자가 입력한 카테고리만 보지 않고 연관 카테고리와 하위 키워드를 확장한다.

### 예시

사용자 입력:

```text
강아지 겨울옷
```

확장 후보:

```text
강아지 패딩
강아지 플리스
강아지 올인원
강아지 니트
강아지 후리스
강아지 방한복
강아지 조끼
말티즈 겨울옷
푸들 겨울옷
소형견 겨울옷
```

### 확장 기준

1. 동의어
2. 시즌 키워드
3. 대상 고객/견종
4. 상품 형태
5. 소재
6. 스타일
7. 가격대
8. 인기 검색어
9. 과거 승인 상품 키워드

---

## 6.3 Market Research Collector

### 목적

도매 상품이 시장에서 어느 정도 가격 경쟁력과 수요 신호를 갖는지 판단한다.

### 데이터 수집 원칙

1. 공식 API와 허용된 공개 데이터 중심으로 수집한다.
2. 각 사이트 정책과 robots/약관을 준수한다.
3. 실제 판매량을 직접 확인할 수 없는 경우 “판매량 추정”이라고 표현한다.
4. 리뷰 수, 가격대, 노출 순위, 키워드, 리뷰 증가 속도 같은 대체 지표를 사용한다.
5. 신뢰도가 낮은 데이터에는 confidence를 낮게 부여한다.

### 조사 항목

| 항목 | 설명 |
|---|---|
| 유사 상품 수 | 경쟁 강도 |
| 유사 상품 평균가 | 판매가 기준 |
| 최저가/상위가 | 가격 포지션 |
| 리뷰 수 | 수요 대체 지표 |
| 평점 | 품질/만족도 참고 |
| 상품명 키워드 | 네이밍 전략 |
| 대표 이미지 패턴 | 상세페이지 전략 |
| 배송 조건 | 경쟁력 판단 |
| 상위 노출 상품 특징 | 시장 표준 파악 |

### 주의

“이 상품은 1,000개 팔렸다”처럼 외부에서 확인되지 않는 실제 판매량을 단정하면 안 된다. 시스템 출력은 다음과 같이 표현해야 한다.

```text
판매량 직접 확인값이 아니라, 리뷰 수·가격대·노출 패턴·검색 키워드 기반의 판매 가능성 추정입니다.
```

---

## 6.4 Trend Analyzer

### 목적

카테고리와 키워드의 시즌성·상승세·현재 노출 패턴을 분석한다.

### 분석 항목

| 항목 | 설명 |
|---|---|
| 검색 키워드 추이 | 최근 상승/하락 |
| 시즌성 | 계절별 판매 가능성 |
| 연관 검색어 | 확장 키워드 |
| 카테고리 관심도 | 카테고리별 수요 신호 |
| 스타일 키워드 | 데일리, 프리미엄, 보온 등 |
| 색상/소재 패턴 | 자주 등장하는 상품 속성 |
| 급상승 키워드 | 기회 상품 후보 |

### 출력 예시

```text
키워드: 강아지 플리스
트렌드 점수: 78/100
해석: 겨울 시즌 진입 전 검색 증가 가능성이 높음.
연관 키워드: 강아지 후리스, 소형견 겨울옷, 강아지 올인원
주의: 겨울 성수기 이후 급격히 수요가 줄 수 있음.
```

---

## 6.5 Similar Product Matcher

### 목적

도매 상품과 유사한 시장 상품을 찾아 가격·리뷰·키워드·경쟁 강도를 비교한다.

### 매칭 기준

| 기준 | 설명 |
|---|---|
| 상품명 유사도 | 키워드 토큰 유사도 |
| 이미지 유사도 | 대표 이미지 임베딩 |
| 카테고리 일치 | 동일/유사 카테고리 |
| 속성 일치 | 색상, 소재, 형태, 계절 |
| 가격대 | 너무 멀리 떨어진 가격 제외 |
| 브랜드/공급사 | 가능하면 제외/참고 |

### 결과 필드

| 필드 | 설명 |
|---|---|
| `matchedTitle` | 유사 상품명 |
| `matchedUrl` | 유사 상품 URL |
| `matchedPrice` | 판매가 |
| `reviewCount` | 리뷰 수 |
| `rating` | 평점 |
| `channel` | 네이버쇼핑 등 |
| `similarityScore` | 유사도 |
| `confidence` | 신뢰도 |

---

## 6.6 Margin Calculator

### 목적

상품을 팔았을 때 실제로 남는지 계산한다.

### 입력값

| 입력 | 설명 |
|---|---|
| 도매가 | 공급가 |
| 배송비 | 공급사 배송비 또는 고객 부담 배송비 |
| 예상 판매가 | 추천 또는 사용자 입력 |
| PG 수수료 | 결제 수수료 |
| 플랫폼 수수료 | 판매 채널별 수수료 |
| 광고비 | 예상 CAC 또는 상품당 광고비 |
| 포장/운영비 | 필요 시 |
| 예상 반품비 | 반품률 반영 가능 |

### 계산식 예시

```text
revenue = salePrice
cost = supplyPrice + platformFee + pgFee + expectedAdCost + expectedReturnCost + operationCost
profit = revenue - cost
marginRate = profit / revenue
breakEvenPrice = supplyPrice + platformFee + pgFee + expectedAdCost + expectedReturnCost + operationCost
```

### 출력값

1. 예상 순이익
2. 마진율
3. 손익분기 판매가
4. 추천 판매가
5. 최소 허용 판매가
6. 판매하면 안 되는 가격
7. 민감도 분석

---

## 6.7 Opportunity Scoring Engine

### 목적

상품별 판매 가능성을 설명 가능한 점수로 계산한다.

### 1차 버전 원칙

처음부터 복잡한 머신러닝으로 시작하지 않는다. 규칙 기반 + 가중치 기반 점수로 시작한다. 이유는 운영자가 왜 추천했는지 이해해야 하기 때문이다.

### 점수 항목

| 항목 | 기본 비중 | 설명 |
|---|---:|---|
| Trend Score | 15% | 검색/시즌/연관 키워드 상승 |
| Margin Score | 15% | 예상 마진율과 순이익 |
| Price Competitiveness | 12% | 유사 상품 대비 가격 포지션 |
| Competition Score | 10% | 유사 상품 수와 강한 경쟁자 존재 여부 |
| Supplier Reliability | 12% | 출고, 품절, API 안정성, 반품 귀책률 |
| Inventory Stability | 8% | 재고 수량과 변동성 |
| Image/Detail Quality | 8% | 이미지·상세페이지 활용 가능성 |
| Channel Fit | 8% | 판매 채널과 상품 적합성 |
| Risk Penalty | -가점 | KC 누락, 사이즈표 부족, 경쟁 과다 등 |
| MongPet Fit Score | 12% | MongPet 채널일 때만 적용 |

### 점수 산식 예시

```text
opportunityScore =
  trendScore * 0.15 +
  marginScore * 0.15 +
  priceScore * 0.12 +
  competitionScore * 0.10 +
  supplierScore * 0.12 +
  inventoryScore * 0.08 +
  qualityScore * 0.08 +
  channelFitScore * 0.08 +
  mongPetFitScore * 0.12 -
  riskPenalty
```

MongPet 채널이 아닌 경우 `mongPetFitScore` 비중은 다른 항목에 재분배한다.

### 추천 등급

| 점수 | 등급 | 의미 |
|---:|---|---|
| 85~100 | STRONG_RECOMMEND | 적극 추천 |
| 70~84 | RECOMMEND | 추천 |
| 55~69 | WATCHLIST | 보류/추적 |
| 40~54 | WEAK | 낮은 우선순위 |
| 0~39 | REJECT | 제외 |

### confidence

점수와 별도로 신뢰도를 표시한다.

| 신뢰도 | 기준 |
|---|---|
| HIGH | 데이터 충분, 유사 상품 많음, 가격/트렌드/재고 신뢰 가능 |
| MEDIUM | 일부 데이터 부족하지만 판단 가능 |
| LOW | 유사 상품 부족, 트렌드/리뷰 데이터 부족, 공급사 데이터 부족 |

---

## 6.8 Risk Analyzer

### 목적

추천보다 중요한 것은 팔면 안 되는 상품을 걸러내는 것이다.

### 리스크 종류

| 리스크 코드 | 설명 | 처리 |
|---|---|---|
| `LOW_MARGIN` | 최소 마진 미달 | 제외 또는 가격 재검토 |
| `HIGH_COMPETITION` | 경쟁 과다 | 보류 |
| `LOW_IMAGE_QUALITY` | 이미지 품질 낮음 | 보류/제외 |
| `UNSTABLE_STOCK` | 품절 가능성 높음 | 보류 |
| `SUPPLIER_RISK` | 공급사 신뢰도 낮음 | 보류/제외 |
| `PRICE_VOLATILITY` | 도매가 변동 큼 | Watchlist |
| `KC_MISSING` | KC/표시사항 누락 | MongPet 게시 불가 |
| `SIZE_CHART_MISSING` | 사이즈표 없음 | 펫 의류 게시 보류 |
| `MONGPET_FIT_LOW` | MongPet Fit Score 낮음 | MongPet 채널 제외 |
| `POLICY_UNKNOWN` | 반품/배송 정책 불명확 | 보류 |
| `DUPLICATE_PRODUCT` | 이미 등록/추천된 상품 | 제외 또는 병합 |

### 자동 제외 조건

| 조건 | 처리 |
|---|---|
| 마진율 최소 기준 미달 | REJECT |
| 재고 0 또는 품절 | REJECT/WATCHLIST |
| KC 필수인데 정보 없음 | MongPet export 불가 |
| 사이즈표 필수인데 없음 | MongPet export 불가 |
| 이미지 없음 | REJECT |
| 공급사 blacklist | REJECT |
| 동일 상품 이미 승인됨 | DUPLICATE |

---

## 6.9 Keyword & Title Generator

### 목적

상품 등록 시 사용할 상품명과 검색 키워드 후보를 만든다.

### 입력

1. 원본 상품명
2. 카테고리
3. 유사 상품 키워드
4. 트렌드 키워드
5. 판매 채널
6. 금지어/과장어 사전
7. 브랜드 톤

### 출력 예시

원본:

```text
강아지 플리스 올인원
```

추천 상품명:

```text
강아지 겨울 플리스 올인원 소형견 보온 실내복
```

추천 키워드:

```text
강아지 겨울옷
소형견 겨울옷
강아지 플리스
강아지 올인원
말티즈 겨울옷
푸들 겨울옷
강아지 실내복
```

### 주의

상품명 생성은 과장 표현과 허위 표현을 만들면 안 된다. 예를 들어 “완벽한”, “100%”, “무조건”, “의학적 효과” 같은 표현은 금지어 규칙에 따라 제외한다.

---

## 6.10 Decision Workflow

### 목적

AI가 최종 결정하지 않고, 사람이 최종 승인하도록 한다.

### 상태 흐름

```text
DISCOVERED
→ ANALYZED
→ SCORED
→ RECOMMENDED
→ WATCHLISTED / REJECTED
→ OWNER_APPROVED
→ EXPORT_READY
→ SENT_TO_CHANNEL
→ CHANNEL_ACCEPTED / CHANNEL_REJECTED
```

### 사용자 액션

| 액션 | 설명 |
|---|---|
| Approve | 판매 후보로 승인 |
| Reject | 제외 |
| Watchlist | 추적 |
| Request More Data | 추가 조사 |
| Compare | 다른 후보와 비교 |
| Export to MongPet | MongPet draft로 전송 |
| Export CSV | CSV로 내보내기 |
| Mark Duplicate | 중복 처리 |

### 승인 시 저장해야 할 것

1. 승인자
2. 승인 시각
3. 승인 이유
4. 점수와 세부 점수
5. 추천 이유
6. 리스크
7. 원본 스냅샷 hash
8. 예상 판매가/마진
9. export 대상 채널

---

## 6.11 MongPet Connector

### 목적

외부 프로젝트에서 승인한 상품을 MongPet Product Draft로 안전하게 보내는 채널 커넥터다.

### 처리 흐름

```text
OWNER_APPROVED
→ Build MongPet Export Package
→ Local Channel Validation
→ Call MongPet Dry-run API
→ Receive Validation Result
→ Fix or Reject
→ Call Create Product Draft API
→ Store Import Result
```

### Local Channel Validation

MongPet에 보내기 전에 외부 프로젝트 쪽에서 먼저 검사한다.

| 검증 | 설명 |
|---|---|
| 펫 카테고리 | 일반 의류는 MongPet 전송 불가 |
| 사이즈표 | 4축 확보 가능성 |
| 이미지 | AI 피팅 가능성 |
| 공급사 플랫폼 | 도매매/오너클랜/온채널/직접계약 구분 |
| KC | 필수 여부와 누락 여부 |
| 가격 | 최소 마진 기준 |
| 중복 | 기존 export 이력 |

### Export Package

```json
{
  "externalDecisionId": "dec_20260522_000001",
  "sourceSnapshotHash": "sha256:...",
  "requestedStatus": "DRAFT",
  "source": {
    "platform": "DOMEGGOOK",
    "supplierExternalKey": "supplier_123",
    "supplierSkuCode": "DG-ABC-001",
    "sourceProductId": "123456789",
    "sourceProductUrl": "https://example.com/product/123456789"
  },
  "product": {
    "title": "강아지 플리스 올인원 겨울옷",
    "subtitle": "소형견 보온 실내복",
    "categoryPath": ["DOG", "APPAREL", "WINTER"],
    "descriptionMarkdown": "상품 설명 초안",
    "tags": ["겨울옷", "플리스", "올인원"]
  },
  "images": {
    "mainImageUrl": "https://.../main.jpg",
    "detailImageUrls": ["https://.../detail1.jpg"]
  },
  "options": [
    {
      "externalOptionId": "opt_s_red",
      "color": "Red",
      "size": "S",
      "supplyPrice": 12000,
      "stock": 35
    }
  ],
  "pricing": {
    "supplyPrice": 12000,
    "shippingFee": 3000,
    "recommendedSalePrice": 29900,
    "minAllowedSalePrice": 25900,
    "expectedMarginAmount": 8900,
    "expectedMarginRate": 0.297
  },
  "sizeChart": {
    "unit": "cm",
    "rows": [
      { "label": "S", "neck": 22, "chest": 34, "back": 24, "weightKgMin": 2.0, "weightKgMax": 3.5 }
    ],
    "sourceConfidence": 0.82
  },
  "compliance": {
    "kcRequired": true,
    "kcNumber": null,
    "dualLabelRequired": true,
    "material": "polyester",
    "manufacturer": "unknown",
    "countryOfOrigin": "KR"
  },
  "sourcingDecision": {
    "score": 84,
    "confidence": "MEDIUM",
    "approvedBy": "owner",
    "approvedAt": "2026-05-22T10:00:00+09:00",
    "recommendationReasons": ["마진 기준 통과", "겨울 시즌 적합"],
    "riskReasons": ["KC 번호 최종 확인 필요"]
  }
}
```

---

## 6.12 Performance Feedback Loop

### 목적

MongPet에서 실제 판매된 결과를 다시 받아 추천 점수를 개선한다.

### 외부 프로젝트가 받아야 할 집계 데이터

개인정보 원본은 받지 않는다. 상품 단위 집계만 받는다.

| 데이터 | 활용 |
|---|---|
| productId | 상품 매핑 |
| externalDecisionId | 추천 결과와 연결 |
| category | 카테고리별 성과 |
| sourcePlatform | 도매 플랫폼 성과 |
| unitsSold | 판매량 |
| grossMargin | 실제 마진 |
| viewCount | 조회수 |
| cartRate | 장바구니율 |
| purchaseRate | 구매전환율 |
| returnRate | 반품률 |
| fitMismatchRate | AI 피팅 불일치율 |
| stockoutCount | 품절 횟수 |
| supplierDelayRate | 공급사 지연률 |

### 피드백 반영 예시

| 결과 | 점수 보정 |
|---|---|
| 판매량 높고 반품률 낮음 | 유사 상품 가점 |
| 사이즈 반품률 높음 | MongPet Fit Score 감점 |
| 공급사 지연 많음 | Supplier Score 감점 |
| 품절 잦음 | Inventory Stability 감점 |
| 마진 좋고 전환율 높음 | Opportunity Score 가점 |

---

## 7. 화면 설계

## 7.1 `/sourcing/runs`

### 목적

소싱 조사 실행 목록을 관리한다.

### 컬럼

| 컬럼 | 설명 |
|---|---|
| Run ID | 조사 실행 ID |
| Query | 입력 카테고리/키워드 |
| Channel | MongPet/SmartStore/Generic |
| Collected | 수집 상품 수 |
| Analyzed | 분석 완료 수 |
| Recommended | 추천 수 |
| Rejected | 제외 수 |
| Status | RUNNING/SUCCEEDED/FAILED |
| CreatedAt | 실행일 |
| Actions | 상세, 재실행, 리포트 |

## 7.2 `/sourcing/new`

### 입력 폼

| 입력 | 타입 |
|---|---|
| 카테고리 | text/select |
| 키워드 | text |
| 판매 채널 | select |
| 최소 마진율 | number |
| 도매가 범위 | number range |
| 목표 판매가 | number |
| 시즌 | select |
| 제외 공급사 | multi-select |
| 추천 개수 | number |
| MongPet 전용 검사 | boolean |
| 조사 데이터 소스 | multi-select |

## 7.3 `/sourcing/candidates`

### 컬럼

| 컬럼 | 설명 |
|---|---|
| 이미지 | 대표 이미지 |
| 상품명 | 원본/추천 상품명 |
| 공급사 | 도매 플랫폼/공급사 |
| 도매가 | supply price |
| 예상 판매가 | recommended price |
| 예상 마진 | margin |
| 트렌드 점수 | trend |
| 경쟁 강도 | competition |
| 공급사 점수 | supplier |
| MongPet Fit | MongPet 채널일 경우 |
| 리스크 | risk flags |
| 추천 등급 | recommend/watch/reject |
| 액션 | approve/watch/reject/export |

## 7.4 `/sourcing/candidates/:id`

### 탭 구조

1. 기본 정보
2. 도매 원본 데이터
3. 시장 가격 비교
4. 트렌드/키워드
5. 마진 계산
6. 경쟁 상품
7. 공급사 신뢰도
8. MongPet Fit 분석
9. 리스크
10. 추천 상품명/키워드
11. Export 결과
12. 결정 로그

## 7.5 `/sourcing/watchlist`

### 기능

1. 가격 하락 감지
2. 재고 증가 감지
3. 트렌드 상승 감지
4. 경쟁 완화 감지
5. 공급사 신뢰도 개선 감지
6. 재추천

## 7.6 `/reports/:id`

### 리포트 구성

1. 조사 요약
2. 추천 상품 TOP N
3. 보류 상품
4. 제외 상품과 제외 이유
5. 카테고리 시장 요약
6. 가격대 분포
7. 트렌드 키워드
8. 경쟁 강도
9. 예상 마진 요약
10. MongPet 등록 가능 상품
11. 다음 액션

---

## 8. 데이터 모델 제안

## 8.1 Core Models

```prisma
model SourcingRun {
  id            String   @id @default(cuid())
  query         String
  category      String?
  channel       String   // MONGPET, SMARTSTORE, COUPANG, GENERIC
  status        String   // PENDING, RUNNING, SUCCEEDED, FAILED
  filters       Json
  summary       Json?
  createdBy     String?
  createdAt     DateTime @default(now())
  completedAt   DateTime?
}

model WholesaleSkuSnapshot {
  id                  String   @id @default(cuid())
  runId               String
  sourcePlatform      String
  sourceProductId     String
  sourceSkuCode       String?
  supplierExternalKey String?
  title               String
  categoryPath        Json?
  supplyPrice         Int?
  consumerPrice       Int?
  shippingFee         Int?
  stock               Int?
  images              Json?
  options             Json?
  descriptionHtml     String?
  rawPayload          Json
  sourceSnapshotHash  String
  collectedAt         DateTime @default(now())

  @@unique([sourcePlatform, sourceProductId, sourceSnapshotHash])
}

model SourcingCandidate {
  id             String   @id @default(cuid())
  runId          String
  snapshotId     String
  status         String   // ANALYZED, RECOMMENDED, WATCHLISTED, REJECTED, APPROVED, EXPORTED
  title          String
  normalizedTitle String?
  category       String?
  score          Int?
  confidence     String?
  riskFlags      Json?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}
```

## 8.2 Analysis Models

```prisma
model MarketProductMatch {
  id                String   @id @default(cuid())
  candidateId       String
  channel           String
  matchedTitle      String
  matchedUrl        String?
  matchedPrice      Int?
  reviewCount       Int?
  rating            Float?
  similarityScore   Float
  confidence        String
  rawPayload        Json?
  createdAt         DateTime @default(now())
}

model TrendSignal {
  id          String   @id @default(cuid())
  runId       String
  keyword     String
  category    String?
  trendScore  Int
  seasonality String?
  direction   String   // UP, FLAT, DOWN
  evidence    Json?
  collectedAt DateTime @default(now())
}

model OpportunityScore {
  id                    String   @id @default(cuid())
  candidateId            String
  totalScore             Int
  confidence             String
  trendScore             Int
  marginScore            Int
  priceScore             Int
  competitionScore       Int
  supplierScore          Int
  inventoryScore         Int
  qualityScore           Int
  channelFitScore        Int
  mongPetFitScore        Int?
  riskPenalty            Int
  recommendationReasons  Json
  riskReasons            Json
  createdAt              DateTime @default(now())
}

model SupplierReliabilityScore {
  id                    String   @id @default(cuid())
  supplierExternalKey    String
  sourcePlatform         String
  score                  Int
  shipmentDelayRate      Float?
  stockoutRate           Float?
  priceVolatility        Float?
  returnResponsibilityRate Float?
  evidence               Json?
  calculatedAt           DateTime @default(now())
}
```

## 8.3 Decision / Export Models

```prisma
model SourcingDecision {
  id             String   @id @default(cuid())
  candidateId    String
  decision       String   // APPROVE, REJECT, WATCHLIST, EXPORT
  channel        String?
  reason         String?
  decidedBy      String
  decidedAt      DateTime @default(now())
  scoreSnapshot  Json
}

model ExportJob {
  id             String   @id @default(cuid())
  channel        String   // MONGPET, CSV, SMARTSTORE, COUPANG
  status         String   // PENDING, DRY_RUN, SENT, ACCEPTED, REJECTED, FAILED
  itemCount      Int
  acceptedCount  Int      @default(0)
  rejectedCount  Int      @default(0)
  createdBy      String
  createdAt      DateTime @default(now())
  completedAt    DateTime?
}

model ExportResult {
  id              String   @id @default(cuid())
  exportJobId      String
  candidateId      String
  externalDecisionId String
  status          String
  channelResponse Json?
  errors          Json?
  createdAt       DateTime @default(now())
}

model WatchlistItem {
  id           String   @id @default(cuid())
  candidateId  String
  reason       String?
  watchRules   Json
  status       String   // ACTIVE, TRIGGERED, REMOVED
  createdAt    DateTime @default(now())
  triggeredAt  DateTime?
}
```

---

## 9. API 설계

## 9.1 Sourcing Run

```http
POST /api/sourcing/runs
GET  /api/sourcing/runs
GET  /api/sourcing/runs/:id
POST /api/sourcing/runs/:id/retry
POST /api/sourcing/runs/:id/cancel
```

### Create Run 예시

```json
{
  "query": "강아지 겨울 플리스",
  "channel": "MONGPET",
  "filters": {
    "minMarginRate": 0.3,
    "maxSupplyPrice": 20000,
    "season": "WINTER",
    "excludeSuppliers": [],
    "requireSizeChart": true,
    "requireMongPetFit": true,
    "recommendationLimit": 20
  }
}
```

## 9.2 Candidate

```http
GET  /api/sourcing/candidates?runId=...
GET  /api/sourcing/candidates/:id
POST /api/sourcing/candidates/:id/approve
POST /api/sourcing/candidates/:id/reject
POST /api/sourcing/candidates/:id/watchlist
POST /api/sourcing/candidates/:id/compare
```

## 9.3 Export

```http
POST /api/exports/mongpet/dry-run
POST /api/exports/mongpet/product-drafts
GET  /api/exports/:id
POST /api/exports/:id/retry
```

### MongPet Dry-run 내부 호출

```http
POST {MONGPET_BASE_URL}/api/admin/import/product-drafts/dry-run
```

### MongPet Draft 생성 내부 호출

```http
POST {MONGPET_BASE_URL}/api/admin/import/product-drafts
```

---

## 10. 배치 / Job 설계

| Job | 주기 | 설명 |
|---|---|---|
| `wholesale-collector` | 수동/예약 | 도매 상품 수집 |
| `market-match-worker` | queue | 유사 상품 매칭 |
| `trend-signal-worker` | daily | 키워드/카테고리 트렌드 수집 |
| `scoring-worker` | queue | 점수 계산 |
| `watchlist-monitor` | daily | watchlist 조건 감지 |
| `mongpet-export-worker` | queue | MongPet export |
| `feedback-ingestion` | daily/weekly | MongPet 성과 데이터 수신 |
| `snapshot-retention` | monthly | 오래된 원본 스냅샷 정리 |

---

## 11. 보안 / 개인정보

### 11.1 저장하면 안 되는 데이터

외부 프로젝트는 다음 데이터를 저장하지 않는다.

1. MongPet 고객 이름
2. 전화번호
3. 주소
4. 결제정보
5. 펫 사진 원본
6. AI 피팅 이미지 원본
7. 고객 문의 원문
8. 반품 사유의 개인정보 포함 원문

### 11.2 저장 가능한 성과 데이터

익명화·집계된 상품 단위 데이터만 저장한다.

```json
{
  "externalDecisionId": "dec_001",
  "productId": "prod_001",
  "unitsSold": 25,
  "viewCount": 1200,
  "cartRate": 0.08,
  "purchaseRate": 0.021,
  "returnRate": 0.04,
  "fitMismatchRate": 0.01,
  "grossMargin": 250000
}
```

### 11.3 외부 API 정책

1. 공식 API 우선
2. 허용된 공개 데이터만 사용
3. 각 플랫폼 약관 준수
4. 무단 대량 크롤링 금지
5. 차단 회피 목적의 우회 수집 금지
6. 데이터 신뢰도 표시

---

## 12. MVP 범위

### 12.1 1차 MVP에 반드시 포함

1. 도매매/오너클랜 상품 수집
2. 카테고리/키워드 기반 검색
3. 도매 상품 원본 스냅샷 저장
4. 상품 목록 테이블
5. 유사 상품 가격 비교 일부
6. 마진 계산
7. 판매 가능성 점수
8. 추천 이유/리스크 표시
9. TOP 추천 상품
10. 상품명/키워드 추천
11. 승인/보류/반려
12. MongPet dry-run export
13. MongPet Product Draft 생성 export

### 12.2 1차 MVP에서 제외

1. 모든 쇼핑몰 실시간 수집
2. 무단 크롤링
3. 자동 광고 집행
4. 자동 주문 처리
5. 자동 CS 처리
6. 정산 자동화
7. 완전 자동 상품 게시
8. 복잡한 머신러닝 수요예측
9. 모든 카테고리 확장

### 12.3 2차 이후 추가

1. Watchlist 자동 추적
2. 공급사 신뢰도 점수 고도화
3. 이미지 유사도 중복 감지
4. MongPet 성과 피드백 루프
5. 조건부 자동 export
6. 스마트스토어/쿠팡 connector
7. CSV/Excel export
8. 리포트 PDF 생성
9. 추천 산식 자동 보정

---

## 13. 로드맵

### Phase 0: API/데이터 계약 검증

| 작업 | 설명 |
|---|---|
| 도매매 API 필드 확인 | 상품명/가격/옵션/재고/이미지 수집 가능 여부 |
| 오너클랜 API 필드 확인 | 동일 |
| 카테고리 매핑 정의 | 외부 카테고리 → 내부 표준 카테고리 |
| 시장 데이터 수집 가능 범위 확인 | 공식 API/허용 데이터 기준 |
| MongPet Import Schema 확정 | 내부 프로젝트와 계약 |

### Phase 1: Sourcing MVP

| 작업 | 설명 |
|---|---|
| SourcingRun 생성 | 카테고리/조건 입력 |
| Wholesale Collector | 도매 상품 수집 |
| Snapshot 저장 | 원본 데이터 보존 |
| Candidate 목록 | 표 형태 표시 |
| Margin Calculator | 마진 계산 |
| Simple Score | 규칙 기반 점수 |
| Recommendation UI | TOP 추천 |

### Phase 2: Market/Trend 고도화

| 작업 | 설명 |
|---|---|
| Similar Product Matcher | 유사 상품 매칭 |
| Trend Analyzer | 키워드/시즌성 분석 |
| Competition Score | 경쟁 강도 계산 |
| Title Generator | 상품명/키워드 추천 |
| Report Builder | 리포트 생성 |

### Phase 3: MongPet Connector

| 작업 | 설명 |
|---|---|
| MongPet local validation | 펫 카테고리/사이즈/AI 피팅 검사 |
| Dry-run 호출 | MongPet 검증 API 연동 |
| Export Package 생성 | 상품 등록 패키지 |
| Product Draft 생성 | MongPet으로 전송 |
| ExportResult 저장 | 성공/실패 기록 |

### Phase 4: Feedback Loop

| 작업 | 설명 |
|---|---|
| MongPet 성과 데이터 수신 | 상품별 집계 성과 |
| 추천 점수 보정 | 실제 판매/반품 데이터 반영 |
| Supplier Score 개선 | 지연/품절/반품 반영 |
| Watchlist 개선 | 조건 변화 감지 |

### Phase 5: Multi-channel SaaS 확장

| 작업 | 설명 |
|---|---|
| SmartStore connector | 상품 export 후보 |
| Coupang connector | 상품 export 후보 |
| Workspace/Team | 외부 셀러용 기능 |
| Billing | SaaS 과금 |
| Role/Permission | 팀 권한 |

---

## 14. 성공 지표

### 14.1 소싱 효율

| 지표 | 목표 |
|---|---|
| 카테고리 조사 시간 | 기존 대비 70% 감소 |
| 추천 후보 검토 시간 | 기존 대비 50% 감소 |
| 상품 승인 후보 생성 수 | Run당 10개 이상 |
| 중복 후보 제거율 | 80% 이상 |

### 14.2 추천 품질

| 지표 | 목표 |
|---|---|
| 승인 상품의 게시 전환율 | 50% 이상 |
| 게시 상품의 판매 발생률 | 지속 측정 |
| 추천 상품 반품률 | 비추천 대비 낮음 |
| 낮은 마진 상품 차단률 | 90% 이상 |
| 공급사 문제 사전 감지율 | 지속 개선 |

### 14.3 MongPet 연동

| 지표 | 목표 |
|---|---|
| MongPet dry-run 통과율 | 70% 이상 |
| Product Draft 생성 성공률 | 80% 이상 |
| 중복/오류 차단 정확도 | 90% 이상 |
| export 후 재수정률 | 지속 감소 |

---

## 15. 리스크와 대응

| 리스크 | 설명 | 대응 |
|---|---|---|
| 실제 판매량을 알 수 없음 | 외부 쇼핑몰 판매량은 대부분 비공개 | 대체 지표 사용, confidence 표시 |
| 데이터 수집 정책 위반 | 무단 크롤링 리스크 | 공식 API/허용 데이터 중심 |
| 도매 API 필드 부족 | 필요한 정보가 없을 수 있음 | snapshot confidence, 수동 보완 |
| 점수 과신 | AI 추천을 정답처럼 믿을 위험 | 점수+근거+리스크+신뢰도 표시 |
| MongPet 등록 오류 | 상품 패키지 불완전 | MongPet dry-run 필수 |
| 일반 상품과 펫 상품 혼재 | MongPet에 부적합 상품 export 가능 | MongPet Connector 검증 |
| 공급사 품질 문제 | 배송/품절/반품 증가 | Supplier Reliability Score |
| 초기 범위 과도 | 너무 많은 채널/카테고리 시도 | MVP 제한 |

---

## 16. 개발 착수 순서

```text
1. Core DB 모델 생성
2. SourcingRun 생성 API
3. 도매매/오너클랜 상품 수집기
4. Snapshot 저장
5. Candidate 목록 UI
6. 마진 계산기
7. 기본 점수 산식
8. 추천/보류/제외 UI
9. 상품명/키워드 생성
10. MongPet export package builder
11. MongPet dry-run 연동
12. MongPet Product Draft 생성 연동
13. 리포트 생성
14. Watchlist
15. 성과 피드백 루프
```

---

## 17. 최종 권고

외부 프로젝트는 처음부터 “MongPet 내부 기능”으로 만들지 않는 것이 맞다. 이 시스템은 상품 탐색과 판단을 위한 별도 엔진이다.

가장 현실적인 MVP는 다음이다.

```text
카테고리 입력
→ 도매매/오너클랜 상품 수집
→ 상품 목록 표준화
→ 유사 상품 가격 조사
→ 마진 계산
→ 판매 가능성 점수
→ 추천 이유/리스크 표시
→ 내가 승인
→ MongPet dry-run
→ MongPet Product Draft 생성
```

초기에는 완전 자동 등록이 아니라 `Product Draft 자동 생성`까지만 목표로 삼는다. 이후 MongPet 내부 검증 데이터와 실제 판매 성과가 쌓이면 일부 카테고리와 신뢰도 높은 공급사에 한해 자동 게시까지 확장할 수 있다.

장기적으로 이 프로젝트는 MongPet 전용 소싱 도구를 넘어, 도매 상품 기반 셀러를 위한 범용 상품 소싱 SaaS가 될 수 있다. 그러나 그 확장은 MongPet 런칭과 운영 안정화 이후에 판단하는 것이 안전하다.


<!-- SOURCE_ORIGINAL_END: MongPet_External_Sourcing_Project_Planning_v1.md -->


---

# 원문 부록 — MongPet_External_Sourcing_Claude_Design_Prompt_v1.md

<!-- SOURCE_ORIGINAL_START: MongPet_External_Sourcing_Claude_Design_Prompt_v1.md -->

# MongPet 외부 소싱 프로젝트 — Claude 디자인용 프롬프트 v1.0

> 목적: Claude에게 코드 구현이 아니라 **UI/UX 디자인 산출물**을 요청하기 위한 프롬프트입니다.  
> 사용법: 아래 `메인 프롬프트`를 Claude에 먼저 전달하고, 결과가 나온 뒤 `검수 프롬프트`와 `화면별 디테일 확장 프롬프트`를 순서대로 사용하세요.

---

## 1. 메인 프롬프트

```text
너는 B2B SaaS 제품 디자이너이자 UX 아키텍트다.

나는 “External Sourcing Engine”이라는 상품 소싱/시장조사/상품 판단 웹 서비스를 만들고 있다.
이 서비스는 도매매·오너클랜 같은 도매 상품 데이터를 수집하고, 네이버쇼핑/트렌드/유사 상품/마진/리스크 데이터를 결합해 판매 가능성이 높은 상품 후보를 추천한다.
사용자는 최종적으로 상품을 승인/보류/반려/Watchlist 처리할 수 있으며, 승인된 상품은 MongPet이라는 실제 커머스 프로젝트에 Product Draft 형태로 보낼 수 있다.

중요한 전제:
- 이 서비스는 쇼핑몰이 아니라 상품 의사결정 도구다.
- 감성적인 쇼핑몰 UI보다 데이터 기반 B2B SaaS UI가 필요하다.
- 핵심 UX는 “상품을 빠르게 비교하고, 근거를 보고, 승인/보류/반려를 결정하는 것”이다.
- 외부 프로젝트에서 승인된 상품이 바로 MongPet 프로덕션에 게시되면 안 된다.
- MongPet으로 보낼 때는 Dry-run 검증 → Product Draft 생성 → MongPet 운영자 최종 검수 흐름이 필요하다.
- Claude는 코드를 작성하지 말고, UI/UX 디자인 산출물을 만들어야 한다.

디자인 목표:
1. 사용자가 수백 개의 도매 상품 후보 중 판매 가능성이 높은 상품을 빠르게 찾을 수 있어야 한다.
2. 상품별 Opportunity Score, Confidence, 예상 마진, 경쟁 강도, 리스크, 공급사 신뢰도, MongPet Fit Score를 쉽게 비교할 수 있어야 한다.
3. 점수만 보여주지 말고, 추천 이유와 리스크 근거를 함께 보여줘야 한다.
4. 사용자가 승인/보류/반려/Watchlist를 빠르게 결정할 수 있어야 한다.
5. MongPet Export 전에 누락 필드와 검증 실패 사유를 명확하게 보여줘야 한다.
6. 복잡한 데이터를 보여주되 화면이 지저분하지 않아야 한다.

필수 화면:
1. Dashboard
2. New Sourcing Run Wizard
3. Sourcing Run List
4. Sourcing Run Detail
5. Candidate List
6. Candidate Detail
7. Candidate Compare
8. Watchlist
9. MongPet Export Queue
10. Settings

각 화면에 대해 다음을 작성해줘:
- 화면 목적
- 사용자가 이 화면에서 해결해야 하는 핵심 질문
- 주요 섹션
- 정보 우선순위
- 주요 액션
- Empty State
- Loading State
- Error State
- 위험 액션 확인 UX
- 모바일에서는 어떤 기능을 유지하고 어떤 기능을 제한할지

디자인 시스템도 제안해줘:
- 전체 디자인 톤
- 레이아웃 원칙
- 테이블/카드 사용 기준
- Badge 상태 체계
- Score 표현 방식
- Risk 표현 방식
- Confidence 표현 방식
- 버튼 계층
- Drawer/Modal 사용 기준
- 알림/Toast/Inline Error 기준
- 접근성 고려사항

특히 Candidate List와 Candidate Detail은 가장 중요하다.
Candidate List는 상품 비교와 빠른 결정을 위한 테이블 중심 UI로 설계해줘.
Candidate Detail은 추천 이유, 리스크, 가격/마진, 시장 비교, 트렌드, 공급사, MongPet Fit, Export 상태를 탭 구조로 설계해줘.

MongPet Export Queue는 반드시 다음 상태를 포함해야 한다:
- EXPORT_READY
- DRY_RUN_REQUESTED
- DRY_RUN_PASSED
- DRY_RUN_FAILED
- DRAFT_CREATE_REQUESTED
- DRAFT_CREATED
- DRAFT_FAILED
- MONGPET_REVIEW_PENDING
- PUBLISHED
- REJECTED_BY_MONGPET

주의:
- 실제 판매량을 단정하는 표현은 쓰지 마라. 외부 데이터는 판매 가능성 추정으로 표현한다.
- AI 추천이 절대 정답처럼 보이면 안 된다. 항상 confidence와 근거를 표시한다.
- 자동 게시를 기본 UX로 만들지 마라. 기본은 Product Draft 생성과 검수다.
- 너무 예쁜 쇼핑몰 화면처럼 만들지 마라. B2B 분석 도구처럼 설계해라.
- 코드 구현은 하지 마라. 디자인/UX 문서와 화면 설계만 작성해라.

결과물 형식:
1. 제품 디자인 컨셉 요약
2. IA/Sitemap
3. 핵심 사용자 플로우
4. 화면별 상세 UX 설계
5. 주요 컴포넌트 목록
6. 디자인 시스템 가이드
7. Empty/Loading/Error State 가이드
8. Figma 작업자가 바로 옮길 수 있는 화면 구성 설명
9. 최종 디자인 체크리스트
```

---

## 2. 검수 프롬프트

```text
아래 UI/UX 설계를 검수해줘.

검수 기준:
1. 이 제품이 쇼핑몰처럼 보이지 않고 B2B 상품 의사결정 도구처럼 보이는가?
2. 사용자가 수백 개 후보를 빠르게 비교할 수 있는가?
3. 추천 점수, confidence, 추천 이유, 리스크가 함께 표시되는가?
4. AI가 정답처럼 보이지 않고 판단 보조 도구처럼 보이는가?
5. Candidate List에서 상품 비교가 쉬운가?
6. Candidate Detail에서 의사결정에 필요한 정보가 빠짐없이 있는가?
7. MongPet Export 흐름이 안전하게 설계되어 있는가?
8. 외부 승인 즉시 프로덕션 게시처럼 위험한 UX가 없는가?
9. Empty/Loading/Error/Failed Export 상태가 충분히 고려되었는가?
10. 모바일에서 복잡한 기능을 무리하게 넣지 않았는가?
11. 색상만으로 상태를 구분하지 않는가?
12. 리스크와 blocker가 눈에 잘 띄는가?
13. 사용자가 다음 액션을 명확히 알 수 있는가?

문제가 있으면 항목별로 지적하고, 더 나은 대안을 제안해줘.
```

---

## 3. Candidate List / Candidate Detail 확장 프롬프트

```text
이제 Candidate List와 Candidate Detail 화면만 더 깊게 설계해줘.

전제:
- Candidate List는 수백 개 상품을 비교하는 화면이다.
- 사용자는 Opportunity Score, Confidence, 예상 마진율, 리스크, 경쟁 강도, 공급사, MongPet Fit Score를 보고 승인/보류/반려를 결정한다.
- Candidate Detail은 한 상품의 모든 판단 근거를 보여주는 화면이다.

Candidate List에 대해:
- 테이블 컬럼 설계
- 컬럼 우선순위
- 고정 컬럼/가로 스크롤 처리
- 필터/정렬/검색 UX
- Bulk Action UX
- 위험한 Bulk Approve 방지 UX
- 점수/마진/리스크 표시 방식
- 리스크가 있는 상품의 row 표현 방식
- 데이터 부족 상품의 표현 방식
- 모바일 대체 화면

Candidate Detail에 대해:
- Header 정보 구조
- Decision Summary 카드
- Pricing & Margin 탭
- Market Comparison 탭
- Trend & Keywords 탭
- Risks 탭
- Supplier 탭
- MongPet Fit 탭
- Export 탭
- Raw Source 탭
- Audit 탭
- 승인/보류/반려 액션 위치
- Export 전 필수 수정 항목 UX
- AI 추천 근거 표시 방식

코드는 작성하지 말고, Figma 또는 디자인 문서로 바로 옮길 수 있는 수준으로 작성해줘.
```

---

## 4. Export Queue 확장 프롬프트

```text
MongPet Export Queue 화면을 깊게 설계해줘.

전제:
외부 소싱 프로젝트에서 승인된 상품은 MongPet에 바로 게시되지 않는다.
반드시 Dry-run 검증 → Product Draft 생성 → MongPet 운영자 최종 검수 흐름을 거쳐야 한다.

다음 상태를 모두 표현해야 한다:
- EXPORT_READY
- DRY_RUN_REQUESTED
- DRY_RUN_PASSED
- DRY_RUN_FAILED
- DRAFT_CREATE_REQUESTED
- DRAFT_CREATED
- DRAFT_FAILED
- MONGPET_REVIEW_PENDING
- PUBLISHED
- REJECTED_BY_MONGPET

설계에 포함할 것:
- Queue List 화면
- 상품별 상태 Badge
- 오류 상세 Drawer
- 수정 필요 항목 패널
- 재시도 버튼 UX
- 취소 버튼 UX
- Bulk Dry-run UX
- Bulk Create Draft UX
- 실패 사유를 사용자가 이해할 수 있는 문장으로 보여주는 방식
- 자동 게시가 기본이 되지 않도록 하는 UX
- Audit Log 표시 방식

코드 없이 UX 설계만 작성해줘.
```

---

## 5. 최종 디자인 산출물 체크리스트

Claude 결과물을 받은 뒤 아래를 확인하세요.

| 체크 | 항목 |
|---|---|
|  | 쇼핑몰 UI가 아니라 B2B 의사결정 도구인가 |
|  | Candidate List가 테이블 중심 비교 UI인가 |
|  | Candidate Detail에 추천 이유와 리스크가 명확한가 |
|  | Opportunity Score와 Confidence가 함께 표시되는가 |
|  | 리스크/차단 사유가 눈에 잘 띄는가 |
|  | MongPet Export가 Dry-run → Draft 흐름인가 |
|  | 자동 게시가 기본값이 아닌가 |
|  | Empty/Loading/Error State가 충분한가 |
|  | 모바일 범위가 과하지 않은가 |
|  | 색상만으로 상태를 구분하지 않는가 |
|  | Bulk Approve 같은 위험 액션에 확인 UX가 있는가 |
|  | Figma 작업자가 바로 화면을 만들 수 있을 정도로 구체적인가 |


<!-- SOURCE_ORIGINAL_END: MongPet_External_Sourcing_Claude_Design_Prompt_v1.md -->


---

# 원문 부록 — mongpet_creative_os_full_plan.md

<!-- SOURCE_ORIGINAL_START: mongpet_creative_os_full_plan.md -->

# L38 MongPet Creative OS — 구현 전 완성형 기획서

> **문서 목적**: 이 문서는 코드 구현 직전 단계에서 바로 Claude Code, Codex, 개발자, 디자이너, 운영자가 참고할 수 있는 **제품 기획서 + 아키텍처 문서 + UI/UX 설계서 + 운영 정책 + 검수 체크리스트 + Claude Code UI/UX 프롬프트**를 하나로 합친 실행 문서다.  
> **프로젝트 대상**: MongPet Select의 B2C 외부 채널 마케팅 자동화. 특히 Instagram, Threads, Reels/Shorts, Blog, 광고 피드, AI 이미지, AI 피팅 데모 카드, 콘텐츠 캘린더, 성과 분석을 중심으로 한다.  
> **중요 전제**: 이 문서는 **코드 구현은 하지 않지만, 구현 전 의사결정과 구조 설계는 가능한 한 완료된 상태**를 목표로 한다.  
> **작성 기준일**: 2026-05-22.  
> **검토 자료**: MongPet Select Phase 4 프로젝트 분석 문서, Codex 마케팅 자동화 참고 자료, Claude Code 마케팅 자동화 참고 자료, 공식 플랫폼 API 문서 기준 검수.

---

## 0. 최종 결론

MongPet에 필요한 것은 단순한 SNS 자동 업로드 프로그램이 아니다.

MongPet의 핵심 차별점은 다음이다.

```text
AI 피팅 엔진
4축 사이즈 매칭
견종 50종 체형 데이터
MongPet 고유 Mong 사이즈 체계
구매 전 핏 확인 경험
자사몰 기반 V2C/B2C 셀렉트 커머스
```

따라서 만들어야 할 것은 다음과 같다.

```text
MongPet Creative OS
= 상품 데이터, AI 피팅 결과, 견종/사이즈 IP, 브랜드 가이드, SNS 성과 데이터를 기반으로
  Instagram 피드, 캐러셀, Threads 글, 릴스/쇼츠 대본, AI 이미지, 광고 소재, 랜딩 CTA, 성과 리포트를 자동 생성하고,
  사람이 검수·승인한 뒤 발행·측정·개선하는 내부 B2C Growth/Creative 운영체제.
```

핵심 원칙은 이렇다.

```text
SNS 봇 자동화 X
무검수 자동 게시 X
AI 영상 중심 X
가짜 UGC X
상품과 다른 AI 이미지 X

AI 피팅/사이즈 IP 기반 콘텐츠 운영체제 O
인스타 캐러셀/피드/광고 이미지 자동화 O
Threads/블로그/릴스 대본 자동화 O
상품 사실성 검수 O
AI 생성 표시 O
사람 승인 큐 O
성과 기반 개선 루프 O
```

---

## 1. 프로젝트 이름과 범위

### 1.1 프로젝트명

권장 이름:

```text
L38 MongPet Creative OS
```

제품형 이름:

```text
MongPet Growth Studio
```

내부 모듈명:

```text
Creative OS
```

이 문서에서는 `Creative OS`로 통칭한다.

---

### 1.2 한 줄 정의

```text
Creative OS는 MongPet의 AI 피팅과 사이즈 IP를 소비자용 콘텐츠와 광고 소재로 자동 변환하는 내부 마케팅 자동화 시스템이다.
```

---

### 1.3 이 프로젝트가 해결하는 문제

MongPet은 단순 펫 의류 쇼핑몰로 알려지면 경쟁력이 약하다. 이미 귀여운 상품을 파는 펫 커머스는 많다.

MongPet이 소비자에게 알려야 할 진짜 메시지는 다음이다.

```text
강아지 옷 사이즈는 몸무게만 보고 고르면 실패할 수 있다.
MongPet은 AI 피팅으로 구매 전 핏 확인을 도와준다.
견종과 체형, 목둘레, 가슴둘레, 등길이, 체중을 함께 본다.
```

하지만 이 메시지를 사람이 매번 직접 콘텐츠로 만들면 반복 비용이 크다.

Creative OS는 이 반복 과정을 자동화한다.

```text
상품/견종/핏 데이터
→ 소비자 문제 중심 콘텐츠 브리프
→ 채널별 카피
→ 이미지/캐러셀/광고 소재
→ 검수
→ 승인
→ 발행
→ 성과 측정
→ 다음 콘텐츠 개선
```

---

### 1.4 이 프로젝트가 아닌 것

Creative OS는 아래가 아니다.

```text
SNS 계정 성장 봇
자동 좋아요/팔로우/댓글/DM 도구
무단 스크래핑 도구
가짜 리뷰 생성기
도매 발주 자동화 시스템
OMS
상품 소싱 엔진
반품 귀책 자동 판정 시스템
무검수 광고 자동 집행 시스템
```

이미 기존 MongPet 분석 문서에서 L34 Sourcing Engine과 L36 OMS는 별도 프로젝트로 분리되어 있다. Creative OS는 그 둘과 다르게 **B2C 인지도·콘텐츠·광고 자동화**에 집중한다.

---

## 2. 핵심 방향 검수

### 2.1 사용자의 방향은 맞는가?

맞다. 단, 표현을 정확히 잡아야 한다.

사용자가 말한 목적은 다음이다.

```text
B2C 소비자에게 MongPet을 알려야 한다.
Threads, Instagram, 기타 SNS를 통해 외부 채널 마케팅을 자동화하고 싶다.
직접 영상을 찍지 않고도 이미지/피드/광고 소재를 AI로 만들고 싶다.
Claude Code 또는 Codex 기반 워크플로우로 미리 설계하고 싶다.
```

이 방향은 MongPet의 사업 모델과 잘 맞는다. MongPet은 AI 피팅이라는 설명 가능한 차별점이 있고, SNS에서 반복적으로 교육형 콘텐츠를 만들기 좋은 주제를 갖고 있다.

하지만 조심해야 할 점도 있다.

```text
1. AI가 만든 소재가 실제 상품과 다르면 브랜드 신뢰가 깨진다.
2. AI 영상이 실제 착용 영상처럼 보이면 소비자 오인 리스크가 있다.
3. 자동 게시보다 승인 큐가 먼저다.
4. 대량 구매 전환 광고는 주문→PO 자동화와 도매 API 안정화 이후에 해야 한다.
5. 좋아요·팔로우·댓글 자동화는 플랫폼 정책 리스크가 크다.
```

따라서 최종 방향은 다음이다.

```text
콘텐츠 생산 자동화 + 검수 자동화 + 승인 기반 발행 + 성과 분석 자동화
```

---

### 2.2 영상이 꼭 필요한가?

객관적으로 보면 초기에는 꼭 필요하지 않다.

직접 촬영하지 않는다는 전제에서 영상에 과투자하면 다음 문제가 생긴다.

```text
AI 영상 품질 편차
강아지 형태 왜곡
의류 디테일 왜곡
실제 착용감 오인
렌더 비용 증가
검수 비용 증가
플랫폼 AI 표시 리스크
```

초기에는 다음이 우선이다.

```text
1순위: Instagram 캐러셀
2순위: Instagram 피드 광고 이미지
3순위: AI 피팅 데모 카드
4순위: Threads 글
5순위: 블로그/검색형 글
6순위: 캐러셀 기반 모션 릴스
7순위: AI 영상
```

영상은 보조 채널이다. MongPet의 초기 마케팅 핵심은 영상미가 아니라 **사이즈 문제를 이해시키고 AI 피팅을 체험하게 하는 것**이다.

---

### 2.3 AI 이미지 생성은 필요한가?

필요하다. 특히 MongPet에는 AI 이미지 생성이 매우 잘 맞는다.

좋은 용도는 다음이다.

```text
강아지 옷 사이즈 교육 카드뉴스
AI 피팅 개념 설명 이미지
견종별 사이즈 팁 이미지
상품 큐레이션 피드
광고용 4:5 이미지
스토리 배너
AI 피팅 데모 카드
마스코트/브랜드 일러스트
```

다만 위험한 용도는 피해야 한다.

```text
실제 착용컷처럼 보이는 가짜 이미지
실제 상품과 다른 색상/패턴/소재 이미지
가짜 고객 리뷰 이미지
동의 없는 고객 반려견 사진 재사용
AI 표시 없는 합성 착용 이미지
```

따라서 이미지 생성 기능에는 반드시 `Product Truth Guard`와 `AI Disclosure Guard`가 붙어야 한다.

---

## 3. 공식 API 및 외부 제약 요약

> 이 섹션은 구현 전 최신 공식 문서를 다시 확인해야 한다. 아래는 2026-05-22 기준 검토 포인트다.

### 3.1 Instagram

공식 Instagram Content Publishing API는 단일 이미지, 동영상, Reels, 캐러셀 게시물 발행을 지원한다. 따라서 Instagram은 Creative OS의 1차 공식 발행 대상이 될 수 있다.

구현 전 체크:

```text
Instagram Professional 계정 여부
Facebook Page 연결 여부
앱 권한 승인 범위
콘텐츠 퍼블리싱 권한
토큰 만료/갱신
24시간 발행 제한
Reels/Carousel 미디어 사양
```

권장:

```text
MVP 0~1: 수동 발행 또는 export
MVP 2: Instagram 공식 API 연동
```

---

### 3.2 Threads

Threads API는 텍스트, 이미지, 동영상, 캐러셀 게시물 발행과 인사이트 조회를 지원한다. MongPet의 사이즈 교육, 창업자 노트, 문제 제기형 콘텐츠에 적합하다.

권장:

```text
초기: Threads 초안 자동 생성 + 수동 게시
중기: 승인된 글만 Threads API로 예약 게시
후기: 성과 좋은 Threads를 Instagram 캐러셀/광고 소재로 변환
```

---

### 3.3 TikTok

TikTok Content Posting API는 영상과 사진 게시를 지원하지만 권한, 앱 등록, 검수, direct post 제한이 중요하다. 특히 unaudited client는 콘텐츠가 private viewing mode로 제한될 수 있다.

권장:

```text
초기 자동 발행 대상 아님
먼저 대본/영상 export 중심
나중에 앱 audit 이후 연동
```

---

### 3.4 YouTube Shorts

YouTube Data API의 `videos.insert`는 동영상 업로드와 메타데이터 설정을 지원한다. 호출 비용은 quota를 사용하므로 잦은 자동 업로드는 quota 관리가 필요하다.

권장:

```text
Motion Reel Builder 이후 연동
초기에는 Shorts 파일 export + 수동 업로드
```

---

### 3.5 OpenAI Image API

OpenAI API는 텍스트 프롬프트 기반 이미지 생성과 기존 이미지 편집을 지원한다. Creative OS에서 광고 이미지와 피드 이미지를 생성하려면 API 기반이 정석이다.

권장:

```text
개인 로컬 테스트: Codex/ChatGPT 이미지 생성 활용 가능
제품화/내부 웹앱: OpenAI Image API 사용
대량 생성: 비용/품질/캐시 정책 필요
```

---

### 3.6 Codex/Claude Code의 역할

Codex/Claude Code는 다음에 적합하다.

```text
기획 문서 관리
브랜드 가이드 기반 콘텐츠 생성
폴더 기반 반복 작업
주간 콘텐츠 캘린더 생성
카피/이미지 프롬프트 생성
QA 체크리스트 실행
로컬 자동화 스크립트 작성
UI/UX 초안 생성
```

하지만 고객-facing 제품의 AI 런타임을 Codex/Claude Code 구독으로 대체하는 것은 부적합하다.

Creative OS가 내부용이라면 초기에는 Codex/Claude Code 기반 로컬 폴더 시스템으로 충분하다. 나중에 웹앱화하면 OpenAI API, Meta API, TikTok API, Google API 등 공식 API 기반으로 가야 한다.

---

## 4. 제품 전략

### 4.1 핵심 포지셔닝

```text
MongPet Creative OS는 “SNS 자동 업로드 도구”가 아니라
MongPet의 AI 피팅·사이즈 IP를 소비자용 콘텐츠로 변환하는 성장 운영체제다.
```

---

### 4.2 핵심 가치 제안

```text
1. 촬영 없이도 매주 콘텐츠를 생산한다.
2. AI 피팅과 사이즈 알고리즘을 소비자 언어로 변환한다.
3. 인스타 캐러셀, 피드 광고, Threads, 블로그, 릴스 대본을 한 번에 만든다.
4. 상품 사실성, AI 표시, 과장 문구를 자동 검수한다.
5. 사람이 승인한 콘텐츠만 발행한다.
6. 콘텐츠 성과를 AI 피팅 시작률과 연결한다.
7. 잘 먹힌 콘텐츠를 광고 소재로 추천한다.
```

---

### 4.3 최종 사용자

초기 사용자:

```text
MongPet 대표/운영자 1명
마케팅 담당자 0~1명
디자이너 없음 또는 외주
개발자는 초기 세팅과 API 연동만 담당
```

중기 사용자:

```text
마케터
운영자
디자이너
상품 담당자
CS 담당자
```

후기 사용자:

```text
내부 마케팅팀
외부 콘텐츠 제작자
광고 운영자
```

---

### 4.4 핵심 사용자 시나리오

#### 시나리오 A — 주간 콘텐츠 생성

```text
운영자가 “이번 주 목표: AI 피팅 체험 유도”를 선택한다.
시스템이 지난주 성과와 상품/견종 데이터를 읽는다.
이번 주 콘텐츠 캘린더를 만든다.
운영자가 캘린더를 승인한다.
각 콘텐츠별 브리프가 생성된다.
카피와 이미지가 생성된다.
QA를 통과한 콘텐츠만 승인 큐로 이동한다.
운영자가 발행할 콘텐츠를 선택한다.
```

#### 시나리오 B — 인스타 캐러셀 생성

```text
운영자가 주제 “강아지 옷 M 샀는데 왜 안 맞을까?”를 입력한다.
시스템이 5장 캐러셀 문구를 만든다.
각 장 이미지 프롬프트를 만든다.
GPT Image API로 카드 이미지를 생성한다.
AI 표시와 브랜드 로고를 삽입한다.
QA가 금지 문구와 상품 오인 리스크를 검사한다.
운영자가 승인한다.
```

#### 시나리오 C — AI 피팅 데모 카드 생성

```text
운영자가 상품과 견종을 선택한다.
시스템이 AI 피팅 결과 또는 예시 데이터를 불러온다.
추천 사이즈와 주의 축을 요약한다.
피드/스토리/캐러셀 형태의 데모 카드를 만든다.
AI 피팅 예시 표시를 자동 삽입한다.
운영자가 승인한다.
```

#### 시나리오 D — 반응 좋은 콘텐츠 광고 후보 추천

```text
시스템이 최근 7일 게시물 성과를 수집한다.
저장률, 공유율, 클릭률, AI 피팅 시작률을 계산한다.
상위 콘텐츠를 광고 후보로 추천한다.
광고용 카피와 이미지 변형안을 만든다.
운영자가 광고 집행 여부를 판단한다.
```

---

## 5. 콘텐츠 전략

### 5.1 콘텐츠 축

Creative OS는 콘텐츠를 무작정 만들지 않는다. 아래 6개 축으로 고정한다.

```text
Pillar 1. 사이즈 실패 교육
Pillar 2. 견종별 사이즈 팁
Pillar 3. AI 피팅 데모
Pillar 4. 상품 큐레이션
Pillar 5. 창업자/브랜드 노트
Pillar 6. 리뷰/핏 피드백
```

---

### 5.2 Pillar 1 — 사이즈 실패 교육

목적:

```text
강아지 옷 사이즈 실패의 원인을 소비자가 이해하게 만든다.
```

예시 주제:

```text
강아지 옷 M 샀는데 왜 안 맞을까?
몸무게만 보고 강아지 옷 사면 실패하는 이유
가슴둘레가 먼저 막히는 경우
등길이는 맞는데 목둘레가 불편한 경우
강아지 옷이 말려 올라가는 이유
```

권장 포맷:

```text
Instagram 캐러셀
Threads 글
블로그 글
짧은 모션 릴스
```

---

### 5.3 Pillar 2 — 견종별 사이즈 팁

목적:

```text
견종별 체형 차이를 설명하고 AI 피팅 필요성을 만든다.
```

예시 주제:

```text
말티즈 옷 사이즈, 몸무게만 보면 안 되는 이유
푸들은 체중보다 가슴둘레를 먼저 봐야 하는 경우가 있다
포메라니안은 털량 때문에 여유핏이 필요할 수 있다
비숑은 가슴둘레와 털량을 같이 고려해야 한다
닥스훈트는 등길이 변수가 크다
웰시코기는 체형상 일반 소형견 기준이 맞지 않을 수 있다
```

주의:

```text
견종 평균은 참고값일 뿐이다.
“무조건 맞음” 식 표현 금지.
개체 차이를 항상 언급한다.
```

---

### 5.4 Pillar 3 — AI 피팅 데모

목적:

```text
MongPet의 핵심 IP인 AI 피팅 경험을 시각적으로 보여준다.
```

예시 주제:

```text
구매 전 우리 강아지에게 먼저 입혀보기
AI 피팅은 어떤 순서로 진행될까?
추천 사이즈와 주의 축을 어떻게 보여줄까?
핏이 애매할 때는 어떻게 안내할까?
```

주의:

```text
AI 피팅은 구매 전 참고용이다.
실제 착용감 보장 표현 금지.
AI 생성/피팅 예시 표시 필수.
```

---

### 5.5 Pillar 4 — 상품 큐레이션

목적:

```text
도매 상품을 단순 나열하지 않고, MongPet이 왜 이 상품을 골랐는지 설명한다.
```

예시 주제:

```text
가슴둘레 여유가 필요한 아이에게 추천하는 여름 티셔츠
말티즈/푸들 보호자가 먼저 피팅해볼 만한 산책복
등길이가 긴 아이는 먼저 확인해야 하는 상품
MongPet이 이번 주 고른 아이템
```

주의:

```text
상품 데이터와 다른 표현 금지.
재고/배송 보장 표현 금지.
SKU 광고 가능성 검사 필요.
```

---

### 5.6 Pillar 5 — 창업자/브랜드 노트

목적:

```text
Threads에서 브랜드 관점과 문제의식을 쌓는다.
```

예시 주제:

```text
왜 MongPet은 강아지 옷 사이즈 문제부터 풀려고 하는가
AI 피팅을 만들면서 어려웠던 점
강아지 옷 시장에서 사이즈표가 어려운 이유
도매 상품을 그냥 파는 게 아니라 큐레이션하는 이유
```

---

### 5.7 Pillar 6 — 리뷰/핏 피드백

목적:

```text
실제 보호자들이 헷갈리는 핏 문제를 콘텐츠화한다.
```

주의:

```text
고객/반려견 사진 사용 전 마케팅 활용 동의 필요.
AI 학습 동의와 마케팅 활용 동의 분리.
가짜 리뷰 금지.
```

---

## 6. 전체 시스템 아키텍처

### 6.1 상위 구조

```mermaid
flowchart TD
    A[MongPet Core Data] --> B[Creative Intelligence Layer]
    B --> C[Agent / Skill Layer]
    C --> D[Generation Layer]
    D --> E[QA & Approval Layer]
    E --> F[Publishing Layer]
    F --> G[Measurement Layer]
    G --> H[Learning Loop]
    H --> B
```

---

### 6.2 상세 구조

```text
[MongPet Core Data]
Product
SizeChart
BreedTemplate
ProductFittingAsset
FittingResult
FittingAiTrace
Review
UGC Consent
SupplierSku
SupplierInventory
Order / Conversion Event

        ↓ read-only

[Creative Intelligence Layer]
Brand Guide
Claim Rules
Content Pillars
Channel Rules
Target Persona
Breed/Size Message Map
Prompt Templates
Creative Memory

        ↓

[Agent / Skill Layer]
Growth Strategist
Content Planner
Copywriter
Visual Designer
Motion Producer
Product Truth Auditor
Compliance Auditor
Channel Publisher
Performance Analyst
CRO Analyst

        ↓

[Generation Layer]
Threads Post
Instagram Feed
Instagram Carousel
Story/Reels Cover
Ad Creative
Blog Draft
Shorts/Reels Script
Motion Reel
Optional AI Video

        ↓

[QA & Approval Layer]
Product Truth Check
AI Disclosure Check
Claim Risk Check
SKU Ad Eligibility Check
UGC Consent Check
Brand Tone Check
Human Approval Queue

        ↓

[Publishing Layer]
Manual Export
Instagram API
Threads API
YouTube Data API
TikTok Content Posting API
Meta Ads Draft

        ↓

[Measurement Layer]
Reach
Save
Share
Comment
Click
Fitting Start
Pet Registration
Fitting Complete
Add to Cart
Purchase
Return Rate

        ↓

[Learning Loop]
Winning Hooks
Breed Reaction
Format Performance
Creative Fatigue
Next Week Plan
Ad Candidate Recommendation
```

---

### 6.3 기존 MongPet 시스템과의 연결

기존 MongPet은 대략 다음 구조다.

```text
Next.js FE
Fastify BE
Prisma/PostgreSQL
FastAPI AI Service
S3/KMS
Redis
Sentry
Toss Payments
```

Creative OS는 처음부터 본 서비스에 깊게 결합하지 않는다.

권장 연결 방식:

```text
Phase 0:
로컬 폴더 기반 독립 운영
CSV/JSON으로 상품·견종·피팅 데이터 입력

Phase 1:
내부 관리자 웹앱
MongPet DB read-only API 연결

Phase 2:
MongPet admin에 /admin/creative 탭 추가

Phase 3:
Instagram/Threads API 연동

Phase 4:
성과 이벤트를 MongPet analytics와 연결
```

---

## 7. 모듈별 기능 기획

### 7.1 Brand Knowledge Base

브랜드 지식 저장소다. 모든 콘텐츠 생성은 이 자료를 기반으로 해야 한다.

권장 폴더:

```text
brand/
 ├─ brand-guide.md
 ├─ tone-of-voice.md
 ├─ banned-claims.md
 ├─ allowed-claims.md
 ├─ ai-disclosure-rules.md
 ├─ visual-style-guide.md
 ├─ cta-library.md
 ├─ sample-posts/
 └─ product-truth-rules.md
```

포함할 내용:

```text
브랜드 톤
색상/로고/여백
금지 문구
허용 문구
AI 표시 규칙
상품 사실성 규칙
사이즈 추천 표현 규칙
고객 사진 사용 규칙
채널별 말투
```

---

### 7.2 Creative Brief Generator

모든 콘텐츠는 Brief에서 시작한다.

입력값:

```text
objective: awareness / fitting_start / pet_registration / add_to_cart / purchase
channel: instagram_feed / instagram_carousel / threads / reels / shorts / blog / ad
content_pillar: size_education / breed_tip / ai_fitting_demo / product_curation / founder_note / review
target_breed: maltese / poodle / pomeranian / bichon / shih_tzu / jindo / etc
target_problem: weight_only / chest_girth / back_length / neck_girth / fur_volume / activity
product_id: optional
fitting_result_id: optional
risk_level: low / medium / high
ai_disclosure_required: true / false
```

출력값:

```text
핵심 메시지
후킹 문장
CTA
금지해야 할 주장
필요 이미지 유형
AI 표시 필요 여부
랜딩페이지 URL
UTM
검수 체크리스트
```

---

### 7.3 Content Planner

주간 콘텐츠 캘린더를 만든다.

입력:

```text
이번 주 목표
지난주 성과
이번 주 추천 상품
견종별 우선순위
시즌 이슈
AI 피팅 데모 가능 상품
운영 리스크
광고 가능 SKU
```

출력:

```text
content-plan.md
content-calendar.json
creative-briefs/*.json
```

예시:

```text
월요일:
- Threads 3개: 사이즈 실패 문제 제기
- Instagram 캐러셀 1개: 몸무게만 보면 안 되는 이유

화요일:
- AI 피팅 데모 카드 1개
- Story용 피팅 CTA 1개

수요일:
- Threads 3개: 견종별 사이즈 팁
- Instagram Feed 1개: 무료 AI 피팅 CTA

목요일:
- 릴스 대본 1개
- 블로그 초안 1개

금요일:
- 상품 큐레이션 캐러셀 1개
- 광고 후보 2개 생성
```

---

### 7.4 Copywriter Agent

채널별 카피를 생성한다.

지원 출력:

```text
Threads 글
Instagram 캡션
Instagram 캐러셀 문구
광고 헤드라인
광고 본문
블로그 제목/목차/FAQ
릴스/쇼츠 대본
스토리 문구
```

금지:

```text
100% 정확
무조건 맞음
반품 걱정 끝
수의사 인증
전문가 추천
당일 배송 보장
최저가 보장
```

권장:

```text
구매 전 핏 확인을 도와드립니다
사이즈 선택을 도와드립니다
실측값과 상품 사이즈표를 기준으로 추천합니다
AI 피팅 결과는 구매 전 참고용입니다
실제 착용감은 체형과 소재에 따라 달라질 수 있습니다
```

---

### 7.5 Image Generation Agent

이미지 생성과 편집을 담당한다.

지원 포맷:

```text
Instagram Feed 4:5
Instagram Square 1:1
Story/Reels Cover 9:16
Carousel Card 4:5
Ad Creative 4:5
Blog Thumbnail 16:9
```

생성 유형:

```text
교육형 카드뉴스
견종별 사이즈 팁
AI 피팅 설명 이미지
피드 광고 이미지
스토리 배너
브랜드 마스코트
상품 큐레이션 카드
```

위험 유형:

```text
실제 상품 착용컷처럼 보이는 AI 이미지
실제 상품과 다른 패턴/색상/소재
고객 리뷰처럼 보이는 가짜 이미지
유명 캐릭터/인플루언서 스타일 모방
```

---

### 7.6 AI Fitting Demo Card Generator

MongPet 핵심 IP인 AI 피팅 결과를 소비자 콘텐츠로 변환한다.

입력:

```text
productId
breedType
fittingResultId
recommendedSize
fitType
confidence
problemAxis
aiDisclosureRequired
```

출력:

```text
Instagram feed
Instagram story
Carousel 3장
Threads 설명글
광고 카피
```

예시 카드 구성:

```text
1장:
구매 전, 우리 강아지에게 먼저 입혀보기

2장:
AI 피팅 결과
추천 사이즈: Mong
주의 축: 가슴둘레

3장:
실측값과 상품 사이즈표를 기준으로 핏 확인을 도와드립니다
```

---

### 7.7 Carousel Factory

촬영 없이 가장 먼저 구현해야 할 핵심 기능이다.

기본 템플릿:

```text
1장: 문제 제기
2장: 원인 1
3장: 원인 2
4장: MongPet 접근법
5장: CTA
```

예시:

```text
1장:
강아지 옷 M 샀는데 왜 안 맞을까?

2장:
몸무게만 보면 실패할 수 있어요

3장:
같은 3kg이어도 가슴둘레가 다릅니다

4장:
등길이가 맞아도 목둘레가 불편할 수 있어요

5장:
MongPet은 AI 피팅으로 구매 전 핏 확인을 도와드립니다
```

---

### 7.8 Motion Reel Builder

AI 영상보다 먼저 구현할 영상 대체 기능이다.

입력:

```text
Carousel 5장
캡션
CTA
브랜드 로고
AI 표시
```

처리:

```text
9:16 비율 변환
각 장 2~3초 노출
텍스트 페이드인
줌인/줌아웃
CTA 엔딩 카드
썸네일 생성
```

출력:

```text
reels.mp4
shorts.mp4
thumbnail.png
caption.txt
```

장점:

```text
촬영 불필요
상품 왜곡 리스크 낮음
AI 영상보다 저렴
검수 쉬움
릴스/쇼츠에 활용 가능
```

---

### 7.9 Optional AI Video Generator

AI 영상은 후순위 모듈이다.

좋은 용도:

```text
AI 피팅 개념 설명
브랜드 마스코트 애니메이션
사이즈 실패 교육 영상
서비스 사용법 영상
```

위험한 용도:

```text
실제 상품을 입고 뛰는 강아지처럼 보이는 영상
가짜 고객 리뷰 영상
실제 착용감 보장처럼 보이는 영상
상품 소재/색상/핏이 왜곡되는 영상
```

Provider abstraction:

```ts
interface VideoProvider {
  name: 'openai' | 'veo' | 'runway' | 'manual_motion';
  generate(input: VideoGenerationInput): Promise<VideoJob>;
  getStatus(jobId: string): Promise<VideoJobStatus>;
  download(jobId: string): Promise<VideoAsset>;
}
```

---

### 7.10 Product Truth Guard

AI 이미지/영상이 실제 상품과 충돌하지 않는지 검사한다.

검사 항목:

```text
실제 상품 색상 유지
실제 상품 패턴 유지
없는 후드/리본/장식 생성 여부
민소매가 긴팔처럼 변형 여부
여름 티셔츠가 패딩처럼 보이는지
실제 착용컷처럼 오인 가능성
상세페이지 이미지와 충돌 여부
```

결과:

```text
PASS: 게시 가능
WARNING: 문구/표시 수정 필요
FAIL: 재생성 필요
```

---

### 7.11 AI Disclosure Guard

AI 생성물 표시를 자동 삽입한다.

이미지 하단:

```text
AI 생성 이미지 · AI 피팅 예시
```

캡션 하단:

```text
본 이미지는 AI로 생성된 예시 이미지입니다. 실제 상품 상세와 사이즈 정보는 상세페이지를 확인해 주세요.
```

영상 시작/끝:

```text
AI GENERATED FITTING PREVIEW
```

---

### 7.12 Claim Risk Guard

광고 문구의 과장/허위 가능성을 검사한다.

금지 표현:

```text
100% 맞아요
무조건 맞아요
반품 걱정 끝
사이즈 실패 없음
AI가 정확히 보장
수의사가 추천
전문가 인증
당일 배송 보장
최저가 보장
```

위험 표현:

```text
반품 감소
정확한 추천
완벽한 피팅
모든 견종 가능
배송 보장
```

권장 표현:

```text
구매 전 핏 확인을 도와드립니다
사이즈 선택을 도와드립니다
실측값과 상품 사이즈표를 기준으로 추천합니다
참고용 피팅 결과입니다
```

---

### 7.13 SKU Ad Eligibility Gate

광고 소재 생성 전 SKU가 광고 가능한 상태인지 확인한다.

조건:

```text
상품 승인 완료
상품 이미지 사용권 확인
KC 필요 상품이면 검수 완료
SupplierSku 매핑 존재
공급사 계약 상태 정상
최근 재고/발주 가능성 확인
최근 Circuit Open 아님
반품률 과다 아님
배송 SLA 정상
AI 피팅 가능 또는 피팅 자산 존재
상품 사실성 검수 통과
```

광고 금지:

```text
공급사 API 불안정
발주 실패 이력 많음
재고 확인 불가
KC 검수 미완료
반품률 과다
상품 이미지 권리 불명확
상세정보 불충분
```

---

### 7.14 Approval Queue

자동 생성 후 사람이 승인한다.

상태:

```text
DRAFT
GENERATED
QA_PENDING
QA_FAILED
QA_PASSED
HUMAN_REVIEW
APPROVED
SCHEDULED
PUBLISHED
BOOST_CANDIDATE
AD_RUNNING
ARCHIVED
```

승인 화면에서 보여줄 것:

```text
콘텐츠 미리보기
카피
AI 표시 여부
QA 결과
상품 사실성 결과
금지 문구 검사 결과
SKU 광고 가능 여부
랜딩 URL
UTM
발행 채널
수정 요청 버튼
승인 버튼
반려 버튼
```

---

### 7.15 Publishing Adapter

초기에는 수동 export, 이후 공식 API를 붙인다.

지원 단계:

```text
Manual Export
Instagram API
Threads API
YouTube Data API
TikTok Content Posting API
Meta Ads Draft
```

원칙:

```text
브라우저 봇 금지
자동 좋아요/팔로우/댓글/DM 금지
공식 API 또는 수동 발행만 허용
```

---

### 7.16 Performance Analyst

성과를 수집하고 다음 콘텐츠 개선에 반영한다.

기본 지표:

```text
도달
노출
좋아요
댓글
공유
저장
프로필 방문
링크 클릭
```

MongPet 핵심 지표:

```text
Content → Fitting Start Rate
Fitting Start → Pet Registration Rate
Pet Registration → Fitting Complete Rate
Fitting Complete → Add to Cart Rate
Content → Purchase Rate
Creative → Return Risk
```

좋아요보다 중요한 것:

```text
AI 피팅 시작률
펫 등록률
피팅 완료율
장바구니율
구매 전환율
반품률
```

---

## 8. UI/UX 기획

### 8.1 UI/UX 목표

Creative OS의 UI는 예쁜 디자인툴이 아니라 **운영자가 매주 콘텐츠를 만들고 검수하고 발행하는 작업대**여야 한다.

핵심 UX 원칙:

```text
1. 콘텐츠 생성보다 승인/검수가 쉬워야 한다.
2. 위험 소재가 명확히 드러나야 한다.
3. 한 화면에서 “왜 이 콘텐츠가 만들어졌는지”를 볼 수 있어야 한다.
4. 운영자는 AI가 만든 결과를 신뢰하되, 무검수로 넘기지 않게 해야 한다.
5. 모바일 콘텐츠는 실제 모바일 미리보기가 중요하다.
6. 성과는 좋아요가 아니라 AI 피팅 시작률 중심으로 보여야 한다.
```

---

### 8.2 정보 구조

```text
/admin/creative
 ├─ Dashboard
 ├─ Weekly Planner
 ├─ Briefs
 ├─ Generate
 │   ├─ Carousel Factory
 │   ├─ Feed Ad Generator
 │   ├─ AI Fitting Demo Card
 │   ├─ Threads Generator
 │   ├─ Motion Reel Builder
 │   └─ Blog Draft Generator
 ├─ Approval Queue
 ├─ Calendar
 ├─ Assets
 ├─ Metrics
 ├─ Channel Accounts
 ├─ Rules
 │   ├─ Brand Guide
 │   ├─ Claim Rules
 │   ├─ AI Disclosure Rules
 │   ├─ Product Truth Rules
 │   └─ UGC Consent Rules
 └─ Settings
```

---

### 8.3 주요 내비게이션

좌측 사이드바:

```text
Creative Home
Plan Week
Generate
Approval Queue
Calendar
Assets
Metrics
Rules
Channels
Settings
```

상단 바:

```text
현재 워크스페이스
이번 주 캠페인
생성 버튼
알림
사용량/비용
```

우측 패널:

```text
QA 결과
브랜드 규칙
상품 정보
피팅 정보
UTM
히스토리
```

---

### 8.4 Dashboard 화면

목적:

```text
오늘 해야 할 마케팅 작업과 위험 상태를 한눈에 보여준다.
```

카드 구성:

```text
오늘 승인 대기 콘텐츠
QA 실패 콘텐츠
이번 주 예약 콘텐츠
최근 7일 AI 피팅 시작률
광고 후보 콘텐츠
발행 실패 로그
위험 SKU 경고
AI 표시 누락 경고
```

메인 섹션:

```text
1. Today Queue
2. Weekly Content Status
3. Creative Risk Alerts
4. Top Performing Content
5. Next Recommended Actions
```

사용자 액션:

```text
이번 주 계획 생성
새 콘텐츠 생성
승인 큐 보기
성과 리포트 보기
```

---

### 8.5 Weekly Planner 화면

목적:

```text
한 주치 콘텐츠 캘린더를 자동 생성하고 승인한다.
```

입력 폼:

```text
이번 주 목표
우선 채널
우선 견종
우선 콘텐츠 축
광고 가능 상품
금지 상품
시즌 키워드
운영 리스크 메모
```

출력:

```text
요일별 콘텐츠 계획
채널별 콘텐츠 수
콘텐츠 축 분포
AI 피팅 CTA 포함 여부
예상 작업량
위험 콘텐츠 표시
```

UI 구성:

```text
좌측: 입력 조건
중앙: 주간 캘린더
우측: 계획 요약/리스크/수정 제안
```

액션:

```text
재생성
부분 수정
승인
브리프 생성
```

---

### 8.6 Brief Builder 화면

목적:

```text
콘텐츠별 생성 기준을 확정한다.
```

필드:

```text
목표
채널
포맷
콘텐츠 축
타깃 견종
타깃 문제
상품
피팅 결과
핵심 메시지
CTA
위험도
AI 표시 필요 여부
랜딩 URL
```

UX 원칙:

```text
브리프가 비어 있으면 생성하지 않는다.
상품 콘텐츠인데 상품 정보가 없으면 경고한다.
AI 피팅 콘텐츠인데 AI 표시가 false면 경고한다.
구매 전환 광고인데 SKU eligibility가 불확실하면 생성 금지한다.
```

---

### 8.7 Carousel Factory 화면

목적:

```text
인스타 캐러셀을 빠르게 만든다.
```

입력:

```text
주제
타깃 견종
문제 유형
카드 수
브랜드 톤
CTA
```

출력:

```text
카드별 문구
카드별 이미지
캡션
해시태그
CTA
AI 표시
QA 결과
```

UI 구성:

```text
좌측: 입력/브리프
중앙: 카드 미리보기 슬라이더
우측: 카드별 수정 패널 + QA 결과
```

액션:

```text
카피만 재생성
이미지만 재생성
카드 순서 변경
카드 추가/삭제
QA 실행
승인 큐로 보내기
```

---

### 8.8 Feed Ad Generator 화면

목적:

```text
광고용 4:5 피드 이미지와 카피 세트를 만든다.
```

입력:

```text
광고 목표
타깃 견종
타깃 문제
상품 또는 비상품 캠페인
랜딩페이지
광고 톤
AI 표시 필요 여부
```

출력:

```text
이미지 3~5개
헤드라인 5개
본문 5개
CTA 3개
UTM URL
QA 결과
```

중요 UX:

```text
상품이 포함된 경우 SKU Ad Eligibility를 먼저 검사한다.
검사 실패 시 생성 버튼을 비활성화한다.
```

---

### 8.9 AI Fitting Demo Card 화면

목적:

```text
AI 피팅 결과를 소비자용 카드로 변환한다.
```

입력:

```text
상품
견종
피팅 결과
추천 사이즈
주의 축
confidence
```

출력:

```text
피드 카드
스토리 카드
3장 캐러셀
Threads 설명글
광고 카피
```

주의 UX:

```text
실제 고객 사진 사용 여부를 명확히 표시한다.
마케팅 활용 동의가 없으면 export 금지.
AI 생성 예시라면 라벨 자동 삽입.
```

---

### 8.10 Approval Queue 화면

목적:

```text
AI가 만든 콘텐츠를 사람이 빠르게 검수하고 승인한다.
```

필터:

```text
전체
QA 통과
QA 실패
AI 표시 필요
상품 왜곡 경고
SKU 위험
예약 가능
광고 후보
```

리스트 카드:

```text
썸네일
채널
콘텐츠 축
상태
위험도
QA 결과
생성 시간
```

상세 패널:

```text
미리보기
카피
QA 결과
상품 사실성 검사
AI 표시 검사
금지 문구 검사
UTM
발행 예정일
변경 이력
```

액션:

```text
승인
반려
수정 요청
재생성
예약
export
```

---

### 8.11 Calendar 화면

목적:

```text
승인된 콘텐츠의 발행 일정을 관리한다.
```

보기 방식:

```text
주간
월간
채널별
콘텐츠 축별
상태별
```

카드 표시:

```text
시간
채널
콘텐츠 제목
상태
미리보기
AI 표시 여부
```

경고:

```text
같은 주제 과다 반복
같은 견종 과다 반복
CTA 과다 반복
상품 광고 과다
AI 표시 누락
```

---

### 8.12 Assets 화면

목적:

```text
생성된 이미지, 캐러셀, 영상, 카피를 관리한다.
```

필터:

```text
이미지
캐러셀
영상
카피
광고 소재
AI 피팅 카드
승인됨
사용됨
미사용
```

Asset 상세:

```text
원본 브리프
프롬프트
사용 모델
생성 일시
AI 표시 여부
상품 연결
권리/동의 상태
QA 결과
사용된 게시물
성과
```

---

### 8.13 Metrics 화면

목적:

```text
SNS 성과를 MongPet 전환 지표와 연결한다.
```

대시보드 구성:

```text
Top Posts by Save Rate
Top Posts by Share Rate
Top Posts by Click Rate
Top Posts by Fitting Start Rate
Top Posts by Pet Registration Rate
Top Posts by Purchase
Creative Fatigue Alerts
Next Week Recommendations
```

지표:

```text
impressions
reach
likes
comments
shares
saves
profileVisits
clicks
fittingStarts
petRegistrations
fittingCompletes
addToCarts
purchases
revenue
returnRate
```

---

### 8.14 Rules 화면

목적:

```text
브랜드/문구/AI 표시/상품 사실성 규칙을 관리한다.
```

탭:

```text
Brand Guide
Tone of Voice
Allowed Claims
Banned Claims
AI Disclosure
Product Truth Rules
UGC Consent Rules
Channel Rules
```

UX:

```text
규칙 변경 시 이전 콘텐츠 QA 결과가 stale로 표시된다.
중요 규칙은 versioning한다.
```

---

## 9. 디자인 시스템

### 9.1 디자인 톤

MongPet Creative OS의 UI는 다음 느낌이 맞다.

```text
따뜻하지만 과하지 않음
펫 브랜드답게 부드러움
운영툴답게 정보 밀도 높음
AI 도구답게 생성/검수 상태가 명확함
광고툴답게 성과와 위험이 잘 보임
```

---

### 9.2 색상 방향

권장:

```text
Base: Warm Ivory / Cream
Primary: Soft Mong Orange 또는 Warm Coral
Secondary: Brown Gray
Success: Muted Green
Warning: Amber
Danger: Soft Red
Info: Soft Blue
```

피해야 할 것:

```text
너무 차가운 SaaS 블루만 사용
과한 네온 색
강한 원색 위주
동물병원처럼 너무 의료적인 느낌
```

---

### 9.3 컴포넌트

필수 컴포넌트:

```text
StatusBadge
RiskBadge
QACheckList
CreativePreviewCard
MobilePostPreview
CarouselPreview
ApprovalActionBar
BriefForm
ChannelIcon
MetricCard
UTMBox
PromptViewer
VersionHistory
```

---

### 9.4 모바일 미리보기

SNS 콘텐츠는 모바일에서 보이는 게 중요하다.

모든 생성 화면에는 다음이 있어야 한다.

```text
Instagram Feed Preview
Instagram Carousel Preview
Threads Preview
Story Preview
Reels Cover Preview
Ad Preview
```

---

## 10. 데이터 모델 설계

### 10.1 핵심 모델

```ts
CreativeBrandGuide
CreativeBrief
CreativePrompt
CreativeAsset
CreativeComplianceCheck
ProductTruthCheck
SkuAdEligibility
CreativeApproval
ChannelAccount
CreativePost
CreativeMetric
CreativeExperiment
UgcUsageConsent
CreativeCostLog
CreativeGenerationJob
```

---

### 10.2 CreativeBrandGuide

```text
id
brandName
tone
visualStyle
colorTokens
typographyTokens
bannedClaims
allowedClaims
aiDisclosureRule
defaultCta
version
createdAt
updatedAt
```

---

### 10.3 CreativeBrief

```text
id
objective
channel
format
contentPillar
targetBreed
targetProblem
productId
fittingResultId
riskLevel
cta
landingUrl
utmCampaign
aiDisclosureRequired
status
createdBy
createdAt
updatedAt
```

---

### 10.4 CreativeAsset

```text
id
briefId
assetType
platform
imageUrl
videoUrl
thumbnailUrl
caption
script
carouselJson
promptText
modelProvider
modelName
aiGenerated
aiDisclosureRequired
status
approvalStatus
createdAt
updatedAt
```

---

### 10.5 ProductTruthCheck

```text
id
assetId
productId
result
colorMatch
patternMatch
shapeMatch
hallucinatedDetails
consumerMisleadRisk
suggestedFix
checkedAt
```

---

### 10.6 CreativeComplianceCheck

```text
id
assetId
checkType
result
riskLevel
reason
suggestedFix
checkedAt
```

checkType 예시:

```text
AI_DISCLOSURE
BANNED_CLAIM
SIZE_CLAIM
UGC_CONSENT
PLATFORM_POLICY
BRAND_TONE
MOBILE_READABILITY
```

---

### 10.7 SkuAdEligibility

```text
id
productId
supplierSkuId
eligible
reason
supplierStatus
inventoryStatus
circuitStatus
kcStatus
imageRightsStatus
returnRateStatus
checkedAt
```

---

### 10.8 CreativeMetric

```text
id
postId
impressions
reach
likes
comments
shares
saves
clicks
profileVisits
fittingStarts
petRegistrations
fittingCompletes
addToCarts
purchases
revenue
returnRate
measuredAt
```

---

### 10.9 UgcUsageConsent

```text
id
userId
petId
reviewId
photoUrl
marketingUseConsent
aiTrainingConsent
consentedAt
revokedAt
```

---

## 11. API 설계 초안

### 11.1 Creative Brief

```text
GET    /admin/creative/briefs
POST   /admin/creative/briefs
GET    /admin/creative/briefs/:id
PATCH  /admin/creative/briefs/:id
DELETE /admin/creative/briefs/:id
```

### 11.2 Generation

```text
POST /admin/creative/generate/carousel
POST /admin/creative/generate/feed-ad
POST /admin/creative/generate/fitting-card
POST /admin/creative/generate/threads
POST /admin/creative/generate/blog
POST /admin/creative/generate/motion-reel
```

### 11.3 QA

```text
POST /admin/creative/assets/:id/qa
POST /admin/creative/assets/:id/product-truth-check
POST /admin/creative/assets/:id/claim-check
POST /admin/creative/assets/:id/ai-disclosure-check
```

### 11.4 Approval

```text
GET  /admin/creative/approval-queue
POST /admin/creative/assets/:id/approve
POST /admin/creative/assets/:id/reject
POST /admin/creative/assets/:id/request-revision
```

### 11.5 Publishing

```text
POST /admin/creative/posts/schedule
POST /admin/creative/posts/publish
POST /admin/creative/posts/export
GET  /admin/creative/posts/:id/status
```

### 11.6 Metrics

```text
GET  /admin/creative/metrics/overview
GET  /admin/creative/metrics/posts
POST /admin/creative/metrics/import
POST /admin/creative/metrics/sync
```

---

## 12. 상태 머신

### 12.1 Creative Asset State

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> GENERATED
    GENERATED --> QA_PENDING
    QA_PENDING --> QA_PASSED
    QA_PENDING --> QA_FAILED
    QA_FAILED --> REVISION_REQUESTED
    REVISION_REQUESTED --> GENERATED
    QA_PASSED --> HUMAN_REVIEW
    HUMAN_REVIEW --> APPROVED
    HUMAN_REVIEW --> REJECTED
    APPROVED --> SCHEDULED
    SCHEDULED --> PUBLISHED
    PUBLISHED --> BOOST_CANDIDATE
    BOOST_CANDIDATE --> AD_RUNNING
    PUBLISHED --> ARCHIVED
    REJECTED --> ARCHIVED
```

---

### 12.2 Publishing State

```text
READY
SCHEDULED
PUBLISHING
PUBLISHED
FAILED
RETRY_PENDING
CANCELLED
```

---

### 12.3 QA Result State

```text
NOT_RUN
RUNNING
PASS
WARNING
FAIL
STALE
```

`STALE`은 브랜드 규칙이나 상품 정보가 변경되어 기존 QA 결과가 더 이상 신뢰되지 않는 경우다.

---

## 13. 로컬/Codex/Claude Code 운영 구조

### 13.1 초기 로컬 폴더 구조

```text
mongpet-creative-os/
 ├─ brand/
 │   ├─ brand-guide.md
 │   ├─ tone-of-voice.md
 │   ├─ banned-claims.md
 │   ├─ allowed-claims.md
 │   ├─ ai-disclosure-rules.md
 │   ├─ visual-style-guide.md
 │   └─ sample-posts/
 │
 ├─ data/
 │   ├─ products.csv
 │   ├─ size-charts.csv
 │   ├─ breed-data.csv
 │   ├─ fitting-results.csv
 │   ├─ reviews.csv
 │   └─ metrics.csv
 │
 ├─ prompts/
 │   ├─ plan-week.md
 │   ├─ generate-carousel.md
 │   ├─ generate-feed-ad.md
 │   ├─ generate-fitting-card.md
 │   ├─ generate-threads.md
 │   ├─ qa-creative.md
 │   └─ weekly-report.md
 │
 ├─ campaigns/
 │   └─ 2026-11-launch/
 │       ├─ brief.md
 │       ├─ content-plan.md
 │       ├─ assets/
 │       ├─ approved/
 │       └─ reports/
 │
 ├─ outputs/
 │   ├─ instagram/
 │   ├─ threads/
 │   ├─ reels/
 │   ├─ blog/
 │   └─ ads/
 │
 ├─ scripts/
 │   ├─ plan_week.sh
 │   ├─ generate_carousel.sh
 │   ├─ generate_feed_ad.sh
 │   ├─ qa_creative.sh
 │   └─ weekly_report.sh
 │
 └─ AGENTS.md
```

---

### 13.2 로컬 명령어 설계

```text
/plan-week
이번 주 콘텐츠 캘린더 생성

/generate-carousel
인스타 캐러셀 생성

/generate-feed-ad
광고용 피드 이미지/카피 생성

/generate-fitting-card
AI 피팅 결과 기반 카드 생성

/generate-threads
Threads 초안 생성

/qa-creative
상품 사실성/AI 표시/금지문구 검수

/export-approved
승인된 콘텐츠만 발행용 폴더로 이동

/weekly-report
성과 CSV 기반 주간 리포트 생성
```

---

### 13.3 AGENTS.md 초안

```md
# MongPet Creative OS Agents

## 공통 원칙
- 절대로 실제 상품과 다른 이미지를 실제 상품처럼 표현하지 않는다.
- AI 생성 이미지는 필요한 경우 명확히 표시한다.
- “100% 맞음”, “무조건”, “반품 없음” 같은 표현을 사용하지 않는다.
- 모든 콘텐츠는 AI 피팅 시작 또는 사이즈 이해라는 목적과 연결한다.
- 자동 게시하지 말고 승인 큐로 보낸다.

## Growth Strategist
주간 목표, 콘텐츠 캘린더, 광고 후보를 만든다.

## Copywriter
채널별 카피를 생성한다.

## Visual Designer
이미지 프롬프트와 카드뉴스 구성을 만든다.

## Product Truth Auditor
상품 사실성과 소비자 오인 리스크를 검사한다.

## Compliance Auditor
AI 표시, 금지 문구, UGC 동의, 플랫폼 정책 리스크를 검사한다.

## Performance Analyst
성과를 분석하고 다음 주 개선안을 만든다.
```

---

## 14. Claude Code에 줄 UI/UX 프롬프트

아래 프롬프트는 사용자가 Claude Code에 그대로 줄 수 있는 UI/UX 기획용 프롬프트다.  
목적은 Claude가 UI/UX를 먼저 설계하고, 그 결과를 바탕으로 실제 구현을 진행하게 하는 것이다.

```text
너는 MongPet Creative OS의 시니어 Product Designer + UX Architect + Frontend IA 설계자다.

우리는 MongPet Select라는 B2C/V2C 펫 셀렉트 커머스를 운영한다.
핵심 차별점은 AI 피팅, 4축 사이즈 매칭, 견종 50종 체형 데이터, MongPet 고유 Mong 사이즈 체계다.
우리가 만들려는 제품은 “SNS 자동 업로드 봇”이 아니라, MongPet의 AI 피팅과 사이즈 IP를 Instagram 피드, 캐러셀, Threads 글, 릴스/쇼츠 대본, 광고 이미지, AI 피팅 데모 카드로 자동 변환하고, 사람이 검수·승인한 뒤 발행·성과 분석까지 하는 내부 마케팅 자동화 시스템이다.

프로젝트명은 L38 MongPet Creative OS다.
제품형 이름은 MongPet Growth Studio로 봐도 된다.

너는 코드를 구현하지 말고, 먼저 UI/UX 설계 산출물을 만들어라.
단, 산출물은 개발자가 바로 구현할 수 있을 정도로 구체적이어야 한다.

반드시 고려해야 할 원칙:
1. 이 도구는 SNS 봇이 아니다.
2. 자동 좋아요, 자동 팔로우, 자동 댓글, 자동 DM 기능은 넣지 않는다.
3. AI가 만든 이미지는 실제 상품과 다를 수 있으므로 Product Truth Guard가 필요하다.
4. AI 생성 이미지/영상은 필요한 경우 AI Disclosure 표시가 자동 삽입되어야 한다.
5. 상품 광고는 SKU Ad Eligibility Gate를 통과해야 한다.
6. 모든 콘텐츠는 자동 게시가 아니라 Approval Queue를 거쳐야 한다.
7. MongPet의 핵심 KPI는 좋아요가 아니라 AI 피팅 시작률, 펫 등록률, 피팅 완료율, 장바구니율, 구매 전환율이다.
8. 영상은 초기 핵심이 아니다. 먼저 이미지/캐러셀/피드 광고/Threads/블로그/모션 릴스 중심으로 설계한다.
9. 운영자는 1명일 수 있으므로 UX는 빠르고 명확해야 한다.
10. 위험 콘텐츠를 예쁘게 숨기지 말고, 경고와 차단을 명확히 보여줘야 한다.

필수 화면:
- Creative Dashboard
- Weekly Planner
- Creative Brief Builder
- Carousel Factory
- Feed Ad Generator
- AI Fitting Demo Card Builder
- Threads Generator
- Motion Reel Builder
- Approval Queue
- Publishing Calendar
- Asset Library
- Metrics Dashboard
- Rules Center
- Channel Accounts
- Settings

각 화면에 대해 다음을 작성해라:
1. 화면 목적
2. 사용자가 이 화면에서 하는 일
3. 주요 섹션
4. 필수 컴포넌트
5. 입력 필드
6. 출력 결과
7. 상태/배지/경고
8. 주요 버튼과 액션
9. 빈 상태 Empty State
10. 에러 상태
11. 접근성 고려
12. 모바일/반응형 고려
13. 개발자 구현 메모

디자인 톤:
- 따뜻한 펫 브랜드 느낌
- 운영툴답게 정보 밀도 높음
- Warm Ivory / Cream 계열 배경
- Soft Coral 또는 Mong Orange를 Primary로 사용
- Danger/Warning/Success 상태가 명확해야 함
- shadcn/ui + Tailwind 기준으로 구현 가능한 컴포넌트 설계
- 실제 SNS 모바일 미리보기를 중심에 둔다

핵심 UX 플로우도 반드시 설계해라:
1. 이번 주 콘텐츠 캘린더 생성 플로우
2. 인스타 캐러셀 생성 플로우
3. 광고용 피드 이미지 생성 플로우
4. AI 피팅 데모 카드 생성 플로우
5. QA 실패 후 수정/재생성 플로우
6. 승인 후 예약 발행 플로우
7. 성과 분석 후 다음 주 콘텐츠 추천 플로우

반드시 포함할 컴포넌트:
- CreativePreviewCard
- MobilePostPreview
- CarouselPreview
- ApprovalActionBar
- RiskBadge
- QACheckList
- ProductTruthPanel
- AIDisclosureBadge
- SKUEligibilityPanel
- MetricCard
- ContentCalendar
- PromptViewer
- VersionHistory
- UTMBox

출력 형식:
- Markdown으로 작성
- 정보구조 IA 먼저
- 화면별 상세 스펙
- 컴포넌트 명세
- 사용자 플로우
- 와이어프레임 설명
- 디자인 토큰
- 개발자 구현 체크리스트

주의:
- 구현 코드는 작성하지 마라.
- 피상적인 UI 설명만 하지 마라.
- 실제 개발자가 이 문서만 보고 화면을 만들 수 있을 정도로 구체적으로 작성해라.
- 누락된 위험 요소가 있으면 먼저 지적하고 설계에 반영해라.
```

---

## 15. Claude Code에 줄 전체 제품 설계 프롬프트

UI/UX 설계 이후, Claude Code에 전체 제품 설계를 정교화시키기 위한 프롬프트다.

```text
너는 MongPet Creative OS의 Principal Product Architect다.

첨부된 UI/UX 설계 문서와 현재 기획서를 기반으로, 코드 구현 전 최종 Product Requirements Document를 작성해라.

반드시 포함할 것:
1. 제품 목표
2. Non-goals
3. 사용자 페르소나
4. 핵심 유저 플로우
5. 기능 요구사항
6. 비기능 요구사항
7. 데이터 모델
8. API 설계
9. 상태 머신
10. QA/검수 로직
11. 보안/권한
12. 비용 관리
13. 외부 API 연동 조건
14. MVP 범위
15. 로드맵
16. 테스트 시나리오
17. 실패/예외 케이스
18. 런칭 체크리스트
19. 향후 SaaS화 시 고려사항

중요 원칙:
- 자동 게시보다 승인 큐가 우선이다.
- AI 이미지가 실제 상품과 충돌하면 안 된다.
- 실제 고객/반려견 사진은 동의 없이는 쓰면 안 된다.
- AI 생성물 표시는 자동화해야 한다.
- 구매 전환 광고는 SKU Ad Eligibility를 통과해야 한다.
- 초기에는 Instagram/Threads/Carousel/Image 중심이다.
- AI 영상은 후순위다.
- MongPet의 핵심 KPI는 AI 피팅 시작률이다.

출력은 Markdown으로 해라.
```

---

## 16. Prompt Library 초안

### 16.1 Weekly Planner Prompt

```text
너는 MongPet의 Growth Strategist다.
이번 주 목표, 지난주 성과, 상품 목록, 견종 우선순위, 브랜드 가이드를 바탕으로 1주일 콘텐츠 캘린더를 만들어라.

목표:
{objective}

우선 채널:
{channels}

우선 견종:
{breeds}

금지:
- 자동 좋아요/팔로우/DM 제안 금지
- 과장 문구 금지
- 상품 사실과 다른 주장 금지

출력:
- 요일별 콘텐츠 계획
- 각 콘텐츠의 pillar
- 채널
- 포맷
- 핵심 메시지
- CTA
- 필요한 이미지 유형
- 위험도
- AI 표시 필요 여부
```

---

### 16.2 Carousel Prompt

```text
너는 MongPet의 Instagram Carousel Copywriter다.
주제는 {topic}이다.
타깃은 {target_breed} 보호자다.
목표는 AI 피팅 체험 유도다.

5장 캐러셀을 작성해라.
1장은 강한 문제 제기.
2~4장은 소비자가 이해하기 쉬운 설명.
5장은 MongPet AI 피팅 CTA.

금지 표현:
100% 맞음, 무조건, 반품 없음, 완벽, 보장.

출력:
- 카드별 제목
- 카드별 본문
- 카드별 이미지 설명
- 캡션
- 해시태그
- CTA
- AI 표시 필요 여부
```

---

### 16.3 Feed Ad Prompt

```text
너는 MongPet의 인스타그램 광고 크리에이티브 디렉터다.

목표:
{objective}

타깃:
{target}

핵심 메시지:
{message}

시각 스타일:
따뜻한 펫 브랜드, 미니멀, 과장 없음, 카드뉴스형 광고, 실제 착용컷 오인 금지.

필수 문구:
{required_text}

금지:
실제 상품과 다른 이미지
AI 표시 누락
100% 정확 표현
가짜 리뷰처럼 보이는 표현

출력:
- 광고 이미지 프롬프트 3개
- 헤드라인 5개
- 본문 5개
- CTA 3개
- 캡션
- AI 표시 문구
```

---

### 16.4 QA Prompt

```text
다음 콘텐츠를 MongPet 광고/소셜 소재로 검수해라.

검수 항목:
1. 실제 상품 착용컷처럼 오인될 가능성
2. 상품 색상/패턴/소재 왜곡
3. 강아지 형태 왜곡
4. 사이즈 보장처럼 보이는 문구
5. AI 생성 표시 필요 여부
6. 금지 문구 사용 여부
7. 모바일 가독성
8. 브랜드 톤 적합성
9. UGC/고객 사진 동의 필요 여부
10. 발행 가능 여부

출력:
- PASS / WARNING / FAIL
- 문제 이유
- 수정 제안
- 재생성 지시문
```

---

## 17. 구현 전 반드시 결정해야 할 것

### 17.1 브랜드 톤

결정 필요:

```text
MongPet의 말투는 얼마나 귀엽게 갈 것인가?
전문적 톤과 친근한 톤의 비율은?
이모지 사용 여부는?
반말/존댓말 기준은?
```

권장:

```text
존댓말
따뜻하지만 과하지 않음
과한 이모지 제한
전문 용어는 쉬운 말로 번역
```

---

### 17.2 AI 표시 정책

결정 필요:

```text
모든 AI 이미지에 표시할 것인가?
실제 상품 사진을 약간 편집한 경우는?
AI 피팅 결과는 어떻게 표시할 것인가?
광고 이미지와 일반 게시물의 표시 기준은?
```

권장:

```text
AI가 만든 강아지/착용 예시/영상은 항상 표시
상품 상세와 혼동될 수 있으면 항상 표시
```

---

### 17.3 상품 이미지 사용권

결정 필요:

```text
도매 공급사 이미지를 SNS 광고 소재로 쓸 수 있는가?
AI 편집을 해도 되는가?
상품 사진을 배경 제거/합성해도 되는가?
```

권장:

```text
공급사 계약 또는 내부 정책에 imageUsageRights 필드 추가
불명확한 SKU는 광고 금지
```

---

### 17.4 고객/반려견 사진 사용 동의

결정 필요:

```text
리뷰 사진을 SNS에 써도 되는가?
AI 피팅 학습 동의와 마케팅 활용 동의를 분리할 것인가?
동의 철회 시 기존 콘텐츠는 어떻게 할 것인가?
```

권장:

```text
마케팅 활용 동의와 AI 학습 동의 분리
동의 철회 시 신규 사용 금지
이미 게시된 콘텐츠 처리 정책 명시
```

---

### 17.5 발행 자동화 수준

결정 필요:

```text
초기부터 API로 자동 게시할 것인가?
수동 승인 후 수동 게시할 것인가?
예약 게시만 자동화할 것인가?
```

권장:

```text
MVP 0~1: 수동 export
MVP 2: Instagram/Threads 승인 후 자동 예약
TikTok/YouTube는 후순위
```

---

### 17.6 AI 영상 사용 범위

결정 필요:

```text
AI 영상을 브랜드 영상으로 쓸 것인가?
상품 착용 영상처럼 쓸 것인가?
모션 릴스로 충분한가?
```

권장:

```text
초기에는 캐러셀 기반 모션 릴스
AI 영상은 교육/컨셉용만
실제 상품 착용처럼 보이는 영상은 제한
```

---

## 18. MVP 로드맵

### MVP 0 — 로컬 Creative OS

기간: 1~2주

목표:

```text
코드 없는/최소 코드 로컬 운영 체계 구축
```

범위:

```text
brand 폴더
prompts 폴더
outputs 폴더
/plan-week
/generate-carousel
/generate-feed-ad
/generate-threads
/qa-creative
수동 발행 체크리스트
```

성공 기준:

```text
주간 콘텐츠 초안 20개 생성
인스타 캐러셀 3개 생성
Threads 글 10개 생성
광고용 피드 이미지 3개 생성
QA 체크 적용
```

---

### MVP 1 — 내부 웹 관리자

기간: 3~5주

범위:

```text
Creative Dashboard
Weekly Planner
Brief Builder
Carousel Factory
Feed Ad Generator
Approval Queue
Rules Center
Manual Export
```

성공 기준:

```text
운영자가 웹에서 콘텐츠 생성/검수/승인 가능
AI 표시 누락 0건
QA 실패 콘텐츠 게시 0건
```

---

### MVP 2 — Instagram/Threads 연동

기간: 4~8주

범위:

```text
ChannelAccount
Instagram API
Threads API
예약 발행
발행 실패 로그
기본 인사이트 수집
```

성공 기준:

```text
승인된 콘텐츠만 발행
발행 실패 시 재시도/로그
성과 수집 가능
```

---

### MVP 3 — 성과 루프

기간: 6~10주

범위:

```text
콘텐츠별 성과 수집
UTM 추적
AI 피팅 시작률 연결
광고 후보 자동 추천
주간 리포트
```

성공 기준:

```text
콘텐츠별 AI 피팅 시작률 확인 가능
광고 후보 자동 추천 가능
```

---

### MVP 4 — Motion Reel Builder

기간: 8~12주

범위:

```text
캐러셀 → 9:16 모션 영상
자막 자동 삽입
CTA 엔딩 카드
썸네일 생성
```

성공 기준:

```text
촬영 없이 릴스/쇼츠용 영상 export 가능
```

---

### MVP 5 — AI Video Provider

기간: 12주 이후

범위:

```text
VideoProvider abstraction
교육형 AI 영상
브랜드 마스코트 영상
영상 QA
AI 표시 자동 삽입
```

성공 기준:

```text
상품 오인 리스크 없는 AI 영상 생성 가능
```

---

## 19. 테스트 계획

### 19.1 콘텐츠 생성 테스트

```text
주제만 입력해도 브리프가 생성되는가?
브리프 기반으로 캐러셀이 생성되는가?
상품 콘텐츠에서 상품 정보가 반영되는가?
AI 피팅 콘텐츠에서 AI 표시가 자동 삽입되는가?
```

---

### 19.2 QA 테스트

```text
금지 문구를 탐지하는가?
AI 표시 누락을 탐지하는가?
상품 왜곡 가능성을 경고하는가?
SKU 광고 불가 상태에서 생성/게시를 막는가?
UGC 동의 없을 때 export를 막는가?
```

---

### 19.3 UI 테스트

```text
운영자가 10분 안에 캐러셀 하나를 만들 수 있는가?
QA 실패 이유를 이해할 수 있는가?
승인/반려/수정 요청이 명확한가?
모바일 미리보기가 실제 SNS와 유사한가?
```

---

### 19.4 발행 테스트

```text
예약 시간이 정확한가?
토큰 만료 시 실패 로그가 남는가?
API 실패 시 재시도 정책이 작동하는가?
중복 게시를 막는가?
```

---

### 19.5 성과 테스트

```text
UTM이 정확히 붙는가?
게시물별 클릭이 수집되는가?
AI 피팅 시작 이벤트와 연결되는가?
성과 리포트가 생성되는가?
```

---

## 20. 보안/권한/개인정보

### 20.1 권한

역할:

```text
Owner
Admin
Marketer
Designer
Viewer
```

권한 예시:

```text
Owner: 모든 설정/토큰/발행 가능
Admin: 콘텐츠 생성/승인/발행 가능
Marketer: 콘텐츠 생성/수정/승인 요청 가능
Designer: 이미지/영상 수정 가능
Viewer: 조회만 가능
```

---

### 20.2 API 토큰

```text
Instagram/Threads/TikTok/YouTube 토큰은 암호화 저장
토큰 만료 알림
토큰 접근 로그
토큰 재발급 플로우
```

---

### 20.3 고객/펫 사진

```text
마케팅 활용 동의 확인
AI 학습 동의와 분리
민감정보 제거
동의 철회 처리
S3 접근 권한 제한
```

---

### 20.4 로그

```text
프롬프트 로그
생성 결과 로그
QA 결과 로그
승인자 로그
발행 로그
성과 로그
```

중요:

```text
개인정보 포함 프롬프트는 별도 마스킹
고객 사진 URL 노출 제한
```

---

## 21. 비용 관리

### 21.1 비용 발생 지점

```text
이미지 생성
이미지 편집
AI 카피 생성
AI QA
AI 영상 생성
API 호출
스토리지
```

---

### 21.2 비용 통제 정책

```text
하루 생성 한도
캠페인별 생성 한도
이미지 재생성 횟수 제한
영상 생성은 승인 후 실행
고성과 콘텐츠만 영상화
생성 결과 캐시
프롬프트 템플릿 재사용
```

---

### 21.3 비용 로그

```text
CreativeCostLog
- jobId
- provider
- model
- inputTokens
- outputTokens
- imageCount
- videoSeconds
- estimatedCost
- createdAt
```

---

## 22. 실패/예외 케이스

### 22.1 이미지 생성 실패

대응:

```text
재시도
프롬프트 단순화
대체 템플릿 사용
수동 이미지 업로드 유도
```

---

### 22.2 QA 실패

대응:

```text
실패 사유 표시
수정 제안 표시
재생성 프롬프트 제공
승인 버튼 비활성화
```

---

### 22.3 API 발행 실패

대응:

```text
실패 원인 로그
토큰 만료 여부 확인
미디어 사양 확인
재시도 큐
수동 발행 export 제공
```

---

### 22.4 상품 정보 변경

대응:

```text
기존 콘텐츠 QA stale 표시
예약 콘텐츠 재검수
광고 후보 재검수
```

---

### 22.5 동의 철회

대응:

```text
신규 사용 차단
사용 중인 에셋 표시
운영자 알림
삭제/비공개 정책 확인
```

---

## 23. 런칭 체크리스트

### 23.1 MVP 0 체크리스트

```text
brand-guide.md 작성
banned-claims.md 작성
allowed-claims.md 작성
ai-disclosure-rules.md 작성
상품/견종/피팅 CSV 준비
기본 프롬프트 6개 작성
QA 프롬프트 작성
outputs 폴더 구조 생성
수동 발행 체크리스트 작성
```

---

### 23.2 MVP 1 체크리스트

```text
Creative Dashboard 구현
Weekly Planner 구현
Brief Builder 구현
Carousel Factory 구현
Feed Ad Generator 구현
Approval Queue 구현
Rules Center 구현
Manual Export 구현
QA Guard 구현
```

---

### 23.3 MVP 2 체크리스트

```text
Instagram Professional 계정 확인
Meta 앱 생성
필요 권한 확인
테스트 게시
Threads API 테스트
토큰 암호화 저장
발행 실패 로그 구현
```

---

## 24. 최종 개발 우선순위

### 가장 먼저

```text
1. Brand Guide / Claim Rules
2. Creative Brief
3. Carousel Factory
4. Feed Ad Generator
5. Product Truth Guard
6. AI Disclosure Guard
7. Approval Queue
8. Manual Export
9. Weekly Planner
10. Metrics Import
```

### 그 다음

```text
11. Threads Generator
12. AI Fitting Demo Card
13. Content Calendar
14. Channel Accounts
15. Instagram API
16. Threads API
17. Performance Analyst
```

### 나중

```text
18. Motion Reel Builder
19. YouTube Shorts Export/API
20. TikTok API
21. Meta Ads Draft
22. AI Video Provider
23. Auto Budget Recommendation
```

### 하지 말 것

```text
자동 좋아요
자동 팔로우
자동 댓글 대량 작성
자동 DM 대량 발송
무검수 자동 게시
가짜 리뷰/가짜 UGC
실제 상품처럼 보이는 AI 착용 영상
운영 안정화 전 대량 구매전환 광고
```

---

## 25. 성공 기준

### 25.1 운영 효율 기준

```text
매주 콘텐츠 초안 20개 이상 생성
운영자가 5~10개 승인/발행
인스타 캐러셀 3개 이상 생성
Threads 글 10개 이상 생성
광고용 피드 이미지 3개 이상 생성
```

---

### 25.2 품질 기준

```text
AI 표시 누락 0건
상품 왜곡 FAIL 게시 0건
금지 문구 게시 0건
UGC 동의 없는 사진 사용 0건
SKU 광고 불가 상품 광고 0건
```

---

### 25.3 성과 기준

```text
콘텐츠별 UTM 추적 가능
콘텐츠 → AI 피팅 시작률 측정 가능
AI 피팅 시작률 상위 콘텐츠 자동 식별
저장률 높은 캐러셀 광고 후보 추천
```

---

### 25.4 비즈니스 기준

```text
AI 피팅 시작률 증가
펫 등록률 증가
피팅 완료 후 장바구니율 증가
광고 소재 제작 시간 70% 이상 절감
촬영 없이도 주간 콘텐츠 운영 가능
```

---

## 26. 최종 요약

MongPet Creative OS는 단순 콘텐츠 생성기가 아니다.

핵심은 다음이다.

```text
AI 피팅과 사이즈 IP를 소비자에게 이해시키고,
촬영 없이도 인스타 피드/캐러셀/Threads/광고 소재를 만들며,
상품 사실성·AI 표시·과장 문구를 자동 검수하고,
사람이 승인한 콘텐츠만 발행하고,
성과를 AI 피팅 시작률까지 연결하는 시스템.
```

초기에는 영상보다 이미지와 캐러셀이 중요하다.

```text
초기 핵심:
Instagram Carousel
Feed Ad Image
AI Fitting Demo Card
Threads Post
Blog Draft
Manual Export
Approval Queue
QA Guard
```

중기에는 공식 API와 성과 루프를 붙인다.

```text
Instagram API
Threads API
Metrics Sync
Ad Candidate Recommendation
```

후기에는 모션 릴스와 AI 영상으로 확장한다.

```text
Motion Reel Builder
YouTube Shorts
TikTok
AI Video Provider
```

이 순서가 가장 현실적이고, MongPet의 현재 운영 리스크와 B2C 인지도 목표에 가장 잘 맞는다.

---

## 27. 부록 — 구현 전 최종 질문 리스트

아래 질문은 구현 전에 결정해야 한다.

```text
1. MongPet 브랜드 톤은 정확히 어떤 문장 샘플을 기준으로 삼을 것인가?
2. AI 생성 이미지는 모든 게시물에 표시할 것인가, 조건부로 표시할 것인가?
3. 도매 공급사 상품 이미지를 AI 편집해 광고에 쓸 권리가 있는가?
4. 고객 반려견 사진의 마케팅 활용 동의 플로우는 준비되어 있는가?
5. 초기에는 수동 발행인가, Instagram/Threads API 발행인가?
6. AI 영상은 언제부터 쓸 것인가?
7. 첫 랜딩페이지는 상품 상세인가, AI 피팅 체험 랜딩인가?
8. 콘텐츠 KPI 1순위는 AI 피팅 시작률로 확정할 것인가?
9. 광고 가능 SKU 기준은 운영팀과 합의되었는가?
10. QA FAIL 콘텐츠를 누가 최종 override할 수 있는가?
```

권장 답변:

```text
1. 차분하고 따뜻한 존댓말.
2. AI 착용/생성 이미지는 표시.
3. 권리 불명확 SKU는 광고 금지.
4. 마케팅 동의와 AI 학습 동의 분리.
5. MVP는 수동 발행, 이후 공식 API.
6. 이미지/캐러셀 검증 후 후순위.
7. AI 피팅 체험 랜딩.
8. AI 피팅 시작률 1순위.
9. Product/Supplier/Inventory 상태 기반 gate.
10. Owner/Admin만 override 가능, 로그 필수.
```


---

# 28. 화면별 와이어프레임 수준 상세 설계

> 이 섹션은 Claude Code가 UI/UX를 산출하거나, 프론트엔드 개발자가 바로 화면을 나누기 위한 상세 설계다. 실제 픽셀 구현은 Claude Code의 UI/UX 산출물을 따른다. 단, 기능적 구조와 정보 배치는 아래를 기본값으로 한다.

---

## 28.1 Creative Dashboard Wireframe

### 화면 목표

운영자가 접속하자마자 오늘 해야 할 콘텐츠 업무, 위험 콘텐츠, 이번 주 성과, 다음 액션을 볼 수 있어야 한다.

### 레이아웃

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Header: MongPet Creative OS | Campaign: 2026 Launch | Generate +    │
├───────────────┬───────────────────────────────────────┬─────────────┤
│ Sidebar       │ Main                                  │ Right Panel │
│               │                                       │             │
│ Creative Home │ [Today Queue]                         │ [Alerts]    │
│ Plan Week     │ - Approval pending 7                  │ AI 표시 2건 │
│ Generate      │ - QA failed 3                         │ SKU 위험 1건│
│ Approval      │ - Scheduled today 2                   │             │
│ Calendar      │                                       │ [Next Best] │
│ Assets        │ [Weekly Status]                       │ 이번 주 추천│
│ Metrics       │ Calendar progress                     │             │
│ Rules         │                                       │             │
│ Channels      │ [Top Performing Creatives]            │             │
│ Settings      │                                       │             │
└───────────────┴───────────────────────────────────────┴─────────────┘
```

### 섹션 상세

#### Today Queue

표시 항목:

```text
- 승인 대기 콘텐츠 수
- QA 실패 콘텐츠 수
- 오늘 예약된 콘텐츠 수
- 발행 실패 콘텐츠 수
- 광고 후보 콘텐츠 수
```

각 항목은 클릭 시 해당 필터가 적용된 Approval Queue 또는 Calendar로 이동한다.

#### Weekly Status

```text
이번 주 계획: 20개
생성 완료: 14개
승인 완료: 8개
발행 완료: 5개
QA 실패: 3개
```

진행률 바는 콘텐츠 상태별로 표시한다.

#### Top Performing Creatives

최근 7일 기준:

```text
저장률 상위
공유율 상위
링크 클릭률 상위
AI 피팅 시작률 상위
```

중요: “좋아요 상위”는 기본 정렬이 아니다. MongPet에서는 저장/공유/피팅 시작이 더 중요하다.

#### Alerts

우측 경고:

```text
AI 표시 누락
상품 왜곡 위험
SKU 광고 불가
토큰 만료 예정
콘텐츠 피로도
발행 실패
```

경고는 색상만으로 구분하지 않고 텍스트와 아이콘을 함께 사용한다.

### Empty State

아직 콘텐츠가 없을 때:

```text
이번 주 콘텐츠 계획이 없습니다.
먼저 “Plan Week”에서 콘텐츠 캘린더를 생성하세요.
[이번 주 계획 만들기]
```

### Error State

데이터 동기화 실패:

```text
성과 데이터를 불러오지 못했습니다.
마지막 동기화: 2026-05-22 10:12
[다시 시도] [수동 CSV 업로드]
```

---

## 28.2 Weekly Planner Wireframe

### 화면 목표

주간 콘텐츠 전략을 자동 생성하고, 운영자가 수정·승인할 수 있어야 한다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Weekly Planner                                                     │
├──────────────────────┬─────────────────────────────┬───────────────┤
│ Input Panel          │ Calendar Preview            │ Strategy Note │
│                      │                             │               │
│ Objective            │ Mon Tue Wed Thu Fri Sat Sun │ Risk Summary  │
│ Channels             │ [cards by channel]          │ Pillar Mix    │
│ Breeds               │                             │ CTA Mix       │
│ Pillars              │                             │ Workload      │
│ Products             │                             │               │
│ Season Keywords      │                             │               │
│ Generate Plan        │                             │ Approve Plan  │
└──────────────────────┴─────────────────────────────┴───────────────┘
```

### 입력 필드

```text
Objective:
- Awareness
- AI Fitting Start
- Pet Registration
- Add to Cart
- Purchase

Channels:
- Instagram Feed
- Instagram Carousel
- Threads
- Reels Script
- Blog
- Story

Priority Breeds:
- 말티즈
- 푸들
- 포메라니안
- 비숑
- 시츄
- 진돗개
- 직접 입력

Content Pillars:
- 사이즈 실패 교육
- 견종별 사이즈 팁
- AI 피팅 데모
- 상품 큐레이션
- 창업자 노트
- 리뷰/핏 피드백

Risk Mode:
- Conservative
- Balanced
- Aggressive
```

Risk Mode 의미:

```text
Conservative:
상품 광고 최소화, 교육/AI 피팅 체험 중심.
운영 안정화 전 기본값.

Balanced:
교육형 콘텐츠와 상품 큐레이션 혼합.

Aggressive:
구매 전환형 광고 포함.
단, SKU Ad Eligibility Gate 통과 필요.
```

### Calendar Card 표시

각 콘텐츠 카드에는 다음을 표시한다.

```text
채널 아이콘
콘텐츠 축
제목
목표 KPI
AI 표시 필요 여부
위험도
생성 상태
```

### 승인 전 체크

계획 승인 버튼을 누르기 전 시스템이 확인한다.

```text
- AI 피팅 CTA가 주간 콘텐츠 중 최소 60% 이상인가?
- 같은 견종이 과도하게 반복되지 않는가?
- 상품 광고 비율이 너무 높지 않은가?
- 운영 위험 SKU가 포함되지 않았는가?
- 영상 콘텐츠 비율이 초기 전략보다 과하지 않은가?
```

---

## 28.3 Creative Brief Builder Wireframe

### 화면 목표

생성 전에 AI가 무엇을 만들지 정확히 정의한다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Creative Brief Builder                                             │
├─────────────────────────┬─────────────────────────┬────────────────┤
│ Brief Form              │ Live Brief Summary      │ Guard Preview  │
│                         │                         │                │
│ Objective               │ Key Message             │ Claim Risk     │
│ Channel                 │ Hook                    │ AI Disclosure  │
│ Format                  │ CTA                     │ SKU Eligibility│
│ Pillar                  │ Landing URL             │ UGC Consent    │
│ Breed                   │ UTM                     │                │
│ Problem                 │                         │                │
│ Product                 │                         │                │
│ Fitting Result          │                         │                │
└─────────────────────────┴─────────────────────────┴────────────────┘
```

### 필수 Validation

```text
channel=instagram_carousel이면 cardCount 필요.
contentPillar=product_curation이면 productId 필요.
contentPillar=ai_fitting_demo이면 fittingResultId 또는 demoMode 필요.
format=ad이면 landingUrl과 UTM 필요.
aiGenerated=true이면 aiDisclosureRule 필요.
productId가 있으면 SKU eligibility 검사 필요.
```

---

## 28.4 Carousel Factory Wireframe

### 화면 목표

인스타 캐러셀을 생성, 편집, QA, 승인 큐 이동까지 한 화면에서 처리한다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Carousel Factory                                                   │
├───────────────┬────────────────────────────────────┬───────────────┤
│ Brief         │ Carousel Preview                   │ Edit / QA     │
│               │ ┌────┐ ┌────┐ ┌────┐ ┌────┐       │ Card 1 Text   │
│ Topic         │ │ 1  │ │ 2  │ │ 3  │ │ 4  │ ...   │ Image Prompt  │
│ Breed         │ └────┘ └────┘ └────┘ └────┘       │ QA Result     │
│ Problem       │                                    │ Regenerate    │
│ Card Count    │ Mobile Preview                     │ Approve       │
│ CTA           │                                    │               │
└───────────────┴────────────────────────────────────┴───────────────┘
```

### 기능

```text
- 카드별 카피 편집
- 카드별 이미지 재생성
- 전체 톤 재생성
- CTA만 재생성
- 해시태그 생성
- 캡션 생성
- QA 실행
- 승인 큐로 보내기
```

### QA 표시

각 카드 위에 작은 상태 배지를 표시한다.

```text
PASS
WARNING
FAIL
AI LABEL REQUIRED
TEXT TOO SMALL
CLAIM RISK
```

---

## 28.5 Feed Ad Generator Wireframe

### 화면 목표

광고용 피드 이미지와 카피 조합을 여러 개 만들고, 광고 후보로 저장한다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Feed Ad Generator                                                  │
├──────────────────────┬─────────────────────────────┬───────────────┤
│ Campaign Setup       │ Creative Variants           │ Risk / Metrics│
│                      │ Variant A                   │ SKU Gate      │
│ Objective            │ Variant B                   │ Claim Guard   │
│ Target Breed         │ Variant C                   │ AI Disclosure │
│ Problem              │                             │ UTM           │
│ Product Optional     │                             │               │
│ Landing URL          │                             │               │
└──────────────────────┴─────────────────────────────┴───────────────┘
```

### Variant 구성

각 variant는 다음을 갖는다.

```text
이미지
헤드라인
본문
CTA
AI 표시
랜딩 URL
QA 결과
예상 목적
```

### 생성 전략

Variant는 단순히 다른 이미지가 아니라 서로 다른 가설이어야 한다.

```text
Variant A: 문제 제기형
Variant B: AI 피팅 체험형
Variant C: 견종별 팁형
Variant D: 상품 큐레이션형
```

---

## 28.6 Approval Queue Wireframe

### 화면 목표

운영자가 위험을 빠르게 파악하고, 승인/반려/수정 요청을 할 수 있어야 한다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Approval Queue                                                     │
├───────────────┬────────────────────────────────────┬───────────────┤
│ Filters       │ Content List                       │ Detail Preview│
│               │                                    │               │
│ Status        │ [Thumbnail] Title                  │ Mobile Preview│
│ Channel       │ Channel / Pillar / Risk            │ QA Checklist  │
│ Risk          │ QA Status / AI Label / SKU         │ Copy          │
│ Pillar        │                                    │ UTM           │
│ Date          │                                    │ Actions       │
└───────────────┴────────────────────────────────────┴───────────────┘
```

### 필터

```text
All
QA Passed
QA Failed
AI Disclosure Required
Product Truth Warning
SKU Ineligible
Ready to Schedule
Ad Candidate
```

### 상세 액션

```text
Approve
Reject
Request Revision
Regenerate Copy
Regenerate Image
Run QA Again
Schedule
Export
```

### Override 정책

QA FAIL 상태에서는 기본적으로 승인 불가. Owner/Admin만 override 가능하며, override reason 필수.

---

## 28.7 Metrics Dashboard Wireframe

### 화면 목표

어떤 콘텐츠가 MongPet의 핵심 행동인 AI 피팅 시작으로 이어지는지 보여준다.

### 레이아웃

```text
┌────────────────────────────────────────────────────────────────────┐
│ Metrics Dashboard                                                  │
├────────────────────────────────────────────────────────────────────┤
│ KPI Cards: Reach | Saves | Clicks | Fitting Starts | Purchases     │
├───────────────────────────────┬────────────────────────────────────┤
│ Top Creatives                 │ Funnel                             │
│ - by Save Rate                │ Content → Click → Fitting → Cart   │
│ - by Fitting Start Rate       │                                    │
│ - by Purchase                 │                                    │
├───────────────────────────────┴────────────────────────────────────┤
│ Recommendations                                                     │
└────────────────────────────────────────────────────────────────────┘
```

### 핵심 차트

```text
콘텐츠 축별 AI 피팅 시작률
채널별 저장률
견종별 반응
후킹 문장별 클릭률
CTA별 전환율
광고 후보 콘텐츠 리스트
```

---

# 29. 컴포넌트 명세

## 29.1 CreativePreviewCard

용도:

```text
생성된 콘텐츠를 리스트에서 보여주는 카드.
```

표시:

```text
thumbnail
channel
format
title
pillar
riskLevel
qaStatus
approvalStatus
scheduledAt
```

액션:

```text
Open
Approve
Request Revision
Archive
```

---

## 29.2 MobilePostPreview

용도:

```text
Instagram/Threads/Story/Reels 화면처럼 콘텐츠를 미리보기.
```

지원 타입:

```text
Instagram Feed
Instagram Carousel
Instagram Story
Threads Post
Ad Preview
```

---

## 29.3 QACheckList

표시 항목:

```text
AI Disclosure
Product Truth
Banned Claims
Size Claims
UGC Consent
SKU Eligibility
Mobile Readability
Brand Tone
```

각 항목 상태:

```text
PASS
WARNING
FAIL
NOT_RUN
STALE
```

---

## 29.4 RiskBadge

레벨:

```text
LOW
MEDIUM
HIGH
BLOCKED
```

의미:

```text
LOW: 바로 승인 가능
MEDIUM: 운영자 검토 필요
HIGH: 수정 권장
BLOCKED: 승인 불가
```

---

## 29.5 ProductTruthPanel

표시:

```text
연결 상품
실제 상품 이미지
생성 이미지
색상 일치
패턴 일치
형태 일치
추가/누락 디테일
오인 가능성
수정 제안
```

---

## 29.6 SKUEligibilityPanel

표시:

```text
Product Approval
Supplier SKU Mapping
Inventory Status
Circuit Status
KC Status
Image Rights
Return Rate
Shipping SLA
```

결과:

```text
Eligible
Warning
Ineligible
Unknown
```

Unknown이면 구매 전환 광고에는 사용 금지.

---

## 29.7 PromptViewer

용도:

```text
어떤 프롬프트로 생성됐는지 추적.
```

표시:

```text
system prompt
user prompt
brand context
model
createdAt
version
```

민감정보는 마스킹한다.

---

## 29.8 VersionHistory

용도:

```text
카피/이미지/QA/승인 변경 이력을 추적.
```

표시:

```text
변경자
변경 시간
변경 유형
변경 전/후
사유
```

---

# 30. 에픽/스토리/수용 기준

## Epic 1 — Brand Rules Foundation

### User Story

운영자로서 나는 브랜드 가이드와 금지 문구를 등록해서 AI가 일관된 톤과 안전한 표현으로 콘텐츠를 만들게 하고 싶다.

### Acceptance Criteria

```text
브랜드 가이드를 등록/수정할 수 있다.
금지 문구를 등록할 수 있다.
허용 문구를 등록할 수 있다.
AI 표시 규칙을 등록할 수 있다.
규칙 변경 시 기존 QA 결과가 stale 처리된다.
```

---

## Epic 2 — Carousel Factory

### User Story

운영자로서 나는 주제 하나를 입력해 인스타 캐러셀 5장을 만들고 싶다.

### Acceptance Criteria

```text
주제/견종/문제/CTA를 입력할 수 있다.
카드별 문구가 생성된다.
카드별 이미지 프롬프트가 생성된다.
이미지를 생성하거나 수동 업로드할 수 있다.
QA를 실행할 수 있다.
QA 통과 콘텐츠를 승인 큐로 보낼 수 있다.
```

---

## Epic 3 — Feed Ad Generator

### User Story

운영자로서 나는 광고용 피드 이미지와 카피 변형을 만들고, 광고 후보로 저장하고 싶다.

### Acceptance Criteria

```text
광고 목표를 선택할 수 있다.
랜딩 URL과 UTM을 생성할 수 있다.
상품 포함 광고는 SKU eligibility를 검사한다.
부적합 SKU는 구매 전환 광고 생성이 차단된다.
이미지/카피 variant가 최소 3개 생성된다.
QA 결과가 표시된다.
```

---

## Epic 4 — Approval Queue

### User Story

운영자로서 나는 AI가 만든 콘텐츠를 한곳에서 검수하고 승인/반려하고 싶다.

### Acceptance Criteria

```text
상태별 필터가 있다.
QA 결과가 요약 표시된다.
모바일 미리보기가 있다.
승인/반려/수정 요청이 가능하다.
QA FAIL 콘텐츠는 기본 승인 불가다.
Owner/Admin override는 사유 입력이 필요하다.
```

---

## Epic 5 — Metrics and Learning Loop

### User Story

운영자로서 나는 어떤 콘텐츠가 AI 피팅 시작으로 이어졌는지 알고 싶다.

### Acceptance Criteria

```text
콘텐츠별 UTM을 생성한다.
콘텐츠별 클릭을 수집한다.
AI 피팅 시작 이벤트와 연결한다.
Top performing content를 보여준다.
다음 주 추천 콘텐츠를 생성한다.
```

---

# 31. 운영 SOP

## 31.1 주간 운영 SOP

```text
월요일 오전:
- Weekly Planner 실행
- 콘텐츠 캘린더 검수
- 브리프 생성

화요일:
- Carousel/Feed/Threads 생성
- QA 실행

수요일:
- 승인 큐 검수
- 일부 수정/재생성

목요일:
- 발행/예약
- 반응 모니터링

금요일:
- 주간 성과 리포트 생성
- 광고 후보 선정
- 다음 주 개선 메모 작성
```

---

## 31.2 콘텐츠 승인 SOP

```text
1. 모바일 미리보기 확인
2. 금지 문구 확인
3. AI 표시 확인
4. 상품 사실성 확인
5. UGC 동의 확인
6. SKU 광고 가능성 확인
7. CTA/랜딩 URL 확인
8. UTM 확인
9. 승인 또는 수정 요청
```

---

## 31.3 광고 후보 SOP

```text
1. 최근 7일 콘텐츠 성과 확인
2. 저장률/공유율/AI 피팅 시작률 상위 추출
3. SKU 광고 가능성 확인
4. 광고용 이미지/카피 variant 생성
5. QA 실행
6. 운영자 승인
7. Meta Ads 초안 생성 또는 수동 등록
```

---

# 32. 가장 중요한 구현 판단

## 32.1 MVP에서 API 게시를 넣을 것인가?

객관적 판단:

```text
처음부터 API 게시를 넣지 않는 것이 좋다.
```

이유:

```text
1. 콘텐츠 품질과 QA 체계가 먼저다.
2. API 권한 승인과 토큰 관리가 초기 범위를 늘린다.
3. 수동 발행만으로도 콘텐츠 전략 검증이 가능하다.
4. 잘못된 콘텐츠 자동 게시 리스크가 크다.
```

권장:

```text
MVP 0~1: 수동 export
MVP 2: Instagram/Threads API
```

---

## 32.2 AI 영상은 MVP에 넣을 것인가?

객관적 판단:

```text
MVP에는 넣지 않는다.
```

대신:

```text
Motion Reel Builder를 먼저 만든다.
```

이유:

```text
이미지/캐러셀 기반 모션이 더 안정적이고, 상품 왜곡 리스크가 낮으며, 비용이 낮다.
```

---

## 32.3 상품 광고를 자동으로 만들 것인가?

조건부로 가능하다.

```text
상품이 없는 교육형 광고: 가능
상품 포함 광고: SKU Ad Eligibility Gate 통과 필요
```

초기 권장 광고:

```text
AI 피팅 체험 광고
사이즈 실패 교육 광고
견종별 사이즈 팁 광고
```

초기 비추천 광고:

```text
특정 SKU 구매 전환 광고
당일배송/재고보장 광고
대량 할인 광고
```

---

## 32.4 Claude Code UI/UX 산출물을 그대로 따를 것인가?

사용자의 의도대로 Claude Code에서 나온 UI/UX 산출물을 기준으로 구현해도 된다. 다만 아래 조건이 필요하다.

```text
1. Claude Code 산출물이 이 기획서의 Guard 원칙을 위반하지 않아야 한다.
2. 자동 좋아요/팔로우/DM 기능이 포함되면 제거한다.
3. 승인 큐가 빠지면 안 된다.
4. Product Truth Guard가 빠지면 안 된다.
5. AI Disclosure Guard가 빠지면 안 된다.
6. KPI가 좋아요 중심이면 AI 피팅 시작률 중심으로 수정한다.
```

즉, Claude Code UI/UX는 “시각적/화면 설계”에는 따르되, **제품 원칙과 리스크 게이트는 이 문서를 상위 규칙으로 둔다.**

---

# 33. 최종 우선순위 한 장 요약

```text
P0 — 반드시 필요
- Brand Guide
- Claim Rules
- Creative Brief
- Carousel Factory
- Feed Ad Generator
- Product Truth Guard
- AI Disclosure Guard
- Approval Queue
- Manual Export

P1 — 바로 다음
- Weekly Planner
- Threads Generator
- AI Fitting Demo Card
- Content Calendar
- Metrics Import

P2 — 성장 루프
- Instagram API
- Threads API
- Performance Analyst
- Ad Candidate Recommendation

P3 — 영상 확장
- Motion Reel Builder
- YouTube Shorts Export
- TikTok Export/API

P4 — 고급
- AI Video Provider
- Meta Ads Draft
- Auto Budget Recommendation
```

---

# 34. 최종 판단

MongPet Creative OS는 구현 가치가 있다. 하지만 방향은 정확해야 한다.

정확한 방향:

```text
AI 피팅과 사이즈 IP를 B2C 소비자 콘텐츠로 변환하는 시스템.
```

잘못된 방향:

```text
SNS 봇, 무검수 자동 게시, AI 영상 중심, 가짜 착용컷, 대량 구매 광고.
```

초기 구현의 정답은 다음이다.

```text
1. 로컬/내부용 Creative OS를 만든다.
2. 인스타 캐러셀과 피드 광고 이미지를 자동 생성한다.
3. AI 피팅 데모 카드를 만든다.
4. Product Truth Guard와 AI Disclosure Guard를 붙인다.
5. Approval Queue를 만든다.
6. 수동 발행으로 먼저 검증한다.
7. 성과가 검증되면 Instagram/Threads API를 붙인다.
8. 고성과 콘텐츠만 광고와 모션 릴스로 확장한다.
```

이 순서가 MongPet의 현재 구조, 운영 리스크, B2C 인지도 목표, AI 피팅 차별화에 가장 잘 맞는다.



<!-- SOURCE_ORIGINAL_END: mongpet_creative_os_full_plan.md -->


---

# 원문 부록 — claude_design_prompt_mongpet_creative_os.md

<!-- SOURCE_ORIGINAL_START: claude_design_prompt_mongpet_creative_os.md -->

# Claude Design용 프롬프트 — MongPet Creative OS UI/UX 설계

아래 프롬프트는 **Claude Code가 아니라 Claude Design 또는 UI/UX 설계 전용 Claude**에게 주기 위한 프롬프트다.  
목적은 코드 구현이 아니라, **실제 개발자가 그대로 구현할 수 있을 정도의 완성도 높은 UI/UX 설계 산출물**을 받는 것이다.

---

## 복사용 프롬프트

```text
너는 시니어 Product Designer, UX Architect, SaaS Dashboard Designer, AI Workflow UX Specialist다.

너의 임무는 코드를 작성하는 것이 아니라, “MongPet Creative OS”라는 내부 마케팅 자동화 시스템의 UI/UX를 실제 구현 직전 수준으로 설계하는 것이다.

이 결과물은 이후 Claude Code 또는 개발자가 프론트엔드 구현에 사용할 것이다. 따라서 단순한 디자인 아이디어가 아니라, 화면 구조, 사용자 흐름, 컴포넌트, 상태, 예외 상황, 검수 UX, 승인 UX, 데이터 표시 방식까지 구체적으로 작성해야 한다.

중요: 코드 구현은 하지 마라. UI/UX 설계 문서만 작성해라.

---

# 1. 프로젝트 배경

MongPet Select는 B2C/V2C 펫 셀렉트 커머스다.

핵심 차별점은 다음이다.

- AI 피팅 엔진
- 강아지 옷 구매 전 핏 확인
- 4축 사이즈 매칭: 목둘레, 가슴둘레, 등길이, 체중
- 견종 50종 체형 데이터
- MongPet 고유 Mong 사이즈 체계
- 자사몰 기반 위탁배송형 B2C 셀렉트 커머스

MongPet은 단순히 귀여운 강아지 옷을 파는 쇼핑몰로 보이면 안 된다.
브랜드 메시지는 다음에 가까워야 한다.

“강아지 옷 사이즈 실패를 줄이기 위해, 구매 전 AI 피팅으로 먼저 확인하는 셀렉트 커머스.”

---

# 2. 만들 제품

제품명:
MongPet Creative OS

또는 제품형 이름:
MongPet Growth Studio

한 줄 정의:
MongPet Creative OS는 MongPet의 상품 데이터, AI 피팅 결과, 견종/사이즈 데이터, 브랜드 가이드, SNS 성과 데이터를 기반으로 Instagram 피드, 캐러셀, Threads 글, 릴스/쇼츠 대본, 광고 이미지, AI 피팅 데모 카드, 블로그 초안, 성과 리포트를 자동 생성하고, 사람이 검수·승인한 뒤 발행·측정·개선하는 내부 B2C 마케팅 자동화 시스템이다.

이 제품은 SNS 봇이 아니다.

하지 말아야 할 기능:
- 자동 좋아요
- 자동 팔로우/언팔로우
- 자동 댓글 대량 작성
- 자동 DM 대량 발송
- 무단 스크래핑
- 가짜 리뷰 생성
- 가짜 UGC 생성
- 무검수 자동 게시
- 실제 상품과 다른 AI 착용 이미지 게시
- AI 생성 표시 없는 광고 이미지 게시

반드시 들어가야 할 핵심:
- 콘텐츠 브리프 생성
- 인스타그램 피드/캐러셀 생성
- Threads 글 생성
- 광고용 이미지/카피 생성
- AI 피팅 데모 카드 생성
- 릴스/쇼츠 대본 생성
- 캐러셀 기반 모션 릴스 설계
- Product Truth Guard
- AI Disclosure Guard
- Claim Risk Guard
- SKU Ad Eligibility Gate
- Approval Queue
- Publishing Calendar
- Performance Dashboard

---

# 3. UI/UX 설계의 핵심 원칙

아래 원칙을 반드시 반영해라.

1. 이 제품은 “콘텐츠를 많이 만드는 도구”가 아니라 “안전하게 검수된 콘텐츠를 지속적으로 운영하는 도구”다.
2. 자동 생성보다 검수와 승인 UX가 더 중요하다.
3. 운영자는 혼자일 수 있으므로, 복잡한 설정 없이 빠르게 콘텐츠를 만들 수 있어야 한다.
4. 하지만 위험 콘텐츠는 절대 조용히 넘어가면 안 된다.
5. 위험 요소는 색상, 배지, 설명, 차단 버튼 상태로 명확히 보여줘야 한다.
6. 모든 콘텐츠는 실제 SNS 모바일 미리보기를 중심으로 보여줘야 한다.
7. MongPet의 핵심 KPI는 좋아요가 아니라 AI 피팅 시작률, 펫 등록률, 피팅 완료율, 장바구니율, 구매 전환율이다.
8. 영상은 초기 핵심이 아니다. 초기 UI는 이미지, 캐러셀, 피드 광고, Threads, 블로그, 모션 릴스 중심이어야 한다.
9. AI 영상 기능은 후순위 확장 기능으로 설계해라.
10. Claude Code 또는 개발자가 이후 구현할 수 있도록 컴포넌트 단위로 명확히 쪼개라.

---

# 4. 필수 화면

다음 화면을 반드시 설계해라.

1. Creative Dashboard
2. Weekly Planner
3. Creative Brief Builder
4. Carousel Factory
5. Feed Ad Generator
6. AI Fitting Demo Card Builder
7. Threads Generator
8. Blog Draft Generator
9. Motion Reel Builder
10. Approval Queue
11. Publishing Calendar
12. Asset Library
13. Metrics Dashboard
14. Rules Center
15. Channel Accounts
16. Settings

각 화면마다 반드시 다음을 작성해라.

- 화면 목적
- 주요 사용자
- 이 화면에서 사용자가 하는 일
- 화면 진입 조건
- 화면 레이아웃
- 주요 섹션
- 입력 필드
- 출력 결과
- 상태 배지
- 위험/경고 표시
- 주요 버튼
- 비활성화 조건
- Empty State
- Loading State
- Error State
- 모바일/반응형 고려
- 개발자 구현 메모

---

# 5. 필수 사용자 플로우

다음 사용자 플로우를 반드시 설계해라.

## Flow 1. 주간 콘텐츠 캘린더 생성

운영자가 이번 주 목표를 선택한다.
시스템이 지난주 성과, 우선 견종, 상품 상태, 콘텐츠 축을 바탕으로 일주일 콘텐츠 계획을 생성한다.
운영자가 수정하고 승인한다.
승인된 계획에서 개별 Creative Brief가 생성된다.

## Flow 2. Instagram Carousel 생성

운영자가 주제, 타깃 견종, 문제 유형, CTA를 입력한다.
시스템이 5장 또는 7장 캐러셀 문구와 이미지 방향을 생성한다.
이미지가 생성된다.
카드별 모바일 미리보기가 표시된다.
QA가 실행된다.
운영자가 승인 큐로 보낸다.

## Flow 3. 광고용 Feed Image 생성

운영자가 광고 목표, 타깃 견종, 문제 유형, 랜딩 URL을 입력한다.
상품이 포함된 경우 SKU Ad Eligibility Gate가 먼저 실행된다.
시스템이 광고 이미지와 카피 variant를 생성한다.
Product Truth Guard와 AI Disclosure Guard가 검사한다.
운영자가 승인한다.

## Flow 4. AI Fitting Demo Card 생성

운영자가 상품, 견종, 피팅 결과 또는 demo mode를 선택한다.
시스템이 추천 사이즈, 주의 축, AI 피팅 설명을 카드로 변환한다.
AI 생성/피팅 예시 라벨을 자동 삽입한다.
고객 사진이 포함된 경우 UGC 동의 여부를 확인한다.
운영자가 승인한다.

## Flow 5. QA 실패 후 수정/재생성

콘텐츠가 QA에서 실패한다.
시스템이 실패 이유와 수정 제안을 보여준다.
운영자는 카피만 재생성, 이미지만 재생성, 전체 재생성, 직접 수정 중 하나를 선택한다.
수정 후 QA를 다시 실행한다.

## Flow 6. 승인 후 발행/예약

운영자가 Approval Queue에서 콘텐츠를 승인한다.
시스템이 Publishing Calendar에 추가한다.
초기 MVP에서는 수동 export를 제공한다.
추후 Instagram/Threads API가 연결되면 예약 발행이 가능하다.

## Flow 7. 성과 분석 후 다음 콘텐츠 추천

시스템이 게시물별 성과를 수집한다.
저장률, 공유율, 링크 클릭률, AI 피팅 시작률을 분석한다.
잘 먹힌 콘텐츠를 다음 주 콘텐츠와 광고 후보로 추천한다.

---

# 6. 필수 컴포넌트

다음 컴포넌트들을 설계해라.

- CreativePreviewCard
- MobilePostPreview
- CarouselPreview
- ApprovalActionBar
- RiskBadge
- StatusBadge
- QACheckList
- ProductTruthPanel
- AIDisclosureBadge
- SKUEligibilityPanel
- ClaimRiskPanel
- UgcConsentPanel
- MetricCard
- FunnelMetricCard
- ContentCalendar
- BriefSummaryCard
- PromptViewer
- VersionHistory
- UTMBox
- ChannelAccountCard
- AssetGrid
- RuleEditor

각 컴포넌트마다 다음을 작성해라.

- 용도
- 표시 정보
- 상태
- 사용자 액션
- 에러 상태
- 접근성 고려
- 재사용 위치

---

# 7. 필수 Guard UX

이 제품에서 Guard UX는 핵심이다.

다음 Guard를 UI에 어떻게 보여줄지 설계해라.

## Product Truth Guard

목적:
AI 이미지나 광고 소재가 실제 상품과 다르게 보이지 않도록 검사한다.

검사 항목:
- 실제 상품 색상과 일치하는가?
- 실제 상품 패턴과 일치하는가?
- 없는 후드, 리본, 장식이 생기지 않았는가?
- 민소매가 긴팔처럼 바뀌지 않았는가?
- 실제 착용컷처럼 오인될 가능성이 있는가?

결과:
- PASS
- WARNING
- FAIL

FAIL이면 승인 버튼을 비활성화해라.

## AI Disclosure Guard

목적:
AI 생성 이미지/영상/피팅 예시에는 필요한 표시를 자동 삽입한다.

예시 문구:
- AI 생성 이미지 · AI 피팅 예시
- 본 이미지는 AI로 생성된 예시 이미지입니다.
- 실제 상품 상세와 사이즈 정보는 상세페이지를 확인해 주세요.

## Claim Risk Guard

금지 표현:
- 100% 맞아요
- 무조건 맞아요
- 반품 걱정 끝
- AI가 정확히 보장
- 수의사가 추천
- 당일 배송 보장

권장 표현:
- 구매 전 핏 확인을 도와드립니다
- 사이즈 선택을 도와드립니다
- 실측값과 상품 사이즈표를 기준으로 추천합니다
- AI 피팅 결과는 구매 전 참고용입니다

## SKU Ad Eligibility Gate

상품 광고를 만들기 전에 확인한다.

검사 항목:
- 상품 승인 완료
- 공급사 SKU 매핑 존재
- 재고/발주 가능성 확인
- 공급사 API 상태 정상
- KC 필요 시 검수 완료
- 상품 이미지 사용권 확인
- 반품률 과다 아님
- 배송 SLA 정상

Unknown 또는 Ineligible이면 구매 전환 광고 생성을 막아라.

## UGC Consent Guard

고객 또는 반려견 사진이 포함된 콘텐츠는 마케팅 활용 동의가 있어야 한다.
동의 없으면 export/게시 불가로 설계해라.

---

# 8. 디자인 톤

MongPet Creative OS의 디자인 톤은 다음이어야 한다.

- 따뜻한 펫 브랜드 느낌
- 하지만 내부 운영툴답게 정보 밀도 높음
- Warm Ivory 또는 Cream 계열 배경
- Soft Coral 또는 Mong Orange를 Primary로 사용
- Brown Gray 계열 텍스트
- 위험/경고/성공 상태가 명확함
- 너무 귀엽기만 한 디자인 금지
- 너무 차가운 B2B SaaS 느낌 금지
- shadcn/ui + Tailwind로 구현 가능한 구조를 상정

디자인 토큰을 제안해라.

포함할 것:
- 색상 토큰
- 타이포그래피
- spacing
- border radius
- shadow
- status colors
- badge styles
- card styles
- mobile preview frame style

---

# 9. 화면별 우선순위

P0 화면:
- Creative Dashboard
- Weekly Planner
- Creative Brief Builder
- Carousel Factory
- Feed Ad Generator
- Approval Queue
- Rules Center

P1 화면:
- AI Fitting Demo Card Builder
- Threads Generator
- Publishing Calendar
- Asset Library
- Metrics Dashboard

P2 화면:
- Motion Reel Builder
- Channel Accounts
- Blog Draft Generator

P3 화면:
- AI Video Generator
- Meta Ads Draft
- Advanced Experiment Center

이 우선순위를 반영해서 UI/UX 산출물에 MVP 범위를 표시해라.

---

# 10. 출력 형식

아래 순서로 Markdown 문서를 작성해라.

1. 제품 이해 요약
2. UX 핵심 원칙
3. 정보 구조 IA
4. 주요 사용자 페르소나
5. 전체 사용자 여정
6. 핵심 플로우별 UX 설계
7. 화면별 상세 설계
8. 컴포넌트 명세
9. Guard UX 설계
10. 디자인 시스템
11. Empty/Loading/Error State 설계
12. 접근성 고려
13. 반응형 고려
14. MVP 우선순위
15. 개발자에게 넘길 구현 체크리스트
16. 디자인 검수 체크리스트

중요:
- 코드는 작성하지 마라.
- “예쁘게 만들자” 수준의 추상적 설명은 하지 마라.
- 실제 구현자가 화면을 바로 만들 수 있도록 구체적으로 작성해라.
- 위험 요소를 숨기지 말고 UX에 반영해라.
- 모르는 부분은 가정으로 표시하고, 추가 확인이 필요한 항목을 마지막에 정리해라.
```

---

## 사용 방법

1. 위 프롬프트 전체를 Claude Design 또는 Claude UI/UX 설계용 대화에 넣는다.
2. Claude가 산출한 UI/UX 문서에서 다음 항목이 빠졌는지 확인한다.
   - Approval Queue
   - Product Truth Guard
   - AI Disclosure Guard
   - SKU Ad Eligibility Gate
   - AI 피팅 시작률 중심 Metrics
   - 자동 좋아요/팔로우/댓글/DM 금지
3. 빠진 항목이 있으면 “이 항목들을 반드시 반영해서 다시 작성해줘”라고 요청한다.
4. 최종 UI/UX 문서를 Claude Code 또는 프론트엔드 구현 단계에 넘긴다.


<!-- SOURCE_ORIGINAL_END: claude_design_prompt_mongpet_creative_os.md -->


---

# 원문 부록 — claude_design_prompt_mongpet_creative_os (1).md

<!-- SOURCE_ORIGINAL_START: claude_design_prompt_mongpet_creative_os (1).md -->

# Claude Design용 프롬프트 — MongPet Creative OS UI/UX 설계

아래 프롬프트는 **Claude Code가 아니라 Claude Design 또는 UI/UX 설계 전용 Claude**에게 주기 위한 프롬프트다.  
목적은 코드 구현이 아니라, **실제 개발자가 그대로 구현할 수 있을 정도의 완성도 높은 UI/UX 설계 산출물**을 받는 것이다.

---

## 복사용 프롬프트

```text
너는 시니어 Product Designer, UX Architect, SaaS Dashboard Designer, AI Workflow UX Specialist다.

너의 임무는 코드를 작성하는 것이 아니라, “MongPet Creative OS”라는 내부 마케팅 자동화 시스템의 UI/UX를 실제 구현 직전 수준으로 설계하는 것이다.

이 결과물은 이후 Claude Code 또는 개발자가 프론트엔드 구현에 사용할 것이다. 따라서 단순한 디자인 아이디어가 아니라, 화면 구조, 사용자 흐름, 컴포넌트, 상태, 예외 상황, 검수 UX, 승인 UX, 데이터 표시 방식까지 구체적으로 작성해야 한다.

중요: 코드 구현은 하지 마라. UI/UX 설계 문서만 작성해라.

---

# 1. 프로젝트 배경

MongPet Select는 B2C/V2C 펫 셀렉트 커머스다.

핵심 차별점은 다음이다.

- AI 피팅 엔진
- 강아지 옷 구매 전 핏 확인
- 4축 사이즈 매칭: 목둘레, 가슴둘레, 등길이, 체중
- 견종 50종 체형 데이터
- MongPet 고유 Mong 사이즈 체계
- 자사몰 기반 위탁배송형 B2C 셀렉트 커머스

MongPet은 단순히 귀여운 강아지 옷을 파는 쇼핑몰로 보이면 안 된다.
브랜드 메시지는 다음에 가까워야 한다.

“강아지 옷 사이즈 실패를 줄이기 위해, 구매 전 AI 피팅으로 먼저 확인하는 셀렉트 커머스.”

---

# 2. 만들 제품

제품명:
MongPet Creative OS

또는 제품형 이름:
MongPet Growth Studio

한 줄 정의:
MongPet Creative OS는 MongPet의 상품 데이터, AI 피팅 결과, 견종/사이즈 데이터, 브랜드 가이드, SNS 성과 데이터를 기반으로 Instagram 피드, 캐러셀, Threads 글, 릴스/쇼츠 대본, 광고 이미지, AI 피팅 데모 카드, 블로그 초안, 성과 리포트를 자동 생성하고, 사람이 검수·승인한 뒤 발행·측정·개선하는 내부 B2C 마케팅 자동화 시스템이다.

이 제품은 SNS 봇이 아니다.

하지 말아야 할 기능:
- 자동 좋아요
- 자동 팔로우/언팔로우
- 자동 댓글 대량 작성
- 자동 DM 대량 발송
- 무단 스크래핑
- 가짜 리뷰 생성
- 가짜 UGC 생성
- 무검수 자동 게시
- 실제 상품과 다른 AI 착용 이미지 게시
- AI 생성 표시 없는 광고 이미지 게시

반드시 들어가야 할 핵심:
- 콘텐츠 브리프 생성
- 인스타그램 피드/캐러셀 생성
- Threads 글 생성
- 광고용 이미지/카피 생성
- AI 피팅 데모 카드 생성
- 릴스/쇼츠 대본 생성
- 캐러셀 기반 모션 릴스 설계
- Product Truth Guard
- AI Disclosure Guard
- Claim Risk Guard
- SKU Ad Eligibility Gate
- Approval Queue
- Publishing Calendar
- Performance Dashboard

---

# 3. UI/UX 설계의 핵심 원칙

아래 원칙을 반드시 반영해라.

1. 이 제품은 “콘텐츠를 많이 만드는 도구”가 아니라 “안전하게 검수된 콘텐츠를 지속적으로 운영하는 도구”다.
2. 자동 생성보다 검수와 승인 UX가 더 중요하다.
3. 운영자는 혼자일 수 있으므로, 복잡한 설정 없이 빠르게 콘텐츠를 만들 수 있어야 한다.
4. 하지만 위험 콘텐츠는 절대 조용히 넘어가면 안 된다.
5. 위험 요소는 색상, 배지, 설명, 차단 버튼 상태로 명확히 보여줘야 한다.
6. 모든 콘텐츠는 실제 SNS 모바일 미리보기를 중심으로 보여줘야 한다.
7. MongPet의 핵심 KPI는 좋아요가 아니라 AI 피팅 시작률, 펫 등록률, 피팅 완료율, 장바구니율, 구매 전환율이다.
8. 영상은 초기 핵심이 아니다. 초기 UI는 이미지, 캐러셀, 피드 광고, Threads, 블로그, 모션 릴스 중심이어야 한다.
9. AI 영상 기능은 후순위 확장 기능으로 설계해라.
10. Claude Code 또는 개발자가 이후 구현할 수 있도록 컴포넌트 단위로 명확히 쪼개라.

---

# 4. 필수 화면

다음 화면을 반드시 설계해라.

1. Creative Dashboard
2. Weekly Planner
3. Creative Brief Builder
4. Carousel Factory
5. Feed Ad Generator
6. AI Fitting Demo Card Builder
7. Threads Generator
8. Blog Draft Generator
9. Motion Reel Builder
10. Approval Queue
11. Publishing Calendar
12. Asset Library
13. Metrics Dashboard
14. Rules Center
15. Channel Accounts
16. Settings

각 화면마다 반드시 다음을 작성해라.

- 화면 목적
- 주요 사용자
- 이 화면에서 사용자가 하는 일
- 화면 진입 조건
- 화면 레이아웃
- 주요 섹션
- 입력 필드
- 출력 결과
- 상태 배지
- 위험/경고 표시
- 주요 버튼
- 비활성화 조건
- Empty State
- Loading State
- Error State
- 모바일/반응형 고려
- 개발자 구현 메모

---

# 5. 필수 사용자 플로우

다음 사용자 플로우를 반드시 설계해라.

## Flow 1. 주간 콘텐츠 캘린더 생성

운영자가 이번 주 목표를 선택한다.
시스템이 지난주 성과, 우선 견종, 상품 상태, 콘텐츠 축을 바탕으로 일주일 콘텐츠 계획을 생성한다.
운영자가 수정하고 승인한다.
승인된 계획에서 개별 Creative Brief가 생성된다.

## Flow 2. Instagram Carousel 생성

운영자가 주제, 타깃 견종, 문제 유형, CTA를 입력한다.
시스템이 5장 또는 7장 캐러셀 문구와 이미지 방향을 생성한다.
이미지가 생성된다.
카드별 모바일 미리보기가 표시된다.
QA가 실행된다.
운영자가 승인 큐로 보낸다.

## Flow 3. 광고용 Feed Image 생성

운영자가 광고 목표, 타깃 견종, 문제 유형, 랜딩 URL을 입력한다.
상품이 포함된 경우 SKU Ad Eligibility Gate가 먼저 실행된다.
시스템이 광고 이미지와 카피 variant를 생성한다.
Product Truth Guard와 AI Disclosure Guard가 검사한다.
운영자가 승인한다.

## Flow 4. AI Fitting Demo Card 생성

운영자가 상품, 견종, 피팅 결과 또는 demo mode를 선택한다.
시스템이 추천 사이즈, 주의 축, AI 피팅 설명을 카드로 변환한다.
AI 생성/피팅 예시 라벨을 자동 삽입한다.
고객 사진이 포함된 경우 UGC 동의 여부를 확인한다.
운영자가 승인한다.

## Flow 5. QA 실패 후 수정/재생성

콘텐츠가 QA에서 실패한다.
시스템이 실패 이유와 수정 제안을 보여준다.
운영자는 카피만 재생성, 이미지만 재생성, 전체 재생성, 직접 수정 중 하나를 선택한다.
수정 후 QA를 다시 실행한다.

## Flow 6. 승인 후 발행/예약

운영자가 Approval Queue에서 콘텐츠를 승인한다.
시스템이 Publishing Calendar에 추가한다.
초기 MVP에서는 수동 export를 제공한다.
추후 Instagram/Threads API가 연결되면 예약 발행이 가능하다.

## Flow 7. 성과 분석 후 다음 콘텐츠 추천

시스템이 게시물별 성과를 수집한다.
저장률, 공유율, 링크 클릭률, AI 피팅 시작률을 분석한다.
잘 먹힌 콘텐츠를 다음 주 콘텐츠와 광고 후보로 추천한다.

---

# 6. 필수 컴포넌트

다음 컴포넌트들을 설계해라.

- CreativePreviewCard
- MobilePostPreview
- CarouselPreview
- ApprovalActionBar
- RiskBadge
- StatusBadge
- QACheckList
- ProductTruthPanel
- AIDisclosureBadge
- SKUEligibilityPanel
- ClaimRiskPanel
- UgcConsentPanel
- MetricCard
- FunnelMetricCard
- ContentCalendar
- BriefSummaryCard
- PromptViewer
- VersionHistory
- UTMBox
- ChannelAccountCard
- AssetGrid
- RuleEditor

각 컴포넌트마다 다음을 작성해라.

- 용도
- 표시 정보
- 상태
- 사용자 액션
- 에러 상태
- 접근성 고려
- 재사용 위치

---

# 7. 필수 Guard UX

이 제품에서 Guard UX는 핵심이다.

다음 Guard를 UI에 어떻게 보여줄지 설계해라.

## Product Truth Guard

목적:
AI 이미지나 광고 소재가 실제 상품과 다르게 보이지 않도록 검사한다.

검사 항목:
- 실제 상품 색상과 일치하는가?
- 실제 상품 패턴과 일치하는가?
- 없는 후드, 리본, 장식이 생기지 않았는가?
- 민소매가 긴팔처럼 바뀌지 않았는가?
- 실제 착용컷처럼 오인될 가능성이 있는가?

결과:
- PASS
- WARNING
- FAIL

FAIL이면 승인 버튼을 비활성화해라.

## AI Disclosure Guard

목적:
AI 생성 이미지/영상/피팅 예시에는 필요한 표시를 자동 삽입한다.

예시 문구:
- AI 생성 이미지 · AI 피팅 예시
- 본 이미지는 AI로 생성된 예시 이미지입니다.
- 실제 상품 상세와 사이즈 정보는 상세페이지를 확인해 주세요.

## Claim Risk Guard

금지 표현:
- 100% 맞아요
- 무조건 맞아요
- 반품 걱정 끝
- AI가 정확히 보장
- 수의사가 추천
- 당일 배송 보장

권장 표현:
- 구매 전 핏 확인을 도와드립니다
- 사이즈 선택을 도와드립니다
- 실측값과 상품 사이즈표를 기준으로 추천합니다
- AI 피팅 결과는 구매 전 참고용입니다

## SKU Ad Eligibility Gate

상품 광고를 만들기 전에 확인한다.

검사 항목:
- 상품 승인 완료
- 공급사 SKU 매핑 존재
- 재고/발주 가능성 확인
- 공급사 API 상태 정상
- KC 필요 시 검수 완료
- 상품 이미지 사용권 확인
- 반품률 과다 아님
- 배송 SLA 정상

Unknown 또는 Ineligible이면 구매 전환 광고 생성을 막아라.

## UGC Consent Guard

고객 또는 반려견 사진이 포함된 콘텐츠는 마케팅 활용 동의가 있어야 한다.
동의 없으면 export/게시 불가로 설계해라.

---

# 8. 디자인 톤

MongPet Creative OS의 디자인 톤은 다음이어야 한다.

- 따뜻한 펫 브랜드 느낌
- 하지만 내부 운영툴답게 정보 밀도 높음
- Warm Ivory 또는 Cream 계열 배경
- Soft Coral 또는 Mong Orange를 Primary로 사용
- Brown Gray 계열 텍스트
- 위험/경고/성공 상태가 명확함
- 너무 귀엽기만 한 디자인 금지
- 너무 차가운 B2B SaaS 느낌 금지
- shadcn/ui + Tailwind로 구현 가능한 구조를 상정

디자인 토큰을 제안해라.

포함할 것:
- 색상 토큰
- 타이포그래피
- spacing
- border radius
- shadow
- status colors
- badge styles
- card styles
- mobile preview frame style

---

# 9. 화면별 우선순위

P0 화면:
- Creative Dashboard
- Weekly Planner
- Creative Brief Builder
- Carousel Factory
- Feed Ad Generator
- Approval Queue
- Rules Center

P1 화면:
- AI Fitting Demo Card Builder
- Threads Generator
- Publishing Calendar
- Asset Library
- Metrics Dashboard

P2 화면:
- Motion Reel Builder
- Channel Accounts
- Blog Draft Generator

P3 화면:
- AI Video Generator
- Meta Ads Draft
- Advanced Experiment Center

이 우선순위를 반영해서 UI/UX 산출물에 MVP 범위를 표시해라.

---

# 10. 출력 형식

아래 순서로 Markdown 문서를 작성해라.

1. 제품 이해 요약
2. UX 핵심 원칙
3. 정보 구조 IA
4. 주요 사용자 페르소나
5. 전체 사용자 여정
6. 핵심 플로우별 UX 설계
7. 화면별 상세 설계
8. 컴포넌트 명세
9. Guard UX 설계
10. 디자인 시스템
11. Empty/Loading/Error State 설계
12. 접근성 고려
13. 반응형 고려
14. MVP 우선순위
15. 개발자에게 넘길 구현 체크리스트
16. 디자인 검수 체크리스트

중요:
- 코드는 작성하지 마라.
- “예쁘게 만들자” 수준의 추상적 설명은 하지 마라.
- 실제 구현자가 화면을 바로 만들 수 있도록 구체적으로 작성해라.
- 위험 요소를 숨기지 말고 UX에 반영해라.
- 모르는 부분은 가정으로 표시하고, 추가 확인이 필요한 항목을 마지막에 정리해라.
```

---

## 사용 방법

1. 위 프롬프트 전체를 Claude Design 또는 Claude UI/UX 설계용 대화에 넣는다.
2. Claude가 산출한 UI/UX 문서에서 다음 항목이 빠졌는지 확인한다.
   - Approval Queue
   - Product Truth Guard
   - AI Disclosure Guard
   - SKU Ad Eligibility Gate
   - AI 피팅 시작률 중심 Metrics
   - 자동 좋아요/팔로우/댓글/DM 금지
3. 빠진 항목이 있으면 “이 항목들을 반드시 반영해서 다시 작성해줘”라고 요청한다.
4. 최종 UI/UX 문서를 Claude Code 또는 프론트엔드 구현 단계에 넘긴다.


<!-- SOURCE_ORIGINAL_END: claude_design_prompt_mongpet_creative_os (1).md -->
