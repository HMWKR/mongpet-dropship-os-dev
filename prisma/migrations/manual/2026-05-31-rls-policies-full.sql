-- ═══════════════════════════════════════════════════════════════════════════
-- RLS 전수(§C) 정책 — 원자 적용 SET (P4-② 런북 §C / F-1~F-4 fix)
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-31  작성: be-lead 김동현 (보안 입력: be-security 조현우)
-- 런북 SSoT: docs/security/rls-rollout-plan.md / 침투 검증: docs/security/rls-penetration-test-2026-05-30.md
--
-- ⚠️ 본 파일은 2026-05-30-rls-policies.sql(§B 부분 적용)을 **대체(supersede)** 한다.
--   §B 단독 적용은 F-1(EXISTS default-deny 캐스케이드) 결함이 있어 production 금지.
--   본 파일은 EXISTS 경유 *모든 중간 모델*까지 정책을 동반하여 캐스케이드를 제거한 **원자 세트**다.
--
-- ⚠️⚠️⚠️ production DB 직접 적용 금지 — 본 파일은 *아티팩트*다. ⚠️⚠️⚠️
--   사장님이 Supabase 브랜치(staging)에서 검증 게이트 통과 + 앱-브랜치 라이브(M-2) 확인 후 별도 적용.
--   SECTION 3(NOBYPASSRLS 앱 롤)은 앱 전체 default-deny 전환점 — 전 라우트 통합테스트 green +
--   크로스테넌트 침투 0건 + 시스템 경로 분리(DATABASE_URL 이원화) 확인 없이는 production 금지.
--
-- in-tx 침투 검증(2026-05-30): 직접/EXISTS/WITH CHECK/NULL-global 로직 PASS. F-1 캐스케이드 인과
--   증명(중간 정책 없음=own 0 / 있음=own 1). 본 파일은 그 "있음" 상태를 전수로 구현한다.
--
-- ───────────────────────────────────────────────────────────────────────────
-- 분류 근거 = 라이브 DB FK 그래프 실측(information_schema, 2026-05-31). 추측 0.
--   직접 workspace_id 컬럼     : USING/WITH CHECK (workspace_id = setting)
--   self-id (workspaces)        : USING/WITH CHECK (id = setting)
--   nullable 전역(wholesale)    : USING (NULL OR self) / WITH CHECK (self) — 전역 시드 위조 차단
--   경유 EXISTS (depth 1~3)     : USING/WITH CHECK (EXISTS(... = setting)) — 중간 모델 정책 동반 필수
--   RBAC (user→workspace)       : roles/override_logs/permissions — 액터의 workspace 로 스코프(방어심층)
--   시스템 경로(BYPASSRLS 전용) : refresh_tokens/sli_snapshots/guard_results — 정책 없음(아래 §SYS 참조)
--   setting := current_setting('app.workspace_id', true)::uuid  (미설정 시 NULL → BYPASS 롤 경로 정합)
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 1] ENABLE RLS + CREATE POLICY (롤이 BYPASSRLS 인 동안 무해 — 안전 1단계)
--   DROP POLICY IF EXISTS 선행으로 재실행 가능(idempotent). 모든 테이블은 이미 RLS ENABLED
--   상태이나(매트릭스 실측) ENABLE 재실행은 no-op 로 무해 — 명시성 위해 포함.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1-A. 직접 workspace_id 컬럼 (17) ───────────────────────────────────────
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON audit_logs;
CREATE POLICY ws_isolation ON audit_logs USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE candidate_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON candidate_tags;
CREATE POLICY ws_isolation ON candidate_tags USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE channel_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON channel_accounts;
CREATE POLICY ws_isolation ON channel_accounts USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE connector_credentials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON connector_credentials;
CREATE POLICY ws_isolation ON connector_credentials USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE creative_brand_guides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_brand_guides;
CREATE POLICY ws_isolation ON creative_brand_guides USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE creative_briefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_briefs;
CREATE POLICY ws_isolation ON creative_briefs USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE creative_cost_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_cost_logs;
CREATE POLICY ws_isolation ON creative_cost_logs USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE creative_experiments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_experiments;
CREATE POLICY ws_isolation ON creative_experiments USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE external_ad_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON external_ad_snapshots;
CREATE POLICY ws_isolation ON external_ad_snapshots USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE image_embeddings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON image_embeddings;
CREATE POLICY ws_isolation ON image_embeddings USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE notification_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON notification_rules;
CREATE POLICY ws_isolation ON notification_rules USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE rule_sets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON rule_sets;
CREATE POLICY ws_isolation ON rule_sets USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE sourcing_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON sourcing_requests;
CREATE POLICY ws_isolation ON sourcing_requests USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE sourcing_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON sourcing_runs;
CREATE POLICY ws_isolation ON sourcing_runs USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE supplier_size_mappings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON supplier_size_mappings;
CREATE POLICY ws_isolation ON supplier_size_mappings USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

ALTER TABLE ugc_usage_consents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON ugc_usage_consents;
CREATE POLICY ws_isolation ON ugc_usage_consents USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- users: 직접 workspace_id NOT NULL (F-2 fix — §B 누락 보완).
--   ⚠️ 로그인(email 조회, workspace 컨텍스트 이전)·토큰 검증·RBAC 로드는 *시스템(BYPASSRLS) 커넥션*
--      으로만 수행해야 한다(authenticate=jwtVerify only, DB 0 — 본 정책은 앱 롤의 워크스페이스 멤버
--      조회용). 로그인이 앱 롤로 users 를 조회하면 setting=NULL → default-deny → 로그인 차단.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON users;
CREATE POLICY ws_isolation ON users USING (workspace_id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- ─── 1-B. self-id (workspaces) ──────────────────────────────────────────────
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON workspaces;
CREATE POLICY ws_isolation ON workspaces USING (id = current_setting('app.workspace_id', true)::uuid) WITH CHECK (id = current_setting('app.workspace_id', true)::uuid);

-- ─── 1-C. nullable 전역(wholesale_directory_entries) ────────────────────────
--   USING: 전역 시드(NULL) + 자기 workspace / WITH CHECK: 자기만(앱 롤의 전역 시드 위조 차단).
ALTER TABLE wholesale_directory_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON wholesale_directory_entries;
CREATE POLICY ws_isolation ON wholesale_directory_entries
  USING (workspace_id IS NULL OR workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- ─── 1-D. 경유 EXISTS depth-1 ───────────────────────────────────────────────
-- run_id → sourcing_runs.workspace_id
ALTER TABLE sourcing_candidates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON sourcing_candidates;
CREATE POLICY ws_isolation ON sourcing_candidates
  USING (EXISTS (SELECT 1 FROM sourcing_runs r WHERE r.id = sourcing_candidates.run_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_runs r WHERE r.id = sourcing_candidates.run_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE wholesale_sku_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON wholesale_sku_snapshots;
CREATE POLICY ws_isolation ON wholesale_sku_snapshots
  USING (EXISTS (SELECT 1 FROM sourcing_runs r WHERE r.id = wholesale_sku_snapshots.run_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_runs r WHERE r.id = wholesale_sku_snapshots.run_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- brief_id → creative_briefs.workspace_id
ALTER TABLE creative_prompts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_prompts;
CREATE POLICY ws_isolation ON creative_prompts
  USING (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_prompts.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_prompts.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE creative_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_assets;
CREATE POLICY ws_isolation ON creative_assets
  USING (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_assets.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_assets.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE creative_generation_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_generation_jobs;
CREATE POLICY ws_isolation ON creative_generation_jobs
  USING (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_generation_jobs.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_briefs b WHERE b.id = creative_generation_jobs.brief_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- ad_snapshot_id → external_ad_snapshots.workspace_id (F-4 — ad_* 는 전역 아님, 테넌트 스코프)
ALTER TABLE ad_inspirations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON ad_inspirations;
CREATE POLICY ws_isolation ON ad_inspirations
  USING (EXISTS (SELECT 1 FROM external_ad_snapshots s WHERE s.id = ad_inspirations.ad_snapshot_id AND s.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM external_ad_snapshots s WHERE s.id = ad_inspirations.ad_snapshot_id AND s.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE ad_engagement_histories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON ad_engagement_histories;
CREATE POLICY ws_isolation ON ad_engagement_histories
  USING (EXISTS (SELECT 1 FROM external_ad_snapshots s WHERE s.id = ad_engagement_histories.ad_snapshot_id AND s.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM external_ad_snapshots s WHERE s.id = ad_engagement_histories.ad_snapshot_id AND s.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- rule_set_id → rule_sets.workspace_id
ALTER TABLE rule_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON rule_versions;
CREATE POLICY ws_isolation ON rule_versions
  USING (EXISTS (SELECT 1 FROM rule_sets rs WHERE rs.id = rule_versions.rule_set_id AND rs.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM rule_sets rs WHERE rs.id = rule_versions.rule_set_id AND rs.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- ─── 1-E. 경유 EXISTS depth-2 (candidate_id → sourcing_candidates → sourcing_runs) ───
-- 12 모델. 중간 sourcing_candidates 에 정책이 있어야(1-D) 본 정책이 작동 — F-1 캐스케이드 해소 핵심.
ALTER TABLE opportunity_scores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON opportunity_scores;
CREATE POLICY ws_isolation ON opportunity_scores
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = opportunity_scores.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = opportunity_scores.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE risk_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON risk_signals;
CREATE POLICY ws_isolation ON risk_signals
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = risk_signals.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = risk_signals.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE market_product_matches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON market_product_matches;
CREATE POLICY ws_isolation ON market_product_matches
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = market_product_matches.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = market_product_matches.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE trend_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON trend_signals;
CREATE POLICY ws_isolation ON trend_signals
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = trend_signals.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = trend_signals.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON decisions;
CREATE POLICY ws_isolation ON decisions
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = decisions.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = decisions.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE export_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON export_jobs;
CREATE POLICY ws_isolation ON export_jobs
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = export_jobs.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = export_jobs.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE watchlist_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON watchlist_items;
CREATE POLICY ws_isolation ON watchlist_items
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = watchlist_items.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = watchlist_items.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE candidate_ranking_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON candidate_ranking_history;
CREATE POLICY ws_isolation ON candidate_ranking_history
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_ranking_history.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_ranking_history.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE candidate_tag_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON candidate_tag_assignments;
CREATE POLICY ws_isolation ON candidate_tag_assignments
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_tag_assignments.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_tag_assignments.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE candidate_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON candidate_comments;
CREATE POLICY ws_isolation ON candidate_comments
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_comments.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = candidate_comments.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE watermark_detection_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON watermark_detection_results;
CREATE POLICY ws_isolation ON watermark_detection_results
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = watermark_detection_results.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = watermark_detection_results.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE rights_evidences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON rights_evidences;
CREATE POLICY ws_isolation ON rights_evidences
  USING (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = rights_evidences.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id WHERE c.id = rights_evidences.candidate_id AND r.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- ─── 1-F. 경유 EXISTS depth-2 (asset_id → creative_assets → creative_briefs) ───
-- 5 모델. 중간 creative_assets 정책(1-D)이 있어야 작동 — F-1 캐스케이드 해소.
ALTER TABLE creative_compliance_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_compliance_checks;
CREATE POLICY ws_isolation ON creative_compliance_checks
  USING (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_compliance_checks.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_compliance_checks.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE product_truth_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON product_truth_checks;
CREATE POLICY ws_isolation ON product_truth_checks
  USING (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = product_truth_checks.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = product_truth_checks.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE creative_approvals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_approvals;
CREATE POLICY ws_isolation ON creative_approvals
  USING (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_approvals.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_approvals.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE creative_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_posts;
CREATE POLICY ws_isolation ON creative_posts
  USING (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_posts.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = creative_posts.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE sku_ad_eligibilities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON sku_ad_eligibilities;
CREATE POLICY ws_isolation ON sku_ad_eligibilities
  USING (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = sku_ad_eligibilities.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id WHERE a.id = sku_ad_eligibilities.asset_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- ─── 1-G. 경유 EXISTS depth-3 (post_id → creative_posts → creative_assets → creative_briefs) ───
ALTER TABLE creative_metrics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON creative_metrics;
CREATE POLICY ws_isolation ON creative_metrics
  USING (EXISTS (SELECT 1 FROM creative_posts p JOIN creative_assets a ON a.id = p.asset_id JOIN creative_briefs b ON b.id = a.brief_id WHERE p.id = creative_metrics.post_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM creative_posts p JOIN creative_assets a ON a.id = p.asset_id JOIN creative_briefs b ON b.id = a.brief_id WHERE p.id = creative_metrics.post_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid));

-- ─── 1-H. RBAC (user→workspace, 방어심층) ───────────────────────────────────
--   roles/permissions 는 RBAC 가 JWT 임베디드라 *로그인 시점(시스템 경로)* 에만 주로 접촉한다
--   (authenticate=jwtVerify only). 본 정책은 앱 롤이 멤버/역할 관리 라우트로 접근할 때의 방어심층.
--   액터(user)의 workspace 로 스코프. 로그인(컨텍스트 이전)은 시스템 경로 사용.
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON roles;
CREATE POLICY ws_isolation ON roles
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = roles.user_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = roles.user_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON permissions;
CREATE POLICY ws_isolation ON permissions
  USING (EXISTS (SELECT 1 FROM roles r JOIN users u ON u.id = r.user_id WHERE r.id = permissions.role_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM roles r JOIN users u ON u.id = r.user_id WHERE r.id = permissions.role_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid));

ALTER TABLE override_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON override_logs;
CREATE POLICY ws_isolation ON override_logs
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = override_logs.user_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = override_logs.user_id AND u.workspace_id = current_setting('app.workspace_id', true)::uuid));


-- ═══════════════════════════════════════════════════════════════════════════
-- [§SYS] 시스템 경로 전용 테이블 (정책 미생성 — 의도적 default-deny under 앱 롤)
-- ═══════════════════════════════════════════════════════════════════════════
--   아래 3테이블은 RLS ENABLED 이나 정책을 생성하지 않는다 → NOBYPASSRLS 앱 롤에서 default-deny.
--   이는 *의도된* 동작이다(F-1 의 버그와 다름 — 이 테이블들은 앱 롤이 접근하면 안 됨).
--   반드시 시스템(BYPASSRLS) 커넥션으로만 접근:
--     • refresh_tokens : 토큰 검증/회전은 workspace 컨텍스트 이전(로그인/refresh) → 시스템 경로.
--                        token_hash 조회라 workspace 스코프 불가(NULL 비교) → 정책 무의미.
--     • sli_snapshots  : cron/스케줄러 운영 SLO 기록(전역, workspace 무관) → 시스템 경로(BYPASS).
--     • guard_results  : 다형 참조(target_type+target_id, FK 0) → workspace 추론 불가 → 정책 작성 불가.
--                        ⚠️ TODO(F-blocker): guard_results 는 워크스페이스 스코프 모델인데 정책을 못 만든다.
--                        앱 롤 전환 전 workspace_id UUID 컬럼 비정규화(ADD COLUMN + 백필 + write 경로
--                        주입) 선행 필수. 그 전까지 guardrail 결과 read/write 는 *시스템 경로* 로만.
--                        백필 후 1-A 직접-컬럼 패턴으로 정책 추가.


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 2] FORCE ROW LEVEL SECURITY  ⚠️ 활성화 단계 — 브랜치 검증 후만 ⚠️
--   FORCE RLS 는 테이블 *소유자* 에게도 정책을 강제(소유자=postgres 가 BYPASSRLS 라 무관하나,
--   소유권이 앱 롤로 바뀌는 경우 대비). BYPASSRLS 롤은 FORCE 와 무관하게 우회 → 실 격리는
--   SECTION 3(NOBYPASSRLS 앱 롤)과 함께여야 의미. staging 전수 검증 후 운영자가 주석 해제.
-- ═══════════════════════════════════════════════════════════════════════════
-- (정책 보유 48테이블에 FORCE — 주석. 적용 시 §SYS 3테이블은 FORCE 제외 또는 시스템 전용 유지.)
-- ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
-- ALTER TABLE candidate_tags FORCE ROW LEVEL SECURITY;
-- ... (48개 — 적용 단계에서 1-A~1-H 전 정책 테이블에 일괄 FORCE)


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 3] 앱 롤 분리 + GRANT  ⚠️⚠️ 앱중단 위험 핵심 — 브랜치 검증 후만 ⚠️⚠️
--   현 prod 앱 접속 롤 = postgres(BYPASSRLS=t) → 정책 무력. 실 격리하려면 NOBYPASSRLS 앱 롤 필요.
--   ⚠️ 앱 롤 전환 후 정책 누락/시스템경로 미분리 1건이라도 있으면 그 경로 전체 default-deny(앱 중단).
--      §SYS 3테이블 + 로그인/토큰/RBAC 경로가 시스템(BYPASSRLS) 커넥션으로 분리됐는지 반드시 확인.
--   ⚠️ DATABASE_URL 이원화 필수: 앱=cig_os_app(NOBYPASSRLS) / cron·마이그·로그인=BYPASSRLS 롤.
-- ═══════════════════════════════════════════════════════════════════════════
-- CREATE ROLE cig_os_app WITH LOGIN PASSWORD '<staging-에서-별도-주입>' NOBYPASSRLS;
-- GRANT USAGE ON SCHEMA public TO cig_os_app;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cig_os_app;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO cig_os_app;
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cig_os_app;
-- -- ⚠️ §SYS 3테이블(refresh_tokens/sli_snapshots/guard_results)은 앱 롤이 접근하면 default-deny.
-- --    의도된 동작 — 해당 접근은 시스템(BYPASSRLS) 커넥션으로만. guard_results 는 백필 후 정책 추가.
