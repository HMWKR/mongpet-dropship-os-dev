# RLS Enforcement 재개 지점 (2026-05-30 체크포인트)

> 본 세션에서 RLS 인프라/정책 아티팩트를 빌드·적대적 리뷰·HIGH fix·커밋(`956fa31`)까지 완료.
> 브랜치 라이브 검증 중 "빈 브랜치" 장애 발견 → 체크포인트. 본 문서가 다음 세션 재개 SSoT.
> 런북 SSoT: [`rls-rollout-plan.md`](rls-rollout-plan.md).

---

## 완료 (커밋 `956fa31`)

| 아티팩트 | 내용 | 상태 |
|---|---|:-:|
| `server/src/lib/prisma-rls.ts` | Layer-1 세션변수 인프라 (AsyncLocalStorage + `$extends` **array-form** `$transaction([set_config 파라미터화, query])` = 동일 커넥션 보장, ENV 게이트 `RLS_SESSION_VAR` 기본 off, UUID fail-close, cron BYPASS) | 빌드+리뷰+fix |
| `prisma/migrations/manual/2026-05-30-rls-policies.sql` | 20 정책 전부 WITH CHECK (직접 18 + 경유 EXISTS 2). Section 2 FORCE / Section 3 앱롤(`cig_os_app` NOBYPASSRLS)+GRANT = 주석(활성화 단계) | 빌드+리뷰+fix |
| `2026-05-30-rls-rollback.sql` + `-EMERGENCY.sql` | 표준 + 즉시 롤백 | 완료 |

### 적대적 리뷰가 잡은 HIGH (전부 fix 완료)
- **H-1** (키스톤 무작동): interactive `$transaction(async tx=>query(args))` 의 `query(args)`가 tx 아닌 별도 풀 커넥션에서 실행 → SET LOCAL 무력 → **array-form `$transaction([set_config, query])`** 으로 fix (동일 커넥션 보장).
- **H-2**: `supplier_size_mappings` ENABLE RLS인데 정책 0 → 정책 추가.
- **H-3**: WITH CHECK 전무 → 전 정책 WITH CHECK 추가 (write-side 격리).

---

## 미완료 (다음 세션 재개 지점)

### 장애 1 — 빈 브랜치 (Supabase 프리뷰 브랜치 != manual-SQL 스키마 복제)
- Supabase 프리뷰 브랜치는 `supabase/migrations/` 만 복제. OS는 manual SQL 구축 → **브랜치에 테이블 0개**.
- **해결**: 전체 스키마 SQL 생성 완료 — `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script` → **1170줄 / 51 테이블** (재실행으로 재생성).

### 장애 2 — 목 테스트 한계
- OS 1078 테스트는 prisma mock → 브랜치 DB 미접촉. **브랜치로는 DB-레벨 RLS(SET ROLE 침투)만 검증 가능**.
- 앱 행위(M-2 중첩 트랜잭션, 라우트 breakage)는 **앱을 브랜치에 띄워야** 검증(별도).

### 재개 절차 (브랜치 staging)
```
1. Supabase 브랜치 재생성 (이번 rls-staging-test는 체크포인트 시 삭제)
2. 전체 스키마 적용: prisma db push (브랜치 DATABASE_URL = credential, 사장 영역)
   또는 1170줄 스키마 SQL 에디터 적용
3. RLS 적용: 2026-05-30-rls-policies.sql Section 1 + Section 2(FORCE) + Section 3(앱롤+GRANT) 활성화
   주의: supplier_size_mappings 는 브랜치(prisma diff)에 ENABLE RLS 없음 → ENABLE 추가 필요
4. 시드: 2 워크스페이스(WS_A/WS_B) + 대표 5 테이블(workspaces/rule_sets/sourcing_runs/sourcing_candidates/export_jobs) 행 — NOT NULL 컬럼 채움
5. 침투 테스트 (SQL Editor):
   SET ROLE cig_os_app;
   SELECT set_config('app.workspace_id','<WS_A>',false);
   SELECT count(*) FROM sourcing_runs;   -- WS_A 만
   SELECT count(*) FROM rule_sets;        -- WS_A 만
   -- WS_B 전환 → 격리 확인
   -- WITH CHECK: WS_A 컨텍스트에서 WS_B workspace_id INSERT → 차단 확인
   -- EXISTS: export_jobs 격리 확인
   RESET ROLE;
6. 게이트 5종(런북 §3): health / 라이브 매트릭스 / DB schema / 침투 0건 / 성능
7. 통과 시 production cutover (사장 careful):
   - prod 에 정책+FORCE+앱롤+GRANT 적용
   - prisma-rls.ts 통합 (auth.ts 에 bindWorkspaceToAls, 라우트 prisma->rlsPrisma 교체)
   - DATABASE_URL 이원화 (앱=cig_os_app NOBYPASSRLS / cron=postgres BYPASSRLS)
   - RLS_SESSION_VAR=1 + 앱롤 동시 활성
   - incident 시 2026-05-30-rls-rollback-EMERGENCY.sql 즉시 실행
```

### 잔존 의제 (런북 §C / TODO)
- **다형 모델** guard_results/override_logs: workspace_id 비정규화 백필 마이그 선행 필요(정책 미작성).
- **C 단계 경유 모델 ~20개** (depth-1~3): B 안정 후 정책 추가.
- **M-2**: interactive `$transaction(async tx=>)` 내부 `tx.op` 가 $extends 우회 → 브랜치 앱 라이브 검증 대상.
- **DATABASE_URL 이원화** (앱/시스템 롤 분리): 별 PR.

---

## 핵심 메타 학습
- **적대적 리뷰의 가치 입증**: 키스톤 H-1(SET LOCAL 무작동)을 prod 적용 전 포착. 안 잡았으면 브랜치에서 "정책 먹는 듯하나 실은 default-deny" 오판 위험.
- **빈 브랜치**: manual-SQL 스키마 프로젝트는 Supabase 브랜치가 스키마 미복제 → prisma db push/스키마 SQL 적용 선행 필수.
- **목 테스트 != RLS 검증**: prisma mock 테스트는 DB-레벨 RLS를 검증 못 함 → SET ROLE SQL 침투 테스트 + 앱-브랜치 라이브 별도.
