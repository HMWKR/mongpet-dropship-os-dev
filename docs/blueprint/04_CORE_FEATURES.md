# 04. 핵심 기능

## 모듈 — 페이지 — API — 우선순위 매트릭스

CLAUDE.md "핵심 모듈 5" + 실측 32 페이지 + 26 라우트 + 18 결정 lock 기반.

우선순위 정의:
- **P0 (Must, MVP 필수)** — PRD §16 Multi-Turn 1~3 (scaffold·Sourcing·Connector) 의 직접 산출
- **P1 (Should, MVP 후반)** — PRD §16 Turn 4~6 (Creative·Guardrail·Performance Loop)
- **P2 (Could, MVP 외)** — R10~R20 라운드 신규 (ads-spy·image-search·CLIP·tag·comment·notification 등 운영 편의)
- **P3 (Won't, MVP 명시 제외)** — petshop 게시 결정 자동화 / 고객 개인정보 / live 도매 자동 전환

---

## 모듈 A. Sourcing Intelligence

| 기능 | 페이지 | API | 훅 | 우선 | 상태 |
|---|---|---|---|:-:|:-:|
| 소싱 run 시작/목록 | `/sourcing` | `POST/GET /api/sourcing*` | `use-sourcing` | P0 | ✅ R29.5 138ms 비동기 처리 패턴 적용 |
| 소싱 run 상세 | `/sourcing/[id]` | `GET /api/sourcing/:id` | `use-sourcing` | P0 | ✅ |
| 소싱 요청 (Request) 목록 | `/sourcing-requests` | `GET /api/sourcing-requests` | `use-sourcing-requests` | P2 (R14) | ✅ |
| 소싱 요청 생성 | `/sourcing-requests/new` | `POST /api/sourcing-requests` | `use-sourcing-requests` | P2 | ✅ |
| 소싱 요청 상세 | `/sourcing-requests/[id]` | `GET /api/sourcing-requests/:id` | `use-sourcing-requests` | P2 | ✅ |
| 후보 목록 + 16 필터 + CSV 19열 | `/candidates` | `GET /api/candidates` | `use-candidates` | P0 | ✅ R37 필터바·CSV |
| 후보 상세 | `/candidates/[id]` | `GET /api/candidates/:id` | `use-candidates` | P0 | ✅ |
| 후보 비교 (최대 3건) | `/candidates` 모달 | (FE only) | `use-candidates` | P1 | ✅ |
| Winning 후보 | `/candidates/winning` | `GET /api/candidates?winning=true` [추정] | `use-winning-candidates` | P2 | ✅ |
| 후보 태그 | `/candidates/[id]` | `GET/POST/DELETE /api/candidates/:id/tags` | `use-candidate-tags` | P2 (R17) | ✅ |
| 후보 코멘트 | `/candidates/[id]` | `GET/POST /api/candidates/:id/comments` [추정 endpoint] | `use-candidate-comments` | P2 (R17) | ✅ |
| 후보 ranking history | `/candidates/[id]` | `GET /api/candidates/:id/ranking-history` [추정] | `use-ranking-history` | P2 (R15) | ✅ |
| Wholesale directory 관리 | `/wholesale-directory` | `GET/POST/PATCH/DELETE /api/wholesale-directory` | `use-wholesale-directory` | P2 (R10) | ✅ |
| Supplier size mappings | `/supplier-size-mappings` | `GET/POST/PATCH /api/supplier-size-mappings` | `use-supplier-size-mappings` | P2 | ✅ |

**18 결정 lock 적용**:
- 1차 카테고리: 펫 종합 10 카테고리 (R37 SSoT `shared/types/connector-contract.ts:ProductKindCode`)
- 1차 도매 소스: 도매매/오너클랜 (온채널 후순위)
- 도매 API: MVP=mock, live 전환은 사람이 mode 토글

---

## 모듈 B. Creative Growth Studio

| 기능 | 페이지 | API | 훅 | 우선 | 상태 |
|---|---|---|---|:-:|:-:|
| Brief 작성/목록 | `/creative` | `GET/POST /api/creative/briefs` [추정] | `use-creative` | P1 | ✅ |
| Brief → Creative 자산 생성 | `/creative/[id]` | `POST /api/creative/generate` [추정] | `use-creative` | P1 | ✅ |
| 자산 종류: carousel/feed-ad/fitting-card/threads/blog/motion-reel | (자산별 dialog) | — | — | P1 | ✅ [추정] |
| Brand Guides 목록 | `/brand-guides` | `GET /api/creative/brand-guides` | `use-brand-guides` | P1 | ✅ |
| Brand Guide 생성 | `/brand-guides/new` | `POST /api/creative/brand-guides` | `use-brand-guides` | P1 | ✅ |
| Brand Guide 상세/수정 | `/brand-guides/[id]` | `GET/PATCH/DELETE /api/creative/brand-guides/:id` | `use-brand-guides` | P1 | ✅ |
| Creative Experiment (A/B) | `/creative-experiments` | `GET/POST/PATCH /api/creative/experiments` | `use-creative-experiments` | P1 | ✅ |
| Creative Finder (외부 자산 검색) | candidate 모달 | `POST /api/creative/finder` | `use-creative-finder` | P2 (R12) | ✅ |
| Cost Logs (자산별 비용) | `/cost-logs` | `GET /api/creative/costs` | `use-cost-logs` | P1 | ✅ |
| Approval Queue | `/approval` | `GET/PATCH /api/creative/approval-queue` [추정] | (use-creative 내부) | P1 | ✅ |
| Posts (스케줄/발행) | `/posts` | `GET/PATCH/POST /api/creative/posts` | `use-creative-posts` | P1 | ✅ |
| Channel Accounts (SNS 연동) | `/channel-accounts` | `GET/POST/DELETE /api/channel-accounts` | `use-channel-accounts` | P1 | ✅ |
| Image Search (CLIP 유사) | `/image-search` | `POST /api/images/search` | `use-image-search` | P2 (R11) | ✅ pgvector 512차원 |

**18 결정 lock 적용**:
- 모든 AI 착용/피팅/생성 이미지 표시 의무 (AI Disclosure Guardrail)
- 초기 발행: MVP 수동 Export → 이후 Instagram/Threads API 자동화
- 1순위 KPI = AI 피팅 시작률

---

## 모듈 C. Guardrail Center (5종)

Brief/Asset/Sourcing pipeline 안에 통합되어 자동 실행. 별도 페이지보다는 모달·배지·검수 큐로 표출.

| Guard | 트리거 | 모델 | 우선 |
|---|---|---|:-:|
| Product Truth | 자산 생성 후 + ProductDraft 직전 | `ProductTruthCheck`, `GuardResult` | P1 |
| AI Disclosure | 모든 AI 이미지 자산 | `CreativeComplianceCheck`, `GuardResult` | P1 |
| Claim Risk | 자산 텍스트 / Brief | `CreativeComplianceCheck`, `GuardResult` | P1 |
| SKU Ad Eligibility | 후보 status 변경 + 발행 직전 | `SkuAdEligibility` | P1 |
| UGC Consent | UGC 자산 사용 직전 | `UgcUsageConsent` | P1 |

추가 권리 검수 (P2, R18 신규):
| 기능 | 페이지 | API | 훅 |
|---|---|---|---|
| Rights Review 큐 | `/rights-review` | `GET/PATCH /api/rights/review` | `use-rights-review` |
| Rights Evidence | (rights-review 내부) | `GET/POST/PATCH /api/rights-evidence` | `use-rights-evidence` |
| UGC Consents | `/ugc-consents` | `GET/POST/PATCH /api/ugc-usage-consents` | `use-ugc-consents` |
| Watermark Detect | (후보·자산 자동) | `POST/GET /api/watermark` | `use-watermark-detect` |

**18 결정 lock 적용**:
- 권리 불명확 SKU 광고 금지
- QA override: Owner/Admin만 + 사유 + Audit Log 필수

---

## 모듈 D. MongPet Connector

| 기능 | 페이지 | API | 우선 | 상태 |
|---|---|---|:-:|:-:|
| Connector 상태 + Job 이력 | `/connector` | `GET /api/connectors`, `GET /api/export/jobs` | P0 | ✅ |
| Dry-run | `/connector` 액션 | `POST /api/export/mongpet/dry-run` | P0 | ✅ |
| Create Draft | `/connector` 액션 | `POST /api/export/mongpet/create-draft` | P0 | ✅ |
| Read-only product pull | (백그라운드) | `GET /api/connector/products` (petshop) | P1 | ✅ |
| Metrics pull (Performance Loop 입력) | (cron) | `GET /api/connector/products/metrics/*` (petshop) | P1 | ✅ |

**petshop 계약**:
- schemaVersion `2026-06-15` (deprecated `2026-05-22` 30일 윈도우 병행, D+30=2026-07-15 차단)
- HMAC-SHA256 6 헤더: `Authorization` / `X-MongPet-Source` / `X-MongPet-Idempotency-Key` / `X-MongPet-Schema-Version` / `X-MongPet-Timestamp` / `X-MongPet-Signature`
- canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` hex

**18 결정 lock 적용**:
- Dry-run + Product Draft 먼저 확정 (게시 X)
- petshop Production DB 직접 결합 0

---

## 모듈 E. Performance Loop

| 기능 | 페이지 | API | 훅 | 우선 |
|---|---|---|---|:-:|
| Performance overview | `/performance` | `GET /api/performance` | `use-performance` | P1 |
| Analytics dashboard | `/analytics` | `GET /api/analytics` | `use-analytics` | P1 |
| Hypothesis 검증 | `/analytics` 카드 | `POST /api/analytics/hypothesis` [추정] | `use-hypothesis-validation` | P2 |
| Ads Spy 외부 광고 | `/ads-spy` | `GET /api/ads-spy` | `use-ads-spy` | P2 (R13) |
| Ads Spy 상세 + Engagement | `/ads-spy/[id]` | `GET /api/ads-spy/:id`, `GET /api/ads-spy/:id/engagement` | `use-engagement-history` | P2 | 
| Notification Rules | `/notification-rules` | `GET/POST/PATCH/DELETE /api/notifications/rules` | `use-notification-rules` | P2 |
| Audit Logs | `/audit-logs` | `GET /api/audit-logs` | `use-audit-logs` | P0 (CLAUDE.md QA override 의무) |
| Admin metrics ingest | (내부 cron) | `POST /api/admin/metrics/ingest` [추정] | — | P2 |

---

## 공통 기능 (인증·플랫폼)

| 기능 | 페이지 | API | 훅 | 우선 |
|---|---|---|---|:-:|
| 로그인 | `/login` | `POST /api/auth/login` | `use-auth` | P0 |
| (첫 호출) 회원가입 → OWNER 자동 부여 | (curl/스크립트) | `POST /api/auth/register` | — | P0 |
| Token refresh (15분/30일 회전) | (자동) | `POST /api/auth/refresh` [추정] | `use-auth` | P0 |
| 로그아웃 | top-bar | `POST /api/auth/logout` [추정] | `use-auth` | P0 |
| 대시보드 (8 카드, hasRole 조건) | `/` | (집계 호출) | (다중 훅) | P0 |
| Audit Log 자동 기록 | (모든 mutation) | (서버 내부) | — | P0 |

---

## 기능별 구현 여부 요약

| 우선 | 기능 수 | 구현 완료 | 비고 |
|:-:|:-:|:-:|---|
| P0 | 10 (소싱/후보/Connector/인증/Audit) | ✅ 10/10 | MVP Turn 1~3 완료 |
| P1 | 15 (Creative/Brand Guide/Posts/Performance/Guardrail) | ✅ 14/15 | Approval Queue 일부 추정 |
| P2 | 15 (R10~R20 R29.5 신규) | ✅ 14/15 | R32~R41 보강 라운드 누적 |
| P3 | (Won't) | — | 게시 자동 / 고객 PII / live 도매 자동 — 의도적 미구현 |

총 ~40 기능 / 32 페이지 / 26 라우트 / 30 훅 / 50 모델 매핑.

---

## 필수 기능 vs 선택 기능

### 필수 (Must, 빠지면 MVP 의미 없음)

- 로그인 + RBAC
- Sourcing run + 후보 검수 + 결정
- Connector dry-run / create-draft (petshop ProductDraft 까지)
- Audit Log 자동 기록

### 선택 (Should/Could, MVP 후 단계)

- Creative 6 종 자산 생성
- Guardrail 5종 자동 검수
- Performance Loop metrics pull
- Ads Spy / Image Search / 태그 / 코멘트 / 알림 룰 / Watermark 자동 감지

### 의도적 제외 (Won't)

- petshop 게시 자동화 (게시 결정권 petshop 운영자 유지)
- 고객 개인정보 저장
- 실제 도매 API live 자동 전환
- AI 표시 없는 AI 이미지 게시

---

## 관련 파일

- `CLAUDE.md` — 핵심 모듈 5 + 금지사항 + 18 결정 lock
- `docs/cig-os-prd.md` — PRD §1.1 (모듈), §15 (API 3군), §16 (Multi-Turn), §18 (결정 lock)
- `package.json` — 의존성·스크립트
- `prisma/schema.prisma` — 50 모델
- `server/src/routes/*.ts` — 26 라우트
- `src/app/(protected)/**/page.tsx` — 32 페이지
- `src/hooks/use-*.ts` — 30 훅
- `docs/blueprint/05_USER_FLOW.md` — 기능 흐름
- `docs/blueprint/06_SCREEN_STRUCTURE.md` — 페이지별 UI·연결기능
- `docs/blueprint/21_MVP_SCOPE.md` — MVP 6 Turn 정확 범위

## 확인 필요 사항

- [확인 필요] Approval Queue 의 endpoint 정확 경로 (`/api/creative/approval-queue` 또는 `/api/approvals`) — `creative.ts` 라우트 내부 확인.
- [확인 필요] Winning 후보의 정확한 필터 조건 — `/api/candidates?winning=true` 인지 별도 endpoint 인지.
- [확인 필요] `/admin/metrics/ingest` 의 정확한 사용처 — internal cron 인지 외부 ingestion 인지.
- [추정] Brand Guide 의 OPERATOR 작성 권한 — 일반적으로 ADMIN 이상으로 추정되나 라우트 가드 확인 필요.
- [추정] Approval override 의 Audit Log 자동 기록 — CLAUDE.md "QA override: Owner/Admin만 + 사유 + Audit Log 필수" 명시 기반 추정.
