-- 2026-05-24 R10 Phase 1 — Candidate JSONB 필터 인덱스 (임채원)
--
-- **목적**: candidates.ts 의 P0 필터(권리 메타·카테고리·가격 범위)가 efficient 동작하도록 JSONB 필드에
--          인덱스 부여. 본 PR(R10 Phase 1)의 사용자 명세 "상세설명 이미지 사용 여부의 사용허용이 되어 있는
--          것들로만으로도 볼 수 있는 필터" + 후속 송민호 listQuerySchema 16필드 확장의 효율 기반.
--
-- **인덱스 전략 결정 근거** (be-insights 발견 6 — JSONB 옵션 채택 시 명시한 "승격 트리거" 충족):
--   - 인사이트 누적 "SkuAdEligibility Gate 통합 시 UNCLEAR 후보 list/필터 쿼리 도입 → 인덱스 필요 →
--     옵션 A 마이그레이션 별도 PR" 의 별도 PR 이 본 작업. 명시 컬럼화는 36 모델 마이그레이션 폭이 크므로
--     JSONB 인덱싱으로 비용 분산.
--
-- **자기합리화 회피** (사용자 명세 명시): "JSONB 인덱스 없어도 OK" 패턴 차단. 모든 P0 필터에 인덱스 부여.
--   풀스캔(seq scan) 은 후보 누적(현 ~5건/run × 다수 run)에 따라 latency 폭주 위험 — 사전 인덱싱이 안전.
--
-- **운영자 적용 절차** (Prisma migrate dev 실행 금지 — 본 SQL 만 생성):
--   ① Supabase 운영자가 본 SQL 을 `supabase-mongpet` MCP `apply_migration` 으로 직접 적용
--      (refresh_tokens manual SQL 과 동일 채널 — be-insights 발견 5 정합).
--   ② 적용 후 `prisma db pull` 로 schema 정합 검증 (인덱스는 schema.prisma 에는 명시 안 됨 — Prisma 가
--      JSONB 표현식 인덱스 미지원이므로 manual SQL SSoT).
--   ③ candidates.ts 에 listQuerySchema 확장 PR 머지 (송민호) 시 본 인덱스 활용 자동.
--
-- **인덱스 5종 명세**:
--   1. GIN on product->'categoryPath'                              — categoryPath 다중 필터 (DOG/APPAREL/* 등)
--   2. BTREE on (product->>'imageRightsStatus')                    — 이미지 권리 단일 enum 필터
--   3. BTREE on (product->>'descriptionRightsStatus')              — 상세설명 권리 단일 enum 필터 (R10 신규)
--   4. BTREE on ((pricing->>'supplyPrice')::int)                   — 가격 범위 필터 (BETWEEN min AND max)
--   5. OpportunityScore.score DESC — schema 에 이미 @@index([score(sort: Desc)]) 존재(라인 464) → 중복 회피
--
-- **참고 — schema 의 기존 인덱스 (중복 회피 단언)**:
--   - sourcing_candidates: @@index([runId, status]) / @@index([status, createdAt(sort: Desc)])
--   - opportunity_scores : @@index([score(sort: Desc)]) ← 본 SQL 에서 생성 X (Prisma 가 이미 관리)
--
-- **IF NOT EXISTS 채택**: 재실행 안전성(refresh_tokens manual SQL 과 동일 패턴). 운영자가 두번 적용해도 멱등.

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 1. GIN on product->'categoryPath'
-- ─────────────────────────────────────────────────────────────────────────────
-- categoryPath 는 ['DOG','APPAREL','WINTER'] 같은 string[] JSONB array. GIN 이 array containment
-- (`product->'categoryPath' @> '["DOG"]'`) 와 부분 매치를 O(log n) 으로 처리. BTREE 는 array 대상 부적합.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_category_path_gin"
  ON "sourcing_candidates" USING GIN (("product"->'categoryPath'));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 2. BTREE on (product->>'imageRightsStatus')
-- ─────────────────────────────────────────────────────────────────────────────
-- imageRightsStatus 는 단일 enum 값(CLEAR/UNCLEAR/UNKNOWN) — BTREE expression index 가 적합.
-- 18 lock #4 게이트 통합 후 UNCLEAR 후보 list 쿼리(`WHERE product->>'imageRightsStatus' = 'UNCLEAR'`) 효율.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_image_rights_status_idx"
  ON "sourcing_candidates" ((("product"->>'imageRightsStatus')));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 3. BTREE on (product->>'descriptionRightsStatus') — R10 Phase 1 신규
-- ─────────────────────────────────────────────────────────────────────────────
-- descriptionRightsStatus 는 R10 Phase 1 신규 필드 (사용자 명세 "상세설명 사용허용 필터").
-- imageRightsStatus 와 별도 차원이라 별도 인덱스 필수. 단일 enum 값이라 BTREE 적합.
-- 사용 예: GET /api/candidates?descriptionRightsStatus=CLEAR → 운영자가 상세설명 권리 명확한 후보만 격리.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_product_description_rights_status_idx"
  ON "sourcing_candidates" ((("product"->>'descriptionRightsStatus')));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 4. BTREE on ((pricing->>'supplyPrice')::int)
-- ─────────────────────────────────────────────────────────────────────────────
-- supplyPrice 는 도매가(int) — 가격 범위 필터(`BETWEEN minSupplyPrice AND maxSupplyPrice`) 효율.
-- ::int 캐스팅 expression index — 쿼리도 동일 캐스팅 필요(`(pricing->>'supplyPrice')::int BETWEEN 1000 AND 5000`).
-- text 비교가 아니라 정수 비교라 사전식 정렬 함정(1000 < 200) 회피.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_pricing_supply_price_idx"
  ON "sourcing_candidates" ((((("pricing"->>'supplyPrice'))::int)));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 5. OpportunityScore.score DESC — schema 의 @@index 와 중복 회피
-- ─────────────────────────────────────────────────────────────────────────────
-- prisma/schema.prisma 의 OpportunityScore 모델 line 464 에 이미 @@index([score(sort: Desc)]) 존재.
-- Prisma 가 마이그레이션 시 자동으로 `opportunity_scores_score_idx` 생성하므로 본 SQL 에서 중복 생성 X.
-- 운영자 참고: 이미 인덱스 정합 — 추가 작업 불요.
--
-- (의도적으로 CREATE 문 생략 — schema SSoT 우선)
