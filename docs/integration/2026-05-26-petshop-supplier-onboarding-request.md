# petshop Supplier 등재 요청 — DOMEGGOOK 자동 upsert 흐름 활성

> **요청 발신**: CIG OS (mongpet-dropship-os-dev) 측, 황지원 (PO) — 2026-05-26
> **요청 수신**: petshop (petfit) 측 사장님 / 운영 세션
> **목적**: R30 plan loop turn Stage 4 본격 완료 직후 라이브 dry-run / create-draft 영역의 마지막 단계 영역 — DOMEGGOOK 자동 upsert 흐름 활성 영역
> **사용자 명시 lock**: "petfit 이 우리에게 맞춘다는 생각은 절대 X" — 본 요청은 **petshop 측 자체 운영 영역의 필수 영역** 이지 petshop 측 검증 룰 완화 영역 아님 [정합]

---

## 1. 요청 배경

### 1.1 현재 상태 [검증됨, 2026-05-25 ~ 26]

| 영역 | 상태 |
|---|---|
| **CIG OS 측 R30 plan loop turn 본격 완료** | ✅ Stage 4-1~4-4 영속 (~1,150줄 신규 + supabase migration) |
| **petfit 연동 (HMAC + Bearer + dry-run HTTP 200)** | ✅ [검증됨, 22:50 + 23:16] |
| **SIZE_AXIS_INSUFFICIENT 영구 해소** | ✅ Phase 4-4 PATCH /size-chart + buildSizeChart product 우선 사용 |
| **SupplierSizeMapping 자동 매핑 인프라** | ✅ 100% 영속 |
| **남은 라이브 검증 영역** | ❌ **`SUPPLIER_SKU_UNMAPPED`** 1건 (petshop 측 사용자 행위 영역) |

### 1.2 마지막 단계 영역 = petshop 측 Supplier 등재

petshop 의 **Phase K-10-D 자동 upsert 흐름** ([검증됨, `petshop - 복사본/server/src/routes/admin/import/pipeline/index.ts:202`]) 가 활성되려면 **DOMEGGOOK supplier 가 `status=ACTIVE` 영속** 필수 영역.

```
[CIG OS dry-run 호출]  supplierSkuCode: "DG-63980314"
       ↓
[petshop pipeline]  supplierSku.findFirst → 매핑 부재
       ↓
[Phase K-10-D 자동 upsert 분기 진입]
       ↓
[PLATFORM_TO_SOURCE_TYPE 영역]  DOMEGGOOK → 'WHOLESALE_PLATFORM_DOMEGGOOK'
       ↓
[supplier.findFirst]  where: { sourceType: 'WHOLESALE_PLATFORM_DOMEGGOOK', status: 'ACTIVE' }
       ↓
   ┌───────────────────────────┴───────────────────────────┐
   ↓ supplier 미등재 (현재 상태)              ↓ supplier 등재 ACTIVE (요청 후)
[SUPPLIER_NOT_FOUND BLOCKER]              [자동 INSERT supplierSku]
"공급사 미등재 — admin 콘솔                  status='PENDING' (사장 admin 승인 의무)
 에서 WHOLESALE_PLATFORM_DOMEGGOOK         skuCode='auto-domeggook-DG-63980314'
 ACTIVE supplier 사전 등록 필요"            ↓
       ↓                                  [SUPPLIER_SKU_AUTO_UPSERTED WARNING]
[dry-run 영구 FAIL]                        BLOCKER 강등
                                          ↓
                                          [사장님 /admin/suppliers/[id]/skus 영역 PENDING 승인]
                                          ↓
                                          [CIG OS dry-run 재호출 → result=PASSED 기대]
```

---

## 2. petshop 측 요청 영역 — 3 STEP

### STEP 1 — DOMEGGOOK Supplier 신규 등재 (사장님, ~5분)

**진입**: petshop admin 콘솔 `/admin/suppliers` → **신규 등록 모달** (CreateSupplierDialog) [검증됨, `petshop - 복사본/src/app/(admin)/admin/suppliers/page.tsx`]

**필수 필드 7개** [검증됨, `server/prisma/schema.prisma:3865+`]:

| 필드 | 영역 | 권장값 (도매꾹 사장님 결정 의제) |
|---|---|---|
| `businessName` | VarChar(200) | "도매꾹 (위탁)" 또는 사장님 결정 |
| `representativeName` | VarChar(100) | "도매꾹 대표" 또는 임시 영역 |
| `businessNumber` | **10자리 숫자 UNIQUE** (DB CHECK `^[0-9]{10}$`) | 도매꾹 사업자번호 또는 임시 (예: `1234567890`) — **현재 본 영역의 ID UNIQUE 영역만 충돌 회피** |
| `contactPhone` | E.164 형식 권장 | 임시 영역 (예: `+821012345678`) |
| `contactEmail` | VarChar(255) | 임시 또는 사장님 결정 |
| `returnAddress` | 자유 형식 | 임시 영역 |
| **`sourceType`** | **`WHOLESALE_PLATFORM_DOMEGGOOK`** ("도매매") | **고정** |

**부수 영역**:
- `fulfillmentSlaHours`: 48 default (변경 X)
- `status`: **`PENDING` default 영속** ([검증됨, suppliers.ts:311 영역])
- `sourcePlatformSupplierId`: 도매꾹 외부 시스템 ID 영역 (sourceType=WHOLESALE_PLATFORM_* 시 DB CHECK 의무 영역)

**POST 라우트**: `/api/admin/suppliers` (3 preHandler — authorizeAdmin + requireAdminMfa + requireCsrfOrigin)

**완료 직후 영속 상태**:
- supplier 영속 (status=**PENDING**, id 영속)

### STEP 2 — Supplier 상태 `ACTIVE` 전환 (사장님, ~1분)

**진입**: 등록 직후 supplier 상세 페이지 (`/admin/suppliers/{등재한 supplier ID}`)

**진행**:
- status 영역 `PENDING` → **`ACTIVE`** 전환
- PATCH `/api/admin/suppliers/:id` ([검증됨, `updateSupplierSchema` line 174])

**완료 직후 영속 상태**:
- supplier ACTIVE 영속 → Phase K-10-D 자동 upsert 흐름 활성

### STEP 3 — (후속) Auto-upserted SKU PENDING 승인 (사장님, ~1분)

**시점**: CIG OS 측 dry-run 호출 후 (Claude 자율 STEP)

**진입**: `/admin/suppliers/{supplier ID}/skus` 영역 [검증됨, `petshop - 복사본/src/app/(admin)/admin/suppliers/[id]/skus/page.tsx`]

**진행**:
- status=`PENDING` 영역에 자동 영속된 `auto-domeggook-DG-63980314` 영역 (또는 본 candidate 영역) 보임
- 단건 승인 (`POST /api/admin/supplier-skus/:id/approve`) 또는 일괄 승인 (`POST /api/admin/supplier-skus/batch-approve`)
- status → `ACTIVE` 영속

---

## 3. 왜 해야 하는가 — Phase K-10-D 정합 영역

### 3.1 코드 영역 인용 [검증됨, pipeline/index.ts:291-441]

```typescript
// ── 5. SupplierMapping ─────────────────────────────────────────────────────
// source.supplierSkuCode → SupplierSku.supplierSkuCode 매핑.
// Phase K-10-D — 매핑 부재 시 자동 upsert (BLOCKER → WARNING 강등) 진입:
//   1) platform → SupplierSourceType enum 매핑 (PLATFORM_TO_SOURCE_TYPE)
//   2) Supplier(sourceType, status='ACTIVE') 1건 조회 (createdAt asc — 운영 안정성)
//   3) supplier 발견 시 → supplier_skus INSERT (status='PENDING' default — 사장 admin 승인 의무)
//   4) supplier 미발견 또는 platform 매핑 불가 → SUPPLIER_SKU_UNMAPPED / SUPPLIER_NOT_FOUND BLOCKER 유지
```

### 3.2 supplier 미등재 시 영역

```typescript
if (!supplier) {
  errors.push({
    stage: 'SUPPLIER_MAPPING',
    code: 'SUPPLIER_NOT_FOUND',
    severity: 'BLOCKER',
    message: '공급사 미등재 — admin 콘솔에서 WHOLESALE_PLATFORM_DOMEGGOOK ACTIVE supplier 사전 등록 필요',
  });
}
```

→ **본 영역의 의미**: petshop pipeline 영역 자체가 사장님 영역의 **사전 supplier 등재 영속 필수** 영역. CIG OS 가 우회 불가 영역.

### 3.3 supplier 등재 후 영역

```typescript
const newSku = await ctx.prisma.supplierSku.create({
  data: {
    supplierId: supplier.id,
    supplierSkuCode: item.source.supplierSkuCode,
    skuCode: `auto-domeggook-${supplierSkuCode}`,
    supplyPrice: BigInt(...),
    productId: null,
    status: 'PENDING',  // ← 사장 admin 승인 의무 (L33 lock)
  },
});
// BLOCKER → WARNING 강등 (자동 등재 흔적 누적 — admin 콘솔 가시성)
errors.push({
  stage: 'SUPPLIER_MAPPING',
  code: 'SUPPLIER_SKU_AUTO_UPSERTED',
  severity: 'WARNING',
  message: '공급사 SKU 가 자동 등재되었습니다 (사전 매핑 부재 → auto-upsert). admin 콘솔에서 status PENDING → ACTIVE 승인 의무.',
});
```

---

## 4. petshop 측 영구 정합 lock 인용

| Lock | 출처 | 영향 |
|---|---|---|
| **L33** ("도매매 1순위 active 통합") | CLAUDE.md (petshop 측) | 풀네임 DOMEGGOOK 가독성 우선 영역 (마이그 118 영역) — 본 요청 정합 |
| **L35** ("API 직접 양방향 자동") | CLAUDE.md (petshop 측) | 어댑터/factory/cron 모두 DOMEGGOOK 표기 정합 영역 — 본 요청 정합 |
| **L39** ("운영자 사장 1인 확정") | CLAUDE.md (petshop 측) | batch 승인 N건 동시 영역 (Phase K-11-FE) — STEP 3 영역 정합 |

---

## 5. CIG OS 측 자율 영역 (사장님 STEP 1+2 완료 직후)

**Claude (CIG OS 세션) 자율 STEP**:

```
[STEP 3 — CIG OS 측 자율]
1. candidate 사이즈표 입력 (PATCH /api/candidates/:id/size-chart)
   - 사장님 결정: 라이브 candidate `13324e74-cc6c-4fd4-8bee-b6d7dad491c5` (DG-63980314 강아지 겨울 옷)
   - 또는 mock candidate `1f10278e-c483-43a3-a2da-f0b371bef1a7` (DG-COAT-001) — 이미 사이즈표 영속
2. APPROVED 결정 (POST /api/candidates/:id/approve)
3. dry-run 호출 (POST /api/export/mongpet/dry-run)
   → petshop 자동 upsert + WARNING (SUPPLIER_SKU_AUTO_UPSERTED) 응답 기대

[STEP 4 — 사장님 영역 (PENDING 승인)]
4. petshop /admin/suppliers/{supplier ID}/skus 진입
5. PENDING 영역에 자동 영속된 SKU 단건 승인 → ACTIVE
6. 완료 알림

[STEP 5 — CIG OS 측 자율]
7. dry-run 재호출 → result=PASSED 기대
8. create-draft 호출 → petshop ProductDraft 영속 + candidate.status APPROVED → EXPORTED 전이
9. Idempotency 검증 (동일 candidateIds 멱등)
10. 본격 종료 + 5종 문서 사후 정정 6 영속
```

---

## 6. 진정 영역 — 본 요청 영역의 가치

### 사장님이 본 STEP 1+2 진행 시:

✅ **CIG OS ↔ petfit 라이브 통합 100% 완성** (HMAC + Bearer + SIZE_CHART + SUPPLIER_MAPPING + ProductDraft 영속 모두 [검증됨] 영역)
✅ R30 plan loop turn 의 **모든 이슈 해소까지** (사용자 명시 영역) 정합
✅ create-draft 영역의 멱등 영역 검증 + petshop 측 자동 upsert 흐름 영역 검증 영역
✅ 본 supplier 영역은 **한 번 등재 후 영구 영속** — 향후 모든 도매꾹 후보 영역 자동 upsert 흐름 영역 정합

### 사장님이 본 STEP 1+2 진행 X 시:

⚠️ CIG OS 측 R30 plan loop turn 본격 완료 [검증됨] **그대로 영구 영속**
⚠️ create-draft → ProductDraft 영속 영역만 영구 BLOCKED (petshop 측 사용자 행위 영역, CIG OS 무관)
⚠️ Stage 4 의 핵심 성과 (사이즈표 자동 매핑 인프라) 영역은 **사장님 영역과 무관 영속**

→ **사장님 결정 의제** — 라이브 통합 100% 완성 vs 본격 완료 영역 그대로 영구 영속

---

## 7. petshop 측 추가 의제 (Stage 4 무관, 별 의제 영역)

| 의제 | 출처 | 영향 |
|---|---|---|
| D-V4: `/api/products/:id/social-reviews` 500 (@fastify/otel runtime) | petshop 측 세션 영역 보고 | **Stage 4 무관 영역** — 라이브 dry-run / create-draft 영향 0 |
| Supplier 등재 시 businessNumber 10자리 영역 의제 | 본 요청 영역 | 임시 영역 (1234567890) 또는 실 도매꾹 사업자번호 영역 — 사장님 결정 의제 |

---

## 8. 본 요청 영역의 진정 영역 검증 [영구 영속]

본 요청 MD 는 petshop 사본 디렉토리 (`C:\Users\jusan\Desktop\petshop - 복사본\`) 직접 Read-only 검증 영역 기반 [검증됨]:

- `server/src/routes/admin/import/pipeline/index.ts:202-441` — Phase K-10-D 자동 upsert 영역
- `server/prisma/schema.prisma:3778-3884` — Supplier 모델 + SupplierSourceType enum
- `server/prisma/migrations/manual/118_supplier_source_type_rename_domeggook.sql` — DOMEME → DOMEGGOOK rename 영역
- `src/app/(admin)/admin/suppliers/page.tsx` — 신규 등록 모달 (CreateSupplierDialog) 영역
- `src/app/(admin)/admin/suppliers/[id]/skus/page.tsx` — PENDING 승인 영역 (Phase K-11-FE)
- `server/src/routes/admin/suppliers.ts` — POST/PATCH 라우트 + Zod 영역

본 영역 모두 petshop 측 [검증됨] 영역. CIG OS 자율 영역 X.

---

## 9. petshop 측 세션 영역에 보낼 영역

본 MD 영역을 petshop 측 세션 (또는 사장님 직접) 영역에 전달:

> 본 영역은 CIG OS Stage 4 본격 완료 직후 라이브 통합 100% 완성 영역의 마지막 단계 영역. petshop 측 사장님 영역의 사전 supplier 등재 영역이 Phase K-10-D 자동 upsert 흐름 영역 활성 영역의 필수 영역. 본 영역 사장님 결정 의제 — STEP 1+2 진행 (라이브 100%) vs 영구 스킵 (CIG OS 본격 완료 영역 그대로 영속).

---

## 10. 영속 위치

본 MD: `docs/integration/2026-05-26-petshop-supplier-onboarding-request.md`
관련 영속: `session-handoff.md` §17 / `~/.claude/plans/steady-booping-sutton.md` / `checkpoint.md`
선행 사고여정: `.thoughts/2026-05-25-stage-4-completion.md`

본 요청 영역의 사장님 응답 영역은 본 MD 영역의 §6 영역 결정 (STEP 1+2 진행 / 스킵) 영역.
