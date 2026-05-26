# petshop SSoT — ProductKindCode 확장 합의 의제 (R37 후속)

> **작성**: 황지원 (PO) + 송민호 (BE) + 박소연 (PM 전략가) R38-A, 2026-05-27.
> **위상**: CIG OS R37 18-lock #1 변경 (commit `df1094f`, 펫 의류 → 펫 종합 10 카테고리) 의 petshop 측 SSoT 합의 의제. **본 문서는 합의 요청 문서이며, petshop 측 실 PR 은 사장 합의 후 별 작업**.
> **R29 사용자 명시 기준 정합**: "모든 기준은 petshop 을 기준으로 잡아야 한다 — petshop 이 SSoT, CIG OS 가 수용 의무". → CIG OS 측 우선 확장 후 petshop 측 합의 요청.

---

## 1. 배경

### 1.1 CIG OS R37 변경 영속 (2026-05-27)
- **18-lock #1 변경** (commit `df1094f`): "1차 카테고리: 펫 의류 중심" → "1차 카테고리: 펫 종합 (10 카테고리)"
- **사장 명시 결정**: 옵션 (a) "종합 전환 — 18-lock #1 완전 변경"
- **사업 임팩트**: ~3-5x 확장 (의류 ~1조원 → 펫 종합 ~8조원)

### 1.2 CIG OS 측 ProductKindCode 확장 영속 (`shared/types/connector-contract.ts`)
```typescript
export type ProductKindCode =
  | 'APPAREL'   // P0 (기존)
  | 'HARNESS'   // P0 (기존)
  | 'LEASH'     // P0 (기존)
  | 'ACCESSORY' // P0 (기존)
  | 'FOOD'      // P1 신규
  | 'TREAT'     // P1 신규
  | 'CARE'      // P1 신규
  | 'HOUSE'     // P2 신규
  | 'HEALTH'    // P2 신규
  | 'TOY';      // P2 신규
```

### 1.3 petshop SSoT 정합 영역 (현재 4 카테고리 기준)
**petshop 측 `shared/types/connector-contract.ts`** (또는 `external-sourcing.ts` 영역):
- 현 ProductKindCode 정의 (4 카테고리 영속 추정 — petshop SSoT 별 검증 의제)
- dry-run/create-draft 시 ProductKindCode validation 룰
- ProductDraft.kind 컬럼 enum 매핑

→ **petshop 측 동일 4→10 확장 영속 필요**.

---

## 2. 합의 요청 영역 매트릭스

| # | petshop 측 변경 영역 | 영향 | 우선순위 |
|:-:|---|---|:-:|
| 1 | `shared/types/connector-contract.ts` ProductKindCode 4→10 확장 | dry-run/create-draft 시 신규 6 카테고리 수용 | **P0** |
| 2 | `prisma/schema.prisma` ProductKind enum 4→10 확장 + migration | DB 측 enum 영속 + Product/ProductDraft.kind 컬럼 | **P0** |
| 3 | `server/src/routes/admin/import/schemas.ts` Zod 검증 룰 (또는 외부 sourcing 검증) | dry-run 시 신규 카테고리 'UNKNOWN_CATEGORY' 에러 회피 | **P0** |
| 4 | `server/src/lib/category/...` 카테고리 매핑 라이브러리 (있다면) | petshop 측 카테고리 트리 (한국 펫 시장 정합) | P1 |
| 5 | `server/src/pipeline/...` Phase K-10 (카테고리 매핑) 분기 확장 | 신규 6 카테고리 자동 매핑 우선순위 | P1 |
| 6 | `prisma/seed.ts` 또는 fixture 카테고리 seed 데이터 확장 | 운영 테스트 영속 (사료/간식/케어 등 사전 카테고리 영속) | P2 |
| 7 | `server/src/lib/sizeChart/...` 사이즈표 정책 분기 (의류/하네스 only) | 사료/간식/케어/하우스/헬스/장난감 = 사이즈표 미적용 | P2 |
| 8 | `docs/integration/external-connector-contract.md` SSoT 문서 갱신 | schemaVersion 영역 + 카테고리 enum 본문 변경 (옵션 C 30일 윈도우 영속) | P1 |

**총 8 변경 영역 / 3 P0 + 3 P1 + 2 P2**.

---

## 3. petshop 측 SE-month 추정

| 영역 | 작업량 | 노트 |
|---|:-:|---|
| 1-3 (shared types + Prisma enum + Zod validation) | ~1 SE-day | 단순 enum 확장 |
| 4-5 (카테고리 매핑 라이브러리 + Phase K-10 분기) | ~3-5 SE-day | 신규 카테고리별 자동 매핑 로직 |
| 6 (seed + fixture) | ~1 SE-day | 카테고리 트리 데이터 확장 |
| 7 (사이즈표 정책 분기) | ~2 SE-day | kind 별 분기 + 검증 룰 |
| 8 (문서 갱신) | ~0.5 SE-day | schemaVersion 옵션 C 정합 |
| **총** | **~7.5-9.5 SE-day** (약 1.5 SE-week) | |

---

## 4. 마이그레이션 전략 (영속 5 단계)

### 단계 1 — petshop 측 enum 4→10 확장 (P0, 본 문서 합의 후 7일 내)
- shared types + Prisma enum + Zod validation 동시 적용
- petshop staging 환경에서 신규 카테고리 dry-run 테스트
- 회귀: 기존 4 카테고리 dry-run/create-draft 영속

### 단계 2 — schemaVersion 옵션 C 30일 윈도우 영속 (P1, 단계 1 + 7일)
- `MONGPET_SCHEMA_VERSION` 영역 갱신 (예: `2026-07-15`)
- `SUPPORTED_SCHEMA_VERSIONS = ['2026-07-15', '2026-06-15']` 배열 영속
- 본 R37 변경 = breaking change 아님 (enum 확장만, 기존 enum 영속) → 단 명시 영속 권장

### 단계 3 — CIG OS 측 신규 카테고리 sourcing 라이브 검증 (P0, 단계 1 + 14일)
- CIG OS d2live@mongpet.test 영역에서 FOOD/TREAT/CARE 카테고리 sourcing → petshop dry-run/create-draft 라이브 검증
- 회귀: 기존 4 카테고리 영속 정합

### 단계 4 — 사이즈표 정책 분기 (P2, 단계 1 + 21일)
- kind=FOOD/TREAT/CARE/HOUSE/HEALTH/TOY = 사이즈표 미적용 분기
- kind=APPAREL/HARNESS/LEASH/ACCESSORY = 사이즈표 영속 (기존 정합)
- BE Phase K-12 (사이즈표 검증) 분기 영속

### 단계 5 — 운영 검증 + KPI 측정 (P1, 단계 1 + 30일)
- 사료/간식 카테고리 sourcing run + create-draft + petfit production 영속 운영 검증
- KPI 측정 (CategoryComparison 4→10 확장, 신규 카테고리 매출 추적)

---

## 5. 위험 영역 + 완화

| 위험 | 영향 | 완화 |
|---|---|---|
| 사료/간식 도매처 영속 안 됨 | 신규 카테고리 sourcing 0 결과 | 도매매/오너클랜에 사료 카테고리 영역 영속 사전 확인 (별 작업) |
| 사이즈표 정책 분기 결함 | kind=FOOD 인데 사이즈표 요구 → dry-run reject | 단계 4 (사이즈표 분기) 영속 의무 |
| schemaVersion 호환성 결함 | CIG OS 측 신규 카테고리 dry-run = petshop 측 enum 모름 → 'UNKNOWN_CATEGORY' 에러 | 단계 1 우선 영속 + schemaVersion 영역 영속 후 CIG OS 측 라이브 호출 |
| 카테고리 라벨 한국어 정합 | 사용자 (운영자) 측 UI 라벨 ↔ petshop API 응답 mismatch | PRODUCT_KIND_LABELS SSoT 정합 (CIG OS 측 본 라벨 영속, petshop 측 영문 enum 영속) |

---

## 6. 사장 합의 요청 영역

본 합의 의제 문서 검토 후 **사장 결정 영역 3건**:

### 결정 1: petshop 측 PR 진행 시점
- (a) **즉시 진행** — 1.5 SE-week 영속, 단계 1~5 영속
- (b) **R38+ 영구 영속** — petshop 측 PR 별 시점 결정 (현 CIG OS 측 dry-run/create-draft 시 신규 6 카테고리 = 'UNKNOWN_CATEGORY' 에러 가능성 영속, 4 카테고리만 운영 영속)

### 결정 2: 사료/간식 도매처 영속 검증
- (a) **별 작업 사전 영속** — 도매매/오너클랜 사료 카테고리 영역 영속 확인
- (b) **R37 라이브 검증으로 사후 확인** — CIG OS d2live@mongpet.test 측에서 사료 sourcing → 결과 0 시 도매처 영역 의제 영속

### 결정 3: 사이즈표 정책 분기 우선순위
- (a) **P0 (단계 1 동시 영속)** — 사료 sourcing 라이브 검증 전 사이즈표 분기 영속
- (b) **P2 (단계 4 영속)** — 단계 3 라이브 검증 후 분기 영속

---

## 7. 다음 영역

1. **본 문서 사장 검토 + 결정 3건 영속** (PO 황지원 영역)
2. petshop 측 작업 시점 결정 후 합의 PR 작성 (BE 송민호 + petshop BE 협업)
3. CIG OS 측 신규 카테고리 sourcing 라이브 검증 시점 영속 (Phase A 라이브 영역)
4. PRD §18 #1 변경 (commit `df1094f`) + 본 문서 통합 SSoT 영속

---

## 8. 참고 commit + 산출물

- `df1094f` — R37 Phase D: PRD §18 #1 변경 + CLAUDE.md + 4 인사이트 영속
- `01f13d0` — R37 Phase A 1차: CIG OS ProductKindCode 4→10 확장
- `bddd2c2` — R37 Phase B 3차: page.tsx 카테고리 그룹화 + N차 배지 영속
- `shared/types/connector-contract.ts` (R37 영속, 10 카테고리)
- `PRODUCT_KIND_LABELS` + `PRODUCT_KIND_TIER` SSoT (R37 영속)
