# PROJECT_WHAT — MongPet CIG OS 는 무슨 프로젝트인가

> `PROJECT-ALL/` 3부작 중 ①. 이 문서 하나로 "무슨 프로젝트이며 어떻게 흐르는가"를 한 호흡에 이해한다.
> 더 깊은 영역별 상세는 `docs/blueprint/` 26 문서. 기능/페이지 상세는 같은 폴더 [②](./PROJECT_FEATURES.md) · [③](./PROJECT_PAGES.md).

---

## 1. 한 문장 정체성

**MongPet CIG OS (Commerce Intelligence & Growth OS)** — 도매 상품을 자동으로 **발견·평가·콘텐츠화**하고, 사람이 검수·승인한 뒤 **petshop(MongPet Select Production)** 에 ProductDraft 로 전달하고 성과를 받아 다시 점수에 반영하는 **내부 커머스 의사결정 + 성장 자동화 운영체제**.

## 2. 위상 — "보내는 쪽" 엔진

이 프로젝트는 **petshop 이 아니다.** petshop 은 실제 판매·발주·정산을 책임지는 별도 시스템이고, CIG OS 는 그 petshop 에 **상품 후보를 보내고(Connector) 성과를 받아오는(Performance Loop) "보내는 쪽" 엔진**이다.

```
[CIG OS (이 프로젝트)]                       [petshop = MongPet Select Production]
 Module A Sourcing  ──dry-run/create-draft──▶  Import Gateway → ProductDraft → 게시
 MongPet Connector  ◀──read-only/metrics─────  Connector Read API
 Module B Creative  (게시 상품 + AI 피팅 IP로 콘텐츠 생성)
 Performance Loop   (성과 수집 → Sourcing 점수 피드백)
```

**불변 원칙**: 두 시스템은 **DB 직접 결합 0**. HTTP API + ProductDraft + read-only + 집계 metrics 로만 연결. **외부 승인 ≠ MongPet 게시** — CIG OS 는 후보를 *제안*만, 게시 결정권은 petshop 운영자.

## 3. 핵심 모듈 5

| 모듈 | 역할 |
|---|---|
| **A. Sourcing Intelligence** | 도매 상품 수집, 시장조사, 마진 계산, 리스크 분석, 후보 승인 |
| **B. Creative Growth Studio** | 승인 상품 + AI 피팅 IP 기반 콘텐츠·광고·카드뉴스·Threads·블로그 생성 |
| **Guardrail Center (5종)** | Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent |
| **MongPet Connector** | petshop 과 Draft/read-only/metrics 연결 (DB 직접 결합 0) |
| **Performance Loop** | SNS·UTM·피팅·구매·반품 성과 수집 → 소싱/콘텐츠 점수 개선 |

---

## 4. 파이프라인 서사 — 상품 하나가 흘러가는 8단계

도매 SKU 하나가 "발견"되어 "게시 후보"가 되고 "성과"로 돌아오기까지의 전체 흐름.

```
①소싱 ─▶ ②후보검수 ─▶ ③권리검수 ─▶ ④크리에이티브 ─▶ ⑤승인 ─▶ ⑥발행 ─▶ ⑦커넥터 ─▶ ⑧성과루프 ─┐
   ▲                                                                                          │
   └────────────────────────── 점수 재학습 (Performance → Sourcing) ◀───────────────────────┘
```

### ① 소싱 (Sourcing) — `/sourcing`
도매꾹·OWNERCLAN 어댑터(MVP=mock)가 SKU 를 수집한다. 수집 직후 자동으로:
- **Opportunity Score** (트렌드 × 수요 × 경쟁 × 마진) 산출
- **Risk Signal** (IP/Claim/Compliance/Market) 감지
- **CLIP 임베딩** 자동 인덱싱 (`AUTO_INDEX_EMBEDDINGS=true`)
- **워터마크 자동 감지** → 권리 status 자동 강등 (`WATERMARK_DETECTION_ENABLED=true`)

> R29.5 비동기 패턴: `POST /api/sourcing-runs` 가 4~6분 작업을 **138ms** 로 응답 (setImmediate 백그라운드) 후 polling.

### ② 후보 검수 (Candidates) — `/candidates`
운영자가 16 필터로 후보를 좁히고, 후보 상세에서 마진 시뮬레이션·경쟁 시세·시장 포화도·AI 성공 점수·랭킹 히스토리를 종합해 **Approve / Reject / Review** 결정. 최대 3건 비교 모달. 모든 결정은 **AuditLog 자동 기록**.

### ③ 권리 검수 (Rights Review, APPROVER) — `/rights-review`
워터마크 감지로 UNCLEAR/UNKNOWN 강등된 후보를 큐에서 검토. 라이선스 증빙(Supabase Storage Presigned URL)을 첨부해 일괄 승격. **권리 불명확 SKU 는 광고 금지** (PRD §18 lock).

### ④ 크리에이티브 (Creative) — `/creative`
승인 후보 + 브랜드 가이드 + AI 피팅 IP 로 Brief 작성 → **6종 자산**(carousel/feed-ad/fitting-card/threads/blog/motion-reel) 생성. 생성 직후 **Guardrail 5종 자동 QA**:
- Product Truth (도매 원본 vs 콘텐츠 사실 정합)
- AI Disclosure (모든 AI 이미지 표시 의무)
- Claim Risk (효능·과장 문구)
- SKU Ad Eligibility (플랫폼별 광고 가능)
- UGC Consent (UGC 사용 동의)

### ⑤ 승인 (Approval Queue) — `/approval`
QA 통과 자산을 OPERATOR 가 일반 승인. QA 실패 자산은 **APPROVER(OWNER/ADMIN)만 override** 가능하며 **사유 + Audit Log 필수**.

### ⑥ 발행 (Posts) — `/posts`
승인 자산을 채널 계정(IG/Threads/TikTok 등) 으로 **schedule(예약) / publish(즉시)**. MVP 는 수동 Export, 이후 SNS API 자동화.

### ⑦ 커넥터 (Connector) — `/connector`
APPROVED 후보를 petshop 으로 전송:
1. **dry-run** → petshop 측 검증 (권리/카테고리/스키마)
2. **create-draft** → petshop ProductDraft 생성 (**게시 X**)
3. petshop 운영자가 ProductDraft 를 직접 검토·게시

HMAC-SHA256 6헤더 정합 (canonical `{ts}.{METHOD}.{path}.{sha256(rawBody)}`), schemaVersion `2026-06-15`.

### ⑧ 성과 루프 (Performance Loop) — `/performance` · `/analytics`
게시 후 petshop `/metrics` + SNS metrics 를 cron 으로 pull → CreativeMetric/SliSnapshot 영속 → KPI 대시보드(AI 피팅 시작률 1순위) + 가설 검증 → **소싱·콘텐츠 점수 재학습** → ①로 환류.

---

## 5. UI/UX 서사

### 디자인 방향
- **운영자 콘솔** — 데스크톱 우선(1280×800), 모바일 대응(375×812)
- **정보 밀도 ≥ 미니멀** — 표·차트 위주 (운영 효율 우선)
- **접근성 강제** — WCAG 2.1 AA + 2.5.5 Target Size 44px (R31~R41 강화, 색 대비 7.32:1)
- **다크 모드** 전면 지원
- **한국어 라벨** SSoT (R36/Z-23: Connector→"MongPet 연결", Ads Spy→"광고 인사이트" 등)

### 화면 골격
모든 보호 페이지는 동일 셸: **좌측 Sidebar(6 그룹) + 상단 TopBar + main**.

```
┌──────────────────┬──────────────────────────────────┐
│ Sidebar (6 그룹)  │ TopBar (테마토글 · 로그아웃)     │
│  - 대시보드       ├──────────────────────────────────┤
│  - 워크플로우     │ PageHeader (제목 · 설명 · 액션)   │
│  - AI/Spy 도구    │                                  │
│  - 콘텐츠         │ main:                            │
│  - 데이터/분석    │   FilterBar / Table / Cards      │
│  - 운영           │   Dialog(모달) / Chart           │
│  - 관리 🔒        │   StatusViews(loading/empty/error)│
└──────────────────┴──────────────────────────────────┘
```

### 정보 아키텍처 — 사이드바 6 그룹
| 그룹 | 페이지 | 가시성 |
|---|---|---|
| (단독) | 대시보드 | 전 사용자 |
| 워크플로우 | 소싱·소싱요청·후보·위닝큐·도매디렉토리·사이즈매핑·MongPet연결 | 전 사용자 |
| AI/Spy 도구 | 권리검수큐🔒·광고인사이트·이미지검색·엄선큐 | 권리검수만 APPROVER |
| 콘텐츠 | 콘텐츠제작·브랜드가이드·A/B실험·승인대기·발행 | 전 사용자 |
| 데이터/분석 | KPI 대시보드 | VIEWER+ 읽기 |
| 운영 | 성과·알림규칙·UGC동의 | 전 사용자 |
| 관리 🔒 | 채널계정·비용로그·감사로그 | APPROVER 만 (그룹 전체) |

> 모바일: 그룹 헤더 accordion (default expanded), localStorage 영속. 데스크톱: 항상 펼침.

### 핵심 화면 흐름 (UX 골든 패스)
```
/login ─▶ / (대시보드 8 카드) ─▶ /sourcing (run) ─▶ /candidates (16필터 → 결정)
       ─▶ /connector (dry-run → create-draft) ─▶ petshop
       ─▶ /creative (Brief → 6자산 → Guardrail) ─▶ /approval ─▶ /posts
       ─▶ /performance · /analytics (KPI → 재학습)
```

상세 ASCII 와이어프레임 15종: `docs/blueprint/07_UI_UX_WIREFRAMES.md`.

---

## 6. 기술 스택 (한눈)

| 영역 | 스택 |
|---|---|
| FE | Next.js 14 (App Router, `:3002`) + Tailwind 3.4 + TanStack React Query 5.59 + react-hook-form + Zod resolver + lucide-react + sonner |
| BE | Fastify 4.28 (`:4100`) + Prisma 5.22 + Zod 3.23 + @fastify/jwt·cors·helmet·rate-limit·cookie·multipart + node-cron |
| DB | PostgreSQL via Supabase 전용 (`uwnppsrqidflfzygrjqa`, ap-northeast-2). Pooler 6543/5432. RLS 36 테이블 |
| 인증 | JWT cookie (access 15분 + refresh 30일 회전) + RBAC 4단계 (Owner/Admin/Operator/Viewer) |
| 외부 | petshop(HMAC) · 도매꾹/OWNERCLAN · DropiSpy/Minea · Naver Datalab/Shopping · OpenAI(CLIP) · Supabase Storage |
| 테스트 | Vitest ~90 + Playwright ~38 spec + axe-core a11y + Lighthouse 0.83 |
| 배포 | Vercel staging + production reverse proxy (ECS/pm2 [추정]) |

---

## 7. 데이터 흐름 다이어그램

```mermaid
graph TB
    Browser[운영자 브라우저]
    subgraph FE [Next.js :3002]
        Pages[32 페이지]
        Hooks[30 React Query 훅]
        Api[lib/api.ts<br/>401 silent refresh]
    end
    subgraph BE [Fastify :4100]
        Routes[26 라우트]
        Auth[JWT + RBAC]
        Guard[Guardrail 5종]
        Conn[mongpet-connector HMAC]
        Adapters[도매/ads-spy/CV 어댑터]
    end
    subgraph DB [PostgreSQL Supabase]
        Schema[51 모델 / 1363줄<br/>RLS 36 테이블]
    end
    Petshop[petshop :443<br/>ProductDraft + Metrics]
    Wholesale[도매꾹 / OWNERCLAN]
    External[DropiSpy / Minea / Naver / OpenAI]

    Browser -->|HTTPS HSTS| Pages
    Pages --> Hooks --> Api -->|cookie credentials| Routes
    Routes --> Auth
    Routes --> Guard
    Routes --> Schema
    Routes --> Conn -->|HMAC 6헤더| Petshop
    Routes --> Adapters --> Wholesale
    Adapters --> External
    Petshop -.read-only/metrics.-> Routes
```

---

## 8. 핵심 규모 (R29.5 종료 + R30~R41)

| 항목 | 값 |
|---|---|
| Prisma 모델 | 51 모델 / 1363줄 |
| API 라우트 | 26 / ~80 endpoint |
| FE 페이지 | 32 |
| React Query 훅 | 30 |
| 컴포넌트 | ~50 |
| 테스트 | Vitest ~90 + Playwright ~38 |

---

## 9. 절대 금지 (요약)

1. petshop 운영 DB 직접 insert/update ❌ → Connector API 만
2. 외부 승인 즉시 게시 ❌ → ProductDraft 까지만
3. AI 표시 없는 AI 이미지 게시 ❌
4. 권리 불명확 SKU 광고 ❌
5. 고객 개인정보 저장 ❌ (petshop 책임)
6. 실제 도매 API live 자동 전환 ❌ → 약관·rate-limit 검증 후 수동
7. `prisma validate/db pull/migrate dev/reset` ❌ (R21-1 영속 정책)

---

## 관련 파일

- `PROJECT-ALL/PROJECT_FEATURES.md` — ② 5 모듈 기능 카탈로그
- `PROJECT-ALL/PROJECT_PAGES.md` — ③ 32 페이지 상세 기능
- 루트 `CLAUDE.md` — 프로젝트 SSoT
- `docs/cig-os-prd.md` — PRD 원본
- `docs/blueprint/01_PROJECT_OVERVIEW.md` ~ `25_AI_WORKING_GUIDE.md` — 영역별 심화 26 문서
- `docs/blueprint/09_SYSTEM_ARCHITECTURE.md` — 아키텍처 Mermaid
- `docs/blueprint/07_UI_UX_WIREFRAMES.md` — 15 화면 ASCII
- `src/app/(protected)/page.tsx` — 대시보드 8 모듈 카드 ([검증됨])

## 확인 필요 사항

- [확인 필요] OpenAI(CLIP/Creative) 정확한 백엔드 모델 — `cv/clip.ts` + `build-channel-variants-openai.ts`.
- [확인 필요] live 도매 전환 일정 + production 정확한 호스팅.
- [추정] 파이프라인 8단계는 페이지·모델 기반 재구성 — 실제 운영자 워크플로우와 세부 순서 차이 가능.
