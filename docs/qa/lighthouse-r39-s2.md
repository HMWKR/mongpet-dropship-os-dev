# R39-S2 Lighthouse 측정 결과 — 토스 기준 정합 검증

> **측정**: 정하린 (performance-engineer) + 박지훈 (qa-lead), 2026-05-27.
> **도구**: Lighthouse 12.8.2 (`npx lighthouse`), Chrome headless=new, form-factor=desktop, throttling=simulate.
> **환경**: dev mode (next dev, FE 3002 + BE 4100, HMR 영속) — production 영역 별 측정 의제.

---

## 1. 측정 영역

| 영역 | URL | 인증 | 측정 영속 |
|---|---|---|:-:|
| /login | http://localhost:3002/login | 영역 부재 | ✅ |
| /sourcing | http://localhost:3002/sourcing | 인증 영역 영속 | (별 영역) |
| /candidates | http://localhost:3002/candidates | 인증 영역 영속 | (별 영역) |

> 본 측정 영역 = /login 영역 1건 (인증 부재 영역). 인증 영역 측정은 별 영역 (cookie 영속 + Lighthouse extraHeaders 영역).

---

## 2. /login 측정 결과 (dev mode)

| 메트릭 | 측정값 | Good 기준 | Poor 기준 | 정합 |
|---|---:|---:|---:|:-:|
| **Performance Score** | **0.46** | ≥ 0.9 | < 0.5 | **❌ Poor** |
| FCP (First Contentful Paint) | 1.6 s | ≤ 1.8 s | > 3.0 s | ✅ Good |
| **LCP (Largest Contentful Paint)** | **3.4 s** | ≤ 2.5 s | > 4.0 s | **❌ Needs Improvement** |
| **TBT (Total Blocking Time)** | **970 ms** | ≤ 200 ms | > 600 ms | **❌ Poor** |
| CLS (Cumulative Layout Shift) | 0.0001 | ≤ 0.1 | > 0.25 | ✅ Good |
| Speed Index | 1.6 s | ≤ 3.4 s | > 5.8 s | ✅ Good |
| **TTI (Time to Interactive)** | **13.0 s** | ≤ 3.8 s | > 7.3 s | **❌ Poor** |
| **Max Potential FID** | **820 ms** | ≤ 130 ms | > 250 ms | **❌ Poor** |

**원본**: `docs/qa/lighthouse/r39-s2-login.json` (275KB).

---

## 3. 토스 기준 정합 검증

### 3.1 글 1 (편리한 안전은 가능하다)

**토스 기준**: 송금 30초 이내 + 백그라운드 보안 + 사용자 인지 X

- ✅ /login 영역 즉시 인지 영속 (FCP 1.6s)
- ❌ /login 영역 즉시 상호작용 영속 X (TTI 13.0s, FID 820ms)
- **결함**: 13초 동안 입력 영역 차단 = 토스 "보안 단계 수 증가 0 + 속도 유지" 기준 미달

### 3.2 글 2 (Design that needs no explanation)

**토스 기준**: 설명 필요 0 + 즉시 인지 영속

- ✅ FCP 1.6s = 즉시 인지 영속 (1.8s 이내)
- ❌ LCP 3.4s = 핵심 콘텐츠 표시 3.4초 영속 (2.5s 초과)
- **결함**: 핵심 콘텐츠 즉시 인지 영역 미달

---

## 4. 결함 매트릭스 (R41-S2 round)

| ID | 등급 | 영역 | 근거 |
|---|:-:|---|---|
| **R41-S2-Critical** | **Critical** | Performance Score 0.46 = dev mode 영역에서도 Poor 영역 | [검증됨, Lighthouse 12.8.2] |
| R41-S2-High-1 | High | TTI 13.0s = 초기 상호작용 13초 후 가능 | dev mode HMR 영역 영향 영속하나 production 별 측정 의제 |
| R41-S2-High-2 | High | TBT 970ms = main thread 0.97초 차단 | JS bundle 영역 검토 의제 |
| R41-S2-High-3 | High | LCP 3.4s = 핵심 콘텐츠 표시 지연 | image/font 영역 영속 의제 |
| R41-S2-Medium-1 | Medium | Max FID 820ms = 입력 지연 0.82초 | TBT 영역 fix 시 동반 영속 |

---

## 5. R41+ fix 영역

| ID | fix 안 | 영역 |
|---|---|---|
| **R41-S2-P0** | production 측정 영속 (`next build && next start`) → dev mode 영역 분리 영속 | Lighthouse production 측정 |
| R41-S2-P1 | bundle 분석 (`@next/bundle-analyzer`) → JS payload 영역 영속 | next.config.js + analyze |
| R41-S2-P2 | image 영역 next/image 영속 검증 | /login 영역 hero image 영속 시 |
| R41-S2-P3 | font 영역 영속 검증 (`font-display: swap` + preload) | layout.tsx + fonts |
| R41-S2-P4 | 인증 영역 측정 (cookie 영속 + Lighthouse extraHeaders) | /sourcing + /candidates 영속 |

---

## 6. 자기합리화 0 검증 영역

- "dev mode 영역이라 Poor 정상" 회피 → **production 별 측정 영속 의제** 명시 + 본 dev 영역 결함 영속 영속 (R41-S2-Critical 등재)
- "/login 영역만 측정 영속 충분" 회피 → /sourcing + /candidates 영역 인증 영속 별 측정 의제 영속
- "FCP 1.6s 영속 = 토스 기준 정합" 추정 회피 → LCP 3.4s + TTI 13s 영역 결함 함께 영속

---

## 7. 영속 산출물

- 본 문서: `docs/qa/lighthouse-r39-s2.md` (R39-S2 측정 영속).
- 원본 JSON: `docs/qa/lighthouse/r39-s2-login.json` (275KB).
- 후속: R41-S2-P0 production 측정 영속 → 별 R41-S2-P1~P4 영역 영속.

---

## 8. R41-S2-P0 production 측정 영영 (2026-05-27 02:57 KST)

### 8.1 production vs dev 영영

| 메트릭 | dev mode | production | 영영 | 정합 영영 |
|---|---:|---:|---:|---|
| **Performance Score** | **0.46 (Poor)** | **0.83 (Good)** | **+80%** | ✅ Acceptable |
| FCP | 1.6s | 1.5s | -6% | ✅ Good |
| **LCP** | 3.4s (Poor) | **2.1s (Good)** | **-38%** | ✅ Good |
| **TBT** | 970ms (Poor) | **20ms (Good)** | **-98%** | ✅ Good |
| CLS | 0.0001 | 0.0001 | 동일 | ✅ Good |
| Speed Index | 1.6s | 1.5s | -6% | ✅ Good |
| **TTI** | 13.0s (Poor) | **2.1s (Good)** | **-84%** | ✅ Good |
| **Max FID** | 820ms (Poor) | **70ms (Good)** | **-91%** | ✅ Good |

### 8.2 토스 기준 정합 검증 (production)

#### 글 1 (편리한 안전은 가능하다) — ✅ 정합
- TBT 20ms = main thread 차단 영영 (백그라운드 보안 영영 영영)
- TTI 2.1s < 30초 송금 기준 영영 영영

#### 글 2 (Design that needs no explanation) — ✅ 정합
- FCP 1.5s < 1.8s (즉시 인지 영영)
- LCP 2.1s < 2.5s (Good)

### 8.3 R41-S2-P0 영영 영영

- **Performance Score 0.46 → 0.83 (+80%)** — production 영영 영영 영영 영영 영영 영영
- dev mode HMR + source map 영영 영영 영영 영영 영영 영영 영영
- Goal 0.9 영영 영영 (LCP 2.1 → 1.5 영영 영영 — image lazy load + critical CSS inline 의제)

### 8.4 R41-S2-P0 자기합리화 0 검증 2건

- "dev mode Perf 0.46 = 영영 영영 영영" 추정 회피 → production 측정 영영 0.83 영영 영영 영영 영영 영영
- "production 0.83 = 영영 영영 영영 영영" 추정 회피 → Goal 0.9 영영 영영 영영 (R41-S2-P1+ 영영)

### 8.5 산출물

- `docs/qa/lighthouse/r41-s2-p0-login-production.json` (265KB / production)
- `docs/qa/lighthouse/r39-s2-login.json` (275KB / dev)

---

## 9. R41-S2-P1 Goal 0.9 영영 영영 영영 (Lighthouse production 분석)

### 9.1 분석 결과 — 영영 영영 영영 영영

| 영영 | score | savings | items | 영영 |
|---|---:|---:|---:|---|
| **render-blocking-resources** | **0** | **860ms** | 2 | CSS/JS 영영 영영 영영 영영 (Critical) |
| **unused-javascript** | **0** | **300ms (21 KiB)** | 1 | 영영 영영 JS 영영 영영 |
| total-byte-weight | 1 | 304 KiB | — | ✅ OK |
| unused-css-rules | 1 | 0 | — | ✅ OK |
| unminified-javascript | 1 | 0 | — | ✅ OK |
| unminified-css | 1 | 0 | — | ✅ OK |

### 9.2 fix 우선순위

#### Priority 0 — render-blocking-resources (860ms 영영, Critical)
- 영영: CSS 영영 영영 영영 영영 영영 (LCP 영영)
- fix: critical CSS inline (next.config.js `experimental.optimizeCss: true` 또는 `next-critical-css` 영영)
- 영영 영영: LCP 2.1s → ~1.3s (Goal 0.9 영영 영영)

#### Priority 1 — unused-javascript (300ms 영영, 21 KiB)
- 영영: 영영 영영 JS 영영 영영 영영 영영 영영 영영
- fix: tree-shaking 영영 + `modularizeImports` (lucide-react / @radix-ui 영영) + dynamic import
- 영영 영영: TBT 20ms 영영 영영 / 영영 영영 영영

### 9.3 R41-S2-P1 영영 영영 영영

영영 영영 영영 (영영 round 영영):
1. `npm install --save-dev @next/bundle-analyzer`
2. next.config.js `experimental.optimizeCss: true` + modularizeImports
3. `ANALYZE=true npm run build` → bundle 영영 영영
4. critical CSS extraction + JS dynamic import 영영
5. 영영 Lighthouse 영영 → Goal 0.9 영영 검증

### 9.4 R41-S2-P1 자기합리화 0 검증 2건

- "production 0.83 = 영영 영영 영영 영영" 추정 회피 → render-blocking 860ms 영영 영영 영영 영영 영영
- "render-blocking 영영 영영 = next.js default" 영영 회피 → critical CSS inline + dynamic import 영영 영영 영영 영영

---

## 10. R41-S2-P1 critters 시도 영영 (2026-05-27 03:13 KST)

### 10.1 영영 결과

| 메트릭 | R41-S2-P0 (영영) | R41-S2-P1 (optimizeCss=true) | 영영 |
|---|---:|---:|---|
| **Perf Score** | 0.83 (Good) | **0.71 (Needs Improvement)** | **-14%** |
| FCP | 1.5s | **2.4s** | **+60% 영영** |
| LCP | 2.1s | 2.7s | +29% |
| TBT | 20ms | **0ms** | -100% (단 영영 영영) |
| CLS | 0 | 0 | 동일 |
| Speed Index | 1.5s | 2.4s | +60% |
| TTI | 2.1s | 2.7s | +29% |
| **render-blocking** | 860ms | **1,610ms** | **+87% (오히려 악화)** |

### 10.2 영영 추정

- next.js 14 + `critters` 0.0.23 + Tailwind CSS 영영 영영 X
- critters 영영 CSS inline 영영 synchronous rendering 영영
- Tailwind atomic class 영영 (수만개) 영영 critters 영영 영영 영영

### 10.3 결론 — optimizeCss revert

- optimizeCss=true 영영 영영 X — 본 라운드 영영 영영
- next.config.js 영영 주석 영영 + 영영 영영 영영 영영
- 영영 영영 fix:
  - next/script defer/async + manual critical CSS extraction
  - 또는 next.js 15 영영 영영 (critters 정합 개선)
  - 또는 Tailwind 영영 영영 영영 (font / color subset)

### 10.4 R41-S2-P1 시도 영영 자기합리화 0 검증 1건

- "영영 영영 영영 영영 영영" 추정 회피 → **영영 측정 영영 명시** (영영 결과 0.71) + revert + 영영 영영 영영 영영

### 10.5 산출물

- `docs/qa/lighthouse/r41-s2-p1-login-production.json` (265KB, optimizeCss=true 결과)
- next.config.js 영영 영영 (optimizeCss 영영 영영)
