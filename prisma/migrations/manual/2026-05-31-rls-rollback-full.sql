-- ═══════════════════════════════════════════════════════════════════════════
-- RLS 전수(§C) 롤백 — 2026-05-31-rls-policies-full.sql 역연산
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-31  작성: be-lead 김동현
-- 런북 SSoT: docs/security/rls-rollout-plan.md §3 / 적용 파일: 2026-05-31-rls-policies-full.sql
--
-- 용도: 전수 정책 적용 후 incident(앱 부분 중단/크로스테넌트 회귀/성능) 시 *즉시* 실행하여
--       RLS 격리를 해제하고 앱을 정상화한다.
--
-- 실행 순서(역순 — 위험 큰 것부터):
--   [R-1] 앱 롤 BYPASSRLS 복원   ← 가장 먼저. 즉시 앱 정상화(default-deny 해제). 초고속 단일 명령.
--   [R-2] NO FORCE RLS (48)      ← FORCE 를 적용했던 경우. 미적용 테이블엔 no-op(무해).
--   [R-3] DROP POLICY ws_isolation (48)
--
-- ⚠️ DISABLE RLS 는 *의도적으로 생략*한다. 51테이블의 RLS ENABLE 은 선행 마이그
--    (enable_rls_36_tables_2026_05_23 / enable_rls_new_13_tables_2026_05_24 / supplier_size_mappings)
--    소관이다. 본 롤백이 DISABLE 하면 그 선행 마이그 의도를 깨뜨린다. 따라서 본 롤백은
--    [R-1]+[R-3] 으로 *정확히 현 prod 베이스라인(RLS-on · 정책0 · 앱=BYPASSRLS)* 으로 복귀한다.
--    (BYPASSRLS 롤에서 RLS-on·정책0 은 무해 — 정책 미평가.)
--
-- ⚡ 초고속 emergency 1줄 변형: prisma/migrations/manual/2026-05-30-rls-rollback-EMERGENCY.sql
--    (정책 수 무관 — 앱 롤 BYPASSRLS 복원 단일 명령. 본 전수 세트에도 그대로 적용.)
--
-- ⚠️ 본 파일도 *아티팩트* — production 직접 실행 금지. 사장님 staging 리허설 + 사전 검토 후.
-- ═══════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────
-- [R-1] 앱 롤 격리 해제 (가장 먼저 — default-deny 즉시 정상화)
-- ─────────────────────────────────────────────────────────────────────────
-- (옵션 b 권장 — DB 측 즉시, 재배포 불필요) 앱 롤에 BYPASSRLS 부여 → 정책 전체 즉시 무력화.
-- ALTER ROLE cig_os_app BYPASSRLS;
--
-- (옵션 a) DATABASE_URL 을 BYPASSRLS 롤(postgres)로 되돌림(앱 재배포/env 롤백) 후 앱 롤 제거:
-- REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM cig_os_app;
-- REVOKE USAGE ON SCHEMA public FROM cig_os_app;
-- REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM cig_os_app;
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM cig_os_app;
-- DROP ROLE IF EXISTS cig_os_app;


-- ─────────────────────────────────────────────────────────────────────────
-- [R-2] NO FORCE RLS (SECTION 2 를 적용했던 경우 — 미적용이면 no-op)
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE audit_logs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_tags NO FORCE ROW LEVEL SECURITY;
ALTER TABLE channel_accounts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE connector_credentials NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_brand_guides NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_briefs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_cost_logs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_experiments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE external_ad_snapshots NO FORCE ROW LEVEL SECURITY;
ALTER TABLE image_embeddings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE notification_rules NO FORCE ROW LEVEL SECURITY;
ALTER TABLE rule_sets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_requests NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_runs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE supplier_size_mappings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ugc_usage_consents NO FORCE ROW LEVEL SECURITY;
ALTER TABLE users NO FORCE ROW LEVEL SECURITY;
ALTER TABLE workspaces NO FORCE ROW LEVEL SECURITY;
ALTER TABLE wholesale_directory_entries NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_candidates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE wholesale_sku_snapshots NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_prompts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_assets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_generation_jobs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ad_inspirations NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ad_engagement_histories NO FORCE ROW LEVEL SECURITY;
ALTER TABLE rule_versions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE opportunity_scores NO FORCE ROW LEVEL SECURITY;
ALTER TABLE risk_signals NO FORCE ROW LEVEL SECURITY;
ALTER TABLE market_product_matches NO FORCE ROW LEVEL SECURITY;
ALTER TABLE trend_signals NO FORCE ROW LEVEL SECURITY;
ALTER TABLE decisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE export_jobs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE watchlist_items NO FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_ranking_history NO FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_tag_assignments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_comments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE watermark_detection_results NO FORCE ROW LEVEL SECURITY;
ALTER TABLE rights_evidences NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_compliance_checks NO FORCE ROW LEVEL SECURITY;
ALTER TABLE product_truth_checks NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_approvals NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_posts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sku_ad_eligibilities NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_metrics NO FORCE ROW LEVEL SECURITY;
ALTER TABLE roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE permissions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE override_logs NO FORCE ROW LEVEL SECURITY;


-- ─────────────────────────────────────────────────────────────────────────
-- [R-3] DROP POLICY ws_isolation (48) — RLS ENABLE 은 보존(위 ⚠️ 참조)
-- ─────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS ws_isolation ON audit_logs;
DROP POLICY IF EXISTS ws_isolation ON candidate_tags;
DROP POLICY IF EXISTS ws_isolation ON channel_accounts;
DROP POLICY IF EXISTS ws_isolation ON connector_credentials;
DROP POLICY IF EXISTS ws_isolation ON creative_brand_guides;
DROP POLICY IF EXISTS ws_isolation ON creative_briefs;
DROP POLICY IF EXISTS ws_isolation ON creative_cost_logs;
DROP POLICY IF EXISTS ws_isolation ON creative_experiments;
DROP POLICY IF EXISTS ws_isolation ON external_ad_snapshots;
DROP POLICY IF EXISTS ws_isolation ON image_embeddings;
DROP POLICY IF EXISTS ws_isolation ON notification_rules;
DROP POLICY IF EXISTS ws_isolation ON rule_sets;
DROP POLICY IF EXISTS ws_isolation ON sourcing_requests;
DROP POLICY IF EXISTS ws_isolation ON sourcing_runs;
DROP POLICY IF EXISTS ws_isolation ON supplier_size_mappings;
DROP POLICY IF EXISTS ws_isolation ON ugc_usage_consents;
DROP POLICY IF EXISTS ws_isolation ON users;
DROP POLICY IF EXISTS ws_isolation ON workspaces;
DROP POLICY IF EXISTS ws_isolation ON wholesale_directory_entries;
DROP POLICY IF EXISTS ws_isolation ON sourcing_candidates;
DROP POLICY IF EXISTS ws_isolation ON wholesale_sku_snapshots;
DROP POLICY IF EXISTS ws_isolation ON creative_prompts;
DROP POLICY IF EXISTS ws_isolation ON creative_assets;
DROP POLICY IF EXISTS ws_isolation ON creative_generation_jobs;
DROP POLICY IF EXISTS ws_isolation ON ad_inspirations;
DROP POLICY IF EXISTS ws_isolation ON ad_engagement_histories;
DROP POLICY IF EXISTS ws_isolation ON rule_versions;
DROP POLICY IF EXISTS ws_isolation ON opportunity_scores;
DROP POLICY IF EXISTS ws_isolation ON risk_signals;
DROP POLICY IF EXISTS ws_isolation ON market_product_matches;
DROP POLICY IF EXISTS ws_isolation ON trend_signals;
DROP POLICY IF EXISTS ws_isolation ON decisions;
DROP POLICY IF EXISTS ws_isolation ON export_jobs;
DROP POLICY IF EXISTS ws_isolation ON watchlist_items;
DROP POLICY IF EXISTS ws_isolation ON candidate_ranking_history;
DROP POLICY IF EXISTS ws_isolation ON candidate_tag_assignments;
DROP POLICY IF EXISTS ws_isolation ON candidate_comments;
DROP POLICY IF EXISTS ws_isolation ON watermark_detection_results;
DROP POLICY IF EXISTS ws_isolation ON rights_evidences;
DROP POLICY IF EXISTS ws_isolation ON creative_compliance_checks;
DROP POLICY IF EXISTS ws_isolation ON product_truth_checks;
DROP POLICY IF EXISTS ws_isolation ON creative_approvals;
DROP POLICY IF EXISTS ws_isolation ON creative_posts;
DROP POLICY IF EXISTS ws_isolation ON sku_ad_eligibilities;
DROP POLICY IF EXISTS ws_isolation ON creative_metrics;
DROP POLICY IF EXISTS ws_isolation ON roles;
DROP POLICY IF EXISTS ws_isolation ON permissions;
DROP POLICY IF EXISTS ws_isolation ON override_logs;

-- §SYS(refresh_tokens/sli_snapshots/guard_results)은 정책 미생성 → 롤백 대상 아님.
-- guard_results 는 workspace_id 백필 마이그가 별도로 적용된 경우 그 마이그의 롤백을 참조.
