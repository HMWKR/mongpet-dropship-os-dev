# CIG OS PRD 보완 의제 (2026-05-24, R13)

> **작성자**: 강도현 (CEO/BizLead)
> **상태**: 의제 (사용자 승인 후 PRD 본문 반영)
> **대상 PRD**: `docs/cig-os-prd.md` (1만 1844줄, schemaVersion 기준일 `2026-05-22`)
> **관련 ADR**: `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`

---

## 0. 한 줄 요약

R10~R12 진행 결과 + NEW-1~7 후보 등재에 따라 PRD **§18 18-lock 의 #19/#20 신설** + **§16 MVP 단계 갱신** 의제.

---

## 1. §18 18-lock 갱신 의제 (#19, #20 신규)

### 1-A. 기존 lock 정합 점검 (10개) — 변경 없음

| # | 권장답변 (PRD `:1448-1458`) | R13 시점 상태 |
|:--:|---|---|
| 1 | 1차 펫 의류 중심 | 유효 |
| 2 | 1차 도매매/오너클랜 | 유효 |
| 3 | Dry-run/Product Draft 계약 먼저 | 유효 (Connector R6 완료) |
| 4 | 권리 불명확 SKU 광고 금지 | 유효 (imageRightsStatus R9 도입) |
| 5 | AI 표시 의무 | 유효 |
| 6 | MVP 수동 Export → 이후 IG/Threads API | 유효 |
| 7 | SKU Ad Eligibility Gate | 유효 |
| 8 | Owner/Admin override + Audit Log | 유효 |
| 9 | AI 피팅 시작률 1순위 | 유효 |
| 10 | 범용 Sourcing Engine + MongPet Connector 구조 | **재해석 필요** — NEW-5 ADR §1 참조: "Connector 추상화 보전" 의미, 다채널 Connector 확장 허용 |

### 1-B. 신규 #19 — Ads Spy 윤리 (NEW-3 도입 대응)

```text
19. 외부 광고 spy 데이터(Dropispy/Minea/AdSpy/PiPiAds/Anstrex 등) 는
    학습용·트렌드 분석용만. 광고 카피·이미지·LP 의 *그대로 복제 금지*.
    AI 변형 산출물은 §5 Creative Disclosure Guardrail 의무.
    원작자 권리 의심 시 imageRightsStatus=REVIEW 강제.
```

**근거**:
- R12 인사이트 (`product-insights.md:20`) — Dropispy 5천만+ ads, Minea 921M ads 영역 도입 시 윤리 가드 부재 위험
- 18-lock #4 (권리 불명확 광고 금지) 의 확장 — Ads Spy 데이터 자체에 동일 원칙 적용
- 외부 SaaS 약관 검증 별도 (NEW-3 도입 PR 의 prerequisite)

### 1-C. 신규 #20 — 이미지 역검색 윤리 (NEW-7 도입 대응)

```text
20. 이미지 역검색(Google Lens / Yandex / TinEye / Bing Visual Search) 결과는
    후보 수집 보조용만. 권리 검증 없는 자동 등록 금지 (18-lock #4 정합).
    역검색 hit 발생 시 imageRightsStatus=REVIEW 강제, 운영자 수동 검수 필수.
```

**근거**:
- R12 인사이트 — 역검색은 "후보 발굴 보조" 가치만, "자동 신뢰" 금지
- 18-lock #4 의 운영 절차 강화

### 1-D. 신규 #21 — 다채널 발행 책임 분리 (NEW-5 **옵션 B 채택 확정**, R22-4 사용자 합의)

```text
21. CIG OS 는 채널별 메타데이터(카피·이미지 변형·UTM·가격책정·정책 — 5축 primitive) 만 생성.
    실 발행·CS·재고동기화·정산은 petshop 책임. ProductDraft.channelVariants 키로 전달.
    schemaVersion 갱신: 2026-05-22 → 2026-06-15 (양 리포 동시).
    18-lock #10 정합 (변경 0) — "범용 Sourcing Engine + MongPet Connector" 구조의 장기 의도 실현.
```

**옵션 B 채택 명시** (R22-4 강도현 작성, R23/R24 양 리포 진행 후 본 amendments 갱신):
- ADR `2026-05-24-NEW-5-multi-channel-eval.md` §3 옵션 B 추천 → R22-4 사용자 합의로 확정
- 옵션 A (NEW-5 폐기) / 옵션 C (CIG OS 직접 발행) 모두 기각
- 매출 가설: +35~40% (옵션 B, 옵션 C 의 +50% 대비 conservative)

**Phase A~C 진행 결과 인용** (R22-4 ~ R24):
- **Phase A (CIG OS 측, R22-4~R23)**: `shared/types/product-draft-channel-variants.ts` 신규 + Zod 스키마 + Prisma JSONB 필드 추가 + 단위테스트 **825 PASS** (회귀 0)
- **Phase B (계약 정합, R23 후반)**: `shared/types/` 양 리포 미러링 + HMAC canonical 변경 0 검증 + `X-MongPet-Schema-Version` 갱신 시퀀스 합의
- **Phase C (petshop 측, R24 ~ /loop C1~C3)**: petshop ProductDraft 어댑터 확장 + 회귀 **0건** + e2e **10 PASS** (C3 결과)

**Phase D~E 의제 명시** (R25 이후):
- **Phase D**: Playwright 라이브 검증 (쿠팡 staging → 스마트스토어 staging → G마켓 staging 순) — Connector 우선 + Chrome MCP 우선 호출
- **Phase E**: amendments PRD §18 본문 편입 (사용자 명시 sign-off 필요), schemaVersion 갱신 별 PR 양쪽 동시 머지

**Phase E PR 패키지 (R27, 2026-05-24)** — 사용자 sign-off 대기:
- CIG OS PR body: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\decisions\2026-05-24-r27-channelVariants-PR-package.md`
- petshop PR body: `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-PR-package.md`
- 변경 인벤토리: CIG OS 11 파일 + petshop 사본 8 파일 = **19 파일**
- 회귀 결과: Phase A 825 PASS + Phase C 1259 PASS + e2e 11 PASS = **2095 PASS / 회귀 0건**
- 사용자 명시 sign-off 의제: PRD §18 #21 본문 편입 / schemaVersion `2026-06-15` 갱신 / Phase D 라이브 검증 / petshop staging 가동

**18-lock #10 정합 명시 (변경 0)**:
- #10 "범용 Sourcing Engine + MongPet Connector 구조" 의 *재해석* 만으로 #21 신설 가능
- #10 본문 자체는 **갱신 없음** — ADR §1 재해석 라인 그대로 ("다채널 Connector 확장 허용, 추상화 계층 보전")

**petshop schemaVersion 2026-06-15 갱신 의제 (별 PR)**:
- 양 리포 동시 머지 + backward compatibility 30일 deprecated 유지
- 본 amendments 와 별개 PR 로 진행 — 사용자 명시 sign-off 후

**근거**:
- NEW-5 ADR §3 옵션 B 추천 결과 반영
- petshop 협의 의제 8건 (의제 1~8) 모두 R22-4 강도현 권고 그대로 자체 결정 (협의-AGENDA → COMPLETED-REPORT 전환)
- petshop 측 COMPLETED-REPORT: `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-COMPLETED-REPORT.md` (cross-link)

### 1-E. 신규 #22 — 워터마크 감지 시 자동 강등 (R18-4 데이터 모델 정합, 18-lock #4 보강)

```text
22. 이미지 워터마크 감지 결과 (watermark_detection_results.confidence >= 0.7) 발생 시
    imageRightsStatus 를 UNCLEAR 로 자동 강등. 운영자 명시 override 없이는 게시·광고 차단.
    18-lock #4 (권리 불명확 SKU 광고 금지) 의 자동 enforcement.
```

**근거**:
- R18-4 (이준혁) 마이그레이션 `20260524220500_watermark_and_rights_evidence` 로 데이터 모델 도입 완료 (`docs/integration/migration-apply-runbook.md` 9번 인용)
- 18-lock #4 는 광고 금지 정책만 명시했으나, 워터마크 자동 강등 enforcement 가 룰 수준에서 표면화되지 않았음
- 자기합리화 차단 — 워터마크 발견 시 "운영자가 확인할 것" 합리화 거부, 자동 강등이 디폴트

### 1-F. 신규 #23 — Ads Spy 데이터 30일 자동 anonymize (NEW-3 도입 GDPR/PII 정합)

```text
23. external_ad_snapshots 의 광고주 명·계정 ID·게시자 식별자는 수집 후 30일 경과 시
    자동 hash 마스킹. ai_score / ROAS / creative 변형 메타는 영속.
    GDPR Art. 5(1)(e) (저장 제한) + 18-lock #19 (Ads Spy 윤리) 정합.
```

**근거**:
- R13-2 (김태훈) 마이그레이션 `20260524140000_ads_spy` 로 데이터 모델 도입 완료 (마이그레이션 3번)
- R20-4 마이그레이션 `20260524240000_ads_spy_ai_score_index` 복합 인덱스 추가 (마이그레이션 11번) — 영속 데이터 우려 표면화
- Meta/TikTok API 약관 + GDPR 저장 제한 원칙 정합 — 30일 후 anonymize 표준
- NEW-3 도입 시 임채원 BizOps + 김태훈 CTO 합의 필요

### 1-G. 신규 #24 — CreativeMetric PII 마스킹 (CreativeCostLog ad_spend / purchases 영속 시)

```text
24. CreativeMetric / CreativeCostLog 의 ad_spend·purchases·revenue 집계는 영속 가능하나,
    cohort_id·user_segment·ip_country_code 식별자 필드는 30일 경과 시 자동 hash 마스킹.
    CLAUDE.md 금지사항 §6 (고객 개인정보 저장 금지 — CIG OS 는 집계 metrics만) 정합.
```

**근거**:
- CLAUDE.md 금지사항 §6 "고객 개인정보 저장 금지" 가 명시되어 있으나, CreativeCostLog / CreativeMetric 의 cohort 식별자 영속 정책이 lock 수준에서 표면화되지 않음
- Performance Loop (Turn 6) 도입 시 metrics 회수 채널에서 PII 우려 발생
- 18-lock #23 (Ads Spy) 와 정합 — 동일 30일 anonymize 표준 적용
- petshop 협의 의제 6 (channel metrics 회수 API) 와 정합

---

## 2. §16 MVP 단계 갱신 의제

### 2-A. 기존 §16 (PRD `:6095` 부근, 6단계)

CLAUDE.md 의 압축본 기준:

| Turn | 범위 |
|:--:|---|
| 1 | scaffold + Prisma 36 모델 + Phase 0 계약 |
| 2 | Module A Sourcing (mock 어댑터 + Opportunity Score + 승인 + API) |
| 3 | MongPet Connector (dry-run/create-draft + read-only/metrics) + E2E |
| 4 | Module B Creative (brief/generate/QA/approval/posts) |
| 5 | Guardrail 5종 + 단위테스트 |
| 6 | Performance Loop + Metrics + 최종 통합 |

### 2-B. R10~R12 진행 반영 갱신 의제

| Turn | 기존 범위 | R13 시점 상태 | 갱신 의제 |
|:--:|---|---|---|
| 1 | scaffold + 36 모델 | 완료 | — |
| 2 | Module A Sourcing | 완료 (R9), R10 에서 listQuerySchema 14필드 확장 | 갱신: "Module A + 다차원 필터 14축 + 차별화 9.7 (AI 피팅 IP)" |
| 3 | Connector + E2E | 완료 (R6 dry-run/create-draft + R11 read-only/metrics) | — |
| 4 | Module B Creative | 진행 중 | — |
| 5 | Guardrail 5종 | 진행 중 | 갱신: "Guardrail 5종 + 18-lock #19/#20 (Ads Spy / Reverse Image 윤리)" |
| 6 | Performance Loop | 미시작 | 갱신: "Performance Loop + NEW-4 (AI Success Score)" |
| **7 (신규)** | — | — | **NEW-1~7 도입 7건** — NEW-3 Ads Spy / NEW-5 다채널 Connector / NEW-6 Saturation Score / NEW-7 Reverse Image / NEW-1 Custom Sourcing / NEW-2 Multi-supplier / NEW-4 AI Success Score |

### 2-C. Turn 7 우선순위 (R13 권고)

R12 인사이트 (`product-insights.md:21`) 기반:
1. NEW-3 Ads Spy (CAC −15%)
2. NEW-1 Custom Sourcing (ROAS +20%)
3. NEW-4 AI Success Score (승인 전환율 +15%)
4. NEW-2 Multi-supplier (공급가 −7%)
5. NEW-5 다채널 — **ADR 옵션 B 채택 시 진행**, 옵션 A 채택 시 폐기
6. NEW-6 Saturation Score
7. NEW-7 이미지 역검색

---

## 3. §1.3 핵심 가치명제 — 갱신 의제

PRD 초반 (현재 위치 미확인, [추정]) 의 "AI 피팅·사이즈 IP" 명제에:

```
운영 효율은 외부와 동등 (다차원 필터·Ads Spy·역검색),
검증·권리·피팅은 우리만 (18-lock + 5 Guardrail + AI 피팅 IP).
```

근거: R11 인사이트 (`product-insights.md:13-16`) — MongPet 차별화 자산 3종 양보 불가.

---

## 4. 적용 절차

1. **사용자 승인** — 본 의제 #19/#20 (옵션에 따라 #21) 등재 여부
2. **NEW-5 ADR 옵션 선택** — A/B/C
3. PRD §18 본문 직접 편집 (`docs/cig-os-prd.md:1458` 이후 #19, #20 추가)
4. PRD §16 본문 직접 편집 (Turn 7 신규 행 추가)
5. CLAUDE.md 의 18-lock 압축본 동기화
6. shared/types/ 의 ProductDraft 스키마 협의 (옵션 B 시)

---

## 5. 참조

- ADR: `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`
- 협의-AGENDA (전환 전): `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-協議-AGENDA.md`
- **petshop COMPLETED-REPORT (cross-link)**: `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-COMPLETED-REPORT.md`
- R12 인사이트: `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md`
- product-insights: `docs/domain-knowledge/product-insights.md`
- PRD 18-lock: `docs/cig-os-prd.md:1448-1458`
- PRD Channel Connectors: `docs/cig-os-prd.md:1700-1706`, `:4986-4992`
- PRD 책임 분리: `docs/cig-os-prd.md:4960-4965`

---

## 6. 사용자 명시 sign-off 의제

> **사용자 명시 sign-off 필요** — 아래 3개 항목은 사용자 명시 승인 후만 진행. 임의 판단 절대 금지.

```
[ ] amendments #21 PRD §18 본문 편입 (사용자 명시 승인)
    → docs/cig-os-prd.md:1458 이후 #21 항목 직접 편집
    → CLAUDE.md 압축본 18-lock 동기화

[ ] schemaVersion 갱신 (별 PR — 양쪽 동시)
    → CIG OS: shared/types/import-request.ts + X-MongPet-Schema-Version 기본값
    → petshop: docs/integration/external-connector-contract.md 헤더 + Zod 스키마
    → 양 리포 동시 머지, backward compatibility 30일 deprecated

[ ] 사용자 명시 변경 없으면 본 문서대로 진행
    → 8 의제 모두 R22-4 강도현 권고 그대로 (변경 0)
    → Phase D Playwright 라이브 검증 진입 (쿠팡 staging 1순위)
```

**다음 Phase 권고**: Phase D — Playwright 라이브 검증 (Chrome MCP 우선, mcp__claude-in-chrome__* 진입)
