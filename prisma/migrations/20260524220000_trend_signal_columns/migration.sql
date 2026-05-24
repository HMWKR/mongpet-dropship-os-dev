-- R18-3 P2-9 TrendSignal 영속 활성화 (송민호, 2026-05-24)
--
-- 배경:
--   - R11-4 김태훈 trends mock 어댑터 활성화 후 sourcing.ts enrichment 경로에서 TrendResult 반환.
--   - 기존 TrendSignal 모델은 keyword/score/source 만 — monthly/momentum/seasonality/nextPeakMonth 손실.
--   - 이서현 R17-3 권고: 5 컬럼 추가 + sourcing.ts 영속 활성화.
--
-- 운영 적용 — supabase-mongpet MCP `apply_migration` 채널 위임 (Prisma migrate dev 미실행).
--
-- 변경:
--   1. trend_signals 신규 컬럼 5종 (모두 NULLABLE — 기존 row 회귀 안전):
--      - monthly           JsonB   (월별 검색량 12개월)
--      - momentum          Float   (모멘텀 0~1)
--      - seasonality_score Float   (시즌성 0~1)
--      - next_peak_month   VARCHAR (다음 피크 진입 "YYYY-MM-DD")
--      - peak_months       JsonB   (피크 월 배열)
--
-- 멱등성: IF NOT EXISTS 패턴 — 재실행 안전.

-- ─── 신규 컬럼 5종 ────────────────────────────────────────────────────────
ALTER TABLE "trend_signals"
  ADD COLUMN IF NOT EXISTS "monthly"            jsonb;

ALTER TABLE "trend_signals"
  ADD COLUMN IF NOT EXISTS "momentum"           double precision;

ALTER TABLE "trend_signals"
  ADD COLUMN IF NOT EXISTS "seasonality_score"  double precision;

ALTER TABLE "trend_signals"
  ADD COLUMN IF NOT EXISTS "next_peak_month"    varchar(20);

ALTER TABLE "trend_signals"
  ADD COLUMN IF NOT EXISTS "peak_months"        jsonb;

-- 인덱스 의제 (별 PR):
--   - seasonality_score 범위 필터 (>= 0.5 시즌성 강한 후보 격리) — 후속 의제.
--   - next_peak_month 시계열 정렬 (다음 피크 임박 후보 큐레이션) — 후속 의제.
-- 본 PR 은 컬럼 추가 + 영속만. 인덱스는 사용 빈도 확인 후 별 PR.
