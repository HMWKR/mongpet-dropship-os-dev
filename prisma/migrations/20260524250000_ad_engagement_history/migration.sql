-- 2026-05-24 R23-3 NEW-11 — Ad Engagement Velocity 시계열 (송민호)
--
-- **gap-analysis-r12 §9-B NEW-13 (P2)** — Niche Scraper / Dropispy `engagement velocity` 벤치마크.
--   단일 광고가 *시간 경과* 에 따라 어떻게 성장/정체하는지 측정. 한 시점의 ExternalAdSnapshot.metrics
--   만으로는 표현 불가능한 *추세 정보* — 운영자가 "이 광고 아직 성장 중" vs "정체/하락" 판단.
--
-- **신규 모델 1**: AdEngagementHistory — (adSnapshotId, date) unique 시계열.
--
-- **자기합리화 회피** (사용자 명세 명시): "metrics JSONB 안에 history 배열로 충분" 차단.
--   ① JSONB 배열은 row size 증가에 따라 select 비용 증가 (PG TOAST 압축 자동, 그래도 N×30day 누적 시 비효율).
--   ② 시계열 query (WHERE date >= now() - 30d) 가 JSONB path 보다 BTREE 인덱스로 훨씬 빠름.
--   ③ 별도 테이블이 *시계열 정합* 의 표준 정공법 (PostgreSQL TimescaleDB 패턴 정합).
--
-- **인덱스 정책 결정 근거**:
--   - (adSnapshotId, date) unique → 동일 광고 + 동일 날짜 중복 ingest 차단 (멱등 upsert).
--   - (adSnapshotId, date DESC) → 시계열 정렬 조회 (FE 차트의 "최근 30일" 쿼리 정합).
--   - 추후 별 PR 의제: (workspaceId 기반 인덱스) — workspaceId 는 ExternalAdSnapshot 통해 간접 격리.
--
-- **컬럼 정책**:
--   - date  DATE     — UTC 일자 (시각 X). 동일 날짜 재호출 시 갱신 (멱등).
--   - impressions    INTEGER NULLABLE — 부분 ingest 허용 (Dropispy/Minea 가 항상 모든 metric 반환하지 않음).
--   - engagement_rate DOUBLE PRECISION NULLABLE — 0~1 (likes+comments+shares / impressions).
--   - velocity_score  DOUBLE PRECISION NULLABLE — 0~1 (Niche Scraper engagement velocity 정합).
--   - collected_at    TIMESTAMPTZ — 실제 metric 수집 시각 (cron 호출 시점, date 와 별도 — 운영 감사용).
--
-- **FK onDelete**:
--   - ad_snapshot_id → external_ad_snapshots(id) ON DELETE CASCADE.
--     광고 자체 삭제 시 시계열도 함께 삭제 (참조 무결성, 데이터 forensic 무의미).
--
-- **운영자 적용 절차** (R10/R11/R13/R20-4 마이그레이션과 동일 채널 — manual SQL SSoT):
--   ① `supabase-mongpet` MCP `apply_migration` 으로 본 SQL 적용.
--   ② 적용 후 `\dt+ ad_engagement_histories` 로 테이블/인덱스 확인.
--   ③ 시계열 ingest 시 라우트 `POST /api/admin/ads-spy/:id/engagement-history` 호출.
--   ④ `prisma generate` 으로 클라이언트 재생성 — TS 라우트 활용 가능 상태.
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10/R11/R20-4 마이그레이션과 동일 패턴).

-- ─────────────────────────────────────────────────────────────────────────────
-- AdEngagementHistory — 광고 engagement velocity 시계열
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "ad_engagement_histories" (
  "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "ad_snapshot_id"  UUID NOT NULL,
  "date"            DATE NOT NULL,
  "impressions"     INTEGER,
  "engagement_rate" DOUBLE PRECISION,
  "velocity_score"  DOUBLE PRECISION,
  "collected_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT "ad_engagement_histories_ad_snapshot_id_fkey"
    FOREIGN KEY ("ad_snapshot_id")
    REFERENCES "external_ad_snapshots"("id")
    ON DELETE CASCADE
    ON UPDATE CASCADE
);

-- unique 제약: (adSnapshotId, date) — 동일 광고 + 동일 날짜 ingest 멱등성 (upsert key).
CREATE UNIQUE INDEX IF NOT EXISTS "ad_engagement_histories_ad_snapshot_id_date_key"
  ON "ad_engagement_histories" ("ad_snapshot_id", "date");

-- 시계열 정렬 조회 인덱스 — FE 차트의 "최근 N일" 쿼리 (ORDER BY date DESC).
CREATE INDEX IF NOT EXISTS "ad_engagement_histories_ad_snapshot_id_date_idx"
  ON "ad_engagement_histories" ("ad_snapshot_id", "date" DESC);
