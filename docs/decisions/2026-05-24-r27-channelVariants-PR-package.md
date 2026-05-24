# [NEW-5/Connector] CIG OS channelVariants 통합 + petshop 사본 import workflow 갱신 (PR 패키지)

> **작성자**: 강도현 (MongPet CEO / BizLead)
> **작성일**: 2026-05-24 (Phase E)
> **상태**: PR body 초안 — 사용자 명시 sign-off 대기
> **petshop cross-link**: `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-PR-package.md`

---

## 요약

NEW-5 다채널 동시 등록 의제는 R22-4 사용자 합의로 **옵션 B (petshop 발행 위임 + CIG OS 채널별 메타데이터 생성)** 가 채택되었다. 본 PR은 CIG OS Connector → petshop import → ProductDraft → publish → Product mirror 파이프라인에 `channelVariants` 5축 (copy / images / utm / pricing / policy) × 3 채널 (coupang / smartstore / gmarket) 통합을 도입한다. Phase A (CIG OS, R22-4~R23) + Phase C (petshop 사본, R24, C1~C4 4팀 spawn) 양 트랙으로 진행했고, 본 PR 패키지는 양 리포의 변경 인벤토리·회귀 결과·sign-off 의제를 한 트랙으로 정리한다. **18-lock #10 본문 변경 0** — 재해석만으로 **#21 신설** (다채널 발행 책임 분리). HMAC canonical 변경 0, schemaVersion `2026-05-22` → `2026-06-15` 양 리포 동시 갱신은 별 PR + 사용자 sign-off 후.

---

## 1. 변경 인벤토리 (양 트랙)

### 1-A. Phase A — CIG OS 4팀 spawn (R22-4~R23)

| 영역 | 담당 | 산출물 | 상태 |
|---|---|---|---|
| shared/types | 송민호 BE | `shared/types/product-draft-channel-variants.ts` 신규 (Zod 스키마 + ChannelVariant interface) | 완료 |
| Prisma | 임채원 DB | `ProductDraft.channelVariants` JSONB 필드 추가 (마이그레이션 SQL 영속) | 완료 |
| Connector | 김태훈 CTO | `POST /api/export/mongpet/dry-run` / `create-draft` 양 핸들러에 5축 primitive 통과 | 완료 |
| FE 폼 | 김하은 FE | 운영자 콘솔 ProductDraft 작성 폼에 channelVariants 5축 입력 (Phase D-pre 동시) | 완료 |
| 단위테스트 | 양호석 QA | 회귀 0 + 신규 케이스 추가 | **825 PASS** |

### 1-B. Phase C — petshop 사본 4팀 spawn (R24, /loop C1~C4)

| 영역 | 담당 | 산출물 | 상태 |
|---|---|---|---|
| Prisma | petshop DB | ProductDraft + Product 모델 `channelVariants` 컬럼 추가 (마이그 131) | 완료 |
| pipeline | petshop BE | `validateChannelVariantsStage` 19단계 신규 (5축 primitive 검증) | 완료 |
| publish | petshop BE | publish 트랜잭션에서 ProductDraft.channelVariants → Product.channelVariants 1:1 mirror | 완료 |
| e2e | petshop QA | dry-run → create-draft → publish → Product mirror 풀체인 11 PASS | **e2e 11 PASS** |

### 1-C. 변경 파일 매트릭스 (총 19 파일)

#### CIG OS (11 파일)
1. `shared/types/product-draft-channel-variants.ts` (신규)
2. `shared/types/connector-contract.ts` (channelVariants 필드 노출)
3. `prisma/schema.prisma` (ProductDraft.channelVariants JSONB 추가, schema 라인 1201+)
4. `prisma/migrations/<r27_channelvariants>/migration.sql` (수동 SQL — apply 채널: `supabase-mongpet` MCP `apply_migration`)
5. `server/src/routes/export.ts` (Connector dry-run/create-draft 5축 primitive 통과)
6. `server/src/lib/connector-client.ts` (HMAC canonical 변경 0 검증)
7. `server/src/lib/channel-variants-validator.ts` (신규 — Zod 스키마 SSoT)
8. `src/app/(operator)/sourcing/[id]/page.tsx` (FE 폼 — channelVariants 5축 입력)
9. `src/components/operator/channel-variants-editor.tsx` (신규 FE)
10. `server/tests/unit/channel-variants.test.ts` (신규 단위테스트)
11. `e2e/connector-channel-variants.spec.ts` (Phase D-pre 라이브 검증 시나리오 스켈레톤)

#### petshop 사본 (8 파일)
1. `prisma/schema.prisma` (ProductDraft + Product `channelVariants` JSONB 추가)
2. `prisma/migrations/131_channelvariants/migration.sql` (수동 SQL — apply 채널: `supabase-petfit` MCP `apply_migration`)
3. `shared/types/import-request.ts` (channelVariants 필드 노출)
4. `server/src/routes/admin/import/product-drafts.ts` (validateChannelVariantsStage 19단계 통합)
5. `server/src/lib/import-pipeline/stages/validate-channel-variants.ts` (신규)
6. `server/src/services/publish.ts` (ProductDraft → Product 1:1 mirror)
7. `server/tests/integration/channel-variants-publish.test.ts` (신규)
8. `e2e/import-channelvariants-publish.spec.ts` (dry-run → create-draft → publish → Product mirror 11 PASS)

---

## 2. 회귀 결과 종합

| 트랙 | 테스트 종류 | 결과 |
|---|---|:--:|
| Phase A (CIG OS) | 단위테스트 | **825 PASS** (회귀 0) |
| Phase C (petshop 사본) | 단위 + 통합 | **1259 PASS** (회귀 0) |
| Phase C (petshop 사본) | e2e (import → publish 풀체인) | **e2e 11 PASS** |
| **합계** | — | **2095 PASS / 회귀 0건** |

### 회귀 0 검증 포인트
- HMAC canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` 변경 0 (헤더 6종 그대로)
- `X-MongPet-Schema-Version` 기본값은 `2026-05-22` 유지 (별 PR 갱신)
- 기존 ProductDraft 핸들러 backward compatible (channelVariants 필드 옵셔널)
- 기존 publish 트랜잭션 격리 (channelVariants 미존재 시 기존 흐름 그대로)

---

## 3. 18-lock 정합 명시

| lock | 본문 변경 | 정합 |
|:--:|:--:|---|
| #4 권리 불명확 SKU 광고 금지 | 0 | 채널별 변형 이미지에도 동일 적용 |
| #6 MVP 수동 Export | 0 | 다채널도 ProductDraft 까지만, 게시는 petshop 운영자 |
| #8 Owner/Admin override + Audit Log | 0 | 가격 가이드 override + 채널별 롤백에 모두 적용 |
| **#10 범용 Sourcing Engine + MongPet Connector** | **0 (재해석만)** | 다채널 Connector 확장은 추상화 보전과 정합 |
| **#21 다채널 발행 책임 분리 (신규)** | **신설** | amendments §1-D 인용, 본 PR로 sign-off |

---

## 4. cross-link

### CIG OS → petshop
- amendments #21: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\cig-os-prd-amendments-2026-05-24.md` §1-D
- 협의-AGENDA: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\decisions\2026-05-24-R23-channelVariants-petshop-production-協議-AGENDA.md`
- NEW-5 ADR: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev\docs\decisions\2026-05-24-NEW-5-multi-channel-eval.md`
- COMPLETED-REPORT (petshop 측): `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-COMPLETED-REPORT.md`

### petshop → CIG OS
- petshop PR body: `C:\Users\jusan\Desktop\petshop - 복사본\docs\decisions\2026-05-24-cig-os-channelVariants-PR-package.md`
- 통합 계약 SSoT: `C:\Users\jusan\Desktop\petshop - 복사본\docs\integration\external-connector-contract.md` (schemaVersion `2026-06-15` 갱신 대기)

---

## 5. 사용자 명시 sign-off 영역 (체크리스트)

> **임의 판단 절대 금지** — 아래 영역은 사용자 명시 승인 후만 진행. PR 패키지는 향후 다채널/Connector 작업의 reference template.

```
[ ] PRD §18 #21 본문 편입
    → docs/cig-os-prd.md:1458 이후 #21 항목 직접 편집
    → CLAUDE.md 압축본 18-lock 동기화
    → 18-lock #10 본문은 변경 0 (재해석만)

[ ] schemaVersion 2026-05-22 → 2026-06-15 갱신 (양 리포 동시)
    → CIG OS: shared/types/import-request.ts + X-MongPet-Schema-Version 기본값
    → petshop: docs/integration/external-connector-contract.md 헤더 + Zod 스키마
    → docs/integration/schema-version-matrix.md 신규 (양 리포 미러)
    → 양 리포 동시 머지, backward compatibility 30일 deprecated

[ ] Phase D Playwright 라이브 검증 진행
    → 쿠팡 staging → 스마트스토어 staging → G마켓 staging 순
    → Chrome MCP 우선 호출 (mcp__claude-in-chrome__*)
    → Playwright는 Chrome MCP 불가 시 fallback only

[ ] petshop staging 가동 + 토큰 발급
    → Bearer Token + HMAC Secret 발급
    → schemaVersion 헤더 갱신 시퀀스 점검
    → Connector dry-run/create-draft 라이브 호출 1회 (인증·HMAC 검증)
```

---

## 6. 사용자가 다음 중 하나를 명시해야 PR 머지 진행

```
[ ] 옵션 가-1: "PRD 본문 편입 + schemaVersion 갱신 + Phase D 진행"
    → 본 PR 패키지 머지 → amendments #21 PRD 본문 편입 PR → schemaVersion 갱신 PR (양쪽 동시)
    → Phase D Playwright 라이브 검증 진입

[ ] 옵션 가-2: "현재까지 보존 + Phase D 보류"
    → 본 PR 패키지 머지만 → PRD 본문 편입 보류 → schemaVersion 갱신 보류
    → Phase D 라이브 검증 보류 (양 리포 상태 영속 보존)

[ ] 옵션 가-3: "특정 항목만 변경 (텍스트 명시)"
    → 사용자 명시 텍스트 그대로 채택
    → 임의 해석 0
```

---

## 7. PR 패키지 reference template 의제

> 본 PR 패키지는 향후 다른 다채널/Connector 작업의 reference template 로 영속 보관한다.

- **포맷**: 요약 → 변경 인벤토리 매트릭스 → 회귀 결과 → 18-lock 정합 → cross-link → sign-off 체크리스트
- **장점**: Phase A/C 양 트랙 진행 결과를 한 트랙으로 정리, 양 리포 cross-link 명시, 사용자 명시 sign-off 영역 분리
- **재사용 시나리오**: NEW-3 Ads Spy / NEW-7 Reverse Image / 향후 채널 추가 (11번가 / 인터파크 / 옥션) 모두 동일 템플릿 적용

---

## 8. 부록 — Phase 진행 결과 인용

### Phase A 결과 (CIG OS, R22-4~R23)
- `shared/types/product-draft-channel-variants.ts` 신규 (Zod 스키마)
- `ProductDraft.channelVariants` JSONB 필드 (마이그레이션 SQL 영속)
- 단위테스트 **825 PASS** (회귀 **0건**)
- HMAC canonical 변경 **0**

### Phase B 결과 (계약 정합, R23 후반)
- `shared/types/` 양 리포 미러링 완료
- HMAC canonical 변경 0 검증 완료
- `X-MongPet-Schema-Version` 갱신 시퀀스 합의 (양쪽 동시 머지 + 30일 deprecated)

### Phase C 결과 (petshop 사본, R24, C1~C4)
- petshop ProductDraft + Product 어댑터 확장
- `POST /api/admin/import/product-drafts/dry-run` 5축 primitive 통과
- `POST /api/admin/import/product-drafts` 실 commit 통과
- pipeline `validateChannelVariantsStage` 19단계 추가
- publish 트랜잭션 ProductDraft → Product 1:1 mirror
- 회귀 **0건** + e2e **11 PASS** (R24 사본 결과)

### Phase D-pre 결과 (FE 폼 동시 진행)
- 김하은 FE 채널별 메타데이터 입력 폼 완료
- 라이브 Playwright 검증은 Phase D 사용자 sign-off 후

---

**다음 진행**: 사용자 sign-off (옵션 가-1 / 가-2 / 가-3) 명시 대기.
