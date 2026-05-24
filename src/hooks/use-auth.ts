'use client';

/**
 * 인증 훅 — GET /api/auth/me + 로그인 + 로그아웃(BE revoke).
 *
 * 옵션 C Phase 2 (2026-05-23, 이서현):
 *  - access token 은 HttpOnly cookie `cig_access` SSoT — JS 접근 0.
 *  - me 쿼리는 cookie 자동 송신으로 동작. token 헤더 불요, 토큰 유무도 JS 에서 확인 불가.
 *  - useLogin: 응답 body.token 은 BE backwards-compat 일시 유지되지만 FE 는 무시(localStorage 저장 X).
 *  - useLogout: clearToken 호출 0 (localStorage 미사용). BE revoke 후 hard navigation /login.
 *
 * 2026-05-23 결함 후속 수정 (이서현 — LOGOUT-CLIENT-RACE / CONSOLE-NOISE-LOGIN-401):
 *  - useMe 호출은 보호 페이지 컨텍스트(AuthGuard / TopBar / 사이드바 / 각 페이지)에서만 발생.
 *    LoginPage 의 useMe 호출은 제거됨 — middleware 가 SSR 단계에서 인증자(/login → /) /
 *    미인증자(보호 → /login) 라우팅을 처리하므로 LoginPage 는 미인증자 컨텍스트만 도달.
 *    => /login 직접 진입 시 me 호출 0건 → 콘솔 401 0건 보장 (CONSOLE-NOISE-LOGIN-401 해소).
 *  - useLogout 은 `window.location.replace('/login')` hard navigation — router.replace SPA
 *    transition 이 cookie clear 응답 도착 + queryClient.clear 후 me 재발화 race 안에서 보호 셸
 *    스켈레톤을 영구 노출시키던 결함 해소 (LOGOUT-CLIENT-RACE).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { AuthUser, LoginResult } from '@/types';

export const AUTH_ME_KEY = ['auth', 'me'] as const;

/**
 * me 쿼리 — cookie 기반(Phase 2).
 *
 * 호출 컨텍스트: 보호 페이지 (AuthGuard / TopBar / 사이드바 / 각 페이지 훅).
 * LoginPage 에서는 호출하지 않음 — middleware 가 SSR 단계에서 라우팅 처리.
 *
 * 동작: cookie 가 있으면 200 + user 캐시, 없으면 BE 401 → silent refresh → 실패 시 bailToLogin
 * hard navigation. staleTime 60s — page navigation 마다 me 재호출 방지(불필요한 BE 호출 0).
 */
export function useMe() {
  return useQuery<AuthUser, ApiError>({
    queryKey: AUTH_ME_KEY,
    queryFn: () => api.get<AuthUser>('/api/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation<LoginResult, ApiError, { email: string; password: string }>({
    // 응답 body 의 token 은 BE backwards-compat 동안 일시 포함되지만 FE 는 사용하지 않는다.
    // 인증은 BE 가 Set-Cookie 로 발급하는 cig_access (15m) + cig_refresh (30d) HttpOnly cookie 가 SSoT.
    // body.token 을 localStorage 에 저장하면 XSS 탈취 표면이 다시 노출 + cookie/storage drift 위험 →
    // 자기합리화 0, body.token 무시가 cookie SSoT 정책 정합.
    mutationFn: (body) => api.post<LoginResult>('/api/auth/login', body),
    onSuccess: (data) => {
      // user 만 me 캐시 시드 — 다음 useMe 호출이 staleTime 안이면 BE 호출 0.
      queryClient.setQueryData(AUTH_ME_KEY, data.user);
    },
  });
}

/**
 * 로그아웃 훅 — BE revoke (await) + 클라이언트 캐시 정리 + /login hard navigation.
 *
 * 반환 함수 시그니처: `() => void` (호출자는 await 불필요 — 내부에서 비동기 처리).
 * BE call 은 await — cookie clear 응답을 받은 후에 navigation 트리거 (race 차단).
 *
 * Phase 2: localStorage 정리 코드 제거 (cig_token 미사용). cookie clear 는 BE 가 logout 응답에서 수행.
 * 네트워크 실패 내성: BE call 이 실패해도 (catch 로 무시) 클라이언트 캐시 정리 + 라우팅은 항상 수행.
 *
 * 2026-05-23 결함 후속 수정 (이서현 — LOGOUT-CLIENT-RACE):
 *  - 이전: `router.replace('/login')` SPA navigation, BE call fire-and-forget.
 *  - 결함:
 *    (a) router.replace SPA transition 동안 queryClient.clear 후 me 가 다시 fetch 발화될 수 있어
 *        AuthGuard children 렌더 유지 → ProtectedShellSkeleton 영구 노출 (사용자 walk 발견).
 *    (b) middleware /login + cookie 분기 (인증자 자동 / redirect) 가 추가된 후, hard navigation
 *        + fire-and-forget BE call 조합 시 race 발생 — BE cookie clear 응답이 navigation abort 로
 *        도착 못 함 → /login 진입 시 cookie 살아있음 → middleware 가 / 로 redirect → 로그아웃 실패
 *        루프 (e2e auth.spec '로그아웃하면 /login 으로 이동한다' fail).
 *  - 수정: BE call 을 `await` — cookie clear 응답이 확실히 도착한 후 (Set-Cookie 적용 완료) 에만
 *    `window.location.assign('/login')` 발화. middleware /login 분기가 cookie 없음 확인 → 통과.
 *    네트워크 실패 시에도 catch 후 navigation 진행 — 그 경우 cookie 가 남아있을 수 있지만 cookie TTL
 *    (access 15m / refresh 30d) 만료 또는 다음 로그인 회전이 fallback. 사용자가 무한 루프에 갇히는
 *    상황은 없음 (middleware /login + cookie → / 로 가긴 하지만 사용자가 인지하고 다시 로그아웃).
 *  - 내부 `void` 즉시 실행 패턴: 호출자 시그니처를 동기로 유지하면서 async 내부 처리.
 *  - `queryClient.clear()` 는 navigation 직전 — defense-in-depth 로 me 쿼리 재발화 차단.
 *  - 이미 /login 이면 멱등 스킵 (api.ts bailToLogin 패턴 정합).
 */
export function useLogout() {
  const queryClient = useQueryClient();
  return () => {
    void (async () => {
      // BE revoke await — Set-Cookie clear 응답 도착 후에만 navigation. fetch abort race 차단.
      // 401 / 네트워크 실패는 catch 흡수 (api.ts silent refresh exempt 로 logout 자체는 직접 ApiError).
      try {
        await api.post('/api/auth/logout');
      } catch {
        // 무시 — navigation 은 항상 수행.
      }
      queryClient.clear();
      if (typeof window !== 'undefined') {
        // 이미 /login 이면 무한 navigation 방지 (멱등 가드 — api.ts bailToLogin 정합).
        // window.location.assign 사용 사유: api.ts bailToLogin 의 동일 패턴 — refresh.spec 에서 검증됨.
        if (window.location.pathname !== '/login') {
          window.location.assign('/login');
        }
      }
    })();
  };
}
