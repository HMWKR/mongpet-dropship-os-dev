-- ═══════════════════════════════════════════════════════════════════════════════
-- R23-1 통합 마이그레이션 — 롤백 SQL (임채원, 2026-05-24)
--
-- 대상 DB: `uwnppsrqidflfzygrjqa` (또는 본 통합 스크립트를 적용한 다른 DB)
--
-- ⚠️ 경고 — DESTRUCTIVE 작업:
--   - 본 SQL 은 baseline 36 모델 + R10~R20 11 마이그레이션의 모든 테이블/타입 DROP.
--   - 실행 시 모든 데이터 영구 손실.
--   - 적용 전 반드시 사용자 명시 승인 + (가능하면) `pg_dump` 백업 확보.
--
-- ─── 적용 절차 ────────────────────────────────────────────────────────────────
--   1) Supabase 대시보드 → SQL Editor 진입.
--   2) 본 SQL 전체 복사 → 붙여넣기.
--   3) Run 클릭.
--   4) 검증: `SELECT count(*) FROM information_schema.tables WHERE table_schema='public';`
--      기대값: 0 (또는 supabase 시스템 테이블만 잔존).
--
-- ─── DROP 순서 정책 ───────────────────────────────────────────────────────────
--   FK 의존 깊은 테이블부터 → 의존 0 인 테이블 순.
--   IF EXISTS / CASCADE 로 멱등성 보장.
--
-- ─── 환각 방지 ────────────────────────────────────────────────────────────────
--   본 롤백은 _combined_R23_apply_all.sql 으로 생성된 모든 객체와 1:1 정합.
--   `CREATE TABLE IF NOT EXISTS` 로 생성된 모든 테이블 + `CREATE TYPE` 으로 생성된
--   모든 enum 을 `DROP ... IF EXISTS CASCADE` 로 역순 제거.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §1. R10~R20 11 마이그레이션 신규 테이블 (역순)
-- ═══════════════════════════════════════════════════════════════════════════════

DROP TABLE IF EXISTS "ad_engagement_histories"      CASCADE;
DROP TABLE IF EXISTS "wholesale_directory_entries"  CASCADE;
DROP TABLE IF EXISTS "rights_evidences"             CASCADE;
DROP TABLE IF EXISTS "watermark_detection_results"  CASCADE;
DROP TABLE IF EXISTS "candidate_comments"           CASCADE;
DROP TABLE IF EXISTS "candidate_tag_assignments"    CASCADE;
DROP TABLE IF EXISTS "candidate_tags"               CASCADE;
DROP TABLE IF EXISTS "candidate_ranking_history"    CASCADE;
DROP TABLE IF EXISTS "sourcing_requests"            CASCADE;
DROP TABLE IF EXISTS "image_embeddings"             CASCADE;
DROP TABLE IF EXISTS "ad_inspirations"              CASCADE;
DROP TABLE IF EXISTS "external_ad_snapshots"        CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §2. baseline 36 모델 (FK 의존 역순)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── Creative 도메인 ────────────────────────────────────────────────────────
DROP TABLE IF EXISTS "creative_generation_jobs"     CASCADE;
DROP TABLE IF EXISTS "creative_cost_logs"           CASCADE;
DROP TABLE IF EXISTS "ugc_usage_consents"           CASCADE;
DROP TABLE IF EXISTS "creative_experiments"         CASCADE;
DROP TABLE IF EXISTS "creative_metrics"             CASCADE;
DROP TABLE IF EXISTS "creative_posts"               CASCADE;
DROP TABLE IF EXISTS "channel_accounts"             CASCADE;
DROP TABLE IF EXISTS "creative_approvals"           CASCADE;
DROP TABLE IF EXISTS "sku_ad_eligibilities"         CASCADE;
DROP TABLE IF EXISTS "product_truth_checks"         CASCADE;
DROP TABLE IF EXISTS "creative_compliance_checks"   CASCADE;
DROP TABLE IF EXISTS "creative_assets"              CASCADE;
DROP TABLE IF EXISTS "creative_prompts"             CASCADE;
DROP TABLE IF EXISTS "creative_briefs"              CASCADE;
DROP TABLE IF EXISTS "creative_brand_guides"        CASCADE;

-- ─── Sourcing 도메인 ────────────────────────────────────────────────────────
DROP TABLE IF EXISTS "audit_logs"                   CASCADE;
DROP TABLE IF EXISTS "watchlist_items"              CASCADE;
DROP TABLE IF EXISTS "export_jobs"                  CASCADE;
DROP TABLE IF EXISTS "decisions"                    CASCADE;
DROP TABLE IF EXISTS "trend_signals"                CASCADE;
DROP TABLE IF EXISTS "market_product_matches"       CASCADE;
DROP TABLE IF EXISTS "risk_signals"                 CASCADE;
DROP TABLE IF EXISTS "opportunity_scores"           CASCADE;
DROP TABLE IF EXISTS "sourcing_candidates"          CASCADE;
DROP TABLE IF EXISTS "wholesale_sku_snapshots"      CASCADE;
DROP TABLE IF EXISTS "sourcing_runs"                CASCADE;

-- ─── Shared 도메인 ──────────────────────────────────────────────────────────
DROP TABLE IF EXISTS "notification_rules"           CASCADE;
DROP TABLE IF EXISTS "connector_credentials"        CASCADE;
DROP TABLE IF EXISTS "override_logs"                CASCADE;
DROP TABLE IF EXISTS "guard_results"                CASCADE;
DROP TABLE IF EXISTS "rule_versions"                CASCADE;
DROP TABLE IF EXISTS "rule_sets"                    CASCADE;
DROP TABLE IF EXISTS "permissions"                  CASCADE;
DROP TABLE IF EXISTS "roles"                        CASCADE;
DROP TABLE IF EXISTS "refresh_tokens"               CASCADE;
DROP TABLE IF EXISTS "users"                        CASCADE;
DROP TABLE IF EXISTS "workspaces"                   CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §3. ENUM 타입 DROP (역순, 18종)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── R10~R20 신규 enum 3종 ──────────────────────────────────────────────────
DROP TYPE IF EXISTS "rights_evidence_type"          CASCADE;
DROP TYPE IF EXISTS "ad_source"                     CASCADE;
DROP TYPE IF EXISTS "sourcing_request_status"       CASCADE;

-- ─── baseline enum 15종 ────────────────────────────────────────────────────
DROP TYPE IF EXISTS "post_status"                   CASCADE;
DROP TYPE IF EXISTS "channel_type"                  CASCADE;
DROP TYPE IF EXISTS "approval_decision"             CASCADE;
DROP TYPE IF EXISTS "guard_type"                    CASCADE;
DROP TYPE IF EXISTS "guard_status"                  CASCADE;
DROP TYPE IF EXISTS "creative_asset_status"         CASCADE;
DROP TYPE IF EXISTS "creative_asset_type"           CASCADE;
DROP TYPE IF EXISTS "source_platform"               CASCADE;
DROP TYPE IF EXISTS "export_job_status"             CASCADE;
DROP TYPE IF EXISTS "confidence_level"              CASCADE;
DROP TYPE IF EXISTS "risk_severity"                 CASCADE;
DROP TYPE IF EXISTS "decision_type"                 CASCADE;
DROP TYPE IF EXISTS "candidate_status"              CASCADE;
DROP TYPE IF EXISTS "sourcing_run_status"           CASCADE;
DROP TYPE IF EXISTS "role_type"                     CASCADE;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 롤백 완료. 검증:
--
-- SELECT count(*) FROM information_schema.tables
--  WHERE table_schema = 'public';   -- 기대값: 0 (supabase 시스템 테이블 제외)
--
-- SELECT count(*) FROM pg_type
--  WHERE typname IN (
--    'role_type','sourcing_run_status','candidate_status','decision_type',
--    'risk_severity','confidence_level','export_job_status','source_platform',
--    'creative_asset_type','creative_asset_status','guard_status','guard_type',
--    'approval_decision','channel_type','post_status',
--    'sourcing_request_status','ad_source','rights_evidence_type'
--  );  -- 기대값: 0
-- ═══════════════════════════════════════════════════════════════════════════════
