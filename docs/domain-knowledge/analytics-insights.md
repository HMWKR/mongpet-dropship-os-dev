# Analytics / 데이터 분석 인사이트 — MongPet CIG OS

> 작성자: 이도윤 (데이터 분석가)
> 형식: 발견 / 이유 / 영향 / 출처 / 다음

---

## 2026-05-24 R15-4: P2-2 KPI 대시보드 설계 + SQL 6 + BE analytics 라우트 + 테스트 PASS

- **발견**: Performance Loop P2-2 의 KPI 대시보드를 PRD §18 #9 (AI 피팅 시작률 1순위) 정합으로 설계. 5 KPI 카드 (피팅시작률/후보→승인/승인→Export/Export→게시/Sourcing run ROI) + 시계열 3 + 카테고리 4 + 의사결정 4. SQL 6 쿼리 + BE 3 라우트 + 단위 테스트 5건 (목표 4 + 인증 우회 가드 1) 모두 PASS. tsc exit 0, vitest 5/5 PASS.

- **이유**: gap-analysis-r12 §11 매출 KPI 가설 8건이 KPI 측정 인프라 부재로 검증 불가 상태였음. 후보→승인 전환율 / 피팅 시작률 / ROAS / 권리 차단율 등 핵심 지표가 ad-hoc SQL 으로만 조회 가능. KPI 대시보드 라우트화로 운영자가 일일 의사결정 시 즉시 확인 가능하게 영속화. VIEWER 까지 읽기 허용한 이유는 분석 화면이 의사결정 지원 목적이지 결정 액션이 아니라는 분리 원칙 - 단 결정 액션(approve/reject/override) 라우트는 OPERATOR+ 유지로 RBAC 일관성 회피하지 않음.

- **영향**:
  - **BE (송민호)**: analytics.ts 라우트 3종 신규. performance.ts 와 동형 패턴 (authenticate hook + workspaceId SEC-01 격리 + Prisma aggregate/count). index.ts L24 + L267 에 register 추가.
  - **FE (김하은)**: /admin/analytics 페이지 후속 작업 (R16 권고). KPI 카드 5장 + Recharts 3 차트 + 카테고리 비교 + 의사결정 분포. 응답 형식 (kpi-dashboard.md §5-3) 그대로 사용.
  - **데이터 (김시우)**: SQL 6 쿼리 인덱스 검증 (EXPLAIN ANALYZE) - sourcing_candidates.(workspace_id, created_at), creative_metrics.(post_id, metric_type, collected_at) 필수.
  - **18-lock 정합**: #4 (이미지 권리 SKU 광고 금지) → Q4 SQL 검증. #9 (AI 피팅 시작률 1순위) → KPI 카드 #1.

- **출처**:
  - 설계 SSoT: `docs/integration/kpi-dashboard.md` (452 줄, §0~§9)
  - 라우트: `server/src/routes/analytics.ts` (405 줄, 3 엔드포인트 + 5 KPI 계산 함수)
  - 등록: `server/src/index.ts` L24 import + L267 register
  - 테스트: `server/src/test/routes/analytics.test.ts` (253 줄, 5 케이스 PASS)
  - SQL 6 인용: Q1 후보→승인 / Q2 AI 피팅시작률 / Q3 Saturation ROAS / Q4 권리 차단율 / Q5 Sourcing run / Q6 Custom SourcingRequest deadline
  - 기존 패턴: `server/src/routes/performance.ts` (4단계 간접 스코프), `server/src/routes/ads-spy.ts` (Prisma count + Promise.all 패턴)

- **다음**:
  1. **즉시 (R15-4 후속)**: 김하은 FE-UI 가 `/admin/analytics` 페이지 구현 (Recharts + KPI 카드 + 시계열 차트).
  2. **R16+**: SQL 6 쿼리 EXPLAIN ANALYZE 로 인덱스 효율 검증. 후처리 필요 시 별도 `(workspace_id, created_at DESC)` 인덱스 추가.
  3. **R17+**: ROI 산식 정확화 - 현 단계는 후보당 월 10건 판매 추정. petshop Connector metrics 회수 후 실 매출 기반 산식 적용.
  4. **R18+**: KPI 임계값 알림 룰 NotificationRule.event 추가 - `KPI_FITTING_RATE_RED` (15% 미만) / `KPI_ROI_RED` (10k 미만) Slack 통지.
  5. **R19+**: KPI 비교 기간 (전 30일 대비) 산출 추가 - kpi-dashboard.md §1-2 트렌드 표시 규칙 (▲/▼/─) 자동화.

---

## 2026-05-24 R15-4 자기검증 노트: 데이터 분석가 페르소나 적용 회피 0건

- **발견**: 본 R15-4 작업은 "이 정도면 충분" / "테스트 3 케이스면 충분" / "VIEWER RBAC 완화하니까 분석 화면이라 OK" 등 자기합리화 패턴 0건 발현. 명세 그대로 5 KPI + 6 SQL + 3 라우트 + 4 테스트 (실제 5 PASS) 구현. ROI 산식이 추정값인 점 명시 인용. 16-lock #4/#9 정합 검증.

- **이유**: data-analyst.md 페르소나 + uncompromising-rigor §3 (All Findings Are Defects) 정합. "분석은 추정이라 명시"는 강등이 아니라 [추정] 마커 인용으로 정직 보고. ROI 산식 부정확하니 카드 제외 합리화 거부 - 영속 후 R17 정확화 약속.

- **영향**: 다른 페르소나(BE 송민호, FE 김하은) 작업 시 동일 검증 적용 권고 - 각 페르소나의 인사이트 파일에 자기합리화 0건 검증 노트 추가.

- **출처**: rigor §3 / 본 작업 §8 자기검증 / data-analyst.md L17-22 작업 규칙.

- **다음**: 김시우 데이터 리드에게 본 인사이트 전달 (cross-domain). SQL 6 쿼리 EXPLAIN ANALYZE 검증 시 동일 무자비성 적용.

---

## 2026-05-24 R21-4: 매출 가설 8건 검증 절차 + KPI 운영 Runbook + SQL 신규 4 + BE 라우트 확장

- **발견**: R12 김나현이 등재한 매출 가설 8건 (NEW-3 CAC -15% / NEW-1 ROAS +20% / NEW-4 승인 +15% / NEW-2 공급가 -7% / NEW-6 ROAS +30% / NEW-7 협상력 +10% / NEW-5 매출 +35-40% / 인플루언서 LTV +25%) 의 [추정] 마커를 측정 데이터로 [검증됨] / [부분 적중] / [미달] / [표본 부족] 4분류 갱신하기 위한 표준 절차 SSoT 신규. 측정 인프라 현재 상태 매트릭스로 즉시 측정 가능 4건 (NEW-3, NEW-4, NEW-6, NEW-2) + T+30 누적 후 측정 4건 (NEW-1, NEW-7, NEW-5, 인플루언서) 분리. 가설 1건당 6단계 검증 표준 절차 (베이스라인 / 도입 / A/B 분리 / 측정 / 통계 검정 / 결과 분류). 신규 SQL 4 (Q7~Q10) + analytics.ts 라우트 1 (hypothesis-validation) + 단위 테스트 4 (5+4=9 PASS) 영속.

- **이유**: R12 매출 가설 8건이 모두 [추정] 표시 그대로 R15-4 R20+ 까지 검증되지 않음 — 운영자가 가설 효과를 측정하지 못하면 R12 우선순위 (P1 NEW-1~7) 의사결정 신뢰도 부재. 즉시 측정 가능 4건 우선 측정 시작 + T+30 누적 후 측정 4건 의제 분리로 검증 진척도 매주 KPI 회의에서 가시화 가능. 통계적 유의성 임계 (n >= 100 + p < 0.05 Welch t-test) 명시로 [표본 부족] 4번째 분류 강등 합리화 차단. CreativeMetric.metric_type=ad_spend / purchases 영속 [미확인] 발견은 R22 우선 의제로 즉시 등재 (강등 합리화 거부 — 송민호 BE 가 cron 수집 라우트 추가 필요).

- **영향**:
  - **BE (송민호)**: analytics.ts L406-612 신규 라우트 hypothesis-validation 1종 (8 hypothesis IDs / 3 status enum / 표본 충분성 임계 100 / treatment-control count 추산). 기존 라우트 3 (kpi-summary / funnel / category-comparison) 회귀 0. tsc exit 0 + vitest 9/9 PASS. R22 의제: CreativeMetric.metric_type=ad_spend / purchases 수집 cron 영속 필수 — 본 절차 Q7/Q9/Q10 SQL 작동 전제.
  - **FE (김하은)**: /admin/analytics 페이지에 "가설 진행" 섹션 신규 권고 — hypothesis-validation 라우트를 8 hypothesis IDs 순회 호출하여 진행 상태 카드 8장 표시. status (READY_TO_MEASURE / INSUFFICIENT_SAMPLE / PENDING_INFRA) 3색 토큰.
  - **데이터 (김시우)**: SQL 신규 4 (Q7~Q10) EXPLAIN ANALYZE 권고. Q7 ad_inspirations + creative_metrics 조인 비용 가장 큼 — (post_id, metric_type) 복합 인덱스 확인. Q9 saturation_bucket_4 JSONB 추출 비용 — breakdown JSONB GIN 인덱스 검토.
  - **마케터 (김나현)**: R12 §11 매출 가설 8건 표를 본 절차 결과 회수 후 [검증됨]/[부분 적중]/[미달]/[표본 부족] 4분류로 update — R24+ 시점에 R12 인사이트 갱신.
  - **BizOps (임채원)**: kpi-operating-runbook.md §1 주간 KPI 리뷰 (월 09:00 KST 45분) 채택 — Slack #kpi-weekly 채널 cron 자동 게시 운영 의제.

- **출처**:
  - SSoT 신규: docs/operations/kpi-operating-runbook.md (204 줄, §0~§7) — 주간 KPI 리뷰 / 임계 알림 / 회의록 템플릿 / 데이터 이상치 대응 6단계
  - SSoT 신규: docs/operations/hypothesis-validation-procedure.md (411 줄, §0~§9) — 가설 8건 측정 표준 절차 + SQL 신규 4
  - 코드: server/src/routes/analytics.ts L406-612 (라우트 1 신규, 208 줄 추가)
  - 테스트: server/src/test/routes/analytics.test.ts L254-330 (4 케이스 추가, 5+4=9 PASS)
  - 선행 R15-4: docs/integration/kpi-dashboard.md (KPI 5 + SQL 6 + 라우트 3) — 본 R21-4 는 SQL 6 + 4 = 10 / 라우트 3 + 1 = 4 로 확장
  - 선행 R12: docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md §11 매출 가설 8건 매핑
  - ADR 인용: docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md (NEW-5 옵션 B 채택 시 매출 +35-40%)

- **다음**:
  1. **R22-1**: 송민호 BE — CreativeMetric.metric_type=ad_spend / purchases 수집 cron 영속 (본 절차 Q7/Q9/Q10 작동 전제, [미확인] -> [검증됨] 갱신)
  2. **R22-2**: 김하은 FE-UI — /admin/analytics 페이지 "가설 진행" 섹션 (8 hypothesis 카드 + status 3색 토큰)
  3. **R23-1**: 이도윤 — T+30 시점 NEW-3 / NEW-4 / NEW-2 1차 측정 + 본 인사이트 갱신 ([추정] -> [검증됨] / [부분 적중] / [미달] / [표본 부족] 4분류)
  4. **R23-2**: 강도현 + petshop BE Lead — petshop channelVariants 협의 진행 + NEW-5 측정 가능 시점 확정
  5. **R24+**: T+90 시점 NEW-6 / NEW-1 / NEW-7 / 인플루언서 2차 측정 + 김시우 데이터 리드 R12 §11 표 update
  6. **R25+**: KPI Weekly 회의록 8주 누적 후 임계 (25%/15% 등) 재조정 의제 — 데이터 누적 후 통계적 분포 기반 임계 정확화

