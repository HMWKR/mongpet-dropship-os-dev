# 17. 환경 변수

> ⚠️ **민감 정보 주의** — 본 문서는 변수명·용도·필수 여부만 기록한다. **실제 값은 절대 작성하지 않는다**. JWT_SECRET / MONGPET_TOKEN / MONGPET_HMAC_SECRET / DOMEGGOOK_API_KEY / OWNERCLAN PW 등은 secrets store(SSM SecureString / Vercel Sensitive / Vault)에서만 주입.

## 개요

- **개발/테스트 템플릿**: 루트 `.env.example` (113 줄, raw 그대로 입력 — percent-encode 금지)
- **운영 템플릿**: 루트 `.env.production.example` (75 줄)
- **로컬 파일**: `.env` (git 미커밋, `.gitignore`)
- **운영 secrets store**: AWS SSM SecureString / GCP Secret Manager / HashiCorp Vault / Vercel Sensitive
- **CI**: GitHub Actions repository secrets/vars (`.github/workflows/`)

## 변수 카탈로그

### 그룹 1. 런타임 모드 (보안 게이트 트리거)

| 변수 | 용도 | 기본값 | dev | prod | 비고 |
|---|---|---|:-:|:-:|---|
| `NODE_ENV` | `development` / `production` / `test`. production 시 SEC-04 (JWT 게이트) 활성, HSTS 활성, cookie `__Host-` prefix | `development` | ✅ | ✅ | FE build 시점에 inline — middleware cookie 이름 결정. FE/BE 일치 강제 (DEPLOY.md §3.5) |
| `PORT` | Fastify BE 포트 (FE 는 next CLI `-p 3002` 별도) | `4100` | ✅ | ✅ | reverse proxy upstream |

### 그룹 2. Database (Supabase, CIG OS 전용)

| 변수 | 용도 | dev | prod | 비고 |
|---|---|:-:|:-:|---|
| `DATABASE_URL` | Prisma 런타임. Transaction Pooler (`:6543` + `pgbouncer=true`) | ✅ | ✅ | 비밀번호 특수문자 **raw 그대로** — percent-encode(`%3D`) 시 Prisma P1000 인증 실패 |
| `DIRECT_URL` | Prisma 마이그레이션. Session Pooler (`:5432`) | ✅ | ✅ | `schema.prisma` 의 `directUrl` 에 대응 |

### 그룹 3. JWT 인증

| 변수 | 용도 | dev | prod | 비고 |
|---|---|:-:|:-:|---|
| `JWT_SECRET` | `@fastify/jwt` 서명 시크릿. production 32-byte hex(64자) 필수 | ✅ (dev fallback) | ✅ | production + 미설정/dev fallback(`dev-secret-change-in-prod-cig-os`) → `process.exit(1)` (SEC-04 게이트) |

생성 예: `openssl rand -hex 32` 또는 `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### 그룹 4. CORS allowlist

| 변수 | 용도 | dev | prod | 비고 |
|---|---|:-:|:-:|---|
| `CORS_ORIGINS` | 쉼표 구분 origin allowlist | (기본 `http://localhost:3002,http://localhost:3003`) | ✅ | production 미설정 시 부팅 거부 (SEC-04 동형). origin 없는 server-to-server 호출은 통과 |

### 그룹 5. petshop Connector (운영 필수)

petshop `docs/integration/external-connector-contract.md` schemaVersion 과 1:1 정합.

| 변수 | 용도 | dev | prod | 비고 |
|---|---|:-:|:-:|---|
| `MONGPET_BASE_URL` | petshop API origin | `http://localhost:4000` | ✅ | production: `https://api.mongpet.net` |
| `MONGPET_SOURCE_CODE` | `X-MongPet-Source` 헤더 (고정) | `mongpet-cig-os` | ✅ | staging 은 `-staging` suffix 권장 |
| `MONGPET_TOKEN` | petshop 발급 Bearer 토큰 | — | ✅ | secrets store (Sensitive). git layer 금지 |
| `MONGPET_HMAC_SECRET` | HMAC-SHA256 서명 시크릿 | — | ✅ | secrets store |
| `MONGPET_SCHEMA_VERSION` | `X-MongPet-Schema-Version` 헤더 | `2026-06-15` | ✅ | deprecated `2026-05-22` D+30=2026-07-15 차단 예정 |

### 그룹 6. 도매 API 어댑터 (R29 Phase 2.7.11 — petshop 사본 정합)

env prefix 통일: petshop 사본 = `WHOLESALE_*` → CIG OS 도 동일.

| 변수 | 용도 | 기본값 | live 필수 |
|---|---|---|:-:|
| `WHOLESALE_ADAPTER_MODE` | `mock` / `live` 토글 (PRD §18 lock #5) | `mock` | — |
| `WHOLESALE_DOMEGGOOK_API_KEY` | 도매꾹 Open API 키 (자사몰/Private API 권한 별도 신청) | — | ✅ (live) |
| `WHOLESALE_DOMEGGOOK_API_BASE_URL` | 비우면 `https://domeggook.com/ssl/api/` | — | — |
| `WHOLESALE_OWNERCLAN_API_BASE_URL` | OWNERCLAN API base | `https://api.ownerclan.com` | — |
| `WHOLESALE_OWNERCLAN_AUTH_URL_SANDBOX` | JWT auth (sandbox) | (default sandbox) | — |
| `WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION` | JWT auth (production) | (default prod) | — |
| `WHOLESALE_OWNERCLAN_USERNAME` | 셀러 계정 ID (사장 발급) | — | ✅ (live) |
| `WHOLESALE_OWNERCLAN_PASSWORD` | 셀러 계정 PW (로그 마스킹 의무) | — | ✅ (live) |
| `WHOLESALE_OWNERCLAN_USER_TYPE` | JWT 인증 본문 default | `seller` | — |
| `WHOLESALE_OWNERCLAN_SERVICE` | JWT 인증 본문 default | `ownerclan` | — |
| `WHOLESALE_OWNERCLAN_AUTH_MODE` | `sandbox` / `production` | `sandbox` | live 전환 시 production |
| `WHOLESALE_CIRCUIT_OPEN_DURATION_MINUTES` | Circuit breaker OPEN 유지 (base-adapter.ts) | `30` | — |
| `WHOLESALE_FAILOVER_THRESHOLD_FAILURES` | 5분 내 실패 임계 건수 | `3` | — |
| `WHOLESALE_FAILOVER_THRESHOLD_TIMEOUT_MS` | 임계 윈도우 ms | `300000` | — |

> **참고**: `.env.production.example` 는 구버전 변수명 `DOMEGGOOK_API_KEY` / `OWNERCLAN_API_KEY` 도 함께 명시 — R29 통합 이전 호환 패턴. 신규 환경은 `WHOLESALE_*` prefix 우선.

### 그룹 7. next/image 외부 도메인

| 변수 | 용도 | 기본값 |
|---|---|---|
| `NEXT_PUBLIC_IMAGE_DOMAINS` | 쉼표 구분 hostname allowlist (https 만, 정확 일치) | 빈 배열 (외부 이미지는 `<img>` fallback) |

### 그룹 8. ETL 통합 스케줄러 (R23-2, 한지민)

| 변수 | 용도 | 기본값 | 비고 |
|---|---|---|---|
| `SCHEDULER_ENABLED` | 정확히 `'true'` 일 때만 4 cron 등록 (price-sync / candidate-ranking / sourcing-request-deadline / petshop-metrics-pull) | `false` | 회귀·테스트 안전 기본. 운영 채택 PR 전까지는 noop |

cron 어댑터: Phase A `node-cron` / Phase B Supabase `pg_cron` (`docs/integration/etl-scheduler-design.md`).

### 그룹 9. 백그라운드 job 토글 (R16-4 / R18-4 + D-Z-CIG-029)

| 변수 | 용도 | 기본값 | 비고 |
|---|---|---|---|
| `AUTO_INDEX_EMBEDDINGS` | sourcing run 직후 `ImageEmbedding` 자동 인덱싱 | `true` | CLIP 임베딩 |
| `WATERMARK_DETECTION_ENABLED` | sourcing run 직후 워터마크 감지 + `imageRightsStatus` 자동 강등 | `true` | D-Z-CIG-029 (2026-05-26, Z-7 HIGH) — default false → true 변경. 사장 환경 `.env.local` 갱신 영속 필요 |

### 그룹 10. Naver Datalab Trend Adapter (R11-4)

| 변수 | 용도 | 기본값 | 비고 |
|---|---|---|---|
| `NAVER_CLIENT_ID` | Naver Datalab 애플리케이션 ID | — | https://developers.naver.com 등록 |
| `NAVER_CLIENT_SECRET` | Naver Datalab 시크릿 | — | 일 1,000회 무료 |
| `TREND_ADAPTER_MODE` | `mock` / `live` | `mock` | `live` + 두 토큰 모두 있으면 NaverDatalabTrendAdapter 자동 활성. 그 외 MockTrendAdapter fallback |

### 그룹 11. Enrichment (R15-3)

| 변수 | 용도 | 기본값 |
|---|---|---|
| `ENRICHMENT_ENABLED` | `true` 시 sourcing run OpportunityScore 계산에 trend/competition/saturation 어댑터 enrichment 통합 호출 | `false` |

### 그룹 12. E2E 테스트 시드 (CI 전용)

production runtime 에는 절대 주입 안 함.

| 변수 | 용도 |
|---|---|
| `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD` | OWNER 시드 계정 |
| `E2E_VIEWER_EMAIL` / `E2E_VIEWER_PASSWORD` | VIEWER 시드 계정 |
| `E2E_OPERATOR_EMAIL` / `E2E_OPERATOR_PASSWORD` | OPERATOR 시드 계정 |
| `E2E_ENABLED` (vars) | e2e job 활성 게이트 |
| `E2E_BASE_URL` | staging 검증 시 (https://staging.cig-os.mongpet.com) |

### 그룹 13. Staging 자동 배포 (Vercel, R22-3)

GitHub Actions secrets/vars (`.github/workflows/deploy-staging.yml`).

| Secret | 용도 |
|---|---|
| `VERCEL_TOKEN` | Vercel CLI 인증 |
| `VERCEL_ORG_ID` | CLI scope |
| `VERCEL_PROJECT_ID` | CLI 대상 |
| `STAGING_OWNER_EMAIL` / `STAGING_OWNER_PASSWORD` | Lighthouse setup 로그인 |
| `SLACK_WEBHOOK_URL` | 배포 알림 (옵션) |

| Variable | 용도 |
|---|---|
| `STAGING_DEPLOY_ENABLED` | workflow 활성 게이트 (`true`) |
| `STAGING_ALIAS_DOMAIN` | DNS alias 도메인 |
| `SLACK_NOTIFY_ENABLED` | 알림 게이트 |

### 그룹 14. (옵션, production 의제)

`.env.production.example` §7 명시. 본 라운드 미주입.

| 변수 | 용도 |
|---|---|
| `PINO_LEVEL` | BE 로그 레벨 |
| `SENTRY_DSN` | 에러 트래킹 |
| `AMPLITUDE_KEY` | 사용자 행동 분석 |

---

## 환경별 매트릭스 (요약)

| 변수 | dev | test (CI) | staging | production |
|---|:-:|:-:|:-:|:-:|
| `NODE_ENV` | dev | test | production | production |
| `DATABASE_URL` / `DIRECT_URL` | 로컬/Supabase dev | CI secret | staging Supabase | production Supabase |
| `JWT_SECRET` | dev fallback | CI 임시 hex | staging hex | production hex (secrets store) |
| `CORS_ORIGINS` | localhost:3002,3003 | (CI 환경별) | `https://staging.cig-os.mongpet.com` | `https://ops.mongpet.com` |
| `MONGPET_BASE_URL` | `http://localhost:4000` (mock 4099) | mock | `staging-api.mongpet.net` | `api.mongpet.net` |
| `MONGPET_TOKEN` / `HMAC_SECRET` | dev 발급 | mock 시 dummy | staging 발급 | production 발급 |
| `WHOLESALE_ADAPTER_MODE` | mock | mock | mock | mock → live (검증 후) |
| `SCHEDULER_ENABLED` | false | false | false [추정] | false → true (운영 채택 시) |
| `AUTO_INDEX_EMBEDDINGS` | true | (test 안전) | true | true |
| `WATERMARK_DETECTION_ENABLED` | true | (test 안전) | true | true |

---

## 보안 게이트 / fail-fast 동작 ([검증됨] DEPLOY.md / README)

- `NODE_ENV=production` + (`JWT_SECRET` 미설정 또는 dev fallback) → `process.exit(1)` (SEC-04)
- `NODE_ENV=production` + `CORS_ORIGINS` 미설정 → 부팅 거부 (SEC-04 동형)
- Production 단일 호스트 reverse proxy 권장 — 별 호스트 시 `CORS_ORIGINS` 에 FE origin 명시
- `@fastify/helmet` HSTS 180일 + includeSubDomains (production 만, preload 미등록)
- `@fastify/rate-limit` login 10/min, 글로벌 100/min
- BE log `pino` info 이상, token/password 마스킹

## 민감 정보 처리 원칙

- **로그**: 시크릿 / Bearer / password / HMAC raw 출력 0건
- **에러 메시지**: 시크릿 echo 0건
- **빌드 산출물**: `process.env` 의 dev fallback 만 inline, 시크릿은 runtime 주입
- **버전 관리**: `.env` `.env.production` `.gitignore` 강제 (`.env.example`·`.env.production.example` 만 커밋)
- **이미지 layer**: Docker 이미지에 secrets 굽지 않음 (Twelve-Factor)
- **git pre-commit**: husky `.husky/pre-commit` 가 lint-staged 로 변경 차단

## `.env.example` / `.env.production.example` 필요성

- ✅ **필수** — 신규 개발자가 30분 내 로컬 띄우는 단일 진실
- ✅ `.env.production.example` 는 secrets store 등록 매뉴얼 역할
- ✅ 변경 시 README "환경 변수" 표 동시 갱신 의무

## 관련 파일

- 루트 `.env.example` — 113줄 (dev/test 전체 변수)
- 루트 `.env.production.example` — 75줄 (production 전용 + secrets store 매뉴얼)
- `.gitignore` — `.env` / `.env.production` 강제
- `server/src/index.ts` — `resolveJwtSecret` (SEC-04 fail-fast) [추정 파일 경로]
- `server/src/lib/auth-cookies.ts` — `__Host-cig_access` / `cig_access` 분기 [DEPLOY.md §3.5]
- `src/middleware.ts` — Next 14 edge runtime cookie 검사 (NODE_ENV inline)
- `next.config.js` — `images.remotePatterns` (NEXT_PUBLIC_IMAGE_DOMAINS 파싱)
- `docs/DEPLOY.md` — 운영 배포 + 보안 게이트
- `docs/DEPLOY-STAGING.md` — Vercel staging + GHA secrets/vars
- `docs/cors-jwt-guide.md` — JWT_SECRET / CORS / HSTS 가이드
- `docs/integration/etl-scheduler-design.md` — SCHEDULER_ENABLED 어댑터 설계
- `.github/workflows/ci.yml` / `deploy-staging.yml` / `lighthouse-prod.yml`

## 확인 필요 사항

- [확인 필요] `RATE_LIMIT_MAX` env 가 코드에서 실제로 읽히는지 (DEPLOY-STAGING 표에는 등장하지만 `.env.example` 에는 부재). server 코드에서 `process.env.RATE_LIMIT_MAX` grep 으로 검증 필요.
- [확인 필요] `.env.production.example` §7 옵션 변수 (`PINO_LEVEL` / `SENTRY_DSN` / `AMPLITUDE_KEY`) 가 실제 코드에서 참조되는지 — 현재는 placeholder 만 둔 의제 상태.
- [확인 필요] BE production 빌드 산출물에서 `.env` 가 정확히 어떻게 주입되는지 (`tsx --env-file=.env` dev 방식 외 production tsc/node 방식 미확정 — DEPLOY.md §4.1 별도 의제).
- [추정] `NEXT_PUBLIC_IMAGE_DOMAINS` 외 `NEXT_PUBLIC_*` 변수 없음 — 현재 코드 grep 시 확인 필요.
- [추정] Vercel staging 의 BE 처리 — Next 만 Vercel, BE 는 별도 호스팅 [확인 필요].
