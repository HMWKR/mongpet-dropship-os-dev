# 18. 에러 처리

## 개요

- **BE 표준 envelope**: `{ success: false, error: { code, message } }`
- **에러 매핑 SSoT**: `server/src/index.ts:253-282` `setErrorHandler`
- **정보 노출 차단 (SEC-03)**: 스택 / DB 제약명 / 절대경로 / 소스라인 절대 클라이언트 노출 X — 서버 로그 only
- **FE 사용자 피드백**: sonner toast (success/error/loading) + 한국어 alert + 페이지 graceful (깨지지 않음)

## 사용자 입력 에러 (Zod / Validation)

| 상황 | 처리 |
|---|---|
| Zod safeParse 실패 (라우트 진입 시) | 400 `VALIDATION_ERROR` "요청이 올바르지 않습니다" + sonner toast |
| react-hook-form 검증 실패 | 폼 inline 메시지 (FE 검증) |
| Prisma `PrismaClientValidationError` | 400 `VALIDATION_ERROR` (필드 구조 미노출, 일반화) |

## 서버 에러 (Prisma 코드 매핑)

| Prisma code | HTTP | code | 메시지 |
|---|:-:|---|---|
| `P2025` | 404 | `NOT_FOUND` | "대상을 찾을 수 없습니다" |
| `P2002` | 409 | `CONFLICT` | "이미 존재하는 값입니다" |
| `P2003` | 400 | `VALIDATION_ERROR` | "참조하는 대상이 올바르지 않습니다" |
| `P2021` | (healthz 503 + table 명시) | — | "테이블 미마이그레이션" |
| `P1000` | (DB 연결 실패) | 500 | "DB 인증 실패" — raw password percent-encode 시 발생 |
| `P1001` | (DB unreachable) | 503 (healthz) | — |
| 그 외 | 500 | `INTERNAL` | "서버 오류가 발생했습니다" |

## 네트워크 에러

| 상황 | FE 처리 |
|---|---|
| BE 다운 / `fetch failed` | sonner toast.error + React Query retry (3회 default) |
| Timeout | retry → 실패 시 graceful (페이지 유지) |
| CORS 거부 | 콘솔 에러 + sonner alert |
| 401 (정상 만료) | silent refresh mutex → POST /refresh → 재시도 1회 |
| 401 (refresh 실패) | bailToLogin('/login') hard navigation |
| 403 (RBAC 거부) | 한국어 alert "권한이 없습니다" + 페이지 유지 |
| 429 (rate-limit) | 한국어 alert "잠시 후 다시 시도해 주세요" + 1분 대기 |
| 5xx | sonner toast.error + 재시도 버튼 |

## 인증 에러

| 상황 | 처리 |
|---|---|
| 로그인 자격증명 오류 | 401 `INVALID_CREDENTIALS` + 한국어 alert ("이메일 또는 비밀번호가 올바르지 않습니다") + silent refresh **비발동** (login 은 exempt) |
| login rate-limit 10/min 초과 | 429 + 알림 |
| JWT 미검증 | 401 `UNAUTHORIZED` + silent refresh 발동 |
| Cookie 정합 깨짐 (FE prod / BE dev) | 보호 라우트 100% /login redirect (인증 자체 불가) — DEPLOY.md §3.5 |
| RefreshToken REVOKED 감지 | 사용자 전체 token 일괄 revoke + bailToLogin (탈취 의심) |

## DB 에러

| 상황 | 처리 |
|---|---|
| 마이그레이션 미적용 (P2021) | /healthz 503 degraded + 테이블명 명시 (운영자 즉시 인지) |
| DB 연결 실패 (P1001) | /healthz 503 |
| Prisma 라이브러리 미생성 | 부팅 시 require 에러 → main() 실패 → process.exit |
| pgvector extension 부재 | /image-search 호출 시 500 [추정] |
| RLS policy 위반 | 일반 에러 (postgres 역할 BYPASSRLS 이므로 거의 발생 X) |
| 트랜잭션 deadlock | retry [추정 — Prisma 기본] |

## petshop 연동 에러

| 상황 | 처리 |
|---|---|
| HMAC 서명 mismatch | petshop 401 → 한국어 alert "Connector 인증 실패 — 시크릿 확인" + Job FAILED |
| Token 만료 | petshop 401 → 갱신 안내 |
| schemaVersion drift | petshop 422 → 알림 "버전 불일치 — 양 시스템 동시 배포 필요" |
| petshop 502/timeout | ExportJob FAILED + 운영자 수동 재시도 |
| Idempotency key 충돌 | petshop 409 → 동일 키 재요청 (멱등) |

## 외부 어댑터 에러 (도매·ads-spy·CV)

| 상황 | 처리 |
|---|---|
| 도매 API 5분 윈도우 3회 실패 | Circuit Breaker OPEN (30분) → 모든 호출 즉시 차단 + mock fallback |
| 도매 rate-limit | 429 → 지수 backoff |
| ads-spy API 실패 | sync job 실패 영속 + 다음 cron 재시도 |
| OpenAI rate-limit (CLIP/generate) | retry 3회 → CreativeGenerationJob FAILED |
| 워터마크 감지 API 실패 | imageRightsStatus UNKNOWN 유지 + 수동 검토 안내 |
| Naver Datalab 일 1000회 초과 | MockTrendAdapter fallback |
| Supabase Storage presign 실패 | 한국어 alert "업로드 준비 실패 — 다시 시도" |

## 한국어 alert 표준 메시지

| 영역 | 메시지 |
|---|---|
| 일반 mutation 실패 | "처리에 실패했습니다. 잠시 후 다시 시도해 주세요" |
| 권한 거부 | "권한이 없습니다" |
| 세션 만료 | "세션이 만료되었습니다. 다시 로그인해 주세요" |
| 자격증명 오류 | "이메일 또는 비밀번호가 올바르지 않습니다" |
| Rate limit | "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요" |
| 네트워크 | "네트워크 연결을 확인해 주세요" |
| Connector | "petshop 연결이 불안정합니다. 잠시 후 재시도해 주세요" |
| Validation | "입력값을 확인해 주세요" |
| 빈 상태 | "아직 [후보/Brief/post] 가 없습니다" |
| 성공 | "[승인/저장/발행/생성/삭제] 되었습니다" |

## 현재 부족한 에러 처리

| 영역 | 부족 |
|---|---|
| 전역 Error Boundary | Next 14 의 `error.tsx` 활용 미확인 [확인 필요] |
| Network offline 감지 | navigator.onLine 모니터링 미사용 [추정] |
| Stale-while-revalidate UX | React Query background refetch 시 시각 피드백 약함 [추정] |
| Sentry 통합 | 미주입 (`.env.production.example` placeholder) |
| 실패 큐 / 재시도 UI | 사용자가 명시적으로 재시도할 수 있는 모달 미확인 |
| Form 검증 메시지 일관성 | 폼별 메시지 미정렬 — Zod schema의 message 한국어 통일 의제 |
| Toast deduplication | 동일 에러 N번 발생 시 중복 toast [확인 필요] |
| Optimistic update rollback | mutation 실패 시 자동 rollback 패턴 미확인 |

## 개선 필요 사항 (R41 + audit 산출)

| 우선 | 영역 | 제안 |
|:-:|---|---|
| P0 | Cookie 정합 모니터링 자동 알림 | DEPLOY.md §3.5 가드 → Lighthouse setup 외 상시 모니터링 |
| P1 | 전역 Sentry 통합 | error 자동 reporting + breadcrumb |
| P1 | Error Boundary 페이지별 | Next 14 `error.tsx` 도입 |
| P1 | Form 메시지 SSoT | Zod schema 의 `.message()` 한국어 통일 |
| P2 | 실패 큐 모달 | mutation 실패 시 재시도 가능 모달 (offline-first 대비) |
| P2 | Toast deduplication | sonner queue 중복 차단 |
| P2 | Optimistic rollback 표준 | useMutation 의 onMutate/onError 패턴 정착 |
| P3 | Network offline UI | navigator.onLine + 큐잉 |

## 보안 관점 에러 처리 (SEC-03)

- 스택 트레이스 / DB 제약명 / 절대경로 / 소스 라인 / 시크릿 / Bearer / password / HMAC raw — **모든 클라이언트 응답·로그에서 마스킹**
- 에러 메시지는 일반화 (사용자에게 시스템 내부 노출 X)
- pino 로그는 info 이상, 민감 필드 redact ([검증됨] DEPLOY.md §3 관측)

## 관련 파일

- `server/src/index.ts:253-282` — setErrorHandler (Prisma 코드 매핑)
- `server/src/index.ts:285-287` — setNotFoundHandler (envelope)
- `server/src/utils/response.ts` — `fail(code, message)` 헬퍼
- `src/lib/api.ts:56-65` — `ApiError` class
- `src/lib/api.ts:124-170` — request() 401 silent refresh + error throw
- `src/lib/api.ts:116-122` — `bailToLogin()`
- `server/src/index.ts:311-400` — /healthz degraded 응답 (table 명시)
- `server/src/lib/wholesale/base-adapter.ts` — Circuit Breaker
- 각 라우트의 try/catch + reply.status().send(fail())
- `docs/cors-jwt-guide.md` — JWT/CORS 에러 가이드
- `docs/DEPLOY.md` §7 — 배포 트러블슈팅 표
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — 인증 에러 흐름

## 확인 필요 사항

- [확인 필요] Next 14 `error.tsx` / `not-found.tsx` 페이지 존재 여부.
- [확인 필요] Toast deduplication 정책 — sonner 기본 동작 + 본 프로젝트 커스터마이징.
- [확인 필요] React Query retry 정확 횟수 + retryDelay 정책.
- [확인 필요] 폼 검증 메시지 SSoT — Zod schema 의 `.message()` 사용 일관성.
- [확인 필요] Sentry / Bugsnag / 외부 error tracking 도입 의제 진행 상태.
- [추정] navigator.onLine 미사용 — UI 코드에서 grep 필요.
