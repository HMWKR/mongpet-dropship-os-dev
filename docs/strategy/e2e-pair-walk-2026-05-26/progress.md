# CIG OS — Phase Z+ 진행 로그 (2026-05-26)

> **갱신 14:15 KST** — MEDIUM/LOW UI/UX 11 의제 추가 fix (사용자 "UI/UX 부분 진행" 명시 영역).

## 2차 사이클 UI/UX fix 매트릭스 (Z-15~Z-23, Z-27/28/29)

| Z# | 결함 ID | 상태 | 변경 영역 |
|:-:|---|:-:|---|
| Z-15 | D-Z-CIG-006 sidebar 그룹 | ✅ (기존 정합) | sidebar 이미 6 그룹 + accordion 영속 |
| Z-16 | D-Z-CIG-009/033 h1 충돌 | ✅ | top-bar `<h1>운영자 콘솔</h1>` → `<p>` (PageHeader h1 단일화) |
| Z-17 | D-Z-CIG-012 aria-label row | ✅ | channel-accounts/creative-experiments/ugc-consents 3 위치 row context |
| Z-18 | D-Z-CIG-038 ESC modal | ✅ | wholesale-directory CreateModal ESC + scroll lock (다른 modal 이미 정합) |
| Z-19 | D-Z-CIG-020~023 결과 개수 | ✅ | BE searchIntent.limit 신규 + FE dropdown (10/25/50/100/200) + 정렬/품절/이미지 안내 |
| Z-20 | D-Z-CIG-026/027 진행 polling | ✅ | useSourcingRuns/Run/Summary refetchInterval (PENDING/RUNNING 5초) |
| Z-21 | D-Z-CIG-010/035 dev 메타 | ✅ | analytics + wholesale-directory + time-series-placeholder dev 메타 (R12/R17+/docs path) 제거 |
| Z-22 | D-Z-CIG-042 세션 만료 | SKIP | petshop A-2 fix 정합 후 별 PR |
| Z-23 | D-Z-CIG-008 영어+한국어 mix | ✅ | sidebar Winning 큐→위닝 큐 / Ads Spy→광고 인사이트 / Hand-Picked→엄선 큐 / Connector→MongPet 연결 / Creative→콘텐츠 제작 |
| Z-25 | D-Z-CIG-043 검색 매칭 | SKIP | 어댑터 영역 — 별 PR |
| Z-27 | D-Z-CIG-018 가격 단위 (원) | ✅ | sourcing 폼 최소/최대 공급가 "(원)" + placeholder |
| Z-28 | D-Z-CIG-011/014 키워드 require | ✅ | formSchema superRefine — keyword OR categoryPath 1+개 require |
| Z-29 | D-Z-CIG-015/019 platform validation | ✅ (기존 정합) | `.min(1)` 이미 정합 |
| Z-26 | D-Z-CIG-001~004 권한 onboarding | SKIP | 사장 1인 정합 — Phase 후속 |

**2차 사이클 검증**:
- FE `tsc --noEmit` exit=0 ✅ (3건 fix 후)
- multi-supplier 12 + connector 14 + connector-success 7 = 33/33 PASS ✅
- 회귀 0건

**추가 변경 파일 (2차 사이클)**:
- server (1): server/src/routes/sourcing.ts (Z-19 limit schema)
- FE (10): sidebar.tsx / top-bar.tsx / wholesale-directory/page.tsx / sourcing/new-run-form.tsx / use-sourcing.ts / channel-accounts/page.tsx / creative-experiments/page.tsx / ugc-consents/page.tsx / analytics/page.tsx / time-series-placeholder.tsx / types/index.ts (CreateSourcingRunInput)

---

> **세션**: Claude qa-lead + be-api-developer + fe-lead 매핑 운영
> **plan**: `./plan.md` (참조)
> **기준 결함 매트릭스**: `petshop/docs/strategy/e2e-pair-walk-2026-05-26-defects.md`

---

## 0. 요약

| 항목 | 결과 |
|:-:|---|
| 본 사이클 fix Z 의제 | **11/11 완료** (CRITICAL 3 + HIGH 8) |
| 본 사이클 SKIP 의제 | MEDIUM/LOW 14건 (Z-15~Z-29 — 별 PR) |
| 변경 파일 | **9개** (server 4 + FE 5) |
| 타입 체크 | FE `tsc --noEmit` exit=0 / server `tsc --noEmit` exit=0 ✅ |
| 단위 테스트 | multi-supplier 12 PASS + connector 14 PASS = 26/26 ✅ |
| 회귀 검증 | `sourcing-enrichment-persist.test.ts` 2 fail = 본 사이클 변경 무관 (git stash 검증 PASS) |

---

## 1. Z 의제 진행 매트릭스

### CRITICAL 3건 ✅

| Z# | 결함 ID | 상태 | 변경 파일 + 라인 |
|:-:|---|:-:|---|
| **Z-1** | D-Z-CIG-055 adapter 옵션 fetch 0건 | ✅ | `server/src/lib/wholesale/ownerclan.ts:130-200` ITEMS_QUERY/ITEM_QUERY options 추가 + `server/src/lib/wholesale/multi-supplier.ts:363-410` 옵션 enrichment 단계 추가 |
| **Z-2** | D-Z-CIG-051 idempotency 영구 cache | ✅ | `server/src/routes/connector.ts:249-272` 시간 윈도우 (1시간) 추가 + `CONNECTOR_IDEMPOTENCY_WINDOW_MS` env |
| **Z-3** | D-Z-CIG-040/047/050 Toast 정합 | ✅ | `src/hooks/use-connector.ts` 응답 타입 ImportResult 명시 + `src/app/(protected)/connector/page.tsx` ResultBanner 컴포넌트 추가 (SUCCESS/PARTIAL/FAILED 3분기) |

### HIGH 8건 ✅

| Z# | 결함 ID | 상태 | 변경 파일 + 라인 |
|:-:|---|:-:|---|
| Z-4 | D-Z-CIG-046 platform 배지 | ✅ | `src/app/(protected)/candidates/[id]/page.tsx` PlatformBadge 컴포넌트 추가 (DOMEME blue / OWNERCLAN emerald / DOMEGGOOK amber) |
| Z-5 | D-Z-CIG-028 sourcingRunId query | ✅ | `src/app/(protected)/candidates/page.tsx:55-58` `runId ?? sourcingRunId` alias 처리 |
| Z-6 | D-Z-CIG-045 platform filter | ✅ | `server/src/lib/wholesale/multi-supplier.ts:412-422` platform mismatch fail-safe filter |
| Z-7 | D-Z-CIG-029 권리 자동 검수 | ✅ | `.env.example` `WATERMARK_DETECTION_ENABLED=true` + `AUTO_INDEX_EMBEDDINGS=true` default 변경 + 사장 .env.local 갱신 안내 주석 |
| Z-8 | D-Z-CIG-053 오너클랜 sourceUrl | ✅ | `server/src/lib/wholesale/ownerclan.ts:377-388` URL 형식 정정 + `WHOLESALE_OWNERCLAN_PRODUCT_URL_TEMPLATE` env override |
| Z-9 | D-Z-CIG-048 실패 row drill-down | ✅ | `src/app/(protected)/connector/page.tsx` Fragment inline panel + exportPackage JSON 표시 + `src/types/index.ts` ExportJob.exportPackage 영역 추가 |
| Z-10 | D-Z-CIG-016 마진율 input 이동 | ✅ | `src/app/(protected)/sourcing/new-run-form.tsx` marginPct field 제거 + onSubmit 에서 `targetMarginRate: 0.4` 하드코딩 |
| Z-11 | D-Z-CIG-017b 카테고리 정정 | ✅ | `src/app/(protected)/sourcing/new-run-form.tsx` categoryPath optional + default 비움 + helper text "별 PR 의제" 안내 |

---

## 2. 변경 파일 매트릭스

### server (4)

```
server/src/lib/wholesale/ownerclan.ts     ← Z-1 (query options) + Z-8 (URL 형식)
server/src/lib/wholesale/multi-supplier.ts ← Z-1 (옵션 enrichment) + Z-6 (platform mismatch)
server/src/routes/connector.ts             ← Z-2 (idempotency TTL)
.env.example                               ← Z-7 (default 변경)
```

### FE (5)

```
src/hooks/use-connector.ts                          ← Z-3 (ImportResult 타입)
src/app/(protected)/connector/page.tsx              ← Z-3 (ResultBanner) + Z-9 (drill-down)
src/app/(protected)/candidates/page.tsx             ← Z-5 (sourcingRunId alias)
src/app/(protected)/candidates/[id]/page.tsx       ← Z-4 (PlatformBadge)
src/app/(protected)/sourcing/new-run-form.tsx       ← Z-10 (marginPct 제거) + Z-11 (카테고리 정정)
src/types/index.ts                                  ← Z-9 (ExportJob.exportPackage 영역)
```

---

## 3. 검증 매트릭스

### 3.1 정적 검증

| 도구 | 결과 |
|:-:|:-:|
| FE `tsc --noEmit` | exit=0 ✅ |
| server `tsc --noEmit` | exit=0 ✅ |

### 3.2 단위 테스트 (변경 영역)

```
server/src/test/lib/multi-supplier.test.ts        12 PASS ✅
server/src/test/routes/connector.test.ts          14 PASS ✅
server/src/test/lib/wholesale-factory.test.ts     PASS ✅
server/src/test/lib/wholesale-domeggook.test.ts   PASS ✅
server/src/test/routes/connector-success.test.ts  PASS ✅
server/src/test/routes/candidates-filter.test.ts  PASS ✅

총: 4 file PASS / 61 test PASS
```

### 3.3 회귀 영역 (변경 무관)

```
server/src/test/routes/sourcing-enrichment-persist.test.ts → 2 fail
  ↓
git stash → 동일 fail 재현 → 본 사이클 변경 무관 (기존 결함).
  → 별 PR 의제 등재 (enrichment 영속 영역 — TrendSignal create 호출 미발생).
```

### 3.4 라이브 검증 (의제)

본 사이클 fix 의 라이브 검증은 **chrome MCP 종단간 재진정 walk** 영역. 다음 세션 또는 사장 페어 walk 단계.

검증 시나리오 8 step:
1. CIG OS 로그인 ✅ (사장 환경 정합)
2. sourcing run (도매매+오너클랜) → candidate 옵션 1+개 확인 (Z-1 효과)
3. Connector dry-run → PASS + Toast green (Z-3 효과)
4. Connector create-draft → petshop ProductDraft 생성 (Z-1 + Z-2 효과)
5-8. petshop 측 K-10-D / K-11 / 카탈로그 / 결제 (petshop 책임)

추가 검증 의제:
- supplier ACTIVE 전환 후 즉시 재시도 → cache 무시 정합 (Z-2)
- candidate detail → PlatformBadge 색상 정합 (Z-4)
- `/candidates?sourcingRunId=...` URL 직접 진입 → 필터 적용 (Z-5)
- 실패 row 클릭 → exportPackage JSON 표시 (Z-9)
- sourcing 폼 — marginPct 영역 부재 + categoryPath optional 안내 (Z-10/Z-11)

---

## 4. 인사이트 영속

- `docs/domain-knowledge/be-insights.md` — Z-1/Z-2/Z-6/Z-7/Z-8 6 발견 (송민호 be-api-developer 페르소나)
- `docs/domain-knowledge/fe-insights.md` — Z-3/Z-4/Z-5/Z-9/Z-10/Z-11 6 발견 (이서현 fe-lead 페르소나)

---

## 5. commit 의제 (suggestion)

본 사이클 변경을 Z 의제 단위로 분리 commit 권장:

```
1. fix(adapter): Z-1 오너클랜 GraphQL options + 도매매 enrichment (D-Z-CIG-055 CRITICAL)
   - server/src/lib/wholesale/ownerclan.ts (ITEMS_QUERY/ITEM_QUERY)
   - server/src/lib/wholesale/multi-supplier.ts (옵션 enrichment 단계)

2. fix(connector): Z-2 idempotency 1시간 윈도우 (D-Z-CIG-051 CRITICAL)
   - server/src/routes/connector.ts

3. fix(ui): Z-3 Toast 결과 매트릭스 + Z-9 실패 row drill-down (D-Z-CIG-040/047/048/050)
   - src/hooks/use-connector.ts
   - src/app/(protected)/connector/page.tsx
   - src/types/index.ts

4. fix(ui): Z-4/Z-5 candidate platform 배지 + sourcingRunId alias (D-Z-CIG-046/028)
   - src/app/(protected)/candidates/[id]/page.tsx
   - src/app/(protected)/candidates/page.tsx

5. fix(sourcing): Z-6 platform mismatch fail-safe + Z-10/Z-11 폼 정정 (D-Z-CIG-045/016/017b)
   - server/src/lib/wholesale/multi-supplier.ts (이미 1 에 포함)
   - src/app/(protected)/sourcing/new-run-form.tsx

6. chore(env): Z-7 워터마크 자동 + Z-8 sourceUrl override env (D-Z-CIG-029/053)
   - .env.example
   - server/src/lib/wholesale/ownerclan.ts (이미 1 에 포함)

7. docs(insights): Phase Z+ be/fe 인사이트 영속
   - docs/domain-knowledge/be-insights.md
   - docs/domain-knowledge/fe-insights.md
   - docs/strategy/e2e-pair-walk-2026-05-26/ (plan + progress)
```

---

## 6. 다음 세션 의제

### 본 plan 외 의제

- **MEDIUM/LOW 14건** (Z-15~Z-29) — 별 PR 분리
- **petshop 측 9건** (D-Z-PETSHOP-001~009) — 별 리포 작업
- **사장 환경 P0** (A-4/A-5/A-6/A-7) — 본 plan 의 Z-1~Z-3 / Z-12 영역
- **A-8/A-9 Toss live key** — 사장 본인 영역

### 본 plan 후속 (검증)

- chrome MCP 종단간 재진정 walk 8 step
- 사장 sandbox 환경 오너클랜 introspect-ownerclan 실행 → Option type schema 실 회수 → ITEMS_QUERY/ITEM_QUERY 미세 조정
- multi-supplier enrichment N+1 영역 도매매 rate limit 정합 검증
- supplier 상태 변경 시 즉시 invalidate hook (별 PR — supplier webhook 또는 운영자 수동 trigger)

---

**작성**: Claude (qa-lead + be-api-developer + fe-lead 매핑)
**시각**: 2026-05-26 ~13:35 KST
