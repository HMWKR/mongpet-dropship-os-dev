# MongPet CIG OS — 배포 가이드

> 운영(production) 배포 절차. dev/staging 은 `.env.example` 만으로 충분하지만, production 은 본 문서의 체크리스트를 통과해야 한다. 자기합리화 금지 — 모든 항목은 명시적으로 확인.

대상 독자: DevOps / 인프라 / 운영자 인수자.
관련 문서: [`README.md`](../README.md) · [`operator-runbook.md`](./operator-runbook.md) · [`cors-jwt-guide.md`](./cors-jwt-guide.md)

---

## 1. 아키텍처 요약

```
[운영자 브라우저]
       │ HTTPS (HSTS)
       ▼
[Next.js 14 :3002]  ──fetch──▶  [Fastify :4100]  ──HMAC─▶  [petshop :443]
       │                              │
       │                              ├──prisma──▶ [Supabase PostgreSQL]
       │                              └──── @fastify/jwt + RBAC
[CDN/Edge (선택)]
```

- FE/BE 는 **동일 호스트 reverse proxy** 또는 **별 호스트 + CORS allowlist** 둘 다 지원.
- 단일 호스트(권장): nginx/Cloudflare/ALB 가 `/` → Next, `/api/*` → Fastify 라우팅. CORS preflight 불필요.
- 별 호스트: `CORS_ORIGINS=https://ops.mongpet.com` 으로 FE origin 명시.

---

## 2. 환경 변수 (production)

전체 템플릿은 [`.env.production.example`](../.env.production.example) 참조. 핵심:

| 변수 | 운영 값 형식 | 필수 | 비고 |
|---|---|:-:|---|
| `NODE_ENV` | `production` | ✅ | 다른 값이면 보안 게이트(SEC-04) 비활성 — 운영에서 반드시 `production` |
| `PORT` | `4100` | ✅ | reverse proxy 가 upstream 으로 지정 |
| `DATABASE_URL` | `postgresql://...:6543/postgres?pgbouncer=true` | ✅ | Supabase **Transaction Pooler** (런타임) |
| `DIRECT_URL` | `postgresql://...:5432/postgres` | ✅ | Supabase **Session Pooler** (마이그레이션) |
| `JWT_SECRET` | 32-byte hex(64자) | ✅ | dev fallback 동일하면 부팅 거부. 생성: `openssl rand -hex 32` |
| `CORS_ORIGINS` | `https://ops.mongpet.com` (쉼표 구분 가능) | ✅ | allowlist. origin 없는 요청(서버간/curl)은 통과 |
| `MONGPET_BASE_URL` | `https://api.mongpet.net` | ✅ | petshop production origin |
| `MONGPET_SOURCE_CODE` | `mongpet-cig-os` | ✅ | `X-MongPet-Source` 헤더 |
| `MONGPET_TOKEN` | petshop 발급 Bearer | ✅ | secrets store(SSM/Vault) |
| `MONGPET_HMAC_SECRET` | petshop 발급 HMAC 시크릿 | ✅ | secrets store |
| `MONGPET_SCHEMA_VERSION` | `2026-06-15` | ✅ | petshop 계약 schemaVersion 과 1:1 (deprecated '2026-05-22' D+30=2026-07-15 차단 예정) |
| `WHOLESALE_ADAPTER_MODE` | `mock` (MVP) → `live` | — | `live` 전환은 도매 API 약관·호출제한 검증 후 |
| `DOMEGGOOK_API_KEY` / `OWNERCLAN_API_KEY` | 발급값 | live 시 | mock 모드에서는 미사용 |

> `JWT_SECRET` 이 미설정이거나 dev fallback `dev-secret-change-in-prod-cig-os` 와 동일하면 `process.exit(1)` ([검증됨] `server/src/index.ts` `resolveJwtSecret`).

---

## 3. 운영 준비 체크리스트

배포 직전에 모두 ☑ 확인.

### 보안

- [ ] `JWT_SECRET` 32-byte hex 생성 — `openssl rand -hex 32` 또는 `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- [ ] `JWT_SECRET` 이 secrets store(AWS SSM / GCP Secret Manager / Vault)에 저장되고, runtime 에는 env 로만 주입
- [ ] `CORS_ORIGINS` 가 **운영 FE 도메인만** 포함 (스테이징·dev origin 제거)
- [ ] `NODE_ENV=production` 명시 → `@fastify/helmet` HSTS 활성(180일, includeSubDomains) ([검증됨])
- [ ] **HSTS preload 등록 의제** — production 안정 6개월+ 후 검토. **비가역 — 미리 등록 금지.** 자세한 절차: [`cors-jwt-guide.md`](./cors-jwt-guide.md) §HSTS
- [ ] Supabase Auth 의 anon key / service-role key 가 클라이언트 번들에 노출되지 않음 ([검증됨] FE 코드 anon key 0건)
- [ ] `.env` `.env.production` 이 `.gitignore` 에 포함 (커밋 시도 시 git pre-commit 차단)

### 데이터베이스

- [ ] Supabase 프로젝트가 **CIG OS 전용** (petshop 운영 DB와 별개)
- [ ] **RLS 36 테이블 ENABLE** ([검증됨] `enable_rls_36_tables_2026_05_23` migration). Prisma `postgres` 역할은 BYPASSRLS 이지만 anon/authenticated 는 차단
- [ ] `prisma migrate deploy` 로 마이그레이션 적용 (`db push` 는 dev 전용)
- [ ] DB 비밀번호 특수문자(`=`, `!` 등)는 **raw 그대로** 입력 — percent-encode(`%3D` 등) 시 Prisma 가 P1000 인증 실패
- [ ] DATABASE_URL 은 `:6543` (transaction pooler, `pgbouncer=true`), DIRECT_URL 은 `:5432` (session pooler)
- [ ] 백업 정책 — Supabase 자동 백업 + PITR 활성 확인

### 빌드 / 런타임

- [ ] `npm ci --omit=dev` 후 `npx prisma generate`
- [ ] `next build` EXIT=0 ([검증됨] 12 route 생성)
- [ ] `typecheck` FE/BE EXIT=0 ([검증됨])
- [ ] `lint:all` EXIT=0 ([검증됨] 0 err / 0 warn)
- [ ] `npm test` 153 PASS ([검증됨])
- [ ] BE 프로세스 매니저(pm2 / systemd / ECS task)로 자동 재기동 설정
- [ ] FE 도 `next start -p 3002` 를 동일 프로세스 매니저로 관리

### 관측

- [ ] FE/BE access log → 중앙 로깅 (CloudWatch / Datadog / Loki)
- [ ] `pino` BE 로그를 **`info` 이상**으로 (production), 민감 필드(token/password) 마스킹 확인
- [ ] AuditLog (Prisma 모델) 영속 — Owner/Admin override 추적용
- [ ] 외부 의존성 헬스체크: petshop `/health`, Supabase status, /health (BE)

### CI/CD

- [ ] GitHub Actions secrets 등록 (다음 §6 참조)
- [ ] `vars.E2E_ENABLED=true` 설정 — DB 시드 환경 준비 완료 시
- [ ] main 브랜치 보호 — PR 필수 + CI green 필수

---

## 3.5 Cookie 이름 정합성 (NODE_ENV 일치) — 인증 정합 필수

> **요지**: middleware(FE 빌드 시점 인라인) ↔ BE(runtime) 의 `NODE_ENV` 가 일치해야 인증 가능. 어긋나면 보호 라우트 100% 인증 실패.

### 메커니즘

- **middleware (`src/middleware.ts:47-48`)** 는 **빌드 시점**에 `process.env.NODE_ENV` 가 인라인된다 (Next 14 edge runtime). 즉 `npm run build` 가 실행된 `NODE_ENV` 가 그대로 박혀 production build = `__Host-cig_access` 만 인식, dev build = `cig_access` 만 인식.
- **BE (`server/src/lib/auth-cookies.ts:33-39`)** 는 **runtime** 에 `process.env.NODE_ENV` 를 평가하여 Set-Cookie 발급 — production = `__Host-cig_access` + `Secure`, 그 외 = `cig_access`.
- 두 환경이 어긋나면: middleware 는 `__Host-` cookie 를 기다리는데 BE 는 평문 `cig_access` 만 발급(또는 반대) → middleware 가 cookie 부재 판정 → 모든 보호 라우트 `/login` 으로 무한 redirect → 인증 자체 불가.

### 위험 시나리오 (운영 영향 0, 디버깅/부분 배포 환경에서 발생)

| 시나리오 | FE build NODE_ENV | BE runtime NODE_ENV | 증상 | 원인 |
|---|:---:|:---:|---|---|
| **prod FE + dev BE** | `production` | (미설정/dev) | middleware = `__Host-cig_access` 기대 vs BE = `cig_access` 발급 → 보호 라우트 100% `/login` redirect | 부분 배포: FE 만 prod build 갱신, BE 는 이전 dev container 잔존 |
| **dev FE + prod BE** | (미설정/dev) | `production` | middleware = `cig_access` 기대 vs BE = `__Host-cig_access` + Secure 발급 → 로컬 HTTP 면 브라우저 거부 + cookie 미수신 | 임시 디버깅: BE 만 prod env 로 띄우고 dev FE 로 로컬 검증 시도 |
| **양쪽 production** *(정합)* | `production` | `production` | 정상 작동 | 실 production 배포 — 본 결함 발현 0 |
| **양쪽 dev** *(정합)* | (미설정) | (미설정) | 정상 작동 | 로컬 개발 — 본 결함 발현 0 |

> **운영 영향 0 명시**: 실 production 배포는 FE/BE 양쪽 `NODE_ENV=production` 강제 — 본 결함은 실 운영에서 발현하지 않는다. 그러나 **부분 배포 / 임시 디버깅 / 로컬 측정 인프라** 에서 빈번 — 인증 자체 불가라 발견 즉시 명확.

### 검증 절차 (배포 전후 필수)

```bash
# 1. BE 가 발급하는 cookie 이름 확인
curl -i -X POST https://api.cig-os.mongpet.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@mongpet.com","password":"<owner-pw>"}' \
  | grep -i "Set-Cookie:"

# 기대: production = "__Host-cig_access=...; HttpOnly; Secure; SameSite=Strict; Path=/"
# 비정합: production 인데 "cig_access=..." (Secure 없음) 면 BE NODE_ENV 미설정

# 2. FE build artifact 의 middleware 가 어떤 cookie 이름을 기다리는지 확인
#    빌드 산출물에서 cookie 이름이 인라인된 상태 확인 (production build 산출물)
grep -r "__Host-cig_access" .next/server/middleware.js 2>/dev/null && echo "OK: middleware = production"
grep -r "'cig_access'" .next/server/middleware.js 2>/dev/null && echo "WARN: middleware = dev build"

# 3. e2e setup 으로 양 측 정합 자동 검증
E2E_BASE_URL=https://staging.cig-os.mongpet.com npx playwright test --project=setup
# setup 3/3 PASS = cookie 정합. 3/3 FAIL + storageState cookie 부재 = 본 결함 의심
```

### 운영 체크리스트

- [ ] **빌드 단계** `NODE_ENV=production npm run build` 명시 — `next build` 가 production cookie 이름을 middleware 에 인라인
- [ ] **런타임 단계** BE 컨테이너 / pm2 / ECS task env 에 `NODE_ENV=production` 명시 — Set-Cookie 발급 시 `__Host-` prefix + `Secure` 강제
- [ ] **부분 배포 금지** — FE 만 갱신 / BE 만 갱신 패턴은 cookie 정합 깨뜨림. **양쪽 동시 배포** 또는 cookie 이름 결정 모듈 SSoT 의제(아래 장기 의제) 도입 후 분리 가능
- [ ] **임시 디버깅 환경**(staging HTTPS 또는 prod-like local)에서 FE/BE NODE_ENV 가 동일한지 spawn 직전 확인 — `echo $NODE_ENV` (FE container) vs BE container 비교

### 장기 의제 (별도 사이클)

- **Cookie name SSoT shared module 추출** — 현재 cookie 이름이 두 곳(`src/middleware.ts` + `server/src/lib/auth-cookies.ts`)에 분산. `shared/auth/cookie-names.ts` 같은 공유 모듈로 추출 + 양쪽이 import. middleware edge runtime 호환성(에 따라 단순 상수 export 만 가능)과 build-time vs runtime 평가 차이 검증 필요. **큰 변경 — 본 가이드는 정합성 검증 가이드까지만, 코드 변경은 별도 PR/사이클.**

> **연관 인사이트**: `docs/domain-knowledge/qa-insights.md` 2026-05-23 R4 "PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH" 결함 등재 (High 정합, 운영 영향 0).

---

## 4. 빌드 / 배포 절차

### 4.1 컨테이너 (권장: 단일 이미지 멀티 프로세스 또는 두 이미지 분리)

```bash
# 1) 코드 fetch
git clone <repo> && cd mongpet-dropship-os-dev
git checkout <release-tag>

# 2) 의존성 + Prisma + 빌드
npm ci
npx prisma generate
npm run build               # next build

# 3) 마이그레이션 (DB 권한 보유한 환경에서)
npx prisma migrate deploy

# 4) 런타임 기동 (pm2 예시)
pm2 start "npm run start"    --name cig-os-fe -- --port 3002
pm2 start "node --enable-source-maps -r tsx/cjs server/src/index.ts" --name cig-os-be
pm2 save
```

> **주의**: BE 는 TS 직접 실행(`tsx`)이 현재 dev 워크플로우. production 은 별도 빌드 step(`tsc -p server/tsconfig.json` → `node dist/...`) 도입을 권장. 본 라운드 미적용 — `tsx` 런타임 모드는 production 부적합 의제로 별도 추적.

### 4.2 AWS ECS (참고 토폴로지)

- **Service: cig-os-fe** — Next.js, ALB target group `:3002`, autoscaling CPU 70%
- **Service: cig-os-be** — Fastify, ALB target group `:4100`, autoscaling CPU 70%, env 는 SSM Parameter Store
- **Secrets**: `JWT_SECRET`, `MONGPET_TOKEN`, `MONGPET_HMAC_SECRET`, `DATABASE_URL`, `DIRECT_URL` → SSM `SecureString`
- **VPC**: outbound to Supabase(443) + petshop API(443). inbound from ALB only
- **ALB**: HTTPS only (cert ACM), HSTS 헤더는 helmet 이 추가

---

## 5. petshop 연동 절차

petshop 운영자와 협업 필요.

1. **petshop 운영자 → CIG OS 운영자**: ExternalSourcingProject 생성 후 토큰·HMAC 시크릿 발급
2. **CIG OS 운영자**: 발급값을 secrets store 에 저장
3. **env 교체** — `MONGPET_BASE_URL` 을 petshop production origin 으로 설정
   ```
   MONGPET_BASE_URL=https://api.mongpet.net
   MONGPET_TOKEN=<발급 Bearer>
   MONGPET_HMAC_SECRET=<발급 HMAC>
   ```
4. **스모크 테스트** — Connector UI 에서 dry-run 1건 실행, petshop 측 ImportRequest 수신 확인
5. **계약 버전 정합** — `MONGPET_SCHEMA_VERSION=2026-06-15` 이 petshop `docs/integration/external-connector-contract.md` schemaVersion 과 동일한지 확인. 변경 시 양 시스템 동시 배포 (deprecated '2026-05-22' 는 D+30=2026-07-15 차단 예정 — `SUPPORTED_SCHEMA_VERSIONS` 배열에서 수동 제거)

> mock → 실 petshop 전환은 **env 1줄(`MONGPET_BASE_URL`) 교체**만으로 완료. 클라이언트 코드 변경 0 ([검증됨] Connector E2E 18 PASS).

---

## 6. GitHub Actions 설정

`.github/workflows/ci.yml` 은 작성 완료. 운영 secrets/vars 등록 필요:

### Repository Variables (Settings → Secrets and variables → Actions → Variables)

| 이름 | 값 |
|---|---|
| `E2E_ENABLED` | `true` (E2E job 활성화 게이트) |

### Repository Secrets (Actions secrets)

| 이름 | 용도 |
|---|---|
| `DATABASE_URL` | E2E job 의 Prisma 런타임 |
| `DIRECT_URL` | E2E job 의 Prisma 마이그레이션 |
| `JWT_SECRET` | E2E BE 부팅 (32-byte hex) |
| `E2E_OWNER_EMAIL` | `owner@mongpet.test` |
| `E2E_OWNER_PASSWORD` | OWNER 시드 비밀번호 |
| `E2E_VIEWER_EMAIL` | `viewer@mongpet.test` |
| `E2E_VIEWER_PASSWORD` | VIEWER 시드 비밀번호 |

> `E2E_ENABLED!='true'` 면 e2e job 은 skip(success). 외부 fork PR 도 test job 으로 검증되도록 분리.

---

## 7. 트러블슈팅 (배포)

| 증상 | 원인 | 대응 |
|---|---|---|
| BE 부팅 시 `JWT_SECRET fatal exit 1` | production + JWT_SECRET 미설정/dev fallback | 32-byte hex 발급 후 secrets store 등록 |
| BE 에서 모든 cross-origin 요청 거부 | `CORS_ORIGINS` 누락 또는 오타 | env 갱신 후 BE 재기동. localhost:3002 기본만 활성 |
| FE → BE 호출 시 `Failed to fetch` | BE 다운 또는 reverse proxy 라우팅 오류 | `/api/health` (BE) 응답 확인 후 nginx/ALB 룰 점검 |
| Prisma `P1000` 인증 실패 | DB 비밀번호 percent-encode | raw 비밀번호로 교체 |
| petshop 호출 502 | 토큰 만료 또는 schemaVersion drift | petshop 운영자에 문의. CIG OS UI 는 한국어 alert + graceful 처리 |
| `next build` 가 lint/typecheck 에서 실패 | 마지막 회귀 검증 누락 | `npm run lint:all && npm run typecheck && npm run typecheck:server` 로컬 재현 |
| husky `.git can't be found` | 루트 git 없음 또는 cross-project git root | `cd mongpet-dropship-os-dev && git init` (자세한 사항: `docs/domain-knowledge/qa-insights.md`) |

---

## 8. 롤백

1. 이전 release-tag 의 컨테이너 이미지로 ECS service 재배포 (또는 `pm2 reload`)
2. **DB 마이그레이션은 별도** — Prisma migration 은 forward-only. 롤백 필요 시 백업 복원 또는 보상 마이그레이션 작성
3. petshop 계약 schemaVersion 이 변경된 release 는 양 시스템 동시 롤백 (단방향 롤백 금지)

---

## 9. 변경 이력

본 문서 변경은 [`CHANGELOG.md`](../CHANGELOG.md) `Docs` 섹션에 동시 기록.
