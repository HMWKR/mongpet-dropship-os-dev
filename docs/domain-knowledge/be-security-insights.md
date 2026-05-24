# BE 보안 인사이트 (조현우 — 보안 엔지니어)

> MongPet CIG OS 백엔드 보안 감사 중 축적한 발견·결정.

## 2026-05-23: ENV-CORS-PROD-PORT — DEFAULT_CORS_ORIGINS 측정 인프라 3003 포함 + production fail-fast (송민호 수정)

- **발견 1 (결함 — 박지훈 등재)**: `server/src/index.ts:36` `DEFAULT_CORS_ORIGINS = 'http://localhost:3002'` 단일. 그러나 prod build 측정 워크플로우는 `next start -p 3003` 으로 별도 인스턴스 가동(3002 는 dev:fe 가 점유). 측정 인스턴스 origin = `http://localhost:3003` → BE CORS allowlist 외 → ACAO 미반환 → 브라우저 `/api/auth/me` preflight 차단 → AuthGuard 가 토큰 검증 실패로 판단 → `/login` 리다이렉트 → 보호 페이지(`/posts`/`/candidates` 등) UI 미마운트 → E2E 가 보호 페이지를 잘못된 "dev compile race" 로 진단. **실 원인은 CORS allowlist 누락** — 측정 인프라가 dev fallback 의 사각지대에 있었다. 라이브 재현 [검증됨, 수정 전]: `curl Origin: http://localhost:3003` → 200 OK + ACAO 헤더 부재(거부).
- **발견 2 (수정 — 측정 인프라 포함 + production fail-fast)**:
  1. `DEFAULT_CORS_ORIGINS` 상수 → `'http://localhost:3002,http://localhost:3003'`. 3003 의 의미를 주석에 명시 — "prod build 측정 인프라 (next start -p 3003 + Lighthouse/Playwright perf)". runtime production 도메인 영향 0(env 미설정 = dev/test 가정).
  2. `buildCorsOriginChecker(server)` 시그니처 갱신 + production 분기 fail-fast — `NODE_ENV === 'production'` && CORS_ORIGINS env 미설정/공백이면 `server.log.fatal(...)` + `process.exit(1)`. **SEC-04 JWT_SECRET 와 동형 패턴**: dev 편의 fallback 이 production 으로 새어 임의 localhost origin 이 운영 origin 으로 둔갑하는 사고 차단(fail-open → fail-fast). 운영 배포 시 `.env.production` 의 `CORS_ORIGINS=https://ops.mongpet.com` 명시 의무화.
  3. `.env.example` `CORS_ORIGINS` 가이드 갱신 — 3003 측정 인프라 포함 + production fail-fast 의무 명시.
- **발견 3 (대안 비교 + 채택 근거)**:
  - **옵션 A (채택)**: `DEFAULT_CORS_ORIGINS` 자체에 3003 포함 + production env 강제. 장점: dev/test 일관(3003 측정 워크플로우가 그냥 작동), production 안전 강제. 단점: dev fallback 에 측정 전용 포트가 박혀 의도가 코드에 명시되어야 함(주석으로 해결).
  - **옵션 B**: `parseCorsOrigins` 에 NODE_ENV 분기만 추가하고 default 는 3002 유지. 측정 시 `CORS_ORIGINS` env 를 별도 설정해야 작동. 단점: 측정 워크플로우의 env 설정 누락이 같은 결함 재발 트리거(자체 documentation 부족).
  - **옵션 C**: dev/test 만 모든 localhost 출처 정규식 허용. 단점: 임의 포트 동의 = 공격 면적 확장(개발자 머신에 악성 localhost 서비스가 있을 가능성).
  - **선택**: A — 측정 인프라 의도가 코드에 명시되고(`주석: 3003 = prod build 측정`), production 안전은 fail-fast 로 별도 보장. A 와 B 의 production fail-fast 부분은 양립이라 본 수정은 둘을 결합한 형태.
- **회귀 0 단언 [전부 검증됨]**: `npm test` **26 파일 310 PASS** (변경 전과 동일). 라이브 3 origin curl: 3002 → ACAO `http://localhost:3002` ✅ / 3003 → ACAO `http://localhost:3003` ✅(해소) / `https://evil.example.com` → ACAO 헤더 없음 ✅(SEC-05 거부 invariant 유지). origin 미존재 → 200 + ACAO 없음(CORS 비대상, 정상).
- **이유/장기성**: ① 측정 인프라(prod build + Lighthouse + Playwright perf)는 CIG OS 의 정상 검증 워크플로우라 dev fallback 에 포함되는 게 정합 — 별도 env 설정 의무는 자기 문서화 부족 결함의 재발 트리거. ② production fail-fast 로 fallback 의 흘러들기 차단(JWT_SECRET 과 동형). ③ 향후 측정 포트 변경/추가 시 `DEFAULT_CORS_ORIGINS` 한 곳 + 주석 갱신만으로 의도가 코드 + .env.example 양쪽에 반영. ④ 대안 B/C 의 단점(env 누락 재발/공격 면적 확장)을 사전에 회피.
- **출처**: 박지훈 결함 등재 + 송민호 수정. `server/src/index.ts` (DEFAULT_CORS_ORIGINS + buildCorsOriginChecker fail-fast) + `.env.example` (CORS_ORIGINS 가이드). dev:fe 3002 PID 49992 무영향(BE 4100 tsx watch 자동 reload, 별도 재기동 0).
- **다음**:
  1. **측정 인프라 포트 명세 문서화**: `docs/integration/` 또는 `docs/DEPLOY.md` 에 dev/test/measurement 포트 매트릭스 (3002 dev / 3003 prod-build-measure / 4100 BE / 4000 petshop) — 향후 추가 포트(예: storybook 6006) 시 동일 패턴으로 default fallback 확장.
  2. **production 배포 체크리스트 갱신**: SEC-04(JWT_SECRET) + SEC-05(CORS_ORIGINS) **양쪽 모두 fail-fast** 임을 `docs/DEPLOY.md` 운영 준비 체크리스트에 명시. 운영자가 둘 다 secrets store 에서 주입 의무.
  3. **CORS 단위 테스트 의제**: 현재 CORS 동작은 라이브 curl 로만 회귀 검증. `buildCorsOriginChecker` 의 production fail-fast + allowlist 매칭을 단위 테스트로 고정(현재 test 파일 부재). production 분기는 `vi.stubEnv` 로 NODE_ENV 토글 + `process.exit` mock 으로 fatal 호출 단언. 사용처 ≥2 (SEC-04 도 동일 패턴) — `utils/fail-fast-env.ts` 헬퍼 승격도 동시 의제.
  4. **next start -p 3003 측정 자동화 게이트**: 박지훈 PERF-MOB-MEASURE 후속 작업과 정합 — CI workflow 에 `LIGHTHOUSE_PROD=1` + `CORS_ORIGINS=http://localhost:3003` 환경에서 측정 job 분리 (별 머신/Docker 분리로 dev:fe 충돌 회피).


## 2026-05-23: BE 보안 전수 감사 — 멀티테넌시 격리 부재가 최대 결함

- 발견: RBAC(역할) 커버리지는 완전(쓰기/결정/override 액션 requireRole 누락 0건)하나, 테넌트(workspace) 경계가 전 GET/결정 액션에서 부재. 인증된 사용자가 타 workspace 데이터를 전부 조회·결정·export 가능(SEC-01, P1, CWE-639). 추가로 sourcing run/creative brief 생성 시 workspaceId를 클라이언트 body에서 수용해 임의 workspace 위조 가능(SEC-02, P1). performance.ts:57 AuditLog만 JWT workspaceId를 올바르게 사용 — 이것이 정답 패턴.
- 발견(정보노출): 커스텀 errorHandler 부재로 미처리 Prisma 예외가 HTTP 500 본문에 절대경로+소스코드 스니펫+DB 제약명을 그대로 노출(SEC-03, P1, CWE-209). 라이브 4건 재현(creative briefs create FK, briefs delete P2025, sourcing run create FK). try/catch가 있는 핸들러(sourcing POST, connector)만 generic 처리되고 create/delete/update 다수는 무방비.
- 이유/결정: RBAC 게이트(authenticate hook + requireRole)는 "누가 작업하는가"를 통제하지만 "어떤 테넌트의 데이터에 작용하는가"(authorization scope)는 별개 축. 두 축을 분리해 점검해야 함. workspace 스코프는 개별 핸들러 누락이 조용히 통과하므로 Prisma extends/middleware로 횡단 강제하는 것이 장기 정답(인증 hook 개별 등록이 sourcing.ts 회귀를 낳은 것과 동형 구조).
- 검증: 정적 Grep(workspaceId 사용처) + 라이브 curl(candidates list가 workspace 무관 반환, Prisma 에러 본문 절대경로 노출). 양호 확인: raw SQL 0건, git-tracked .env 0건, FE NEXT_PUBLIC_SUPABASE 0건, console.log/LOGIN_DEBUG 0건, 페이지네이션 limit<=100 강제, HMAC canonical 계약(2026-05-22) 정합.
- 다음: BE리드 김동현에게 전달 — (1) 전역 setErrorHandler로 Prisma 코드별 매핑+프로덕션 비노출 (2) 모든 list where + :id 조회에 workspaceId 가드 (3) create schema에서 workspaceId 제거하고 JWT 값 주입 (4) JWT_SECRET fail-fast(SEC-04) (5) CORS origin allowlist(SEC-05). 단일 workspace MVP 전제 여부 확인 필요 — 전제면 SEC-01은 P2로 강등 가능하나 SEC-02/SEC-03은 전제 무관 P1 유지.

## 2026-05-23: SEC-01/02/03 수정 완료 (송민호 — API 구현)

- **SEC-02 (workspaceId 위조) 수정**: `sourcing.ts` createRunSchema / `creative.ts` createBriefSchema 에서 workspaceId 필드 제거, 핸들러에서 `request.authUser!.workspaceId` 고정 주입(performance.ts:57 패턴 적용). updateBriefSchema 의 `.omit({ workspaceId })` 도 제거(이미 부재). [검증됨] 가짜 workspaceId(00000000...) body → 무시되고 JWT workspace(48928ace...)로 생성. 이전엔 P2003 FK 위반 500이었음.
- **SEC-01 (테넌트 격리) 수정 — 14개 엔드포인트 cross-cutting**: workspaceId 도달 경로별 스코프 적용:
  - **직접 필드**(SourcingRun/CreativeBrief): `where: { workspaceId }` (목록) / `findFirst({ where: { id, workspaceId } })` (:id, 불일치 시 404 존재 비노출).
  - **간접 1단계**(SourcingCandidate→run / CreativeAsset→brief / ExportJob→candidate.run): `where: { run: { workspaceId } }` 등 관계 필터.
  - **간접 2~3단계**(CreativePost→asset.brief / CreativeMetric→post.asset.brief): 중첩 관계 필터 `{ post: { asset: { brief: { workspaceId } } } }`. Prisma 의 nested relation filter 가 to-one 관계에서 정상 동작 확인.
  - **결정/쓰기 액션**(candidate approve/hold/reject/watchlist, brief PATCH/DELETE, asset qa/approve/reject/revision, post publish/export/schedule, metrics import): 대상 리소스를 호출자 workspace 스코프로 먼저 조회(findFirst) → 없으면 404 → 진행. PATCH/DELETE 는 update/delete 전에 소유 검증(findFirst select id) 선행. summary 는 run 검증을 집계보다 먼저(병렬 Promise.all 분해)해 타 workspace 후보 집계 비노출.
  - applyDecision/buildExportPackage 는 workspaceId 파라미터 추가하여 트랜잭션/패키지 빌드 내부에서 findFirst 스코프.
  - performance.ts overview: CreativeMetric(간접 4단계) + AuditLog(직접 workspaceId) 모두 스코프.
  - [검증됨] 2번째 workspace B + run B seed → workspace A 토큰으로 B run :id/summary 조회 404, A 목록에 B run 0건. 회귀: A 자신 run/summary/candidates/briefs/posts/metrics/performance 전부 200, candidate 승인 200, creative generate→QA→approve 200, VIEWER sourcing 생성 403(RBAC 유지)/GET 200.
- **SEC-03 (정보 노출) 수정**: `index.ts` 전역 `setErrorHandler` + `setNotFoundHandler` 추가. Prisma 코드 매핑 — P2025→404 NOT_FOUND, P2002→409 CONFLICT, P2003→400 VALIDATION_ERROR, 그 외 known→500 INTERNAL; PrismaClientValidationError→400; Fastify 4xx 는 statusCode 보존하되 message 일반화; 5xx→INTERNAL generic. 서버측 `request.log.error(error)` 전체 로깅, 클라이언트엔 스택/경로/제약명 절대 미노출. 라우트의 명시 `reply.send(fail())` 는 throw 가 아니라 errorHandler 미경유 → 기존 응답 충돌 0. [검증됨] VarChar(100) 초과 mongpetProductId PATCH → `{ code:INTERNAL, message:서버 오류가 발생했습니다 }` 500(경로/소스/제약명 미노출). 빈본문 parser 400, rate-limit 429, JWT 401 등 기존 에러 응답 회귀 없음.
- **이유/장기성**: 현재 핸들러별 명시 스코프는 누락이 조용히 통과하는 구조적 취약(sourcing.ts 인증 hook 회귀와 동형). 차기 의제로 Prisma `$extends`(client extension) 의 query hook 으로 workspace 스코프를 횡단 강제하면 신규 엔드포인트 누락을 원천 차단 가능 — 단 다형 GuardResult/간접 다단계 관계는 모델별 정책 매핑 필요. errorHandler 도입으로 향후 try/catch 누락 핸들러도 정보 노출 없이 안전(defense-in-depth 2차선).
- **출처**: security-audit-2026-05-23.md SEC-01/02/03 수정 작업.
- **다음**: cross-workspace 통합 테스트 자동화(2 workspace fixture + 전 :id/list 엔드포인트 스윕 404/0건). Prisma $extends 횡단 스코프 PoC. SEC-04(JWT fail-fast)/SEC-05(CORS allowlist) 는 별도 의제.

## 2026-05-23: SEC-04/05 P2 하드닝 (송민호 — API 구현)

- **SEC-04 (JWT_SECRET production fail-fast)**: `index.ts` 의 jwt 등록을 하드코딩 fallback 인라인에서 분리. dev fallback 을 상수 `DEV_JWT_SECRET_FALLBACK = 'dev-secret-change-in-prod-cig-os'` 로 추출(매직스트링 제거), `resolveJwtSecret()` 가 부팅 시 검증: `NODE_ENV === 'production'` 이고 (JWT_SECRET 미설정 ‖ dev fallback 과 동일)이면 `server.log.fatal(...)` 후 `process.exit(1)`. dev/test 는 fallback 허용(부팅됨). fail-open(기본값으로 조용히 부팅) → fail-fast(명시적 거부)로 전환 — 운영 배포 시 알려진 시크릿으로 OWNER 토큰 위조 차단.
  - 주의: 검증 기준 상수는 **코드의 실제 fallback 값**(`...-cig-os`)이어야 함. `.env.example` 의 예시 값(`dev-secret-change-in-prod`, suffix 없음)과 다르므로 .env.example 값을 기준으로 삼으면 안 됨 — 코드 fallback 과 1:1 일치시킴.
- **SEC-05 (CORS origin allowlist)**: `cors({ origin: true, credentials: true })` 의 `origin: true`(요청 origin reflect)를 env 기반 화이트리스트 함수로 교체. `buildCorsOriginChecker()` 가 `CORS_ORIGINS`(쉼표구분, 기본 상수 `DEFAULT_CORS_ORIGINS='http://localhost:3002'`)를 파싱해 `OriginFunction` 반환. **origin 헤더 없는 요청(동일출처/서버간/curl)은 허용**(CORS 비대상), allowlist 외 origin 은 `cb(null, false)` 로 거부(ACAO 헤더 미반영 → 브라우저 응답 판독 차단). `@fastify/cors` 의 `OriginType = string|boolean|RegExp` 라 boolean 콜백이 타입 호환됨. `.env.example` 에 `CORS_ORIGINS=` 추가(production 운영 콘솔 도메인 명시 필수 주석).
- **이유/장기성**: 둘 다 "dev 편의 기본값이 production 으로 새는" fail-open 패턴 제거. 환경별 분기(NODE_ENV)로 dev DX 유지하면서 production 안전 강제. credentials:true 는 유지(현재 Authorization 헤더 인증이나 향후 쿠키 인증 대비) — 단 origin 이 allowlist 로 좁혀져 reflect 위험 제거. 향후 쿠키 인증 도입 시 CSRF 토큰 추가 검토.
- **출처**: security-audit-2026-05-23.md SEC-04/05 P2 하드닝.
- **검증 결과** [전부 검증됨]:
  - SEC-04 case1(prod+미설정)/case2(prod+dev fallback 동일) → `level:60 fatal` 로그 + `exit 1` 거부. case3(prod+안전 64hex secret) → 정상 부팅 health 200. dev(현 34자 custom) → 정상 부팅 + login 200.
  - SEC-05 허용 origin(localhost:3002) → `access-control-allow-origin: http://localhost:3002` + `credentials: true` 반영. 비허용(evil.example.com) → ACAO 헤더 없음(거부). origin 없는 curl → 200(정상).
  - 회귀: FE origin 로그인 200+token, 보호 라우트(sourcing/candidates/creative/performance) GET 200, 쓰기(sourcing run/brief) 201. typecheck:server EXIT=0. 임시 prod 인스턴스(4199) 정리 완료, dev 4100 무영향.
- **다음**: production 배포 체크리스트에 JWT_SECRET(32바이트+ 엔트로피)/CORS_ORIGINS(운영 도메인) 필수 항목 명시. helmet HSTS/CSP 커스터마이즈(SEC-06 P3)는 별도 의제.

## 2026-05-23: SEC-06 P3 helmet 옵션 명시화 (송민호 — API 구현)

- **SEC-06 결정 (CSP 끄기 vs API-only 정책 선택)**: `helmet({ contentSecurityPolicy: false })` 명시. CIG OS API 는 JSON 응답만 반환하는 순수 API 서버다(HTML 페이지 0건, FE 는 별도 Next 3002). CSP 는 브라우저가 HTML 렌더링 컨텍스트에서 강제하는 정책이라 JSON 응답에 헤더가 붙어도 효과 0 — 그러나 helmet 기본 CSP(`default-src 'self'`, `script-src 'self'`, `style-src 'self'`)는 향후 Swagger UI 같은 docs 라우트가 도입되면 인라인 script/style 차단으로 깨진다. **장기적**: 도입 시 해당 라우트에만 라우트-level `helmet({...})` opts 로 별도 CSP(예: Swagger-friendly 정책) 적용. 지금 켜둔 채로 운영하면 노이즈/혼란만 추가.
- **HSTS 옵션 (production-only)**: `hsts: { maxAge: 15552000, includeSubDomains: true, preload: false }` 명시. ① `maxAge=15552000`(180일/6개월) — OWASP HSTS Cheatsheet 권장 6개월, RFC 6797 도 단기/장기 권고 양립. helmet 기본은 1년이라 보수적 단축(운영 도메인 정책 확정 후 1년 상향 가능). ② `includeSubDomains=true` — 운영 도메인이 단일이라 안전, 향후 `*.mongpet.net` 까지 보호. ③ `preload=false` — preload 등록은 hstspreload.org 사전등록 동의 + apex 도메인 정책 결정이 필요한 **비가역**(제거에 수개월) 의사결정. MVP 단계에서 미등록. ④ dev/test(`NODE_ENV !== 'production'`) 는 `hsts: false` — localhost http 에 HSTS 헤더 무의미 + 일부 브라우저가 localhost HSTS 무시하나 명시적 비활성으로 dev 캐시 오염 방지.
- **나머지 helmet 헤더 (기본 유지)**: X-Frame-Options=SAMEORIGIN, X-Content-Type-Options=nosniff, Referrer-Policy=no-referrer, X-DNS-Prefetch-Control=off, X-Download-Options=noopen, X-Permitted-Cross-Domain-Policies=none 등 helmet 기본값. API 서버에도 안전한 기본값이라 명시 오버라이드 불필요(불필요한 매직넘버 노이즈 방지).
- **상수화**: `HSTS_MAX_AGE_SECONDS = 15552000` 모듈 최상단 상수 — 매직넘버 금지(코딩 컨벤션 정합). 향후 1년(31536000) 상향 시 단일 위치 변경.
- **이유/장기성**: helmet 기본은 page-friendly 가정인데 우리는 API-only. **명시적 비활성/명시적 활성**이 둘 다 정책 결정이라는 점을 코드에 박아 (a) 향후 Swagger 도입 시 CSP 재고 트리거 (b) preload 등록 의제 트리거 (c) 운영 도메인 확정 시 maxAge 상향 의제 트리거를 모두 코드 주석에 명시. 향후 의제는 "지금 기본값이라 무관"이 아니라 "명시 결정으로 후속 작업 필요"로 보존.
- **출처**: 잔여 P2/P3 정리 (사용자 결정) — `server/src/index.ts` `register(helmet, { ... })` 옵션 명시.
- **검증 결과**: `typecheck:server` EXIT=0 / `npm test` 15 파일 **147 PASS** (기존 95 + 신규 52: auth-sweep 3 / connector 14 / creative-posts 22 / performance 9 / concurrency 4). helmet 옵션 변경이 응답 envelope/인증/RBAC 회귀 0(전체 보안 통합 테스트 통과).
- **다음**: 운영 도메인 확정 시 ① HSTS_MAX_AGE_SECONDS 1년 상향 (31536000) 검토 ② hstspreload.org 등록 의제 — 단 등록 전 모든 서브도메인 HTTPS 강제 확인 + 제거 비가역성 사용자 결정 필요. Swagger/OpenAPI docs 라우트 도입 시 해당 prefix 에만 routes-level `helmet({ contentSecurityPolicy: { directives: ... } })` 적용.
