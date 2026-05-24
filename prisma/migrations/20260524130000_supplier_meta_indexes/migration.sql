-- 2026-05-24 R11-2 P1-1/P1-2 — Candidate JSONB 공급자 메타 필터 인덱스 (송민호)
--
-- **목적**: candidates.ts 의 R11-2 신규 공급자 메타 필터 6종(supplierLocation/shippingDays/MOQ/verified/rating)
--          이 efficient 동작하도록 JSONB path 인덱스 부여. gap-analysis §5-B P1-1/P1-2 의 효율 기반.
--
-- **본 마이그레이션의 R10 인덱스와의 관계**:
--   R10 Phase 1(임채원 2026-05-24 `20260524120000_candidate_filter_indexes/migration.sql`) 의 인덱스 4종은
--   product->'categoryPath' / imageRightsStatus / descriptionRightsStatus / pricing.supplyPrice 한정.
--   본 마이그레이션은 supplierMeta.* 신규 필드 4종 (location/verified/shippingDays.min/minOrderQty) 추가.
--   두 SQL 의 인덱스 이름이 겹치지 않으므로 충돌 0.
--
-- **자기합리화 회피** (사용자 명세 명시): "공급자 메타는 P2" 패턴 차단. P1-1/P1-2 권장 즉시 인덱스 부여.
--   풀스캔 latency 폭주 위험 — supplierMeta 4 path 모두 빈번 필터 대상이므로 사전 인덱싱 필수.
--
-- **운영자 적용 절차** (R10 마이그레이션과 동일 채널 — manual SQL SSoT):
--   ① `supabase-mongpet` MCP `apply_migration` 으로 본 SQL 적용.
--   ② 적용 후 `EXPLAIN ANALYZE SELECT ... WHERE product->'supplierMeta'->>'supplierLocation' LIKE '한국%'`
--      으로 BitmapIndexScan 확인.
--   ③ candidates.ts listQuerySchema R11-2 신규 필터 자동 활용.
--
-- **인덱스 4종 명세** (gap-analysis §5-B 권장 그대로):
--   1. BTREE on (product->'supplierMeta'->>'supplierLocation')    — partial match (LIKE '한국%') 대비 BTREE
--   2. BTREE on (product->'supplierMeta'->>'supplierVerified')    — true/false 단일값 BTREE
--   3. BTREE on (product->'supplierMeta'->'shippingDays'->>'min')::int  — 배송 영업일 min 범위 비교
--   4. BTREE on (product->'supplierMeta'->>'minOrderQty')::int    — MOQ 범위 비교 (위탁/사입/대량 격리)
--
-- **인덱스에 포함 안 한 필드** (의도적 선택):
--   - supplierRating  : 후처리 필터 전용 (DB 조건 X) — 인덱스 추가하면 unused 비용. 후속 PR 의제.
--   - priceHistoryHash: 동등 매칭 빈도 낮음 (변경 추적용) — 인덱스 비효율.
--   - shippingDays.max: min 으로 충분 (대다수 쿼리는 min 기준 — 해외 직배 격리). max 별도 인덱스는 의제 보류.
--
-- **IF NOT EXISTS 채택**: 재실행 안전성 (R10 마이그레이션과 동일 패턴). 운영자가 두번 적용해도 멱등.

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 1. BTREE on (product->'supplierMeta'->>'supplierLocation')
-- ─────────────────────────────────────────────────────────────────────────────
-- supplierLocation 은 "한국/서울" / "한국/부산" / "China/Yiwu" 같은 string. BTREE 가 정확 매칭 + LIKE prefix
-- 검색 모두 효율 (Postgres 가 BTREE 를 LIKE 'prefix%' 에 활용). string_contains (LIKE '%term%') 는 BTREE
-- 미활용이나, candidates.ts 의 partial match 가 보통 국가 prefix("한국") 위주라 LIKE 'prefix%' 패턴이 주류.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_location_idx"
  ON "sourcing_candidates" ((("product"->'supplierMeta'->>'supplierLocation')));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 2. BTREE on (product->'supplierMeta'->>'supplierVerified')
-- ─────────────────────────────────────────────────────────────────────────────
-- supplierVerified 는 boolean(true/false) — text 형태로 저장된 JSONB 값을 BTREE 매칭.
-- 카디널리티 2 (true/false) 라 인덱스 효율 낮을 수 있으나, 다른 필터(rating/MOQ)와 AND 결합 시 첫 가드로 유효.
-- Postgres 옵티마이저가 단독 사용은 BitmapHeapScan 으로 fallback 가능 — 정상.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_verified_idx"
  ON "sourcing_candidates" ((("product"->'supplierMeta'->>'supplierVerified')));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 3. BTREE on ((product->'supplierMeta'->'shippingDays'->>'min')::int)
-- ─────────────────────────────────────────────────────────────────────────────
-- shippingDays.min 은 출고 영업일 최솟값(int) — 범위 비교(`>= 5` 해외 직배 격리) 효율.
-- ::int 캐스팅 expression index — 쿼리도 동일 캐스팅 필요. 사전식 정렬 함정(예: '14' < '5') 회피.
-- shippingDays.max 별도 인덱스는 의제 보류 (의제: candidates.ts 가 maxShippingDays 만으로 별도 쿼리하는 경우 거의 없음).
CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_shipping_days_min_idx"
  ON "sourcing_candidates" ((((("product"->'supplierMeta'->'shippingDays'->>'min'))::int)));

-- ─────────────────────────────────────────────────────────────────────────────
-- 인덱스 4. BTREE on ((product->'supplierMeta'->>'minOrderQty')::int)
-- ─────────────────────────────────────────────────────────────────────────────
-- minOrderQty 는 위탁(1) / 사입(10+) / 대량(50+) 분포 격리 핵심. 범위 비교(`>= 10` 사입+대량만) 효율.
-- ::int 캐스팅으로 사전식 정렬 함정 회피. supplyPrice 인덱스(R10 인덱스 4) 와 동일 패턴.
CREATE INDEX IF NOT EXISTS "sourcing_candidates_supplier_min_order_qty_idx"
  ON "sourcing_candidates" ((((("product"->'supplierMeta'->>'minOrderQty'))::int)));
