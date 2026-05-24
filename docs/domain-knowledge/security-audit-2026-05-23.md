# MongPet CIG OS — BE 보안 전수 감사 (2026-05-23)

> 감사자: 조현우 (보안 엔지니어). 범위: server/ 전체 정적 분석 + 라이브 curl(localhost:4100, owner@mongpet.test).
> evidence_level: verified(Read/Grep/curl 직접 확인) / inferred(코드 패턴 추론) / not_verifiable(런타임/배포 미접근).
> 자기합리화 0 — 모든 발견은 결함. 사용자 명시 강등만 인정.

## 요약 (P0/P1)

- P0: 0건
- P1: 3건 (SEC-01 cross-workspace 데이터 노출, SEC-02 workspaceId 위조, SEC-03 에러 메시지 정보 노출)
- P2: 2건 / P3: 5건 / Info: 2건

가장 심각한 3건:
1. SEC-01 (P1) — 전 list/read 쿼리에 workspace 스코프 필터 0건. 인증된 모든 사용자가 타 workspace 데이터 전체 조회 가능. [verified]
2. SEC-02 (P1) — sourcing run / creative brief 생성 시 workspaceId를 클라이언트 body에서 수용. JWT의 workspaceId 무시. [verified]
3. SEC-03 (P1) — 미처리 Prisma 예외가 HTTP 500 본문에 절대경로·소스코드·DB 제약명을 노출. [verified, 라이브 재현]

---

## RBAC 정적 커버리지 매트릭스

> 패턴: 라우트 최상단 addHook(preHandler, authenticate) = 전 엔드포인트 인증. 쓰기/결정 액션은 requireRole(...) per-route.
> OPERATOR_ROLES=[OWNER,ADMIN,OPERATOR] / APPROVER_ROLES=[OWNER,ADMIN] / SOURCING_WRITE_ROLES=[OWNER,ADMIN,OPERATOR].

| # | 메서드 | 경로 | authenticate | requireRole | 적정성 |
|--|--|--|--|--|--|
| 1 | POST | /api/auth/login | N(공개) | - | 적정 (rate 10/min) |
| 2 | GET | /api/auth/me | Y(per-route) | - | 적정 |
| 3 | POST | /api/auth/register | 동적(부트스트랩 무인증/이후 OWNER·ADMIN) | 핸들러 내부 수동 | 적정 |
| 4 | POST | /api/sourcing-runs/ | Y(hook) | SOURCING_WRITE_ROLES | 적정 |
| 5 | GET | /api/sourcing-runs/ | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 6 | GET | /api/sourcing-runs/:id | Y(hook) | - | 결함: 타 workspace run 조회(SEC-01) |
| 7 | GET | /api/sourcing-runs/:id/summary | Y(hook) | - | 결함: 동일(SEC-01) |
| 8 | GET | /api/candidates/ | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 9 | GET | /api/candidates/:id | Y(hook) | - | 결함: 동일(SEC-01) |
| 10 | POST | /api/candidates/:id/approve | Y(hook) | OPERATOR_ROLES | 적정(권한). cross-ws 결정 가능(SEC-01) |
| 11 | POST | /api/candidates/:id/hold | Y(hook) | OPERATOR_ROLES | 동일 |
| 12 | POST | /api/candidates/:id/reject | Y(hook) | OPERATOR_ROLES | 동일 |
| 13 | POST | /api/candidates/:id/watchlist | Y(hook) | OPERATOR_ROLES | 동일 |
| 14 | POST | /api/export/mongpet/dry-run | Y(hook) | OPERATOR_ROLES | 적정 |
| 15 | POST | /api/export/mongpet/create-draft | Y(hook) | OPERATOR_ROLES | 적정(쓰기). cross-ws export 가능(SEC-01) |
| 16 | GET | /api/export/jobs | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 17 | GET | /api/export/jobs/:id | Y(hook) | - | 결함: 동일(SEC-01) |
| 18 | POST | /api/creative/briefs | Y(hook) | OPERATOR_ROLES | 결함: workspaceId body 수용(SEC-02) |
| 19 | GET | /api/creative/briefs | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 20 | GET | /api/creative/briefs/:id | Y(hook) | - | 결함: 동일(SEC-01) |
| 21 | PATCH | /api/creative/briefs/:id | Y(hook) | OPERATOR_ROLES | 적정(권한). cross-ws 수정 가능(SEC-01) |
| 22 | DELETE | /api/creative/briefs/:id | Y(hook) | APPROVER_ROLES | 적정(권한). 미처리 P2025 500(SEC-03) |
| 23 | POST | /api/creative/generate/:type | Y(hook) | OPERATOR_ROLES | 적정 |
| 24 | POST | /api/creative/assets/:id/qa | Y(hook) | OPERATOR_ROLES | 적정 |
| 25 | GET | /api/creative/approval-queue | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 26 | POST | /api/creative/assets/:id/approve | Y(hook) | APPROVER_ROLES | 적정(override OverrideLog 검증) |
| 27 | POST | /api/creative/assets/:id/reject | Y(hook) | APPROVER_ROLES | 적정 |
| 28 | POST | /api/creative/assets/:id/request-revision | Y(hook) | APPROVER_ROLES | 적정 |
| 29 | POST | /api/creative/posts/schedule | Y(hook) | OPERATOR_ROLES | 적정 |
| 30 | POST | /api/creative/posts/:id/publish | Y(hook) | OPERATOR_ROLES | 적정 |
| 31 | POST | /api/creative/posts/:id/export | Y(hook) | OPERATOR_ROLES | 적정 |
| 32 | GET | /api/creative/posts/:id/status | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 33 | GET | /api/creative/metrics/overview | Y(hook) | - | 결함: 전 workspace 집계 혼합(SEC-01) |
| 34 | POST | /api/creative/metrics/import | Y(hook) | OPERATOR_ROLES | 적정 |
| 35 | GET | /api/creative/posts | Y(hook) | - | 결함: workspace 미필터(SEC-01) |
| 36 | GET | /health | N(공개) | - | 적정(상태만) |
| 37 | POST | /api/performance/sync | Y(hook) | OPERATOR_ROLES | 적정(AuditLog는 JWT workspaceId 사용) |
| 38 | GET | /api/performance/overview | Y(hook) | - | 결함: 전 workspace 혼합(SEC-01) |

requireRole 누락(쓰기/결정/override): 0건. 모든 쓰기/결정/override 액션에 requireRole 정상 적용. sourcing.ts 회귀 수정 완료 [verified].

핵심: RBAC 결함은 역할(role) 누락이 아니라 테넌트(workspace) 경계 부재 — RBAC는 채워졌으나 멀티테넌시 격리가 전 GET/결정 액션에서 누락.

---

## 발견 상세

### SEC-01 — Cross-Workspace 데이터 노출 (멀티테넌시 격리 부재)
- evidence_level: verified (Grep + 라이브 curl)
- 위치: candidates.ts:51-69/73-89, sourcing.ts:177-229, connector.ts:208-226, creative.ts:90-110/238-255, creative-posts.ts:87-135, performance.ts:75-93
- 현재동작: 전 list/read/집계 쿼리 where에 workspaceId(=request.authUser.workspaceId) 필터 0건. routes 내 workspace 필터는 create body와 performance AuditLog write 뿐.
- 문제: 인증 사용자가 미소속 workspace의 run/candidate/brief/asset/post/metric/export job 전부 조회·결정 가능. :id 라우트도 소유 검증 없이 findUnique by id만.
- 영향: 멀티테넌트 가정 시 데이터 기밀성 붕괴. 타 workspace 소싱 전략·마진·승인 열람. 결정/export를 타 workspace 리소스에 실행 → 무결성 침해.
- CWE: CWE-639, CWE-284
- 권고: (1) authUser.workspaceId를 모든 list where 강제 (2) :id 조회 후 resource.workspaceId===authUser.workspaceId 검증, 불일치 404 (3) 결정/export 동일 가드 (4) 장기: Prisma extends 횡단 강제. 단일 workspace MVP 전제면 P2 강등 가능 — BE리드 김동현 확인 필요.
- 우선순위: P1 (멀티테넌트 전제 시 P0)

### SEC-02 — workspaceId 클라이언트 위조 (Mass Assignment / IDOR write)
- evidence_level: verified (sourcing.ts:24,132,137 / creative.ts:32,80)
- 현재동작: createRunSchema/createBriefSchema가 workspaceId(uuid)를 body에서 받아 그대로 create. JWT workspaceId 무시.
- 문제: 인증 OPERATOR가 임의 workspace UUID로 타 workspace에 run/brief 주입. 실제 타 workspace UUID 알면 성공(없는 UUID는 P2003 500).
- 영향: 데이터 오염, 타 테넌트 작업 큐 변조, AuditLog actor-workspace 불일치 추적성 훼손.
- CWE: CWE-639, CWE-915
- 권고: schema에서 workspaceId 제거, 핸들러에서 request.authUser.workspaceId 고정 주입(performance.ts:57이 올바른 패턴).
- 우선순위: P1

### SEC-03 — 미처리 예외 정보 노출 (소스코드·경로·DB 스키마)
- evidence_level: verified (라이브 4건 재현)
- 위치: 전역(커스텀 errorHandler 부재 — Grep setErrorHandler 0건). 재현: creative.ts:78(FK), creative.ts:131(P2025), sourcing.ts:135(FK)
- 현재동작: try/catch 없는 핸들러 Prisma throw → Fastify 기본 errorHandler가 statusCode:500 + Invalid prisma.X.create() invocation in C 절대경로 + creative.ts:78 소스라인 + Foreign key constraint violated 제약명 반환.
- 문제: 디렉토리 구조·구현·스키마 관계·Prisma 버전 단서 노출(정찰 용이). create/delete/update 다수 무방비(sourcing POST/connector만 try/catch generic).
- 영향: 정찰 가속, 후속 공격 표면 노출. 운영 배포 시 심각.
- CWE: CWE-209, CWE-200
- 권고: 전역 server.setErrorHandler — Prisma 코드별 매핑(P2025→404, P2003/P2002→409, 그 외 500 generic), 프로덕션 message/스택 비노출. setNotFoundHandler도 표준 envelope.
- 우선순위: P1

### SEC-04 — JWT 시크릿 하드코딩 fallback
- evidence_level: verified (index.ts:31) / 프로덕션 위험 not_verifiable
- 현재동작: secret = JWT_SECRET ?? dev-secret-change-in-prod-cig-os. 로컬 .env엔 custom 34자 값(dev fallback과 불일치 [verified]). NODE_ENV=development.
- 문제: 프로덕션 JWT_SECRET 누락 시 알려진 고정 시크릿 서명 → 임의 role(OWNER) 토큰 위조. fail-open 설계.
- 영향: 시크릿 알려진 경우 인증 전면 우회.
- CWE: CWE-798, CWE-1188
- 권고: 부팅 시 production && !JWT_SECRET이면 throw(fail-fast). fallback 제거, 엔트로피 검증(32바이트+).
- 우선순위: P2 (현재 custom 값으로 즉시 익스플로잇 아님 / 배포 시 P1 승격)

### SEC-05 — CORS origin:true + credentials:true
- evidence_level: verified (index.ts:29)
- 현재동작: origin:true는 요청 Origin reflect → 모든 출처 허용 + credentials.
- 문제: 토큰을 쿠키로 옮기면 즉시 CSRF/cross-origin 자격증명 누출. 현재 Authorization 헤더(localStorage cig_token)라 효과 제한적이나 origin:true는 any-origin 응답 판독 허용.
- 영향: 임의 사이트가 사용자 브라우저로 API 호출·응답 판독(토큰 탈취 시).
- CWE: CWE-942
- 권고: origin을 콘솔 도메인 allowlist로 명시. credentials는 쿠키 인증 도입 시에만 true.
- 우선순위: P2

### SEC-06 — Helmet 기본 등록 (CSP/HSTS 미커스터마이즈)
- evidence_level: verified (index.ts:28)
- 현재동작: helmet 기본값. API 전용이라 기본도 합리적이나 CSP/HSTS/frameguard 명시 부재.
- 영향: 낮음(API). 운영 HTTPS에서 HSTS 부재는 downgrade 표면.
- CWE: CWE-693
- 권고: 운영 시 hsts, contentSecurityPolicy(API는 default-src none) 명시.
- 우선순위: P3

### SEC-07 — Connector HMAC: 아웃바운드 전용 — 서명만, 검증 없음
- evidence_level: verified (mongpet-connector.ts 전체)
- 현재동작: canonical = ts.METHOD.path.sha256(rawBody) 계약(2026-05-22) 정합 [verified]. timestamp=현재초, path 쿼리 제외(정합). CIG OS는 서명 생성측(아웃바운드) — petshop이 검증/replay window 담당. CIG OS 내 timingSafe·replay 검증 부재는 결함 아님.
- 부차: MONGPET_HMAC_SECRET 로컬 .env length=2 placeholder [verified]. mock 모드라 무해. HMAC 시크릿/토큰 ConnectorError 메시지 미포함 [verified].
- CWE: 해당 없음
- 권고: 실 연동 전 MONGPET_HMAC_SECRET/TOKEN 실값 검증 체크리스트. ConnectorCredential DB 사용 시 KMS 평문 메모리 잔존 최소화.
- 우선순위: P3 (Info에 가까움)

### SEC-08 — Zod 입력 검증 커버리지
- evidence_level: verified (전 라우트)
- 현재동작: 모든 body/query/params Zod safeParse [verified]. 페이지네이션 page>=1, limit<=100 강제(라이브 -1/99999 모두 400 [verified]). UUID 검증, enum 화이트리스트, max 길이(reason 1000, title 200). passthrough/record(unknown)는 임의 JSON 허용하나 Prisma JSONB 안전 저장.
- 문제: mongpetProductId: string(creative.ts:35) 형식·길이 제약 없음. 실해 낮음.
- CWE: 경미
- 권고: record 필드 깊이/크기 상한(JSONB 폭주 방지), mongpetProductId max 길이.
- 우선순위: P3

### SEC-09 — SQL/NoSQL 인젝션
- evidence_level: verified (Grep queryRaw|executeRaw 0건)
- 현재동작: Prisma ORM 파라미터화만. raw 쿼리 0건 [verified].
- CWE: 해당 없음 (양호)
- 우선순위: Info (양호)

### SEC-10 — 시크릿/환경/로그
- evidence_level: verified
- 현재동작: .env/.env.local/.env.*.local gitignore 등록 [verified], git-tracked .env 0건 [verified]. 코드 하드코딩 비밀: JWT fallback(SEC-04) 외 없음. console.log/LOGIN_DEBUG 디버그 잔존 0건 [verified]. NEXT_PUBLIC_SUPABASE/anon/service key FE 0건 [verified]. 비밀번호 해시/평문 응답 미포함 [verified].
- 문제: request.log.error에 err 전체 로깅 — 서버 로그엔 스택, 응답 비노출. 고객 PII 미저장(CLAUDE.md 금지사항 준수).
- 우선순위: Info (대체로 양호)

### SEC-11 — RLS 36테이블 비활성 평가
- evidence_level: inferred(앱 Prisma 직접 postgres 연결) / RLS 상태 not_verifiable(DB 미조회)
- 현재동작: 앱 런타임 Prisma postgres role 직접 연결 → RLS는 postgres role엔 미적용(우회). 앱 경로 실위험은 RLS 부재보다 SEC-01(앱 레벨 workspace 격리 부재)이 본질. FE NEXT_PUBLIC_SUPABASE 0건 [verified] → 브라우저 직접 접근 표면 없음.
- 문제: 향후 Supabase 클라이언트(anon key) 직접 접근 도입 시 RLS 비활성이면 전 테이블 노출.
- 영향: 현 BE-only DB 접근에서 낮음. anon key FE 직접 접근 도입 시 Critical 전환.
- CWE: CWE-284
- 권고: (1) 현 구조 유지 시 RLS는 defense-in-depth(2차), SEC-01 앱 격리가 1차 (2) FE Supabase 직접 접근 금지 또는 도입 시 36테이블 RLS+workspace 정책 필수 (3) DB role 최소권한(앱 전용, superuser 금지).
- 우선순위: P3 (현 아키텍처) / 장기 권고

### SEC-12 — 토큰 검증 / 권한 회수 지연
- evidence_level: verified (middleware/auth.ts:25-32)
- 현재동작: jwtVerify() 후 request.user as JwtUser 캐스팅. @fastify/jwt 서명·exp 검증 → 위조 401. payload 구조 런타임 검증 없으나 자체 발급이라 신뢰. 만료 12h [verified]. refresh 미도입.
- 문제: role이 토큰에 박혀 DB role 박탈/계정 비활성화가 토큰 만료(최대 12h)까지 미반영. requireRole은 토큰 role 신뢰(/me만 DB 재조회).
- 영향: 낮음. 권한 회수 지연 최대 12h.
- CWE: CWE-613 (경미)
- 권고: 민감 액션(export/override)에서 DB role 재확인 또는 토큰 수명 단축+refresh. 즉시 차단 필요 시 denylist.
- 우선순위: P3

---

## 점검 완료 항목 체크리스트 (0건 정직 보고)

- [verified] requireRole 누락 쓰기/결정 액션: 0건 (전 액션 적용)
- [verified] 무인증 노출 라우트(health 제외): 0건 (전 라우트 hook)
- [verified] SQL/NoSQL raw 쿼리: 0건
- [verified] git-tracked .env: 0건
- [verified] FE NEXT_PUBLIC_SUPABASE/anon/service key: 0건
- [verified] LOGIN_DEBUG/console.log 디버그 잔존: 0건
- [verified] 비밀번호 해시/평문 응답 노출: 0건
- [verified] 페이지네이션 상한 미적용: 0건 (전 list limit<=100)
- [verified] HMAC canonical 계약 불일치: 0건 (2026-05-22 정합)
