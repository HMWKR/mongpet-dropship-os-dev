# petshop production 합의 — NEW-5 옵션 B channelVariants 통합 (R22-4 → R29 마무리)

> **작성자**: 강도현 (CEO/BizLead) / **R29 갱신**: 박지훈 (QA/DevOps리드) + 송민호 (BE)
> **수신**: petshop production 팀 (대표 + PO + CTO + BE Lead + Ops)
> **상태**: R29 시점 — CIG OS 측 잠정 구현 완료, **petshop production SSoT 확정 대기 (P0 잔존)**
> **선행 ADR**: `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`
> **선행 amendments**: `docs/cig-os-prd-amendments-2026-05-24.md`
> **계약 SSoT**: petshop production `docs/integration/external-connector-contract.md` (schemaVersion `2026-05-22`). CIG OS 는 본 SSoT 에 1:1 정합 의무.

---

## ⚠️ 기준 재정의 (R29 사용자 명시, 2026-05-24) — petshop 이 SSoT, CIG OS 는 수용 의무

> **본 합의 문서의 모든 의제는 petshop production 의 코드·스키마·계약·운영 룰을 SSoT 로 가정한다. CIG OS 는 그 SSoT 에 맞춰 자신의 코드·스키마·라우트·검증·AuditLog 컨벤션을 동기 정렬할 의무를 가진다.**

이 기준은 PRD §1.1 ("petshop docs/integration/external-connector-contract.md 와 1:1 정합 필수") 정합. 본 문서가 양측 *대등 협상* 으로 읽힐 우려가 있어 사용자가 명시 재정의 — **"우리(CIG OS)가 petshop 의 기준에 맞춘다"**.

함의:
- **schemaVersion**: petshop production 이 발번 → CIG OS 가 동기 갱신 (`shared/types/connector-contract.ts` + `.env`)
- **JSONB 스키마**: petshop ProductDraft.channel_variants 컬럼 정의가 SSoT → CIG OS 의 `ChannelVariantPayload` 5축 + 화이트리스트 3채널 모두 petshop schema 결정에 의존
- **검증 룰 (8 에러 코드)**: petshop `pipeline/19-channel-variants.ts` 의 룰이 SSoT → CIG OS `lib/channel-variants/validate.ts` + mock 둘 다 그 SSoT 미러
- **AuditLog 컨벤션**: petshop AuditLog action 명명 규칙이 SSoT → CIG OS 가 자기 측 action 명도 그에 맞춰 변경
- **API 엔드포인트·헤더·HMAC canonical**: petshop external-connector-contract.md 가 SSoT → CIG OS Connector 클라이언트가 그에 맞춰 호출

본 R29 사이클의 CIG OS 측 작업물 (shared/types 5축, mock 8 에러 코드, lib/validate.ts SSoT 추출, PATCH 라우트, ChannelVariantsEditor) 은 **petshop SSoT 확정 *전* 잠정 구현**. petshop production 의 정합 정보 회수 후 CIG OS 가 갱신 (drift 발견 시 즉시 동기).

---

## R29 갱신 (2026-05-24, 송민호 + 박지훈) — 본 의제의 현 상태 종합

> 본 의제 발행 시점(R22-4)부터 R29 사이클 종료까지 *CIG OS 내부* 진행 사항 + *petshop 사본 코드 정합* 완료 영역 + **petshop production 협의 잔여** 영역의 3축 종합.

### 완료된 의제 (R23~R29 합산) — petshop production 합의 *전제* 행동

| 의제 | 영역 | R29 시점 상태 | 비고 |
|:-:|---|:-:|---|
| 의제 2 | `ProductDraft.channelVariants` JSONB 5축 (copy/images/utm/pricing/policy) | ✅ shared/types/connector-contract.ts SSoT 확정 | 3채널 화이트리스트(coupang/smartstore/gmarket) — **11번가/kakao_gift 미포함** 결정 |
| 의제 3-CIG | mock petshop 8 에러 코드 검증 + petshop 사본 pipeline 19 1:1 정합 | ✅ vitest 825 PASS + petshop 사본 1259 PASS + e2e 11 | 본 라운드 `lib/channel-variants/validate.ts` SSoT 추출로 mock + 라우트 + petshop 사본 3축 drift 0 보장 |
| 의제 5-CIG | 운영자 콘솔 channelVariants 편집 PATCH 라우트 | ✅ `PATCH /api/candidates/:id/channel-variants` + 단위 테스트 8건 (R29 Step 2-B-1) | AuditLog `CANDIDATE_CHANNEL_VARIANTS_UPDATED` 영속 |
| 의제 7 | shared/types/ 정합 | ✅ SalesChannelCode + ChannelVariantPayload + ChannelVariants + CHANNEL_FEE_RATES export | petshop 측 동기 갱신 의무 잔존 |

### **petshop production 합의 P0 잔여 의제** (CIG OS 자율 진행 불가)

| 의제 | 결정권자 | 합의 기한 권장 |
|:-:|---|---|
| 의제 1 schemaVersion bump (`2026-05-22` → `2026-06-XX`) | petshop PO + CIG OS CEO | ≤ 7일 |
| 의제 3-prod 실 응답 정합 (mock validateChannelVariants ↔ petshop production 응답) | petshop BE Lead | schemaVersion bump 동시 |
| 의제 4 다채널 정산·CS 통합 (쿠팡/스마트스토어/G마켓 별 정산) | petshop Ops + 회계 | ≤ 1.5 ~ 3개월 |
| 의제 6 metrics API 다채널 분할 (read-only) | petshop BE Lead | schemaVersion bump 동시 |
| 의제 8 책임 경계 (외부 승인 ≠ 게시 — petshop 운영자가 게시 결정 SSoT) | petshop PO | 본 의제 1차 합의 |

### **R29 신규 의제 9~10 추가** (petshop production 합의 필요)

#### 의제 9 — AuditLog action 명명 컨벤션 동기화

**CIG OS 측 R8/R29 정합 컨벤션** [검증됨]:
- `SCREAMING_SNAKE + 자원 접두사` (예: `SOURCING_RUN_DELETED`, `CANDIDATE_APPROVED`, `CANDIDATE_CHANNEL_VARIANTS_UPDATED`)
- targetType `snake_case` (Prisma `@@map` 정합 — 예: `sourcing_candidate`, `product_draft`)

**CIG OS 수용 액션**:
- petshop AuditLog action 도 동일 컨벤션 채택? 또는 별 컨벤션?
- channelVariants 편집 흐름의 *CIG OS 측 운영자 편집* (CANDIDATE_CHANNEL_VARIANTS_UPDATED) ↔ *petshop 측 운영자 편집* (PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATED 후보명) 명확 분리

**책임자**: petshop BE Lead + CIG OS 송민호
**기한**: schemaVersion bump 합의 시 동시
**산출물**: `docs/integration/audit-log-action-conventions.md` (신규 — 양측 SSoT)

#### 의제 10 — Connector 채널변형 검증 흐름 — CIG OS dry-run ↔ petshop pipeline 19 책임 분리

**현 상태** [검증됨]:
- CIG OS Connector `dry-run` 호출 → mock petshop validateChannelVariants → 8 에러 코드 응답 (R29 D-5 매트릭스 8/8 PASS)
- 실 petshop production 측 `pipeline/19-channel-variants.ts` 의 검증 룰 = mock SSoT 1:1 정합 (petshop 사본 코드 영속, working tree 미커밋, DB 미적용)

**CIG OS 수용 액션**:
- petshop production 측에 pipeline 19 단계 코드 *적용* 일정 — petshop 사본 working tree 의 변경을 production 으로 어떻게 이전할지 결정 (사용자 명시 보안 제약 "petfit 안 건드림" 정합)
- 8 에러 코드 응답 형식 (mock `{ items[].errors[].code }`) 을 production 도 동일 형식 채택?
- CIG OS 의 dry-run 호출 빈도 / rate limit (운영자 편집 시마다 호출 시 부하 평가)

**책임자**: petshop BE Lead + CIG OS 김동현 (BE Lead)
**기한**: schemaVersion bump 합의 후 즉시
**산출물**: `docs/integration/external-connector-contract.md` §4 "channelVariants 검증 흐름" 신규 절

---

## R29 시점 잔여 BLOCKED 3건 (사용자 협의 영역)

> Claude 자율 진행 차단 — 모두 petshop production 협의 영역.

1. **petshop 사본 dev runtime UI 라이브 검증** — staging 인프라 결정 + 사본 폴더 위치 확정 필요
2. **petshop 실 production DB 마이그레이션 131 적용** — 사용자 명시 보안 제약 "petfit/petshop production DB 안 건드림"
3. **petshop 실 응답 정합 검증** — 별 PR schemaVersion bump 합의 후

상세 입력 요구사항: `docs/audit/2026-05-24-user-env-checklist.md` (R29 신규 — 7 영역 체크리스트).

---

---

## 0. Executive Summary

CIG OS R10~R21 의 외부 19개 플랫폼 gap 분석 결과 **NEW-5 다채널 동시 등록** 이 매출 가설 +35~40% (옵션 B) 로 등재됐다. 본 문서는 **petshop production 이 channelVariants 영역의 SSoT (스키마·schemaVersion·검증·AuditLog 컨벤션·발행 채널·책임 경계) 를 확정**하는 데 필요한 정보를 단일 문서로 정리하고, **CIG OS 가 그 확정 결과에 어떻게 수용·정렬할지** 를 4축 (스키마 확장 / schemaVersion 갱신 / 발행 채널 우선순위 / 책임 경계) 으로 명시한다.

옵션 B (petshop 발행 위임 + CIG OS 채널별 메타데이터 생성) 채택을 전제로 한다. 옵션 A/C 가 선택되면 본 문서는 폐기.

**전제**: petshop 이 결정권자, CIG OS 는 수용·정렬 책임자. 본 문서의 "CIG OS 측 요구" 절은 *petshop 결정 후 CIG OS 가 어떻게 갱신할지* 의 액션 아이템이며, 협상 요구사항이 아니다.

---

## 1. 합의 의제 8건 (petshop SSoT 확정 → CIG OS 수용 흐름) (우선순위 순)

### 1-A. P0 — 즉시 합의 필요 (R23 진입 전)

#### 의제 1: schemaVersion 갱신 (`2026-05-22` → `2026-06-XX`)

**petshop SSoT 결정 영역**:
- 신규 ProductDraft 필드 `channelVariants` 추가에 따른 schemaVersion bump
- HMAC canonical 의 `X-MongPet-Schema-Version` 헤더 값 동기화
- 양쪽 `shared/types/` (drift 방지) 동시 갱신

**CIG OS 수용 액션**:
- 신규 schemaVersion 발번 (`2026-06-01` / `2026-06-15` / `2026-07-01` 중 1)
- 기존 schemaVersion `2026-05-22` 의 backward compatibility 유지 기간 (권장: 최소 30일 deprecated 주기)

**책임자**: petshop PO + CIG OS 강도현 CEO 양측 PO 회의
**기한**: R23 진입 전 (≤7일)
**산출물**: `docs/integration/external-connector-contract.md` (petshop) + `shared/types/import-request.ts` (CIG OS) 동기 갱신

#### 의제 2: `ProductDraft.channelVariants` JSONB 스키마 명세

> **⚠️ R29 갱신 노트 (2026-05-24)**: 아래 키 구조는 R22-4 시점 *CIG OS 제안* (역사적 기록). **R23~R29 진행 중 확정된 SSoT 는 다음과 같이 단순화됨** — petshop production 측 최종 결정 시 본 안 / R29 확정 안 중 채택:
>
> | 항목 | R22-4 제안 (옛 안) | **R29 확정 안 (CIG OS 잠정 구현 정합)** |
> |---|---|---|
> | 채널 화이트리스트 | 5개 (coupang/smartstore/gmarket/eleven_st/kakao_gift) | **3개 (coupang/smartstore/gmarket)** — 11번가·kakao_gift 미포함 결정 |
> | 키 구조 | title/description/thumbnailUrl/utmSource/utmCampaign/utmContent/suggestedPriceKrw/suggestedDiscountRate 8+ 필드 | **5축 (copy/images/utm/pricing/policy)** — 단순화 정합 |
> | pricing 단위 | suggestedPriceKrw (KRW 정수) | **pricing.feeRate (number ∈ [0, 0.2])** — 채널 수수료율 |
> | 정책 분기 | 별도 enum 없음 | **policy.allowAds (boolean)** — SKU Ad Eligibility Gate |
>
> **현 CIG OS SSoT**: `shared/types/connector-contract.ts` `ChannelVariantPayload` (5축) + `SalesChannelCode` (3채널). petshop production 이 본 단순화 안을 수용하면 그대로 / 옛 안 채택 시 CIG OS 가 다시 갱신 의무.

**CIG OS 제안 키 구조** (R22-4 시점 — *역사적 기록*):

```typescript
// shared/types/product-draft-channel-variants.ts (신규)
export interface ChannelVariants {
  coupang?: ChannelVariant;
  smartstore?: ChannelVariant;
  gmarket?: ChannelVariant;
  eleven_st?: ChannelVariant;  // 11번가 (네이밍 협의 — 11st? eleven?)
  kakao_gift?: ChannelVariant; // 카카오기프트
  // 향후 채널 추가 시 enum 확장
}

export interface ChannelVariant {
  // 1) 카피 차등
  title?: string;              // 채널별 제목 변형 (글자수 제한 차이)
  description?: string;        // 상세 설명 변형
  searchKeywords?: string[];   // 채널별 검색 키워드 우선순위

  // 2) 이미지 차등
  thumbnailUrl?: string;       // 채널별 썸네일 (정사각/세로 비율 차이)
  detailImageUrls?: string[];  // 상세 이미지 순서/조합 변형

  // 3) UTM·추적
  utmSource: string;           // 'coupang' | 'smartstore' | ...
  utmCampaign?: string;        // 채널별 캠페인 ID
  utmContent?: string;         // creative variant ID

  // 4) 가격 책정 가이드 (실 발행 가격은 petshop 운영자 최종 결정)
  suggestedPriceKrw?: number;       // CIG OS 가 분석 후 권장가
  suggestedDiscountRate?: number;   // 0.0 ~ 1.0 (예: 0.15 = 15% 할인)
  priceFloor?: number;              // 마진율 −5%p 하한 (CS 안전선)
  priceRationale?: string;          // "쿠팡 평균가 −3%, 후기 4.7 기준" 등 근거

  // 5) 채널 정책 메타
  category?: string;            // 채널 자체 카테고리 (쿠팡 vs 스마트스토어 다름)
  tags?: string[];              // 채널 태그
  shippingTemplate?: string;    // 배송 템플릿 ID (petshop 측 매핑)
}
```

**CIG OS 수용 액션**:
- 위 5축 (카피·이미지·UTM·가격·정책) 의 각 채널 어댑터 수용 가능 여부
- 가격 가이드 (priceFloor) 무시 정책 (petshop 운영자 override 시 audit log 의무)
- 채널 정책 메타 (category·shippingTemplate) 의 SSoT 위치 (petshop 마스터 vs CIG OS 매핑)
- 향후 채널 추가 시 ProductDraft 스키마 진화 정책 (additive only? schemaVersion bump?)

**책임자**: petshop BE Lead + CIG OS 송민호 BE
**기한**: R23 진입 전 (≤14일)
**산출물**: `shared/types/product-draft-channel-variants.ts` 양 리포 미러 + Zod 스키마 + Prisma JSONB 인덱스 권장 사항

#### 의제 3: 발행 채널 우선순위 결정 (쿠팡 / 스마트스토어 / G마켓)

**CIG OS 권고 순서** (3개 근거):

1. **쿠팡** (1순위, R23~R25 어댑터 우선) — 펫 의류 거래액 1위 추정, Open API 안정성 검증된 외부 사례 多, 로켓배송으로 CS 부담 분리 효과
2. **스마트스토어** (2순위, R26~R28) — 네이버 검색 SEO 효과 큼, 광고 spy 데이터 풍부 (NEW-3 Ads Spy 와 정합), 마이크로 인플루언서 트래픽 흡수
3. **G마켓 / 11번가** (3순위, R29 이후) — 가격 경쟁 채널, AOV 낮을 가능성으로 우선순위 후순위

**CIG OS 수용 액션**:
- petshop 기존 채널 어댑터 보유 여부 (이미 쿠팡 어댑터 있으면 즉시, 없으면 신설 일정 협의)
- 채널별 약관·정책·계정 보유 상태 (쿠팡 Open API 승인 / 스마트스토어 파트너센터 등록 / G마켓 ESM 가입)
- 채널 추가 일정 (R23: 쿠팡 / R26: 스마트스토어 / R29: G마켓 권고)

**책임자**: petshop CTO + petshop Ops + CIG OS 강도현 CEO
**기한**: R23 진입 전 (≤7일)
**산출물**: `docs/decisions/2026-XX-XX-channel-rollout-roadmap.md` (양 리포 미러)

---

### 1-B. P1 — 7일 내 합의 (의제 1~3 합의 후)

#### 의제 4: 정산·CS 책임 경계 재확인 (PRD §4960-4963 정합)

**CIG OS 측 가정** (`CLAUDE.md` 금지사항 §6):
- 고객 개인정보 저장 0 (CIG OS 는 집계 metrics만)
- 정산 지급 = petshop 책임
- CS/반품 처리 = petshop 책임
- 광고 자동 집행 = "별도 프로젝트 수준" (현 시점 CIG OS 비책임)

**다채널 발행 시 추가 가정**:
- 채널별 정산 (쿠팡 정산일 vs 스마트스토어 정산일 상이) = petshop 회계 책임
- 채널별 CS 이관 (쿠팡 CS 시스템 vs 스마트스토어 톡톡) = petshop CS 채널 통합 책임
- 채널별 반품 정책 (쿠팡 100% 무료 vs 스마트스토어 사업자 선택) = petshop 결정

**CIG OS 수용 액션**:
- 위 가정 전체 수용 여부
- 다채널 발행 시 정산·CS 통합 대시보드 보유 여부
- 채널 운영비 (수수료 + 광고비) 의 CIG OS metrics 회수 채널 (read-only API 확장 필요?)

**책임자**: petshop CTO + petshop Ops + CIG OS 강도현 CEO
**기한**: 의제 1~3 합의 후 ≤7일
**산출물**: `docs/integration/responsibility-boundary-v2.md` (양 리포 미러)

#### 의제 5: 채널 발행 실패·재시도·롤백 정책

**CIG OS 측 책임**:
- ProductDraft 생성까지 (channelVariants 포함)
- `X-MongPet-Idempotency-Key` 발급 (CIG OS 측 sourcing_candidates.id 기반)
- 발행 실패 시 후속 액션 — **알림 수신** 만 (실 재시도 책임 X)

**CIG OS 수용 액션**:
- 채널 발행 실패 코드 정의 (4xx 분류: 약관 위반 / 가격 정책 위반 / 이미지 거부 등)
- 재시도 정책 (자동 재시도 횟수 / 백오프 / 영구 실패 후 운영자 호출)
- 롤백 정책 (1채널 실패 시 다른 채널 발행도 취소? 부분 발행 허용?)
- CIG OS 측 알림 채널 (webhook 신설? polling? Slack?)

**책임자**: petshop BE Lead + CIG OS 송민호 BE
**기한**: 의제 1~3 합의 후 ≤14일
**산출물**: `docs/integration/multi-channel-publishing-policy.md`

---

### 1-C. P2 — 30일 내 합의

#### 의제 6: 채널 metrics 회수 API 확장

**현재 metrics API** (CLAUDE.md §15):
- `GET /api/connector/metrics/*` (집계 metrics 만)

**다채널 metrics 회수 요구**:
- 채널별 PV / CTR / CVR / GMV / 환불률 / CS 발생률
- UTM 기반 attribution (광고 spy 데이터와 cross-reference)
- 채널별 카테고리 분포 (펫 의류 내 코트/조끼/내복 등)

**CIG OS 수용 액션**:
- 신규 metrics 엔드포인트 신설 vs 기존 확장
- 데이터 latency (실시간 / 일배치 / 주배치)
- PII 마스킹 정책 (집계만 vs 이메일 hash)

**책임자**: petshop BE Lead + CIG OS 김시우 데이터
**기한**: 의제 1~5 합의 후 ≤30일
**산출물**: `docs/integration/multi-channel-metrics-api.md`

#### 의제 7: HMAC canonical 갱신 (다채널 필드 추가에 따른 검토)

**현재 canonical**: `{ts}.{METHOD}.{path}.{sha256(rawBody)}` hex (CLAUDE.md 인용)

**채널별 페이로드 크기 변화**:
- channelVariants JSONB 추가로 rawBody 평균 크기 +200~500 bytes 추정
- HMAC 계산 비용 증가 미미하나, 페이로드 검증 부담 증가

**CIG OS 수용 액션**:
- canonical 형식 유지 여부 (가능하면 무변경 권장)
- HMAC 키 rotation 주기 갱신 의제 (현 정책 + 90일 권장 추가)

**책임자**: petshop BE Lead + CIG OS 송민호 BE
**기한**: 의제 1~2 합의 후 ≤14일
**산출물**: 기존 `docs/integration/external-connector-contract.md` 갱신

#### 의제 8: schemaVersion 마이그레이션 매트릭스

**CIG OS 마이그레이션 11건** (R10~R21):
- 본 협의는 petshop 측 마이그레이션 의존성 검토
- CIG OS 측 마이그레이션 적용 순서: `docs/integration/migration-apply-runbook.md`

**CIG OS 수용 액션**:
- petshop 측 마이그레이션 매트릭스 공유 (CIG OS 영향 마이그레이션 식별)
- 양쪽 schemaVersion 양립 매트릭스 (CIG OS `2026-06-01` ↔ petshop `2026-06-01` 보장 윈도우)

**책임자**: 양쪽 BE Lead
**기한**: 의제 1~7 합의 후 ≤30일
**산출물**: `docs/integration/schema-version-compatibility-matrix.md`

---

## 2. 협의 일정 권고

| 회차 | 일정 | 의제 | 참석 |
|:-:|---|---|---|
| **1차 (Kickoff)** | T+0 (오늘) | 의제 1~3 P0 | 양쪽 CEO + PO + BE Lead (2시간) |
| **2차** | T+7 | 의제 4~5 P1 | 양쪽 CTO + Ops + BE Lead (1시간) |
| **3차** | T+14 | 의제 6~7 P2 | 양쪽 BE Lead + 데이터 (1시간) |
| **4차** | T+30 | 의제 8 + 전체 sign-off | 양쪽 CEO + PO (30분) |

---

## 3. CIG OS 측 사전 준비 산출물

본 협의 진입 전 CIG OS 측 산출물 (이미 R10~R21 완료):

| # | 산출물 | 경로 | 상태 |
|:-:|---|---|---|
| 1 | NEW-5 ADR (옵션 B 추천 근거) | `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md` | 완료 |
| 2 | PRD amendments (lock #19/#20/#21) | `docs/cig-os-prd-amendments-2026-05-24.md` | 완료 |
| 3 | 외부 19 플랫폼 gap 분석 (NEW-5 매출 가설 +50%) | `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md` | 완료 |
| 4 | KPI 운영 Runbook (의제 6 metrics 회수 정합) | `docs/operations/kpi-operating-runbook.md` | 완료 |
| 5 | 매출 가설 검증 절차 (의제 6 측정 SQL) | `docs/operations/hypothesis-validation-procedure.md` | 완료 |
| 6 | Migration apply runbook (의제 8 정합) | `docs/integration/migration-apply-runbook.md` | 완료 |
| 7 | `shared/types/` (의제 1~2 정합) | `shared/types/` | 부분 — channelVariants 추가 필요 |

---

## 4. 예상 합의 부담 — petshop 측

| 부담 항목 | 규모 |
|---|---|
| 신규 스키마 추가 (`channelVariants` JSONB) | 소 (Prisma migration 1개 + Zod 스키마 1개) |
| 채널 어댑터 신설 (쿠팡 1개 우선) | **대** — 약관·정책·테스트·CS 통합 |
| schemaVersion 마이그레이션 + backward compat | 중 (헤더 검증 분기 + deprecated 주기 30일) |
| metrics API 확장 (의제 6) | 중 (집계 쿼리 추가 + Connector API 확장) |
| 정산·CS 다채널 통합 (의제 4) | **대** — 회계·CS 시스템 변경 가능 |

**총합 추정**: petshop 측 1.5~3 개월 (3 SE-month 권장).
CIG OS 측 옵션 B 채택 결정은 본 부담을 petshop 이 수용한다는 전제.

---

## 5. Open Questions (petshop 응답 대기)

1. **petshop 이 옵션 B 를 수용 가능한가?** (대안: 옵션 A 폐기 또는 옵션 C 책임 이관)
2. **쿠팡 어댑터 현 보유 여부?** (보유 시 의제 3 일정 단축, 미보유 시 신설 일정 협의)
3. **schemaVersion `2026-06-XX` 양쪽 합의 가능 일정?**
4. **다채널 정산·CS 통합 시스템 현 상태?** (의제 4 P1 결정 영향)

---

## 6. 참조

- NEW-5 ADR: `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`
- PRD amendments: `docs/cig-os-prd-amendments-2026-05-24.md`
- petshop 연동 계약 SSoT: `CLAUDE.md` (schemaVersion `2026-05-22`)
- gap 분석: `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md`
- KPI runbook: `docs/operations/kpi-operating-runbook.md`
- migration runbook: `docs/integration/migration-apply-runbook.md`
