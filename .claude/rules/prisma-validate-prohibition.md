# Prisma Validate 호출 금지 정책 (영속, R21-1)

> **R19-3 / R20-1 schema 1360→797줄 자동 손실 사고로부터 도출된 영속 정책. 어떤 상황에서도 `npx prisma validate` 호출 0 건 유지.**

## 1. 배경 — 사고 요약

- **R19-3 시점**: 36 모델 스키마(`prisma/schema.prisma`)가 1360줄 → **797줄로 자동 축소**.
  - 사라진 모델: SourcingRequest, CandidateRankingHistory, CandidateTag, CandidateTagAssignment, CandidateComment, WatermarkDetectionResult, RightsEvidence 등 R14/R16/R17/R18 turn 의 신규 모델 다수.
  - 마이그레이션 SQL 은 `prisma/migrations/` 에 모두 영속 (DB 미적용 상태) — schema 파일만 손실.
- **가설 (R19-3 발견 8 + R20-1 검증)**: `npx prisma validate` 호출 직후 schema 자동 축소.
  - `validate` 가 내부적으로 `db pull` 또는 schema refresh 트리거 → 운영 DB 의 미적용 마이그레이션 상태와 schema 동기화되며 미적용 모델 정의 삭제.
- **복구**: R20-1 (임채원) 에서 마이그레이션 SQL 으로부터 reverse-engineer 하여 1201줄 복원 + R21-1 영속 정책 수립.
- **R29.5 종료 시점 baseline (2026-05-25)**: schema **1296줄 / 50 모델** (R21-1 baseline 1201줄 / 48 모델 → R29.5 사이 +95줄 / +2 모델 누적 증가). R30 plan steady-booping-sutton drift 정정 매트릭스 #2/#3 정합. 본 정책 §4 / §6 의 라인 수 가드라인은 본 baseline 으로 갱신.

## 2. 금지 행위

### 2.1 절대 금지 명령어

```bash
npx prisma validate          # ✗ 금지 — schema 자동 손실 가설 트리거
npx prisma db pull            # ✗ 금지 — validate 와 동일 risk (수동 강제 동기화)
npx prisma migrate dev        # ✗ 금지 — 자동 schema reset + apply 위험 (운영 DB 와 어긋남)
npx prisma migrate reset      # ✗ 절대 금지 — DROP DATABASE 수준 파괴적
```

### 2.2 허용 명령어

```bash
npx prisma generate           # ✓ 허용 — schema → client 단방향 (DB 접근 0, 손실 무관)
npx prisma format             # ✓ 허용 — schema 포맷 정렬 (DB 접근 0)
```

## 3. 마이그레이션 적용 채널 (SSoT)

- **유일 채널**: `supabase-mongpet` MCP `apply_migration` 호출 (운영자 권한).
- **수동 SQL 파일**: `prisma/migrations/<timestamp>_<name>/migration.sql` 신규 작성.
- **Prisma Migrate 미사용**: `prisma/migrations/migration_lock.toml` 은 생성하지 않고, prisma 가 자동 인지하지 않도록 격리.
- 상세 적용 절차: `docs/integration/migration-apply-runbook.md` (R21-1 신규).

## 4. 영속 체크리스트 (PR 리뷰 / CI)

### 4.1 PR 리뷰 의무 체크

- [ ] PR diff 에 `prisma validate` / `prisma db pull` / `prisma migrate dev` 추가 0건 확인.
- [ ] `package.json` scripts 에 위 명령어 신규 등록 없음 확인.
- [ ] `.github/workflows/*.yml` 에 위 명령어 호출 없음 확인.
- [ ] `tsx`/`node` 스크립트에서 `child_process.exec`/`spawn` 로 위 명령어 호출 없음 확인.

### 4.2 검증 명령

```bash
# package.json + 워크플로우 + 셸 스크립트 전수 grep (현재 0건 확인됨)
grep -rE "prisma\s+(validate|db pull|migrate dev|migrate reset)" \
  --include="*.json" --include="*.yml" --include="*.yaml" --include="*.sh" --include="*.md" \
  --exclude-dir=node_modules .
```

## 5. 환각 방지 — 검증 마커

- 본 정책의 R19-3 / R20-1 / R21-1 사건 인용은 `docs/domain-knowledge/be-insights.md` 의 해당 turn 인사이트 [검증됨].
- 가설 (`validate → db pull → schema 축소`) 은 R20-1 검증 시 prior turn 의 schema 손실 재발 0건으로 강력하지만 [추정] — 공식 Prisma 이슈는 미확인.
- 재발 시: 본 정책의 가설 확정 + Prisma GitHub issue 보고 의제.

## 6. 위반 시 절차

1. 작업 즉시 정지 — 추가 도구 호출 금지.
2. `wc -l prisma/schema.prisma` 즉시 확인.
3. 라인 수가 1296 미만이면 schema 손실 가능성 (R29.5 종료 baseline) — `git status` / `git diff prisma/schema.prisma` 확인. (R20-1 ~ R28 시점 baseline 은 1201, R29~R29.5 사이 +95줄 누적 영속.)
4. 손실 확인 시 `git restore prisma/schema.prisma` 또는 최근 커밋 시점으로 복구.
5. R20-1 인사이트 (be-insights.md) 의 reverse-engineer 절차 참조하여 마이그레이션 SQL 기반 복원.

## 7. 관련 파일

- `docs/domain-knowledge/be-insights.md` — R19-3 발견 8 (자동 손실 가설) / R20-1 복구 P0 / R21-1 영속화.
- `docs/integration/migration-apply-runbook.md` — 마이그레이션 적용 절차 SSoT (R21-1 신규).
- `prisma/schema.prisma` — **50 모델 (PRD §14 baseline 36 + R6/R7/R10~R20 신규 14), 1296줄 (R29.5 종료, 2026-05-25)**. (R21-1 확정 baseline = 48 모델 / 1201줄 — R29~R29.5 사이 RefreshToken+SliSnapshot 신규 2 모델 / +95줄 영속.)
- `prisma/migrations/` — 11 마이그레이션 + 1 manual SQL.
