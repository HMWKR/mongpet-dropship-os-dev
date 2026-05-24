# MongPet CIG OS — 운영자 매뉴얼

> CIG OS 운영자 콘솔(http://localhost:3002 / 운영 https://ops.mongpet.com)에서 일상 업무를 수행하는 절차를 단계별로 정리한다. 본 문서는 운영자가 화면에서 직접 사용할 표현을 따른다.

대상 독자: MongPet 내부 운영자(Owner / Admin / Operator / Viewer)
관련 문서: [`../README.md`](../README.md) · [`DEPLOY.md`](./DEPLOY.md) · [`cig-os-prd.md`](./cig-os-prd.md)

---

## 1. 역할(Role) 매트릭스

콘솔 우상단 사용자 메뉴에 본인 role 이 표시된다. 권한이 없는 액션은 버튼이 disabled 또는 미노출.

| 액션 | OWNER | ADMIN | OPERATOR | VIEWER |
|---|:-:|:-:|:-:|:-:|
| 소싱 Run 생성 / 후보 조회 | ✅ | ✅ | ✅ | 읽기만 |
| 후보 승인(APPROVED) / 보류(HOLD) / 거부(REJECTED) | ✅ | ✅ | ✅ | ❌ |
| Connector dry-run / create-draft | ✅ | ✅ | ✅ | 읽기만 |
| Creative Brief CRUD | ✅ | ✅ | ✅ (생성·수정) | ❌ |
| Creative Brief **삭제** | ✅ | ✅ | ❌ | ❌ |
| 자산 생성(generate) / QA 실행 | ✅ | ✅ | ✅ | ❌ |
| 자산 **승인(APPROVED) / 거부 / 수정요청** | ✅ | ✅ | ❌ | ❌ |
| **QA FAIL override + 승인** (18-lock #8) | ✅ | ✅ | ❌ | ❌ |
| Post schedule / publish / export | ✅ | ✅ | ✅ | 읽기만 |
| Performance Loop sync / overview | ✅ | ✅ | ✅ | 읽기만 |
| Brand Guide CRUD | ✅ | ✅ | ✅ (생성·수정) | ❌ |
| Brand Guide **삭제** | ✅ | ✅ | ❌ | ❌ |
| 사용자 등록(OWNER/ADMIN role 부여) | ✅ | ✅ | ❌ | ❌ |

> RBAC 는 BE API 가 강제한다. UI 가드(버튼 disable·미노출)는 UX 보조이며, 직접 API 호출 시도도 401/403 으로 차단([검증됨] 31 라우트 자동 sweep).

---

## 2. 핵심 워크플로우 (5 모듈)

### 2.1 소싱(Sourcing) — `/sourcing`

목표: 도매 소스에서 SKU 후보를 수집 → 점수·리스크 계산.

1. 사이드바 **"소싱"** 클릭 → 우측 상단 **"New Sourcing Run"** 버튼
2. 폼 입력:
   - **플랫폼**: `DOMEGGOOK` / `OWNERCLAN` / `ONCHANNEL` (현재 MVP 는 `mock` 어댑터)
   - **카테고리**: 펫 의류 등 (PRD §18 lock #1)
   - **키워드 / 가격대 / 마진 임계** 선택
3. **"실행"** → BE 가 어댑터 호출 → `WholesaleSkuSnapshot` + `SourcingCandidate` + `OpportunityScore` 생성
4. 목록의 run 행 클릭 → 상세 summary (총 후보 수, 평균 점수, 리스크 분포)
5. 후보 검토는 다음 §2.2 로 이동

> Run 1건당 후보 산출 수는 어댑터 구현에 따른다. mock 모드는 검증용 1건([검증됨] checkpoint 메모).

### 2.2 후보(Candidates) — `/candidates`

목표: 점수·리스크를 보고 후보를 승인/보류/거부.

1. 사이드바 **"소싱 후보"** → status 필터 (`PENDING` / `APPROVED` / `HOLD` / `REJECTED` / `EXPORTED`)
2. 후보 행 클릭 → 상세
3. 화면 표시: OpportunityScore 막대, RiskSignal 목록(권리불명·재고부족·가격이상 등), 도매 원본 링크
4. 액션 (OPERATOR+):
   - **승인** → `Decision { type:APPROVE }` + `candidate.status=APPROVED`
   - **보류** → `Decision { type:HOLD }` + 사유 입력 (선택)
   - **거부** → `Decision { type:REJECT }` + 사유 입력 (선택)
5. 승인된 후보만 다음 §2.3 Connector 로 송출 가능

### 2.3 Connector (petshop 송출) — `/connector`

목표: 승인 후보를 petshop ProductDraft 로 송출.

1. 사이드바 **"Connector"** → 승인 후보 목록(APPROVED 만)
2. **dry-run**: 후보 선택 → "dry-run" 버튼 — petshop 측 검증만, DB 변경 0
   - 응답이 `ok:false` 면 메시지 확인(필수 필드 누락 등)
3. **create-draft**: dry-run 통과 후 "create-draft" — petshop `ProductDraft` 생성 + CIG OS 측 `ExportJob` 영속
   - 성공 시 candidate.status → `EXPORTED`
4. **Job 이력 탭** — 과거 export 의 status / petshop draftId / 재시도 가능 여부 확인

> **18-lock #2/#3**: create-draft 는 ProductDraft 까지만 생성한다. **petshop 게시 결정은 petshop 운영자**가 별도 콘솔에서 한다. CIG OS 는 "보낸 시점"의 idempotency-key 와 ExportJob 만 책임진다 ([검증됨] Connector E2E 18 PASS, 멱등키 정렬·502 graceful 검증).

### 2.4 Creative (콘텐츠 생성·QA) — `/creative`, `/approval`

목표: 승인 상품을 카드뉴스·광고·피팅 카드 등으로 변환 → Guardrail QA → 승인.

1. 사이드바 **"Creative"** → 우측 **"New Brief"** 버튼
2. Brief 폼: 상품 선택, 채널(`INSTAGRAM` / `THREADS` / `BLOG`...), 톤, 목적, 브랜드 가이드 연결(선택)
3. 저장(201) → brief 상세에서 **"생성(generate)"** → 자산 타입 선택(`CAROUSEL` / `FEED_AD` / `FITTING_CARD` / `THREADS` / `BLOG` / `MOTION_REEL`)
4. 자산 생성 응답에 **`aiDisclosed=true`** 자동 포함 (18-lock #5, AI 표시 의무, [검증됨] DB)
5. 자산 행에서 **"QA 실행"** → Guardrail 5종 중 AI Disclosure + Claim Risk + Product Truth 실행 → status `QA_PASSED` / `QA_FAILED`
   - QA 멱등 (재실행 시 ComplianceCheck/GuardResult 최신 1건으로 교체, $transaction 원자성, [검증됨])
6. **승인 큐(`/approval`)** 로 이동 → QA_PASSED 자산 목록
7. 액션 (OWNER/ADMIN):
   - **승인** → `CreativeApproval { status:APPROVED }`
   - **거부** / **수정 요청**

#### QA FAIL override (18-lock #8)

- QA_FAILED 자산도 OWNER/ADMIN 은 사유 입력 후 override 승인 가능
- `OverrideLog` 영속 — 추적 의무. **사유 미입력 시 차단**(BE 검증)

### 2.5 발행(Posts) + 성과(Performance) — `/posts`, `/performance`

목표: 승인 자산을 채널에 예약·발행 → 성과 수집.

1. 사이드바 **"발행"** → Schedule 폼(자산 ID, 예약 시각, 캡션, 채널 계정)
2. 승인되지 않은 자산은 BE 가 `409 NOT_APPROVED` 반환 (18-lock #6, [검증됨])
3. status 전이: `SCHEDULED` → `PUBLISHED` (수동 export 또는 채널 API)
4. 사이드바 **"성과"** → 기간 선택 → **"동기화"** 버튼 → petshop metrics pull
5. overview 표시: 노출/클릭/AI 피팅 시작률(18-lock #9 1순위 지표)/구매/반품/AI_FITTING_MISMATCH 피드백
6. 결과는 다음 라운드 소싱 점수에 자동 반영(Performance Loop)

> **18-lock #6**: MVP 는 **수동 Export** (Instagram/Threads API 자동 발행은 후속). CIG OS 는 발행 메타데이터만 기록하고 실제 게시는 운영자가 채널에서 수동 수행.

---

## 3. 18 필수결정 lock — 운영 시 반드시 지키는 5종

| # | lock | 운영자 영향 |
|---|---|---|
| **#2/#3** | 외부 승인 ≠ petshop 게시 | CIG OS 에서 "승인"·"create-draft" 해도 **petshop 측 운영자가 별도 게시 결정**. CIG OS UI 의 EXPORTED 상태는 "draft 전달 완료"만 의미 |
| **#5** | AI 표시 의무 | 모든 AI 생성 자산은 `aiDisclosed=true` (자동 부여, 끄지 못함). 발행 시 채널 캡션에 "AI 생성 이미지" 표시 의무 |
| **#4** | 권리 불명 SKU 광고 금지 | `SkuAdEligibility` 가 `unclear` 인 SKU 는 Creative 생성 자체가 차단. 도매 측 라이선스 확인 후 운영자가 명시 승급 |
| **#8** | QA override = OWNER/ADMIN + 사유 + OverrideLog | QA_FAILED 자산을 override 승인하려면 사유 필수. OPERATOR 는 차단. OverrideLog 추적 |
| **#6** | 초기 발행 수동 | MVP 는 자동 발행 0. 운영자가 채널 콘솔에서 직접 게시 |

---

## 4. 트러블슈팅

| 증상 | 원인 (가능성 순) | 해결 |
|---|---|---|
| petshop dry-run/create-draft 가 "petshop 연동 오류" alert (502) | (1) petshop 다운, (2) HMAC 시크릿 불일치, (3) schemaVersion drift, (4) 토큰 만료 | (a) petshop 운영자에 헬스 확인 요청, (b) DevOps 에 secrets store 의 `MONGPET_HMAC_SECRET`/`MONGPET_TOKEN` 동기화 확인, (c) `MONGPET_SCHEMA_VERSION` 양측 일치 확인 |
| 로그인 시 `요청이 많아요. 잠시 후 다시 시도하세요` | 동일 IP 의 login 호출이 **10/min** 초과 (rate-limit) | 1분 대기 후 재시도. 자동화 시드(테스트)는 API 토큰 재사용으로 회피 (E2E helpers 참조) |
| 자산 승인 클릭이 disabled | role 부족 (OPERATOR 는 자산 승인 차단) | OWNER/ADMIN 에 권한 위임 요청 |
| 페이지가 비어 보이고 콘솔에 `404 _next/static/.../chunks/...` | FE dev 서버 stale chunk (개발 환경) | dev 환경: `.next/` 삭제 + `npm run dev:fe` 재시작. production 미발생 ([검증됨] qa-insights `dev 서버 stale chunk` 항목) |
| 새 라우트 첫 진입 시 `Failed to fetch RSC payload ... Falling back to browser navigation` | Next.js 14 dev 모드 transient (self-heal 정상) | 무시. production 미발생 |
| 로그아웃 후 다시 /login 이 자동으로 대시보드로 리다이렉트됨 | 로그인 상태로 /login 접근 시 의도 동작 (AuthGuard) | 정상. 다른 계정으로 전환하려면 로그아웃 후 즉시 다시 로그인 |
| Connector dry-run 응답에 `ok:false, errors:[...]` | 후보 데이터 필드 누락/타입 불일치 | 후보 상세에서 가격·이미지·필수 메타 확인. petshop ImportRequest 스키마와 1:1 정합 필요 |
| QA 실행 결과가 항상 PASS 만 나옴 | 본문에 claim risk 키워드 부재 | 의도된 동작. claim risk 키워드(예: "최저가", "100% 안전")가 본문에 있을 때만 FAIL |

---

## 5. 데이터 위생

- **QA 재실행** — 멱등 (최신 1건만 보존). 동일 자산 QA 3회 실행해도 ComplianceCheck/GuardResult 각 guardType 당 1건 ([검증됨])
- **승인 큐** — APPROVED 자산은 큐에서 자동 제외. 큐가 비어보이면 정상
- **OverrideLog** — 영구 보존. 삭제 UI 없음 (감사 추적용)
- **AuditLog** — Owner override / decision 변경 / Performance sync 등 핵심 행위 영속
- **테스트 시드 정리** — dev/staging 의 OWNER/OPERATOR/VIEWER 계정은 production 에서 제거

---

## 6. 비상 절차

| 상황 | 1차 대응 |
|---|---|
| 모든 운영자 로그인 불가 | DevOps 에 BE 로그(`/api/health`) 확인 요청. JWT_SECRET 변경 직후라면 모든 기존 토큰 무효 → 재로그인 |
| 대량 잘못된 후보 승인 | 후보 상세 → 결정 거부(REJECT). EXPORTED 까지 진행되었다면 petshop 운영자에 draft 회수 요청 |
| AI 표시 누락된 자산 발견 | 즉시 발행 중단 → 자산 거부 → 재생성 (18-lock #5) |
| QA override 남용 의심 | OverrideLog 조회 → 사유·실행자·시각 검토 |

---

## 7. 자주 묻는 질문

**Q. petshop 의 ProductDraft 가 안 보여요.**
A. CIG OS 의 EXPORTED 는 "전달 완료"만 보장. petshop 운영자에 ImportRequest 수신 여부 + Draft 페이지 확인 요청.

**Q. operator 계정으로 자산 승인이 안 됩니다.**
A. 의도 동작(18-lock #8). 자산 승인은 OWNER/ADMIN 권한.

**Q. 로그인 비밀번호를 잊었어요.**
A. 현재 self-service 비밀번호 재설정은 미구현. OWNER 가 BE 측에서 직접 재설정 (의제: 후속 리셋 플로우).

**Q. mock 어댑터 결과를 실 도매 결과로 바꾸려면?**
A. `WHOLESALE_ADAPTER_MODE=live` + 각 도매 API 키 발급 후 환경 변수 갱신. PRD §18 lock #5(실 도매 API 호출제한 검증) 필수.
