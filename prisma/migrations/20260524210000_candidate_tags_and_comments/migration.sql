-- R17-2 P2-15/P2-16 Candidate Tags + Comments (송민호, 2026-05-24)
--
-- P2-15 후보 그룹/태그: 운영자가 후보를 자유 분류 (시즌/캠페인/가격대 cross-cutting).
-- P2-16 후보 메모/댓글: 운영자 간 검수 협업 — 자유 텍스트 + soft delete.
--
-- 운영 적용 — supabase-mongpet MCP `apply_migration` 채널 위임 (Prisma migrate dev 미실행).
--
-- 변경:
--   1. 신규 테이블 candidate_tags (워크스페이스 단위 태그 마스터, name unique per workspace).
--   2. 신규 테이블 candidate_tag_assignments (N:M 조인 — candidate + tag + assignedBy 감사).
--   3. 신규 테이블 candidate_comments (1:N — body 텍스트 + soft delete deletedAt).
--   4. 인덱스 5종:
--      - candidate_tags (workspaceId, name) UNIQUE
--      - candidate_tag_assignments PK (candidateId, tagId) + 보조 인덱스 2종
--      - candidate_comments (candidateId, createdAt DESC) + (userId)
--
-- 멱등성: IF NOT EXISTS 패턴 — 재실행 안전.

-- ─── 1) candidate_tags ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "candidate_tags" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "name"         varchar(50) NOT NULL,
  "color"        varchar(7) NOT NULL DEFAULT '#6B7280',
  "created_at"   timestamptz NOT NULL DEFAULT now()
);

-- 워크스페이스 내 unique name — 중복 태그 생성 차단.
CREATE UNIQUE INDEX IF NOT EXISTS "candidate_tags_workspace_id_name_key"
  ON "candidate_tags" ("workspace_id", "name");

-- 워크스페이스별 목록 효율 조회.
CREATE INDEX IF NOT EXISTS "candidate_tags_workspace_id_idx"
  ON "candidate_tags" ("workspace_id");

-- ─── 2) candidate_tag_assignments (N:M 조인) ────────────────────────────────
-- PK 가 (candidateId, tagId) 복합 — 동일 (후보, 태그) 중복 부여 차단.
-- assignedBy 는 User FK (assigner 감사 — 누가 부여) Restrict (User 삭제 시 부여 이력 보존).
CREATE TABLE IF NOT EXISTS "candidate_tag_assignments" (
  "candidate_id" uuid NOT NULL REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE,
  "tag_id"       uuid NOT NULL REFERENCES "candidate_tags"("id") ON DELETE CASCADE,
  "assigned_by"  uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_at"   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("candidate_id", "tag_id")
);

-- 후보별 부여된 태그 목록 (PK 의 leading column 이라 BTREE 의 prefix scan 효율 — 명시 인덱스로 후행 분석 인덱스 효율 가시화).
CREATE INDEX IF NOT EXISTS "candidate_tag_assignments_candidate_id_idx"
  ON "candidate_tag_assignments" ("candidate_id");

-- 태그별 부여된 후보 목록 (역방향 조회 — "이 태그가 붙은 후보 목록").
CREATE INDEX IF NOT EXISTS "candidate_tag_assignments_tag_id_idx"
  ON "candidate_tag_assignments" ("tag_id");

-- ─── 3) candidate_comments ──────────────────────────────────────────────────
-- body 는 TEXT — 길이 제한 없음 (FE 가 max 5000자 가드).
-- deletedAt NULL 이면 활성 댓글, NOT NULL 이면 soft delete 상태 (body 응답 마스킹 처리).
-- userId Restrict — 운영자 삭제 시 댓글 보존 (감사 추적).
CREATE TABLE IF NOT EXISTS "candidate_comments" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "candidate_id" uuid NOT NULL REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE,
  "user_id"      uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "body"         text NOT NULL,
  "created_at"   timestamptz NOT NULL DEFAULT now(),
  "updated_at"   timestamptz NOT NULL DEFAULT now(),
  "deleted_at"   timestamptz
);

-- 후보별 댓글 목록 (최신순 정렬) — UI 가 createdAt DESC 로 표시.
CREATE INDEX IF NOT EXISTS "candidate_comments_candidate_id_created_at_idx"
  ON "candidate_comments" ("candidate_id", "created_at" DESC);

-- 사용자별 댓글 조회 의제 시드 (별 PR — "내가 단 댓글 목록").
CREATE INDEX IF NOT EXISTS "candidate_comments_user_id_idx"
  ON "candidate_comments" ("user_id");
