-- ═══════════════════════════════════════════════════════════════════════════
-- RLS cutover 활성화 SQL — SECTION 2(FORCE) + SECTION 3(앱 롤) 일괄 (사장 실행용)
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-31  작성: be-lead 김동현
-- ⚠️⚠️⚠️ 이 파일은 "앱 전체 default-deny 전환점"이다 — staging 전수 검증 + 아래 [선결] 전부
--   확인 후에만 production 실행. 미충족 1건이라도 있으면 앱 부분 중단 위험. ⚠️⚠️⚠️
-- 비상 롤백: 2026-05-30-rls-rollback-EMERGENCY.sql (ALTER ROLE cig_os_app BYPASSRLS — 즉시 무력화).
--
-- ───────────────────────────────────────────────────────────────────────────
-- [선결 체크리스트] (모두 ✅ 후 실행)
--   [ ] 2026-05-31-rls-policies-full.sql 적용됨 (48 정책 + ws_isolation).
--   [ ] 2026-05-31-guard-results-workspace-backfill.sql 적용됨 (guard_results 백필 + 정책)
--       + schema.prisma GuardResult.workspaceId 필드 + creative.ts:253 write 주입 동시 반영.
--   [ ] prisma-rls.ts withWorkspaceTx 로 M-2 앱 라우트 3종 교체:
--       candidates.ts / sourcing-requests.ts / supplier-size-mappings.ts.
--   [ ] 시스템 경로(auth/refresh-token/cron 5종)를 prismaSystem(prisma.ts) import 로 교체.
--   [ ] DATABASE_URL_SYSTEM env = BYPASSRLS 롤(postgres) URL 설정.
--   [ ] 앱-브랜치 라이브: 전 라우트 통합테스트 green + 크로스테넌트 침투 0건 + cron BYPASS 정상.
--   [ ] EXISTS 경유 모델 p95 성능 측정(depth-2/3 서브쿼리) 허용 범위 확인.
-- ───────────────────────────────────────────────────────────────────────────


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION A] FORCE ROW LEVEL SECURITY — *방어용 옵션* (필수 아님)
--   ⚠️ 정확성: 앱 롤 cig_os_app 은 테이블 *소유자가 아니므로*(소유자=postgres) FORCE 없이도 RLS
--      가 적용된다(in-tx C-4 검증 = FORCE 미적용 상태에서 격리 PASS). FORCE 는 *소유자(postgres)*
--      에게 정책을 강제하나 postgres 는 BYPASSRLS 라 무관 → FORCE 의 실질 효과는 "향후 테이블
--      소유권이 비-BYPASS 롤로 바뀌는 경우" 대비뿐이다. robustness 위해 권장하되 격리 자체엔 불요.
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_tags FORCE ROW LEVEL SECURITY;
ALTER TABLE channel_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE connector_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_brand_guides FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_briefs FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_cost_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_experiments FORCE ROW LEVEL SECURITY;
ALTER TABLE external_ad_snapshots FORCE ROW LEVEL SECURITY;
ALTER TABLE image_embeddings FORCE ROW LEVEL SECURITY;
ALTER TABLE notification_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE rule_sets FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE supplier_size_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE ugc_usage_consents FORCE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE wholesale_directory_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE sourcing_candidates FORCE ROW LEVEL SECURITY;
ALTER TABLE wholesale_sku_snapshots FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_prompts FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_generation_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE ad_inspirations FORCE ROW LEVEL SECURITY;
ALTER TABLE ad_engagement_histories FORCE ROW LEVEL SECURITY;
ALTER TABLE rule_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE opportunity_scores FORCE ROW LEVEL SECURITY;
ALTER TABLE risk_signals FORCE ROW LEVEL SECURITY;
ALTER TABLE market_product_matches FORCE ROW LEVEL SECURITY;
ALTER TABLE trend_signals FORCE ROW LEVEL SECURITY;
ALTER TABLE decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE export_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE watchlist_items FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_ranking_history FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_tag_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE candidate_comments FORCE ROW LEVEL SECURITY;
ALTER TABLE watermark_detection_results FORCE ROW LEVEL SECURITY;
ALTER TABLE rights_evidences FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_compliance_checks FORCE ROW LEVEL SECURITY;
ALTER TABLE product_truth_checks FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE sku_ad_eligibilities FORCE ROW LEVEL SECURITY;
ALTER TABLE creative_metrics FORCE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE override_logs FORCE ROW LEVEL SECURITY;
-- guard_results: D-1(백필+정책) 적용된 경우에만 FORCE (그 전엔 §SYS).
ALTER TABLE guard_results FORCE ROW LEVEL SECURITY;
-- §SYS(refresh_tokens/sli_snapshots)은 정책 없음 → 앱 롤 default-deny(시스템 전용). FORCE 불요.


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION B] 앱 롤 cig_os_app 생성 + GRANT (앱중단 위험 핵심)
--   현 prod 앱 접속 롤 = postgres(BYPASSRLS) → 정책 무력. NOBYPASSRLS 앱 롤로 전환해야 격리 발효.
-- ═══════════════════════════════════════════════════════════════════════════
-- ⚠️ 비밀번호는 커밋 금지 — staging/prod 에서 별도 주입(secret manager). 아래는 placeholder.
CREATE ROLE cig_os_app WITH LOGIN PASSWORD '<INJECT_AT_RUNTIME>' NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO cig_os_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cig_os_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO cig_os_app;
-- 신규 테이블/시퀀스 자동 GRANT (이후 마이그 후 권한 누락 방지).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cig_os_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO cig_os_app;

-- (선택, 명시적 격리) §SYS 테이블은 앱 롤이 만질 일이 없으므로 GRANT 회수로 표면 축소 가능.
--   (RLS default-deny 로도 차단되나, 권한 자체를 빼면 이중 방어.)
-- REVOKE SELECT, INSERT, UPDATE, DELETE ON refresh_tokens, sli_snapshots FROM cig_os_app;


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION C] 활성화 후 환경/검증 (SQL 외 — 운영 절차)
-- ═══════════════════════════════════════════════════════════════════════════
--  1) env 전환(동시):
--       DATABASE_URL         = postgresql://cig_os_app:<pw>@<host>:6543/...  (앱 = NOBYPASSRLS)
--       DATABASE_URL_SYSTEM  = postgresql://postgres:<pw>@<host>:5432/...    (시스템 = BYPASSRLS)
--       RLS_SESSION_VAR      = 1
--  2) 앱 재배포(prisma-rls.ts rlsPrisma + prismaSystem 경로 분리 빌드).
--  3) 즉시 검증:
--       SELECT count(*) FROM pg_policies WHERE schemaname='public';   -- 49 (48 + guard_results)
--       -- 앱 롤 침투: SET ROLE cig_os_app; set_config('app.workspace_id', '<WS>'); SELECT count(*) ...
--       -- (단 cig_os_app SET ROLE 는 본 세션 MCP 에서 connection 종료 이슈 가능 — 앱 라이브로 검증)
--       SELECT * FROM cron_health;  -- cron(prismaSystem/BYPASS) 정상 동작 확인
--  4) incident 시: 2026-05-30-rls-rollback-EMERGENCY.sql (ALTER ROLE cig_os_app BYPASSRLS) 즉시.
-- ═══════════════════════════════════════════════════════════════════════════
