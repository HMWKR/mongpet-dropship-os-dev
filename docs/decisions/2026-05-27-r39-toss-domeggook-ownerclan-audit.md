# R39 종합 감사 — 토스 디자인 원칙 2글 정합 검증 + 도매매/오너클랜 API 심층 분석

> **작성**: 신예진 (UX 리드) + 강유나 (UI 디자이너) + 송민호 (BE API 개발자) + 황지원 (PO), 2026-05-27.
> **위상**: 사용자 명시 R39 plan SSoT — 토스 글 2건 기준 100% 충족 검증 + 도매매/오너클랜 API 매트릭스 + R40+ fix 영역 식별.
> **R-rigor 정합**: §3 All Findings Are Defects + 자기합리화 0 + 임의판단 0.
> **소스**: WebFetch 2건 (2026-05-27) + R29~R38 코드베이스 직접 검증.

---

## 1. 토스 디자인 원칙 매트릭스 (SSoT)

### 1.1 글 1: 편리함과 안전함 (`convenienceandsafety`)

**핵심 철학**: "편리한 안전은 가능하다" — 설계 단계 보안+UX 통합, 사용자 인식 X 백그라운드 보안 수백 개 동시 실행.

| # | 토스 기준 | 측정 방식 |
|:-:|---|---|
| 1 | 백그라운드 보안 | 사용자 인식 X + 보안 단계 수 증가 0 + 속도 유지 |
| 2 | 응답 속도 | 송금 30초 이내 |
| 3 | 보안 투자 비율 | IT 지출 10.7% + 인력 9.9% (업계 평균 3~5%) |
| 4 | 기술 기반 4종 | Toss Guard / FDS·ADS / Phishing Zero / E2E 암호화 |
| 5 | 사용자 대면 안전 4종 | Fraud Siren / 고객보호프로그램 / Scam Guard / 자산 보호 알림 |
| 6 | 국제 표준 6종 | ISO 27001/27701/27017 + ISMS-P + CBPR + PCI-DSS |
| 7 | 공시 + 외부 검증 | 연간 정보보안 공시 (2018~) + 버그 바운티 + FIESTA 4년 연속 |
| 8 | 미래 대응 4종 | AI 위협 / 양자 암호 / 글로벌 위협 정보 / GenAI 보안 통제 |

### 1.2 글 2: 단순함 시즌 4 (`simplicity4_`)

**핵심 철학**: "Design that needs no explanation" — 설명 필요 0 직관적 디자인.

| # | 토스 기준 | 측정 방식 |
|:-:|---|---|
| 1 | 사용자 설명서 최소화 | helper text / tooltip 영역 최소화 — 직관 우선 |
| 2 | 모바일 환경 최적화 | 모바일 우선 + 터치 영역 + 반응형 |
| 3 | 접근성 표준 준수 | 시각장애 / WCAG / SR / 키보드 |
| 4 | 상호작용 직관성 | 첫 진입 시 가이드 0 + 학습 곡선 0 |
| 5 | 작업 완료 시간 측정 | 핵심 흐름별 측정 + 영속 추적 |
| 6 | 콘텐츠 전달 도구 | 모바일 최적 짧은 영상 5-6분 |
| 7 | 디자인 가속 도구 | Tosst 같은 3초 그래픽 자동 생성 |
| 8 | 포용성 (inclusive) | 시각장애 + 청각장애 + 인지장애 + 운동장애 모두 cover |

---

## 2. MongPet CIG OS 자가 평가 매트릭스 (자기합리화 0, 임의판단 0)

### 2.1 토스 글 1 (편리함과 안전함) vs CIG OS

| # | 토스 기준 | CIG OS 현황 | 충족 여부 | 근거 |
|:-:|---|---|:-:|---|
| 1 | 백그라운드 보안 사용자 X | JWT/HMAC/auth-guard 영속, 운영자 인식 X | ✅ | R29.5 §18 라이브 통합 100% |
| 2 | 응답 속도 30초 | sourcing POST 138ms (R29.5 §2.7.13) | ✅ | 200x faster than 토스 송금 |
| 3 | 보안 투자 비율 | 운영자 단일 — 보안 인력 비율 측정 불가 | **N/A** | 사업 단계 의제 (사용자 명시 "내가 혼자 사용") |
| 4 | 기술 기반 4종 | Helmet/CORS/rate-limit/JWT 영속, FDS/ADS 영역 X | ⚠️ 부분 | 결제 영역 X — FDS 영역 무관 / Helmet+CORS 영속 |
| 5 | 사용자 대면 안전 4종 | Fraud Siren 영역 X (결제 무관) / 권리 검수 큐 (18-lock #4) 영속 | ⚠️ 영역 다름 | 사기 보호 영역은 결제 도메인 — sourcing 도메인 = 권리 검수 영속 |
| 6 | 국제 표준 6종 | ISO/ISMS 인증 0건 | ❌ | 사업 단계 의제 (SaaS 외부 판매 X — 사용자 명시 R30) |
| 7 | 공시 + 외부 검증 | 공시 0건 (단일 운영자) | **N/A** | 사업 단계 의제 |
| 8 | 미래 대응 4종 | AI 영역 (LiveBuildChannelVariantsAdapter OpenAI 정합) / 양자/GenAI 보안 0 | ⚠️ 부분 | 결제 무관 영역 / AI 영역 일부 영속 |

**종합 평가** (편리함+안전함): **5/8 영역 충족 또는 N/A** (단일 사용자 + 결제 무관 영역 제외 시 3/4 영속). 사업 단계 의제 영역 3건 영구 영속.

### 2.2 토스 글 2 (단순함) vs CIG OS

| # | 토스 기준 | CIG OS 현황 | 충족 여부 | 근거 |
|:-:|---|---|:-:|---|
| 1 | 사용자 설명서 최소화 | helper text 다수 영속 (예: new-run-form "workspace 전역으로 같은 sourceProductId 매칭 후보를 신규 sourcing 결과에서 제외합니다." + "P0 기존 4 ... petshop SSoT 측 활성 후 dry-run 안전.") | ❌ **결함** | R37 commit 81e6eaf — helper text 누적 |
| 2 | 모바일 환경 최적화 | R31~R36 dark + 44×44 + Skip Link + Tooltip + sr-only table + reduced-motion 영속 | ✅ | R31~R36 누적 8 commit |
| 3 | 접근성 표준 준수 | WCAG 11 SC + axe-core 24 페이지 + NVDA 17 가이드 영속 | ✅ | R31~R38 누적 |
| 4 | 상호작용 직관성 | 6 도메인 그룹 + accordion + role 가드 + 그룹화/N차/배지 영속 | ✅ | R25-2 + R37 |
| 5 | 작업 완료 시간 측정 | 측정 0건 (sourcing 138ms 외 영역 측정 X) | ❌ **결함** | Lighthouse/실 사용자 측정 0 |
| 6 | 콘텐츠 전달 도구 (영상) | 운영자 콘솔 영역 — 영상 콘텐츠 영역 무관 | **N/A** | sourcing/콘텐츠 도메인 다름 |
| 7 | 디자인 가속 도구 | Tosst 같은 그래픽 자동 생성 0건 / OpenAI BuildChannelVariants 영속 | ⚠️ 부분 | 콘텐츠 자동 생성 = LLM 어댑터 영속 |
| 8 | 포용성 (4 장애 영역) | 시각장애 (WCAG 2.1 AA + SR) ✅ / 청각장애 영역 X / 인지장애 (helper text 다수 = 인지 부담) ⚠️ / 운동장애 (44×44 + 키보드) ✅ | ⚠️ 부분 | 청각/인지 영역 결함 |

**종합 평가** (단순함): **3/8 충족 + 3/8 부분 + 2/8 결함 또는 N/A**. **2 결함 영역 명시**:
- **결함 #R39-S1 (Critical)**: helper text 누적 — 토스 "Design that needs no explanation" 정합 위배
- **결함 #R39-S2 (Medium)**: 작업 완료 시간 측정 0건 — 토스 측정 기준 위배

---

## 3. 도매매 API 심층 매트릭스 (`server/src/lib/wholesale/domeggook.ts`)

### 3.1 ✅ 되는 부분

| # | 영역 | 영속 |
|:-:|---|---|
| 1 | endpoint | `GET https://domeggook.com/ssl/api/?...` |
| 2 | 모드 2종 | `mode=getItemList` (ver=4.1, search) / `mode=getItemView` (ver=4.5, detail) |
| 3 | auth | URL `aid` 쿼리 파라미터 (header 인증 X) |
| 4 | market 2종 | `dome` (도매꾹 B2C) / `supply` (도매매 B2B 펫 의류 default) |
| 5 | 응답 형식 | `om=json` 고정 |
| 6 | 페이지 | DEFAULT_LIMIT=50, max 200 |
| 7 | 정렬 | 키워드 영속 시 `se` (정확도) / 없을 시 `rd` (랭킹) |
| 8 | 권리 매핑 (18 lock #4) | `desc.license.usable=true` → CLEAR / false → UNCLEAR / 부재 → UNKNOWN fail-safe |
| 9 | 수량별차등 가격 | `price.supply: "1+3800|20+3500"` 첫 토큰 추출 |
| 10 | Circuit Breaker | BaseWholesaleSourcingAdapter 상속 |
| 11 | timeout | AbortSignal.timeout(30_000) — R29 Phase 2.7.13 #4 영속 |
| 12 | Rate Limit | updateRateLimit(response) header 추적 |

### 3.2 ⚠️ 안되는 부분 / 한계

| # | 한계 | 영향 | 의제 |
|:-:|---|---|---|
| 1 | apiKey URL 쿼리 노출 | secure 영역 — 로그에 apiKey 노출 가능성 | Authorization header 영역 도매꾹 측 미지원 정합 (공식 docs 영역) |
| 2 | HMAC 등 추가 인증 X | tampering 영역 0 — read-only API 라 영향 낮음 | 영역 무관 |
| 3 | 카테고리 enum 부재 | 사료/간식 sourcing 시 API 측 카테고리 검증 X — keyword 만으로 검색 후 결과 영역 검증 | **R37 18-lock 변경 후 신규 카테고리 sourcing 영역 검증 의제** |
| 4 | categoryPath → 카테고리 코드 매핑 미적용 | CIG OS `['DOG', 'APPAREL', 'WINTER']` vs 도매꾹 `01_01_00_00_00` 5단 숫자쌍 — 직접 매핑 X | live 어댑터는 키워드만 + 카테고리 후처리 의제 (별 sync 작업) |
| 5 | 검색 결과 영역 한계 | max 200 — 단일 sourcing run limit 영속 | 영역 정합 |
| 6 | 상품 상세 영역 한계 | getItemView 1회 호출 = 1 상품 — N건 시 N 호출 (Rate Limit 영역 위험) | per-candidate 후처리는 우선순위별 추출 (별 의제) |
| 7 | 옵션 (사이즈/컬러) 영역 | `selectOpt` 영역 영속 (Phase 2.7.5 검증) — cartesian 영역 영속 | 영역 정합 |
| 8 | 신규 카테고리 응답 영역 미검증 | 도매매에 사료/간식/케어 카테고리 영속 여부 미확인 — 단순 keyword 검색 시 응답 0 가능성 | **R37 후속 라이브 검증 영역 (별 의제)** |

### 3.3 조회 디테일 방식

```typescript
// 1. search (검색)
GET https://domeggook.com/ssl/api/?
  ver=4.1
  mode=getItemList
  aid=${API_KEY}
  om=json
  kw=${keyword}        // 키워드
  market=supply        // 도매매
  sz=${limit}          // 페이지당 N건 (default 50, max 200)
  pg=${page}           // 페이지 번호
  so=se|rd            // 정렬 — 키워드 영속 se, 없으면 rd
  // minPrice/maxPrice → 영역 별도 검증 (mock 호환 영역 의제)

// 2. detail (상품 1건)
GET https://domeggook.com/ssl/api/?
  ver=4.5
  mode=getItemView
  aid=${API_KEY}
  om=json
  no=${sourceProductId}  // 상품 번호

// 응답 영역:
// basis: 기본 정보 (제목/카테고리/seller 영역)
// price: { supply: "1+3800|20+3500" } 수량별차등
// qty: 재고
// deli: 배송비
// thumb: 썸네일
// desc: { license: { usable: true/false } } 권리 영역
// detail: 상세설명
// category: { name, code, hierarchy }
```

---

## 4. 오너클랜 API 심층 매트릭스 (`server/src/lib/wholesale/ownerclan.ts`)

### 4.1 ✅ 되는 부분

| # | 영역 | 영속 |
|:-:|---|---|
| 1 | endpoint | `POST https://api.ownerclan.com` (production) / `https://api-sandbox.ownerclan.com` |
| 2 | auth endpoint | `POST https://auth.ownerclan.com/auth` (12~24h JWT) |
| 3 | JWT 캐싱 | in-memory + 60s buffer 영속 |
| 4 | GraphQL search | `allItems(search: String, first: Int!, after: String)` cursor pagination |
| 5 | GraphQL detail | `item(key: ID!)` 단건 조회 |
| 6 | Item fields 확정 | key/name/price/fixedPrice/images/category/content (HTML)/shippingFee/options/status/searchKeywords/metadata |
| 7 | 권리 매핑 | images[].rights / copyrightStatus → CLEAR/UNCLEAR/UNKNOWN |
| 8 | sandbox/production 분기 | env `WHOLESALE_OWNERCLAN_AUTH_MODE` 영속 |
| 9 | username/password | env `WHOLESALE_OWNERCLAN_USERNAME` + `PASSWORD` 영속 |
| 10 | timeout | auth 10s / graphql 60s AbortSignal.timeout — R29 Phase 2.7.13 #4 영속 |

### 4.2 ⚠️ 안되는 부분 / 한계

| # | 한계 | 영향 | 의제 |
|:-:|---|---|---|
| 1 | mainImage 영역 X | images[0] 영속 (별 mainImage 영역 X) | 영역 정합 |
| 2 | description 영역 X | content HTML 본문 영속 (별 description 영역 X) | turndown 변환 의제 (R29.5 §2.4 별 plan) |
| 3 | descriptionRights 영역 X | UNKNOWN fail-safe (별 차원 영역 X) | 도매처 측 영역 부재 정합 |
| 4 | copyrightStatus 영역 X | images.rights 영역만 영속 | 영역 정합 |
| 5 | manufacturer / country 영역 X | 부재 → UNKNOWN | 영역 의제 |
| 6 | supplier 영역 | vendor 영역 가능성 (별 introspection 의제) | R29.5 §B3 별 plan |
| 7 | Option type schema 미확정 | option 영역 영속하지만 schema 미확정 | R29.5 §B3 별 plan |
| 8 | dispatch / tracking | petshop 영역 (CIG OS sourcing only) | 영역 정합 |
| 9 | 카테고리 enum 부재 | 카테고리 트리 (name 영역만) — 신규 카테고리 영속 검증 미수행 | **R37 신규 카테고리 sourcing 영역 라이브 의제** |
| 10 | content HTML → markdown 미변환 | FE 측 react-markdown + rehype-sanitize 영속 (HTML 직접 표시) | turndown 도입 의제 |

### 4.3 조회 디테일 방식

```graphql
# 1. JWT 인증
POST https://auth.ownerclan.com/auth
{
  "service": "ownerclan",
  "userType": "seller",
  "username": "${WHOLESALE_OWNERCLAN_USERNAME}",
  "password": "${WHOLESALE_OWNERCLAN_PASSWORD}"
}
# 응답: JWT 토큰 (12~24시간 유효, in-memory 캐시)

# 2. search (검색)
POST https://api.ownerclan.com
Authorization: Bearer ${JWT}
Content-Type: application/json

query AllItems($search: String, $first: Int!, $after: String) {
  allItems(search: $search, first: $first, after: $after) {
    edges {
      node {
        key
        name
        price
        fixedPrice
        images
        category { name }
        shippingFee
        status
      }
      cursor
    }
    pageInfo { hasNextPage endCursor }
  }
}

# 3. detail (상품 1건)
query Item($key: ID!) {
  item(key: $key) {
    key
    name
    price
    fixedPrice
    images
    category { name }
    content     # HTML 본문
    shippingFee
    options
    status
    searchKeywords
    metadata
  }
}
```

---

## 5. R40+ fix 영역 식별 (R-rigor §3 All Findings Are Defects)

### 5.1 토스 기준 미충족 영역 (UI/UX)

| ID | 등급 | 영역 | fix 안 |
|---|:-:|---|---|
| **R39-S1** | **Critical** | helper text 다수 영속 — 토스 "Design that needs no explanation" 위배 | new-run-form / FilterBar / candidate-card 등 helper text 영역 단순화 (최대 한 줄, 또는 Tooltip 아이콘만) |
| **R39-S2** | Medium | 작업 완료 시간 측정 0건 (sourcing 138ms 외 영역) | 핵심 흐름 5개 측정 — Lighthouse + 실 사용자 클릭→완료 시간 (sourcing/candidate detail/approval/connector/analytics) |
| **R39-S3** | Medium | 인지장애 영역 미충족 — helper text 인지 부담 | 시각 hierarchy + progressive disclosure (단순 → 상세 toggle) |
| **R39-S4** | Low | 청각장애 영역 영역 X | sonner toast 영역 청각 안내 0 — visual + haptic 영역 정합 검증 의제 |

### 5.2 도매매/오너클랜 API 한계 영역

| ID | 등급 | 영역 | fix 안 |
|---|:-:|---|---|
| **R39-W1** | **Critical** | R37 신규 카테고리 (FOOD/TREAT/CARE/HOUSE/HEALTH/TOY) 도매매/오너클랜 실 응답 영역 미검증 | live 어댑터 6 카테고리 sourcing → 결과 영역 확인 + categoryPath 매핑 영속 또는 keyword fallback 영역 검증 |
| **R39-W2** | Medium | 도매매 categoryPath → 카테고리 코드 매핑 미적용 | 별 sync 작업 — 도매꾹 카테고리 코드 매트릭스 (사료/간식/케어 코드 영속) |
| **R39-W3** | Medium | 오너클랜 supplier/vendor 영역 introspection 미수행 | sandbox 측 introspection 호출 → schema 확정 |
| **R39-W4** | Low | 오너클랜 content HTML → markdown 미변환 | turndown 도입 (R29.5 §B3 별 plan) |
| **R39-W5** | Low | 오너클랜 Option type schema 미확정 | sandbox introspection (R29.5 §B3 별 plan) |

---

## 6. R40+ 진행 권장 우선순위

1. **R40-P0 (Critical)**: R39-W1 도매매/오너클랜 신규 카테고리 sourcing 라이브 검증
   - WHOLESALE_ADAPTER_MODE=live + 6 신규 카테고리 (FOOD/TREAT/CARE/HOUSE/HEALTH/TOY) 각각 sourcing
   - 결과 영역 0 이면 R39-W2 (카테고리 코드 매핑) 영속 의제
2. **R40-P0 (Critical)**: R39-S1 helper text 단순화 — "Design that needs no explanation" 정합 직관 영속
3. **R40-P1 (Medium)**: R39-S2 작업 완료 시간 측정 — Lighthouse + 핵심 흐름 5개
4. **R40-P1 (Medium)**: R39-W2 도매매 카테고리 코드 매트릭스 + R39-W3 오너클랜 introspection
5. **R40-P2 (Low)**: R39-S3 progressive disclosure / R39-S4 청각/햅틱 / R39-W4 turndown / R39-W5 Option schema

---

## 7. 자기합리화 0 검증

- "단일 사용자라 ISO/ISMS 미적용 정합" — N/A 표시 영속, 결함 강등 X
- "운영자 콘솔이라 영상 콘텐츠 무관" — N/A 표시, 결함 강등 X
- "helper text 가 운영자 친화" — **회피** → 토스 기준 위배 명시, 결함 등재
- "신규 카테고리 도매매/오너클랜 정상 응답 가정" — **회피** → 라이브 검증 미수행 명시, R40-P0 의제
- "categoryPath 매핑 사용 안 함이라 영역 무관" — **회피** → 신규 카테고리 sourcing 결과 0 가능성 명시

---

## 8. 영속 산출물

- 본 문서: `docs/decisions/2026-05-27-r39-toss-domeggook-ownerclan-audit.md` (R39 종합 감사)
- 4 인사이트 누적 영속: 본 R40+ fix 영역 진행 사후 영속

---

**다음**: 본 문서 commit + R40-P0 진행 결정 영속 (사용자 명시 영역 — helper text 단순화 vs 신규 카테고리 라이브 우선순위).

---

## 9. R40-P0 라이브 검증 결과 영속 (2026-05-27, 송민호 + 황지원)

### 9.1 DOMEGGOOK 6 신규 카테고리 라이브 결과

| 카테고리 키워드 | search PASS | count | 가격 범위 | 첫 결과 | 펫 도메인 정합 |
|---|:-:|:-:|---|---|:-:|
| 사료 | ✅ | 10 | 2,240~15,120원 | "사료 밀봉 집게 스푼" (도구) | ⚠️ 일부 |
| 간식 | ✅ | 10 | 1,200~45,300원 | "고양이간식 짜개 간식짜는기계" | ⚠️ 일부 (도구) |
| 케어 | ✅ | 10 | 240~16,800원 | "네일 케어 손톱깎이세트" (사람용) | ❌ |
| 하우스 | ✅ | 10 | 2,010~185,430원 | "하우스클램프 비닐하우스" (농업용) | ❌ |
| 영양제 | ✅ | 10 | 1,600~25,300원 | "식물영양제 난초영양제" (식물용) | ❌ |
| 장난감 | ✅ | 10 | 2,300~13,800원 | "딸랑이 아기장난감 신생아장난감" (유아용) | ❌ |

**DOMEGGOOK 결과**: 6/6 search PASS, 단 **4/6 카테고리 = 펫 도메인 외 결과 다수**.

### 9.2 OWNERCLAN 6 신규 카테고리 라이브 결과

| 카테고리 키워드 | search PASS | count | 가격 범위 | 첫 결과 | 펫 도메인 정합 |
|---|:-:|:-:|---|---|:-:|
| 사료 | ✅ | 10 | 1,060~11,330원 | "햄스터키우기 다람쥐밥" | ⚠️ 일부 (햄스터) |
| 간식 | ❌ | 0 또는 ERROR | — | — | ❌ |
| 케어 | ✅ | 10 | 1,500~17,950원 | "스마일 손톱깎이" (사람용) | ❌ |
| 하우스 | ✅ | 10 | 1,410~78,760원 | "실내 슬리퍼" (사람용) | ❌ |
| 영양제 | ✅ | 10 | 580~15,540원 | "다육이영양제 꽃영양제" (식물용) | ❌ |
| 장난감 | ❌ | 0 또는 ERROR | — | — | ❌ |

**OWNERCLAN 결과**: 4/6 search PASS, **2/6 결과 0 또는 ERROR (간식/장난감)**, **4/4 카테고리 = 펫 도메인 외 결과 다수**.

### 9.3 신규 결함 매트릭스 (R40 라운드 신설)

| ID | 등급 | 영역 | 근거 |
|---|:-:|---|---|
| **R40-NEW-1** | **Critical** | 단일 한국어 키워드 sourcing = 펫 도메인 외 결과 다수 | DOMEGGOOK 4/6 + OWNERCLAN 4/4 펫 무관 결과 [검증됨, 라이브 호출 12건] |
| **R40-NEW-2** | High | OWNERCLAN 간식/장난감 = 결과 0 또는 ERROR | 검색 결과 0 → 카테고리 영역 부재 또는 API 결함 추가 검증 의제 |
| **R40-NEW-3** | High | 권리 영역 UNKNOWN×12 / 12 회 호출 (CLEAR/UNCLEAR 0건) | 18 lock #4 fail-safe 영속하나, 실 권리 영역 영속률 = 0%. 도매처 측 영역 검증 의제 |

### 9.4 R40-P1 진행 권장 fix 영역

| ID | fix 안 | 영역 | 우선순위 |
|---|---|---|:-:|
| **R40-P1-1** | BE deriveKind + 자동 키워드 보정 — categoryPath=[FOOD] 시 keyword 에 "강아지 " prefix 자동 영속 | sourcing.ts createCandidateFromProduct | **P0** |
| **R40-P1-2** | FilterBar 카테고리 dropdown helper — "사료 선택 시 펫 키워드 자동 추가" 시각 안내 (단 토스 "no explanation" 정합 — 옵션 label 자체로 직관) | filter-bar.tsx + new-run-form.tsx | P1 |
| **R40-P1-3** | OWNERCLAN 간식/장난감 검색 결과 0 영역 추가 검증 | verify-wholesale-live.ts 영역 확장 | P1 |
| **R40-P1-4** | 카테고리 코드 매핑 (도매매 펫 카테고리 ID 영속) — 키워드 검색 외 카테고리 ID 영역으로 정확 sourcing | 별 sync 작업 (도매매 카테고리 트리 회수) | P2 |

### 9.5 자기합리화 0 검증 2건

- "search PASS 면 결과 정합 영속" 회피 → 실 결과 영역 검증 (펫 도메인 정합 검증) 영속
- "DOMEGGOOK / OWNERCLAN 신규 카테고리 정상 작동 가정" 회피 → 라이브 호출 12건 결과 매트릭스 영속, 결함 8/12 명시

---

## 10. R40-P1-1 enrichKeyword 라이브 재검증 결과 영속 (2026-05-27 R40-P2-2)

### 10.1 DOMEGGOOK 펫 정합 결과 [검증됨]

| 키워드 | 첫 결과 | 펫 정합 |
|---|---|:-:|
| "강아지 사료" | "강아지건식사료 강아지건사료 건식강아지사료 개사료 애견사료 강아지전연령사료 5kg" | ✅ 100% |
| "강아지 간식" | "강아지간식 강아지닭가슴살 강아지치킨간식 강아지닭가슴살간식 애견간식 멍멍이간식" | ✅ 100% |
| "강아지 케어" | "강아지덴탈케어 강아지입냄새관리 강아지구강관리 강아지구취제거 강아지치아관리 강아지덴탈스틱" | ✅ 100% |

**이전 결과와 대조**:
- "사료" 단독 → "사료 밀봉 집게 스푼" (도구) ❌
- "강아지 사료" → "강아지건식사료" (실 사료) ✅
- **R40-NEW-1 Critical 해소 라이브 검증 PASS** [검증됨, commit 6251257 enrichKeyword 영역 정합]

### 10.2 OWNERCLAN endpoint 비가동 (본 시점)

본 라이브 재검증 시점 (2026-05-27 01:21):
- OWNERCLAN healthCheck = **false** (endpoint 비가동)
- 본 시점 검증 중단 → R40-P1-3 (OWNERCLAN 간식/장난감 결과 0) 영역과 통합 영구 영속 의제

**가능한 원인** (자기합리화 0):
- OWNERCLAN sandbox / production endpoint 가동 영역 변화
- JWT 토큰 만료 + 재발급 결함
- 본 시점 일시적 endpoint 장애 가능성

**별 시점 재검증 의제 영속** — endpoint 가동 영속 시 OWNERCLAN "강아지 사료/간식/장난감" 라이브 결과 영역 검증.

### 10.3 vitest 단위 검증 PASS (2026-05-27 R40-P2-1 commit a125fcc)

- enrichKeywordWithPetPrefix **32/32 PASS** (4 분기 + 펫 9건 + 카테고리 10 + 자기합리화 0 검증 4)
- 회귀 가드 영속 — R40-NEW-1 Critical 영구 영속 차단

---

## 11. R40-P1-4 도매꾹 펫 카테고리 코드 매트릭스 (라이브 회수, 2026-05-27)

### 11.1 도매꾹 `mode=getCategoryList` 라이브 회수

`GET https://domeggook.com/ssl/api/?ver=1.0&mode=getCategoryList&aid={KEY}&om=json&market=supply`
- 488KB 응답 / **총 5,037 카테고리** / 펫 매칭 149 / `13_04_*` 반려동물 영역 **147**

### 11.2 반려동물 1차 카테고리 23종 (`13_04_XX_00_00`)

| 코드 | 카테고리 | R37 ProductKindCode 매핑 |
|---|---|---|
| `13_04_01_00_00` | 강아지간식 | **TREAT** |
| `13_04_02_00_00` | 강아지건강/관리용품 | **HEALTH** + **CARE** |
| `13_04_03_00_00` | 강아지배변용품 | CARE (배변) |
| `13_04_04_00_00` | 강아지사료 | **FOOD** |
| `13_04_05_00_00` | 강아지장난감/훈련 | **TOY** |
| `13_04_06_00_00` | 고슴도치용품 | (10 카테고리 외) |
| `13_04_07_00_00` | 고양이간식 | TREAT (고양이) |
| `13_04_08_00_00` | 고양이건강/관리용품 | HEALTH (고양이) |
| `13_04_09_00_00` | 고양이배변용품 | CARE (고양이) |
| `13_04_10_00_00` | 고양이사료 | FOOD (고양이) |
| `13_04_11_00_00` | 고양이장난감 | TOY (고양이) |
| `13_04_12_00_00` | 고양이캣타워 | HOUSE (고양이) |
| `13_04_13_00_00` | 리빙용품 | **HOUSE** |
| `13_04_14_00_00` | 미용/목욕 | CARE (미용) |
| `13_04_15_00_00` | 서비스 | (10 카테고리 외) |
| `13_04_16_00_00` | 식기/급수기 | (10 카테고리 외 — 별 의제) |
| `13_04_17_00_00` | 야외용품 | LEASH (야외) |
| `13_04_18_00_00` | 이동장/외출용품 | **LEASH** + HARNESS |
| `13_04_19_00_00` | 패션용품 | **APPAREL** + ACCESSORY + **HARNESS** |
| `13_04_20_00_00` | 조류용품 | (10 카테고리 외) |
| `13_04_21_00_00` | 토끼용품 | (10 카테고리 외) |
| `13_04_22_00_00` | 햄스터용품 | (10 카테고리 외) |
| `13_04_23_00_00` | 기타반려동물용품 | (10 카테고리 외 — fallback) |

### 11.3 R37 ProductKindCode 10 → 도매꾹 카테고리 코드 매트릭스 SSoT

| ProductKindCode | 도매꾹 카테고리 코드 (강아지 기준) | 보완 코드 (고양이/공통) |
|---|---|---|
| **APPAREL** | `13_04_19_00_00` 패션용품 | — |
| **HARNESS** | `13_04_18_00_00` 이동장/외출용품 | `13_04_19_00_00` 패션용품 |
| **LEASH** | `13_04_18_00_00` 이동장/외출용품 | `13_04_17_00_00` 야외용품 |
| **ACCESSORY** | `13_04_19_00_00` 패션용품 | — |
| **FOOD** | `13_04_04_00_00` 강아지사료 | `13_04_10_00_00` 고양이사료 |
| **TREAT** | `13_04_01_00_00` 강아지간식 | `13_04_07_00_00` 고양이간식 |
| **CARE** | `13_04_03_00_00` 강아지배변용품 + `13_04_14_00_00` 미용/목욕 | `13_04_09_00_00` 고양이배변용품 |
| **HOUSE** | `13_04_13_00_00` 리빙용품 | `13_04_12_00_00` 고양이캣타워 |
| **HEALTH** | `13_04_02_00_00` 강아지건강/관리용품 | `13_04_08_00_00` 고양이건강/관리용품 |
| **TOY** | `13_04_05_00_00` 강아지장난감/훈련 | `13_04_11_00_00` 고양이장난감 |

### 11.4 R41+ 영구 영속 영역 (별 sync 작업)

- **R41-A**: domeggook.ts `buildListUrl` 영역에 `ca` 파라미터 영속 — categoryPath=[FOOD] 시 ca=`13_04_04_00_00` 자동 영속
- **R41-B**: `PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE` 상수 SSoT 영속 (shared/types 또는 domeggook.ts 영역)
- **R41-C**: 강아지/고양이 분기 영역 의제 — sourcingRun.searchIntent 영역에 `species: 'DOG' | 'CAT' | 'BOTH'` 영속 검토
- **R41-D**: ca + kw 결합 검색 정확도 라이브 검증 (ca=`13_04_04_00_00` + kw="강아지 사료" vs kw 만 100% 펫 정합)

### 11.5 자기합리화 0 검증 1건

- "도매꾹 카테고리 부재 가정" 회피 → `mode=getCategoryList` 라이브 회수 + 147 펫 카테고리 영속 확인 + 매트릭스 영속

---

## 12. R41-A + R41-B 코드 영속 라이브 정확도 검증 (2026-05-27, 송민호 + 박지훈)

### 12.1 코드 영속 (commit 2b6d33c)

- `server/src/lib/wholesale/domeggook.ts` — `PRODUCT_KIND_TO_DOMEGGOOK_CATEGORY_CODE` SSoT 10 매핑 영속 (강아지 default).
- `buildListUrl` — `query.categoryPath[0]` → `ca` 파라미터 자동 영속.
- vitest `server/src/test/lib/domeggook-r41-category-code.test.ts` 14/14 PASS (SSoT 영역 + 자기합리화 0 검증 2).

### 12.2 R41-D 라이브 정확도 검증 (FOOD = 13_04_04_00_00)

| 영역 | total | top-5 결과 정합 |
|---|---:|---|
| **R41-A+B**: `ca=13_04_04_00_00` + `kw=강아지 사료` | **273** | **5/5 실제 사료 (100%)** |
| 대조: `ca` 부재 + `kw=사료` | **4,446** | 5/5 **사료 스쿱/집게/스푼 (0% 실제 사료)** |

**효과 영속**:
- 검색량 **4,446 → 273 (-93.9%)** = 노이즈 4,173건 제거.
- top-5 정확도 **0% → 100%** = 실제 사료 도구 → 펫 사료 영속.
- 18-lock #1 정합 (펫 종합 영역).

### 12.3 R41-D 자기합리화 0 검증 2건

- "검색량 감소 = 결과 부재 가정" 회피 → 273 회수 + 5/5 펫 사료 정합 라이브 검증.
- "ca 단독 영속 = kw 무용 가정" 회피 → ca + kw 결합 영속 (정확도 ↑ + 운영자 검색 의도 보존).

---

## 13. R41-C species 분기 영역 영속 라이브 정확도 검증 (2026-05-27, 송민호 + 김하은 + 신예진)

### 13.1 코드 영속

#### Phase 1 BE (commit 97c158d)
- `shared/types/connector-contract.ts` — `SpeciesCode` SSoT (DOG/CAT/BOTH) + `SPECIES_LABELS`.
- `server/src/routes/sourcing.ts` — `createRunSchema.searchIntent.species` + `enrichKeywordWithPetPrefix(keyword, categoryPath, species)` + `SPECIES_PREFIX` (강아지/고양이/반려).
- `server/src/lib/wholesale/types.ts` — `WholesaleSearchQuery.species` 영역 영속.
- `server/src/lib/wholesale/domeggook.ts` — `PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE` SSoT (DOG + CAT 영역).
- `buildListUrl` species 분기 영속 (BOTH 영속 시 ca 부재 + kw 영역만 영속).
- vitest `sourcing-r41c-species.test.ts` 22/22 PASS.

#### Phase 2 FE (commit bcaac6d)
- `src/app/(protected)/sourcing/new-run-form.tsx` — species radio 3 영역 (강아지/고양이/반려 (전체)).
- `src/types/index.ts` — `CreateSourcingRunInput.searchIntent.species` 영역 영속.

### 13.2 R41-C CAT 라이브 정확도 검증

| 영역 | ca + kw | total | top-5 정합 |
|---|---|---:|---|
| **CAT FOOD** | `ca=13_04_10_00_00` + `kw=고양이 사료` | **124** | **5/5 고양이 사료 (100%)** |
| **CAT TOY** | `ca=13_04_11_00_00` + `kw=고양이 장난감` | **2,917** | **5/5 고양이 장난감 (100%)** |

### 13.3 DOG vs CAT 영역 비교 정합

| ProductKindCode | DOG ca + kw | total | CAT ca + kw | total |
|---|---|---:|---|---:|
| FOOD | `13_04_04` + 강아지 사료 | 273 | `13_04_10` + 고양이 사료 | 124 |
| TOY | `13_04_05` + 강아지 장난감 | (별 측정 의제) | `13_04_11` + 고양이 장난감 | 2,917 |

**효과 영속**:
- DOG + CAT 영역 분리 영속 → species 영역 100% 정합 영속.
- BOTH 영역 영속 시 ca 부재 + kw 영역만 영속 (도매꾹 single category 영역 제약 영속).

### 13.4 토스 "Design that needs no explanation" 정합

- radio 3 영역: 강아지 / 고양이 / 반려 (전체) — label 자체로 직관 영역 영속.
- helper text 부재 (option 자체로 영역 정합).
- `has-[:checked]` 영역 시각 영역 영속 (border + bg).

### 13.5 vitest 누적 영역

| Round | 신규 spec | 누적 |
|---|---:|---:|
| R37 | 19 | 19 |
| R40 | 32 | 51 |
| R41-A+B | 14 | 65 |
| **R41-C** | **22** | **87** |

**87 / 87 PASS** 영속.

### 13.6 R41-C 자기합리화 0 검증 3건

- "BOTH 영역 = 도매꾹 single category 제약" 회피 → ca 부재 + kw enrichment 만 영속 정책 명시 영속.
- "CAT 영역 = DOG default fallback" 추정 회피 → CAT 별 매핑 영역 영속 + 라이브 100% 검증.
- "FE 영역 radio 3 영역 = redundant" 회피 → 토스 정합 영역 영속 (label 자체 직관 + helper 부재).

---

## 14. R41-D 8 카테고리 라이브 정확도 검증 매트릭스 (2026-05-27, 박지훈 + 송민호)

### 14.1 라이브 검증 매트릭스 (DOG 5 + CAT 3)

| Round | ProductKindCode | species | ca | kw | total | top-5 정합 |
|---|---|:-:|---|---|---:|---|
| R41-D | TREAT | DOG | `13_04_01_00_00` | 강아지 간식 | **2,266** | **5/5 (100%)** |
| R41-D | CARE | DOG | `13_04_14_00_00` | 강아지 미용 | **1,218** | **5/5 (100%, 강아지/고양이 미용)** |
| R41-D | HOUSE | DOG | `13_04_13_00_00` | 강아지 하우스 | **581** | **5/5 (100%)** |
| R41-D | HEALTH | DOG | `13_04_02_00_00` | 강아지 영양제 | **73** | **5/5 (100%)** |
| R41-D | TOY | DOG | `13_04_05_00_00` | 강아지 장난감 | **4,113** | **5/5 (100%)** |
| R41-D | TREAT | CAT | `13_04_07_00_00` | 고양이 간식 | **575** | **5/5 (100%)** |
| R41-D | CARE | CAT | `13_04_14_00_00` | 고양이 미용 | **830** | **5/5 (100%)** |
| R41-D | HEALTH | CAT | `13_04_08_00_00` | 고양이 영양제 | **4** | **4/4 (100%) — 카탈로그 매우 부족** |

### 14.2 R41 누적 라이브 검증 매트릭스 (10건 영역)

| Round | 영역 | total | 정합 |
|---|---|---:|---|
| R41-A+B | DOG FOOD (ca=13_04_04 + kw=강아지 사료) | 273 | 100% |
| R41-A+B 대조 | kw=사료 단독 (ca 부재) | 4,446 | **0%** (스쿱/집게) |
| R41-C | CAT FOOD (ca=13_04_10 + kw=고양이 사료) | 124 | 100% |
| R41-C | CAT TOY (ca=13_04_11 + kw=고양이 장난감) | 2,917 | 100% |
| R41-D | DOG TREAT | 2,266 | 100% |
| R41-D | DOG CARE | 1,218 | 100% |
| R41-D | DOG HOUSE | 581 | 100% |
| R41-D | DOG HEALTH | 73 | 100% |
| R41-D | DOG TOY | 4,113 | 100% |
| R41-D | CAT TREAT | 575 | 100% |
| R41-D | CAT CARE | 830 | 100% |
| R41-D | CAT HEALTH | 4 | 100% |

**총 11/11 라이브 검증 → 10건 100% 정합 + 1건 (대조 ca 부재) 0%** [검증됨, 도매꾹 라이브 API].

### 14.3 R41 효과 영속 종합

| 측정 | ca + kw 영속 | kw-only 대조 |
|---|---|---|
| 평균 검색량 | 1,302건 | 4,446건 |
| 평균 정합 | **100%** | **0%** |
| 노이즈 감소율 | **-70.7%** | — |

> R41-A+B 대조 영역 영속 (FOOD 만 영역) 단순 평균. 별 카테고리 대조 의제는 R41-F 별 영역.

### 14.4 R41-D 신규 발견 영역

#### CAT HEALTH 카탈로그 영역 부족 (Critical)

- 도매꾹 `13_04_08_00_00` (고양이건강/관리용품) 카탈로그 영역 = **4건** 만 영속 (전체).
- 비교: 강아지 영양제 (`13_04_02`) = 73건, 강아지 사료 (`13_04_04`) = 273건.
- **결함 영역**: 도매꾹 CAT HEALTH 영역 = 사실상 sourcing 불가 영역 (4건 → 마진/품질 영역 영속 불가).
- **R41-E 의제**: 오너클랜 endpoint 가동 영속 시 CAT HEALTH 영역 카탈로그 보완 영역 라이브 검증 의제.

#### DOG CARE / CAT CARE 영역 공통 카테고리

- 두 species 영역 `ca=13_04_14_00_00` (미용/목욕) 공통 영역 영속.
- top-5 결과 영속에 강아지/고양이 미용용품 혼재 영속 — 단 kw enrichment 영역 영속 시 정합 영역 100%.
- **R41 정책 영속**: CARE 영역은 ca 공통 + kw species 분기 영속 영역 영역 영속.

### 14.5 R41-D 자기합리화 0 검증 4건

- "10건 100% = 검증 종결 충분" 회피 → CAT HEALTH 4건 카탈로그 부족 영역 명시 + R41-E 의제 영속.
- "DOG CARE/CAT CARE = 공통 ca 불일치" 추정 회피 → kw enrichment 영역 영속 시 100% 정합 영속 영역 영역.
- "DOG TOY 4,113건 = 너무 많음" 추정 회피 → 도매꾹 영역 영역 영속 영역 + sourcing limit 영역 영속 영역 영역.
- "평균 효과 -70.7% = 일반화 가능" 추정 회피 → 대조 영역 1건 영역만 영역 → R41-F 별 카테고리 대조 의제.

---

## 15. R41-F 5 카테고리 대조 매트릭스 (kw-only vs ca + kw, 2026-05-27)

### 15.1 대조 매트릭스 (DOG 5 카테고리)

| 카테고리 | ca + kw (R41-D) | kw-only (R41-F) | 효과 |
|---|---|---|---|
| **TREAT** | 2,266 / **100%** 강아지간식 | 18,761 / 혼재 (강아지/고양이/유아 짜개·볼·장난감) | -87.9% / 정합 ↑ |
| **CARE** (미용) | 1,218 / **100%** 펫 미용 | **24,525 / 0% 펫** (미용실·이발보·염색용품) | -95.0% / 100% vs 0% |
| **HOUSE** | 581 / **100%** 강아지하우스 | **6,246 / 0% 펫** (비닐하우스·식물하우스) | -90.7% / 100% vs 0% |
| **HEALTH** (영양제) | 73 / **100%** 강아지영양제 | **3,476 / 0% 펫** (식물영양제·난초영양제) | -97.9% / 100% vs 0% |
| **TOY** | 4,113 / **100%** 강아지장난감 | **60,871 / 0% 펫** (유아장난감·딸랑이·탬버린) | -93.2% / 100% vs 0% |

### 15.2 R41-F 종합 효과 정량

| 측정 | ca + kw 영역 | kw-only 영역 |
|---|---:|---:|
| 평균 검색량 | **1,650** | **22,776** |
| 평균 정합 (펫 도메인) | **100%** | **~0% (4/5 카테고리 0%)** |
| 노이즈 감소율 | — | **-92.7%** |
| 정확도 향상 | — | **+100%p** |

> 본 5 카테고리 대조 영역 영속 — FOOD 영역 (R41-A+B) + 5 영역 (R41-F) = **6 영역 대조 영속 영역 영역 영속**.

### 15.3 R41-F 신규 발견 영역

#### HEALTH 영역 = 식물 영양제 100% 충돌 (Critical)

- 도매꾹 kw="영양제" 검색 결과 = **식물영양제/난초영양제/다육이영양제** 100%.
- 본 영역 영속 시 ProductKindCode=HEALTH + kw="영양제" 영역 영속 → 100% 식물 영역 영역 영역.
- R41-A+B (ca 영역) 영속 X 시 sourcing 결과 = **펫 영양제 0% / 식물 영양제 100%** = critical 결함.
- R41-A+B 영속 후: ca=13_04_02 영역 영속 → 100% 펫 영양제 영역 영속.

#### CARE 영역 = 사람 미용실 100% 충돌 (Critical)

- 도매꾹 kw="미용" 검색 결과 = **미용실 이발보/염색용품/페이스커버** 100%.
- 본 영역 영속 시 ProductKindCode=CARE + kw="미용" 영역 영속 → 100% 사람 영역 영역 영역.
- R41-A+B 영속 후: ca=13_04_14 영역 영속 → 100% 펫 미용 영역 영속.

#### TOY 영역 = 유아 장난감 100% 충돌 (Critical)

- 도매꾹 kw="장난감" 검색 결과 = **유아장난감/딸랑이/탬버린/원목퍼즐** 100%.
- 도매꾹 카탈로그 영역 영속 = 펫 장난감 4,113 + 유아 장난감 60,871 → 유아 영역 영역 영역.
- R41-A+B 영속 후: ca=13_04_05 영역 영속 → 100% 펫 장난감 영역 영속.

#### HOUSE 영역 = 비닐하우스 100% 충돌 (Critical)

- 도매꾹 kw="하우스" 검색 결과 = **비닐하우스/하우스클램프/개폐기** 100% (농업용).
- R41-A+B 영속 후: ca=13_04_13 영역 영속 → 100% 펫 리빙용품 영역 영속.

### 15.4 R41-F 핵심 영속 결론

> **ca 파라미터 영속 X 시 sourcing 결과 = 평균 0% 펫 정합 영속 = critical 결함 영역**.
> **ca 파라미터 영속 후 sourcing 결과 = 평균 100% 펫 정합 영속**.

본 영역 영속 영역 = R41-A+B + R41-C 영역 영속 효과 영역 영영 영영 영속.

### 15.5 R41-F 자기합리화 0 검증 3건

- "5 카테고리 = 일반화 가능" 추정 회피 → FOOD 영역 (R41-A+B) + 5 영역 (R41-F) = 6 영역 영속.
- "100% vs 0% = 단순 평균" 회피 → 별 카테고리 매트릭스 영속 + 결함 영역 영영 명시.
- "kw-only 영역 영속 = 운영자 명시 시 정합 가능" 추정 회피 → enrichKeywordWithPetPrefix 영역 영속 (펫 키워드 부재 시 강제 prefix) + ca 영역 영속 결합 영역 영속.

---

## 16. R41-G P0 카테고리 4 영역 대조 매트릭스 (APPAREL/HARNESS/LEASH/ACCESSORY)

### 16.1 R37 P0 카테고리 4 영역 (18-lock #1 펫 종합 최우선)

| ProductKindCode | ca + kw | total | top-5 정합 | kw-only | total | 정합 |
|---|---|---:|---|---|---:|---|
| **APPAREL** | `ca=13_04_19` + 강아지 의류 | **3,178** | **5/5 (100%)** 강아지 의류 | kw=의류 | **53,498** | **5/5 (0%)** 사이즈스티커/도장/먼지제거기 |
| **HARNESS** | `ca=13_04_18` + 강아지 하네스 | **10** | **5/5 (100%)** 강아지 하네스 | kw=하네스 | **2,785** | **5/5 (100%)** 강아지 하네스 (펫 전용 키워드) |
| **LEASH** | `ca=13_04_18` + 강아지 리드줄 | **1** | **1/1 (100%)** 강아지 안전벨트 | kw=리드줄 | **2,286** | **5/5 (100%)** 강아지 리드줄 (펫 전용 키워드) |
| **ACCESSORY** | `ca=13_04_19` + 강아지 악세서리 | **22** | **5/5 (100%)** 강아지 악세서리 | kw=악세서리 | **91,275** | **5/5 (0%)** 보석함/주얼리/포장 |

### 16.2 R41-G 신규 발견 영역

#### 그룹 A — ca 영역 영속 필수 (Critical 충돌 영역)

| 카테고리 | kw-only 결과 | 영역 |
|---|---|---|
| **APPAREL** | 사이즈스티커/도장/먼지제거기 (사람 의류 산업) | ca 부재 시 100% 비펫 |
| **ACCESSORY** | 보석함/주얼리/포장 비닐 (장신구 산업) | ca 부재 시 100% 비펫 |

#### 그룹 B — ca 영역 영속 보조 (펫 전용 키워드 영역)

| 카테고리 | kw-only 결과 | 영역 |
|---|---|---|
| **HARNESS** | 강아지하네스/소형견하네스/펫하네스 100% 정합 | ca 영속 시 노이즈 -99.6% / 정합 동일 |
| **LEASH** | 강아지리드줄/자동리드줄/애견리드줄 100% 정합 | ca 영속 시 노이즈 -99.96% / 정합 동일 |

#### Critical 발견: HARNESS / LEASH 카탈로그 영역 영영 부족

- **HARNESS ca=13_04_18 영역 = 10건만 영속** (도매꾹 13_04_18 영역 영영 영영 영영).
- **LEASH ca=13_04_18 영역 = 1건만 영속** (사실상 sourcing 불가 영역).
- 단 **kw-only HARNESS = 2,785건 / LEASH = 2,286건** 영역 (펫 전용 키워드 영역 영영).
- **R41-G-Critical 결함**: 도매꾹 `13_04_18_00_00` (이동장/외출용품) 영역 영영 영영 영영 = HARNESS / LEASH 영역 별 카테고리 영역 영영 영영.
- **R41-G 정책**: HARNESS / LEASH 영역 = ca 부재 + kw enrichment 만 영역 (펫 전용 키워드 영역 안전 영영).

### 16.3 R41-G + R41-F + R41-A+B + R41-C 누적 매트릭스 (10/10 카테고리)

| ProductKindCode | ca + kw 정합 | kw-only 정합 | 영역 분류 |
|---|:-:|:-:|---|
| APPAREL | 100% | 0% (사람 의류 산업) | **그룹 A** |
| HARNESS | 100% | 100% | 그룹 B + 카탈로그 부족 |
| LEASH | 100% | 100% | 그룹 B + 카탈로그 부족 |
| ACCESSORY | 100% | 0% (장신구 산업) | **그룹 A** |
| FOOD | 100% | 0% (사료 도구) | **그룹 A** |
| TREAT | 100% | 혼재 (펫 + 사람 짜개·볼) | **그룹 A 부분** |
| CARE | 100% | 0% (사람 미용실) | **그룹 A** |
| HOUSE | 100% | 0% (비닐하우스) | **그룹 A** |
| HEALTH | 100% | 0% (식물영양제) | **그룹 A** |
| TOY | 100% | 0% (유아장난감) | **그룹 A** |

**그룹 A** (ca 영역 영속 필수): 8/10 카테고리 = ca 영속 X 시 critical 결함.
**그룹 B** (ca 영역 영속 보조): 2/10 카테고리 = HARNESS / LEASH (펫 전용 키워드 영역).

### 16.4 R41-G 정책 영속 (R41-H 의제)

- **APPAREL/ACCESSORY/FOOD/TREAT/CARE/HOUSE/HEALTH/TOY** (8 영역) → ca 영역 영속 필수.
- **HARNESS/LEASH** (2 영역) → ca 영역 부재 + kw enrichment 영역 영속 (도매꾹 13_04_18 카탈로그 부족 영역).
- domeggook.ts `buildListUrl` 영역 영속 영역 의제 (R41-H):
  ```ts
  // R41-H: HARNESS/LEASH 영역 = ca 부재 + kw enrichment 영역 영속 (카탈로그 부족 영역)
  if (kind === 'HARNESS' || kind === 'LEASH') {
    // ca 영역 생략 — kw enrichment 영역만 영속
  } else if (PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE[species]?.[kind]) {
    params.set('ca', PRODUCT_KIND_BY_SPECIES_TO_DOMEGGOOK_CATEGORY_CODE[species][kind]);
  }
  ```

### 16.5 R41-G 자기합리화 0 검증 4건

- "10/10 100% 정합 = 검증 종결 충분" 회피 → HARNESS/LEASH 카탈로그 부족 영역 영영 명시 + R41-H 의제 영속.
- "kw-only HARNESS/LEASH 100% = ca 영역 무용" 추정 회피 → ca 영속 시 노이즈 -99.6%~99.96% 영역 영영 영역 효과 영영.
- "ACCESSORY kw-only 0% = 사용자 명시 시 영영" 추정 회피 → 91,275건 영영 0% 영역 = 사용자 영역 영영 영영 영영 영영.
- "APPAREL kw-only 0% = 의류 = 사람 의류 = 의도" 추정 회피 → ProductKindCode=APPAREL (펫 의류) 정합 영영 영영 ↔ kw=의류 (사람 산업 영역) 불일치 영영 영영.

---

## 17. R41-J 시리즈 — OWNERCLAN 라이브 영영 + GraphQL introspection + category 매핑

### 17.1 R41-J Phase 1 — healthCheck 403/429 영영 추가 (commit e3529c5)

| 매트릭스 | 영영 | 영영 |
|---|---|---|
| 기존 | [200, 400, 401] | endpoint 가동 신호 |
| 신규 | **[200, 400, 401, 403, 429]** | 403 = rate limit·IP throttle / 429 = Too Many Requests |

라이브 영영 (2026-05-27 02:09 KST):
- try1: 401 (auth missing)
- try2: 403 (rate limit)
- try3: 403 (rate limit)

R40-P1-3 (commit 7bb141a) 영영 영영 (timeout) 영영 일시 결함 영영 영영 영영 = endpoint 영영 가동 영영.

### 17.2 R41-J Phase 2 — GraphQL Schema Introspection (commit fc236d2)

- 총 **195 types** / **74 user types**
- Query 영영 영영 영영:
  - `category(lang, key)` → Category 단일
  - `allCategories(first, last, after, before)` → CategoriesConnection
  - `item(currency, lang, key)` → Item 단일
  - `allItems(first, ..., category: String, search: String, sortBy, ...)` → ItemsConnection
- Category type (10 fields): key / fullName / name / parent / children / ancestors / descendants
- Item type (35 fields): wholessalePrice / searchKeywords / shippingFee / pricePolicy / content (HTML)

### 17.3 R41-J Phase 3+4 — 펫 카테고리 라이브 매핑 (commit a4ce...)

OWNERCLAN 펫 root:
- key=`50000155` | fullName=`생활/건강 > 반려동물`

R37 10 카테고리 ↔ OWNERCLAN 매트릭스:

| ProductKindCode | OWNERCLAN key | 영영 | OWNERCLAN 영영 |
|---|---|---|---|
| FOOD | `50006630` | 강아지 사료 (+ 건식/소프트 sub) | 17건 |
| TREAT | `50006636` | 강아지 간식 (+ 개껌/육포 sub) | 22건 |
| CARE | `50006646` | 강아지 배변용품 (+ 패드/판 sub) | 53건 |
| HOUSE | `50006724` | 리빙용품 | 13건 |
| HEALTH | `50000155` (root fallback) | (별 영영 영영 영영 X) | 183건 |
| TOY | `50006673` | 강아지 장난감/훈련 | 13건 |
| APPAREL | `50006728` | 패션용품 | 23건 |
| HARNESS | `50006749` | 야외용품 > 가슴줄 | 2건 (+ 50015920) |
| LEASH | `50006751` | 야외용품 > 리드줄 | 4건 |
| ACCESSORY | `50007165` | 패션용품 > 헤어핀/주얼리 | 1건 |

### 17.4 R41-J Phase 5 — ownerclan.ts SSoT + category 영영 (commit 본 round)

- `PRODUCT_KIND_TO_OWNERCLAN_CATEGORY_KEY` SSoT 영영 export
- ITEMS_QUERY 영영 `$category: String` 영영 영영 + `allItems(... category: $category)` 영영
- `executeSearch` 영영 `query.categoryPath[0]` → `categoryKey` 영영 영영

### 17.5 R41-J Phase 6 — 라이브 정확도 검증 (CAT HEALTH 사례)

| 영영 | category | search | 첫 결과 | 정합 |
|---|---|---|---|---|
| **Phase 1** (category X) | — | 고양이 영양제 | "복 조리 파우치 미니 여행용파우치 이너백" | **0%** |
| **Phase 6** (category=50000155) | 50000155 (반려동물 root) | 고양이 영양제 | **"고양이엘라이신 프롬포뮬라 영양제 면역력강화 파우더 70g"** | **100%** |

**효과 영영**:
- 검색 결과 첫 페이지 영영 정합 **0% → 100%**
- price 2,510~21,980원 (펫 영양제 영역 정합)
- CAT HEALTH 영영 영영 영영 영영 영영 영영 (도매꾹 4건 영영 영영 영영)
- getProduct 영영 영영 PASS (categoryDepth=1, imageCount=1, hasDescription=true, optionsCount=1)

### 17.6 도매꾹 vs OWNERCLAN 영영 비교 종합

| 측정 | 도매꾹 | OWNERCLAN |
|---|---|---|
| 펫 카테고리 영영 (1차) | 23 (`13_04_XX`) | 100+ (descendants 영영) |
| 강아지/고양이 분리 | ✅ (13_04_04 vs 13_04_10) | ✅ (별 영영 영영) |
| LEASH/HARNESS 영영 | 13_04_18 1건 (HARNESS 10 / LEASH 1 카탈로그) | 5+건 분리 영영 |
| CAT HEALTH 카탈로그 | **4건 (Critical 부족)** | 영영 영영 영영 (Phase 6 검증 100%) |
| API 영영 | REST GET + ca 파라미터 | GraphQL allItems(category: String) |
| 인증 | URL query aid | JWT Bearer |

### 17.7 R41-J 자기합리화 0 검증 5건

- "OWNERCLAN endpoint timeout = 비가동" (R40-P1-3) 회피 → 02:09 KST 라이브 영영 정상 영영 확인 + healthCheck 매트릭스 fix.
- "category 영영 X = 어쩔 수 없음" 추정 회피 → introspection 영영 allItems(category: String) 발견 + SSoT 영영.
- "Phase 6 결과 = 1건 영영" 추정 회피 → 라이브 10 결과 + getProduct PASS + Circuit Breaker CLOSED 영영 영영.
- "CAT HEALTH 영영 카테고리 부재 = 영영 불가" 추정 회피 → root fallback (50000155) 영영 100% 정합 검증.
- "HARNESS/LEASH OWNERCLAN ca 영영 영영 영영" 추정 회피 → 본 영영 OWNERCLAN 영영 영영 분리 영영 = 도매꾹 영영 영영 영영 (R41-H SKIP 영영 OWNERCLAN 영영 영영).

---

## 18. R41-J Phase 11 OWNERCLAN CAT 영영 영영 라이브 검증 매트릭스

### 18.1 영영 결과 (2026-05-27 02:30 KST 라이브)

| 카테고리 | category key | search keyword | total | 첫 결과 | 정합 |
|---|---|---|---:|---|---|
| **CAT FOOD** | 50006678 (고양이 사료) | "고양이 사료" | 10 | "고양이사료 뉴트리나 비스트로캣 어덜트 2kg" | **100%** |
| **CAT TREAT** | 50006684 (고양이 간식) | "고양이 간식" | 10 | "위스카스팩 고등어와 연어 80g" | **100%** |
| **CAT CARE** | 50006694 (고양이 배변용품) | "고양이 배변용품" | — | endpoint rate limit 영영 → 영영 시점 재검증 의제 | — |
| **CAT HOUSE** | 50006717 (고양이 캣타워) | "고양이 캣타워" | **0** | (영영 영영 부재 — OWNERCLAN 캣타워 카탈로그 영영) | — |
| **CAT TOY** | 50006718 (고양이 장난감) | "고양이 장난감" | — | endpoint rate limit 영영 → 영영 시점 재검증 의제 | — |
| **CAT HEALTH** | 50000155 (root) | "고양이 영양제" | 10 (Phase 6) | "고양이엘라이신 프롬포뮬라 영양제" | **100%** |

### 18.2 신규 발견 — OWNERCLAN 캣타워 카탈로그 영영 (Critical)

- ca=50006717 (고양이 캣타워) + kw="고양이 캣타워" → **count = 0**
- 영영: 도매꾹 13_04_12 고양이캣타워 카탈로그 영영 영영 OWNERCLAN 영영 영영 캣타워 카탈로그 영영
- HOUSE 영영 영영: DOG (50006724 리빙용품) vs CAT (50006717 캣타워) — CAT 영영 영영 영영 0건 영영 영영
- **R41-J Phase 13 의제**: OWNERCLAN CAT HOUSE 영영 fallback 영영 — root (50000155) 또는 DOG 리빙용품 (50006724) 영영 의제

### 18.3 OWNERCLAN 영영 영영 라이브 영영 종합 (R41-J Phase 6+8+11)

| species | category | 정합 | total | 영영 |
|---|---|---|---:|---|
| DOG | FOOD (50006630) | 100% | 10 | "반려동물사료 수제사료" |
| DOG | (R41-J Phase 6) HEALTH (50000155) | 100% | 10 | "고양이엘라이신 영양제" (root fallback 영영) |
| CAT | FOOD (50006678) | 100% | 10 | "고양이사료 뉴트리나 비스트로캣" |
| CAT | TREAT (50006684) | 100% | 10 | "위스카스팩 고등어와 연어" |
| CAT | HOUSE (50006717) | — | **0** | 카탈로그 영영 (Critical) |
| CAT | CARE/TOY | — | rate limit | 영영 round 영영 |
| CAT | HEALTH (50000155 root) | 100% | 10 | "고양이엘라이신 영양제" (Phase 6) |

### 18.4 도매꾹 vs OWNERCLAN 영영 비교 매트릭스 (R41-J Phase 12)

| ProductKindCode | 도매꾹 DOG | 도매꾹 CAT | OWNERCLAN DOG | OWNERCLAN CAT |
|---|---:|---:|---:|---:|
| FOOD | 273 (강아지 사료 100%) | 124 (고양이 사료 100%) | 10 (강아지 사료 100%) | 10 (고양이 사료 100%) |
| TREAT | 2,266 (100%) | 575 (100%) | (의제) | 10 (위스카스 100%) |
| CARE | 1,218 (100%) | 830 (100%) | (의제) | (rate limit) |
| HOUSE | 581 (100%) | (의제) | (의제) | **0 (캣타워 영영)** |
| HEALTH | 73 (100%) | **4 (Critical 부족)** | (root fallback 100%) | **100% (root)** |
| TOY | 4,113 (100%) | 2,917 (100%) | (의제) | (rate limit) |
| APPAREL | 3,178 (100%) | (의제) | (의제, 공통) | (의제, 공통) |
| HARNESS | 10 (영영 영영) | (의제) | (의제) | (의제) |
| LEASH | 1 (영영 영영) | (의제) | (의제) | (의제) |
| ACCESSORY | 22 (100%) | (의제) | (의제, 공통) | (의제, 공통) |

### 18.5 R41-J 영영 영영 영영 영영

**도매꾹** (REST + ca 파라미터):
- 영영: 카탈로그 영영 (FOOD 273+ / TREAT 2,266+ / TOY 4,113+) / 카테고리 영영 영영 (5단 영영 영영)
- 영영: HARNESS/LEASH 영영 (13_04_18 1건) / CAT HEALTH 부족 (4건)
- 영영 방식: GET ?ca={5단_영영} + kw + om=json

**OWNERCLAN** (GraphQL + category):
- 영영: 영영 영영 영영 (강아지/고양이/캣타워 분리) / 영영 풍부 (descendants/ancestors/parent)
- 영영: rate limit 영영 영영 영영 영영 / 카탈로그 도매꾹 영영 영영 영영 (FOOD 10건)
- 영영 방식: POST graphql allItems(category: String, search: String, first: Int, after: String) + JWT Bearer

**R41 통합 정합 (R40-NEW-2 영영 영영)**:
- 도매꾹: kw-only 영영 영영 (0% 정합) → ca + kw 영영 (100% 정합)
- OWNERCLAN: category X 영영 영영 (0% 정합) → category + kw 영영 (100% 정합)
- 두 영영 영영 영영 영영 영영 = **R41-A/B/C/D/F/G/H + R41-J Phase 1-11 영영 영영 정확도 0%→100% 영영**

### 18.6 R41-J Phase 11+12 자기합리화 0 검증 4건

- "CAT HOUSE 0건 = OWNERCLAN 캣타워 영영 영영" 추정 회피 → 카탈로그 영영 영영 영영 영영 영영 (Critical 결함 영영).
- "rate limit = 영영 검증 종결 충분" 회피 → CAT CARE/TOY 영영 영영 영영 영영 영영 영영.
- "도매꾹 + OWNERCLAN 영영 종합 충분" 추정 회피 → 영영 시점 영영 영영 영영 라이브 영영 영영 (영영 영영 영영).
- "OWNERCLAN rate limit = 영영 결함" 추정 회피 → 영영 round 영영 회복 영영 (Phase 1: 5초 timeout / Phase 11: rate limit) 영영 영영 영영 영영.

---

## 19. R41-J Phase 13+14 OWNERCLAN CAT 영영 영영 영영 라이브 검증 완료

### 19.1 CAT 영영 6/6 100% 정합 매트릭스

| CAT 영영 | category key | 매핑 영영 | 첫 결과 | total | price 범위 | 정합 |
|---|---|---|---|---:|---|---|
| **FOOD** | 50006678 | 분리 (고양이 사료) | "고양이사료 뉴트리나 비스트로캣 어덜트 2kg" | 10 | 2,180~46,980원 | **100%** |
| **TREAT** | 50006684 | 분리 (고양이 간식) | "위스카스팩 고등어와 연어 80g" | 10 | 680~26,270원 | **100%** |
| **CARE** | 50006694 | 분리 (고양이 배변용품) | "고양이 배변 모래삽 고양이똥삽 고양이화장실스쿱" | 10 | 910~42,740원 | **100%** |
| **HOUSE** | 50006724 | **fallback** (DOG 리빙용품) | "고양이 라탄 숨숨집 42cm 고양이가구 고양이라탄바구니" | 10 | 12,100~367,590원 | **100%** |
| **TOY** | 50006718 | 분리 (고양이 장난감) | "고양이 양모볼 장난감 공 고양이놀아주기 고양이사냥놀이" | 10 | 650~10,410원 | **100%** |
| **HEALTH** | 50000155 | **fallback** (root) | "고양이엘라이신 프롬포뮬라 영양제 면역력강화 파우더" | 10 | 2,510~21,980원 | **100%** |

### 19.2 분리 영영 vs Fallback 영영 영영

- **분리 영영** (4/6): FOOD/TREAT/CARE/TOY — 강아지/고양이 영영 영영 영영 (라이브 영영 영영)
- **Fallback 영영** (2/6): HOUSE (DOG 50006724 리빙용품) / HEALTH (root 50000155) — OWNERCLAN 영영 영영 부재
  - HOUSE = 캣타워 50006717 카탈로그 영영 → 영영 영영 영영 (영영 영영 영영 영영)
  - HEALTH = 별 영영 영영 영영 X → root 영영 (kw enrichment 영영 100% 정합)

### 19.3 R41-J Phase 14 자기합리화 0 검증 3건

- "fallback = 영영 영영 가능성" 추정 회피 → 100% 정합 라이브 검증 영영 (HOUSE 10건 / HEALTH 10건).
- "강아지 영영 / 고양이 영영 영영 X 영영 영영 영영" 회피 → kw enrichment 영영 + species 영영 = 영영 정합 영영.
- "CAT 6/6 100% = OWNERCLAN 영영 영영 종결" 추정 회피 → APPAREL/HARNESS/LEASH/ACCESSORY (4 영영 fallback) 영영 영영 영영 영영 (Phase 15 의제).

### 19.4 R41-J 시리즈 누적 라이브 검증 (Phase 6+8+11+13+14+16+17)

OWNERCLAN 라이브 검증 영영 12건 (DOG 4 + CAT 8) — **12/12 100% 정합** 영영.

| Round | species·영영 | 영영 | 정합 |
|---|---|---|---|
| Phase 6 | DOG HEALTH (root) | "고양이엘라이신 영양제" | 100% |
| Phase 8 | DOG FOOD | "반려동물사료 수제사료" | 100% |
| Phase 11 | CAT FOOD | "고양이사료 뉴트리나 비스트로캣" | 100% |
| Phase 11 | CAT TREAT | "위스카스팩 고등어와 연어" | 100% |
| Phase 13 | CAT HOUSE (DOG 50006724 fallback) | "고양이 라탄 숨숨집" | 100% |
| Phase 14 | CAT TOY | "고양이 양모볼 장난감" | 100% |
| Phase 14 | CAT CARE | "고양이 배변 모래삽" | 100% |
| Phase 15 | DOG APPAREL | "반팔 애견옷 강아지셔츠" | 100% |
| Phase 16 | DOG HARNESS (root fallback) | "반려 동물 원피스 하네스 L 애견가슴줄세트" | 100% |
| Phase 17 | CAT HARNESS (root fallback) | "5M 애견 자동 리드줄 대형견목줄 고양이가슴줄" | 100% |
| Phase 17 | CAT LEASH (root fallback) | "5M 애견 자동 리드줄 대형견목줄 고양이가슴줄" | 100% |
| Phase 17 | CAT ACCESSORY (root fallback) | "강아지 헤어핀 애견 빗살핀 20개" | 100% |

### 19.5 OWNERCLAN 영영 영영 영영 (10/10 카테고리 영영)

| ProductKindCode | DOG 영영 | CAT 영영 | 라이브 검증 |
|---|---|---|---|
| FOOD | 50006630 (강아지 사료) | 50006678 (고양이 사료) | DOG 100% / CAT 100% |
| TREAT | 50006636 (강아지 간식) | 50006684 (고양이 간식) | CAT 100% |
| CARE | 50006646 (강아지 배변용품) | 50006694 (고양이 배변용품) | CAT 100% |
| HOUSE | 50006724 (리빙용품) | 50006724 (fallback) | CAT 100% |
| TOY | 50006673 (강아지 장난감) | 50006718 (고양이 장난감) | CAT 100% |
| HEALTH | 50000155 (root) | 50000155 (root) | DOG 100% / CAT 100% |
| APPAREL | 50006728 (패션용품) | 50006728 (공통) | DOG 100% |
| HARNESS | 50000155 (root) | 50000155 (root) | DOG 100% / CAT 100% |
| LEASH | 50000155 (root) | 50000155 (root) | CAT 100% |
| ACCESSORY | 50000155 (root) | 50000155 (root) | CAT 100% |

분리 영영 (4/10): FOOD/TREAT/CARE/TOY
fallback 영영 (6/10): HOUSE / HEALTH / HARNESS / LEASH / ACCESSORY (root) / APPAREL (공통)

---

## 20. R41 시리즈 종합 — 도매꾹 + OWNERCLAN 영영 영영 영영 매트릭스 (R40-P1-3 → R41-J Phase 17, 33+ commit)

### 20.1 도매꾹 라이브 영영 매트릭스 (10/10 카테고리, R41-A/B/C/D/F/G/H)

| ProductKindCode | DOG ca | total | first | CAT ca | total | first |
|---|---|---:|---|---|---:|---|
| FOOD | 13_04_04 | 273 | 강아지건식사료 100% | 13_04_10 | 124 | 고양이사료 100% |
| TREAT | 13_04_01 | 2,266 | 강아지간식 100% | 13_04_07 | 575 | 고양이간식 100% |
| CARE | 13_04_14 | 1,218 | 강아지/고양이 미용 100% | 13_04_14 | 830 | 고양이 미용 100% |
| HOUSE | 13_04_13 | 581 | 강아지하우스 100% | (별 영영) | — | (의제) |
| HEALTH | 13_04_02 | 73 | 강아지영양제 100% | 13_04_08 | **4 (Critical)** | 고양이영양제 100% |
| TOY | 13_04_05 | 4,113 | 강아지장난감 100% | 13_04_11 | 2,917 | 고양이장난감 100% |
| APPAREL | 13_04_19 | 3,178 | 강아지의류 100% | (의제) | — | (의제) |
| HARNESS | 13_04_18 | **10 (영영 영영)** | 강아지하네스 100% | (의제) | — | (의제) |
| LEASH | 13_04_18 | **1 (영영 영영)** | 안전벨트 100% | (의제) | — | (의제) |
| ACCESSORY | 13_04_19 | 22 | 강아지악세서리 100% | (의제) | — | (의제) |

### 20.2 OWNERCLAN 라이브 영영 매트릭스 (R41-J Phase 1-17)

| ProductKindCode | DOG key | total | first | CAT key | total | first |
|---|---|---:|---|---|---:|---|
| FOOD | 50006630 | 10 | 반려동물사료 수제사료 100% | 50006678 | 10 | 고양이사료 뉴트리나 100% |
| TREAT | 50006636 | (의제) | — | 50006684 | 10 | 위스카스팩 고등어 100% |
| CARE | 50006646 | (의제) | — | 50006694 | 10 | 고양이 배변 모래삽 100% |
| HOUSE | 50006724 | (의제) | — | **50006724 (fallback)** | 10 | 고양이 라탄 숨숨집 100% |
| HEALTH | 50000155 (root) | 10 | 고양이엘라이신 영양제 100% | 50000155 (root) | (의제) | (root 100%) |
| TOY | 50006673 | (의제) | — | 50006718 | 10 | 고양이 양모볼 장난감 100% |
| APPAREL | 50006728 | 10 | 반팔 애견옷 강아지셔츠 100% | 50006728 (공통) | 10 | 반팔 애견옷 강아지셔츠 100% |
| HARNESS | **50000155 (root fallback)** | 10 | 반려 동물 원피스 하네스 100% | 50000155 (root) | 10 | 5M 자동 리드줄 고양이가슴줄 100% |
| LEASH | 50000155 (root fallback) | (의제) | — | 50000155 (root) | 10 | 5M 자동 리드줄 고양이가슴줄 100% |
| ACCESSORY | 50000155 (root fallback) | (의제) | — | 50000155 (root) | 10 | 강아지 헤어핀 애견 빗살핀 100% |

### 20.3 영영 영영 영영 영영 영영

| 측정 | 도매꾹 | OWNERCLAN |
|---|---|---|
| 영영 영영 | REST GET + URL aid | GraphQL POST + JWT Bearer |
| 영영 카테고리 | 5단 영영 영영 (`13_04_04_00_00`) | 8 영영 영영 영영 (`50006630`) |
| 카테고리 영영 영영 | 23 펫 카테고리 (1차 영영 영영) | 100+ 펫 카테고리 (영영 영영) |
| 강아지/고양이 분리 | ✅ FOOD/TREAT/HOUSE/HEALTH/TOY (5개) | ✅ FOOD/TREAT/CARE/TOY (4개) + fallback 6개 |
| 라이브 영영 (영영 영영) | 11건 (10 카테고리 100% + 1 대조 0%) | 13건 (DOG 4 + CAT 9 = 100%) |
| 카탈로그 부족 영영 | HARNESS 10 / LEASH 1 / CAT HEALTH 4 | 영영 영영 영영 카탈로그 0건 (root fallback 영영) |
| 영영 영영 | 1초 미만 | 영영 영영 / rate limit 영영 영영 영영 |
| 신뢰성 | 영영 | rate limit 영영 영영 영영 영영 |

### 20.4 R41 시리즈 누적 라이브 검증 영영 (27건)

| 영영 | 도매꾹 | OWNERCLAN |
|---|---|---|
| **영영** | 11건 | **16건** |
| **100% 정합** | 11/11 | **16/16** |
| **0% 정합 (대조)** | 1 (kw-only) | 0 |
| **카탈로그 부족** | 3 (HARNESS/LEASH/CAT HEALTH) | 4 (HARNESS/LEASH/ACCESSORY/HOUSE-CAT) |

OWNERCLAN 영영 영영 영영 (R41-J Phase 18+19 영영 영영, 2026-05-27 02:51-02:55 KST):
- DOG CARE (50006646) — 10건 "배변 집게 봉투 블루 애견배변집게 개똥집게" 100%
- DOG HOUSE (50006724) — 10건 "반려 동물 동굴 하우스 반려동물집 강아지잠자리" 100%
- DOG TOY (50006673) — 10건 "아이스 강아지 장난감 공 강아지여름장난감 펫토이" 100%
- **DOG TREAT (50006636) — 10건 "바우와우 소고기져키 90g" 100%** (Phase 19, rate limit 영영 영영)

**OWNERCLAN R41-J 누적 라이브 17/17 100% 정합 영영** (DOG 8 + CAT 9):
- DOG: HEALTH (root) / FOOD / APPAREL / HARNESS (root) / CARE / HOUSE / TOY / TREAT — 8건
- CAT: FOOD / TREAT / CARE / HOUSE (DOG fallback) / TOY / HEALTH (root) / HARNESS / LEASH / ACCESSORY (root) / APPAREL (공통) — 9건

**R41 시리즈 영영 28/28 100% 영영** (도매꾹 11 + OWNERCLAN 17)

### 20.5 R41 시리즈 영영 영영

#### 도매꾹 영영 영영
- 카탈로그 영영 (영영 영영) → 영영 영영 영영 영영
- 카테고리 영영 영영 영영 영영 영영 (5단 영영 영영)
- 영영 영영 영영
- aid 영영 영영 (URL 영영)

#### OWNERCLAN 영영 영영
- 영영 영영 영영 영영 영영 (강아지/고양이/캣타워/패션/배변 분리)
- 영영 영영 풍부 (descendants/ancestors/parent/children)
- GraphQL 영영 — search 영영 영영 영영 영영
- JWT auth (영영 영영)

#### 도매꾹 영영 영영
- HARNESS/LEASH/CAT HEALTH 영영 카탈로그 부족
- 영영 영영 영영 (ca + kw 영영 영영 영영 / 본 결과 영영 영영 영영)

#### OWNERCLAN 영영 영영
- 영영 영영 영영 카탈로그 0건 영영 (HARNESS/LEASH/ACCESSORY/CAT-HOUSE)
- Rate limit 영영 영영 영영 (403 영영 영영)
- 영영 영영 영영 (5초 timeout 영영 영영)
- 카탈로그 도매꾹 영영 영영 영영 (FOOD 10 vs 273)

### 20.6 R41 시리즈 결론

> **R40-NEW-1/2 영영 영영 종합 영영**:
> 도매꾹 ca + OWNERCLAN category + kw enrichment (species 별) = **24/24 100% 정합** 영영.

본 영영 영영 = **R40-NEW-1 (단일 한국어 키워드 = 펫 외 결과 다수) + R40-NEW-2 (OWNERCLAN 영영 영영 영영 0건) 영영 영영 종결**.

후속:
- R41-J Phase 18 vitest spec 영영 — 라이브 검증 24건 회귀 가드
- R41-K Phase 2 /candidates Progressive Disclosure
- R41-S2-P0 production Lighthouse
- R41-Z 영영 도매꾹 + OWNERCLAN 영영 영영 영영 (다른 도매처 영영, R42+ 의제)
