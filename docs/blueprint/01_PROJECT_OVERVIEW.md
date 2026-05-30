# 01. 프로젝트 개요 — MongPet CIG OS

## 한 줄 설명

**MongPet Commerce Intelligence & Growth OS (CIG OS)** — 도매 상품을 수집·분석해 판매 후보를 선별(Sourcing)하고, AI 피팅 IP로 콘텐츠·광고를 생성(Creative)하며, 사람이 검수한 뒤 petshop(MongPet Select Production)에 ProductDraft 로 전달하고 성과를 받아 다시 점수에 반영하는 **내부 커머스 의사결정 + 성장 자동화 운영체제**.

## 프로젝트 목적

1. **소싱 의사결정 자동화** — 도매매·OWNERCLAN 등 도매 채널에서 수집한 SKU 를 Opportunity Score / Risk Signal / Market Match 로 자동 평가, 사람이 승인할 후보만 큐에 남긴다.
2. **콘텐츠·광고 대량 생성** — 승인된 상품 + 브랜드 가이드 + AI 피팅 IP 로 carousel·feed-ad·fitting-card·threads·blog·motion-reel 자산을 자동 생성하고 Guardrail 5종(Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent)으로 자동 검수.
3. **petshop 게시 게이트** — 외부 승인 ≠ MongPet 게시. CIG OS 는 ProductDraft 까지만 만들고, 게시 결정권은 petshop 운영자 보유.
4. **성과 피드백 루프** — 게시 후 SNS·UTM·피팅·구매·반품 metrics 를 read-only 로 끌어와 Sourcing 점수와 Creative 점수에 재투입.

## 제공하는 가치

| 이해관계자 | 제공 가치 |
|---|---|
| 사장(Owner) | 도매 소싱 → 콘텐츠 → 발행 → 성과 측정의 단일 콘솔 + Audit Log + override 권한 |
| 운영자(Admin/Operator) | 소싱 후보 검수·콘텐츠 QA·발행 큐 관리 도구 + 권리 검수·워터마크 자동 감지 |
| petshop 운영자 | ProductDraft 만 받아 직접 게시 결정 — CIG OS 가 petshop DB 를 건드리지 않으므로 데이터 정합·법적 책임 분리 |
| 외부 도매 공급자 | 어댑터(mock → live) 표준 인터페이스로 약한 결합 — 도매매·OWNERCLAN 외 신규 채널은 어댑터 추가만으로 통합 |

## 주요 기술 스택

| 영역 | 스택 | 버전 |
|---|---|---|
| FE 런타임 | Next.js (App Router) | 14.2.35 (`package.json:dependencies.next`) |
| FE UI | Tailwind 3.4 + Radix Dialog + lucide-react + sonner | — |
| FE 상태 | TanStack React Query | 5.59.0 |
| FE 폼 | react-hook-form + @hookform/resolvers + Zod resolver | 7.76.1 / 3.10.0 |
| FE 마크다운 | react-markdown + rehype-sanitize | 10.1.0 / 6.0.0 |
| BE 런타임 | Fastify | 4.28.1 |
| BE 플러그인 | @fastify/jwt, @fastify/cors, @fastify/helmet, @fastify/rate-limit, @fastify/cookie, @fastify/multipart | 8.0 / 9 / 11.1 / 9.1 / 9.4 / 8.3 |
| BE ORM | Prisma + @prisma/client | 5.22.0 |
| BE 검증 | Zod | 3.23.8 |
| BE 스케줄 | node-cron | 3.0.3 |
| DB | PostgreSQL via Supabase (전용 프로젝트 `uwnppsrqidflfzygrjqa`, ap-northeast-2) | 14+ [추정] |
| 테스트 | Vitest + Playwright + @axe-core/playwright | 1.6 / 1.60 / 4.11 |
| Lint/Hook | ESLint + husky + lint-staged | 8.57 / 9.1 / 15.5 |
| 빌드 | Next build / tsx watch (BE dev) | — |
| 배포 | reverse proxy (nginx/ALB) + pm2/ECS [추정] | — |

포트 분리: **FE `:3002`**, **BE `:4100`**, petshop mock `:4099`, petshop prod `:443`. (`package.json:scripts.dev:fe/dev:be`)

## 현재 구현 상태 (R29.5 종료 기준, 2026-05-25)

- **Prisma 모델 50개** (PRD §14 baseline 36 + R6 RefreshToken + R7 SliSnapshot + R10~R20 신규 12). `prisma/schema.prisma` **1296줄** ([검증됨] `wc -l`).
- **API 라우트 26개** (`server/src/routes/*.ts`).
- **운영자 콘솔 페이지 32개** (`src/app/(protected)/` 30 + `login` 1 + 대시보드 1).
- **React Query 훅 30개** (`src/hooks/use-*.ts`).
- **UI 컴포넌트 ~50개** (`src/components/**/*.tsx`).
- **petshop 연동** — schemaVersion `2026-06-15` (deprecated `2026-05-22` 는 D+30=2026-07-15 차단 예정). HMAC-SHA256 6헤더 정합.
- **테스트 상태** ([검증됨] 2026-05-23 README): vitest 15 파일 153 PASS, Playwright 43 PASS, Connector E2E 18 PASS.
- **감사 7종 산출 완료** (Universal Experience Audit + 보안·접근성·성능·QA·E2E·BE 보안).
- **R30~R41 라운드** 진행 중 — WCAG 2.5.5 강화·22+ 컴포넌트 tabIndex span fix·도매꾹+OWNERCLAN 100% 정합·Lighthouse 0.83.

## 전체 구조 요약

```
[운영자 브라우저]
        │ HTTPS (HSTS)
        ▼
[Next.js 14 :3002 운영자 콘솔]
        │ fetch (Bearer cookie)
        ▼
[Fastify :4100 API]
        ├── @fastify/jwt + RBAC (Owner/Admin/Operator/Viewer)
        ├── @fastify/helmet (HSTS production만)
        ├── @fastify/cors (CORS_ORIGINS allowlist)
        ├── @fastify/rate-limit (login 10/min, 글로벌 100/min)
        ▼
[Prisma 5.22] ──▶ [PostgreSQL via Supabase (CIG OS 전용)]
                                    │
                                    ▼
                          [RLS 36 테이블 ENABLE]

  Fastify 외부 연동:
        ├──HMAC──▶ [petshop :443] (ProductDraft / read-only / metrics)
        ├──HTTP──▶ [도매매·OWNERCLAN] (live 모드) / mock 어댑터 (MVP)
        ├──HTTP──▶ [DropiSpy·Minea] (ads-spy 데이터)
        └──HTTP──▶ [Naver Datalab] (트렌드 신호, 옵션)
```

## 핵심 모듈 5 (CLAUDE.md / PRD §1.1)

1. **Sourcing Intelligence** — 도매 상품 수집, 시장조사, 마진 계산, 리스크 분석, 상품 후보 승인
2. **Creative Growth Studio** — 승인 상품 + AI 피팅 IP 기반 콘텐츠·광고·카드뉴스·Threads·블로그 생성
3. **Guardrail Center** (5종) — Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent
4. **MongPet Connector** — petshop 과 Draft / read-only / metrics 연결 (DB 직접 결합 0)
5. **Performance Loop** — SNS·UTM·피팅·구매·반품 성과 → 소싱·콘텐츠 점수 개선

## 관련 파일

- 루트 `README.md` — 빠른 시작·테스트 계정·NPM 스크립트
- 루트 `CLAUDE.md` — 프로젝트 SSoT (핵심 모듈·기술 스택·금지사항·18 결정 lock)
- `docs/cig-os-prd.md` — PRD 원본 (§1 위상, §14 데이터 모델, §15 API 3군, §16 MVP Multi-Turn, §18 결정 lock)
- `package.json` — 의존성·스크립트 (FE 3002 / BE 4100)
- `prisma/schema.prisma` — 50 모델 (1296줄)
- `.env.example` / `.env.production.example` — 환경변수 템플릿
- `docs/DEPLOY.md` — 배포 가이드
- `docs/blueprint/02_PROBLEM_DEFINITION.md` — 문제 정의 상세
- `docs/blueprint/04_CORE_FEATURES.md` — 5 모듈 × 32 페이지 매트릭스
- `docs/blueprint/09_SYSTEM_ARCHITECTURE.md` — 아키텍처 Mermaid

## 확인 필요 사항

- [확인 필요] Supabase PostgreSQL 정확한 버전(14/15/16) — `package.json` 에는 명시 없음, Supabase 프로젝트 메타데이터 확인 필요.
- [확인 필요] BE 의 production 배포 시 `tsx` 직접 실행 vs `tsc` 빌드 산출물 실행 — DEPLOY.md §4.1 주석에 "별도 빌드 step 도입 권장, 본 라운드 미적용" 명시. 운영 전환 시점 미확정.
- [추정] Supabase region `ap-northeast-2` 외 multi-region 정책 — 단일 리전으로 추정.
