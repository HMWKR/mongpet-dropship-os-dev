# 11. 컴포넌트 및 모듈

## 주요 컴포넌트 (~50)

### 1) Layout 셸 (6)

| 파일 | 역할 |
|---|---|
| `components/layout/protected-shell.tsx` | Sidebar + TopBar + main 래퍼 (`(protected)/layout.tsx` 사용) |
| `components/layout/protected-shell-skeleton.tsx` | 보호 라우트 로딩 스켈레톤 |
| `components/layout/sidebar.tsx` | 좌측 네비 — 6 그룹(워크플로우/AI·Spy/콘텐츠/데이터/운영/관리) + 모바일 accordion + RBAC 필터 + localStorage 영속 |
| `components/layout/top-bar.tsx` | 상단 바 (theme-toggle, 로그아웃, 워크스페이스) |
| `components/layout/theme-toggle.tsx` | 라이트/다크 토글 |
| `components/layout/auth-guard.tsx` | FE side 보호 가드 (cookie 부재 → /login) |

### 2) UI 디자인 시스템 (6)

| 파일 | 역할 |
|---|---|
| `components/ui/page-header.tsx` | 페이지 제목 + 설명 + 액션 표준 |
| `components/ui/status-badge.tsx` | 상태 배지 (enum 색상 매핑) |
| `components/ui/status-views.tsx` | 로딩/빈/에러 표준 뷰 (R41 SSoT, 6 페이지 공유) |
| `components/ui/pagination.tsx` | 페이지네이션 |
| `components/ui/dialog.tsx` | Radix Dialog 래퍼 |
| `components/ui/tooltip.tsx` | Radix Tooltip 래퍼 |

### 3) Candidates 도메인 (~20)

| 파일 | 역할 |
|---|---|
| `components/candidates/filter-bar.tsx` | 16 필터 + 정렬 + CSV export 19열 |
| `components/candidates/candidate-card.tsx` | 모바일 카드 뷰 (md<) |
| `components/candidates/comparison-panel.tsx` | 최대 3 후보 비교 모달 |
| `components/candidates/comment-thread.tsx` | 후보 코멘트 스레드 (R17) |
| `components/candidates/tag-chips.tsx` | 태그 칩 |
| `components/candidates/tag-editor.tsx` | 태그 부여/해제 |
| `components/candidates/classification-badge.tsx` | 카테고리/species 배지 (R41) |
| `components/candidates/image-rights-badge.tsx` | 권리 상태 배지 (CLEAR/UNCLEAR/UNKNOWN) |
| `components/candidates/watermark-overlay.tsx` | 워터마크 시각 오버레이 |
| `components/candidates/watermark-panel.tsx` | 워터마크 감지 패널 |
| `components/candidates/ranking-history-chart.tsx` | 점수 시계열 |
| `components/candidates/competition-price-chart.tsx` | 경쟁 시세 |
| `components/candidates/keyword-volume-chart.tsx` | 키워드 검색량 |
| `components/candidates/saturation-gauge.tsx` | 시장 포화도 |
| `components/candidates/ai-success-gauge.tsx` | AI 성공 점수 (R16-3) |
| `components/candidates/seasonality-indicator.tsx` | 계절성 |
| `components/candidates/supplier-meta-panel.tsx` | 공급자 메타 |
| `components/candidates/margin-simulator.tsx` | 마진 시뮬레이션 |
| `components/candidates/alternative-suppliers-modal.tsx` | 대체 공급자 |
| `components/candidates/creative-finder-modal.tsx` | Minea 풍 AI Creative Finder (R23-3) |
| `components/candidates/channel-variants-editor.tsx` | petshop 채널 변형 |
| `components/candidate/size-chart-editor.tsx` | 사이즈 차트 (별 폴더, R30 연계) |

### 4) Sourcing (1)

| `components/sourcing/filter-bar.tsx` | Sourcing run 7 필터 + 6 정렬 + 카테고리 그룹핑 (R37 Phase B) |

### 5) Creative (2)

| 파일 | 역할 |
|---|---|
| `components/creative/creative-content-preview.tsx` | Brief → Asset 미리보기 |
| `components/creative/brand-guide-form.tsx` | 브랜드 가이드 폼 (색상/폰트/톤) |

### 6) Analytics (6)

| 파일 | 역할 |
|---|---|
| `components/analytics/kpi-card.tsx` | KPI 카드 (수치 + 트렌드) |
| `components/analytics/funnel-chart.tsx` | 퍼널 차트 |
| `components/analytics/category-comparison.tsx` | 카테고리별 비교 |
| `components/analytics/decision-donut.tsx` | 결정 분포 도넛 |
| `components/analytics/time-series-placeholder.tsx` | 시계열 placeholder |
| `components/analytics/hypothesis-card.tsx` | 가설 검증 카드 (R21-4) |

### 7) Ads-Spy (3)

| 파일 | 역할 |
|---|---|
| `components/ads-spy/ad-score-gauge.tsx` | AI Score 게이지 |
| `components/ads-spy/engagement-history-chart.tsx` | engagement 시계열 |
| `components/ads-spy/inspire-modal.tsx` | 영감 매핑 모달 |

### 8~10) 기타 (6)

| 파일 | 역할 |
|---|---|
| `components/image-search/dropzone.tsx` | 이미지 업로드 (5MB multipart) |
| `components/notification-rules/rule-form.tsx` | 알림 규칙 폼 |
| `components/rights-review/queue-list.tsx` | 권리 검수 큐 |
| `components/rights-review/batch-approve-modal.tsx` | 일괄 승인 (APPROVER) |
| `components/rights-review/rights-evidence-list.tsx` | 증빙 자료 목록 |
| `components/rights-review/rights-evidence-form.tsx` | 증빙 업로드 폼 (Supabase Presigned URL) |

---

## 주요 모듈 (server/src/lib/, 60+ 파일)

### Connector
- `mongpet-connector.ts` — petshop HMAC 6헤더 클라이언트

### Wholesale (`wholesale/`)
- `base-adapter.ts` — 추상 베이스 + Circuit Breaker (5분 3실패 / 30분 OPEN)
- `mock.ts`, `domeggook.ts` (R41 100% 정합), `ownerclan.ts` (R41 species 100%)
- `multi-supplier.ts` — 다중 어댑터 통합 + dedupe
- `factory.ts` — env 기반 어댑터 선택
- `wholesale-adapter.ts` (별도, 정리 의제)
- `wholesale-directory-seed.ts` — 800+ 도매처 시드

### Scoring / AI
- `opportunity-score.ts` — 트렌드 × 수요 × 경쟁 × 마진
- `ai-success/candidate-score.ts` — AI 성공 점수 (R16-3)
- `analytics/hypothesis-queries.ts` — 가설 검증 쿼리

### CV (`cv/`)
- `clip.ts` — CLIP 임베딩 512차원 (pgvector)
- `auto-index.ts` — sourcing 직후 자동 인덱싱 (`AUTO_INDEX_EMBEDDINGS=true`)
- `watermark-auto-detect.ts` — 워터마크 자동 감지
- `watermark-factory.ts`, `watermark-mock.ts`, `watermark-types.ts`
- `factory.ts`, `mock.ts`, `types.ts`

### Ads-Spy (`ads-spy/`)
- `dropispy.ts` — Facebook/Instagram
- `minea.ts` — Pinterest/TikTok
- `score.ts` — engagement → AI Score
- `mock.ts`, `types.ts`

### Creative
- `creative/build-channel-variants.ts`, `*-openai.ts`, `*-factory.ts`
- `creative-finder/match.ts`, `mock.ts`, `types.ts`
- `channel-variants/validate.ts`

### Guardrail
- `guardrail.ts` — 5종 통합 (Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent)

### Trends / Competition / Saturation
- `trends/naver-datalab.ts` (R11-4), `mock.ts`, `factory.ts`, `types.ts`
- `competition/mock.ts`, `types.ts`
- `saturation/naver-shopping.ts`, `mock.ts`, `factory.ts`, `index.ts`, `types.ts`

### Scheduler / Sync
- `scheduler/index.ts` — 4 cron 등록 (`registerAllSchedulers`, `isSchedulerEnabled`)
- `scheduler/node-cron-adapter.ts` — node-cron + graceful shutdown
- `sync/price-sync-scheduler.ts`, `sync/petshop-metrics-puller.ts`
- `candidate-ranking-scheduler.ts`, `sourcing-request-deadline-scheduler.ts`

### Auth / Prisma / Storage / Security
- `prisma.ts` — client 싱글톤
- `prisma-scoped.ts` — workspaceId 격리 (SEC-01)
- `auth-cookies.ts` — `__Host-cig_access` / `cig_access` 분기
- `refresh-token.ts` — 30일 회전 + REVOKED 탈취 감지
- `storage/presign.ts` — Supabase Storage Presigned URL
- `security/svg-sanitize.ts` — SVG XSS sanitize

---

## 30 React Query 훅 (`src/hooks/use-*.ts`)

| 그룹 | 훅 |
|---|---|
| 인증 (1) | use-auth |
| Sourcing (3) | use-sourcing, use-sourcing-requests, use-candidates |
| Candidate 보조 (4) | use-candidate-tags, use-candidate-comments, use-winning-candidates, use-ranking-history |
| Connector (1) | use-connector |
| Creative (5) | use-creative, use-creative-experiments, use-creative-finder, use-creative-posts, use-brand-guides |
| Channel / Cost (2) | use-channel-accounts, use-cost-logs |
| Ads-Spy (2) | use-ads-spy, use-engagement-history |
| Rights / UGC (4) | use-rights-review, use-rights-evidence, use-ugc-consents, use-watermark-detect |
| Image / Wholesale Dir (3) | use-image-search, use-wholesale-directory, use-supplier-size-mappings |
| Notification / Analytics / Audit (4) | use-notification-rules, use-analytics, use-hypothesis-validation, use-audit-logs |
| Performance (1) | use-performance |

상세 캐싱·invalidation: [`15_STATE_MANAGEMENT.md`](./15_STATE_MANAGEMENT.md).

---

## 주요 함수 / 엔트리포인트

| 함수 | 위치 | 책임 |
|---|---|---|
| `buildServer()` | `server/src/index.ts:122` | Fastify 인스턴스 구성 + 26 라우트 등록 (listen X) |
| `main()` | `server/src/index.ts:487` | listen + cron 등록 (production 진입점) |
| `resolveJwtSecret()` | `server/src/index.ts:70` | SEC-04 JWT_SECRET 게이트 |
| `buildCorsOriginChecker()` | `server/src/index.ts:90` | SEC-05 CORS allowlist |
| `accessCookieName()` | `server/src/lib/auth-cookies.ts` | `__Host-cig_access` / `cig_access` 분기 |
| `request()` | `src/lib/api.ts:124` | 401 silent refresh mutex + envelope 언래핑 |
| `performRefresh()` / `acquireRefresh()` | `src/lib/api.ts:83/100` | refresh mutex |
| `bailToLogin()` | `src/lib/api.ts:116` | hard navigation /login |
| `hasRole()` | `src/lib/auth.ts` | RBAC 체크 (FE 가드) |
| `Sidebar()` | `src/components/layout/sidebar.tsx:265` | 6 그룹 + accordion + RBAC 필터 |

---

## 컴포넌트 간 관계 (도메인 클러스터)

```
Candidate 도메인 (20+ 컴포넌트)
  ├─ filter-bar (16 필터) ──▶ candidate-card | desktop table
  │                              ├─ classification-badge / image-rights-badge / status-badge
  │                              ├─ ai-success-gauge / saturation-gauge / seasonality-indicator
  │                              └─ supplier-meta-panel / margin-simulator
  ├─ comparison-panel (최대 3) — 모달
  ├─ comment-thread / tag-chips / tag-editor
  ├─ watermark-overlay / watermark-panel
  ├─ ranking-history-chart / competition-price-chart / keyword-volume-chart
  ├─ alternative-suppliers-modal
  ├─ creative-finder-modal
  └─ channel-variants-editor (+ size-chart-editor)

Layout 셸
  protected-shell.tsx
    ├─ sidebar.tsx (6 그룹 + accordion + RBAC)
    ├─ top-bar.tsx (theme-toggle + logout)
    └─ main { children }
```

## 재사용 가능한 요소

| 요소 | 재사용처 |
|---|---|
| `Pagination` | candidates / audit-logs / posts / ads-spy / ... |
| `Dialog` | comparison-panel / inspire-modal / batch-approve-modal / alternative-suppliers-modal / creative-finder-modal |
| `StatusBadge` | 모든 status 표시 |
| `StatusViews` (loading/empty/error) | R41 SSoT — 6 페이지 공통 |
| `PageHeader` | 32 페이지 모두 |
| `Sidebar` 6 그룹 구조 | 페이지 추가 패턴 |
| `inputCls` SSoT | 모든 form 입력 (R41 도출) |
| `api` 객체 | 30 훅 모두 |

## 수정 시 주의사항

| 요소 | 주의 |
|---|---|
| Sidebar `GROUPS` | 그룹/항목 추가 시 mobile accordion localStorage key 호환 유지 |
| `inputCls` | R41 SSoT — 직접 className 작성 대신 SSoT 사용 |
| `api` 401 분기 | silent refresh exempt 경로 변경 시 `SILENT_REFRESH_EXEMPT` Set 동시 갱신 |
| `accessCookieName()` | NODE_ENV 분기 — middleware ↔ BE 동시 변경 |
| `mongpet-connector.ts` HMAC | 형식 변경 시 petshop 측 동시 변경 |
| 도매 어댑터 (`base-adapter.ts`) | 신규 어댑터 추가 시 Circuit Breaker 정책 준수 |
| Zod 스키마 | 변경 시 단위 테스트 + petshop 정합 검토 |
| `guardrail.ts` 5종 | 어느 하나 변경 시 affected 라우트 모두 회귀 |
| `scheduler/index.ts` | cron 추가 시 graceful shutdown + healthz jobs 동시 갱신 |

## 관련 파일

- `server/src/index.ts` — buildServer 모듈 등록
- `src/lib/api.ts` — fetch + silent refresh
- `src/components/layout/sidebar.tsx` — 메뉴 SSoT
- `prisma/schema.prisma` — 모델 SSoT
- `shared/types/connector-contract.ts` — 계약 SSoT
- `.claude/agents/*.md` — 28 페르소나
- `docs/blueprint/15_STATE_MANAGEMENT.md` — 훅 상태 패턴
- `docs/blueprint/13_API_STRUCTURE.md` — 라우트 endpoint

## 확인 필요 사항

- [확인 필요] `src/store/` 또는 `src/contexts/` 존재 — 본 문서는 useState/React Query 만 가정.
- [확인 필요] `wholesale-adapter.ts` 와 `wholesale/` 의 관계 (entry 중복 의제).
- [확인 필요] `cv/clip.ts` 의 OpenAI SDK 정확 여부 — 다른 임베딩 모델 가능성.
- [추정] R30 SupplierSizeMapping 라우트 — 본 문서는 추정.
- [추정] AdEngagementHistory 모델은 별 라우트 없이 ads-spy 응답으로 노출 — 확인 필요.
