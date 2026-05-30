-- ═══════════════════════════════════════════════════════════════════════════
-- RLS(Row Level Security) 정책 + 롤 — Layer-2 / Layer-3 (P4-② 런북 §B)
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-30  작성: be-lead 김동현 (보안 입력: be-security 조현우)
-- 런북 SSoT: docs/security/rls-rollout-plan.md (§1 분류 / §2 3계층 / §3 A→B→C)
--
-- ⚠️⚠️⚠️ production DB 에 직접 적용 금지 — 본 파일은 *아티팩트*다. ⚠️⚠️⚠️
--   사장님이 Supabase 브랜치(staging)에서 §3 검증 게이트 5종 통과 후 별도 적용.
--   롤 변경(BYPASSRLS 제거 + FORCE RLS)은 앱 전체 default-deny 전환점 — 전 라우트
--   통합테스트 green + 크로스테넌트 침투 테스트 0건 확인 없이는 production 금지.
--
-- 본 파일 구성 (안전 단계 분리):
--   [SECTION 1] ENABLE RLS + CREATE POLICY  ← 정책만. 롤이 BYPASSRLS 인 동안 무해(영향 0).
--   [SECTION 2] (분리/주석) FORCE RLS         ← 테이블 소유자에도 정책 강제. 활성화 단계.
--   [SECTION 3] (분리/주석) 앱 롤 분리 + GRANT ← NOBYPASSRLS 앱 롤. 앱중단 위험 핵심.
--
-- 정책 표현식 (런북 §2):
--   직접 컬럼 모델 : USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
--                    WITH CHECK (동일 식)   ← INSERT/UPDATE 가 자기 workspace 밖 행 쓰기 차단.
--   경유(간접) 모델: USING (EXISTS (... JOIN ... WHERE ... = current_setting(...)::uuid))
--                    WITH CHECK (동일 EXISTS) ← INSERT 시 candidate/asset 이 자기 workspace 소속 강제.
--   current_setting 2번째 인자 true = 미설정 시 NULL(에러 X) → 시스템(BYPASS 롤) 경로 정합.
--   NULL 비교는 항상 거짓 → 세션변수 미설정 + NOBYPASSRLS 롤이면 0행(fail-close). 단 시스템
--   경로는 BYPASSRLS 롤이라 정책 자체를 우회.
--
-- ⚠️ WITH CHECK 의 중요성 (H-3): USING 만 있으면 SELECT/DELETE/UPDATE *기존 행* 은 격리되나,
--   INSERT(및 UPDATE 의 *신규* 행 값)는 검사되지 않아 다른 workspace_id 를 *직접 박아 넣는*
--   크로스테넌트 write 가 가능하다. 모든 정책에 WITH CHECK(동일 식)를 추가하여 쓰기 면도 봉인한다.
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 1] ENABLE ROW LEVEL SECURITY + CREATE POLICY
--   롤이 BYPASSRLS(현 postgres/Prisma 롤) 인 동안에는 무해 — 정책이 평가되지 않음.
--   따라서 본 SECTION 만 먼저 적용해도 앱 동작 무변경(안전 1단계).
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────
-- 1-A. 직접 workspace_id 컬럼 보유 모델 (런북 §1 직접 11 + Workspace 자체)
--   정책 1줄. workspace_id = current_setting('app.workspace_id', true)::uuid
-- ─────────────────────────────────────────────────────────────────────────

-- workspaces (자체) — Workspace.id = current_setting. id 컬럼 자체가 격리 키.
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON workspaces
  USING (id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (id = current_setting('app.workspace_id', true)::uuid);

-- rule_sets
ALTER TABLE rule_sets ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON rule_sets
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- connector_credentials
ALTER TABLE connector_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON connector_credentials
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- notification_rules
ALTER TABLE notification_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON notification_rules
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- sourcing_runs
ALTER TABLE sourcing_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON sourcing_runs
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON audit_logs
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- creative_brand_guides
ALTER TABLE creative_brand_guides ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON creative_brand_guides
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- creative_briefs
ALTER TABLE creative_briefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON creative_briefs
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- channel_accounts (⚠️ 런북 §1: prisma-scoped.ts PoC 목록 누락 — PoC 갱신 별도 의제)
ALTER TABLE channel_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON channel_accounts
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- creative_experiments (직접 workspace_id 보유 — winner_asset_id 는 nullable 참조라 경유 아님)
ALTER TABLE creative_experiments ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON creative_experiments
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- ugc_usage_consents
ALTER TABLE ugc_usage_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON ugc_usage_consents
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- creative_cost_logs
ALTER TABLE creative_cost_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON creative_cost_logs
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- supplier_size_mappings (H-2 — 정책 누락 결함 fix)
--   ⚠️ ENABLE RLS 는 2026-05-25-add-supplier-size-mappings.sql:64 에서 *이미* 수행됨.
--   그 마이그는 RLS 만 켜고 정책을 0건 생성 → NOBYPASSRLS 앱 롤(SECTION 3) 전환 시 이 테이블이
--   default-deny(전 행 차단)되어 사이즈 매핑 조회가 전부 막힌다. 직접 workspace_id 컬럼 보유
--   (schema.prisma SupplierSizeMapping.workspaceId NOT NULL 실측 확인) → 직접-컬럼 정책 추가.
--   여기서는 ENABLE RLS 재실행 안 함(이미 켜짐) — 정책만 생성.
CREATE POLICY ws_isolation ON supplier_size_mappings
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);


-- ─────────────────────────────────────────────────────────────────────────
-- 1-A2. 추가 직접 workspace_id 컬럼 모델 (M-1 — 직접 보유 비즈니스 모델 4 + nullable 1)
--   schema.prisma 실측: 아래 4개는 workspace_id NOT NULL 직접 컬럼 → 1-A 패턴 그대로.
--     external_ad_snapshots (ExternalAdSnapshot.workspaceId   NOT NULL)
--     image_embeddings      (ImageEmbedding.workspaceId        NOT NULL)
--     sourcing_requests     (SourcingRequest.workspaceId       NOT NULL)
--     candidate_tags        (CandidateTag.workspaceId          NOT NULL)
--   날조 금지 — 직접 보유 아닌 경유 모델(candidate_tag_assignments / opportunity_scores 등)은
--   여기 추가하지 않는다(런북 1-D 의 EXISTS 경로 = C 단계 별 마이그 소관).
-- ─────────────────────────────────────────────────────────────────────────

-- external_ad_snapshots
ALTER TABLE external_ad_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON external_ad_snapshots
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- image_embeddings
ALTER TABLE image_embeddings ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON image_embeddings
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- sourcing_requests
ALTER TABLE sourcing_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON sourcing_requests
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- candidate_tags
ALTER TABLE candidate_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON candidate_tags
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────
-- 1-A3. NULLABLE workspace_id 모델 (M-1 — 전역 공유 시드 = NULL 행 노출 허용)
--   wholesale_directory_entries.workspace_id 는 NULLABLE (schema.prisma WholesaleDirectoryEntry
--   .workspaceId String? 실측). NULL = 전역 공유 디렉토리 시드(모든 workspace 가 읽기) → 정책은
--   "전역 행(NULL) OR 자기 workspace 행" 을 노출한다.
--   ⚠️ WITH CHECK 는 NULL 쓰기 면을 신중히 다룬다: 앱 롤이 전역 시드(NULL)를 *생성* 하면 안 되므로
--      WITH CHECK 에서는 NULL 을 허용하지 않고 자기 workspace 행만 쓰기 허용(시드 적재는 BYPASSRLS
--      시스템 롤 경로). 즉 USING 은 (NULL OR 자기), WITH CHECK 는 (자기) 로 비대칭 설계.
-- ─────────────────────────────────────────────────────────────────────────

-- wholesale_directory_entries (USING: 전역 NULL + 자기 / WITH CHECK: 자기만)
ALTER TABLE wholesale_directory_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON wholesale_directory_entries
  USING (
    workspace_id IS NULL
    OR workspace_id = current_setting('app.workspace_id', true)::uuid
  )
  WITH CHECK (
    workspace_id = current_setting('app.workspace_id', true)::uuid
  );


-- ─────────────────────────────────────────────────────────────────────────
-- 1-B. 경유(간접) 모델 — EXISTS 서브쿼리 정책 (런북 §B 범위: ExportJob/SkuAdEligibility)
--   ExportJob       : export_jobs.candidate_id → sourcing_candidates.run_id → sourcing_runs.workspace_id
--   SkuAdEligibility: sku_ad_eligibilities.asset_id → creative_assets.brief_id → creative_briefs.workspace_id
--   (검증: schema.prisma FK @map — candidate_id/run_id/asset_id/brief_id 실측 확인)
-- ─────────────────────────────────────────────────────────────────────────

-- export_jobs (depth-2: candidate → run)
ALTER TABLE export_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON export_jobs
  USING (
    EXISTS (
      SELECT 1
      FROM sourcing_candidates c
      JOIN sourcing_runs r ON r.id = c.run_id
      WHERE c.id = export_jobs.candidate_id
        AND r.workspace_id = current_setting('app.workspace_id', true)::uuid
    )
  )
  -- WITH CHECK (동일 EXISTS) — INSERT/UPDATE 시 candidate_id 가 자기 workspace 의 candidate→run
  -- 에 속함을 강제(타 workspace candidate 로 export job 생성 차단).
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM sourcing_candidates c
      JOIN sourcing_runs r ON r.id = c.run_id
      WHERE c.id = export_jobs.candidate_id
        AND r.workspace_id = current_setting('app.workspace_id', true)::uuid
    )
  );

-- sku_ad_eligibilities (depth-2: asset → brief)
ALTER TABLE sku_ad_eligibilities ENABLE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON sku_ad_eligibilities
  USING (
    EXISTS (
      SELECT 1
      FROM creative_assets a
      JOIN creative_briefs b ON b.id = a.brief_id
      WHERE a.id = sku_ad_eligibilities.asset_id
        AND b.workspace_id = current_setting('app.workspace_id', true)::uuid
    )
  )
  -- WITH CHECK (동일 EXISTS) — INSERT/UPDATE 시 asset_id 가 자기 workspace 의 asset→brief 에
  -- 속함을 강제(타 workspace asset 으로 eligibility 생성 차단).
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM creative_assets a
      JOIN creative_briefs b ON b.id = a.brief_id
      WHERE a.id = sku_ad_eligibilities.asset_id
        AND b.workspace_id = current_setting('app.workspace_id', true)::uuid
    )
  );


-- ─────────────────────────────────────────────────────────────────────────
-- 1-C. 다형(polymorphic) 모델 — workspace_id 비정규화 선행 필수 (정책 생략)
--   GuardResult  (guard_results)  : target_type + target_id (FK 0) — workspace 추론 불가
--   OverrideLog  (override_logs)  : target_type + target_id (FK 0) — workspace 추론 불가
--
--   런북 §1/§2: 두 모델은 다형 참조라 USING 절을 작성할 수 없다. RLS 적용 전제는
--   workspace_id UUID 컬럼 비정규화(ADD COLUMN) + write 경로 주입 + 기존 행 백필 마이그가
--   *선행* 되어야 한다. 본 파일에서는 추측으로 정책을 날조하지 않고 TODO 로 명시한다.
--
--   TODO (별도 백필 마이그 — 런북 §4 #5):
--     ALTER TABLE guard_results  ADD COLUMN workspace_id UUID;   -- + 백필 + write 경로 주입
--     ALTER TABLE override_logs  ADD COLUMN workspace_id UUID;   -- + 백필 + write 경로 주입
--     이후 직접-컬럼 정책(1-A 패턴)으로 ENABLE RLS + CREATE POLICY.
-- ─────────────────────────────────────────────────────────────────────────


-- ─────────────────────────────────────────────────────────────────────────
-- 1-D. 런북 §C(전수 51모델) 범위 — 본 §B 파일 미포함 (TODO: C 단계 별 마이그)
--   아래는 schema.prisma 에서 실측 확인된 추가 경유 모델 — B 안정 후 C 에서 정책 추가.
--   추측 방지를 위해 정책은 생략하고 검증된 경로만 기록한다.
--
--   depth-1 (→ run.workspace_id):
--     wholesale_sku_snapshots (run_id), sourcing_candidates (run_id)
--   depth-2 (→ candidate → run.workspace_id):
--     opportunity_scores, risk_signals, market_product_matches, trend_signals,
--     decisions, watchlist_items, candidate_ranking_history, candidate_tag_assignments,
--     candidate_comments, watermark_detection_results, rights_evidences (전부 candidate_id)
--   depth-1 (→ brief.workspace_id):
--     creative_prompts (brief_id), creative_assets (brief_id), creative_generation_jobs (brief_id)
--   depth-2 (→ asset → brief.workspace_id):
--     creative_compliance_checks, product_truth_checks, creative_approvals, creative_posts (asset_id)
--   depth-3 (→ post → asset → brief.workspace_id):
--     creative_metrics (post_id)
--
--   (NOTE) wholesale_directory_entries(NULLABLE)는 본 라운드 M-1 에서 1-A3 으로 *이미 추가됨*
--      (USING 전역 NULL+자기 / WITH CHECK 자기만). 본 1-D 의 잔여 경유 모델만 C 단계 별 마이그 대상.
-- ─────────────────────────────────────────────────────────────────────────


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 2] FORCE ROW LEVEL SECURITY  ⚠️ 활성화 단계 — 브랜치 검증 후만 ⚠️
--   기본 RLS 는 테이블 *소유자* 와 BYPASSRLS 롤에 적용되지 않는다. FORCE RLS 는 소유자에게도
--   정책을 강제한다. 단 BYPASSRLS 롤은 FORCE 와 무관하게 여전히 우회 → 실 격리는 SECTION 3
--   (NOBYPASSRLS 앱 롤)과 함께 적용해야 의미가 있다.
--   아래는 의도적으로 주석 처리 — staging 전수 검증 후 운영자가 주석 해제하여 적용.
-- ═══════════════════════════════════════════════════════════════════════════

-- ALTER TABLE workspaces             FORCE ROW LEVEL SECURITY;
-- ALTER TABLE rule_sets              FORCE ROW LEVEL SECURITY;
-- ALTER TABLE connector_credentials  FORCE ROW LEVEL SECURITY;
-- ALTER TABLE notification_rules     FORCE ROW LEVEL SECURITY;
-- ALTER TABLE sourcing_runs          FORCE ROW LEVEL SECURITY;
-- ALTER TABLE audit_logs             FORCE ROW LEVEL SECURITY;
-- ALTER TABLE creative_brand_guides  FORCE ROW LEVEL SECURITY;
-- ALTER TABLE creative_briefs        FORCE ROW LEVEL SECURITY;
-- ALTER TABLE channel_accounts       FORCE ROW LEVEL SECURITY;
-- ALTER TABLE creative_experiments   FORCE ROW LEVEL SECURITY;
-- ALTER TABLE ugc_usage_consents     FORCE ROW LEVEL SECURITY;
-- ALTER TABLE creative_cost_logs     FORCE ROW LEVEL SECURITY;
-- ALTER TABLE export_jobs            FORCE ROW LEVEL SECURITY;
-- ALTER TABLE sku_ad_eligibilities   FORCE ROW LEVEL SECURITY;
-- -- H-2 / M-1 추가분
-- ALTER TABLE supplier_size_mappings       FORCE ROW LEVEL SECURITY;
-- ALTER TABLE external_ad_snapshots        FORCE ROW LEVEL SECURITY;
-- ALTER TABLE image_embeddings             FORCE ROW LEVEL SECURITY;
-- ALTER TABLE sourcing_requests            FORCE ROW LEVEL SECURITY;
-- ALTER TABLE candidate_tags               FORCE ROW LEVEL SECURITY;
-- ALTER TABLE wholesale_directory_entries  FORCE ROW LEVEL SECURITY;


-- ═══════════════════════════════════════════════════════════════════════════
-- [SECTION 3] 앱 롤 분리 + GRANT  ⚠️⚠️ 앱중단 위험 핵심 — 브랜치 검증 후만 ⚠️⚠️
--   런북 §2 계층3. 현재 Prisma 롤 = BYPASSRLS 전제 → 정책이 무력. 실 격리하려면 앱 쿼리용
--   롤이 BYPASSRLS 를 *미보유* 해야 한다. 그러나 Supabase 의 `postgres` 롤은 superuser 라
--   BYPASSRLS 가 불가피 → 별도 NOBYPASSRLS 앱 롤이 필요하다.
--
--   ⚠️ 위험: 앱 롤 전환 후 정책 누락 테이블/경로가 1개라도 있으면 그 경로 전체가 default-deny
--      로 접근 차단(앱 부분 중단). 반드시 전 라우트 통합테스트 green + 크로스테넌트 침투 테스트
--      0건 확인 후 production. cron/마이그/시스템 롤은 BYPASSRLS 유지(세션변수 미설정 경로).
--
--   아래는 의도적으로 주석 처리 — staging 리허설 + 통합테스트 green 후 운영자가 적용.
-- ═══════════════════════════════════════════════════════════════════════════

-- -- 3-1. 앱 쿼리용 NOBYPASSRLS 롤 생성 (Prisma 연결이 이 롤로 접속하도록 DATABASE_URL 갱신).
-- CREATE ROLE cig_os_app WITH LOGIN PASSWORD '<staging-에서-별도-주입>' NOBYPASSRLS;
--
-- -- 3-2. 앱 롤이 RLS 정책 적용 대상 테이블에 CRUD 가능하도록 GRANT (정책이 행 단위 격리).
-- --      SELECT/INSERT/UPDATE/DELETE 만 — DDL/소유권은 부여 안 함(앱 롤은 스키마 변경 불가).
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cig_os_app;
-- GRANT USAGE ON SCHEMA public TO cig_os_app;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO cig_os_app;
-- -- 신규 테이블 자동 GRANT (마이그 후 권한 누락 방지).
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public
--   GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cig_os_app;
--
-- -- 3-3. 앱 롤이 app.workspace_id 세션변수를 SET LOCAL 할 수 있도록 (커스텀 GUC 는 기본 허용,
-- --      별도 GRANT 불요 — 참고용 명시).
-- --      cron/마이그/시스템 경로는 BYPASSRLS 롤(예: postgres)로 접속 → 정책 우회(세션변수 미설정).
-- --
-- -- ⚠️ DATABASE_URL: 앱은 cig_os_app 롤로, cron/마이그는 BYPASSRLS 롤로 *분리 접속* 해야 한다.
-- --    이원화 미적용 시 (a) 앱이 BYPASSRLS 면 정책 무력, (b) cron 이 NOBYPASSRLS 면 시스템 경로
-- --    전체 차단. 환경변수 분리(DATABASE_URL_APP / DATABASE_URL_SYSTEM)는 별 PR 의제.
