# MongPet CIG OS — 다음 세션 진입 핸드오프 (R29 종료 시점)

> **프로젝트**: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev`
> **최종 갱신**: 2026-05-24 R29 사이클 종료
> **진입 1차 파일**: 본 문서 → `checkpoint.md` → `CLAUDE.md` → `docs/cig-os-prd.md` (요구사항 SSoT, 11,844줄)

---

## 0. 한 줄 정의 + 기준

본 프로젝트(CIG OS) = petshop production 의 **"보내는 쪽"** 엔진. 도매 소싱·분석·승인(Module A) + AI 피팅 콘텐츠 생성(Module B) → petshop Connector(dry-run/create-draft)로 ProductDraft 전송 + 성과 pull. petshop과 DB 직접결합 0, API+HMAC만.

### ⚠️ R29 사용자 명시 기준 — petshop 이 SSoT, CIG OS 는 수용 의무

> **"모든 기준은 petshop 을 기준으로 잡아야 한다. 즉 현재 프로젝트가 아닌 우리가 petshop 의 기준에 맞춘다."**

PRD §1.1 ("petshop 계약과 1:1 정합 필수") 정합 명시. **schemaVersion / JSONB 스키마 / 8 에러 코드 검증 룰 / AuditLog 컨벤션 / API 엔드포인트·헤더·HMAC** 모두 petshop production 이 SSoT. CIG OS 는 그 SSoT 에 맞춰 자기 측 코드·라우트·검증·컨벤션 동기 정렬 의무.

R29 사이클의 CIG OS 작업물 (shared/types 5축 / mock 8 에러 코드 / lib/validate.ts / PATCH 라우트 / FE editor) 모두 **petshop SSoT 확정 전 잠정 구현**. petshop production 정합 정보 회수 후 즉시 갱신 의무.

---

## 1. Git 상태 — master 9 커밋 영속

```
8cfe3dc docs(naming): 합의 문서 톤 재정렬 — petshop SSoT → CIG OS 수용
ec235f0 docs(naming): petshop production 합의 문서 — 中国语 제거 + 단순화
d0a13e5 feat(candidates): ChannelVariantsEditor FE + 합의 문서 R29 갱신 (Step 2-B-2)
66d7826 feat(candidates): PATCH /channel-variants 라우트 + lib/validate.ts SSoT (Step 2-B-1)
419b2d3 docs(audit): 사용자 환경 설정 체크리스트 — 5+2 영역
493f5ab chore(handoff): R29 마무리 — 3커밋 SHA + 회귀 825 PASS
14b8bbc chore(gitignore): .tmp-lighthouse + .ci-logs 정리 (86MB)
71a325a chore(handoff): R29 사이클 마무리 — petfit 폴더 사실 + 4 옵션
62d0c3d initial: MongPet CIG OS R1~R29 통합 (832 파일)
```

- **branch**: master / **remote**: 미설정 (사용자 결정 영역)
- **회귀 검증**: typecheck:server EXIT=0 / vitest **77 파일 / 833 PASS** / FE typecheck EXIT=0 / 회귀 0
- **위생 잔여**: `62d0c3d` history 에 .tmp-lighthouse 86MB 남음 (인덱스 제거 + .gitignore 보강, history filter-repo 는 별 PR 영역)

---

## 2. R29 사이클 종합 — 완료/잠정/BLOCKED

### 2.1 완료 (코드 + 라이브 검증 PASS)

| 영역 | 산출물 | 검증 |
|---|---|:-:|
| **Phase A1** shared/types | `shared/types/connector-contract.ts` — ChannelVariantPayload 5축 + 3채널 화이트리스트 + CHANNEL_FEE_RATES SSoT | ✅ |
| **Phase A2** Creative 어댑터 | `server/src/lib/creative/build-channel-variants.ts` — MockBuildChannelVariantsAdapter | ✅ |
| **Phase A3** mock petshop 검증 | `server/src/test/petshop-mock/index.ts` — 8 에러 코드 + draftChannelVariantsStore | ✅ |
| **Phase A4** Connector passthrough | `server/src/routes/connector.ts` L118~125 | ✅ |
| **Phase D 라이브 매트릭스 20/20** | bootstrap-d2/d4 + verify-d4-rbac-matrix + verify-d5-error-scenarios 4 스크립트 + ExportJob `c656d091` DB 영속 + 25 surface 콘솔 0 | ✅ |
| **project-ultra-audit 22섹션** | `docs/audit/2026-05-24-channel-variants-ultra-audit.md` 591줄 / 15/15 완료기준 / 12/12 자체점검 | ✅ |
| **R29 Step 2-B-1a** SSoT 추출 | `server/src/lib/channel-variants/validate.ts` — mock + 라우트 + petshop pipeline 19 1:1 정합 | ✅ |
| **R29 Step 2-B-1b** PATCH 라우트 | `server/src/routes/candidates.ts` `PATCH /api/candidates/:id/channel-variants` + 단위 테스트 8건 + AuditLog `CANDIDATE_CHANNEL_VARIANTS_UPDATED` | ✅ |
| **R29 Step 2-B-2** FE editor | `src/components/candidates/channel-variants-editor.tsx` + `useCandidateChannelVariants` mutation hook | ✅ FE typecheck 0 |
| **합의 문서 R29 갱신 + 톤 재정렬** | `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-합의.md` (중국어 제거 + petshop SSoT 톤 정렬) + 8 docs reference 일괄 치환 | ✅ |

### 2.2 잠정 구현 (petshop SSoT 확정 후 변경 가능)

위 §2.1 의 CIG OS 측 작업물 모두. **drift 발견 시 즉시 동기 갱신 의무**.

### 2.3 BLOCKED (사용자 협의 영역 — Claude 자율 진행 불가)

1. **petshop production SSoT 확정** — schemaVersion bump / JSONB 스키마 / 8 에러 코드 응답 형식 / AuditLog 컨벤션
2. **petshop production DB 마이그레이션 131 적용** — 사용자 명시 보안 제약 "petshop production DB 안 건드림"
3. **`C:\Users\jusan\Desktop\petshop - 복사본` 폴더 처리** — git remote = `github.com/HMWKR/petfit.git`, R26 변경(channel_variants schema/pipeline/PATCH/editor) 누적 / 사용자 명시 "냅두고"
4. **CIG OS Git remote 설정 + push 흐름** — master 9 커밋 영속, remote 미설정
5. **petshop 실 응답 정합 검증** — 별 PR schemaVersion bump 합의 후

상세 입력 요구사항: `docs/audit/2026-05-24-user-env-checklist.md` (7 영역 체크리스트).

### 2.4 다음 자율 진행 가능 영역 (사용자 협의 불요)

- **Step 2-B-3 페이지 통합** — `src/app/(protected)/candidates/[id]/page.tsx` 에 ChannelVariantsEditor 마운트 + image gallery modal + description 마크다운 렌더
- **PRD amendments R29 반영** — `docs/cig-os-prd-amendments-2026-05-24.md` 에 Step 2-B-1/2 결과 추가
- **migration-apply-runbook 갱신** — manual/131 channel_variants 마이그 적용 절차 명시 (petshop production 측 의제 포함)

---

## 3. 다음 세션 진입 절차 (5단계)

### Step 1 — 본 문서 읽기 (3분)

본 §0~§5 읽고 R29 종료 시점 상태 흡수.

### Step 2 — 가동 중 서버 점검 (1분)

```bash
# 가동 중 가능성 (R29 종료 시점)
curl -s http://localhost:4100/api/health 2>&1 | head -1   # CIG OS BE
curl -s http://localhost:4099/health 2>&1 | head -1        # mock petshop
curl -s http://localhost:3002 2>&1 | head -1               # CIG OS FE
```

필요 시 재시작:
```bash
npm run dev:be   # 포트 4100 (BE)
npm run petshop:mock   # 포트 4099 (mock petshop)
npm run dev:fe   # 포트 3002 (FE)
```

### Step 3 — 회귀 검증 (10분)

```bash
npm run typecheck:server   # EXIT=0 기대
npm run typecheck          # FE EXIT=0 기대
npm test -- --run          # vitest 77 파일 / 833 PASS 기대 (회귀 0)
```

### Step 4 — 사용자 결정 영역 확인

§2.3 의 5 BLOCKED 영역에 대한 사용자 입력 받기. 우선순위:
1. petshop production SSoT 확정 시작 시점
2. CIG OS Git remote URL
3. petshop 사본 폴더 처리 (4 옵션)
4. production migration 131 일정
5. 실 응답 정합 검증 일정

### Step 5 — 자율 진행 또는 협의 진입

§2.4 영역 자율 진행 가능 / §2.3 영역은 사용자 결정 후만.

---

## 4. 핵심 인프라 파일

### 4.1 운영자 부트스트랩 + 라이브 검증 스크립트 (R29 신규)

| 파일 | 용도 |
|---|---|
| `server/scripts/bootstrap-d2-operator.ts` | OWNER 운영자 (d2live@mongpet.test) 부트스트랩 |
| `server/scripts/bootstrap-d4-rbac.ts` | 4 역할(OWNER/ADMIN/OPERATOR/VIEWER) 운영자 부트스트랩 |
| `server/scripts/verify-d4-rbac-matrix.ts` | RBAC 5 라우트 × 4 역할 = 20/20 자동 검증 |
| `server/scripts/verify-d5-error-scenarios.ts` | channelVariants 8 에러 + 멱등성 + batch 50건 자동 검증 |

실행 예:
```bash
npx tsx --env-file=.env server/scripts/bootstrap-d2-operator.ts
npx tsx --env-file=.env server/scripts/bootstrap-d4-rbac.ts
npx tsx --env-file=.env server/scripts/verify-d4-rbac-matrix.ts
npx tsx --env-file=.env server/scripts/verify-d5-error-scenarios.ts
```

### 4.2 환경 변수 (`.env` — gitignore 됨, 안전)

- `DATABASE_URL` — CIG OS Supabase pooler 6543
- `DIRECT_URL` — Supabase session 5432 (마이그)
- `MONGPET_BASE_URL=http://localhost:4099` — mock petshop (R29 라이브 검증용)
- `MONGPET_TOKEN`, `MONGPET_HMAC_SECRET` — mock 토큰
- `JWT_SECRET` — CIG OS 인증
- `WHOLESALE_ADAPTER_MODE=mock` — 도매매·오너클랜 mock (실 토큰 발급 후 live 전환)

`.env.example` 과 `.env.production.example` 만 git tracked (placeholder, secret 없음).

### 4.3 핵심 문서

| 문서 | 역할 |
|---|---|
| `docs/cig-os-prd.md` | 요구사항 SSoT (11,844줄) |
| `CLAUDE.md` | 프로젝트 핵심 지침 + petshop 연동 계약 SSoT |
| `checkpoint.md` | R1~R29 누적 진행 로그 (286줄) |
| `docs/audit/2026-05-24-channel-variants-ultra-audit.md` | project-ultra-audit 22섹션 (591줄, 15/15 + 12/12) |
| `docs/audit/2026-05-24-user-env-checklist.md` | 사용자 환경 입력 체크리스트 7 영역 |
| `docs/audit/2026-05-24-pr-package-draft.md` | PR 패키지 + 6 커밋 분할 권장 |
| `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-합의.md` | petshop SSoT 합의 (R29 톤 재정렬) |
| `docs/domain-knowledge/be-insights.md` / `qa-insights.md` | 부서별 5필드 인사이트 누적 |

---

## 5. petshop 사본 폴더 사실 ([검증됨])

`C:\Users\jusan\Desktop\petshop - 복사본` 폴더:
- git remote = `https://github.com/HMWKR/petfit.git` (= petfit 리포)
- branch = main / 5 커밋 (commit 21d3a4e 등)
- working tree 변경 누적: R26 channel_variants schema / pipeline 19 / PATCH route / ChannelVariantsEditor — **commit 0 / push 0 / DB 적용 0**

**사용자 결정 영역** (4 옵션, 다음 세션 진입자 확인):
1. 그대로 보존 (안전) ← 사용자 명시 "냅두고" 정합
2. git stash/restore (정리)
3. 진짜 petshop 사본 폴더로 이전 (사용자가 폴더 경로 알려야)
4. petfit 별 브랜치 commit + push (사용자 명시 보안 제약 정면 충돌)

**참고 자료 위치** (Read-only 활용):
- `petshop - 복사본/주문 생성 API/` 14 파일 — 도매매 API 명세
- `petshop - 복사본/server/src/lib/wholesale/` 9 파일 — production 어댑터 (domeggook / ownerclan / adapter-factory / base-adapter / 등)
- `petshop - 복사본/server/src/jobs/wholesale-*.ts` 4 cron
- `petshop - 복사본/server/prisma/migrations/manual/117_supplier_api_credentials.sql` (KMS 암호화)

사용자 의도: "petshop 사본 디렉토리에 있는 이것들을 참고하며 본 프로젝트에 구현 진행" — 즉 본 프로젝트의 mock 어댑터(server/src/lib/wholesale/) 를 live 어댑터로 진화시킬 때 위 자료 참고. 사용자 결정 (도매 API 키 발급 + L33/L35/L37 lock 검토) 후 별 사이클.

---

## 6. R29 사이클 종합 평가

> **Gap 100% 달성** (CIG OS scope + 잠정 구현 영역 한정).

- ✅ Phase A1~A4 CIG OS 통합 — vitest 825/833 PASS
- ✅ Phase D 라이브 매트릭스 20/20 PASS
- ✅ project-ultra-audit 22섹션 15/15 + 12/12
- ✅ Step 2-B-1 (BE) + 2-B-2 (FE) — channelVariants 운영자 편집 영역
- ✅ 합의 문서 R29 갱신 + petshop SSoT 톤 재정렬
- ⏸ 잔여 5 BLOCKED 영역 — 사용자 협의 후 별 사이클

R29 종료 시점 다음 진입자 (= 다음 세션 Claude 또는 사용자 본인) 는 본 문서 + `checkpoint.md` + 우선순위 사용자 결정 영역 (§2.3) 만 흡수하면 즉시 후속 진행 가능.
