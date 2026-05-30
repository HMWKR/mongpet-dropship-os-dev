# 03. 대상 사용자

## 사용자 분류 (RBAC 4 단계 + 외부 1)

CIG OS 운영자 콘솔은 **4단계 RBAC** + petshop 운영자(외부). RBAC 정의는 Prisma `Role` / `Permission` 모델 + `server/src/middleware/auth*.ts` 가드.

| 분류 | 역할 | 사용자 종류 | 인증 |
|---|---|---|---|
| 주 사용자 | OWNER | 사장 1인(또는 공동 창업자 소수) | JWT cookie |
| 주 사용자 | OPERATOR | 소싱·콘텐츠·QA 실무자 다수 | JWT cookie |
| 주 사용자 | ADMIN | OWNER 위임 — 운영자 관리·정책 수정 | JWT cookie |
| 보조 사용자 | VIEWER | 외부 PM·디자이너·법무·CS 등 읽기 전용 | JWT cookie |
| 외부 사용자 | petshop 운영자 | MongPet Select Production 측 운영팀 | CIG OS 콘솔 사용 안 함 — Connector API 만 사용 |

## 사용자별 목적

### OWNER (사장, 주 사용자 #1)

- 소싱·콘텐츠·발행·성과 단일 콘솔에서 의사결정
- override (운영자 결정 뒤집기) 권한 — Audit Log 남김
- Audit Logs 페이지에서 모든 변경 이력 추적
- 운영자 초대/권한 관리 [추정 — `/channel-accounts` 또는 별도 admin 페이지 확인 필요]
- petshop 운영자와 토큰·HMAC·schemaVersion 협업

### OPERATOR (실무자, 주 사용자 #2)

- 소싱 후보 검수 → Approve/Reject/Review 결정
- 후보 태그·코멘트 협업 (`/candidates/[id]`)
- Brief 작성 → Creative 자산 생성 → QA 큐 처리
- petshop 으로 dry-run + create-draft 실행
- Posts 페이지에서 스케줄·발행
- Performance 페이지에서 성과 sync
- **차단**: 최종 승인(approval) override · 사용자 삭제 · 정책 수정

### ADMIN (운영자 관리자)

- OPERATOR 권한 + 운영자 권한 위임·회수
- RuleSet / RuleVersion 수정 (Guardrail 정책 변경 [추정])
- Notification Rules 관리
- override 권한 (OWNER 와 동등) — Audit Log 의무

### VIEWER (외부 협업자, 보조 사용자)

- 읽기 전용 — 모든 페이지 view 가능, write/mutation 0
- 디자이너 — Creative 자산 확인, Brand Guide 참조
- 법무 — Guardrail / Rights Review / UGC Consent 확인
- CS — Audit Logs 로 운영자 결정 근거 확인
- PM — Analytics / Performance 로 KPI 트렌드 모니터링

### petshop 운영자 (외부 사용자)

- **CIG OS 콘솔 직접 사용 안 함**. Connector API 만 호출/수신.
- `POST /api/admin/import/product-drafts/dry-run` 수신 → 자기 측 검증
- `POST /api/admin/import/product-drafts` 수신 → ProductDraft 생성
- ProductDraft 검토 후 직접 게시 결정
- `/api/connector/products` + `/metrics/*` 응답 제공
- 토큰·HMAC 시크릿 발급 + schemaVersion 협상

## 사용자별 주요 행동

| 행동 | OWNER | ADMIN | OPERATOR | VIEWER | petshop |
|---|:-:|:-:|:-:|:-:|:-:|
| 로그인 (`/login`) | ✅ | ✅ | ✅ | ✅ | 자기 콘솔 |
| 대시보드 카드 8종 조회 (`/`) | ✅ | ✅ | ✅ | ✅ (모든 카드) | — |
| Sourcing run 시작 (`/sourcing` new run) | ✅ | ✅ | ✅ | ❌ | — |
| Sourcing run 단건 삭제 | ✅ | ✅ | ❌ [추정] | ❌ | — |
| 후보 검수 결정 Approve/Reject (`/candidates`) | ✅ | ✅ | ✅ | ❌ | — |
| 후보 태그·코멘트 (`/candidates/[id]`) | ✅ | ✅ | ✅ | ❌ (read only) | — |
| 후보 비교 모달 (최대 3건) | ✅ | ✅ | ✅ | ✅ | — |
| Connector dry-run 실행 (`/connector`) | ✅ | ✅ | ✅ | ❌ | 수신 |
| Connector create-draft 실행 | ✅ | ✅ | ✅ | ❌ | 수신 → ProductDraft 생성 |
| Brief 작성 + Creative 생성 (`/creative`) | ✅ | ✅ | ✅ | ❌ | — |
| Brand Guide CRUD (`/brand-guides`) | ✅ | ✅ | ✅ [추정] | ❌ | — |
| Approval Queue 처리 (`/approval`) | ✅ override | ✅ override | ✅ 일반 승인 | ❌ | — |
| Posts schedule/publish (`/posts`) | ✅ | ✅ | ✅ | ❌ | — |
| Performance sync (`/performance`) | ✅ | ✅ | ✅ | ❌ | metrics 응답 제공 |
| Analytics 조회 (`/analytics`) | ✅ | ✅ | ✅ | ✅ | — |
| Ads Spy 조회 (`/ads-spy`) | ✅ | ✅ | ✅ | ✅ | — |
| Audit Logs 조회 (`/audit-logs`) | ✅ | ✅ | ✅ [추정 — 권한 확인] | ✅ | — |
| Rights Review (`/rights-review`) | ✅ | ✅ | ✅ | ✅ | — |
| UGC Consents (`/ugc-consents`) | ✅ | ✅ | ✅ | ✅ | — |
| Channel Accounts 연동 (`/channel-accounts`) | ✅ | ✅ | ❌ [추정] | ❌ | — |
| Notification Rules (`/notification-rules`) | ✅ | ✅ | ❌ [추정] | ❌ | — |
| Wholesale Directory 관리 (`/wholesale-directory`) | ✅ | ✅ | ❌ [추정] | ✅ (read) | — |
| Supplier Size Mappings (`/supplier-size-mappings`) | ✅ | ✅ | ✅ [추정] | ✅ (read) | — |
| Image Search CLIP (`/image-search`) | ✅ | ✅ | ✅ | ✅ | — |

> **표 작성 근거**: 권한 매트릭스 일부는 README 의 OPERATOR "최종 승인·삭제 차단" 명시(✅) + 페이지 목적 기반 추정([추정]) 혼재. 정확한 권한은 `server/src/middleware/auth*.ts` 의 라우트별 `checkRole`/`checkPermission` 호출과 페이지 컴포넌트의 `hasRole()` 가드를 함께 확인해야 함 → **`docs/blueprint/14_AUTH_AND_PERMISSIONS.md`** 에 정확 매트릭스 정리.

## 사용자별 권한 요약 (개념)

| 권한 종류 | OWNER | ADMIN | OPERATOR | VIEWER |
|---|:-:|:-:|:-:|:-:|
| 읽기 (모든 페이지) | ✅ | ✅ | ✅ | ✅ |
| 쓰기 (mutation) | ✅ | ✅ | ✅ (제한) | ❌ |
| 최종 승인 / override | ✅ | ✅ | ❌ | ❌ |
| 사용자/권한 관리 | ✅ | ✅ | ❌ | ❌ |
| 시스템 정책(RuleSet) 변경 | ✅ | ✅ | ❌ | ❌ |
| Audit Log 조회 | ✅ | ✅ | ✅ | ✅ |
| Audit Log 트리거 (필연적 부산물) | ✅ | ✅ | ✅ | ❌ (mutation 없음) |

## 인증 요구

- **인증 방식**: JWT (`@fastify/jwt`) — access 15분 + refresh 30일 회전 (R6 RefreshToken 모델)
- **세션 저장**: HttpOnly cookie. production 은 `__Host-cig_access` + Secure, dev 는 `cig_access`. 이름 정합 깨지면 100% 인증 실패 (`docs/DEPLOY.md` §3.5).
- **첫 OWNER 부트스트랩**: `POST /api/auth/register` 첫 호출이 OWNER 자동 부여, 이후는 OWNER/ADMIN 토큰 필요.
- **rate limit**: login 10/min, 글로벌 100/min (`@fastify/rate-limit`).
- **이탈 감지**: REVOKED 상태 RefreshToken 발견 시 해당 사용자 전체 token 일괄 revoke (memory `refresh-token-rotation.md`).

## 관련 파일

- `prisma/schema.prisma` — `User`, `Role`, `Permission`, `RefreshToken`, `Workspace` 모델
- `server/src/middleware/auth.ts` (+ 보조 미들웨어 파일) — JWT 검증·RBAC 가드
- `server/src/routes/auth.ts` — 회원가입/로그인/refresh/logout
- `src/middleware.ts` — Next 14 edge runtime cookie 검사 (`__Host-cig_access` / `cig_access`)
- `src/components/layout/auth-guard.tsx` — FE 보호 라우트 가드
- `src/hooks/use-auth.ts` — FE 인증 훅
- `README.md` — 테스트 계정 표 (OWNER/OPERATOR/VIEWER)
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — 권한 매트릭스 상세
- `docs/blueprint/06_SCREEN_STRUCTURE.md` — 페이지별 접근 권한

## 확인 필요 사항

- [확인 필요] OPERATOR 의 단건 삭제 / Brand Guide 작성 / Audit Log 조회 / Channel Accounts / Notification Rules / Wholesale Directory / Supplier Size Mappings 권한 정확 매트릭스 — `server/src/middleware/auth*.ts` + 각 라우트 `checkRole` 호출 + 페이지 `hasRole()` 가드 교차 확인 필요. 14번 문서에서 확정.
- [확인 필요] ADMIN 과 OWNER 의 차이 — README 테스트 계정 표에는 ADMIN 부재(OWNER/OPERATOR/VIEWER 3종). ADMIN 은 PRD §18-8 / CLAUDE.md "RBAC (Owner/Admin/Operator)" 에서 언급되지만 시드 0 — 실제 운영에서 ADMIN 이 생성·사용되는지 확인 필요.
- [추정] VIEWER 의 Audit Logs 조회 가능 여부 — 일반적으로 외부 협업자에게 운영자 결정 근거 보여주는 패턴. 실제 라우트 가드 확인 필요.
- [추정] petshop 운영자 측의 별도 콘솔/대시보드 — CIG OS 와 무관. petshop 리포지터리에서 정의.
