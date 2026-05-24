-- 2026-05-24 R13-2 NEW-3 — Ads Spy 데이터 모델 (김태훈)
--
-- **목적**: gap-analysis-r12 §3 카테고리 신규 NEW-3 (Ads Spy 다채널, P1, 매출 가설 CAC -15%).
--          Dropispy/Minea/Ecomhunt 벤치마크 — FB/IG/Threads/TikTok/Pinterest 광고 spy.
--          MongPet Creative Studio 의 콘텐츠 영감 입력 + Performance Loop CAC 절감.
--
-- **신규 모델 2 + enum 1**:
--   1. ExternalAdSnapshot — 외부 광고 카드 스냅샷 (source/externalAdId/payload/metrics/aiScore).
--   2. AdInspiration      — 광고 → 후보/콘텐츠/브리프 영감 매핑 (다형 참조).
--   enum AdSource         — FACEBOOK / INSTAGRAM / THREADS / TIKTOK / PINTEREST.
--
-- **자기합리화 회피** (사용자 명세 명시): "P2 의제로 미뤄도 OK" 패턴 차단.
--   NEW-3 는 P1 매출 가설 — Creative Brief 영감 + AI Success Score 기반 광고 효율 향상.
--   본 PR 에서 데이터 모델 + Adapter + Score 모두 마련 (R14 에서 FE 큐 + 영감 매핑 UI).
--
-- **인덱스 정책 결정 근거**:
--   - (source, externalAdId) unique → 동일 광고 중복 갱신 멱등성. sync 시 upsert 키.
--   - (workspaceId, source) → 워크스페이스별 채널 필터 (UI 큐 정렬).
--   - (isActive, firstSeenAt DESC) → 신규 활성 광고 큐 정렬 (Dropispy `new this week` 패턴).
--   - AdInspiration (targetType, targetId) → 후보/자산/브리프 역참조 (영감 출처 표시).
--
-- **운영자 적용 절차** (R10/R11 마이그레이션과 동일 채널 — manual SQL SSoT):
--   ① `supabase-mongpet` MCP `apply_migration` 으로 본 SQL 적용.
--   ② 적용 후 `\dt+ external_ad_snapshots` 및 `\d+ ad_inspirations` 로 테이블/인덱스 확인.
--   ③ `prisma generate` 으로 클라이언트 재생성 — TS 라우트 활용 가능 상태.

-- ─────────────────────────────────────────────────────────────────────────────
-- enum AdSource
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TYPE "ad_source" AS ENUM ('FACEBOOK', 'INSTAGRAM', 'THREADS', 'TIKTOK', 'PINTEREST');

-- ─────────────────────────────────────────────────────────────────────────────
-- ExternalAdSnapshot — 외부 광고 카드 스냅샷
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "external_ad_snapshots" (
  "id"               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id"     UUID NOT NULL,
  "source"           "ad_source" NOT NULL,
  "external_ad_id"   VARCHAR(200) NOT NULL,
  "advertiser_name"  VARCHAR(200),
  "payload"          JSONB NOT NULL DEFAULT '{}',
  "metrics"          JSONB NOT NULL DEFAULT '{}',
  "ai_score"         INTEGER,
  "category_path"    VARCHAR(100)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(100)[],
  "is_active"        BOOLEAN NOT NULL DEFAULT TRUE,
  "first_seen_at"    TIMESTAMPTZ NOT NULL,
  "last_seen_at"     TIMESTAMPTZ NOT NULL,
  "created_at"       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- unique 제약: (source, externalAdId) — 동일 광고 중복 등록 차단 (upsert key)
CREATE UNIQUE INDEX "external_ad_snapshots_source_external_ad_id_key"
  ON "external_ad_snapshots" ("source", "external_ad_id");

-- workspace + source 필터 (UI 큐 정렬)
CREATE INDEX "external_ad_snapshots_workspace_id_source_idx"
  ON "external_ad_snapshots" ("workspace_id", "source");

-- 활성 + 최신 광고 정렬 (new-entry 큐)
CREATE INDEX "external_ad_snapshots_is_active_first_seen_at_idx"
  ON "external_ad_snapshots" ("is_active", "first_seen_at" DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- AdInspiration — 광고 → 후보/콘텐츠 영감 매핑
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "ad_inspirations" (
  "id"             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "ad_snapshot_id" UUID NOT NULL,
  "target_type"    VARCHAR(50) NOT NULL,
  "target_id"      UUID NOT NULL,
  "similarity"     DOUBLE PRECISION NOT NULL DEFAULT 0,
  "reason"         TEXT,
  "created_at"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT "ad_inspirations_ad_snapshot_id_fkey"
    FOREIGN KEY ("ad_snapshot_id")
    REFERENCES "external_ad_snapshots"("id")
    ON DELETE CASCADE
    ON UPDATE CASCADE
);

-- 다형 역참조 인덱스 (target = candidate/asset/brief 의 영감 출처 조회)
CREATE INDEX "ad_inspirations_target_type_target_id_idx"
  ON "ad_inspirations" ("target_type", "target_id");
