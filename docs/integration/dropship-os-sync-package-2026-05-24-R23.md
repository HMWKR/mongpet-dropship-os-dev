# MongPet CIG OS (dropship-os-dev) 동기화 패키지 — R23 channelVariants

> **목적**: petshop production 측 SSoT 확정 결과를 외부 시스템 **MongPet CIG OS** (`mongpet-dropship-os-dev/`) 에 전달하여 양 시스템 정합 영구 lock.
>
> **발신**: petshop production (BE 리드 김동현)
> **수신**: MongPet CIG OS 개발팀 (사장님 별 프로젝트)
> **합의 근거**: R23 합의 SSoT (`mongpet-dropship-os-dev/docs/decisions/2026-05-24-R23-channelVariants-petshop-production-합의.md`)
> **사장 결정 lock L42 (2026-05-24)**: 의제 1 = C / 의제 2 = α / 의제 3 = α
> **petshop commit**: `eda4847` — 본 패키지의 단일 진실 소스 (SSoT)

---

## §0. Executive Summary (3분 정독)

### 사장 결정 lock 결과

| 의제 | 결정 | 효과 |
|:-:|:-:|---|
| 1 (schemaVersion) | **C** — deprecated 30일 윈도우 병행 | `'2026-06-15'` 신규 + `'2026-05-22'` D+30 (2026-07-15) 까지 수용 |
| 2 (AuditLog 컨벤션) | **α** — 별 시스템 컨벤션 유지 | drift 영구 보존, 양 시스템 자율 |
| 3 (SSoT drift 검증) | **α** — 컴파일 타임 자동 | TypeScript compiler 가 drift 0 자동 검증 |

### CIG OS 측 의무 (요약)

1. **`X-MongPet-Schema-Version` 헤더** `'2026-06-15'` 로 갱신 (30일 윈도우라 무중단)
2. **`shared/types/connector-contract.ts`** 양 측 1:1 정합 — petshop 신규 export 3건 추가 의제
3. **AuditLog 컨벤션** 자기 시스템 유지 (별 결정 영역)

### 차단성 평가

- ✅ LAUNCH 차단 영향: **0건**
- ✅ CIG OS 측 무중단 마이그레이션 가능 (30일 윈도우)
- ⚠️ D+30 (2026-07-15) 시점 petshop 측 `'2026-05-22'` 차단 — CIG OS 측 그 전에 `'2026-06-15'` 전환 의무

---

## §1. 3 SSoT 패키지 매트릭스

본 패키지는 petshop commit `eda4847` 의 3 파일이 단일 진실 소스 (SSoT).

| # | 파일 (petshop 절대 경로) | 사이즈 | 역할 |
|:-:|---|---:|---|
| 1 | `C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\external-connector-contract.md` | 428줄 / 29.6KB | **외부 통합 계약서 SSoT** — schemaVersion 정책 + 검증 19단계 + channelVariants 5축 + HMAC + Idempotency |
| 2 | `C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\audit-log-action-conventions.md` | 131줄 / 9.3KB | **AuditLog 컨벤션 SSoT** — petshop ↔ CIG OS 양 측 컨벤션 비교 매트릭스 + drift 영구 보존 결정 |
| 3 | `C:\Users\jusan\Desktop\petshop - 복사본\shared\types\connector-contract.ts` | 233줄 / 10.7KB | **양 시스템 공유 타입 SSoT** — 5축 + 3채널 + CHANNEL_FEE_RATES + schemaVersion 배열 + DEPRECATION_DATES |

### CIG OS 측 대응 파일 위치 (절대 경로)

| # | CIG OS 대응 파일 | 갱신 의무 |
|:-:|---|:-:|
| 1 | `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration\` (신설) | petshop §1 SSoT 복사 또는 ref 링크 |
| 2 | `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration\audit-log-action-conventions.md` (신설) | petshop §2 SSoT 복사 (mirror) |
| 3 | `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\shared\types\connector-contract.ts` (수정) | petshop §3 의 신규 3 export 추가: `MONGPET_SCHEMA_VERSION = '2026-06-15'`, `SUPPORTED_SCHEMA_VERSIONS`, `SCHEMA_VERSION_DEPRECATION_DATES` |

---

## §2. petshop 측 갱신 핵심 (CIG OS 측 사전 학습 의무)

### §2-1. schemaVersion 정책 (의제 1 = C)

**petshop `shared/types/connector-contract.ts` 신규 export**:

```typescript
// 권장 신규 발번 (X-MongPet-Schema-Version 헤더 기본값)
export const MONGPET_SCHEMA_VERSION = '2026-06-15' as const;

// D+30 윈도우 동안 수용 가능한 schemaVersion 배열
export const SUPPORTED_SCHEMA_VERSIONS = ['2026-05-22', '2026-06-15'] as const;

// deprecated 차단 D-day 매트릭스 (D+30)
export const SCHEMA_VERSION_DEPRECATION_DATES: Record<string, string> = {
  '2026-05-22': '2026-07-15',
};
```

**petshop `GET /api/admin/import/schema` 응답 신설 4 필드** (외부 client 자동 동기화 정합):

```jsonc
{
  "schemaVersion": "2026-06-15",                       // 권장 신규
  "supportedVersions": ["2026-05-22", "2026-06-15"],   // 수용 가능 배열
  "deprecatedVersions": ["2026-05-22"],                // deprecated 배열
  "deprecationDates": { "2026-05-22": "2026-07-15" },  // D-day 매트릭스
  // 기존 필드 (변경 0)
  "supportedKinds": ["APPAREL", "HARNESS"],
  "sourcePlatforms": [...],
  "requirements": {...}
}
```

**petshop 측 검증 흐름**:

1. Zod refine (`importPackageSchema.schemaVersion`) — `SUPPORTED_SCHEMA_VERSIONS.includes()` 분기
2. handler-level (`POST /product-drafts/dry-run` + `POST /product-drafts`) — `!SUPPORTED_SCHEMA_VERSIONS.includes()` → 400 `SCHEMA_VERSION_UNSUPPORTED`
3. **defense-in-depth** (이중 검증) — Zod 우회 시나리오 차단

### §2-2. channelVariants 5축 (R23 NEW-5 옵션 B)

**3채널 화이트리스트** (R29 합의):
- `coupang`
- `smartstore`
- `gmarket`
- (11번가 / kakao_gift 미포함, 향후 R24+ 확장 의제)

**5축 (ChannelVariantPayload)**:
```typescript
{
  copy: string;              // 채널 SEO/검색 최적화 카피
  images: string[];          // 채널별 이미지 URL 배열
  utm: string;               // 채널별 UTM 파라미터
  pricing: { feeRate: number };  // [0, 0.2] 범위
  policy: { allowAds: boolean }; // 채널 광고 허용 분기
}
```

**검증 8 에러 코드** (petshop pipeline 19단계 — `validateChannelVariantsStage`):
- `UNKNOWN_CHANNEL_KEY` — 화이트리스트 외 채널 키
- `CHANNEL_PAYLOAD_INVALID` — payload 객체 아님
- `COPY_MISSING` — copy 누락 또는 빈 문자열
- `IMAGES_MISSING` — images 배열 아님 또는 항목 string 아님
- `UTM_MISSING` — utm 누락 또는 빈 문자열
- `PRICING_MISSING` — pricing 또는 feeRate 누락
- `PRICING_FEE_RATE_OUT_OF_RANGE` — feeRate ∉ [0, 0.2]
- `POLICY_MISSING` — policy.allowAds (boolean) 누락

모두 BLOCKER, stage = `BUSINESS_POLICY` (재사용 — Prisma enum 마이그 0).

### §2-3. channelVariants 운영자 직접 편집

**petshop PATCH 라우트**: `PATCH /api/admin/product-drafts/:id`
- status=READY 한정 (DRAFT / ACTION_REQUIRED / PUBLISHED / DISCARDED 거부)
- `validateChannelVariantsStage` 재사용 (drift 0)
- AuditLog action: `PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE` (단수, petshop 컨벤션)

> **CIG OS 측 대응 채널 편집 PATCH 라우트** (CIG OS 측 결정 영역):
> - 추정 라우트: `PATCH /api/candidates/:id/channel-variants`
> - AuditLog action: `CANDIDATE_CHANNEL_VARIANTS_UPDATED` (과거형, CIG OS 컨벤션)
> - drift 영구 보존 — 사장 결정 lock α 정합

### §2-4. AuditLog 컨벤션 drift (의제 2 = α)

**petshop SSoT**:
- action: SCREAMING_SNAKE 명사_동사 **단수형**
- targetType: SCREAMING_SNAKE (`PRODUCT_DRAFT`, `USER`, `SELLER`)
- 8 기존 사례 + R23 신설 1 사례 모두 단수 정합

**CIG OS 컨벤션 (참조)**:
- action: 자원접두사 SCREAMING_SNAKE **과거형** (`CANDIDATE_APPROVED`, `SOURCING_RUN_DELETED`)
- targetType: snake_case (`product_draft`, `sourcing_candidate`)

**drift 영구 보존 결정 (사장 lock 2026-05-24, 옵션 α)**:
- 양 시스템 자체 컨벤션 유지
- audit 통합 분석 시 본 문서 §3 매트릭스 참조 의무
- 변경 시 사장 명시 lock 필요 (임의 판단 금지)

### §2-5. HMAC + Idempotency (변경 없음 — R23 합의 §의제 7 권고 정합)

**canonical 무변경**:
```
{X-MongPet-Timestamp}.{METHOD}.{path(쿼리 제외)}.{sha256(rawBody) hex}
```

**HMAC-SHA256(hmacSecret, canonicalString) 의 hex 인코딩**. CIG OS 측 본 영역 변경 의무 0.

**Idempotency**: `X-MongPet-Idempotency-Key` 헤더 commit 필수 (dry-run 선택). 변경 0.

---

## §3. CIG OS 측 갱신 액션 매트릭스

### Step 1: SSoT 패키지 회수 (~5분)

**옵션 A (권장) — git fetch + cherry-pick**:
```powershell
cd "C:\Users\jusan\Desktop\mongpet-dropship-os-dev"
git fetch <petshop-remote> main
git cherry-pick eda4847 -- shared/types/connector-contract.ts docs/integration/*.md
# 또는 직접 파일 복사
```

**옵션 B — 직접 파일 복사**:
```powershell
# CIG OS 측 shared/types/connector-contract.ts 갱신 (petshop 신규 3 export 추가)
# petshop SSoT 정독 후 CIG OS 측 자체 갱신
# Diff 대조: petshop shared/types/connector-contract.ts ↔ CIG OS shared/types/connector-contract.ts

# CIG OS 측 docs/integration/ 신설
New-Item -ItemType Directory -Force `
  "C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration"
Copy-Item `
  "C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\external-connector-contract.md" `
  "C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration\external-connector-contract.md"
Copy-Item `
  "C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\audit-log-action-conventions.md" `
  "C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration\audit-log-action-conventions.md"
```

### Step 2: CIG OS 측 shared/types/connector-contract.ts 갱신 (~15분)

**3 신규 export 추가** (petshop §2-1 정합):

```typescript
// CIG OS connector-contract.ts 신규 추가 영역
export const MONGPET_SCHEMA_VERSION = '2026-06-15' as const;

export const SUPPORTED_SCHEMA_VERSIONS = ['2026-05-22', '2026-06-15'] as const;

export const SCHEMA_VERSION_DEPRECATION_DATES: Record<string, string> = {
  '2026-05-22': '2026-07-15',
};

export type SupportedSchemaVersion = (typeof SUPPORTED_SCHEMA_VERSIONS)[number];
```

> **CIG OS 측 기존 코멘트**: "R23-NEW-5 도입 시 2026-06-15 갱신 권고 (의제, 별 PR — petshop 측 동시 변경 후 변경)" — 본 의제 정착으로 위 코멘트 제거 + 신규 export 등재.

### Step 3: CIG OS Connector client 헤더 갱신 (~10분)

**`X-MongPet-Schema-Version` 헤더**:
```typescript
// CIG OS connector client (HMAC 서명 생성 위치)
const headers = {
  'X-MongPet-Schema-Version': MONGPET_SCHEMA_VERSION,  // '2026-06-15'
  // ... 기존 5 헤더 (Authorization, X-MongPet-Source, X-MongPet-Idempotency-Key, X-MongPet-Timestamp, X-MongPet-Signature)
};
```

> **무중단 마이그레이션 보장**: D+30 윈도우 동안 `'2026-05-22'` 도 petshop 측 수용. CIG OS 측 갱신 일정 자율.

### Step 4: CIG OS 측 자동 동기화 로직 (선택 — 권장)

petshop `GET /api/admin/import/schema` 응답을 주기 호출하여 `supportedVersions` + `deprecatedVersions` + `deprecationDates` 자동 갱신:

```typescript
// CIG OS 측 자동 동기화 cron 또는 startup 호출
async function syncMongPetSchemaPolicy() {
  const res = await mongPetClient.get('/api/admin/import/schema');
  const { supportedVersions, deprecatedVersions, deprecationDates } = res.data;

  // CIG OS 측 SUPPORTED_SCHEMA_VERSIONS 와 비교
  // drift 발견 시 Discord 알림 또는 로그
  if (!arraysEqual(supportedVersions, CIG_SUPPORTED_VERSIONS)) {
    log.warn('schemaVersion drift detected', { supportedVersions, CIG_SUPPORTED_VERSIONS });
  }

  // D+30 임박 시 알림 (예: D-7)
  for (const [version, deprecationDate] of Object.entries(deprecationDates)) {
    const daysLeft = daysBetween(new Date(), new Date(deprecationDate));
    if (daysLeft <= 7 && daysLeft > 0) {
      log.warn(`schemaVersion '${version}' deprecation in ${daysLeft} days`, { deprecationDate });
    }
  }
}
```

### Step 5: 검증 매트릭스 (~10분)

| 검증 항목 | 명령 / 절차 | 기대 결과 |
|:-:|---|---|
| 1 | `GET /api/admin/import/schema` → 응답 본문 확인 | `schemaVersion: '2026-06-15'` + `supportedVersions: ['2026-05-22', '2026-06-15']` |
| 2 | CIG OS client `'2026-05-22'` 헤더로 POST `/product-drafts/dry-run` | 200 OK (D+30 수용) |
| 3 | CIG OS client `'2026-06-15'` 헤더로 POST `/product-drafts/dry-run` | 200 OK (신규 권장) |
| 4 | CIG OS client `'2026-07-01'` (미지원) 헤더로 POST | 400 `SCHEMA_VERSION_UNSUPPORTED` |
| 5 | channelVariants 5축 검증 — 일부러 `copy` 누락 | 400 `COPY_MISSING` |
| 6 | channelVariants `feeRate=0.5` 전송 (범위 초과) | 400 `PRICING_FEE_RATE_OUT_OF_RANGE` |
| 7 | TypeScript 컴파일 (양 측) — drift 0 자동 검증 | 0 errors |

### Step 6: AuditLog 컨벤션 drift 영구 lock 등재 (~5분)

CIG OS 측 자체 audit-log-action-conventions.md (있으면) 또는 README 에 다음 매트릭스 등재:

```markdown
## petshop ↔ CIG OS AuditLog Drift (영구 보존, 사장 lock L42, 2026-05-24)

| 영역 | petshop | CIG OS |
|---|---|---|
| action 동사 형태 | 단수 (`_UPDATE`, `_GRANT`) | 과거형 (`_UPDATED`, `_DELETED`) |
| targetType 형식 | SCREAMING_SNAKE | snake_case |

SSoT: petshop `docs/integration/audit-log-action-conventions.md`
```

---

## §4. 변경 영역 매트릭스 (CIG OS 측 영향 평가)

### CIG OS 측 변경 필요 영역

| 파일 / 영역 | 변경 유형 | LOC 추정 | 시간 |
|:-:|:-:|:-:|:-:|
| `shared/types/connector-contract.ts` (3 신규 export) | 수정 | ~10 | 15분 |
| Connector client 헤더 (`X-MongPet-Schema-Version`) | 수정 | ~3 | 10분 |
| `docs/integration/external-connector-contract.md` (mirror 복사) | 신설 | ~430 | 5분 |
| `docs/integration/audit-log-action-conventions.md` (mirror 복사) | 신설 | ~131 | 5분 |
| (선택) 자동 동기화 cron | 신설 | ~50 | 1h |
| **합계** | — | **~624** | **~95분 (자동화 제외 ~35분)** |

### CIG OS 측 변경 불필요 영역 (이미 정합)

| 영역 | 사유 |
|---|---|
| `SalesChannelCode` / `ChannelVariantPayload` / `ChannelVariants` / `CHANNEL_FEE_RATES` | CIG OS 측 R23~R29 사이클 잠정 구현 완료 (vitest 825 PASS) |
| HMAC canonical | R23 합의 §의제 7 권고로 무변경 |
| Idempotency 헤더 | 변경 0 |
| 8 에러 코드 (UNKNOWN_CHANNEL_KEY 등) | CIG OS mock validateChannelVariants 1:1 정합 (R29 합의) |

---

## §5. 후속 의제 (별 PR / Phase F)

petshop commit `eda4847` 의 commit message 등재 사항 정합:

| # | 의제 | 우선순위 | 담당 |
|:-:|---|:-:|:-:|
| 1 | e2e schemaVersion `'2026-05-22'` / `'2026-06-15'` / 미지원 시나리오 4건 추가 | P1 | petshop QA |
| 2 | `GET /schema` Cache-Control 추가 (max-age=300) | P1 | petshop BE |
| 3 | D+30 (2026-07-15) cleanup 자동화 cron + Discord D-7 알림 | P2 | petshop BE / CIG OS 양 측 |
| 4 | `owner-environment-actions.md` 신설 + 마이그 131 production + D+30 cleanup 등재 | P2 | petshop |
| 5 | pnpm monorepo 패키지 분리 (SSoT 진정 단일화) | P2 | 양 측 합의 |
| 6 | paths alias (`@shared/*`) 도입 | P2 | 양 측 합의 |
| 7 | SSoT drift mutation test + publish mirror MFA 강화 | P2 | petshop QA / 보안 |
| 8 | **마이그 131 production 적용** (Product + ProductDraft channel_variants JSONB 컬럼) | **별 PR** | petshop 운영자 합의 후 T-7 |

> **사장 명시 보안 제약 lock**: petshop production DB 적용은 본 패키지 외 별 PR. CIG OS 측은 본 영역 영향 0.

---

## §6. 충돌 / 갱신 절차

### Drift 발견 시 (CIG OS 측 우선)

1. CIG OS 측 변경 사항 (5축 / 3채널 / FEE_RATE / SUPPORTED_SCHEMA_VERSIONS 등) 발견 시 petshop 측에 즉시 통보 의무
2. petshop 측 동기 갱신 (사장 명시 lock 후 진행)
3. 본 문서 §1 패키지 매트릭스 갱신 + 변경 이력 row 추가

### CIG OS 측 신규 변경 발의 시

1. CIG OS 측 변경 의제 → petshop 측 협의
2. petshop 측 결정권자 (사장) 명시 lock 의무
3. 본 문서 신규 row 추가 + commit

### 본 문서 자체 갱신 시

본 문서는 R23 합의 패키지 SSoT. 향후 R24+ 합의 발생 시:
- 본 디렉토리에 `docs/integration/dropship-os-sync-package-YYYY-MM-DD-R{N}.md` 패턴으로 신설
- 본 문서는 R23 한정 SSoT 로 영구 보존 (변경 없이 archive)

---

## §7. 변경 이력

| 일자 | 영역 | 변경 |
|---|---|---|
| 2026-05-24 | R23 합의 정합 | 신설 — petshop commit `eda4847` 의 3 SSoT (external-connector-contract.md + audit-log-action-conventions.md + shared/types/connector-contract.ts) 동기화 패키지 |
| 2026-07-15 (D+30, 예정) | schemaVersion deprecated 차단 | `SUPPORTED_SCHEMA_VERSIONS` 에서 `'2026-05-22'` 수동 제거 + petshop external-connector-contract.md §9 갱신 |

---

## §8. 참조 SSoT

### petshop 측 (절대 경로)

- `C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\external-connector-contract.md` (428줄)
- `C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\audit-log-action-conventions.md` (131줄)
- `C:\Users\jusan\Desktop\petshop - 복사본\shared\types\connector-contract.ts` (233줄)
- petshop commit `eda4847` (2026-05-24)

### CIG OS 측 (절대 경로)

- `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\shared\types\connector-contract.ts` (수정 대상)
- `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\decisions\2026-05-24-R23-channelVariants-petshop-production-합의.md` (R23 합의 원본)
- `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\integration\` (신설 대상)

### 사장 결정 SSoT

- petshop `CLAUDE.md` L42 (2026-05-24): 의제 1=C / 의제 2=α / 의제 3=α
- 본 문서 §0 Executive Summary

---

> **본 패키지를 정독한 CIG OS 측 개발자**: §3 Step 1~6 순차 진행 → §3 Step 5 검증 매트릭스 7건 PASS 확인 후 양 시스템 정합 영구 lock 완료.
>
> **충돌 / 의문**: 본 문서 §6 절차 따름. drift 발견 시 petshop 측 우선 결정권.
