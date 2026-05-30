# 14. 인증과 권한

## 인증 사용 여부

✅ **사용** — JWT cookie 기반 (`@fastify/jwt`). 4단계 RBAC (OWNER / ADMIN / OPERATOR / VIEWER).

## 인증 모델 (Phase 2, 2026-05-23)

### 토큰 정책

| 토큰 | 수명 | 저장 | 회전 |
|---|---|---|---|
| access | **15분** | HttpOnly cookie `__Host-cig_access` (prod) / `cig_access` (dev) — Secure, SameSite=Strict, Path=/ | refresh 시 새 토큰 |
| refresh | **30일** | HttpOnly cookie `__Host-cig_refresh` (prod) / `cig_refresh` (dev) | 매 refresh 호출 시 새 토큰 발급 + 이전 토큰 revoke |

### Cookie 이름 분기 ([검증됨] `server/src/lib/auth-cookies.ts:33-39` per DEPLOY.md §3.5)

```typescript
// production
__Host-cig_access  + Secure + HttpOnly + SameSite=Strict + Path=/
// dev
cig_access         + HttpOnly + SameSite=Strict + Path=/
```

- **`__Host-` prefix 요구사항**: Secure + Path=/ + Domain 없음
- **localhost HTTP**: `Secure` cookie 저장 불가 → dev 는 prefix 없는 평문 cookie

### FE/BE NODE_ENV 정합 강제 (DEPLOY.md §3.5)

| 시나리오 | FE build | BE runtime | 결과 |
|---|:-:|:-:|---|
| 정합 (prod) | production | production | ✅ 정상 |
| 정합 (dev) | dev | dev | ✅ 정상 |
| 어긋남 #1 | production | dev | ❌ middleware 가 `__Host-` 기대 vs BE 평문 → 모든 보호 라우트 /login redirect |
| 어긋남 #2 | dev | production | ❌ middleware 가 평문 기대 vs BE `__Host-`+Secure → localhost HTTP 브라우저 거부 |

→ **부분 배포 금지** — FE/BE 동시 배포 강제. CI Lighthouse setup 3/3 PASS 가 정합 자동 검증.

## 로그인 구조

### `POST /api/auth/login`

```
Request:  { "email": "owner@mongpet.test", "password": "..." }
Response: { "success": true, "data": { "user": {...} } }
Headers:  Set-Cookie: __Host-cig_access=...; HttpOnly; Secure; SameSite=Strict; Path=/
          Set-Cookie: __Host-cig_refresh=...; HttpOnly; Secure; SameSite=Strict; Path=/
```

- 자격증명 실패: `401 INVALID_CREDENTIALS`
- rate-limit: **10/min** per IP (login route 별도)
- response body 의 `token` 필드는 backwards-compat 일시 유지 (FE 는 무시 — Phase 2 cookie SSoT)

## 회원가입 구조

### `POST /api/auth/register`

- **첫 호출**: 무인증 — 자동 OWNER 부여 (DB 빈 상태 한정)
- **이후 호출**: OWNER 또는 ADMIN 토큰 필수
- 운영자 추가 / VIEWER 초대 / OPERATOR 신규 모두 본 endpoint
- 본 endpoint 의 401 은 silent refresh 대상 아님 (`SILENT_REFRESH_EXEMPT`)

### 첫 OWNER 부트스트랩 (README)
```bash
curl -X POST http://localhost:4100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@mongpet.test","password":"changeme123","name":"Owner"}'
```

## 세션 / 토큰 흐름

### 정상 흐름
```
[FE] login → BE issues access + refresh cookies
[FE] subsequent fetch → cookie 자동 송신 (credentials: 'include')
[BE] jwt extractToken: cookie 우선 → Authorization Bearer fallback
[BE] jwt verify → 라우트 핸들러 진입
```

### 만료/탈취 흐름 (silent refresh + REVOKED 감지)
```
access 만료 → 401 → FE acquireRefresh() mutex → POST /api/auth/refresh
  → BE refresh-token.ts: refresh cookie 검증
       ├─ 정상 → 새 access + 새 refresh 회전 + 이전 refresh revoke
       │   → FE 재시도 1회 → 성공
       └─ REVOKED 발견 (탈취 의심)
            → 해당 사용자의 모든 RefreshToken 일괄 revoke (memory `refresh-token-rotation.md`)
            → FE bailToLogin('/login') hard navigation
```

### Silent refresh 제외 경로 (`src/lib/api.ts:49`)

| 경로 | 이유 |
|---|---|
| `/api/auth/login` | 자격증명 오류는 사용자 입력 결함 — refresh 발동 시 "세션 만료" 알림 오염 |
| `/api/auth/refresh` | 본인 — 무한루프 차단 |
| `/api/auth/logout` | 이미 만료 정리 의도 |
| `/api/auth/register` | 부트스트랩 / OWNER·ADMIN 두 모드 다양성 |

## 사용자 권한

### 4 등급 (Role)

| Role | 표기 | 권한 요약 |
|---|---|---|
| OWNER | 사장 | 모든 권한 + override 권한 + 사용자 관리 + 정책 변경 |
| ADMIN | 운영자 관리자 | OWNER 동등(시드 없음, 위임 시) |
| OPERATOR | 실무자 | 소싱/콘텐츠/QA 실행. 최종 승인·삭제·정책 변경 차단 |
| VIEWER | 외부 협업자 | 읽기 전용 |

### 권한 그룹 (PERMISSIONS 상수)

CLAUDE.md / sidebar.tsx 의 `APPROVER = ['OWNER', 'ADMIN']` 패턴 사용.

| 그룹 | 멤버 | 사용처 |
|---|---|---|
| APPROVER | OWNER + ADMIN | rights-review, channel-accounts, cost-logs, audit-logs, override |
| OPERATOR_PLUS | OPERATOR + APPROVER | 일반 mutation |
| VIEWER_PLUS | VIEWER + OPERATOR_PLUS | 읽기 |

## 보호된 페이지 (FE)

- `src/app/(protected)/layout.tsx` 가 `ProtectedShell` (AuthGuard) 래핑
- `src/middleware.ts` 가 Next 14 edge runtime 에서 cookie 부재 시 `/login` redirect
- `src/components/layout/auth-guard.tsx` 가 client-side me 미로딩 시 표시 제어
- `src/components/layout/sidebar.tsx` 가 `requireRoles: APPROVER` 항목을 me.role 기준 필터

### sidebar 권한별 메뉴 가시성 (sidebar.tsx 분석)

| 메뉴 | 가시성 |
|---|---|
| 대시보드 | 전 사용자 |
| **워크플로우 그룹** (소싱·소싱요청·후보·위닝큐·도매디렉토리·사이즈매핑·MongPet 연결) | 전 사용자 (페이지 내부 가드) |
| **AI/Spy 도구 그룹** | 전 사용자 노출, 단 권리 검수 큐만 APPROVER |
| **콘텐츠 그룹** (콘텐츠제작·브랜드가이드·A/B실험·승인대기·발행) | 전 사용자 |
| **데이터/분석 그룹** (KPI 대시보드) | 전 사용자 (VIEWER 읽기 허용) |
| **운영 그룹** (성과·알림규칙·UGC 동의) | 전 사용자 |
| **관리 그룹** (채널계정·비용로그·감사로그) | **APPROVER 만** (sidebar + 페이지 + BE 3중 가드) |

## 보호된 API

| 라우트 prefix | 인증 | 최소 권한 |
|---|:-:|---|
| `/api/auth/login` `/api/auth/register`(첫 호출) | 무 | — |
| `/api/auth/refresh` `/api/auth/logout` | refresh cookie | — |
| `/api/auth/register`(이후) | ✅ | APPROVER |
| `/api/sourcing-runs` `/api/sourcing-requests` `/api/candidates` | ✅ | OPERATOR+ |
| `/api/sourcing-runs/:id` DELETE | ✅ | APPROVER (R31 정책) |
| `/api/candidate-tags` | ✅ | OPERATOR+ |
| `/api/export/*` (Connector) | ✅ | OPERATOR+ |
| `/api/creative/*` (briefs/assets/posts/experiments) | ✅ | OPERATOR+ |
| `/api/creative/assets/:id/approve` (override) | ✅ | **APPROVER + Audit Log 의무** |
| `/api/creative/brand-guides` | ✅ | OPERATOR+ [추정] |
| `/api/creative/cost-logs` | ✅ | APPROVER 읽기 |
| `/api/supplier-size-mappings` | ✅ | OPERATOR+ 읽기 / APPROVER 쓰기 [추정] |
| `/api/performance` `/api/analytics` | ✅ | VIEWER+ |
| `/api/admin/metrics/ingest` | **HMAC 만** (JWT X) | — (외부 push) |
| `/api/admin/audit-logs` | ✅ | APPROVER 읽기 |
| `/api/admin/rights-review` | ✅ | APPROVER |
| `/api/notification-rules` | ✅ | OPERATOR+ |
| `/api/channel-accounts` | ✅ | APPROVER (credentials 마스킹) |
| `/api/ugc-usage-consents` | ✅ | OPERATOR+ (DELETE 는 APPROVER) |
| `/api/admin/ads-spy` GET / inspire | ✅ | OPERATOR+ |
| `/api/admin/ads-spy/sync` | ✅ | APPROVER |
| `/api/admin/image-search` | ✅ | OPERATOR+ (`/index-all-candidates` 는 OWNER) |
| `/api/admin/watermark-detect` | ✅ | OPERATOR+ |
| `/api/admin/rights-evidence` | ✅ | OPERATOR+ 읽기 / APPROVER 쓰기 / OWNER 삭제 |
| `/api/wholesale-directory` | ✅ | OPERATOR+ 읽기 / OWNER 쓰기 |
| `/api/admin/creative-finder/recommend` | ✅ | OPERATOR+ |
| `/health` `/healthz` | 무 | — (orchestrator probe) |

## 권한별 가능한 행동 (전체 매트릭스)

| 행동 | OWNER | ADMIN | OPERATOR | VIEWER |
|---|:-:|:-:|:-:|:-:|
| 모든 페이지 읽기 | ✅ | ✅ | ✅ | ✅ |
| 후보 결정 (Approve/Reject/Review) | ✅ | ✅ | ✅ | ❌ |
| Sourcing run 삭제 | ✅ | ✅ | ❌ | ❌ |
| Brief 작성 → Asset 생성 | ✅ | ✅ | ✅ | ❌ |
| Approval Queue 일반 승인 | ✅ | ✅ | ✅ | ❌ |
| Approval override (반려된 자산 재승인 등) | ✅ | ✅ | ❌ | ❌ |
| petshop dry-run / create-draft | ✅ | ✅ | ✅ | ❌ |
| Performance sync | ✅ | ✅ | ✅ | ❌ |
| Channel Account 추가/삭제 | ✅ | ✅ | ❌ | ❌ |
| Notification Rule CRUD | ✅ | ✅ | ✅ | ❌ |
| Wholesale Directory 추가 | ✅ | ❌ | ❌ | ❌ |
| Image Search 전수 인덱싱 | ✅ | ❌ | ❌ | ❌ |
| Rights Evidence DELETE | ✅ | ❌ | ❌ | ❌ |
| Rights Review 일괄 승격 | ✅ | ✅ | ❌ | ❌ |
| Cost Logs 조회 | ✅ | ✅ | ❌ | ❌ |
| Audit Logs 조회 | ✅ | ✅ | ❌ | ✅ [확인 필요] |
| Audit Log 자동 기록 (트리거) | (mutation 시 자동) | (자동) | (자동) | — |
| Override 시 사유 + Audit Log 의무 | ✅ | ✅ | — | — |
| 사용자 신규 등록 | ✅ | ✅ | ❌ | ❌ |
| RuleSet / RuleVersion 변경 | ✅ | ✅ | ❌ | ❌ |

## 보안 게이트 ([검증됨] `server/src/index.ts`)

### SEC-04 — JWT_SECRET 게이트 (resolveJwtSecret L70)
```typescript
if (NODE_ENV==='production' && (!JWT_SECRET || JWT_SECRET===DEV_FALLBACK)) {
  process.exit(1);  // 부팅 거부
}
```

### SEC-05 — CORS allowlist (buildCorsOriginChecker L90)
- `CORS_ORIGINS` env 쉼표 구분
- production 미설정 시 `process.exit(1)` (SEC-04 동형 fail-fast)
- origin 없는 server-to-server 호출은 허용
- allowlist 외 origin → `cb(null, false)` (ACAO 미반영)

### SEC-06 — Helmet HSTS (L144-150)
- production 만 활성: `maxAge: 15552000` (180일) + `includeSubDomains: true` + `preload: false`
- dev/test 는 hsts 비활성 (localhost HTTP 무의미)
- CSP false (API 서버, JSON 응답만)

### Rate Limit (L198-211)
- 글로벌 100/min (production)
- login 10/min (별도)
- test 환경 10000/min (auth-sweep 전체 라우트 스윕 흡수)
- `RATE_LIMIT_MAX=0` 시 미등록 (E2E 부하 우회)

### 비밀번호 해시
- scrypt ([검증됨] README "scrypt + RBAC")
- 평문 저장 0

### Audit Log 의무 ([검증됨] CLAUDE.md "QA override: Owner/Admin만 + 사유 + Audit Log 필수")
- override 시 사유 + userId + timestamp + resourceId + changes 영속
- 라우트 핸들러가 트랜잭션 내부에서 AuditLog 동시 insert

## 관련 파일

- `server/src/index.ts:70` — `resolveJwtSecret` (SEC-04)
- `server/src/index.ts:90` — `buildCorsOriginChecker` (SEC-05)
- `server/src/index.ts:145-150` — helmet HSTS (SEC-06)
- `server/src/index.ts:162-178` — JWT plugin (cookie 우선 extractToken)
- `server/src/middleware/auth.ts` — `authenticate` / `checkRole` / `checkPermission`
- `server/src/routes/auth.ts` — login / register / refresh / logout
- `server/src/lib/auth-cookies.ts` — `accessCookieName()` 분기
- `server/src/lib/refresh-token.ts` — 30일 회전 + REVOKED 탈취 감지
- `src/middleware.ts` — Next edge cookie 검사
- `src/components/layout/auth-guard.tsx` — FE 보호 가드
- `src/components/layout/sidebar.tsx:84` — `APPROVER = ['OWNER','ADMIN']`
- `src/hooks/use-auth.ts` — `useMe()` / `useLogin()` / `useLogout()`
- `src/lib/api.ts` — silent refresh mutex + `SILENT_REFRESH_EXEMPT`
- `src/lib/auth.ts` — `hasRole()` 헬퍼
- `docs/cors-jwt-guide.md` — JWT/CORS/HSTS 운영 가이드
- `docs/DEPLOY.md` §3.5 — cookie 정합성 운영 체크리스트
- `~/.claude/projects/.../memory/refresh-token-rotation.md` — REVOKED 탈취 감지 일괄 revoke

## 확인 필요 사항

- [확인 필요] VIEWER 의 Audit Logs 조회 가능 여부 — sidebar 는 APPROVER 만 가시이나 BE 라우트 가드는 별도 확인.
- [확인 필요] ADMIN 의 실제 운영 사용 — README 시드 3 계정에 ADMIN 부재, OWNER 와 권한 동등이라면 redundant 가능성.
- [확인 필요] OPERATOR 의 Brand Guide 작성·Notification Rule CRUD·Sourcing run 삭제 정확 권한.
- [확인 필요] `POST /api/auth/logout` 의 실제 구현 — `routes/auth.ts` 확인 필요.
- [확인 필요] HMAC ingest endpoint 의 timestamp 윈도우 (replay 공격 방지).
