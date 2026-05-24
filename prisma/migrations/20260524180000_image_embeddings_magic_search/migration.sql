-- 2026-05-24 R13-3 NEW-7 — 이미지 Magic Search 임베딩 테이블 (이준혁)
--
-- **목적**: CLIP(또는 동등) 모델이 산출한 이미지 임베딩을 영속하여 역검색·유사도 매칭 가능하게 한다.
--          펫 의류 cross-platform 동일 상품 매칭 (도매매 후드 ↔ 오너클랜 후드) + 광고 spy 이미지 매칭.
--
-- **MVP 정책** (자기합리화 회피):
--   "pgvector 없으면 의미 없으니 P2" 같은 합리화 차단. MVP 는 JSONB Float[] 로 출발 + Mock 어댑터 완비.
--   in-memory cosine similarity 로 N < 1,000 까지는 충분 — 그 이상 규모에서만 pgvector 마이그레이션 필요.
--
-- **별 PR 의제 — pgvector 활성화 (`docs/integration/image-magic-search.md` 참조)**:
--   ① Supabase 에서 `CREATE EXTENSION IF NOT EXISTS vector;` 호출 가능 여부 검증.
--      (Supabase Free/Pro 플랜 모두 pgvector 지원, 단 대시보드의 Database > Extensions 에서 활성화 토글)
--   ② `ALTER TABLE image_embeddings ALTER COLUMN embedding TYPE vector(512) USING embedding::text::vector;`
--   ③ `CREATE INDEX image_embeddings_embedding_idx ON image_embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);`
--   ④ ImageSearchService 가 SQL `<=> 연산자(cosine distance)` 로 자동 전환 — 인터페이스 변경 0.
--
-- **인덱스 정책**:
--   1. UNIQUE (target_type, target_id, image_url) — 동일 대상의 동일 이미지 재임베딩 멱등성.
--   2. BTREE (workspace_id)                       — workspace 격리 (SEC-01 정합).
--   3. BTREE (target_type)                        — scope 필터 ('candidate'/'external_ad'/'market_match') 빠른 분리.
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10/R11 마이그레이션과 동일 패턴).

-- ─────────────────────────────────────────────────────────────────────────────
-- 테이블: image_embeddings
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "image_embeddings" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id"  UUID NOT NULL,
  "target_type"   VARCHAR(50) NOT NULL,
  "target_id"     UUID NOT NULL,
  "image_url"     VARCHAR(1000) NOT NULL,
  -- MVP: JSONB Float[] (예: [0.123, -0.456, ...]). 별 PR 에서 vector(512) 로 마이그레이션.
  "embedding"     JSONB NOT NULL,
  "model"         VARCHAR(100) NOT NULL,
  "created_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "image_embeddings_pkey" PRIMARY KEY ("id")
);

-- 멱등성 unique — 같은 (target, image) 재임베딩 시 단일 행 유지.
CREATE UNIQUE INDEX IF NOT EXISTS "image_embeddings_target_image_unique_idx"
  ON "image_embeddings" ("target_type", "target_id", "image_url");

-- workspace 격리 검색 (SEC-01).
CREATE INDEX IF NOT EXISTS "image_embeddings_workspace_id_idx"
  ON "image_embeddings" ("workspace_id");

-- scope 필터 ('candidate'/'external_ad'/'market_match') 빠른 분리.
CREATE INDEX IF NOT EXISTS "image_embeddings_target_type_idx"
  ON "image_embeddings" ("target_type");

-- ─────────────────────────────────────────────────────────────────────────────
-- 별 PR 절차 (현 PR 에서는 *주석으로 보존* — 운영자가 별도 PR 에서 활성화):
-- ─────────────────────────────────────────────────────────────────────────────
-- 1) pgvector 확장 활성화 (Supabase 대시보드 또는 SQL):
--    CREATE EXTENSION IF NOT EXISTS vector;
--
-- 2) embedding 컬럼을 JSONB → vector(512) 로 마이그레이션:
--    ALTER TABLE image_embeddings
--      ALTER COLUMN embedding TYPE vector(512)
--      USING embedding::text::vector;
--
-- 3) cosine similarity 인덱스 (ivfflat):
--    CREATE INDEX IF NOT EXISTS image_embeddings_embedding_idx
--      ON image_embeddings
--      USING ivfflat (embedding vector_cosine_ops)
--      WITH (lists = 100);
--
-- 4) ImageSearchService 가 SQL `ORDER BY embedding <=> $1 LIMIT $topK` 로 자동 전환.
--    (현재는 in-memory cosine — 함수 인터페이스 동일, 백엔드 구현만 swap.)
