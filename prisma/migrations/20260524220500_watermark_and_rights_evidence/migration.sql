-- 2026-05-24 R18-4 P2-6/P2-7 — 워터마크 감지 + 라이선스 증빙 보관 (이준혁, CV 엔지니어)
--
-- **목적**:
--   ① 도매처 이미지에 워터마크/도매처 로고/저작권 텍스트가 박혀 있는지 자동 감지 → 권리 분쟁 위험 차단.
--   ② 권리 클리어 결정 시 운영자가 증빙 자료를 첨부 → 향후 분쟁 시 즉시 제출 가능한 archive.
--
-- **벤치마크**:
--   - Image Copyright Checker (도매 이미지 워터마크 자동 감지 SaaS)
--   - PicDefense (DMCA Defense Kit — 권리 증빙 자료 보관 + 신고 응대)
--
-- **18 lock #4 (권리 불명확 SKU 광고 금지) 정합**:
--   - 워터마크 감지 시 candidate.product.imageRightsStatus 자동 'UNCLEAR' 강제 (애플리케이션 로직).
--   - 권리 클리어는 운영자 명시 + 증빙 첨부 시에만 허용 (R12 권리 검수 큐 + 본 PR RightsEvidence 연동).
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10/R11/R13/R16 마이그레이션과 동일 패턴).

-- ─────────────────────────────────────────────────────────────────────────────
-- ENUM: rights_evidence_type — 라이선스 증빙 자료 분류 (4종)
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'rights_evidence_type') THEN
    CREATE TYPE "rights_evidence_type" AS ENUM (
      'LICENSE_AGREEMENT',
      'SUPPLIER_PERMISSION',
      'OWN_PHOTO',
      'OTHER'
    );
  END IF;
END$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 테이블: watermark_detection_results — 워터마크 자동 감지 결과 (이미지별)
-- ─────────────────────────────────────────────────────────────────────────────
--
-- 운영 시맨틱:
--   - 후보 1:N 이미지 — 각 이미지별로 hasWatermark/confidence/detectedRegions/model 영속.
--   - UNIQUE (candidate_id, image_url) — 동일 이미지 재검사 시 단일 row 갱신 (멱등 upsert).
--   - INDEX (candidate_id, has_watermark) — 후보별 워터마크 보유 이미지 카운트 빠름.
--   - INDEX (has_watermark, created_at DESC) — 운영자 큐 우선순위 정렬.
CREATE TABLE IF NOT EXISTS "watermark_detection_results" (
  "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id"     UUID NOT NULL,
  "image_url"        VARCHAR(1000) NOT NULL,
  "has_watermark"    BOOLEAN NOT NULL,
  "confidence"       DOUBLE PRECISION NOT NULL,
  -- 검출 영역 좌표/타입 JSONB 배열 — UI overlay 표시용.
  -- 예: [{ "x":10, "y":20, "width":80, "height":30, "type":"TEXT", "text":"© 도매매" }]
  "detected_regions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- 사용된 감지 모델: 'mock' / 'opencv-hough' / 'tesseract-ocr' / 'aws-rekognition' / 'hive-moderation'
  "model"            VARCHAR(100) NOT NULL,
  "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "watermark_detection_results_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "watermark_detection_results_candidate_id_fkey"
    FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE
);

-- 동일 후보의 동일 이미지 재검사 시 단일 row 보장 (멱등 upsert).
CREATE UNIQUE INDEX IF NOT EXISTS "watermark_detection_results_candidate_image_unique_idx"
  ON "watermark_detection_results" ("candidate_id", "image_url");

-- 후보별 워터마크 보유 이미지 빠른 카운트.
CREATE INDEX IF NOT EXISTS "watermark_detection_results_candidate_has_idx"
  ON "watermark_detection_results" ("candidate_id", "has_watermark");

-- 운영자 큐 우선순위 정렬 — 최근 검출 워터마크 후보 우선.
CREATE INDEX IF NOT EXISTS "watermark_detection_results_has_created_idx"
  ON "watermark_detection_results" ("has_watermark", "created_at" DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 테이블: rights_evidences — 라이선스 증빙 자료 보관 (Defense Kit)
-- ─────────────────────────────────────────────────────────────────────────────
--
-- 운영 시맨틱:
--   - 권리 클리어 결정 시 운영자(Approver) 가 증빙 자료를 첨부 → 분쟁 archive.
--   - type enum 4종 (LICENSE_AGREEMENT / SUPPLIER_PERMISSION / OWN_PHOTO / OTHER).
--   - 소프트 삭제 (deleted_at) — Owner 만 삭제 가능. row 보존 + 응답 마스킹.
--   - uploaded_by FK Restrict — User 삭제 시 증빙 보존 (감사 forensic 보호).
--
-- 인덱스 정책:
--   - INDEX (candidate_id, created_at DESC) — 후보 상세의 증빙 목록 효율 조회.
--   - INDEX (type) — 타입별 통계 (예: OWN_PHOTO N건 — 자사 자산 archive 분석).
--   - INDEX (uploaded_by) — 사용자별 증빙 영속 조회 (의제 — 별 endpoint).
CREATE TABLE IF NOT EXISTS "rights_evidences" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "type"         "rights_evidence_type" NOT NULL,
  -- 첨부 파일 URL — S3 또는 외부 URL. MVP 는 운영자가 외부 storage URL 입력.
  "file_url"     VARCHAR(1000) NOT NULL,
  -- 업로드 운영자 ID — 감사 추적 (User 삭제 시 Restrict — 증빙 보존).
  "uploaded_by"  UUID NOT NULL,
  -- 운영자 메모 (예: "도매처 김 부장 2026-05-20 이메일 캡처").
  "notes"        TEXT,
  "created_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 소프트 삭제 (Owner only). row 보존 + 응답 마스킹.
  "deleted_at"   TIMESTAMPTZ,

  CONSTRAINT "rights_evidences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rights_evidences_candidate_id_fkey"
    FOREIGN KEY ("candidate_id") REFERENCES "sourcing_candidates"("id") ON DELETE CASCADE,
  CONSTRAINT "rights_evidences_uploaded_by_fkey"
    FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT
);

-- 후보 상세의 증빙 목록 효율 조회 (최신 우선).
CREATE INDEX IF NOT EXISTS "rights_evidences_candidate_created_idx"
  ON "rights_evidences" ("candidate_id", "created_at" DESC);

-- 타입별 통계 (예: OWN_PHOTO 가 N건 — 자사 자산 archive 분석).
CREATE INDEX IF NOT EXISTS "rights_evidences_type_idx"
  ON "rights_evidences" ("type");

-- 사용자별 증빙 영속 조회 (의제 시드).
CREATE INDEX IF NOT EXISTS "rights_evidences_uploaded_by_idx"
  ON "rights_evidences" ("uploaded_by");
