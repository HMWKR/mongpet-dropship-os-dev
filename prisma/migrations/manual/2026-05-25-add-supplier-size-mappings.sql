-- R30 plan Stage 4-1 (임채원, 2026-05-25) — 공급사 별 사이즈 default 치수 매핑.
--
-- 배경: petfit pipeline:494-499 SIZE_AXIS_INSUFFICIENT BLOCKER 근본 fix.
--   도매 API 응답 (DOMEGGOOK / OWNERCLAN) 은 사이즈 라벨만 영속 + 치수 정보 미영속 [검증됨].
--   본 테이블은 임의 default 매핑이 아닌 *운영자가 1회 등록* 한 supplier·라벨 별 치수 default 영속.
--
-- 적용 채널: supabase-cigos MCP `apply_migration` (운영자 권한). prisma migrate dev 금지 (R21-1).
--
-- 의제:
--   1. Stage 4-2 — sourcing.ts createCandidateFromProduct 가 본 테이블 조회 + candidate.product.sizeChart 자동 채움.
--   2. Stage 4-3 — admin/supplier-size-mappings BE/FE CRUD (POST/GET/PATCH/DELETE).
--   3. Stage 4-4 — candidate 상세 페이지 수동 오버라이드 폼 (PATCH /api/candidates/:id/size-chart).
--   4. Stage 4-5 — 회귀 가드 + 라이브 재검증.

CREATE TABLE IF NOT EXISTS "supplier_size_mappings" (
  "id"                 UUID             NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"       UUID             NOT NULL,
  "supplier_platform"  "source_platform" NOT NULL,
  "size_label"         VARCHAR(50)      NOT NULL,
  -- 가슴둘레 (petfit pipeline:494 REQUIRED_SIZE_AXES 필수). Zod 검증 chest > 0.
  "chest"              DOUBLE PRECISION NOT NULL,
  -- 목둘레 / 등길이 / 권장 체중 — petfit schemas:104-108 정합 (optional).
  "neck"               DOUBLE PRECISION,
  "back"               DOUBLE PRECISION,
  "weight_kg_min"      DOUBLE PRECISION,
  "weight_kg_max"      DOUBLE PRECISION,
  -- chest/neck/back 단위 (default 'cm'). 모든 row 영역 동일 단위.
  "unit"               VARCHAR(10)      NOT NULL DEFAULT 'cm',
  -- 운영자 비고 (예: "도매꾹은 호수 단위, 1호 ≈ chest 22cm"). 검색 X.
  "notes"              TEXT,
  -- 등록 운영자 (감사 추적, optional — bootstrap 시점 NULL 가능).
  "created_by_user_id" UUID,
  "created_at"         TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supplier_size_mappings_pkey" PRIMARY KEY ("id")
);

-- workspace FK (Cascade — workspace 삭제 시 매핑 자동 정리).
ALTER TABLE "supplier_size_mappings"
  ADD CONSTRAINT "supplier_size_mappings_workspace_id_fkey"
  FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- F14 (R30 code-review max, 임채원 2026-05-26) — created_by_user_id FK (SetNull).
--   사용자 삭제 시 매핑 row 는 보존 + created_by_user_id 만 NULL (audit 절대 손실 방지 + 운영 자산 보존).
ALTER TABLE "supplier_size_mappings"
  ADD CONSTRAINT "supplier_size_mappings_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 동일 workspace + supplier + label 중복 차단 (자동 매핑 일관성 보장).
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_size_mappings_workspace_id_supplier_platform_size_label_key"
  ON "supplier_size_mappings"("workspace_id", "supplier_platform", "size_label");

-- 조회 성능 — sourcing.ts createCandidateFromProduct 가 (workspace, supplier) 영역으로 다건 조회.
CREATE INDEX IF NOT EXISTS "supplier_size_mappings_workspace_id_supplier_platform_idx"
  ON "supplier_size_mappings"("workspace_id", "supplier_platform");

-- F14 — created_by_user_id 인덱스 (admin UI '등록자 별 매핑' 필터 + JOIN 성능).
CREATE INDEX IF NOT EXISTS "supplier_size_mappings_created_by_user_id_idx"
  ON "supplier_size_mappings"("created_by_user_id");

-- RLS 영속 (R23-NEW-5 정합) — Prisma postgres 권한 BYPASSRLS, anon/authenticated 차단.
ALTER TABLE "supplier_size_mappings" ENABLE ROW LEVEL SECURITY;

-- updated_at 자동 갱신 trigger (Prisma @updatedAt 의 PostgreSQL 정합).
-- Prisma 가 Application 단에서 갱신하므로 DB trigger 는 불필요하지만, raw SQL 호출 영역 보호 차원에서 영속 의제.
-- 본 turn 은 의제만 명시 (별 PR 통합 정합).
