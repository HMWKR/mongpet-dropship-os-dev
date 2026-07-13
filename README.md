# MongPet CIG OS — 커머스 소싱·성장 데이터 플랫폼

**도매 상품 데이터를 공식 Open API로 수집·정규화·점수화해 판매 후보를 선별하고, AI로 판매 콘텐츠를 생성하며, 판매 성과 데이터를 회수해 소싱 재검토 신호를 생성하는 내부 커머스 운영 OS.** (MongPet Commerce Intelligence & Growth OS)

> 본 프로젝트는 **MongPet Production(petshop / MongPet Select)이 아니다.** petshop은 실제 판매·발주·정산을 책임지는 별도 시스템이며, CIG OS는 petshop에 **상품 후보를 보내고(Connector) 성과를 받아오는(Performance Loop) "보내는 쪽" 엔진**이다. 두 시스템은 DB 직접 결합 없이 **HTTP API + ProductDraft + read-only + 집계 metrics**로만 연결된다.

---

## 1. 무엇을 푸는 프로젝트인가

드롭쉬핑 운영의 실제 병목은 '데이터'였다:

- 도매 카탈로그의 방대한 상품 중 **무엇을 팔지** — 사람이 수작업으로 비교하던 판단
- 선정한 상품을 **어떤 콘텐츠로 팔지** — 채널(쿠팡/스마트스토어/G마켓)마다 다른 카피 작성
- 판 결과가 **어땠는지** — 광고비·구매·노출 성과가 흩어져 있어 다음 소싱 판단에 반영 불가

CIG OS는 이 세 판단을 **수집 → 정규화 → 점수화 → 승인 → 발행 → 성과 회수 → 소싱 재검토 신호**의 데이터 루프로 시스템화한다. (성과의 점수 자동 재반영은 로드맵 — §5 참조)

## 2. 데이터 파이프라인

```mermaid
flowchart LR
  subgraph ingest["수집 (공식 Open API)"]
    DG["도매매 REST"]
    OC["오너클랜 GraphQL<br/>(JWT 발급·캐시)"]
    NV["네이버 데이터랩 트렌드 API<br/>(env 게이트 — 기본 비활성·mock)"]
  end

  DG --> BASE["공통 어댑터 베이스<br/>Circuit Breaker · Retry · Rate Limit"]
  OC --> BASE
  BASE --> MS["멀티 공급처 통합 검색<br/>중복 제거(Levenshtein·SKU)<br/>→ 최저가 primary 선별"]

  MS --> RAW[("WholesaleSkuSnapshot<br/>원본 raw JSONB + sha256 해시")]
  RAW --> NORM[("SourcingCandidate<br/>정규화: 상품·가격·권리 메타")]
  NV --> TREND[("TrendSignal<br/>시즌성·모멘텀 가공")]
  NORM --> SCORE["OpportunityScore<br/>가중 산식 점수화"]
  TREND --> SCORE

  SCORE --> APPROVE["운영자 승인/반려<br/>(RBAC 4역할)"]
  APPROVE --> EXPORT["Connector Export<br/>HMAC-SHA256 서명 6헤더"]
  EXPORT --> PETSHOP["petshop<br/>(별도 판매 시스템)"]

  PETSHOP -- "성과 metrics pull (cron)" --> METRIC[("CreativeMetric<br/>append-only 시계열")]
  METRIC -. "재검토 권고 신호<br/>(점수 자동 재반영은 로드맵)" .-> SCORE

  CRON["node-cron 스케줄러<br/>cron 4종 — 실행 SLI 영속(SliSnapshot)<br/>+ setImmediate 백그라운드 job 2종"] -.-> METRIC
```

| 단계 | 구현 |
|---|---|
| **수집** | 도매매(REST)·오너클랜(GraphQL JWT) live 어댑터 — Circuit Breaker(3실패→OPEN 30분)·지수 백오프 Retry·Rate Limit 추적을 Template Method로 공통화 (`server/src/lib/wholesale/`) |
| **정제·변환** | 수량별 차등가격 파싱, 옵션 cartesian product, 카테고리·이미지 사용권 매핑, 멀티 공급처 중복 제거(Levenshtein ≥0.8·SKU 정확매칭 — 이미지 cosine은 구현·단위 테스트 완료, API 배선은 후속) 후 가격 통계(min/max/avg/median) 산출 |
| **저장** | 원본 보존(raw JSONB + sha256 해시 영속) → 정규화 2단 구조. 시계열 3종(랭킹 스냅샷·광고 engagement·cron SLI) |
| **점수화** | OpportunityScore 가중 산식(마진 40·트렌드 25·경쟁 20·사이즈표 확보 15 = 합 100) — 재현 가능한 결정적 로직. 별도의 후보 스코어(6시그널)·광고 스코어는 가중치 합=100을 단위 테스트로 강제 |
| **AI 레이어** | OpenAI GPT-4o(JSON mode) 채널별 판매 카피 생성 어댑터 + HuggingFace CLIP 이미지 임베딩 → 코사인 유사도 이미지 검색. mock/live 어댑터 팩토리로 분기 |
| **피드백** | petshop 성과지표(광고비·구매·노출)를 HMAC 서명 인증으로 주기 회수 → append-only 시계열 영속 → 반품률·전환율 임계 위반 시 소싱 재검토 권고 신호 생성(AuditLog 기록). 점수 자동 재반영은 로드맵 |

## 3. 데이터 설계 하이라이트

- **원천 보존 → 정규화 (ELT식 2단)**: 수집 시점 원본을 `WholesaleSkuSnapshot.rawData`(JSONB)로 보존하고 `snapshotHash`(sha256)를 함께 영속 — 중복/변경 감지와 원본 재처리의 기반 (정규화 로직이 바뀌어도 원본에서 재처리 가능)
- **스키마 규모**: PostgreSQL(Supabase) 기반 **50 모델 · 19 enum · 약 1,300줄** 단일 스키마, `@@index` 63개(내림차순 정렬 인덱스 14건 포함)·복합 unique 9개를 쿼리 패턴 기준으로 배치
- **멱등성**: 랭킹 스냅샷·광고 engagement는 `(candidateId, date)` 등 unique + upsert로 cron 재실행 멱등, metrics 수집은 append-only 시계열. `isMock` 플래그로 mock 데이터의 실데이터 오인 차단
- **ETL 스케줄러**: cron 4종(가격 동기화·랭킹 스냅샷·마감 체크·metrics 수집)을 단일 레지스트리(SSoT)로 관리 — 재시도 정책·멱등 플래그·실패 알림을 레지스트리 메타데이터로 정의(재시도 실행·알림 발화 배선은 로드맵), node-cron/pg_cron/BullMQ 교체 가능한 어댑터 추상화, 실행 결과 SLI 영속 + graceful shutdown ([설계 문서](./docs/integration/etl-scheduler-design.md))
- **데이터 계약**: petshop과의 교환 타입을 `shared/types/`에 단일 정의(스키마 drift 방지), HMAC-SHA256 서명 6헤더 + Idempotency-Key로 전송 무결성 보장
- **운영 사고 대응**: 스키마 자동 손실 사고(1360→797줄) 후 Prisma Migrate를 우회하는 수동 SQL 마이그레이션 + 적용 런북 체계 수립 ([정책](./.claude/rules/prisma-validate-prohibition.md))

## 4. 규모·품질 (레포 실측, 2026-07-13)

| 항목 | 수치 |
|---|---|
| 코드 | .ts/.tsx 338 파일 · 약 7.8만 라인 (FE 120 / BE 176 / 계약 타입 6 / e2e 36) |
| DB 스키마 | 50 모델 · 19 enum · 마이그레이션 SQL 13건 + 수동 1건 |
| API | Fastify 라우트 파일 25개 (sourcing / candidates / connector / creative / analytics 등) |
| 테스트 | vitest 테스트 파일 78개(BE 76 + FE 2) + Playwright e2e 스펙 33파일(+ 셋업·헬퍼 3) — 역할별 다중 project + storageState 재사용, a11y·mobile 포함 |
| CI/CD | GitHub Actions 워크플로 3종 — 항상 실행: lint·typecheck FE/BE·vitest. vars 게이트 활성 시: E2E, Lighthouse 성능 게이트(LCP·TBT·CLS 임계), Vercel staging 자동 배포+smoke 실패 롤백, nightly 성능 회귀 감시 |
| 문서 | 운영·통합 문서 40+ (ETL 설계, 마이그레이션 런북, 커넥터 계약, 배포·운영 매뉴얼, 감사 리포트 7종) |

## 5. 정직한 범위 표기 (Honest Scope)

- **기본 운영 모드는 mock**: 실제 도매 API(도매매·오너클랜)는 계정 약관·호출 제한 검증 후 live 전환하는 정책. live 어댑터 코드는 구현 완료, `WHOLESALE_ADAPTER_MODE` env로 분기하며 mock 데이터는 `isMock` 플래그로 태깅. 트렌드 enrichment도 env 게이트 기본 비활성(기본 경로는 트렌드 중립값 0.5)
- **앱 레벨 ETL**: 스케줄링은 node-cron 기반이며 Spark/Airflow/Kafka 등 분산 빅데이터 스택은 사용하지 않음 (설계 문서에서 pg_cron·BullMQ 확장 경로 비교 후 단계적 채택 계획)
- **성과 피드백 루프는 신호 생성까지**: 성과 회수·시계열 영속·임계 위반 권고 신호(AuditLog)는 구현, 소싱 점수 자동 재반영은 로드맵
- **일부 배선·검증 미완**: 가격 동기화 cron의 실 task 연결, OpenAI 어댑터의 라우트 배선, OpenAI·CLIP live 어댑터의 실 호출 검증(비용 사유), petshop production 실연동 검증(현재는 로컬 mock petshop 대상)은 후속 과제로 명시됨 (`session-handoff.md`)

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
  -d '{"email":"owner@example.com","password":"<직접 설정>","name":"Owner"}'
```

이후 `http://localhost:3002/login` 에서 로그인하여 운영자 콘솔 진입.

### 개발/E2E 시드 계정

역할별(OWNER/OPERATOR/VIEWER) 시드 계정 정의는 `e2e/` 셋업 스크립트와 CI `secrets.E2E_*` 주입 설정을 참조. 운영 환경에서는 시드 계정을 반드시 제거하거나 비밀번호를 변경한다.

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
| `test` | Vitest 단위·통합 (테스트 파일 78개 — BE 76 + FE 2) |
| `e2e` | Playwright 전체 (스펙 33파일 — auth+owner+viewer+operator+mobile+a11y) |
| `e2e:connector` | Connector 통합 (BE inject + petshop mock listen) |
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
│       └── (protected)/       # AuthGuard 보호 — 사이드바 23개 항목 (아래는 주요 라우트 발췌)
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
│   ├── routes/                # 25 라우트 — auth, sourcing, candidates, connector,
│   │                          # creative 계열, ads-spy, image-search, analytics 등
│   ├── lib/                   # wholesale 어댑터(도매매·오너클랜·mock), scheduler(ETL),
│   │                          # sync(가격·metrics), cv(CLIP 임베딩), trends(네이버 데이터랩),
│   │                          # opportunity-score, guardrail 5종, mongpet-connector(HMAC)
│   ├── middleware/            # auth(JWT + RBAC)
│   ├── utils/                 # password(scrypt), response
│   └── test/                  # vitest 통합 + petshop-mock (테스트 파일 76개)
├── prisma/
│   ├── schema.prisma          # 50 모델 · 19 enum (~1,300줄)
│   └── migrations/            # 수동 SQL 마이그레이션 13건 + manual
├── shared/types/              # petshop 공유 계약 타입 (Export Package ↔ ImportRequest)
├── e2e/                       # Playwright (스펙 33파일 + 셋업 2 + 헬퍼 1)
├── docs/
│   ├── DEPLOY.md              # 배포 가이드
│   ├── operator-runbook.md    # 운영자 매뉴얼
│   ├── cors-jwt-guide.md      # JWT_SECRET·CORS·HSTS 가이드
│   ├── cig-os-prd.md          # PRD 원본
│   ├── integration/           # ETL 스케줄러 설계, 마이그레이션 런북, 커넥터 계약 등 12건
│   ├── universal-experience-audit-2026-05-23.md   # 통합 감사(17 섹션)
│   └── domain-knowledge/      # 부서별 인사이트 + 영역별 audit 리포트 21건
└── .github/workflows/         # ci.yml + deploy-staging.yml + lighthouse-prod.yml
```

---

## 환경 변수 (요약 — 전체는 `.env.example` 참조)

| 변수 | 용도 | 기본값 | 운영 필수 |
|---|---|---|---|
| `DATABASE_URL` | Prisma 런타임 (Supabase Pooler `:6543` `pgbouncer=true`) | — | ✅ |
| `DIRECT_URL` | Prisma 마이그레이션 (Pooler `:5432`) | — | ✅ |
| `JWT_SECRET` | JWT 서명 (production에서 미설정·dev fallback 동일 시 부팅 거부, 32-byte hex 권장) | `dev-secret-change-in-prod-cig-os` | ✅ |
| `CORS_ORIGINS` | 허용 origin allowlist(쉼표 구분) | `http://localhost:3002,http://localhost:3003` | ✅ |
| `MONGPET_BASE_URL` | petshop API origin | `http://localhost:4000` | ✅ |
| `MONGPET_SOURCE_CODE` | `X-MongPet-Source` 헤더 | `mongpet-cig-os` | ✅ |
| `MONGPET_TOKEN` | petshop Bearer 토큰 | — | ✅ |
| `MONGPET_HMAC_SECRET` | HMAC-SHA256 서명 시크릿 | — | ✅ |
| `MONGPET_SCHEMA_VERSION` | `X-MongPet-Schema-Version` | `2026-05-22` | ✅ |
| `WHOLESALE_ADAPTER_MODE` | `mock` \| `live` | `mock` | live 전환 시 약관·rate-limit 검증 |
| `SCHEDULER_ENABLED` | ETL cron 스케줄러 가동 게이트 | 미설정(미가동) | 선택 |
| `PORT` | BE 포트 | `4100` | ✅ |
| `NODE_ENV` | `development` \| `production` \| `test` | `development` | ✅ |

> **보안 게이트** (SEC-04/05/06): `NODE_ENV=production` + (`JWT_SECRET` 미설정 또는 dev fallback 동일) → 부팅 거부(`process.exit(1)`). `CORS_ORIGINS` allowlist 외 origin은 거부. helmet `hsts:{maxAge:15552000, includeSubDomains:true, preload:false}` (production만).

---

## 기술 스택 (petshop 정합)

- **FE**: Next.js 14.2.35 (App Router) + Tailwind 3.4 + React Query 5.59 — 포트 **3002**
- **BE**: Fastify 4.28 + Prisma 5.22 + Zod 3.23 — 포트 **4100**
- **인증**: `@fastify/jwt` 8.0 + scrypt + RBAC (Owner/Admin/Operator/Viewer)
- **보안**: `@fastify/helmet` 11.1 + `@fastify/cors` 9 + `@fastify/rate-limit` 9.1 (login 10/min, 글로벌 100/min)
- **DB**: PostgreSQL via Supabase (CIG OS 전용 프로젝트, petshop 운영 DB와 분리)
- **스케줄링**: node-cron 3.0 (어댑터 패턴 — pg_cron/BullMQ 교체 가능 설계)
- **AI 연동**: OpenAI Chat Completions(GPT-4o, JSON mode) + HuggingFace Inference(CLIP) — raw fetch, SDK 무의존
- **테스트**: Vitest 1.6 + Playwright 1.60
- **CI**: GitHub Actions (항상 실행: lint:all + typecheck FE/BE + vitest / vars 게이트 활성 시: E2E + Lighthouse)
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
- ETL 스케줄러 설계: [docs/integration/etl-scheduler-design.md](./docs/integration/etl-scheduler-design.md)
- JWT/CORS/HSTS 가이드: [docs/cors-jwt-guide.md](./docs/cors-jwt-guide.md)
- 변경 이력: [CHANGELOG.md](./CHANGELOG.md)
- PRD: [docs/cig-os-prd.md](./docs/cig-os-prd.md)

---

## 라이선스

Private — MongPet 내부 사용 전용.
