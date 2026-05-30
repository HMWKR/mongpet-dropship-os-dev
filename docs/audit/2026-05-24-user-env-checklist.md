# 사용자 환경 설정 체크리스트 — R29 다음 단계 진행 위한 필수 입력

> **작성일**: 2026-05-24 / **사이클**: R29 마무리 후
> **목적**: BLOCKED 5 영역(petfit / Git remote / production migration / 실 응답 정합 / 사본 dev runtime) 진행에 필요한 사용자 입력 명확화
> **참조**: `session-handoff.md` §B / `docs/audit/2026-05-24-pr-package-draft.md` / `.env.example`

---

## 영역 1 — petfit 폴더 working tree 처리 (P0 최우선)

> 결정만 필요. 환경 설정 X.

| 옵션 | 행동 | 위험 | 권장도 |
|:-:|---|---|:-:|
| **A** | 그대로 working tree 보존 (commit/push 금지 유지) | 0 — petfit 영향 0 | ✅ 안전 |
| **B** | `git stash` 또는 `git restore .` 로 정리 | 0 — R26 변경 폐기 (channelVariants 작업물 손실) | ⚠️ 작업물 손실 |
| **C** | 진짜 petshop 사본 폴더 위치 확인 후 변경 이전 | 中 — 사용자가 진짜 사본 폴더 위치 알아야 | 🎯 의도 정합 |
| **D** | petfit 별 브랜치(`feature/channel-variants-from-cigos`) commit + push | 高 — petfit 메인 영향 가능, 사용자 명시 보안 제약 위반 가능 | ❌ 사용자 보안 제약 정면 충돌 |

**사용자가 응답해야 할 질문**:
1. 옵션 A/B/C/D 중 선택?
2. 옵션 C 선택 시 — 진짜 petshop 사본 폴더의 절대 경로?

---

## 영역 2 — CIG OS Git remote 설정 + push 흐름 (P0)

> 현재 상태: master 4 커밋 / remote 미설정 (`git remote -v` 빈 출력)

### 필요 입력 (필수)

| # | 항목 | 형식 | 예시 |
|:-:|---|---|---|
| 1 | GitHub 리포지토리 URL | `https://github.com/<owner>/<repo>.git` | `https://github.com/HMWKR/mongpet-dropship-os-dev.git` |
| 2 | 기본 브랜치명 | `main` 또는 `master` | `main` (권장 — petfit 동일 정합) |
| 3 | 브랜치 보호 규칙 | force-push 차단? PR 필수? approval N명? | (사용자 결정) |
| 4 | PR template 사용 | `.github/pull_request_template.md` 있음 / 신규 작성 | (사용자 결정) |

### 선택 입력 (있으면 자동화 가능)

| # | 항목 | 용도 |
|:-:|---|---|
| 5 | GitHub Actions secrets `DATABASE_URL`(test) | CI 회귀 자동화 통합 (vitest 825 + verify scripts) |
| 6 | Codecov 토큰 | 코드 커버리지 자동 업로드 |
| 7 | Dependabot 활성화 여부 | 의존성 자동 PR |

### 명령어 (사용자 GitHub 리포 생성 후 진행)

```bash
cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev
git remote add origin https://github.com/<owner>/<repo>.git
git branch -M main           # master → main 리네임 (선택)
git push -u origin main      # 4 커밋 push (62d0c3d / 71a325a / 14b8bbc / 493f5ab)
```

**경고**: `62d0c3d` 커밋에 .tmp-lighthouse/ 86MB history 남음 (이미 인덱스 제거 + .gitignore 보강했으나 history는 잔존). push 시간 ~1~2분 소요. history filter-repo 는 영역 3 의제.

---

## 영역 3 — `62d0c3d` history filter-repo (P1 — destructive)

> 별 PR 권장. 사용자 명시 승인 필요 (destructive).

### 필요 입력

| # | 항목 | 결정 |
|:-:|---|---|
| 1 | filter-repo 실행 시점 | 첫 push 전 / push 후 force-push |
| 2 | 도구 선택 | `git filter-repo` (권장) / `git filter-branch` (deprecated) / BFG Repo-Cleaner |
| 3 | force-push 권한 | 사용자가 force-push 가능한 권한 보유? |

### 절차 초안 (별 PR)

```bash
# 1. backup
cd C:/Users/jusan/Desktop && cp -r mongpet-dropship-os-dev mongpet-dropship-os-dev_backup

# 2. filter-repo (.tmp-lighthouse/ + .ci-logs/ history 청소)
cd mongpet-dropship-os-dev
git filter-repo --path .tmp-lighthouse --invert-paths
git filter-repo --path .ci-logs --invert-paths

# 3. 검증
git log --stat | grep -E ".tmp-lighthouse|.ci-logs" | head -5  # 0건 기대
du -sh .git  # 사이즈 축소 확인

# 4. force-push (origin 존재 시)
git push --force-with-lease origin main
```

**자율 진행 불가 이유**: ① backup 필요 ② force-push destructive ③ 첫 push 전이 가장 안전 — 그러나 영역 2 완료 후에야 결정 가능.

---

## 영역 4 — petshop 실 production DB 마이그레이션 131 (P0 사용자 협의)

> 사용자 명시 보안 제약: "현재 프로젝트 말고 다른 DB와 관련된건 일단 냅둬"

### 필요 입력 (모두 필수)

| # | 항목 | 형식 | 비고 |
|:-:|---|---|---|
| 1 | petshop production Supabase 프로젝트 ref | `<prod-project-ref>` (예: `abc123xyz`) | mongpet-petshop 프로젝트와 별개? |
| 2 | petshop production DATABASE_URL | `postgresql://postgres.<ref>:<RAW-PWD>@aws-1-...:6543/postgres?pgbouncer=true` | 실 password (RAW, percent-encode 금지) |
| 3 | petshop production DIRECT_URL | 5432 포트 직접 연결 (migration 적용용) | 실 password |
| 4 | 적용 채널 결정 | (a) Supabase MCP `apply_migration` / (b) 사용자 Supabase 대시보드 SQL Editor 수동 | (b) 권장 — 운영 안전 |
| 5 | 적용 시점 | (a) 즉시 / (b) 사본 검증 후 (영역 5 완료 후) | (b) 권장 |
| 6 | 운영자 승인자 | 사용자 본인 / 별 DBA | (사용자 결정) |
| 7 | 롤백 SQL 준비 | 마이그레이션 131 의 reverse SQL (ALTER TABLE DROP COLUMN) | 별 PR 준비 의제 |

### 적용 절차 (사용자 결정 후)

```sql
-- 사용자가 Supabase 대시보드 SQL Editor 에서 실행 (또는 MCP)
-- petshop production DB 에 적용
-- 파일: server/prisma/migrations/manual/131_add_channel_variants_to_product_draft_and_product.sql

ALTER TABLE "product_drafts" ADD COLUMN IF NOT EXISTS "channel_variants" JSONB;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "channel_variants" JSONB;
```

**경고**: 영역 1 의 petfit 폴더 사실 확인 후, 진짜 petshop 사본 위치에서 검증 → production 적용 순서 필수.

---

## 영역 5 — petshop 실 응답 정합 + schemaVersion bump (P1 별 PR)

> 사본 검증 → 실 응답 정합 확인 → schemaVersion 합의 → mock SSoT 동기 갱신.

### 필요 입력

| # | 항목 | 형식 | 발급 채널 |
|:-:|---|---|---|
| 1 | petshop production API base URL | `https://api.mongpet.net` (또는 staging URL) | petshop production 운영자 |
| 2 | Bearer 토큰 | petshop ExternalSourcingProject 발급 | petshop 운영자 콘솔 |
| 3 | HMAC 시크릿 | petshop 발급 | petshop 운영자 콘솔 |
| 4 | X-MongPet-Source 코드 | `mongpet-cig-os` (현재 .env.example 정합) | 사용자 결정 |
| 5 | 현재 petshop production schemaVersion | `2026-05-22` (CIG OS 정합) / `<더 새 버전>` | petshop API 응답 확인 |
| 6 | 응답 형식 정합 검증 채널 | mock validateChannelVariants ↔ 실 응답 1:1 비교 | 별 PR |

### CIG OS .env 갱신 (production 토큰 발급 후)

```bash
# .env.production (gitignore 됨 — 안전)
MONGPET_BASE_URL="https://api.mongpet.net"        # 실 prod URL
MONGPET_TOKEN="<petshop_발급_Bearer_토큰>"
MONGPET_HMAC_SECRET="<petshop_발급_HMAC_시크릿>"
MONGPET_SCHEMA_VERSION="2026-06-15"               # 현 권장 (deprecated '2026-05-22' D+30=2026-07-15 차단)
```

---

## 영역 6 — petshop 사본 dev runtime 가동 (영역 1 의 종속 작업)

> 영역 1 의 옵션 C 선택 시 — 진짜 사본 폴더에서 진행.

### 필요 입력

| # | 항목 | 형식 | 비고 |
|:-:|---|---|---|
| 1 | 진짜 petshop 사본 폴더 절대 경로 | `C:\Users\jusan\Desktop\<진짜-사본>` | 영역 1 의 옵션 C |
| 2 | 사본 전용 DB 결정 | (a) 별 Supabase 프로젝트 / (b) 공유 staging DB | (a) 권장 |
| 3 | 사본 BE 포트 | `4101` (권장 — 4099/4100/3002 충돌 회피) | |
| 4 | 사본 FE 포트 | `3003` (권장 — 3002 CIG OS FE 충돌 회피) | |
| 5 | 사본 admin user 계정 | email + password (사본 DB seed) | CIG OS d2-live 와 별개 |
| 6 | 사본 .env 작성 | DATABASE_URL + DIRECT_URL + JWT_SECRET + NEXT_PUBLIC_API_BASE | 영역 4 의 production 과 별개 |

### 가동 절차 (사용자 사본 폴더 확인 후)

```bash
cd "C:\Users\jusan\Desktop\<진짜-사본>"
# 1. .env 작성 (사본 전용)
# 2. npm install
# 3. prisma 마이그레이션 131 적용 (사본 DB 한정)
npx prisma migrate deploy   # 또는 manual SQL 적용
# 4. dev 서버 가동
npm run dev:be   # 포트 4101
npm run dev:fe   # 포트 3003
# 5. ChannelVariantsEditor 라이브 진입
# 브라우저: http://localhost:3003/admin/product-drafts/<draft-id>
```

---

## 영역 7 — 선택적 자동화 환경 (있으면 추가 가치)

### 7.1 LLM 어댑터 (build-channel-variants OpenAI/Claude swap)

| # | 항목 | 형식 |
|:-:|---|---|
| 1 | OpenAI API Key | `sk-...` |
| 2 | Claude API Key | `sk-ant-...` |
| 3 | LLM_ADAPTER_MODE | `mock` (현재) / `openai` / `claude` |

### 7.2 실 도매 API (도매매/오너클랜)

| # | 항목 | 형식 | 발급 |
|:-:|---|---|---|
| 1 | DOMEGGOOK_API_KEY | 도매매 API 키 | 도매매 사업자 계정 |
| 2 | OWNERCLAN_API_KEY | 오너클랜 API 키 | 오너클랜 사업자 계정 |
| 3 | WHOLESALE_ADAPTER_MODE | `mock` (현재) / `live` | 약관·호출제한 검토 후 |

### 7.3 GitHub Actions secrets (회귀 자동화 통합)

| # | secret | 용도 |
|:-:|---|---|
| 1 | `DATABASE_URL_TEST` | CI 회귀용 test DB |
| 2 | `JWT_SECRET_TEST` | CI test JWT |
| 3 | `MONGPET_TOKEN_TEST` | mock petshop 연결 test |
| 4 | `MONGPET_HMAC_SECRET_TEST` | mock HMAC test |

---

## 우선순위 권장

| 순서 | 영역 | 이유 |
|:-:|---|---|
| 1 | **영역 1** (petfit 폴더 결정) | 다른 모든 영역의 base — 옵션 C 선택 시 영역 6 의 진짜 사본 폴더 확정 |
| 2 | **영역 2** (Git remote) | CIG OS 작업 결과 영속 (push) — 영역 3 filter-repo 결정 base |
| 3 | **영역 6** (사본 dev runtime) | 영역 4 production migration 의 검증 base |
| 4 | **영역 4** (production migration) | 사본 검증 PASS 후만 |
| 5 | **영역 5** (실 응답 정합) | 영역 4 완료 후, 별 PR |
| 6 | **영역 3** (history filter-repo) | 영역 2 push 후 destructive, 별 PR |
| 7 | **영역 7** (선택 자동화) | 위 6개 완료 후, 가치 평가 |

---

## 사용자에게 즉시 요청 가능한 최소 입력 (영역 1+2 우선)

1. **§1 — petfit 폴더 처리**: A/B/C/D 중 선택. C 선택 시 진짜 사본 폴더 경로.
2. **§2 — Git remote URL**: `https://github.com/<owner>/<repo>.git` (또는 다른 호스팅) + main branch 정책.

위 2개만 결정되면 나머지 영역은 순차 진행 가능.
