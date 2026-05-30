# OS RLS(Row Level Security) 단계 롤아웃 런북 — P4-②

> 작성: 2026-05-30 (P4 OS 보안). 도메인 적합성 감사 §6.3 P0/보안.
> **목적**: 테넌트(workspace) 격리를 앱레이어(nested-where) 단일 의존 → **DB 레벨 강제(defense-in-depth)**로 격상.
> **원칙(사장 directive)**: 장기 유지보수/확장 우선. 고위험 production 변경은 careful 단계 + 롤백 가능하게.

---

## 0. 현황 (탐색 검증, 2026-05-30)

| 사실 | 함의 |
|---|---|
| `ENABLE RLS` 1테이블(supplier_size_mappings), `CREATE POLICY` **0건** | 기존은 정책 없는 default-deny ON/OFF (워크스페이스 행 격리 아님) |
| 세션변수(`current_setting('app.workspace_id')`) **0건** | RLS 실가동 인프라 부재 |
| prisma 싱글톤 `$use/$extends` **0개** | 세션변수 SET 후크 지점 없음 |
| Prisma 롤 **BYPASSRLS 전제** | 정책 추가해도 FORCE RLS + 롤 재정의 없이는 무력 |
| 격리 = nested-where **70회/13파일** | 누락 1건 = 크로스테넌트 유출 (코드 검토 의존) |
| GuardResult/OverrideLog **다형참조(FK 0)** | RLS USING절 작성 불가 — workspaceId 비정규화 선행 필요 |

> ✅ **P4-② NOW 완료분**: 민감모델(ExportJob/SkuAdEligibility) 격리 회귀 테스트 추가(`workspace-isolation.test.ts`). 앱레이어 누락을 CI에서 즉시 포착하는 방어선. **본 런북의 B/C(아래)는 사장님 OS DB careful 적용 영역**.

---

## 1. 모델별 workspaceId 도달 경로 (정책 작성 난이도)

### 직접 컬럼 보유 (11+1) — 정책 1줄, 쉬움
Workspace(자체)·RuleSet·ConnectorCredential·NotificationRule·SourcingRun·AuditLog·CreativeBrandGuide·CreativeBrief·ChannelAccount·CreativeExperiment·UgcUsageConsent·CreativeCostLog
> ⚠️ ChannelAccount는 직접 컬럼 보유하나 `prisma-scoped.ts` PoC 목록 누락 — PoC 갱신 필요.

### 경유(간접) — EXISTS 서브쿼리 정책
| 깊이 | 모델 | 경로 |
|:-:|---|---|
| 1 | WholesaleSkuSnapshot, SourcingCandidate, CreativePrompt, CreativeAsset | → run/brief.workspaceId |
| 2 | OpportunityScore·RiskSignal·MarketProductMatch·TrendSignal·Decision·**ExportJob**·WatchlistItem·CreativeComplianceCheck·ProductTruthCheck·**SkuAdEligibility**·CreativeApproval·CreativePost | → candidate→run / asset→brief |
| 3 | CreativeMetric | → post→asset→brief |
| N/A | **GuardResult·OverrideLog** | 다형참조 — **workspaceId 비정규화 컬럼 선행 필수** |

---

## 2. 3계층 구축 (B/C 공통 선행)

### 계층 1 — 세션변수 SET 인프라 (키스톤, 현재 0)
**연결 풀링 주의**: Prisma는 요청-커넥션 1:1 미보장 → `SET app.workspace_id`(세션 영속)는 **위험**(다음 요청에 누수). 정석은 **트랜잭션 내 `SET LOCAL`**.

권장 패턴 (`prisma.$extends` 또는 AsyncLocalStorage):
```ts
// 요청 preHandler: AsyncLocalStorage 에 workspaceId 바인딩
als.run({ workspaceId: request.authUser.workspaceId }, () => done());

// prisma $extends — 모든 쿼리를 트랜잭션으로 감싸 SET LOCAL 주입
prisma.$extends({
  query: { $allModels: { async $allOperations({ args, query }) {
    const ws = als.getStore()?.workspaceId;
    if (!ws) return query(args); // 시스템/cron 경로(BYPASS 롤) 예외
    return prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL app.workspace_id = '${ws}'`); // ws 는 UUID 검증 필수
      return query(args);
    });
  }}},
});
```
- ⚠️ SET LOCAL 값은 반드시 **UUID 형식 검증 후** 주입(SQL injection 차단). `als` 미설정 경로(cron/시스템)는 BYPASSRLS 롤로 분리.
- 비용: 모든 쿼리가 트랜잭션 래핑 → 성능 영향 측정 필요(벤치). 대안: 라우트 레벨 명시 트랜잭션.

### 계층 2 — CREATE POLICY (51모델)
```sql
-- 직접 모델 (예: sourcing_runs)
ALTER TABLE sourcing_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sourcing_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY ws_isolation ON sourcing_runs USING (
  workspace_id = current_setting('app.workspace_id', true)::uuid
);

-- 경유 모델 (예: export_jobs → candidate → run)
CREATE POLICY ws_isolation ON export_jobs USING (
  EXISTS (
    SELECT 1 FROM sourcing_candidates c JOIN sourcing_runs r ON r.id = c.run_id
    WHERE c.id = export_jobs.candidate_id
      AND r.workspace_id = current_setting('app.workspace_id', true)::uuid
  )
);

-- 다형 모델 (GuardResult/OverrideLog) — 비정규화 선행
ALTER TABLE guard_results ADD COLUMN workspace_id UUID; -- 백필 마이그 + write 경로 주입
CREATE POLICY ws_isolation ON guard_results USING (workspace_id = current_setting('app.workspace_id', true)::uuid);
```
- `current_setting('app.workspace_id', true)` 의 2번째 인자 `true` = 미설정 시 NULL 반환(에러 X) → 시스템 경로 BYPASS 롤과 정합.

### 계층 3 — Prisma 롤 권한 (앱중단 위험 핵심)
- 현재 Prisma 롤 = **BYPASSRLS 전제** → 정책 무력. 실 격리하려면:
  - 앱 쿼리용 롤: **BYPASSRLS 미보유** + 테이블 GRANT.
  - cron/마이그/시스템 롤: BYPASSRLS 유지(세션변수 미설정 경로).
- ⚠️ **앱중단 위험**: 롤 전환 후 정책 누락 테이블/경로가 1개라도 있으면 그 경로 전체 접근 차단(default-deny). **반드시 staging 검증 + 전 라우트 통합테스트 green 확인 후 production**.

---

## 3. 단계 롤아웃 (리스크 점증 — A→B→C)

| 단계 | 범위 | 적용 |
|:-:|---|---|
| **A (완료)** | 민감모델 격리 회귀 테스트 | ✅ 이번 세션 — DB 변경 0 |
| **A+** | 17 미커버 모델 격리 테스트 전수 | 안전 — 추가 회귀 가드 |
| **B** | 계층1 인프라 + 직접11 + ExportJob/SkuAdEligibility 정책 + 롤 분리 | staging 검증 후 production. GuardResult 비정규화 동반 |
| **C** | 51모델 전수 정책 + FORCE RLS + 롤 재정의 | B 안정 후. 경유3단계 성능 벤치 + connector/raw 경로 회귀 전수 |

### 각 단계 검증 게이트 (필수)
1. staging DB 에 정책 + 롤 적용
2. **전 라우트 통합테스트 green** (특히 connector/creative/sourcing — nested where 가 RLS 와 이중 적용돼도 통과해야 함)
3. cron 경로(price-sync 등) BYPASS 롤로 정상 동작 확인
4. 크로스테넌트 침투 테스트: WS_A 토큰으로 WS_B row 직접 쿼리 → 0건 반환 확인
5. 성능: 경유 모델 EXISTS 서브쿼리 p95 측정

### 롤백
- 정책: `DROP POLICY ws_isolation ON <table>;` (즉시)
- 롤: BYPASSRLS 복원 (즉시 격리 해제 — 앱 정상화)
- 인프라: `$extends` 제거 (코드 배포 롤백)
- **B/C 적용 전 반드시 롤백 스크립트 사전 작성 + staging 리허설**.

---

## 4. 즉시 액션 (우선순위)
1. ✅ **A** 민감모델 격리 테스트 (완료, 이번 세션)
2. **A+** 잔여 17모델 격리 테스트 (안전, 다음)
3. **B** 계층1 세션변수 인프라 PoC → staging 벤치 (성능 영향 확인)
4. **B** 직접11 + 민감2 정책 + 롤 분리 → staging 통합테스트 → production (사장 careful)
5. GuardResult/OverrideLog 비정규화 마이그 (다형 모델 RLS 선행)
6. **C** 전수 확장 (B 안정 후)

> **핵심**: B/C 의 롤 변경(BYPASSRLS 제거 + FORCE RLS)은 **앱 전체 default-deny 전환점**이라 staging 전수 검증 + 롤백 리허설 없이 production 금지. 서두르지 않는 것이 장기-최적.
