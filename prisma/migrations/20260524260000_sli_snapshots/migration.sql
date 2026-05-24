-- 2026-05-24 R24-2 — SLI Snapshot + node-cron Phase A 활성화 (송민호)
--
-- **R23-2 (한지민) SSoT 후속** — Phase A.5 활성화:
--   `server/src/lib/scheduler/index.ts` (R23-2) 의 4 cron job (price-sync / candidate-ranking
--   / sourcing-deadline / petshop-metrics-pull) 종료 시점에 1 row 영속.
--   `/healthz` 가 SliSnapshot.jobName / status / startedAt 을 조회하여 최근 cron 결과 노출.
--
-- **신규 모델 1**: SliSnapshot — (jobName, startedAt) 시계열.
-- **신규 enum 1**: SliJobStatus — OK / FAILED / SKIPPED.
--
-- **자기합리화 회피** (사용자 명세 명시):
--   ① "AuditLog 로 충분" 차단 — AuditLog 는 actorUserId NOT NULL 전제(사용자 행위 감사),
--      cron 자동 실행은 별 영속 패턴. SliSnapshot 은 SLI 측정 전용 (P95/P99/실패율).
--   ② "메타데이터 JSONB 로 통합" 차단 — durationMs/status 컬럼이 BTREE 인덱스로 분석 쿼리 빠름.
--      JSONB path 는 시계열/집계에 비효율 (AdEngagementHistory R23-3 패턴 정합).
--   ③ "cron 실패만 영속" 차단 — OK 영속도 필요. SLO 측정 (성공률) + 실행 빈도 누적 검증.
--
-- **인덱스 정책 결정 근거**:
--   - (jobName, startedAt DESC) → /healthz 의 "최근 N개 실행" 쿼리 정합.
--   - (status, startedAt DESC)  → 실패 추세 alert (WHERE status='FAILED' AND startedAt > now()-7d).
--   - jobName 컬럼만의 단독 인덱스는 불요 — 항상 startedAt 과 페어 조회.
--
-- **컬럼 정책**:
--   - id            UUID PRIMARY KEY DEFAULT gen_random_uuid() — Prisma uuid() 정합.
--   - job_name      VARCHAR(100) NOT NULL — R23-2 CRON_JOB_REGISTRY name 4종.
--   - started_at    TIMESTAMPTZ NOT NULL — cron task 시작 시각.
--   - duration_ms   INTEGER NOT NULL — 종료 - 시작 (ms). 0~24h 정상 범위.
--   - status        sli_job_status NOT NULL DEFAULT 'OK' — enum.
--   - error_message VARCHAR(2000) NULLABLE — FAILED 시 cause.message (truncate 2000).
--   - collected_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() — row 영속 시각 (DB 영속 지연 측정).
--
-- **운영자 적용 절차** (R23 마이그레이션 동일 채널):
--   ① `supabase-mongpet` MCP `apply_migration` 으로 본 SQL 적용.
--   ② 적용 후 `\dt+ sli_snapshots` 로 테이블/인덱스 확인.
--   ③ `prisma generate` 으로 클라이언트 재생성 — node-cron 어댑터에서 prisma.sliSnapshot.create 활용.
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10/R11/R20-4/R23-3 마이그레이션 동일 패턴).

-- ─────────────────────────────────────────────────────────────────────────────
-- enum: sli_job_status
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sli_job_status') THEN
    CREATE TYPE "sli_job_status" AS ENUM ('OK', 'FAILED', 'SKIPPED');
  END IF;
END
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- SliSnapshot — cron job 실행 시계열
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "sli_snapshots" (
  "id"            UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  "job_name"      VARCHAR(100)    NOT NULL,
  "started_at"    TIMESTAMPTZ     NOT NULL,
  "duration_ms"   INTEGER         NOT NULL,
  "status"        "sli_job_status" NOT NULL DEFAULT 'OK',
  "error_message" VARCHAR(2000),
  "collected_at"  TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- 인덱스: (jobName, startedAt DESC) — /healthz 최근 실행 조회.
CREATE INDEX IF NOT EXISTS "sli_snapshots_job_name_started_at_idx"
  ON "sli_snapshots" ("job_name", "started_at" DESC);

-- 인덱스: (status, startedAt DESC) — 실패 추세 alert 쿼리.
CREATE INDEX IF NOT EXISTS "sli_snapshots_status_started_at_idx"
  ON "sli_snapshots" ("status", "started_at" DESC);
