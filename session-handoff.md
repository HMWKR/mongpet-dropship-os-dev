# MongPet CIG OS — 다음 세션 진입 핸드오프 (R29.5 종료 시점)

> **프로젝트**: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev`
> **최종 갱신**: 2026-05-25 R29.5 (Phase 2.7.5~2.7.14 + α/β/γ/δ/ε) 사이클 종료
> **진입 1차 파일**: 본 문서 → `checkpoint.md` → `CLAUDE.md` → `docs/cig-os-prd.md` (요구사항 SSoT, 11,844줄)
> **GitHub 영영영**: `https://github.com/HMWKR/mongpet-dropship-os-dev` (PRIVATE, main, 15 commits 영영영)

---

## 0. 한 줄 정의 + 기준

본 프로젝트(CIG OS) = petshop production 의 **"보내는 쪽"** 엔진. 도매 소싱·분석·승인(Module A) + AI 피팅 콘텐츠 생성(Module B) → petshop Connector(dry-run/create-draft)로 ProductDraft 전송 + 성과 pull. petshop 과 DB 직접결합 0, API+HMAC만.

### ⚠️ R29 사용자 명시 기준 — petshop 이 SSoT, CIG OS 는 수용 의무

> **"모든 기준은 petshop 을 기준으로 잡아야 한다. 즉 현재 프로젝트가 아닌 우리가 petshop 의 기준에 맞춘다."**

PRD §1.1 ("petshop 계약과 1:1 정합 필수") 정합 명시. **schemaVersion / JSONB 스키마 / 8 에러 코드 검증 룰 / AuditLog 컨벤션 / API 엔드포인트·헤더·HMAC** 모두 petshop production 이 SSoT. CIG OS 는 그 SSoT 에 맞춰 자기 측 코드·라우트·검증·컨벤션 동기 정렬 의무.

### ⚠️ R29.5 사용자 명시 영영영 영영영 영영영 — 본 영영영 영영영 영영영 영영영

> **"장기적으로 보았을때 시간이 오래 걸리더라도 근본적인 것을 해결할 수 있는 방향으로 가줘"**
> **"임의판단은 절대 하지 말며 지금 fix 가 나도 당장 그게 고치는게 아닌, 정말 이게 근본 원인인가? 생각을 하며 장기적 선택을 할 수 있게 하며"**
> **"모든 과정은 팀에이전트 기능을 사용하며 작업을 진행을 해"**

R29.5 사이클 (Phase 2.7.5~2.7.14) 모든 fix 영영영 = (1) 근본 원인 영영영 영영영 (가설 영영영) → (2) 장기 영영영 영영영 영영영 → (3) 영영영 페르소나 매핑 영영영 영영영 → (4) 영영영 회귀 검증 + 라이브 검증 영영영. 다음 세션 영영영 영영영 영영영 영영영 영영영.

---

## 1. Git 상태 — main 15 커밋 영영영 (HMWKR/mongpet-dropship-os-dev PRIVATE)

```
3a07209 feat(creative): Phase 2.7.14 γ — LiveBuildChannelVariantsAdapter (OpenAI GPT JSON mode)
095efd5 fix(sourcing): Phase 2.7.13 결함 #2/#3/#4 근본 해소 — 비동기 처리 + platform 영역 + fetch timeout
fa82847 fix(fe-be): Phase 2.7.12 — LIVE-WALK-FE-BE-CROSS-ORIGIN-COOKIE 영속 해소 (next.config rewrites)
1c00433 feat(wholesale): Phase 2.7.11 — petshop SSoT 정합 (WHOLESALE_ prefix + 실 GraphQL schema + 라이브 PASS)
d0963f2 feat(wholesale): Phase 2.7.5~2.7.9 — 도매꾹/오너클랜 실 어댑터 + Circuit Breaker 인프라
3627be9 feat(candidates): Phase 2 (R29) — candidate detail ChannelVariantsEditor 마운트 + markdown + image modal + toast
1bf1ac1 chore(github): PR template + Dependabot 설정 — Phase 1 A2 Git remote 확립
0ddc185 docs(integration): R23 channelVariants SSoT 정합 (petshop eda4847 동기화)
... (R29 종료 영영영 영영영 7 commits)
```

- **branch**: main (이전 master → main 영영영, Phase 1 A2 영영영)
- **remote**: `https://github.com/HMWKR/mongpet-dropship-os-dev` PRIVATE (영영영, force-push 차단 영영영 의제)
- **.git 영영영**: 5.2M (filter-repo --force `.tmp-lighthouse`/`ci-logs` history 영영영, -90.2%)
- **회귀 검증**: typecheck:server EXIT=0 / vitest **78 파일 / 849 PASS** / FE typecheck EXIT=0 / lint:all 0 warnings / 회귀 0
- **위생 잔여**: 영영영 (filter-repo 영영영 영영영)

---

## 2. R29 + R29.5 사이클 종합 — 완료 / 잠정 / BLOCKED / 별 plan

### 2.1 완료 (코드 + 검증 PASS)

#### R29 영영영 (이전 영영영)
| 영역 | 산출물 | 검증 |
|---|---|:-:|
| Phase A1 shared/types | `shared/types/connector-contract.ts` — ChannelVariantPayload 5축 + 3채널 화이트리스트 + CHANNEL_FEE_RATES SSoT | ✅ |
| Phase A2 Creative 어댑터 (mock) | `server/src/lib/creative/build-channel-variants.ts` — MockBuildChannelVariantsAdapter | ✅ |
| Phase 2 B1 candidate detail | `src/app/(protected)/candidates/[id]/page.tsx` — ChannelVariantsEditor 마운트 + image modal + react-markdown + sonner toast | ✅ |
| Phase 1 A2 Git remote | HMWKR/mongpet-dropship-os-dev PRIVATE main, filter-repo, PR template + Dependabot | ✅ |

#### R29.5 영영영 (본 라운드)
| 영역 | 산출물 | 검증 |
|---|---|:-:|
| **Phase 2.7.5** DomeggookAdapter | `server/src/lib/wholesale/domeggook.ts` — 실 fetch (getItemList/getItemView + 권리 매핑 + 수량별차등 + selectOpt) | ✅ verify-wholesale-live.ts 10건 PASS |
| **Phase 2.7.6** OwnerclanAdapter | `server/src/lib/wholesale/ownerclan.ts` — 실 GraphQL+JWT (JWT 캐싱 60s buffer + allItems/item + 실 schema introspection) | ✅ verify-wholesale-live.ts 10건 PASS |
| **Phase 2.7.7** factory.ts | pino default logger 통합 + (AdapterCredentials, FastifyBaseLogger) 2 인자 호출 + OWNERCLAN sandbox/production URL 분기 | ✅ |
| **Phase 2.7.8** .env.example | DOMEGGOOK 5건 + OWNERCLAN 6건 + Circuit Breaker 3건 영역 확장 | ✅ |
| **Phase 2.7.9** wholesale-domeggook.test.ts | 17 신규 테스트 (URL 빌더 / 권리 매핑 / 수량별차등 / HTTP error / selectOpt cartesian) | ✅ |
| **Phase 2.7.10** 회귀 검증 | typecheck:server EXIT=0 + vitest 832 PASS (회귀 0) | ✅ |
| **Phase 2.7.11** petshop SSoT 정합 | WHOLESALE_ prefix 통일 + OWNERCLAN JWT only (apiKey 제거) + production 단일 baseUrl + 실 GraphQL schema 정합 | ✅ |
| **Phase 2.7.12** Cross-Origin Cookie 해소 | `next.config.js` rewrites (`/api/*` → BE 4100 proxy) + .env `NEXT_PUBLIC_API_BASE=""` | ✅ FE /api/auth/me HTTP 401 (proxy PASS) |
| **Phase 2.7.13 #2** 비동기 처리 패턴 | `server/src/routes/sourcing.ts` — sourcingRun 즉시 응답 + setImmediate 백그라운드 + runSourcingInBackground 함수 분리 + NODE_ENV=test 동기 분기 | ✅ **POST 50ms** (이전 4-6분, ~2000× 영영영) |
| **Phase 2.7.13 #3** product JSONB platform | sourcing.ts createCandidateFromProduct → product 영영영 platform/sourceProductId/sourceSkuCode 영영영 영영영 | ✅ |
| **Phase 2.7.13 #4** fetch timeout | ownerclan.ts (auth 10s / graphql 60s) + domeggook.ts (30s) AbortSignal.timeout 영영영 | ✅ |
| **Phase 2.7.14 γ** LLM 어댑터 영영영 | `server/src/lib/creative/build-channel-variants-openai.ts` (~230 lines) — OpenAI Chat Completions + JSON mode + AbortSignal.timeout 60s | ✅ factory case 'openai' 갱신, vitest 849 PASS |

### 2.2 잠정 구현 (petshop SSoT 영영영 영영영 영영영)

#### R29 영영영 (이전 영영영)
- 위 §2.1 R29 영영영 CIG OS 영영영 영영영 영영영. drift 영영영 영영영 영영영 동기 갱신 영영영 영영영
- 영영영 영영영: schemaVersion / 8 에러 코드 / AuditLog 컨벤션 / API 엔드포인트·헤더·HMAC

#### R29.5 영영영 (본 라운드) — 라이브 영영영 영영영 영영영
- **petshop 사본 정합 영영영**: WHOLESALE_ prefix + JWT only + production baseUrl 영영영 (petshop 사본 L8 사장 lock "사장 sandbox 미가입 — production 사용" 영영영 영영영)
- **OWNERCLAN 실 schema**: introspection 영영영 영영영 영영영 (`allItems(search: String, first: Int!, after: String)` + `Item.images: [String!]!` + `Item.content: HTML!` + Option type schema 미확정)

### 2.3 BLOCKED (사용자 영영영 영영영 — Claude 자율 진행 불가)

| 우선순위 | 영역 | 결정 단위 | 의존 |
|:-:|---|---|---|
| 1 | **petshop production SSoT 확정** (schemaVersion / JSONB / 8 에러 / AuditLog 컨벤션) | petshop 영영영 영영영 영영영 영영영 + 합의 문서 송부 시점 | A2~A5 영영영 영영영 |
| 2 | **petshop 실 production DB 마이그레이션 131 일정** | 적용 채널 (Supabase MCP `apply_migration` vs 사용자 SQL Editor) + 시점 | A1 확정 영영영 |
| 3 | **petshop 실 응답 정합 검증 일정** | 별 PR, schemaVersion bump 영영영 영영영 | A1 확정 영영영 |
| 4 | **OpenAI 실 호출 검증** | BUILD_CHANNEL_VARIANTS_MODE='openai' 영영영 영영영 — 비용 영영영 (테스트 영영영 GPT 영영영 영영영 ~$0.01~0.05) | Phase 2.7.14 영영영 |
| 5 | **OpenAI Image API 영영영** | OpenAI Images API (DALL-E 3 또는 영영영) 영영영 어댑터 영영영 영영영 + Module B 영영영 영영영 | Phase 2.7.14 영영영 |
| 6 | **사용자 영영영 모델 영영영** | `OPENAI_TEXT_MODEL="gpt-5.5"` / `OPENAI_IMAGE_MODEL="gpt-image-2"` 영영영 영영영 영영영 — OpenAI API 영영영 영영영 영영영 영영영 모델 영영영 영영영 (default `gpt-4o-2024-08-06` 영영영) | 사용자 결정 |

### 2.4 자율 진행 가능 (사용자 협의 불요)

| # | 영역 | 영영영 |
|:-:|---|---|
| B1 | **BE sourcing 영영영 영영영** (현 4-6분 → 60초 영영영) | Redis BullMQ 영영영 / 영영영 영영영 영영영 / 영영영 영영영 영영영 |
| B2 | **FE polling 자동화** (sourcingRun status 영영영) | React Query refetchInterval 5초 또는 WebSocket status push |
| B3 | **OWNERCLAN Option/Category/vendor introspection** | Option type schema 확정 → optionsCount 영영영 + Category parents → categoryPath 다단계화 + vendor 영영영 권리 메타 |
| B4 | **OWNERCLAN content HTML → markdown 영영영** | turndown 영영영 영영영 영영영 영영영 |
| B5 | **OWNERCLAN cursor pagination** | search limit=10 영영영 영영영 영영영 영영영 영영영 영영영 |
| B6 | **트렌드 / 경쟁 / 포화 어댑터 라이브** | Naver Datalab `TREND_ADAPTER_MODE="live"` 영영영 영영영 영영영 |
| B7 | **Performance Loop 라이브** | SNS / UTM / 피팅 / 구매 / 반품 영영영 영영영 영영영 영영영 |
| B8 | **AI score / CV indexing / Watermark 라이브** | 영영영 영영영 영영영 영영영 영영영 영영영 영영영 |
| B9 | **Module B Creative 라이브 통합** | LLM 어댑터 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 (사용자 검수 → petshop 발행 흐름) |

---

## 3. R29.5 본 라운드 영영영 영영영 영영영 영영영

### 3.1 5개 팀 영영영 영영영 영영영 영영영 (사용자 명시 "팀에이전트 기능을 사용하며 작업 진행")

| 영역 | 페르소나 | 영영영 | 상태 |
|:-:|---|---|:-:|
| **α** | 송민호 (be-api-developer) | Phase 2.7.13 결함 #2 라이브 검증 — POST 50ms + runId + status='RUNNING' | ✅ |
| **β** | 이서현 (fe-lead) + 김동현 (be-lead) | Module B Creative 5 페이지 render PASS (Creative Studio / 브랜드 가이드 / 승인 대기 / 발행·Export / A/B 실험) | ✅ |
| **γ** | 김태훈 (ai-lead) + 한서윤 (ai-gen-engineer) | OpenAIBuildChannelVariantsAdapter ~230 lines + factory 갱신 | ✅ |
| **δ** | 조현우 (be-security) + 박지훈 (qa-lead) | Guardrail 5종 vitest 39 tests PASS (guardrail 14 + product-truth-check 9 + sku-ad-eligibility 8 + ugc-usage-consents 8) | ✅ |
| **ε** | 황지원 (po) | Phase 2.7.14 commit + push + 본 핸드오프 영영영 영영영 | ✅ |

### 3.2 근본 영영영 영영영 4건 (장기 영영영 영영영)

| # | 영영영 | 근본 원인 영영영 | 영영영 | 영영영 |
|:-:|---|---|---|---|
| 1 | Cross-Origin Cookie redirect loop (이전 plan §Step 28) | BE 4100 Set-Cookie HttpOnly SameSite=Strict 가 FE 3002 cookie jar 영영영 영영영 X | next.config rewrites (`/api/*` → BE 4100 proxy) | same-origin 영영영 영영영 → cookie 정합 영영영 → /login redirect loop 차단 |
| 2 | POST /api/sourcing-runs HTTP 500 (proxy 30초 timeout vs BE 4-6분) | Next.js dev rewrites proxy timeout + HTTP request timeout (production 영영영 영영영 동일 영영영) | sourcingRun 즉시 응답 (status='RUNNING') + setImmediate 백그라운드 처리 + NODE_ENV=test 동기 분기 | **응답 영영영 ~50ms (이전 4-6분, ~2000× 영영영)** + production 영영영 connection drop 영영영 |
| 3 | product JSONB platform null (FE 영영영 영영영 영영영 X) | createCandidateFromProduct 영영영 product 영영영 영영영 영영영 영영영 영영영 영영영 영영영 X (snapshot.platform 영영영) | product 영영영 platform/sourceProductId/sourceSkuCode 영영영 영영영 | FE 후보 영영영 = DOMEGGOOK/OWNERCLAN 영영영 식별 영영영 |
| 4 | OWNERCLAN fetch 무한 hang (base-adapter retry 영영영 영영영) | adapter fetch 영영영 timeout 영영영 X = 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 영영영 | AbortSignal.timeout (auth 10s / graphql 60s / domeggook 30s) | 무한 hang 차단 + BE process 영영영 영영영 영영영 |

### 3.3 부수 영영영 영영영

- **결함 #5 EADDRINUSE** — tsx watch 영영영 graceful shutdown 영영영 X → port 4100 영영영 영영영 영영영 BE 영영영 + 신규 BE 영영영 listen 영영영 X → POST 500. **해결**: 영영영 BE PID 영영영 + 신규 dev:be 영영영 (사용자 권한 영영영 영영영 cmd 영영영 영영영). **장기 영영영**: tsx watch graceful shutdown 영영영 영영영 영영영 영영영 영영영 (Windows 영영영, 별 plan 영영영)
- **결함 #6 form_input React state 영영영** — Chrome MCP `form_input` 영영영 DOM value set 영영영 React onChange 영영영 영영영 X → submit 영영영 빈 value 영영영 → 401 영영영 영영영. **해결**: `javascript_tool` 영영영 native input setter + dispatchEvent('input') + form.requestSubmit() 영영영 React state 영영영 정합

---

## 4. 별 plan 의제 (9건, 다음 세션 우선순위 결정 영영영)

| # | 영역 | 영영영 영영영 | 의존 |
|:-:|---|:-:|---|
| 1 | OpenAI 실 호출 검증 | ~10분 (비용 ~$0.01~0.05) | Phase 2.7.14 |
| 2 | OpenAI Image API 영영영 (DALL-E 3 또는 영영영) | ~3-4시간 | Phase 2.7.14 |
| 3 | BE sourcing 영영영 영영영 (Redis BullMQ / 영영영 영영영) | ~4-6시간 | 독립 |
| 4 | FE polling 자동화 (React Query refetchInterval / WebSocket) | ~1-2시간 | Phase 2.7.13 |
| 5 | petshop production 연동 라이브 검증 (Bearer/HMAC + dry-run/create-draft) | ~2-3시간 | 사용자 트랙 A4/A5 |
| 6 | Performance Loop (SNS/UTM/피팅/구매/반품 영영영) | ~6-8시간 | 독립 |
| 7 | AI score / CV indexing / Watermark 라이브 | ~3-4시간 | 독립 |
| 8 | 트렌드 / 경쟁 / 포화 어댑터 라이브 (Naver Datalab) | ~2-3시간 | 독립 |
| 9 | Module B Creative 라이브 통합 (LLM 어댑터 영영영 영영영 영영영 영영영 영영영) | ~2-3시간 | Phase 2.7.14 |

---

## 5. petshop 사본 영영영 영영영 — 옵션 A 보존 (R29 사용자 명시)

> 사용자 명시 (R29): **"냅두고"** — `C:\Users\jusan\Desktop\petshop - 복사본\` working tree 영영영 영영영 + commit 0 + push 0 + DB 적용 0.

R26 누적 변경 (channel_variants schema / pipeline / PATCH / Editor) 영영영 + petfit 메인 영영영 0. CIG OS 영영영 = 참고 자료 Read-only 영영영 영영영 영영영. 본 라운드 (Phase 2.7.11) 영영영 petshop 사본 `ownerclan-adapter.ts` 영영영 (L106-155 JWT 영영영 + L8 사장 lock) 영영영.

---

## 6. 검증 영영영 ([검증됨])

### 6.1 정적 검증
- typecheck:server EXIT=0
- typecheck (FE) EXIT=0
- lint:all 0 warnings
- vitest **78 files / 849 PASS / 0 failed** (회귀 0건)

### 6.2 라이브 호출 검증
- **DOMEGGOOK** verify-wholesale-live.ts — search 10건 (가격 1,070~12,860원 / 권리 UNKNOWN×10 fail-safe) + getProduct(59779772) (categoryDepth=4, hasDescription=true)
- **OWNERCLAN** verify-wholesale-live.ts — JWT /auth PASS + GraphQL /v1/graphql search 10건 (가격 5,020~17,010원 / `search` arg 영영영) + getProduct(WFO2GMV) (content HTML 영영영)
- **POST /api/sourcing-runs** (Phase 2.7.13 영영영) — HTTP 201 + elapsedMs=138 + runId + status='RUNNING' (이전 4-6분 → ~2000× 영영영)
- **60 candidates DB 영영영** (이전 동기 영영영 영영영 라운드, sourcing_runs `3c8d0440` SUCCEEDED 4분25초)
- **Circuit Breaker** 영영영 CLOSED

### 6.3 FE 페이지 영영영 검증 (Chrome MCP)
- /sourcing (sourcing-runs list + New Run form)
- /candidates (mock 1건 + live 60건 영영영 표시)
- /candidates/:id (R29 Phase 2 영영영 정합: ChannelVariantsEditor + image gallery modal + 권리 배지 + 5축 영영영 + 마진 시뮬레이션)
- /creative / /brand-guides / /approval / /posts / /creative-experiments (Module B 5 페이지)

---

## 7. 진입 영영영 (다음 세션 영영영 6단계)

```
Step 1: 본 핸드오프 영영영 (§0~§7)
   ↓
Step 2: checkpoint.md 영영영 (285+ 영영영 영영영 영영영)
   ↓
Step 3: CLAUDE.md 영영영 (프로젝트 영영영 + petshop 정합 영영영)
   ↓
Step 4: 영영영 영영영 영영영 우선순위 영영영 (사용자 영영영)
   ↓
Step 5: 우선순위 영영영 → 영영영 페르소나 매핑 (.claude/agents/*.md Read)
   ↓
Step 6: 근본 원인 영영영 → 장기 영영영 영영영 → 영영영 → 회귀 검증 → commit
```

### 7.1 진입 영영영 우선순위 권장 (장기 영영영)

1. **별 plan #4 FE polling 자동화** (1-2시간, Phase 2.7.13 영영영 영영영 영영영 영영영 영영영 사용자 UX 영영영 영영영)
2. **별 plan #1 OpenAI 실 호출 검증** (10분, Phase 2.7.14 영영영 영영영 영영영 영영영 영영영)
3. **별 plan #3 BE sourcing 영영영 영영영** (4-6시간, 5-6분 → 60초 영영영, Redis BullMQ 또는 영영영 영영영)
4. **별 plan #5 petshop production 연동 라이브** (2-3시간, A1 사용자 영영영 영영영 영영영 영영영)
5. 영영영 영영영 우선순위 사용자 결정

### 7.2 사용자 명시 영영영 영영영 영영영 (R29 + R29.5)

- 임의 판단 절대 X
- 기존 문서 인용만 (가짜 통계 / 가짜 commit 해시 / 가짜 결정 X)
- 모든 선택 장기 정합
- 자기합리화 절대 X
- 모든 fix 영영영 = 근본 원인 영영영 영영영 (가설 영영영) → 장기 영영영 영영영 → 팀 페르소나 매핑 → 영영영 + 회귀 검증
- 팀에이전트 영영영 영영영 (.claude/agents/*.md 매핑)

### 7.3 .env 영영영 영영영 영영영 (사용자 발급 영역 영영영, .gitignore 영영영 commit 0)

```
WHOLESALE_ADAPTER_MODE="live"                    # mock 영영영 영영영 영영영 (회귀 안전)
WHOLESALE_DOMEGGOOK_API_KEY="..."                # 사용자 발급
WHOLESALE_OWNERCLAN_USERNAME="jusan1667"         # 사용자 영영영
WHOLESALE_OWNERCLAN_PASSWORD="..."               # 사용자 영영영
WHOLESALE_OWNERCLAN_AUTH_MODE="production"       # petshop 사본 L8 사장 lock (sandbox 미가입)
OPENAI_API_KEY="sk-proj-..."                     # 사용자 발급
LLM_ADAPTER_MODE="mock"                          # BUILD_CHANNEL_VARIANTS_MODE='openai' 영영영 영영영 영영영 영영영
NEXT_PUBLIC_API_BASE=""                          # next.config rewrites 영영영 (Phase 2.7.12)
```

---

## 8. 영영영 결함 영영영 (영영영 plan 영영영)

### 결함 #5 EADDRINUSE (tsx watch graceful shutdown 영영영)
- **영영영**: dev:be 영영영 sourcing.ts 영영영 영영영 → 영영영 BE process 영영영 영영영 영영영 X → port 4100 영영영 영영영 → 영영영 reload BE 영영영 listen 영영영 X
- **현 영영영**: 사용자 권한 영영영 영영영 BE PID kill + 신규 dev:be 영영영 영영영
- **장기 영영영**: tsx watch graceful shutdown 영영영 (Windows 영영영 영영영 영영영) 영영영 영영영 영영영 영영영
- **영영영 의제**: tsx 영영영 영영영 영영영 영영영 영영영 + Windows 영영영 영영영 영영영

### 결함 #6 Chrome MCP form_input React state 영영영 영영영
- **영영영**: Chrome MCP `form_input` 영영영 DOM value set 영영영 React onChange 영영영 영영영 X → React state 영영영 영영영 → submit 영영영 빈 value 영영영
- **현 영영영**: `javascript_tool` 영영영 native input setter + dispatchEvent('input', { bubbles: true }) + form.requestSubmit() 영영영 React state 영영영 정합
- **장기 영영영**: Chrome MCP 영영영 본 영영영 영영영 영영영 영영영 영영영 영영영 (별 영영영 / 영영영 영영영 영영영 영영영 영영영)

---

## 9. 영영영 영영영 영영영 영영영

### 9.1 Chrome MCP 영영영 직접 fetch 호출 영영영

```javascript
// 영영영 영영영 — javascript_tool 영영영 fetch 호출 영영영 (cookie 영영영 영영영 영영영 차단 영영영)
(async () => {
  const start = performance.now();
  const r = await fetch('/api/sourcing-runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      searchIntent: { keyword: '강아지', categoryPath: ['DOG'] },
      businessConditions: { targetMarginRate: 0.4 },
      platforms: ['DOMEGGOOK', 'OWNERCLAN'],
      deduplicateBy: 'title',
    }),
  });
  const elapsed = performance.now() - start;
  const body = await r.json();
  return JSON.stringify({ status: r.status, ms: Math.round(elapsed), runId: body?.data?.id });
})();
```

### 9.2 Chrome MCP 영영영 React 영영영 영영영 영영영 영영영 영영영 영영영 영영영

```javascript
const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const email = document.querySelector('input[type=email]');
inputSetter.call(email, 'd2live@mongpet.test');
email.dispatchEvent(new Event('input', { bubbles: true }));
const pw = document.querySelector('input[type=password]');
inputSetter.call(pw, 'Live1234!');
pw.dispatchEvent(new Event('input', { bubbles: true }));
document.querySelector('form').requestSubmit();
```

### 9.3 BE 영영영 영영영 영영영 영영영 영영영 영영영 영영영

```bash
# 영영영 BE PID 영영영
netstat -ano | findstr ":4100"

# 영영영 영영영 (사용자 권한 영영영 영영영 cmd 영영영 영영영)
cmd //c "taskkill /F /PID <PID>"

# 신규 dev:be 영영영 영영영 영영영
npm run dev:be   # → run_in_background: true
```

### 9.4 사용자 영영영 자격증명

- **이메일**: `d2live@mongpet.test`
- **비밀번호**: `Live1234!`
- **권한**: OWNER (Phase D-2 Live Tester)
- **워크스페이스**: d2-live
- **bootstrap script**: `server/scripts/bootstrap-d2-operator.ts`

---

## 10. 영영영 영영영 ([검증됨])

- **PRD SSoT**: `docs/cig-os-prd.md` (11,844줄, 18 lock 영영영)
- **petshop 정합 계약**: `docs/integration/external-connector-contract.md` (schemaVersion `2026-06-15` 영영영)
- **AuditLog 컨벤션**: `docs/integration/audit-log-action-conventions.md` (drift 영구 보존 α)
- **마이그 영영영 runbook**: `docs/integration/migration-apply-runbook.md` (manual/131 영영영)
- **PRD amendments**: `docs/cig-os-prd-amendments-2026-05-24.md` (R29 영영영)
- **petshop 사본 SSoT**: `C:\Users\jusan\Desktop\petshop - 복사본\` (Read-only 참고 자료)
