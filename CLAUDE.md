# CLAUDE.md — MongPet Commerce Intelligence & Growth OS (CIG OS)

## 프로젝트 개요

**MongPet CIG OS**는 도매 상품을 수집·분석해 판매 후보를 고르고(Sourcing), 검증된 상품과 MongPet의 AI 피팅·사이즈 IP를 소비자용 콘텐츠·광고로 변환하며(Creative), 사람이 검수·승인한 뒤 발행·측정·개선하는 **내부 커머스 의사결정 + 성장 자동화 운영체제**다.

> **위상**: 이 프로젝트는 **MongPet Production(petshop / MongPet Select)이 아니다.** petshop은 "실제 판매·발주·정산"을 책임지는 별도 시스템이고, CIG OS는 그 petshop에 **상품 후보를 보내고(Connector) 성과를 받아오는(Performance Loop) "보내는 쪽" 엔진**이다. 둘은 DB 직접 결합 없이 **API + Draft + read-only + 집계 metrics**로만 연결된다.

```
[CIG OS (이 프로젝트)]                    [petshop = MongPet Select Production]
 Module A Sourcing  ──dry-run/create-draft──▶  Import Gateway → ProductDraft → 게시
 MongPet Connector  ◀──read-only/metrics─────  Connector Read API
 Module B Creative  (게시 상품 + AI 피팅 IP로 콘텐츠 생성)
 Performance Loop   (성과 수집 → Sourcing 점수 피드백)
```

### 핵심 모듈 (PRD §1.1)

| 모듈 | 역할 |
|---|---|
| **A. Sourcing Intelligence** | 도매 상품 수집, 시장조사, 마진 계산, 리스크 분석, 상품 후보 승인 |
| **B. Creative Growth Studio** | 승인 상품 + AI 피팅 IP 기반 콘텐츠·광고·카드뉴스·Threads·블로그 생성 |
| **Guardrail Center** | Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent (5종) |
| **MongPet Connector** | petshop과 Draft/read-only/metrics 연결 (직접 DB 결합 0) |
| **Performance Loop** | SNS·UTM·피팅·구매·반품 성과 수집 → 소싱/콘텐츠 점수 개선 |

---

## petshop 연동 계약 (SSoT)

> **petshop `docs/integration/external-connector-contract.md` (schemaVersion `2026-05-22`) 와 1:1 정합 필수.**

| CIG OS Connector | → petshop |
|---|---|
| `POST /api/export/mongpet/dry-run` | `POST /api/admin/import/product-drafts/dry-run` |
| `POST /api/export/mongpet/create-draft` | `POST /api/admin/import/product-drafts` |
| read-only/metrics pull | `GET /api/connector/products`·`/metrics/*` |

- **인증**: Bearer 토큰 + HMAC-SHA256 서명. canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` hex. 헤더 6종(`Authorization`/`X-MongPet-Source`/`X-MongPet-Idempotency-Key`/`X-MongPet-Schema-Version`/`X-MongPet-Timestamp`/`X-MongPet-Signature`).
- **불변 원칙**: `외부 승인 ≠ MongPet 게시`. CIG OS는 후보를 *제안*만, 게시 결정권은 petshop 운영자.
- **공유 타입**: `shared/types/` 에 Export Package ↔ petshop ImportRequest 타입을 단일 정의(두 리포 drift 방지).

---

## 기술 스택 (petshop 정합)

- **FE**: Next.js 14 (App Router) + Tailwind + React Query — 운영자 콘솔 (포트 3002)
- **BE**: Fastify 4.28 + Prisma 5.22 (PostgreSQL) + Zod — API (포트 4100)
- **인증**: JWT (@fastify/jwt) + RBAC (Owner/Admin/Operator)
- **CIG OS DB**: 전용 Supabase PostgreSQL (`uwnppsrqidflfzygrjqa`, region ap-northeast-2, petshop 운영 DB와 별개) — Shared Pooler(IPv4) 연결. Claude는 `supabase-dropship` MCP로 스키마/SQL, 앱 런타임은 Prisma `DATABASE_URL`(pooler 6543)/`DIRECT_URL`(5432)

---

## 디렉토리 구조

```
mongpet-dropship-os-dev/
├── src/app/              # Next.js 운영자 콘솔 (Sourcing/Creative/Guardrail/Connector/Metrics)
├── server/src/           # Fastify API
│   ├── routes/           # sourcing, candidates, export(connector), creative, guardrail
│   ├── lib/              # wholesale 어댑터(mock), scoring, connector client
│   ├── middleware/       # auth(RBAC)
│   └── utils/            # hmac, response
├── prisma/schema.prisma  # 36 모델 (Sourcing 11 + Creative 15 + Shared 10)
├── shared/types/         # petshop 공유 계약 타입
└── docs/integration/     # 연동 계약 미러
```

---

## 데이터 모델 50 (PRD §14 baseline 36 + R6/R7/R10~R20 신규 14 = 50, R29.5 종료 시점)

> **baseline 36** (PRD §14, R21-1 영속 정책 baseline) + **신규 14** (R6 RefreshToken + R7 SliSnapshot + R10~R20 12 모델). 실제 schema 라인 수 **1296줄** (R29.5 종료, `wc -l prisma/schema.prisma`). 정합 검증: `grep -c '^model ' prisma/schema.prisma` = 50.

### baseline 36 (PRD §14)

- **Sourcing (11)**: SourcingRun, WholesaleSkuSnapshot, SourcingCandidate, OpportunityScore, RiskSignal, MarketProductMatch, TrendSignal, Decision, ExportJob, WatchlistItem, AuditLog
- **Creative (15)**: CreativeBrandGuide, CreativeBrief, CreativePrompt, CreativeAsset, CreativeComplianceCheck, ProductTruthCheck, SkuAdEligibility, CreativeApproval, ChannelAccount, CreativePost, CreativeMetric, CreativeExperiment, UgcUsageConsent, CreativeCostLog, CreativeGenerationJob
- **Shared (10)**: Workspace, User, Role, Permission, RuleSet, RuleVersion, GuardResult, OverrideLog, ConnectorCredential, NotificationRule

### 신규 14 (R6/R7/R10~R20)

- **R6 Refresh Token (1)**: RefreshToken (audit Q5 (b), access 15분 + refresh 30일 회전)
- **R7 SLI 스냅샷 (1)**: SliSnapshot (운영 SLO 영속)
- **R10~R20 신규 12**: WholesaleDirectoryEntry, ExternalAdSnapshot, AdInspiration, AdEngagementHistory, ImageEmbedding, SourcingRequest, CandidateRankingHistory, CandidateTag, CandidateTagAssignment, CandidateComment, WatermarkDetectionResult, RightsEvidence

## API 3군 (PRD §15)

- **Sourcing API**: `/api/sourcing-runs/*`, `/api/candidates/*`
- **MongPet Connector API**: `/api/export/mongpet/{dry-run,create-draft}`, `/api/export/jobs/*`
- **Creative API**: `/admin/creative/{briefs,generate,assets,approval-queue,posts,metrics}/*`

---

## 18 필수결정 lock (PRD §18 권장답변 — 변경 시 사용자 명시)

1. **1차 카테고리**: 펫 종합 (10 카테고리 — R37 2026-05-27 변경) — APPAREL/HARNESS/LEASH/ACCESSORY P0 + FOOD/TREAT/CARE P1 + HOUSE/HEALTH/TOY P2. ProductKindCode SSoT shared/types/connector-contract.ts. petshop 측 확장 합의 별 PR 영속.
2. **1차 도매 소스**: 도매매/오너클랜 (온채널 후순위)
3. **계약**: Dry-run/Product Draft 먼저 확정 (petshop 정합)
4. **이미지 사용권**: 권리 불명확 SKU 광고 금지
5. **AI 표시**: 모든 AI 착용/피팅/생성 이미지 표시 의무
6. **초기 발행**: MVP 수동 Export → 이후 Instagram/Threads API
7. **광고 가능 SKU**: SKU Ad Eligibility Gate로 통제
8. **QA override**: Owner/Admin만 + 사유 + Audit Log 필수
9. **성과 1순위**: AI 피팅 시작률
10. **장기**: 범용 Sourcing Engine + MongPet Connector 구조 유지

---

## MVP 단계 (PRD §16) — Multi-Turn 구현 순서

| Turn | 범위 |
|:--:|---|
| 1 | scaffold + Prisma 36 모델 + Phase 0 계약(shared 타입 + Connector 골격) |
| 2 | Module A Sourcing (mock 도매 어댑터 + Opportunity Score + 승인 + API) |
| 3 | MongPet Connector (petshop dry-run/create-draft + read-only/metrics) + E2E |
| 4 | Module B Creative (brief/generate/QA/approval/posts) |
| 5 | Guardrail 5종 + 단위테스트 |
| 6 | Performance Loop + Metrics + 최종 통합 |

---

## 금지사항

1. **petshop Production DB 직접 insert/update 금지** — Connector API로만.
2. **외부 승인 즉시 게시 금지** — ProductDraft까지만, 게시는 petshop 운영자.
3. **AI 표시 없는 AI 착용 이미지 게시 금지**.
4. **권리 불명확 SKU 광고 금지** (SKU Ad Eligibility Gate).
5. **실제 도매 API(도매매/오너클랜)는 계정·약관·호출제한 별도 검증** — MVP는 `WHOLESALE_ADAPTER_MODE=mock`. 실제 데이터로 오인 금지.
6. **고객 개인정보 저장 금지** — petshop이 책임. CIG OS는 집계 metrics만.

---

## 코딩 컨벤션 (petshop 정합)

- TypeScript, 2칸 들여쓰기, kebab-case 파일 / PascalCase 컴포넌트 / camelCase 함수
- API 응답: `{ success, data?, error? }`
- Prisma: `@id @default(uuid()) @db.Uuid`, snake_case `@map`, `@db.Timestamptz()`
- 한국어 주석, 에러 메시지 한국어
- 입력 검증 Zod 필수, 보호 라우트 인증 미들웨어
