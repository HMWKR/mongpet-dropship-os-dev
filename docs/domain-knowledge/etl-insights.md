# ETL Insights — CIG OS

> 작성자: 한지민 (데이터 엔지니어)
> 형식: 발견 / 이유 / 영향 / 출처 / 다음

---

## 2026-05-24 R24-2: R23-2 SSoT Phase A 활성화 완료 (송민호 BE) — node-cron 어댑터 + SliSnapshot 영속

- **발견**: R23-2 의 다음 작업 단계 ①~③ (Phase A node-cron 어댑터 / Phase A.5 SliSnapshot / Phase A.6 NotificationRule 4 event 도큐먼트) 가 송민호 BE 의 R24-2 PR 로 모두 완료. R23-2 의 SchedulerAdapter 인터페이스가 신규 `createNodeCronAdapter()` 구현체로 실제 cron 가동 가능 상태. SliSnapshot Prisma 모델 + 마이그 13번째 (`20260524260000_sli_snapshots`) + `/healthz` 확장에 최근 4 cron 의 lastRun 노출. 자기합리화 회피 4건 ("node-cron 자체 catch 로 충분" 등) 모두 차단.
- **이유**: R23-2 가 어댑터 인터페이스 + 메타데이터 SSoT 까지만 정의하고 cron 라이브러리 채택을 운영 결정 의제로 분리한 정공법이, R24-2 에서 node-cron 채택 + SliSnapshot 영속 완료로 매끄럽게 연결됨. R23-2 의 노옵 어댑터가 회귀 가드로 작동 — Phase A 활성화 이전 PR (R23-3 NEW-9~11) 들은 cron 자동 가동 0 으로 안전.
- **영향**: 데이터 (한지민) — SliSnapshot 시계열 영속 시작 시점부터 SLO 측정 SQL 작성 가능 (성공률 / P95 duration / 실패 추세). hypothesis-queries.ts 에 Q14 (SLO 측정) 추가 의제. BE (송민호) — Phase A.6 worker 발화 (Slack/Email) 별 PR 진행. 운영 — `SCHEDULER_ENABLED=true` 활성화 시점 결정 권한 운영자에게.
- **출처**: R24-2 작업 (송민호 BE), be-insights.md 2026-05-24 R24-2 항목 + `server/src/lib/scheduler/node-cron-adapter.ts` (신규) + 마이그 13.
- **다음**: ① Phase B (pg_cron) 의제 보류 — 멀티 인스턴스 진입 시 재검토. ② SliSnapshot retention 정책 (90일 archive) — 한지민 별 PR 의제. ③ petshop 협의 의제 #6 (CreativeMetric.metric_type 3 신규 키) 추진 — `snapshotToMetricCreates` 3 분기 추가 입력 준비.

## 2026-05-24 R23-2: ETL 통합 스케줄러 SSoT + 어댑터 추상화 채택

- **발견**: R10~R22 동안 4 cron job (price-sync / candidate-ranking / sourcing-request-deadline / petshop-metrics-pull) + 2 BG job (auto-index / watermark-auto-detect) 누적되었으나 *cron 등록 진입점은 모두 별 PR 의제*. skeleton 상태로 함수 본체만 존재. `server/src/lib/scheduler/index.ts` 신규 — `SchedulerAdapter` 인터페이스 추상화 + `CRON_JOB_REGISTRY` 메타데이터 SSoT + `SCHEDULER_ENABLED=true` ENV 게이트 + noop 어댑터 default. cron 라이브러리 3 옵션 트레이드오프 표 (node-cron / Supabase pg_cron / BullMQ) — Phase A `node-cron` 권장 (MVP 단일 인스턴스 + 추가 인프라 0), Phase B `pg_cron` 검토 (멀티 인스턴스 진입 시).
- **이유**: 자기합리화 회피 3건 — (1) "이미 4 cron + 2 BG 가 따로 동작하니 통합 불요" 차단 — *없다*. cron 등록 자체가 미수행. (2) "node-cron 즉시 채택" 차단 — 운영 결정 의제 선결 + 어댑터 추상화로 lock-in 회피. (3) "SCHEDULER_ENABLED 없어도 register 안 부르면 그만" 차단 — 명시 ENV 게이트가 정공법, 향후 어댑터 채택돼도 ENV 미설정 시 자동 비활성 (회귀 안전). 4 cron spec 권장값 — ranking + deadline 매일 UTC 00:00 (KST 09:00), price-sync 매시 0분, metrics-pull 매시 5분 (petshop 집계 지연 4~5분 흡수 + ranking 과 시간 분리로 DB 부하 충돌 회피).
- **영향**: BE (송민호) 후속 PR 4단계 명확화 — Phase A (node-cron 어댑터) → Phase A.5 (SliSnapshot 모델) → Phase A.6 (NotificationRule 발화) → Phase B (petshop 협의 의제 #6 신규 metric_type 3종). FE 영향 0 (운영 모니터링 dashboard 는 별 PR). 데이터 (한지민) — `CreativeMetric.metric_type` VarChar(50) 자유 문자열 확인, enum 마이그레이션 불요. petshop 협의 의제 #6 입력 자료로 매핑 표 SSoT 확보 (`add_to_cart` 기존 + `checkout_start`/`referral_signup`/`fitting_complete` 신규 3종).
- **출처**: R23-2 작업, `server/src/lib/scheduler/index.ts` + `docs/integration/etl-scheduler-design.md` 신규 + `server/src/test/lib/scheduler-index.test.ts` 단위 테스트 5축.
- **다음**: ① Phase A — `node-cron@^3.0.3` 추가 + `createNodeCronAdapter()` 구현 (별 PR, BE 송민호). ② Phase A.5 — `SliSnapshot` Prisma 모델 추가 + cron task 종료 시 영속 + `/healthz` 확장. ③ Phase A.6 — `NotificationRule.event` 4 신규 (PRICE_SYNC_FAILED 등) + Slack/Email worker 발화 채널 (별 PR). ④ Phase B — petshop 협의 의제 #6 추진 후 `snapshotToMetricCreates` 3 분기 추가. ⑤ 멀티 인스턴스 운영 진입 시 pg_cron 어댑터 재검토.

## 2026-05-24 R23-2: 이벤트 수집 강화 — `CreativeMetric.metric_type` 신규 4종 매핑 표

- **발견**: 마케팅 가설 검증 입력 보강을 위해 `CreativeMetric.metric_type` 신규 enum 값 3종 (+ 기존 1종 명시) 등재 — `add_to_cart` (기존 R22-1), `checkout_start` (신규, 깔때기 2단계), `referral_signup` (신규, 바이럴 계수 K), `fitting_complete` (신규, PRD §18 #9 1순위 KPI 보강). petshop → CIG OS 매핑 표를 `etl-scheduler-design.md §7` 에 SSoT 영속 — petshop 측 코드 변경 0, CIG OS 안에서만 매핑 정의. petshop `ProductMetricsSnapshot` 응답 키 (camelCase) ↔ CIG OS `metric_type` (snake_case) 변환 규칙 명시.
- **이유**: PRD §18 #9 (AI 피팅 시작률 1순위 KPI) 가 시작률만 측정하면 부족 — 완료율(`fitting_complete` / `fitting_start`) 보강으로 깊이 있는 비율 지표 산출. 바이럴 가설(NEW-3 ROAS +20%)은 `referral_signup` 없이는 측정 불가. 깔때기 분석(impressions → clicks → add_to_cart → checkout_start → purchases) 5단계 완성으로 단계별 이탈 진단. `metric_type` 이 VarChar(50) 자유 문자열이라 별도 enum 마이그레이션 불요 — petshop 측 응답 키 확장만 의제.
- **영향**: 데이터 (한지민) — 향후 hypothesis-validation Q7~Q12 SQL 작성 시 신규 3종 metric_type 활용 가능 (R21-4 가설 검증 8건의 확장 입력). BE (송민호) — `petshop-metrics-puller.ts` `snapshotToMetricCreates` 함수에 3 분기 추가만 (5분 작업). petshop 협의 의제 #6 입력 자료 — `ProductMetricsSnapshot` 에 3 신규 키 추가 요청. FE/UX 영향 0 (관리자 metrics 뷰는 별 PR).
- **출처**: R23-2 작업, `docs/integration/etl-scheduler-design.md §7` 매핑 표.
- **다음**: ① petshop 협의 의제 #6 추진 시 신규 키 명세 (`checkoutStart` / `referralSignup` / `fittingComplete` 응답 필드 추가) 제출. ② petshop 합의 후 `snapshotToMetricCreates` 3 분기 + 단위 테스트 추가. ③ hypothesis-queries.ts 에 신규 KPI 쿼리 (피팅 완료율 / 결제 시작 비율 / 추천 가입 K) 3종 추가 — Q11~Q13 신규.
