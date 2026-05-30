# MongPet CIG OS

**MongPet Commerce Intelligence & Growth OS** — 도매 상품을 수집·분석하여 판매 후보를 선별하고(Sourcing), 승인된 상품과 MongPet AI 피팅·사이즈 IP를 콘텐츠·광고로 변환하며(Creative), 사람이 검수·승인한 후 발행·측정·개선하는 **내부 커머스 의사결정 + 성장 자동화 운영체제**.

> 본 프로젝트는 **MongPet Production(petshop / MongPet Select)이 아니다.** petshop은 실제 판매·발주·정산을 책임지는 별도 시스템이며, CIG OS는 petshop에 **상품 후보를 보내고(Connector) 성과를 받아오는(Performance Loop) "보내는 쪽" 엔진**이다. 두 시스템은 DB 직접 결합 없이 **HTTP API + ProductDraft + read-only + 집계 metrics**로만 연결된다.

---

## 빠른 시작

### 사전 요구사항
- **Node.js** `>= 20`
- Supabase 프로젝트(CIG OS 전용, region `ap-northeast-2` 권장) 또는 임의 PostgreSQL 14+
- petshop 인스턴스 또는 로컬 mock 서버 (`npm run petshop:mock`)

### 설치 및 초기화

```bash
# 1. 의존성 설치
npm ci

# 2. 환경 변수 (.env 생성)
cp .env.example .env
# DATABASE_URL / DIRECT_URL / JWT_SECRET / MONGPET_* 채우기

# 3. Prisma Client 생성 + 스키마 동기화
npm run prisma:generate
npx prisma db push           # 신규 DB 초기 동기화 (마이그레이션은 별도)

# 4. BE / FE 개발 서버 동시 기동 (두 개 터미널)
npm run dev:be               # Fastify :4100
npm run dev:fe               # Next.js :3002
```

### 첫 OWNER 부트스트랩

`/api/auth/register`는 **첫 호출이 OWNER 자동 부여**(이후는 OWNER/ADMIN 토큰 필요). 첫 호출:

```bash
curl -X POST http://localhost:4100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@mongpet.test","password":"changeme123","name":"Owner"}'
```

이후 `http://localhost:3002/login` 에서 로그인하여 운영자 콘솔 진입.

---

## 테스트 계정 (개발/E2E 시드, [검증됨])

| 역할 | 이메일 | 비밀번호 | 권한 |
|---|---|---|---|
| OWNER | `owner@mongpet.test` | `changeme123` | 모든 권한 + QA override |
| OPERATOR | `operator@mongpet.test` | `operator12345` | 소싱/Creative/QA 실행 (최종 승인·삭제 차단) |
| VIEWER | `viewer@mongpet.test` | `viewer12345` | 읽기 전용 |

> 운영 환경에서는 위 계정을 반드시 제거하거나 비밀번호를 변경한다. CI는 `secrets.E2E_*` 로 별도 주입.

---

## NPM 스크립트

| 스크립트 | 동작 |
|---|---|
| `dev:fe` | Next.js 운영자 콘솔 (port `3002`) |
| `dev:be` | Fastify API (port `4100`, tsx watch) |
| `build` | Next.js production 빌드 |
| `start` | Next.js production 서버 기동 (port `3002`) |
| `typecheck` | FE TypeScript (`tsc --noEmit`) |
| `typecheck:server` | BE TypeScript (`server/tsconfig.json`) |
| `lint` | FE ESLint (`next lint`) |
| `lint:server` | BE ESLint (`server/.eslintrc.cjs`, typed-linting) |
| `lint:all` | `lint` + `lint:server` 순차 실행 (CI 진입점) |
| `test` | Vitest 단위·통합 — **15 파일 153 PASS** ([검증됨] 2026-05-23) |
| `e2e` | Playwright 전체 — **43 PASS** ([검증됨] auth+owner+viewer+operator+mobile-owner) |
| `e2e:connector` | Connector 통합(BE inject + petshop mock listen) 18 PASS |
| `petshop:mock` | 로컬 petshop mock 서버 (port `4099`, HMAC 6헤더 1:1 재현) |
| `prisma:generate` | Prisma Client 생성 (DB 접근 0 — schema 기반 단방향) |

> **Prisma 명령어 정책 (R21-1)**: `prisma validate` / `prisma db pull` / `prisma migrate dev` 호출 **금지**.
> 사유: R19-3 schema 자동 손실 사고(1360→797줄). 정책: `.claude/rules/prisma-validate-prohibition.md`.
> 마이그레이션 적용: `supabase-mongpet` MCP `apply_migration` 채널 (`docs/integration/migration-apply-runbook.md`).

---

## 디렉토리 구조

```
mongpet-dropship-os-dev/
├── src/                       # Next.js 14 운영자 콘솔 (App Router)
│   └── app/
│       ├── login/             # 공개 — 로그인
│       └── (protected)/       # AuthGuard 보호 — 사이드바 9개 항목
│           ├── page.tsx       # 대시보드
│           ├── sourcing/      # 소싱 (run + 상세 summary)
│           ├── candidates/    # 소싱 후보 (status 필터·결정 액션)
│           ├── connector/     # petshop dry-run / create-draft + Job 이력
│           ├── creative/      # Brief CRUD + generate + QA
│           ├── brand-guides/  # 브랜드 가이드 CRUD
│           ├── approval/      # 자산 승인 큐 (override Owner/Admin)
│           ├── posts/         # 발행 (schedule/publish/export + metrics)
│           └── performance/   # 성과 동기화 + overview
├── server/src/                # Fastify 4.28 API
│   ├── routes/                # auth, sourcing, candidates, connector(export),
│   │                          # creative, creative-brand-guides, creative-posts,
│   │                          # performance
│   ├── lib/                   # wholesale adapter(mock), opportunity-score, guardrail 5종,
│   │                          # mongpet-connector(HMAC 클라이언트)
│   ├── middleware/            # auth(JWT + RBAC)
│   ├── utils/                 # hmac, response
│   └── test/                  # vitest 통합 + petshop-mock
├── prisma/
│   └── schema.prisma          # 36 모델 (Sourcing 11 + Creative 15 + Shared 10)
├── shared/types/              # petshop 공유 계약 타입 (Export Package ↔ ImportRequest)
├── e2e/                       # Playwright (8 spec + auth.setup + helpers)
├── docs/
│   ├── DEPLOY.md              # 배포 가이드
│   ├── operator-runbook.md    # 운영자 매뉴얼
│   ├── cors-jwt-guide.md      # JWT_SECRET·CORS·HSTS 가이드
│   ├── cig-os-prd.md          # PRD 원본
│   ├── universal-experience-audit-2026-05-23.md   # 통합 감사(17 섹션)
│   └── domain-knowledge/      # 부서별 인사이트 + 영역별 audit 리포트
└── .github/workflows/ci.yml   # CI (lint:all + typecheck FE/BE + vitest + 옵션 e2e)
```

---

## 환경 변수 (요약 — 전체는 `.env.example` 참조)

| 변수 | 용도 | 기본값 | 운영 필수 |
|---|---|---|---|
| `DATABASE_URL` | Prisma 런타임 (Supabase Pooler `:6543` `pgbouncer=true`) | — | ✅ |
| `DIRECT_URL` | Prisma 마이그레이션 (Pooler `:5432`) | — | ✅ |
| `JWT_SECRET` | JWT 서명 (production 32-byte hex 필수, dev fallback 거부) | `dev-secret-change-in-prod` | ✅ |
| `CORS_ORIGINS` | 허용 origin allowlist(쉼표 구분) | `http://localhost:3002` | ✅ |
| `MONGPET_BASE_URL` | petshop API origin | `http://localhost:4000` | ✅ |
| `MONGPET_SOURCE_CODE` | `X-MongPet-Source` 헤더 | `mongpet-cig-os` | ✅ |
| `MONGPET_TOKEN` | petshop Bearer 토큰 | — | ✅ |
| `MONGPET_HMAC_SECRET` | HMAC-SHA256 서명 시크릿 | — | ✅ |
| `MONGPET_SCHEMA_VERSION` | `X-MongPet-Schema-Version` | `2026-06-15` | ✅ (deprecated '2026-05-22' 30일 윈도우 병행, D+30 차단 예정) |
| `WHOLESALE_ADAPTER_MODE` | `mock` \| `live` | `mock` | live 전환 시 약관·rate-limit 검증 |
| `PORT` | BE 포트 | `4100` | ✅ |
| `NODE_ENV` | `development` \| `production` \| `test` | `development` | ✅ |

> **보안 게이트** (SEC-04/05/06, [검증됨]): `NODE_ENV=production` + (`JWT_SECRET` 미설정 또는 dev fallback `dev-secret-change-in-prod-cig-os` 동일) → 부팅 거부(`process.exit(1)`). `CORS_ORIGINS` allowlist 외 origin은 거부. helmet `hsts:{maxAge:15552000, includeSubDomains:true, preload:false}` (production만).

---

## 기술 스택 (petshop 정합)

- **FE**: Next.js 14.2.35 (App Router) + Tailwind 3.4 + React Query 5.59 — 포트 **3002**
- **BE**: Fastify 4.28 + Prisma 5.22 + Zod 3.23 — 포트 **4100**
- **인증**: `@fastify/jwt` 8.0 + scrypt + RBAC (Owner/Admin/Operator/Viewer)
- **보안**: `@fastify/helmet` 11.1 + `@fastify/cors` 9 + `@fastify/rate-limit` 9.1 (login 10/min, 글로벌 100/min)
- **DB**: PostgreSQL via Supabase (CIG OS 전용 프로젝트 `uwnppsrqidflfzygrjqa`, RLS 36 테이블 ENABLE)
- **테스트**: Vitest 1.6 + Playwright 1.60
- **CI**: GitHub Actions (lint:all + typecheck FE/BE + vitest + 옵션 E2E)
- **Lint/Hook**: ESLint 8.57(typed-linting BE) + husky 9.1 + lint-staged 15.5

---

## 감사 리포트 (모두 2026-05-23 산출)

| 리포트 | 위치 |
|---|---|
| 통합 (Universal Experience Audit, 17 섹션) | `docs/universal-experience-audit-2026-05-23.md` |
| 보안 | `docs/domain-knowledge/security-audit-2026-05-23.md` |
| 접근성 (WCAG 2.1 AA) | `docs/domain-knowledge/accessibility-audit-2026-05-23.md` |
| 성능 (Lighthouse·번들·React Query) | `docs/domain-knowledge/performance-audit-2026-05-23.md` |
| QA/DevOps 인사이트 | `docs/domain-knowledge/qa-insights.md` |
| QA E2E 인사이트 | `docs/domain-knowledge/qa-e2e-insights.md` |
| BE 보안 인사이트 | `docs/domain-knowledge/be-security-insights.md` |

---

## petshop 연동 계약

petshop `docs/integration/external-connector-contract.md` schemaVersion `2026-05-22` 와 **1:1 정합**. 자세한 절차는 [docs/DEPLOY.md](./docs/DEPLOY.md) §petshop 연동 절차 참조.

| CIG OS Connector | petshop |
|---|---|
| `POST /api/export/mongpet/dry-run` | `POST /api/admin/import/product-drafts/dry-run` |
| `POST /api/export/mongpet/create-draft` | `POST /api/admin/import/product-drafts` |
| read-only / metrics pull | `GET /api/connector/products` · `/metrics/*` |

**불변 원칙**: 외부 승인 ≠ MongPet 게시. CIG OS는 ProductDraft 까지만 만들고, 게시 결정은 petshop 운영자.

---

## 추가 문서

- 배포: [docs/DEPLOY.md](./docs/DEPLOY.md)
- 운영자 매뉴얼: [docs/operator-runbook.md](./docs/operator-runbook.md)
- JWT/CORS/HSTS 가이드: [docs/cors-jwt-guide.md](./docs/cors-jwt-guide.md)
- 변경 이력: [CHANGELOG.md](./CHANGELOG.md)
- PRD: [docs/cig-os-prd.md](./docs/cig-os-prd.md)

---

## 라이선스

Private — MongPet 내부 사용 전용.
