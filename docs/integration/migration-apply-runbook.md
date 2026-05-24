# Migration Apply Runbook (R21-1 영속 SSoT, 2026-05-24)

> **MongPet CIG OS 의 11 마이그레이션 + 1 manual SQL 을 supabase-mongpet MCP `apply_migration` 채널로 안전하게 적용하는 절차.**
>
> 본 runbook 은 `npx prisma migrate dev` 미사용 정책(.claude/rules/prisma-validate-prohibition.md) 의 운영자용 적용 가이드다.

---

## 1. 마이그레이션 목록 + 의존성 순서

### 1.1 자동 마이그레이션 (Prisma migrations 디렉토리, 11개)

> **적용 순서는 디렉토리명(timestamp) 사전순 — Prisma 가 보장하는 정렬과 동일.**

| # | 마이그레이션 디렉토리 | 작성자 / Turn | 변경 요약 | 의존성 |
|:-:|---|---|---|---|
| 1 | `20260524120000_candidate_filter_indexes` | 임채원 R10 | sourcing_candidates JSONB 인덱스 5종 (categoryPath GIN / imageRightsStatus / descriptionRightsStatus / supplyPrice) | sourcing_candidates 테이블 존재 (Phase 0 scaffold) |
| 2 | `20260524130000_supplier_meta_indexes` | 송민호 R11-2 | sourcing_candidates 의 supplierMeta JSONB path 4종 인덱스 (location/verified/shippingDays.min/MOQ) | 1번과 동일 |
| 3 | `20260524140000_ads_spy` | 김태훈 R13-2 | 신규 테이블 2개 (external_ad_snapshots / ad_inspirations) + enum AdSource | workspaces 테이블 |
| 4 | `20260524180000_image_embeddings_magic_search` | 이준혁 R13-3 | 신규 테이블 image_embeddings (CLIP 임베딩 JSONB Float[]) | workspaces 테이블 |
| 5 | `20260524190000_sourcing_requests` | 송민호 R14-3 | 신규 enum sourcing_request_status (7상태) + 테이블 sourcing_requests | workspaces / users / sourcing_candidates 테이블 |
| 6 | `20260524200000_candidate_ranking_history` | 송민호 R16-2 | 신규 테이블 candidate_ranking_history (일간 순위 스냅샷) | sourcing_candidates 테이블 |
| 7 | `20260524210000_candidate_tags_and_comments` | 송민호 R17-2 | 신규 테이블 3개 (candidate_tags / candidate_tag_assignments / candidate_comments) | workspaces / users / sourcing_candidates 테이블 |
| 8 | `20260524220000_trend_signal_columns` | 송민호 R18-3 | trend_signals 컬럼 5개 추가 (monthly/momentum/seasonality_score/next_peak_month/peak_months) | trend_signals 테이블 |
| 9 | `20260524220500_watermark_and_rights_evidence` | 이준혁 R18-4 | 신규 enum rights_evidence_type + 테이블 2개 (watermark_detection_results / rights_evidences) | sourcing_candidates / users 테이블 |
| 10 | `20260524230000_wholesale_directory` | 송민호 R19-3 | 신규 테이블 wholesale_directory_entries (전역 + 워크스페이스 사설) | workspaces 테이블 |
| 11 | `20260524240000_ads_spy_ai_score_index` | 송민호 R20-4 | external_ad_snapshots 복합 인덱스 (workspace_id, ai_score DESC) | 3번 마이그레이션 (external_ad_snapshots 테이블) |

### 1.2 수동 마이그레이션 (manual 디렉토리, 1개)

| # | 파일 | 작성자 / Turn | 변경 요약 | 적용 순서 |
|:-:|---|---|---|---|
| M1 | `manual/2026-05-23-add-refresh-token.sql` | 임채원 R3 | 신규 테이블 refresh_tokens (JWT 회전 + 재사용 탐지) | **1번 마이그레이션 이전 적용** (auth 인프라 우선) |

---

## 2. timestamp 충돌 해결 기록 (R21-1)

### 충돌

R20-1 이전:
- `20260524220000_trend_signal_columns` (R18-3 송민호)
- `20260524220000_watermark_and_rights_evidence` (R18-4 이준혁)

두 마이그레이션이 동일 timestamp `20260524220000` 사용 — Prisma 정렬 비결정성.

### 해결 (R21-1)

`20260524220000_watermark_and_rights_evidence` → **`20260524220500_watermark_and_rights_evidence`** rename.

**근거**:
- 두 마이그레이션 간 의존성 0 — trend_signals ALTER vs 신규 테이블 2개 생성 (독립).
- R18-3 (trend) 가 R18-4 (watermark) 보다 먼저 작성 → 이력 순서 보존.
- `220500` 채택 — `220000` 직후 5분 간격으로 명확한 후행 표기 (다른 turn 의 timestamp 와 충돌 0).

---

## 3. 적용 절차 — supabase-mongpet MCP

### 3.1 사전 검증 (1회만)

```bash
# 1. schema 정합성 확인 — 1201줄 + 46 모델
wc -l prisma/schema.prisma                              # → 1201
grep -c "^model " prisma/schema.prisma                  # → 48 (PRD baseline 36 + R10~R20 신규 12)

# 2. 타입체크 PASS 확인
npx tsc --noEmit -p server/tsconfig.json && echo "EXIT=0"

# 3. 단위 테스트 PASS 확인
npm test                                                # → 64 files / 730 tests PASS
```

### 3.2 운영자 적용 (각 마이그레이션 1회)

운영자는 **Claude Code 의 `supabase-mongpet` MCP `apply_migration` 도구**를 사용한다. 각 마이그레이션 파일의 SQL 본문을 인자로 전달.

#### 적용 순서 (의존성 정합)

```
M1. manual/2026-05-23-add-refresh-token.sql           ← auth 인프라 우선
─────────────────────────────────────────────────────
01. 20260524120000_candidate_filter_indexes
02. 20260524130000_supplier_meta_indexes
03. 20260524140000_ads_spy
04. 20260524180000_image_embeddings_magic_search
05. 20260524190000_sourcing_requests
06. 20260524200000_candidate_ranking_history
07. 20260524210000_candidate_tags_and_comments
08. 20260524220000_trend_signal_columns
09. 20260524220500_watermark_and_rights_evidence       ← R21-1 rename
10. 20260524230000_wholesale_directory
11. 20260524240000_ads_spy_ai_score_index               ← 03번 의존
```

#### MCP 호출 예시

```typescript
// Claude 가 운영자 권한으로 호출
mcp__supabase-mongpet__apply_migration({
  name: "20260524120000_candidate_filter_indexes",
  query: "<migration.sql 본문 전체>"
});
```

**`IF NOT EXISTS` / `DO $$ ... END$$` 멱등 패턴**: 모든 11 마이그레이션이 멱등 — 재실행 안전. 부분 적용 후 재시도 무문제.

### 3.3 적용 후 검증 (각 마이그레이션마다)

#### 테이블/컬럼 확인

```sql
-- 마이그레이션 1 (JSONB 인덱스)
\d+ sourcing_candidates                                       -- 인덱스 5종 표시
SELECT indexname FROM pg_indexes WHERE tablename = 'sourcing_candidates';

-- 마이그레이션 3 (Ads Spy 테이블)
\dt+ external_ad_snapshots
\dt+ ad_inspirations
\d+ external_ad_snapshots                                     -- 컬럼 + 인덱스 + FK 확인

-- 마이그레이션 5 (Sourcing Requests + enum)
\dT+ sourcing_request_status                                  -- enum 7값 확인
\d+ sourcing_requests

-- 마이그레이션 7 (Tags + Comments 3 테이블)
\dt+ candidate_tags
\dt+ candidate_tag_assignments
\dt+ candidate_comments

-- 마이그레이션 8 (TrendSignal 컬럼 추가)
\d+ trend_signals                                             -- 5 컬럼 추가 확인

-- 마이그레이션 9 (Watermark + RightsEvidence)
\dT+ rights_evidence_type                                     -- enum 4값
\dt+ watermark_detection_results
\dt+ rights_evidences

-- 마이그레이션 10 (Wholesale Directory)
\dt+ wholesale_directory_entries

-- 마이그레이션 11 (Ads Spy aiScore 인덱스)
SELECT indexname FROM pg_indexes
  WHERE tablename = 'external_ad_snapshots'
    AND indexname LIKE '%ai_score%';
```

#### EXPLAIN ANALYZE — 인덱스 활용 확인 (대표 쿼리)

```sql
-- 인덱스 1 (categoryPath GIN)
EXPLAIN ANALYZE
SELECT id FROM sourcing_candidates
WHERE product->'categoryPath' @> '[["DOG","APPAREL"]]'::jsonb;
-- 기대: Bitmap Index Scan on sourcing_candidates_categoryPath_gin_idx

-- 인덱스 11 (Ads Spy aiScore)
EXPLAIN ANALYZE
SELECT id FROM external_ad_snapshots
WHERE workspace_id = '<uuid>' AND ai_score >= 60
ORDER BY ai_score DESC LIMIT 50;
-- 기대: Bitmap Index Scan on external_ad_snapshots_workspace_id_ai_score_idx
```

### 3.4 적용 후 운영 — Prisma Client 재생성

```bash
# DB 적용 후 Prisma client 재생성 (DB 접근 0 — schema 기반)
npx prisma generate

# dev 서버 재시작 (DLL hot-reload)
npm run dev:be
```

> **주의**: `npx prisma db pull` / `npx prisma validate` 호출 **금지** (.claude/rules/prisma-validate-prohibition.md).

---

## 4. 롤백 절차 (DROP 역순)

> **롤백은 P1 사고 시에만. 통상 마이그레이션은 멱등이므로 재적용으로 해결.**

각 마이그레이션의 변경을 DROP 역순으로 되돌린다. **데이터 손실 risk 가 있으므로 운영자 명시 승인 + 백업 후 진행.**

### 4.1 마이그레이션 11 롤백 (Ads Spy aiScore 인덱스)

```sql
DROP INDEX IF EXISTS "external_ad_snapshots_workspace_id_ai_score_idx";
```

### 4.2 마이그레이션 10 롤백 (Wholesale Directory)

```sql
DROP TABLE IF EXISTS "wholesale_directory_entries";
```

### 4.3 마이그레이션 9 롤백 (Watermark + RightsEvidence)

```sql
DROP TABLE IF EXISTS "rights_evidences";
DROP TABLE IF EXISTS "watermark_detection_results";
DROP TYPE  IF EXISTS "rights_evidence_type";
```

### 4.4 마이그레이션 8 롤백 (TrendSignal 컬럼 5종)

```sql
ALTER TABLE "trend_signals" DROP COLUMN IF EXISTS "peak_months";
ALTER TABLE "trend_signals" DROP COLUMN IF EXISTS "next_peak_month";
ALTER TABLE "trend_signals" DROP COLUMN IF EXISTS "seasonality_score";
ALTER TABLE "trend_signals" DROP COLUMN IF EXISTS "momentum";
ALTER TABLE "trend_signals" DROP COLUMN IF EXISTS "monthly";
```

### 4.5 마이그레이션 7 롤백 (Tags + Comments 3 테이블)

```sql
DROP TABLE IF EXISTS "candidate_comments";
DROP TABLE IF EXISTS "candidate_tag_assignments";
DROP TABLE IF EXISTS "candidate_tags";
```

### 4.6 마이그레이션 6 롤백 (Ranking History)

```sql
DROP TABLE IF EXISTS "candidate_ranking_history";
```

### 4.7 마이그레이션 5 롤백 (Sourcing Requests)

```sql
DROP TABLE IF EXISTS "sourcing_requests";
DROP TYPE  IF EXISTS "sourcing_request_status";
```

### 4.8 마이그레이션 4 롤백 (Image Embeddings)

```sql
DROP TABLE IF EXISTS "image_embeddings";
```

### 4.9 마이그레이션 3 롤백 (Ads Spy 2 테이블 + enum)

```sql
DROP TABLE IF EXISTS "ad_inspirations";
DROP TABLE IF EXISTS "external_ad_snapshots";
DROP TYPE  IF EXISTS "ad_source";
```

### 4.10 마이그레이션 2 + 1 롤백 (JSONB 인덱스 9종)

```sql
-- supplier meta 4종
DROP INDEX IF EXISTS "sourcing_candidates_supplier_location_idx";
DROP INDEX IF EXISTS "sourcing_candidates_supplier_verified_idx";
DROP INDEX IF EXISTS "sourcing_candidates_shipping_days_min_idx";
DROP INDEX IF EXISTS "sourcing_candidates_min_order_qty_idx";

-- candidate filter 4종 (GIN + BTREE)
DROP INDEX IF EXISTS "sourcing_candidates_category_path_gin_idx";
DROP INDEX IF EXISTS "sourcing_candidates_image_rights_status_idx";
DROP INDEX IF EXISTS "sourcing_candidates_description_rights_status_idx";
DROP INDEX IF EXISTS "sourcing_candidates_supply_price_idx";
```

### 4.11 manual M1 롤백 (refresh_tokens)

```sql
DROP TABLE IF EXISTS "refresh_tokens";
```

---

## 5. 사고 대응 — schema 손실 시

R19-3 / R20-1 와 같이 schema 자동 손실 발생 시 즉시 절차:

1. `wc -l prisma/schema.prisma` — 1201 미만이면 손실 확인.
2. `git status` / `git log --oneline -10 prisma/schema.prisma` — 최근 변경 추적.
3. `git restore prisma/schema.prisma` 로 최근 커밋 시점 복구 시도.
4. 복구 불가 시 R20-1 절차 참조: 마이그레이션 SQL 으로부터 reverse-engineer.
5. 본 사고는 `docs/domain-knowledge/be-insights.md` 에 R21-1 후속 turn 으로 기록.

---

## 6. 관련 파일

- `.claude/rules/prisma-validate-prohibition.md` — 영속 금지 정책.
- `docs/domain-knowledge/be-insights.md` — R10/R11/R13/R14/R16/R17/R18/R19/R20/R21 turn 인사이트.
- `prisma/schema.prisma` — 48 모델 (PRD §14 baseline 36 + R10~R20 신규 12), 1201줄 SSoT.
- `prisma/migrations/` — 11 마이그레이션 + manual M1.
- `package.json` — scripts (`prisma:generate` / `prisma:pull` 만 — `validate` 없음).
