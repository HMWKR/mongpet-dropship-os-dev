# KPI 운영 Runbook — Performance Loop 주간 운영 SSoT

> 작성자: 이도윤 (데이터 분석가)
> 작성일: 2026-05-24 (R21-4)
> 선행: `docs/integration/kpi-dashboard.md` (KPI 5종 + SQL 6 + 라우트 3), `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md` (§11 매출 가설 8건)
> 위상: 운영자 + 분석가 + BizOps 가 매주 동일 절차로 KPI 를 읽고 의사결정 하기 위한 단일 작업 매뉴얼.

---

## §0. 본 Runbook 의 목적

PRD §18 #9 "AI 피팅 시작률 1순위" 정책을 운영 실무에 안착시킨다. 5 KPI 카드 + 시계열 차트 3종 + 의사결정 4분류 + 카테고리 4종을 매주 동일한 시점·동일한 절차로 검토하여, R12 매출 가설 8건의 효과 ([추정] → [검증됨]) 를 누적한다.

자기합리화 회피: "KPI 가 안정될 때까지 격주" / "데이터 부족하니 일단 격월" 같은 합리화는 본 Runbook 에서 거부한다. 표본 0건이면 0건 사실 그대로 보고하고 표본 누적 가속 조치를 회의 안건으로 올린다.

---

## §1. 주간 KPI 리뷰 — 월요일 9시 정기 세션

### 1-1. 시간/주체/소요

| 항목 | 값 |
|---|---|
| 정기 시간 | 매주 월요일 09:00–09:45 KST (45분) |
| 주재 | 김시우 데이터 리드 |
| 필수 참석 | 이도윤 (분석), 김나현 (마케터), 송민호 (BE), 임채원 (BizOps) |
| 선택 참석 | 강도현 (CEO), 김태훈 (CTO) — KPI #1 #5 RED 발생 시 자동 호출 |
| 자료 위치 | `/admin/analytics` 페이지 (R16 김하은 FE 완료 후) + `kpi-summary` API 응답 캡처 |

### 1-2. 9시 직전 자동 수집 (5분, 송민호 BE)

월요일 08:55 cron 가 다음 3 API 를 호출하여 회의 자료를 생성한다:

```text
GET /api/analytics/kpi-summary?from=<지난 월요일 00:00 KST>&to=<오늘 00:00 KST>
GET /api/analytics/funnel?from=<지난 월요일>&to=<오늘>
GET /api/analytics/category-comparison?from=<지난 월요일>&to=<오늘>
```

회의 시작 시점에 응답 JSON 3건이 Slack `#kpi-weekly` 채널에 자동 게시.

### 1-3. 회의 진행 순서 (45분)

| 구간 | 시간 | 진행 | 산출 |
|---|---:|---|---|
| 1. KPI 5장 빠른 점검 | 09:00–09:10 (10분) | 이도윤 | GREEN/YELLOW/RED 상태 + 전주 대비 트렌드 |
| 2. RED 카드 원인 분석 | 09:10–09:25 (15분) | 발생자가 발제 | 가설 명시 + 회기당 1건 액션 아이템 |
| 3. 카테고리 비교 + 의사결정 분포 | 09:25–09:35 (10분) | 임채원 | 4 카테고리 균형 + 4 결정 유형 분포 |
| 4. R12 가설 8건 진척도 점검 | 09:35–09:40 (5분) | 김나현 | 가설별 측정 가능 여부 + 누적 일수 |
| 5. 액션 아이템 확정 + 차주 의제 | 09:40–09:45 (5분) | 김시우 | 회의록 §3 템플릿 작성 |

---

## §2. 5 KPI 카드 + 시계열 차트 해석 가이드

### 2-1. KPI 별 임계 + 알림 룰

| # | KPI | GREEN | YELLOW | RED | 알림 채널 |
|:-:|---|---:|---:|---:|---|
| 1 | AI 피팅 시작률 | ≥25.0% | 15.0–24.9% | <15.0% | Slack `#kpi-fitting` + RED 시 CEO 즉시 호출 |
| 2 | 후보→승인 전환율 | ≥40.0% | 20.0–39.9% | <20.0% | Slack `#kpi-sourcing` |
| 3 | 승인→Export 전환율 | ≥85.0% | 60.0–84.9% | <60.0% | Slack `#kpi-ops` |
| 4 | Export→게시 전환율 | ≥90.0% | 70.0–89.9% | <70.0% | Slack `#kpi-ops` (petshop drift 신호) |
| 5 | Sourcing run당 ROI | ≥50,000원/h | 10,000–49,999원/h | <10,000원/h | Slack `#kpi-roi` |

### 2-2. KPI #1 (AI 피팅 시작률) 우선 정책 — PRD §18 #9 정합

PRD §18 #9 가 KPI #1 을 "1순위 성과 지표" 로 명시한 이유: MongPet 차별화 자산인 AI 피팅 IP 가 실사용자에게 가치를 전달하는지 측정하는 최단 신호이기 때문이다. 따라서 다음 정책을 강제한다:

1. KPI #1 RED (15.0% 미만) 2주 연속 발생 시 자동 회의 안건 격상: 김나현 + 김수진(콘텐츠 디렉터, R-future) 합동 콘텐츠 재기획 의제.
2. KPI #1 YELLOW (15.0–24.9%) 4주 연속 발생 시 A/B 테스트 의무 — 피팅 CTA 위치 / 카피 / 첫 프레임 3축 중 1축 변형.
3. KPI #1 GREEN (≥25.0%) 8주 연속 유지 시 목표 상향 검토 (30.0% 목표화) — 자기합리화 "이미 충분" 차단.

### 2-3. 시계열 차트 3종 해석

| 차트 ID | 정상 패턴 | 이상 패턴 → 조치 |
|---|---|---|
| chart-fitting-revenue | 피팅률 25% 안팎 + 매출 동행 상승 | 피팅률 하락 + 매출 상승 → 콘텐츠 외 채널 효과 확인 (UTM 검토) |
| chart-conversion-funnel | 4단계 깔때기 단조 감소 (1→0.4→0.85→0.9) | 2단계 (승인) 가 1단계보다 작지 않으면 데이터 오염 — 즉시 데이터 검토 |
| chart-category-roas | APPAREL 우세, HARNESS/LEASH 보조 | ACCESSORY 가 APPAREL 추월 시 §3 카테고리 전략 재검토 |

### 2-4. 트렌드 표시 규칙 (kpi-dashboard.md §1-2 재인용)

- 상승 (+0.5pp 이상): 녹색 ▲
- 하락 (-0.5pp 이상): 적색 ▼
- 보합 (절댓값 0.5pp 미만): 회색 ─
- ROI 는 백분율 변화 동일 규칙 (전주 ROI 대비 +5% 이상 ▲, -5% 이상 ▼)
- 표본 0건일 때만 N/A — "데이터 부족" 합리화 차단

---

## §3. 회의록 템플릿

다음 형식을 `docs/operations/kpi-weekly/YYYY-MM-DD.md` 파일로 매주 게시:

```markdown
# KPI Weekly — YYYY-MM-DD

## 1. KPI 5장 (전주 대비)
| # | KPI | 값 | 상태 | 전주 Δ |
|:-:|---|---:|:-:|---:|
| 1 | AI 피팅 시작률 | XX.X% | GREEN | ▲ X.Xpp |
| 2 | 후보→승인 | XX.X% | YELLOW | ─ |
| 3 | 승인→Export | XX.X% | GREEN | ▼ X.Xpp |
| 4 | Export→게시 | XX.X% | GREEN | ─ |
| 5 | Sourcing ROI | XXk/h | YELLOW | ▲ X% |

## 2. RED 카드 원인 분석
(RED 0건이면 "RED 0건 — 임계 검토 의제 차주 안건" 명시)

## 3. 카테고리 + 의사결정 분포
- APPAREL: 후보 N건 / 승인 X% / avg score
- HARNESS / LEASH / ACCESSORY
- APPROVE / HOLD / REJECT / WATCHLIST 비율

## 4. R12 가설 8건 진척
| ID | 가설 | 측정 가능 시점 | 누적 일수 | 상태 |
|---|---|---|---:|---|
| NEW-3 Ads Spy → CAC -15% | T+30 | N일 | [측정 중 / 미달 / 적중] |
| ...

## 5. 액션 아이템
- [ ] (담당: ) (마감: ) (내용: )

## 6. 차주 의제
- ...
```

---

## §4. 데이터 이상치 대응 절차

### 4-1. 이상치 판단 기준

다음 중 1건이라도 충족 시 "이상치 인지" 단계로 진입한다:

1. KPI #2 가 1단계 (후보 수) 보다 크다 (논리 위반)
2. KPI #1 fitting_starts 가 impressions 보다 크다 (수집 오류)
3. KPI 값이 전주 대비 ±30%p 이상 변동 (실 운영 변화로 설명 불가능)
4. 카테고리 4종 중 하나의 후보 수가 누적 0건인데 평균 점수 > 0 (데이터 불일치)
5. Sourcing run 의 candidates 수가 0인데 ROI > 0 (산식 오류)

### 4-2. 대응 6단계

```text
1. 인지: Slack `#kpi-anomaly` 에 자동 알림 (4-1 조건 발화 시 cron)
2. 격리: 해당 KPI 카드를 회의에서 일시 제외 (대신 사실 그대로 게시)
3. 검토: 송민호 BE 가 SQL 직접 실행 (Q1~Q10) → 응답 비교
4. 원인:
   a. 수집 오류 (어댑터 / petshop metrics drift) → 김태훈 CTO + 송민호
   b. 산식 오류 (analytics.ts / Q SQL) → 이도윤 + 김시우
   c. 시간대 누락 (UTC ↔ KST 경계) → 송민호 (SQL `AT TIME ZONE` 검증)
   d. RBAC 누락 (다른 workspace 혼합) → 이준혁 (보안)
5. 수정: 원인별 PR + 단위 테스트 추가
6. 사후: 회의록에 이상치 사례 기록 + Runbook §4-1 기준 보강
```

### 4-3. 자기합리화 차단

- "한 번 튄 것이라 무시" 거부 — 1회라도 4-1 발화 시 §4-2 실행
- "원인 못 찾으면 다음 주" 거부 — 미해결 이상치는 RED 와 동급으로 차주 회의 우선 안건
- "사용자가 신경 안 씀" 거부 — KPI 는 의사결정 신호. 운영자가 신뢰 못 하면 회의 자체 무력화

---

## §5. R12 매출 가설 8건 측정 시점 + 우선순위

> 상세 측정 SQL/지표 정의는 `docs/operations/hypothesis-validation-procedure.md` (본 Runbook 의 부속 SSoT).

| 우선 | 가설 ID | 측정 시작 | 1차 평가 | 측정 책임 |
|:-:|---|:-:|:-:|---|
| 1 | NEW-3 Ads Spy → CAC -15% | 즉시 (R13-2 영속) | T+30 | 이도윤 + 김나현 |
| 2 | NEW-4 AI Score → 승인 전환 +15% | 즉시 (OpportunityScore.score 영속) | T+30 | 이도윤 |
| 3 | NEW-6 Saturation → 신상 ROAS +30% | 즉시 (breakdown.saturationScore 영속) | T+90 | 이도윤 + 김시우 |
| 4 | NEW-2 Multi-supplier → 공급가 -7% | 즉시 (어댑터 메타) | T+30 | 김시우 |
| 5 | NEW-1 Custom Sourcing → ROAS +20% | T+30 (요청 누적 후) | T+90 | 임채원 + 이도윤 |
| 6 | NEW-7 Magic Search → 협상력 +10% | T+30 (역검색 사용 누적) | T+90 | 임채원 |
| 7 | NEW-5 (옵션 B) → 매출 +35-40% | petshop channelVariants 협의 완료 후 | T+90 | 강도현 + 이도윤 |
| 8 | 인플루언서 투트랙 → LTV +25% | T+30 (cohort 누적) | T+90 | 김나현 + 이도윤 |

**즉시 측정 가능 4건**: NEW-3, NEW-4, NEW-6, NEW-2 — 영속 인프라(라우트/모델)가 이미 R13-R15 구현 완료.
**T+30 누적 후 4건**: NEW-1, NEW-7, NEW-5, 인플루언서 — 운영자가 누적 데이터를 만들어야 의미 있는 측정 가능.

---

## §6. 자기검증 (Iron Law)

- 자기합리화 0: "주간 너무 잦으니 격주" / "표본 부족하니 격월" 합리화 차단. 매주 09:00 KST 고정.
- All Findings Are Defects: 이상치는 RED 와 동급 안건. 강등 0.
- 검증 [검증됨]: PRD §18 #9 (1순위) / `analytics.ts` 라우트 3종 / `kpi-dashboard.md` SQL 6 / `sourcing-gap-analysis-r12` §11 가설 8건.
- 검증 [추정]: 임계 GREEN/YELLOW/RED 경계 (25.0/15.0 등) — R21+ 누적 데이터 후 재조정 의제.
- 18-lock 정합: #9 (AI 피팅 시작률 1순위) → §2-2 우선 정책. #4 (이미지 권리) → Runbook 직접 영향 없으나 카테고리 비교에서 권리 차단율 SQL Q4 인용.

---

## §7. 다음 라운드 권고

| 우선 | 작업 | 담당 |
|:-:|---|---|
| 1 | R22+ Notification Rule 추가 — KPI #1 RED 2주 연속 자동 Slack | 임채원 + 송민호 |
| 2 | R22+ FE `/admin/analytics` Recharts 차트 3종 영속 | 김하은 |
| 3 | R23+ KPI 임계 경계 (25%/15%) 누적 데이터 기반 재조정 | 이도윤 + 김시우 |
| 4 | R24+ 가설 8건 1차 측정 결과 회수 → R12 [추정] → [검증됨] 갱신 | 이도윤 (본 인사이트) |
| 5 | R25+ KPI Weekly 회의록 8주 누적 후 trend 회고 | 김시우 |
