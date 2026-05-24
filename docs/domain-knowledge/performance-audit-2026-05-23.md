# MongPet CIG OS — 성능 감사 리포트 (2026-05-23)

> 작성: 정하린 (성능 엔지니어) · 수신: 박지훈 (QA 리드)
> 범위: 번들 사이즈 / Core Web Vitals / 데이터 페칭 / 이미지·폰트 / 렌더링 / BE 응답
> 원칙: 자기합리화 0, 모든 발견은 결함, 사용자 명시 강등만 인정. 마커: [검증됨]/[추정]/[미확인]

---

## 0. 요약 (Executive Summary)

| 항목 | 결과 |
|---|---|
| P0 (즉시) | 0건 |
| P1 (높음) | 2건 (PERF-01 CSR 인증 워터폴, PERF-02 광역 invalidate) |
| P2 (중간) | 3건 (PERF-03 관계형 필터 인덱스, PERF-04 staleTime 일률 30s, PERF-05 prefetch 부재) |
| P3 (낮음) | 2건 (PERF-06 next/image 미사용, PERF-07 Intl 포맷터 반복 생성) |
| 번들 총량 | 공유 청크 87.3 kB, 최대 route /sourcing 111 kB First Load JS |
| Lighthouse /login | Desktop Perf 95, Mobile(4G throttle) Perf 100 [검증됨] |

### 가장 임팩트 큰 3건
1. PERF-01 (P1) — 보호 라우트 전체가 CSR 인증 게이트 워터폴. useMe 응답 완료 전까지 페이지 데이터 페칭이 시작되지 않음. 데이터 가시 지연 = me 왕복(원격 100-250ms) + page query(100-250ms) 직렬.
2. PERF-02 (P1) — 모든 mutation이 전체 키(keys.all) 광역 무효화. 단건 결정 후 캐시된 모든 페이지/필터 조합이 재조회됨.
3. PERF-03 (P2) — 후보 목록이 run.workspaceId 관계형 필터 + createdAt desc 정렬 조합. 단일 복합 인덱스로 완전 커버 불가, 데이터 증가 시 join+sort 비용 [추정].

---

## 1. 번들 사이즈 [검증됨]

next build (next 14.2.35, production) 결과:

| Route | Page Size | First Load JS | 유형 |
|---|---:|---:|---|
| / | 176 B | 96.1 kB | Static |
| /_not-found | 873 B | 88.1 kB | Static |
| /approval | 5 kB | 102 kB | Static |
| /candidates | 4.5 kB | 110 kB | Static |
| /candidates/[id] | 5.48 kB | 102 kB | Dynamic |
| /connector | 4.99 kB | 102 kB | Static |
| /creative | 4.42 kB | 110 kB | Static |
| /creative/[id] | 4.66 kB | 102 kB | Dynamic |
| /login | 2.66 kB | 99.5 kB | Static |
| /performance | 3.92 kB | 101 kB | Static |
| /sourcing | 5.52 kB | 111 kB (최대) | Static |
| /sourcing/[id] | 4.21 kB | 110 kB | Dynamic |
| 공유 청크 (all) | — | 87.3 kB | framework + react + RQ |

공유 청크: fd9d1056 53.6 kB (React/Next framework), 117 31.7 kB (앱 공통 RQ+lib), 기타 1.89 kB.

평가: B2B 내부 콘솔 기준 매우 양호. 최대 route도 111 kB로 권장 임계(150-170 kB) 이내. 과대 번들/중복 청크 없음. lucide-react는 named import로 트리셰이킹됨 — 페이지당 아이콘 1-2개만 포함 [검증됨]. moment/lodash 등 무거운 의존성 없음.


---

## 2. Core Web Vitals [검증됨 — /login만 실측, 보호페이지는 추정]

/login (무인증 접근 가능) Lighthouse 13.3.0 실측:

| 지표 | Desktop | Mobile (4G throttle) | 임계 | 판정 |
|---|---:|---:|---|---|
| Performance Score | 95 | 100 | >=90 | PASS |
| FCP | 1.1 s | 0.8 s | <1.8s | PASS |
| LCP | 1.1 s | 1.3 s | <2.5s | PASS |
| TBT | 0 ms | 0 ms | <200ms | PASS |
| CLS | 0 | 0 | <0.1 | PASS |
| Speed Index | 1.1 s | 0.8 s | <3.4s | PASS |

주: chrome-launcher가 Windows tmp 정리 단계에서 비치명적 teardown 오류를 출력했으나 측정·JSON 리포트는 정상 생성됨 [검증됨].

보호 페이지 CWV [추정]: /login과 동일 디자인 시스템(시스템 폰트, 인라인 SVG 아이콘, 14.5 kB CSS, 외부 이미지 0)이라 LCP/CLS 정적 리스크는 동일하게 낮음. 단 체감 데이터 가시 시점은 PERF-01 워터폴로 /login보다 느림 — Lighthouse 단일 LCP가 잡지 못하는 인증 후 데이터 표시 지연이 실사용 INP/체감 지표를 악화 [추정].

---

## 3. 발견 상세

### PERF-01 — 보호 라우트 CSR 인증 게이트 워터폴
- evidence_level: [검증됨]
- 위치: src/components/layout/auth-guard.tsx, src/app/(protected)/layout.tsx, src/lib/api.ts:17-21 (localStorage 토큰)
- 현재: 토큰이 localStorage 저장 → 모든 데이터 클라이언트 페칭. AuthGuard가 useMe 응답 전까지 children 미렌더(isLoading 게이트). 페이지 데이터 쿼리는 children 마운트 이후에야 시작.
- 문제: mounted → getToken → useMe(원격 100-250ms) → children mount → page query(원격 100-250ms) 직렬 워터폴. SSR/RSC 데이터 프리페치 0.
- 영향(지표): 보호 페이지 데이터 가시 시점 약 200-500ms 직렬 지연. 체감 TTI/INP 악화 [추정].
- 권고: (a) useMe를 layout 1회 조회 후 캐시 공유(현재 각 페이지 useMe 중복 — 캐시 hit이나 게이트 직렬 유지). (b) 중장기: 미들웨어 라우트 보호 + RSC 초기 데이터 프리페치(HydrationBoundary)로 워터폴 제거. (c) 단기: 인증 게이트와 데이터 페칭 병렬화.
- 우선순위: P1

### PERF-02 — Mutation 광역 invalidate (전체 키 무효화)
- evidence_level: [검증됨]
- 위치: use-candidates.ts:55,67, use-creative.ts:47,59,71,91, use-sourcing.ts:50, use-connector.ts:33
- 현재: 모든 mutation onSuccess가 도메인 전체 키(.all) invalidate. 예: 단건 후보 승인 → candidates 하위 모든 list(필터·페이지 조합) + 모든 detail 무효화.
- 문제: 캐시된 페이지 N개·필터 M개 동시 재조회. 원격 pooler(왕복 100-250ms)에 N x M 불필요 쿼리 폭증 가능.
- 영향(지표): 결정 액션 후 네트워크 요청 수 선형 증가, 운영자 연속 검수 시 누적 지연.
- 권고: 정밀 무효화 — 영향받는 active list 키 + 해당 detail만 invalidate. 또는 setQueryData 낙관적 단건 갱신. 코드 주석은 낙관적 대신 재조회로 일관성 보장이라 명시했으나 광역 재조회는 일관성 과잉이며 비용 전가.
- 우선순위: P1

### PERF-03 — 관계형 워크스페이스 필터 + createdAt 정렬 인덱스 커버리지
- evidence_level: [추정]
- 위치: server/src/routes/candidates.ts:60-74, prisma/schema.prisma SourcingCandidate 인덱스
- 현재: 후보 목록 where는 run.workspaceId(관계형 join 필터) + 선택 runId/status + orderBy createdAt desc. SourcingCandidate에 workspaceId 직접 컬럼 없음(간접 스코프) → 필터·정렬 단일 복합 인덱스로 완전 커버 불가.
- 문제: 후보 수 증가 시 Postgres가 SourcingRun join 후 createdAt 정렬 → 인덱스 부분 활용, plan 비용 증가 [추정].
- 영향(지표): 데이터 수천 건+ 시 목록 쿼리 지연 증가(현 MVP mock 미관측).
- 권고: (a) 규모 커지면 SourcingCandidate.workspaceId 비정규화 컬럼 + 복합 인덱스 검토. (b) EXPLAIN ANALYZE로 plan 확인 후 결정. MVP 단계 조기 최적화 불필요 — 모니터링 등재.
- 우선순위: P2

### PERF-04 — 전역 staleTime 30초 일률 적용
- evidence_level: [검증됨]
- 위치: src/app/providers.tsx:11 (staleTime 30_000)
- 현재: 모든 쿼리 staleTime 30초 동일.
- 문제: 거의 불변 데이터(완료 run summary, run/brief 상세)도 30초 후 stale → 포커스/재마운트 시 재조회. 빠르게 변하는 데이터(approval-queue)는 30초가 길 수도.
- 영향(지표): 원격 pooler 불필요 재조회. 신선도-비용 트레이드오프 미세조정 부재.
- 권고: 쿼리별 차등 — 완료 run/detail은 Infinity 또는 5분, 큐/목록은 30초 유지. refetchOnWindowFocus 정책도 데이터 성격별 검토.
- 우선순위: P2

### PERF-05 — 목록→상세 데이터 prefetch 부재
- evidence_level: [검증됨]
- 위치: candidates/page.tsx:103 등 next/link 상세 이동
- 현재: next/link는 RSC payload는 prefetch하나 CSR 페이지라 데이터(React Query)는 prefetch 안 됨.
- 문제: 목록에서 상세 클릭 시 detail 쿼리를 0부터 시작 → 원격 왕복 대기.
- 영향(지표): 상세 진입 후 데이터 가시 지연.
- 권고: 행 hover/viewport 시 queryClient.prefetchQuery(detail). 또는 목록 응답에 detail 핵심 필드 포함해 setQueryData 시드.
- 우선순위: P2

### PERF-06 — next/image 미사용 (현재 영향 없음, 구조적)
- evidence_level: [검증됨]
- 위치: 전 컴포넌트 — img/next-image 사용 0건, 외부 이미지 0건. next.config.js에 images 설정 없음.
- 현재: 현재 UI에 이미지 자산 없음(아이콘 인라인 SVG/lucide).
- 문제: 향후 Creative 모듈 AI 피팅 이미지/상품 썸네일 렌더 시 img 직접 사용하면 LCP/CLS 회귀 위험.
- 영향(지표): 현재 0. 미래 LCP/CLS 리스크.
- 권고: Creative 자산 표시 도입 시 next/image 의무화 + next.config.js images.remotePatterns 설정. width/height 명시로 CLS 0 유지.
- 우선순위: P3

### PERF-07 — Intl 포맷터(toLocaleString ko-KR) 렌더 시 반복 생성
- evidence_level: [검증됨]
- 위치: candidates/page.tsx:97, candidates/[id]/page.tsx:52-55, performance/page.tsx:114 등
- 현재: 목록 행마다 toLocaleString(ko-KR) 호출. Intl 포맷터 매 렌더 암묵 생성.
- 문제: 20행 기준 미미하나 큰 목록·잦은 리렌더 시 인스턴스 반복 생성 비용.
- 영향(지표): 미미(현 페이지 크기). TBT 0ms 유지 중.
- 권고: 모듈 레벨 Intl.NumberFormat(ko-KR) 싱글톤 재사용.
- 우선순위: P3

---

## 4. 확인했으나 결함 아님 (점검 항목)

- 번들 중복/과대 청크: 없음 [검증됨]
- lucide 트리셰이킹: named import 정상 [검증됨]
- 웹폰트 FOIT/FOUT: next/font·font-face 미사용, 시스템 폰트 스택 → 폰트 로딩 지연 0 [검증됨]
- CSS 크기: globals.css 12줄, 빌드 CSS 14.5 kB(Tailwind purge 정상) [검증됨]
- BE N+1 쿼리: 목록 include(단일 JOIN), 상세 include 일괄, summary/overview는 groupBy/aggregate. N+1 없음 [검증됨]
- 페이지네이션 효율: Promise.all([findMany, count]) 병렬, skip/take, limit max 100 [검증됨]
- DB 인덱스: 필터·정렬 컬럼 복합 인덱스 광범위 정의(@@index 30+개) [검증됨]
- 리스트 가상화: 페이지당 20행 고정 → 불필요 [검증됨]
- 병렬 쿼리: sourcing detail/summary/overview 모두 Promise.all 병렬 — 워터폴 아님 [검증됨]
- CWV 정적 리스크: CLS 0, LCP 1.1-1.3s [검증됨]

---

## 5. BE 응답시간 — 원격 Supabase pooler [추정]

- 관측 쿼리 지연 100-250ms는 ap-northeast-2 pooler 왕복 + 쿼리 실행 합산 [컨텍스트 제공값].
- 연결 풀링: Prisma는 pooler(6543) → pgbouncer transaction mode. connection_limit·pgbouncer=true 파라미터 확인 권고 [미확인 — DATABASE_URL 미열람].
- 캐싱 기회: 거의 불변 데이터(완료 run summary, brief 상세)는 BE 단기 캐시 또는 FE staleTime 상향(PERF-04)으로 왕복 절감.
- 워터폴 중첩 주의: PERF-01(인증 워터폴) + 원격 지연이 곱해짐 — 인증 게이트 병렬화가 BE 부하·체감 모두 개선.

---

## 6. Before/After 기대치 (권고 적용 시) [추정]

| 개선 | Before | After (기대) |
|---|---|---|
| PERF-01 인증 병렬화 | 데이터 가시 400-500ms(직렬) | 200-250ms(병렬) |
| PERF-02 정밀 invalidate | 결정당 N x M 재조회 | 결정당 1-2 쿼리 |
| PERF-05 detail prefetch | 상세 진입 후 왕복 대기 | 즉시 표시(prefetch hit) |

> 수치는 원격 pooler 단일 왕복 100-250ms 가정 기반 [추정]. 적용 후 실측 검증 필요.
