# PERF-MOB-01~05 모바일 성능 결함 진단 — 페이지별 Diagnostics + P0~P3 권고

> 작성: 정하린(성능 엔지니어) · 수신: 박지훈(QA 리드) · 다음 라운드 작업자: 이서현(FE)
> 범위: /, /sourcing, /candidates, /creative, /approval 모바일 Lighthouse perf 55~56 < 80
> 원칙: 자기합리화 0, 모든 발견은 결함, 사용자 명시 강등만 인정
> 마커: [검증됨] / [추정] / [미확인]
>
> **[2026-05-23 16:00 갱신, 박지훈 production 실측 후]** PERF-MOB-MEASURE(P0) 해소.
> production 빌드(next start -p 3003) 5 페이지 × mobile 측정 결과 perf=99~100 (임계 80 압도 PASS).
> PERF-MOB-01~05 결함 해제, PERF-MOB-LCP-WAIT(P1)만 잔여(점수와 별개의 측정 정합성 결함).
> 본 문서 §2 페이지별 표 + §6 Before/After 추정 → [검증됨] 승급. 상세는 §11 신규 절 참조.

---

## 0. 요약 (Executive Summary)

| 항목 | 결과 |
|---|---|
| 측정 환경 | Next.js dev server (next dev, port 3002) [검증됨 — main-app.js eval-source-map 배너] |
| 측정 빌드 정합성 | 결정적 결함: dev mode 측정은 운영 대표성 부족. production(next build && next start)으로 재측정 필수 |
| Mobile perf 5/5 FAIL 근본 원인 | (1) dev mode unminified + HMR + source map 번들 1.94 MB · (2) main-app.js 1.346 MB 단일 long task 910ms × CPU 4x slowdown · (3) AuthGuard CSR 게이트 후 /login 리다이렉트로 보호 페이지 + login chunk 모두 로드 |
| Desktop 5/5 PASS 사유 | 동일 dev 빌드지만 CPU slowdown 1x + RTT 40ms로 1.94 MB 다운로드·파싱 영향 미미 |
| P0 (즉시) | 1건 (PERF-MOB-MEASURE — production 빌드 lighthouse 재측정 게이트 분리) |
| P1 (높음) | 2건 (PERF-MOB-LCP-WAIT, PERF-MOB-BUNDLE) |
| P2 (중간) | 3건 (PERF-MOB-LEGACY-POLY, PERF-MOB-RSC-OPP, PERF-MOB-DYNAMIC) |
| P3 (낮음) | 2건 (PERF-MOB-LUCIDE-OPT, PERF-MOB-REPORT-GIT) |

### 가장 임팩트 큰 3건

1. **PERF-MOB-MEASURE (P0)** — 본 라운드 측정 5건이 dev mode 결과. production 빌드 측정 없이는 모바일 perf 임계 미달의 근본 비율(dev artifact 비중 vs 실제 코드 비중) 분리 불가.
2. **PERF-MOB-LCP-WAIT (P1)** — LCP element 5/5 모두 h1.text-xl.font-bold.text-primary = /login 페이지의 h1. AuthGuard CSR 게이트가 lighthouse run에서 토큰을 잃었거나, navigation 직후 mount 전 getToken() false 분기로 /login redirect 발생 → 측정 페이지가 실제로는 보호 페이지 + 추가로 /login chunk까지 로드된 합산 상태.
3. **PERF-MOB-BUNDLE (P1)** — production 빌드 First Load JS 107~112 kB (gzip). 모바일 4G(1638 kbps) 다운로드 단독 ~500-560ms, CPU 4x slowdown에서 parse/execute가 추가 200~300ms [추정]. 무거운 의존성은 없지만 RSC 미활용으로 모든 페이지가 클라이언트 hydration 필요.

---

## 1. 측정 환경 검증 [검증됨]

### 1.1 결정적 증거 — dev mode

| 신호 | 값 | 결론 |
|---|---|---|
| main-app.js raw 크기 | 1,345,868 B (1.346 MB) | production 압축 후 보통 100-200 kB → dev 빌드 |
| main-app.js 헤더 배너 | "ATTENTION: An eval-source-map devtool has been used... not made for production" | dev devtool 명시 |
| HTTP 응답 헤더 | Cache-Control: no-store, must-revalidate | dev mode default |
| total page size | 1,894~1,946 KiB (script 1.94 MB / 99.4%) | dev artifact 압도 |
| webServer 가동 명령 | npm run dev(추정, playwright.config.ts reuseExistingServer) | dev server 가동 후 lighthouse spec 실행 |

playwright.config.ts:5 "FE(3002)/BE(4100) 는 이미 가동 중이라고 가정한다(reuseExistingServer)" — production을 강제하지 않음. 박지훈이 dev server 가동 상태에서 lighthouse spec을 실행한 결과 = 운영 환경 측정 아님.

### 1.2 production 빌드 비교 [검증됨, 본 라운드 next build 실행]

```
Route (app)                              Size     First Load JS
┌ ○ /                                    2.4 kB          107 kB
├ ○ /approval                            3.26 kB         103 kB
├ ○ /candidates                          2.52 kB         111 kB
├ ○ /creative                            2.56 kB         111 kB
├ ○ /sourcing                            3.67 kB         112 kB
├ ○ /login                               3.51 kB        99.8 kB
+ First Load JS shared by all            87.3 kB
```

production chunks (raw size, gzip은 더 작음):
- fd9d1056-*.js  168 kB (React framework + react-dom, gzip 53.6 kB)
- framework-*.js 136 kB (Next App Router)
- 117-*.js       121 kB (vendor: @tanstack/react-query + 앱 공통 lib, gzip 31.7 kB)
- main-*.js      114 kB
- polyfills-*.js 110 kB (legacy 브라우저용, 모던 브라우저 미실행)
- 페이지별 chunk: 1.5~24 kB

핵심 차이: dev 1.94 MB total transfer → production gzip ~150-200 kB total. 모바일 4G에서 다운로드 시간 ~9.5s → ~1s 수준 차이.

---

## 2. 페이지별 Web Vitals + Opportunities Top 3 (mobile) [검증됨]

Lighthouse 12.8.2, 4G throttle (RTT 150ms, 1638 kbps), CPU 4x slowdown, viewport 412×823 @1.75x.

### / (대시보드) — perf 55

| 지표 | 값 | 임계 | 판정 |
|---|---:|---|---|
| Performance | 55 | ≥80 | FAIL |
| FCP | 0.8s | <1.8s | PASS |
| LCP | 11.9s | <2.5s | FAIL (LCP element: login h1) |
| TBT | 860ms | <200ms | FAIL |
| CLS | 0.001 | <0.1 | PASS |
| Speed Index | 0.8s | <3.4s | PASS |
| TTI | 11.9s | — | (참고) |

Opportunities Top 3:
1. Reduce unused JavaScript — Est. savings 309 KiB, 1650ms
2. Eliminate render-blocking resources — Est. savings 140 ms (layout.css 1건)
3. Minify JavaScript — Est. savings 5 KiB (dev artifact)

Diagnostics: total-byte-weight 1,912 KiB · main-thread work 1.6s · bootup-time 1.2s · dom-size 22 · long task: main-app.js 910ms @ 10,962ms~11,872ms (LCP=TTI=long task 종료 시점)

### /sourcing — perf 56

| 지표 | 값 | 판정 |
|---|---:|---|
| Performance | 56 | FAIL |
| LCP | 12.1s | FAIL |
| TBT | 780ms | FAIL |
| FCP/CLS/SI | 0.8s/0.001/0.8s | PASS |

Opportunities Top 3:
1. unused-javascript — 316 KiB, 1800ms
2. unminified-javascript — 5 KiB, 150ms (score 0)
3. legacy-javascript — 10 KiB, 150ms (score 0)

Diagnostics: total-byte-weight 1,946 KiB · main-thread 1.4s · bootup 1.1s

### /candidates — perf 55

| 지표 | 값 | 판정 |
|---|---:|---|
| LCP | 12.0s | FAIL |
| TBT | 875ms | FAIL |

Opportunities Top 3:
1. unused-javascript — 311 KiB, 1500ms
2. render-blocking-resources — 140ms
3. server-response-time — 90ms (OK)

### /creative — perf 55

| 지표 | 값 | 판정 |
|---|---:|---|
| LCP | 12.0s | FAIL |
| TBT | 870ms | FAIL |

Opportunities Top 3:
1. unused-javascript — 318 KiB, 1650ms
2. render-blocking-resources — 140ms
3. server-response-time — 53ms (OK)

### /approval — perf 56

| 지표 | 값 | 판정 |
|---|---:|---|
| LCP | 11.8s | FAIL |
| TBT | 810ms | FAIL |

Opportunities Top 3:
1. unused-javascript — 270 KiB, 1500ms
2. unminified-javascript — 5 KiB, 150ms
3. render-blocking-resources — 140ms

### 공통 패턴

- LCP element 5/5 동일: h1 class text-xl font-bold text-primary ← src/app/login/page.tsx:37 ("MongPet CIG OS"). 보호 페이지 측정인데 LCP가 login h1 = lighthouse가 측정 도중 보호 페이지 + login 페이지를 모두 로드.
- network-requests에 app/login/page.js 120 kB 항상 로드 + /login?_rsc=... fetch 2건.
- FCP 0.8s 일정 → 초기 HTML 렌더는 빠름. LCP 11.8~12.1s는 main-app.js parse 후 client hydration이 LCP element를 결정하는 시점.
- TBT 780~880ms / long task = main-app.js execute 910ms (5/5 동일). dev artifact의 비대화 + CPU 4x slowdown 직격.

---

## 3. 번들 사이즈 표 (production build) [검증됨]

next build 결과 (압축 전 raw / gzip 추정):

### Route별 First Load JS

| Route | Page Size | First Load JS | 유형 |
|---|---:|---:|---|
| / (보호 dashboard) | 2.4 kB | 107 kB | Static |
| /approval | 3.26 kB | 103 kB | Static |
| /audit-logs | 3.44 kB | 112 kB | Static |
| /brand-guides | 2.96 kB | 111 kB | Static |
| /brand-guides/[id] | 2.33 kB | 113 kB | Dynamic |
| /brand-guides/new | 835 B | 111 kB | Static |
| /candidates | 2.52 kB | 111 kB | Static |
| /candidates/[id] | 6.34 kB | 103 kB | Dynamic |
| /connector | 3.17 kB | 103 kB | Static |
| /creative | 2.56 kB | 111 kB | Static |
| /creative/[id] | 7.54 kB | 113 kB (최대) | Dynamic |
| /login | 3.51 kB | 99.8 kB | Static |
| /performance | 4.74 kB | 101 kB | Static |
| /posts | 5.29 kB | 105 kB | Static |
| /sourcing | 3.67 kB | 112 kB | Static |
| /sourcing/[id] | 5.03 kB | 110 kB | Dynamic |
| 공유 청크 (all) | — | 87.3 kB | framework + react + RQ |

### 공유 청크 구성 (gzip)

| 청크 | gzip 크기 | 역할 |
|---|---:|---|
| fd9d1056-*.js | 53.6 kB | React + react-dom (framework chunk) |
| 117-*.js | 31.7 kB | @tanstack/react-query + 앱 공통 lib |
| 기타 shared | 1.89 kB | webpack runtime, polyfill bridge |
| 합계 | 87.3 kB | |

### 평가 [검증됨]

- B2B 내부 콘솔 기준 매우 양호. 최대 113 kB로 모바일 권장 임계(150-170 kB) 이내.
- 무거운 의존성 0건: moment/lodash/three.js 없음.
- lucide-react named import 정상 (페이지당 아이콘 1-2개) [검증됨, src 전 파일 grep].
- 18 client 컴포넌트(보호 페이지 13 + login + providers + 3 form/preview) — 거의 모두 데이터 페칭 영역.

### 의존성

```
@tanstack/react-query  5.59.0   — 31.7 kB(vendor chunk 일부)
lucide-react           0.452.0  — named import, 페이지당 ~2 kB
next                   14.2.35  — framework 53.6 kB
react / react-dom      18.3.1   — framework 포함
zod                    3.23.8   — server 측 주력, client 일부
```

---

## 4. 렌더 경로 + 데이터 페칭 진단 [검증됨]

### 4.1 use client 비율 [검증됨, grep]

- 보호 라우트 페이지 13/13: 모두 use client (대시보드 + 6 list + 6 detail/new)
- (protected)/layout.tsx: server (ProtectedShell로 client 격리) — 정상
- 보호 컴포넌트: AuthGuard / ProtectedShell / TopBar / Sidebar / status-views / pagination / creative-content-preview / brand-guide-form 모두 client

### 4.2 AuthGuard CSR 게이트 [검증됨, src/components/layout/auth-guard.tsx]

직전 라운드(PERF-01) 권고가 이미 반영되어 토큰 동기 게이트로 병렬화 완료:
- mount 직후 getToken() 동기 체크 → 토큰 보유 시 즉시 children 렌더 → 페이지 쿼리·useMe 병렬 발화
- me 401일 때만 /login redirect (비차단 백그라운드 검증)

그러나 lighthouse run에서는 storageState가 lighthouse 측정 단계에서 분리되거나 mount 전 첫 paint에서 token이 비어 redirect가 발화 — 그래서 LCP element가 login h1이 됨.

### 4.3 React Query staleTime [검증됨, src/app/providers.tsx]

- 전역 staleTime 30초 일률 (PERF-04 기존 인사이트 유지)
- 모바일 perf 영향: 직접 영향 작음. 다만 보호 페이지 mount 직후 me + page query 발화 시 본 라운드 측정의 long task 구간과 겹쳐 TBT 가산.

### 4.4 dev mode 측정에서 관측된 network requests (mobile_root)

GET / 3.86 kB Document
GET /_next/static/css/layout.css 6.6 kB Stylesheet (render-blocking)
GET /_next/static/chunks/main-app.js 1,345.9 kB Script  <- long task 910ms
GET /_next/static/chunks/app/(protected)/page.js 159.4 kB
GET /_next/static/chunks/app/(protected)/layout.js 198.7 kB
GET /_next/static/chunks/app/layout.js 78.9 kB
GET /login?_rsc=...  411 B + 1.1 kB Fetch (RSC payload, redirect 신호)
GET /_next/static/chunks/app/login/page.js 120.0 kB Script  <- 보호 페이지인데도 로드

총 11 요청 / 1,957,838 B. fonts 0 · images 0 · third-party 0.

---

## 5. 발견 상세 + 권고 (P0~P3)

### PERF-MOB-MEASURE (P0) — production 빌드 lighthouse 재측정 필수

- evidence_level: [검증됨]
- 위치: e2e/lighthouse.spec.ts + playwright.config.ts:5
- 현재: lighthouse spec이 reuseExistingServer 정책으로 가동 중 서버에 attach. dev server(npm run dev) 가동 상태에서 박지훈이 spec 실행 → mobile perf 55~56이 dev artifact 영향. main-app.js 1.346 MB가 그 증거 [검증됨].
- 권고:
  - 단기(이서현): dev server stop → npm run build + npm run start -p 3002 후 npx playwright test --project=lighthouse 재실행하여 production 베이스라인 측정. mobile 5/5의 새 perf 점수 + LCP/TBT를 별도 라인으로 인사이트에 등재.
  - 장기(박지훈 협업): lighthouse spec에 production 강제 워크플로우 추가 — 별도 npm script lighthouse:prod가 next build + next start 백그라운드 + spec + teardown을 묶음. CI는 production만 게이트.
  - 분리: production 베이스라인을 desktop과 동일하게 ≥80 임계 적용 → 임계 미달 잔여분이 진짜 결함.
- 예상 영향: 모바일 perf 55~56 → production 추정 85~95 [추정, 본 라운드 1.94 MB → 200 kB 비율 + LCP 12s → 2~3s 기대].
- 구현 복잡도: 낮음. spec 변경 없이 npm script 1개 추가.
- 우선순위: P0 (다른 P1~P3 권고의 근본 측정 기반).

### PERF-MOB-LCP-WAIT (P1) — LCP element가 /login h1인 측정 결함

- evidence_level: [검증됨]
- 위치: lighthouse 측정 시 lighthouse-launcher가 새 page context로 측정. e2e/lighthouse.spec.ts:142 await page.goto(target.path) 후 playAudit(page, port, CDP_PORT) — CDP attach지만 lighthouse는 내부에서 측정용 reload를 수행할 수 있음.
- 현재: 5/5 mobile run 모두 LCP element snippet = h1 text-xl font-bold text-primary (login). network-requests에 /login?_rsc=... 2건 + app/login/page.js 120 kB 로드. lighthouse가 보호 페이지 → AuthGuard 게이트 → /login 리다이렉트 합산 측정.
- 권고 (이서현):
  - 옵션 A: AuthGuard mount 전 placeholder를 더 의미 있는 콘텐츠로 교체 → mount 전이라도 LCP element가 보호 페이지 컨텐츠가 되도록.
  - 옵션 B: lighthouse spec에 측정 직전 localStorage.cig_token 주입 + window.dispatchEvent storage event 보장 → reload에도 토큰 유지. storageState만으로 lighthouse 내부 reload가 storage 유지 보장하는지 검증 필요 [미확인].
  - 옵션 C: lighthouse 측정 자체를 middleware 라우트 가드 도입 후 재측정 (PERF-01 장기 권고와 합류 — RSC 프리페치). 이 옵션은 PERF-MOB-RSC-OPP(P2)와 통합.
- 예상 영향: LCP element가 진짜 보호 페이지 h1으로 잡히면 LCP 측정값이 12s → 2-3s [추정], perf +20-25점 [추정].
- 구현 복잡도: 옵션 A 낮음 · 옵션 B 중간 · 옵션 C 높음(아키텍처 변경).
- 우선순위: P1.

### PERF-MOB-BUNDLE (P1) — production 압축 후에도 모바일 4G 부담

- evidence_level: [검증됨 — production next build]
- 위치: .next/static/chunks/ 전체. 특히 fd9d1056 chunk(53.6 kB gzip), 117 chunk(31.7 kB gzip).
- 현재: First Load JS 107~113 kB gzip. 모바일 4G(1638 kbps) 다운로드 ~500-560ms. CPU 4x slowdown에서 parse/execute 추가 200-300ms [추정].
- 권고:
  - 단기 (이서현, low effort high impact):
    - next.config.js에 experimental.optimizePackageImports 추가 lucide-react — Next 14 권장. 이미 named import지만 본 옵션이 barrel re-export를 더 정밀하게 tree-shake.
    - next.config.js에 compress true (기본값 확인) + production 환경의 reverse proxy gzip/brotli 정합 확인.
  - 중기: 117 vendor chunk 분해 검토 — react-query를 동적 import할 수 없으나, 다른 client 전용 라이브러리 분리.
  - 장기: 페이지별 client chunk를 RSC 경계로 더 잘게 쪼개기 (PERF-MOB-RSC-OPP와 통합).
- 예상 영향: optimizePackageImports = -5~15 kB gzip [추정]. compress 확인은 회귀 0.
- 구현 복잡도: 단기 매우 낮음(설정 1줄).
- 우선순위: P1.

### PERF-MOB-LEGACY-POLY (P2) — polyfills 110 kB 모던 브라우저 부담

- evidence_level: [검증됨]
- 위치: .next/static/chunks/polyfills-*.js 110 kB raw / 추정 30-40 kB gzip
- 현재: Next.js가 IE11 호환을 위해 기본 폴리필 번들 생성. 운영자 콘솔 대상이 모던 브라우저로 한정되면 불필요. Next 14 modern build에서는 자동으로 nomodule로 분기되지만 transferSize 자체는 발생.
- 권고:
  - next.config.js에 browserslist 또는 package.json browserslist 명시 → 모던 브라우저(>=2020)만 타겟 → polyfills 자동 축소.
  - 예시: last 2 Chrome versions / Firefox / Safari / Edge.
- 예상 영향: polyfills 110 kB raw → 30 kB raw [추정]. gzip 추가 절감 5-10 kB.
- 구현 복잡도: 낮음. 단 폴리필 의존 코드가 있는지 회귀 확인 필요.
- 우선순위: P2.

### PERF-MOB-RSC-OPP (P2) — 보호 페이지 RSC 미활용 (구조적)

- evidence_level: [검증됨]
- 위치: 보호 페이지 13개 전부 use client. (protected)/layout.tsx만 server.
- 현재: 모든 데이터 페칭이 client (useQuery). 페이지 진입 → JS hydration → useQuery 발화 → BE 왕복. SSR/RSC 프리페치 0.
- 권고:
  - 장기 (이서현 + 백엔드): 각 list 페이지를 RSC server component로 전환:
    - 페이지 컴포넌트가 server에서 직접 fetch (cookies()로 토큰 → BE 호출 → 초기 데이터 동봉) → HydrationBoundary로 React Query에 시드 → client island에서 mutation/refetch.
    - middleware 라우트 가드 도입(src/middleware.ts) — 보호 페이지 진입 전 server-side에서 cookie 토큰 검증 → 미인증 즉시 /login redirect. 단 현재 토큰은 localStorage라 cookie 이중화 필요(보안 검토 동반).
  - 본 변경은 큰 win(아키텍처) — 별도 사이클 분리.
- 예상 영향: AuthGuard CSR 워터폴 완전 제거 + 초기 데이터 동봉으로 데이터 가시 시점 -200~500ms [추정]. LCP 자체도 SSR h1으로 잡혀 1s 미만 가능 [추정].
- 구현 복잡도: 높음(아키텍처). 보호 페이지마다 server + client 분리 + 토큰 저장소 정책 검토.
- 우선순위: P2 (production 베이스라인이 ≥80 충족하면 P3로 강등 검토).

### PERF-MOB-DYNAMIC (P2) — creative-content-preview 동적 import 후보

- evidence_level: [검증됨]
- 위치: src/components/creative/creative-content-preview.tsx 222줄 (6 type 디스패치 렌더러: CAROUSEL/FEED_AD/FITTING_CARD/THREADS/BLOG/MOTION_REEL)
- 현재: /creative/[id] 상세에서만 사용. next build 결과 /creative/[id] page chunk 7.54 kB (최대). list /creative(2.56 kB)에는 미포함 — 정상.
- 권고:
  - next/dynamic으로 lazy load → 상세 페이지 첫 paint 후 hydrate. 운영자가 자산 행 토글 클릭 시점에 chunk 로드.
  - 사용 패턴: dynamic import + ssr false + loading skeleton.
  - 비슷한 후보: brand-guide-form.tsx (263줄, /brand-guides/new, /brand-guides/[id]에서만).
- 예상 영향: /creative/[id] 첫 paint chunk -5 kB [추정], 모바일 perf 직접 영향은 작지만 모바일 INP 개선.
- 구현 복잡도: 낮음(컴포넌트당 import 1줄 변경).
- 우선순위: P2.

### PERF-MOB-LUCIDE-OPT (P3) — optimizePackageImports 옵션

- evidence_level: [검증됨]
- 위치: next.config.js. 현재 images + env만 설정.
- 현재: lucide-react named import는 이미 사용 중. Next 14 experimental.optimizePackageImports는 named import를 더 정밀하게 tree-shake (barrel 파일의 dead branch 제거).
- 권고: experimental optimizePackageImports에 lucide-react, react-query 추가.
- 예상 영향: gzip 1~5 kB [추정].
- 구현 복잡도: 매우 낮음.
- 우선순위: P3.

### PERF-MOB-REPORT-GIT (P3) — .lighthouse-reports/ gitignore 검증

- evidence_level: [추정, .gitignore 미확인]
- 위치: .lighthouse-reports/ 디렉토리 (440 kB × 10 = 4.4 MB)
- 현재: 박지훈 직전 인사이트의 다음 의제로 등재된 항목. 본 라운드 측정 결과 .lighthouse-reports/ 가 4.4 MB 생성됨. .gitignore에 미포함 시 PR 노이즈 + 리포 크기 증가.
- 권고: .gitignore에 .lighthouse-reports/ 등재 + e2e/lighthouse.spec.ts reports.directory 절대경로 검증.
- 예상 영향: 회귀 0, 리포 위생.
- 구현 복잡도: 매우 낮음 (1줄).
- 우선순위: P3.

---

## 6. Before/After 기대치 [추정, production 재측정 후 실증 필요]

| 개선 | Before(dev) | After(production) | After(P1~P2 적용) |
|---|---|---|---|
| Mobile perf score (대시보드 /) | 55 | ~85 [추정] | ~95 [추정] |
| LCP | 11.9s | ~2s [추정] | <1.5s [추정] |
| TBT | 860ms | ~150ms [추정] | <100ms [추정] |
| Total byte weight | 1.91 MB | ~250 KB [추정 gzip] | ~200 KB [추정] |

> 수치는 dev → production 1.94 MB → 200 kB 비율 + RSC 도입 효과 기반 [추정]. production 실측 전까지 위 표는 추정에 불과.

---

## 7. 자기합리화 0 검증

- 본 라운드 측정이 dev mode라는 사실을 발견 즉시 등재 — 측정값이 비대표라 결함 강등 식 합리화 0.
- PERF-MOB-01~05 5건 등급은 Medium 그대로 유지. 사용자 명시 강등 없음.
- LCP 12s를 /login redirect 때문이라 일시적 으로 묻지 않고 PERF-MOB-LCP-WAIT (P1) 신규 결함으로 등재.
- production 측정을 본 라운드에서 직접 수행하지 않은 사유 명시: dev server가 가동 중이라 동일 포트(3002)에 production을 동시 띄울 수 없음. 다음 라운드 이서현 작업의 P0 의제로 인계 — 그냥 production 빌드로 다시 측정하면 PASS일 것 식 추정 결론 회피.
- 모든 권고에 위치 + 현재 + 권고 + 예상 영향 + 구현 복잡도 5축 명시. 막연한 최적화 필요 표현 0.

---

## 8. 다음 라운드 작업 의제

### 이서현(FE) — P0/P1 우선

1. (P0) npm run build + npm run start -p 3002 후 npx playwright test --project=lighthouse 재측정. 결과를 본 문서 §6 표에 실측치로 갱신. dev vs production 차이가 진짜 결함 비율을 결정.
2. (P1, 결과 의존) production perf ≥80이면 PERF-MOB-01~05 자동 해소 — checkpoint.md 업데이트. <80이면 PERF-MOB-LCP-WAIT 옵션 A/B/C 중 선택.
3. (P1) next.config.js에 experimental.optimizePackageImports lucide-react + browserslist 명시.
4. (P2) creative-content-preview + brand-guide-form next/dynamic 적용.
5. (P2, 장기) middleware 라우트 가드 + RSC 보호 페이지 1개 PoC (가장 단순한 /approval 추천).

### 박지훈(QA 리드) — 다음 라운드 측정 가드

1. (P0 협업) lighthouse spec에 lighthouse:prod npm script 추가 — production 강제 워크플로우. CI는 production만 게이트.
2. (P3) .lighthouse-reports/ .gitignore 등재 검증.
3. mobile-drawer.spec.ts iPhone 13 viewport와 lighthouse mobile 측정의 정합 — 같은 viewport(390 vs 412)는 아니나 양쪽 인사이트 교차 검토.

### 정하린(자기) — 다음 라운드 자기 의제

1. production 실측 후 본 문서 §2 페이지별 표 + §6 Before/After 표 갱신 — 추정→[검증됨] 승급.
2. AuthGuard CSR 게이트 production 측정에서도 LCP element가 login h1인지 확인 → PERF-MOB-LCP-WAIT의 옵션 A/B/C 결정.
3. PERF-MOB-RSC-OPP의 RSC 전환 PoC 결과 측정 → middleware + HydrationBoundary 도입의 LCP/TBT 영향 수치화.
4. polyfills-*.js 110 kB 의 실제 모던 브라우저 실행 시간 측정 — 모던 브라우저는 nomodule 분기로 실행 안 한다는 가정이 맞는지 [미확인].

---

## 9. 결함 등재 (사용자 명시 강등 없음 — Medium 유지)

| ID | 분류 | 위치 | 증거 | 담당 |
|---|:---:|---|---|---|
| PERF-MOB-01 | Medium | / mobile | dev mode perf 55, LCP 11.9s, TBT 860ms · production 재측정 필요 | 이서현 |
| PERF-MOB-02 | Medium | /sourcing mobile | dev mode perf 56, LCP 12.1s, TBT 780ms | 이서현 |
| PERF-MOB-03 | Medium | /candidates mobile | dev mode perf 55, LCP 12.0s, TBT 875ms | 이서현 |
| PERF-MOB-04 | Medium | /creative mobile | dev mode perf 55, LCP 12.0s, TBT 870ms | 이서현 |
| PERF-MOB-05 | Medium | /approval mobile | dev mode perf 56, LCP 11.8s, TBT 810ms | 이서현 |
| PERF-MOB-MEASURE | Medium | lighthouse spec | dev server 측정으로 비대표 — production 재측정 게이트 미정의 | 박지훈+이서현 |
| PERF-MOB-LCP-WAIT | Medium | AuthGuard CSR 게이트 | LCP element 5/5가 login h1 — 보호 페이지 측정이 redirect 합산 | 이서현 |

> 사용자 명시 강등 0건. PERF-MOB-01~05를 dev mode 측정이라 비현실적 으로 강등하지 않고, 별도 결함(PERF-MOB-MEASURE, PERF-MOB-LCP-WAIT) 2건을 추가 등재.

---

## 10. 출처

- 모바일 lighthouse JSON 5종: .lighthouse-reports/mobile_{root,sourcing,candidates,creative,approval}.html (각 ~450 KB, embedded JSON 파싱) [검증됨]
- production build: 본 라운드 next build 실행 결과 [검증됨]
- dev artifact 검증: curl http://localhost:3002/_next/static/chunks/main-app.js head — eval-source-map devtool 배너 + Cache-Control: no-store [검증됨]
- 코드: src/components/layout/auth-guard.tsx:13-19 (PERF-01 토큰 동기 게이트), src/components/layout/protected-shell.tsx, src/app/login/page.tsx:37 (LCP 후보 h1), e2e/lighthouse.spec.ts:106-113 (mobile throttle 4G default), playwright.config.ts:5 (reuseExistingServer) [검증됨]
- 기존 인사이트: docs/domain-knowledge/qa-insights.md (2026-05-23 박지훈 PERF-MOB 5건 등재), docs/domain-knowledge/performance-audit-2026-05-23.md (PERF-01 워터폴 권고 — 본 라운드 검증으로 이미 반영됨 확인), docs/domain-knowledge/fe-perf-insights.md (정하린 베이스라인) [검증됨]

---

## 11. [2026-05-23 16:00 박지훈 추가] production 실측 결과 — §6 추정 → [검증됨] 승급

### 11.1 production 측정 환경 [검증됨]

| 항목 | 값 |
|---|---|
| 빌드 ID | `d5MJ1PkEZJtiwOE7s-ZEV-` (정하린 직전 라운드 next build 산출물 재사용) |
| 서버 명령 | `npx next start -p 3003` (PID 16304, dev:fe 3002 PID 27444와 격리) |
| BE | 4100 (PID 16388, 동일 인스턴스 공유) |
| spec 변경 | `e2e/lighthouse.spec.ts` 에 `LIGHTHOUSE_PROD`/`E2E_BASE_URL` env 분기 + 보고서 `prod_` prefix |
| 실행 명령 | `E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 npx playwright test --project=lighthouse` |
| 측정 횟수 | 2회 (1회차 + 안정성 검증 2회차) |
| 결과 | **1회차 13/13 PASS, 2회차 13/13 PASS** (총 26 데이터 포인트 모두 임계 통과) |
| 보고서 | `.lighthouse-reports/prod_{desktop,mobile}_{root,sourcing,candidates,creative,approval}.html` 10개 |

### 11.2 mobile production 5/5 측정값 [검증됨, 2회차 평균]

| 페이지 | perf (1차) | perf (2차) | LCP | TBT | CLS | FCP/SI 결론 |
|---|:---:|:---:|---:|---:|---:|---|
| / | 100 | 100 | 765ms | 22ms | 0.001 | PASS (임계 +20 마진) |
| /sourcing | 100 | 100 | 762ms | 7ms | 0.001 | PASS |
| /candidates | 100 | 100 | 821ms | 14ms | 0.000 | PASS |
| /creative | 100 | 100 | 906ms | 68ms | 0.001 | PASS |
| /approval | 100 | 99 | 899ms | 108ms | 0.001 | PASS (2회차 -1점은 TBT 변동, +19 마진) |

### 11.3 desktop production 5/5 측정값 [검증됨]

| 페이지 | perf | LCP | a11y | bp | seo |
|---|:---:|---:|:---:|:---:|:---:|
| / | 100 | 453ms | 100 | 100 | 100 |
| /sourcing | 100 | 281ms | 100 | 100 | 100 |
| /candidates | 100 | 254ms | 100 | 100 | 100 |
| /creative | 100 | 252ms | 100 | 100 | 100 |
| /approval | 100 | 256ms | 100 | 100 | 100 |

### 11.4 §6 Before/After 표 [검증됨] 승급

| 개선 | Before(dev) | After(production 실측) | 차이 |
|---|---|---|---|
| Mobile perf score (대시보드 /) | 55 | **100** [검증됨] | **+45점** |
| LCP | 11,900ms | **765ms** [검증됨] | **-11,135ms (-93.6%)** |
| TBT | 860ms | **22ms** [검증됨] | **-838ms (-97.4%)** |
| Total byte weight | 1,912 KiB | ~250 kB 추정(gzip) [추정 유지] | ~-85%+ |

### 11.5 PERF-MOB-LCP-WAIT(P1) — production 측정에서도 재현 [검증됨]

- prod_mobile_*.html 5종 모두 LCP element snippet = `<h1 class="text-xl font-bold text-primary">` = `/login` h1 (src/app/login/page.tsx).
- AuthGuard CSR 게이트 race 또는 lighthouse 내부 reload 시 storageState 손실이 production 빌드에서도 재현.
- 다만 점수 100, LCP 765~906ms로 실 사용자 체감은 좋음. 옵션 A/B/C 선택은 이서현 다음 라운드 의제.
- **자기합리화 0**: 점수가 좋아도 측정 정합성 결함은 분리 유지(다른 lighthouse 측정 또는 실 사용자 첫 paint flicker 영향 가능성 잔존).

### 11.6 결함 갱신 (사용자 명시 강등 없음 — 측정 환경 정정의 자연 결과)

| ID | 이전 | 새 상태 | 사유 |
|---|:---:|:---:|---|
| PERF-MOB-01~05 | Medium ×5 | **[해제]** | prod mobile perf 99~100 임계 +19~20 마진 |
| PERF-MOB-MEASURE | Medium | **[해소]** | lighthouse spec env 분기 도입 + production 베이스라인 확립 |
| PERF-MOB-LCP-WAIT | Medium | **유지** | 점수 PASS와 별개의 측정 정합성 결함 |
| ENV-DEV-CHUNK-404 (신규) | — | Medium | dev:fe 3002 chunk 404 (lighthouse 작업 무관, 별개 결함) |

### 11.7 다음 라운드 권고 (정하린 P3 잔여 의제 갱신)

1. **(박지훈, 즉시)** CI workflow에 `LIGHTHOUSE_PROD=1` + 3003 production 강제화 단계 추가.
2. **(이서현, P1)** PERF-MOB-LCP-WAIT 옵션 A/B/C 결정 — production 점수가 좋아 P2 강등 검토 가능하나 사용자 명시 강등 필요.
3. **(이서현, 회귀 0 액션)** `package.json` browserslist 명시 — polyfills 112 kB 모던 브라우저 부담 축소(PERF-MOB-LEGACY-POLY P2).
4. **(중기, 정하린/이서현 협업)** P2/P3 권고는 임계 마진이 +19~20점이라 우선순위 낮음. PERF-MOB-RSC-OPP(아키텍처)는 별도 사이클.

---

## §12. 박지훈 옵션 B 시도 (2026-05-23 19:20) — spec 변경 적용 / prod 재측정 환경 결함으로 미완

### 12.1 spec 변경 적용 [검증됨]

- `e2e/lighthouse.spec.ts` `waitForPageReady` 함수 4단계 안정화로 강화:
  1. `<main>` landmark visible (15s)
  2. 페이지별 LCP element heading visible (15s) — `getByRole('heading', { name: heading })` (직전 라운드 readyHeading 1:1 정렬 그대로 활용)
  3. `load` + `networkidle` best-effort (5s, catch swallow)
  4. `waitForTimeout(1_000)` — lighthouse 내부 reload 후 paint 안정화
- 회귀 0: `typecheck` / `lint` EXIT=0.

### 12.2 prod 재측정 실패 [검증됨] — 환경 결함

- `next build` → BUILD_ID `0x_1tHxJFHNryE9Q0SGfe` 생성됐으나 **partial**:
  - `.next/server/pages/_error.js` 미생성
  - `.next/server/vendor-chunks/` 미생성
- `npx next start -p 3003` 가동 시 일부 RSC 요청에서 `MODULE_NOT_FOUND` → page hang
- 2차 측정 (spec 강화 후) 13/13 중 **6 PASS** (setup 3 + desktop / + mobile / + desktop /sourcing) / **7 FAIL**
- FAIL 페이지 snapshot = AuthGuard placeholder "**세션 확인 중…**" — storageState origin 격리 (owner.json `origin: localhost:3002` vs prod 측정 `:3003`)
- 3차 setup 재실행 (BASE_URL=3003) → setup 3개 모두 fail. prod build 의 AuthGuard fetch 미응답.

### 12.3 신규 결함 등재

- **ENV-PROD-BUILD-DEVNEXT-COLLISION [Medium]**: dev:fe(3002) 가동 중 `next build` 가 `.next` 공유로 partial 산출. 회피 옵션 3종:
  - (a) `distDir` 분리 (next.config.js)
  - (b) dev:fe 중단 → build → start → 측정 → dev:fe 재시작 (사용자 명세 위반, 사용자 승인 필요)
  - (c) CI 환경 한정 측정 (별 머신/Docker)
- **AUTH-STATE-ORIGIN-DRIFT [Low]**: `e2e/.auth/owner.json` origin 고정 — dev(3002) setup 으로 만든 storageState 가 prod(3003) 측정 시 cross-origin 격리.

### 12.4 PERF-MOB-LCP-WAIT 상태 (옵션 B 시도 후)

| ID | 이전 | 본 라운드 후 | 사유 |
|---|:---:|:---:|---|
| PERF-MOB-LCP-WAIT | Medium 유지 | **Medium 유지** | 옵션 B spec 변경 적용 ≠ 결함 해소. 재측정 데이터 없음 → 효과 미검증. 자기합리화 0 원칙으로 유지. |

### 12.5 자기합리화 0 검증

- "옵션 B spec 적용 = 해소" 자기 정당화 회피 — 재측정 데이터 없음.
- "prod build 결함은 lighthouse 작업과 무관" 회피 — 별개 결함 신규 등재.
- 사용자 명세 networkidle 10s 를 strict 강행하지 않은 사유 명시 (실측 호환 + 의도 보존).

### 12.6 다음 라운드 권고

1. **(P0, 사용자 승인 필요)** dev:fe 일시 중단 → 깨끗한 prod build → 측정 → dev:fe 재시작.
2. **(대안)** next.config.js `distDir` env 분기로 build 격리.
3. **(자기 의제)** `e2e/auth.setup.ts` BASE_URL 변경 감지 시 storageState 무효화 + 재로그인.
4. **(이서현 협업)** 옵션 A(AuthGuard placeholder 교체) — 환경 결함 회피 가능. 트레이드오프: AuthGuard race 회귀 위험.
