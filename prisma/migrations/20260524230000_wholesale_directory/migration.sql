-- 2026-05-24 R19-3 P2 — 800+ 도매 디렉토리 데이터 모델 (송민호, API 개발)
--
-- **목적** (gap-analysis R12 김나현 / 셀러나우 벤치마크):
--   국내/해외 도매 사이트 800+ 메타 archive — 운영자가 도매 어댑터로 잡히지 않는 카테고리/소재지의
--   신규 도매처를 디렉토리 검색으로 발견 → Custom Sourcing Request (R14 NEW-1) 발송 → 견적 → 후보 진입.
--
-- **데이터 모델**:
--   - workspace_id NULL  : 전역 공유 디렉토리 (시드 — 국내 5 + 해외 10 etc).
--   - workspace_id 값    : 워크스페이스 사설 디렉토리 (운영자 자체 추가 도매처).
--   - 전역 SSoT + workspace 사설 양립.
--
-- **인덱스 정책**:
--   - INDEX (workspace_id, country_code) — 워크스페이스/전역 + 국가 필터 효율.
--   - INDEX (country_code) — 국가별 통계 (국내 5 / 해외 10 분포 확인).
--   - INDEX (verified_at) — 검증 완료 항목 우선 노출.
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10/R11/R13/R16/R18 마이그레이션과 동일 패턴).

CREATE TABLE IF NOT EXISTS "wholesale_directory_entries" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  -- workspace_id NULL = 전역 공유 (시드), 값 = 워크스페이스 사설.
  "workspace_id"  UUID,
  "name"          VARCHAR(200) NOT NULL,
  -- JSONB hierarchy 배열 — 예: [["펫의류","강아지옷"],["펫용품"]] (cross-category 허용).
  "category_path" JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- ISO 3166-1 alpha-2 국가 코드 (KR/CN/US/...).
  "country_code"  VARCHAR(2) NOT NULL,
  -- 도매처 공식 웹사이트 URL.
  "website"       VARCHAR(500) NOT NULL,
  -- 도매처 연락처 (전화/이메일/카톡 자유 형식).
  "phone"         VARCHAR(200),
  -- 검증 완료 timestamp — 운영자가 실 도매처 확인 후 영속.
  "verified_at"   TIMESTAMPTZ,
  -- 추가 메타 JSONB (moqRange/shippingDays/specialty 등 자유 확장).
  "metadata"      JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "wholesale_directory_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wholesale_directory_entries_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE
);

-- 워크스페이스/전역 + 국가 필터 효율.
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_workspace_country_idx"
  ON "wholesale_directory_entries" ("workspace_id", "country_code");

-- 국가별 통계 (국내/해외 분포 확인).
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_country_idx"
  ON "wholesale_directory_entries" ("country_code");

-- 검증 완료 항목 우선 노출.
CREATE INDEX IF NOT EXISTS "wholesale_directory_entries_verified_idx"
  ON "wholesale_directory_entries" ("verified_at");
