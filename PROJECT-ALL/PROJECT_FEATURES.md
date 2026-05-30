# PROJECT_FEATURES — MongPet CIG OS 기능 전수 카탈로그

> `PROJECT-ALL/` 3부작 중 ②. 5 모듈 × 기능별 전수 (설명·화면·API·훅·구현·우선순위).
> 프로젝트 정체성은 [①](./PROJECT_WHAT.md), 페이지별 상세는 [③](./PROJECT_PAGES.md).

---

## 우선순위 정의

| 등급 | 의미 |
|---|---|
| **P0** | MVP 필수 (PRD §16 Turn 1~3) |
| **P1** | MVP 후반 (Turn 4~6) |
| **P2** | R10~R20 신규 (운영 편의·확장) |
| **P3** | 의도적 미구현 (Won't) |

구현 상태: ✅ 완료 / ⏳ 부분 / ❌ 미구현

---

## 모듈 A. Sourcing Intelligence

도매 상품 수집 → 평가 → 후보 승인.

| 기능 | 설명 | 화면 | API | 훅 | 우선 | 상태 |
|---|---|---|---|---|:-:|:-:|
| 소싱 run 시작 | 도매 어댑터 호출 → SKU 수집 (138ms 비동기) | `/sourcing` | `POST /api/sourcing-runs` | use-sourcing | P0 | ✅ |
| 소싱 run 목록 | 7 필터 + 6 정렬 + 카테고리 그룹 (R37) | `/sourcing` | `GET /api/sourcing-runs` | use-sourcing | P0 | ✅ |
| 소싱 run 상세 | status·candidates·log | `/sourcing/[id]` | `GET /api/sourcing-runs/:id` | use-sourcing | P0 | ✅ |
| 소싱 run 삭제 | 단건 인라인 확인 (APPROVER) | `/sourcing` | `DELETE /api/sourcing-runs/:id` | use-sourcing | P0 | ✅ |
| Opportunity Score | 트렌드×수요×경쟁×마진 종합 점수 | 후보 카드/상세 | (run 내부) | — | P0 | ✅ |
| Risk Signal | IP/Claim/Compliance/Market 감지 | 후보 상세 | (run 내부) | — | P0 | ✅ |
| Custom 소싱 요청 | 도매 미입고 신상품 견적 요청 (24~48h) | `/sourcing-requests` (+new/[id]) | `GET/POST/PATCH /api/sourcing-requests` | use-sourcing-requests | P2 (R14) | ✅ |
| 후보 목록 + 16 필터 | status/category/species/score/risk/rights/tag/margin/saturation 등 | `/candidates` | `GET /api/candidates` | use-candidates | P0 | ✅ |
| 후보 CSV export | 19열 UTF-8+BOM (ko-KR) | `/candidates` | (FE) | use-candidates | P1 | ✅ |
| 후보 상세 | 20+ 컴포넌트 종합 (마진/경쟁/포화/AI점수/랭킹) | `/candidates/[id]` | `GET /api/candidates/:id` | use-candidates | P0 | ✅ |
| 후보 결정 | Approve/Reject/Review + AuditLog | `/candidates` | `PATCH /api/candidates/:id` | use-candidates | P0 | ✅ |
| 후보 비교 | 최대 3건 모달 | `/candidates` | (FE) | use-candidates | P1 | ✅ |
| Winning 큐 | AI 성공 80+ + 신상/틈새 + 권리 CLEAR | `/candidates/winning` | `GET /api/candidates?winning` | use-winning-candidates | P2 | ✅ |
| 후보 태그 | 부여/해제 + 태그 CRUD | `/candidates/[id]` | `/api/candidate-tags` + `/candidates/:id/tags` | use-candidate-tags | P2 (R17) | ✅ |
| 후보 코멘트 | 협업 스레드 | `/candidates/[id]` | `/api/candidates/:id/comments` [추정] | use-candidate-comments | P2 (R17) | ✅ |
| 랭킹 히스토리 | 점수 시계열 차트 | `/candidates/[id]` | `/api/candidates/:id/ranking-history` [추정] | use-ranking-history | P2 (R15) | ✅ |
| 대체 공급자 검색 | 동일 상품 다른 도매처 | `/candidates/[id]` 모달 | (image-search 연계) | use-image-search | P2 | ✅ |
| 마진 시뮬레이션 | 판가/수수료/배송 → 순익 | `/candidates/[id]` | (FE) | — | P1 | ✅ |
| 도매 디렉토리 | 800+ 도매처 검색 (셀러나우 벤치마크) | `/wholesale-directory` | `GET/POST /api/wholesale-directory` | use-wholesale-directory | P2 (R10) | ✅ |
| 사이즈 매핑 | 도매처 사이즈 → 표준 정합 | `/supplier-size-mappings` | `/api/supplier-size-mappings` | use-supplier-size-mappings | P2 (R30) | ✅ |

**18 lock**: 펫 종합 10 카테고리 / 도매꾹·OWNERCLAN 1차 / MVP=mock.

---

## 모듈 B. Creative Growth Studio

승인 상품 → Brief → 6종 자산 → 검수 → 발행.

| 기능 | 설명 | 화면 | API | 훅 | 우선 | 상태 |
|---|---|---|---|---|:-:|:-:|
| Brief 작성/목록 | tone/style/constraints | `/creative` | `GET/POST /api/creative/briefs` | use-creative | P1 | ✅ |
| 자산 생성 | 6종(carousel/feed-ad/fitting-card/threads/blog/motion-reel) | `/creative/[id]` | `POST /api/creative/generate` | use-creative | P1 | ✅ |
| 자산 QA | Guardrail 5종 통합 실행 | `/creative/[id]` | `POST /api/creative/assets/:id/qa` | use-creative | P1 | ✅ |
| Brand Guide CRUD | 색상 팔레트/폰트/톤·매너 | `/brand-guides` (+new/[id]) | `/api/creative/brand-guides` | use-brand-guides | P1 | ✅ |
| A/B 실험 | variants 비교 | `/creative-experiments` | `/api/creative/experiments` | use-creative-experiments | P1 | ✅ |
| Creative Finder | Minea 풍 AI 영감 추천 | 후보 모달 | `POST /api/admin/creative-finder/recommend` | use-creative-finder | P2 (R23) | ✅ |
| Cost Log | 자산별 비용 + 집계 | `/cost-logs` | `GET /api/creative/cost-logs` | use-cost-logs | P1 | ✅ |
| Approval Queue | 일반 승인 + override(APPROVER) | `/approval` | `/api/creative/approval-queue` [추정] | use-creative | P1 | ✅ |
| 발행 (Posts) | schedule/publish + metrics | `/posts` | `/api/creative/posts` | use-creative-posts | P1 | ✅ |
| 채널 계정 연동 | IG/Threads/TikTok/FB/PIN (credentials 마스킹) | `/channel-accounts` | `/api/channel-accounts` | use-channel-accounts | P1 | ✅ |
| 이미지 검색 (CLIP) | 이미지 → 유사 후보·광고 (pgvector 512차원) | `/image-search` | `POST /api/admin/image-search` | use-image-search | P2 (R11) | ✅ |
| 채널 변형 편집 | petshop 채널별 변형 | `/candidates/[id]` | (connector 연계) | — | P2 | ✅ |

**18 lock**: 모든 AI 이미지 표시 의무 / MVP 수동 Export → SNS API / 1순위 KPI=AI 피팅 시작률.

---

## 모듈 C. Guardrail Center (5종)

자산·후보 파이프라인에 통합되어 자동 실행.

| Guard | 트리거 | 모델 | 우선 | 상태 |
|---|---|---|:-:|:-:|
| **Product Truth** | 자산 생성 후 + ProductDraft 직전 | ProductTruthCheck, GuardResult | P1 | ✅ |
| **AI Disclosure** | 모든 AI 이미지 자산 | CreativeComplianceCheck, GuardResult | P1 | ✅ |
| **Claim Risk** | 자산 텍스트 / Brief | CreativeComplianceCheck, GuardResult | P1 | ✅ |
| **SKU Ad Eligibility** | 후보 status 변경 + 발행 직전 | SkuAdEligibility | P1 | ✅ |
| **UGC Consent** | UGC 자산 사용 직전 | UgcUsageConsent | P1 | ✅ |

추가 권리 검수 (R18 신규, P2):
| 기능 | 화면 | API | 훅 |
|---|---|---|---|
| 권리 검수 큐 (APPROVER) | `/rights-review` | `/api/admin/rights-review` | use-rights-review |
| 권리 증빙 archive | `/rights-review` | `/api/admin/rights-evidence` (+presign) | use-rights-evidence |
| UGC 동의 관리 | `/ugc-consents` | `/api/ugc-usage-consents` | use-ugc-consents |
| 워터마크 자동 감지 | (후보 자동) | `/api/admin/watermark-detect` | use-watermark-detect |

**18 lock**: 권리 불명확 SKU 광고 금지 / QA override Owner·Admin만 + 사유 + Audit Log.

---

## 모듈 D. MongPet Connector

petshop 과 Draft/read-only/metrics 연결.

| 기능 | 설명 | 화면 | API | 우선 | 상태 |
|---|---|---|---|:-:|:-:|
| Dry-run | petshop 측 검증 (권리/카테고리/스키마) | `/connector` | `POST /api/export/mongpet/dry-run` | P0 | ✅ |
| Create Draft | petshop ProductDraft 생성 (게시 X) | `/connector` | `POST /api/export/mongpet/create-draft` | P0 | ✅ |
| Job 이력 | export 작업 상태 추적 | `/connector` | `GET /api/export/jobs` | P0 | ✅ |
| Read-only pull | petshop 게시 상품 조회 | (백그라운드) | `GET /api/connector/products` (petshop) | P1 | ✅ |
| Metrics pull | 성과 데이터 (Performance 입력) | (cron) | `GET /api/connector/products/metrics/*` | P1 | ✅ |

**계약**: schemaVersion `2026-06-15` (deprecated `2026-05-22` D+30=2026-07-15 차단) / HMAC 6헤더 / 외부 승인 ≠ 게시.

---

## 모듈 E. Performance Loop

성과 수집 → 점수 재학습.

| 기능 | 설명 | 화면 | API | 훅 | 우선 | 상태 |
|---|---|---|---|---|:-:|:-:|
| 성과 overview | metrics 종합 + sync | `/performance` | `GET /api/performance` | use-performance | P1 | ✅ |
| KPI 대시보드 | AI 피팅 시작률(1순위)·매출·반품 | `/analytics` | `/api/analytics/kpi-summary` | use-analytics | P1 | ✅ |
| 퍼널 분석 | sourcing→approved→export→post→sale | `/analytics` | `/api/analytics/funnel` | use-analytics | P1 | ✅ |
| 카테고리 비교 | 카테고리별 ROAS | `/analytics` | `/api/analytics/category-comparison` | use-analytics | P1 | ✅ |
| 결정 분포 | APPROVE/REJECT/REVIEW 도넛 | `/analytics` | (analytics) | use-analytics | P1 | ✅ |
| 가설 검증 | ad_spend/purchases → 통계 | `/analytics` | `/api/analytics/hypothesis` [추정] | use-hypothesis-validation | P2 (R21) | ✅ |
| 광고 인사이트 (Ads Spy) | 외부 광고 + AI Score (DropiSpy/Minea) | `/ads-spy` (+[id]) | `/api/admin/ads-spy` | use-ads-spy | P2 (R13) | ✅ |
| 영감 매핑 | 광고 → AdInspiration | `/ads-spy/[id]` | `POST /api/admin/ads-spy/:id/inspire` | use-ads-spy | P2 | ✅ |
| engagement 시계열 | 광고 참여도 추이 | `/ads-spy/[id]` | `/api/admin/ads-spy/:id/engagement-history` [추정] | use-engagement-history | P2 | ✅ |
| 엄선 큐 | AdScore 90+ + isNewEntry | `/ads-spy?handPicked=true` | `/api/admin/ads-spy` | use-ads-spy | P2 (R19) | ✅ |
| Metrics ingest | 외부 push (HMAC, JWT X, batch 100) | (내부) | `POST /api/admin/metrics/ingest` | — | P2 (R22) | ✅ |
| ETL 스케줄러 | 4 cron (price-sync/ranking/deadline/metrics-pull) | (cron) | (node-cron) | — | P2 (R23) | ✅ |

---

## 공통 기능 (인증·플랫폼)

| 기능 | 설명 | 화면 | API | 훅 | 우선 | 상태 |
|---|---|---|---|---|:-:|:-:|
| 로그인 | scrypt + JWT cookie | `/login` | `POST /api/auth/login` | use-auth | P0 | ✅ |
| 회원가입 | 첫 호출 OWNER 자동, 이후 APPROVER | (curl/스크립트) | `POST /api/auth/register` | — | P0 | ✅ |
| Token refresh | access 15분 + refresh 30일 회전 + REVOKED 탈취 감지 | (자동) | `POST /api/auth/refresh` | use-auth | P0 | ✅ |
| 로그아웃 | cookie clear | top-bar | `POST /api/auth/logout` [추정] | use-auth | P0 | ✅ |
| 대시보드 | 8 모듈 카드 (audit-logs RBAC) | `/` | (다중) | useMe | P0 | ✅ |
| Audit Log | 모든 mutation 자동 기록 | `/audit-logs` | `GET /api/admin/audit-logs` | use-audit-logs | P0 | ✅ |
| 알림 규칙 | EMAIL/SLACK/WEBHOOK 트리거 | `/notification-rules` | `/api/notification-rules` | use-notification-rules | P2 | ✅ |
| 테마 토글 | 라이트/다크 (localStorage) | top-bar | (FE) | — | P1 | ✅ |
| 401 silent refresh | mutex 동시 다중 401 1회 처리 | (자동) | (api.ts) | — | P0 | ✅ |
| 헬스체크 | /health(liveness) + /healthz(DB 5테이블 + cron 4) | — | `/health` `/healthz` | — | P0 | ✅ |

---

## 구현 상태 종합

| 우선 | 기능 수 | 완료 | 비고 |
|:-:|:-:|:-:|---|
| P0 | ~12 (소싱/후보/Connector/인증/Audit) | ✅ | MVP Turn 1~3 |
| P1 | ~20 (Creative/Guardrail/Performance/Brand) | ✅ | MVP Turn 4~6 |
| P2 | ~20 (R10~R30 신규) | ✅ | 운영 편의·확장 |
| P3 | (Won't) | — | 게시 자동 / 고객 PII / live 도매 자동 |

총 ~50 기능 매핑: 51 모델 · 26 라우트 · 32 페이지 · 30 훅.

---

## P3 — 의도적 미구현 (Won't)

- petshop 게시 자동화 (게시 결정권 petshop 운영자 유지)
- 고객 개인정보 저장 (petshop 책임)
- 실제 도매 API live 자동 전환 (약관·rate-limit 검증 후 수동)
- AI 표시 없는 AI 이미지 게시
- 권리 불명확 SKU 광고

---

## 관련 파일

- `PROJECT-ALL/PROJECT_WHAT.md` — ① 정체성·파이프라인·UI/UX
- `PROJECT-ALL/PROJECT_PAGES.md` — ③ 32 페이지 상세 기능
- `docs/blueprint/04_CORE_FEATURES.md` — 기능 매트릭스 심화
- `docs/blueprint/13_API_STRUCTURE.md` — 26 라우트 endpoint
- `docs/blueprint/12_DATABASE_SCHEMA.md` — 51 모델
- `docs/blueprint/11_COMPONENTS_AND_MODULES.md` — 30 훅 + 50 컴포넌트
- `docs/cig-os-prd.md` §1·§15·§16·§18
- `CLAUDE.md` — 핵심 모듈 5 + 18 결정 lock

## 확인 필요 사항

- [확인 필요] 일부 endpoint 정확 path (`approval-queue` / `comments` / `hypothesis` / `winning`) — 라우트 내부 확인.
- [확인 필요] 기능별 정확한 권한 등급 — `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` 매트릭스 교차.
- [추정] 기능 수 ~50 은 페이지·라우트·훅 기반 집계 — 세부 sub-기능 포함 시 변동.
