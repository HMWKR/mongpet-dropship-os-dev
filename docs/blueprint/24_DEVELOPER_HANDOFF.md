# 24. 개발자 인수인계

## 프로젝트 처음 보는 개발자가 알아야 할 것 (TL;DR)

### 한 문장
**MongPet CIG OS** = 도매 상품을 자동으로 발견·평가·콘텐츠화하고 사람이 승인한 뒤 **petshop (MongPet Production)** 에 ProductDraft 로 전달하는 "보내는 쪽" 운영 콘솔. **petshop DB 와 직접 결합 0**.

### 첫 1시간 안내

1. **5분**: 본 문서 + [`PROJECT_BLUEPRINT.md`](../../PROJECT_BLUEPRINT.md) (루트) 읽기
2. **10분**: [`01_PROJECT_OVERVIEW.md`](./01_PROJECT_OVERVIEW.md) + [`02_PROBLEM_DEFINITION.md`](./02_PROBLEM_DEFINITION.md) 로 맥락 확보
3. **10분**: [`09_SYSTEM_ARCHITECTURE.md`](./09_SYSTEM_ARCHITECTURE.md) Mermaid 다이어그램 + [`10_CODEBASE_STRUCTURE.md`](./10_CODEBASE_STRUCTURE.md) 폴더 트리
4. **20분**: 로컬 환경 띄우기 (아래 "로컬 실행 방법")
5. **10분**: [`25_AI_WORKING_GUIDE.md`](./25_AI_WORKING_GUIDE.md) — AI/Claude 사용 시 절대 규칙
6. **5분**: 본 문서 "현재 가장 중요한 TODO" 확인

이후:
- BE 작업 시 → [`13_API_STRUCTURE.md`](./13_API_STRUCTURE.md) + [`12_DATABASE_SCHEMA.md`](./12_DATABASE_SCHEMA.md) + [`14_AUTH_AND_PERMISSIONS.md`](./14_AUTH_AND_PERMISSIONS.md)
- FE 작업 시 → [`06_SCREEN_STRUCTURE.md`](./06_SCREEN_STRUCTURE.md) + [`11_COMPONENTS_AND_MODULES.md`](./11_COMPONENTS_AND_MODULES.md) + [`15_STATE_MANAGEMENT.md`](./15_STATE_MANAGEMENT.md)
- 배포 / 운영 → [`19_DEPLOYMENT.md`](./19_DEPLOYMENT.md) + [`17_ENVIRONMENT_VARIABLES.md`](./17_ENVIRONMENT_VARIABLES.md)
- petshop 연동 → [`16_EXTERNAL_INTEGRATIONS.md`](./16_EXTERNAL_INTEGRATIONS.md)
- 테스트 → [`20_TESTING.md`](./20_TESTING.md)

## 로컬 실행 방법

### 사전 요구사항
- Node.js `>= 20`
- Supabase 프로젝트 (CIG OS 전용, region `ap-northeast-2` 권장) 또는 임의 PostgreSQL 14+

### 30분 setup

```bash
# 1) 의존성
npm ci

# 2) 환경변수 (.env 생성)
cp .env.example .env
# 채울 항목: DATABASE_URL / DIRECT_URL / JWT_SECRET / MONGPET_*
# (petshop mock 사용 시 MONGPET_TOKEN/HMAC 은 dev placeholder)

# 3) Prisma Client 생성 + 스키마 동기화
npm run prisma:generate
npx prisma db push           # ⚠ 신규 DB 초기 동기화만 (migrate dev 절대 금지 — R21-1)

# 4) BE / FE 동시 기동 (두 터미널)
npm run dev:be               # Fastify :4100
npm run dev:fe               # Next.js :3002

# 5) (옵션) petshop mock 서버 (세 번째 터미널)
npm run petshop:mock         # :4099, HMAC 6헤더 재현
```

### 첫 OWNER 부트스트랩

```bash
curl -X POST http://localhost:4100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@mongpet.test","password":"changeme123","name":"Owner"}'
```

### 시드 계정 (개발/E2E)

| 역할 | 이메일 | 비밀번호 |
|---|---|---|
| OWNER | `owner@mongpet.test` | `changeme123` |
| OPERATOR | `operator@mongpet.test` | `operator12345` |
| VIEWER | `viewer@mongpet.test` | `viewer12345` |

> 운영에서는 반드시 제거 또는 비밀번호 변경.

### 진입
- FE: http://localhost:3002/login
- BE health: http://localhost:4100/health
- BE healthz (DB 검증): http://localhost:4100/healthz

## 핵심 폴더

| 폴더 | 책임 |
|---|---|
| `src/app/` | Next.js 32 페이지 (login + (protected)/) |
| `src/components/` | 50+ 컴포넌트 (layout / ui / 도메인) |
| `src/hooks/use-*.ts` | 30 React Query 훅 |
| `src/lib/api.ts` | FE fetch 클라이언트 (401 silent refresh) |
| `server/src/index.ts` | Fastify 부트스트랩 SSoT |
| `server/src/routes/` | 26 라우트 |
| `server/src/lib/` | 도메인 로직 60+ 파일 |
| `prisma/schema.prisma` | DB 51 모델 SSoT (1363줄) |
| `shared/types/` | FE/BE/petshop 공유 계약 |
| `e2e/` | Playwright ~38 spec |
| `server/src/test/` | Vitest ~90 파일 |
| `docs/blueprint/` | 본 26 블루프린트 (현재 문서) |
| `docs/cig-os-prd.md` | PRD 원본 |
| `.claude/` | 28 agents + rules + plans |

## 핵심 파일

| 파일 | 책임 |
|---|---|
| `server/src/index.ts` | buildServer() — 부트스트랩 SSoT (플러그인 → 에러 → 라우트 → /health·/healthz) |
| `server/src/lib/auth-cookies.ts` | `__Host-cig_access` / `cig_access` 분기 (DEPLOY.md §3.5) |
| `server/src/lib/mongpet-connector.ts` | petshop HMAC 6헤더 클라이언트 |
| `server/src/lib/wholesale/base-adapter.ts` | 도매 어댑터 Circuit Breaker SSoT |
| `prisma/schema.prisma` | DB 51 모델 (1363줄) — ⚠ R21-1 변경 시 `apply_migration` MCP 채널 only |
| `src/lib/api.ts` | FE fetch + 401 silent refresh + bailToLogin |
| `src/middleware.ts` | Next edge cookie 가드 (NODE_ENV inline) |
| `src/components/layout/sidebar.tsx` | 메뉴 6 그룹 SSoT (R25-2) |
| `shared/types/connector-contract.ts` | petshop 계약 SSoT |
| `.env.example` / `.env.production.example` | 환경변수 템플릿 |
| `CLAUDE.md` | 프로젝트 SSoT (모듈·금지·결정 lock) |
| `.claude/rules/prisma-validate-prohibition.md` | R21-1 영속 정책 |

## 주요 기능 흐름

상세는 [`05_USER_FLOW.md`](./05_USER_FLOW.md). 요약:

```
[로그인] → [대시보드 8 카드]
   ↓
일일 운영 사이클 (8 단계):
   ① Sourcing run → 후보 N건 생성
   ② Candidates 16 필터 → 결정 (Approve/Reject/Review)
   ③ Rights Review (APPROVER) → 권리 클리어
   ④ Creative Brief → Asset 6종 생성 + Guardrail 5종
   ⑤ Approval Queue → 승인 (또는 override)
   ⑥ Posts → 발행 (schedule/publish)
   ⑦ Connector → petshop ProductDraft 전송
   ⑧ Performance Loop → metrics sync → KPI dashboard
```

## DB 주의사항

### ⚠ 절대 금지 (R21-1 영속 정책)
```bash
npx prisma validate          # ✗ schema 자동 손실 가설 (R19-3 1360→797줄 사고)
npx prisma db pull            # ✗ 동일 가설
npx prisma migrate dev        # ✗ 자동 reset 위험
npx prisma migrate reset      # ✗ DROP DATABASE 수준
```

### ✓ 허용
```bash
npx prisma generate           # schema → client 단방향
npx prisma format             # 포맷
npx prisma db push            # 신규 dev DB 초기 only
npx prisma migrate deploy     # production 적용 (또는 supabase MCP)
```

### 마이그레이션 적용 채널
- **유일 채널**: `supabase-mongpet` MCP `apply_migration` 호출
- 또는 `prisma/migrations/_combined_R23_apply_all.sql` 같이 Supabase SQL Editor 직접 Run
- 상세: `docs/integration/migration-apply-runbook.md`

### 라인 수 가드
```bash
wc -l prisma/schema.prisma
# 기대: 1363줄. 미만 시 schema 손실 의심 → git restore
```

### 51 모델 분류
- Shared 12 / Sourcing 11 / Creative 15 / R10~R20 신규 12 / R30 1 = 51
- 상세: [`12_DATABASE_SCHEMA.md`](./12_DATABASE_SCHEMA.md)

## API 주의사항

### 응답 envelope
```typescript
// 성공
{ "success": true, "data": <T> }
// 실패
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

### 모든 라우트 의무
1. **Zod 검증** — 입력 schema 정의 + safeParse
2. **`authenticate` 미들웨어** — `request.jwtVerify()` 호출 (공개 endpoint 제외)
3. **`checkRole` / `checkPermission`** — RBAC
4. **`workspaceId` 격리** — `prisma-scoped.ts` helper 사용
5. **에러는 throw 또는 reply.status().send(fail())** — setErrorHandler 가 envelope 통일
6. **mutation 은 AuditLog 트랜잭션 동시 insert** — override 시 사유 + userId 의무

### petshop 호출 시
- HMAC 6헤더 생성 (`mongpet-connector.ts` 사용)
- canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}`
- schemaVersion `2026-06-15` (deprecated `2026-05-22` D+30=2026-07-15 차단)
- rawBody 보존 필수 (서명 정합)
- 외부 승인 ≠ 게시 — ProductDraft 까지만

## 배포 주의사항 (상세 19번 문서)

### NODE_ENV 일치 강제 (DEPLOY.md §3.5)
- FE build NODE_ENV ↔ BE runtime NODE_ENV **일치 필수**
- 부분 배포 (FE 만 / BE 만) 금지 — cookie 이름 불일치 시 100% 인증 실패
- 운영: 양쪽 production 강제 + Lighthouse setup 검증

### 보안 게이트
- `JWT_SECRET` 32-byte hex (`openssl rand -hex 32`) — production 미설정 시 `process.exit(1)`
- `CORS_ORIGINS` 운영 origin allowlist — production 미설정 시 `process.exit(1)`
- HSTS production 180일 + includeSubDomains
- DB 비밀번호 raw 그대로 (percent-encode 금지)

### petshop 연동 5 단계 (DEPLOY.md §5)
1. petshop 운영자 → 토큰·HMAC 시크릿 발급
2. CIG OS 운영자 → secrets store 등록
3. env 교체 (`MONGPET_BASE_URL` 운영)
4. dry-run 1건 스모크 테스트
5. schemaVersion 정합 확인

## 수정 전 반드시 확인할 문서

| 작업 영역 | 우선 읽기 |
|---|---|
| 신규 페이지 추가 | 06 화면구조 + 08 IA + 14 권한 + 11 컴포넌트 |
| 신규 API 추가 | 13 API + 14 권한 + 12 DB + 18 에러 |
| 신규 모델 추가 | 12 DB + R21-1 정책 + apply_migration runbook |
| 인증·보안 변경 | 14 권한 + 17 환경변수 + 18 에러 + DEPLOY §3.5 |
| petshop 계약 변경 | 16 외부 + shared/types/connector-contract + petshop 측 사본 |
| 상태 관리 변경 | 15 상태 + api.ts silent refresh |
| 외부 어댑터 추가 | 16 외부 + base-adapter Circuit Breaker 패턴 |
| 배포 / 인프라 | 19 배포 + 17 환경변수 + DEPLOY.md + DEPLOY-STAGING.md |
| 테스트 추가 | 20 테스트 + e2e/global-setup.ts + auth.setup.ts |
| 운영 정책 변경 | CLAUDE.md 금지사항 + PRD §18 lock |
| 본 블루프린트 갱신 | 25 AI 지침 (문서 수정 규칙) |

## 현재 가장 중요한 TODO (P0)

R29.5 종료 + R30~R41 진행 시점 기준:

1. **BE production 빌드 step 도입** — `tsx` → `tsc + node` (DEPLOY.md §4.1 의제, [23번 문서 P0-1])
2. **Cookie name SSoT shared module** — middleware ↔ BE 분산 정합 위험 (DEPLOY.md §3.5, [23번 P0-2])
3. **Sentry 통합** — production 에러 가시화 (placeholder env 만, [23번 P0])
4. **신규 14 모델 RLS ENABLE 검증** — R6/R7/R10~R20/R30 ([12번 + 23번])
5. **HMAC ingest replay 공격 방지** — timestamp 윈도우 검증 [확인 필요]
6. **본 블루프린트 [확인 필요] ~50건 클리어** — 라운드별 후속
7. **R41 종료 — WCAG 2.5.5 강화 라운드 정리** — checkpoint.md 참조

라운드별 진행은 `checkpoint.md` + `session-handoff.md` (있을 시).

## 매핑 / Spawn 정책 (.claude/CLAUDE.md Iron Law)

- 코드 수정 작업은 반드시 `.claude/agents/<name>.md` 매핑 (Read) 또는 명시 매핑 헬퍼 실행
- 매핑 자동: `.claude/agents/<name>.md` 를 Read → PostToolUse 훅이 자동 기록 → 30분 내 Edit/Write 가능
- 매핑 명시: `bash ~/.claude/scripts/record-agent-mapping.sh <name> "context"`
- Spawn (`Agent` 도구): 대규모 위임 / 23+ 파일 일괄 생성 / 독립 컨텍스트 리서치
- 28 agents 목록: `.claude/agents/` (be-lead, fe-lead, ux-lead, qa-lead, ai-lead, po, ...)

## 파일 손상 (한글 인코딩) 차단

- 2026-05-27 사고: "영영" 등 손상 토큰 자기증폭 발생
- 차단 정책: SessionStart 무결성 검사 + PreToolUse Write 가드 + commit 메시지 가드
- 발견 시: `bash ~/.claude/scripts/verify-memory-integrity.sh` 실행
- 상세: `~/.claude/rules/korean-encoding-incident-2026-05-27.md`

## 관련 파일

- 루트 `README.md` — 빠른 시작
- 루트 `CLAUDE.md` — 프로젝트 SSoT
- `docs/cig-os-prd.md` — PRD 원본
- `docs/operator-runbook.md` — 운영자 매뉴얼
- `docs/DEPLOY.md` / `docs/DEPLOY-STAGING.md` — 배포
- `docs/cors-jwt-guide.md` — JWT/CORS/HSTS
- `docs/integration/migration-apply-runbook.md` — Prisma 적용
- `docs/integration/external-connector-contract.md` — petshop 계약 사본
- `docs/blueprint/*` — 본 26 문서
- `.claude/CLAUDE.md` — Iron Law (글로벌)
- `.claude/rules/prisma-validate-prohibition.md` — R21-1
- `.claude/agents/*.md` — 28 페르소나
- `checkpoint.md` — 현재 진행 상태
- `session-handoff.md` (있을 시) — 이전 세션 잔여

## 확인 필요 사항

- [확인 필요] BE production 빌드 step 도입 일정 — 별 PR 추적.
- [확인 필요] 라운드별 R 번호 SSoT 위치 — checkpoint.md 또는 별 trace.
- [확인 필요] 운영 도메인 확정 (`ops.mongpet.com` 추정) — 실 운영 배포 시점.
- [추정] 신규 개발자 setup 시간 30분 — 실 환경 의존.
