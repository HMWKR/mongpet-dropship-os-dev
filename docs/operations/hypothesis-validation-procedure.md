# 매출 가설 8건 검증 절차 — R12 -> R21 [추정] -> [검증됨] 갱신 계획

> 작성자: 이도윤 (데이터 분석가)
> 작성일: 2026-05-24 (R21-4)
> 선행: docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md 11 매출 가설 매핑
> 위상: R12 김나현 마케터가 등재한 매출 가설 8건의 [추정] 값을 측정 데이터로 검증 ([검증됨]) 하기 위한 단일 절차 SSoT
> 정합: kpi-operating-runbook.md 5 측정 시점 표 + kpi-dashboard.md SQL 6 + 본 문서 신규 SQL 4

---

## §0. Executive Summary

| 항목 | 값 |
|---|---:|
| 검증 대상 가설 | 8건 (R12 §11) |
| 즉시 측정 가능 | 4건 (NEW-3 / NEW-4 / NEW-6 / NEW-2) |
| T+30 누적 후 측정 | 4건 (NEW-1 / NEW-7 / NEW-5 / 인플루언서) |
| 측정 SQL | 10개 (기존 6 + 신규 4) |
| 측정 BE 라우트 | 4개 (기존 3 + 신규 1) |
| 1차 평가 시점 | T+30 (4건), T+90 (4건) |
| 통계적 유의성 정책 | n >= 100 + p < 0.05 (Welch t-test) — n 부족 시 [표본 부족] 명시 |

한 줄 결론: R12 8건 가설은 [추정] 표시 그대로 본 절차에서 측정 데이터로 [검증됨] / [부분 적중] / [미달] 3분류 갱신한다. 통계적 유의성 부족 시 [표본 부족] 4번째 분류로 표시하며 합리화 강등 차단.

---

## §1. 검증 표준 절차 (가설 1건당 동일 적용)

### 1-1. 6단계 표준

1. 베이스라인 측정 — 가설 도입 전 30일 평균 (또는 도입 직전 영속 데이터)
2. 도입 — 가설별 트리거 (NEW-3 ads-spy 라우트 active 등)
3. 처치군 vs 대조군 분리 — 가능 시 A/B (불가 시 사전·사후 비교 명시)
4. 측정 — T+30 / T+60 / T+90 누적 데이터 수집
5. 통계 검정 — Welch t-test (이분산 허용) 또는 z-test (n >= 100)
6. 결과 분류 — [검증됨] / [부분 적중] / [미달] / [표본 부족] 중 하나

### 1-2. 결과 분류 기준

| 분류 | 기준 |
|---|---|
| [검증됨] | n >= 100 + p < 0.05 + 효과 크기 >= 가설값의 80% |
| [부분 적중] | n >= 100 + p < 0.05 + 효과 크기 가설값의 30-79% |
| [미달] | n >= 100 + p >= 0.05 또는 효과 크기 < 30% |
| [표본 부족] | n < 100 (다음 라운드 측정 보류) |

### 1-3. A/B 분리 가능성 평가

| 가설 | A/B 가능? | 이유 |
|---|:-:|---|
| NEW-3 Ads Spy -> CAC | 가능 | 광고 단위로 spy 영감 사용 vs 미사용 비교 가능 |
| NEW-4 AI Score -> 승인 | 어려움 | 운영자가 AI Score 를 보지 않고 결정하기 어려움 — score 80+ vs 80- 사후 비교 |
| NEW-6 Saturation -> ROAS | 가능 | saturation_bucket (LOW/MEDIUM/HIGH) 별 ROAS 비교 |
| NEW-2 Multi-supplier -> 공급가 | 가능 | 동일 SKU 의 supplier 후보 수 1개 vs 2개+ 비교 |
| NEW-1 Custom Sourcing -> ROAS | 어려움 | 운영자 직접 작성 요청만 진입 — 자기선택 편향, 사전·사후 비교만 |
| NEW-7 Magic Search -> 협상력 | 어려움 | 역검색 사용 자체가 운영자 선택 — 사전·사후 비교만 |
| NEW-5 다채널 (옵션 B) -> 매출 | 가능 | petshop 단일 vs petshop+다채널 비교 (channelVariants 영속 후) |
| 인플루언서 투트랙 -> LTV | 가능 | 채널별 (메가/마이크로/직접) cohort retention 비교 |

자기합리화 차단: A/B 어려우니 측정 포기 거부 — 어려운 4건도 사전·사후 비교 + 외부 통제 변수 (계절성, 광고비) 보정으로 측정 진행.

---

## §2. 가설 1: NEW-3 Ads Spy -> CAC -15%

### 2-1. 가설 명세

| 항목 | 값 |
|---|---|
| 가설 (R12) | Ads Spy 영감 매핑이 광고 ROAS 패턴 학습 -> CAC -15% [추정] |
| 베이스라인 | Ads Spy 비활성 기간 평균 CAC (또는 R13-2 도입 전 30일) |
| 목표 | CAC 15% 절감 |
| 처치군 | AdInspiration 연결된 CreativePost 의 광고 |
| 대조군 | 동기간 AdInspiration 없는 CreativePost 의 광고 |
| 측정 시작 | 즉시 (R13-2 ads-spy 라우트 영속 완료) |
| 1차 평가 | T+30 |
| 2차 평가 | T+90 |

### 2-2. CAC 산식

CAC = sum(ad_spend) / count(distinct purchases)
    = SUM(metric.value WHERE metric_type = ad_spend)
    / SUM(metric.value WHERE metric_type = purchases)

CreativeMetric 테이블에서 metric_type = ad_spend 와 purchases 모두 수집되어야 한다. 현 단계 (R21-4) 에서 두 metric_type 영속 여부는 [미확인] — 본 절차 작동 전 송민호 BE 가 metric_type 영속 확인 + 누락 시 cron 수집 라우트 추가 필요.

### 2-3. SQL — Q7. NEW-3 Ads Spy -> CAC 매칭

본 문서 §6 Q7 참조.

### 2-4. 성공 기준

- [검증됨]: 처치군 CAC <= 대조군 CAC * 0.88 (12% 이상 절감, 가설값 15%의 80%)
- [부분 적중]: 처치군 CAC <= 대조군 CAC * 0.955 (4.5-11.9% 절감)
- [미달]: 처치군 CAC >= 대조군 CAC * 0.955
- [표본 부족]: AdInspiration 연결된 광고 < 100건

---

## §3. 가설 2: NEW-4 AI Score -> 승인 전환율 +15%

### 3-1. 가설 명세

| 항목 | 값 |
|---|---|
| 가설 | OpportunityScore.score 80+ 후보는 80- 후보 대비 승인 전환율 +15% [추정] |
| 베이스라인 | score 80- 후보의 승인율 |
| 목표 | score 80+ 후보 승인율 = 베이스라인 * 1.15 |
| 처치군 | score >= 80 후보 |
| 대조군 | score < 80 후보 (NEW + HOLD + REJECT + APPROVE 합산) |
| 측정 시작 | 즉시 (OpportunityScore 영속 R13~ 완료) |
| 1차 평가 | T+30 |

### 3-2. SQL — Q8. AI Score 80+ 승인 전환율

본 문서 §6 Q8 참조.

### 3-3. 성공 기준

- [검증됨]: (score80+ 승인율 / score80- 승인율) - 1 >= 0.12 (12% 이상 우월)
- [부분 적중]: 0.045 <= ratio - 1 < 0.12
- [미달]: ratio - 1 < 0.045 또는 p >= 0.05
- [표본 부족]: 어느 한 군의 후보 < 100건

---

## §4. 가설 3: NEW-6 Saturation -> 신상품 ROAS +30%

### 4-1. 가설 명세

| 항목 | 값 |
|---|---|
| 가설 | saturationScore 30 미만 (LOW 포화) 후보가 70 이상 (HIGH 포화) 후보 대비 ROAS +30% [추정] |
| 베이스라인 | saturation_bucket = HIGH 후보의 ROAS |
| 목표 | LOW 후보 ROAS = HIGH 후보 ROAS * 1.30 |
| 측정 시작 | 즉시 (OpportunityScore.breakdown.saturationScore 영속 R13-2 완료) |
| 1차 평가 | T+90 (광고 -> 게시 -> 매출 회수에 60-90일 소요) |

### 4-2. SQL — Q3 재활용 + Q9 (LOW vs HIGH ROAS 통계 비교)

기존 kpi-dashboard.md Q3 (Saturation 전략별 ROAS) 가 saturation_bucket 별 ROAS 를 표시한다. 본 절차 신규 Q9 는 LOW vs HIGH 의 통계적 유의성 검정 (Welch t-test).

### 4-3. 성공 기준

- [검증됨]: (LOW ROAS / HIGH ROAS) - 1 >= 0.24 (24%, 가설값 30%의 80%)
- [부분 적중]: 0.09 <= ratio - 1 < 0.24
- [미달]: ratio - 1 < 0.09
- [표본 부족]: LOW 또는 HIGH 후보 < 50건

---

## §5. 가설 4-8 — 측정 명세 요약

### 5-1. NEW-2 Multi-supplier -> 공급가 -7%

| 항목 | 값 |
|---|---|
| 베이스라인 | 단일 supplier 후보의 평균 supplyPrice |
| 처치군 | MarketProductMatch 2개+ 매칭된 후보의 supplyPrice |
| 측정 SQL | 동일 product.title hash + sum(MarketProductMatch.price) min |
| 성공 기준 | [검증됨] -5.6% (80% of -7%) / [부분 적중] -2.1~-5.5% / [미달] -2.1% 이상 |

### 5-2. NEW-1 Custom Sourcing -> ROAS +20%

| 항목 | 값 |
|---|---|
| 베이스라인 | 일반 어댑터 후보의 ROAS |
| 처치군 | SourcingRequest 채택 -> Candidate 자동 생성된 후보 (resultCandidateId IS NOT NULL) 의 ROAS |
| 측정 SQL | kpi-dashboard.md Q3 + SourcingRequest 조인 |
| 성공 기준 | [검증됨] +16% / [부분 적중] +6-15.9% / [미달] +6% 미만 |
| 1차 평가 | T+90 |

### 5-3. NEW-7 Magic Search -> 협상력 +10%

| 항목 | 값 |
|---|---|
| 베이스라인 | 역검색 사용 없는 후보의 supplyPrice |
| 처치군 | ImageEmbedding 으로 다른 supplier 매칭된 후보의 협상 후 supplyPrice |
| 측정 SQL | snapshot.rawData->>supplyPrice 변경 추이 (재협상 후 update) |
| 한계 | 운영자가 직접 협상 행위를 영속해야 측정 가능 — Sourcing snapshot 재방문 영속 필요 (R22+) |
| 1차 평가 | T+90 |

### 5-4. NEW-5 다채널 (옵션 B) -> 매출 +35-40%

| 항목 | 값 |
|---|---|
| 베이스라인 | petshop 단일 채널 매출 |
| 처치군 | petshop + 추가 채널 (쿠팡 또는 스마트스토어) 매출 |
| 전제 | petshop channelVariants 스키마 합의 + petshop 채널 어댑터 1개 완료 |
| 측정 SQL | petshop Connector metrics pull 후 채널별 매출 |
| 1차 평가 | T+90 (petshop 협의 + 어댑터 6주 + 측정 4주) |
| 성공 기준 | [검증됨] +28% (80% of 35%) / [부분 적중] +10-27% / [미달] +10% 미만 |

### 5-5. 인플루언서 투트랙 -> LTV +25%

| 항목 | 값 |
|---|---|
| 베이스라인 | 인플루언서 무관 cohort 의 90일 LTV |
| 처치군 | 메가 인플루언서 노출 cohort vs 마이크로 인플루언서 전환 cohort 분리 LTV |
| 측정 SQL | UTM source -> CreativePost -> CreativeMetric 채널별 cohort 추적 |
| 한계 | LTV 측정에 90일 이상 데이터 필요 — petshop CRM cohort 데이터 의존 |
| 1차 평가 | T+90 |


---

## §6. SQL 신규 4건 (Q7~Q10)

> 기존 Q1~Q6 는 kpi-dashboard.md §4 참조. 본 절차 신규 Q7~Q10 은 가설 4건 검증 전용.

### Q7. NEW-3 Ads Spy -> CAC 매칭 (AdInspiration / Decision / CreativeMetric)

```sql
WITH inspired_posts AS (
  SELECT DISTINCT cp.id AS post_id, ca.brief_id, cb.workspace_id
  FROM ad_inspirations ai
    INNER JOIN external_ad_snapshots eas ON eas.id = ai.ad_snapshot_id
    INNER JOIN creative_assets ca ON
      (ai.target_type = 'asset' AND ai.target_id = ca.id)
      OR (ai.target_type = 'brief' AND ai.target_id = ca.brief_id)
    INNER JOIN creative_briefs cb ON cb.id = ca.brief_id
    INNER JOIN creative_posts cp ON cp.asset_id = ca.id
  WHERE cb.workspace_id = :workspace_id::uuid
    AND ai.created_at >= :from_date::timestamptz
    AND ai.created_at <  :to_date::timestamptz
),
all_posts AS (
  SELECT cp.id AS post_id, ca.brief_id, cb.workspace_id
  FROM creative_posts cp
    INNER JOIN creative_assets ca ON ca.id = cp.asset_id
    INNER JOIN creative_briefs cb ON cb.id = ca.brief_id
  WHERE cb.workspace_id = :workspace_id::uuid
    AND cp.created_at >= :from_date::timestamptz
    AND cp.created_at <  :to_date::timestamptz
),
metrics_agg AS (
  SELECT ap.post_id,
    CASE WHEN ip.post_id IS NOT NULL THEN 'INSPIRED' ELSE 'CONTROL' END AS cohort,
    SUM(CASE WHEN cm.metric_type = 'ad_spend' THEN cm.value ELSE 0 END) AS ad_spend,
    SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS purchases
  FROM all_posts ap
    LEFT JOIN inspired_posts ip ON ip.post_id = ap.post_id
    INNER JOIN creative_metrics cm ON cm.post_id = ap.post_id
  GROUP BY ap.post_id, cohort
)
SELECT cohort, COUNT(*) AS post_count,
  SUM(ad_spend) AS total_ad_spend, SUM(purchases) AS total_purchases,
  ROUND(SUM(ad_spend)::numeric / NULLIF(SUM(purchases), 0), 0) AS cac,
  ROUND(AVG(ad_spend / NULLIF(purchases, 0))::numeric, 0) AS avg_post_cac,
  STDDEV(ad_spend / NULLIF(purchases, 0)) AS stddev_post_cac
FROM metrics_agg WHERE purchases > 0 GROUP BY cohort ORDER BY cohort;
```

So What:
- INSPIRED CAC < CONTROL CAC * 0.88 -> 가설 NEW-3 [검증됨]
- post_count 어느 한쪽 < 100 -> [표본 부족]
- INSPIRED 평균 CAC 표준편차가 CONTROL 보다 작으면 일관된 효과

### Q8. NEW-4 AI Score 80+ 승인 전환율

```sql
WITH scored_candidates AS (
  SELECT sc.id AS candidate_id, sc.product->>'kind' AS category, os.score,
    CASE WHEN os.score >= 80 THEN 'HIGH'
         WHEN os.score >= 60 THEN 'MEDIUM' ELSE 'LOW' END AS score_bucket,
    d.type AS decision_type
  FROM sourcing_candidates sc
    INNER JOIN sourcing_runs sr ON sr.id = sc.run_id
    INNER JOIN opportunity_scores os ON os.candidate_id = sc.id
    LEFT  JOIN decisions d ON d.candidate_id = sc.id
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sc.created_at >= :from_date::timestamptz
    AND sc.created_at <  :to_date::timestamptz
)
SELECT score_bucket, COUNT(*) AS total_candidates,
  COUNT(*) FILTER (WHERE decision_type = 'APPROVE') AS approved,
  COUNT(*) FILTER (WHERE decision_type IS NULL) AS pending,
  ROUND(100.0 * COUNT(*) FILTER (WHERE decision_type = 'APPROVE')
              / NULLIF(COUNT(*) FILTER (WHERE decision_type IS NOT NULL), 0), 2) AS approve_rate_pct,
  ROUND(AVG(score)::numeric, 1) AS avg_score
FROM scored_candidates GROUP BY score_bucket
ORDER BY CASE score_bucket WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END;
```

So What:
- HIGH 승인율 / LOW 승인율 >= 1.12 -> 가설 NEW-4 [검증됨]
- pending 비율이 HIGH 에서 크면 운영자가 점수와 무관하게 검수 지연

### Q9. NEW-6 Saturation 4분류별 ROAS 비교 (LOW vs HIGH 통계 검정)

```sql
WITH candidate_roas AS (
  SELECT sc.id AS candidate_id, sc.product->>'kind' AS category,
    (os.breakdown->>'saturationScore')::int AS saturation_score,
    CASE
      WHEN (os.breakdown->>'saturationScore')::int < 25 THEN 'VERY_LOW'
      WHEN (os.breakdown->>'saturationScore')::int < 50 THEN 'LOW'
      WHEN (os.breakdown->>'saturationScore')::int < 75 THEN 'MEDIUM'
      ELSE 'HIGH'
    END AS saturation_bucket_4,
    SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS purchases_value,
    SUM(CASE WHEN cm.metric_type = 'ad_spend' THEN cm.value ELSE 0 END) AS ad_spend_value
  FROM sourcing_candidates sc
    INNER JOIN sourcing_runs sr ON sr.id = sc.run_id
    INNER JOIN opportunity_scores os ON os.candidate_id = sc.id
    INNER JOIN decisions d ON d.candidate_id = sc.id AND d.type = 'APPROVE'
    INNER JOIN export_jobs ej ON ej.candidate_id = sc.id
    INNER JOIN creative_briefs cb ON cb.mongpet_product_id = ej.mongpet_draft_id
    INNER JOIN creative_assets ca ON ca.brief_id = cb.id
    INNER JOIN creative_posts cp ON cp.asset_id = ca.id
    INNER JOIN creative_metrics cm ON cm.post_id = cp.id
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sc.created_at >= :from_date::timestamptz
    AND sc.created_at <  :to_date::timestamptz
    AND os.breakdown ? 'saturationScore'
  GROUP BY sc.id, sc.product, os.breakdown, saturation_bucket_4
)
SELECT saturation_bucket_4, COUNT(*) AS candidate_count,
  ROUND(AVG(purchases_value / NULLIF(ad_spend_value, 0))::numeric, 3) AS avg_roas,
  ROUND(STDDEV(purchases_value / NULLIF(ad_spend_value, 0))::numeric, 3) AS stddev_roas,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY purchases_value / NULLIF(ad_spend_value, 0)) AS median_roas,
  MIN(purchases_value / NULLIF(ad_spend_value, 0)) AS min_roas,
  MAX(purchases_value / NULLIF(ad_spend_value, 0)) AS max_roas
FROM candidate_roas WHERE ad_spend_value > 0 GROUP BY saturation_bucket_4
ORDER BY CASE saturation_bucket_4 WHEN 'VERY_LOW' THEN 1 WHEN 'LOW' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END;
```

So What:
- VERY_LOW + LOW 평균 ROAS / HIGH 평균 ROAS >= 1.24 -> 가설 NEW-6 [검증됨]
- 4분류 단조 감소 추세 (VERY_LOW > LOW > MEDIUM > HIGH) 이면 saturation 점수 산식 신뢰도 확보
- 단조 감소가 깨지면 점수 산식 재검토 — 김태훈 CTO + 김시우 데이터 리드

### Q10. 카테고리별 매출 분포 (APPAREL/HARNESS/LEASH/ACCESSORY)

```sql
WITH category_revenue AS (
  SELECT sc.product->>'kind' AS category, sc.id AS candidate_id,
    SUM(CASE WHEN cm.metric_type = 'purchases' THEN cm.value ELSE 0 END) AS revenue,
    SUM(CASE WHEN cm.metric_type = 'ad_spend' THEN cm.value ELSE 0 END) AS ad_spend,
    SUM(CASE WHEN cm.metric_type = 'impressions' THEN cm.value ELSE 0 END) AS impressions
  FROM sourcing_candidates sc
    INNER JOIN sourcing_runs sr ON sr.id = sc.run_id
    INNER JOIN decisions d ON d.candidate_id = sc.id AND d.type = 'APPROVE'
    INNER JOIN export_jobs ej ON ej.candidate_id = sc.id
    INNER JOIN creative_briefs cb ON cb.mongpet_product_id = ej.mongpet_draft_id
    INNER JOIN creative_assets ca ON ca.brief_id = cb.id
    INNER JOIN creative_posts cp ON cp.asset_id = ca.id
    INNER JOIN creative_metrics cm ON cm.post_id = cp.id
  WHERE sr.workspace_id = :workspace_id::uuid
    AND sc.created_at >= :from_date::timestamptz
    AND sc.created_at <  :to_date::timestamptz
    AND sc.product->>'kind' IN ('APPAREL', 'HARNESS', 'LEASH', 'ACCESSORY')
  GROUP BY sc.product, sc.id
),
totals AS (SELECT SUM(revenue) AS grand_total_revenue FROM category_revenue)
SELECT cr.category, COUNT(DISTINCT cr.candidate_id) AS candidate_count,
  SUM(cr.revenue) AS total_revenue,
  ROUND(100.0 * SUM(cr.revenue) / NULLIF((SELECT grand_total_revenue FROM totals), 0), 2) AS revenue_share_pct,
  ROUND(AVG(cr.revenue)::numeric, 0) AS avg_revenue_per_candidate,
  SUM(cr.ad_spend) AS total_ad_spend,
  ROUND(SUM(cr.revenue)::numeric / NULLIF(SUM(cr.ad_spend), 0), 2) AS category_roas,
  SUM(cr.impressions) AS total_impressions
FROM category_revenue cr GROUP BY cr.category ORDER BY total_revenue DESC NULLS LAST;
```

So What:
- APPAREL revenue_share_pct >= 60% 면 18-lock #1 (펫 의류 우선) 정합 검증
- ACCESSORY 가 30% 초과 시 18-lock #1 재해석 의제 — 강도현 CEO 안건
- 카테고리별 ROAS 가 평균 대비 1.5배 이상 차이나는 카테고리는 마케팅 자원 재배분 의제

---

## §7. 측정 인프라 현재 상태 ([검증됨] / [미확인])

| 모델 / 라우트 | 상태 | 비고 |
|---|:-:|---|
| SourcingCandidate / Decision / OpportunityScore | [검증됨] | R13~ 영속, schema.prisma L260/377/303 |
| OpportunityScore.breakdown.saturationScore JSONB | [검증됨] | R13-2 NEW-6 영속 (김태훈) |
| AdInspiration / ExternalAdSnapshot | [검증됨] | R13-2 NEW-3 영속, schema.prisma L895/925 |
| CreativeMetric.metric_type=impressions | [검증됨] | analytics.test.ts L40 mock 사용 |
| CreativeMetric.metric_type=fitting_starts | [검증됨] | analytics.ts L83 사용 |
| CreativeMetric.metric_type=ad_spend | [미확인] | Q7/Q9/Q10 의존 — 수집 cron 영속 확인 필요 |
| CreativeMetric.metric_type=purchases | [미확인] | Q7/Q9/Q10 의존 — 수집 cron 영속 확인 필요 |
| SourcingRequest (NEW-1) | [검증됨] | R14-3 영속 |
| ImageEmbedding (NEW-7) | [검증됨] | R13-3 영속 |
| petshop channelVariants (NEW-5) | [미확인] | 옵션 B 협의 진행 중, ADR 2026-05-24 |

자기합리화 차단: ad_spend / purchases 영속 안 되면 가설 측정 보류 거부 — 송민호 BE 에게 R22 우선 의제로 CreativeMetric 수집 cron 보강 권고.

---

## §8. 자기검증 (Iron Law)

- 자기합리화 0: 가설 절반은 측정 어려우니 일부만 검증 거부 — 8건 전부 절차 명시 (어려운 4건은 사전·사후 비교 + 외부 통제 변수 보정).
- All Findings Are Defects: ad_spend / purchases metric_type 영속 [미확인] 은 [표본 부족] 으로 강등 합리화 거부 — R22 의제로 즉시 등재.
- 통계적 유의성: n >= 100 + p < 0.05 (Welch t-test) 명시. n 부족 시 [표본 부족] 4번째 분류로 표시.
- [추정] / [검증됨] 마커: R12 가설 8건 모두 [추정] — 본 절차 완료 후 측정 결과로 [검증됨] / [부분 적중] / [미달] / [표본 부족] 갱신.
- 18-lock 정합: #9 (AI 피팅 시작률) 본 절차의 KPI #1 정합 — 단 본 8건 가설은 KPI #1 직접 대상 아닌 매출 가설.

---

## §9. 다음 라운드 권고

| 우선 | 작업 | 담당 |
|:-:|---|---|
| 1 | R22-1: CreativeMetric.metric_type=ad_spend / purchases 수집 cron 영속 | 송민호 BE |
| 2 | R22-2: /analytics/hypothesis-validation BE 라우트 신설 (본 절차 가설별 진행) | 송민호 + 이도윤 |
| 3 | R23-1: T+30 시점 NEW-3 / NEW-4 / NEW-2 1차 측정 + 본 인사이트 갱신 | 이도윤 |
| 4 | R23-2: petshop channelVariants 협의 진행 + NEW-5 측정 가능 시점 확정 | 강도현 + petshop BE Lead |
| 5 | R24+: T+90 시점 NEW-6 / NEW-1 / NEW-7 / 인플루언서 2차 측정 | 이도윤 + 김시우 |
| 6 | R24+: 본 절차 결과 8건 모두 [검증됨] / [부분 적중] / [미달] / [표본 부족] 4분류 갱신 후 sourcing-gap-analysis-r12 §11 표 update | 이도윤 |
