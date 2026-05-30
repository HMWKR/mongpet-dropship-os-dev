# 25. AI 작업 지침 (Claude / Cursor / Copilot)

> 이 문서는 AI 코딩 도구가 MongPet CIG OS 프로젝트에서 작업할 때 **반드시 따라야 하는** 규칙 모음이다. CLAUDE.md (글로벌 + 프로젝트) 와 `.claude/rules/` 의 영속 정책을 본 단일 문서에 요약 + 본 블루프린트 25 문서 navigation 제공.

## 작업 전 반드시 읽어야 할 문서 (우선순위)

1. **루트 `CLAUDE.md`** — 프로젝트 SSoT (모듈 5, 금지사항, 18 결정 lock)
2. **`~/.claude/CLAUDE.md`** Iron Law 절 — 에이전트 매핑 의무
3. **`.claude/rules/prisma-validate-prohibition.md`** — R21-1 영속 정책
4. **본 25 문서** — AI 작업 규칙 (이 문서)
5. **`PROJECT_BLUEPRINT.md`** (루트) — 26 문서 인덱스
6. 작업 영역별 분리:
   - **BE**: 13 API + 12 DB + 14 권한 + 18 에러
   - **FE**: 06 화면 + 11 컴포넌트 + 15 상태 + 07 와이어프레임
   - **공통**: 09 아키텍처 + 10 코드구조 + 17 환경변수

## AI가 이 프로젝트를 이해하는 방식

### 핵심 정체

- MongPet CIG OS = petshop(MongPet Production) 으로 **상품 후보를 "보내는 쪽"** 엔진
- **petshop DB 직접 결합 0** — HTTP API + ProductDraft + read-only + 집계 metrics 만
- **외부 승인 ≠ 게시** — CIG OS 는 ProductDraft 까지, 게시 결정은 petshop 운영자

### 핵심 자산 카운트 (R29.5+R41 시점)
- 51 Prisma 모델 / 1363줄
- 26 라우트 / ~80 endpoint
- 32 페이지
- 30 React Query 훅
- ~50 컴포넌트
- ~90 vitest + ~38 playwright spec

### 핵심 컨벤션
- 한국어 주석·에러 메시지·UI 라벨
- TypeScript 2칸 들여쓰기
- 파일 kebab-case / 컴포넌트 PascalCase / 함수 camelCase
- API 응답 `{ success, data?, error? }` envelope
- Prisma `id @id @default(uuid()) @db.Uuid` + `@db.Timestamptz()` + snake_case `@map`
- 입력 검증 Zod 필수
- 보호 라우트 `authenticate` + `checkRole` 미들웨어
- mutation → AuditLog 트랜잭션 동시 insert

---

## 절대 금지 사항 (Hard No)

### 1. petshop 운영 DB 직접 결합
- ❌ petshop DB 에 직접 insert/update
- ✅ Connector API (`/api/export/mongpet/*`) 만 사용

### 2. 외부 승인 즉시 게시
- ❌ CIG OS 가 petshop 게시 자동 결정
- ✅ ProductDraft 까지만, 게시는 petshop 운영자 직접

### 3. Prisma 명령어 (R21-1 영속 정책)
```bash
❌ npx prisma validate          # schema 자동 손실 가설
❌ npx prisma db pull           # 동일 가설
❌ npx prisma migrate dev       # 자동 reset 위험
❌ npx prisma migrate reset     # DROP DATABASE 수준
✅ npx prisma generate          # schema → client 단방향
✅ npx prisma format            # 포맷
✅ npx prisma db push           # 신규 dev DB 초기 only
✅ npx prisma migrate deploy    # production 적용
```

마이그레이션은 `supabase-mongpet` MCP `apply_migration` 채널 only.

### 4. AI 표시 없는 AI 이미지
- ❌ AI 생성/피팅/착용 이미지에 표시 누락
- ✅ AI Disclosure Guardrail 통과 필수

### 5. 권리 불명확 SKU 광고
- ❌ imageRightsStatus UNCLEAR/UNKNOWN 후보 광고
- ✅ SKU Ad Eligibility Gate 통과 필수

### 6. 고객 개인정보 저장
- ❌ 회원/주문/결제/PII 저장
- ✅ 집계 metrics 만 (petshop 책임 영역)

### 7. 실제 도매 API live 자동 전환
- ❌ `WHOLESALE_ADAPTER_MODE` 자동 변경
- ✅ 약관·rate-limit 검증 후 사람이 명시적 mode 토글

### 8. 부분 배포 (Cookie 정합 깨짐)
- ❌ FE 만 / BE 만 배포 → cookie 이름 불일치 → 100% 인증 실패
- ✅ FE/BE 동시 배포 + NODE_ENV 일치

### 9. 한글 손상 토큰 인용
- ❌ "영영" / □□□ / U+FFFD 등 손상 토큰을 정상 콘텐츠로 인용/재사용
- ✅ 발견 시 `[손상 메모리 인용]` 명시 + 사용자 보고 + 정상 복구
- 상세: `~/.claude/rules/korean-encoding-incident-2026-05-27.md`

### 10. 매핑 없이 Edit/Write
- ❌ 30분 이상 매핑 갱신 없이 Edit/Write 호출 → PreToolUse 훅 차단
- ✅ `.claude/agents/<name>.md` Read 또는 `bash ~/.claude/scripts/record-agent-mapping.sh <name> "context"`

### 11. 시크릿 코드 노출
- ❌ JWT_SECRET / MONGPET_TOKEN / HMAC / 도매 API 키 raw 출력·인용
- ✅ 변수명 + 용도만, 값 절대 금지

### 12. Audit Log 없는 override
- ❌ APPROVER override 시 사유·userId 없이 진행
- ✅ override → AuditLog 트랜잭션 동시 insert 필수

---

## 코드 수정 규칙

### 일반 원칙
1. **Read Before Write** — 파일/함수/라인 인용 전 Read/Glob/Grep 으로 확인 (anti-hallucination)
2. **확신도 표기**: [검증됨] / [추정] / [확인 필요]
3. **기존 구조·스타일 유지** — 새 파일 생성 시 사용자 승인 필수
4. **3 회 이상 같은 도구 연속 실패 시 접근 방식 변경**
5. **루프 방지**: 대량 파일 수정(5+) 은 sed/스크립트 일괄 처리
6. **Magic Number 금지**: constant 모듈에 정의
7. **호환성 검증**: 변경 후 typecheck + lint + test 회귀 0
8. **한국어 주석**, 영어 변수명 (TypeScript 표준)

### BE 라우트 추가
```typescript
// server/src/routes/<domain>.ts
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, checkRole } from '../middleware/auth.js';
import { prisma } from '../lib/prisma.js';
import { ok, fail } from '../utils/response.js';

const PayloadSchema = z.object({ /* ... */ });

export async function newDomainRoutes(server: FastifyInstance) {
  server.post('/', { preHandler: [authenticate, checkRole('APPROVER')] }, async (request, reply) => {
    const parsed = PayloadSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send(fail('VALIDATION_ERROR', '...'));
    const result = await prisma.$transaction(async (tx) => {
      const record = await tx.someModel.create({ data: { ..., workspaceId: request.user.workspaceId } });
      await tx.auditLog.create({ data: { /* mutation 기록 */ } });
      return record;
    });
    return reply.send(ok(result));
  });
}
```
- `server/src/index.ts` 에 register 추가 (prefix 명시)
- 인증·RBAC·workspaceId 격리·AuditLog 모두 의무

### FE 페이지 추가
```typescript
// src/app/(protected)/<route>/page.tsx
'use client';
import { useNewDomain } from '@/hooks/use-new-domain';
import { PageHeader } from '@/components/ui/page-header';
import { StatusViews } from '@/components/ui/status-views';

export default function NewDomainPage() {
  const { data, isLoading, error } = useNewDomain();
  if (isLoading) return <StatusViews.Loading />;
  if (error) return <StatusViews.Error error={error} />;
  if (!data?.length) return <StatusViews.Empty cta="..." />;
  return (
    <>
      <PageHeader title="..." description="..." />
      {/* UI */}
    </>
  );
}
```
- `src/components/layout/sidebar.tsx` `GROUPS` 배열에 항목 추가
- RBAC 가시 분기 시 `requireRoles: APPROVER`

### 새 React Query 훅
```typescript
// src/hooks/use-new-domain.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useNewDomainList() {
  return useQuery({
    queryKey: ['new-domain'],
    queryFn: () => api.get<NewDomain[]>('/api/new-domain'),
  });
}

export function useCreateNewDomain() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewDomainInput) => api.post('/api/new-domain', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['new-domain'] }),
  });
}
```
- envelope 자동 언래핑 (api.ts 가 처리)
- 401 silent refresh 자동
- cache key prefix: 도메인 이름

## UI 수정 규칙

1. **shadcn/ui + Radix Dialog + lucide-react + sonner** 만 사용. 신규 라이브러리 도입 시 사용자 승인
2. **Tailwind** className 직접 작성 — `inputCls` SSoT 같은 R41 공통 패턴 우선
3. **status-views.tsx** loading/empty/error 3종 사용
4. **모바일 (375×812) 대응** — md 미만 카드 뷰 / md+ 테이블
5. **WCAG 2.1 AA + 2.5.5** Target Size 44px (`min-h-11`)
6. **한국어 라벨** — 메뉴는 sidebar.tsx SSoT (R36/Z-23)
7. **다크 모드 분기** — `dark:` prefix 모든 색상
8. **aria-current="page"** 활성 메뉴

## DB 수정 규칙

1. **schema.prisma 직접 편집** + `npx prisma format`
2. **모델 추가 시 컨벤션**:
   - `id String @id @default(uuid()) @db.Uuid`
   - `createdAt DateTime @default(now()) @db.Timestamptz()`
   - `updatedAt DateTime @updatedAt @db.Timestamptz()`
   - snake_case `@map`
   - workspaceId FK + index
3. **마이그레이션 작성** — `prisma/migrations/<timestamp>_<name>/migration.sql` 신규
4. **적용** — `supabase-mongpet` MCP `apply_migration` only
5. **RLS ENABLE** — 새 테이블도 RLS policy 추가
6. **/healthz 가드 갱신** — 핵심 테이블이면 `server/src/index.ts:313` probes 추가
7. **`wc -l prisma/schema.prisma`** — 변경 전후 라인 수 확인 (1363 ± 변경분)

## API 수정 규칙

1. **endpoint 추가** → 13 문서 갱신
2. **권한 변경** → 14 문서 + middleware/auth 단위 테스트 갱신
3. **응답 envelope 유지** — `{ success, data?, error? }`
4. **에러 일반화** — 내부 구조 노출 X (SEC-03)
5. **rate-limit 정책 변경** → 단위 테스트 + RATE_LIMIT_MAX env 문서 갱신
6. **petshop 계약 변경** → schemaVersion bump + shared/types/connector-contract + petshop 측 동시 PR

## 문서 수정 규칙

1. **본 26 문서 갱신 의무** — 코드 변경이 영역 침범 시 해당 문서도 갱신
2. **각 문서 말미 2섹션 의무** — "관련 파일" + "확인 필요 사항"
3. **[검증됨]/[추정]/[확인 필요] 마커** 일관 사용
4. **상호 링크** — 상대 경로 (`./XX_NAME.md`)
5. **한국어** + 명확·간결·구조적
6. **민감 정보 절대 금지** — 변수명 + 용도만
7. **변경 이력은 git commit + CHANGELOG.md**

## 새 기능 추가 절차

```
1. 사용자 요구 → 본 25 문서 + CLAUDE.md 금지사항 확인
2. 영향 영역 식별 (FE/BE/DB/외부/문서)
3. 매핑: 작업 영역에 맞는 .claude/agents/<name>.md Read
4. 옵션 2-3개 + 추천 → 사용자 승인
5. 구현:
   - DB → schema.prisma + 마이그레이션 SQL + apply_migration MCP
   - BE → routes + middleware + lib + utils + 단위 테스트
   - FE → page + hook + 컴포넌트 + sidebar 항목
   - 외부 → 어댑터 (Circuit Breaker 패턴)
6. 검증: typecheck + lint + test + E2E 회귀 0
7. 문서 갱신: 영향 받은 블루프린트 문서 (04, 06, 11, 12, 13, 14 등)
8. AuditLog / RLS / Guardrail 정합 확인
9. CHANGELOG.md + commit
```

## 리팩토링 절차

```
1. 리팩토링 대상 + 이유 명시
2. 영향 영역 (파일 / 의존성) 식별
3. 대안 2-3개 (현재 유지 / 부분 / 전면)
4. 사용자 승인 후 진행
5. 단위 테스트 회귀 0 보장
6. 기존 API/스키마 호환 유지 (breaking change 는 별 PR)
7. 문서 갱신
8. 커밋 메시지: ## What / ## Why / ## Impact / Co-Authored-By
```

## 확인이 필요한 경우 질문해야 할 내용

| 영역 | 질문 |
|---|---|
| petshop 계약 변경 | "schemaVersion bump 가 필요한가? petshop 측 PR 동시 진행 가능한가?" |
| 권한 변경 | "이 endpoint 의 최소 권한은 OPERATOR / APPROVER / OWNER 중 어디인가?" |
| 새 모델 추가 | "workspaceId 격리가 필요한가? RLS policy 형태는?" |
| 외부 어댑터 | "Circuit Breaker 임계 (실패 횟수/타임아웃/OPEN 기간)?" |
| live 도매 전환 | "약관·rate-limit 검증 완료? mode 토글 권한 누가 가지는가?" |
| AI 모델 변경 | "비용·지연·품질 trade-off 측정 결과?" |
| 마이그레이션 적용 시점 | "production 정확한 적용 시점? 양 시스템 동시 배포 가능?" |
| Override 정책 | "이 override 가 audit log 에 어떤 사유로 기록되어야 하는가?" |
| 새 페이지 RBAC | "VIEWER 가 읽기 가능해야 하는가?" |
| 환경변수 추가 | "secrets store 분류? dev fallback 가능?" |

## 매핑 / Spawn 의사결정

| 상황 | 권장 |
|---|---|
| 단일 도메인 단순 작업 | **매핑** (메인 Claude 가 페르소나로 변신) |
| 다중 도메인 교차 작업 | **매핑 (상류 Lead)** — 예: fe-lead → fe-canvas/fe-interactions |
| 23+ 파일 일괄 생성 | **Spawn** (`Agent` 도구) — 컨텍스트 격리 |
| 독립 리서치 (긴 결과 요약) | **Spawn** |
| 두 에이전트 결정 충돌 | **매핑** (`coherence-reviewer` 또는 ux-lead/be-lead 조정) |
| 대규모 코드베이스 탐색 | **Spawn** (`Explore` 서브에이전트) |

## 28 가용 에이전트 (`.claude/agents/`)

| 그룹 | 에이전트 |
|---|---|
| AI/CV | ai-cv-engineer, ai-gen-engineer, ai-lead, ai-mlops |
| BE | be-api-developer, be-db-engineer, be-lead, be-security |
| Biz | biz-lead, biz-marketer, biz-operations |
| Data | data-analyst, data-engineer, data-lead |
| FE | fe-accessibility, fe-lead, fe-state-expert, fe-ui-developer |
| PM | pm-data-planner, pm-strategist, po |
| QA | qa-e2e-tester, qa-lead, qa-perf-engineer |
| UX | ux-lead, ux-researcher, ux-ui-designer |
| 기타 | video-director |

## 본 블루프린트 25 문서 navigation

1. [01 프로젝트 개요](./01_PROJECT_OVERVIEW.md)
2. [02 문제 정의](./02_PROBLEM_DEFINITION.md)
3. [03 대상 사용자](./03_TARGET_USERS.md)
4. [04 핵심 기능](./04_CORE_FEATURES.md)
5. [05 사용자 흐름](./05_USER_FLOW.md)
6. [06 화면 구조](./06_SCREEN_STRUCTURE.md)
7. [07 UI/UX 와이어프레임](./07_UI_UX_WIREFRAMES.md)
8. [08 정보 아키텍처](./08_INFORMATION_ARCHITECTURE.md)
9. [09 시스템 아키텍처](./09_SYSTEM_ARCHITECTURE.md)
10. [10 코드베이스 구조](./10_CODEBASE_STRUCTURE.md)
11. [11 컴포넌트·모듈](./11_COMPONENTS_AND_MODULES.md)
12. [12 DB 스키마](./12_DATABASE_SCHEMA.md)
13. [13 API 구조](./13_API_STRUCTURE.md)
14. [14 인증·권한](./14_AUTH_AND_PERMISSIONS.md)
15. [15 상태 관리](./15_STATE_MANAGEMENT.md)
16. [16 외부 연동](./16_EXTERNAL_INTEGRATIONS.md)
17. [17 환경변수](./17_ENVIRONMENT_VARIABLES.md)
18. [18 에러 처리](./18_ERROR_HANDLING.md)
19. [19 배포](./19_DEPLOYMENT.md)
20. [20 테스트](./20_TESTING.md)
21. [21 MVP 범위](./21_MVP_SCOPE.md)
22. [22 추후 확장](./22_FUTURE_FEATURES.md)
23. [23 개선점](./23_IMPROVEMENTS.md)
24. [24 개발자 인수인계](./24_DEVELOPER_HANDOFF.md)
25. **[25 AI 작업 지침](./25_AI_WORKING_GUIDE.md) — 본 문서**

## 관련 파일

- 루트 `CLAUDE.md` — 프로젝트 SSoT
- `~/.claude/CLAUDE.md` — 글로벌 Iron Law
- `.claude/CLAUDE.md` — 프로젝트 .claude (있을 시)
- `.claude/rules/prisma-validate-prohibition.md` — R21-1
- `.claude/rules/agent-mapping.md` (글로벌) — 매핑 워크플로우
- `.claude/rules/uncompromising-rigor.md` (글로벌) — §1 Chrome MCP 우선 / §2 자기정당화 차단 / §3 모든 발견은 결함 / §4 라운드별 5단계 심층
- `.claude/rules/anti-hallucination.md` (글로벌) — Read Before Cite
- `.claude/rules/safety.md` (글로벌) — 파괴 명령 / 시크릿
- `.claude/rules/korean-encoding-incident-2026-05-27.md` (글로벌) — 한글 손상 차단
- `.claude/agents/*.md` — 28 페르소나
- `~/.claude/scripts/record-agent-mapping.sh` — 명시 매핑 헬퍼
- `~/.claude/scripts/check-agent-delegation.sh` — PreToolUse 가드
- `~/.claude/scripts/sanitize-korean.sh` — 한글 손상 차단
- `~/.claude/scripts/verify-memory-integrity.sh` — SessionStart 검사
- 본 블루프린트 24 문서 [24 DEVELOPER_HANDOFF](./24_DEVELOPER_HANDOFF.md) — 사람 인수인계

## 확인 필요 사항

- [확인 필요] 본 문서가 새 라운드(R42+) 산출 시 자동 갱신되는 메커니즘 — 현재는 수동.
- [확인 필요] AI 도구별 (Claude / Cursor / Copilot / Windsurf) 본 문서 적용 정도 — 도구마다 system prompt 다름.
- [확인 필요] 28 에이전트의 정확한 description 트리거 keyword — `.claude/agents/<name>.md` grep 필요.
- [추정] 본 문서는 Claude Code (Anthropic) 기준 작성 — 다른 IDE 통합 도구 호환성 별도 검증.
