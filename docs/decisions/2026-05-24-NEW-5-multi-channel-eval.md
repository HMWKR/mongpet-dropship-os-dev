# ADR 2026-05-24-NEW-5: 다채널 동시 등록 (NEW-5) 의 18-lock #10 정합성 검토

> **상태**: 제안 (사용자 결정 대기)
> **작성자**: 강도현 (CEO/BizLead)
> **승인자**: MongPet 대표 (옵션 선택 대기)
> **관련 lock**: PRD §18 #10 / §3.1 / §16

---

## 1. Context

R12-Research (김나현) 가 외부 8개 플랫폼 추가 리서치 결과 **NEW-5 다채널 동시 등록** 을 P1, 매출 가설 **+50%** 로 등재했다.
벤치마크: 셀러허브 (1회 등록 → 20+ 쇼핑몰 자동), 셀러툴, 사방넷.

**의문**: 18-lock #10 위반 가능성?

### 18-lock #10 원문 인용 (PRD `docs/cig-os-prd.md:1458` [검증됨])

> 10. 구조는 범용 Sourcing Engine + MongPet Connector로 유지.

### 보조 인용 — PRD §3.1 (`docs/cig-os-prd.md:1684`, `:4976`, `:1703-1705`, `:4988-4990` [검증됨])

> | 범용 소싱 엔진 + MongPet Connector | 장기 확장성 좋음, SaaS화 가능, **채널 확장 가능** | 초기 구조가 조금 복잡함 | 추천 |
>
> ```text
> Core Sourcing Engine
> └─ Channel Connectors
>    ├─ MongPet Connector
>    ├─ CSV Export
>    ├─ SmartStore Connector 후보
>    ├─ Coupang Connector 후보
>    └─ Custom API Connector 후보
> ```

### 1차 해석 — 정합 (위반 아님)

#10 의 "구조 유지" 는 **다채널 Connector 확장 금지** 가 아니라 **Connector 추상화 계층을 보전하라** 는 의미다. PRD §3.1 표가 SmartStore/Coupang/Custom API Connector 후보를 명시적으로 허용하므로, NEW-5 도입은 *#10 위반이 아니라 #10 의 장기 의도 실현* 이다.

단, **실 발행 책임 주체** 는 별도 결정 필요 — petshop인지 CIG OS인지.

---

## 2. petshop 책임 범위 검증

### 2-A. petshop 계약 명세 ([미확인])

`docs/integration/external-connector-contract.md` 는 **현재 본 리포에 존재하지 않음** (R13 시점, `docs/integration/` 디렉토리에는 `trend-competition-adapters.md` 1개만). petshop 리포 측 동일 파일은 schemaVersion `2026-05-22` 로 PRD `:3` 와 `:1515` 에 기준일 일치 [검증됨].

PRD `:1263-1264`, `:3937-3938`, `:6001-6010` 의 Connector 엔드포인트는 **MongPet 단일 채널(petshop)** 만 정의 — 쿠팡/네이버 export 엔드포인트는 PRD `:1799` 에 "쿠팡 Open API 계약/정책 검증 후" 로 *후순위* 표기.

### 2-B. petshop의 다채널 발행 책임 여부

PRD `:4960-4963` 에 명시:
> | CS/반품 처리 | MongPet 본체 영역 |
> | 정산 지급 | MongPet 본체 영역 |
> | 완전 자동 상품 게시 | 초기 리스크 큼 |
> | 광고 자동 집행 | 별도 프로젝트 수준 |

petshop = "발행·CS·정산" 책임. **현 시점 petshop이 쿠팡·네이버에 자동 발행하는지는 미확인.** petshop 팀과 협의 의제 필요.

---

## 3. 결정 옵션 3가지

### 옵션 A — NEW-5 폐기, 18-lock #10 절대 보전

| 항목 | 내용 |
|---|---|
| 아키텍처 | CIG OS → petshop ProductDraft (1채널) 만. 외부 마켓 어댑터 없음. |
| 매출 가설 | +50% 포기, MongPet 단일 채널 매출만 |
| 운영 부담 | 최소 (현재와 동일) |
| 18-lock 변경 | 없음 |
| 김나현 마케터 의제 | 매출 가설 재산정 — petshop 단일 채널로 R12 +50% 가설 폐기 |
| **단점** | 외부 도구(셀러허브 등) 대비 매출 격차 영구 발생. 펫 의류 시장 +8조 / YoY +50% (LF·BYC) 기회 일부 손실 |

### 옵션 B — NEW-5 부분 채택, petshop에 발행 위임 (추천)

| 항목 | 내용 |
|---|---|
| 아키텍처 | CIG OS = **채널별 메타데이터** 생성 (카피·이미지 변형·UTM·가격책정 가이드). 실 발행은 petshop이 채널 어댑터로. |
| ProductDraft 확장 | `channelVariants: { coupang?, smartstore?, gmarket?, … }` 키 추가 (petshop schema 협의) |
| 매출 가설 | +35~40% (petshop 발행 capacity 의존, +50%의 70~80%) |
| 운영 부담 | 중간 (CIG OS 메타만, CS/정산은 petshop) |
| 18-lock 변경 | **없음** — #10 "Connector 구조 유지" 정합 |
| petshop 협의 | schemaVersion 갱신 + 채널 어댑터 구현 (petshop 책임) |
| **장점** | 18-lock #10 무수정, petshop CS/정산 책임 분리 유지, CIG OS 의 "보내는 쪽 엔진" 위상 보전 |

### 옵션 C — NEW-5 전면 채택, 18-lock #10 개정

| 항목 | 내용 |
|---|---|
| 아키텍처 | CIG OS 가 직접 SmartStore/Coupang/G마켓 Connector 보유. petshop 우회. |
| 매출 가설 | +50% 전체 |
| 운영 부담 | **폭증** — CIG OS 가 발행·재고동기화·CS·정산 전부. PRD §4960-4963 "MongPet 본체 영역" 침범 |
| 18-lock 변경 | #10 폐기 또는 "복수 Connector 다채널 직접 발행 허용" 로 개정 |
| **단점** | (1) petshop 과 책임 충돌, (2) CS·반품·정산 코드 신규, (3) 6개월 추가 개발, (4) 약관/정책/계정 6개 채널 각각 검증 |

---

## 4. CEO 추천 — 옵션 B (3개 근거)

### 근거 1 — 매출 가설 재산정 결과 옵션 B 가 유리

- 옵션 A: +0% (포기)
- 옵션 B: +35~40% (petshop 발행 capacity 70~80% 가정, 보수적 추정)
- 옵션 C: +50% (단, 운영 부담으로 6개월 지연 → 실효 +25% 수준 [추정])

**6개월 누적 시 옵션 B 가 옵션 C 추월** — 빠른 출시 + petshop 발행 책임 분리.

### 근거 2 — 운영 부담 추정 — 옵션 C 는 CIG OS 위상 파괴

PRD `:4960` "CS/반품 처리: MongPet 본체 영역" / `:4961` "정산 지급: MongPet 본체 영역" 의 명시적 책임 분리를 옵션 C 가 위배. 옵션 B 는 *메타데이터 생성*만 책임 → CIG OS "소싱+창작+측정 엔진" 위상 보전.

### 근거 3 — petshop 팀과 협의 필요 여부

**옵션 B 필수 협의**:
- `ProductDraft.channelVariants` 스키마 확장 (`shared/types/` drift 방지)
- petshop 측 채널 어댑터 보유 여부 / 신설 일정
- schemaVersion `2026-05-22` → 차기 버전 협의

**옵션 C 필수 협의**:
- 정산/CS 책임 이관 / 약관 검토 (광범위, 법무 포함)

협의 부하: 옵션 B << 옵션 C.

---

## 5. 18-lock 신규 #19/#20 의제 (R13 등재 후보)

NEW-1~7 도입 과정에서 자기합리화 차단을 위해 신규 lock 후보:

### #19 (Ads Spy 윤리 — NEW-3 관련)

> 외부 광고 spy 데이터(Dropispy/Minea/AdSpy/PiPiAds 등) 는 **학습용·트렌드 분석용만**. 광고 카피·이미지·LP 의 *그대로 복제 금지*. 모든 AI 변형 산출물은 §5 AI Disclosure Guardrail 의무.

### #20 (이미지 역검색 윤리 — NEW-7 관련)

> 이미지 역검색(Google Lens / Yandex / TinEye) 결과는 **후보 수집 보조용만**. 권리 검증 없는 SKU 자동 등록 금지 (18-lock #4 정합). 역검색 hit 발생 시 imageRightsStatus=REVIEW 강제.

---

## 6. petshop 팀 협의 의제 (옵션 B 채택 가정)

| # | 의제 | 결정 책임자 |
|:--:|---|---|
| 1 | `ProductDraft.channelVariants` 스키마 확장 (Zod + Prisma) | petshop BE Lead |
| 2 | petshop 측 채널 어댑터 (쿠팡/스마트스토어) 보유 여부 / 신설 일정 | petshop CTO |
| 3 | schemaVersion `2026-05-22` → `2026-06-XX` 갱신 협의 | 양쪽 PO |
| 4 | 채널별 발행 정책 (가격·이미지·카피 차등) — 단일 SSoT 위치 | petshop Ops |
| 5 | 채널 발행 실패 시 재시도·롤백 정책 (CIG OS 는 idempotency-key 만 전달) | petshop BE Lead |

---

## 7. Consequences

### 옵션 B 채택 시
- (+) 18-lock 무수정, petshop 책임 경계 보전
- (+) NEW-5 의 70~80% 가치 회수 (+35~40% 매출)
- (−) petshop 측 채널 어댑터 의존 — 동시 개발 필요
- (−) `channelVariants` 스키마 합의에 2~3 라운드 소요 예상

### 옵션 A 채택 시
- (+) 무변경, 운영 단순
- (−) R12 매출 가설 +50% 폐기 → R12 인사이트 재작성

### 옵션 C 채택 시
- (+) 매출 잠재 최대 (단, 6개월 지연 시 실효 절반)
- (−) 18-lock #10 개정 / CIG OS 위상 파괴 / 운영 부담 폭증

---

## 8. Alternatives 검토 (옵션 B 의 변형)

- **B-1 (점진적)**: petshop 채널 어댑터 1개씩 (쿠팡 → 스마트스토어 → G마켓) — R13~R15 분산
- **B-2 (CSV 우회)**: `channelVariants` 대신 CIG OS 가 채널별 CSV 생성, petshop이 수동 업로드 — R13 MVP 옵션

권고: **B-1** (점진적). MVP §16 `Turn 5` 단계에 쿠팡 1개 어댑터 우선 검증.

---

## 9. Open Questions (사용자 결정 필요)

1. **옵션 A/B/C 선택** — 본 ADR 의 핵심 결정.
2. (옵션 B 채택 시) petshop 팀 협의 일정 — R13 내 vs R14.
3. (옵션 B 채택 시) 1순위 채널 — 쿠팡 vs 스마트스토어 vs G마켓.
4. 신규 lock #19, #20 등재 여부 — 본 ADR 의 §5.

---

## 10. 참조

- PRD §18 `:1458` (#10 원문)
- PRD §3.1 `:1684`, `:4976` (구조 표)
- PRD §3.1 `:1703-1705`, `:4988-4990` (Channel Connectors 목록)
- PRD §4960-4963 (책임 분리)
- R12 인사이트: `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md`
- R12 product-insights: `docs/domain-knowledge/product-insights.md:18-21`
