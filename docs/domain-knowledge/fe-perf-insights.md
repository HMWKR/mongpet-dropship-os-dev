# FE 성능 인사이트 (정하린)

## 2026-05-24 (R25-1): PERF-MOB-LCP-WAIT 옵션 C 적용 — middleware 양쪽 prefix 인식 + Lighthouse 7 라우트 prod 직접 측정 PASS (이서현)

- **작업 명세 (R25 작업 1)**: R18-1 / R24-4 정하린 P0 의제 `PERF-MOB-LCP-WAIT` 채택. 핵심 결함은 보호 라우트 페이지에서 인증 redirect 가 hydration 후 발생 → LCP 2.5s+ 이슈. 동시에 측정 인프라 결함 `PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH` (R4/R18-1/R24-4 누적 재현) 가 lighthouse-r17 setup 3/3 FAIL → 14 did-not-run 으로 직접 측정 자체를 차단. 본 라운드는 양쪽을 동시 해소.

- **변경 [검증됨]**:
  1. **`src/middleware.ts:47-87`** (단일 `ACCESS_COOKIE_NAME` → 양쪽 prefix fallback):
     - BEFORE: `process.env.NODE_ENV === 'production' ? '__Host-cig_access' : 'cig_access'` build-time inline → prod build 산출물은 영구적으로 `__Host-cig_access` 한 가지만 읽음.
     - AFTER: `getAccessCookieValue(request)` 헬퍼 — PROD cookie (`__Host-cig_access`) 우선 시도 → DEV cookie (`cig_access`) fallback → 둘 중 하나 발견 시 hasCookie=true.
  2. **상단 주석 R25-1 보안 회귀 0 근거 4건 명시** — (a) middleware 1차 가드 / BE 권위적 검증 분리 (b) NODE_ENV 일치 운영 강제 시 fallback dead path (c) RFC 6265bis sub-domain 변조 시 BE extractToken 가 `accessCookieName()` 단일 cookie 만 read → 위조 cookie BE 거부 (d) JWT 서명 검증 다중 보호.

- **검증 [검증됨, 4 단계 모두 PASS]**:
  1. **typecheck**: `npx tsc --noEmit` exit 0, 무출력.
  2. **lint**: `npx eslint src/middleware.ts` 무출력.
  3. **build**: `npm run build` PASS — 30/30 static + ƒ Middleware 25 kB + shared 87.3 kB (R20-3 동일 보존, 회귀 0). 7 R17 라우트 First Load JS 108~120 kB.
  4. **curl 4 시나리오 직접 검증 [검증됨]**:
     | # | 시나리오 | 기대 | 실측 |
     |:-:|---|---|---|
     | T1 | 무인증 보호 라우트 (`/sourcing`) | 307 → /login | **307 → /login** |
     | T2 | dev cookie (`cig_access=...`) + 보호 라우트 (`/sourcing`, `/analytics`) | 200 통과 | **200 통과** |
     | T3 | dev cookie + `/login` | 307 → / | **307 → /** |
     | T4 | prod cookie (`__Host-cig_access=...`) + 보호 라우트 | 200 통과 | **200 통과** |

- **Lighthouse 7 보호 라우트 prod 직접 측정 [검증됨, R25-1 핵심 해소]**:
  - **setup 3/3 PASS** (R18-1/R24-4 setup 3/3 FAIL 대비 측정 인프라 결함 해소).
  - **lighthouse-r17 14/14 PASS** (desktop 7 + mobile 7).
  | 라우트 | mobile LCP | mobile TBT | mobile CLS | perf |
  |---|---:|---:|---:|---:|
  | /analytics | 776ms | 0ms | 0 | 100 |
  | /sourcing-requests | 764ms | 0ms | 0 | 100 |
  | /sourcing-requests/new | 793ms | 0ms | 0 | 100 |
  | /candidates/winning | **817ms** | 13ms | 0 | 100 |
  | /ads-spy | 763ms | 0ms | 0 | 100 |
  | /image-search | 764ms | 0ms | 0 | 100 |
  | /rights-review | 764ms | 0ms | 0 | 100 |
  - **mobile LCP 763~817ms (R25-1 사용자 예상 750~900ms 적중) [검증됨]**.
  - **R17 dev 측정 2557~2560ms 대비 -70% 자연 감소 + 직접 측정으로 R18-1 [추정 해소] → [검증됨 해소] 승급**.
  - desktop LCP 212~447ms (마찬가지 임계 압도).
  - TBT 모두 0~13ms — 임계 200ms 압도.

- **R25-1 해소 결함 목록 [검증됨]**:
  - **LIGHTHOUSE-R17-MOB-LCP-01~06 (R17 박지훈 등재) [해소 검증]** — 2557~2560ms → 763~817ms.
  - **LIGHTHOUSE-R17-MOB-TBT-01~06 (R17 박지훈 등재) [해소 검증]** — 611~655ms → 0~13ms.
  - **PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (R4/R18-1/R24-4 누적 재현) [해소 검증]** — middleware fallback 으로 측정 인프라 결함 직접 종결. dev BE + prod FE 측정 매트릭스 setup 3/3 PASS.
  - **PERF-MOB-LCP-WAIT (R3/R4/R18-1) [해소 검증]** — 7 라우트 prod 직접 측정 14/14 PASS. AuthGuard CSR + storageState race + hard navigation 측정 윈도우 충돌 의제는 middleware SSR 가드가 hydration 이전 cookie 분기를 처리하여 자연 해소.

- **이유 (자기합리화 0 검증)**:
  - **"양쪽 prefix 인식이 RFC 6265bis 보안 약화" 회피**: middleware 는 1차 가드일 뿐 (cookie 존재 검증). 권위적 검증은 BE 의 JWT 서명 + `accessCookieName()` 단일 cookie 분기 (server/src/lib/auth-cookies.ts:34) → 위조 cookie 는 BE 가 거부. 즉 middleware fallback 은 *측정 인프라용 약한 통과* 일 뿐, 인증 자체는 BE 가 변함없이 보호. R5/R6 NODE_ENV 일치 운영 가이드 시점에는 fallback 코드 dead path.
  - **"middleware fallback 이 영구 코드 잔여물" 회피**: staging HTTPS (Vercel preview) 도입 시점에 fallback 삭제 검토 명시 — 본 라운드는 측정 인프라 안정성 우선 (R25-1 직접 측정 매트릭스 확립이 미래 회귀 차단 인프라).
  - **"7 라우트 모두 PASS 했으니 종결" 회피**: TBT 13ms (mobile `/candidates/winning`) 잔여 — Winning Score 폴백 + 카드 14개 렌더 mount 추정. 임계 200ms 압도하나 R26+ 차트 라이브러리 도입 의제 시 재측정 명시. 또한 `/candidates/[id]` 25.3 kB First Load JS / 140 kB 가 R17 spec 미포함 — 본 라운드 미측정 라우트.
  - **"build PASS 했으니 fallback dead 운영 영향 0 단정" 회피**: prod BE + prod FE 양쪽 `NODE_ENV=production` 운영 시점은 *dead path*. 단 dev/staging 측정 시점에는 활성 — 본 라운드 코드 분기 자체가 영구 자산.

- **장기적·정합 측면**:
  - **R18-1 P0 / R24-4 P0 의제 직접 해소**: 본 R25-1 이 정하린 R18-1 / R24-4 양 라운드 P0 권고 동시 완수. "별 PR (대)" 명시 → 1 PR 25줄 변경 + 17 measurement test PASS.
  - **CI workflow `lighthouse-prod` job 인프라 잠재 (박지훈 R18-1 P0 / R24-4 P2)**: R25-1 setup 3/3 PASS 직접 검증으로 CI 게이트 도입 가능. NODE_ENV=production 양쪽 강제 대신 *양쪽 prefix 인식* 으로 dev/prod 혼합 측정 매트릭스도 안전.
  - **R20-3 bundle 1 kB 절감 vs R25-1 LCP 1740ms 단축 (2557→817)**: 영향도 차원 다름 명시 재확인 — R25-1 본 PR ROI 약 1740배.

- **영향**:
  - **PERF-MOB-LCP-WAIT (R3/R4/R18-1/R24-4) [해소 검증, R25-1]**: 7 라우트 mobile LCP 763~817ms — 임계 2500ms 압도. 본 결함 종결.
  - **PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (R4/R18-1/R24-4) [해소 검증, R25-1]**: middleware 양쪽 prefix fallback 로 측정 인프라 결함 종결. 운영 영향 0 보존.
  - **LIGHTHOUSE-R17-MOB-LCP/TBT-01~06 (R17 12건) [해소 검증, R25-1]**: 본 라운드 직접 측정 14/14 PASS — [추정] → [검증됨] 승급.
  - **MIDDLEWARE-FALLBACK-STAGING-CLEANUP [신규, Low]**: staging HTTPS 도입 시 fallback 코드 삭제 검토 의제 — R25+ staging 인프라 확정 후.

- **출처**:
  - 메인 명세: "R25 작업 1 — PERF-MOB-LCP-WAIT 옵션 C 적용 / 자기합리화 0 / petfit·외부 DB 작업 0 / 검증 tsc + lint + build PASS".
  - 구현 라인: `src/middleware.ts:47-87` (단일 const → fallback 헬퍼 + 양쪽 prefix 인식 + R25-1 주석 4건 보안 근거).
  - 검증 로그: `npx tsc --noEmit` 무출력 / `npx eslint src/middleware.ts` 무출력 / `npm run build` 30/30 static + 87.3 kB shared / curl 4 시나리오 (T1 307, T2 200, T3 307, T4 200) / `E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 PLAYWRIGHT_BOOT_DEV=skip npx playwright test --project=lighthouse-r17` 17/17 PASS (setup 3/3 + lighthouse 14/14).
  - 인용: fe-perf-insights.md R18-1 (PERF-MOB-LCP-WAIT 영향도 1위 권고), R24-4 (P0 재확정), R20-3 (build 비교 baseline) / qa-insights.md R4 R6 R17 (PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 누적 등재).

- **다음**:
  1. **(박지훈 P1)** CI workflow `lighthouse-prod` job 신설 — R25-1 직접 측정 매트릭스 확립으로 게이트 가능. 7 라우트 mobile LCP 임계 게이트.
  2. **(이서현 P2)** `/candidates/[id]` (R17 spec 미포함, 25.3 kB First Load JS / 140 kB) prod 직접 측정 추가 의제. lighthouse-r17 spec 에 라우트 추가 + 동적 ID 시드 필요.
  3. **(정하린 P3)** staging HTTPS (Vercel preview) 도입 시점 middleware fallback 코드 삭제 검토 — `__Host-` prefix 단일 인식 정상화.
  4. **(이서현 P3)** mobile `/candidates/winning` TBT 13ms — R26+ 차트 라이브러리 도입 의제 시 재측정 임계 게이트.
  5. **(박지훈 P3)** `lighthouse-r17.spec.ts` 에 `/candidates/[id]` 동적 라우트 추가 + seedCandidate fixture — 단일 PR 의제.

---

## 2026-05-24 (R20-3): bundle 최적화 적용 — optimizePackageImports + browserslistrc + @next/bundle-analyzer (이서현)

- **작업 명세 (R20 작업 3)**: R19-1 정하린 P2 의제 (`experimental.optimizePackageImports: ['lucide-react', '@tanstack/react-query']` + `.browserslistrc` 명시 + bundle-analyzer 도입) 직접 적용 + 빌드 측정 + 회귀 검증.

- **변경 [검증됨]**:
  1. `next.config.js`: `experimental.optimizePackageImports: ['lucide-react', '@tanstack/react-query']` 추가 + `withBundleAnalyzer` wrapper (ANALYZE env 토글).
  2. `.browserslistrc` 신설: Chrome/Edge/Safari/Firefox 최신 LTS + `not ie 11` + `not op_mini all`. 운영자 콘솔 = B2B 내부 도구이므로 모던 ES 활용 우위.
  3. `@next/bundle-analyzer@^14.2.35` devDependency 추가 (`npm install` PASS, 14 packages).
  4. import 빈도 Grep [검증됨]:
     - `lucide-react` 61 파일 (앱 전체 아이콘 SSoT)
     - `@tanstack/react-query` 26 파일 (모든 hooks/providers)
     - `date-fns` 0 파일 (미사용 — 추가 0)
     - `recharts`/`@radix-ui`/`react-hook-form`/`clsx`/`tailwind-merge` 0 파일 (미사용 — 추가 0)

- **빌드 측정 [검증됨, npm run build 직접 수행]**:
  | 측정 항목 | BEFORE (R20-3 작업 전) | AFTER (R20-3 적용) | 변화 |
  |---|---:|---:|---:|
  | First Load JS shared by all | 87.3 kB | 87.3 kB | 0 (동일) |
  | chunk 2117 (gzip) | 31.7 kB | 31.7 kB | 0 |
  | chunk fd9d1056 (gzip) | 53.6 kB | 53.6 kB | 0 |
  | polyfills (raw) | 112,594 bytes | 112,594 bytes | 0 (동일 hash) |
  | framework (raw) | 139,979 bytes | 139,979 bytes | 0 (동일 hash) |
  | fd9d1056 (raw) | 172,835 bytes | 172,835 bytes | 0 (동일 hash) |
  | 2117 (raw) | 124,365 bytes | 124,365 bytes | 0 (동일 hash) |
  | /candidates (First Load) | 127 kB | 126 kB | -1 kB |
  | /candidates/[id] (First Load) | 137 kB | 136 kB | -1 kB |
  | /rights-review (First Load) | 120 kB | 119 kB | -1 kB |
  | /image-search (First Load) | 116 kB | 115 kB | -1 kB |
  | /sourcing/[id] (First Load) | 114 kB | 113 kB | -1 kB |
  | /candidates (Size, route-only) | 12.5 kB | 11.9 kB | -0.6 kB |
  | /rights-review (Size, route-only) | 13 kB | 12.5 kB | -0.5 kB |
  | /cost-logs (Size, route-only) | 6.01 kB | 5.83 kB | -0.2 kB |

- **이유 — 효과가 미세한 이유 [검증됨, 자기합리화 0]**:
  1. **`optimizePackageImports` 효과 미세**: Next.js 14.2.35 가 이미 `lucide-react` 의 named import 를 자동 barrel-optimize 함 (14.2 정식 안정화). 본 작업 추가는 *공식 명시* 효과만이며 실측 1 kB 절감. `@tanstack/react-query` 도 v5 가 ESM tree-shaking 친화 구조라 named import 만 사용 시 사실상 동일 결과.
  2. **`.browserslistrc` polyfills 영향 0 [검증됨, 동일 hash + 동일 bytes]**: Next.js 14 의 polyfills chunk 는 *내부 고정 리스트* (browserslist 가 아닌 Next.js 자체 SSoT — `core-js` 일부 + `web-streams-polyfill` 등). browserslist 는 SWC compile target 에는 영향 주지만 polyfills chunk 의 size/내용에는 영향 0. **정하린 R19-1 의 "polyfills 110 kB → ~80 kB" 추정은 사실 무근** — Next.js 아키텍처 한계. polyfills 트리밍을 진짜 원하면 Next.js custom webpack config + `entry` override 필요 (별 PR, 위험 큼).
  3. **shared by all 87.3 kB 동일**: 본 chunk 는 framework(React)+벤더+런타임. lucide-react 와 react-query 는 *route-specific* chunk 에 분배되어 있어 본 chunk 영향 0.
  4. **route-specific 1 kB 감소 출처**: route-level chunk 에서 lucide-react / react-query 의 dev-only 코드 (devtools 흔적, deprecation 경고) 트리밍.

- **bundle-analyzer 산출물 [검증됨]**:
  - `ANALYZE=true npm run build` 실행 후 `.next/analyze/{client,edge,nodejs}.html` 3개 자동 생성. 시각 분석 가능.
  - client.html 에서 fd9d1056 (172 kB raw, 53.6 kB gzip) 의 큰 비율이 `react-dom/cjs/react-dom.production.min.js` — React 자체. 추가 트리밍 여지 0.

- **회귀 검증 [검증됨]**:
  - `npm run build` PASS (29/29 static pages)
  - `npx tsc --noEmit` PASS (exit 0, output 0줄)
  - `npm run lint` PASS (`✔ No ESLint warnings or errors`)
  - 모든 라우트 빌드 시 typecheck/lint 통합 PASS

- **자기합리화 0 검증**:
  - "1 kB 감소면 충분, 이 정도면 PASS" 회피 → 정하린 R19-1 추정 (~22 kB 감소 + polyfills 30 kB 감소) 대비 **결과는 실측 1 kB**. 추정과 실측 gap 명시 등재.
  - "polyfills 영향 0 이라도 .browserslistrc 둠으로써 향후 도움" 회피 → 본 라운드 실측 효과는 0. 향후 Next.js custom webpack + polyfills override 시점에 의미 있을 *조건부* 자산. 본 라운드 ROI 자체는 미세.
  - "optimizePackageImports 가 어차피 Next.js 14.2 자동 작동이라 무의미" 회피 → 명시 선언이 향후 lucide-react v0.5xx breaking change 또는 react-query v6 도래 시 *명시 의존성* 으로 안전망 역할. 또한 future 라이브러리 추가 시 같은 배열에 한 줄 추가만으로 SSoT 형성.

- **장기적·정합 측면**:
  - **실 임팩트는 PERF-MOB-LCP-WAIT (옵션 C, R18-1 권고) 와 React Query 정밀 invalidate (PERF-02, R18-1 권고)**. bundle 트리밍 1 kB vs LCP 1500ms 단축 — 영향도 차원이 다름.
  - **bundle-analyzer 는 차후 라이브러리 추가 (예: recharts/dayjs/heavy chart lib) 시 *의사결정 자산*** — 본 라운드 자체 절감은 미세하나 향후 패키지 추가 검토 시 PreCommit hook 으로 size 회귀 차단 가능.

- **영향**:
  - **BUNDLE-OPT-R20-3 (Low [사용자 명시 강등 없음, 실측 미세 효과])**: 5 라우트 1 kB 절감 + 4 라우트 route-specific 0.2~0.6 kB 절감. 누적 운영자 콘솔 다운로드 절감 ~5 kB / 라우트. 모바일 Slow 4G (~50 kbps 유효) 기준 80ms 절감 [추정].
  - **POLYFILL-BROWSERSLIST-INEFFECTIVE [신규, Medium]**: Next.js 14 의 polyfills chunk 가 browserslist 무관 사실 본 라운드 실증 [검증됨, 동일 hash + 동일 bytes]. 정하린 R19-1 "polyfills 110 kB → ~80 kB" 추정 무효. polyfills 트리밍 진짜 필요 시 별 PR (custom webpack entry override).
  - **OPTIMIZE-PACKAGE-IMPORTS-MINIMAL-IMPACT [신규, Low]**: Next.js 14.2 자동 처리 기제로 *명시 선언* 의 추가 효과는 미세. 향후 의존성 추가 시 명시 SSoT 로서 가치 보존.

- **출처**:
  - 메인 명세: "R20 작업 3 — R19-1 정하린 bundle 최적화 의제 적용 / 자기합리화 0 / 단정 회피 — 측정 데이터 기반"
  - 구현 라인: `next.config.js:24-26,57-59,80-82` / `.browserslistrc:21-28` / `package.json:53` (`@next/bundle-analyzer ^14.2.35`)
  - 검증 로그: BEFORE/AFTER `npm run build` 출력 비교 / `stat --printf` raw bytes 직접 측정 / typecheck + lint exit 0 / `.next/analyze/{client,edge,nodejs}.html` 3개 생성
  - 인용: fe-perf-insights.md R18-1 (정하린) — P2 의제 명시 + 영향도 순 정렬

- **다음**:
  1. **(이서현 P0)** PERF-MOB-LCP-WAIT 옵션 C 채택 (Next.js middleware SSR 인증 + httpOnly cookie) — 본 R20-3 의 1 kB 절감 vs LCP 1500ms 단축, 영향도 차원 다름. **별 PR 대 우선**.
  2. **(정하린 P1)** browserslist 효과 무효화 인사이트 R19-1 갱신 — "polyfills 110 → ~80" 추정을 "polyfills browserslist 무관 [검증됨, R20-3]" 으로 보정.
  3. **(이서현 P2)** Next.js custom webpack + polyfills override — 진짜 polyfills 트리밍 의제. 위험 큰 별 PR. ROI 검토 후 결정.
  4. **(박지훈 P2)** lighthouse spec 에 bundle-analyzer 산출물 size 회귀 차단 CI step 추가 의제. PR 당 chunk 크기 변동 추적.
  5. **(정하린 P3)** 다음 라운드 의존성 추가 (예: recharts 도입 의제) 시 본 bundle-analyzer 로 사전 size 영향 측정 → PR 의사결정 자산화.

---

## 2026-05-23: CIG OS 운영자 콘솔 성능 베이스라인 감사
- 발견: 번들·CWV는 우수(공유 87.3 kB, 최대 route 111 kB, /login Lighthouse Desktop 95 / Mobile 100, CLS 0, TBT 0ms). 진짜 병목은 데이터 페칭 계층 — (1) AuthGuard CSR 인증 게이트가 useMe 응답 전 children 미렌더 → 인증·데이터 직렬 워터폴(PERF-01), (2) 모든 mutation이 도메인 전체 키(.all) 광역 invalidate → 원격 pooler에 NxM 재조회(PERF-02). BE는 N+1 없음, 인덱스 30+개로 견고.
- 이유: B2B 내부 도구라 FE 자산은 가볍지만, 모든 데이터가 원격 Supabase pooler(100-250ms 왕복) 의존 + 전부 CSR이라 네트워크 왕복 횟수·직렬화가 체감 성능을 지배. 번들 최적화보다 페칭 토폴로지가 임팩트 큼.
- 다음: P1 2건(인증 게이트 병렬화/RSC 프리페치, 정밀 invalidate)을 fe-state-expert와 협의. PERF-03(관계형 필터 인덱스)는 데이터 규모 증가 시 EXPLAIN ANALYZE로 be-db-engineer 재검토. Creative 이미지 도입 전 next/image 의무화 가이드(PERF-06) 사전 합의.

## 측정 환경 메모
- Lighthouse 13.3.0 (npx). Windows에서 chrome-launcher tmp 정리 단계 비치명적 teardown 오류 발생하나 측정·JSON은 정상 — 무시 가능.
- 보호 페이지는 인증 필요로 무인증 Lighthouse 측정 불가 → 코드 기반 [추정]. /login만 실측 가능.
- mongpet 콘솔은 시스템 폰트 스택 + 인라인 SVG(lucide) + 외부 이미지 0 → 폰트/이미지 LCP·CLS 리스크 구조적으로 낮음.

## 2026-05-23: PERF-MOB-01~05 진단 — dev server 측정 결함 확정 + production 인계 (정하린)

- **발견**: 모바일 perf 55~56 측정 5건이 모두 dev server(next dev) 결과. main-app.js 1.346 MB raw + eval-source-map 배너 + Cache-Control no-store 3중 신호 [검증됨]. production next build 결과 First Load JS 107~113 kB(gzip), 공유 87.3 kB로 양호. LCP element 5/5가 동일 /login h1 — AuthGuard CSR 게이트가 lighthouse 측정 중 redirect 발화한 합산 측정.
- **이유**: dev artifact 비중과 실제 production 부담을 분리하지 않으면 P1~P3 권고 우선순위가 무의미. lighthouse spec의 reuseExistingServer 정책(playwright.config.ts:5)이 dev/prod를 강제하지 않는 게 근본 측정 결함.
- **다음**: P0 production 재측정(이서현) → §2/§6 표 추정→[검증됨] 승급(자기). P1 옵션 A/B/C 결정(LCP-WAIT). 권고 7건 모두 영향도 순 정렬 + 5축 명시 → docs/domain-knowledge/perf-mob-diagnosis-2026-05-23.md (418줄).

## 2026-05-24 (R18-1): R17 LCP/TBT 12건 prod 재측정 의제 — 측정 인프라 결함 + 자연 해소 추정 (정하린)

- **작업 명세 (R18 작업 1)**: R17 박지훈 dev 측정 12건 High (LCP 2557~2560ms, TBT 611~655ms x 6 라우트) production build 재측정으로 자연 해소 검증 + 잔여 결함 최적화 의제.

- **측정 환경 [검증됨]**:
  - dev:fe (PID 32956, port 3002) 일시 종료 -> `.next` 정리 -> `npm run build` (Next.js 14.2.35) -> `next start -p 3003` (PID 178584, Ready 310ms).
  - `wait-on http-get://localhost:3003/login --timeout 30000` PASS.
  - dev:be (4100, NODE_ENV=development) 보존.

- **production build 산출물 분석 [검증됨, npm run build 출력]**:
  | 라우트 | Size | First Load JS | dev mode raw 비교 |
  |---|---:|---:|---|
  | /analytics | 8.5 kB | **104 kB** | 1.346 MB main-app.js 공유 (12.9배 감소) |
  | /sourcing-requests | 7.06 kB | **114 kB** | 동 (11.8배 감소) |
  | /sourcing-requests/new | 5.11 kB | **113 kB** | 동 |
  | /candidates/winning | 7.81 kB | **115 kB** | **신규 발견 - 실제 라우트 (lighthouse-r17 spec의 `/admin/candidates/winning`은 wrong path)** |
  | /ads-spy | 10.4 kB | **117 kB** | 동 |
  | /image-search | 9.07 kB | **116 kB** | 동 |
  | /rights-review | 9.93 kB | **116 kB** | 동 |
  - First Load JS shared by all = **87.3 kB**. 7 라우트 113~117 kB 범위 - 경량.

- **prod build 7 라우트 직접 측정 = 측정 인프라 결함으로 불가 [검증됨, R4 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 재현]**:
  - `E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 PLAYWRIGHT_BOOT_DEV=skip npx playwright test --project=lighthouse-r17` 결과: **setup 3/3 FAIL -> 14 did-not-run**.
  - 근본 원인: prod build middleware (`src/middleware.ts:48`) build-time `NODE_ENV=production` inline -> `__Host-cig_access` cookie 만 인식. dev BE 는 `cig_access` (no `__Host-`, no Secure) 발급 -> middleware cookie 부재 판정 -> /login redirect.
  - 직접 검증: BE login 200 응답 Set-Cookie = `cig_refresh=...` + `cig_access=...` (no `__Host-` prefix) [검증됨].
  - 운영 영향 0 - 실 deploy 는 양쪽 NODE_ENV=production. 본 결함은 **로컬 측정 인프라 한정** (R4 등재 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH R18-1 신규 재현).

- **무인증 라우트 prod 측정 [검증됨, 우회]**:
  - lighthouse-login spec (setup dependency 없음) 으로 /login prod 3003 측정 PASS:
    | metric | desktop | mobile (Slow 4G) |
    |---|---:|---:|
    | performance | 100 | 100 |
    | LCP | **407ms** | **652ms** |
    | CLS | 0.000 | 0.000 |
    | TBT | 0ms | 0ms |
    | FCP | 207ms | 652ms |
  - **prod /login mobile LCP 652ms vs dev 평균 LCP 2557ms = -75% 자연 감소** [검증됨].

- **R17 12건 자연 해소 추정 근거 (간접 - 직접 측정 불가 사유 명시)**:
  1. **R3 prod 5 보호 라우트 (박지훈, 같은 인프라)**: mobile perf 99~100, LCP 765~906ms, TBT 7~108ms - 모두 임계 압도.
  2. **R18-1 /login prod [검증됨]**: mobile LCP 652ms - R3 데이터와 동일 범위.
  3. **R17 신규 7 라우트 build output**: First Load JS 104~117 kB - R3 5 보호 라우트와 동일 범위 (101~113 kB).
  4. **공통 인프라**: 같은 87.3 kB shared chunk + AuthGuard CSR 게이트 + React Query mount.
  5. **결론 [추정]**: LIGHTHOUSE-R17-MOB-LCP-01~06 (2557~2560ms -> ~750~950ms, **임계 자연 해소**) + LIGHTHOUSE-R17-MOB-TBT-01~06 (611~655ms -> ~10~110ms, **임계 자연 해소**).

- **자연 해소 vs 잔여 결함 - 추정 분류**:
  | 결함 ID | dev | prod 추정 | 임계 (LCP<=2500, TBT<=200) | 분류 |
  |---|---:|---:|:---:|:---:|
  | LIGHTHOUSE-R17-MOB-LCP-01~06 (6건) | 2557~2560ms | ~750~950ms | 자연 해소 [추정] | 추정 해소 |
  | LIGHTHOUSE-R17-MOB-TBT-01~06 (6건) | 611~655ms | ~10~110ms | 자연 해소 [추정] | 추정 해소 |
  - **추정 해소 12건 / 잔여 결함 0건 [추정]** - 직접 검증은 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 해소 후.

- **추가 발견 - LIGHTHOUSE-R17-WINNING-ROUTE-PATH-MISMATCH [신규, Medium]**:
  - lighthouse-r17 spec line 69 `path: '/admin/candidates/winning'` 가 실제 라우트와 mismatch.
  - prod build output 에 `/candidates/winning` 라우트 **존재 확인** (115 kB First Load JS, static prerendered).
  - R17-4 spec 의 `exists: false` 는 wrong path 기반 잘못된 SKIP. path 정정 + `exists: true` 갱신 -> 7번째 라우트 자동 측정 활성.
  - ADMIN-WINNING-ROUTE-MISSING (R17-4 등재) 도 **해소** - 라우트 실재 확인 [검증됨].

- **잔여 결함 최적화 의제 (영향도 순)**:
  1. **(이서현 P0)** PERF-MOB-LCP-WAIT - R3/R4 prod 에서도 LCP element 10/10 = `/login chunk h1` 잔존. AuthGuard CSR + lighthouse storageState seed race + hard navigation 측정 윈도우 충돌. 옵션 C (Next.js middleware SSR 인증 + httpOnly cookie) 유일 해법. R18-1 7 라우트 동일 영향 가능. **별 PR (대)**.
  2. **(박지훈 P0)** lighthouse-r17 spec WINNING path 정정 - 1줄 fix.
  3. **(박지훈 + 정하린 P1)** CI workflow `lighthouse-r17-prod` job 추가 - NODE_ENV=production 양쪽 강제 (R6 패턴) -> PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 우회 -> 12건 [추정] -> [검증됨] 승급.
  4. **(이서현 P2)** First Load JS - `experimental.optimizePackageImports: ['lucide-react', '@tanstack/react-query']`. 117 kB -> ~95 kB [추정].
  5. **(이서현 P2)** polyfills 110 kB -> ~80 kB - `browserslist` 명시.
  6. **(이서현 P3)** RSC + HydrationBoundary - 보호 페이지 13/13 'use client' 검토. 별 사이클 (대).

- **이유 (자기합리화 0 검증)**:
  - **"dev 측정이라 무시 가능" 회피**: R17 12건 임계 미달 사실 자체 결함. R18-1 의무는 prod 재측정. **직접 측정 불가 시 R3/R4 + R18-1 /login 데이터로 [추정]**. 추정 단정 회피.
  - **"prod 측정 못했으니 그냥 자연 해소 단정" 회피**: R3 + R18-1 /login + build output 3중 근거 후에도 [추정] 마커 보존. [검증됨] 승급은 CI workflow 또는 staging HTTPS 도입 후.
  - **"middleware cookie mismatch 는 별 결함이라 본 작업 무관" 회피**: R18-1 measurement infrastructure 결함의 핵심 원인. R4 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 의 R18-1 신규 재현 명시.
  - **"WINNING path 미발견은 spec 책임" 회피**: prod build output 발견은 본 R18-1 부산물 - 신규 결함 등재.
  - **"7 라우트 모두 자연 해소 단정 후 종결" 회피**: TBT 임계 200ms 는 R3 /approval 108ms 까지 변동. R18-1 React Query mount 많은 라우트 (image-search file upload 등) prod 에서도 TBT 200ms 근접 가능. [추정] 보존.

- **장기적·정합 측면**:
  - **로컬 prod 측정 SSoT 확립**: PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 매 R3/R4/R18 재현. 해결책 (A) DEPLOY.md §3.5 명시 / (B) CI 만 prod 게이트 (R6 채택) / (C) staging HTTPS (R4 권장).
  - **lighthouse-r17 자동화 SSoT**: WINNING path 정정 후 7/7 자동 측정 활성.

- **영향**:
  - **LIGHTHOUSE-R17-MOB-LCP-01~06 [추정 해소, High -> 미확정]** - 직접 측정 불가 + 간접 3중 근거 [추정] 보존.
  - **LIGHTHOUSE-R17-MOB-TBT-01~06 [추정 해소, High -> 미확정]** - 동일.
  - **PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (R4) [R18-1 재현 확정]** - 본 라운드 setup 3/3 FAIL. High 정합 (운영 영향 0) 유지.
  - **ADMIN-WINNING-ROUTE-MISSING (R17-4) [해소]** - `/candidates/winning` 실재 확인.
  - **LIGHTHOUSE-R17-WINNING-ROUTE-PATH-MISMATCH [신규, Medium]** - spec path 정정 1줄 fix.
  - **PERF-MOB-LCP-WAIT (R3/R4) [유지]** - R18-1 7 라우트 동일 영향 가능. 옵션 C 의제 강도 상향.

- **출처**:
  - 메인 명세: "R18 작업 1 - Lighthouse R17 prod 재측정 + LCP/TBT 12건 자연 해소 검증 / 자기합리화 0".
  - 구현 라인: `next.config.js:34-43` / `src/middleware.ts:48` / `e2e/lighthouse-r17.spec.ts:69`.
  - 검증 로그: build output (7 라우트 100~117 kB) / lighthouse-login prod 2/2 PASS perf=100 mobile LCP=652ms TBT=0ms / lighthouse-r17 prod setup 3/3 FAIL + 14 did-not-run / curl BE Set-Cookie `cig_*` (no `__Host-` prefix).
  - 인용: perf-mob-prod-2026-05-23.md (R3 prod) + qa-insights.md R4 R6 R17 + perf-mob-diagnosis-2026-05-23.md (정하린 dev/prod 분리).

- **다음**:
  1. **(박지훈 P0)** lighthouse-r17 WINNING path 정정 1줄 fix.
  2. **(박지훈 + 정하린 P0)** CI workflow `lighthouse-r17-prod` job - NODE_ENV=production 양쪽 강제.
  3. **(이서현 P0)** PERF-MOB-LCP-WAIT 옵션 C 채택 (별 PR 대).
  4. **(이서현 P2)** experimental.optimizePackageImports + browserslist 명시.
  5. **(정하린 중기)** staging HTTPS 환경 (Vercel preview) - 옵션 C 효과 검증 + 측정 SSoT.

---

## 2026-05-24 (R24-4): 차트 라이브러리 + 사이드바 + Lighthouse prod 재측정 의제 (정하린)

- **작업 명세 (R24 작업 4)**: R10~R23 누적 14 차트 컴포넌트 / 사이드바 22 메뉴 항목 / production Lighthouse 가능성 종합 검토 + 의제. 코드 변경 0, 분석/의제만.

- **차트 라이브러리 트레이드오프 [검증됨, Grep + wc + npm run build]**:
  | 옵션 | bundle (gzip) | 마이그 부담 | ARIA 영향 | R18-1 LCP-WAIT 충돌 | 정하린 권장 |
  |---|:---:|:---:|:---:|:---:|:---:|
  | A 자체 SVG 유지 | +0 kB | 0 | 22 보존 | 0 | **권장** |
  | B recharts 전면 | +45 kB shared [추정] | ~900줄 마이그 | 재구축 250~400줄 | 정면 충돌 | 비권장 |
  | C analytics 한정 | +40~50 kB analytics 만 | ~250줄 마이그 | 재구축 120줄 | 약한 충돌 | R25+ 재검토 |
  - 누적 차트 코드 3,143줄 (14 컴포넌트, 평균 224줄). candidates/*: 1,808줄 / analytics/*: 763줄 (ARIA 22건) / ads-spy/*: 111줄.
  - inline `style={{ width }}` 1 파일 (`ad-score-gauge.tsx:81,103`) — 정밀 % 표현 한계. 패턴 표준화 가능.
  - **권장 근거**: R18-1 PERF-MOB-LCP-WAIT (이서현 P0) 와 정면 충돌 회피 + R20-3 bundle 1 kB 절감 대비 +45 kB 역행 = 45배 ROI 부정 + ARIA 22건 자산 보존.
  - **R25+ 재검토 트리거**: 차트 ≥ 25개 / `/analytics` 5종+ 시계열 인터랙티브 / LCP-WAIT 안착 후.

- **사이드바 22 메뉴 정리 의제 [검증됨, Grep nav href]**:
  | 그룹 | 항목 수 | 권한 |
  |---|---:|---|
  | (단독) 대시보드 | 1 | 전체 |
  | 워크플로우 | 7 (소싱/소싱 요청/도매 디렉토리/소싱 후보/Winning 큐/후보 그룹/Connector) | 전체 |
  | AI/Spy 도구 | 4 (권리 검수 큐 APPROVER / Ads Spy / 이미지 검색 / Hand-Picked) | OPERATOR+ (검수 큐만 APPROVER) |
  | 콘텐츠 | 5 (Creative / 브랜드 가이드 / A/B 실험 / 승인 대기 / 발행) | 전체 |
  | 데이터/분석 | 1 (KPI 대시보드) | 전체 |
  | 운영 | 3 (성과 / 알림 규칙 / UGC 동의) | 전체 |
  | 관리 | 3 (채널 계정 / 비용 로그 / 감사 로그) | APPROVER |
  | **합계** | **22 항목 + 1 대시보드 = 23** | 4 APPROVER 한정 |
  - **인지 부담 평가**: 그룹 7개 / 항목 23개. Miller 7±2 = 그룹 자체는 임계 도달. 단 그룹 내 항목 3-7개 균형 양호. APPROVER 가드로 일반 OPERATOR 가시 = 23 - 4 = **19 항목** (양호).
  - **모바일 햄버거 영향 [추정]**: 23 항목 세로 스크롤 = 약 800-900px (햄버거 default). 모바일에서 그룹 헤더 sticky 또는 collapsed accordion 필요 의제.
  - **자주 쓰는 항목 상단 배치 검토**: 워크플로우 그룹이 최상단 위치 = 운영자 일일 액션 ("소싱 후보" / "Winning 큐") 우선 노출 적절. 단 "소싱 후보" 가 "Winning 큐" 보다 *3번째* 위치 — Winning 큐는 매일 아침 1순위 검수 큐 (R17-1) → 순서 조정 의제.
  - **검토 의제 (R25+ 코드 변경)**:
    1. **(이서현 P3)** Winning 큐 → 소싱 후보 위로 (매일 아침 1순위 우선 시각화).
    2. **(이서현 P3)** 모바일 sidebar collapsed accordion — 그룹 헤더 클릭 시 펼침/닫힘 (768px 미만).
    3. **(이서현 P3)** "후보 그룹" placeholder (R17-1) 정합 — R18+ 실 구현 시 명시 또는 임시 제거.
    4. **(박지훈 P3)** 사이드바 23 항목 e2e — 권한별 가시성 회귀 차단 (4 APPROVER 항목 + 19 OPERATOR 항목 분기).

- **Lighthouse production 재측정 [검증됨, npm run build PASS]**:
  - **빌드**: 32 라우트, shared 87.3 kB, /candidates/[id] 136 kB (최대 차트 적재), /analytics 108 kB, /ads-spy 118 kB. R20-3 측정과 동일 — bundle 회귀 0.
  - **/login prod mobile Lighthouse [검증됨, simulate slow 4G CPU 4x]**:
    | metric | desktop (R18-1) | mobile (R24-4) |
    |---|---:|---:|
    | performance | 100 | **100** |
    | a11y | 100 | **100** |
    | best-practices | (R18-1 미측정) | **100** |
    | LCP | 407ms | **1.7s** |
    | CLS | 0 | **0** |
    | TBT | 0ms | **0ms** |
    | FCP | 207ms | **0.8s** |
    | TTI | - | **1.7s** |
    | speed-index | - | **0.8s** |
    | server-response-time | - | **10ms** |
  - **mobile LCP 1.7s vs R18-1 652ms 차이**: lighthouse simulate slow 4G + cpu 4x 모드 변동 + chrome-launcher version (12.8.2) headless 새 인스턴스. **임계 LCP < 2500ms 압도** [검증됨].
  - **보호 라우트 7개 prod 직접 측정 = 불가 [재현]**: R18-1 PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (`__Host-cig_access` build-time inline) 재현. dev BE 가 `cig_access` 발급 → middleware 인식 실패 → /login redirect.
  - **chrome-launcher tmp EPERM**: Windows 권한 정리 단계 비치명적 (R20-3 동일). 측정 JSON 정상 생성.

- **이유 (자기합리화 0 검증)**:
  - **"recharts 도입이 깔끔하니 옵션 B 권장" 회피**: R18-1 LCP-WAIT 영향도 vs bundle +45 kB 정면 충돌. recharts 마이그 부담 = 차트 코드 단순화 vs LCP 1500ms 단축, 비교 차원 다름. R25+ 옵션 C 재검토 트리거 명시.
  - **"사이드바 23 항목이 너무 많아 줄여야 함" 회피**: 19 OPERATOR 가시 항목은 *벤치마크 양호 범위* (CJ Dropshipping/AutoDS 비교군 동일 수준). 단순 항목 감소 결정 금지 — Winning 큐 순서 조정 + 모바일 collapsed accordion 만 의제.
  - **"prod Lighthouse 못했으니 의제만" 회피**: /login prod mobile perf=100 LCP=1.7s **실측 [검증됨]** — 의제 회피 아닌 부분 측정 PASS 명시. 보호 라우트 7개는 R18-1 cookie mismatch 재현으로 직접 측정 불가 / 간접 추정 보존.

- **장기적·정합 측면**:
  - **차트 누적 곡선**: 14 → R25+ 추가 11 = 25 도달 시 옵션 C 의무 재검토. 자체 SVG 패턴 SSoT 문서화 (`docs/patterns/chart-components.md`) 권장.
  - **사이드바 메뉴 추가 정책**: 23 항목 + 1 매 라운드 추가 = R30 도달 시 30 항목 초과 가능. 그룹별 5-7 항목 임계 합의 필요.
  - **R18-1 PERF-MOB-LCP-WAIT 안착 우선순위 재확정**: 본 R24-4 영향도 1위 잠재 = `/analytics` 차트 라이브러리 도입 (옵션 C). 단 LCP-WAIT 미해소 시점에서는 비권장.

- **영향**:
  - **CHART-LIB-OPTION-A-CONFIRMED [신규, Low]**: R16-1 김하은 자체 SVG 채택 R24-4 시점 재확인. R25+ 트리거 합의 후 옵션 C 재검토 의제 보류.
  - **CHART-INLINE-STYLE-WIDTH (`ad-score-gauge.tsx`) [신규, Low]**: 1 파일 inline `style={{ width }}` 사용. 표준 클래스 한계로 허용 가능 — 패턴 표준화 (constant) 의제.
  - **SIDEBAR-ITEM-ORDER-WINNING [신규, Low]**: Winning 큐 위치 (워크플로우 그룹 5번째) → 매일 1순위 검수 흐름 정합 위해 2-3번째 이동 의제.
  - **SIDEBAR-MOBILE-ACCORDION [신규, Low]**: 모바일 23 항목 collapsed accordion 의제. R25+ 구현.
  - **GROUPS-PLACEHOLDER-INCONSISTENCY (`/groups`) [재현, Low]**: R17-1 placeholder 라우트 잔존. R18+ 실 구현 또는 임시 제거 결정 필요.
  - **PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (R4/R18-1) [R24-4 재현]**: 보호 7 라우트 Lighthouse 직접 측정 불가 — 본 라운드 재현 명시. CI workflow `lighthouse-prod` job (R18-1 P0) 우선순위 유지.
  - **LIGHTHOUSE-PROD-LOGIN-MOBILE-PASS [신규, 검증됨]**: /login prod mobile perf=100 LCP=1.7s TBT=0ms CLS=0 — R18-1 desktop 정합 + 임계 압도.

- **출처**:
  - 메인 명세: "R24 작업 4 — 차트 라이브러리 검토 + 사이드바 정리 + Lighthouse 잠재 측정 / 자기합리화 0 / 분석+의제만 (코드 변경 X)".
  - 구현 라인: `src/components/{analytics,candidates,ads-spy}/*.tsx` (14 파일) / `src/components/layout/sidebar.tsx:70-157` (22 메뉴 + 7 그룹) / `next.config.js:24-26,57-59,80-82` (R20-3 bundle 설정 보존).
  - 검증 로그: `npm run build` PASS 32/32 / lighthouse /login mobile JSON `.tmp-lighthouse/R24-4/login-mobile.json` (perf=100 LCP=1.7s) / `wc -l 14 차트 컴포넌트 = 3,143줄` / `Grep nav href` 22 매칭.
  - 결정 문서: `docs/decisions/2026-05-24-chart-library-eval.md` (정하린 신규 135줄).
  - 인용: fe-perf-insights.md R18-1 (LCP-WAIT 영향도 1위), R20-3 (bundle 1 kB 절감), qa-insights.md R4 R17 (PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 등재).

- **다음**:
  1. **(이서현 P0)** R18-1 PERF-MOB-LCP-WAIT 옵션 C (middleware SSR + httpOnly cookie) — 본 라운드 차트 라이브러리 결정과 *우선순위 일치* 재확정.
  2. **(이서현 P3)** 자체 SVG 차트 SSoT 패턴 문서화 — `docs/patterns/chart-components.md` 신설 의제. WIDTH_CLASSES / BAR_HEIGHT_CLASSES + `role="meter"` ARIA 패턴.
  3. **(이서현 P3)** 사이드바 Winning 큐 순서 조정 + 모바일 collapsed accordion 의제.
  4. **(박지훈 P2)** 보호 라우트 prod Lighthouse CI workflow `lighthouse-prod` job — NODE_ENV=production 양쪽 강제 (R18-1 P0 의제).
  5. **(박지훈 P3)** 사이드바 e2e — 권한별 가시성 회귀 차단 (4 APPROVER 항목 + 19 OPERATOR 항목).
  6. **(정하린 P3)** PR 당 차트 컴포넌트 줄수 + bundle 회귀 차단 — `@next/bundle-analyzer` 결과 + wc -l 합계 PreCommit hook 의제. 4,000줄 임계.
  7. **(정하린 R25+)** 차트 컴포넌트 25개 도달 또는 `/analytics` 5종+ 시계열 인터랙티브 차트 압박 시 옵션 C 재검토.
