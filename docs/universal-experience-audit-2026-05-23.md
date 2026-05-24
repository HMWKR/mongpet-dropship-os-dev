# MongPet CIG OS — Universal Experience Audit 보고서

> 작성: 2026-05-23 · 도구: Playwright MCP(라이브) + supabase-dropship MCP(DB) + 팀 에이전트 정적 감사(조현우 보안 / 윤지아 접근성)
> **audit_status: `comprehensive_audit_based_on_available_materials`**
> (전 happy-path·RBAC·보안·접근성·18-lock 검증 완료. 단 petshop 실연동 성공경로는 환경 미비로 미검증 → `complete_audit` 아님)
> 자기합리화 0 · 모든 발견은 결함 · 임의 강등 0 · 모든 선택 장기적

---

## 1. 검수 요약

MongPet CIG OS(도매 소싱·분석·승인 + AI 피팅 콘텐츠 생성 → petshop Connector 전송 엔진)의 운영자 콘솔(FE Next 3002) + API(BE Fastify 4100)를 전수 검수했다. 핵심 워크플로우 전 구간이 라이브로 작동하며, 검수 중 발견한 **결함 13건(런타임 6 + 보안 P1 3 + 접근성 P1 3 + 데이터위생 P2 1)을 전부 수정·재검증**했다. P2/P3 잔여 의제와 환경 의존(petshop 토큰) 항목, 사용자 결정 필요 2건이 남는다.

- **검수 통과 핵심**: 인증/RBAC, 소싱→승인→Connector→Creative→QA→approval→성과 전 모듈, 실패 복구(petshop 미연동 시 graceful), 테넌트 격리, 18-lock 5종.
- **수정 완료 결함**: scrypt maxmem · sourcing 인증누락 · 하이드레이션 · 에러매핑 · favicon · bodyless POST 400 · SEC-01/02/03 · A11Y-01/02/03+대비 · QA 중복.

## 2. 프로젝트 유형 분류

- **인터페이스 유형**: 화면형(운영자 콘솔, UI 있음) + API/개발자도구(Connector HMAC) 복합.
- **프로젝트 유형**: 내부 커머스 의사결정 + 성장 자동화 OS (B2B 내부 도구). petshop Production 아님 — "보내는 쪽" 엔진.
- **사용자 역할(role_inventory)**: OWNER / ADMIN / OPERATOR / VIEWER (RoleType enum). 외부 시스템: petshop(Connector 수신측, localhost:4000).
- **활성 모듈(청사진 §6)**: 6.1 화면형 ✅ / 6.2 관리자·운영도구 ✅ / 6.6 API·개발자도구 ✅(Connector). 6.3 자동화(Performance Loop 부분) · 6.7 데이터워크플로우(소싱 수집) 보조.

## 3. 검수 범위

| 범위 | 검수 방식 | 상태 |
|---|---|:--:|
| 사용자(운영자) 경험 — 8 페이지 | Playwright MCP 라이브 | ✅ |
| 관리자/권한 경험 — RBAC 4역할 | API 라이브(VIEWER 토큰) + 코드 | ✅ |
| 기능 정상 동작 | E2E happy-path 전 구간 | ✅ |
| 예외/실패 상태 | petshop 미연동 502 graceful | ✅ |
| 보안 | 팀 감사(조현우) + 라이브 재현 | ✅ |
| 접근성 WCAG 2.1 AA | 팀 감사(윤지아) + 라이브 spot | ✅(P1) |
| 18-lock 비즈니스 규칙 | #5 라이브 / #2·3·4·8 코드 | ✅ |
| petshop 실연동 성공경로 | 환경(토큰) 미비 | ❌ 미검증 |

## 4. 인터페이스·페이지·흐름 인벤토리

| # | 페이지/표면 | 라우트 | 검수 |
|:-:|---|---|:--:|
| 1 | 로그인 | `/login` | ✅ 정상/오류/리다이렉트 |
| 2 | 대시보드 | `/` | ✅ |
| 3 | 소싱 실행 | `/sourcing` + New Run + `/[id]` | ✅ mock 어댑터→후보·점수 |
| 4 | 소싱 후보 | `/candidates` + `/[id]` | ✅ 필터/상세/결정→DB |
| 5 | Connector | `/connector` | ✅ dry-run 502 graceful |
| 6 | Creative | `/creative` + `/[id]` | ✅ brief→생성→QA |
| 7 | 승인 대기 | `/approval` | ✅ 승인→DB |
| 8 | 성과 | `/performance` | ✅ sync 502 graceful |
| API | 38 엔드포인트(6 라우트) | `/api/*` | ✅ 인증·RBAC·workspace 스코프 |

## 5. 사용자(운영자) 역할별 여정 검수

- **OWNER 여정** [검증됨]: 로그인→소싱 run 생성→후보 승인(DB Decision)→Creative brief→자산 생성(aiDisclosed)→QA(PASS)→승인(CreativeApproval)→성과 동기화. 전 구간 콘솔 에러 0.
- **VIEWER 여정** [검증됨]: 읽기 전용 — 목록/상세 조회 200, 모든 쓰기 액션 403 + UI 버튼 비활성.
- **OPERATOR/ADMIN**: 코드상 requireRole로 분기(OPERATOR=생성/QA, APPROVER=OWNER/ADMIN=승인·override). 라이브 전용 계정 테스트는 잔여(아래 §11).

## 6. 관리자·운영자 여정 검수

- 사용자 생성(register): 첫 OWNER 부트스트랩 → 이후 OWNER/ADMIN만 [검증됨].
- 결정 감사 추적: Decision/CreativeApproval/OverrideLog/AuditLog 영속 [검증됨 DB].
- 실패 복구: petshop 미연동 시 운영자에게 graceful 안내("연결 설정을 확인해 주세요"), 크래시 0 [검증됨].

## 7. 상세 발견 사항 (모두 수정·검증 완료)

| ID | 분류 | 위치 | 문제 | 상태 |
|---|:--:|---|---|:--:|
| RT-1 | High | utils/password.ts | scrypt maxmem 누락 → 로그인 500 | ✅ 수정+검증 |
| RT-2 | High | routes/sourcing.ts | authenticate hook 누락 → 무인증 노출 | ✅ 수정+검증 |
| RT-3 | Med | layout/auth-guard.tsx | SSR 하이드레이션 불일치 | ✅ 수정+검증 |
| RT-4 | Med | lib/error-message.ts | 로그인 401→세션만료 오매핑 | ✅ 수정+검증 |
| RT-5 | Low | app/icon | favicon 404 | ✅ 수정+검증 |
| RT-6 | High | lib/api.ts + index.ts | bodyless POST 400(QA 불능) | ✅ FE+BE 수정+검증 |
| SEC-01 | P1 | 전 라우트 | cross-workspace 데이터 노출 | ✅ 스코프+cross-tenant 라이브검증 |
| SEC-02 | P1 | sourcing/creative | workspaceId 클라이언트 위조 | ✅ JWT 고정+라이브검증 |
| SEC-03 | P1 | index.ts | 예외 정보노출(경로/소스) | ✅ setErrorHandler+라이브검증 |
| A11Y-01 | P1 | 3 페이지 | textarea 레이블 부재 | ✅ label+라이브검증 |
| A11Y-02 | P1 | 3 테이블 | th scope 누락 | ✅ scope=col |
| A11Y-03 | P1 | 5 위치 | 동적 상태 aria-live 부재 | ✅ role=status |
| QA-DUP | P2 | routes/creative.ts | QA 재실행 중복 누적 | ✅ 멱등 교체+DB검증 |

> 상세 근거: `docs/domain-knowledge/security-audit-2026-05-23.md` · `accessibility-audit-2026-05-23.md` · `checkpoint.md`

## 8. 마찰 포인트

- (해소) 로그인 실패 메시지 모호 → 자격증명 오류 문구로 명확화.
- (해소) 보호 페이지 새로고침 시 콘솔 에러 플래시 → mounted 게이트로 제거.
- (잔여 P2) 색상 대비 토큰(success/warning) 전역 미세 미달 — 버튼은 로컬 수정, 토큰 차원은 디자인 결정 대기.

## 9. 기능별 테스트 케이스 (Stage 7)

| 기능 | 정상 | 예외 | 권한 | 상태전환 | 비고 |
|---|:--:|:--:|:--:|:--:|---|
| 로그인 | ✅ | ✅ 틀린 비번 401 | — | — | rate-limit 10/min |
| 소싱 run | ✅ | ✅ 잘못된 body 400 | ✅ VIEWER 403 | NEW→완료 | mock 어댑터 |
| 후보 결정 | ✅ | ✅ 없는 id 404 | ✅ | NEW→APPROVED | Decision 영속 |
| Connector dry-run | ✅(graceful) | ✅ petshop 502 | ✅ | — | 성공경로 환경 잔여 |
| Creative QA | ✅ | ✅ 빈본문 처리 | ✅ | GENERATED→QA_PASSED/FAILED | 멱등 |
| 승인 | ✅ | — | ✅ APPROVER만 | QA_PASSED→APPROVED | OverrideLog(QA_FAIL) |
| 성과 sync | ✅(graceful) | ✅ petshop 502 | ✅ | — | — |

> 자동화 TC 스크립트화: `playwright-qa-expert`로 후속 생성 권장(현재 수동 라이브 검증 완료).

## 10. 상태별 누락 검수

- 로딩/에러/빈 상태: 전 페이지 status-views로 처리 [검증됨].
- 401/403/404/409/500: 각각 라이브 확인(401 무인증, 403 VIEWER, 404 없는 리소스+cross-tenant, 409 EMAIL_EXISTS, 500 sanitized).
- 동시성/중복제출: 미검증(잔여 §11).

## 11. 정보 부족/환경 미비로 검증 불가

- `not_verifiable`: petshop 실연동 성공경로(dry-run/create-draft 200) — MONGPET_TOKEN/HMAC_SECRET + petshop 4000 가동 필요.
- OPERATOR/ADMIN 전용 라이브 계정 여정(코드 검증됨, 라이브 미실행).
- 동시성·중복제출·네트워크 단절 복구 시나리오.
- 실제 스크린리더(NVDA/VoiceOver) 발화, 200% 줌 reflow, Tab 포커스 가시성(정적 검증만).

## 12. 누락 가능성 있는 기능

- brand-guide UI, posts/metrics 발행 UI, generate 콘텐츠 미리보기 렌더 (BE 존재, FE 부가 미구현).
- product-truth/sku-ad 개별 QA endpoint (petshop product pull 의존).

## 13. 접근성·반응형·성능·권한 리스크

- **접근성**: P1 3건 해소. 잔여 P2/P3(모바일 사이드바, 줌 reflow, 포커스 가시성 라이브) → `accessibility-audit-2026-05-23.md`.
- **권한**: RBAC 4역할 + workspace 테넌트 격리 검증 완료. 잔여 P2 — SEC-04(JWT_SECRET fail-fast), SEC-05(CORS allowlist).
- **성능**: Lighthouse/Core Web Vitals 미측정(잔여).
- **보안 의제**: RLS 36테이블 비활성(Prisma 직접연결 전제) → 사용자 결정.

## 14. 출시 전 필수 체크리스트

- [x] 인증/RBAC/테넌트 격리
- [x] 핵심 워크플로우 E2E
- [x] 에러 정보노출 차단
- [x] AI 표시 의무(lock #5)
- [ ] petshop 실연동 dry-run/create-draft (토큰 발급)
- [ ] JWT_SECRET 프로덕션 fail-fast (SEC-04)
- [ ] CORS origin allowlist (SEC-05)
- [ ] RLS 정책 결정
- [ ] Lighthouse/성능 측정

## 15. 개선 우선순위 로드맵

- **P0(치명)**: 없음 (전부 해소).
- **P1(출시전 필수)**: 전부 해소 ✅.
- **P2(품질)**: SEC-04 JWT_SECRET fail-fast · SEC-05 CORS allowlist · 색상 토큰 차원 대비 · 모바일 사이드바 · 동시성 테스트 · petshop 성공경로 E2E.
- **P3(개선)**: brand-guide/발행 UI · 콘텐츠 미리보기 · Lighthouse 최적화 · Prisma $extends 횡단 스코프 · cross-workspace 통합 테스트 자동화.

## 16. 작업자 전달 요구사항

- **BE(김동현/송민호)**: SEC-04 `index.ts`에서 NODE_ENV=production && JWT_SECRET 기본값 시 부팅 거부. SEC-05 CORS origin을 env 기반 allowlist로. Prisma $extends로 workspace 스코프 횡단 강제(누락 방지).
- **FE(이서현)**: 모바일 사이드바(데스크톱 전용 아니면), success/warning 토큰 대비(디자인 결정 후).
- **QA(박지훈/오승현)**: §9 TC를 Playwright 스펙으로 자동화, petshop mock 서버로 Connector 성공경로 E2E.
- **운영(이태규)**: petshop ExternalSourcingProject 토큰 발급 절차, RLS 정책 결정.

## 17. 다음 검수를 위한 질문 (우선순위)

1. **workspace 범위**: MVP는 단일 MongPet workspace인가, 멀티테넌트인가? (SEC-01 스코프는 양쪽 안전하나 정책 확정 필요)
2. **RLS 36테이블**: ENABLE+policy 적용할 것인가, anon key 비노출 전제로 현상 유지인가?
3. **데스크톱 전용 여부**: 운영자 콘솔이 데스크톱 전용이면 모바일 사이드바(A11Y-15)는 P3 강등 가능.
4. **petshop 연동 환경**: dry-run/create-draft 성공경로 E2E를 위한 토큰·테스트 petshop 인스턴스 제공 가능 시점?
5. **JWT 세션**: 12h 고정 vs refresh token 도입?
6. **부가 기능 우선순위**: brand-guide/발행 UI/콘텐츠 미리보기를 MVP에 포함할 것인가?
7. **실제 도매 API**: 현재 mock 어댑터 — 도매매/오너클랜 실 계정·약관 검증 시점?
