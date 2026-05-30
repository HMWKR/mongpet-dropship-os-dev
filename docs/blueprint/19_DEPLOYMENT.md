# 19. 배포

## 배포 플랫폼

| 환경 | FE 호스트 | BE 호스트 | DB |
|---|---|---|---|
| 로컬 (dev) | `next dev -p 3002` | `tsx watch server/src/index.ts` (`:4100`) | Supabase dev project (or 임의 PostgreSQL 14+) |
| CI test | (없음, vitest only) | (없음, vitest only) | (mock or 임시) |
| Staging | **Vercel** (DEPLOY-STAGING.md) | [확인 필요 — Vercel serverless 또는 별 호스팅] | staging Supabase project |
| Production | reverse proxy + pm2/ECS [추정] | reverse proxy + pm2/ECS [추정] | production Supabase project `uwnppsrqidflfzygrjqa` |

권장 토폴로지 (DEPLOY.md §1):
```
[운영자 브라우저]
       │ HTTPS (HSTS)
       ▼
[Next.js 14 :3002]  ──fetch──▶  [Fastify :4100]  ──HMAC─▶  [petshop :443]
       │                              │
       │                              ├──prisma──▶ [Supabase PostgreSQL]
       │                              └─ @fastify/jwt + RBAC
[CDN/Edge (선택)]
```

- **단일 호스트 reverse proxy (권장)**: nginx/Cloudflare/ALB 가 `/` → Next, `/api/*` → Fastify. CORS preflight 불필요.
- **별 호스트**: `CORS_ORIGINS=https://ops.mongpet.com` 으로 FE origin 명시 필수.

## 개발 서버 실행

```bash
# 1) 의존성
npm ci

# 2) .env 생성 (.env.example 복사 후 채우기)
cp .env.example .env

# 3) Prisma Client 생성 + 스키마 동기화
npm run prisma:generate
npx prisma db push           # 신규 DB 초기 동기화. ⚠️ migrate dev 금지 (R21-1 정책)

# 4) BE / FE 동시 기동 (두 터미널)
npm run dev:be               # Fastify :4100, tsx watch
npm run dev:fe               # Next.js :3002

# (옵션) petshop mock 서버
npm run petshop:mock         # :4099 — HMAC 6헤더 1:1 재현
```

첫 OWNER 부트스트랩 (README):
```bash
curl -X POST http://localhost:4100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@mongpet.test","password":"changeme123","name":"Owner"}'
```
이후 http://localhost:3002/login.

## 빌드 명령어

```bash
npm run typecheck            # FE TypeScript
npm run typecheck:server     # BE TypeScript (server/tsconfig.json)
npm run lint:all             # FE + BE ESLint (typed-linting BE)
npm test                     # vitest 15 파일 153 PASS ([검증됨] 2026-05-23)
npm run e2e                  # playwright 43 PASS
npm run build                # next build (12 route, [검증됨] EXIT=0)
```

## 시작 명령어 (production)

```bash
# FE
npm run start                # next start -p 3002

# BE (현재 dev 방식)
node --enable-source-maps -r tsx/cjs server/src/index.ts
# 권장 (별도 빌드 step, 본 라운드 미적용): tsc -p server/tsconfig.json && node dist/server/src/index.js
```

> **주의 (DEPLOY.md §4.1)**: BE 의 production 에서 `tsx` 직접 실행은 권장하지 않음. 별도 빌드 step (`tsc → node`) 도입이 별도 의제로 추적 중.

pm2 예시 (DEPLOY.md §4.1):
```bash
pm2 start "npm run start" --name cig-os-fe -- --port 3002
pm2 start "node --enable-source-maps -r tsx/cjs server/src/index.ts" --name cig-os-be
pm2 save
```

AWS ECS 토폴로지 (DEPLOY.md §4.2):
- Service `cig-os-fe` (Next.js, ALB `:3002`, autoscale CPU 70%)
- Service `cig-os-be` (Fastify, ALB `:4100`, autoscale CPU 70%, env 는 SSM Parameter Store)
- Secrets → SSM SecureString (JWT_SECRET / MONGPET_TOKEN / MONGPET_HMAC_SECRET / DATABASE_URL / DIRECT_URL)
- ALB HTTPS only (ACM cert), HSTS 는 helmet 이 추가

## 배포에 필요한 환경변수 (요약)

전체 카탈로그는 [`17_ENVIRONMENT_VARIABLES.md`](./17_ENVIRONMENT_VARIABLES.md). production 필수만:

| 변수 | 비고 |
|---|---|
| `NODE_ENV=production` | SEC-04 게이트 활성. **FE/BE 일치 강제** (cookie 이름 정합) |
| `PORT=4100` | BE |
| `DATABASE_URL` / `DIRECT_URL` | Supabase Pooler 6543 / 5432 |
| `JWT_SECRET` | 32-byte hex (secrets store) |
| `CORS_ORIGINS` | 운영 FE origin allowlist |
| `MONGPET_BASE_URL` / `MONGPET_SOURCE_CODE` / `MONGPET_TOKEN` / `MONGPET_HMAC_SECRET` / `MONGPET_SCHEMA_VERSION` | petshop 계약 |
| `WHOLESALE_ADAPTER_MODE=mock` | live 전환은 별도 사이클 |

## 배포 전 체크리스트 (DEPLOY.md §3)

### 보안
- [ ] `JWT_SECRET` 32-byte hex 생성 (`openssl rand -hex 32`)
- [ ] `JWT_SECRET` secrets store 저장, runtime 에 env 로만 주입
- [ ] `CORS_ORIGINS` 운영 FE 도메인만, dev/staging 제거
- [ ] `NODE_ENV=production` 명시 → helmet HSTS 활성 ([검증됨])
- [ ] HSTS preload 등록 **금지** (운영 안정 6개월+ 후 별도 검토, 비가역)
- [ ] Supabase anon/service-role key 가 FE 번들에 노출 0 ([검증됨])
- [ ] `.env` `.env.production` `.gitignore` 포함

### 데이터베이스
- [ ] Supabase 프로젝트가 CIG OS 전용 (petshop 운영 DB 와 별개)
- [ ] **RLS 36 테이블 ENABLE** ([검증됨] `enable_rls_36_tables_2026_05_23`)
- [ ] `prisma migrate deploy` 로 적용 (`db push` 는 dev 전용)
- [ ] DB 비밀번호 raw 그대로 (`%3D` 인코딩 시 P1000)
- [ ] DATABASE_URL `:6543` (transaction pooler), DIRECT_URL `:5432`
- [ ] Supabase 자동 백업 + PITR 활성

### 빌드/런타임
- [ ] `npm ci --omit=dev && npx prisma generate`
- [ ] `next build` EXIT=0 ([검증됨] 12 route)
- [ ] `typecheck` FE/BE EXIT=0
- [ ] `lint:all` EXIT=0 (0 err / 0 warn)
- [ ] `npm test` 153 PASS
- [ ] 프로세스 매니저(pm2/systemd/ECS) 자동 재기동 설정

### 관측
- [ ] FE/BE access log → CloudWatch / Datadog / Loki
- [ ] `pino` info 이상, 민감 필드 마스킹
- [ ] AuditLog 영속 (override 추적)
- [ ] 헬스체크: petshop `/health`, Supabase status, `/api/healthz` ([검증됨] `server/src/test/routes/healthz.test.ts` 존재)

### CI/CD
- [ ] GitHub Actions secrets (§6 DEPLOY.md)
- [ ] `vars.E2E_ENABLED=true` (DB 시드 준비 완료 시)
- [ ] main 브랜치 보호 — PR 필수 + CI green 필수

### Cookie 이름 정합성 ([검증됨] DEPLOY.md §3.5)
- [ ] `NODE_ENV=production npm run build` — FE build 시점에 `__Host-cig_access` inline
- [ ] BE 컨테이너 env 도 `NODE_ENV=production` — Set-Cookie 가 `__Host-` + Secure
- [ ] FE/BE **동시 배포** (부분 배포 시 cookie 이름 불일치 → 보호 라우트 100% redirect)

## 배포 후 확인 사항

| 확인 항목 | 방법 |
|---|---|
| BE 부팅 성공 | `curl https://api.cig-os.mongpet.com/api/healthz` → 200 |
| 로그인 cookie 정합 | `curl -i POST /api/auth/login` → `Set-Cookie: __Host-cig_access=...; Secure` 확인 |
| FE middleware cookie 인식 | playwright `--project=setup` 3/3 PASS = cookie 정합 |
| petshop 연동 | Connector UI 에서 dry-run 1건 실행 → petshop 수신 확인 |
| CORS allowlist | 운영 FE origin 외에서 호출 시 거부 확인 |
| HSTS 헤더 | `curl -I https://...` → `Strict-Transport-Security: max-age=15552000; includeSubDomains` |
| RLS | Prisma 외 사용자(anon)로 직접 쿼리 시 차단 확인 |

## petshop 연동 절차 (DEPLOY.md §5)

petshop 운영자와 협업 필요.

1. petshop 운영자 → CIG OS 운영자: ExternalSourcingProject 생성 후 토큰·HMAC 시크릿 발급
2. CIG OS 운영자: secrets store 에 저장
3. env 교체 — `MONGPET_BASE_URL=https://api.mongpet.net` + `MONGPET_TOKEN` + `MONGPET_HMAC_SECRET`
4. 스모크 테스트 — Connector UI 에서 dry-run 1건 → petshop ImportRequest 수신 확인
5. 계약 버전 정합 — `MONGPET_SCHEMA_VERSION=2026-06-15` 가 petshop 측과 동일, 변경 시 양 시스템 동시 배포 (deprecated `2026-05-22` 는 D+30=2026-07-15 차단)

mock → 실 petshop 전환은 **env 1줄(`MONGPET_BASE_URL`) 교체**만으로 완료 ([검증됨] Connector E2E 18 PASS).

## Staging 자동 배포 (Vercel, DEPLOY-STAGING.md)

GitHub Actions `.github/workflows/deploy-staging.yml`.

### 1회 셋업
1. Vercel 계정 + 프로젝트 생성 (Next.js 자동 감지)
2. Vercel CLI 토큰 발급 → GitHub `VERCEL_TOKEN`
3. `vercel link` → `.vercel/project.json` → GitHub `VERCEL_ORG_ID` / `VERCEL_PROJECT_ID`
4. Vercel UI 에 staging env 등록 (Sensitive 옵션)
5. GitHub vars `STAGING_DEPLOY_ENABLED=true`

### 작동
- `main` push 마다 typecheck + lint + vitest + Vercel deploy + smoke + Lighthouse 임계 단언
- smoke 실패 시 previous deployment 로 자동 promote (다운타임 0)

### 의도
- **PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 우회** — production cookie 정책은 localhost HTTP 불가 → staging HTTPS 필수
- **PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 회귀 가드** — FE/BE NODE_ENV 일치 강제
- 결함 staging 진입 차단

## 운영 시 주의사항

| 위험 | 대응 |
|---|---|
| `prisma migrate dev` / `prisma db pull` / `prisma validate` 사용 | **절대 금지** (R21-1 정책, `.claude/rules/prisma-validate-prohibition.md`). 사고: R19-3 schema 1360→797줄 자동 손실. 마이그레이션은 `supabase-mongpet` MCP `apply_migration` 채널 only |
| 부분 배포 (FE 만 / BE 만) | cookie 이름 불일치 → 보호 라우트 100% 인증 실패. **양쪽 동시 배포** 강제 |
| 도매 어댑터 mode 자동 전환 | 약관/rate-limit 검증 없이 live 금지 (PRD §18 lock #5) |
| petshop schemaVersion drift | 양 시스템 동시 배포 + deprecated 30일 윈도우 만료일 모니터링 (현재 2026-07-15) |
| DB 마이그레이션 forward-only | 롤백 필요 시 백업 복원 또는 보상 마이그레이션 (DEPLOY.md §8) |
| Audit Log 휘발 | override · 정책 변경은 영속. 로그 회전 정책 별도 |
| BE production tsx 직접 실행 | 별도 빌드 step 도입 의제 (DEPLOY.md §4.1) |

## 트러블슈팅 (DEPLOY.md §7)

| 증상 | 원인 | 대응 |
|---|---|---|
| BE 부팅 시 `JWT_SECRET fatal exit 1` | production + JWT_SECRET 미설정/dev fallback | 32-byte hex 발급 후 secrets store 등록 |
| 모든 cross-origin 거부 | `CORS_ORIGINS` 누락/오타 | env 갱신 후 BE 재기동 |
| FE → BE `Failed to fetch` | BE down / proxy 라우팅 오류 | `/api/healthz` 확인 → nginx/ALB 룰 |
| Prisma `P1000` | DB 비밀번호 percent-encode | raw 비밀번호로 교체 |
| petshop 502 | 토큰 만료 / schemaVersion drift | petshop 운영자 문의. UI 는 한국어 alert + graceful |
| `next build` lint/typecheck 실패 | 회귀 검증 누락 | `npm run lint:all && npm run typecheck && npm run typecheck:server` 로컬 재현 |
| husky `.git can't be found` | git root 없음/혼선 | `git init` 또는 cross-project 회피 |

## 롤백 (DEPLOY.md §8)

1. 이전 release-tag 컨테이너 이미지로 ECS / pm2 reload
2. DB 마이그레이션은 **별도** — forward-only, 보상 마이그레이션 또는 백업 복원
3. petshop 계약 schemaVersion 변경 release 는 **양 시스템 동시 롤백** (단방향 금지)

## CI 워크플로우 (`.github/workflows/`)

| 워크플로우 | 트리거 | 동작 |
|---|---|---|
| `ci.yml` | PR / main push | lint:all + typecheck FE/BE + vitest + (옵션) E2E |
| `deploy-staging.yml` | main push | Vercel 배포 + smoke + Lighthouse + auto-promote on fail |
| `lighthouse-prod.yml` | (수동/스케줄 [추정]) | production Lighthouse 임계 단언 |

## 관련 파일

- `docs/DEPLOY.md` — 운영 배포 가이드 (8장 + 트러블슈팅)
- `docs/DEPLOY-STAGING.md` — Vercel staging 자동 배포
- `docs/cors-jwt-guide.md` — JWT/CORS/HSTS 상세
- `docs/operator-runbook.md` — 운영자 매뉴얼
- `docs/integration/migration-apply-runbook.md` — Prisma migrate 적용 절차 (R21-1)
- `.github/workflows/ci.yml` / `deploy-staging.yml` / `lighthouse-prod.yml`
- `package.json` `scripts` 섹션
- `next.config.js` — Next 빌드/이미지 설정
- `server/tsconfig.json` — BE 빌드 설정
- `prisma/migrations/_combined_R23_apply_all.sql` / `_combined_R23_rollback.sql` — R23 통합 SQL
- `.husky/pre-commit` — git 가드
- `.env.example` / `.env.production.example` — env 템플릿

## 확인 필요 사항

- [확인 필요] Staging 의 **BE 호스팅** — Vercel serverless 호환 여부 (Fastify 는 Node serverless adapter 필요). DEPLOY-STAGING.md 가 FE 만 다룸. BE staging 는 별 호스트(예: Render/Railway)일 가능성.
- [확인 필요] Production 의 정확한 호스팅 (ECS / EC2 + pm2 / Render / Fly.io 등) — DEPLOY.md §4.2 가 "참고 토폴로지" 로 ECS 예시. 실제 운영 환경 확정 필요.
- [확인 필요] `lighthouse-prod.yml` 의 트리거·임계값 — 본 문서에는 미확인.
- [확인 필요] DB 마이그레이션 production 적용 순서 — `apply_migration` MCP 채널 vs `prisma migrate deploy` 의 정확한 선택 기준.
- [추정] Multi-region / Multi-AZ — 단일 region 추정. 재해 복구 RPO/RTO 미확정.
