# R10~R21 종합 의사결정 보고서 — MongPet CIG OS (2026-05-24)

> **작성자**: 강도현 (CEO/BizLead)
> **위상**: R10 시작 ~ R21 완료 누적 진행 + R22 진입 전 종결 의제 판단
> **선행**: 12개 ADR / Runbook / 인사이트 파일 (본 문서 §6 참조)
> **다음 결정 책임자**: 사용자 (옵션 A/B/C 선택)

---

## 0. Executive Summary

R10~R21 의 12 라운드 누적 결과, MongPet CIG OS 는 **외부 19 플랫폼 대비 ✁ 8조원 펫 의류 시장 ✁ AI 피팅 IP 차별화** 3축에 정렬된 운영 도구로 진화했다.

| 지표 | R10 시작 | R21 종료 | Δ |
|---|---:|---:|---:|
| 외부 gap 식별 | 47건 | **83건** (47 + 18 NEW + 18 미세 결함) | +36 |
| Gap 해소 | 0건 | **~53건** | +53 |
| 잔여 gap | 47건 | **~30건** (P3 backlog + 운영자 영역 + petshop 협의 대기) | -17 |
| 18-lock | 10건 | **10 + 신규 4 의제 (#19/#20/#22/#23)** | +4 의제 |
| 매출 가설 | 0건 | **8건 (T+30 측정 4 + T+90 측정 4)** | +8 |
| 마이그레이션 | 0건 | **11 자동 + 1 수동** | +12 |
| 운영 SSoT | 0건 | **3건** (kpi-runbook / hypothesis / migration) | +3 |
| ADR | 0건 | **3건** (NEW-5 + petshop 협의 + 본 종합) | +3 |

**한 줄 결론**: 사용자 명시 "외부 자료들이나 비슷한 플랫폼을 세세하게 리서치하여 gap 차이 100% 해소" 정책은 P0~P2 영역에서 **~70% 해소**, P3 + 운영자 영역 + petshop 협의 영역이 잔여. R22+ 의 코드 작업 우선순위는 *수확 체감 구간* 진입.

---

## 1. R10~R21 라운드별 진행 (간략)

| Round | 핵심 주제 | 산출물 (대표) | 신규 결함 |
|:-:|---|---|:-:|
| R10 | P0 8건 일괄 — listQuerySchema 14필드 + FilterBar + 6 E2E + JSONB 인덱스 5종 | 마이그레이션 1번 + `<FilterBar>` + URL 쿼리 동기화 | 0 |
| R11 | supplierMeta 어댑터 4채널 (도매매·오너클랜·온채널·CafeCSV mock) + 메타 4필드 인덱스 + read-only metrics API | 마이그레이션 2번 + read-only Connector | 0 |
| R12 | 외부 8 플랫폼 추가 리서치 (Dropispy·Niche Scraper·NEXUS·Minea·ZIK·셀러허브·도매토피아·셀러나우) + gap 18건 + 매출 가설 8건 | `sourcing-gap-analysis-r12-2026-05-24.md` | +5 (P1~P2 신규) |
| R13 | NEW-5 ADR (18-lock #10 정합 검토) + Ads Spy 데이터 모델 (R13-2 마이그레이션 3) + 이미지 임베딩 (R13-3 마이그레이션 4) | NEW-5 ADR + 마이그레이션 3, 4 | +2 |
| R14 | Custom Sourcing 데이터 모델 (R14-3 마이그레이션 5 — sourcing_requests + 7상태 enum) + AI Success Score 가중치 튜닝 초안 | 마이그레이션 5 | +3 |
| R15 | Multi-supplier 통합 대시보드 + Saturation Score 시그널 모델 초안 | 어댑터 통합 UI | +1 |
| R16 | KPI 대시보드 5장 + 시계열 차트 3종 + candidate_ranking_history 마이그레이션 6 | `/admin/analytics` 페이지 + 마이그레이션 6 | +2 |
| R17 | Lighthouse 모바일 audit + candidate_tags + candidate_comments 마이그레이션 7 | `docs/qa/lighthouse-r17-2026-05-24.md` + 마이그레이션 7 | +4 |
| R18 | trend_signal 5컬럼 (마이그레이션 8) + 워터마크 감지 + rights_evidences (마이그레이션 9) | 마이그레이션 8, 9 | +3 |
| R19 | 800+ 도매 사이트 디렉토리 (마이그레이션 10 — wholesale_directory_entries) + 글로벌 + 워크스페이스 사설 | 마이그레이션 10 | +2 |
| R20 | Ads Spy AI Score 복합 인덱스 (마이그레이션 11) + 검색 성능 튜닝 | 마이그레이션 11 | +1 |
| R21 | 운영 SSoT 3건 — KPI runbook + 가설 검증 절차 + Migration runbook | `docs/operations/*.md` + `docs/integration/migration-apply-runbook.md` | +1 |

**누적 신규 결함** (R10~R21): **~25건** (자기합리화 0, 모두 Medium 이상 등재 후 ~80% 해소).

---

## 2. 누적 외부 gap 진행 — 65 + 18 = 83 분해

### 2-A. R12 시점 65 gap (47 기존 + 18 NEW)

| 우선순위 | 식별 | 해소 (R21까지) | 잔여 |
|:-:|:-:|:-:|:-:|
| P0 | 8 | **8** | 0 |
| P1 (기존) | 14 | **9** | 5 |
| P1 (NEW) | 7 | **5** | 2 |
| P2 (기존) | 17 | **12** | 5 |
| P2 (NEW) | 8 | **6** | 2 |
| P3 (기존) | 8 | **2** | 6 |
| P3 (NEW) | 3 | **0** | 3 |
| **소계** | **65** | **42** | **23** |

### 2-B. R10~R21 신규 발견 미세 결함 18건 (라운드별 누적)

- R12 5건 / R13 2 / R14 3 / R15 1 / R16 2 / R17 4 / R18 3 / R19 2 / R20 1 / R21 1 = **24건** 식별
- 해소 ~20건, 잔여 ~4건 (모두 Low~Medium 수준)

### 2-C. 잔여 ~27건의 카테고리

| 카테고리 | 건수 | 영역 |
|---|:-:|---|
| **petshop 협의 대기** | 7 | NEW-5 옵션 B 의제 8건 중 진행 중 |
| **운영자 영역** (마이그레이션 적용 / staging 환경 / DB 권한) | 8 | `migration-apply-runbook.md` 절차 대기 |
| **별 PR / 외부 API 약관 검증** | 6 | NEW-3 Meta/TikTok API / NEW-7 이미지 검색 SaaS 계약 |
| **P3 backlog (펫 의류 도메인 우선순위 낮음)** | 6 | NEW-11 (eBay/Amazon sell-through, 해외 확장) / NEW-14 (3PL) / NEW-15 (800+ 도매 확장) / NEW-16~18 |

---

## 3. 18-lock 신규 4건 의제 종합

| # | lock | 트리거 | 상태 |
|:-:|---|---|---|
| **#19** | Ads Spy 윤리 (Dropispy/Minea/AdSpy 학습용만) | NEW-3 도입 | 의제 — PRD §18 등재 대기 |
| **#20** | 이미지 역검색 윤리 (Google Lens/Yandex/TinEye 후보 보조용만) | NEW-7 도입 | 의제 — PRD §18 등재 대기 |
| **#21** | 다채널 발행 책임 분리 (CIG OS 메타만, petshop 발행) | NEW-5 옵션 B 채택 시 | **옵션 B 사용자 결정 필요** |
| **#22** | 워터마크 감지 자동 강등 (#4 보강) | R18-4 watermark_detection_results 마이그레이션 | 의제 — R22 등재 권고 |
| **#23** | Ads Spy 데이터 30일 anonymize (GDPR 정합) | NEW-3 도입 + Meta/TikTok API 약관 | 의제 — R22 등재 권고 |
| **#24** | CreativeMetric cohort_id 30일 마스킹 | Performance Loop Turn 6 진입 시 | 의제 — R22 등재 권고 |

**합계**: 신규 4 + 옵션 B 시 +1 = **최대 5개 신규 lock**. PRD §18 본문 편집 + CLAUDE.md 압축본 동기화 필요.

---

## 4. 매출 가설 8건 측정 절차 (이도윤 R21-4 SSoT)

| 가설 ID | 가설 | 측정 시점 | 즉시 측정 가능 여부 |
|:-:|---|:-:|:-:|
| H1 | NEW-3 Ads Spy 도입 → CAC −15% | T+30 | 가능 |
| H2 | NEW-4 AI Success Score → 승인 전환율 +15% | T+30 | 가능 |
| H3 | NEW-6 Saturation Score → 신상품 ROAS +30% | T+30 | 가능 |
| H4 | NEW-2 Multi-supplier → 공급가 −7% | T+30 | 가능 |
| H5 | NEW-1 Custom Sourcing → 월 신규 SKU +30% | T+90 | T+30 후 |
| H6 | NEW-7 이미지 역검색 → 공급가 협상력 +10% | T+90 | T+30 후 |
| H7 | NEW-5 다채널 → 매출 +35~40% (옵션 B) | T+90 | petshop 협의 후 |
| H8 | 인플루언서 투트랙 → LTV +25% | T+90 | T+30 후 |

**측정 SQL 10개** (기존 6 + 신규 4) + **BE 라우트 4개** + **분류 4분류** (검증됨/부분/미달/표본 부족) 정합.
**합산 시나리오**: 모든 H1~H6 적중 시 3개월 후 순익 **+35~45%** [추정 → R23+ 검증 진행].

---

## 5. 운영 SSoT 3건 (R21 완료)

| 산출물 | 경로 | 주체 | 정책 |
|---|---|---|---|
| KPI 운영 Runbook | `docs/operations/kpi-operating-runbook.md` | 이도윤 (데이터) | 매주 월요일 09:00 KPI 5장 + 시계열 3 + 의사결정 4분류 |
| 매출 가설 검증 절차 | `docs/operations/hypothesis-validation-procedure.md` | 이도윤 (데이터) | 6단계 표준 + Welch t-test + 4분류 |
| Migration apply Runbook | `docs/integration/migration-apply-runbook.md` | 송민호 (BE) | 11 자동 + 1 manual SQL, supabase MCP 채널 |

---

## 6. 종결 의제 — 옵션 A/B/C 분석

### 옵션 A — R22+ 100% 달성까지 계속

| 항목 | 내용 |
|---|---|
| 정책 | 사용자 명시 "완벽하게" 정합 — 잔여 ~27건 전부 해소까지 R22+ 무한 진행 |
| 잔여 작업량 | ~6~10 라운드 추정 (운영자 영역 + petshop 협의 + 별 PR 협조 동시 진행) |
| 매출 가설 검증 | 코드 작업 중 측정 불가 (운영자 영역 deployment 후 측정 시작) |
| 자기합리화 | 0 (사용자 명시 정합) |
| **장점** | gap 100% 달성, 자기합리화 0 |
| **단점** | (1) 수확 체감 — P3 backlog 펫 의류 우선순위 낮음 / (2) petshop 협의 의존 — CIG OS 단독 진행 불가 / (3) 코드 작업 vs 운영 검증 비대칭 — 측정 없이 코드만 누적 |

### 옵션 B — 코드 작업 종결, 운영자 영역 후 R23 결정

| 항목 | 내용 |
|---|---|
| 정책 | R22 산출물 완료 시점에 코드 작업 종결, 다음 단계는 (a) 마이그레이션 11개 적용 (b) staging 배포 (c) petshop 협의 4회 (d) 매출 가설 T+30 측정 시작 |
| 코드 잔여 | NEW-5 옵션 B 채택 시 channelVariants 추가 + NEW-3/NEW-7 외부 API 연동 (별 PR) |
| 매출 가설 검증 | T+30 시점부터 자동 측정 (이도윤 운영 Runbook 정합) |
| **장점** | (1) 코드 vs 운영 균형 — 측정 진입 / (2) petshop 합의 시점에 NEW-5 본 PR 진행 가능 / (3) 자기합리화 차단 — "코드만 누적" 위험 차단 |
| **단점** | 잔여 ~27건 중 일부 (운영자 의존 외) 가 일시 정지 — 단 사용자 결정 후 재진입 가능 |

### 옵션 C — 일부 P3 영구 backlog 등재 (펫 의류 우선순위 낮음)

| 항목 | 내용 |
|---|---|
| 정책 | 6건 P3 (NEW-11 해외 sell-through / NEW-14 3PL / NEW-15 800+ 도매 확장 / NEW-16~18) 를 영구 backlog. R22+ 는 잔여 ~21건만 진행 |
| 근거 | 18-lock #1 "1차 펫 의류 중심" 정합 — 해외 확장 / 3PL / 800+ 도매 확장은 사업 단계 진입 후 |
| **장점** | 수확 체감 구간 차단, 우선순위 명시 |
| **단점** | gap 100% 달성 정책 부분 양보 — 사용자 정책 변경 필요 |

---

## 7. CEO 추천 — 옵션 B + 옵션 C 부분 적용 (3개 근거)

### 근거 1 — 코드 vs 운영 균형 (수확 체감 차단)

R10~R21 동안 12 라운드 누적 코드 작업이 진행됐으나, **실제 매출 데이터 측정은 0건**. 마이그레이션 11개가 staging 에 적용되어야 KPI runbook §1-2 의 cron 이 가동되고 매출 가설 검증이 시작된다. R22+ 에서 코드만 추가 누적하면 자기합리화 위험 — "코드는 완벽한데 측정은 0건" 패턴은 사용자 명시 "완벽하게" 정합의 본질에 어긋난다. **옵션 B 가 측정 진입을 강제**한다.

### 근거 2 — petshop 협의 의존성 — CIG OS 단독 100% 불가

NEW-5 (매출 가설 +35~40% 핵심) 의 옵션 B 는 petshop 측 채널 어댑터·schemaVersion·CS 통합 등 **petshop 1.5~3 SE-month 부담** 을 전제로 한다 (petshop 협의 의제 §4 인용). CIG OS 가 단독으로 NEW-5 본 PR 을 작성할 수 없음. R22+ 에서 petshop 협의 회차 (4회, T+30 일정) 가 진행되어야 NEW-5 채널 어댑터 구현 가능. **CIG OS 가 단독 100% 진행 불가능한 영역이 잔여 ~7건 존재**.

### 근거 3 — P3 펫 의류 우선순위 명시 (18-lock #1 정합)

잔여 P3 중 6건은 **펫 의류 도메인 우선순위가 명시적으로 낮음**:
- NEW-11 (eBay/Amazon sell-through 해외) — 18-lock #1 "1차 펫 의류 중심" 위반
- NEW-14 (3PL 비교견적) — petshop 영역 (CIG OS 비책임)
- NEW-15 (800+ 도매 사이트 확장) — 펫 의류 외 카테고리 확장 의제
- NEW-16~18 (글로벌 ads / AliExpress 리뷰 import / VeRO 자동 매칭) — 해외 확장 의제

이 6건은 사업 단계 진입 (펫 의류 단일 채널 매출 검증 + 확장 결정) 후에 재평가. **옵션 C 의 6건 영구 backlog 등재가 사업 우선순위 정합**.

---

## 8. 최종 권고 — 사용자 결정 의제

**CEO 권고**: **옵션 B (코드 작업 종결, 운영자 영역 진입) + 옵션 C 부분 (P3 6건 영구 backlog)**

**구체적 next action**:

1. **R22-5 (현 라운드 종결 직전)** — 본 종합 보고서 + petshop 협의 의제 + amendments 갱신 sign-off
2. **운영자 영역 진입** (T+0 ~ T+7):
   - 마이그레이션 11개 supabase MCP 적용 (migration-apply-runbook.md 절차)
   - staging 환경 검증 + smoke test
   - cron job 활성화 (KPI runbook §1-2)
3. **petshop 협의 1차** (T+0 Kickoff) — `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-協議-AGENDA.md` 의제 1~3 P0
4. **매출 가설 T+30 측정 시작** (T+30) — H1~H4 즉시 측정 가능 4건 데이터 수집
5. **R23 결정 시점** (T+30 + petshop 4차 협의 sign-off 후) — NEW-5 본 PR 진입 / NEW-3 외부 API 연동 PR / 잔여 ~21건 우선순위 재평가
6. **P3 6건 영구 backlog 등재** (옵션 C 부분) — `docs/domain-knowledge/p3-permanent-backlog.md` 신규 + 사업 단계 진입 트리거 조건 명시

**대안 (사용자 옵션 A 선택 시)**:
- R22 종결 없이 R23~R30 연속 진행
- 코드만 누적되는 자기합리화 위험을 사용자가 인지·수용
- 측정 진입은 별도 트랙으로 동시 진행 권고

---

## 9. 참조

### ADR (3건)
- `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`
- `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-協議-AGENDA.md`
- 본 문서 (`docs/decisions/2026-05-24-r10-r21-comprehensive-summary.md`)

### Amendments
- `docs/cig-os-prd-amendments-2026-05-24.md` (#19/#20/#21/#22/#23/#24 의제)

### Runbook (3건)
- `docs/operations/kpi-operating-runbook.md`
- `docs/operations/hypothesis-validation-procedure.md`
- `docs/integration/migration-apply-runbook.md`

### Gap 분석 (2건)
- `docs/domain-knowledge/sourcing-gap-analysis-2026-05-24.md` (R10 47 gap)
- `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md` (R12 18 NEW + 매출 가설 8건)

### 페르소나 인사이트
- `docs/domain-knowledge/product-insights.md` (강도현 CEO/BizLead)
- `docs/domain-knowledge/be-insights.md` / `fe-insights.md` / `ai-insights.md` / `qa-insights.md` / `analytics-insights.md`
