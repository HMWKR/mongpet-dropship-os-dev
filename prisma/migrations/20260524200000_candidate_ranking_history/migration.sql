-- R16-2 P2-10 Candidate Ranking History (송민호, 2026-05-24)
--
-- 후보 일간 순위 스냅샷 시계열 — 매일 0시 cron 이 활성 후보 score+status 영속.
-- 운영자가 "이 후보가 며칠 동안 상위권 유지" / "어제 5위 → 오늘 12위 급락" 트렌드 인지.
--
-- 운영 적용 — supabase-mongpet MCP `apply_migration` 채널 위임 (Prisma migrate dev 미실행).
--
-- 변경:
--   1. 신규 테이블 candidate_ranking_history
--      - candidate_id FK CASCADE (candidate 삭제 시 history 자동 정리)
--      - date (date-only, UTC 0시 기준)
--      - rank / score / status / source
--   2. UNIQUE 제약: (candidate_id, date) — cron 멱등 보장
--   3. 인덱스 2종:
--      - (candidate_id, date DESC) : ranking-history endpoint 의 시계열 조회 효율
--      - (date)                     : cron 의 "특정 날짜 전체 워크스페이스 집계" 의제 시드
--
-- 멱등성: IF NOT EXISTS 패턴 — 재실행 안전.

-- ─── 1) 테이블 정의 ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "candidate_ranking_history" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "candidate_id" uuid NOT NULL REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE,
  "date"         date NOT NULL,
  "rank"         int NOT NULL,
  "score"        int NOT NULL,
  "status"       varchar(20) NOT NULL,
  "source"       varchar(20) NOT NULL DEFAULT 'daily_cron',
  "created_at"   timestamptz NOT NULL DEFAULT now()
);

-- ─── 2) UNIQUE 제약 ─────────────────────────────────────────────────────────
-- (candidate_id, date) — cron 이 동일 일자 재실행 시 upsert 강제 (멱등성).
-- 자기합리화 회피: "application 레벨 멱등 만으로 OK" 차단 — DB 단계 제약이 race-safe.
CREATE UNIQUE INDEX IF NOT EXISTS "candidate_ranking_history_candidate_id_date_key"
  ON "candidate_ranking_history" ("candidate_id", "date");

-- ─── 3) 인덱스 ──────────────────────────────────────────────────────────────
-- 인덱스 1: ranking-history endpoint 의 시계열 조회 (date desc 최근 N일).
-- (candidate_id, date DESC) BTREE — 후보 1건의 최근 30일 시계열 효율 O(log N).
CREATE INDEX IF NOT EXISTS "candidate_ranking_history_candidate_id_date_idx"
  ON "candidate_ranking_history" ("candidate_id", "date" DESC);

-- 인덱스 2: "특정 날짜 전체 워크스페이스 집계" 의제 시드 — cron 운영 모니터링용.
-- (date) BTREE — "2026-05-24 의 모든 후보 순위" 같은 쿼리 효율.
CREATE INDEX IF NOT EXISTS "candidate_ranking_history_date_idx"
  ON "candidate_ranking_history" ("date");
