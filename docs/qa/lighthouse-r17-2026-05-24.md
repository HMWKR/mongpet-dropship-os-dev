# Lighthouse R17 신규 라우트 측정 — 박지훈 (2026-05-24, R17-4)

## 1. 측정 환경

- **FE**: dev mode (next dev, port 3002, BUILD_ID 무관)
- **BE**: dev mode (4100)
- **Lighthouse**: playwright-lighthouse + CDP attach 9224
- **Desktop preset**: 1366×768, throttling 거의 없음 (사용자 명세)
- **Mobile preset**: 375×667, Slow 4G (rtt 150ms, 1638kbps, CPU 4x slowdown) (사용자 명세)
- **카테고리 임계**: perf≥80 / a11y≥90 / bp≥85 / seo≥80
- **Core Web Vitals 임계**: LCP≤2500ms / CLS≤0.1 / TBT≤200ms (INP proxy) / FCP 보조
- **자기합리화 0**: dev 측정은 PERF-DEV-LH-DROP(2026-05-23 R3) 회귀 가능 — production 측정은 별도 사이클 (의제).

## 2. 측정 결과 (Desktop 1366×768)

| 라우트 | perf | a11y | bp | seo | LCP | CLS | TBT | FCP | 판정 |
|---|:---:|:---:|:---:|:---:|---:|:---:|---:|---:|:---:|
| /analytics | 98 | 100 | 100 | 100 | 531ms | 0.000 | 127ms | 251ms | PASS |
| /sourcing-requests | 98 | 100 | 100 | 100 | 530ms | 0.000 | 126ms | 250ms | PASS |
| /sourcing-requests/new | 98 | 100 | 100 | 100 | 527ms | 0.000 | 121ms | 249ms | PASS |
| /ads-spy | 98 | 100 | 100 | 100 | 527ms | 0.000 | 123ms | 247ms | PASS |
| /image-search | 98 | 100 | 100 | 100 | 528ms | 0.000 | 127ms | 248ms | PASS |
| /rights-review | 99 | 100 | 100 | 100 | 527ms | 0.000 | 119ms | 247ms | PASS |
| /admin/candidates/winning | — | — | — | — | — | — | — | — | **SKIP — 미구현 (R17-1 김하은 의제)** |

**Desktop 6/6 PASS** — 모든 라우트가 perf≥98, a11y/bp/seo=100, Core Web Vitals "Good".

## 3. 측정 결과 (Mobile 375×667 Slow 4G)

| 라우트 | perf | a11y | bp | seo | LCP | CLS | TBT | FCP | 판정 |
|---|:---:|:---:|:---:|:---:|---:|:---:|---:|---:|:---:|
| /analytics | 81 | 100 | 100 | 100 | **2560ms** | 0.000 | **639ms** | 910ms | **FAIL (LCP+TBT)** |
| /sourcing-requests | 81 | 100 | 100 | 100 | **2558ms** | 0.000 | **640ms** | 908ms | **FAIL (LCP+TBT)** |
| /sourcing-requests/new | 81 | 100 | 100 | 100 | **2559ms** | 0.000 | **642ms** | 909ms | **FAIL (LCP+TBT)** |
| /ads-spy | 81 | 100 | 100 | 100 | **2557ms** | 0.000 | **655ms** | 907ms | **FAIL (LCP+TBT)** |
| /image-search | 81 | 100 | 100 | 100 | **2557ms** | 0.000 | **635ms** | 907ms | **FAIL (LCP+TBT)** |
| /rights-review | 82 | 100 | 100 | 100 | **2558ms** | 0.000 | **611ms** | 908ms | **FAIL (LCP+TBT)** |
| /admin/candidates/winning | — | — | — | — | — | — | — | — | **SKIP — 미구현** |

**Mobile 0/6 PASS** — 모든 라우트 LCP 2557~2560ms (임계 2500ms 초과 ~60ms), TBT 611~655ms (임계 200ms 초과 ~400ms).

## 4. 임계 미달 결함 등재 (사용자 명세: High 분류)

### LCP > 2.5s — 6건 High

| ID | 라우트 | LCP | 초과량 | 분류 |
|---|---|---:|---:|:---:|
| LIGHTHOUSE-R17-MOB-LCP-01 | /analytics | 2560ms | +60ms | **High** |
| LIGHTHOUSE-R17-MOB-LCP-02 | /sourcing-requests | 2558ms | +58ms | **High** |
| LIGHTHOUSE-R17-MOB-LCP-03 | /sourcing-requests/new | 2559ms | +59ms | **High** |
| LIGHTHOUSE-R17-MOB-LCP-04 | /ads-spy | 2557ms | +57ms | **High** |
| LIGHTHOUSE-R17-MOB-LCP-05 | /image-search | 2557ms | +57ms | **High** |
| LIGHTHOUSE-R17-MOB-LCP-06 | /rights-review | 2558ms | +58ms | **High** |

### TBT > 200ms (INP proxy) — 6건 High

| ID | 라우트 | TBT | 초과량 | 분류 |
|---|---|---:|---:|:---:|
| LIGHTHOUSE-R17-MOB-TBT-01 | /analytics | 639ms | +439ms | **High** |
| LIGHTHOUSE-R17-MOB-TBT-02 | /sourcing-requests | 640ms | +440ms | **High** |
| LIGHTHOUSE-R17-MOB-TBT-03 | /sourcing-requests/new | 642ms | +442ms | **High** |
| LIGHTHOUSE-R17-MOB-TBT-04 | /ads-spy | 655ms | +455ms | **High** |
| LIGHTHOUSE-R17-MOB-TBT-05 | /image-search | 635ms | +435ms | **High** |
| LIGHTHOUSE-R17-MOB-TBT-06 | /rights-review | 611ms | +411ms | **High** |

### CLS > 0.1 — 0건

모든 라우트 CLS=0.000. 누적 레이아웃 시프트 0건 — 디자인 토큰/스켈레톤 정합 우수.

## 5. 원인 분석 (자기합리화 0)

### dev mode 측정 vs production 측정 [핵심]

본 라운드는 **dev mode 측정** (사용자 환경 가정).
- 직전 라운드(2026-05-23 R3 박지훈) production 측정 결과 = mobile perf 99~100, LCP 765~906ms로 임계 압도.
- dev mode 의 main-app.js 1.346 MB raw + eval-source-map + no-store 가 mobile 4G에서 다운로드 단에 누적 → LCP 2.5s+ 부담 (정하린 perf-mob-diagnosis-2026-05-23.md §1 인용).
- 즉 본 라운드 12건 결함은 **dev artifact 의 production 회귀 가드** 측면 — 운영 영향 0 가능성 ↑.

### 결함 분류 결정 (자기합리화 0)

사용자 명세 "임계 미달 항목 High 등재" → 본 결과는 dev 측정이라도 임계 미달 사실 자체는 결함.
- "production에선 PASS일 것이라 단정" 회피 → R3 prod 측정 데이터 있지만 R17 신규 라우트는 prod 미측정 → 가설 단계.
- **High 분류 유지** (사용자 명시 강등 없음).
- 다만 **production 재측정 의제** P0 인계 (다음 라운드).

### TBT 600ms+ 의 정직 원인

- AuthGuard CSR 게이트 + useMe + React Query 첫 mount = 메인 스레드 점유.
- React 18 hydration cost (mobile 4x CPU slowdown 가중).
- dev mode 의 eval-source-map devtool 배너 (production 0).

## 6. 다음 라운드 의제 (우선순위)

1. **(이서현 P0)** R17 신규 라우트 production 측정 → LIGHTHOUSE-R17-MOB-LCP-01~06 / TBT-01~06 자연 해소 여부 검증.
2. **(이서현 P1)** PERF-MOB-LCP-WAIT 옵션 C (middleware + cookie 가드) 후속 채택 — R17 라우트도 동일 effective 영향 가능.
3. **(김하은 P0)** /admin/candidates/winning 라우트 R17-1 구현 후 본 spec 의 `exists: false` → `true` 갱신 + 측정 활성화.
4. **(박지훈 자기 P2)** CI workflow lighthouse-r17 production job 추가 — LIGHTHOUSE_PROD=1 + E2E_BASE_URL=:3003 게이트.

## 7. 측정 데이터 출처

- spec: `e2e/lighthouse-r17.spec.ts`
- playwright.config.ts project `lighthouse-r17` (CDP 9224, OWNER storageState)
- 보고서: `.lighthouse-reports/r17_{desktop,mobile}_{analytics,sourcing-requests,sourcing-requests_new,ads-spy,image-search,rights-review}.html` 12개
- 실행 명령: `npx playwright test --project=lighthouse-r17`
- 결과: **9 PASS / 6 FAIL (mobile LCP+TBT) / 2 SKIP (winning 미구현)** (2.3분)
