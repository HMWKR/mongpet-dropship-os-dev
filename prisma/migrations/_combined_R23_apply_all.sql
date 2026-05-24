-- ═══════════════════════════════════════════════════════════════════════════════
-- R23-1 통합 마이그레이션 (임채원, 2026-05-24)
--
-- 대상 DB: 신설 CIG OS Supabase PostgreSQL (project_id `uwnppsrqidflfzygrjqa`,
--          region ap-northeast-2, petshop 운영 DB 와 별개).
--
-- 적용 채널: 사용자가 직접 Supabase 대시보드 SQL Editor 에서 실행.
--          (Claude MCP `supabase-mongpet`/`supabase-petfit` 두 endpoint 모두 기존
--           projects 만 노출 — `uwnppsrqidflfzygrjqa` 자동 노출 X.
--           따라서 본 R23-1 은 통합 SQL 1 회 실행 채널로 우회.)
--
-- 적용 절차: `docs/integration/R23-apply-all-migrations-runbook.md` 참조.
--
-- ─── 통합 범위 ─────────────────────────────────────────────────────────────────
--
-- §1. Baseline 36 모델 (R10 baseline) — schema.prisma 1201줄로부터 SQL 변환
--     - enum 17종 (RoleType / SourcingRunStatus / CandidateStatus / DecisionType /
--                  RiskSeverity / ConfidenceLevel / ExportJobStatus / SourcePlatform /
--                  CreativeAssetType / CreativeAssetStatus / GuardStatus / GuardType /
--                  ApprovalDecision / ChannelType / PostStatus /
--                  SourcingRequestStatus / AdSource / RightsEvidenceType)
--     - 테이블 38개 (workspaces / users / refresh_tokens / roles / permissions /
--                   rule_sets / rule_versions / guard_results / override_logs /
--                   connector_credentials / notification_rules /
--                   sourcing_runs / wholesale_sku_snapshots / sourcing_candidates /
--                   opportunity_scores / risk_signals / market_product_matches /
--                   trend_signals / decisions / export_jobs / watchlist_items /
--                   audit_logs / creative_brand_guides / creative_briefs /
--                   creative_prompts / creative_assets /
--                   creative_compliance_checks / product_truth_checks /
--                   sku_ad_eligibilities / creative_approvals / channel_accounts /
--                   creative_posts / creative_metrics / creative_experiments /
--                   ugc_usage_consents / creative_cost_logs / creative_generation_jobs /
--                   wholesale_directory_entries / external_ad_snapshots /
--                   ad_inspirations / image_embeddings / sourcing_requests /
--                   candidate_ranking_history / candidate_tags /
--                   candidate_tag_assignments / candidate_comments /
--                   watermark_detection_results / rights_evidences)
--
-- §2. R10~R23 12 마이그레이션 (인덱스/컬럼/테이블 추가)
--     1) 20260524120000_candidate_filter_indexes
--     2) 20260524130000_supplier_meta_indexes
--     3) 20260524140000_ads_spy           ← schema 에 통합됨 (CREATE TABLE IF NOT EXISTS 멱등)
--     4) 20260524180000_image_embeddings_magic_search ← schema 통합 (멱등)
--     5) 20260524190000_sourcing_requests             ← schema 통합 (멱등)
--     6) 20260524200000_candidate_ranking_history     ← schema 통합 (멱등)
--     7) 20260524210000_candidate_tags_and_comments   ← schema 통합 (멱등)
--     8) 20260524220000_trend_signal_columns          ← schema 통합 (멱등)
--     9) 20260524220500_watermark_and_rights_evidence ← schema 통합 (멱등)
--    10) 20260524230000_wholesale_directory           ← schema 통합 (멱등)
--    11) 20260524240000_ads_spy_ai_score_index       ← 신규 인덱스 1개
--    12) 20260524250000_ad_engagement_history        ← schema 통합 (R23-3, 임채원 발견 — 본 SQL 신규 포함)
--
-- ⚠️ 본 R23-1 통합은 사용자 명세 "11 마이그" 외에 prisma/migrations/ 디렉토리 실측에서 발견된 12번째
--    `20260524250000_ad_engagement_history` 도 schema.prisma 정합 (R23-3 NEW-11 — AdEngagementHistory
--    49번째 모델) 을 위해 함께 통합. 사용자 명세 누락 알림 — runbook §5 참조.
--
-- ─── 안전 가드 정책 ────────────────────────────────────────────────────────────
--   - 모든 `CREATE TABLE` → `CREATE TABLE IF NOT EXISTS`
--   - 모든 `CREATE TYPE`  → `DO $$ ... IF NOT EXISTS (SELECT 1 FROM pg_type ...) THEN CREATE TYPE ...; END IF; END $$;`
--   - 모든 `CREATE INDEX` → `CREATE INDEX IF NOT EXISTS`
--   - 모든 `ALTER TABLE ADD COLUMN` → `ADD COLUMN IF NOT EXISTS`
--   - 트랜잭션 BEGIN/COMMIT 으로 묶음 (실패 시 전체 롤백)
--   - 외래키 (FK) 는 동일 트랜잭션 내 테이블 생성 직후 ALTER ADD CONSTRAINT 로 분리
--     (테이블 생성 순서 의존성 회피 — workspaces/users 가 먼저 생성되어야 다른 FK 가 작동)
--
-- ─── 멱등성 보증 ───────────────────────────────────────────────────────────────
--   본 스크립트는 동일 DB 에 다회 실행되어도 안전. 이미 존재하는 테이블/타입/인덱스/컬럼은
--   silent skip. 단, 컬럼 type 변경(ALTER COLUMN TYPE)이나 NOT NULL 추가 같은 destructive
--   변경은 본 스크립트에 포함되지 않음 (별 PR 의제).
--
-- ─── 검증 ──────────────────────────────────────────────────────────────────────
--   적용 후 다음 SQL 으로 11+ 핵심 테이블 존재 확인:
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema='public'
--      AND table_name IN (
--        'sourcing_runs', 'sourcing_candidates', 'sourcing_requests',
--        'image_embeddings', 'watermark_detection_results', 'rights_evidences',
--        'external_ad_snapshots', 'ad_inspirations', 'ad_engagement_histories',
--        'candidate_ranking_history', 'candidate_tags', 'candidate_comments',
--        'wholesale_directory_entries'
--      )
--    ORDER BY table_name;
--
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §0. 사전 확장 — gen_random_uuid() 사용 (pgcrypto). Supabase 는 기본 활성.
--     생략 가능하나 안전을 위해 명시.
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §1. ENUM 정의 (17종) — 모두 IF NOT EXISTS 가드
-- ═══════════════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'role_type') THEN
    CREATE TYPE "role_type" AS ENUM ('OWNER', 'ADMIN', 'OPERATOR', 'VIEWER');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sourcing_run_status') THEN
    CREATE TYPE "sourcing_run_status" AS ENUM
      ('PENDING', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'candidate_status') THEN
    CREATE TYPE "candidate_status" AS ENUM
      ('NEW', 'REVIEWING', 'APPROVED', 'HOLD', 'REJECTED', 'WATCHLIST', 'EXPORTED');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'decision_type') THEN
    CREATE TYPE "decision_type" AS ENUM ('APPROVE', 'HOLD', 'REJECT', 'WATCHLIST');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'risk_severity') THEN
    CREATE TYPE "risk_severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'confidence_level') THEN
    CREATE TYPE "confidence_level" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'export_job_status') THEN
    CREATE TYPE "export_job_status" AS ENUM
      ('CREATED', 'DRY_RUN_PENDING', 'DRY_RUN_PASSED', 'DRY_RUN_FAILED',
       'DRAFT_CREATED', 'FAILED', 'CANCELLED');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'source_platform') THEN
    CREATE TYPE "source_platform" AS ENUM
      ('DOMEGGOOK', 'OWNERCLAN', 'ONCH', 'DIRECT', 'OTHER');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'creative_asset_type') THEN
    CREATE TYPE "creative_asset_type" AS ENUM
      ('CAROUSEL', 'FEED_AD', 'FITTING_CARD', 'THREADS', 'BLOG', 'MOTION_REEL');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'creative_asset_status') THEN
    CREATE TYPE "creative_asset_status" AS ENUM
      ('DRAFT', 'GENERATING', 'GENERATED', 'QA_PENDING', 'QA_PASSED', 'QA_FAILED',
       'APPROVED', 'REJECTED', 'SCHEDULED', 'PUBLISHED');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'guard_status') THEN
    CREATE TYPE "guard_status" AS ENUM ('PASS', 'WARN', 'FAIL');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'guard_type') THEN
    CREATE TYPE "guard_type" AS ENUM
      ('PRODUCT_TRUTH', 'AI_DISCLOSURE', 'CLAIM_RISK', 'SKU_AD_ELIGIBILITY', 'UGC_CONSENT');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'approval_decision') THEN
    CREATE TYPE "approval_decision" AS ENUM ('APPROVED', 'REJECTED', 'REVISION_REQUESTED');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'channel_type') THEN
    CREATE TYPE "channel_type" AS ENUM ('INSTAGRAM', 'THREADS', 'BLOG', 'MANUAL_EXPORT');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'post_status') THEN
    CREATE TYPE "post_status" AS ENUM ('DRAFT', 'SCHEDULED', 'EXPORTED', 'PUBLISHED', 'FAILED');
  END IF;
END $$;

-- R14-3 NEW-1 enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sourcing_request_status') THEN
    CREATE TYPE "sourcing_request_status" AS ENUM
      ('PENDING', 'QUOTED', 'ACCEPTED', 'CONVERTED', 'REJECTED_ALL', 'EXPIRED', 'CANCELLED');
  END IF;
END $$;

-- R13-2 NEW-3 enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ad_source') THEN
    CREATE TYPE "ad_source" AS ENUM ('FACEBOOK', 'INSTAGRAM', 'THREADS', 'TIKTOK', 'PINTEREST');
  END IF;
END $$;

-- R18-4 P2-7 enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'rights_evidence_type') THEN
    CREATE TYPE "rights_evidence_type" AS ENUM
      ('LICENSE_AGREEMENT', 'SUPPLIER_PERMISSION', 'OWN_PHOTO', 'OTHER');
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §2. 테이블 정의 (baseline + R10~R20)
--     순서: FK 의존 0 인 테이블부터 → 의존 깊은 테이블 순.
--     FK 는 ALTER TABLE ADD CONSTRAINT 로 별도 명시 (재실행 안전).
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── workspaces ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "workspaces" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "name"        VARCHAR(200) NOT NULL,
  "slug"        VARCHAR(100) NOT NULL,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "workspaces_slug_key" ON "workspaces" ("slug");

-- ─── users ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "users" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"  UUID NOT NULL,
  "email"         VARCHAR(255) NOT NULL,
  "name"          VARCHAR(100) NOT NULL,
  "password_hash" VARCHAR(255),
  "is_active"     BOOLEAN NOT NULL DEFAULT true,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users" ("email");
CREATE INDEX IF NOT EXISTS "users_workspace_id_idx" ON "users" ("workspace_id");

-- ─── refresh_tokens ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "refresh_tokens" (
  "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id"        UUID NOT NULL,
  "token_hash"     VARCHAR(64) NOT NULL,
  "expires_at"     TIMESTAMPTZ(6) NOT NULL,
  "revoked_at"     TIMESTAMPTZ(6),
  "replaced_by_id" UUID,
  "created_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "last_used_at"   TIMESTAMPTZ(6),
  CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "refresh_tokens_token_hash_key" ON "refresh_tokens" ("token_hash");
CREATE INDEX IF NOT EXISTS "refresh_tokens_user_id_idx" ON "refresh_tokens" ("user_id");

-- ─── roles ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "roles" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    UUID NOT NULL,
  "type"       "role_type" NOT NULL DEFAULT 'OPERATOR',
  "is_active"  BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "roles_user_id_idx" ON "roles" ("user_id");

-- ─── permissions ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "permissions" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "role_id"    UUID NOT NULL,
  "resource"   VARCHAR(100) NOT NULL,
  "action"     VARCHAR(50) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "permissions_role_id_resource_action_key"
  ON "permissions" ("role_id", "resource", "action");

-- ─── rule_sets ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "rule_sets" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "name"         VARCHAR(200) NOT NULL,
  "guard_type"   "guard_type" NOT NULL,
  "is_active"    BOOLEAN NOT NULL DEFAULT true,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "rule_sets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "rule_sets_workspace_id_guard_type_idx"
  ON "rule_sets" ("workspace_id", "guard_type");

-- ─── rule_versions ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "rule_versions" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "rule_set_id" UUID NOT NULL,
  "version"     INTEGER NOT NULL,
  "rules"       JSONB NOT NULL DEFAULT '{}'::jsonb,
  "note"        VARCHAR(500),
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "rule_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "rule_versions_rule_set_id_version_key"
  ON "rule_versions" ("rule_set_id", "version");

-- ─── guard_results ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "guard_results" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "guard_type"  "guard_type" NOT NULL,
  "status"      "guard_status" NOT NULL,
  "target_type" VARCHAR(50) NOT NULL,
  "target_id"   UUID NOT NULL,
  "details"     JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "guard_results_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "guard_results_target_type_target_id_idx"
  ON "guard_results" ("target_type", "target_id");
CREATE INDEX IF NOT EXISTS "guard_results_guard_type_status_idx"
  ON "guard_results" ("guard_type", "status");

-- ─── override_logs ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "override_logs" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id"     UUID NOT NULL,
  "target_type" VARCHAR(50) NOT NULL,
  "target_id"   UUID NOT NULL,
  "guard_type"  "guard_type" NOT NULL,
  "reason"      TEXT NOT NULL,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "override_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "override_logs_target_type_target_id_idx"
  ON "override_logs" ("target_type", "target_id");

-- ─── connector_credentials ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "connector_credentials" (
  "id"                     UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"           UUID NOT NULL,
  "channel"                VARCHAR(50) NOT NULL,
  "base_url"               VARCHAR(500) NOT NULL,
  "source_code"            VARCHAR(100) NOT NULL,
  "token_encrypted"        BYTEA,
  "hmac_secret_encrypted"  BYTEA,
  "schema_version"         VARCHAR(50) NOT NULL,
  "is_active"              BOOLEAN NOT NULL DEFAULT false,
  "created_at"             TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"             TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "connector_credentials_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "connector_credentials_workspace_id_channel_key"
  ON "connector_credentials" ("workspace_id", "channel");

-- ─── notification_rules ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "notification_rules" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "event"        VARCHAR(100) NOT NULL,
  "channel"      VARCHAR(50) NOT NULL,
  "config"       JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active"    BOOLEAN NOT NULL DEFAULT true,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "notification_rules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "notification_rules_workspace_id_event_idx"
  ON "notification_rules" ("workspace_id", "event");

-- ─── sourcing_runs ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sourcing_runs" (
  "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"        UUID NOT NULL,
  "status"              "sourcing_run_status" NOT NULL DEFAULT 'PENDING',
  "search_intent"       JSONB NOT NULL DEFAULT '{}'::jsonb,
  "business_conditions" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "market_scope"        JSONB NOT NULL DEFAULT '{}'::jsonb,
  "target_channel"      VARCHAR(50) NOT NULL DEFAULT 'MONGPET',
  "total_candidates"    INTEGER NOT NULL DEFAULT 0,
  "started_at"          TIMESTAMPTZ(6),
  "completed_at"        TIMESTAMPTZ(6),
  "created_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "sourcing_runs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sourcing_runs_workspace_id_status_idx"
  ON "sourcing_runs" ("workspace_id", "status");
CREATE INDEX IF NOT EXISTS "sourcing_runs_status_created_at_idx"
  ON "sourcing_runs" ("status", "created_at" DESC);

-- ─── wholesale_sku_snapshots ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "wholesale_sku_snapshots" (
  "id"                UUID NOT NULL DEFAULT gen_random_uuid(),
  "run_id"            UUID NOT NULL,
  "platform"          "source_platform" NOT NULL,
  "source_sku_code"   VARCHAR(100) NOT NULL,
  "source_product_id" VARCHAR(100) NOT NULL,
  "raw_data"          JSONB NOT NULL,
  "snapshot_hash"     VARCHAR(64) NOT NULL,
  "is_mock"           BOOLEAN NOT NULL DEFAULT true,
  "created_at"        TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "wholesale_sku_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "wholesale_sku_snapshots_run_id_idx"
  ON "wholesale_sku_snapshots" ("run_id");
CREATE INDEX IF NOT EXISTS "wholesale_sku_snapshots_platform_source_sku_code_idx"
  ON "wholesale_sku_snapshots" ("platform", "source_sku_code");

-- ─── sourcing_candidates ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sourcing_candidates" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "run_id"      UUID NOT NULL,
  "snapshot_id" UUID NOT NULL,
  "status"      "candidate_status" NOT NULL DEFAULT 'NEW',
  "product"     JSONB NOT NULL,
  "pricing"     JSONB NOT NULL,
  "size_chart"  JSONB,
  "compliance"  JSONB,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "sourcing_candidates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sourcing_candidates_run_id_status_idx"
  ON "sourcing_candidates" ("run_id", "status");
CREATE INDEX IF NOT EXISTS "sourcing_candidates_status_created_at_idx"
  ON "sourcing_candidates" ("status", "created_at" DESC);

-- ─── opportunity_scores ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "opportunity_scores" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "score"        INTEGER NOT NULL DEFAULT 0,
  "confidence"   "confidence_level" NOT NULL DEFAULT 'MEDIUM',
  "margin_rate"  DOUBLE PRECISION NOT NULL,
  "breakdown"    JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "opportunity_scores_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "opportunity_scores_candidate_id_key"
  ON "opportunity_scores" ("candidate_id");
CREATE INDEX IF NOT EXISTS "opportunity_scores_score_idx"
  ON "opportunity_scores" ("score" DESC);

-- ─── risk_signals ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "risk_signals" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "code"         VARCHAR(80) NOT NULL,
  "severity"     "risk_severity" NOT NULL DEFAULT 'MEDIUM',
  "message"      TEXT NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "risk_signals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "risk_signals_candidate_id_severity_idx"
  ON "risk_signals" ("candidate_id", "severity");

-- ─── market_product_matches ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "market_product_matches" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "market_name"  VARCHAR(100) NOT NULL,
  "match_url"    VARCHAR(1000),
  "price"        INTEGER NOT NULL,
  "similarity"   DOUBLE PRECISION NOT NULL DEFAULT 0,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "market_product_matches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "market_product_matches_candidate_id_idx"
  ON "market_product_matches" ("candidate_id");

-- ─── trend_signals (R18-3 5 신규 컬럼 포함) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS "trend_signals" (
  "id"                UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id"      UUID NOT NULL,
  "keyword"           VARCHAR(200) NOT NULL,
  "score"             DOUBLE PRECISION NOT NULL DEFAULT 0,
  "source"            VARCHAR(100) NOT NULL,
  "monthly"           JSONB,
  "momentum"          DOUBLE PRECISION,
  "seasonality_score" DOUBLE PRECISION,
  "next_peak_month"   VARCHAR(20),
  "peak_months"       JSONB,
  "created_at"        TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "trend_signals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "trend_signals_candidate_id_idx"
  ON "trend_signals" ("candidate_id");
-- 기존 trend_signals 가 있을 경우 R18-3 5 컬럼 멱등 추가 (ADD COLUMN IF NOT EXISTS)
ALTER TABLE "trend_signals" ADD COLUMN IF NOT EXISTS "monthly"           JSONB;
ALTER TABLE "trend_signals" ADD COLUMN IF NOT EXISTS "momentum"          DOUBLE PRECISION;
ALTER TABLE "trend_signals" ADD COLUMN IF NOT EXISTS "seasonality_score" DOUBLE PRECISION;
ALTER TABLE "trend_signals" ADD COLUMN IF NOT EXISTS "next_peak_month"   VARCHAR(20);
ALTER TABLE "trend_signals" ADD COLUMN IF NOT EXISTS "peak_months"       JSONB;

-- ─── decisions ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "decisions" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "user_id"      UUID NOT NULL,
  "type"         "decision_type" NOT NULL,
  "reason"       TEXT,
  "decided_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "decisions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "decisions_candidate_id_key"
  ON "decisions" ("candidate_id");
CREATE INDEX IF NOT EXISTS "decisions_user_id_idx" ON "decisions" ("user_id");

-- ─── export_jobs ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "export_jobs" (
  "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id"     UUID NOT NULL,
  "channel"          VARCHAR(50) NOT NULL DEFAULT 'MONGPET',
  "status"           "export_job_status" NOT NULL DEFAULT 'CREATED',
  "export_package"   JSONB NOT NULL,
  "idempotency_key"  VARCHAR(200) NOT NULL,
  "mongpet_result"   JSONB,
  "mongpet_job_id"   VARCHAR(100),
  "mongpet_draft_id" VARCHAR(100),
  "error_message"    TEXT,
  "created_at"       TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"       TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "export_jobs_idempotency_key_key"
  ON "export_jobs" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "export_jobs_candidate_id_idx" ON "export_jobs" ("candidate_id");
CREATE INDEX IF NOT EXISTS "export_jobs_status_created_at_idx"
  ON "export_jobs" ("status", "created_at" DESC);

-- ─── watchlist_items ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "watchlist_items" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "note"         VARCHAR(500),
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "watchlist_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "watchlist_items_candidate_id_key"
  ON "watchlist_items" ("candidate_id");

-- ─── audit_logs ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"  UUID NOT NULL,
  "actor_user_id" UUID,
  "action"        VARCHAR(100) NOT NULL,
  "target_type"   VARCHAR(50) NOT NULL,
  "target_id"     UUID,
  "metadata"      JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "audit_logs_workspace_id_created_at_idx"
  ON "audit_logs" ("workspace_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "audit_logs_target_type_target_id_idx"
  ON "audit_logs" ("target_type", "target_id");

-- ─── creative_brand_guides ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_brand_guides" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "name"         VARCHAR(200) NOT NULL,
  "guide"        JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active"    BOOLEAN NOT NULL DEFAULT true,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_brand_guides_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_brand_guides_workspace_id_idx"
  ON "creative_brand_guides" ("workspace_id");

-- ─── creative_briefs ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_briefs" (
  "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"        UUID NOT NULL,
  "brand_guide_id"      UUID,
  "mongpet_product_id"  VARCHAR(100),
  "title"               VARCHAR(200) NOT NULL,
  "spec"                JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status"              VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  "created_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_briefs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_briefs_workspace_id_status_idx"
  ON "creative_briefs" ("workspace_id", "status");

-- ─── creative_prompts ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_prompts" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "brief_id"   UUID NOT NULL,
  "asset_type" "creative_asset_type" NOT NULL,
  "prompt"     TEXT NOT NULL,
  "version"    INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_prompts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_prompts_brief_id_asset_type_idx"
  ON "creative_prompts" ("brief_id", "asset_type");

-- ─── creative_assets ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_assets" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "brief_id"     UUID NOT NULL,
  "type"         "creative_asset_type" NOT NULL,
  "status"       "creative_asset_status" NOT NULL DEFAULT 'DRAFT',
  "content"      JSONB NOT NULL DEFAULT '{}'::jsonb,
  "ai_disclosed" BOOLEAN NOT NULL DEFAULT false,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_assets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_assets_brief_id_status_idx"
  ON "creative_assets" ("brief_id", "status");
CREATE INDEX IF NOT EXISTS "creative_assets_type_status_idx"
  ON "creative_assets" ("type", "status");

-- ─── creative_compliance_checks ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_compliance_checks" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_id"   UUID NOT NULL,
  "guard_type" "guard_type" NOT NULL,
  "status"     "guard_status" NOT NULL,
  "details"    JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_compliance_checks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_compliance_checks_asset_id_guard_type_idx"
  ON "creative_compliance_checks" ("asset_id", "guard_type");

-- ─── product_truth_checks ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "product_truth_checks" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_id"   UUID NOT NULL,
  "status"     "guard_status" NOT NULL,
  "mismatches" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "product_truth_checks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "product_truth_checks_asset_id_idx"
  ON "product_truth_checks" ("asset_id");

-- ─── sku_ad_eligibilities ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sku_ad_eligibilities" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_id"   UUID NOT NULL,
  "status"     "guard_status" NOT NULL,
  "checks"     JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "sku_ad_eligibilities_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sku_ad_eligibilities_asset_id_key"
  ON "sku_ad_eligibilities" ("asset_id");

-- ─── creative_approvals ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_approvals" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_id"    UUID NOT NULL,
  "user_id"     UUID NOT NULL,
  "decision"    "approval_decision" NOT NULL,
  "note"        TEXT,
  "is_override" BOOLEAN NOT NULL DEFAULT false,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_approvals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_approvals_asset_id_idx"
  ON "creative_approvals" ("asset_id");

-- ─── channel_accounts ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "channel_accounts" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "type"         "channel_type" NOT NULL,
  "name"         VARCHAR(200) NOT NULL,
  "credentials"  JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active"    BOOLEAN NOT NULL DEFAULT false,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "channel_accounts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "channel_accounts_workspace_id_type_idx"
  ON "channel_accounts" ("workspace_id", "type");

-- ─── creative_posts ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_posts" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_id"     UUID NOT NULL,
  "channel_id"   UUID,
  "status"       "post_status" NOT NULL DEFAULT 'DRAFT',
  "utm"          JSONB NOT NULL DEFAULT '{}'::jsonb,
  "scheduled_at" TIMESTAMPTZ(6),
  "published_at" TIMESTAMPTZ(6),
  "external_url" VARCHAR(1000),
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_posts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_posts_asset_id_status_idx"
  ON "creative_posts" ("asset_id", "status");

-- ─── creative_metrics ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_metrics" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "post_id"      UUID NOT NULL,
  "metric_type"  VARCHAR(50) NOT NULL,
  "value"        DOUBLE PRECISION NOT NULL,
  "source"       VARCHAR(50) NOT NULL,
  "collected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_metrics_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_metrics_post_id_metric_type_idx"
  ON "creative_metrics" ("post_id", "metric_type");

-- ─── creative_experiments ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_experiments" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"    UUID NOT NULL,
  "name"            VARCHAR(200) NOT NULL,
  "variants"        JSONB NOT NULL DEFAULT '[]'::jsonb,
  "winner_asset_id" UUID,
  "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_experiments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_experiments_workspace_id_idx"
  ON "creative_experiments" ("workspace_id");

-- ─── ugc_usage_consents ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "ugc_usage_consents" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "consent"      JSONB NOT NULL DEFAULT '{}'::jsonb,
  "asset_ref"    VARCHAR(200),
  "granted_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "expires_at"   TIMESTAMPTZ(6),
  CONSTRAINT "ugc_usage_consents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ugc_usage_consents_workspace_id_idx"
  ON "ugc_usage_consents" ("workspace_id");

-- ─── creative_cost_logs ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_cost_logs" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "asset_ref"    VARCHAR(200),
  "provider"     VARCHAR(50) NOT NULL,
  "cost_usd"     DOUBLE PRECISION NOT NULL,
  "tokens"       INTEGER,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_cost_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_cost_logs_workspace_id_created_at_idx"
  ON "creative_cost_logs" ("workspace_id", "created_at" DESC);

-- ─── creative_generation_jobs ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "creative_generation_jobs" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "brief_id"      UUID NOT NULL,
  "asset_type"    "creative_asset_type" NOT NULL,
  "status"        VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "result"        JSONB,
  "error_message" TEXT,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "creative_generation_jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "creative_generation_jobs_brief_id_status_idx"
  ON "creative_generation_jobs" ("brief_id", "status");

-- ═══════════════════════════════════════════════════════════════════════════════
-- §2-EX. R10~R20 신규 테이블 (R10 baseline 이후 추가된 11종)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── R13-2 NEW-3: external_ad_snapshots / ad_inspirations ────────────────────
CREATE TABLE IF NOT EXISTS "external_ad_snapshots" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"    UUID NOT NULL,
  "source"          "ad_source" NOT NULL,
  "external_ad_id"  VARCHAR(200) NOT NULL,
  "advertiser_name" VARCHAR(200),
  "payload"         JSONB NOT NULL DEFAULT '{}'::jsonb,
  "metrics"         JSONB NOT NULL DEFAULT '{}'::jsonb,
  "ai_score"        INTEGER,
  "category_path"   VARCHAR(100)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(100)[],
  "is_active"       BOOLEAN NOT NULL DEFAULT true,
  "first_seen_at"   TIMESTAMPTZ(6) NOT NULL,
  "last_seen_at"    TIMESTAMPTZ(6) NOT NULL,
  "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "external_ad_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "external_ad_snapshots_source_external_ad_id_key"
  ON "external_ad_snapshots" ("source", "external_ad_id");
CREATE INDEX IF NOT EXISTS "external_ad_snapshots_workspace_id_source_idx"
  ON "external_ad_snapshots" ("workspace_id", "source");
CREATE INDEX IF NOT EXISTS "external_ad_snapshots_is_active_first_seen_at_idx"
  ON "external_ad_snapshots" ("is_active", "first_seen_at" DESC);

CREATE TABLE IF NOT EXISTS "ad_inspirations" (
  "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
  "ad_snapshot_id" UUID NOT NULL,
  "target_type"    VARCHAR(50) NOT NULL,
  "target_id"      UUID NOT NULL,
  "similarity"     DOUBLE PRECISION NOT NULL DEFAULT 0,
  "reason"         TEXT,
  "created_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "ad_inspirations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ad_inspirations_target_type_target_id_idx"
  ON "ad_inspirations" ("target_type", "target_id");

-- ─── R13-3 NEW-7: image_embeddings ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "image_embeddings" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "target_type"  VARCHAR(50) NOT NULL,
  "target_id"    UUID NOT NULL,
  "image_url"    VARCHAR(1000) NOT NULL,
  "embedding"    JSONB NOT NULL,
  "model"        VARCHAR(100) NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "image_embeddings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "image_embeddings_target_image_unique_idx"
  ON "image_embeddings" ("target_type", "target_id", "image_url");
CREATE INDEX IF NOT EXISTS "image_embeddings_workspace_id_idx"
  ON "image_embeddings" ("workspace_id");
CREATE INDEX IF NOT EXISTS "image_embeddings_target_type_idx"
  ON "image_embeddings" ("target_type");

-- ─── R14-3 NEW-1: sourcing_requests ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sourcing_requests" (
  "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"        UUID NOT NULL,
  "requester_id"        UUID NOT NULL,
  "title"               VARCHAR(200) NOT NULL,
  "description"         TEXT NOT NULL,
  "attachments"         JSONB NOT NULL DEFAULT '[]'::jsonb,
  "category_path"       VARCHAR(100)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(100)[],
  "target_min_price"    INTEGER,
  "target_max_price"    INTEGER,
  "target_moq"          INTEGER,
  "deadline"            TIMESTAMPTZ(6),
  "status"              "sourcing_request_status" NOT NULL DEFAULT 'PENDING',
  "quotes"              JSONB NOT NULL DEFAULT '[]'::jsonb,
  "selected_quote"      JSONB,
  "result_candidate_id" UUID,
  "created_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "sourcing_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sourcing_requests_result_candidate_id_key"
  ON "sourcing_requests" ("result_candidate_id");
CREATE INDEX IF NOT EXISTS "sourcing_requests_workspace_id_status_idx"
  ON "sourcing_requests" ("workspace_id", "status");
CREATE INDEX IF NOT EXISTS "sourcing_requests_deadline_idx"
  ON "sourcing_requests" ("deadline");

-- ─── R16-2 P2-10: candidate_ranking_history ──────────────────────────────────
CREATE TABLE IF NOT EXISTS "candidate_ranking_history" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "date"         DATE NOT NULL,
  "rank"         INTEGER NOT NULL,
  "score"        INTEGER NOT NULL,
  "status"       VARCHAR(20) NOT NULL,
  "source"       VARCHAR(20) NOT NULL DEFAULT 'daily_cron',
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "candidate_ranking_history_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "candidate_ranking_history_candidate_id_date_key"
  ON "candidate_ranking_history" ("candidate_id", "date");
CREATE INDEX IF NOT EXISTS "candidate_ranking_history_candidate_id_date_idx"
  ON "candidate_ranking_history" ("candidate_id", "date" DESC);
CREATE INDEX IF NOT EXISTS "candidate_ranking_history_date_idx"
  ON "candidate_ranking_history" ("date");

-- ─── R17-2 P2-15/P2-16: candidate_tags / candidate_tag_assignments / candidate_comments ─
CREATE TABLE IF NOT EXISTS "candidate_tags" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "name"         VARCHAR(50) NOT NULL,
  "color"        VARCHAR(7) NOT NULL DEFAULT '#6B7280',
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "candidate_tags_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "candidate_tags_workspace_id_name_key"
  ON "candidate_tags" ("workspace_id", "name");
CREATE INDEX IF NOT EXISTS "candidate_tags_workspace_id_idx"
  ON "candidate_tags" ("workspace_id");

CREATE TABLE IF NOT EXISTS "candidate_tag_assignments" (
  "candidate_id" UUID NOT NULL,
  "tag_id"       UUID NOT NULL,
  "assigned_by"  UUID NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "candidate_tag_assignments_pkey" PRIMARY KEY ("candidate_id", "tag_id")
);
CREATE INDEX IF NOT EXISTS "candidate_tag_assignments_candidate_id_idx"
  ON "candidate_tag_assignments" ("candidate_id");
CREATE INDEX IF NOT EXISTS "candidate_tag_assignments_tag_id_idx"
  ON "candidate_tag_assignments" ("tag_id");

CREATE TABLE IF NOT EXISTS "candidate_comments" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "user_id"      UUID NOT NULL,
  "body"         TEXT NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "deleted_at"   TIMESTAMPTZ(6),
  CONSTRAINT "candidate_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "candidate_comments_candidate_id_created_at_idx"
  ON "candidate_comments" ("candidate_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "candidate_comments_user_id_idx"
  ON "candidate_comments" ("user_id");

-- ─── R18-4 P2-6/P2-7: watermark_detection_results / rights_evidences ─────────
CREATE TABLE IF NOT EXISTS "watermark_detection_results" (
  "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id"     UUID NOT NULL,
  "image_url"        VARCHAR(1000) NOT NULL,
  "has_watermark"    BOOLEAN NOT NULL,
  "confidence"       DOUBLE PRECISION NOT NULL,
  "detected_regions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "model"            VARCHAR(100) NOT NULL,
  "created_at"       TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "watermark_detection_results_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "watermark_detection_results_candidate_image_unique_idx"
  ON "watermark_detection_results" ("candidate_id", "image_url");
CREATE INDEX IF NOT EXISTS "watermark_detection_results_candidate_has_idx"
  ON "watermark_detection_results" ("candidate_id", "has_watermark");
CREATE INDEX IF NOT EXISTS "watermark_detection_results_has_created_idx"
  ON "watermark_detection_results" ("has_watermark", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "rights_evidences" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "type"         "rights_evidence_type" NOT NULL,
  "file_url"     VARCHAR(1000) NOT NULL,
  "uploaded_by"  UUID NOT NULL,
  "notes"        TEXT,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "deleted_at"   TIMESTAMPTZ(6),
  CONSTRAINT "rights_evidences_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "rights_evidences_candidate_created_idx"
  ON "rights_evidences" ("candidate_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "rights_evidences_type_idx"
  ON "rights_evidences" ("type");
CREATE INDEX IF NOT EXISTS "rights_evidences_uploaded_by_idx"
  ON "rights_evidences" ("uploaded_by");

-- ─── R23-3 NEW-11: ad_engagement_histories ─────────────────────────────────
-- ExternalAdSnapshot 다음 시계열 (Niche Scraper / Dropispy engagement velocity 벤치마크).
-- @@unique([ad_snapshot_id, date]) — 동일 광고 + 동일 날짜 ingest 멱등성 (upsert key).
CREATE TABLE IF NOT EXISTS "ad_engagement_histories" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "ad_snapshot_id"  UUID NOT NULL,
  "date"            DATE NOT NULL,
  "impressions"     INTEGER,
  "engagement_rate" DOUBLE PRECISION,
  "velocity_score"  DOUBLE PRECISION,
  "collected_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "ad_engagement_histories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ad_engagement_histories_ad_snapshot_id_date_key"
  ON "ad_engagement_histories" ("ad_snapshot_id", "date");
CREATE INDEX IF NOT EXISTS "ad_engagement_histories_ad_snapshot_id_date_idx"
  ON "ad_engagement_histories" ("ad_snapshot_id", "date" DESC);

-- ─── R19-3 P2: wholesale_directory_entries ──────────────────────────────────
CREATE TABLE IF NOT EXISTS "wholesale_directory_entries" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"  UUID,
  "name"          VARCHAR(200) NOT NULL,
  "category_path" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "country_code"  VARCHAR(2) NOT NULL,
  "website"       VARCHAR(500) NOT NULL,
  "phone"         VARCHAR(200),
  "verified_at"   TIMESTAMPTZ(6),
  "metadata"      JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "wholesale_directory_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_workspace_country_idx"
  ON "wholesale_directory_entries" ("workspace_id", "country_code");
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_country_idx"
  ON "wholesale_directory_entries" ("country_code");
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_verified_idx"
  ON "wholesale_directory_entries" ("verified_at");

-- ═══════════════════════════════════════════════════════════════════════════════
-- §3. 외래키 (FK) 정의 — 모든 테이블 생성 후 일괄 부여
--
-- 정책:
--   - ADD CONSTRAINT 는 PostgreSQL 의 IF NOT EXISTS 미지원 → DO $$ BEGIN ... END $$ 패턴.
--   - 동일 이름의 제약은 silent skip.
-- ═══════════════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_workspace_id_fkey') THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refresh_tokens_user_id_fkey') THEN
    ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roles_user_id_fkey') THEN
    ALTER TABLE "roles" ADD CONSTRAINT "roles_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'permissions_role_id_fkey') THEN
    ALTER TABLE "permissions" ADD CONSTRAINT "permissions_role_id_fkey"
      FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rule_sets_workspace_id_fkey') THEN
    ALTER TABLE "rule_sets" ADD CONSTRAINT "rule_sets_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rule_versions_rule_set_id_fkey') THEN
    ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_rule_set_id_fkey"
      FOREIGN KEY ("rule_set_id") REFERENCES "rule_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'override_logs_user_id_fkey') THEN
    ALTER TABLE "override_logs" ADD CONSTRAINT "override_logs_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'connector_credentials_workspace_id_fkey') THEN
    ALTER TABLE "connector_credentials" ADD CONSTRAINT "connector_credentials_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_runs_workspace_id_fkey') THEN
    ALTER TABLE "sourcing_runs" ADD CONSTRAINT "sourcing_runs_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wholesale_sku_snapshots_run_id_fkey') THEN
    ALTER TABLE "wholesale_sku_snapshots" ADD CONSTRAINT "wholesale_sku_snapshots_run_id_fkey"
      FOREIGN KEY ("run_id") REFERENCES "sourcing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_candidates_run_id_fkey') THEN
    ALTER TABLE "sourcing_candidates" ADD CONSTRAINT "sourcing_candidates_run_id_fkey"
      FOREIGN KEY ("run_id") REFERENCES "sourcing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_candidates_snapshot_id_fkey') THEN
    ALTER TABLE "sourcing_candidates" ADD CONSTRAINT "sourcing_candidates_snapshot_id_fkey"
      FOREIGN KEY ("snapshot_id") REFERENCES "wholesale_sku_snapshots"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'opportunity_scores_candidate_id_fkey') THEN
    ALTER TABLE "opportunity_scores" ADD CONSTRAINT "opportunity_scores_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'risk_signals_candidate_id_fkey') THEN
    ALTER TABLE "risk_signals" ADD CONSTRAINT "risk_signals_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'market_product_matches_candidate_id_fkey') THEN
    ALTER TABLE "market_product_matches" ADD CONSTRAINT "market_product_matches_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trend_signals_candidate_id_fkey') THEN
    ALTER TABLE "trend_signals" ADD CONSTRAINT "trend_signals_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'decisions_candidate_id_fkey') THEN
    ALTER TABLE "decisions" ADD CONSTRAINT "decisions_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'decisions_user_id_fkey') THEN
    ALTER TABLE "decisions" ADD CONSTRAINT "decisions_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_jobs_candidate_id_fkey') THEN
    ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'watchlist_items_candidate_id_fkey') THEN
    ALTER TABLE "watchlist_items" ADD CONSTRAINT "watchlist_items_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ─── Creative FK ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_briefs_workspace_id_fkey') THEN
    ALTER TABLE "creative_briefs" ADD CONSTRAINT "creative_briefs_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_briefs_brand_guide_id_fkey') THEN
    ALTER TABLE "creative_briefs" ADD CONSTRAINT "creative_briefs_brand_guide_id_fkey"
      FOREIGN KEY ("brand_guide_id") REFERENCES "creative_brand_guides"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_prompts_brief_id_fkey') THEN
    ALTER TABLE "creative_prompts" ADD CONSTRAINT "creative_prompts_brief_id_fkey"
      FOREIGN KEY ("brief_id") REFERENCES "creative_briefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_assets_brief_id_fkey') THEN
    ALTER TABLE "creative_assets" ADD CONSTRAINT "creative_assets_brief_id_fkey"
      FOREIGN KEY ("brief_id") REFERENCES "creative_briefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_compliance_checks_asset_id_fkey') THEN
    ALTER TABLE "creative_compliance_checks" ADD CONSTRAINT "creative_compliance_checks_asset_id_fkey"
      FOREIGN KEY ("asset_id") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_truth_checks_asset_id_fkey') THEN
    ALTER TABLE "product_truth_checks" ADD CONSTRAINT "product_truth_checks_asset_id_fkey"
      FOREIGN KEY ("asset_id") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sku_ad_eligibilities_asset_id_fkey') THEN
    ALTER TABLE "sku_ad_eligibilities" ADD CONSTRAINT "sku_ad_eligibilities_asset_id_fkey"
      FOREIGN KEY ("asset_id") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_approvals_asset_id_fkey') THEN
    ALTER TABLE "creative_approvals" ADD CONSTRAINT "creative_approvals_asset_id_fkey"
      FOREIGN KEY ("asset_id") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_approvals_user_id_fkey') THEN
    ALTER TABLE "creative_approvals" ADD CONSTRAINT "creative_approvals_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_posts_asset_id_fkey') THEN
    ALTER TABLE "creative_posts" ADD CONSTRAINT "creative_posts_asset_id_fkey"
      FOREIGN KEY ("asset_id") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_posts_channel_id_fkey') THEN
    ALTER TABLE "creative_posts" ADD CONSTRAINT "creative_posts_channel_id_fkey"
      FOREIGN KEY ("channel_id") REFERENCES "channel_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creative_metrics_post_id_fkey') THEN
    ALTER TABLE "creative_metrics" ADD CONSTRAINT "creative_metrics_post_id_fkey"
      FOREIGN KEY ("post_id") REFERENCES "creative_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ─── R10~R20 신규 테이블 FK ─────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'external_ad_snapshots_workspace_id_fkey') THEN
    ALTER TABLE "external_ad_snapshots" ADD CONSTRAINT "external_ad_snapshots_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ad_inspirations_ad_snapshot_id_fkey') THEN
    ALTER TABLE "ad_inspirations" ADD CONSTRAINT "ad_inspirations_ad_snapshot_id_fkey"
      FOREIGN KEY ("ad_snapshot_id") REFERENCES "external_ad_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'image_embeddings_workspace_id_fkey') THEN
    ALTER TABLE "image_embeddings" ADD CONSTRAINT "image_embeddings_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_requests_workspace_id_fkey') THEN
    ALTER TABLE "sourcing_requests" ADD CONSTRAINT "sourcing_requests_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_requests_requester_id_fkey') THEN
    ALTER TABLE "sourcing_requests" ADD CONSTRAINT "sourcing_requests_requester_id_fkey"
      FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sourcing_requests_result_candidate_id_fkey') THEN
    ALTER TABLE "sourcing_requests" ADD CONSTRAINT "sourcing_requests_result_candidate_id_fkey"
      FOREIGN KEY ("result_candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_ranking_history_candidate_id_fkey') THEN
    ALTER TABLE "candidate_ranking_history" ADD CONSTRAINT "candidate_ranking_history_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_tags_workspace_id_fkey') THEN
    ALTER TABLE "candidate_tags" ADD CONSTRAINT "candidate_tags_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_tag_assignments_candidate_id_fkey') THEN
    ALTER TABLE "candidate_tag_assignments" ADD CONSTRAINT "candidate_tag_assignments_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_tag_assignments_tag_id_fkey') THEN
    ALTER TABLE "candidate_tag_assignments" ADD CONSTRAINT "candidate_tag_assignments_tag_id_fkey"
      FOREIGN KEY ("tag_id") REFERENCES "candidate_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_tag_assignments_assigned_by_fkey') THEN
    ALTER TABLE "candidate_tag_assignments" ADD CONSTRAINT "candidate_tag_assignments_assigned_by_fkey"
      FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_comments_candidate_id_fkey') THEN
    ALTER TABLE "candidate_comments" ADD CONSTRAINT "candidate_comments_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_comments_user_id_fkey') THEN
    ALTER TABLE "candidate_comments" ADD CONSTRAINT "candidate_comments_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'watermark_detection_results_candidate_id_fkey') THEN
    ALTER TABLE "watermark_detection_results" ADD CONSTRAINT "watermark_detection_results_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rights_evidences_candidate_id_fkey') THEN
    ALTER TABLE "rights_evidences" ADD CONSTRAINT "rights_evidences_candidate_id_fkey"
      FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rights_evidences_uploaded_by_fkey') THEN
    ALTER TABLE "rights_evidences" ADD CONSTRAINT "rights_evidences_uploaded_by_fkey"
      FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wholesale_directory_entries_workspace_id_fkey') THEN
    ALTER TABLE "wholesale_directory_entries" ADD CONSTRAINT "wholesale_directory_entries_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ad_engagement_histories_ad_snapshot_id_fkey') THEN
    ALTER TABLE "ad_engagement_histories" ADD CONSTRAINT "ad_engagement_histories_ad_snapshot_id_fkey"
      FOREIGN KEY ("ad_snapshot_id") REFERENCES "external_ad_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- §4. R10~R20 11 마이그레이션 신규 인덱스 (테이블 생성과 별개 — JSONB 표현식 인덱스 등)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── R10 (20260524120000) candidate_filter_indexes — 4 인덱스 ───────────────
-- 1. GIN on product->'categoryPath'
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_category_path_gin"
  ON "sourcing_candidates" USING GIN (("product"->'categoryPath'));

-- 2. BTREE on (product->>'imageRightsStatus')
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_image_rights_status_idx"
  ON "sourcing_candidates" ((("product"->>'imageRightsStatus')));

-- 3. BTREE on (product->>'descriptionRightsStatus')  -- R10 신규
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_description_rights_status_idx"
  ON "sourcing_candidates" ((("product"->>'descriptionRightsStatus')));

-- 4. BTREE on ((pricing->>'supplyPrice')::int)
CREATE INDEX IF NOT EXISTS "sourcing_candidates_pricing_supply_price_idx"
  ON "sourcing_candidates" ((((("pricing"->>'supplyPrice'))::int)));

-- ─── R11-2 (20260524130000) supplier_meta_indexes — 4 인덱스 ────────────────
CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_location_idx"
  ON "sourcing_candidates" ((("product"->'supplierMeta'->>'supplierLocation')));

CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_verified_idx"
  ON "sourcing_candidates" ((("product"->'supplierMeta'->>'supplierVerified')));

CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_shipping_days_min_idx"
  ON "sourcing_candidates" ((((("product"->'supplierMeta'->'shippingDays'->>'min'))::int)));

CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_min_order_qty_idx"
  ON "sourcing_candidates" ((((("product"->'supplierMeta'->>'minOrderQty'))::int)));

-- ─── R20-4 (20260524240000) ads_spy_ai_score_index — 1 인덱스 ───────────────
CREATE INDEX IF NOT EXISTS "external_ad_snapshots_workspace_ai_score_idx"
  ON "external_ad_snapshots" ("workspace_id", "ai_score" DESC);

-- ═══════════════════════════════════════════════════════════════════════════════
-- §5. 마이그레이션 영속 마커 (_prisma_migrations 등록 — 향후 Prisma migrate 와 정합)
--
-- 정책: 본 통합 스크립트는 11 마이그레이션 + baseline 을 모두 적용했음을 영속 표시.
--       이후 Prisma migrate dev/deploy 가 이 마커를 보고 skip — 중복 적용 방지.
--
-- 단, _prisma_migrations 테이블은 Prisma 가 처음 migrate 실행 시 자동 생성.
-- 본 스크립트가 미리 만들면 schema mismatch 위험 — 그래서 미생성 정책 채택.
--
-- 운영 정책: 신설 DB 에 본 스크립트 적용 후, Prisma 측 마이그레이션은 별도 운영자가
--           `npx prisma migrate resolve --applied <name>` 으로 11개 + baseline 명시 등록.
--           본 스크립트는 *_prisma_migrations 미터치* — 향후 운영자 명시 등록 워크플로우 분리.
-- ═══════════════════════════════════════════════════════════════════════════════

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 적용 완료. 다음 SQL 으로 11+ 핵심 테이블 검증:
--
-- SELECT table_name FROM information_schema.tables
--  WHERE table_schema='public'
--    AND table_name IN (
--      'sourcing_runs', 'sourcing_candidates', 'sourcing_requests',
--      'image_embeddings', 'watermark_detection_results', 'rights_evidences',
--      'external_ad_snapshots', 'ad_inspirations',
--      'candidate_ranking_history', 'candidate_tags', 'candidate_comments',
--      'wholesale_directory_entries'
--    )
--  ORDER BY table_name;
--
-- 기대값: 13 row (R23-3 NEW-11 ad_engagement_histories 포함).
-- ═══════════════════════════════════════════════════════════════════════════════
