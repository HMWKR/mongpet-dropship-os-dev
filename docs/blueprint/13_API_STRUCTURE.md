# 13. API 구조

## API 개요

- **베이스**: `http://localhost:4100` (dev) / `https://api.cig-os.mongpet.com` (prod, [추정])
- **인증**: JWT cookie (`__Host-cig_access` prod / `cig_access` dev)
- **응답 envelope**: `{ success, data?, error? }` (`server/src/utils/response.ts`)
- **에러 매핑**: P2025→404, P2002→409, P2003→400, ValidationError→400, 5xx→500 일반화 (`server/src/index.ts:253-282`)
- **rate-limit**: 글로벌 100/min, login 10/min, `RATE_LIMIT_MAX` env override

## Endpoint 카탈로그 (26 라우트 × ~80 endpoint)

prefix 는 `server/src/index.ts:403~474` 의 `register` 호출 기반 ([검증됨]).

### 1) 인증 (`/api/auth`) — `routes/auth.ts`

| Method | Path | 인증 | 책임 |
|---|---|:-:|---|
| POST | `/api/auth/register` | 첫 호출 무인증(OWNER 자동), 이후 OWNER/ADMIN | 회원가입 |
| POST | `/api/auth/login` | 무인증 | access 15분 + refresh 30일 cookie |
| POST | `/api/auth/refresh` | refresh cookie | 토큰 회전 |
| POST | `/api/auth/logout` | (선택) | cookie clear |
| GET | `/api/auth/me` [추정] | ✅ | 현재 사용자 |

### 2) Sourcing (`/api/sourcing-runs`)

| Method | Path | 책임 |
|---|---|---|
| POST | `/api/sourcing-runs` | run 시작 (R29.5 138ms 비동기) |
| GET | `/api/sourcing-runs` | 목록 (필터 7 + 정렬 6) |
| GET | `/api/sourcing-runs/:id` | 상세 |
| DELETE | `/api/sourcing-runs/:id` (APPROVER) | 삭제 (R31 인라인 확인) |

### 3) Sourcing Requests (`/api/sourcing-requests`)

| GET / POST (OPERATOR+) / GET :id / PATCH :id (APPROVER) |

### 4) Candidates (`/api/candidates`)

| Method | Path | 책임 |
|---|---|---|
| GET | `/api/candidates` | 16 필터 + 정렬 + CSV 19열 |
| GET | `/api/candidates/:id` | 상세 |
| PATCH | `/api/candidates/:id` | 결정 (Approve/Reject/Review) |
| GET | `/api/candidates/winning` [추정] | Winning 큐 (Score 80+ + 신상/틈새 + CLEAR) |

### 5) Candidate Tags (`/api/candidate-tags` + `/api/candidates`)

| GET / POST / PATCH :id / DELETE :id (workspace tags) |
| POST `/api/candidates/:id/tags` (일괄 부여) |
| DELETE `/api/candidates/:id/tags/:tagId` (해제) |

### 6) Candidate Comments [추정 endpoint, 위치 미확인]

| GET `/api/candidates/:id/comments` / POST / DELETE :commentId (soft delete) |

### 7) Connector / Export (`/api/export`) — `routes/connector.ts`

| Method | Path | 책임 |
|---|---|---|
| POST | `/api/export/mongpet/dry-run` (OPERATOR+) | petshop `/dry-run` proxy |
| POST | `/api/export/mongpet/create-draft` (OPERATOR+) | petshop ProductDraft 생성 |
| GET | `/api/export/jobs` | export job 이력 |
| GET | `/api/export/jobs/:id` | job 상세 |

### 8) Creative (`/api/creative`)

| Method | Path | 책임 |
|---|---|---|
| GET / POST | `/api/creative/briefs` | Brief CRUD |
| POST | `/api/creative/generate` | Asset 생성 트리거 |
| GET | `/api/creative/assets` | Asset 목록 |
| POST | `/api/creative/assets/:id/qa` | Guardrail 5종 통합 QA |
| GET | `/api/creative/approval-queue` [추정] | 승인 대기 |
| PATCH | `/api/creative/assets/:id/approve` [추정] (APPROVER override Audit Log) | 승인 |
| PATCH | `/api/creative/assets/:id/reject` [추정] | 반려 |

### 9) Creative Posts (`/api/creative`)

| GET / POST `/posts` |
| PATCH `/posts/:id/schedule` |
| POST `/posts/:id/publish` |
| GET `/posts/:id/metrics` |

### 10) Brand Guides (`/api/creative/brand-guides`)
| GET / POST / GET :id / PATCH :id / DELETE :id |

### 11) Supplier Size Mappings (`/api/supplier-size-mappings`)
| GET / POST (APPROVER) / PATCH :id |

### 12) Performance (`/api/performance`)
| GET overview / POST `/sync` [추정] |

### 13) Analytics (`/api/analytics`)
| GET `/kpi-summary` / `/funnel` / `/category-comparison` (VIEWER+) |
| POST `/hypothesis` [추정] (R21-4) |

### 14) Admin Metrics Ingest (`/api/admin/metrics`)
| POST `/ingest` — **HMAC 만 (JWT X)** — 외부 push, batch max 100. rawBody 보존. |

### 15) Audit Logs (`/api/admin/audit-logs`)
| GET / GET :id (APPROVER 읽기) |

### 16) Rights Review (`/api/admin/rights-review`)
| GET / PATCH :id (APPROVER) — 일괄 승격 + AuditLog |

### 17) Notification Rules (`/api/notification-rules`)
| GET / POST / PATCH :id / DELETE :id (OPERATOR+) |

### 18) Channel Accounts (`/api/channel-accounts`)
| GET / POST / DELETE :id (APPROVER) — credentials 마스킹 |

### 19) Creative Experiments (`/api/creative/experiments`)
| GET / POST / PATCH :id |

### 20) UGC Usage Consents (`/api/ugc-usage-consents`)
| GET / POST / PATCH :id / DELETE :id (DELETE 는 APPROVER) |

### 21) Creative Cost Logs (`/api/creative/cost-logs`)
| GET (APPROVER 읽기 + 집계) |

### 22) Ads Spy (`/api/admin/ads-spy`)
| GET (`?handPicked=true` 엄선 큐) / GET :id / POST `/sync` (APPROVER) / POST `/:id/inspire` (OPERATOR+) |

### 23) Image Search (`/api/admin/image-search`)
| POST `/` (OPERATOR+) — 이미지→유사 결과 N개 (CLIP) |
| POST `/index-candidate/:id` (OPERATOR+) |
| POST `/index-all-candidates` (OWNER — 비용 보호) |

### 24) Watermark Detect (`/api/admin/watermark-detect`)
| POST `/` (OPERATOR+) — 단일 이미지 감지 |
| GET `/?candidateId=` |

### 25) Rights Evidence (`/api/admin/rights-evidence`)
| POST `/presign` (APPROVER) — Storage Presigned URL |
| POST `/` (APPROVER — JSON only, multipart 415) |
| GET `/?candidateId=` (OPERATOR+) |
| DELETE `/:id` (OWNER — soft delete) |

### 26) Wholesale Directory (`/api/wholesale-directory`)
| GET `/?category=&country=` (OPERATOR+) |
| POST (OWNER) |

### 27) Creative Finder (`/api/admin/creative-finder`)
| POST `/recommend` (OPERATOR+) — candidateId + channels → 매칭 광고 N건 + AI 추천 카피 |

### 시스템 endpoint (`server/src/index.ts:289-400`)

| Method | Path | 인증 | 책임 |
|---|---|:-:|---|
| GET | `/health` | 무인증 | 프로세스 liveness |
| GET | `/healthz` | 무인증 | DB 마이그 가드 (5 테이블 count) + cron 4종 SliSnapshot. 1+ probe 실패 → 503 degraded |

---

## Request / Response 구조

### envelope
```typescript
// 성공
{ "success": true, "data": <T> }
// 실패
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "요청이 올바르지 않습니다" } }
```

### 에러 code 표

| code | HTTP | 의미 |
|---|:-:|---|
| `VALIDATION_ERROR` | 400 | Zod / Prisma argument error |
| `BAD_REQUEST` | 400 | Fastify 내부 4xx |
| `UNAUTHORIZED` | 401 | JWT 미검증/만료 |
| `FORBIDDEN` | 403 | RBAC 거부 |
| `NOT_FOUND` | 404 | 대상 부재 (P2025) |
| `CONFLICT` | 409 | unique 위반 (P2002) |
| `INTERNAL` | 500 | 일반화 5xx — 스택/DB 제약명 노출 X (SEC-03) |

### 요청 헤더

| 헤더 | 값 | 비고 |
|---|---|---|
| `Cookie` | `__Host-cig_access=...` (prod) / `cig_access=...` (dev) | 자동 송신 (FE `credentials:'include'`) |
| `Cookie` | `__Host-cig_refresh=...` / `cig_refresh=...` | refresh endpoint 만 |
| `Authorization` | `Bearer <token>` | 옵션 (backwards-compat Phase 1 fallback) |
| `Content-Type` | `application/json` | body 가 있을 때만 |

### Connector 요청 헤더 (petshop 외부)

| 헤더 | 값 |
|---|---|
| `Authorization` | `Bearer <MONGPET_TOKEN>` |
| `X-MongPet-Source` | `mongpet-cig-os` |
| `X-MongPet-Idempotency-Key` | UUIDv4 |
| `X-MongPet-Schema-Version` | `2026-06-15` |
| `X-MongPet-Timestamp` | ISO8601 |
| `X-MongPet-Signature` | HMAC-SHA256 hex (`{ts}.{METHOD}.{path}.{sha256(rawBody)}`) |

## API 호출 흐름

### FE 일반 호출
```
[Component] → use-X 훅 → src/lib/api.ts:request()
   → fetch(BE, {credentials:'include'})
   → BE: cors → helmet → cookie → jwt(extractToken cookie 우선) → rate-limit → 라우트
   → 라우트: Zod → middleware/auth(authenticate+checkRole) → prisma-scoped → prisma
   → 응답 envelope { success, data }
   → 401 → silent refresh mutex → POST /api/auth/refresh → 재시도 1회
   → 두 번째 401 또는 refresh 실패 → bailToLogin('/login')
```

### Connector 발신
```
FE /connector → use-connector → POST /api/export/mongpet/dry-run (CIG OS BE)
   → routes/connector.ts → lib/mongpet-connector.ts
   → HMAC 6헤더 생성 → fetch petshop
   → petshop dry-run 검증 응답
   → CIG OS: ExportJob 영속 → 응답 envelope
```

### Admin Metrics Ingest (외부 push)
```
[외부 시스템] → POST /api/admin/metrics/ingest (HMAC, JWT 없음)
   → addContentTypeParser 가 rawBody 보존 (해시 정합)
   → routes/admin-metrics-ingest.ts: HMAC 검증
   → 단일 또는 batch(max 100) CreativeMetric 영속
```

## 관련 파일

- `server/src/index.ts:403-474` — 라우트 등록 SSoT
- `server/src/routes/*.ts` — 26 라우트
- `server/src/middleware/auth.ts` — JWT + RBAC
- `server/src/utils/response.ts` — envelope helper
- `server/src/utils/hmac.ts` [추정 경로]
- `server/src/lib/mongpet-connector.ts` — petshop 클라이언트
- `shared/types/connector-contract.ts` — 계약 SSoT
- `src/lib/api.ts` — FE fetch wrapper
- `docs/integration/external-connector-contract.md` (petshop 사본) — 1:1 정합
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — JWT/cookie/RBAC 매트릭스
- `docs/blueprint/16_EXTERNAL_INTEGRATIONS.md` — petshop/도매/ads-spy

## 확인 필요 사항

- [확인 필요] Candidate Comments 의 정확한 endpoint path.
- [확인 필요] `/api/auth/me` path·스키마.
- [확인 필요] `/api/creative/approval-queue` 정확한 path.
- [확인 필요] Pagination 표준 (page/limit/cursor).
- [확인 필요] Filter query 표준 (`?status=A,B` vs 배열).
- [추정] 모든 보호 endpoint 의 정확한 권한 등급 매트릭스 — 14번 문서에서 확정.
