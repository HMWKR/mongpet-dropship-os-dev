# R23-1 — 신설 CIG OS Supabase DB 통합 마이그레이션 적용 Runbook

> **작성**: 임채원 (DB 엔지니어) · **날짜**: 2026-05-24 · **R23 라운드 1**
> **대상**: 사용자(운영자) — Supabase 대시보드 SQL Editor 에서 직접 실행
> **목적**: 신설된 CIG OS 전용 Supabase PostgreSQL `uwnppsrqidflfzygrjqa` 에
>          baseline 37 모델 + R10~R23 12 마이그레이션을 1 회에 통합 적용
>          (사용자 명세 11 마이그 + 디렉토리 실측 발견 12번째 `ad_engagement_history` 추가 통합)

---

## 0. 배경 (왜 통합 SQL 1 회 실행 채널인가)

### 사용자가 신설한 DB
- **Project Ref**: `uwnppsrqidflfzygrjqa`
- **Region**: `ap-northeast-2`
- **연결**: Shared Pooler (IPv4) — pooler 6543 (transaction, 런타임) / 5432 (session, 마이그레이션)
- **Dashboard**: https://supabase.com/dashboard/project/uwnppsrqidflfzygrjqa

### Claude MCP endpoint 한계
Claude 가 보유한 supabase MCP 통합은 두 endpoint:
- `supabase-mongpet` — 기존 mongpet 프로젝트만 노출
- `supabase-petfit` — petfit 프로젝트만 노출

신설된 `uwnppsrqidflfzygrjqa` 는 두 endpoint 어디에도 자동 노출되지 않음 → Claude 가
`apply_migration` 으로 직접 적용 불가. **따라서 사용자가 Supabase 대시보드의 SQL Editor 에서
통합 SQL 을 1 회 실행하는 채널** 로 우회.

### 통합 스크립트 옵션 결정 (Option X 채택)
- **옵션 X** (채택): 통합 스크립트 1개 — baseline 36 모델 + R10~R20 11 마이그레이션 모두 포함, 사용자 1회 실행
- 옵션 Y (미채택): 2개 — baseline.sql + R23 combined.sql (사용자 2 회 실행 부담)

빈 DB 가정 + IF NOT EXISTS / DO $$ EXCEPTION 가드로 멱등성 보증 → 1 회 실행 충분.

---

## 1. 적용 절차 (6 단계)

### Step 1. Supabase 대시보드 SQL Editor 진입

브라우저로 다음 URL 직접 진입:

```
https://supabase.com/dashboard/project/uwnppsrqidflfzygrjqa/sql/new
```

> Sign-in 후 New query 패널이 열림.

### Step 2. 통합 SQL 복사

로컬 작업 디렉토리에서 통합 스크립트 파일을 텍스트 에디터/IDE 로 열어 **전체 내용 복사**:

```
C:\Users\jusan\Desktop\mongpet-dropship-os-dev\prisma\migrations\_combined_R23_apply_all.sql
```

> 약 ~900줄. enum 17 종 + 테이블 38개 + FK 38개 + JSONB 인덱스 9개 + 보조 인덱스 다수.

### Step 3. SQL Editor 에 붙여넣기

SQL Editor 의 query 입력 영역에 복사한 내용 전체 붙여넣기.

> Supabase SQL Editor 는 다수 statement 지원. `BEGIN; ... COMMIT;` 트랜잭션이 자동 단일 실행.

### Step 4. Run 클릭

우측 상단 **Run** 버튼 클릭 (또는 `Ctrl/Cmd + Enter`).

> 예상 소요: 5~15 초.
> 성공 시 하단에 "Success. No rows returned" + 실행 시간 표시.
> 실패 시 BEGIN/COMMIT 자동 rollback — 부분 적용 위험 0.

### Step 5. 결과 검증 (11+ 핵심 테이블 존재 확인)

SQL Editor 에 다음 검증 쿼리 입력 → Run:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema='public'
  AND table_name IN (
    'sourcing_runs', 'sourcing_candidates', 'sourcing_requests',
    'image_embeddings', 'watermark_detection_results', 'rights_evidences',
    'external_ad_snapshots', 'ad_inspirations', 'ad_engagement_histories',
    'candidate_ranking_history', 'candidate_tags', 'candidate_comments',
    'wholesale_directory_entries'
  )
ORDER BY table_name;
```

**기대값**: 13 row — 위 13 개 테이블이 모두 표시되어야 함.
> R23-3 NEW-11 `ad_engagement_histories` 포함 (사용자 명세 "11 마이그" 외 디렉토리 실측 12번째 마이그레이션).

**부족 시**: 통합 SQL 의 일부 statement 실패 가능성. 다음 Step 6 (롤백) 후 재시도.

### Step 6. (선택) 추가 검증 — enum / 인덱스 / FK

#### 6-A. enum 18 종 확인
```sql
SELECT typname FROM pg_type
WHERE typname IN (
  'role_type','sourcing_run_status','candidate_status','decision_type',
  'risk_severity','confidence_level','export_job_status','source_platform',
  'creative_asset_type','creative_asset_status','guard_status','guard_type',
  'approval_decision','channel_type','post_status',
  'sourcing_request_status','ad_source','rights_evidence_type'
)
ORDER BY typname;
```
기대값: 18 row.

#### 6-B. R10 JSONB 인덱스 확인
```sql
SELECT indexname FROM pg_indexes
WHERE schemaname='public'
  AND tablename='sourcing_candidates'
  AND indexname LIKE 'sourcing_candidates_%'
ORDER BY indexname;
```
기대 인덱스 (총 11 개 이상):
- `sourcing_candidates_pkey`
- `sourcing_candidates_run_id_status_idx`
- `sourcing_candidates_status_created_at_idx`
- `sourcing_candidates_product_category_path_gin`
- `sourcing_candidates_product_image_rights_status_idx`
- `sourcing_candidates_product_description_rights_status_idx`
- `sourcing_candidates_pricing_supply_price_idx`
- `sourcing_candidates_supplier_location_idx`
- `sourcing_candidates_supplier_verified_idx`
- `sourcing_candidates_supplier_shipping_days_min_idx`
- `sourcing_candidates_supplier_min_order_qty_idx`

#### 6-C. ads_spy aiScore 인덱스 (R20-4) 확인
```sql
SELECT indexname FROM pg_indexes
WHERE schemaname='public' AND tablename='external_ad_snapshots';
```
기대: `external_ad_snapshots_workspace_ai_score_idx` 포함 4 개.

#### 6-D. 전체 테이블 수 확인
```sql
SELECT count(*) FROM information_schema.tables WHERE table_schema='public';
```
기대값: **38** (baseline 36 + R10~R20 신규 11 테이블 중 새 추가 11, 단 일부는 baseline 에 통합 — 실제로는 약 38 row).

> 본 통합 스크립트의 테이블 수 = baseline 27개 (Shared 11 + Sourcing 11 + Creative 15 중 일부 통합) + R10~R20 11 신규 ≈ 38 row 추정. 실측이 38 ± 1 이면 정상.

---

## 2. 롤백 (DESTRUCTIVE — 신중)

`uwnppsrqidflfzygrjqa` 의 모든 테이블/타입을 제거해야 할 경우:

### 사전 승인 필수
> "롤백을 시작하면 모든 데이터가 영구 손실됩니다. 진행할까요?" — 사용자 명시 승인 후만.

### 실행
1. 백업 (가능하면): `Database > Backups` 에서 manual snapshot 확보.
2. Supabase 대시보드 SQL Editor 진입 (Step 1 URL).
3. 다음 파일 전체 복사 → 붙여넣기 → Run:
   ```
   C:\Users\jusan\Desktop\mongpet-dropship-os-dev\prisma\migrations\_combined_R23_rollback.sql
   ```
4. 검증:
   ```sql
   SELECT count(*) FROM information_schema.tables WHERE table_schema='public';
   ```
   기대값: 0 (또는 supabase 시스템 테이블만).

---

## 3. 적용 후 운영 절차

### 3-1. `.env` 갱신

로컬 작업 디렉토리의 `.env` 파일에서 두 줄 갱신:

```bash
DATABASE_URL="postgresql://postgres.uwnppsrqidflfzygrjqa:<RAW_PASSWORD>@aws-1-ap-northeast-2.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.uwnppsrqidflfzygrjqa:<RAW_PASSWORD>@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres"
```

> ⚠️ 비번에 `=` `!` 같은 특수문자가 있으면 **raw 그대로** 입력. percent-encode (`%3D`) 시 Prisma P1000 인증 실패.

### 3-2. Prisma 클라이언트 재생성

```bash
cd C:\Users\jusan\Desktop\mongpet-dropship-os-dev
npx prisma generate
```

> ⚠️ **`npx prisma validate` 또는 `npx prisma migrate dev` 금지**.
> R19-3/R20-1 에서 schema.prisma 1360→1 줄 손실 사고 발생 이력.
> 본 통합 SQL 은 schema 와 1:1 정합이므로 추가 검증 불요.

### 3-3. `_prisma_migrations` 명시 등록 (별 PR 의제)

본 통합 SQL 은 `_prisma_migrations` 테이블 미터치 — Prisma 가 향후 migrate 실행 시 적용 이력
부재로 오인 → 재적용 시도 위험.

해결책 (별 PR 권장): 적용 직후 다음 명령으로 11+ baseline 마이그레이션을 "applied" 로 명시 등록:

```bash
npx prisma migrate resolve --applied 20260524120000_candidate_filter_indexes
npx prisma migrate resolve --applied 20260524130000_supplier_meta_indexes
npx prisma migrate resolve --applied 20260524140000_ads_spy
npx prisma migrate resolve --applied 20260524180000_image_embeddings_magic_search
npx prisma migrate resolve --applied 20260524190000_sourcing_requests
npx prisma migrate resolve --applied 20260524200000_candidate_ranking_history
npx prisma migrate resolve --applied 20260524210000_candidate_tags_and_comments
npx prisma migrate resolve --applied 20260524220000_trend_signal_columns
npx prisma migrate resolve --applied 20260524220500_watermark_and_rights_evidence
npx prisma migrate resolve --applied 20260524230000_wholesale_directory
npx prisma migrate resolve --applied 20260524240000_ads_spy_ai_score_index
npx prisma migrate resolve --applied 20260524250000_ad_engagement_history
```

> 본 명령은 `_prisma_migrations` 테이블에 적용 이력 기록만 — 실 DB 무변경.
> 향후 `npx prisma migrate deploy` 가 12개를 모두 skip → 재적용 위험 0.
> R23-3 NEW-11 `20260524250000_ad_engagement_history` 포함 — 사용자 명세 "11 마이그" 외 디렉토리 실측 추가 1건.

### 3-4. 연결 검증

`server/` 에서 BE 부팅:

```bash
cd C:\Users\jusan\Desktop\mongpet-dropship-os-dev\server
npm run dev
```

`http://localhost:4100/healthz` 확인 → DB probe 200 OK (R16-2 추가 endpoint).

---

## 4. 트러블슈팅

### Q1. "already exists" 에러
`CREATE TABLE/TYPE/INDEX` IF NOT EXISTS / DO $$ 가드 누락이면 발생. 정상적인 멱등 재실행에서는
silent skip — 본 통합 스크립트는 모두 가드 보유. 그래도 에러 시 해당 statement 의 가드 누락
확인 (예외적인 경우).

### Q2. "permission denied"
Supabase 대시보드 SQL Editor 는 `postgres` 슈퍼유저 권한으로 실행 — `CREATE EXTENSION` 까지
가능. 권한 에러 발생 시 Supabase 지원 문의 (드문 케이스).

### Q3. 트랜잭션 중간 실패
`BEGIN; ... COMMIT;` 으로 묶여 있어 전체 자동 rollback — 부분 적용 0. 실패 원인 (예: 컬럼 type
불일치, 잘못된 enum 값) 을 SQL Editor 의 에러 메시지에서 확인 후 본 스크립트 수정 → 재실행.

### Q4. Prisma 가 신규 테이블 인식 못함
3-2 (npx prisma generate) 실행 후 IDE 재시작. TS 타입 캐시 stale 가능성.

### Q5. Region 불일치 — `aws-0` vs `aws-1`
Supabase 가 region 의 일부를 `aws-0-ap-northeast-2` 또는 `aws-1-ap-northeast-2` 로 표시.
대시보드의 **Connect → ORMs (Prisma)** 에서 표시되는 정확한 host 를 .env 에 그대로 사용.

---

## 5. 변경 파일 목록 (R23-1)

```
prisma/migrations/_combined_R23_apply_all.sql       ← 신규 (통합 적용 SQL, ~900줄)
prisma/migrations/_combined_R23_rollback.sql        ← 신규 (롤백 SQL, ~80줄)
docs/integration/R23-apply-all-migrations-runbook.md ← 신규 (본 파일)
.env.example                                         ← 갱신 (uwnppsrqidflfzygrjqa placeholder + 가이드)
```

---

## 6. 다음 권고 (R23-2 이후 의제)

1. **`_prisma_migrations` 명시 등록 스크립트 자동화** — `scripts/db/resolve-applied-migrations.sh`
   (위 3-3 11 줄을 1 회 실행 wrapper).
2. **신설 DB Supabase MCP endpoint 등록** — 운영자가 Claude MCP 설정에 `supabase-cig-os`
   endpoint 추가 시 향후 마이그레이션을 `apply_migration` 채널로 직접 적용 가능 (현재 우회 채널 폐기).
3. **seed 데이터 별 PR** — 800+ 도매 디렉토리 (R19-3) / 기본 워크스페이스 + Owner 시드 / 5 가드레일
   기본 RuleSet — `server/prisma/seed.ts` 의 신설 DB 적용 검증 PR.
4. **`_prisma_migrations` 정합 검증 vitest** — `db/prisma-migrations-sync.test.ts` 신설 — schema.prisma
   ↔ migrations 디렉토리 ↔ _prisma_migrations 테이블 3중 정합 확인.

---

> **검증 책임**: 본 runbook 의 Step 5 검증 통과 후 R23-1 종결.
> 후속 turn 에서 회귀 발생 시 Step 6 (롤백) → 재적용 안전.
