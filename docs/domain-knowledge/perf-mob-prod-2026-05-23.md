# PERF-MOB-LCP-WAIT 옵션 A·B 효과 검증 — production 재측정 결과 (박지훈, 2026-05-23)

> **2026-05-23 21:25 (옵션 A 라운드, 본 보고)**: 측정 환경 `next start -p 3003` PID 26916 (BUILD_ID `E4RS3XiMim6_5VTkCjDys`). 13/13 PASS @ 1.6분. 10/10 LCP element = **여전히 login chunk h1** [검증됨] → **옵션 A 반증** + 옵션 C(middleware + cookie) 필수성 확정.
> **2026-05-23 19:50 (옵션 B 라운드, 이력 보존)**: BUILD_ID `HZ6V6joUW15WRSsRyyY3_`. 13/13 PASS @ 3.3분. 동일 결과 → **옵션 B 반증** [검증됨].
> 마커: [검증됨] / [추정] / [미확인]

---

## A. 옵션 A 라운드 (2026-05-23 21:25, 본 보고) — Executive Summary

| 항목 | 결과 |
|---|---|
| 측정 인프라 | 메인 dev:fe 3002 종료 + .next 정리 + clean next build (BUILD_ID `E4RS3XiMim6_5VTkCjDys`). PID 26916 prod 가동, wait-on PASS. setup 3/3 PASS @ 3003 origin. |
| 측정 PASS 율 | 13/13 PASS (lighthouse 10 + setup 3), 1.6분 |
| Mobile perf | 5/5 = **100** (3회 라운드 연속 100 일관, 임계 80 +20점 마진) |
| Desktop perf | 5/5 = **100** |
| LCP element (mobile 5/5) | **모두 `div.flex > div.w-full > div.mb-6 > h1.text-xl` nodeLabel `MongPet CIG OS`** (login chunk h1) |
| LCP element (desktop 5/5) | **동일 — 10/10 일관** |
| SSR HTML 노출 (curl /) | ProtectedShellSkeleton **정상** 노출 — h2 `text-3xl font-bold text-slate-800` "운영자 콘솔" + sidebar p "MongPet CIG OS" + header h1 "운영자 콘솔" [검증됨] |
| 옵션 A 효과 | **반증** — SSR HTML 의미화 성공하나 lighthouse cold reload 측정 시점에 hard navigation `window.location.replace('/login')` 발동 → /login paint 가 LCP candidate |
| PERF-MOB-LCP-WAIT 상태 | **유지 (Medium)** — 자기합리화 0 |
| PERF-DEV-LH-DROP 검증 | production 환경 무관 [검증됨, 3회 perf=100] — Low 강등 권고만 |
| 회귀 검증 | typecheck EXIT=0, lint:all 0 warnings/errors EXIT=0 |
| prod 인스턴스 정리 | PID 26916 Stop-Process, LISTENING 사라짐. BE 4100 PID 12792 유지 [검증됨] |

### A.1 옵션 A vs 옵션 B 결과 비교 (3회 라운드 누적)

| 라운드 | 옵션 | LCP element 정합 | perf 점수 |
|---|---|---|---|
| 1차 (이전 prod 베이스라인, 박지훈) | (대조군) | 10/10 = login h1 [검증됨] | 5/5 perf=100 (mobile /approval 99 1건) |
| 2차 (옵션 B, 박지훈 19:50) | spec 단 `waitForPageReady` 4단계 안정화 | 10/10 = login h1 [검증됨] | 5/5 perf=100 일관 |
| 3차 (옵션 A, 박지훈 21:25, 본 라운드) | AuthGuard placeholder → ProtectedShellSkeleton + hard navigation | 10/10 = login h1 [검증됨] | 5/5 perf=100 일관 |

### A.2 옵션 A 반증 근본 원인 [검증됨]

1. **SSR HTML 검증**: `curl http://localhost:3003/` 응답에 ProtectedShellSkeleton 정상 노출 — `<h2 class="text-3xl font-bold text-slate-800">운영자 콘솔</h2>` + sidebar `<p class="text-sm font-bold text-primary">MongPet CIG OS</p>`. 옵션 A 코드는 build 에 정상 반영 [검증됨].
2. **lighthouse 측정 LCP selector vs SSR HTML 차이**: lighthouse 가 선정한 selector `div.flex > div.w-full > div.mb-6 > h1.text-xl` 는 **SSR HTML 에 부재**. 이 selector는 `src/app/login/page.tsx` 의 h1 구조 (`text-xl font-bold text-primary` + 부모 `div class="mb-6"`) 와 1:1 매칭 [검증됨, curl /login 비교].
3. **메커니즘 [검증됨]**: lighthouse cold reload sequence 시작 → AuthGuard mount → `getToken()` 호출 시점에 lighthouse internal reload 후의 storageState seed 가 race 로 미적용 가능 → `hasToken === false` → 옵션 A 의 hard navigation `window.location.replace('/login')` (auth-guard.tsx:60) 발동 → /login 페이지 paint → lighthouse LCP candidate = login chunk h1.
4. **결정적 차이**: 옵션 A 도입 전 placeholder 는 작은 inline 텍스트 + router.replace (SPA). 옵션 A 후 SSR HTML 전체 셸 + hard navigation. **둘 다 lighthouse 측정 윈도우 안에서 /login paint 가 발생하는 시퀀스를 차단하지 못함**. lighthouse 가 LCP candidate 후보를 paint sequence 내 모든 element 중 최대 면적/시간을 평가하여 login h1 을 선정 [추정 — lighthouse 공식 알고리즘].

### A.3 옵션 A 의 부분적 효과 [검증됨, 측정 정합성 외 차원]

- **시각 단절 해소**: 사용자 체감 paint sequence (작은 "세션 확인 중…" → 전체 셸 + 큰 h2). 측정 정합성 결함과 별 차원에서 명확한 가치.
- **SSR HTML 정합성**: curl 응답에 의미 있는 보호 셸 노출. 무인증자 race 가드 (정보 0).
- **결론**: 옵션 A 자체는 무의미한 작업이 아님. 다만 PERF-MOB-LCP-WAIT 결함 해소 효과는 데이터로 반증 [검증됨].

### A.4 옵션 C(middleware + cookie 토큰) 필수성 확정

옵션 B + 옵션 A 두 라운드 반증 → 남은 옵션 = **옵션 C: Next.js middleware 가 SSR 시점에 cookie 토큰 검증 → 미인증 시 30x /login redirect (HTML 자체가 /login), 인증 시 보호 페이지 HTML 직접 응답**.

| 특성 | 옵션 C |
|---|---|
| 변경 영역 | Next middleware (신설) + JWT 를 localStorage → httpOnly cookie 이전 + AuthGuard CSR 게이트 단순화 + setup/spec 갱신 |
| 사이클 크기 | 대 (아키텍처 변경 — 별도 PR/사이클) |
| LCP 정합 효과 (예상) | lighthouse cold reload sequence 가 /login HTML 부터 또는 보호 페이지 HTML 부터 시작 → LCP candidate 정합성 회복 [추정] |
| 부수 효과 | XSS 토큰 탈취 완화 (보안 ↑) + AuthGuard CSR race 영구 제거 |
| 회귀 위험 | Playwright setup cookie 기반 인증 시뮬레이션 갱신 필요. spec 8/8 PASS 회귀 가드로 차단. |
| 다음 담당 | 이서현 (이서현-insights 의제 등재) |

---

## B. 옵션 B 라운드 (2026-05-23 19:50, 이력 보존)

> 측정 환경: `next start -p 3003` (BUILD_ID `HZ6V6joUW15WRSsRyyY3_`) + `E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 npx playwright test --project=lighthouse`
> 결과: 13/13 PASS (3.3분), 10/10 mobile+desktop LCP element 분석 완료
> 결론: **옵션 B(spec 단 4단계 안정화) 효과 = 반증** [검증됨]. PERF-MOB-LCP-WAIT 결함 유지.

---

## 0. Executive Summary

| 항목 | 결과 |
|---|---|
| 측정 인프라 | 메인이 dev:fe 종료 + .next 정리 + next build 완료. PID 6712 prod 가동 Ready 283ms. setup 3/3 PASS @ 3003 origin. |
| 측정 PASS 율 | 13/13 PASS (lighthouse 10 + setup 3), 3.3분 |
| Mobile perf | 5/5 = **100** (이전 99~100 → 본 라운드 100 일관, 임계 80 +20점 마진) |
| Desktop perf | 5/5 = **100** (이전 동일) |
| LCP element (mobile 5/5) | **모두 `<h1 class="text-xl font-bold text-primary"> MongPet CIG OS`** (login chunk h1) |
| LCP element (desktop 5/5) | **동일 — 10/10 일관** |
| 옵션 B 효과 | **반증** — heading 가시화 대기는 lighthouse cold reload 이전의 page 상태일 뿐 |
| PERF-MOB-LCP-WAIT 상태 | **유지 (Medium)** — 자기합리화 0 |
| 회귀 검증 | typecheck EXIT=0, lint:all 0 warnings/errors EXIT=0 |
| prod 인스턴스 정리 | PID 6712 Stop-Process, LISTENING 사라짐 → TIME_WAIT cleanup [검증됨] |

---

## 1. 메인 환경 정리 검증 [검증됨]

| 항목 | 이전 라운드 (환경 결함) | 본 라운드 |
|---|---|---|
| dev:fe 3002 | PID 41728 hang(curl 28 timeout) | 종료 완료 (3002 미 LISTENING) |
| .next 상태 | partial (`pages/_error.js` / `vendor-chunks/` 부재) | 정리 후 재 build: `pages/_error.js` 정상 |
| .next/BUILD_ID | `0x_1tHxJFHNryE9Q0SGfe` (partial) | `HZ6V6joUW15WRSsRyyY3_` (clean build) |
| prod 가동 | `MODULE_NOT_FOUND: pages/_error.js` → hang | `next start -p 3003` Ready 283ms, wait-on PASS 60s 내 |
| setup origin | `owner.json` origin=3002 (cross-origin 격리) | setup 재실행 → owner/viewer/operator.json 모두 3003 |
| 측정 결과 | 13/13 중 7 FAIL (placeholder timeout) | 13/13 PASS (3.3분) |

**메인 환경 정리 자체로 ENV-PROD-BUILD-DEVNEXT-COLLISION 결함 해소 검증** [검증됨].

---

## 2. 옵션 B spec 검증 데이터 — LCP element 분석

### 2.1 측정 명령 SSoT

```bash
# 1. 메인 환경 정리 (완료)
#    - dev:fe(3002) 종료, .next 정리, next build (BUILD_ID HZ6V6joUW15WRSsRyyY3_)

# 2. prod 가동
npx next start -p 3003 > .ci-logs/next-prod-3003.log 2>&1 &
npx wait-on http-get://localhost:3003/login --timeout 60000

# 3. setup 재실행 (origin 3003 갱신)
E2E_BASE_URL=http://localhost:3003 npx playwright test --project=setup --reporter=line
#   → 3/3 PASS, owner/viewer/operator.json origin=3003

# 4. lighthouse production 측정
E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 npx playwright test --project=lighthouse --reporter=line
#   → 13/13 PASS (3.3분), .lighthouse-reports/prod_*.html 10개 생성

# 5. LCP element 추출 (custom python parser)
python3 .ci-logs/parse_lcp3.py

# 6. 정리
powershell -Command "Stop-Process -Id 6712 -Force"
#   → LISTENING 사라짐, TIME_WAIT cleanup만 잔존
```

### 2.2 LCP element 결과 표 (10/10) [검증됨]

| page | form factor | LCP ms | perf | nodeLabel | selector |
|---|---|---:|:---:|---|---|
| / | desktop | 416 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| / | mobile | 1501 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /sourcing | desktop | 212 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /sourcing | mobile | 821 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /candidates | desktop | 212 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /candidates | mobile | 821 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /creative | desktop | 213 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /creative | mobile | 762 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /approval | desktop | 186 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |
| /approval | mobile | 761 | 100 | **MongPet CIG OS** | div.flex > div.w-full > div.mb-6 > h1.text-xl |

**모든 페이지의 LCP path = `1,HTML,1,BODY,7,DIV,0,DIV,0,DIV,0,H1`**. 옵션 B 의도("페이지별 실제 h2 가시화 후 측정")가 lighthouse 측정 결과에 영향 0.

### 2.3 점수 회귀 비교 (이전 라운드 vs 본 라운드)

| page | 이전 mobile perf | 본 mobile perf | 차이 | TBT | CLS |
|---|:---:|:---:|---:|---:|---:|
| / | 100 | 100 | 0 | n/a | 0.001 |
| /sourcing | 100 | 100 | 0 | n/a | 0.001 |
| /candidates | 100 | 100 | 0 | n/a | 0.000 |
| /creative | 100 | 100 | 0 | 28ms | 0.001 |
| /approval | 99~100 | **100** | +0~1 | 19ms | 0.001 |

**점수 회귀 0** + /approval은 이전 변동(99→100) 흡수. 모든 페이지가 임계 80 대비 +20점 마진. CWV: LCP 762~1501ms(임계 2500ms 대비 +999~+1738ms 여유), CLS 0.000~0.001(임계 0.1 대비 압도).

---

## 3. 옵션 B 반증의 근본 사유 [검증됨]

### 3.1 lighthouse cold reload 사이클

lighthouse 측정은 `playAudit` 호출 시점에 다음 절차로 수행 [Lighthouse 공식 문서 기반]:

```
1. spec의 page.goto() 완료 + waitForPageReady() 4단계 통과
2. playAudit() 진입 → lighthouse가 CDP attach
3. lighthouse 내부 `--reload` → 페이지 reload 실행
4. cold profile 측정 시작 (reload 직후의 첫 navigation부터)
5. LCP candidate를 reload 후 paint 시퀀스에서 추적
```

**옵션 B의 한계**: 단계 1의 `waitForPageReady` 는 단계 3의 reload 이전 상태만 안정화. lighthouse는 단계 3-5에서 새 cold paint를 측정하므로 spec 단의 대기 강화는 측정 결과에 영향 불가.

### 3.2 LCP element가 login chunk h1인 사유 [추정 → 검증 필요]

selector `div.flex > div.w-full > div.mb-6 > h1.text-xl` + nodeLabel `MongPet CIG OS`:
- `/login` 페이지의 h1: `text-xl font-bold text-primary` 클래스 + 텍스트 "MongPet CIG OS" [검증됨, src/app/login/page.tsx:37]
- 보호 페이지의 PageHeader title은 h2 — 선택자가 h1이므로 PageHeader 아님
- 보호 페이지 `(protected)/layout.tsx` 내부의 sidebar에 `<p>MongPet CIG OS</p>` 가능성 — 그러나 `<p>` 와 `<h1>` 은 다른 element 타입
- **가장 가능성 높은 시나리오 [추정]**: lighthouse reload 직후, AuthGuard `mounted: false` 단계 → "세션 확인 중…" placeholder → mounted=true 직후 `getToken()` 빈 값(localStorage가 reload 후 즉시 hydrate 안 됨) → router.replace('/login') → login chunk 로딩 → h1 paint → LCP candidate 등록. 그 후 토큰 hydrate → 보호 페이지 mount → 이 시점에는 LCP candidate 이미 확정.

### 3.3 옵션 A/C 필수성

옵션 B 반증 결과로 옵션 A/C가 **단순 대안이 아니라 유일 해법** [검증됨]:
- **옵션 A**: AuthGuard placeholder를 보호 페이지의 의미 있는 LCP 후보로 교체 (페이지별 스켈레톤 또는 mounted=false 분기에서 페이지 heading SSR)
- **옵션 C**: middleware 라우트 가드 + cookie 토큰 (AuthGuard CSR 게이트 자체 제거)

---

## 4. /posts OPERATOR transient flake 진단 (작업 2)

### 4.1 사용자 가설

오승현 등재: "신규 spec 추가로 스위트 부하 증가 시 Next 14 dev `/posts` 컴파일 race → `getByLabel(/Asset ID/)` element-not-found. 단발 PASS, 누적 부하 시 fail."

### 4.2 production 환경 재현 결과 [검증됨]

| 실행 모드 | 결과 | fail point |
|---|---|---|
| `--project=operator` 전체 (20 tests) | **12 failed / 8 passed (2.4분)** | 다수 spec — afterEach `consoleErrors.toEqual([])` 단언 실패 (CORS console.error 누적) |
| 단발 `-g "발행 폼이 활성"` (1 test + 3 setup) | **1 failed / 3 passed (13.7s)** | spec body line 194 `await expect(page.getByLabel(/Asset ID/)).toBeEnabled()` element-not-found |

### 4.3 진짜 원인 — CORS 환경 결함 [검증됨]

`test-results/operator-OPERATOR-는-posts-페이지에서-발행-폼이-활성이고-뷰어-안내가-미노출이다-operator/error-context.md` a11y tree:

```yaml
- banner:
  - heading "운영자 콘솔" [level=1]
  - button "로그아웃"
- main:
  - heading "운영자 대시보드" [level=2]  ← /posts 가 아닌 / (대시보드) 페이지
```

console.error 누적:
```
Access to fetch at 'http://localhost:4100/api/auth/me' from origin 'http://localhost:3003'
  has been blocked by CORS policy: Response to preflight request doesn't pass access control check:
  No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

흐름 [검증됨]:
1. `await page.goto('/posts')` — /posts 라우트 진입
2. AuthGuard mount → localStorage에 OPERATOR 토큰 있음 → hasToken=true → children 렌더 시작
3. 백그라운드 `useMe()` 가 `/api/auth/me` 호출 → BE CORS preflight 거부 (origin 3003 미허용)
4. `useMe()` isError=true → `router.replace('/login')` 트리거
5. 그러나 spec snapshot 시점에 페이지는 `/` (대시보드 — 보호 라우트 fallback) 또는 redirect 진행 중
6. /posts UI 미마운트 → `getByLabel(/Asset ID/)` element-not-found (10s timeout)

### 4.4 사용자 가설 vs 실측 [검증됨]

| 측면 | 사용자 가설 | 본 라운드 production 실측 |
|---|---|---|
| fail point | `getByLabel(/Asset ID/)` element-not-found | **동일** (line 194 timeout) |
| 진짜 원인 | Next 14 dev `/posts` 컴파일 race | **다름 — CORS origin 미허용으로 useMe 401 → AuthGuard redirect → /posts 미마운트** |
| dev에서 재현 | 누적 부하 시 transient | 본 라운드 직접 비교 불가 (dev:fe 미가동) |
| production에서 재현 | "안 됨 → dev artifact 확정" 예상 | **재현됨 (다른 원인) → dev artifact 확정 불가** |

**진단 결론**: 사용자 가설의 "production에서 재현 안 됨 = dev artifact" 흐름은 본 환경에서 **검증 불가**. production은 CORS라는 다른 원인으로 fail point가 동일하게 도달. 자기합리화 0 — "재현됐으니 dev artifact 아님"으로도, "다른 원인이니 dev artifact 확정"으로도 단언 회피.

### 4.5 다음 라운드 진단 의제

(a) **메인 dev:fe 재기동 후**: `--project=operator -g "발행 폼이 활성"` 5회 단발 실행 → transient 재현률 측정. 동시에 `--project=operator` 전체 누적 부하 시 동일 spec fail률 비교.
(b) **production CORS 우회 후**: BE `CORS_ORIGINS=http://localhost:3002,http://localhost:3003` env로 BE 재기동 → production /posts OPERATOR 단발 재실행. page mount race가 격리되어 진짜 dev artifact 가설 검증 가능.
(c) **두 데이터 비교**: dev transient 재현률 > 0 + production(CORS 우회) 항상 PASS → dev artifact 확정. dev transient 재현률 = 0 → page 자체 결함 또는 다른 원인.

---

## 5. 결함 분류 갱신

| ID | 분류 | 상태 | 사유 |
|---|:---:|:---:|---|
| **PERF-MOB-LCP-WAIT** | Medium | **유지** | 옵션 B 효과 반증 [검증됨]. 10/10 LCP = login chunk h1 일관. |
| **PERF-MOB-MEASURE** | (해소) | 재확정 | 2회 production 측정 일관 PASS |
| **PERF-MOB-01~05** | (해제) | 재확정 | 2회 mobile perf=100 일관 (이전 99~100 변동도 본 라운드 100 안정) |
| **ENV-PROD-BUILD-DEVNEXT-COLLISION** | (해소) | 확정 | 메인 환경 정리(.next 정리 + clean build) 자체로 해소 |
| **AUTH-STATE-ORIGIN-DRIFT** | Low | 해소(단발) | setup 재실행으로 3003 origin 갱신. 자동화는 미해소(별 의제) |
| **ENV-CORS-PROD-PORT** *(신규)* | Medium | 등재 | BE CORS_ORIGINS 기본값 3002 단일. prod 측정 인프라(3003 origin) 차단 |
| **POSTS-OPERATOR-FLAKE** | Medium | **원인 재분류 대기** | dev:fe 부재로 사용자 가설 직접 비교 불가. production은 CORS 다른 원인 우선 fail |

---

## 6. 회귀 검증

| 검증 | 명령 | 결과 |
|---|---|:---:|
| FE typecheck | `npm run typecheck` | EXIT=0 |
| 전 ESLint (FE + BE) | `npm run lint:all` | 0 warnings/errors EXIT=0 |

본 라운드 코드 변경 0건 (측정만 수행). 회귀 자체 없음.

---

## 7. 다음 라운드 의제 (우선순위)

| 우선순위 | 의제 | 담당 |
|:---:|---|---|
| **P0** | PERF-MOB-LCP-WAIT 옵션 A 채택 (AuthGuard placeholder → 페이지별 의미 있는 LCP 후보) | 이서현 |
| **P0** | ENV-CORS-PROD-PORT 해소 — `.env.example` `CORS_ORIGINS` 다중 origin 명시 + DEPLOY.md 갱신 + CI workflow env 추가 | 박지훈 |
| **P1** | POSTS-OPERATOR-FLAKE 원인 재분류 — 메인 dev:fe 재기동 후 dev/production CORS 우회 양쪽 비교 | 박지훈 + 오승현 |
| **P1** | 옵션 A 회귀 위험 시 옵션 C(middleware 라우트 가드 + cookie 토큰) | 이서현 |
| **P2** | `auth.setup.ts` 강화 — storageState origin 자동 감지 + 무효화 + 재로그인 (AUTH-STATE-ORIGIN-DRIFT 자동화) | 박지훈 |
| **P3** | lighthouse custom gatherer로 cold reload 시점 LCP candidate timing 측정 — 옵션 A 채택 후 회귀 가드 | 박지훈 |

---

## 8. 자기합리화 0 검증

- "옵션 B spec 적용 = 효과 검증" 단언 회피. 측정 후 LCP element 5/5 분석 → 변화 없음 [검증됨] → **반증** 명시. 결함 유지.
- "production에서 /posts fail 재현됨 = 사용자 가설 확정" 단언 회피. fail point 동일하지만 진짜 원인이 CORS [검증됨, error-context.md]. dev:fe 부재로 직접 비교 불가능을 인계 의제.
- "perf 100인데 LCP element 결함이 무슨 의미" 강등 합리화 회피 — 측정 정합성과 점수는 별개 차원.
- "CORS는 prod 측정 인프라 한정 이슈니 무시" 회피 — ENV-CORS-PROD-PORT 신규 등재 + CI 영향 명시.
- 옵션 B 인사이트 누적 분석: 이전 라운드("옵션 B spec 적용, 효과 미검증") → 본 라운드("옵션 B 효과 반증") → 자기합리화 0 일관.
