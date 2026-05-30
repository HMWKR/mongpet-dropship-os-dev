# 21. MVP 범위

## MVP 목표

PRD §16 Multi-Turn 6단계 ([검증됨] CLAUDE.md):

```
| Turn | 범위                                                         |
|:---:|---|
|  1  | scaffold + Prisma 36 모델 + Phase 0 계약(shared 타입 + Connector 골격) |
|  2  | Module A Sourcing (mock 도매 + Opportunity Score + 승인 + API)        |
|  3  | MongPet Connector (petshop dry-run/create-draft + read-only/metrics) + E2E |
|  4  | Module B Creative (brief/generate/QA/approval/posts)                   |
|  5  | Guardrail 5종 + 단위테스트                                            |
|  6  | Performance Loop + Metrics + 최종 통합                                 |
```

**현재 진행 상태 (R29.5 종료 + R41 진행)**: Turn 6까지 완료 + R10~R20 신규 14 모델 + R29.5 비동기 패턴 + R30 사이즈 매핑 + R41 100% 도매 정합 + WCAG 2.5.5 강화.

## 반드시 필요한 기능 (Must — MVP 완료 기준)

### Turn 1 (P0)
- ✅ Next.js scaffold (FE :3002) + Fastify (BE :4100)
- ✅ Prisma 36 모델 baseline ([검증됨] PRD §14)
- ✅ shared/types/connector-contract.ts (petshop 계약)
- ✅ Connector 골격 (mongpet-connector.ts)
- ✅ 인증 (JWT + scrypt)
- ✅ ProtectedShell + Sidebar + AuthGuard

### Turn 2 (P0)
- ✅ Sourcing API (`/api/sourcing-runs` + `/api/candidates`)
- ✅ Mock 도매 어댑터 (`server/src/lib/wholesale/mock.ts`)
- ✅ Opportunity Score 알고리즘 (`opportunity-score.ts`)
- ✅ 후보 결정 (Approve/Reject/Review)

### Turn 3 (P0)
- ✅ Connector dry-run / create-draft (`/api/export/mongpet/*`)
- ✅ petshop read-only / metrics pull
- ✅ E2E Connector 18 PASS (petshop-mock 사용)
- ✅ HMAC 6헤더 클라이언트

### Turn 4 (P1)
- ✅ Brief CRUD (`/api/creative/briefs`)
- ✅ Asset 생성 (`POST /api/creative/generate`)
- ✅ Approval Queue (`/approval`)
- ✅ Posts (`/posts`)

### Turn 5 (P1)
- ✅ Guardrail 5종 (`guardrail.ts`) — Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent
- ✅ vitest 153 PASS

### Turn 6 (P1)
- ✅ Performance Loop (`/api/performance` + `/api/analytics`)
- ✅ Metrics ingestion + cron sync
- ✅ 최종 통합 — Audit Log + Notification Rules

## 제외할 기능 (Won't, MVP 명시 제외)

CLAUDE.md "금지사항" + PRD §18 lock:

- ❌ **petshop 게시 자동화** — ProductDraft 까지만, 게시 결정권은 petshop 운영자 (PRD §18 #3·#7)
- ❌ **고객 개인정보 저장** — 회원/주문/결제 petshop 책임
- ❌ **실제 도매 API live 자동 전환** — 약관·rate-limit 검증 후 사람이 mode 토글 (PRD §18 #5)
- ❌ **AI 표시 없는 AI 이미지 게시** (PRD §18 #4)
- ❌ **권리 불명확 SKU 광고** (PRD §18 #4 + #7)
- ❌ **petshop 운영 DB 직접 insert/update** (CLAUDE.md 금지사항)

## MVP 사용자 흐름 (최소 골든 패스)

```
1. 첫 OWNER 부트스트랩
   curl POST /api/auth/register → OWNER 자동 부여
2. /login → cookie 인증
3. /sourcing → 신규 mock run
4. 후보 생성 → /candidates 검수
5. APPROVE → /connector → dry-run → create-draft
6. petshop ProductDraft 생성 (외부 운영자 게시)
7. /performance → metrics sync (cron)
8. /analytics → KPI 모니터링
```

## MVP 화면 범위 (최소)

| # | 화면 | Turn | 필수 |
|:-:|---|:-:|:-:|
| 1 | /login | 1 | ✅ |
| 2 | / (대시보드) | 1 | ✅ |
| 3 | /sourcing | 2 | ✅ |
| 4 | /sourcing/[id] | 2 | ✅ |
| 5 | /candidates | 2 | ✅ |
| 6 | /candidates/[id] | 2 | ✅ |
| 7 | /connector | 3 | ✅ |
| 8 | /creative | 4 | ✅ |
| 9 | /creative/[id] | 4 | ✅ |
| 10 | /approval | 4 | ✅ |
| 11 | /posts | 4 | ✅ |
| 12 | /performance | 6 | ✅ |
| 13 | /analytics | 6 | ✅ |
| 14 | /audit-logs | (Audit Log 의무 — 보조) | ✅ |
| 15 | /channel-accounts | 4 (Posts 의존) | ✅ |
| 16 | /brand-guides | 4 | ✅ |

MVP 핵심 16 화면. R10~R20 신규 16 화면 (sourcing-requests/winning/wholesale-directory/supplier-size-mappings/ads-spy/image-search/rights-review/ugc-consents/notification-rules/cost-logs/creative-experiments/...)은 P2 (MVP 외, 운영 편의).

## MVP API 범위 (최소)

| Prefix | Turn | 필수 |
|---|:-:|:-:|
| /api/auth/* | 1 | ✅ |
| /api/sourcing-runs/* | 2 | ✅ |
| /api/candidates/* | 2 | ✅ |
| /api/export/mongpet/* | 3 | ✅ |
| /api/creative/briefs · /assets · /generate · /qa · /approve | 4 | ✅ |
| /api/creative/posts · /schedule · /publish · /metrics | 4 | ✅ |
| /api/creative/brand-guides/* | 4 | ✅ |
| /api/channel-accounts/* | 4 | ✅ |
| /api/performance · /api/analytics | 6 | ✅ |
| /api/admin/audit-logs | 1 (Audit 의무) | ✅ |
| /health · /healthz | 1 (probe) | ✅ |

R10~R20 신규 라우트 (ads-spy / image-search / watermark / rights-evidence / wholesale-directory / candidate-tags / sourcing-requests / creative-finder / supplier-size-mappings) 는 P2.

## MVP DB 범위 (최소 — PRD §14 baseline 36)

### Sourcing 11
SourcingRun, WholesaleSkuSnapshot, SourcingCandidate, OpportunityScore, RiskSignal, MarketProductMatch, TrendSignal, Decision, ExportJob, WatchlistItem, AuditLog

### Creative 15
CreativeBrandGuide, CreativeBrief, CreativePrompt, CreativeAsset, CreativeComplianceCheck, ProductTruthCheck, SkuAdEligibility, CreativeApproval, ChannelAccount, CreativePost, CreativeMetric, CreativeExperiment, UgcUsageConsent, CreativeCostLog, CreativeGenerationJob

### Shared 10
Workspace, User, Role, Permission, RuleSet, RuleVersion, GuardResult, OverrideLog, ConnectorCredential, NotificationRule

**합계: 36 모델 (MVP 완료 기준)**. R6 RefreshToken + R7 SliSnapshot 은 MVP 후 보안·관측 강화.

## 완료 기준 (Definition of Done)

### 기능
- [x] Turn 1~6 모든 P0/P1 기능 구현
- [x] 16 MVP 화면 동작
- [x] 11 MVP API endpoint
- [x] 36 MVP 모델 마이그레이션

### 품질
- [x] vitest **153 PASS** ([검증됨] 2026-05-23)
- [x] Playwright **43 PASS** + Connector **18 PASS**
- [x] lint:all **0 err / 0 warn**
- [x] typecheck FE/BE **EXIT=0**
- [x] next build **EXIT=0** (12 route)

### 보안
- [x] SEC-04 JWT_SECRET fail-fast
- [x] SEC-05 CORS allowlist fail-fast
- [x] SEC-06 HSTS production
- [x] RLS 36 테이블 ENABLE
- [x] Audit Log 자동 기록
- [x] Cookie HttpOnly Secure SameSite=Strict

### 감사
- [x] Universal Experience Audit 17 섹션
- [x] 보안 audit
- [x] 접근성 audit (WCAG 2.1 AA)
- [x] 성능 audit (Lighthouse 0.83)
- [x] QA / E2E / BE 인사이트

### 운영
- [x] DEPLOY.md (production)
- [x] DEPLOY-STAGING.md (Vercel)
- [x] operator-runbook.md
- [x] cors-jwt-guide.md
- [x] migration-apply-runbook.md (R21-1)

### petshop 정합
- [x] schemaVersion 2026-06-15 (deprecated 2026-05-22 D+30 윈도우)
- [x] petshop-mock 18 PASS (E2E)
- [x] 카테고리·species·channel variants 100% 정합 (R37·R41)

## MVP 외 (R10~R20 신규, P2)

R29.5 종료 기준 추가됨 — 운영 편의·확장 기능:

- 신규 14 모델 (R6 RefreshToken / R7 SliSnapshot / R10~R20 12)
- 신규 16 화면 (sourcing-requests/winning/wholesale-directory/ads-spy/image-search/rights-review/ugc-consents/notification-rules/cost-logs/creative-experiments/supplier-size-mappings 등)
- 신규 14 라우트
- CLIP 임베딩 + 워터마크 자동 감지 + 권리 증빙 archive
- ETL Scheduler (Phase A node-cron)
- Hypothesis 검증
- AI Creative Finder (Minea 벤치마크)
- 800+ 도매 디렉토리

## 관련 파일

- `docs/cig-os-prd.md` §16 Multi-Turn
- `CLAUDE.md` "MVP 단계 (PRD §16)" 절
- `package.json` `scripts` (build/test/e2e)
- `README.md` 테스트 계정 + npm scripts
- `docs/DEPLOY.md` 운영 준비 체크리스트
- `docs/blueprint/04_CORE_FEATURES.md` — P0/P1/P2 매트릭스
- `docs/blueprint/22_FUTURE_FEATURES.md` — MVP 외 확장
- `docs/blueprint/19_DEPLOYMENT.md` — MVP 완료 후 배포

## 확인 필요 사항

- [확인 필요] MVP 완료 기준 KPI (운영 단가 / 처리량 / 정확도) 정량 임계 — PRD §16 명시 여부.
- [확인 필요] MVP 종료 후 정식 런치 일정 — 별도 비즈니스 의제.
- [추정] R10~R20 신규 = MVP 외 (P2) — 실제 운영에서 P1 승격 가능성.
