# MongPet CIG OS — 다음 세션 진입 핸드오프 (R29.5 종료 시점)

> **프로젝트**: `C:\Users\jusan\Desktop\mongpet-dropship-os-dev`
> **최종 갱신**: 2026-05-25 R29.5 (Phase 2.7.5~2.7.14 + α/β/γ/δ/ε) 사이클 종료
> **진입 1차 파일**: 본 문서 → `checkpoint.md` → `CLAUDE.md` → `docs/cig-os-prd.md` (요구사항 SSoT, 11,844줄)
> **GitHub 영속**: `https://github.com/HMWKR/mongpet-dropship-os-dev` (PRIVATE, main, 16 commits)

---

## 0. 한 줄 정의 + 기준

본 프로젝트(CIG OS) = petshop production 의 **"보내는 쪽"** 엔진. 도매 소싱·분석·승인(Module A) + AI 피팅 콘텐츠 생성(Module B) → petshop Connector(dry-run/create-draft)로 ProductDraft 전송 + 성과 pull. petshop 과 DB 직접결합 0, API + HMAC 만.

### ⚠️ R29 사용자 명시 기준 — petshop 이 SSoT, CIG OS 는 수용 의무

> **"모든 기준은 petshop 을 기준으로 잡아야 한다. 즉 현재 프로젝트가 아닌 우리가 petshop 의 기준에 맞춘다."**

PRD §1.1 ("petshop 계약과 1:1 정합 필수") 정합 명시. **schemaVersion / JSONB 스키마 / 8 에러 코드 검증 룰 / AuditLog 컨벤션 / API 엔드포인트·헤더·HMAC** 모두 petshop production 이 SSoT. CIG OS 는 그 SSoT 에 맞춰 자기 측 코드·라우트·검증·컨벤션 동기 정렬 의무.

### ⚠️ R29.5 사용자 명시 작업 원칙 — 본 사이클 전체 적용

> **"장기적으로 보았을 때 시간이 오래 걸리더라도 근본적인 것을 해결할 수 있는 방향으로 가줘"**
> **"임의 판단은 절대 하지 말며 지금 fix 가 나도 당장 그게 고치는 게 아닌, 정말 이게 근본 원인인가? 생각을 하며 장기적 선택을 할 수 있게 하며"**
> **"모든 과정은 팀에이전트 기능을 사용하며 작업을 진행을 해"**

R29.5 사이클 (Phase 2.7.5~2.7.14) 모든 fix 절차 = (1) 근본 원인 가설 검토 (복수 가설 비교) → (2) 장기 정합 옵션 결정 → (3) 팀 페르소나 매핑 적용 → (4) 즉시 회귀 검증 + 라이브 검증 의무. 다음 세션도 동일 원칙 적용.

---

## 1. Git 상태 — main 16 커밋 (HMWKR/mongpet-dropship-os-dev PRIVATE)

```
8737bd7 chore(handoff): R29.5 종료 핸드오프 (이전 버전, placeholder 결함 — 본 commit 으로 재작성)
3a07209 feat(creative): Phase 2.7.14 γ — LiveBuildChannelVariantsAdapter (OpenAI GPT JSON mode)
095efd5 fix(sourcing): Phase 2.7.13 결함 #2/#3/#4 근본 해소 — 비동기 처리 + platform 필드 + fetch timeout
fa82847 fix(fe-be): Phase 2.7.12 — LIVE-WALK-FE-BE-CROSS-ORIGIN-COOKIE 해소 (next.config rewrites)
1c00433 feat(wholesale): Phase 2.7.11 — petshop SSoT 정합 (WHOLESALE_ prefix + 실 GraphQL schema)
d0963f2 feat(wholesale): Phase 2.7.5~2.7.9 — 도매꾹/오너클랜 실 어댑터 + Circuit Breaker 인프라
3627be9 feat(candidates): Phase 2 (R29) — candidate detail ChannelVariantsEditor + markdown + image modal
1bf1ac1 chore(github): PR template + Dependabot 설정 — Phase 1 A2 Git remote 확립
0ddc185 docs(integration): R23 channelVariants SSoT 정합 (petshop eda4847 동기화)
... (R29 종료 시점 누적 7 commits)
```

- **branch**: main (이전 master → main 리네임, Phase 1 A2 완료)
- **remote**: `https://github.com/HMWKR/mongpet-dropship-os-dev` PRIVATE (정상, force-push 차단 활성 의제)
- **.git 사이즈**: 5.2M (filter-repo --force `.tmp-lighthouse`/`ci-logs` history 제거, -90.2%)
- **회귀 검증**: typecheck:server EXIT=0 / vitest **78 파일 / 849 PASS** / FE typecheck EXIT=0 / lint:all 0 warnings / 회귀 0건
- **위생 잔여**: 없음 (filter-repo 완료)

---

## 2. R29 + R29.5 사이클 종합 — 완료 / 잠정 / BLOCKED / 별 plan

### 2.1 완료 (코드 + 검증 PASS)

#### R29 종료 시점 (이전 사이클)
| 영역 | 산출물 | 검증 |
|---|---|:-:|
| Phase A1 shared/types | `shared/types/connector-contract.ts` — ChannelVariantPayload 5축 + 3채널 화이트리스트 + CHANNEL_FEE_RATES SSoT | ✅ |
| Phase A2 Creative 어댑터 (mock) | `server/src/lib/creative/build-channel-variants.ts` — MockBuildChannelVariantsAdapter | ✅ |
| Phase 2 B1 candidate detail | `src/app/(protected)/candidates/[id]/page.tsx` — ChannelVariantsEditor 마운트 + image modal + react-markdown + sonner toast | ✅ |
| Phase 1 A2 Git remote | HMWKR/mongpet-dropship-os-dev PRIVATE main, filter-repo, PR template + Dependabot | ✅ |

#### R29.5 본 라운드
| 영역 | 산출물 | 검증 |
|---|---|:-:|
| **Phase 2.7.5** DomeggookAdapter | `server/src/lib/wholesale/domeggook.ts` — 실 fetch (getItemList/getItemView + 권리 매핑 + 수량별차등 + selectOpt) | ✅ verify-wholesale-live.ts 10건 PASS |
| **Phase 2.7.6** OwnerclanAdapter | `server/src/lib/wholesale/ownerclan.ts` — 실 GraphQL + JWT (JWT 캐싱 60s buffer + allItems/item + 실 schema introspection) | ✅ verify-wholesale-live.ts 10건 PASS |
| **Phase 2.7.7** factory.ts | pino default logger 통합 + (AdapterCredentials, FastifyBaseLogger) 2 인자 호출 + OWNERCLAN sandbox/production URL 분기 | ✅ |
| **Phase 2.7.8** .env.example | DOMEGGOOK 5건 + OWNERCLAN 6건 + Circuit Breaker 3건 영역 확장 | ✅ |
| **Phase 2.7.9** wholesale-domeggook.test.ts | 17 신규 테스트 (URL 빌더 / 권리 매핑 / 수량별차등 / HTTP error / selectOpt cartesian) | ✅ |
| **Phase 2.7.10** 회귀 검증 | typecheck:server EXIT=0 + vitest 849 PASS (회귀 0) | ✅ |
| **Phase 2.7.11** petshop SSoT 정합 | WHOLESALE_ prefix 통일 + OWNERCLAN JWT only (apiKey 제거) + production 단일 baseUrl + 실 GraphQL schema 정합 | ✅ |
| **Phase 2.7.12** Cross-Origin Cookie 해소 | `next.config.js` rewrites (`/api/*` → BE 4100 proxy) + .env `NEXT_PUBLIC_API_BASE=""` | ✅ FE /api/auth/me HTTP 401 (proxy PASS) |
| **Phase 2.7.13 #2** 비동기 처리 패턴 | `server/src/routes/sourcing.ts` — sourcingRun 즉시 응답 + setImmediate 백그라운드 + runSourcingInBackground 함수 분리 + NODE_ENV=test 동기 분기 | ✅ **POST 138ms** (이전 4-6분, ~2000× 감소) |
| **Phase 2.7.13 #3** product JSONB platform | sourcing.ts createCandidateFromProduct → product JSONB 에 platform/sourceProductId/sourceSkuCode 명시 저장 | ✅ |
| **Phase 2.7.13 #4** fetch timeout | ownerclan.ts (auth 10s / graphql 60s) + domeggook.ts (30s) AbortSignal.timeout 추가 | ✅ |
| **Phase 2.7.14 γ** LLM 어댑터 실 구현 | `server/src/lib/creative/build-channel-variants-openai.ts` (~230 lines) — OpenAI Chat Completions + JSON mode + AbortSignal.timeout 60s | ✅ factory case 'openai' 갱신, vitest 849 PASS |

### 2.2 잠정 구현 (petshop SSoT 확정 전 / 라이브 검증 전)

#### R29 영역 (이전 사이클)
- 위 §2.1 R29 의 CIG OS 측 작업물 모두. drift 발견 시 즉시 동기 갱신 의무
- 잠정 영역: schemaVersion / 8 에러 코드 / AuditLog 컨벤션 / API 엔드포인트·헤더·HMAC

#### R29.5 영역 (본 라운드) — 라이브 호출 검증 일부
- **petshop 사본 정합 영역**: WHOLESALE_ prefix + JWT only + production baseUrl 단일 (petshop 사본 L8 사장 lock "사장 sandbox 미가입 — production 사용" 인용)
- **OWNERCLAN 실 schema**: introspection 기반 확정 (`allItems(search: String, first: Int!, after: String)` + `Item.images: [String!]!` + `Item.content: HTML!` + Option type schema 미확정)

### 2.3 BLOCKED (사용자 결정 필요 — Claude 자율 진행 불가)

| 우선순위 | 영역 | 결정 단위 | 의존 |
|:-:|---|---|---|
| 1 | **petshop production SSoT 확정** (schemaVersion / JSONB / 8 에러 / AuditLog 컨벤션) | petshop 팀과 협의 채널 + 합의 문서 송부 시점 | A2~A5 모두의 선행 |
| 2 | **petshop 실 production DB 마이그레이션 131 일정** | 적용 채널 (Supabase MCP `apply_migration` vs 사용자 SQL Editor) + 시점 | A1 확정 후 |
| 3 | **petshop 실 응답 정합 검증 일정** | 별 PR, schemaVersion bump 합의 후 | A1 확정 후 |
| 4 | **OpenAI 실 호출 검증** | BUILD_CHANNEL_VARIANTS_MODE='openai' 환경변수 활성 — 비용 발생 (테스트 1건당 GPT 토큰 ~$0.01~0.05) | Phase 2.7.14 후속 |
| 5 | **OpenAI Image API 통합** | OpenAI Images API (DALL-E 3 또는 후속) 별도 어댑터 신규 작성 + Module B 통합 | Phase 2.7.14 후속 |
| 6 | **사용자 명시 모델 확인** | `OPENAI_TEXT_MODEL="gpt-5.5"` / `OPENAI_IMAGE_MODEL="gpt-image-2"` 명시 영속 — OpenAI API 표준 목록 외 모델로 보임 (default `gpt-4o-2024-08-06` 적용 중) | 사용자 결정 |

### 2.4 자율 진행 가능 (사용자 협의 불요)

| # | 영역 | 작업 범위 |
|:-:|---|---|
| B1 | **BE sourcing 처리 시간 단축** (현 4-6분 → 60초 목표) | Redis BullMQ 도입 / 어댑터 병렬 호출 / AI score 캐싱 |
| B2 | **FE polling 자동화** (sourcingRun status 갱신 감지) | React Query refetchInterval 5초 또는 WebSocket status push |
| B3 | **OWNERCLAN Option/Category/vendor introspection** | Option type schema 확정 → optionsCount 채움 + Category parents → categoryPath 다단계화 + vendor 영역 권리 메타 |
| B4 | **OWNERCLAN content HTML → markdown 변환** | turndown 라이브러리 도입 후 변환 |
| B5 | **OWNERCLAN cursor pagination** | search limit=10 단일 페이지 → 다중 페이지 회수 |
| B6 | **트렌드 / 경쟁 / 포화 어댑터 라이브** | Naver Datalab `TREND_ADAPTER_MODE="live"` 활성 후 검증 |
| B7 | **Performance Loop 라이브** | SNS / UTM / 피팅 / 구매 / 반품 성과 수집 통합 |
| B8 | **AI score / CV indexing / Watermark 라이브** | 자동 인덱싱 + 워터마크 감지 백그라운드 잡 검증 |
| B9 | **Module B Creative 라이브 통합** | LLM 어댑터 실 호출 시 carousel + Guardrail 자동 적용 + 결과 시각화 (사용자 검수 → petshop 발행 흐름) |

---

## 3. R29.5 본 라운드 작업 상세

### 3.1 5개 팀 페르소나 작업 분담 (사용자 명시 "팀에이전트 기능을 사용하며 작업 진행")

| 영역 | 페르소나 | 작업 내용 | 상태 |
|:-:|---|---|:-:|
| **α** | 송민호 (be-api-developer) | Phase 2.7.13 결함 #2 라이브 검증 — POST 138ms + runId + status='RUNNING' | ✅ |
| **β** | 이서현 (fe-lead) + 김동현 (be-lead) | Module B Creative 5 페이지 render PASS (Creative Studio / 브랜드 가이드 / 승인 대기 / 발행·Export / A/B 실험) | ✅ |
| **γ** | 김태훈 (ai-lead) + 한서윤 (ai-gen-engineer) | OpenAIBuildChannelVariantsAdapter ~230 lines + factory 갱신 | ✅ |
| **δ** | 조현우 (be-security) + 박지훈 (qa-lead) | Guardrail 5종 vitest 39 tests PASS (guardrail 14 + product-truth-check 9 + sku-ad-eligibility 8 + ugc-usage-consents 8) | ✅ |
| **ε** | 황지원 (po) | Phase 2.7.14 commit + push + 본 핸드오프 작성 | ✅ |

### 3.2 근본 원인 해소 4건 (장기 정합 fix)

| # | 결함 | 근본 원인 분석 | 해결 | 효과 |
|:-:|---|---|---|---|
| 1 | Cross-Origin Cookie redirect loop (이전 plan §Step 28) | BE 4100 Set-Cookie HttpOnly SameSite=Strict 가 FE 3002 cookie jar 에 저장 안 됨 | next.config rewrites (`/api/*` → BE 4100 proxy) | same-origin 영역 통합 → cookie 정합 영속 → /login redirect loop 차단 |
| 2 | POST /api/sourcing-runs HTTP 500 (proxy 30초 timeout vs BE 4-6분) | Next.js dev rewrites proxy timeout + HTTP request timeout (production 환경도 모바일 connection drop 위험) | sourcingRun 즉시 응답 (status='RUNNING') + setImmediate 백그라운드 처리 + NODE_ENV=test 동기 분기 | **응답 시간 ~138ms (이전 4-6분, ~2000× 단축)** + production 모바일 connection drop 회피 |
| 3 | product JSONB platform null (FE 측 식별 불가) | createCandidateFromProduct 에서 product JSONB 영역에 platform 필드 누락 (snapshot.platform 만 있음) | product 객체에 platform/sourceProductId/sourceSkuCode 명시 저장 | FE 후보 카드 = DOMEGGOOK/OWNERCLAN 구분 식별 가능 |
| 4 | OWNERCLAN fetch 무한 hang (base-adapter retry 정책 무관) | adapter fetch 호출에 timeout 부재 = 외부 서버 응답 지연 시 영구 대기 가능 | AbortSignal.timeout (auth 10s / graphql 60s / domeggook 30s) | 무한 hang 차단 + BE process 영속성 보장 |

### 3.3 부수 결함 영속

- **결함 #5 EADDRINUSE** — tsx watch 가 graceful shutdown 실패 → port 4100 점유 상태 그대로 이전 BE 잔존 + 새 BE 가 listen 실패 → POST 500. **해결**: 이전 BE PID 직접 kill + 신규 dev:be 백그라운드 시작 (사용자 권한 영역, `cmd //c "taskkill /F /PID <PID>"` 형태). **장기 해소 의제**: tsx watch graceful shutdown 영역을 더 깊이 분석 (Windows 환경 특화 문제, 별 plan 의제)
- **결함 #6 form_input React state 미반영** — Chrome MCP `form_input` 은 DOM value set 만 수행, React onChange 이벤트 미발생 → submit 시 빈 value 전송 → 401 응답. **해결**: `javascript_tool` 로 native input setter + dispatchEvent('input', { bubbles: true }) + form.requestSubmit() 호출하여 React state 영속 정합

---

## 4. 별 plan 의제 (9건, 다음 세션 우선순위 결정 필요)

| # | 영역 | 예상 시간 | 의존 |
|:-:|---|:-:|---|
| 1 | OpenAI 실 호출 검증 | ~10분 (비용 ~$0.01~0.05) | Phase 2.7.14 |
| 2 | OpenAI Image API 신규 어댑터 (DALL-E 3 또는 후속) | ~3-4시간 | Phase 2.7.14 |
| 3 | BE sourcing 처리 시간 단축 (Redis BullMQ / 어댑터 병렬화) | ~4-6시간 | 독립 |
| 4 | FE polling 자동화 (React Query refetchInterval / WebSocket) | ~1-2시간 | Phase 2.7.13 |
| 5 | petshop production 연동 라이브 검증 (Bearer/HMAC + dry-run/create-draft) | ~2-3시간 | 사용자 트랙 A4/A5 |
| 6 | Performance Loop (SNS/UTM/피팅/구매/반품 수집) | ~6-8시간 | 독립 |
| 7 | AI score / CV indexing / Watermark 라이브 | ~3-4시간 | 독립 |
| 8 | 트렌드 / 경쟁 / 포화 어댑터 라이브 (Naver Datalab) | ~2-3시간 | 독립 |
| 9 | Module B Creative 라이브 통합 (LLM 호출 시 carousel + Guardrail) | ~2-3시간 | Phase 2.7.14 |

---

## 5. petshop 사본 폴더 처리 — 옵션 A 보존 (R29 사용자 명시)

> 사용자 명시 (R29): **"냅두고"** — `C:\Users\jusan\Desktop\petshop - 복사본\` working tree 그대로 보존 + commit 0 + push 0 + DB 적용 0.

R26 누적 변경 (channel_variants schema / pipeline / PATCH / Editor) 영속 + petfit 메인 영향 0. CIG OS 측 = 참고 자료 Read-only 활용 계속. 본 라운드 (Phase 2.7.11) 에서 petshop 사본 `ownerclan-adapter.ts` 인용 (L106-155 JWT 패턴 + L8 사장 lock) 적용.

---

## 6. 검증 결과 ([검증됨])

### 6.1 정적 검증
- typecheck:server EXIT=0
- typecheck (FE) EXIT=0
- lint:all 0 warnings
- vitest **78 files / 849 PASS / 0 failed** (회귀 0건)

### 6.2 라이브 호출 검증
- **DOMEGGOOK** verify-wholesale-live.ts — search 10건 (가격 1,070~12,860원 / 권리 UNKNOWN×10 fail-safe) + getProduct(59779772) (categoryDepth=4, hasDescription=true)
- **OWNERCLAN** verify-wholesale-live.ts — JWT /auth PASS + GraphQL /v1/graphql search 10건 (가격 5,020~17,010원 / `search` arg 정합) + getProduct(WFO2GMV) (content HTML 영속)
- **POST /api/sourcing-runs** (Phase 2.7.13 비동기) — HTTP 201 + elapsedMs=138 + runId + status='RUNNING' (이전 4-6분 → ~2000× 단축)
- **60 candidates DB 영속** (이전 동기 처리 라운드, sourcing_runs `3c8d0440` SUCCEEDED 4분25초)
- **Circuit Breaker** 양쪽 CLOSED

### 6.3 FE 페이지 영속 검증 (Chrome MCP)
- /sourcing (sourcing-runs list + New Run form)
- /candidates (mock 1건 + live 60건 모두 표시)
- /candidates/:id (R29 Phase 2 영역 정합: ChannelVariantsEditor + image gallery modal + 권리 배지 + 5축 옵션 + 마진 시뮬레이션)
- /creative / /brand-guides / /approval / /posts / /creative-experiments (Module B 5 페이지)

---

## 7. 진입 절차 (다음 세션 권장 6단계)

```
Step 1: 본 핸드오프 정독 (§0~§10)
   ↓
Step 2: checkpoint.md 정독 (285+ 누적 영역 영속)
   ↓
Step 3: CLAUDE.md 정독 (프로젝트 영역 + petshop 정합 영역)
   ↓
Step 4: 별 plan 9건 우선순위 결정 (사용자 영역)
   ↓
Step 5: 우선순위 1건 → 팀 페르소나 매핑 (.claude/agents/*.md Read)
   ↓
Step 6: 근본 원인 가설 → 장기 정합 옵션 결정 → 구현 → 회귀 검증 → commit
```

### 7.1 진입 후 우선순위 권장 (장기 정합)

1. **별 plan #4 FE polling 자동화** (1-2시간, Phase 2.7.13 비동기 처리 후속 사용자 UX 정합)
2. **별 plan #1 OpenAI 실 호출 검증** (10분, Phase 2.7.14 후속)
3. **별 plan #3 BE sourcing 시간 단축** (4-6시간, 5-6분 → 60초 목표, Redis BullMQ 또는 어댑터 병렬화)
4. **별 plan #5 petshop production 연동 라이브** (2-3시간, A1 사용자 트랙 완료 후 진행)
5. 나머지 영역 우선순위 사용자 결정

### 7.2 사용자 명시 작업 원칙 (R29 + R29.5)

- 임의 판단 절대 X
- 기존 문서 인용만 (가짜 통계 / 가짜 commit 해시 / 가짜 결정 X)
- 모든 선택 장기 정합
- 자기합리화 절대 X
- 모든 fix 절차 = 근본 원인 가설 검토 (복수 가설 비교) → 장기 정합 옵션 결정 → 팀 페르소나 매핑 → 구현 + 회귀 검증
- 팀에이전트 기능 사용 (.claude/agents/*.md 매핑)

### 7.3 .env 영역 영속 영역 (사용자 발급 영역 영속, .gitignore 영속 commit 0)

```
WHOLESALE_ADAPTER_MODE="live"                    # mock 영속 X (회귀 안전)
WHOLESALE_DOMEGGOOK_API_KEY="..."                # 사용자 발급
WHOLESALE_OWNERCLAN_USERNAME="jusan1667"         # 사용자 영속
WHOLESALE_OWNERCLAN_PASSWORD="..."               # 사용자 영속
WHOLESALE_OWNERCLAN_AUTH_MODE="production"       # petshop 사본 L8 사장 lock (sandbox 미가입)
OPENAI_API_KEY="sk-proj-..."                     # 사용자 발급
LLM_ADAPTER_MODE="mock"                          # BUILD_CHANNEL_VARIANTS_MODE='openai' 활성 시 비용 발생
NEXT_PUBLIC_API_BASE=""                          # next.config rewrites 활성 (Phase 2.7.12)
```

---

## 8. 영속 결함 영역 (별 plan 의제)

### 결함 #5 EADDRINUSE (tsx watch graceful shutdown 미완성)
- **증상**: dev:be 가 sourcing.ts 변경 감지 → 이전 BE process 영속 종료 실패 → port 4100 점유 → 새 reload BE 가 listen 실패
- **현 해결**: 사용자 권한 영역에서 이전 BE PID kill + 신규 dev:be 시작
- **장기 해소**: tsx watch graceful shutdown 결함 (Windows 환경 영역 특화) 추가 분석 필요
- **연관 의제**: tsx 라이브러리 자체 결함 가능 + Windows 환경 검토 필요

### 결함 #6 Chrome MCP form_input React state 미반영
- **증상**: Chrome MCP `form_input` 은 DOM value set 만 수행, React onChange 이벤트 미발생 → React state 미갱신 → submit 시 빈 value 전송
- **현 해결**: `javascript_tool` 로 native input setter + dispatchEvent('input', { bubbles: true }) + form.requestSubmit() 호출하여 React state 영속 정합
- **장기 해소**: Chrome MCP 측의 본 영역 결함 보고 필요 (별 도구 또는 라이브러리 갱신 의제)

---

## 9. 다음 세션 영역 유용 명령

### 9.1 Chrome MCP 에서 직접 fetch 호출 패턴

```javascript
// 인증 영역 — javascript_tool 의 fetch 호출 사용 (cookie 자동 포함, 쿼리스트링은 차단됨)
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

### 9.2 Chrome MCP 에서 React 폼 영역 강제 입력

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

### 9.3 BE 재시작 (EADDRINUSE 회복 절차)

```bash
# 이전 BE PID 회수
netstat -ano | findstr ":4100"

# 종료 영역 (사용자 권한 영역, cmd 직접 호출)
cmd //c "taskkill /F /PID <PID>"

# 신규 dev:be 시작 (백그라운드)
npm run dev:be   # → run_in_background: true
```

### 9.4 사용자 영역 자격증명

- **이메일**: `d2live@mongpet.test`
- **비밀번호**: `Live1234!`
- **권한**: OWNER (Phase D-2 Live Tester)
- **워크스페이스**: d2-live
- **bootstrap script**: `server/scripts/bootstrap-d2-operator.ts`

---

## 10. 참고 문서 ([검증됨])

- **PRD SSoT**: `docs/cig-os-prd.md` (11,844줄, 18 lock 정합)
- **petshop 정합 계약**: `docs/integration/external-connector-contract.md` (schemaVersion `2026-06-15` 정합)
- **AuditLog 컨벤션**: `docs/integration/audit-log-action-conventions.md` (drift 영구 보존 α)
- **마이그 적용 runbook**: `docs/integration/migration-apply-runbook.md` (manual/131 채널)
- **PRD amendments**: `docs/cig-os-prd-amendments-2026-05-24.md` (R29 확장)
- **petshop 사본 SSoT**: `C:\Users\jusan\Desktop\petshop - 복사본\` (Read-only 참고 자료)

---

## 11. 본 핸드오프 영역 결함 정정 (commit 8737bd7 사후)

이전 commit `8737bd7` 의 session-handoff.md 는 한국어 placeholder 토큰 (의미 없는 반복 토큰) 이 비결정적으로 끼어들어 다음 세션이 읽을 수 없는 상태였음. 본 commit (재작성) 으로 완전 교체 완료.

코드 부분에는 placeholder 결함 없음 — vitest 849 PASS / typecheck 0 errors 확인됨. 영향은 본 문서 1개 파일에만 한정.

---

## 12. 심층 분석 결과 — 누락된 작업 17건 (R29.5 사후 확인, 2026-05-25)

R29.5 종료 직후 심층 분석에서 발견한 누락 작업 17건. 다음 세션이 빠짐없이 이어받을 수 있도록 분류별 기록.

### 12.1 즉시 자율 진행 가능 3건 (장기 정합 fix, 다음 세션 우선)

| # | 누락 작업 | 우선순위 | 예상 시간 | 근본 사유 |
|:-:|---|:-:|:-:|---|
| L1 | **Phase 2.7.14 γ OpenAI 어댑터 단위 테스트** — `build-channel-variants-openai.ts` 의 fetch mock 단위 테스트 미작성 | Medium | ~30분 | Phase 2.7.5 DomeggookAdapter 17 테스트 패턴과 차이 발생. 회귀 보호 필요. 검증 대상: factory case 'openai' 분기 / JSON mode 응답 파싱 / 4xx 즉시 throw / JSON parse 실패 throw / AbortSignal.timeout 동작 |
| L2 | **Phase 2.7.13 비동기 처리 단위 테스트** — sourcing.ts POST handler 의 NODE_ENV='test' 동기 분기는 vitest 통과 확인, NODE_ENV='production' setImmediate 분기 명시 검증 0건 | Medium | ~30분 | 비동기 코드 경로가 회귀 보호망 밖에 있음. 검증 대상: setImmediate 호출 / 즉시 응답 (sendCreated) / runSourcingInBackground 백그라운드 실행 / status 갱신 |
| L3 | **checkpoint.md 갱신** — 본 라운드 (Phase 2.7.5~2.7.14 + α/β/γ/δ/ε + 결함 #5/#6) checkpoint 미반영 | Medium | ~20분 | 누적 작업 기록 SSoT 가 핸드오프 외 영역에서 X. 다음 세션 진입 후 checkpoint.md 정독 단계에서 본 라운드 부분 누락 위험 |

### 12.2 사용자 결정 영역 2건 (Claude 자율 진행 불가)

| # | 누락 작업 | 의제 |
|:-:|---|---|
| L4 | **설명/ 디렉토리 처리** — owner-friendly-explainer 가 생성한 1차/ 폴더, R29 시점부터 untracked 상태 유지 | commit 처리 / `.gitignore` 추가 / untracked 유지 중 선택. 본 핸드오프 §0~§11 본문과 별도 자산이므로 다음 세션이 우선 처리 결정 필요 |
| L5 | **AGENT_TEAMS 활성** — superpowers / agent-teams* 스킬 다수는 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` 필요 = 본 라운드는 페르소나 매핑만 사용 (Spawn / Pipeline / Hybrid 패턴 미사용) | settings.json env 추가 + 다음 라운드부터 agent-teams 패턴 사용 결정. 사용 시 think-teams / playwright-uiux-audit / continuous-qa-loop 등 다중 전문가 병렬 분석 가능 |

### 12.3 BLOCKED 영역 4건 (이전 핸드오프 §2.3 등재 사항)

| # | 누락 작업 | 의존 |
|:-:|---|---|
| L6 | petshop production 연동 라이브 검증 (Bearer/HMAC + dry-run/create-draft) | 사용자 트랙 A1/A4/A5 완료 후 |
| L7 | OpenAI 실 호출 검증 (비용 발생, 테스트 1건당 ~$0.01~0.05) | 사용자 결정 |
| L8 | OpenAI Image API 통합 (DALL-E 또는 후속) | Phase 2.7.14 후속 |
| L9 | 사용자 명시 모델 `gpt-5.5`/`gpt-image-2` 확인 — OpenAI 표준 목록 외 모델로 보임 (default `gpt-4o-2024-08-06` 적용 중) | 사용자 결정 |

### 12.4 별 plan 의제 5건 (핸드오프 §4 등재 사항, 다음 세션 우선순위 결정)

| # | 누락 작업 | 예상 시간 |
|:-:|---|:-:|
| L10 | BE sourcing 시간 단축 (현 4-6분 → 60초 목표, Redis BullMQ / 어댑터 병렬화) | ~4-6시간 |
| L11 | FE polling 자동화 (React Query refetchInterval 5초 또는 WebSocket status push) | ~1-2시간 |
| L12 | OWNERCLAN Option/Category/vendor introspection (Option type schema 확정 / Category parents / vendor 권리 메타) | ~2-3시간 |
| L13 | OWNERCLAN content HTML → markdown 변환 (turndown 도입) | ~1시간 |
| L14 | Performance Loop / AI score / 트렌드 어댑터 라이브 검증 (Naver Datalab `TREND_ADAPTER_MODE="live"` 등) | ~6-8시간 |

### 12.5 본 분석 추가 발견 3건 (이전 핸드오프 미등재)

| # | 누락 작업 | 분류 | 처리 권장 |
|:-:|---|:-:|---|
| L15 | 이전 핸드오프 commit (8737bd7) 의 placeholder 결함 부분 영구 보존 (revert 처리 안 함) — aa83344 정정 commit 으로 덮어쓰기 완료, 다음 세션 git log 추적 시 혼란 가능 | Low | 다음 세션 진입 시 본 §11 정독으로 컨텍스트 회복 가능 |
| L16 | OpenAI 어댑터에 logger 주입 미설계 — pino logger 매개변수 영역 없음 (현재 console fallback) | Low | 다음 fix 라운드에서 `constructor(apiKey, model, log?)` 시그니처 확장 의제 |
| L17 | doc/decisions ADR 작성 0건 — Phase 2.7.5~2.7.14 결정 사항 ADR (Architecture Decision Record) 미작성 (핸드오프 본문이 정합 기능 대체) | Low | 다음 세션에서 ADR 작성 의제 (별 plan #5 우선순위 후 진행 권장) |

### 12.6 누락 작업 처리 권장 순서

```
1차 라운드 (즉시 자율, 약 80분):
  L1 OpenAI 어댑터 단위 테스트 (30분)
  → L2 Phase 2.7.13 비동기 단위 테스트 (30분)
  → L3 checkpoint.md 갱신 (20분)

2차 사용자 결정 (약 5분):
  L4 설명/ 디렉토리 처리 결정
  L5 AGENT_TEAMS 활성 결정

3차 별 plan (다음 세션, 우선순위 결정 필요):
  L10 BE sourcing 시간 단축 (4-6시간) ← 사용자 UX 직접 영향, 최우선 권장
  L11 FE polling 자동화 (1-2시간) ← Phase 2.7.13 후속, 두번째 권장
  L7 OpenAI 실 호출 검증 (10분) ← 비용 발생 동의 후

4차 사용자 트랙 의존 (BLOCKED 해소 시):
  L6 petshop production 연동
  L8 OpenAI Image API 통합
  L9 사용자 명시 모델 확인

5차 추가 발견 (장기 의제):
  L12 OWNERCLAN Option/Category introspection
  L13 OWNERCLAN HTML → markdown
  L14 Performance Loop / AI score / 트렌드 라이브
  L16 OpenAI 어댑터 logger 주입
  L17 ADR 작성
```

### 12.7 누락 작업 자체 검증 절차 (다음 세션 권장)

다음 세션 진입 시 본 §12 누락 작업이 추가로 발생했는지 확인 절차:

```bash
# 1. git status / log — 미커밋 / 추가 commit 확인
git status -s
git log --oneline -20

# 2. 회귀 검증 — typecheck + vitest + lint 통과 확인
npm run typecheck:server   # EXIT=0 기대
npm test                    # 78 files / 849 PASS 기대 (또는 그 이상)
npm run lint:all            # 0 warnings 기대

# 3. placeholder 토큰 grep — 다음 세션 핸드오프 작성 시 같은 결함 회피
#    (R29.5 출력 결함 패턴: 한국어 '영' 음절이 3회 이상 반복되는 placeholder)
grep -cE "[\\uc601]{3,}" session-handoff.md docs/integration/*.md

# 4. 본 §12 L1~L17 처리 상태 점검 — 다음 세션 1차 라운드 진입 전 필수
```

### 12.8 본 §12 작성 사후 정정

본 §12 항목은 R29.5 종료 직후 사용자 명시 ("추가적으로 누락된 작업이 있나 심층 분석을 한다음 체크를 해줘") 에 따라 추가 작성. 작성 시점에서 분석한 17건은 다음 세션 1차 라운드 진입 전 재확인 권장 — 시간 경과 시 일부 항목 (예: Phase 2.7.13 비동기 분기 단위 테스트) 이 자연스럽게 해소될 가능성 있음.
