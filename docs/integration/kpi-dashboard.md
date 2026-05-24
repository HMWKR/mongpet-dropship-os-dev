# KPI Dashboard 설계 - Performance Loop (P2-2)

작성자: 이도윤 (데이터 분석가)
작성일: 2026-05-24
버전: R15-4 (P2-2)
선행: gap-analysis-r12 §11 매출 KPI 가설 매핑 / PRD §18 권장답변 #9 (AI 피팅 시작률 1순위)

## §0. Executive Summary

| 항목 | 값 |
|---|---:|
| KPI 카드 수 | 5개 (PRD §18 #9 정합) |
| 시계열 차트 | 3개 (일/주/월) |
| 카테고리 비교 | 4종 (APPAREL/HARNESS/LEASH/ACCESSORY) |
| 의사결정 분포 | 4종 (APPROVE/HOLD/REJECT/WATCHLIST) |
| SQL 분석 쿼리 | 6개 (§4) |
| BE 라우트 | 3개 (§5) |
| 단위 테스트 | 4 케이스 (§6) |

한 줄 결론: PRD §18 #9 의 AI 피팅 시작률을 최상단 KPI 카드로 두고, 그 뒤로 후보→승인 / 승인→Export / Export→petshop / Sourcing run ROI 4개 KPI 카드를 좌→우 흐름으로 배치한다.

## §1. KPI 카드 5종 - 화면 레이아웃

### 1-1. KPI 카드 정의

| # | KPI | 산식 | 출처 | 목표 | 경보 |
|:-:|---|---|---|---:|---:|
| 1 | AI 피팅 시작률 | SUM(fitting_starts)/SUM(impressions) | CreativeMetric | ≥25.0% | <15.0% |
| 2 | 후보→승인 전환율 | COUNT(APPROVE)/COUNT(candidate) | Decision, SourcingCandidate | ≥40.0% | <20.0% |
| 3 | 승인→Export 전환율 | COUNT(ExportJob)/COUNT(APPROVE) | ExportJob, Decision | ≥85.0% | <60.0% |
| 4 | Export→게시 전환율 | COUNT(DRAFT_CREATED)/COUNT(ExportJob) | ExportJob.status | ≥90.0% | <70.0% |
| 5 | Sourcing run당 ROI | 평균예상매출 / 소요시간(h) | SourcingRun + OpportunityScore | ≥50k/h | <10k/h |

### 1-2. 트렌드 표시 규칙

- 상승 (전 기간 대비 +0.5pp 이상): 녹색
- 하락 (전 기간 대비 -0.5pp 이상): 적색
- 보합 (절댓값 0.5pp 미만): 회색
- ROI 는 백분율 변화율 동일 규칙
- 자기합리화 회피: 데이터 부족으로 트렌드 표시 생략 금지 - 표본 0건일 때만 N/A 명시

## §2. 시계열 차트 - 일/주/월

### 2-1. 차트 종류

| 차트 ID | 제목 | x축 | y축 좌 | y축 우 | KPI |
|---|---|---|---|---|---|
| chart-fitting-revenue | 피팅률 × 매출 | 날짜 | 피팅률(%) | 매출(원) | #1 |
| chart-conversion-funnel | 4단계 깔때기 | 날짜 | 비율(%) | - | #2/3/4 |
| chart-category-roas | 카테고리 매출 누적 | 날짜 | 매출(원) | - | 카테고리 |

### 2-2. 집계 단위 (granularity) 정책

- 일별: 기간 30일 이하 → DATE_TRUNC day
- 주별: 30일 < 기간 ≤ 180일 → DATE_TRUNC week (월요일 시작, ISO 8601)
- 월별: 기간 > 180일 → DATE_TRUNC month
- 사용자 강제 override: granularity 쿼리 파라미터

### 2-3. timezone 처리

- 영속 데이터: UTC (timestamptz)
- 차트 표시: 한국 표준시 (Asia/Seoul, UTC+9)
- SQL 집계 시 명시: AT TIME ZONE Asia/Seoul

## §3. 카테고리 / 의사결정 비교

### 3-1. 카테고리 (4종)

- APPAREL: 펫 의류 본체 (코트/한복/티셔츠/원피스/우비)
- HARNESS: 하네스 (조끼형/H형/Y형)
- LEASH: 리드줄
- ACCESSORY: 기타 (모자/양말/마스크/링)

출처: SourcingCandidate.product.kind (JSONB) OR sourcing.ts deriveKind() 매핑
시각화: 누적 바 차트 (피팅률 / 매출 / 후보 수 3축) OR 카테고리별 라인 차트 (시계열)

### 3-2. 의사결정 분포 (4종)

- APPROVE / HOLD / REJECT / WATCHLIST (Decision.type)
- 분해 차원: 운영자별 (Decision.userId), 카테고리별, 기간별
- 시각화: 도넛 차트 (전체) + 운영자별 누적 바 (스택)

## §4. SQL 분석 쿼리 6개

공통 매개변수:
- workspace_id (workspace 격리, SEC-01)
- from_date, to_date (기간)
- PostgreSQL 14+, CTE + 윈도우 함수 활용


### Q1. 후보 → 승인 전환율 (지난 30일)

```sql
WITH base AS (
  SELECT
    sc.id                                          AS candidate_id,
    sc.product->>'kind'                            AS category,
    DATE_TRUNC('day', sc.created_at AT TIME ZONE 'Asia/Seoul') AS day_kst,
    d.type                                         AS decision_type,
    d.user_id                                      AS decision_user_id
  FROM sourcing_candidates sc
    INNER JOIN sourcing_runs sr ON sr.id = sc.run_id
    LEFT  JOIN decisions d ON d.candidate_id = sc.id
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sc.created_at >= NOW() - INTERVAL '30 days'
    AND sc.created_at <  NOW()
),
agg AS (
  SELECT
    day_kst, category,
    COUNT(*)                                                  AS total_candidates,
    COUNT(*) FILTER (WHERE decision_type = 'APPROVE')         AS approved,
    COUNT(*) FILTER (WHERE decision_type = 'HOLD')            AS held,
    COUNT(*) FILTER (WHERE decision_type = 'REJECT')          AS rejected,
    COUNT(*) FILTER (WHERE decision_type = 'WATCHLIST')       AS watchlisted,
    COUNT(*) FILTER (WHERE decision_type IS NULL)             AS pending
  FROM base
  GROUP BY day_kst, category
)
SELECT
  day_kst, category, total_candidates, approved,
  ROUND(100.0 * approved / NULLIF(total_candidates, 0), 2)    AS approve_rate_pct,
  held, rejected, watchlisted, pending,
  ROUND(100.0 * (approved + held + rejected + watchlisted) / NULLIF(total_candidates, 0), 2)
                                                              AS decision_coverage_pct
FROM agg
ORDER BY day_kst DESC, category;
```

So What:
- approve_rate_pct 20% 미만 카테고리는 mock 어댑터 점수 산정이 낮음 → 임채원 BizOps 임계 조정 검토
- decision_coverage_pct 50% 미만이면 후보 검수 누적 → 운영자 일정 조정


### Q2. AI 피팅 시작률 (CreativeMetric metric_type fitting_starts / impressions)

```sql
WITH metric_pairs AS (
  SELECT
    cp.id                                          AS post_id,
    cm_imp.value                                   AS impressions,
    cm_fit.value                                   AS fitting_starts,
    DATE_TRUNC('day', cm_imp.collected_at AT TIME ZONE 'Asia/Seoul') AS day_kst,
    ca.type                                        AS asset_type,
    cb.spec->>'category'                           AS category
  FROM creative_posts cp
    INNER JOIN creative_assets ca   ON ca.id = cp.asset_id
    INNER JOIN creative_briefs cb   ON cb.id = ca.brief_id
    INNER JOIN creative_metrics cm_imp ON cm_imp.post_id = cp.id AND cm_imp.metric_type = 'impressions'
    LEFT  JOIN creative_metrics cm_fit ON cm_fit.post_id = cp.id AND cm_fit.metric_type = 'fitting_starts'
      AND DATE_TRUNC('day', cm_fit.collected_at) = DATE_TRUNC('day', cm_imp.collected_at)
  WHERE cb.workspace_id = :workspace_id::uuid
    AND cm_imp.collected_at >= :from_date::timestamptz
    AND cm_imp.collected_at <  :to_date::timestamptz
),
agg AS (
  SELECT
    day_kst, category,
    SUM(impressions)                       AS total_impressions,
    SUM(COALESCE(fitting_starts, 0))       AS total_fitting_starts
  FROM metric_pairs
  GROUP BY day_kst, category
)
SELECT
  day_kst,
  COALESCE(category, 'UNCATEGORIZED')           AS category,
  total_impressions, total_fitting_starts,
  ROUND(100.0 * total_fitting_starts / NULLIF(total_impressions, 0), 2)
                                                  AS fitting_start_rate_pct,
  CASE
    WHEN total_fitting_starts::float / NULLIF(total_impressions, 0) >= 0.25 THEN 'GREEN'
    WHEN total_fitting_starts::float / NULLIF(total_impressions, 0) >= 0.15 THEN 'YELLOW'
    ELSE 'RED'
  END                                             AS health_status
FROM agg
WHERE total_impressions > 0
ORDER BY day_kst DESC, category;
```

So What:
- 25% 이상 GREEN: 콘텐츠가 AI 피팅 IP 가치 잘 전달
- 15-25% YELLOW: 피팅 CTA 위치/카피 A/B 테스트 필요
- 15% 미만 RED: 콘텐츠 자체 재기획 - 김나현 마케터 + 김수진 콘텐츠 디렉터 합의


### Q3. Saturation 전략별 ROAS 비교

```sql
WITH candidate_saturation AS (
  SELECT
    sc.id                                          AS candidate_id,
    sc.product->>'kind'                            AS category,
    (os.breakdown->>'saturationScore')::int        AS saturation_score,
    CASE
      WHEN (os.breakdown->>'saturationScore')::int < 30 THEN 'LOW'
      WHEN (os.breakdown->>'saturationScore')::int < 70 THEN 'MEDIUM'
      ELSE 'HIGH'
    END                                            AS saturation_bucket
  FROM sourcing_candidates sc
    INNER JOIN sourcing_runs sr ON sr.id = sc.run_id
    LEFT  JOIN opportunity_scores os ON os.candidate_id = sc.id
    INNER JOIN decisions d ON d.candidate_id = sc.id AND d.type = 'APPROVE'
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sc.created_at >= :from_date::timestamptz
    AND sc.created_at <  :to_date::timestamptz
    AND os.breakdown ? 'saturationScore'
),
roas_per_candidate AS (
  SELECT
    cs.saturation_bucket, cs.category, cs.candidate_id,
    SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS purchases_value,
    SUM(CASE WHEN cm.metric_type = 'ad_spend'  THEN cm.value ELSE 0 END) AS ad_spend_value
  FROM candidate_saturation cs
    INNER JOIN export_jobs ej ON ej.candidate_id = cs.candidate_id
    INNER JOIN creative_briefs cb ON cb.mongpet_product_id = ej.mongpet_draft_id
    INNER JOIN creative_assets ca ON ca.brief_id = cb.id
    INNER JOIN creative_posts cp  ON cp.asset_id = ca.id
    INNER JOIN creative_metrics cm ON cm.post_id = cp.id
  GROUP BY cs.saturation_bucket, cs.category, cs.candidate_id
)
SELECT
  saturation_bucket, category,
  COUNT(DISTINCT candidate_id)             AS candidate_count,
  SUM(purchases_value)                     AS total_revenue,
  SUM(ad_spend_value)                      AS total_ad_spend,
  ROUND(SUM(purchases_value)::numeric / NULLIF(SUM(ad_spend_value), 0), 2) AS roas
FROM roas_per_candidate
GROUP BY saturation_bucket, category
ORDER BY saturation_bucket, category;
```

So What:
- LOW (포화 전) ROAS 가 HIGH 보다 +30% 이상 우월하면 NEW-6 saturation 도입 효과 입증
- APPAREL 모두 HIGH 면 펫 의류 시장 포화 신호, ACCESSORY 확장 검토


### Q4. 권리 메타별 광고 차단율 (SkuAdEligibility)

```sql
WITH eligibility_with_rights AS (
  SELECT
    sae.asset_id,
    sae.status                                     AS gate_status,
    sae.checks->>'imageRights'                     AS image_rights_check,
    cb.mongpet_product_id,
    sc.product->>'imageRightsStatus'               AS candidate_image_rights,
    sc.product->>'descriptionRightsStatus'         AS candidate_desc_rights
  FROM sku_ad_eligibilities sae
    INNER JOIN creative_assets ca ON ca.id = sae.asset_id
    INNER JOIN creative_briefs cb ON cb.id = ca.brief_id
    LEFT  JOIN export_jobs ej    ON ej.mongpet_draft_id = cb.mongpet_product_id
    LEFT  JOIN sourcing_candidates sc ON sc.id = ej.candidate_id
  WHERE cb.workspace_id = :workspace_id::uuid
    AND sae.created_at >= :from_date::timestamptz
    AND sae.created_at <  :to_date::timestamptz
)
SELECT
  COALESCE(candidate_image_rights, 'UNKNOWN')   AS image_rights,
  COALESCE(candidate_desc_rights, 'UNKNOWN')    AS desc_rights,
  COUNT(*)                                       AS total_evaluations,
  COUNT(*) FILTER (WHERE gate_status = 'PASS')   AS passed,
  COUNT(*) FILTER (WHERE gate_status = 'WARN')   AS warned,
  COUNT(*) FILTER (WHERE gate_status = 'FAIL')   AS failed,
  ROUND(100.0 * COUNT(*) FILTER (WHERE gate_status = 'FAIL') / NULLIF(COUNT(*), 0), 2)
                                                  AS block_rate_pct,
  ROUND(100.0 * COUNT(*) FILTER (WHERE gate_status = 'PASS') / NULLIF(COUNT(*), 0), 2)
                                                  AS pass_rate_pct
FROM eligibility_with_rights
GROUP BY candidate_image_rights, candidate_desc_rights
ORDER BY total_evaluations DESC;
```

So What:
- UNCLEAR/UNKNOWN 권리 후보 차단율이 100% 아니면 18-lock #4 위반 위험 → 임채원 + 정세영 즉시 검토
- CLEAR 후보 차단율 5% 초과면 다른 게이트 실패 - checks JSONB 추가 분석


### Q5. Sourcing run당 후보 수 + 승인 비율

```sql
WITH run_stats AS (
  SELECT
    sr.id                                          AS run_id,
    sr.workspace_id,
    sr.search_intent->>'keyword'                   AS keyword,
    (sr.search_intent->'categoryPath'->>0)         AS first_category,
    sr.status, sr.started_at, sr.completed_at,
    EXTRACT(EPOCH FROM (sr.completed_at - sr.started_at)) / 60.0 AS duration_minutes,
    COUNT(sc.id)                                   AS total_candidates,
    COUNT(sc.id) FILTER (WHERE d.type = 'APPROVE') AS approved_candidates,
    AVG(os.score)                                  AS avg_opportunity_score,
    AVG(os.margin_rate)                            AS avg_margin_rate
  FROM sourcing_runs sr
    LEFT JOIN sourcing_candidates sc ON sc.run_id = sr.id
    LEFT JOIN decisions d ON d.candidate_id = sc.id
    LEFT JOIN opportunity_scores os ON os.candidate_id = sc.id
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sr.created_at >= :from_date::timestamptz
    AND sr.created_at <  :to_date::timestamptz
  GROUP BY sr.id, sr.workspace_id, sr.search_intent, sr.status, sr.started_at, sr.completed_at
)
SELECT
  run_id, keyword, first_category, status,
  total_candidates, approved_candidates,
  ROUND(100.0 * approved_candidates / NULLIF(total_candidates, 0), 2) AS approve_rate_pct,
  ROUND(avg_opportunity_score::numeric, 1)        AS avg_score,
  ROUND(avg_margin_rate::numeric, 3)              AS avg_margin,
  ROUND(duration_minutes::numeric, 1)             AS duration_min,
  CASE
    WHEN duration_minutes > 0
      THEN ROUND(total_candidates / (duration_minutes / 60.0))::int
    ELSE NULL
  END                                              AS candidates_per_hour
FROM run_stats
ORDER BY run_id DESC;
```

So What:
- candidates_per_hour 50 미만 → 도매 어댑터 응답 느림 / mock fixture 빈약. 김태훈 CTO 최적화 검토
- approve_rate_pct 가 키워드별 차이 크면 키워드 시드를 운영자에게 가이드


### Q6. Custom SourcingRequest deadline 준수율

```sql
WITH request_timing AS (
  SELECT
    sr.id                                          AS request_id,
    sr.workspace_id, sr.title,
    (sr.category_path)[1]                          AS first_category,
    sr.status, sr.created_at AS requested_at, sr.deadline,
    sr.updated_at                                  AS last_updated_at,
    (sr.quotes->0->>'quotedAt')::timestamptz       AS first_quote_at,
    CASE WHEN sr.selected_quote IS NOT NULL
         THEN sr.updated_at
         ELSE NULL
    END                                            AS accepted_at
  FROM sourcing_requests sr
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sr.created_at >= :from_date::timestamptz
    AND sr.created_at <  :to_date::timestamptz
),
timing_stats AS (
  SELECT
    request_id, title, first_category, status, requested_at, deadline,
    first_quote_at, accepted_at,
    EXTRACT(EPOCH FROM (first_quote_at - requested_at)) / 3600.0 AS hours_to_first_quote,
    CASE
      WHEN status = 'CONVERTED' AND accepted_at <= deadline THEN TRUE
      WHEN status = 'CONVERTED' AND accepted_at >  deadline THEN FALSE
      WHEN status = 'EXPIRED'                              THEN FALSE
      ELSE NULL
    END                                              AS within_deadline
  FROM request_timing
)
SELECT
  first_category, status,
  COUNT(*)                                         AS total_requests,
  COUNT(*) FILTER (WHERE status = 'CONVERTED')     AS converted,
  COUNT(*) FILTER (WHERE status = 'EXPIRED')       AS expired,
  COUNT(*) FILTER (WHERE within_deadline = TRUE)   AS on_time,
  COUNT(*) FILTER (WHERE within_deadline = FALSE)  AS missed,
  ROUND(100.0 * COUNT(*) FILTER (WHERE within_deadline = TRUE)
              / NULLIF(COUNT(*) FILTER (WHERE within_deadline IS NOT NULL), 0), 2)
                                                    AS on_time_rate_pct,
  ROUND(AVG(hours_to_first_quote)::numeric, 1)     AS avg_hours_to_first_quote,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY hours_to_first_quote)
                                                    AS median_hours_to_first_quote
FROM timing_stats
GROUP BY first_category, status
ORDER BY first_category, status;
```

So What:
- on_time_rate_pct 80% 미만이면 도매 파트너 SLA 약속 위반 - 임채원 BizOps 파트너 재계약 검토
- median_hours_to_first_quote 48h 초과면 24-48h 응답 약속 위반 - alerting 룰에 즉시 추가


## §5. BE 라우트 골격 (server/src/routes/analytics.ts)

### 5-1. 엔드포인트 3종

| 메서드 | 경로 | 역할 | RBAC |
|:-:|---|---|:-:|
| GET | /analytics/kpi-summary | 5 KPI 카드 요약 (현재 + 비교 기간) | VIEWER+ |
| GET | /analytics/funnel | 후보→승인→Export→게시 깔때기 | VIEWER+ |
| GET | /analytics/category-comparison | 카테고리별 비교 (4종) | VIEWER+ |

### 5-2. 공통 쿼리 파라미터

- from: ISO 8601 datetime, default = 30일 전
- to: ISO 8601 datetime, default = 현재

### 5-3. 응답 형식 (KPI Summary 예시)

```json
{
  "success": true,
  "data": {
    "period": { "from": "...", "to": "..." },
    "kpis": [
      { "id": "fitting_start_rate", "label": "AI 피팅 시작률", "value": 0.234, "target": 0.25, "alert": 0.15 },
      { "id": "approve_rate", "label": "후보→승인 전환율", "value": 0.412, "target": 0.40, "alert": 0.20 },
      { "id": "export_rate", "label": "승인→Export 전환율", "value": 0.873, "target": 0.85, "alert": 0.60 },
      { "id": "publish_rate", "label": "Export→게시 전환율", "value": 0.921, "target": 0.90, "alert": 0.70 },
      { "id": "sourcing_roi", "label": "Sourcing run당 ROI", "value": 52340, "target": 50000, "alert": 10000 }
    ]
  }
}
```

### 5-4. 보안 정책

- 인증: authenticate 미들웨어 적용. JWT 검증 실패 401
- RBAC: VIEWER 도 분석 화면 읽기 허용 (운영 의사결정 지원). 결정 액션은 별도 라우트 OPERATOR+
- 워크스페이스 격리 (SEC-01): 모든 쿼리에 workspaceId = request.authUser.workspaceId 강제
- 자기합리화 회피: 분석 화면이라 RBAC 완화 차단 - VIEWER 까지 허용은 분석 화면 한정

## §6. 단위 테스트 4 케이스 (server/src/test/routes/analytics.test.ts)

| # | 시나리오 | 검증 |
|:-:|---|---|
| 1 | GET /kpi-summary OPERATOR + WS_A | 5 KPI 모두 반환 + workspaceId WS_A 격리 |
| 2 | GET /funnel 기간 매개화 | Prisma where.createdAt.gte 정확 전파 |
| 3 | GET /category-comparison 0건 카테고리 | 4종 모두 응답 (0건도 0으로 표시) |
| 4 | VIEWER 토큰 3개 라우트 | 모두 200 (읽기 허용 정책) |

## §7. FE 연결 권고 (R16 이후)

- 김하은 FE-UI: /admin/analytics 페이지 - KPI 카드 5종 + 시계열 차트 3종 + 카테고리 비교 + 의사결정 분포
- 차트 라이브러리: Recharts (LineChart/BarChart/PieChart). 데이터-잉크 비율 최적화
- 컬러 토큰: --mp-success (GREEN) / --mp-warning (YELLOW) / --mp-danger (RED) / --mp-info (BLUE)
- 반응형: 1280x800 데스크톱 + 375x812 모바일 - 모바일에서는 KPI 수직 스택 + 차트 가로 스크롤
- 로딩: Suspense + skeleton placeholder. 데이터 없을 때 명시적 데이터 없음 표시

## §8. 자기검증 (Iron Law)

- 자기합리화 0: PRD §18 #9 만 카드로 두고 4개는 차트로 충분 합리화 차단. 5장 KPI 카드 명시
- All Findings Are Defects: SQL 쿼리 6 + BE 3 + 테스트 4 등 명세 그대로. 테스트는 3 케이스면 충분 차단
- 검증 [검증됨]: 스키마 36 모델 검증 (prisma/schema.prisma), 기존 라우트 패턴 (performance.ts/ads-spy.ts) 인용
- 검증 [추정]: 목표값 (25%/40%/85%/90%/50k) - gap-analysis-r12 매출 KPI 가설 기반. 실 데이터 누적 후 R17~ 조정 필요
- 18-lock 정합: #4 (이미지 권리 SKU 광고 금지) → Q4 SQL 검증. #9 (AI 피팅 시작률 1순위) → KPI 카드 #1

## §9. 다음 단계 권고

| 우선순위 | 작업 | 담당 |
|:-:|---|---|
| 1 | server/src/routes/analytics.ts 구현 + 단위 테스트 4 PASS | 송민호 BE |
| 2 | FE /admin/analytics 페이지 (Recharts) | 김하은 FE-UI |
| 3 | SQL 6 쿼리 인덱스 검증 (EXPLAIN ANALYZE) | 김시우 데이터 리드 |
| 4 | 차트 임계값 알림 룰 NotificationRule.event 추가 (KPI #1/#5 RED 시 Slack) | 임채원 BizOps |
| 5 | R16+ 에서 Q3 saturation/Q4 권리/Q6 deadline 쿼리 실 데이터 누적 후 임계 재조정 | 이도윤 + 김시우 |
