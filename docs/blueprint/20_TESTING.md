# 20. 테스트

## 사용 여부

✅ **광범위 사용**. 단위·통합 (Vitest) + E2E (Playwright) + 접근성 (axe-core/playwright) + Lighthouse 임계 단언.

## 테스트 도구

| 도구 | 버전 | 용도 |
|---|---|---|
| Vitest | 1.6 [추정 — package.json devDeps 미확인] | 단위·통합 테스트 (server 위주) |
| Playwright | 1.60.0 | E2E 시나리오 + 시각 캡처 + mobile viewport |
| @axe-core/playwright | 4.11.3 | WCAG 2.1 AA 자동 점검 (R31~R41 라운드 강화) |
| @next/bundle-analyzer | — | 번들 사이즈 측정 |

## 실행 명령어

```bash
# 단위·통합
npm test                                          # 전체 (15 파일 153 PASS, [검증됨] 2026-05-23)

# 특정 그룹
npm run e2e:connector                             # Connector 통합 (BE inject + petshop mock listen, 18 PASS)

# E2E
npm run e2e                                       # Playwright 전체 (43 PASS)
npx playwright test --project=setup               # auth.setup 만 (storageState 생성)
npx playwright test --project=auth                # auth.spec.ts
npx playwright test --project=mobile-owner        # mobile viewport (375×812)
E2E_BASE_URL=https://staging.cig-os.mongpet.com npx playwright test  # staging 검증

# petshop mock 서버 (별 터미널)
npm run petshop:mock                              # :4099, HMAC 6헤더 재현
```

CI workflow: `.github/workflows/ci.yml` — lint:all + typecheck FE/BE + vitest + (옵션) E2E (`vars.E2E_ENABLED=true` 일 때).

## 테스트 파일 위치

```
server/src/test/
├── helpers/
│   ├── build-app.ts                ← Fastify 테스트 앱 부트스트랩
│   └── prisma-mock.ts              ← Prisma 인메모리 mock
├── routes/                          ← 라우트 단위/통합 (43+ 파일)
│   ├── auth.test.ts, rbac.test.ts, refresh.test.ts
│   ├── access-cookie.test.ts, auth-sweep.test.ts
│   ├── workspace-isolation.test.ts
│   ├── error-handler.test.ts, qa-idempotency.test.ts
│   ├── concurrency.test.ts
│   ├── candidates-filter.test.ts, candidate-tags.test.ts, candidate-comments.test.ts
│   ├── candidate-ranking-history.test.ts, candidate-channel-variants.test.ts
│   ├── sourcing-delete.test.ts, sourcing-requests.test.ts
│   ├── sourcing-enrichment.test.ts, sourcing-enrichment-persist.test.ts
│   ├── sourcing-images.test.ts, sourcing-alt-supplier.test.ts
│   ├── sourcing-auto-index.test.ts
│   ├── sourcing-r37-filter.test.ts, sourcing-r40-enrich-keyword.test.ts
│   ├── sourcing-r41c-species.test.ts
│   ├── connector.test.ts, connector-success.test.ts, connector-channel-variants.test.ts
│   ├── creative-posts.test.ts, creative-experiments.test.ts, creative-cost-logs.test.ts
│   ├── creative-finder.test.ts
│   ├── brand-guides.test.ts, channel-accounts.test.ts, notification-rules.test.ts
│   ├── ugc-usage-consents.test.ts, rights-evidence.test.ts, rights-evidence-presign.test.ts
│   ├── rights-review.test.ts, audit-logs.test.ts
│   ├── product-truth-check.test.ts, sku-ad-eligibility.test.ts
│   ├── performance.test.ts, analytics.test.ts, ads-spy.test.ts, ads-spy-new-entries.test.ts
│   ├── admin-metrics-ingest.test.ts, image-search.test.ts
│   ├── winning-products.test.ts, wholesale-directory.test.ts
│   └── healthz.test.ts
├── lib/                             ← 라이브러리 단위 (25+ 파일)
│   ├── prisma-scoped.test.ts, prisma-migrations-sync.test.ts
│   ├── multi-supplier.test.ts, wholesale-factory.test.ts, wholesale-domeggook.test.ts
│   ├── domeggook-r41-category-code.test.ts, domeggook-r41h-skip-ca.test.ts
│   ├── ownerclan-r41j-species.test.ts, ownerclan-r41j-category-key.test.ts
│   ├── r41-cross-supplier-ssot.test.ts
│   ├── trends-mock.test.ts, competition-mock.test.ts, saturation-mock.test.ts
│   ├── ads-spy-mock.test.ts, ads-spy-score.test.ts
│   ├── cv-mock.test.ts, cv-factory.test.ts, watermark-mock.test.ts
│   ├── auto-index.test.ts, build-channel-variants.test.ts
│   ├── connector-channel-variants.test.ts
│   ├── opportunity-score-channel-fee.test.ts, opportunity-score-saturation.test.ts
│   ├── candidate-score.test.ts, candidate-ranking-scheduler.test.ts
│   ├── hypothesis-queries.test.ts, petshop-metrics-puller.test.ts
│   ├── node-cron-adapter.test.ts, scheduler-index.test.ts
│   └── svg-sanitize.test.ts
├── petshop-mock/                    ← petshop mock 서버 (HMAC 6헤더 재현)
│   ├── index.ts (mock 서버 본체)
│   ├── run.ts (CLI runner — `npm run petshop:mock`)
│   ├── petshop-mock.test.ts
│   └── channel-variants-mock.test.ts
├── guardrail.test.ts                ← Guardrail 5종 통합
└── opportunity-score.test.ts        ← 점수 알고리즘
```

E2E:
```
e2e/
├── global-setup.ts                  ← DB 시드 / health check / storageState 초기화
├── auth.setup.ts                    ← OWNER/VIEWER/OPERATOR storageState 생성
├── helpers.ts                       ← 공통 헬퍼
├── auth.spec.ts, refresh.spec.ts, rbac.spec.ts, sidebar-rbac.spec.ts
├── sourcing.spec.ts, sourcing-r41c-species.spec.ts
├── candidates.spec.ts, candidates-filter.spec.ts
├── creative.spec.ts, creative-experiments.spec.ts
├── brand-guides.spec.ts, cost-logs.spec.ts, channel-accounts.spec.ts
├── notification-rules.spec.ts, ugc-consents.spec.ts
├── approval.spec.ts, posts.spec.ts
├── admin-analytics.spec.ts
├── operator.spec.ts                 ← OPERATOR 권한 가드 (승인/삭제 차단 검증)
├── mobile-drawer.spec.ts            ← mobile viewport (375×812) drawer
├── resilience.spec.ts               ← BE down / network error 회복
├── a11y.spec.ts, chart-a11y.spec.ts ← axe-core/playwright WCAG 2.1 AA
├── r31-r32-a11y-regression.spec.ts  ← R31~R32 a11y 회귀
├── r18-changes.spec.ts, r23-new-features.spec.ts
├── lighthouse.spec.ts, lighthouse-login-r4.spec.ts, lighthouse-r17.spec.ts
├── _visual-r10-candidates.spec.ts, _visual-r11-mobile-fix.spec.ts,
│   _visual-r12-walk.spec.ts, _visual-r14-walk.spec.ts,
│   _visual-r22-hypothesis.spec.ts   ← 시각 회귀 (라운드별)
└── _chaos-r12.spec.ts               ← 카오스 시나리오
```

## 현재 작성된 테스트 (요약)

### Vitest 단위·통합

**검증된 카운트** (README 2026-05-23): **15 파일 153 PASS**.

R29~R41 라운드 누적 신규 추가:
- R32~R41 도매꾹/OWNERCLAN 카테고리 매핑 검증 (`domeggook-r41-*`, `ownerclan-r41j-*`, `r41-cross-supplier-ssot.test.ts`)
- 후보 channel variants / connector channel variants
- Auto-index embeddings (`auto-index.test.ts`)
- Candidate ranking scheduler / hypothesis queries / petshop metrics puller
- Scheduler index + node-cron adapter

**현재 실측 파일 카운트** (Glob): **server/src/test** 하위 **~90 파일** (단위·통합 합산). README 153 PASS 는 R29.5 시점 — 이후 라운드에서 추가됨 [확인 필요 — 현재 PASS 수].

### Playwright E2E

**검증된 카운트** (README 2026-05-23): **43 PASS** (auth + owner + viewer + operator + mobile-owner).
**Connector**: 18 PASS (별 명령 `npm run e2e:connector`).

**현재 실측 spec 파일**: 38개 (auth.setup + helpers + global-setup 제외 시). 분류:
- 인증/권한: 5 (auth/refresh/rbac/sidebar-rbac/operator)
- 도메인 흐름: 13 (sourcing/candidates×2/creative×2/brand-guides/cost-logs/channel-accounts/notification-rules/ugc-consents/approval/posts/admin-analytics)
- 모바일/회복성: 2 (mobile-drawer/resilience)
- 접근성 (axe-core): 4 (a11y/chart-a11y/r31-r32-a11y-regression/sidebar-rbac 일부)
- 라운드 회귀: 2 (r18-changes/r23-new-features)
- Lighthouse: 3 (lighthouse/lighthouse-login-r4/lighthouse-r17)
- 시각/카오스 (`_` prefix): 6 (visual-r10/r11/r12/r14/r22 + chaos-r12)

### 접근성 (a11y)
- `axe-core/playwright` 로 페이지별 WCAG 2.1 AA 위반 단언
- R31~R41 라운드: 22+ 컴포넌트 tabIndex span fix, 30+ 엘리먼트 `min-h-11` 적용
- `chart-a11y.spec.ts` — 차트 a11y 별도 검증

### Lighthouse
- `lighthouse.spec.ts`, `lighthouse-login-r4.spec.ts`, `lighthouse-r17.spec.ts` — 라운드별 성능 임계
- 현재 점수 (memory `r41-domeggook-ownerclan-100p.md`): **0.83** Performance ([검증됨] R41)
- staging 자동 배포에서도 Lighthouse 임계 단언

## 부족한 테스트 (현재 발견 영역)

| 영역 | 부족 정도 | 비고 |
|---|---|---|
| FE 단위 테스트 (컴포넌트/훅) | ❌ 0건 | `src/components` `src/hooks` 단위 테스트 미작성. 모든 검증이 E2E 의존 |
| FE 시각 회귀 정식 | ⚠️ 라운드별 `_visual-r*` 임시 | Chromatic / Percy / Loki 등 정식 도구 미도입. `_` prefix 임시 spec |
| 부하/성능 테스트 | ❌ Lighthouse 외 0건 | k6 / Artillery 등 미도입. petshop dry-run 동시성 한계 미측정 |
| 침투 테스트 | ❌ 0건 | OWASP ZAP / Burp 등 미수행 |
| 보안 테스트 | ⚠️ auth 단위만 | rate-limit 우회 / SQL injection / XSS 자동 검증 별도 부족. axe-core 는 a11y 만 |
| Chaos 테스트 | ⚠️ `_chaos-r12.spec.ts` 1건 | DB 장애 / petshop down / 도매 timeout 등 시나리오 부족 |
| Mutation 테스트 | ❌ 0건 | Stryker 등 미도입 |
| Contract 테스트 (petshop) | ⚠️ mock 으로 우회 | Pact / Spring Cloud Contract 같은 양방향 계약 검증 부족. petshop 운영자 측에서도 동등 mock 필요 |

## 추가하면 좋은 테스트

| 우선 | 영역 | 제안 |
|:-:|---|---|
| P1 | FE 컴포넌트 단위 | Vitest + React Testing Library — 핵심 컴포넌트(filter-bar, comparison-panel, comment-thread 등) 단위 테스트 |
| P1 | FE 훅 단위 | Vitest + @testing-library/react-hooks — 30 훅의 React Query 캐시 키·invalidation 검증 |
| P1 | 정식 시각 회귀 | Chromatic 또는 Percy — `_visual-r*` 임시 패턴 졸업 |
| P2 | 부하 테스트 | k6 — sourcing run / connector dry-run 100 동시 시나리오 |
| P2 | 보안 자동 | ZAP baseline scan in CI |
| P3 | Contract (petshop 양방향) | Pact — petshop 운영팀과 양 시스템에 contract test 도입 |
| P3 | Chaos 확장 | DB pool 고갈 / 부분 네트워크 분할 / petshop schemaVersion drift |

## 테스트 작성 컨벤션

- **파일명**: `*.test.ts` (vitest), `*.spec.ts` (playwright)
- **위치**: server 단위/통합은 `server/src/test/`, E2E 는 루트 `e2e/`
- **prisma mock**: `server/src/test/helpers/prisma-mock.ts` 사용 — 실 DB 호출 회피
- **petshop mock**: `server/src/test/petshop-mock/` — HMAC 6 헤더 1:1 재현
- **storageState**: Playwright 는 `auth.setup.ts` 가 3 roles (OWNER/VIEWER/OPERATOR) 의 storageState 생성, 각 project 가 재사용
- **시드**: E2E 는 README 표 3 계정 가정 — CI 는 `secrets.E2E_*` 로 주입
- **mobile**: `--project=mobile-owner` (375×812) — sidebar drawer / target size 검증
- **a11y**: 페이지별 `axe-core` 단언, WCAG 2.1 AA 임계
- **라운드 회귀**: 신규 라운드 변경은 `r<NN>-*.spec.ts` 로 격리 가능 (예: `r18-changes`, `r23-new-features`)

## 관련 파일

- `package.json` — `scripts.test` / `scripts.e2e` / `scripts.e2e:connector` / `scripts.petshop:mock`
- `playwright.config.ts` — projects (setup/auth/owner/viewer/operator/mobile-owner) / 글로벌 setup
- `e2e/global-setup.ts` — DB seed / health / storageState 초기화
- `e2e/auth.setup.ts` — 3 roles storageState 생성
- `e2e/helpers.ts` — 공통 헬퍼
- `server/src/test/helpers/build-app.ts` — Fastify 테스트 앱 부트
- `server/src/test/helpers/prisma-mock.ts` — Prisma 인메모리 mock
- `server/src/test/petshop-mock/index.ts` — petshop mock 서버
- `.github/workflows/ci.yml` — CI 진입점
- `docs/domain-knowledge/qa-insights.md` / `qa-e2e-insights.md` — 사례 인사이트
- `docs/blueprint/19_DEPLOYMENT.md` — staging Lighthouse 임계
- `.lighthouse-reports/` — Lighthouse 결과 (gitignore)

## 확인 필요 사항

- [확인 필요] 현재 vitest PASS 수 — README 153 PASS 는 2026-05-23 R29.5 시점. R30~R41 동안 추가된 ~30+ 테스트 반영 시 PASS 수 갱신 필요 (실측 `npm test` 실행 필요).
- [확인 필요] `playwright.config.ts` 의 정확한 project 매트릭스 — README 는 "auth+owner+viewer+operator+mobile-owner" 5 명시.
- [확인 필요] `vitest.config.ts` 존재 여부 + 설정 — Glob 결과 미확인.
- [확인 필요] Lighthouse 임계값 정확히 (Performance 0.85 / Best Practice 1.0 / SEO 1.0 등) — `lighthouse-prod.yml` 또는 `.lighthouse-reports/budget.json` 확인 필요.
- [추정] FE 컴포넌트 단위 0건 — Glob `src/**/*.test.tsx` 검증 필요.
