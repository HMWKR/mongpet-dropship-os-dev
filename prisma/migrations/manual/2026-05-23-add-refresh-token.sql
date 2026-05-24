-- 2026-05-23 RefreshToken 도입 (audit Q5 (b)) — Supabase 적용용 manual SQL.
-- 메인 Claude 가 supabase MCP `apply_migration` 으로 실행.
--
-- 정합:
--   - schema.prisma 의 RefreshToken 모델과 1:1.
--   - tokenHash 는 sha256 hex (64자) — 평문 토큰 미저장.
--   - revokedAt NULL=활성, NOT NULL=무효화. replacedById 는 회전 체인.
--   - 인덱스: userId(전체 무효화/조회), tokenHash unique(검증).
--   - User.onDelete = Cascade (사용자 삭제 시 토큰 전부 정리).

CREATE TABLE IF NOT EXISTS "refresh_tokens" (
  "id"               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"          UUID NOT NULL,
  "token_hash"       VARCHAR(64) NOT NULL,
  "expires_at"       TIMESTAMPTZ NOT NULL,
  "revoked_at"       TIMESTAMPTZ,
  "replaced_by_id"   UUID,
  "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "last_used_at"     TIMESTAMPTZ,
  CONSTRAINT "refresh_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "refresh_tokens_token_hash_key"
  ON "refresh_tokens"("token_hash");

CREATE INDEX IF NOT EXISTS "refresh_tokens_user_id_idx"
  ON "refresh_tokens"("user_id");
