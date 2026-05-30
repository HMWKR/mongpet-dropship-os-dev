# MongPet CIG OS — 프로젝트 블루프린트

> **이 문서는 26 문서 세트의 루트 인덱스다.** 프로젝트 전체를 이해하려면 본 문서 + `docs/blueprint/` 25 상세 문서를 읽는다.

## 프로젝트 한 줄 설명

**MongPet Commerce Intelligence & Growth OS (CIG OS)** — 도매 상품을 자동으로 발견·평가·콘텐츠화하고, 사람이 승인한 뒤 **petshop (MongPet Production)** 에 ProductDraft 로 전달하는 "보내는 쪽" 운영 콘솔. petshop DB 와 **직접 결합 0**, HTTP API + Draft + read-only + 집계 metrics 로만 연결.

## 전체 요약

| 항목 | 값 |
|---|---|
| 이름 | MongPet CIG OS |
| 위상 | petshop 의 "보내는 쪽" (Sourcing + Creative + Connector 엔진) |
| 핵심 모듈 5 | Sourcing Intelligence / Creative Growth Studio / Guardrail Center / MongPet Connector / Performance Loop |
| FE | Next.js 14 (App Router, `:3002`) + Tailwind + TanStack React Query 5.59 |
| BE | Fastify 4.28 (`:4100`) + Prisma 5.22 + Zod 3.23 + JWT |
| DB | PostgreSQL via Supabase (CIG OS 전용 `uwnppsrqidflfzygrjqa`, ap-northeast-2) |
| 모델 | **51 모델 / 1363줄** ([검증됨] R30 SupplierSizeMapping 추가 시점) |
| 라우트 | 26 라우트 / ~80 endpoint |
| 페이지 | 32 페이지 (login + (protected)/) |
| 훅 | 30 React Query 훅 |
| 컴포넌트 | ~50 컴포넌트 |
| 테스트 | Vitest ~90 파일 + Playwright ~38 spec + axe-core a11y |
| 배포 | Vercel staging + production reverse proxy (ECS/pm2 [추정]) |
| 라운드 | R29.5 종료 + R30~R41 진행 |

## 26 문서 세트 — 인덱스

### 루트
- **`PROJECT_BLUEPRINT.md`** — 본 문서 (전체 요약·인덱스·읽는 순서)

### `docs/blueprint/`
| # | 문서 | 핵심 내용 |
|---:|---|---|
| 01 | [PROJECT_OVERVIEW](./docs/blueprint/01_PROJECT_OVERVIEW.md) | 한 줄 설명·목적·가치·기술 스택·구현 상태 |
| 02 | [PROBLEM_DEFINITION](./docs/blueprint/02_PROBLEM_DEFINITION.md) | 해결할 문제·사용자 불편·기존 방식 한계·해결 방식·비-목표 |
| 03 | [TARGET_USERS](./docs/blueprint/03_TARGET_USERS.md) | OWNER/ADMIN/OPERATOR/VIEWER + petshop 운영자(외부) |
| 04 | [CORE_FEATURES](./docs/blueprint/04_CORE_FEATURES.md) | 5 모듈 × 32 페이지 매트릭스 + P0/P1/P2/P3 |
| 05 | [USER_FLOW](./docs/blueprint/05_USER_FLOW.md) | Master Loop + 6 시나리오 + 성공/실패/예외 흐름 |
| 06 | [SCREEN_STRUCTURE](./docs/blueprint/06_SCREEN_STRUCTURE.md) | 32 화면 표 (경로·목적·UI·연결 기능) |
| 07 | [UI_UX_WIREFRAMES](./docs/blueprint/07_UI_UX_WIREFRAMES.md) | 핵심 15 화면 ASCII 와이어프레임 |
| 08 | [INFORMATION_ARCHITECTURE](./docs/blueprint/08_INFORMATION_ARCHITECTURE.md) | 메뉴 6 그룹 + 페이지 관계 DAG + 정보 밀도 |
| 09 | [SYSTEM_ARCHITECTURE](./docs/blueprint/09_SYSTEM_ARCHITECTURE.md) | 전체 아키텍처 + Mermaid + FE/BE/DB 구조 |
| 10 | [CODEBASE_STRUCTURE](./docs/blueprint/10_CODEBASE_STRUCTURE.md) | 전체 폴더 트리 + 역할 + 의존 관계 + 수정 주의 |
| 11 | [COMPONENTS_AND_MODULES](./docs/blueprint/11_COMPONENTS_AND_MODULES.md) | 50 컴포넌트 + 60+ 모듈 + 30 훅 분류 |
| 12 | [DATABASE_SCHEMA](./docs/blueprint/12_DATABASE_SCHEMA.md) | 51 모델 그룹별 카탈로그 + 마이그레이션 + RLS |
| 13 | [API_STRUCTURE](./docs/blueprint/13_API_STRUCTURE.md) | 26 라우트 × ~80 endpoint 카탈로그 |
| 14 | [AUTH_AND_PERMISSIONS](./docs/blueprint/14_AUTH_AND_PERMISSIONS.md) | JWT 15분+30일 회전 + RBAC 4단계 + 권한 매트릭스 |
| 15 | [STATE_MANAGEMENT](./docs/blueprint/15_STATE_MANAGEMENT.md) | React Query 30 훅 + 401 silent refresh + LocalStorage |
| 16 | [EXTERNAL_INTEGRATIONS](./docs/blueprint/16_EXTERNAL_INTEGRATIONS.md) | petshop · 도매 · ads-spy · CV · Supabase · Vercel |
| 17 | [ENVIRONMENT_VARIABLES](./docs/blueprint/17_ENVIRONMENT_VARIABLES.md) | 13 그룹 변수 카탈로그 + 환경별 매트릭스 |
| 18 | [ERROR_HANDLING](./docs/blueprint/18_ERROR_HANDLING.md) | Prisma 코드 매핑 + 한국어 메시지 SSoT + 부족점 |
| 19 | [DEPLOYMENT](./docs/blueprint/19_DEPLOYMENT.md) | 빌드/시작/배포 체크리스트 + Staging Vercel + 트러블슈팅 |
| 20 | [TESTING](./docs/blueprint/20_TESTING.md) | Vitest + Playwright + a11y + Lighthouse + 부족 영역 |
| 21 | [MVP_SCOPE](./docs/blueprint/21_MVP_SCOPE.md) | PRD §16 6-Turn + 완료 기준 + 제외 기능 |
| 22 | [FUTURE_FEATURES](./docs/blueprint/22_FUTURE_FEATURES.md) | P1/P2/P3 확장 의제 + 우선순위 |
| 23 | [IMPROVEMENTS](./docs/blueprint/23_IMPROVEMENTS.md) | 코드/UI/성능/보안/DB/API/에러/테스트/문서 개선점 |
| 24 | [DEVELOPER_HANDOFF](./docs/blueprint/24_DEVELOPER_HANDOFF.md) | 첫 1시간 안내 + 로컬 실행 + 핵심 파일 + 현재 TODO |
| 25 | [AI_WORKING_GUIDE](./docs/blueprint/25_AI_WORKING_GUIDE.md) | AI 코딩 도구 절대 규칙 + 작업 절차 + 28 에이전트 |

## 문서 읽는 순서

### 신규 개발자 (1시간)
1. 본 `PROJECT_BLUEPRINT.md` (5분)
2. [24 DEVELOPER_HANDOFF](./docs/blueprint/24_DEVELOPER_HANDOFF.md) (10분) ← 인수인계
3. [01 PROJECT_OVERVIEW](./docs/blueprint/01_PROJECT_OVERVIEW.md) + [02 PROBLEM_DEFINITION](./docs/blueprint/02_PROBLEM_DEFINITION.md) (10분)
4. [09 SYSTEM_ARCHITECTURE](./docs/blueprint/09_SYSTEM_ARCHITECTURE.md) (10분)
5. [10 CODEBASE_STRUCTURE](./docs/blueprint/10_CODEBASE_STRUCTURE.md) (5분)
6. **로컬 실행** (20분)

### AI 코딩 도구 (Claude/Cursor/Copilot)
1. **[25 AI_WORKING_GUIDE](./docs/blueprint/25_AI_WORKING_GUIDE.md)** ← 반드시 먼저
2. 작업 영역별:
   - BE: [13](./docs/blueprint/13_API_STRUCTURE.md) + [12](./docs/blueprint/12_DATABASE_SCHEMA.md) + [14](./docs/blueprint/14_AUTH_AND_PERMISSIONS.md) + [18](./docs/blueprint/18_ERROR_HANDLING.md)
   - FE: [06](./docs/blueprint/06_SCREEN_STRUCTURE.md) + [11](./docs/blueprint/11_COMPONENTS_AND_MODULES.md) + [15](./docs/blueprint/15_STATE_MANAGEMENT.md) + [07](./docs/blueprint/07_UI_UX_WIREFRAMES.md)
   - 공통: [09](./docs/blueprint/09_SYSTEM_ARCHITECTURE.md) + [10](./docs/blueprint/10_CODEBASE_STRUCTURE.md)

### PM / 비즈니스
1. [01 PROJECT_OVERVIEW](./docs/blueprint/01_PROJECT_OVERVIEW.md) + [02 PROBLEM_DEFINITION](./docs/blueprint/02_PROBLEM_DEFINITION.md)
2. [03 TARGET_USERS](./docs/blueprint/03_TARGET_USERS.md) + [04 CORE_FEATURES](./docs/blueprint/04_CORE_FEATURES.md)
3. [21 MVP_SCOPE](./docs/blueprint/21_MVP_SCOPE.md) + [22 FUTURE_FEATURES](./docs/blueprint/22_FUTURE_FEATURES.md)
4. [05 USER_FLOW](./docs/blueprint/05_USER_FLOW.md) + [07 UI_UX_WIREFRAMES](./docs/blueprint/07_UI_UX_WIREFRAMES.md)

### DevOps / SRE
1. [19 DEPLOYMENT](./docs/blueprint/19_DEPLOYMENT.md) + [17 ENVIRONMENT_VARIABLES](./docs/blueprint/17_ENVIRONMENT_VARIABLES.md)
2. [09 SYSTEM_ARCHITECTURE](./docs/blueprint/09_SYSTEM_ARCHITECTURE.md) + [16 EXTERNAL_INTEGRATIONS](./docs/blueprint/16_EXTERNAL_INTEGRATIONS.md)
3. [12 DATABASE_SCHEMA](./docs/blueprint/12_DATABASE_SCHEMA.md) + R21-1 영속 정책
4. [20 TESTING](./docs/blueprint/20_TESTING.md) (CI)

### UX / 디자이너
1. [03 TARGET_USERS](./docs/blueprint/03_TARGET_USERS.md)
2. [05 USER_FLOW](./docs/blueprint/05_USER_FLOW.md) + [08 INFORMATION_ARCHITECTURE](./docs/blueprint/08_INFORMATION_ARCHITECTURE.md)
3. [06 SCREEN_STRUCTURE](./docs/blueprint/06_SCREEN_STRUCTURE.md) + [07 UI_UX_WIREFRAMES](./docs/blueprint/07_UI_UX_WIREFRAMES.md)
4. [11 COMPONENTS_AND_MODULES](./docs/blueprint/11_COMPONENTS_AND_MODULES.md)

### QA
1. [20 TESTING](./docs/blueprint/20_TESTING.md)
2. [05 USER_FLOW](./docs/blueprint/05_USER_FLOW.md) + [18 ERROR_HANDLING](./docs/blueprint/18_ERROR_HANDLING.md)
3. [14 AUTH_AND_PERMISSIONS](./docs/blueprint/14_AUTH_AND_PERMISSIONS.md)
4. [23 IMPROVEMENTS](./docs/blueprint/23_IMPROVEMENTS.md)

## 전체 구조 요약

```
[운영자 브라우저]
        │ HTTPS (HSTS production)
        ▼
[Next.js 14 :3002 운영자 콘솔]
        │ fetch + cookie (credentials:'include')
        ▼
[Fastify :4100 API]
        ├──Prisma──▶ [PostgreSQL via Supabase 전용]
        ├──HMAC───▶ [petshop :443] (ProductDraft / metrics)
        ├──HTTP───▶ [도매꾹·OWNERCLAN] (mock → live)
        ├──HTTP───▶ [DropiSpy·Minea] (광고 인텔리전스)
        ├──HTTP───▶ [Naver Datalab / Shopping] (트렌드·포화)
        ├──HTTP───▶ [OpenAI 추정] (CLIP / Creative)
        └──HTTP───▶ [Supabase Storage] (rights-evidence)
```

## 핵심 모듈 5 (PRD §1.1)

| 모듈 | 페이지 | API prefix |
|---|---|---|
| **Sourcing Intelligence** | sourcing, sourcing-requests, candidates, candidates/winning, wholesale-directory, supplier-size-mappings | `/api/sourcing-runs`, `/api/sourcing-requests`, `/api/candidates`, `/api/wholesale-directory` |
| **Creative Growth Studio** | creative, brand-guides, creative-experiments, approval, posts | `/api/creative/*` |
| **Guardrail Center** (5종) | rights-review, ugc-consents + Brief 내부 QA | `/api/admin/rights-review`, `/api/ugc-usage-consents`, `/api/creative/assets/:id/qa` |
| **MongPet Connector** | connector | `/api/export/mongpet/{dry-run,create-draft}` |
| **Performance Loop** | analytics, performance, ads-spy + audit-logs | `/api/analytics`, `/api/performance`, `/api/admin/ads-spy` |

## 현재 구현 상태 (R29.5 종료 + R30~R41 진행)

| 영역 | 상태 |
|---|---|
| Prisma 모델 | ✅ 51 모델 / 1363줄 |
| API 라우트 | ✅ 26 라우트 / ~80 endpoint |
| FE 페이지 | ✅ 32 페이지 |
| React Query 훅 | ✅ 30 훅 |
| 컴포넌트 | ✅ ~50 컴포넌트 |
| Vitest | ✅ ~90 파일 (R29.5 시점 153 PASS) |
| Playwright | ✅ ~38 spec (R29.5 43+18 PASS) |
| a11y (WCAG 2.1 AA) | ✅ axe-core + R31~R41 강화 |
| Lighthouse | ✅ 0.83 Performance ([검증됨] R41) |
| 보안 게이트 | ✅ SEC-04/05/06 + RLS 36 테이블 |
| petshop 정합 | ✅ schemaVersion 2026-06-15 (deprecated 2026-05-22 D+30=2026-07-15 차단) |
| 도매 어댑터 | ✅ Mock + 도매꾹/OWNERCLAN 100% 정합 (R41) |
| CI/CD | ✅ ci.yml + deploy-staging.yml + lighthouse-prod.yml |
| 문서 | ✅ 본 26 블루프린트 + PRD + 운영 매뉴얼 + 감사 7종 |

## 새 개발자와 AI가 가장 먼저 봐야 할 문서

| 우선 | 사람 | AI |
|---|---|---|
| 1순위 | [24 DEVELOPER_HANDOFF](./docs/blueprint/24_DEVELOPER_HANDOFF.md) | [25 AI_WORKING_GUIDE](./docs/blueprint/25_AI_WORKING_GUIDE.md) |
| 2순위 | [01 PROJECT_OVERVIEW](./docs/blueprint/01_PROJECT_OVERVIEW.md) | 루트 `CLAUDE.md` |
| 3순위 | [09 SYSTEM_ARCHITECTURE](./docs/blueprint/09_SYSTEM_ARCHITECTURE.md) | `.claude/rules/prisma-validate-prohibition.md` |
| 4순위 | [10 CODEBASE_STRUCTURE](./docs/blueprint/10_CODEBASE_STRUCTURE.md) | 작업 영역별 분리 |
| 5순위 | 로컬 실행 | 매핑 (`record-agent-mapping.sh`) |

## 핵심 금지 사항 (요약)

CLAUDE.md "금지사항" + PRD §18 lock + R21-1:

1. petshop 운영 DB 직접 결합 ❌
2. 외부 승인 즉시 게시 ❌
3. AI 표시 없는 AI 이미지 ❌
4. 권리 불명확 SKU 광고 ❌
5. 고객 개인정보 저장 ❌
6. live 도매 자동 전환 ❌
7. `prisma validate` / `db pull` / `migrate dev/reset` ❌
8. 부분 배포 (FE/BE NODE_ENV 어긋남) ❌
9. 한글 손상 토큰 인용 ❌
10. 매핑 없이 30분+ Edit/Write ❌

## 관련 외부 문서

- `README.md` — 빠른 시작·테스트 계정·NPM 스크립트
- `CLAUDE.md` — 프로젝트 SSoT
- `CHANGELOG.md` — 변경 이력
- `docs/cig-os-prd.md` — PRD 원본
- `docs/DEPLOY.md` / `docs/DEPLOY-STAGING.md` — 배포 가이드
- `docs/operator-runbook.md` — 운영자 매뉴얼
- `docs/cors-jwt-guide.md` — JWT/CORS/HSTS
- `docs/integration/external-connector-contract.md` — petshop 계약 사본
- `docs/integration/migration-apply-runbook.md` — Prisma 적용 절차
- `docs/integration/etl-scheduler-design.md` — 스케줄러 설계
- `docs/universal-experience-audit-2026-05-23.md` — 통합 감사 17 섹션
- `docs/domain-knowledge/*` — 부서별 인사이트
- `.claude/CLAUDE.md` / `~/.claude/CLAUDE.md` — Iron Law
- `.claude/rules/*` — 영속 정책
- `.claude/agents/*` — 28 페르소나

## 문서 갱신 정책

- 라운드 종료 시 변경 영역 문서 동시 갱신 의무 (25 AI 지침 "문서 수정 규칙")
- 모든 문서 말미 "관련 파일" + "확인 필요 사항" 2섹션 의무
- `[검증됨]` / `[추정]` / `[확인 필요]` 마커 일관 사용
- 본 26 문서가 SSoT — 코드와 분리된 문서 (예: PRD) 변경 시 본 세트도 갱신
- 상호 링크 깨짐 없음 강제 (상대 경로 `./XX_NAME.md`)
- 한국어 + 명확·간결·구조적
- 민감 정보 절대 금지 — 변수명 + 용도만

## 작성 메타

- 작성일: 2026-05-27
- 작성자: 황지원 (PO) 페르소나 매핑 + be-lead, ux-lead 영역별 매핑
- 라운드: R29.5 종료 + R30~R41 진행 시점
- 자료 출처: 코드 실측 (`grep`/`wc`/`Glob`) + PRD + CLAUDE.md + README + thoughts + audit
- 검증: `[검증됨]` 마커 + `[추정]`/`[확인 필요]` 분리
