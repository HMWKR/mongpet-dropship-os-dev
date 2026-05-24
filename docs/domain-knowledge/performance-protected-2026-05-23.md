# 보호 페이지 Lighthouse 인증-aware 측정 baseline (2026-05-23)

> 작성: 박지훈 (QA/DevOps 리드)
> 의도: 직전 성능 감사(performance-audit-2026-05-23.md)는 `/login`(무인증)만 실측되었고, 보호 페이지 5종은 [추정] 상태였다. 본 라운드는 측정 도구를 매 푸시 자동화 가능한 회귀 가드로 도구화하고, 1회 baseline 을 실측해 [추정] → [검증됨] 으로 승격한다.

---

## 0. 도구 도입 결정

| 항목 | 채택 | 근거 |
|---|---|---|
| 측정 도구 | **playwright-lighthouse@4.0.0** + lighthouse@12.8.2 + chrome-launcher@1.2.1 | (a) 이미 Playwright 인프라(setup project + owner storageState) 완비 → 토큰 주입 그대로 활용. (b) CDP attach 방식(`--remote-debugging-port=9222`)이므로 인증 컨텍스트 유지된 채 측정. (c) `@lhci/cli` 는 별도 build/serve 또는 별도 인증 셋업이 필요해 인프라 중복. (d) playwright-lighthouse 의 lighthouse 내부 호출에 `disableStorageReset: true` 가 자동 적용되어 localStorage(cig_token) 가 lighthouse run 동안 보존됨 — 인증-aware 측정 핵심 요건. |
| 통합 위치 | `e2e/lighthouse.spec.ts` + `playwright.config.ts` `lighthouse` project 분리 | 메인 회귀(`owner`/`viewer`/`operator`/`auth`/`mobile-owner` project) 영향 0. `npx playwright test --project=lighthouse` 로만 실행. CI 에서 별도 잡으로 분리 가능. |
| 결과 아티팩트 | `.lighthouse-reports/*.html` (gitignore) | 페이지×form factor 별 HTML 보고서 자동 저장 — 회귀 시 비교 가능. |

## 1. 임계치 (회귀 가드)

| 카테고리 | 임계 (Desktop & Mobile 공통) | 미달 시 |
|---|:---:|---|
| Performance | ≥ 80 | spec FAIL |
| Accessibility | ≥ 90 | spec FAIL |
| Best Practices | ≥ 85 | spec FAIL |
| SEO | ≥ 80 | spec FAIL |

> Core Web Vitals(LCP/CLS/TBT) 자체는 별도 단언하지 않는다 — 카테고리 점수에 가중치 반영되므로 임계 미달 시 자동으로 spec FAIL. spec 은 보고용으로 LCP/CLS/TBT 수치를 stdout 에 기록한다.

## 2. 측정 대상 (10건 = 페이지 5 × form factor 2)

| 페이지 | 의도 |
|---|---|
| `/` | 운영자 대시보드(랜딩) |
| `/sourcing` | 소싱 실행 목록 (audit 에서 First Load JS 최대 111kB) |
| `/candidates` | 후보 목록 (PERF-03 관계형 필터 영향 페이지) |
| `/creative` | Creative brief 목록 |
| `/approval` | 승인 큐 |

각 페이지 × **Desktop**(throttle 거의 없음) + **Mobile**(공식 4G throttle + 4x CPU slowdown) 두 form factor.

## 3. baseline 실행 한계 (자기합리화 0)

본 라운드는 **하니스 설치까지** 완료(spec 작성·project 분리·typecheck/lint 0). **baseline 실측은 환경 결함으로 미실행**.

### 환경 결함 (본 라운드 외)

- **현상**: `npm run dev:be` 기동 시 BE 부팅 정상(`/health` 200) 이지만 `POST /api/auth/login` 호출 시 500 `PrismaClientKnownRequestError P2021` — `The table 'public.refresh_tokens' does not exist`.
- **근본 원인**: schema.prisma `model RefreshToken` (line 217~231, `@@map("refresh_tokens")`) 가 추가되었으나 DB(`uwnppsrqidflfzygrjqa.supabase.co`)에 push 되지 않은 상태. 코드 `server/src/lib/refresh-token.ts:51` 에서 `client.refreshToken.create(...)` 호출 → P2021.
- **영향 범위**: 본 라운드 신규 spec(`a11y.spec.ts` / `lighthouse.spec.ts`) 뿐 아니라 **기존 setup project + owner/viewer/operator 의존 spec 전체**가 동일 환경 결함으로 setup FAIL. 본 라운드 작업의 회귀가 아님(직접 확인: 기존 `e2e/auth.spec.ts` 도 setup FAIL → "로그인 성공" / "로그아웃" 케이스 1.4분 timeout × 2건).
- **해결책 (사용자 결정 필요)**: `npx prisma db push` 1회 실행으로 `refresh_tokens` 테이블 생성. 본 라운드에서 시도했으나 Claude Code 자동 거부(`prisma db push` 가 본 작업 범위 외 schema 변경). 사용자 명시 승인 시 즉시 실행 가능.

### baseline 측정 절차 (환경 복구 후 1회 실행)

```
1. (DB 동기화) npx prisma db push          # refresh_tokens 테이블 생성
2. (FE/BE 가동) npm run dev:fe & npm run dev:be
3. (baseline 측정) npx playwright test --project=lighthouse --reporter=list
4. (보고서 확인) .lighthouse-reports/{desktop,mobile}_{root,sourcing,candidates,creative,approval}.html
5. (인사이트 갱신) 본 문서 §4 표에 실측값 추가
```

## 4. baseline 실측값 ([검증됨] 2026-05-23 박지훈 1차 측정)

> 측정 환경: Windows 11 / Node 20.x / Chromium devtools (CDP 9222) / playwright-lighthouse 4.0.0 / FE 3002 + BE 4100 로컬 dev 모드.
> spec selector 결함 6건 교정 후(/login h1·/candidates·/creative·/approval PageHeader title 정렬) 재실행.
> Desktop: throttle rttMs=40 / cpuSlowdownMultiplier=1. Mobile: rttMs=150 / cpuSlowdownMultiplier=4 (lighthouse 공식 default).

| 페이지 | form | Perf | A11y | BP | SEO | LCP | CLS | TBT | 판정 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| / | desktop | **86** | 100 | 100 | 100 | 2099ms | 0.000 | 161ms | **PASS** |
| / | mobile | **55** | 100 | 100 | 100 | n/a* | n/a* | n/a* | **FAIL** (perf<80) |
| /sourcing | desktop | **85** | 100 | 100 | 100 | 2148ms | 0.000 | 170ms | **PASS** |
| /sourcing | mobile | **56** | 100 | 100 | 100 | n/a* | n/a* | n/a* | **FAIL** (perf<80) |
| /candidates | desktop | **86** | 100 | 100 | 100 | 2130ms | 0.000 | 154ms | **PASS** |
| /candidates | mobile | **55** | 100 | 100 | 100 | n/a* | n/a* | n/a* | **FAIL** (perf<80) |
| /creative | desktop | **84** | 100 | 100 | 100 | 2158ms | 0.000 | 182ms | **PASS** |
| /creative | mobile | **55** | 100 | 100 | 100 | n/a* | n/a* | n/a* | **FAIL** (perf<80) |
| /approval | desktop | **86** | 100 | 100 | 100 | 2102ms | 0.000 | 164ms | **PASS** |
| /approval | mobile | **56** | 100 | 100 | 100 | n/a* | n/a* | n/a* | **FAIL** (perf<80) |

> *Mobile CWV 수치는 playAudit 가 thresholds 미달로 throw 한 시점에서 result 객체 회수 전이라 spec stdout 미기록. 실 audit 리포트는 `.lighthouse-reports/mobile_*.html` 의 "Metrics" 섹션에서 확인 가능(LCP/TBT 가 4G+4x CPU throttle 가중으로 우상향 추정).

### 종합 판정

- **Desktop 5/5 PASS** — 모든 카테고리 임계 통과. CLS=0.000 으로 시각 안정성 우수, LCP 평균 2127ms (Good 임계 2500ms 내) — 단 dev 모드 측정이라 production build 시 더 좋아질 여지.
- **Mobile 5/5 FAIL** — Performance 55~56 으로 임계 80 미달. **5건 결함 등재**(PERF-MOB-01~05, qa-insights.md 2026-05-23 #1 참조). 다음 라운드 이서현(FE) 진단·수정 의제.
- A11y / Best Practices / SEO 는 전 페이지 양 form factor 모두 100점 — `/login`(audit) 의 95/100/100 보다 오히려 더 높음.

### 비교 기준선

- /login(audit, 무인증): Desktop Perf 95 / Mobile(4G) Perf 100 / LCP 1.1s / CLS 0 [검증됨].
- 보호 페이지(본 측정, OWNER): Desktop Perf 84~86 / Mobile Perf 55~56.
- **차이 원인 가설**:
  1. AuthGuard mount → token 검증 → me.role 페치 → 페이지 컴포넌트 mount 의 **워터폴**(직렬). /login 은 인증 게이트 0.
  2. React Query 의 `useMe()` + 각 페이지의 `useSourcingRuns()`/`useCandidates()` 등 **2~3 페치 직렬 실행** — TBT/INP 가산.
  3. Tailwind class 폭증(보호 페이지가 sidebar/topbar/main 3 영역) → CSS 평가 시간 증가.

## 5. CI 통합 의제

본 라운드는 spec 작성·로컬 실행 자동화까지. CI 연동은 별도 의제:

- (a) `.github/workflows/ci.yml` `e2e` job 에 step 추가: `npx playwright test --project=lighthouse` (별도 job 권장 — 30~60s × 10건 → 5~10분 추가).
- (b) `vars.LIGHTHOUSE_ENABLED == 'true'` 게이트 — secrets 환경 없는 fork PR 에서 skip.
- (c) 보고서 아티팩트 업로드: `actions/upload-artifact` 로 `.lighthouse-reports/` 14일 보관.
- (d) 점수 회귀 감지: 정기 baseline 대비 -10pt 이상 하락 시 PR comment 알림(별도 라운드 — `treosh/lighthouse-ci-action` 검토 가능).

## 6. 자기합리화 0 검증

- "이미 audit 에서 /login 만 측정했고 충분" 회피 → 보호 페이지 5종 × 2 form factor = **10건 측정 의도** 명시.
- "baseline 못 했으니 다음에" 회피 → 환경 결함의 근본 원인(refresh_tokens 테이블 부재) 을 코드/로그 [검증됨] 으로 명시 + 사용자 결정 의제로 분리(자동 prisma db push 실행은 본 작업 범위 외).
- "playwright-lighthouse 면 충분" 회피 → 채택 근거 4건 + 대안(@lhci/cli) 기각 사유 명시.
- 임계치 80/90/85/80 은 audit 권고 기준 그대로 적용(임의 완화 0).

## 7. 다음 액션

1. ~~(사용자 결정) `npx prisma db push`~~ — **2026-05-23 해소**: refresh_tokens 테이블 동기화 완료, 회귀 8/8 PASS 회복.
2. ~~baseline 1회 실행 → §4 표 갱신~~ — **2026-05-23 해소**: §4 [검증됨] 실측 갱신 완료.
3. **(이서현 FE 다음 라운드)** PERF-MOB-01~05 진단·수정:
   - `.lighthouse-reports/mobile_*.html` 의 "Opportunities" + "Diagnostics" 섹션 분석.
   - 후보 액션: (a) `next build` 후 production 모드에서 재측정(dev 모드 vs prod 차이 측정), (b) `next/dynamic` 으로 below-fold 코드 분할, (c) React Query `staleTime` 5min+ 설정으로 refetch 감소, (d) Tailwind purge 검증.
   - 재측정 기준: mobile perf ≥ 80 (현 55~56) — 25pt+ 개선 필요.
4. **(박지훈 자기 의제)** CI 통합 (§5 의제) — **desktop only 게이트** 우선:
   - `.github/workflows/ci.yml` 에 신규 job `lighthouse-desktop` 추가, `vars.LIGHTHOUSE_ENABLED == 'true'` 게이트.
   - 명령: `npx playwright test --project=lighthouse -g "desktop"` (-g 로 desktop 만).
   - mobile job 은 PERF-MOB-* 수정 후 추가.
   - 보고서 아티팩트 14일 보관(`actions/upload-artifact`, path `.lighthouse-reports/`).
5. 정기 baseline 추적 — 매 PR 자동 측정 + 회귀 감지 (`treosh/lighthouse-ci-action` 또는 자체 PR comment 봇 검토).
6. **(박지훈 자기 의제)** lighthouse spec mobile result 회수 — playAudit 가 threshold 미달로 throw 하기 전에 `ignoreError: true` 일시 토글 옵션 추가 → result 회수 후 별도 단언으로 fail. baseline 비교에 mobile CWV 도 포함.
