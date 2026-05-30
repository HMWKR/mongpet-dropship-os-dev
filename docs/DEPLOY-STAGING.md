# MongPet CIG OS — Staging Deploy 운영자 가이드 (R22-3)

> `.github/workflows/deploy-staging.yml` 자동화의 운영자 측면 절차. Vercel 프로젝트 설정, GitHub secrets/vars, DNS, 롤백, 트러블슈팅.

대상 독자: DevOps / SRE / 운영자.
관련 문서: [`DEPLOY.md`](./DEPLOY.md) (production) · [`cors-jwt-guide.md`](./cors-jwt-guide.md) · [`operator-runbook.md`](./operator-runbook.md)

---

## 0. 의도 (왜 staging 자동화인가)

- **PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 우회**: production cookie 정책 (`__Host-` prefix + `Secure`) 은 localhost HTTP 에서 브라우저 저장 거부. staging HTTPS 환경이 있어야 보호 페이지 Lighthouse 측정 + cookie 인증 흐름 본질적 검증 가능.
- **R5 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 회귀 가드**: FE/BE NODE_ENV=production 일치 강제. 부분 배포 / 임시 디버깅 환경 회귀 0.
- **회귀 가드 자동화**: main push 마다 typecheck/lint/vitest + smoke + Lighthouse 임계 단언 → 결함 staging 진입 차단.
- **운영자 의사결정 단축**: smoke 실패 시 즉시 previous deployment 로 자동 promote → 다운타임 0.

---

## 1. Vercel 프로젝트 1회 셋업

### 1.1 Vercel 계정 + 프로젝트 생성

1. https://vercel.com → 계정 로그인 (GitHub 연동 권장)
2. **Add New → Project** → `mongpet-dropship-os-dev` 리포 선택
3. **Framework Preset**: Next.js 자동 감지 확인
4. **Build & Output Settings**:
   - Build Command: `npm run build`
   - Output Directory: `.next` (기본값)
   - Install Command: `npm ci`
5. **Environment Variables**: 아래 §2 의 staging env 입력 (Production environment 로 지정)
6. **Deploy** 1회 수동 실행으로 첫 deployment 생성 → 이후 GitHub Actions 가 인계

### 1.2 Vercel CLI 토큰 발급

1. Vercel Dashboard → **Account Settings → Tokens**
2. **Create Token** → 이름 `mongpet-cig-os-ci` / Scope: 본 프로젝트 / 만료: 1년
3. 토큰 값 복사 → GitHub secrets `VERCEL_TOKEN` 에 저장 (§3)

### 1.3 Org/Project ID 확인

```bash
# 로컬에서 1회 실행 (Vercel CLI 설치)
npm i -g vercel
vercel link  # 프로젝트 연결
cat .vercel/project.json
# { "projectId": "prj_xxxxx", "orgId": "team_xxxxx" }
```

- `projectId` → GitHub secrets `VERCEL_PROJECT_ID`
- `orgId` → GitHub secrets `VERCEL_ORG_ID`

---

## 2. Staging 환경변수 매트릭스

Vercel Dashboard → **Project → Settings → Environment Variables** 에 등록 (Production environment 선택).

> ⚠️ secrets store 미사용 시 Vercel UI 가 SSoT. JWT_SECRET / MONGPET_TOKEN 등 민감값은 평문 노출 금지 — Vercel 의 **Sensitive** 옵션 활성.

| 변수 | staging 값 | 필수 | 비고 |
|---|---|:-:|---|
| `NODE_ENV` | `production` | ✅ | R5 회귀 가드 — FE/BE 양쪽 일치 |
| `DATABASE_URL` | staging Supabase Transaction Pooler (6543) | ✅ | production DB 와 분리된 staging 프로젝트 |
| `DIRECT_URL` | staging Supabase Session Pooler (5432) | ✅ | prisma migrate deploy 용 |
| `JWT_SECRET` | 32-byte hex (staging 전용 별도 생성) | ✅ | production 값과 절대 공유 금지 |
| `CORS_ORIGINS` | `https://staging.cig-os.mongpet.com` | ✅ | staging FE origin |
| `MONGPET_BASE_URL` | `https://staging-api.mongpet.net` | ✅ | petshop staging 환경 (별 origin) |
| `MONGPET_SOURCE_CODE` | `mongpet-cig-os-staging` | ✅ | production source code 와 구분 |
| `MONGPET_TOKEN` | petshop staging 발급 Bearer | ✅ | secrets store (Sensitive) |
| `MONGPET_HMAC_SECRET` | petshop staging 발급 HMAC | ✅ | secrets store (Sensitive) |
| `MONGPET_SCHEMA_VERSION` | `2026-06-15` | ✅ | production 과 동일 (deprecated '2026-05-22' D+30=2026-07-15 차단 예정) |
| `WHOLESALE_ADAPTER_MODE` | `mock` | ✅ | staging 에서도 실 도매 호출 0 |
| `RATE_LIMIT_MAX` | `1000` | — | staging E2E/Lighthouse 호출 누적 가드 |
| `PORT` | (Vercel 자동) | — | Vercel serverless 가 동적 할당 |

### 2.1 production 환경변수 매트릭스와의 차이

| 항목 | staging | production |
|---|---|---|
| DB | staging Supabase project | production Supabase project |
| JWT_SECRET | staging 전용 hex | production 전용 hex (공유 금지) |
| CORS_ORIGINS | `https://staging.cig-os.mongpet.com` | `https://ops.mongpet.com` |
| MONGPET_BASE_URL | `staging-api.mongpet.net` | `api.mongpet.net` |
| MONGPET_TOKEN | staging Bearer | production Bearer |
| WHOLESALE_ADAPTER_MODE | `mock` | `mock` → `live` 안정 후 전환 |

> staging 과 production 의 secrets 는 **절대 공유 금지**. staging 사고가 production 영향 0 보장.

---

## 3. GitHub Actions secrets/vars 설정

GitHub → **Repository → Settings → Secrets and variables → Actions**.

### 3.1 Repository Secrets (Sensitive)

| Secret | 값 | 용도 |
|---|---|---|
| `VERCEL_TOKEN` | §1.2 발급 토큰 | Vercel CLI 인증 |
| `VERCEL_ORG_ID` | §1.3 확인 값 | Vercel CLI scope |
| `VERCEL_PROJECT_ID` | §1.3 확인 값 | Vercel CLI 대상 |
| `STAGING_OWNER_EMAIL` | staging 운영자 계정 | Lighthouse setup 로그인 시드 |
| `STAGING_OWNER_PASSWORD` | staging 운영자 비번 | (Sensitive) |
| `SLACK_WEBHOOK_URL` | Slack Incoming Webhook URL | 배포 알림 (선택) |

### 3.2 Repository Variables (Non-sensitive)

| Variable | 값 | 동작 |
|---|---|---|
| `STAGING_DEPLOY_ENABLED` | `true` | workflow 활성 게이트. 미설정 시 모든 job skip (외부 fork PR 안전). |
| `STAGING_ALIAS_DOMAIN` | `staging.cig-os.mongpet.com` | DNS alias 적용 대상. 미설정 시 alias step skip (Vercel 기본 URL 사용). |
| `SLACK_NOTIFY_ENABLED` | `true` | Slack 알림 게이트. `true` + secrets.SLACK_WEBHOOK_URL 설정 시 동작. GHA 가 secrets 를 if-condition 에서 직접 비교 못 하므로 vars 게이트 별도 분리. |

> `STAGING_DEPLOY_ENABLED=false` 또는 미설정 상태에서는 workflow 가 자동 skip — 첫 셋업 전 안전망. 모든 항목 준비 완료 후 `true` 로 전환.

---

## 4. DNS staging 도메인 설정 (선택)

Vercel 기본 URL (`*.vercel.app`) 사용 가능. custom 도메인 사용 시:

1. Vercel Dashboard → **Project → Settings → Domains**
2. `staging.cig-os.mongpet.com` 추가
3. DNS 제공자 (Cloudflare/Route53) 에서 CNAME 레코드 추가:
   - Name: `staging.cig-os` (또는 full `staging.cig-os.mongpet.com`)
   - Value: `cname.vercel-dns.com`
4. Vercel 이 자동으로 Let's Encrypt SSL 발급
5. GitHub vars `STAGING_ALIAS_DOMAIN` 에 도메인 입력

---

## 5. 워크플로우 실행 흐름

```
main push 또는 workflow_dispatch
       │
       ▼
1. pre-deploy-regression
   ├─ npm ci
   ├─ prisma generate
   ├─ lint:all (FE + BE)
   ├─ typecheck (FE + BE)
   └─ vitest run
       │ (모두 성공 시)
       ▼
2. deploy-vercel
   ├─ Snapshot previous deployment URL (롤백 안전망)
   ├─ vercel pull (staging env 동기화)
   ├─ vercel build --prod
   ├─ vercel deploy --prebuilt --prod
   └─ vercel alias set (도메인 설정 시)
       │
       ▼
3. smoke-test
   ├─ GET /health (liveness)
   └─ GET /healthz (DB readiness)
       │ (성공 시)
       ▼
4. lighthouse-staging
   ├─ Playwright setup (staging 계정 로그인)
   └─ lighthouse-r17 project 7 라우트 mobile 측정
       │
       ▼
5. (실패 시) rollback
   ├─ vercel promote <previous_url>
   └─ rollback URL /healthz 확인
       │
       ▼
6. notify (Slack)
   └─ 성공/실패 + URL + commit + 실패 step 알림
```

---

## 6. 수동 트리거 (workflow_dispatch)

긴급 배포 / 디버그 시 GitHub UI 에서 수동 실행:

1. GitHub → **Actions → Deploy Staging → Run workflow**
2. Branch: `main` 선택
3. `skip_lighthouse`: `false` (기본) — Lighthouse 측정 포함. `true` 면 측정 생략 (긴급 배포 한정).
4. **Run workflow** 클릭

> `skip_lighthouse=true` 사용 시 staging 성능 회귀 확인 책임은 운영자에게 이전. 자기합리화 회피 — 긴급 배포 후 다음 배포에서 반드시 Lighthouse 측정 복원.

---

## 7. 롤백 절차

### 7.1 자동 롤백 (workflow 내장)

smoke-test 또는 lighthouse-staging 실패 시 `rollback` job 이 자동 실행:
- `vercel promote <previous_deployment_url>` → 이전 production 상태 즉시 복원
- Vercel edge CDN 이 즉시 라우팅 전환 → 사용자 다운타임 0
- 롤백 URL `/healthz` 확인 → 503 시 stderr warning + Slack 알림

### 7.2 수동 롤백 (자동 롤백 실패 시)

```bash
# Vercel CLI
vercel ls --token=$VERCEL_TOKEN --scope=$VERCEL_ORG_ID --prod
# 이전 deployment URL 확인

vercel promote <previous_url> --token=$VERCEL_TOKEN --scope=$VERCEL_ORG_ID
# 즉시 promote
```

또는 Vercel Dashboard → **Deployments → 이전 deployment → ... → Promote to Production**.

### 7.3 DB 마이그레이션 롤백

> ⚠️ Vercel rollback 은 **앱 코드만** 롤백. DB schema 는 별도 절차.

- 본 사이클의 schema 변경이 backward-incompatible 인 경우:
  1. `prisma migrate resolve --rolled-back <migration_name>` (staging Supabase)
  2. 이전 schema 로 `prisma db push` 또는 `prisma migrate deploy --to-migration <previous>`
  3. staging 운영자 / 이도윤 BE 리드 협의 필수

---

## 8. 트러블슈팅

| 증상 | 원인 추정 | 조치 |
|---|---|---|
| pre-deploy-regression 실패 (vitest) | main 브랜치에 회귀 결함 진입 | PR revert 후 재배포 |
| deploy-vercel 실패 (build error) | env 누락 또는 빌드 시간 초과 | Vercel Dashboard → Logs 확인. env matrix §2 검증. |
| smoke /healthz 503 | DB 마이그레이션 미적용 | staging Supabase 에서 `prisma migrate deploy` 실행 후 재배포 |
| smoke /healthz 401 | JWT_SECRET 불일치 | Vercel env JWT_SECRET 재확인. dev fallback 값이면 부팅 거부 (SEC-04). |
| lighthouse LCP > 2500ms | bundle size 증가 또는 cold start | `.lighthouse-reports/prod_r17_*.html` 분석. 후속 라운드 perf 진단. |
| rollback 실행됐으나 site 503 | previous deployment 자체도 결함 | Vercel Dashboard 에서 더 이전 deployment 수동 promote |
| Slack 알림 미도착 | SLACK_WEBHOOK_URL 미설정 또는 잘못된 URL | secrets 확인. Slack workspace 의 webhook 설정 페이지 확인. |
| `vercel pull` 권한 오류 | VERCEL_TOKEN scope 부족 | §1.2 토큰 재발급, scope=프로젝트 |

---

## 9. 비용 예상 (Vercel free tier 기준)

| 항목 | 한도 | staging 사용 예상 | 결론 |
|---|---|---|---|
| Build time | 6000 min/mo | 30 builds × 5min = 150 min | 충분 |
| Bandwidth | 100 GB/mo | staging traffic 매우 낮음 (운영자만 접근) | 충분 |
| Serverless invocations | 100K/mo | smoke + Lighthouse + 운영자 수동 접근 | 충분 |
| Edge config | 100K reads/mo | 미사용 | 충분 |

> staging 사용량이 free tier 초과 시 Hobby → Pro ($20/mo) 전환 검토. production 도입 시 Pro 필수.

---

## 10. 보안 점검 (배포 전 1회)

- [ ] staging JWT_SECRET 이 production JWT_SECRET 과 다름
- [ ] staging Supabase 가 production Supabase 와 별 프로젝트 (DB 격리)
- [ ] staging CORS_ORIGINS 에 production 도메인 포함되지 않음
- [ ] MONGPET_TOKEN / MONGPET_HMAC_SECRET 이 Vercel UI 에서 Sensitive 옵션 활성
- [ ] STAGING_OWNER_PASSWORD 가 운영자 개인 비번과 분리 (테스트 전용)
- [ ] `.env.production` 파일이 git 에 커밋되지 않음 (`.gitignore` 확인)
- [ ] WHOLESALE_ADAPTER_MODE=mock — staging 에서 실 도매 호출 0 보장

---

## 11. 다음 단계 (운영 안정화 후 의제)

1. **PR preview 자동 배포** — PR 마다 별도 preview URL 생성. ci.yml e2e job 과 통합 검토.
2. **DB 마이그레이션 자동화** — `prisma migrate deploy` step 을 deploy-vercel 전에 삽입. backward-incompatible 변경 시 운영자 승인 단계 추가.
3. **production 배포 자동화** — staging 안정 1개월+ 후 `deploy-production.yml` 신규. tag push (`v*.*.*`) trigger + manual approval gate.
4. **APM/Sentry 통합** — staging error tracking + production 분리.
5. **HSTS preload** — production 안정 6개월+ 후. **비가역** (참조: `cors-jwt-guide.md` §3.3).

---

## 12. 검증 SSoT (운영자 셀프 체크)

본 가이드 셋업 완료 후 1회 검증:

```bash
# 1. main push 시뮬레이션 (workflow_dispatch)
# GitHub UI → Actions → Deploy Staging → Run workflow

# 2. 모든 job 결과 확인
gh run list --workflow=deploy-staging.yml --limit 1

# 3. staging URL 응답 확인
curl -s https://staging.cig-os.mongpet.com/health
curl -s https://staging.cig-os.mongpet.com/healthz | head -5

# 4. Lighthouse 보고서 다운로드
gh run download <run_id> --name lighthouse-staging-reports
ls .lighthouse-reports/
# prod_r17_<route>_mobile.html 7개 확인
```

3단계 모두 성공 시 staging 자동화 완성. 실패 시 §8 트러블슈팅 참조.
