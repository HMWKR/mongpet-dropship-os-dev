# 09. 시스템 아키텍처

## 전체 아키텍처

```
┌────────────────────────────────────────────────────────────────────────┐
│ [운영자 브라우저 — OWNER / ADMIN / OPERATOR / VIEWER]                 │
└──────────────────────────────┬─────────────────────────────────────────┘
                              │ HTTPS (HSTS production)
                              ▼
┌────────────────────────────────────────────────────────────────────────┐
│ Next.js 14 운영자 콘솔 (:3002)                                          │
│  ├─ App Router 32 페이지 (login + (protected)/ 31)                     │
│  ├─ ProtectedShell: Sidebar(6 그룹) + TopBar + main                    │
│  ├─ middleware.ts (edge runtime) — cookie 검사 → 보호 라우트 redirect  │
│  ├─ TanStack React Query 5.59 — 30 훅 (서버 상태 SSoT)                 │
│  └─ src/lib/api.ts — fetch wrapper + 401 silent refresh mutex          │
└──────────────────────────────┬─────────────────────────────────────────┘
                              │ fetch + cookie credentials:'include'
                              ▼
┌────────────────────────────────────────────────────────────────────────┐
│ Fastify 4.28 API (:4100)                                                │
│  ├─ Plugins: helmet → cors → cookie → jwt(cookie 우선) → rate-limit    │
│  │             → multipart(5MB) → contentTypeParser(rawBody 보존)       │
│  ├─ Routes: 26 라우트 → ~80 endpoint                                    │
│  ├─ Middleware: authenticate + checkRole/Permission (RBAC 4단계)        │
│  ├─ Error Handler: Prisma 코드 → HTTP 매핑 (P2025→404 등)               │
│  ├─ /health (liveness) + /healthz (DB 5 테이블 + cron 4 SliSnapshot)   │
│  └─ Scheduler: SCHEDULER_ENABLED=true 시 node-cron 4 등록               │
└──────┬─────────────────┬────────────────┬─────────────────────┬────────┘
       │                 │                │                     │
       │ Prisma 5.22     │ HMAC 6헤더     │ HTTP                │ HTTP
       ▼                 ▼                ▼                     ▼
┌──────────────┐  ┌─────────────┐  ┌──────────────┐    ┌──────────────────┐
│ PostgreSQL   │  │ petshop API │  │ 도매꾹·OC    │    │ DropiSpy·Minea   │
│ (Supabase    │  │  :443       │  │ (Wholesale   │    │  Naver Datalab   │
│  CIG OS 전용)│  │ ProductDraft│  │  Adapters)   │    │  OpenAI [추정]   │
│  RLS 36 테이│  │ /connector  │  │ Circuit      │    │  Naver Shopping  │
│   블 ENABLE │  │ /metrics    │  │  Breaker     │    │  Supabase Storage│
│  51 model   │  └─────────────┘  └──────────────┘    └──────────────────┘
│  1363 줄    │
└──────────────┘
```

## Mermaid 다이어그램 — 컴포넌트 관계

```mermaid
graph TB
    Browser[운영자 브라우저]

    subgraph FE [Next.js 14 :3002]
        AppRouter[App Router 32 페이지]
        Middleware[middleware.ts edge]
        ProtectedShell[ProtectedShell + Sidebar + TopBar]
        Hooks[30 React Query 훅]
        ApiClient[src/lib/api.ts]
    end

    subgraph BE [Fastify 4.28 :4100]
        Plugins[helmet → cors → cookie → jwt → rate-limit → multipart]
        Routes[26 라우트 / ~80 endpoint]
        Auth[middleware/auth.ts<br/>RBAC 4단계]
        ErrorHandler[Prisma 코드 → HTTP 매핑]
        Health[/health + /healthz]
        Scheduler[node-cron 4 job]
        MongPetClient[mongpet-connector.ts]
        WholesaleAdapter[wholesale/multi-supplier]
        AdsSpy[ads-spy/]
        CV[cv/CLIP·Watermark]
    end

    subgraph DB [PostgreSQL — Supabase 전용]
        Prisma[Prisma 5.22 + Pooler 6543]
        Schema[51 모델 / 1363줄<br/>RLS 36 테이블]
    end

    subgraph External [외부 서비스]
        Petshop[petshop :443<br/>ProductDraft + Read-only + Metrics]
        Domeggook[도매꾹 Open API]
        Ownerclan[OWNERCLAN JWT]
        Dropispy[DropiSpy / Minea]
        Naver[Naver Datalab / Shopping]
        Storage[Supabase Storage<br/>rights-evidence]
        OpenAI[OpenAI<br/>CLIP / Channel Variants]
    end

    Browser -->|HTTPS HSTS| FE
    AppRouter --> Middleware
    AppRouter --> ProtectedShell
    AppRouter --> Hooks
    Hooks --> ApiClient
    ApiClient -->|cookie credentials:include| BE

    Plugins --> Routes
    Routes --> Auth
    Routes --> ErrorHandler
    Routes --> Prisma
    Auth --> Prisma

    Routes --> MongPetClient
    MongPetClient -->|HMAC 6헤더| Petshop

    Routes --> WholesaleAdapter
    WholesaleAdapter --> Domeggook
    WholesaleAdapter --> Ownerclan

    Routes --> AdsSpy
    AdsSpy --> Dropispy

    Routes --> CV
    CV --> OpenAI

    Routes --> Naver
    Routes --> Storage

    Prisma --> Schema

    Scheduler --> Petshop
    Scheduler --> WholesaleAdapter
```

## FE 구조 (Next.js 14 App Router)

```
src/
├── middleware.ts                 ← edge runtime, cookie 검사
├── app/
│   ├── layout.tsx                 ← root (QueryClientProvider 추정)
│   ├── login/page.tsx             ← 공개
│   └── (protected)/
│       ├── layout.tsx             ← AuthGuard + Sidebar + TopBar
│       ├── page.tsx               ← 대시보드 8 카드 (RBAC hasRole)
│       └── [도메인]/page.tsx       ← 30 페이지 (sourcing/candidates/creative/...)
├── components/                    ← layout(6) + ui(6) + 도메인(40+)
├── hooks/use-*.ts                 ← 30 React Query 훅
└── lib/
    ├── api.ts                     ← fetch + silent refresh mutex
    └── auth.ts                    ← hasRole helper
```

## BE 구조 (Fastify 4)

```
server/src/
├── index.ts                       ← buildServer() + main()
│   ├── 1. logger 설정 (test=false / dev=info / prod=warn)
│   ├── 2. resolveJwtSecret (SEC-04 fail-fast)
│   ├── 3. helmet (HSTS production)
│   ├── 4. cors (buildCorsOriginChecker, SEC-05 fail-fast)
│   ├── 5. cookie
│   ├── 6. jwt (cookie 우선 extractToken + Bearer fallback)
│   ├── 7. rate-limit (env RATE_LIMIT_MAX override)
│   ├── 8. multipart (5MB)
│   ├── 9. contentTypeParser (rawBody 보존 — HMAC 정합)
│   ├── 10. setErrorHandler (Prisma 코드 매핑, SEC-03 정보 노출 차단)
│   ├── 11. setNotFoundHandler (envelope)
│   ├── 12. /health (liveness)
│   ├── 13. /healthz (5 테이블 + 4 cron SliSnapshot, 1+ 실패 → 503)
│   ├── 14. 26 라우트 register (auth + sourcing + creative + connector + ...)
│   └── 15. onClose: disconnectPrisma
│
├── routes/                        ← 26 라우트 파일
├── middleware/auth.ts             ← authenticate + checkRole
├── lib/
│   ├── prisma.ts                  ← client 싱글톤
│   ├── prisma-scoped.ts           ← workspaceId 격리 (SEC-01)
│   ├── auth-cookies.ts            ← __Host-cig_access 분기
│   ├── refresh-token.ts           ← 30일 회전 + REVOKED 탈취 감지
│   ├── mongpet-connector.ts       ← petshop HMAC 클라이언트
│   ├── wholesale/                  ← 다중 어댑터 (base + mock + domeggook + ownerclan)
│   ├── ads-spy/                    ← DropiSpy + Minea + score
│   ├── cv/                         ← CLIP + watermark
│   ├── creative/                   ← channel variants builder
│   ├── trends/                     ← Naver Datalab
│   ├── saturation/                 ← Naver Shopping
│   ├── scheduler/                  ← node-cron 4 job
│   └── sync/                       ← price-sync, petshop-metrics-puller
└── utils/
    ├── response.ts                 ← envelope { success, data?, error? }
    └── hmac.ts                     ← HMAC-SHA256 helper [추정]
```

## DB 구조

| 항목 | 값 |
|---|---|
| 엔진 | PostgreSQL via Supabase 전용 (`uwnppsrqidflfzygrjqa`) |
| Region | `ap-northeast-2` |
| Pooler | 6543 (transaction, runtime) / 5432 (session, migration) |
| ORM | Prisma 5.22.0 |
| 모델 수 | **51 모델** (`grep -c '^model '`) |
| 스키마 라인 | **1363줄** (`wc -l prisma/schema.prisma`) |
| 마이그레이션 | 13 timestamped + 2 manual + 2 combined = 17 SQL |
| RLS | 36 테이블 ENABLE (R23) — anon/authenticated 차단, postgres 역할 BYPASSRLS |
| 적용 채널 | `supabase-mongpet` MCP `apply_migration` only (R21-1) |

상세: [`12_DATABASE_SCHEMA.md`](./12_DATABASE_SCHEMA.md).

## 외부 연동 구조

상세: [`16_EXTERNAL_INTEGRATIONS.md`](./16_EXTERNAL_INTEGRATIONS.md).

## 요청 / 응답 흐름

### FE → BE 일반 흐름

```
1. [Component] use-X 훅 호출
2. useQuery 또는 useMutation 발동
3. queryFn → src/lib/api.ts:request()
4. fetch(BE, { credentials: 'include' })
5. BE: cors → helmet → cookie → jwt.extractToken (cookie 우선)
6. BE: jwt.verify → 라우트 핸들러 진입
7. 라우트: Zod 검증 → middleware/auth(authenticate + checkRole)
8. prisma-scoped.ts: workspaceId 자동 격리
9. prisma 호출 → PostgreSQL
10. 응답: { success, data } envelope
11. FE: envelope 언래핑 → 훅이 data 반환
12. 401 시: silent refresh mutex → 재시도 1회 → 실패 시 /login
```

### Connector 발신 흐름

```
1. FE /connector 페이지: useConnectorDryRun() 훅
2. POST /api/export/mongpet/dry-run (CIG OS BE)
3. routes/connector.ts: payload Zod 검증
4. lib/mongpet-connector.ts: HMAC 6헤더 생성
   ├─ canonical = {ts}.{POST}.{path}.{sha256(body)}
   └─ X-MongPet-Signature = hmac-sha256(canonical, MONGPET_HMAC_SECRET)
5. fetch petshop /api/admin/import/product-drafts/dry-run
6. petshop 응답 수신 → ExportJob 영속
7. CIG OS BE → FE 응답 envelope
8. FE: toast.success/error + queryClient.invalidate(['connector', 'jobs'])
```

## 인증 흐름

상세: [`14_AUTH_AND_PERMISSIONS.md`](./14_AUTH_AND_PERMISSIONS.md).

### 로그인
```
FE login form → POST /api/auth/login
BE: scrypt 검증 → access 15분 + refresh 30일 cookie 발급
FE: 응답 받음 (token 무시 — cookie SSoT) → / 로 이동
```

### Silent refresh (401 시)
```
fetch → 401 → mutex acquireRefresh()
  → POST /api/auth/refresh (direct fetch, 재귀 차단)
  → BE: refresh 검증 + 회전 (이전 토큰 revoke)
       ├─ 200 → 새 cookie 발급 → FE 재시도 1회
       └─ REVOKED 감지 → 사용자 전체 token revoke
                       → FE bailToLogin('/login')
```

## 배포 흐름

상세: [`19_DEPLOYMENT.md`](./19_DEPLOYMENT.md).

```mermaid
graph LR
    PR[PR] --> CI[ci.yml<br/>lint+typecheck+vitest+E2E]
    CI --> MainMerge[main 머지]
    MainMerge --> StagingDeploy[deploy-staging.yml]
    StagingDeploy --> Vercel[Vercel deploy]
    Vercel --> Smoke[Lighthouse + Smoke]
    Smoke -->|PASS| StagingLive[staging.cig-os.mongpet.com]
    Smoke -->|FAIL| AutoPromote[previous deployment auto-promote]
    StagingLive --> ManualProdDeploy[수동 production 배포<br/>ECS/pm2 + supabase MCP apply_migration]
```

## CI 인프라

| 파일 | 트리거 | 동작 |
|---|---|---|
| `.github/workflows/ci.yml` | PR / push | lint:all + typecheck FE/BE + vitest 153+ PASS + (옵션) E2E |
| `.github/workflows/deploy-staging.yml` | main push | Vercel + smoke + Lighthouse |
| `.github/workflows/lighthouse-prod.yml` | [확인 필요] | production Lighthouse |

## 보안 게이트 요약 ([검증됨])

| 게이트 | 동작 | 위치 |
|---|---|---|
| SEC-01 workspaceId 격리 | prisma-scoped.ts | server/src/lib/ |
| SEC-03 정보 노출 차단 | setErrorHandler 스택/DB 제약명 X | server/src/index.ts:253-282 |
| SEC-04 JWT_SECRET fail-fast | resolveJwtSecret L70 | server/src/index.ts |
| SEC-05 CORS allowlist fail-fast | buildCorsOriginChecker L90 | server/src/index.ts |
| SEC-06 Helmet HSTS production | maxAge 180일 + includeSubDomains | server/src/index.ts:145 |
| Cookie HttpOnly Secure SameSite=Strict | auth-cookies.ts | server/src/lib/ |
| RLS 36 테이블 | enable_rls_36_tables_2026_05_23 | prisma migration |
| Prisma validate 금지 | R21-1 영속 정책 | .claude/rules/prisma-validate-prohibition.md |
| sanitize-korean (한글 손상 차단) | PreToolUse hook | ~/.claude/scripts/ |
| HMAC ingest rawBody 보존 | addContentTypeParser | server/src/index.ts:234 |

## 관련 파일

- `server/src/index.ts` — buildServer 부트스트랩 SSoT
- `src/middleware.ts` — Next edge cookie 가드
- `src/lib/api.ts` — FE fetch 클라이언트
- `prisma/schema.prisma` — DB 모델 SSoT
- `shared/types/connector-contract.ts` — petshop 계약
- `docs/cig-os-prd.md` — PRD §1·§14·§15·§16·§18
- `docs/blueprint/10_CODEBASE_STRUCTURE.md` — 폴더 트리
- `docs/blueprint/12_DATABASE_SCHEMA.md` — 51 모델
- `docs/blueprint/13_API_STRUCTURE.md` — 26 라우트
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — 인증/RBAC
- `docs/blueprint/16_EXTERNAL_INTEGRATIONS.md` — petshop / 도매 / ads-spy
- `docs/blueprint/19_DEPLOYMENT.md` — 배포

## 확인 필요 사항

- [확인 필요] QueryClientProvider 정확한 위치 (root vs protected).
- [확인 필요] `lighthouse-prod.yml` 트리거.
- [확인 필요] Vercel staging BE 호스팅 (Vercel 의 serverless function 가능성 vs 별 호스트).
- [확인 필요] Production 정확한 호스팅 (ECS/EC2/Render/Fly.io).
- [추정] CDN/Edge 위치 — Cloudflare/CloudFront 등 미확정.
