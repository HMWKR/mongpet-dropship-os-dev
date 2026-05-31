# Scheduler 활성화 의제 (R-HBA Phase 7, 2026-05-31)

> **결론**: cron 스케줄러 인프라는 **프로덕션 준비 완료 코드**이며, **env 한 줄(`SCHEDULER_ENABLED=true`)** 로 즉시 가동된다.
> 본 세션은 **비구현(=env off 유지)** 으로 결정 — 실가동 전 선행 검증 3종이 필요하기 때문. 활성화 시점은 사용자(운영) 결정 의제.

---

## 1. 현황 [검증됨, 2026-05-31]

| 구성요소 | 상태 | 위치 |
|---|---|---|
| 4 cron job 메타 (CRON_JOB_REGISTRY) | ✅ 정의됨 | `server/src/lib/scheduler/index.ts:113-146` |
| 잡 로직 (price-sync / ranking / deadline / metrics-pull) | ✅ 구현됨 | `runHourlyPriceSync` / `runDailyRankingSnapshot` / `runDeadlineCheck` / `runMetricsPull` |
| node-cron 실 어댑터 | ✅ 구현+테스트 | `server/src/lib/scheduler/node-cron-adapter.ts:100` (`createNodeCronAdapter`) + `node-cron-adapter.test.ts` |
| 부팅 시 어댑터 배선 | ✅ **이미 배선됨** | `server/src/index.ts:509-513` — `isSchedulerEnabled()` 시 `registerAllSchedulers({ adapter: createNodeCronAdapter() })` + graceful shutdown |
| ENV 게이트 | ⛔ **OFF (기본)** | `isSchedulerEnabled()` = `SCHEDULER_ENABLED === 'true'` (정확히 'true'만, `index.ts:154`) |
| node-cron 의존성 | ✅ 설치됨 | `package.json` deps `node-cron ^3.0.3` |

- **즉, 누락 코드 0.** 미설정 시 `registerAllSchedulers()` 가 빈 배열 반환(회귀 안전), test 환경은 `main()` 미호출이라 cron 자동가동 0.
- 활성화에 필요한 단 하나의 변경: 운영 환경변수 `SCHEDULER_ENABLED=true`.

## 2. 4 cron job (UTC 기준)

| name | spec | 동작 | 실패 알림 event |
|---|---|---|---|
| `price-sync-hourly` | `0 * * * *` (매시 0분) | watchlist 활성 candidate 도매가 재조회 → 변동 감지 + 신선도 갱신 | PRICE_SYNC_FAILED |
| `candidate-ranking-daily` | `0 0 * * *` (KST 09:00) | 일간 순위 스냅샷 | RANKING_SNAPSHOT_FAILED |
| `sourcing-request-deadline` | `0 0 * * *` | deadline 경계 점검 | DEADLINE_CHECK_FAILED |
| `petshop-metrics-pull-hourly` | `5 * * * *` (집계 5분 지연 흡수) | 직전 1h petshop 성과 pull | METRICS_PULL_FAILED |

## 3. 비구현(env off 유지) 사유 — 실가동 전 선행 검증 3종

1. **도매 price-sync**: `WHOLESALE_ADAPTER_MODE=live` + 도매꾹/오너클랜 rate limit·약관 검증 선행 (대량 자동 호출 시 429/차단 리스크).
2. **petshop metrics-pull**: petshop Connector Bearer/HMAC 토큰 발급 + 계약(schemaVersion) 확정 선행 (현재 mock). 미확정 시 매시 5분 실패 알림 폭주.
3. **멱등성**: append-only timeseries(metrics-pull)는 동일 윈도우 재호출 시 row 중복 가능 — cron 인프라 멱등 보장(SliSnapshot 추적) 재검증 필요.

> 운영 리스크(중복 발화·외부 호출 비용·rate limit) + 외부 의존(petshop 계약)이 코드 외 영역이므로, **env 토글은 위 3종 검증 완료 후 운영 결정** 으로 둔다.

## 4. 활성화 절차 (운영 결정 후)

1. 선행 검증 3종(§3) 완료 확인.
2. 운영 환경변수 `SCHEDULER_ENABLED=true` 설정 + BE 재기동.
3. 부팅 로그 `스케줄러 가동: 4 cron 등록` 확인 (`index.ts:511`).
4. 활성화 직후 1주기 관찰: SliSnapshot(FAILED) 0건 + 4 event 알림 경로 정상 + metrics-pull row 중복 0.

## 5. 참조

- `server/src/lib/scheduler/index.ts` — 게이트 + 4 잡 등록 + 메타 SSoT.
- `server/src/lib/scheduler/node-cron-adapter.ts` — 실 어댑터 + graceful shutdown.
- `server/src/index.ts:493-513` — 부팅 배선 (R24-2 송민호).
- 테스트: `server/src/test/lib/scheduler-index.test.ts`, `node-cron-adapter.test.ts`.
