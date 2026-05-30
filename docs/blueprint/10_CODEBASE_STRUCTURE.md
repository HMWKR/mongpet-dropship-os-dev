# 10. Codebase Structure — 코드베이스 구조

> 디렉토리 전체 구조 + 폴더별 역할 + 주요 파일 + 의존 관계. `node_modules`, `.next`, `.git` 제외.

---

## 1. 루트 폴더 트리 (depth 2-3)

```
mongpet-dropship-os-dev/
├── src/                          # FE (Next.js 14 App Router)
│   ├── app/                      # 32 페이지 + layout · providers · middleware
│   ├── components/               # UI 컴포넌트 (도메인별 + ui/ 프리미티브)
│   ├── hooks/                    # 30+ React Query 도메인 hooks
│   ├── lib/                      # api · auth · error-message · utils
│   ├── store/                    # (Zustand 등 — [현재 코드 기준으로 확인되지 않음])
│   ├── types/                    # FE 공통 타입 (UserRole 등)
│   └── middleware.ts             # Next.js SSR 가드
│
├── server/                       # BE (Fastify 4.28)
│   └── src/
│       ├── index.ts              # 부팅 + 26 라우트 register (531 라인)
│       ├── routes/               # 26 라우트 파일
│       ├── middleware/           # auth.ts (RBAC)
│       ├── lib/                  # 60+ 도메인 모듈 (wholesale·trends·ads-spy·cv·creative·scheduler·...)
│       ├── utils/                # response.ts (envelope), password.ts (hash)
│       ├── test/                 # Vitest 80 파일 + petshop-mock
│       └── scripts/              # ops 스크립트 (cleanup-dev-runs.ts 외)
│
├── shared/                       # FE·BE 공유 계약 타입
│   └── types/                    # connector-contract · external-sourcing · sourcing-request · supplier-size-mapping
│
├── prisma/                       # ORM 정의
│   ├── schema.prisma             # 50 모델 / 1296 라인
│   └── migrations/               # 13 마이그레이션 + _combined SQL 2개
│
├── e2e/                          # Playwright 36 spec + helpers + setup
│
├── docs/                         # 54+ 마크다운 (PRD·integration·domain-knowledge·audit·blueprint)
│
├── .claude/                      # Claude 하니스 (agents · rules · plans · scripts)
│
├── .github/workflows/            # CI 3개 (ci · deploy-staging · lighthouse-prod)
│
├── public/                       # 정적 자산
│
├── CLAUDE.md                     # 프로젝트 헌법 (현재 본 파일)
├── README.md                     # 빠른 시작 + 테스트 계정
├── checkpoint.md                 # R29.5 종료 시점 상태 (152KB)
├── session-handoff.md            # 잔여 작업 (64KB)
├── PROJECT_BLUEPRINT.md          # ← 본 문서 세트의 루트 인덱스
├── package.json                  # Node ≥20, 스크립트·의존성
├── next.config.js                # Next.js 설정 (이미지 도메인 등)
├── tailwind.config.ts            # Tailwind 디자인 토큰
├── tsconfig.json · server/tsconfig.json
├── vitest.config.ts · playwright.config.ts
├── .env.example · .env.production.example   # ⚠️ 실값 .env 는 git ignore
└── .gitignore
```

---

## 2. FE 폴더 상세

### `src/app/` — App Router (32 페이지)

| 경로 그룹 | 파일 수 | 책임 |
|---|---|---|
| `login/page.tsx` | 1 | 공개 로그인 (cookie SSoT 진입) |
| `(protected)/page.tsx` | 1 | 대시보드 (8 모듈 카드) |
| `(protected)/sourcing/{page,new,[id]}` | 3 | 소싱 Run 목록·생성·상세 |
| `(protected)/sourcing-requests/{page,new,[id]}` | 3 | Custom Sourcing Request |
| `(protected)/candidates/{page,[id],winning}` | 3 | 후보 목록·상세·Winning Queue |
| `(protected)/connector/page.tsx` | 1 | petshop dry-run · create-draft |
| `(protected)/creative/{page,[id]}` | 2 | Brief 목록·상세 |
| `(protected)/brand-guides/{page,new,[id]}` | 3 | 브랜드 가이드 CRUD |
| `(protected)/approval/page.tsx` | 1 | 자산 승인 큐 |
| `(protected)/posts/page.tsx` | 1 | 발행 관리 |
| `(protected)/performance/page.tsx` | 1 | 성과 동기화 |
| `(protected)/analytics/page.tsx` | 1 | KPI 대시보드 |
| `(protected)/ads-spy/{page,[id]}` | 2 | 광고 spy + 상세 |
| `(protected)/image-search/page.tsx` | 1 | 이미지 역검색 |
| `(protected)/wholesale-directory/page.tsx` | 1 | 800+ 도매 디렉토리 |
| `(protected)/rights-review/page.tsx` | 1 | 권리 검수 큐 |
| `(protected)/supplier-size-mappings/page.tsx` | 1 | 사이즈 매핑 |
| `(protected)/channel-accounts/page.tsx` | 1 | 발행 채널 자격증명 |
| `(protected)/notification-rules/page.tsx` | 1 | 알림 규칙 |
| `(protected)/creative-experiments/page.tsx` | 1 | A/B 실험 |
| `(protected)/ugc-consents/page.tsx` | 1 | UGC 동의 |
| `(protected)/cost-logs/page.tsx` | 1 | AI 비용 |
| `(protected)/audit-logs/page.tsx` | 1 | 감사 로그 |
| **총** | **32** | |

상세 → [06_SCREEN_STRUCTURE.md](./06_SCREEN_STRUCTURE.md).

### `src/components/`

| 폴더 | 책임 |
|---|---|
| `ui/` | shadcn-style 프리미티브 (button · input · dialog · pagination · status-badge · page-header) |
| `layout/` | sidebar · auth-guard · protected-shell · page-header |
| `candidates/` | candidate-card · comparison-panel · alternative-suppliers-modal · creative-finder-modal · competition-price-chart |
| `creative/` | creative-content-preview · brand-guide-form · channel-variants-editor |
| `rights-review/` | queue-list · rights-evidence-list · rights-evidence-form |
| `image-search/` | dropzone |
| `ads-spy/` | (광고 카드·게이지·트렌드 차트) |
| `analytics/` | (KPI 게이지·퍼널) |
| `posts/` | (예약·발행 UI) |
| `notification/`, `channels/`, `cost/`, `experiments/`, `ugc/` | 각 페이지 도메인 컴포넌트 |

### `src/hooks/` — 30+ 도메인 hook

`use-auth`, `use-candidates`, `use-sourcing`, `use-creative`, `use-connector`, `use-ads-spy`, `use-image-search`, `use-analytics`, `use-performance`, `use-brand-guides`, `use-rights-evidence`, `use-watermark-detect`, `use-channel-accounts`, `use-notification-rules`, `use-cost-logs`, `use-creative-experiments`, `use-creative-finder`, `use-creative-posts`, `use-engagement-history`, `use-hypothesis-validation`, `use-keyword-volume`, `use-candidate-comments`, `use-candidate-tags`, `use-winning-candidates`, `use-supplier-size-mappings`, `use-ugc-consents`, `use-audit-logs`, `use-ranking-history`, `use-rights-review`, `use-wholesale-directory` 등.

각 hook 은 도메인별 `useQuery`/`useMutation` 묶음. 상세 → [15_STATE_MANAGEMENT.md](./15_STATE_MANAGEMENT.md).

### `src/lib/`

| 파일 | 책임 |
|---|---|
| `api.ts` | fetch 래퍼 (credentials: include · ApiError · silent refresh interceptor) |
| `auth.ts` | role 헬퍼 (`hasRole`, `canDecideCandidate`, `canApproveCreative`, `canOperate`, `isRoleAtLeast`) |
| `error-message.ts` | `toErrorMessage()` 한국어 변환 |

### `src/middleware.ts`

Next.js Edge middleware — cookie 존재만 검증, JWT 서명·만료는 BE 가 권위적으로 검증 (책임 분리). 양쪽 prefix fallback (`__Host-cig_access` PROD → `cig_access` DEV).

---

## 3. BE 폴더 상세

### `server/src/routes/` — 26 라우트

(엔드포인트 목록은 [13_API_STRUCTURE.md](./13_API_STRUCTURE.md) 참조)

### `server/src/lib/` — 도메인 모듈 (60+)

| 그룹 | 파일 | 책임 |
|---|---|---|
| **DB** | `prisma.ts`, `prisma-scoped.ts` | Prisma client + workspace-scoped helper |
| **Auth** | `refresh-token.ts`, `auth-cookies.ts` | 회전·재사용 탐지·cookie SSoT |
| **Wholesale** | `wholesale/{mock,domeggook,ownerclan,base-adapter,factory,index,types}.ts` + `wholesale-adapter.ts` + `wholesale/multi-supplier.ts` | 도매 어댑터 + Circuit Breaker |
| **Sourcing** | `opportunity-score.ts`, `wholesale-directory-seed.ts` | 점수 계산 + 디렉토리 시드 |
| **Trends** | `trends/{naver-datalab,mock,factory,types}.ts` | 트렌드 어댑터 |
| **Competition** | `competition/{mock,types}.ts` | 경쟁 가격 |
| **Saturation** | `saturation/{naver-shopping,mock,factory,index,types}.ts` | 검색 포화도 |
| **CV** | `cv/{clip,mock,auto-index,factory,types,watermark-*}.ts` | 이미지 임베딩 + 워터마크 감지 |
| **Ads-spy** | `ads-spy/{dropispy,minea,mock,score,types}.ts` | 외부 광고 spy |
| **Creative** | `creative/{build-channel-variants,build-channel-variants-openai,build-channel-variants-factory}.ts` + `channel-variants/validate.ts` | 채널별 variants 생성 |
| **Creative Finder** | `creative-finder/{match,mock,types}.ts` | AI Creative Finder |
| **AI** | `ai-success/candidate-score.ts` | AI 성공률 |
| **Storage** | `storage/presign.ts` | Supabase Storage presigned URL |
| **Sync** | `sync/{price-sync-scheduler,petshop-metrics-puller}.ts` | 가격 동기화·메트릭 pull |
| **Scheduler** | `scheduler/{index,node-cron-adapter}.ts`, `candidate-ranking-scheduler.ts`, `sourcing-request-deadline-scheduler.ts` | ETL 통합 스케줄러 |
| **Analytics** | `analytics/hypothesis-queries.ts` | 가설 검증 쿼리 |
| **Connector** | `mongpet-connector.ts` | petshop HMAC client |
| **Security** | `security/svg-sanitize.ts` | SVG XSS 방어 |
| **Guardrail** | `guardrail.ts` | Product Truth·AI Disclosure·Claim Risk·SKU Ad Eligibility·UGC Consent |

### `server/src/middleware/auth.ts`

`authenticate` (JWT 검증) + `requireRole(...roles: RoleType[])` (RBAC). 42 라인, 모든 보호 라우트가 `preHandler` 로 채택.

### `server/src/utils/`

- `response.ts` — `sendSuccess` / `sendCreated` / `sendPaginated` / `fail` envelope helper.
- `password.ts` — `hashPassword` / `verifyPassword` (Node crypto scrypt 기반 [추정] — 직접 확인 필요).

### `server/src/test/` — 80 Vitest 파일

| 폴더 | 내용 |
|---|---|
| `routes/` | 라우트별 통합테스트 (auth · candidates · connector · creative · ...) |
| `lib/` | 모듈 단위 테스트 |
| `helpers/` | `prisma-mock.ts`, 픽스처 |
| `petshop-mock/` | `run.ts` (port 4099) + 1:1 endpoint mirror |

---

## 4. shared/types/

petshop 과의 SSoT 계약 타입. 두 리포 drift 방지.

| 파일 | 미러 대상 |
|---|---|
| `connector-contract.ts` | petshop `docs/integration/external-connector-contract.md` (schemaVersion `2026-05-22` / `2026-06-15`) |
| `external-sourcing.ts` | petshop `ExternalSourcing*` 타입 1:1 |
| `sourcing-request.ts` | Custom Sourcing Request 양방향 |
| `supplier-size-mapping-schema.ts` | 사이즈 매핑 입력 스키마 |
| `connector-contract.backup-2026-05-24-*.ts` | 역사 백업 (drift 정정 시 참조) |
| `connector-contract.petshop-mirror-2026-05-24.ts` | petshop 정합 검증용 1차 mirror |

---

## 5. prisma/

```
prisma/
├── schema.prisma                 # 50 모델 / 1296 라인 (baseline 36 + 신규 14)
└── migrations/                   # 13 마이그레이션
    ├── 20260516120000_candidate_filter_indexes/
    ├── 20260516130000_supplier_meta_indexes/
    ├── 20260516140000_ads_spy/
    ├── 20260516180000_image_embeddings_magic_search/
    ├── 20260516190000_sourcing_requests/
    ├── 20260516200000_candidate_ranking_history/
    ├── 20260516210000_candidate_tags_and_comments/
    ├── 20260516220000_trend_signal_columns/
    ├── 20260516220500_watermark_and_rights_evidence/
    ├── 20260516230000_wholesale_directory/
    ├── 20260516240000_ads_spy_ai_score_index/
    ├── 20260516250000_ad_engagement_history/
    ├── 20260516260000_sli_snapshots/
    ├── _combined_R23_apply_all.sql        # Supabase SQL Editor 일괄 적용용 (76.5KB)
    └── _combined_R23_rollback.sql         # 롤백 SQL (10KB, DESTRUCTIVE — 명시 승인 필요)
```

**migration_lock.toml 부재** — 의도적 (R21-1 정책, prisma migrate 자동 인지 차단).

---

## 6. .claude/ 하니스

| 폴더 | 내용 |
|---|---|
| `agents/` | 28 페르소나 (`po`, `pm-strategist`, `be-lead`, `fe-lead`, `ai-lead`, `ux-lead`, `qa-lead`, `data-lead`, `biz-lead`, 외 19) |
| `rules/` | `prisma-validate-prohibition.md` (필수, R21-1 정책) 외 |
| `plans/` | 본 plan 포함 plan 파일 모음 |
| `scripts/` | (scheduled_tasks 외 ops) |

---

## 7. 파일 간 의존 관계 (핵심)

```
src/middleware.ts ──cookie 검증── src/app/(protected)/layout.tsx
        ↓                                ↓
        ↓                          <AuthGuard> ── src/components/layout/auth-guard.tsx
        ↓                                ↓
        └──redirect /login──┐    페이지(page.tsx) ── src/hooks/use-*.ts ── src/lib/api.ts
                            ↓                                                   ↓
                       src/app/login/page.tsx                            (cookie 자동)
                                                                                ↓
server/src/index.ts ──register── server/src/routes/*.ts ──preHandler── server/src/middleware/auth.ts
        ↓                              ↓                                       ↓
       플러그인 8개               server/src/lib/*.ts ──Prisma── server/src/lib/prisma.ts
        (helmet·cors·cookie·                                              ↓
         jwt·rate·multipart·                                       prisma/schema.prisma
         parser·errorHandler)                                              ↓
                                                                  Supabase Postgres
```

---

## 8. 수정 시 주의할 파일

| 파일 | 주의 사항 |
|---|---|
| `prisma/schema.prisma` | **절대 `prisma validate` / `db pull` 호출 금지** (R21-1, schema 자동 손실 사고). 마이그레이션 추가는 `prisma/migrations/<timestamp>_<name>/migration.sql` 수동 SQL 작성 후 `supabase-mongpet` MCP `apply_migration` 채널로만 적용. |
| `server/src/index.ts` | 플러그인 등록 순서 의존 (helmet → cors → cookie → jwt → ...). 라우트 register 누락 시 404. |
| `server/src/middleware/auth.ts` | RBAC 4-role 매트릭스 변경은 `src/lib/auth.ts` BE-FE 정합 필수. |
| `shared/types/connector-contract.ts` | petshop `external-connector-contract.md` 의 schemaVersion 변경 시 양쪽 동시 갱신. drift 시 dry-run 검증 실패. |
| `src/middleware.ts` | matcher 변경 시 보호 라우트 노출 회귀 — 모든 protected/* 매칭 확인. |
| `.env` | git ignore 영속. `.env.example` / `.env.production.example` 만 git commit. JWT_SECRET production fail-fast 정책 ([검증됨] `server/src/index.ts:70-80`). |

---

## 관련 파일

- 위 본문에 인용된 모든 경로
- `package.json` — Node ≥20, scripts 12개
- `tsconfig.json`, `server/tsconfig.json` — TypeScript 분리
- `tailwind.config.ts`, `postcss.config.js`, `next.config.js` — 빌드 설정
- `playwright.config.ts`, `vitest.config.ts` — 테스트 설정
- `CLAUDE.md` 「디렉토리 구조」 절

## 확인 필요 사항

- `src/store/` 존재 여부 — Zustand store 가 실제 있는지 [확인 필요] (Glob 으로 추가 검증 필요)
- `src/types/` 내 export 항목 — `UserRole` 외 다른 공통 타입 [확인 필요]
- `server/src/scripts/` ops 스크립트 외 신규 추가분 [확인 필요]
- `public/` 정적 자산 — 아이콘·이미지 종류 [확인 필요]
- `.husky/` 폴더 — `husky` 의존성 있는 것으로 보아 pre-commit hook 설정 [확인 필요]
