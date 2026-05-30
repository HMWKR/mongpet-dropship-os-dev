# RLS 침투 테스트 검증 리포트 (2026-05-30, in-tx 롤백 방식)

> 작성: be-security 조현우 (검증 입력: be-lead 김동현 RLS 런북).
> 런북 SSoT: [`rls-rollout-plan.md`](rls-rollout-plan.md) / 재개 SSoT: [`rls-resume-2026-05-30.md`](rls-resume-2026-05-30.md).
> 정책 아티팩트: `prisma/migrations/manual/2026-05-30-rls-policies.sql` (커밋 `956fa31`, **prod 미적용**).
> **검증 채널**: `supabase-cigos` MCP `execute_sql` — prod 프로젝트(uwnppsrqidflfzygrjqa) 바인딩.

---

## 0. 요약 (TL;DR)

- **prod RLS 실태 = "잠재 위험 / 현재 무중단"**: 51테이블 RLS ENABLED·정책 0·FORCE 0. 앱이 `postgres`(BYPASSRLS) 롤로 접속 → **정책 평가 자체가 안 일어남** → 앱 정상이나 **DB 레벨 격리 0**. 테넌트 격리는 앱레이어 nested-where(70회/13파일)에만 의존 → 누락 1건 = 크로스테넌트 유출.
- **정책 로직은 검증됨**: 직접·EXISTS·WITH CHECK·NULL-global 4종 모두 PASS (in-tx 침투, 15케이스).
- **🔴 신규 High 결함 (F-1 캐스케이드)**: §B의 EXISTS 정책(`export_jobs`·`sku_ad_eligibilities`)은 중간 테이블(`sourcing_candidates`·`creative_assets`)이 "RLS-on·정책0"이라 **자기 workspace 데이터마저 0건 차단**. §B를 현재 상태로 NOBYPASSRLS 앱 롤과 함께 적용하면 **두 라우트 전면 중단**. → **cutover NO-GO 조건**.
- 추가 결함 3건(F-2 `users` 정책 누락 / F-3 전역·시스템 테이블 default-deny / F-4 ad_* 미분류).

---

## 1. 방법론 — 왜 in-tx 롤백 침투인가 (브랜치 대체)

런북 재개 절차는 Supabase 프리뷰 브랜치에서 `SET ROLE` 침투 테스트를 명시했으나, 본 세션에서 **도구 제약**이 확정됨:

- `create_branch` 는 결과 `project_ref` 로 쿼리하라고 안내하나, 이 MCP의 `execute_sql`/`apply_migration` 스키마에 **branch/project 파라미터가 없음** → 단일 프로젝트(prod) 바인딩. 브랜치 생성 후 `apply_migration`(CREATE ROLE·FORCE RLS)이 **prod를 때릴 위험** → 런북이 금지한 "앱 전체 default-deny 전환점"을 실수로 칠 수 있어 브랜치 경로 **불채택**.
- **대안 = in-tx 롤백 침투**: `BEGIN … ROLLBACK` 단일 트랜잭션 안에서 최소복제 테이블 + 정책 EXACT 표현식 + NOBYPASSRLS 롤(`authenticated`) + 시드로 `SET ROLE` 침투를 수행하고 전량 롤백. 런북이 "브랜치로는 DB-레벨 RLS만 검증 가능"이라 명시했듯, **검증 대상이 동일**(정책 표현식의 격리 로직)하면서 **비용 $0 · prod 오염 0**.

### 안전성 사전 증명 (probe)
| probe | 결과 | 함의 |
|---|---|---|
| `BEGIN; CREATE SCHEMA; ROLLBACK;` → leak 확인 | `leaked=false` | execute_sql는 단일 PG 세션·`ROLLBACK` 정직 적용 → DDL 무흔적 |
| 멀티 SELECT 반환 형태 | 마지막 행반환 SELECT만 반환 | 결과를 `_probe_results`에 적재 후 마지막 SELECT로 관측 → ROLLBACK 설계 채택 |
| 매 실행 후 leak 재검증 | `leaked_schema/role/policy=0`, 실제 테이블 intact=2 | 3회 실행 전부 prod 무흔적 재확인 |

> ⚠️ 도구 한계 발견: **새로 만든 커스텀 롤로 `SET ROLE`** 하는 조합에서 execute_sql 연결이 `Connection terminated unexpectedly`로 종료됨(개별 CREATE ROLE/DDL/기존롤 SET ROLE은 정상). → 커스텀 롤 대신 **Supabase 기본 NOBYPASSRLS 롤 `authenticated`**(rolbypassrls=f 확인)로 침투 수행.

---

## 2. ① prod RLS 실태 진단

| 사실 (검증됨) | 값 |
|---|---|
| MCP/앱 접속 롤 | `postgres` (`rolsuper=f`, **`rolbypassrls=t`**) |
| `cig_os_app` (NOBYPASSRLS 앱 롤) | **부재** |
| RLS ENABLED 테이블 | 51 / 정책 0 / FORCE 0 (전수) |
| Supabase advisor | `rls_enabled_no_policy` INFO 50건 |

**판정**: 앱이 BYPASSRLS 롤로 접속 → RLS 정책이 평가되지 않음 → **앱 무중단이나 DB 격리 0**. "RLS enabled no policy" 50건은 현재 앱을 깨뜨리지 않지만 **방어심층(defense-in-depth)이 0**이며, 테넌트 격리가 전적으로 앱레이어 코드에 의존한다.

---

## 3. ② 51테이블 정책 적용 매트릭스 (4유형)

| 유형 | 개수 | 테이블 | §B 정책 SQL 커버 |
|---|:-:|---|---|
| 직접 `workspace_id` NOT NULL | 17 | audit_logs, candidate_tags, channel_accounts, connector_credentials, creative_brand_guides, creative_briefs, creative_cost_logs, creative_experiments, external_ad_snapshots, image_embeddings, notification_rules, rule_sets, sourcing_requests, sourcing_runs, supplier_size_mappings, ugc_usage_consents, **users** | 16 커버 / **`users` 누락(F-2)** |
| 직접 `workspace_id` NULLABLE(전역) | 1 | wholesale_directory_entries | 커버 (USING `NULL OR self` / WITH CHECK `self`) |
| self-id | 1 | workspaces | 커버 (`id = setting`) |
| 경유 EXISTS (depth 1~3) | 20 | depth-1: wholesale_sku_snapshots·sourcing_candidates·creative_prompts·creative_assets·creative_generation_jobs / depth-2: opportunity_scores·risk_signals·market_product_matches·trend_signals·decisions·**export_jobs**·watchlist_items·candidate_ranking_history·candidate_tag_assignments·candidate_comments·watermark_detection_results·rights_evidences·**sku_ad_eligibilities** / depth-3: creative_metrics | **export_jobs·sku_ad_eligibilities 2건만** §B / 나머지 §C |
| 다형(비정규화 선행) | 2 | guard_results, override_logs | 미커버(설계상 TODO) |
| 전역/시스템(워크스페이스 무관) | 6 | roles, permissions, refresh_tokens, sli_snapshots, ad_inspirations, ad_engagement_histories | **미분류(F-3/F-4)** |
| **합계** | **51** | | |

---

## 4. ③ in-tx 침투 테스트 결과 (15 케이스)

WS_A=`1111…`, WS_B=`2222…`. 롤=`authenticated`(NOBYPASSRLS). 정책=`2026-05-30-rls-policies.sql` EXACT 표현식.

| # | 케이스 | 기대 | 실제 | 판정 |
|---|---|---|---|:-:|
| T0 | `authenticated` rolbypassrls | false | `f` | ✅ |
| T1 | 직접 격리 sourcing_runs (WS_A) | visible=1, wsB_leak=0 | visible=1, wsB_leak=0 | ✅ |
| T2 | 직접 격리 creative_briefs (WS_A) | visible=1, wsB_leak=0 | visible=1, wsB_leak=0 | ✅ |
| T5 | wholesale USING (NULL전역+자기) | visible=2, wsB_leak=0 | visible=2, wsB_leak=0 | ✅ |
| T11 | WS_B 전환 양방향 격리 | visible=1, wsA_leak=0 | visible=1, wsA_leak=0 | ✅ |
| T6 | WITH CHECK: WS_A→WS_B 쓰기 | BLOCKED 42501 | BLOCKED 42501 | ✅ |
| T7 | WITH CHECK: WS_A→WS_A 쓰기 | ALLOWED | ALLOWED | ✅ |
| T8 | WITH CHECK: WS_A→전역(NULL) 쓰기 | BLOCKED 42501 | BLOCKED 42501 | ✅ |
| T8b | WITH CHECK: WS_A→자기 쓰기 | ALLOWED | ALLOWED | ✅ |
| **T3** | **export_jobs EXISTS (중간 sourcing_candidates RLS·정책0)** | own=1 정상 | **own=0** | 🔴 **캐스케이드** |
| **T4** | **sku_ad_eligibilities EXISTS (중간 creative_assets RLS·정책0)** | own=1 정상 | **own=0** | 🔴 **캐스케이드** |
| T9 | export_jobs EXISTS (중간 정책 추가 후) | own=1 | own=1 | ✅ 수정 실증 |
| T10 | sku_ad_eligibilities EXISTS (중간 정책 추가 후) | own=1 | own=1 | ✅ 수정 실증 |

**해석**: 정책 표현식 자체(직접/EXISTS/WITH CHECK/NULL-global)는 모두 정확하다. 단 EXISTS 정책은 **참조 중간 테이블에도 정책이 있어야** 작동한다(T3/T4 → T9/T10가 인과 증명).

---

## 5. 보안 결함 (조현우 분류)

### F-1 [High] EXISTS 정책 default-deny 캐스케이드 — cutover NO-GO 조건
- **분류**: High (앱 부분 중단). CWE-732 부적절 권한 구성 인접.
- **위치**: `2026-05-30-rls-policies.sql` §1-B (export_jobs / sku_ad_eligibilities EXISTS).
- **증거**: T3/T4 = own_visible 0 (자기 workspace 데이터마저 차단) ↔ T9/T10 = 1 (중간 테이블 정책 추가 시 해소). prod 매트릭스상 `sourcing_candidates`·`creative_assets`는 RLS ENABLED·정책 0.
- **재현**: NOBYPASSRLS 앱 롤 활성 + §B 정책 적용 + `sourcing_candidates`/`creative_assets` 정책 미생성 → `SELECT … FROM export_jobs` 0행.
- **권장**: §B 적용 시 EXISTS 경로의 **모든 중간 테이블**(sourcing_candidates, creative_assets)에 정책을 동반 생성하거나, 그 테이블들의 RLS를 일시 DISABLE. 즉 §B는 "직접 모델 + EXISTS 모델 + EXISTS가 경유하는 중간 모델"을 **원자적으로** 적용해야 한다. 단계 분리 금지.

### F-2 [High] `users` 정책 누락
- **분류**: High (인증/로그인 차단 위험). 사장 명시 강등 시에만 하향.
- **위치**: `users`(workspace_id NOT NULL)가 §B 정책 SQL에 부재.
- **영향**: NOBYPASSRLS 앱 롤 전환 시 `users` default-deny → 로그인/세션 조회 경로 차단 가능.
- **권장**: 인증 경로가 시스템(BYPASSRLS) 롤로 동작하는지 확정. 앱 롤로 users를 읽어야 하면 직접-컬럼 정책 추가, 아니면 "시스템 경로 전용"으로 명시 문서화. **의도/누락 미확정 → 사장 확인 필요**.

### F-3 [Medium] 전역/시스템 테이블 default-deny 위험
- **분류**: Medium.
- **위치**: `refresh_tokens`·`sli_snapshots`·`roles`·`permissions` (RLS ENABLED·정책 0·workspace_id 없음).
- **영향**: 앱 롤 전환 시 토큰 갱신·SLO 기록·RBAC 조회가 BYPASSRLS 시스템 경로로만 가능. 앱 롤 경유 시 차단.
- **권장**: 이 4테이블을 "시스템 경로(BYPASSRLS) 전용"으로 명시하거나, 앱 롤 접근이 필요하면 적절한 정책(예: refresh_tokens는 user_id 기반) 또는 RLS DISABLE 결정.

### F-4 [Medium] ad_* 테이블 분류 갭
- **분류**: Medium.
- **위치**: `ad_inspirations`·`ad_engagement_histories` (RLS ENABLED·workspace_id 없음·런북 §1-D 분류표 부재).
- **영향**: 테넌트 데이터일 경우 격리 정의 부재. 전역 공유 데이터면 무해.
- **권장**: 두 테이블의 테넌트 소속 여부 확정 → 전역이면 명시, 테넌트면 EXISTS 경로 또는 비정규화 설계.

---

## 6. cutover GO/NO-GO 판정

| 게이트 | 상태 |
|---|:-:|
| 정책 표현식 로직 (직접/EXISTS/WITH CHECK/NULL-global) | ✅ PASS (DB 레벨) |
| 크로스테넌트 read 격리 | ✅ PASS |
| 크로스테넌트 write 차단 (WITH CHECK) | ✅ PASS |
| **EXISTS 중간 테이블 동반 정책** | 🔴 **미충족 (F-1)** |
| `users` 정책 / 시스템 테이블 설계 | 🔴 미충족 (F-2/F-3) |
| 앱 행위 검증 (M-2 중첩 트랜잭션·라우트 breakage) | ⬜ 미검증 (앱-브랜치 라이브 별도) |

> **판정: NO-GO (현 §B 상태로 prod cutover 금지).** F-1/F-2/F-3 해소 + 앱-브랜치 라이브 검증 후 재판정.

---

## 7. 한계 (정직한 범위 표기)

- 본 침투는 **DB 레벨 RLS 로직만** 검증 (런북도 동일 명시). **앱 행위**(prisma-rls.ts의 M-2 interactive `$transaction(async tx=>)` 내부 `tx.op`가 `$extends` 우회 가능성, 라우트 breakage)는 **앱을 브랜치/스테이징에 띄워야** 검증된다 — 본 세션 범위 밖.
- 최소복제 테이블(id/workspace_id/run_id/candidate_id/asset_id/brief_id)로 정책 **표현식**을 검증했다. 실제 테이블의 컬럼 전체·인덱스·성능(EXISTS p95)은 별도.
- `authenticated` 롤로 NOBYPASSRLS 행위를 대리 검증했다. 실제 cutover 롤은 `cig_os_app`(미생성) — 권한·GRANT 세부는 §3 계층3 SQL 기준.

---

## 8. 2026-05-31 후속 — §C 전수 정책으로 F-1~F-4 해소 (be-lead 김동현)

> 산출물: `prisma/migrations/manual/2026-05-31-rls-policies-full.sql` (+ `-rollback-full.sql`). `2026-05-30-rls-policies.sql`(§B 부분) **대체**.

라이브 FK 그래프(information_schema) 실측으로 51모델 전수 분류 → F-1~F-4를 모두 닫은 **원자 정책 세트** 작성·재검증.

- **F-1 해소(캐스케이드)**: EXISTS 경유 *모든 중간 모델*(sourcing_candidates·creative_assets·creative_posts 등)에 정책 동반 → depth-1~3 전 체인 격리. 단계 분리 금지(원자 적용).
- **F-2 해소(users)**: 직접-컬럼 정책 + 로그인/토큰/RBAC=시스템(BYPASSRLS) 커넥션 명시(auth.ts authenticate=jwtVerify only, DB 0 실측).
- **F-3 처리**: refresh_tokens·sli_snapshots·guard_results는 §SYS 분리(정책 미생성 = 의도적 default-deny under 앱 롤 + 시스템 경로 전용). roles·permissions·override_logs는 user→workspace EXISTS(방어심층) — RBAC가 JWT 임베디드라 주로 로그인 시점 시스템 경로 접촉.
- **F-4 해소(ad_*)**: ad_inspirations·ad_engagement_histories는 `ad_snapshot_id → external_ad_snapshots.workspace_id` depth-1 EXISTS — 전역 아닌 테넌트 스코프 확정.
- **잔존 blocker**: guard_results 다형(FK 0) → workspace_id 백필 선행 필수(정책 작성 불가). 그 전까지 guard read/write는 시스템 경로.

### C-4 재검증 (in-tx, 전수 세트, 10/10 PASS)
| 케이스 | 결과 |
|---|:-:|
| depth-2 export_jobs (캐스케이드 해소) | ✅ visible=1 |
| depth-3 creative_metrics | ✅ visible=1 |
| depth-1 ad_inspirations (F-4) | ✅ visible=1 |
| depth-1 rule_versions | ✅ visible=1 |
| RBAC roles (user→ws) | ✅ visible=1 |
| users 직접 (F-2) | ✅ visible=1, wsB_leak=0 |
| depth-2 WITH CHECK 차단/허용 | ✅ 42501 / ALLOWED |
| WS_B 전환 (export/metric) | ✅ visible=1 |

prod 무흔적(매 실행 후 leak=0). **cutover 판정: F-1~F-4 아티팩트 해소 완료이나 여전히 NO-GO** — guard_results 백필 + 앱-브랜치 라이브(M-2 중첩 트랜잭션·라우트 breakage) + DATABASE_URL 이원화 확인 후 사장 cutover.

---

## 9. 2026-05-31 후속 — cutover 준비 아티팩트 (D-1~D-4)

남은 cutover 선결 조건을 **아티팩트 + 정적 감사 + in-tx 검증**으로 준비(prod 미적용). 런타임/prod 실행은 사장 영역.

### D-1 guard_results 백필 (마지막 미커버 모델 해소)
- `2026-05-31-guard-results-workspace-backfill.sql` — workspace_id 비정규화 ADD COLUMN + 백필(creative_asset→asset→brief→ws) + FK/인덱스 + 직접-컬럼 정책.
- 근거: 작성 지점 `creative.ts:253` 단 1곳, target_type 항상 'creative_asset'(prod 490건 전수). 다형이나 단일 경로 → 추론 가능.
- in-tx 검증 **3/3 PASS**(백필 정확 / 정책 격리 / WITH CHECK 차단). 코디네이션: SQL + schema.prisma + creative.ts write 주입 동시.

### D-2 M-2 노출 정적 감사 + withWorkspaceTx 헬퍼
- interactive `$transaction(async tx=>)` 6사이트: **앱 롤 노출 3**(candidates/sourcing-requests/supplier-size-mappings) + 시스템 경로 2(auth/refresh-token) + 주석 1.
- 완화: `prisma-rls.ts` **withWorkspaceTx(client, fn)** — 트랜잭션 첫 구문 set_config 주입(typecheck 0). cutover 시 앱 롤 3사이트 교체. 런타임 최종 검증 = 앱-브랜치(사장).

### D-3 DATABASE_URL 이원화 (ENV 게이트)
- `prisma.ts` **prismaSystem** — `DATABASE_URL_SYSTEM`(BYPASSRLS) 별도 클라이언트, 미설정 시 basePrisma(무변경, typecheck 0).
- cutover 시 시스템 경로(auth/refresh-token/cron 5종)를 prismaSystem import 로 교체 — 미교체 시 cron/로그인 default-deny.

### D-4 cutover 활성화 SQL
- `2026-05-31-rls-cutover-activation.sql` — SECTION A FORCE(**방어용 옵션** — 앱 롤≠소유자라 FORCE 없이도 격리, C-4 실증) + SECTION B cig_os_app 롤+GRANT + SECTION C env/검증 + 선결 체크리스트.

### cutover 판정 (갱신)
정책·백필·헬퍼·시스템채널 아티팩트 전부 준비 완료(검증됨). **남은 owner-only**: schema.prisma/creative.ts 코디네이션 적용 + 앱-브랜치 M-2 라이브 + p95 성능 + env 전환 + 사장 cutover 실행. **여전히 prod 미적용.**
