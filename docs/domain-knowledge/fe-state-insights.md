# FE 상태관리 인사이트 (박준서)

> React Query 캐싱 전략 / 무효화 패턴 / 인증 게이트 상태 흐름.

## 2026-05-23: PERF-02 mutation 정밀 무효화 (광역 → prefix 좁힘)
- **발견**: 모든 mutation onSuccess 가 도메인 전체 키(`keys.all`)를 invalidate → 단건 결정/생성 후 캐시된 모든 페이지·필터 조합 + 무관 detail 까지 재조회. React Query v5 의 `invalidateQueries({ queryKey })` 는 **prefix 매칭**이므로, 키 팩토리에 중간 prefix 헬퍼(`lists()`/`details()`/`briefsRoot()`/`approvalRoot()`/`briefDetailRoot()`)를 추가하면 영역별로 좁힐 수 있다.
- **이유**: queryKey 계층 구조([domain, level, ...args])에서 한 단계 위 prefix 를 무효화하면 그 하위 모든 변형(필터/페이지)만 정확히 매칭하고 형제 영역(detail vs list)은 건드리지 않는다. 리스트는 `refetchType: 'active'` 로 현재 마운트된 쿼리만 즉시 재조회하고 백그라운드 캐시는 stale 표시만 → 다음 마운트 시 자연 갱신. detail 은 단건 키(`detail(id)`)로 정확히 1건만.
- **적용**:
  - `use-candidates.ts`: 결정/watchlist → `lists()`(active) + `detail(candidateId)`. (이전 `candidateKeys.all`)
  - `use-creative.ts`: createBrief → `briefsRoot()`(active) / generate·QA → `brief(id)` + `approvalRoot()`(active) / approvalDecision → `approvalRoot()`(active) + `briefDetailRoot()`. (vars 에 briefId 없어 brief 상세 prefix 로 — briefId 추가 시 단건으로 좁힐 것)
  - `use-sourcing.ts`: createRun → `lists()`(active). (run 상세/요약 불변)
  - `use-connector.ts`: createDraft → `lists()`(active).
  - `use-performance.ts`: 이미 `overview()` 단일 키 → 변경 없음.
- **다음**: PERF-05(detail prefetch on hover) 도입 시 prefetchQuery 키도 동일 팩토리 재사용. 낙관적 setQueryData 단건 갱신은 BE 응답 형태(SourcingCandidate)가 detail 형태(SourcingCandidateDetail)와 달라 보류 — detail 재조회가 안전.

## 2026-05-23: PERF-01 인증 게이트 워터폴 제거 (토큰 게이트 1차 / me 비차단 검증)
- **발견**: AuthGuard 가 `useMe()` pending 동안 children 을 미렌더(isLoading 게이트) → 보호 페이지 데이터 쿼리가 me 응답 완료 후에야 발화하는 직렬 워터폴(me 왕복 + page query 왕복 순차).
- **이유**: 보호 페이지 데이터는 localStorage 토큰만 있으면 호출 가능 → me 검증과 병렬 가능. 게이트를 "토큰 유무"(동기, localStorage) 1차로 바꾸면 토큰 존재 시 즉시 children 렌더(페이지 쿼리 즉시 발화) + useMe 는 백그라운드 검증으로 두고 401(isError)일 때만 리다이렉트.
- **보안 불변**: 토큰 없으면 children 비렌더 + 즉시 /login(보호 콘텐츠 미노출). 무효 토큰은 페이지 쿼리도 BE 에서 401 → 데이터 유출 없이 곧 리다이렉트. mounted 게이트(SSR/hydration 일치) + 401 리다이렉트 동작 보존.
- **변경**: `auth-guard.tsx` — `useMe()` 에서 `data`/`isLoading` 게이트 제거, `isError` 만 사용. `if (isLoading)` early-return 삭제, `if (isError || !user)` → `if (isError)` 로 축소. mounted/hasToken/redirect effect 는 그대로.
- **다음**: 중장기 — Next middleware 라우트 보호 + RSC HydrationBoundary 초기 데이터 프리페치로 CSR 워터폴 자체 제거(audit 권고 b).

## 2026-05-23: 검증 환경 — Next dev 서버 stale chunk 404 함정
- **발견**: 장시간 가동된 `next dev`(3002) 가 HTML 에 `?v={timestamp}` chunk URL 을 내보내는데 그 chunk 가 404 → React 미하이드레이션 → submit 핸들러 미부착 → 폼 제출이 fetch 를 발화 못 함(BE 로 0 요청). Playwright 트레이스에서 `/_next/static/chunks/main-app.js` 404 + console 404 다발로 확인.
- **이유**: dev 서버가 편집 후 recompile 상태로 드리프트. typecheck/build 는 정상이라 코드 결함 아님 — 순수 환경 문제.
- **검증 우회**: production build(`next build`) 후 `next start` 로 stable hashed chunk 서빙 시 정상. 단 BE CORS allowlist 가 `http://localhost:3002` 고정(`server/src/index.ts:28` DEFAULT_CORS_ORIGINS)이라 대체 포트(3003)에서는 브라우저 origin 불일치로 "Failed to fetch" → E2E 는 반드시 3002 origin 필요.
- **다음**: E2E 실행 전 FE dev 서버 재시작(stale chunk 클리어) 권장. CI 는 build+start 로 결정적. BE CORS 에 테스트 포트 추가 시 `CORS_ORIGINS` env(쉼표구분).
