-- ═══════════════════════════════════════════════════════════════════════════
-- RLS 롤백 — 즉시 격리 해제 (2026-05-30-rls-policies.sql 역연산)
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-30  작성: be-lead 김동현
-- 런북 SSoT: docs/security/rls-rollout-plan.md §3 롤백
--
-- 용도: B/C 단계 적용 후 앱 부분 중단/크로스테넌트 회귀 등 incident 발생 시 *즉시* 실행하여
--       RLS 격리를 해제하고 앱을 정상화한다. 런북 §3: 정책 DROP + 롤 BYPASSRLS 복원은 즉시.
--
-- 실행 순서(역순 — 위험 큰 것부터 먼저 되돌림):
--   [R-1] 앱 롤 BYPASSRLS 복원 / 앱 롤 제거    ← 가장 먼저 (default-deny 차단 즉시 해제)
--   [R-2] FORCE RLS 해제
--   [R-3] DROP POLICY ws_isolation + DISABLE RLS
--
-- ⚠️ 본 파일도 *아티팩트* — production 직접 실행 금지. 사장님 staging 리허설 + 사전 검토 후.
-- ═══════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────
-- [R-1] 앱 롤 격리 해제 (가장 먼저 — default-deny 로 인한 앱 차단 즉시 정상화)
--   정책 SECTION 3 을 적용했던 경우에만 필요. 두 가지 복원 옵션:
--   (옵션 a) DATABASE_URL 을 BYPASSRLS 롤(postgres)로 즉시 되돌림 (앱 재배포 — 코드/env 롤백).
--   (옵션 b) 앱 롤 자체에 BYPASSRLS 부여 (DB 측 즉시 — 재배포 불필요, 더 빠름).
-- ─────────────────────────────────────────────────────────────────────────

-- (옵션 b) 앱 롤에 BYPASSRLS 부여 — 정책이 즉시 무력화되어 앱 전 경로 정상화.
-- ALTER ROLE cig_os_app BYPASSRLS;
--
-- (선택) 앱 롤 완전 제거 시 — 먼저 GRANT 회수 후 DROP (DATABASE_URL 을 postgres 로 되돌린 뒤).
-- REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM cig_os_app;
-- REVOKE USAGE ON SCHEMA public FROM cig_os_app;
-- REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM cig_os_app;
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public
--   REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM cig_os_app;
-- DROP ROLE IF EXISTS cig_os_app;


-- ─────────────────────────────────────────────────────────────────────────
-- [R-2] FORCE RLS 해제 (SECTION 2 를 적용했던 경우)
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE workspaces             NO FORCE ROW LEVEL SECURITY;
ALTER TABLE rule_sets              NO FORCE ROW LEVEL SECURITY;
ALTER TABLE connector_credentials  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE notification_rules     NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_runs          NO FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs             NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_brand_guides  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_briefs        NO FORCE ROW LEVEL SECURITY;
ALTER TABLE channel_accounts       NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_experiments   NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ugc_usage_consents     NO FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_cost_logs     NO FORCE ROW LEVEL SECURITY;
ALTER TABLE export_jobs            NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sku_ad_eligibilities   NO FORCE ROW LEVEL SECURITY;
-- H-2 / M-1 추가분
ALTER TABLE supplier_size_mappings       NO FORCE ROW LEVEL SECURITY;
ALTER TABLE external_ad_snapshots        NO FORCE ROW LEVEL SECURITY;
ALTER TABLE image_embeddings             NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_requests            NO FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_tags               NO FORCE ROW LEVEL SECURITY;
ALTER TABLE wholesale_directory_entries  NO FORCE ROW LEVEL SECURITY;


-- ─────────────────────────────────────────────────────────────────────────
-- [R-3] DROP POLICY ws_isolation + DISABLE RLS (SECTION 1 역연산)
--   DROP POLICY 가 DISABLE RLS 보다 먼저 — DISABLE 후에도 정책 객체는 잔존하므로 명시 DROP.
-- ─────────────────────────────────────────────────────────────────────────

-- 직접 컬럼 모델 (1-A)
DROP POLICY IF EXISTS ws_isolation ON workspaces;
ALTER TABLE workspaces DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON rule_sets;
ALTER TABLE rule_sets DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON connector_credentials;
ALTER TABLE connector_credentials DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON notification_rules;
ALTER TABLE notification_rules DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON sourcing_runs;
ALTER TABLE sourcing_runs DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON audit_logs;
ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON creative_brand_guides;
ALTER TABLE creative_brand_guides DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON creative_briefs;
ALTER TABLE creative_briefs DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON channel_accounts;
ALTER TABLE channel_accounts DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON creative_experiments;
ALTER TABLE creative_experiments DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON ugc_usage_consents;
ALTER TABLE ugc_usage_consents DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON creative_cost_logs;
ALTER TABLE creative_cost_logs DISABLE ROW LEVEL SECURITY;

-- 경유(간접) 모델 (1-B)
DROP POLICY IF EXISTS ws_isolation ON export_jobs;
ALTER TABLE export_jobs DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON sku_ad_eligibilities;
ALTER TABLE sku_ad_eligibilities DISABLE ROW LEVEL SECURITY;

-- H-2: supplier_size_mappings — ⚠️ DROP POLICY 만. DISABLE RLS 는 *하지 않는다*.
--   ENABLE RLS 는 2026-05-25-add-supplier-size-mappings.sql 소관이라, 여기서 DISABLE 하면 그
--   마이그의 원래 의도(R23-NEW-5 RLS 영속 = anon/authenticated 차단)를 깨뜨린다. 정책만 제거하여
--   policies.sql 이 추가한 ws_isolation 만 원복하고 ENABLE 상태는 보존한다.
DROP POLICY IF EXISTS ws_isolation ON supplier_size_mappings;

-- M-1 직접 컬럼 추가분 (1-A2) — 본 라운드가 ENABLE RLS 도 수행했으므로 DROP + DISABLE 둘 다.
DROP POLICY IF EXISTS ws_isolation ON external_ad_snapshots;
ALTER TABLE external_ad_snapshots DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON image_embeddings;
ALTER TABLE image_embeddings DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON sourcing_requests;
ALTER TABLE sourcing_requests DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ws_isolation ON candidate_tags;
ALTER TABLE candidate_tags DISABLE ROW LEVEL SECURITY;

-- M-1 nullable (1-A3)
DROP POLICY IF EXISTS ws_isolation ON wholesale_directory_entries;
ALTER TABLE wholesale_directory_entries DISABLE ROW LEVEL SECURITY;

-- 다형 모델(guard_results/override_logs)은 본 §B 에서 정책 미생성 → 롤백 대상 아님.
