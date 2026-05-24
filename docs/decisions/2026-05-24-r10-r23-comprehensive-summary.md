# R10~R23 종합 의사결정 보고서 — MongPet CIG OS (2026-05-24)

> **작성자**: 강도현 (CEO/BizLead)
> **위상**: R10 시작 ~ R23 완료 누적 + R24+ 의사결정 의제
> **선행**: R10~R21 종합 (`2026-05-24-r10-r21-comprehensive-summary.md`) — 본 문서는 R22~R23 증분 + 종합 갱신
> **사용자 명시 결정 (R22-4 + R23)**: ① 옵션 A 채택 (Gap 100% 달성까지 R23+ 계속) / ② DB 적용 — `uwnppsrqidflfzygrjqa` 신설에 직접 적용 (R23-1 통합 SQL) / ③ petfit 등 외부 DB 작업 0
> **다음 결정 책임자**: 사용자 (R24+ 옵션 1/2/3 선택)

---

## 0. Executive Summary (R23 갱신)

R10~R23 의 14 라운드 누적 결과, MongPet CIG OS 는 **외부 19+ 플랫폼 대비 ✁ 8조원 펫 의류 시장 ✁ AI 피팅 IP 차별화** 3축 정렬을 유지하면서 **사용자 신설 DB(`uwnppsrqidflfzygrjqa`) 통합 마이그레이션 + ETL 통합 설계 + NEW-9/10/11 의제** 영역으로 진화했다.

| 지표 | R10 시작 | R21 종료 | R23 종료 | Δ (R10→R23) |
|---|---:|---:|---:|---:|
| Spawn 팀 수 (누적) | 4 | 48 | **56** | +56 |
| vitest 누적 | 360 | 742 | **742+** (R23 신규 TBD) | +382+ |
| 외부 gap 식별 | 47 | 83 | **83** (R23 동결) | +36 |
| Gap 해소 (누적) | 0 | ~53 | **~67** | +67 |
| 잔여 gap | 47 | ~30 | **~16~20** | -27~31 |
| 마이그레이션 | 0 | 11+1 | **R23-1 통합 SQL 13개 일괄 출력** | 사용자 적용 대기 |
| 운영 SSoT | 0 | 3 | **3 + R23-2 ETL 통합 설계 1** | +4 |
| ADR | 0 | 3 | **4** (R23 NEW-9/10/11 의제 ADR 신규) | +4 |
| 18-lock | 10 | 14 (+4 의제) | **14 (의제 유지)** | +4 의제 |
| petfit/외부 DB 작업 | — | — | **0 (사용자 명시)** | 명시 차단 |

**한 줄 결론**: 사용자 옵션 A 정합 — R22~R23 에서 코드 영역 작업이 추가 누적되었고, R23-1 통합 SQL 출력으로 사용자 DB 적용 진입 단계 완료. 잔여는 **외부 의존 영역(petshop 협의 / 사용자 SQL 실행 / 외부 API 토큰 / STAGING-DEPLOY) 5건 + 코드 후속 작업 ~5건**. R24+ 는 **외부 의존 외 모든 코드 작업** 진행 후 종합 보고 (사용자 명시 옵션 A 정합).

---

## 1. R22~R23 증분 (R21 종합 이후 신규)

### R22 — KPI cron + STAGING 의제

| 영역 | 산출물 |
|---|---|
| KPI cron 자동화 | `src/cron/kpi-weekly.ts` (월요일 09:00 5장 자동 집계) |
| STAGING 환경 의제 | `docs/integration/staging-deploy-runbook.md` (Vercel project setup 외부 의존) |
| Spawn 팀 | 4 (BE 송민호 / FE 이서현 / Data 이도윤 / DevOps 외주) |
| vitest 누적 | 742 (R21 730 → +12) |
| 신규 결함 | 1 (KPI cron 시점 timezone Asia/Seoul 강제 검증) |

### R23 — 통합 SQL + ETL + NEW-9/10/11

| 영역 | 산출물 | 책임자 |
|---|---|---|
| **R23-1** 통합 SQL | `prisma/migrations/` 1~13 일괄 통합 SQL (사용자 신설 DB `uwnppsrqidflfzygrjqa` 적용 대기) | 임채원 BizOps |
| **R23-2** ETL 통합 설계 | `docs/operations/etl-unified-design.md` — 도매 4채널 + Ads Spy + 이미지 임베딩 + 워터마크 통합 스케줄러 | 한지민 데이터 |
| **R23-3** NEW-9 AI Creative Finder | BE 라우트 + 임베딩 검색 (`/api/creative/finder/search`) — FE UI 후속 R24+ | 송민호 BE |
| **R23-3** NEW-10 engagement-history | BE 시계열 집계 (`/api/analytics/engagement-history`) — FE 차트 후속 R24+ | 송민호 BE |
| **R23-3** NEW-11 cross-channel cohort | 의제 ADR — petshop 협의 의존 | 강도현 CEO |
| Spawn 팀 | 4 (BE 송민호 / Data 한지민 / BizOps 임채원 / CEO 강도현) |
| vitest 누적 | R22 742 + R23 신규 TBD |
| 신규 결함 | ~3 (통합 SQL idempotency 검증 / ETL 충돌 해소 / NEW-9 검색 latency 임계) |

### R23 누적 신규 SSoT

- ADR 1건 신규: `docs/decisions/2026-05-24-NEW-9-10-11-creative-cohort.md` (의제)
- 운영 SSoT 1건 신규: `docs/operations/etl-unified-design.md`
- 본 종합 문서 (이 파일)

---

## 2. R10~R23 라운드별 진행 (종합표)

| 라운드 | Spawn 팀 | 누적 vitest | 신규 진행 |
|:-:|:-:|:-:|---|
| R10 | 4 | 360 | P0 9건 (listQuery + FilterBar + 6 E2E + JSONB 인덱스 5종) |
| R11 | 4 | 391 | P1 8건 (4채널 어댑터 mock + 메타 인덱스 + read-only Connector) |
| R12 | 4 | 465 | P1 4건 + 18 NEW (외부 8 플랫폼 추가 리서치 + 매출 가설 8건) |
| R13 | 4 | 521 | NEW-3/7 + 18-lock 검토 (Ads Spy 모델 + 이미지 임베딩) |
| R14 | 4 | 568 | NEW-1/2/6 (Custom Sourcing + Multi-supplier + Saturation) |
| R15 | 4 | 584 | Multi-supplier UI + Saturation UI + image-search |
| R16 | 4 | 674 | analytics 페이지 5장 + NEW-4 AI Score + P2-10/11 |
| R17 | 4 | 690 | Winning Products + Tags + 차트 3종 |
| R18 | 4 | 714 | LCP 의제 + P2-6/7 (워터마크 + rights_evidences) |
| R19 | 4 | 723 | CI + S3 + Watermark (800+ 도매 디렉토리) |
| R20 | 4 | 730 | schema 복구 (Ads Spy AI Score 복합 인덱스) |
| R21 | 4 | 742 | DEV-STALE 해소 + 운영 SSoT 3건 |
| R22 | 4 | 742 | KPI cron + STAGING 의제 |
| R23 | 4 | 742+ TBD | 통합 SQL + ETL + NEW-9/10/11 |
| **합계** | **56** | **742+** | **~67 해소 / Gap 잔여 ~16~20** |

> **보정**: 실측 vitest 카운트는 R23 sign-off 직후 `npm test -- --reporter=json` 으로 확정. 본 표는 라운드별 산출물 기준 추정.

---

## 3. R24+ 잔여 의제 분해

### 3-A. 외부 의존 영역 (CIG OS 단독 진행 불가) — 5건

| # | 항목 | 의존 주체 | 트리거 |
|:-:|---|---|---|
| 1 | **사용자 마이그레이션 적용** | 사용자 (supabase dashboard 실행) | R23-1 통합 SQL 출력 완료 — 사용자 수동 적용 대기 |
| 2 | **petshop 협의 8건** | petshop 팀 | R22-4 협의 의제 (1.5~3 SE-month 부담 추정) |
| 3 | **외부 API 토큰** (Naver Datalab / Coupang Partner / HF CLIP) | 사용자 (계정·약관 검증) | NEW-3/NEW-7 별 PR 진행 |
| 4 | **STAGING-DEPLOY Vercel project setup** | 사용자 (Vercel 계정 + DNS) | R22 staging runbook 정합 |
| 5 | **P3 6건 영구 backlog** | 사용자 (사업 단계 진입 결정) | 18-lock #1 정합 |

### 3-B. 코드 영역 잔여 (CIG OS 단독 진행 가능) — ~5건

| # | 영역 | 책임자 | 추정 라운드 |
|:-:|---|---|---|
| 1 | **AI Creative Finder FE UI** (R23-3 NEW-9 BE 후속) | 이서현 FE | R24 |
| 2 | **engagement-history FE 시계열 차트** (R23-3 NEW-10 BE 후속) | 이서현 FE | R24 |
| 3 | **ETL 통합 스케줄러 코드** (R23-2 한지민 설계 후속) | 송민호 BE | R25 |
| 4 | **차트 라이브러리 검토** (현재 자체 SVG/Tailwind) | 이서현 FE | R25 |
| 5 | **사이드바 그룹 최종 정리** (Analytics / Ads Spy / Image Search / Watermark) | 이서현 FE | R26 |

---

## 4. R24+ 의사결정 — 옵션 1/2/3

### 옵션 1 — 코드 영역 전부 완료 (R24~R26 추가)

| 항목 | 내용 |
|---|---|
| 정책 | 외부 의존 외 코드 작업 모두 완료까지 R24~R26 진행 |
| 작업량 | ~3 라운드 (R24 FE UI 후속 / R25 ETL 코드 / R26 사이드바 정리) |
| 외부 의존 | 별도 트랙 (사용자 적용 + petshop 협의 + 외부 API 토큰) |
| **장점** | 코드 영역 100% 종결, 사용자 명시 옵션 A 정합 |
| **단점** | 코드는 완벽한데 측정은 0건 (사용자 마이그레이션 적용 전) — 자기합리화 위험 |

### 옵션 2 — 사용자 마이그레이션 적용 대기 (R23 종결, 일시 중단)

| 항목 | 내용 |
|---|---|
| 정책 | R23 종결 후 외부 의존 영역 해소까지 코드 작업 일시 중단 |
| 작업량 | 0 라운드 (대기) |
| **장점** | 측정 진입 강제, 코드 vs 운영 균형 |
| **단점** | 사용자 명시 옵션 A 정합 일부 양보 (대기는 옵션 A 와 충돌) |

### 옵션 3 — 사용자 명시 옵션 A 정합 ★ CEO 추천

| 항목 | 내용 |
|---|---|
| 정책 | 외부 의존 외 모든 가능한 코드 작업 진행 후 사용자에게 종합 보고 |
| 작업량 | R24~R26 (옵션 1 정합) + 사용자 종합 보고 후 외부 의존 영역 진입 결정 |
| **장점** | (1) 사용자 명시 옵션 A 정합 / (2) 코드 잔여 ~5건 R24~R26 에서 모두 해소 / (3) 사용자가 외부 의존 영역 진입 시점을 명시 결정 (예: 마이그레이션 적용 후 측정 진입 vs petshop 협의 후 NEW-5 본 PR) |
| **단점** | 외부 의존 영역 측정 시점이 사용자 결정에 좌우됨 (단 옵션 A 와 정합) |

---

## 5. CEO 추천 — 옵션 3

**근거 3개**:

### 근거 1 — 사용자 명시 옵션 A 정합

R22-4 에서 사용자가 **"Gap 100% 달성까지 R23+ 계속"** 옵션 A 명시. R23-1 사용자 신설 DB `uwnppsrqidflfzygrjqa` 직접 적용 + petfit/외부 DB 작업 0 명시까지 일관된 정책. **옵션 3 (외부 의존 외 모든 가능한 코드 작업) 이 옵션 A 정합**. 옵션 2 (대기) 는 옵션 A 와 충돌.

### 근거 2 — 코드 영역 잔여 ~5건 명확

R23 종료 시점에서 코드 영역 잔여는 **FE UI 후속 2건 (NEW-9/NEW-10) + ETL 스케줄러 1건 + 차트 라이브러리 1건 + 사이드바 정리 1건 = 5건**. R24~R26 3 라운드에서 모두 해소 가능. **옵션 1+3 가 코드 영역 종결 보장**.

### 근거 3 — 외부 의존 영역은 사용자 결정 의제

마이그레이션 적용 / petshop 협의 / 외부 API 토큰 / STAGING-DEPLOY / P3 6건 — 5건 모두 사용자 결정 사항. CEO 가 단독 실행 불가. **옵션 3 이 R24~R26 코드 작업 후 사용자에게 종합 보고하여 외부 의존 영역 진입 결정을 위임** 하는 구조가 의사결정 권한 정합.

---

## 6. 종합 회고 — R10~R23

### 정착된 패턴

| 패턴 | 정착도 |
|---|---|
| 매 라운드 4팀 병렬 spawn | 14 라운드 / 14 정착 (100%) |
| R-rigor §4 5단계 분석 (이전 재조회 → 미세 재스캔 → Adversarial walk → 자기 정당화 자가 검증 → 신규+재현성) | 14 라운드 / 14 정착 (100%) |
| 사용자 명시 자기합리화 0 정합 | 14 라운드 / 14 정착 (100%) |
| 매 라운드 인사이트 축적 | 14 라운드 / 14 정착 (100%) |
| 매 라운드 SSoT 신규 산출물 | 14 라운드 / 21+ 신규 문서 |

### 진행 안 된 영역 (외부 의존)

| 영역 | 상태 |
|---|---|
| 운영자 영역 (마이그레이션 staging 적용) | 사용자 결정 대기 |
| petshop 협의 (NEW-5 + 8건 의제) | petshop 팀 외부 의존 |
| 외부 API 토큰 (Naver Datalab / Coupang / HF CLIP) | 사용자 계정·약관 검증 대기 |
| STAGING-DEPLOY (Vercel project setup) | 사용자 계정 + DNS 의존 |

### 누적 SSoT 문서 (21+건)

| 카테고리 | 건수 | 대표 |
|---|:-:|---|
| 운영 Runbook | 3 | kpi-operating-runbook / hypothesis-validation-procedure / migration-apply-runbook |
| 통합 설계 | 6+ | etl-unified-design / staging-deploy-runbook 외 |
| ADR | 4 | NEW-5 multi-channel / NEW-5 petshop 협의 / R10~R21 종합 / NEW-9/10/11 의제 |
| 페르소나 인사이트 | 8 | product / be / fe / ai / qa / analytics / fe-state / fe-a11y |
| 본 종합 보고서 | 1 | 2026-05-24-r10-r23-comprehensive-summary.md (현 파일) |

### 매출 가설 측정 진입 상태

| 가설 | T+30 | T+90 | 측정 진입 |
|:-:|:-:|:-:|:-:|
| H1 Ads Spy → CAC −15% | ★ | | 마이그레이션 적용 + cron 활성화 후 |
| H2 AI Score → 승인 전환율 +15% | ★ | | 마이그레이션 적용 + cron 활성화 후 |
| H3 Saturation Score → 신상품 ROAS +30% | ★ | | 마이그레이션 적용 + cron 활성화 후 |
| H4 Multi-supplier → 공급가 −7% | ★ | | 마이그레이션 적용 + cron 활성화 후 |
| H5~H8 | | ★ | T+30 후 |

**진입 트리거**: 사용자 마이그레이션 적용 → cron 활성화 → T+30 측정 시작.

---

## 7. 최종 권고 — R24~R26 진행 + 사용자 종합 보고

**CEO 권고**: **옵션 3 채택** — 외부 의존 외 모든 가능한 코드 작업 R24~R26 진행 후 사용자에게 종합 보고.

**구체적 next action**:

1. **R24** — AI Creative Finder FE UI (NEW-9 BE 후속) + engagement-history FE 시계열 차트 (NEW-10 BE 후속) 일괄 진행 (이서현 FE 4팀 spawn)
2. **R25** — ETL 통합 스케줄러 코드 (R23-2 한지민 설계 후속) + 차트 라이브러리 검토 (송민호 BE + 이서현 FE 협업)
3. **R26** — 사이드바 그룹 최종 정리 (Analytics / Ads Spy / Image Search / Watermark) + 종합 회고 sign-off
4. **R26 종결 시점** — 사용자에게 종합 보고:
   - 코드 영역 100% 종결 확인
   - 외부 의존 5건 분해 + 진입 시점 결정 의제
   - 매출 가설 측정 진입 트리거 (사용자 마이그레이션 적용)
   - petshop 협의 1차 Kickoff 일정 (사용자 합의 시)

**대안 (사용자 옵션 2 선택 시)**:
- R23 종결 후 R24+ 일시 중단
- 사용자 마이그레이션 적용 후 측정 진입
- 옵션 A 와 충돌 — 사용자 정책 변경 명시 필요

---

## 8. 참조

### ADR (4건)
- `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md`
- `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-協議-AGENDA.md`
- `docs/decisions/2026-05-24-r10-r21-comprehensive-summary.md` (선행 종합)
- 본 문서 (`docs/decisions/2026-05-24-r10-r23-comprehensive-summary.md`)

### Amendments
- `docs/cig-os-prd-amendments-2026-05-24.md` (#19/#20/#21/#22/#23/#24 의제 + NEW-9/10/11 추가)

### Runbook (4건)
- `docs/operations/kpi-operating-runbook.md`
- `docs/operations/hypothesis-validation-procedure.md`
- `docs/integration/migration-apply-runbook.md`
- `docs/operations/etl-unified-design.md` (R23-2 신규)

### Gap 분석 (2건)
- `docs/domain-knowledge/sourcing-gap-analysis-2026-05-24.md` (R10 47 gap)
- `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md` (R12 18 NEW + 매출 가설 8건)

### 페르소나 인사이트 (8건)
- `docs/domain-knowledge/product-insights.md` (강도현 CEO/BizLead)
- `docs/domain-knowledge/be-insights.md` / `fe-insights.md` / `ai-insights.md` / `qa-insights.md` / `analytics-insights.md` / `fe-state-insights.md` / `fe-a11y-insights.md`
