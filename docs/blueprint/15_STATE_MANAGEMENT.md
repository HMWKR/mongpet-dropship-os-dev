# 15. 상태 관리

## 개요

| 상태 종류 | 도구 | 위치 |
|---|---|---|
| 서버 상태 (fetch / mutate / cache) | **TanStack React Query 5.59** | `src/hooks/use-*.ts` (30 훅) |
| 인증 상태 | React Query `useMe()` + Cookie (BE SSoT) | `src/hooks/use-auth.ts` |
| URL/route 상태 | Next 14 App Router | `src/app/**` + `useSearchParams` |
| Form 상태 | **react-hook-form 7.76 + Zod resolver** | 각 form 컴포넌트 |
| 로컬 UI 상태 | `useState`/`useReducer` | 컴포넌트 내부 |
| LocalStorage 영속 | 직접 `window.localStorage` | sidebar accordion / theme |
| 전역 Context | 사용 안 함 [확인 필요 — src/store/ 미확인] | — |

> **결정**: 명시적 Zustand/Redux/Recoil 등 전역 상태 라이브러리 미사용. React Query 가 서버 상태 SSoT 역할.

## 로컬 상태

- 컴포넌트별 `useState` 패턴 (예: `sidebar.tsx:274` `[accordionState, setAccordionState]`)
- Form 상태는 react-hook-form 으로 격리
- 모달 open/close 는 컴포넌트 내부 `useState`

## 전역 상태

- **React Query QueryClient** 가 사실상 전역 — `src/app/layout.tsx` 또는 `(protected)/layout.tsx` 에서 `QueryClientProvider` 래핑 [추정]
- `@tanstack/react-query-devtools` 가 devDeps 에 있어 dev 환경 디버깅 가능
- Theme 상태는 `next-themes` [추정 — `theme-toggle.tsx` 존재] 또는 직접 localStorage + class toggle

## 서버 상태 (React Query) — 30 훅

### Cache key 패턴

각 훅이 자기 도메인 prefix 사용 (정확한 형식은 훅 파일 grep 필요 — 일반 패턴):
```typescript
['candidates', { filters, page }]
['candidates', candidateId]
['candidates', candidateId, 'tags']
['candidates', candidateId, 'comments']
['candidates', candidateId, 'ranking-history']
['sourcing-runs', { status, sort }]
['sourcing-runs', runId]
['creative', 'briefs']
['creative', 'assets', assetId]
['creative', 'posts']
['connector', 'jobs']
['ads-spy', { handPicked }]
['ads-spy', adId, 'engagement-history']
...
```

### Invalidation 흐름

| Mutation | invalidates |
|---|---|
| 후보 결정 (PATCH /candidates/:id) | `['candidates']` (목록·상세·winning 모두) |
| 태그 부여/해제 | `['candidates', id, 'tags']` + 후보 목록 (태그 필터 영향) |
| 코멘트 추가 | `['candidates', id, 'comments']` |
| Sourcing run 시작 | `['sourcing-runs']` + 후보 목록 (138ms 비동기 후 polling) |
| Brief 생성 | `['creative', 'briefs']` |
| Asset 생성 | `['creative', 'assets']` + `['creative', 'approval-queue']` |
| Connector dry-run / create-draft | `['connector', 'jobs']` |
| Post schedule/publish | `['creative', 'posts']` + `['creative', 'posts', id, 'metrics']` |
| Channel Account 연결/해제 | `['channel-accounts']` |
| Notification Rule CRUD | `['notification-rules']` |
| Cost Log 자동 기록 | `['creative', 'cost-logs']` |
| Rights Review 일괄 승격 | `['rights-review']` + `['candidates']` (권리 status 변경) |
| Watermark 자동 감지 | `['candidates', id]` (imageRightsStatus 갱신) |

> 정확한 `queryClient.invalidateQueries({ queryKey })` 호출은 각 mutation 의 `onSuccess` 콜백 — 훅 파일 grep 필요.

### Stale time / refetch 정책 [추정]

| 데이터 | staleTime | refetch |
|---|---|---|
| 후보 목록 / 상세 | 5초 [추정] | window focus 시 |
| 메트릭 / 시계열 | 30초 [추정] | 명시 trigger |
| 채널 자격증명 (민감) | 0 (항상 stale) | mutation 후 즉시 |
| sourcing run 진행 중 | refetchInterval 2~5초 [추정 — 138ms 비동기 패턴 polling] |

## Form 상태

### react-hook-form 패턴

```typescript
const form = useForm<BrandGuideInput>({
  resolver: zodResolver(brandGuideSchema),
  defaultValues: { brandName: '', colorPalette: {...} },
});

const onSubmit = form.handleSubmit(async (data) => {
  await createMutation.mutateAsync(data);
});
```

### 사용처

- `brand-guide-form.tsx`
- `notification-rules/rule-form.tsx`
- `rights-review/rights-evidence-form.tsx`
- `candidates/tag-editor.tsx`
- `candidates/channel-variants-editor.tsx`
- `candidates/comment-thread.tsx`
- 로그인 폼 (`login/page.tsx`)
- Sourcing run new form
- Sourcing Request new (`sourcing-requests/new/page.tsx`)

## 캐싱 구조

### React Query Cache

- 메모리만 (persist 안 함) [확인 필요 — `@tanstack/react-query-persist-client` 미사용 추정]
- prefetch 패턴: 라우트 진입 시 `useQuery` 호출 → `<Suspense>` 또는 isLoading 처리

### Cookie

- `__Host-cig_access` / `__Host-cig_refresh` — BE 가 SSoT, FE 는 자동 송수신만

### LocalStorage

| key | 값 | 사용처 |
|---|---|---|
| `mongpet-sidebar-collapsed-groups` | JSON `{ [heading]: boolean }` (collapsed 만 저장) | `sidebar.tsx` accordion |
| Theme key | dark/light/system | `next-themes` 또는 theme-toggle 직접 [확인 필요] |

### 보안

- **localStorage 에 token 저장 0** ([검증됨] `src/lib/api.ts:67` "Phase 2: Authorization 헤더 송신 중단")
- XSS 탈취 표면 차단 — cookie HttpOnly 가 SSoT

### Prototype pollution 차단 ([검증됨] `sidebar.tsx:232` CR-fix W6-3)

```typescript
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// JSON.parse 후 prototype-less object + boolean 키만 화이트리스트
```

## 401 Silent Refresh 흐름 ([검증됨] `src/lib/api.ts:81-122`)

```
fetch → 401 응답 (refresh-exempt 아님 + retried=false)
  ↓
acquireRefresh() (mutex — refreshPromise 슬롯 단일)
  ├─ 진행 중 promise 있으면 그 promise await
  └─ 없으면 새 promise 생성 + 슬롯 저장
       ↓
       performRefresh(): POST /api/auth/refresh (direct fetch — 재귀 차단)
         ├─ 200 → return true → 원 요청 재시도 1회 (retried=true)
         │         → 성공 (200 envelope 언래핑) or 두 번째 401 → bailToLogin
         └─ !ok → return false → bailToLogin('/login')
```

### bailToLogin 보안

```typescript
function bailToLogin() {
  // localStorage 정리 항목 없음 — BE 가 cookie clear 응답
  // window.location.assign 사용 — react-router 컨텍스트 외부 호출 + SPA 캐시 폐기
  if (window.location.pathname !== LOGIN_PATH) {
    window.location.assign(LOGIN_PATH);
  }
}
```

## 상태 변경 흐름 (예: 후보 결정)

```
[Component]
  ├─ const { mutate, isPending } = useDecideCandidate()
  └─ <button onClick={() => mutate({ candidateId, decision: 'APPROVE' })}>

useDecideCandidate (use-candidates.ts)
  └─ useMutation({
       mutationFn: (input) => api.patch(`/api/candidates/${input.candidateId}`, input),
       onSuccess: () => {
         queryClient.invalidateQueries({ queryKey: ['candidates'] });
         // optimistic: 단일 후보 상세도 즉시 갱신
         toast.success('승인되었습니다');
       },
       onError: (e: ApiError) => toast.error(e.message),
     })

[Toast] sonner — Promise toast 또는 success/error 분기
```

## 개선 필요 사항

| 영역 | 개선 |
|---|---|
| Cache key 표준 | 도메인별 key factory (`candidateKeys.detail(id)`) 패턴 적용 — 현재는 inline 추정 |
| Optimistic update | mutation 의 `onMutate` 활용 (현재는 invalidate 기반) [확인 필요] |
| Prefetch on hover | 후보 목록에서 카드 hover 시 상세 prefetch — 미사용 [추정] |
| Persist cache | offline-first 미고려. `persistQueryClient` 도입 의제 |
| Suspense 통합 | React 18 Suspense + `useSuspenseQuery` 미사용 [추정] |
| FE 단위 테스트 | 30 훅 단위 테스트 0건 — vitest + @testing-library/react-hooks 도입 의제 (20번 문서 참조) |

## 관련 파일

- `src/hooks/use-*.ts` — 30 React Query 훅
- `src/lib/api.ts` — fetch wrapper + silent refresh mutex
- `src/lib/auth.ts` — `hasRole()`
- `src/hooks/use-auth.ts` — `useMe`/`useLogin`/`useLogout`
- `src/components/layout/sidebar.tsx` — localStorage accordion + 보안 PROTO_KEYS
- `src/app/layout.tsx` / `(protected)/layout.tsx` — QueryClientProvider [추정]
- `package.json` — `@tanstack/react-query` 5.59 / `@tanstack/react-query-devtools` / `react-hook-form` 7.76 / `@hookform/resolvers` 3.10
- `docs/blueprint/11_COMPONENTS_AND_MODULES.md` — 30 훅 그룹별 매핑
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — 인증 cookie 흐름

## 확인 필요 사항

- [확인 필요] QueryClientProvider 정확한 위치 (root layout vs protected layout).
- [확인 필요] 각 훅의 정확한 cache key + staleTime + refetch 정책 — 본 문서는 일반 패턴 추정.
- [확인 필요] Optimistic update 사용 여부 — 후보 결정 / 자산 승인 같은 빈번 mutation 에서.
- [확인 필요] `next-themes` 또는 직접 theme 구현 — `theme-toggle.tsx` grep 필요.
- [확인 필요] `src/store/` 또는 `src/contexts/` 디렉토리 존재 — 본 문서는 사용 안 함 추정.
- [추정] Sourcing run 진행 중 polling — refetchInterval 패턴 (138ms 비동기 + 클라이언트 polling) 일반적이나 정확 구현 미확인.
