/**
 * CIG OS API 클라이언트 — BE(4100) 표준 응답 ({success,data,error}) 언래핑 + cookie 인증 + silent refresh.
 *
 * 토큰 모델 (옵션 C Phase 2, 2026-05-23 — BE auth-cookies.ts 정합):
 *  - access token (15분): **HttpOnly Secure SameSite=Strict cookie `cig_access`**. JS 접근 불가.
 *    모든 fetch 가 `credentials: 'include'` 로 자동 송수신 — Authorization 헤더 불요.
 *  - refresh token (30일): HttpOnly cookie `cig_refresh` (Phase 1 부터 cookie). 동일하게 자동 송수신.
 *
 * Phase 1→2 전환 결정 (Iron Law — 자기합리화 0):
 *  - Phase 1 BE: `extractToken` 이 cookie 우선 + Authorization Bearer fallback(backwards-compat).
 *  - Phase 2 FE: Authorization 헤더 송신 중단(`authHeader()` 제거). 모든 인증은 cookie 자동 송신.
 *  - BE login 응답의 `data.token` 은 backwards-compat 일시 유지되나 FE 는 **무시**(아래 useLogin 코멘트 참조).
 *    이유: cookie 가 SSoT — body.token 을 localStorage 저장하면 XSS 탈취 표면이 다시 노출 + cookie/storage
 *    이중화로 갱신 race 위험. body.token 무시가 cookie SSoT 정책 정합.
 *
 * Silent refresh 정책 (Phase 2 동일):
 *  - 401 응답을 받으면(요청이 /api/auth/refresh 자신이 아닐 때) POST /api/auth/refresh 자동 호출.
 *  - refresh 성공(200) → BE 가 새 `cig_access` cookie 를 회전 응답. FE 는 응답 body 의 token 을
 *    저장할 필요 없음(cookie 가 SSoT). 원 요청 1회 재시도(retried=true → 두 번째 401 은 그냥 throw).
 *  - 동시 다중 401 발생 시 mutex(refreshPromise) 로 refresh 1회만 실행, 나머지는 동일 promise 대기.
 *  - refresh 자체가 401(만료/탈취) 또는 재시도 후에도 401 → /login hard navigation (BE 가 cookie clear).
 */
// CR-fix B6-2 (frontend-review 2026-05-26, 조현우):
//   기존 fallback `'http://localhost:4100'` 은 production 빌드 시 NEXT_PUBLIC_API_BASE 누락되면
//   클라이언트 번들에 평문 박혀 mixed-content + drift 표면.
//   next.config.js:68 의 `env.NEXT_PUBLIC_API_BASE ?? ''` (relative URL — rewrites 가 처리) 와 fallback 통일.
//   production 빌드 시 미설정이면 console.error 로 빌드 단계 가시화 (fail-fast 보강 의제는 별 PR).
const API_BASE_RAW = process.env.NEXT_PUBLIC_API_BASE;
if (typeof window === 'undefined' && process.env.NODE_ENV === 'production' && !API_BASE_RAW) {
  // SSR 빌드 단계 — production NODE_ENV 인데 env 미설정 시 빌드 로그에 명시.
  // Throw 는 별 PR (CI 빌드 fail-fast 정합 + staging 검증 후 도입).
  console.error('[CR-fix B6-2] NEXT_PUBLIC_API_BASE not set in production build — falling back to relative URL. Verify deploy env.');
}
const API_BASE = API_BASE_RAW ?? '';

const REFRESH_PATH = '/api/auth/refresh';
const LOGIN_PATH = '/login';

/**
 * Silent refresh 제외 경로 — 인증 자체 엔드포인트는 401 을 "세션 만료"로 가리지 않는다.
 *
 *  - /api/auth/login  : 자격증명 오류(INVALID_CREDENTIALS, 401)는 사용자 입력 결함이지 세션 만료가 아니다.
 *                       silent refresh 가 발동하면 (a) 새 로그인 시도에 refresh cookie 가 없거나 무효라
 *                       refresh 자체도 401 → bailToLogin → "세션 만료" alert 로 오염된다.
 *  - /api/auth/refresh: 본인. 무한루프 차단.
 *  - /api/auth/logout : 이미 만료된 세션 정리 의도. 401 이면 어차피 정리 끝 — refresh 불필요.
 *  - /api/auth/register: 부트스트랩(무인증) 또는 OWNER/ADMIN 인증 모두에서 401 의미가 다양 — silent refresh 적용 안전 영역 아님.
 */
const SILENT_REFRESH_EXEMPT = new Set<string>([
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/register',
]);

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Phase 2 (2026-05-23): Authorization 헤더 송신 중단 — cookie 가 인증 SSoT.
// 이전 `authHeader()` 는 제거. BE `extractToken` 의 헤더 fallback 은 backwards-compat 동안 유효하지만
// FE 는 더 이상 헤더를 송신하지 않는다(cookie 자동 송신으로 충분).

/**
 * Refresh mutex — 동시 다중 401 발생 시 1회만 refresh 실행.
 *
 * 단일 in-flight promise 슬롯. acquireRefresh() 호출 시:
 *  - 이미 진행 중이면 그 promise 를 반환(대기 후 결과 공유).
 *  - 아니면 새 promise 생성 후 슬롯에 저장. 완료/실패 시 슬롯 비우기(다음 401 도래 대비).
 *
 * 반환값: refresh 성공 여부(boolean). 실패 시 호출부가 토큰 클리어 + /login 처리.
 * 본 함수는 ApiError 를 던지지 않는다 — 401→ApiError→catch→재호출 무한루프 방지.
 */
let refreshPromise: Promise<boolean> | null = null;

async function performRefresh(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    // 주의: api.request 가 아닌 직접 fetch — 재귀(refresh 내부에서 또 401→refresh) 차단.
    // body 없음, credentials:'include' 로 HttpOnly refresh cookie 자동 송신.
    // Phase 2: 성공 시 BE 가 새 cig_access cookie 를 회전 응답 — FE 는 body 의 token 을 저장하지 않음
    // (cookie 가 SSoT). 단지 200/!ok 만 boolean 으로 환원.
    const res = await fetch(`${API_BASE}${REFRESH_PATH}`, {
      method: 'POST',
      credentials: 'include',
    });
    // 진단 로깅 (HBA 2026-05-31) — 이전엔 무로깅이라 silent refresh 실패 원인 파악이 어려웠음.
    //   토큰/cookie 값은 미출력(HttpOnly — JS 접근 불가). dev 한정(production 노이즈 회피).
    if (!res.ok && process.env.NODE_ENV !== 'production') {
      console.warn(`[silent-refresh] /api/auth/refresh 실패 status=${res.status} — /login 이동 예정`);
    }
    return res.ok;
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[silent-refresh] 네트워크/abort 실패 — /login 이동 예정', err);
    }
    return false;
  }
}

function acquireRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = performRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/**
 * Silent refresh 실패 시 — /login hard navigation.
 *
 * Phase 2 (cookie SSoT): localStorage 정리 항목 없음 — BE 가 refresh 실패 분기에서
 * cig_access / cig_refresh 둘 다 cookie clear 응답한다. FE 는 navigation 만 책임.
 * window.location.assign 사용 사유: 본 모듈은 react-router 컨텍스트 외부에서 호출될 수 있고,
 * SPA 캐시(React Query 등)를 완전히 폐기해야 잔여 401 루프가 없다.
 */
function bailToLogin(): void {
  if (typeof window === 'undefined') return;
  // 이미 /login 이면 무한 redirect 방지.
  if (window.location.pathname !== LOGIN_PATH) {
    window.location.assign(LOGIN_PATH);
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  retried = false,
): Promise<T> {
  // 본문이 있을 때만 Content-Type: application/json 을 설정한다.
  // 본문 없는 POST(예: QA 실행, refresh, logout)에 json content-type 만 붙으면
  // Fastify 가 FST_ERR_CTP_EMPTY_JSON_BODY(400, "json인데 빈 본문")로 거부하기 때문.
  // Phase 2: Authorization 헤더 미송신 — cookie 자동 송신(credentials:'include') 이 인증 경로.
  const hasBody = body !== undefined;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: hasBody ? { 'Content-Type': 'application/json' } : {},
    body: hasBody ? JSON.stringify(body) : undefined,
    // cig_access + cig_refresh cookie 자동 송수신 — CORS BE 측 credentials:true 와 정합.
    credentials: 'include',
  });

  // 401 silent refresh — 인증 자체 엔드포인트(login/refresh/logout/register) 제외 + 미재시도.
  // 인증 엔드포인트의 401 은 의미가 "세션 만료"가 아님(자격증명/탈취/멱등) → 원본 ApiError 그대로 throw.
  if (res.status === 401 && !retried && !SILENT_REFRESH_EXEMPT.has(path)) {
    const ok = await acquireRefresh();
    if (ok) {
      // 새 access 로 1회 재시도.
      return request<T>(method, path, body, true);
    }
    // refresh 실패 → 토큰 클리어 + /login.
    bailToLogin();
    // 이 throw 는 caller(useQuery 등) 가 isError 로 전환되도록 정상 흐름.
    throw new ApiError(401, 'UNAUTHORIZED', '세션이 만료되었습니다. 다시 로그인해 주세요');
  }

  // 재시도 후에도 401 → 보호 자원 접근 불가 = 세션 무효 → bail.
  // (인증 엔드포인트는 SILENT_REFRESH_EXEMPT 로 위 분기를 못 타므로 여기 도달 0 — retried=false 로 끝남.)
  if (res.status === 401 && retried) {
    bailToLogin();
  }

  const json = await res
    .json()
    .catch(() => ({ success: false, error: { code: 'PARSE_ERROR', message: '응답 파싱 실패' } }));
  if (!res.ok || !json.success) {
    throw new ApiError(res.status, json.error?.code ?? 'UNKNOWN', json.error?.message ?? '요청 실패');
  }
  return json.data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};
