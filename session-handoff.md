# MongPet CIG OS — 세션 핸드오프

> 이 프로젝트(`mongpet-dropship-os-dev`)에서 직접 이어가기 위한 인계 문서.
> 진입 1차 파일: 이 문서 → `checkpoint.md` → `CLAUDE.md` / 작성: 2026-05-23 / **최종 갱신: 2026-05-24 R29 사이클**
> **요구사항 SSoT**: `docs/cig-os-prd.md` (11,844줄 — 36모델·API 3군·Guardrail 5종·18 lock·MVP Phase 원본 + 원문 부록)

---

## 🚨 R29 사이클 마무리 (2026-05-24) — 다음 세션 진입 시 최우선 확인 사항

### A. CIG OS 본 리포 상태 (R29 마무리 종합)
- **Git**: master 3 커밋 / branch=master / remote=미설정
  - `62d0c3d` initial: R1~R29 통합 (832 파일)
  - `71a325a` chore(handoff): R29 사이클 마무리 — petfit 폴더 사실 + 4 옵션 결정 영역
  - `14b8bbc` chore(gitignore): .tmp-lighthouse + .ci-logs 추가 + 인덱스 제거 (832→479 파일 / 86MB 정리)
- **회귀 검증** [검증됨]: typecheck:server EXIT=0 + vitest 76 files / 825 PASS (`62d0c3d` 직후 검증)
- **위생 잔여**: `62d0c3d` history 에 .tmp-lighthouse/ 86MB 남음 — push 시 비효율. 별 PR `git filter-repo` 의제 (destructive, 사용자 협의 영역)
- **라이브 매트릭스 4종 PASS**: D-2 ExportJob `c656d091-4083-4af6-8fc2-632fb37f0b98` 영속 / D-3 25 surface 콘솔 0 / D-4 RBAC 20/20 / D-5 8 에러+멱등+batch 50
- **audit 산출물**: `docs/audit/2026-05-24-channel-variants-ultra-audit.md` (591줄, 22섹션 15/15 완료기준 + 12/12 자체점검)
- **PR 패키지 초안**: `docs/audit/2026-05-24-pr-package-draft.md` (6 커밋 분할 권장 + Git 0커밋 사실 명시)
- **인사이트 누적**: `docs/domain-knowledge/qa-insights.md` + `be-insights.md` R29 신규 절 / `checkpoint.md` R29 항목 (285→286줄)

### B. ⚠️ petshop 사본 폴더 = petfit 리포 사실 확인 필요 (사용자 결정 영역)

**검증된 사실** [2026-05-24 R29 사이클 발견]:
- 사용자가 "petshop 사본"이라 명시한 `C:\Users\jusan\Desktop\petshop - 복사본` 폴더의 git remote 가 **`https://github.com/HMWKR/petfit.git`** (branch=main)
- R26 Phase B+C 변경(channel_variants schema/pipeline/PATCH route/ChannelVariantsEditor) 이 해당 폴더의 working tree 에 누적되어 있음 (commit 안 됨, push 안 됨)
- 신규 파일: `server/prisma/migrations/manual/131_add_channel_variants_to_product_draft_and_product.sql` (untracked)
- 수정 파일: `server/prisma/schema.prisma` (channelVariants Json? 컬럼 추가)
- 추가 파일: `server/src/routes/admin/import/pipeline/19-channel-variants.ts` (신규)
- **DB 마이그레이션 131 미적용** (사용자 명시 협의 영역 정합 — 자율 진행 차단됨)

**충돌 사항** (사용자 명시):
- 사용자 보안 제약: "petfit 안 건드림"
- 사용자 보안 제약: "현재 프로젝트 말고 다른 DB와 관련된건 일단 냅둬"
- 위 두 제약과 R26 Phase B+C 의 변경 위치(petfit 폴더 working tree) 가 정합 불일치

**다음 세션 사용자 결정 필요** (4 옵션):
1. R26 변경 사항 그대로 working tree 보존 (push/commit 금지 유지) — 가장 안전
2. R26 변경 사항 git stash 또는 discard — petfit 리포 working tree 정리
3. 진짜 petshop 사본 폴더 위치 확인 후 변경 이전 (사용자가 의도한 폴더로 옮김)
4. R26 변경을 petfit 의 별 브랜치(예: `feature/channel-variants-from-cigos`)로 commit + push (사용자 명시 승인 시만)

### C. Git push 결정 (CIG OS 본 리포 — 별 영역)
- **현재 상태**: `master` 1 커밋 (`62d0c3d`) / remote 미설정
- **다음 세션 결정**: remote 설정 + main branch push 흐름 + GitHub PR 생성 (사용자 명시 영역)

### D. 잔여 BLOCKED (사용자 협의 영역 — Claude 자율 진행 금지)
1. petshop 사본 dev runtime UI 라이브 진입 — staging 인프라 필요 + 위 B 영역 결정 우선
2. petshop 실 production DB 마이그레이션 131 적용 — 사용자 협의 후 별 라운드
3. petshop 실 응답 정합 + schemaVersion bump — 별 PR 합의 후

### E. 가동 중인 서버 (다음 세션 진입 시 확인)
- CIG OS BE 포트 4100 (tsx watch + .env 로드) — 가동 중일 가능성
- mock petshop 포트 4099 (npm run petshop:mock) — 가동 중일 가능성
- CIG OS FE 포트 3002 (next dev) — 가동 중일 가능성

**다음 세션 진입 절차**:
1. 본 §A~§E 5섹션 읽고 R29 상태 이어받기
2. 위 §B 4 옵션 중 사용자 결정 확인 후 진행
3. 가동 중 서버 확인 후 필요 시 재시작 또는 종결

---

## 0. 한 줄 정의

petshop(MongPet Select)의 **"보내는 쪽"** 엔진 — 도매 상품 소싱·분석·승인(Module A) + AI 피팅 콘텐츠 생성(Module B) → petshop Connector(dry-run/create-draft)로 ProductDraft 전송 + 성과 pull. petshop과 DB 직접결합 0, API+HMAC만.

## 1. 완성됨 (검증 통과)

### BE (Fastify 4.28 + Prisma 5.22, 포트 4100) — `npm run typecheck:server` EXIT=0
- `prisma/schema.prisma` — **36 모델**(Sourcing 11 + Creative 15 + Shared 10) + 16 enum
- `server/src/lib/` — prisma(싱글톤) / wholesale-adapter(mock 도매매·오너클랜) / opportunity-score(0~100) / guardrail(5종) / mongpet-connector(petshop HMAC 클라이언트)
- `server/src/middleware/auth.ts` — JWT authenticate + requireRole(RBAC)
- `server/src/routes/` — sourcing / candidates / connector / creative / creative-posts / performance
- `server/src/utils/response.ts` + `server/src/index.ts`(전 라우트 register)
- `shared/types/connector-contract.ts` — petshop 공유 계약(schemaVersion 2026-05-22)

### 테스트 — **22 PASS** (`npm test`)
- `server/src/test/opportunity-score.test.ts`(8) + `guardrail.test.ts`(14)

### FE scaffold (Next 14, 포트 3002) — `npm run typecheck` EXIT=0
- `next.config.js` / `tailwind.config.ts` / `postcss.config.js`
- `src/app/{globals.css,layout.tsx,providers.tsx,page.tsx}`(홈 대시보드 + React Query)
- `src/lib/api.ts`(JWT 헤더 + 표준 응답 언래핑)

### 보안
- `npm install` 완료(541 pkg). **critical 0**(fast-jwt 6.2.4 override + next 14.2.35 패치). high 3(fast-uri/glob/next dev·major)은 의제 — `checkpoint.md` 참조.

## 2. 미완 (다음 작업, 우선순위 순)

1. ~~**BE 로그인 route**~~ ✅ 완료 — `server/src/routes/auth.ts`: `POST /api/auth/login`(scrypt 검증 → JWT 12h, 계정열거 방지) + `GET /api/auth/me` + `POST /api/auth/register`(부트스트랩 첫 OWNER 무인증 / 이후 OWNER·ADMIN). `index.ts`에 @fastify/rate-limit(글로벌 100/min, login 10/min) + authRoutes register. **typecheck:server EXIT=0.** 인사이트 `docs/domain-knowledge/be-insights.md`.
2. ~~**FE 실제 화면 + 로그인**~~ ✅ 완성 — `npm run typecheck` EXIT=0. 보호 라우트 그룹 `src/app/(protected)/` + `login/`:
   - 인증: `login/page.tsx`(cig_token) + `(protected)/layout.tsx`(AuthGuard: me 401 → /login) + `hooks/use-auth.ts`(useMe/useLogin/useLogout)
   - 네비: `components/layout/{sidebar,top-bar,auth-guard}.tsx`
   - 소싱: `(protected)/sourcing/{page,new-run-form,[id]/page}.tsx` / 후보: `(protected)/candidates/{page,[id]/page}.tsx`(status 필터+점수/리스크 시각화+결정 role 가드)
   - Connector: `(protected)/connector/page.tsx` / Creative: `(protected)/creative/{page,[id]/page}.tsx` / 승인: `(protected)/approval/page.tsx` / 성과: `(protected)/performance/page.tsx`
   - 훅: `hooks/use-{sourcing,candidates,creative,connector,performance}.ts` · 타입: `types/index.ts` · `lib/{auth,error-message}.ts` · `components/ui/{status-views,status-badge,pagination,page-header}.tsx`
   - **미완(부가)**: brand-guide UI / posts·metrics 발행 UI(BE 존재) / generate 자산 콘텐츠 미리보기 상세 렌더. 인사이트 `docs/domain-knowledge/fe-insights.md`.
   - ⚠️ **라이브 미검증**: BE(4100) 미가동 상태에서 typecheck만 통과. Playwright/Chrome MCP 라이브 검증은 §4 환경 선행 필요.
3. **brand-guide CRUD**(부가) · **product-truth/sku-ad 개별 QA endpoint**(petshop product pull 의존)
4. **E2E + Playwright MCP + /universal-experience-audit** — §4 환경 선행 필요

## 3. 실행법

```bash
cd "C:/Users/jusan/Desktop/mongpet-dropship-os-dev"
# .env 의 DATABASE_URL [YOUR-PASSWORD] 교체 후 (§4)
npm run prisma:generate     # 1회 완료됨
npm run dev:be              # Fastify 4100
npm run dev:fe              # Next 3002 (별도 터미널)
npm run typecheck:server    # 0 errors
npm test                    # 22 PASS
```

## 4. 환경 액션 (사용자 직접 — 끝에 일괄)

| # | 액션 | 비고 |
|:-:|---|---|
| 1 | **CIG OS DB 비밀번호** | ✅ 완료 — `.env` Supabase Shared Pooler(ap-northeast-2) DATABASE_URL/DIRECT_URL. 비번 raw(`=` percent-encode 금지). `supabase-dropship` MCP 연결 |
| 2 | **CIG OS DB 마이그** | ✅ 완료 — `npx prisma db push` 36모델 생성 + Prisma Client (⚠️ RLS 36테이블 off — 필요시 켜기) |
| 3 | **petshop ExternalSourcingProject 토큰** | petshop(petfit)에 INSERT → token+HMAC → `.env` MONGPET_TOKEN/MONGPET_HMAC_SECRET (Connector E2E 선행) |
| 4 | **petshop BE 가동** | localhost:4000 (E2E 시) |

## 5. 불변 원칙

- **외부 승인 ≠ MongPet 게시** (create-draft는 ProductDraft까지, 게시는 petshop 운영자)
- petshop DB 직접결합 0 (Connector API만)
- AI 콘텐츠 aiDisclosed=true 의무 / 권리 불명확 SKU 광고 금지 / QA FAIL override는 Owner·Admin + OverrideLog
- 도매 API mock (실제는 약관·계정 검증 후 WHOLESALE_ADAPTER_MODE=live)

## 6. 다음 세션 진입 명령

```
session-handoff.md → checkpoint.md 읽고, 미완 §2.1(BE 로그인 route)부터.
typecheck:server 0 유지 / 자기합리화 0 / 장기 선택.
```
