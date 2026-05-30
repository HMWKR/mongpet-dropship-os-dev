-- ═══════════════════════════════════════════════════════════════════════════
-- P4-① price-sync 신선도 추적 컬럼 — sourcing_candidates
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-30  작성: ai-lead 김태훈 (P4 OS 신선도)
--
-- 배경 (도메인 적합성 감사 §4 #1 / §6.3 P0):
--   price-sync cron 이 빈 placeholder + 가격/재고 변동 추적 필드가 DB 에 전혀 없어,
--   petshop 이 받는 supplyPrice/재고가 소싱 1회 스냅샷에 고정 → "팔리는데 도매 품절"·역마진 광고집행.
--   본 컬럼 3종이 매시간 price-sync cron 의 변동 감지 baseline + 멱등 동기화를 가능케 한다.
--
-- 컬럼:
--   last_synced_supply_price : 직전 sync 공급가(KRW) — 변동률 계산 baseline. NULL = 미동기화.
--   price_history_hash       : 직전 sync 가격 이력 해시(sha256, evaluatePriceChange) — 변동 감지.
--   last_price_synced_at     : 마지막 동기화 시각 — cron orderBy(오래된 것 우선) + 신선도 모니터링.
--
-- 안전성: 전부 nullable additive (ADD COLUMN IF NOT EXISTS). 기존 row 영향 0(NULL = 미동기화).
--         CREATE INDEX IF NOT EXISTS — 멱등. 재실행 안전.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE sourcing_candidates
  ADD COLUMN IF NOT EXISTS last_synced_supply_price INTEGER,
  ADD COLUMN IF NOT EXISTS price_history_hash       VARCHAR(64),
  ADD COLUMN IF NOT EXISTS last_price_synced_at      TIMESTAMPTZ,
  -- P4-④ delisting: price-sync 시 도매처 상품 사라짐(PRODUCT_NOT_FOUND) 감지 시각. NULL=정상.
  ADD COLUMN IF NOT EXISTS delisted_at               TIMESTAMPTZ;

-- cron 픽업 hot path — watchlist candidate 를 last_price_synced_at 오름차순(NULL 우선)으로 조회.
--   부분 인덱스 불요(watchlist 여부는 1:1 조인) → 단순 정렬 인덱스로 오래된 것 우선 픽업 가속.
CREATE INDEX IF NOT EXISTS idx_sourcing_candidates_price_sync_order
  ON sourcing_candidates (last_price_synced_at ASC NULLS FIRST);

COMMENT ON COLUMN sourcing_candidates.last_synced_supply_price IS 'P4-① price-sync: 직전 동기화 공급가(KRW). 변동률 baseline. NULL=미동기화.';
COMMENT ON COLUMN sourcing_candidates.price_history_hash IS 'P4-① price-sync: 직전 동기화 가격 이력 해시(sha256). 변동 감지.';
COMMENT ON COLUMN sourcing_candidates.last_price_synced_at IS 'P4-① price-sync: 마지막 동기화 시각. cron orderBy + 신선도 모니터링.';
COMMENT ON COLUMN sourcing_candidates.delisted_at IS 'P4-④ delisting: 도매처 단종(PRODUCT_NOT_FOUND) 감지 시각. NULL=정상. petshop 판매 중단 신호.';
