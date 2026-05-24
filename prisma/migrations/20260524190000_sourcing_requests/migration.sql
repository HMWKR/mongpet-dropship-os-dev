-- R14 NEW-1 Custom Sourcing Request (송민호, 2026-05-24)
--
-- gap-analysis-r13 NEW-1 P1 — CJ Dropshipping(Product Request) / AutoDS(Sourcing Request) 벤치마크.
-- 운영자가 외부 도매에 미입고 신상품을 도매 파트너에 직접 요청 → 24~48h 견적 → ROAS +20%.
--
-- 운영 적용 — supabase-mongpet MCP `apply_migration` 채널 위임 (Prisma migrate dev 미실행).
--
-- 변경:
--   1. 신규 enum sourcing_request_status (7 상태)
--   2. 신규 테이블 sourcing_requests (workspace 격리 + requester FK Restrict + resultCandidate 1:1)
--   3. 인덱스: (workspace_id, status) + (deadline)
--
-- 멱등성: IF NOT EXISTS / DROP TYPE IF EXISTS 패턴 — 재실행 안전.

-- ─── 1) Enum 정의 ───────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sourcing_request_status') THEN
    CREATE TYPE "sourcing_request_status" AS ENUM (
      'PENDING',
      'QUOTED',
      'ACCEPTED',
      'CONVERTED',
      'REJECTED_ALL',
      'EXPIRED',
      'CANCELLED'
    );
  END IF;
END
$$;

-- ─── 2) 신규 테이블 sourcing_requests ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sourcing_requests" (
  "id"                  UUID            NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"        UUID            NOT NULL,
  "requester_id"        UUID            NOT NULL,
  "title"               VARCHAR(200)    NOT NULL,
  "description"         TEXT            NOT NULL,
  "attachments"         JSONB           NOT NULL DEFAULT '[]'::jsonb,
  "category_path"       VARCHAR(100)[]  NOT NULL DEFAULT ARRAY[]::VARCHAR(100)[],
  "target_min_price"    INTEGER,
  "target_max_price"    INTEGER,
  "target_moq"          INTEGER,
  "deadline"            TIMESTAMPTZ,
  "status"              "sourcing_request_status" NOT NULL DEFAULT 'PENDING',
  "quotes"              JSONB           NOT NULL DEFAULT '[]'::jsonb,
  "selected_quote"      JSONB,
  "result_candidate_id" UUID,
  "created_at"          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  "updated_at"          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  CONSTRAINT "sourcing_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sourcing_requests_result_candidate_id_key" UNIQUE ("result_candidate_id"),
  CONSTRAINT "sourcing_requests_requester_id_fkey" FOREIGN KEY ("requester_id")
    REFERENCES "users"("id") ON DELETE RESTRICT,
  CONSTRAINT "sourcing_requests_result_candidate_id_fkey" FOREIGN KEY ("result_candidate_id")
    REFERENCES "sourcing_candidates"("id") ON DELETE SET NULL
);

-- ─── 3) 인덱스 ──────────────────────────────────────────────────────────────
-- (workspace_id, status) — 워크스페이스별 status 필터 (PENDING/QUOTED 큐 우선 조회).
CREATE INDEX IF NOT EXISTS "sourcing_requests_workspace_id_status_idx"
  ON "sourcing_requests" ("workspace_id", "status");

-- deadline — cron job(deadline 임박 D-1, 만료 D+0) 효율.
-- 단일 BTREE 로 충분 — gte/lt 범위 쿼리 모두 활용 가능.
CREATE INDEX IF NOT EXISTS "sourcing_requests_deadline_idx"
  ON "sourcing_requests" ("deadline");
