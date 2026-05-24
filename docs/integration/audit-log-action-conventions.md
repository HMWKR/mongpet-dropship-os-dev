# AuditLog 명명 컨벤션 SSoT — petshop ↔ CIG OS

> **상태**: R23 합의 §의제 9 정합 (사장 결정 lock L42, 2026-05-24, **의제 2 = α — 별 시스템 컨벤션 유지**)
> **작성**: petshop BE Lead (김동현)
> **선행**: [external-connector-contract.md](./external-connector-contract.md) §3 (검증 18+1단계 + ChannelVariants)
> **신설 트리거**: R23 channelVariants 통합 시 petshop AuditLog `PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE` 와 CIG OS 측 `CANDIDATE_CHANNEL_VARIANTS_UPDATED` 의 명명 drift 노출 → 컨벤션 SSoT 영구 lock 의무

---

## §0. Executive Summary

petshop 과 CIG OS 는 **별 시스템**이며, 각자의 AuditLog 명명 컨벤션을 **영구 유지**한다. 사장 결정 lock 2026-05-24 (의제 2 = α):

- **petshop**: `action` SCREAMING_SNAKE 명사_동사 단수 + `targetType` SCREAMING_SNAKE
- **CIG OS**: `action` SCREAMING_SNAKE 자원접두사 과거형 + `targetType` snake_case

본 drift 는 **결함이 아님**. 두 시스템이 독립 운영되므로 각자 일관성만 보존하면 충분. 본 문서는 양 컨벤션의 SSoT 비교 매트릭스 + 추가 사례 절차를 명시한다.

> **변경 시 사장 명시 lock 필수**. 임의 판단 금지 (사장 directive 2026-05-24).

---

## §1. petshop SSoT (자체 컨벤션)

### action 명명 규칙

| 패턴 | 형식 | 예시 |
|:-:|---|---|
| 명사_동사 (단수) | `<RESOURCE>_<VERB>` | `USER_ROLE_CHANGE`, `SETTLEMENT_APPROVE`, `POINT_GRANT` |
| 자원_동사 (단수) | `<PREFIX>_<RESOURCE>_<VERB>` | `BM_CANVAS_BLOCK_UPDATED`, `BM_HYPOTHESIS_UPDATED` |
| 자원_복합동사 (단수) | `<RESOURCE>_<SUB>_<VERB>` | `PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE` (R23 신설) |

> **공통 룰**: action 의 마지막 형태소는 **현재형/단수** (USE / UPDATE / GRANT / APPROVE). 과거형(_UPDATED) 사용 시 기존 8 사례와 컨벤션 충돌.

> **단 BM_* 자원_동사 패턴은 _UPDATED 과거형 사용** (BM_CANVAS_BLOCK_UPDATED). 이는 마이그 072 (ADR-0003) 신설 시 부분 통합된 사례로 보존됨. 향후 신규 BM_* 외 action 은 단수 패턴 정합.

### targetType 명명 규칙

| 형식 | 예시 |
|:-:|---|
| SCREAMING_SNAKE (단수) | `USER`, `SELLER`, `SETTLEMENT`, `POINT_TX`, `NOTICE`, `PRODUCT`, `TICKET`, `PRODUCT_DRAFT` |

> 변경 후 모델명에 `_` 가 들어가는 경우 (`PRODUCT_DRAFT`, `POINT_TX`) 유지. 본 컨벤션은 SCREAMING_SNAKE 단수형 일관.

### 8 기존 사례 매트릭스 ([검증됨] schema.prisma:1567-1590 + 코드 검증)

| # | action | targetType | 사용처 | 패턴 |
|:-:|---|---|---|:-:|
| 1 | `USER_ROLE_CHANGE` | `USER` | admin/users.ts | 명사_동사 |
| 2 | `SETTLEMENT_APPROVE` | `SETTLEMENT` | admin/settlements.ts | 명사_동사 |
| 3 | `SETTLEMENT_PAY` | `SETTLEMENT` | admin/settlements.ts | 명사_동사 |
| 4 | `POINT_GRANT` | `POINT_TX` | admin/points.ts | 명사_동사 |
| 5 | `SELLER_STATUS` | `SELLER` | admin/sellers.ts | 명사_동사 |
| 6 | `NOTICE_EDIT` | `NOTICE` | admin/notices.ts | 명사_동사 |
| 7 | `PRODUCT_DISABLE` | `PRODUCT` | admin/products.ts | 명사_동사 |
| 8 | `SUPPORT_REPLY` | `TICKET` | admin/support.ts | 명사_동사 |
| 9 (R23 신설) | **`PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE`** | **`PRODUCT_DRAFT`** | `admin/product-drafts.ts:335` | 자원_복합동사 단수 |
| (참조) | `IMPORT_DRY_RUN` / `IMPORT_DRAFT_CREATE` | (다중 — 외부 actor) | `admin/import/index.ts:235` | 명사_동사 |
| (참조) | `BM_CANVAS_BLOCK_UPDATED` | `BM_CANVAS_BLOCK` | `admin/bm-canvas.ts` (마이그 072) | 자원_과거형 (단발 예외) |

### Prisma 모델 정의 ([검증됨] schema.prisma:1567)

```prisma
model AuditLog {
  id          String   @id @default(uuid()) @db.Uuid
  actorUserId String   @map("actor_user_id") @db.Uuid
  action      String   @db.VarChar(50)       // SCREAMING_SNAKE, 단수 패턴
  targetType  String   @map("target_type") @db.VarChar(30)  // SCREAMING_SNAKE
  targetId    String   @map("target_id") @db.VarChar(100)
  diff        Json?
  metadata    Json?
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz()

  actor User @relation("AuditLogActor", fields: [actorUserId], references: [id])

  @@index([actorUserId, createdAt(sort: Desc)])
  @@index([targetType, targetId])
  @@index([action, createdAt(sort: Desc)])
  @@map("audit_logs")
}
```

---

## §2. CIG OS 컨벤션 (참조 SSoT — 사장 별 프로젝트)

### action 명명 규칙

| 패턴 | 형식 | 예시 |
|:-:|---|---|
| 자원접두사 (과거형) | `<RESOURCE>_<EVENT>_<PAST_VERB>` | `SOURCING_RUN_DELETED`, `CANDIDATE_APPROVED`, `CANDIDATE_CHANNEL_VARIANTS_UPDATED` |

> 공통: 마지막 형태소는 **과거형** (_DELETED, _APPROVED, _UPDATED).

### targetType 명명 규칙

| 형식 | 예시 |
|:-:|---|
| snake_case | `sourcing_candidate`, `product_draft`, `sourcing_run`, `external_decision` |

> Prisma `@@map` 정합 — DB table 명과 1:1.

### CIG OS 측 SSoT 위치

- `mongpet-dropship-os-dev/server/src/...` (사장 별 프로젝트 — petshop 측 접근 비권장)

---

## §3. Drift 매트릭스 (양 시스템 영구 보존 결정, 사장 lock 2026-05-24)

### 동일 이벤트 대응 매트릭스

| 도메인 이벤트 | petshop action / targetType | CIG OS action / targetType |
|---|---|---|
| 상품 후보 channelVariants 갱신 (운영자 측) | `PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE` / `PRODUCT_DRAFT` | (해당 없음 — petshop 운영자 영역) |
| 상품 후보 channelVariants 갱신 (CIG OS 운영자 측) | (해당 없음 — CIG OS 영역) | `CANDIDATE_CHANNEL_VARIANTS_UPDATED` / `candidate` |
| 외부 import dry-run | `IMPORT_DRY_RUN` / (다중) | (해당 없음 — petshop 측 발생) |
| 외부 import commit | `IMPORT_DRAFT_CREATE` / (다중) | (해당 없음 — petshop 측 발생) |
| 소싱 후보 승인 (CIG OS 측) | (해당 없음) | `CANDIDATE_APPROVED` / `candidate` |
| 소싱 실행 삭제 (CIG OS 측) | (해당 없음) | `SOURCING_RUN_DELETED` / `sourcing_run` |

### 핵심 drift 2건 (영구 보존)

| 영역 | petshop | CIG OS |
|---|---|---|
| action 동사 형태 | 단수 (`_UPDATE`, `_GRANT`) | 과거형 (`_UPDATED`, `_DELETED`) |
| targetType 형식 | SCREAMING_SNAKE (`PRODUCT_DRAFT`) | snake_case (`product_draft`) |

### Drift 영구 보존 근거

1. **petshop 8 기존 사례** 모두 단수 패턴 정합 → 통합 시 8 사례 일괄 rename + 마이그 필요 (회귀 위험 高)
2. **CIG OS 는 별 시스템** → drift 자체는 결함 아님
3. **사장 결정 lock L42 (의제 2 = α)** → "별 시스템 컨벤션 유지" 명시 (2026-05-24)
4. **운영 분석 시 명명 차이로 인한 혼란**: audit_logs 테이블이 별 DB → 통합 분석 시 본 매트릭스 참조

### Drift 무관 영역 (동일 컨벤션)

- `severity`: 양 시스템 모두 BLOCKER / WARNING / INFO
- `pipeline stage`: 양 시스템 모두 SCREAMING_SNAKE (BUSINESS_POLICY, SCHEMA, IDEMPOTENCY 등)
- `error code`: 양 시스템 모두 SCREAMING_SNAKE 명사_상태 (UNKNOWN_CHANNEL_KEY, COPY_MISSING, MARGIN_BELOW_FLOOR 등)

---

## §4. 추가 사례 신설 절차

### petshop 측 (본 컨벤션 의무)

새 AuditLog action 신설 시:

1. **action**: SCREAMING_SNAKE 명사_동사 (또는 자원_복합동사) **단수형**
   - 예: 새 모델 `ChatRoom` 의 메시지 발송 이벤트 → `CHAT_ROOM_MESSAGE_SEND` (단수)
   - **금지**: `_UPDATED`, `_CREATED`, `_DELETED` 과거형 (단 BM_* 자원 한정 예외)
2. **targetType**: SCREAMING_SNAKE (모델명 정합)
   - 예: `CHAT_ROOM`, `PRODUCT_DRAFT`, `BM_CANVAS_BLOCK`
3. **PR 의무**:
   - 본 문서 §1 8 기존 사례 매트릭스 row 추가
   - 새 action 추가가 외부 시스템 (CIG OS) 통합 영역이면 §3 drift 매트릭스에 대응 매트릭스 row 추가
4. **테스트**:
   - `expect-type` 또는 string literal type 검증 의제 (Phase F)

### CIG OS 측 (별 시스템 — petshop 측 결정 불가)

CIG OS 측 신규 action 추가 시:

1. CIG OS 자체 컨벤션 (자원접두사 과거형 + targetType snake_case) 유지
2. petshop ↔ CIG OS 양 측 동시 영향 이벤트인 경우 본 문서 §3 매트릭스에 대응 row 추가 의제 (사장 결정 영역)

---

## §5. 참조 SSoT

- **petshop AuditLog 모델**: `server/prisma/schema.prisma:1567-1590` ([검증됨])
- **petshop R23 사용 예시**: `server/src/routes/admin/product-drafts.ts:335, 349, 522` (PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE + publish mirror) ([검증됨])
- **petshop 8 기존 사례**: schema.prisma:1571-1572 코멘트 명시 ([검증됨])
- **R23 합의 §의제 9**: `mongpet-dropship-os-dev/docs/decisions/2026-05-24-R23-channelVariants-petshop-production-합의.md` §의제 9
- **CIG OS 측 SSoT**: `mongpet-dropship-os-dev/shared/types/connector-contract.ts` (관련 영역만)
- **외부 연동 계약**: [external-connector-contract.md](./external-connector-contract.md) §3 (검증 18+1단계)
- **장기 의제 (Phase F)**:
  - `expect-type` 도입으로 컴파일 타임 action 명명 검증
  - audit_logs 통합 분석 dashboard 신설 시 본 매트릭스 참조 의무

---

## §6. 변경 이력

| 일자 | 변경 |
|---|---|
| 2026-05-24 | 신설 — R23 channelVariants 통합 시 명명 drift 노출 → 사장 결정 lock L42 (의제 2 = α) 정합 SSoT 문서화 |
