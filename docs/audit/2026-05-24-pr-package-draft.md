# Phase E2 PR 패키지 — R23-NEW-5 channelVariants 통합 (R29 사이클 산출물)

> **작성일**: 2026-05-24 / **사이클**: R29 / **상태**: PR 본문 + 6 커밋 분할 초안. 사용자 `push` 명시 시 진행.
> **참조**: `docs/audit/2026-05-24-channel-variants-ultra-audit.md` (591줄 검수 산출물)

---

## PR 본문 초안

```markdown
## What

R23-NEW-5 channelVariants (3채널 × 5축 다채널 발행 메타데이터) — CIG OS 통합 + petshop 사본 코드 정합 + 라이브 매트릭스 20/20 + project-ultra-audit 22섹션.

3 채널: coupang(feeRate 0.078) / smartstore(0.0585) / gmarket(0.07).
5 축: copy / images / utm / pricing / policy.

## Why

PRD §1.1 R23-NEW-5 옵션 B "다채널 발행 메타데이터 위임" — CIG OS 운영자가 후보 승인 시 채널별 카피·이미지·UTM·수수료·광고 정책을 자동 초안 + 운영자 검수 → petshop ProductDraft.channelVariants JSONB 영속 → 게시 시 Product.channel_variants 1:1 mirror. 채널별 알고리즘(쿠팡 SEO / 스마트스토어 검색어 / G마켓 헤드라인) 정합 카피 차등으로 ROAS 손실(동일 카피 사용 시 −50% 추정) 회피.

## Impact

### 코드 정합 (PASS)
- **vitest CIG OS**: 825 PASS (channel-variants 단위 + connector e2e 11)
- **vitest petshop 사본**: 1259 PASS (pipeline 19 + PATCH transaction + ChannelVariantsEditor 11 unit)
- **typecheck:server**: EXIT=0 / **lint:server**: 0 warning

### 라이브 매트릭스 (Phase D 20/20 PASS)
- **D-2 Connector 흐름**: 운영자 부트스트랩 → 신규 sourcing run → candidate SQL injection → dry-run HTTP 200 → create-draft HTTP 201 → ExportJob `c656d091-4083-4af6-8fc2-632fb37f0b98` (status=DRAFT_CREATED) DB 영속 (3채널 × 5축 전수)
- **D-3 표면**: Playwright MCP 25 surface 라이브 진입 + 콘솔 에러 0건
- **D-4 RBAC**: 5 라우트 × 4 역할 = 20/20 ground truth 일치 (`verify-d4-rbac-matrix.ts`)
- **D-5 에러 시나리오**: 8 에러 코드 + 멱등성(동일 jobId/draftId) + batch 50건 PASS (`verify-d5-error-scenarios.ts`)

### project-ultra-audit 22섹션 (Gap 100%)
- **산출물**: `docs/audit/2026-05-24-channel-variants-ultra-audit.md` (591줄)
- **완료 기준**: 15/15 충족
- **자체 점검**: 12/12 통과

### SSoT 책임 분리 (drift 0 보장)
- shared/types(타입) → build-channel-variants(생성) → connector buildExportPackage L118~125(passthrough) → mock validateChannelVariants ↔ petshop pipeline 19(값/적용 1:1)
- 세 SSoT가 동일 8 에러 코드 + 5축 + 3채널 화이트리스트 + feeRate [0, 0.2] 인용 기반 일치

### 잔여 BLOCKED (사용자 협의 영역)
1. petshop 사본 dev runtime UI 라이브 — staging 인프라 필요
2. petshop 실 production DB 마이그레이션 131 — 사용자 협의 영역
3. petshop 실 응답 정합 — 별 PR schemaVersion bump 합의 후

## Test plan
- [x] vitest 825 PASS (CIG OS)
- [x] vitest 1259 PASS (petshop 사본)
- [x] e2e 11 PASS (connector channel-variants)
- [x] FE editor unit 11 PASS (petshop 사본)
- [x] typecheck:server EXIT=0
- [x] lint:server 0 warning
- [x] D-2 ExportJob c656d091 DB 영속 SELECT 확인
- [x] D-3 25 surface Playwright MCP 라이브 + 콘솔 에러 0
- [x] D-4 RBAC 5×4=20/20 PASS
- [x] D-5 8 에러 + 멱등 + batch 50건 PASS
- [x] project-ultra-audit 22섹션 15/15 + 12/12
- [ ] petshop 사본 dev runtime 라이브 (사용자 협의 후)
- [ ] petshop 실 production migration (사용자 협의 후)

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
```

---

## 6 커밋 분할 권장

| # | 커밋 메시지 | 변경 파일 | 비고 |
|:-:|---|---|---|
| 1 | `feat(shared/types): add ChannelVariantPayload 5축 + 3채널 화이트리스트 + CHANNEL_FEE_RATES (R23-NEW-5 Phase A1)` | `shared/types/connector-contract.ts` | 송민호 |
| 2 | `feat(creative): MockBuildChannelVariantsAdapter 채널별 카피 차등 (R23-NEW-5 Phase A2)` | `server/src/lib/creative/build-channel-variants.ts` + factory + 단위 테스트 | 한서윤 |
| 3 | `feat(petshop-mock): validateChannelVariants 8 에러 코드 + draftChannelVariantsStore (R23-NEW-5 Phase A3)` | `server/src/test/petshop-mock/index.ts` + petshop-mock.test.ts | 임채원 |
| 4 | `feat(connector): channelVariants passthrough in buildExportPackage (R23-NEW-5 Phase A4)` | `server/src/routes/connector.ts` L118~125 + connector-channel-variants.test.ts | 송민호 |
| 5 | `feat(petshop-copy): ProductDraft + Product channel_variants JSONB + pipeline 19 + PATCH + editor (R23-NEW-5 Phase B+C)` | petshop 사본 5 파일 + manual/131_*.sql + e2e 10 + editor unit 11 | 송민호+김하은 |
| 6 | `chore(scripts+audit): bootstrap-d2/d4 + verify-d4/d5 + ultra-audit 22섹션 (R23-NEW-5 Phase D+E)` | `server/scripts/*.ts` × 4 + `docs/audit/*.md` × 2 + `docs/domain-knowledge/{qa,be}-insights.md` R29 절 + `checkpoint.md` R29 | 박지훈 |

> **커밋 분할 근거**: 각 Phase 의 책임 분리 — Phase A1 타입(다른 부 의존성 없음) → A2 생성(타입 의존) → A3 검증 mock(타입 의존) → A4 passthrough(타입 의존) → B+C petshop 사본(별 프로젝트, 독립 PR 가능) → D+E 스크립트 + 산출물(검수 영역).

> **Push 명시 대기**: 사용자 협의 영역 (Phase B+C 의 petshop 사본은 별 리포 — push 결정은 사용자 책임).

---

## 사용자 결정 필요 영역

### Git 상태 사실 명시 (R29 사이클 발견 — 2026-05-24)

> **본 리포 `mongpet-dropship-os-dev` 의 `master` 브랜치에 커밋이 0건이며 모든 파일이 untracked 상태**.
>
> 즉 R1~R29 전체 사이클의 변경 (Turn 1~6 + 채널변형 통합 + audit 산출물 591줄 + 라이브 스크립트 4 + insights 6 파일 + checkpoint 285줄) 이 **단 한 번도 커밋되지 않음**.

**근거**:
- `git status --short` 출력: 모든 파일이 `??` (untracked)
- `git log --oneline -5` 출력: `fatal: your current branch 'master' does not have any commits yet`

**사용자 명시 사항** (CLAUDE.md / 글로벌 safety):
- "Only create commits when requested by the user"
- Claude 자율 commit/push 금지 — 사용자가 명시할 때까지 보류

**근본 원인 분석 — "정말 이게 근본 원인인가?"**:
1. 표면: "PR 패키지가 6 커밋 분할" 권장 (위 §6 커밋 분할 표)
2. 근본: master 에 base commit 0 → 6 커밋 "분할"의 의미가 다름 — 6 커밋이 모두 신규이며 history 시작점부터 누적
3. 장기적 선택: ① 초기 커밋 1개 (R29 + 이전 R 사이클 모두 통합 — "scaffold + R23-NEW-5") vs ② R1~R29 분할 복원 (역사적 정확성 — 작업량 대비 가치 낮음) vs ③ R29 만 단일 커밋 + 이전 R 사이클은 "scaffold" 1 커밋으로 묶음 (실용적)

### 사용자 결정 필요 항목 (3건)

1. **(P0)** Git 초기화 결정:
   - 옵션 A — 단일 통합 초기 커밋 (R1~R29 전체를 "initial: MongPet CIG OS R1~R29 통합" 1 커밋으로) + R29 audit 산출물 별도 6 커밋 ← **권장 (실용)**
   - 옵션 B — R29 만 단일 커밋 + scaffold 1 커밋 (R1~R28은 scaffold 로 묶음)
   - 옵션 C — 역사적 정확성 (R1~R29 분할 복원) — 작업량 폭발, 의미 낮음
2. **(P0)** Remote / 푸시 흐름:
   - `git remote -v` 확인 필요 — origin 설정?
   - private GitHub 리포 + main 브랜치 보호 규칙?
   - PR 흐름 (feature/r29-channel-variants → main) vs master 직접 push?
3. **(P0)** petshop 사본 push:
   - 별 리포 (`C:\Users\jusan\Desktop\petshop - 복사본` — 사본 origin remote 확인 필요)
   - 사본 → production 동기화 흐름 (사용자 협의 영역)
4. **(P1)** production migration 131:
   - 사용자 협의 후 사본 검증 → production apply 순서 (Claude 자율 진행 금지)

### 다음 사이클 권장 (자율 진행 가능 영역)

- 본 PR draft 외 추가 산출물 없음. 라이브 매트릭스 + audit + insights + checkpoint 모두 누적 완료.
- 자율 진행 추가 작업이 모두 사용자 협의 영역에 도달 → /loop 종결 권장.
