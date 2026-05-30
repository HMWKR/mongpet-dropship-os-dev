# 23. 개선점

## 개요

R29.5 종료 ~ R41 라운드 산출 + thoughts + audit + checkpoint 기반. 모든 개선은 "결함 = High default" Iron Law 적용 (사용자 명시 강등만 Low).

## 코드 구조 개선점

### P0
1. **BE production 빌드 step 도입** — 현재 `tsx` 직접 실행. `tsc -p server/tsconfig.json && node dist/...` 도입 필요 (DEPLOY.md §4.1 의제)
2. **Cookie name SSoT shared module** — `src/middleware.ts` + `server/src/lib/auth-cookies.ts` 분산. `shared/auth/cookie-names.ts` 로 추출 (DEPLOY.md §3.5)
3. **`wholesale-adapter.ts` vs `wholesale/` 정리** — entry 중복 의제 (codebase-structure 11번 문서 식별)
4. **shared/types/connector-contract.* 백업 파일 정리** — `connector-contract.backup-2026-05-24-*.ts`, `petshop-mirror-2026-05-24.ts` 가 코드에 함께 있음

### P1
5. **React Query cache key factory 표준** — 30 훅 모두 inline 추정. `candidateKeys.detail(id)` 같은 factory 패턴 도입
6. **Magic number 제거** — 130+ ms / 5분 / 30분 / 30일 같은 상수가 hardcode 산재. constant 모듈 추출
7. **Error code enum 통일** — 라우트별 fail() 호출이 string literal 사용. enum 정의 + 자동완성
8. **Zod schema 재사용** — 라우트와 컴포넌트가 같은 검증 중복 정의 — shared 모듈로 추출

### P2
9. **lib/ 폴더 평탄화** — `wholesale/`, `ads-spy/`, `cv/`, `creative/`, `trends/`, `competition/`, `saturation/`, `creative-finder/` 등 중첩 깊음. barrel index 패턴 통일
10. **utility duplication 제거** — `formatDate` / `formatNumber` 등 컴포넌트별 중복 가능성 [확인 필요]
11. **컴포넌트 prop 타입 추출** — `interface CandidateCardProps` 등 inline → 공유 types/

## UI/UX 개선점

### P0 (R41 산출)
1. **Cookie 정합 가드 자동 알림** — 현재 Lighthouse setup 만 검증. 상시 모니터링 + Slack push
2. **빈 상태 / 에러 상태 SSoT** — `status-views.tsx` 6 페이지에만 적용. 32 페이지 모두 표준화

### P1
3. **전역 search bar (cmd+K)** — TopBar 에 도입 (정보 탐색 시간 단축)
4. **키보드 단축키** — 후보 결정 빠른 처리 (A=Approve, R=Reject, ↑/↓ 이동)
5. **Bulk action** — 다건 후보 일괄 처리 UI (현재 단건만)
6. **Toast deduplication** — 동일 에러 N번 발생 시 중복 제거 (sonner queue)
7. **Form 검증 메시지 한국어 SSoT** — Zod schema 의 `.message()` 통일 (현재 inline 산발)
8. **Optimistic update 표준** — 후보 결정 / 자산 승인 빈번 mutation
9. **차트 인터랙티브 보강** — analytics tooltip / zoom / 클릭 drill-down

### P2
10. **Drag&drop 비교** — 후보 카드 → 비교 슬롯
11. **Sortable 컬럼** — 모든 테이블 표준화
12. **모바일 카드 분기 확장** — candidates 외 다른 페이지에도 (sourcing/posts/audit-logs)
13. **Dark mode 미세 조정** — R41 검증 7.32:1 외 추가 색상 조정
14. **로딩 스켈레톤 정밀화** — 각 페이지별 실제 레이아웃 매칭 (현재 generic)

## 성능 개선점

### P0
1. **R29.5 138ms 비동기 패턴 확장** — Sourcing run 외 다른 무거운 mutation (Creative generate / Connector dry-run) 에도 동형 패턴 적용

### P1
2. **이미지 최적화** — `NEXT_PUBLIC_IMAGE_DOMAINS` 빈 배열 → 외부 도매 이미지가 `<img>` fallback. next/image 활용으로 LCP 단축
3. **번들 사이즈 분석** — `@next/bundle-analyzer` 도입됨, 정기 분석 + 임계 단언 CI
4. **React Query staleTime 정합** — 도메인별 별도 정책 (mutation 후 즉시 vs 5초 vs 30초)
5. **N+1 쿼리 검증** — Prisma `include` 누락 패턴 grep
6. **CLIP 임베딩 batch** — 단건 처리 → 100건 batch 인덱싱

### P2
7. **React 18 Suspense + useSuspenseQuery** — 로딩 UX
8. **Code splitting (route 기반)** — Next 14 기본이지만 dynamic import 활용
9. **Service Worker 캐싱** — wholesale-directory 같은 정적 데이터
10. **CDN 도입** — _screenshots / brand asset 이미지

## 보안 개선점

### P0 (audit 산출)
1. **Sentry 통합** — 에러 트래킹 + breadcrumb (현재 0)
2. **HMAC ingest replay 공격 방지** — `/admin/metrics/ingest` 의 timestamp 윈도우 검증 [확인 필요]
3. **RLS 신규 14 모델 ENABLE** — R6/R7/R10~R20 + R30 의 RLS 상태 검증 (현재 36 만 확인)

### P1
4. **rate-limit 정밀화** — IP per-route 외 user-id 기반
5. **권한 매트릭스 자동 검증** — `server/src/test/routes/rbac.test.ts` 확장
6. **CSP 도입 (HTML 응답 시)** — 현재 API only 라 false, 향후 Swagger UI 도입 시
7. **HSTS preload 등록** — 운영 안정 6개월+ 후 (DEPLOY.md §3 의제)
8. **OAuth ChannelAccount 토큰 자동 회전** — 만료 7일 전 알림 + 자동 갱신
9. **password 복잡도 정책** — scrypt 외 length / 특수문자 강제
10. **MFA (2FA)** — OWNER/ADMIN 최소 (TOTP)

### P2
11. **CSP nonce 패턴** — 향후 admin UI 인라인 스크립트
12. **Audit Log 회전 정책** — 영속 vs 압축 vs cold storage
13. **시크릿 회전 절차 SSoT** — JWT_SECRET / MONGPET_HMAC_SECRET 정기 회전
14. **Dependency scanning** — Snyk / Dependabot / npm audit 자동

## DB 구조 개선점

### P0 (R21-1 정합)
1. **Prisma `prisma validate` 금지 영속화** — R21-1 정책 + .husky pre-commit 검증

### P1
2. **마이그레이션 forward-only 정책 명문화** — DEPLOY.md §8 외 코드 주석 강화
3. **SupplierSizeMapping workspaceId 결정** — 글로벌 vs 워크스페이스별 [확인 필요]
4. **CreativeGenerationJob 활용** — Glob 으로 확인 후 BullMQ 풍 큐 패턴 정착

### P2
5. **테이블 normalization 검토** — Json 필드 (settings/components/rules/credentials) 가 많음 — 일부는 별 테이블로
6. **Soft delete 통합** — `deletedAt?` 패턴 vs 별도 archive 테이블
7. **pgvector index 튜닝** — HNSW M / ef 파라미터 최적화
8. **AuditLog partitioning** — 시간 기반 partition (영속량 증가 대비)
9. **Composite index 검토** — `(workspace_id, status, created_at)` 등 자주 조회되는 조합

## API 구조 개선점

### P0
1. **Endpoint 권한 매트릭스 SSoT** — 14번 문서의 [추정] 권한을 코드 single source 로 추출

### P1
2. **Pagination 표준** — page/limit/cursor 통일 (13번 문서 [확인 필요])
3. **Filter query 표준** — `?status=A,B` vs `?status[]` 통일
4. **Bulk endpoint** — 단건 PATCH 반복 → batch endpoint (예: `PATCH /api/candidates/bulk`)
5. **OpenAPI / Swagger 자동 생성** — Zod schema → OpenAPI 변환

### P2
6. **GraphQL 도입 재검토** — 클라이언트의 데이터 over-fetch 측정 후
7. **HTTP/3 / TLS 1.3** — 운영 인프라 의제
8. **WebSocket 실시간** — sourcing run 진행 시 polling → push

## 에러 처리 개선점

(상세는 [`18_ERROR_HANDLING.md`](./18_ERROR_HANDLING.md) "개선 필요 사항" 참조)

### P0
1. Sentry 통합
2. Cookie 정합 자동 모니터링

### P1
3. 전역 Error Boundary (Next 14 `error.tsx`)
4. Form 검증 메시지 SSoT
5. Toast deduplication

## 테스트 보강 필요 사항

(상세는 [`20_TESTING.md`](./20_TESTING.md) "부족한 테스트" 참조)

### P0
1. FE 컴포넌트 단위 테스트 (0건 → vitest + RTL)
2. FE 훅 단위 테스트 (30 훅 cache key 검증)

### P1
3. 정식 시각 회귀 (Chromatic / Percy — `_visual-r*` 임시 패턴 졸업)
4. 부하 테스트 (k6 — sourcing run / connector 동시 100)
5. Contract 테스트 (Pact — petshop 양방향)

### P2
6. 보안 자동 (ZAP baseline scan CI)
7. Chaos 확장 (DB pool 고갈 / 부분 네트워크 분할)
8. Mutation 테스트 (Stryker)

## 문서 보강 필요 사항

### P0
1. **본 블루프린트 26 문서 갱신 주기 명문화** — 라운드 종료마다 / 분기별
2. **각 [확인 필요] 항목 클리어** — 현재 본 문서 세트에 ~50건 누적

### P1
3. **PRD §18 18 결정 lock 의 현황 표** — lock 별 현재 상태 vs 의제
4. **petshop 계약 변경 이력** — schemaVersion 변경 timeline
5. **인사이트 통합 dashboard** — `domain-knowledge/*` 부서별 인사이트 cross-reference
6. **API 명세 OpenAPI 자동 생성**

### P2
7. **개발자 온보딩 영상 / Loom**
8. **시각 시스템 가이드** — 디자인 토큰 + 컴포넌트 사용 예
9. **Architecture Decision Record (ADR)** 정착 — `docs/decisions/`
10. **Disaster Recovery 시뮬레이션 결과**

## 우선순위 종합

| 우선 | 영역 | 개선 |
|:-:|---|---|
| **P0** | 코드 | BE production 빌드 / Cookie SSoT / wholesale-adapter 정리 / connector-contract 백업 정리 |
| **P0** | UI/UX | Cookie 정합 자동 알림 / status-views SSoT 32 페이지 적용 |
| **P0** | 성능 | 138ms 패턴 다른 무거운 mutation 확장 |
| **P0** | 보안 | Sentry / HMAC replay / 신규 14 모델 RLS |
| **P0** | DB | Prisma validate 금지 husky 통합 |
| **P0** | API | 권한 매트릭스 SSoT |
| **P0** | 에러 | Sentry + Cookie 모니터링 |
| **P0** | 테스트 | FE 컴포넌트·훅 단위 |
| **P0** | 문서 | 26 문서 갱신 주기 + [확인 필요] 클리어 |
| **P1** | 다수 | 위 본문 P1 항목 ~40건 |
| **P2** | 다수 | 위 본문 P2 항목 ~30건 |

## 관련 파일

- `docs/audit/` — 감사 결과 (P0/P1 발견)
- `docs/universal-experience-audit-2026-05-23.md` — 통합 감사 17 섹션
- `docs/domain-knowledge/{be,qa,security,performance,accessibility}-*-2026-05-23.md`
- `.thoughts/` — 라운드별 사고 (R30~R41)
- `checkpoint.md` — 현재 진행 상태
- `docs/blueprint/18_ERROR_HANDLING.md` — 에러 처리 부족점
- `docs/blueprint/20_TESTING.md` — 테스트 부족점
- `docs/blueprint/22_FUTURE_FEATURES.md` — 확장 의제

## 확인 필요 사항

- [확인 필요] 각 P0 항목의 실 작업 일정 — 라운드 plan 에 포함되어 있는지.
- [확인 필요] 우선순위 P 등급의 비즈니스 합의 — PO 결정 영속.
- [확인 필요] Sentry 도입 결정 — `.env.production.example` placeholder 만, 실 도입 의제 진행 상태.
- [추정] 본 개선 항목은 R41 시점 산출 — 다음 라운드에서 변동 가능.
