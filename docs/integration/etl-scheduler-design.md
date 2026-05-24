# ETL 통합 스케줄러 설계 — R23-2

> **작성**: 한지민 (데이터 엔지니어), 2026-05-24
> **상태**: R10~R22 누적 4 cron + 2 BG job 통합 등록 SSoT 채택
> **SSoT 코드**: `server/src/lib/scheduler/index.ts`

---

## 1. 배경

R10~R22 동안 운영 작업(가격 동기화 / 후보 순위 / deadline 만료 / petshop metrics / CV 임베딩 / 워터마크 감지) 6개가 누적되었으나, **각각 함수 본체만 있고 cron 등록은 별 PR 의제로 미뤄진 skeleton 상태**다.

본 문서는:
- 6 job 종합 인벤토리
- cron 라이브러리 3 옵션 트레이드오프 (node-cron / Supabase pg_cron / BullMQ)
- 권장 선택지 + 재시도/모니터링 정책
- Mock → Live 전환 체크리스트

를 SSoT 로 정합한다.

---

## 2. 누적 인프라 인벤토리

| # | Job | 종류 | 파일 | 호출 함수 | 권장 spec (UTC) | 카테고리 | 멱등 |
|:-:|---|:-:|---|---|---|---|:-:|
| 1 | price-sync | cron | `lib/sync/price-sync-scheduler.ts` (R11-4) | `syncBatchPrices` | `0 * * * *` (매시 0분) | price-sync | yes |
| 2 | candidate-ranking | cron | `lib/candidate-ranking-scheduler.ts` (R16-2) | `runDailyRankingSnapshot` | `0 0 * * *` (매일 UTC 00:00) | ranking | yes (`@@unique`) |
| 3 | sourcing-request-deadline | cron | `lib/sourcing-request-deadline-scheduler.ts` (R14-3) | `runDeadlineCheck` | `0 0 * * *` (매일 UTC 00:00) | deadline | yes (status 전이 부분 멱등) |
| 4 | petshop-metrics-pull | cron | `lib/sync/petshop-metrics-puller.ts` (R22-1) | `runMetricsPull` | `5 * * * *` (매시 5분) | metrics-pull | append-only (timeseries) |
| 5 | auto-index | BG | `lib/cv/auto-index.ts` (R16-4) | `queueBackgroundJob + autoIndexCandidate` | sourcing run 직후 `setImmediate` | background | yes (upsert) |
| 6 | watermark-auto-detect | BG | `lib/cv/watermark-auto-detect.ts` (R18-4) | `queueWatermarkBackgroundJob + autoDetectWatermarkForCandidate` | sourcing run 직후 `setImmediate` | background | yes (upsert + rights 강등 멱등) |

### 2.1 cron 4 job 의 의존 관계

```
[02:00 KST = 17:00 UTC]  사용자 트래픽 저점 — ranking + deadline 가동
[09:00 KST = 00:00 UTC]  ranking-daily / deadline 권장 spec
[매시 0분]                  price-sync (도매처 rate limit 흡수)
[매시 5분]                  metrics-pull (petshop 측 집계 4~5분 지연 흡수)
                          ─ ranking 과 5분 분리 = DB 부하 충돌 회피
```

### 2.2 BG 2 job 의 호출 경로 (sourcing run 직후)

```
POST /api/sourcing-runs/:id/execute
       │
       ├─ trans 1: SourcingRun 영속 + Candidate N건 일괄 생성
       │
       ├─ ENV AUTO_INDEX_EMBEDDINGS=true     → queueBackgroundJob(autoIndexCandidate)
       └─ ENV WATERMARK_DETECTION_ENABLED=true → queueWatermarkBackgroundJob(autoDetectWatermarkForCandidate)

응답 즉시 반환 → setImmediate 가 다음 tick (응답 flush 후) 백그라운드 실행
```

---

## 3. cron 라이브러리 선택지 — 트레이드오프

| 항목 | node-cron | Supabase pg_cron | BullMQ + Redis |
|---|---|---|---|
| 인프라 의존 | 없음 (Fastify 프로세스 내) | Supabase DB 확장 (CIG OS DB 활용) | Redis 별도 운영 |
| 분산 | 멀티 인스턴스 시 race 위험 (각 인스턴스 별도 가동) | DB 단일 실행 (멀티 인스턴스 안전) | Redis lock 으로 분산 안전 |
| 재시도 | 직접 구현 필요 | DB job_run_details 기록만, 재시도 직접 | 재시도/backoff/dead-letter 내장 |
| 모니터링 | 직접 로깅 | `cron.job_run_details` 테이블 자동 | Bull Board UI |
| BG job | setImmediate (현재 채택) | 부적합 | queue 등록 가능 |
| 학습 비용 | 낮음 | 중간 (pg_cron SQL 학습) | 중간 (큐 모델 학습) |
| 도입 PR | dependency 1 추가 | DB 확장 활성화 + SQL 마이그레이션 | dependency 2 + Redis 운영 |
| 운영 부담 | 낮음 | 중간 (Supabase 의존 ↑) | 높음 (Redis 별도 모니터링) |
| MVP 적합도 | **★★★★★** | ★★★★☆ | ★★☆☆☆ |

### 3.1 권장 선택지 — **Phase A: node-cron, Phase B: pg_cron 검토**

**Phase A (즉시 MVP 채택)**: `node-cron`
- 근거: Fastify 단일 인스턴스 + MVP 단계 + 추가 인프라 0
- 어댑터: `SchedulerAdapter` 인터페이스로 추상화 — 향후 pg_cron 전환 시 어댑터 교체만으로 가능
- 멀티 인스턴스 운영 진입 시 (트래픽 ↑) Phase B 전환

**Phase B (운영 단계 검토)**: `Supabase pg_cron`
- 근거: CIG OS DB 가 이미 Supabase — 추가 인프라 0 + 멀티 인스턴스 안전
- 부담: pg_cron SQL 함수 정의 필요 (Prisma 함수 호출은 별 우회 패턴)

**BullMQ 미채택 사유**: Redis 별도 운영 부담 vs MVP 단계 효익 비대칭. 향후 대규모 queue 작업 (Creative generation / Image processing) 진입 시 재검토.

---

## 4. 실패 시 재시도 정책

### 4.1 cron 단위

| Job | maxAttempts | backoffMs | 부분 실패 처리 |
|---|:-:|:-:|---|
| price-sync | 3 | 60_000 | candidate 단위 격리 (한 후보 실패 → 전체 차단 X) |
| candidate-ranking | 2 | 300_000 | workspace 단위 격리 + `@@unique([candidateId, date])` 자동 멱등 |
| sourcing-request-deadline | 2 | 300_000 | request 단위 트랜잭션 — 부분 실패는 다음 회차 재시도 (이미 EXPIRED 면 no-op) |
| metrics-pull | 3 | 60_000 | product 단위 격리 + AuditLog 별도 영속 (실패는 skipReasons 누적) |

### 4.2 BG job 단위

- `auto-index`: fail-safe 흡수 (warn 로그 + 0 반환) — sourcing run 트랜잭션 차단 0
- `watermark-auto-detect`: 동일 fail-safe — race 회피 위해 candidate 재조회 (product 갱신 시점)

### 4.3 재시도 한도 초과 시 알림

| Job | NotificationRule.event |
|---|---|
| price-sync | `PRICE_SYNC_FAILED` |
| candidate-ranking | `RANKING_SNAPSHOT_FAILED` |
| sourcing-request-deadline | `DEADLINE_CHECK_FAILED` |
| petshop-metrics-pull | `METRICS_PULL_FAILED` |

발화 정책: 동일 job 24h 내 3회 연속 실패 시 1회 발화 (잡음 회피).

---

## 5. 모니터링

### 5.1 현재 가용 — AuditLog

각 cron job 은 실행 결과를 `AuditLog` 에 영속 (이미 R14-3 / R16-2 / R22-1 가 구현):

| action | source | metadata 키 |
|---|---|---|
| `SOURCING_REQUEST_EXPIRED` | `deadline_scheduler` | `previousStatus`, `expiredAt` |
| `SOURCING_REQUEST_DEADLINE_NEAR` | `deadline_scheduler` | `deadline`, `notificationEvent` |
| `PETSHOP_METRICS_PULL` | `metrics_puller` | `pulledOk`, `skipped`, `persistedMetricCount`, `skipReasons`, `window` |

### 5.2 후속 의제 — SLI/SLO 영속 (R23+ 결정 대기)

본 R23-2 시점에 `sli_snapshots` 모델 미정의 — 별 PR 의제:

```prisma
// 후속 의제 — R23+ 모델 확정 후 추가
model SliSnapshot {
  id            String   @id @default(uuid()) @db.Uuid
  jobName       String   @map("job_name") @db.VarChar(100)   // 'price-sync-hourly' 등
  ranAt         DateTime @default(now()) @map("ran_at") @db.Timestamptz(6)
  durationMs    Int      @map("duration_ms")
  status        String   @db.VarChar(20)                       // 'ok' / 'partial' / 'failed'
  itemsProcessed Int     @default(0) @map("items_processed")
  itemsFailed    Int     @default(0) @map("items_failed")
  errorReason   String?  @map("error_reason") @db.VarChar(500)

  @@index([jobName, ranAt(sort: Desc)])
  @@map("sli_snapshots")
}
```

본 모델 도입 시:
- 각 cron 실행 종료 시 `prisma.sliSnapshot.create` 1회 영속
- 운영 dashboard: 최근 24h `status='failed'` 비율 / p50/p95 duration / itemsFailed 합산

### 5.3 health endpoint 확장 (별 PR 의제)

`/healthz` 에 cron 등록 상태 표면 가능:

```json
{
  "status": "ok",
  "schedulers": {
    "enabled": true,
    "jobs": [
      { "name": "price-sync-hourly", "lastRunAt": "2026-05-24T17:00:00Z", "lastStatus": "ok" },
      ...
    ]
  }
}
```

본 PR 은 `getRegisteredJobs` 만 노출 — 등록 메타데이터까지. `lastRunAt/lastStatus` 는 SLI 모델 도입 후.

---

## 6. SSoT 등록 진입점

### 6.1 어댑터 인터페이스

```ts
export interface SchedulerAdapter {
  schedule(spec: string, name: string, task: () => Promise<void>): { deregister: () => void };
}
```

### 6.2 본 PR 의 기본 어댑터 — `createNoopSchedulerAdapter()`

- 등록은 *기록만* (console.info), 실 cron 가동 0
- `SCHEDULER_ENABLED=true` + 어댑터 미주입 시 noop 어댑터 default
- 테스트가 의도치 않게 cron 가동하는 회귀 차단

### 6.3 부팅 시점 호출 (별 PR 의제)

```ts
// server/src/index.ts (별 PR — node-cron 어댑터 추가 PR)
import { registerAllSchedulers } from './lib/scheduler/index.js';

const handles = registerAllSchedulers({
  adapter: createNodeCronAdapter(), // 별 PR 에서 추가
});
server.addHook('onClose', async () => {
  for (const h of handles) h.deregister();
});
```

---

## 7. 이벤트 수집 강화 — `CreativeMetric.metric_type` enum 확장

### 7.1 신규 metric_type

R22-1 기준 영속 5종 (`ad_spend` / `purchases` / `impressions` / `add_to_cart` / `clicks`) 에 더해 마케팅 가설 검증 입력 4종 추가:

| metric_type | 정의 | 소스 | 가설 검증 |
|---|---|---|---|
| `add_to_cart` | 장바구니 담기 (이미 정의) | petshop_metrics | NEW-3 ROAS / 깔때기 1단계 |
| `checkout_start` | **신규** 결제 시작 | petshop_metrics | 깔때기 2단계 (장바구니 → 결제) |
| `referral_signup` | **신규** 추천 가입 (referral code 통한 회원가입) | petshop_metrics | 바이럴 계수 K |
| `fitting_complete` | **신규** AI 피팅 완료 (시작 후 완료까지) | petshop_metrics | PRD §18 #9 1순위 KPI (피팅 시작률) + 완료율 보강 |

### 7.2 petshop → CIG OS 매핑 표 (CIG OS 안에서만)

petshop Connector `GET /api/connector/metrics/products/:productId` 응답 — petshop 측 변경 0:

```
petshop ProductMetricsSnapshot 응답 키        → CIG OS CreativeMetric.metricType
─────────────────────────────────────────────────────────────────────────────
adSpend                                      → 'ad_spend'
purchases                                    → 'purchases'
impressions                                  → 'impressions'
addToCart                                    → 'add_to_cart'
clicks                                       → 'clicks'
checkoutStart       (petshop 후속 의제)        → 'checkout_start'
referralSignup     (petshop 후속 의제)        → 'referral_signup'
fittingComplete    (petshop 후속 의제)        → 'fitting_complete'
```

본 PR 은:
- `metric_type` 이 VarChar(50) 자유 문자열 — 별도 enum/migration 불요
- petshop 측 응답에 신규 키 추가되면 `snapshotToMetricCreates` 분기 추가 (별 PR)
- 본 문서는 *매핑 표 SSoT* — petshop 협의 의제 #6 (metrics 회수 API 확장) 의 입력 자료

### 7.3 후속 의제

- petshop 협의 의제 #6 — `ProductMetricsSnapshot` 에 3 신규 키 추가 요청
- 추가 시 `petshop-metrics-puller.ts` `snapshotToMetricCreates` 함수에 3 분기 추가 (5분 작업)
- AI 피팅 시작률 + 완료율 = 비율 지표 (PRD §18 #9) 보강 산출

---

## 8. Mock → Live 전환 체크리스트

### 8.1 cron 라이브러리 채택 PR (Phase A)

- [ ] `package.json` 에 `node-cron@^3.0.3` + `@types/node-cron@^3.0.11` 추가
- [ ] `server/src/lib/scheduler/node-cron-adapter.ts` 신규 — `SchedulerAdapter` 구현
- [ ] `server/src/index.ts` 에 `registerAllSchedulers({ adapter: createNodeCronAdapter() })` + onClose deregister
- [ ] `.env.example` 에 `SCHEDULER_ENABLED=false` (기본 비활성) 표기
- [ ] staging 환경에서 24h 가동 후 `AuditLog action IN ('PETSHOP_METRICS_PULL', 'SOURCING_REQUEST_EXPIRED', ...)` 확인
- [ ] `price-sync` task 본체 — 후보 fetch 로직 추가 (현재 placeholder)

### 8.2 SLI 영속 PR (Phase A.5)

- [ ] `SliSnapshot` 모델 추가 + 마이그레이션
- [ ] 각 cron task 종료 시 `prisma.sliSnapshot.create` 1회 영속
- [ ] `/healthz` 에 `schedulers.jobs[].lastRunAt/lastStatus` 표면

### 8.3 알림 발화 PR (Phase A.6)

- [ ] `NotificationRule.event` 에 4 신규 이벤트 (`PRICE_SYNC_FAILED` 등) 등록
- [ ] Slack/Email worker (별 PR) 발화 채널 정의
- [ ] 24h 내 3회 연속 실패 시 1회 발화 정책 구현

### 8.4 petshop 연동 확장 PR (Phase B)

- [ ] petshop 협의 의제 #6 — `ProductMetricsSnapshot` 3 신규 키 추가
- [ ] `petshop-metrics-puller.ts` `snapshotToMetricCreates` 3 분기 추가
- [ ] CreativeMetric 영속 검증 (`metric_type IN ('checkout_start', 'referral_signup', 'fitting_complete')`)

### 8.5 멀티 인스턴스 운영 진입 시 (Phase B)

- [ ] node-cron → pg_cron 전환 검토
- [ ] `createPgCronAdapter` 신규 + Supabase 측 SQL 함수 정의
- [ ] 멀티 인스턴스 race 시나리오 회귀 테스트

---

## 9. 자기합리화 회피 — 본 설계의 의도된 한계

| 안 한 것 | 사유 |
|---|---|
| cron 라이브러리 즉시 채택 (node-cron 의존 추가) | 운영 결정 미확정 — 별 PR 의제. 본 PR 은 어댑터 추상화까지만. |
| SliSnapshot 모델 추가 | 후속 의제 (sli_snapshots 모델 미정의) — 본 PR 은 AuditLog 활용으로 충분. |
| BG job 의 통합 — auto-index/watermark 도 SchedulerAdapter 등록 | BG 는 sourcing run 응답 시점에 `setImmediate` 큐잉이 정공법. cron 등록 부적합. |
| metric_type enum 마이그레이션 | VarChar(50) 자유 문자열이라 마이그레이션 불요. 코드 분기만 추가. |

위 4건은 *명시 의제 / 후속 PR* 로 분리. "이 정도면 충분" 합리화 아님 — 각 항목의 후속 PR 트리거 조건이 본 문서에 명시되어 있음.

---

## 10. 변경 이력

| 일자 | 버전 | 작성자 | 내용 |
|---|:-:|---|---|
| 2026-05-24 | 0.1 | 한지민 | 초안 — R23-2 ETL 통합 스케줄러 SSoT (4 cron + 2 BG) |
