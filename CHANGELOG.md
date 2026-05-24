# Changelog

> MongPet CIG OS 변경 이력. 향후 릴리즈는 [Semantic Versioning](https://semver.org/lang/ko/) 권장 — `MAJOR.MINOR.PATCH` (예: `0.2.0`).

본 프로젝트는 현재 `0.1.0` 내부 빌드 단계. petshop production 연동 토큰 발급 + 6개월 안정 후 `1.0.0` 의제.

---

## [Unreleased] — 2026-05-23 (multi-turn build + universal-experience-audit)

> 본 세션 1일 작업 요약. 결함 27건 수정 + 자동 테스트 196건(BE 153 + E2E 43) + 통합 감사 17섹션 산출.

### Build
- Next.js 14.2.35 + Fastify 4.28.1 + Prisma 5.22.0 scaffold (Turn 1)
- Prisma 36 모델 정의 (Sourcing 11 + Creative 15 + Shared 10), `prisma db push` Supabase 적용
- petshop 공유 계약 타입 `shared/types/connector-contract.ts` + HMAC 클라이언트 `server/src/lib/mongpet-connector.ts`
- Module A Sourcing API (mock 어댑터 + OpportunityScore + Decision)
- MongPet Connector API (dry-run / create-draft / job 이력) + ExportJob 영속
- Module B Creative API (briefs CRUD / generate / QA / approval-queue / posts / metrics)
- Module Guardrail 5종 lib (Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent)
- Performance Loop API (sync / overview)
- 인증 API (register / login / me, scrypt + JWT 12h, 첫 OWNER 부트스트랩)
- FE 운영자 콘솔 — 사이드바 9개 항목 + 보호 라우트 9개 + /login (Next App Router)
- 모바일 사이드바 드로어 (A11Y-15) + 포커스 트랩 + Esc/오버레이 닫힘
- Brand Guide CRUD UI + Posts/Metrics 발행 UI + Creative 자산 콘텐츠 미리보기 6 type 렌더러

### Security
- **SEC-01** workspace 스코프 — 14 cross-cutting 엔드포인트, 직접/간접 1~3단계 관계 필터로 cross-workspace 접근 차단. cross-tenant 라이브 전수 검증
- **SEC-02** workspaceId 클라이언트 위조 차단 — Zod 스키마에서 제거, `request.authUser.workspaceId` 고정
- **SEC-03** 예외 정보노출 차단 — `setErrorHandler` 일반화 (Prisma P2025→404 / P2002→409 / P2003→400 / 기타→500), 스택은 서버 로그만
- **SEC-04** `JWT_SECRET` production fail-fast — 미설정 또는 dev fallback 동일 시 `process.exit(1)`
- **SEC-05** CORS origin allowlist — `CORS_ORIGINS` env 기반 화이트리스트, allowlist 외 거부
- **SEC-06** helmet 옵션 명시화 — `contentSecurityPolicy:false` (API-only) + production HSTS `{maxAge:15552000, includeSubDomains:true, preload:false}`
- BE 런타임 결함 2건 수정 — (1) scrypt `maxmem` 누락(register/login 500) (2) `sourcing.ts` `authenticate` hook 누락(무인증 데이터 노출)
- 401 자동 sweep — `printRoutes` 트리 파서로 31 보호 라우트 무토큰 401 단언, 인증 hook 누락 회귀 가드 (누락 0건)
- RBAC 권한 매트릭스 검증 — VIEWER 쓰기 4종 전부 403 / 읽기 3종 전부 200
- Supabase RLS 36 테이블 ENABLE — Prisma postgres BYPASSRLS 회귀 0, anon/authenticated 차단

### Accessibility (WCAG 2.1 AA)
- **A11Y-01** textarea 레이블 — candidate/approval/connector + override aria-required·describedby
- **A11Y-02** th `scope=col` 15곳 — candidates/sourcing/connector, 빈 컬럼 sr-only "동작"
- **A11Y-03** 동적 성공/진행 `role=status aria-live` 7곳 — connector/performance/candidate/approval/creative QA
- **A11Y-07** 색상대비 — `slate-400` → `slate-500` (4.76:1) 10 파일
- **A11Y-08** 결정/승인 버튼 — `amber-700` / `green-700` (4.5:1)
- **A11Y-15** 모바일 사이드바 드로어 — `protected-shell.tsx` client 추출, role=dialog + aria-modal + 포커스 트랩 + Esc/오버레이 닫힘 + body 스크롤 잠금
- 시맨틱 HTML 100% (div-onClick 0건), .env gitignore, FE anon key 0건, LOGIN_DEBUG 잔존 0건 확인

### Performance
- **PERF-01** CSR 인증 게이트 워터폴 제거 — AuthGuard 1차 게이트를 localStorage 토큰 유무(동기)로, me 응답 대기 없이 children 렌더. 코드/감사로 ~300-500ms 단축 [추정]
- **PERF-02** mutation 광역 invalidate → 정밀 무효화 — prefix 헬퍼(`lists()`/`details()`/`briefsRoot()`/`approvalRoot()`/`briefDetailRoot()`) + `refetchType:'active'`. 5 훅 수정
- Lighthouse /login 데스크톱 95 / 모바일 100 / LCP 1.1s / CLS 0 ([검증됨] 정하린 감사)
- 번들 baseline 87.3kB / 최대 111kB (B2B 우수)
- React Hydration 불일치 수정 — `auth-guard.tsx` `mounted` 게이트

### Tests
- **BE 통합 153 PASS** (15 파일, vitest) — fastify.inject + prisma mock 패턴
  - auth-sweep 3 (401 무인증 자동 스윕)
  - connector 14 (HMAC 매트릭스 + 멱등 + 502 graceful + SEC-01 4단계 간접 스코프)
  - creative-posts 22 (18-lock #6 NOT_APPROVED 게이트 + publish/export + metrics overview + import)
  - performance 9 (sync feedback signals 임계 + AuditLog workspaceId=JWT + 502 graceful + overview 양립 스코프)
  - concurrency 4 (동시 approve 멱등 + QA `$transaction` 원자성 + createMany.data 길이 회귀 가드)
  - brand-guides 26 (CRUD + isActive boolean 회귀 6건)
  - opportunity-score 8, guardrail 14, 그 외 통합 57
- **E2E Playwright 43 PASS** (12 spec)
  - auth 3 + candidates 5 + sourcing + creative + approval + connector + brand-guides 2 + posts 3 + mobile-drawer 5 + rbac 4 + operator 14 + resilience
- petshop mock 서버 (port 4099, HMAC 6 헤더 + rawBody + schemaVersion 1:1 재현, 11 자체 케이스)
- Connector E2E 18 PASS — `MONGPET_BASE_URL` env 1줄 교체만으로 mock → 실 petshop 전환

### Tooling
- ESLint 비대화형 설정 — `.eslintrc.json` (FE: `next/core-web-vitals`) + `server/.eslintrc.cjs` (BE: typed-linting + `no-floating-promises` + `no-misused-promises`)
- `lint:all` 스크립트 — FE + BE 통합 진입점, 41 src 파일 + server src 모두 0 err / 0 warn
- tsconfig FE/BE `noUnusedLocals + noUnusedParameters: true`
- husky 9.1 + lint-staged 15.5 — pre-commit hook (lint-staged 매트릭스, e2e 제외). **단, mongpet-dropship-os-dev 자체 git 부재로 미활성** — 사용자 결정 대기
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) — test job(lint:all + typecheck FE/BE + vitest) + e2e job(vars.E2E_ENABLED 게이트 + dev:be/dev:fe 백그라운드 + wait-on + playwright + 아티팩트). `env: HUSKY: 0`

### Docs
- 통합 감사 17 섹션 — `docs/universal-experience-audit-2026-05-23.md`
- 영역별 감사 — `security-audit-2026-05-23.md` / `accessibility-audit-2026-05-23.md` / `performance-audit-2026-05-23.md`
- 부서 인사이트 — BE/BE-security/FE/FE-a11y/FE-perf/FE-state/QA/QA-e2e (8 파일)
- 본 라운드 신규 — `README.md` / `docs/DEPLOY.md` / `docs/operator-runbook.md` / `docs/cors-jwt-guide.md` / `.env.production.example` / `CHANGELOG.md`

### Known Issues
- husky pre-commit hook 미활성 — `mongpet-dropship-os-dev/` 디렉토리가 홈 디렉토리 git root 에 종속. `cd <project> && git init` 으로 독립 저장소화 후 `npx husky init` 재실행 필요. 자세한 사항: `docs/domain-knowledge/qa-insights.md`
- 실 petshop ExternalSourcingProject 토큰 미발급 — mock E2E 18 PASS 로 클라이언트 정합 보장, 토큰 발급 시 env 교체만 남음
- BE production 빌드 step 미정의 — 현재 dev/test 는 `tsx`. production 은 `tsc → node dist` 별도 의제

### Migrations
- `enable_rls_36_tables_2026_05_23` — Supabase 36 테이블 RLS ENABLE

---

## 버전 정책 (향후)

| 변경 종류 | 버전 증가 | 예시 |
|---|---|---|
| petshop 계약 schemaVersion 변경 (incompatible) | MAJOR | `1.0.0 → 2.0.0` |
| 신규 모듈/엔드포인트 추가 (compatible) | MINOR | `1.0.0 → 1.1.0` |
| 버그 수정·보안 패치 | PATCH | `1.0.0 → 1.0.1` |

릴리즈 시 git tag (`v1.0.0`) + 본 CHANGELOG 의 `[Unreleased]` → `[1.0.0] — YYYY-MM-DD` 로 승격.
