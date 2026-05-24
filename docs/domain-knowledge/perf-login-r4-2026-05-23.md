# /login Production Lighthouse 측정 R4 — 옵션 C Phase 3 정합 점검 (박지훈, 2026-05-23 23:35)

> 본 보고는 **PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT** 우회를 위해 무인증 진입 가능한 `/login` 페이지로 측정 범위를 한정한 결과다. 보호 페이지 측정은 localhost HTTP + `__Host-`/Secure cookie 표준 거부 한계로 본 환경에서 불가 (staging HTTPS 도입 의제).
> 마커: [검증됨] / [추정] / [미확인]

---

## 0. Executive Summary

| 항목 | 결과 |
|---|---|
| 측정 인프라 | dev:fe 3002 (PID 12916) + dev:be 4100 (PID 54176) 종료. `.next` 정리 + clean `npm run build` → BUILD_ID `3gyvN6XXTi72rjRqIXzEK`. prod FE `next start -p 3003` PID 760 + 임시 prod BE NODE_ENV=production PID 580. |
| 측정 PASS 율 | 2/2 PASS (20.4초) — desktop + mobile |
| Performance | 100 / 100 (desktop / mobile) — 임계 80 +20점 |
| Accessibility | 100 / 100 — 임계 90 +10점 |
| Best Practices | 96 / 96 — 임계 85 +11점 |
| SEO | 91 / 91 — 임계 80 +11점 |
| LCP | 296.5ms / 1070.2ms — 임계 2500ms 압도 (-2203/-1430 마진) |
| CLS | 0.000 / 0.000 — 임계 0.1 압도 |
| TBT | 0ms / 0ms — 임계 200ms 압도 |
| FCP | 215.0ms / 763.5ms |
| LCP element | `div.flex > div.w-full > div.mb-6 > h1.text-xl` nodeLabel "MongPet CIG OS" (양쪽 동일) |
| 옵션 C Phase 3 효과 검증 | **차원 분리**: 본 측정은 무인증 /login 정합 — 보호 페이지 LCP 정합 검증과 다른 차원. **staging HTTPS 필수** |
| 회귀 검증 | typecheck EXIT=0, lint:all 0 warnings/errors EXIT=0 |
| 결함 신규 등재 | 3건 — PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT (Medium) / PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH (High 정합) / UGC-CONSENTS-EXPIRE-RACE (Medium 정적 분석) |

---

## 1. Production 환경 정합 점검 4종 [검증됨]

### 1.1 middleware ↔ auth-cookies cookie name 매칭

| 파일 | 라인 | 코드 | 동작 |
|---|---:|---|---|
| `src/middleware.ts` | 47-48 | `const ACCESS_COOKIE_NAME = process.env.NODE_ENV === 'production' ? '__Host-cig_access' : 'cig_access'` | build 시점 inline — production build 는 `__Host-cig_access` 영구 고정 |
| `server/src/lib/auth-cookies.ts` | 33-35 | `function accessCookieName(): string { return process.env.NODE_ENV === 'production' ? ACCESS_COOKIE_NAME_PROD : ACCESS_COOKIE_NAME_DEV; }` | runtime 분기 — BE 부팅 시점 NODE_ENV 에 따라 결정 |

**정합 [검증됨]**: 양쪽 모두 NODE_ENV=production 일 때 `__Host-cig_access` 출력. R4 실측 BE Set-Cookie = `__Host-cig_access ... HttpOnly; Secure; SameSite=Strict; Path=/` [curl R4].

### 1.2 login response Set-Cookie 헤더 dev/prod 차이 [검증됨, curl 비교]

| 환경 | cookie 이름 | flags |
|---|---|---|
| dev (NODE_ENV 미설정) | `cig_access` / `cig_refresh` | `HttpOnly; SameSite=Strict; Path=/` — **Secure 없음** |
| prod (NODE_ENV=production) | `__Host-cig_access` / `__Host-cig_refresh` | `HttpOnly; Secure; SameSite=Strict; Path=/` |

curl R4 실측 raw 응답 (prod):
```
set-cookie: __Host-cig_refresh=...; Path=/; Expires=...; HttpOnly; Secure; SameSite=Strict
set-cookie: __Host-cig_access=...; Path=/; Expires=...; HttpOnly; Secure; SameSite=Strict
```

curl R4 실측 raw 응답 (dev):
```
set-cookie: cig_refresh=...; Path=/; Expires=...; HttpOnly; SameSite=Strict
set-cookie: cig_access=...; Path=/; Expires=...; HttpOnly; SameSite=Strict
```

### 1.3 JWT_SECRET fail-fast 정합

`server/src/index.ts:54-64` resolveJwtSecret:
- production + 미설정 또는 DEV_JWT_SECRET_FALLBACK 동일 → `server.log.fatal` + `process.exit(1)`
- 첫 spawn(env 미설정) → exit 1 즉시 발생 (`{"level":60,"msg":"JWT_SECRET 미설정 또는 기본값(dev fallback)입니다..."}`) [검증됨, .ci-logs/be-prod-4100-r4.log]
- 두 번째 spawn(JWT_SECRET=`qa-prod-temp-<32바이트hex>`) → 정상 부팅 [검증됨, BE PID 580 LISTENING]

### 1.4 CORS production 강제

`server/src/index.ts:42` DEFAULT_CORS_ORIGINS=`http://localhost:3002,http://localhost:3003`.
- production 부팅 시 CORS_ORIGINS env 명시 → buildCorsOriginChecker fail-fast 통과 → access-control-allow-origin 정상 응답.
- curl R4 응답 헤더: `access-control-allow-origin: http://localhost:3003 / access-control-allow-credentials: true` [검증됨].

**ENV-CORS-PROD-PORT 결함 해소 확인** [검증됨]: 이전 R3 의제였으나 .env.example 이미 다중 origin 반영 — 본 라운드 production BE 실측 작동.

---

## 2. PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 결함 [신규 등재, Medium 측정 인프라]

### 2.1 메커니즘 [검증됨 표준 + 실측]

1. production cookie 정책 (`auth-cookies.ts:59`) = `secure: process.env.NODE_ENV === 'production'` → production 부팅 BE 는 모든 cookie 에 `Secure` flag 부여.
2. `__Host-` prefix RFC 6265bis §4.1.3.2 정의: `Secure` 필수, `path=/`, `Domain` 미지정. 본 정책 정합.
3. 브라우저(Chromium / Playwright / Edge / Chrome) 표준 동작: HTTP 응답에 `Secure` cookie 포함 시 **저장 거부** [Chromium spec, MDN Cookie documentation].
4. cURL 은 표준 무관하게 헤더만 표시 — 따라서 R4 curl 실측은 cookie 발급 자체는 확인되나 **브라우저 컨텍스트에서 저장되지 않는다**.

### 2.2 영향

- **운영 영향 0** — 실 production deploy 는 HTTPS 이므로 정합 정상.
- **localhost 측정 인프라 한정** — Playwright setup 이 HTTP origin 에서 production BE 응답을 받으면 `__Host-cig_access` cookie 가 storageState 에 저장되지 않음 → 보호 페이지 인증 walk 불가 → 옵션 C 효과의 진짜 검증(보호 페이지 LCP 정합) 본 환경에서 **본질적 불가**.

### 2.3 우회 옵션 비교

| 옵션 | 변경 영역 | 사이클 크기 | 효과 | 부작용/위험 | 박지훈 권장 |
|---|---|:---:|---|---|:---:|
| **A. `COOKIE_SECURE` env override** | auth-cookies.ts:59 secure 분기에 env override 추가 | 소(1파일+3줄) | localhost HTTP production 측정 가능 | **보안 회귀 위험 ↑** — production env 에서 `COOKIE_SECURE=false` 우발 노출 시 HTTP 평문 토큰 노출. SEC-04 fail-fast 정합 약화 | **반대** |
| **B. staging HTTPS 배포 (Vercel preview)** | vercel.json + GitHub Actions workflow 추가 | 중(인프라 1 환경 신설) | 옵션 C 효과 진짜 검증 + 측정 SSoT 환경 확립 | Vercel 비용 ↑ (free tier 충분 가능) | **권장 ★** |
| **C. /login 등 비인증 페이지로 측정 한정** | 본 라운드 spec 신설 (lighthouse-login-r4.spec.ts) | 소(인프라 0) | 무인증 perf 회귀 가드 작동 | 보호 페이지 LCP 정합 검증 불가 | **단기 보완** (B 도입 전까지) |

**권장 흐름**: 단기 옵션 C (R4 적용 완료) → 중기 옵션 B (staging HTTPS) → 옵션 A 영구 회피.

---

## 3. PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 신규 결함 [High 정합]

### 3.1 재현 시나리오 [검증됨, R4]

1. `.next` 정리 후 `npm run build` → middleware NODE_ENV=production inline → `ACCESS_COOKIE_NAME = '__Host-cig_access'` 영구 고정 (build 시점 inline).
2. dev mode BE (NODE_ENV 미설정) 부팅 → 로그인 응답 = `cig_access` cookie 발급.
3. Playwright setup `E2E_BASE_URL=http://localhost:3003` 실행 → BE 로그인 호출 성공 → storageState 에 `cig_access` cookie 저장 (Secure 없음 → HTTP origin 저장 가능).
4. `/` 진입 시 middleware 가 `__Host-cig_access` 만 찾음 → 없음 → /login redirect.
5. setup 의 `expect(getByRole('heading', { name: '운영자 대시보드' }))` 단언 → /login 페이지 heading "MongPet CIG OS" 만 노출 → element not found → 3/3 FAIL [검증됨, test-results/auth.setup.ts-error-context.md].

### 3.2 영향

- **운영 영향 0** — 실 deploy 는 FE/BE 양쪽 모두 production 모드.
- **로컬 측정 인프라 정합** — production build FE 와 BE NODE_ENV 가 일치하지 않으면 인증 walk 본질 불가. NODE_ENV 일치 가이드라인 결함 = High.

### 3.3 가이드라인 의제 (P0)

- `docs/DEPLOY.md` 에 "측정 인프라 NODE_ENV 일치 필수" 섹션 신설:
  - production build FE 측정 시 BE 도 NODE_ENV=production 필수
  - dev FE 3002 측정 시 BE 도 dev mode 필수
- CI workflow `production-lighthouse` job 의 BE env 명시 (NODE_ENV=production + JWT_SECRET + CORS_ORIGINS)

---

## 4. /login Production Lighthouse 측정 결과 [검증됨]

### 4.1 측정 명령

```bash
# 1. 메인 환경 정리 (완료)
#    - dev:fe(3002) PID 12916, dev:be(4100) PID 54176 모두 종료
#    - .next 정리 + npm run build → BUILD_ID 3gyvN6XXTi72rjRqIXzEK

# 2. prod FE 가동
npx next start -p 3003 > .ci-logs/next-prod-3003-r4.log 2>&1 &
#   → PID 760, wait-on PASS 60s 내

# 3. prod BE 가동 (정합 점검용)
SECRET=$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')
NODE_ENV=production JWT_SECRET="qa-prod-$SECRET" CORS_ORIGINS="http://localhost:3003" npx tsx server/src/index.ts > .ci-logs/be-prod-4100-r5.log 2>&1 &
#   → PID 580, __Host-cig_access cookie 발급 [검증됨]

# 4. 신규 spec + project
#    - e2e/lighthouse-login-r4.spec.ts (무인증 /login 측정)
#    - playwright.config.ts 신규 project lighthouse-login (setup dep 없음, CDP 9223)

# 5. lighthouse 실행
E2E_BASE_URL=http://localhost:3003 LIGHTHOUSE_PROD=1 npx playwright test --project=lighthouse-login --reporter=line
#   → 2/2 PASS (20.4s)
#   → .lighthouse-reports/prod_login_{desktop,mobile}.html

# 6. 정리
powershell -Command "Stop-Process -Id 760 -Force"  # prod FE
powershell -Command "Stop-Process -Id 580 -Force"  # prod BE
# dev BE 4100 (PID 13904) 는 메인 책임 인계용으로 유지 (dev:fe 재기동 가능)
```

### 4.2 결과 표 [검증됨, lighthouse json 파싱]

| metric | desktop | mobile | 임계 | 마진 (desktop / mobile) |
|---|---:|---:|---:|---:|
| performance | 100 | 100 | 80 | +20 / +20 |
| accessibility | 100 | 100 | 90 | +10 / +10 |
| best-practices | 96 | 96 | 85 | +11 / +11 |
| SEO | 91 | 91 | 80 | +11 / +11 |
| LCP | 296.5ms | 1070.2ms | 2500ms | -2203ms / -1430ms |
| CLS | 0.000 | 0.000 | 0.1 | 압도 |
| TBT | 0ms | 0ms | 200ms | 압도 |
| FCP | 215.0ms | 763.5ms | - | - |
| Speed Index | 215.0ms | 763.5ms | - | - |
| Interactive | 296.5ms | 1070.2ms | - | - |

### 4.3 LCP element 분석 [검증됨]

- selector (양쪽): `div.flex > div.w-full > div.mb-6 > h1.text-xl`
- nodeLabel: "MongPet CIG OS"
- snippet: `<h1 class="text-xl font-bold text-primary"> MongPet CIG OS </h1>` (`src/app/login/page.tsx:37` 매칭)

**해석**: /login 페이지 자체의 h1 = LCP candidate 정합. 이전 R1-R3 보호 페이지 측정에서 같은 selector 가 LCP 였던 건 redirect/hard-nav 이슈 (LCP candidate 가 보호 페이지 콘텐츠 paint 전에 잡힘). 본 R4 는 /login 자체 측정이므로 같은 selector 라도 의미 다름 = **정합**.

### 4.4 옵션 C Phase 3 효과 검증 차원 분리

**중요 [자기합리화 0]**: 본 R4 측정은 옵션 C 효과의 진짜 검증과 **다른 차원**.
- 옵션 C 의 목표: 보호 페이지 LCP candidate 가 login chunk h1 (R2-R3 결함) → 보호 페이지 실제 콘텐츠 (h2 "운영자 대시보드" 등) 로 전환
- 본 R4 측정: /login 페이지 자체 (옵션 C 의 사이드 효과 X — /login 은 옵션 C 도입 전후 변화 0)
- /login perf 100 결과는 회귀 0 확인일 뿐, 옵션 C 의 보호 페이지 LCP 정합 해소 검증과 무관

옵션 C 의 진짜 검증은 staging HTTPS (옵션 B) 도입 후 보호 페이지 측정 필수.

---

## 5. ugc-consents 만료 flake 진단 (정적 분석)

### 5.1 재현 시도 불가 [정직 명시]

본 R4 환경에서 ugc-consents.spec 실행 불가 사유:
1. prod FE 3003 + dev BE 4100 조합 → PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH → setup 3/3 FAIL → spec 실행 불가
2. prod FE 3003 + prod BE 4100 조합 → PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT → storageState cookie 0 → spec 실행 불가
3. dev FE 3002 부재 (메인 책임 인계) → dev FE 3002 + dev BE 4100 정합 조합 측정 불가

### 5.2 정적 분석 [검증됨, 코드]

테스트 B (`e2e/ugc-consents.spec.ts:96-122`, 만료/취소 액션):

```typescript
// line 110: row locator 선언
const row = page.getByRole('row').filter({ hasText: assetRef });

// line 111: 만료 전 단언
await expect(row.getByText('유효', { exact: true })).toBeVisible();

// line 114-117: 다이얼로그 트리거 + 만료 확정
await row.getByRole('button', { name: '동의 만료(취소)' }).click();
const revokeDialog = page.getByRole('alertdialog', { name: '동의 만료 (취소)' });
await expect(revokeDialog).toBeVisible();
await revokeDialog.getByRole('button', { name: '만료 확정' }).click();

// line 120-121: 다이얼로그 닫힘 + 만료 배지 단언
await expect(revokeDialog).toBeHidden();
await expect(row.getByText('만료', { exact: true })).toBeVisible();  // ← flake 의심점
```

### 5.3 race 메커니즘 [추정]

1. "만료 확정" 클릭 → BE PATCH expiresAt=now 호출 (1차 요청)
2. UI 측 React Query `mutate.onSuccess` → `invalidateQueries(['ugc-consents'])` → 자동 refetch (2차 GET 요청)
3. 다이얼로그 hide animation (UI 트랜지션) — mutate complete 직후 시작 가능
4. **race 위험 지점**: line 120 `revokeDialog.toBeHidden()` 통과 → line 121 `row.getByText('만료')` 평가 시점에:
   - (a) 2차 GET 응답 도착 + render commit 완료 → "만료" 텍스트 visible → PASS
   - (b) 2차 GET 응답 미도착 → row 가 여전히 "유효" 표시 → row 의 hasText 필터(`assetRef`) 가 일시 unmatched 가능 → `getByText('만료')` element not found → toBeVisible 기본 5s timeout → FAIL

### 5.4 해결 제안 (3종)

| 옵션 | 코드 변경 | 효과 | 권장 |
|---|---|---|:---:|
| **1. timeout 명시 확장** | `toBeVisible({ timeout: 15_000 })` | 가장 작은 변경. 단발 flake 완화. 그러나 진짜 race 는 해결 X | 단기 보완 |
| **2. explicit refetch await** | `await page.waitForResponse(r => r.url().includes('/ugc-usage-consents') && r.request().method() === 'GET')` 를 만료 확정 클릭 후 추가 | refetch 완료 보장. 정합. spec timeout 영향 0 | **권장 ★** |
| **3. row 재평가** | mutate 후 `const updatedRow = page.getByRole('row').filter({ hasText: assetRef })` 재선언 | row identity drift 회피. 그러나 refetch race 자체는 해결 X | 보완 |

**박지훈 권장**: 옵션 2 (explicit refetch await) + 옵션 1 (timeout 확장 안전망). spec 보완 PR 별도.

---

## 6. 회귀 검증 [검증됨]

| 검증 | 명령 | 결과 |
|---|---|:---:|
| FE typecheck | `npm run typecheck` | EXIT=0 |
| 전 ESLint (FE + BE) | `npm run lint:all` | 0 warnings/errors EXIT=0 |

본 라운드 코드 변경:
- 신규: `e2e/lighthouse-login-r4.spec.ts` (단발 측정 spec)
- 수정: `playwright.config.ts` (신규 project `lighthouse-login` 추가, 기존 project 변경 0)

타 spec 영향 0 (신규 project 는 기존 setup/auth/owner/viewer/operator/mobile-owner/a11y/lighthouse 8개 project 와 격리).

---

## 7. 자기합리화 0 검증 (R4 라운드)

- "옵션 C 효과 검증 = lighthouse 통과" 단언 **회피** — /login 자체 측정 PASS 는 무인증 페이지 정합이지 옵션 C 의 보호 페이지 LCP 정합 검증과 다른 차원 [검증됨, §4.4].
- "prod FE + dev BE 로 ugc-consents 측정하면 된다" 합리화 **회피** — cookie name drift 로 setup 실패 [검증됨] → spec 실행 자체 불가능 → flake 재현 정직 인계.
- "lighthouse 100점이니 옵션 C 효과 입증" 합리화 **회피** — /login 자체는 직전 라운드에도 100점 일관 — 본 라운드 결과는 회귀 0 확인일 뿐.
- "PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 운영 영향 0 이니까 사소" 강등 합리화 **회피** — Medium 측정 인프라 유지, 옵션 B (staging HTTPS) 권장.
- "PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 는 측정 한정이니 Low" 강등 합리화 **회피** — High 정합 유지 (운영 영향 0 은 등급과 무관, 측정 인프라 인증 자체 불가는 High).
- "UGC-CONSENTS-EXPIRE-RACE 는 단발이라 Low" 강등 합리화 **회피** — Medium QA 자동화 유지 (사용자 명시 강등 없음).

---

## 8. 다음 라운드 의제 (우선순위 — qa-insights.md R4 와 동기)

1. **(박지훈 P0)** PROD-FE-DEV-BE-COOKIE-NAME-MISMATCH 가이드라인 — `docs/DEPLOY.md` 에 "측정 인프라 NODE_ENV 일치 필수" 섹션 + CI workflow `production-lighthouse` job 의 BE env 명시 (작은 PR)
2. **(박지훈 P0)** UGC-CONSENTS-EXPIRE-RACE 해결 — dev:fe 재기동 후 5회 단발 재현률 측정, explicit refetch await + timeout 확장 PR
3. **(이서현+박지훈 P1)** PROD-LOCALHOST-COOKIE-SIMULATION-LIMIT 우회 옵션 B (staging HTTPS) — Vercel preview env 도입 (큰 사이클)
4. **(박지훈 P2)** AUTH-STATE-COOKIE-NAME-DRIFT 자동화 — setup 진입 시 storageState cookie 이름과 현재 BE NODE_ENV 비교 + 자동 무효화
5. **(이서현 중기)** Phase 2 FE 헤더 제거 — `data.token` body 응답 제거 + localStorage `cig_token` 정리
