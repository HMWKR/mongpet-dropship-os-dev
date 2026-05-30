-- ═══════════════════════════════════════════════════════════════════════════
-- guard_results workspace_id 비정규화 백필 + RLS 정책 (다형 모델 해소)
-- ═══════════════════════════════════════════════════════════════════════════
-- 신설일: 2026-05-31  작성: be-lead 김동현 (RLS 전수 §C 의 마지막 미커버 모델)
-- 선행: 2026-05-31-rls-policies-full.sql (guard_results 를 §SYS 로 두었던 것을 본 파일이 *정책 대상*으로 승격)
--
-- 배경: guard_results 는 다형(target_type + target_id, FK 0)이라 EXISTS 경로를 직접 못 짠다.
--   그러나 실측상 작성 지점은 server/src/routes/creative.ts:253 QA 엔드포인트 단 1곳이며
--   target_type 은 항상 'creative_asset' (prod 데이터 490건 전수 confirm). 따라서 workspace 는
--   creative_assets → creative_briefs.workspace_id 로 *추론 가능* → 비정규화 컬럼으로 영속한다.
--   (런북 §1-C 가 "추론 불가" 로 deferred 했으나, 단일 target_type 실측으로 추론 경로 확정.)
--
-- in-tx 검증(2026-05-31, prod 무흔적): 백필 정확(null=0, A→WS_A, B→WS_B) / 정책 격리(visible=1,
--   wsB_leak=0) / WITH CHECK 크로스테넌트 write 차단(42501). 3/3 PASS.
--
-- ⚠️⚠️ production 직접 적용 금지 — 아티팩트. 아래 [코디네이션] 3종을 *동시에* 적용해야 정합. ⚠️⚠️
--
-- [코디네이션] 본 SQL 단독 적용은 불충분 — cutover 시 아래를 함께 반영:
--   (1) 본 SQL: ADD COLUMN + 백필 + 정책.
--   (2) prisma/schema.prisma  GuardResult 모델에 필드 추가:
--         workspaceId String  @map("workspace_id") @db.Uuid
--         (+ @@index([workspaceId]) / workspace 관계는 비정규화라 FK 관계 선택)
--       ⚠️ schema 편집만 — `npx prisma generate` 만 허용(validate/db pull 금지, R21-1 정책).
--   (3) server/src/routes/creative.ts:253 guardResult.createMany data 에 write 경로 주입:
--         workspaceId: request.authUser!.workspaceId,
--       (asset 은 :217 에서 brief.workspaceId = authUser.workspaceId 로 SEC-01 검증됨 → 정합.)
--   (1)~(3) 미동시 적용 시: 컬럼만 있고 write 주입 없으면 신규 guard 의 workspace_id = NULL →
--     앱 롤에서 default-deny(자기 guard 안 보임). 반드시 동시.
-- ═══════════════════════════════════════════════════════════════════════════


-- [1] 컬럼 추가 (nullable — 백필 + write 주입 안정화 후 NOT NULL 승격은 별도 단계)
ALTER TABLE guard_results ADD COLUMN IF NOT EXISTS workspace_id UUID;

-- [2] 백필 — target_type='creative_asset' → creative_assets → creative_briefs.workspace_id
--   (현재 유일 target_type. 향후 타입 추가 시 각 타입별 UPDATE 블록 추가.)
UPDATE guard_results g
SET workspace_id = b.workspace_id
FROM creative_assets a
JOIN creative_briefs b ON b.id = a.brief_id
WHERE a.id = g.target_id
  AND g.target_type = 'creative_asset'
  AND g.workspace_id IS NULL;

-- [2-검증] 백필 후 NULL 잔존 확인 (creative_asset 인데 못 채운 행 = 고아 target_id).
--   아래 SELECT 가 0 이 아니면 고아 데이터 — 조사 후 진행. (run 시 운영자 확인용.)
-- SELECT count(*) AS orphan_guard_results FROM guard_results WHERE target_type='creative_asset' AND workspace_id IS NULL;

-- [3] FK + 인덱스 (무결성 + 정책 EXISTS 미사용이라 직접 컬럼 인덱스로 성능 확보)
--   ⚠️ FK 는 백필 후 추가(기존 행 위반 방지). NULL 허용이라 ON DELETE 정책은 workspaces 기준.
ALTER TABLE guard_results
  ADD CONSTRAINT guard_results_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS guard_results_workspace_id_idx ON guard_results(workspace_id);

-- [4] 정책 (직접-컬럼, 백필 완료 후). 본 정책으로 guard_results 가 §SYS → 정책 대상 승격.
ALTER TABLE guard_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ws_isolation ON guard_results;
CREATE POLICY ws_isolation ON guard_results
  USING (workspace_id = current_setting('app.workspace_id', true)::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id', true)::uuid);

-- [5] (선택, 안정화 후) write 주입 배포 + orphan 0 확인 후 NOT NULL 승격:
-- ALTER TABLE guard_results ALTER COLUMN workspace_id SET NOT NULL;


-- ───────────────────────────────────────────────────────────────────────────
-- [대안 — zero-code interim] 비정규화 없이 EXISTS 정책 (코드/백필 불요, 단일 target_type 전제)
--   write 경로 주입·schema 변경이 부담스러운 경우의 임시안. target_type='creative_asset' 만 격리,
--   타 타입(미래)은 default-deny. 단일 target_type 실측 하에서는 위 [1]~[4] 와 동등 격리.
-- DROP POLICY IF EXISTS ws_isolation ON guard_results;
-- CREATE POLICY ws_isolation ON guard_results
--   USING (
--     guard_results.target_type = 'creative_asset' AND EXISTS (
--       SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id
--       WHERE a.id = guard_results.target_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid
--     )
--   )
--   WITH CHECK (
--     guard_results.target_type = 'creative_asset' AND EXISTS (
--       SELECT 1 FROM creative_assets a JOIN creative_briefs b ON b.id = a.brief_id
--       WHERE a.id = guard_results.target_id AND b.workspace_id = current_setting('app.workspace_id', true)::uuid
--     )
--   );
--   ⚠️ EXISTS 경유라 creative_assets/creative_briefs 정책 동반 필수(F-1 캐스케이드 동일 주의).
--      비정규화([1]~[4])가 장기-최적(런북 §C 권장) — 본 대안은 긴급/저비용 경로.

-- 롤백: DROP POLICY ws_isolation ON guard_results; ALTER TABLE guard_results DROP CONSTRAINT
--   guard_results_workspace_id_fkey; DROP INDEX guard_results_workspace_id_idx;
--   ALTER TABLE guard_results DROP COLUMN workspace_id;  (RLS ENABLE 은 선행 마이그 소관 — 보존)
