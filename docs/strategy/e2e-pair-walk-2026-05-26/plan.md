# CIG OS — 종단간 페어 walk 결함 처리 계획 (2026-05-26)

> **출처**: `petshop/docs/strategy/e2e-pair-walk-2026-05-26-defects.md` (사장 + Claude chrome MCP 페어 walk 결과)
> **범위**: CIG OS (`mongpet-dropship-os-dev`) 측 27건 결함. petshop 측 9건은 본 plan 범위 밖.
> **목표**: LAUNCH 차단 매트릭스 해소 → 종단간 재진정 가능 상태 도달.

---

## Context

페어 walk에서 8 step 종단간 검증 중 **Step 4-8이 LAUNCH 차단**됨. 근본 원인은 CIG OS 측 CRITICAL 3건:

1. **adapter 옵션 fetch 0건** (D-Z-CIG-055) — 81/81 모든 candidate가 `options: []` 로 회수. petshop의 APPAREL 카테고리는 옵션 1+개 의무 schema이므로 **모든 SKU import reject** → ProductDraft 0건 → Step 5-8 진입 불가.
2. **idempotency 영구 cache** (D-Z-CIG-051) — supplier 상태 변경(PENDING→ACTIVE) 후 재시도 시 이전 캐시 반환으로 재처리 차단. 운영자가 결함 fix 후 새 candidate 회수를 반복해야 함.
3. **Toast vs BE response 정합 안 됨** (D-Z-CIG-040/047/050) — Toast "Draft 생성 요청 완료" 노출되지만 실제 export_jobs 표는 "dry-run 실패" + petshop 도달 0건. silent fail.

본 plan은 위 3건(Z-1/Z-2/Z-3) **CRITICAL**을 우선 fix 하고, HIGH 8건(Z-4~Z-11)을 같은 사이클에 묶어 처리한다. MEDIUM 9건/LOW 4건은 별도 후속 PR.

---

## 결함 → 작업 매핑 매트릭스

### CRITICAL (LAUNCH 차단) — 본 사이클 우선

| Z# | 결함 | 핵심 파일 | 작업 요약 |
|:-:|---|---|---|
| **Z-1** | D-Z-CIG-055 adapter 옵션 fetch 0건 | `server/src/lib/wholesale/ownerclan.ts:135-177` (`ITEMS_QUERY`/`ITEM_QUERY`) + `:391-398` (`mapItemToProduct`) · `server/src/lib/wholesale/domeggook.ts` 동일 영역 | GraphQL query에 `options { ... optionAttributes { name value } price quantity }` 추가 + introspect-ownerclan.ts 로 Option type schema 사전 회수 + 매핑 검증 |
| **Z-2** | D-Z-CIG-051 idempotency 영구 cache | `server/src/routes/connector.ts:249-275` · `prisma/schema.prisma` ExportJob | (a) `idempotencyKey` 에 timestamp 윈도우(시간) 포함 또는 (b) ExportJob에 `expireAt` 필드 추가 + 1시간 TTL + supplier 상태 변경 시 관련 cache invalidate hook |
| **Z-3** | D-Z-CIG-040/047/050 Toast vs result 불일치 | `src/app/(protected)/connector/page.tsx:63-77` · `src/hooks/use-connector.ts` · `src/components/candidates/*` | Toast가 BE `result.items[*].status` 매트릭스 검증 — DRAFTED 만 success, DRY_RUN_FAILED/PARTIAL 시 destructive variant + 실패 사유 노출 |

### HIGH — 본 사이클 우선

| Z# | 결함 | 핵심 파일 | 작업 요약 |
|:-:|---|---|---|
| Z-4 | D-Z-CIG-046 candidate detail platform 표시 부재 | `src/app/(protected)/candidates/[id]/page.tsx` | platform 배지 추가 (OWNERCLAN/DOMEGGOOK/DOMEME), 헤더 영역 |
| Z-5 | D-Z-CIG-028 `?sourcingRunId=...` query 무시 | `src/app/(protected)/candidates/page.tsx` · `src/components/candidates/filter-bar.tsx` | URL query 파라미터 → 필터 초기값 적용 + BE `/api/candidates?runId=...` 정합 확인 |
| Z-6 | D-Z-CIG-045 도매매 only 결과에 오너클랜 SKU 혼재 | `server/src/routes/sourcing.ts` · `server/src/lib/wholesale/multi-supplier.ts` | sourceType filter 강제 — `WholesaleSkuSnapshot.platform` 와 `SourcingRun.platforms` 정합 검증 + test fixture 추가 |
| Z-7 | D-Z-CIG-029 모든 후보 "이미지 미확인 / 카피 미확인" | `server/src/lib/cv/watermark-auto-detect.ts` · `server/src/routes/candidates.ts` | 권리 자동 확인 hook — sourcing run 종료 시 watermark detect + 권리 메타 기록 (현재 수동만) |
| Z-8 | D-Z-CIG-053 오너클랜 URL errorPage 404 | `server/src/lib/wholesale/ownerclan.ts:378` `sourceUrl` 빌드 | 실제 오너클랜 URL 형식 정정 — `https://ownerclan.com/V2/product/item.html?prodCode=` 가 실제 유효한지 검증 후 정정 (현재 errorPage.php 리다이렉트 가능성) |
| Z-9 | D-Z-CIG-048 Connector 실패 row 상세 사유 진입 부재 | `src/app/(protected)/connector/page.tsx:122-140` · BE `/api/export/jobs/:id` 정합 | 실패 row 클릭 시 모달 또는 detail 페이지 → `exportPackage` JSON + 실패 사유 텍스트 노출 |
| Z-10 | D-Z-CIG-016 목표 마진율 input 소싱 단계 부적합 | `src/app/(protected)/sourcing/new-run-form.tsx` · `src/app/(protected)/candidates/page.tsx` | 마진율 input을 sourcing 폼에서 제거 → candidates 페이지 필터/검토 영역으로 이동 (판매 시점 결정) |
| Z-11 | D-Z-CIG-017b 카테고리 경로 input 자체 부적합 | `src/app/(protected)/sourcing/new-run-form.tsx` | 자유 입력 → 플랫폼별 dropdown (도매매/오너클랜 카테고리 enum 분리) 또는 자동 분류 |

### MEDIUM/LOW — 본 사이클 범위 밖 (별도 PR)

| Z# | 결함 | 후속 PR 책임 |
|:-:|---|---|
| Z-15 | sidebar 24 메뉴 카테고리 그룹 (D-Z-CIG-006) | UX 개선 PR |
| Z-16 | h1/h2 hierarchy + a11y (D-Z-CIG-009/033) | a11y PR |
| Z-17 | aria-label row context (D-Z-CIG-012) | a11y PR |
| Z-18 | ESC modal 닫기 (D-Z-CIG-038) | a11y PR |
| Z-19 | 결과 개수/정렬/품절/이미지 필터 (D-Z-CIG-020~023) | sourcing UX PR |
| Z-20 | sourcing 진행 polling/refresh (D-Z-CIG-026/027) | sourcing UX PR |
| Z-21 | dev 메타 운영자 노출 (D-Z-CIG-010/035) | UX 정제 PR |
| Z-22 | CIG OS 세션 만료 시간 ↑ (D-Z-CIG-042) | auth PR (petshop A-2 정합 후) |
| Z-23 | 영어+한국어 mix (D-Z-CIG-008) | i18n PR |
| Z-25/27/28/29 | 검색 매칭, 가격 단위, validation 등 | quick wins PR |

---

## Phase 1 — CRITICAL fix (Z-1/Z-2/Z-3)

### Step 1.1 — Z-1 adapter 옵션 fetch fix

**근본 원인 (검증됨)**:
- `server/src/lib/wholesale/ownerclan.ts:135-155` `ITEMS_QUERY` GraphQL에 `options` 필드 부재
- 동 파일 `:161-177` `ITEM_QUERY` 도 동일 부재
- 동 파일 `:391-398` `mapItemToProduct` 는 `item.options` 매핑하지만 query에서 안 받으니 항상 `undefined` → `[]` 빈 배열

**진행 절차**:
1. `server/scripts/introspect-ownerclan.ts` 실행으로 오너클랜 GraphQL `Option` type schema 회수 (sandbox 인증 후). 사장 .env에 `WHOLESALE_OWNERCLAN_*` credentials 영속 확인.
2. `ITEMS_QUERY`/`ITEM_QUERY` 에 `options { price quantity optionAttributes { name value } }` 추가. 실 schema 정합 시 필드명 미세 조정.
3. `mapItemToProduct` 의 옵션 매핑 검증 — 색상/사이즈 추출 로직(`optionAttributes.find(a => a.name === '색상'...)`) 이 실 응답 키 이름과 일치하는지 sandbox 응답 1건 capture 로 확정.
4. `server/src/lib/wholesale/domeggook.ts` 도 동일 영역 점검 — Open API 응답 구조에서 옵션(`options` / `variants`) 필드 매핑 확인 후 fix.
5. 테스트 fixture (`server/src/test/lib/wholesale-factory.test.ts` 또는 신규) — 옵션 1+개 candidate 정합 검증.

**검증**:
- sandbox sourcing run 실행 → candidate 1건 검토 → `options.length >= 1` 확인 (chrome MCP로 라이브 회수).
- Connector dry-run → petshop APPAREL schema 통과 확인.

### Step 1.2 — Z-2 idempotency TTL + invalidate

**근본 원인 (검증됨)**:
- `server/src/routes/connector.ts:249-252` `idempotencyKey` = `sha256(sorted candidateIds)` — 시간/supplier 상태 차원 0
- `:260` upsert는 동일 key 재사용 → 영구 cache
- ExportJob 모델에 expireAt 부재

**진행 절차** (옵션 평가 — 사용자 결정 의제):
- **옵션 A** (단순): `idempotencyKey` 생성 시 timestamp 윈도우 추가 — `sha256(sorted candidateIds + Math.floor(Date.now() / 3600_000))` (1시간 윈도우). 시간 기반 자동 invalidate.
- **옵션 B** (정공법): ExportJob 모델에 `expireAt DateTime?` 컬럼 + 마이그레이션 SQL. create-draft 진입 시 `expireAt < now()` cache는 무시. supplier 상태 변경 webhook 또는 명시적 invalidate API 추가.
- **권장**: 옵션 B (마이그레이션 1건). 마이그레이션은 `prisma/migrations/manual/2026-05-26-export-job-expire-at.sql` 신규 + `supabase-mongpet` MCP `apply_migration` 으로 적용 (Prisma validate 금지 정책 R21-1 정합).

**진행 절차 공통**:
1. supplier 상태 검증 — `create-draft` 진입 시 각 candidate의 `WholesaleSkuSnapshot.platform` → 해당 supplier ACTIVE 여부 사전 검증. PENDING 시 명확한 에러 반환 (현재는 petshop 측이 거절).
2. supplier 상태 변경 hook — petshop 측 supplier ACTIVE 전환 webhook 또는 운영자 수동 invalidate 버튼(FE 신규).

**검증**:
- candidate 1건 → dry-run/create-draft FAILED → supplier ACTIVE 전환 → 동일 candidate 재시도 → cache 무시 + 재처리 정합 확인.
- 단위 테스트: `server/src/test/routes/connector.test.ts` 에 TTL/invalidate 케이스 추가.

### Step 1.3 — Z-3 Toast vs BE result 정합

**근본 원인 (검증됨)**:
- `src/app/(protected)/connector/page.tsx:73-77` `createDraft.isSuccess` 만 보고 `data.items[*].status` 미검증
- BE 가 201 + `result.items: [{status: 'DRY_RUN_FAILED', ...}]` 반환해도 FE 는 "Draft 생성 요청 완료" 노출

**진행 절차**:
1. `src/hooks/use-connector.ts` mutation 응답 타입 정정 — `result.items[*].status` 가 `DRAFTED | DRY_RUN_FAILED` 매트릭스 명시.
2. `connector/page.tsx:73-77` 의 success 분기를 result 매트릭스 기반으로 분해:
   - 모두 DRAFTED → green success Toast
   - 일부 DRAFTED + 일부 FAILED → amber warning Toast + 실패 candidate ID 목록 노출
   - 모두 FAILED → red destructive Toast + 첫 실패 사유 노출
3. 동일 패턴을 `src/components/candidates/*` (Connector 호출 위치 전부 — alternative-suppliers-modal.tsx 등) 검토 후 정합.
4. `src/components/ui/status-badge.tsx` 영역 — DRY_RUN_FAILED 시 destructive variant 표시 확인.

**검증**:
- chrome MCP로 candidate 1건 강제 실패 시나리오 (옵션 0건 candidate 사용) → Toast 색상/문구가 실제 상태와 정합 확인.

---

## Phase 2 — HIGH fix (Z-4~Z-11)

### Z-4 candidate detail platform 표시
- `src/app/(protected)/candidates/[id]/page.tsx` 헤더 영역에 platform 배지 추가. `candidate.snapshot.platform` 값 (`DOMEME`/`OWNERCLAN`/`DOMEGGOOK`) 표시.
- 색상 매트릭스: 도매매 blue / 오너클랜 emerald / 도매꾹 amber.

### Z-5 sourcingRunId query filter
- `src/app/(protected)/candidates/page.tsx` — `useSearchParams` 로 `?sourcingRunId=` 회수 → FilterBar 초기값 + BE `GET /api/candidates?runId=` 호출.
- BE `server/src/routes/candidates.ts` 에 `runId` 쿼리 파라미터 처리 확인 (없으면 추가).

### Z-6 sourcing platform filter 강제
- `server/src/routes/sourcing.ts` — `SourcingRun.platforms` 배열과 어댑터 호출 매트릭스 정합 검증. multi-supplier.ts 의 fan-out 로직 점검.
- 테스트 fixture로 "DOMEME only" 검증 추가.

### Z-7 권리 자동 확인 hook
- `server/src/lib/cv/watermark-auto-detect.ts` 가 sourcing run 종료 시 자동 호출되는지 확인. 미호출이면 hook 등록.
- candidates list UI 에 권리 상태 (CLEAR/UNCLEAR/UNKNOWN) 배지 노출 — 현재 "미확인" 모호 텍스트 정정.

### Z-8 오너클랜 sourceUrl 형식 정정
- `server/src/lib/wholesale/ownerclan.ts:378` `https://ownerclan.com/V2/product/item.html?prodCode=` 형식이 실 유효한지 sandbox 응답 검증 또는 공식 docs 재확인.
- 무효 시 정정 (예: `https://ownerclan.com/item/{key}` 등 실 URL 패턴).

### Z-9 Connector 실패 row drill-down
- `src/app/(protected)/connector/page.tsx:122-140` 표 row 에 onClick 핸들러 + 모달 또는 `/connector/[jobId]` 신규 라우트.
- 모달/페이지에서 `exportPackage` JSON + dry-run 실패 사유 표시.

### Z-10 마진율 input 이동
- `src/app/(protected)/sourcing/new-run-form.tsx` 에서 `marginPct` field 제거 + Zod schema 정리.
- `src/app/(protected)/candidates/page.tsx` 필터 또는 candidate detail 마진 시뮬레이션 영역으로 이동 (이미 마진 시뮬레이션 ✅ 영역 존재).

### Z-11 카테고리 경로 dropdown
- `src/app/(protected)/sourcing/new-run-form.tsx` 카테고리 input 영역 — 플랫폼별 enum dropdown 또는 자동 분류 (현재 자유 텍스트).
- 도매매/오너클랜 카테고리 enum 사전 회수 — adapter introspection 추가 가능.

---

## Phase 3 (선택) — MEDIUM/LOW

본 사이클 범위 밖이므로 별도 PR 의제로만 등재. Phase 1-2 완료 후 종단간 재진정 walk 통과 시 별도 세션에서 진행.

---

## 검증 (Verification)

### 단계별 검증

| Phase | 검증 방식 | 합격 기준 |
|:-:|---|---|
| Z-1 | (a) sandbox sourcing run 1건 → candidate options.length ≥ 1 확인 / (b) `server/src/test/lib/wholesale-factory.test.ts` 옵션 매핑 테스트 통과 | 81/81 candidate 옵션 1+개 영속 |
| Z-2 | chrome MCP — candidate FAILED → supplier ACTIVE 전환 → 재시도 정합 / 단위 테스트 | TTL 1시간 후 cache 무시 + 즉시 invalidate hook 작동 |
| Z-3 | chrome MCP — 옵션 0건 candidate (Z-1 fix 전 시드) → Toast 색상/문구 정합 | DRY_RUN_FAILED 시 destructive Toast + 실패 사유 |
| Z-4~Z-11 | chrome MCP — candidates/detail/connector 페이지 라이브 검증 | 각 결함 시나리오 재현 0건 |

### 종단간 재진정 walk (Phase 1-2 완료 후)

페어 walk 8 step 재진정:
1. CIG OS 로그인 ✅ (사장 환경 정합)
2. sourcing run (도매매+오너클랜) → 옵션 1+개 candidate 회수 ✅ (Z-1)
3. Connector dry-run → PASS ✅ + Toast 정합 (Z-3)
4. Connector create-draft → petshop ProductDraft 생성 ✅ (Z-1 + Z-2)
5-8. petshop 측 K-10-D / K-11 / 카탈로그 / 결제 — petshop 책임

### 라이브 검증 도구

`mcp__claude-in-chrome__*` 우선 (글로벌 rule R-rigor §1). Playwright fallback only.

### 영속 산물

- `docs/strategy/e2e-pair-walk-2026-05-26/` 폴더에 본 plan + 진행 로그
- 본 사이클 fix 별 commit (Z-1 / Z-2 / Z-3 / HIGH 묶음 — 의제 단위 분리 권장)
- 인사이트: `docs/domain-knowledge/be-insights.md` (Z-1/Z-2/Z-6) + `fe-insights.md` (Z-3/Z-4/Z-5/Z-9/Z-10/Z-11) + `ai-insights.md` (Z-7)

---

## Out of Scope

- **petshop 측 9건** (D-Z-PETSHOP-001~009) — 본 프로젝트(CIG OS) 외 별 리포 작업
- **사장 환경 P0** (A-1/A-2/A-8/A-9) — 사장 본인 영역
- **petshop A-7 (K-13 supplier detail FE ErrorBoundary)** — petshop 측 fix
- **petshop schemaVersion 정책** — petshop SSoT 수용 의무 (MEMORY: petshop-ssot-policy.md 정합)
- **본 plan의 MEDIUM/LOW 14건** — 별도 후속 PR

---

## Risk / 가정

- **Z-1 sandbox 의존**: 오너클랜 Option type schema 회수는 sandbox 인증이 영속되어야 함. 미영속 시 introspect-ownerclan.ts 실행 차단 → Z-1 보류. 사전 사장 환경 확인 필요.
- **Z-2 마이그레이션 충돌 위험**: ExportJob 변경 시 R21-1 정책 (Prisma validate 금지) 영속 — 마이그레이션 SQL은 `prisma/migrations/manual/` 수동 작성 + `supabase-mongpet` MCP apply.
- **Z-3 backwards-compat**: Toast 문구 변경은 사용자 가시 영역 — chrome MCP 라이브 검증으로 모든 분기 직접 확인.
- **본 plan은 CIG OS 단일 리포 범위**: petshop 측 정합은 사장 별 세션 또는 별 Claude 세션에서 처리.

---

## 다음 액션

1. 본 plan 사용자 승인 → ExitPlanMode
2. Phase 1 Z-1부터 시작 (CRITICAL 최우선, LAUNCH 차단 매트릭스 최상단)
3. 각 Z 의제 완료 시 commit 분리 + 인사이트 부서별 기록
4. Phase 1-2 완료 후 종단간 재진정 walk → 사장 보고
