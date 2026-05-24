<!--
  MongPet CIG OS — PR Template
  글로벌 CLAUDE.md "커밋 메시지" 절 4 섹션 정합 (## What / ## Why / ## Impact / Co-Authored-By).
  본 template 는 PR 본문 ↔ commit message 구조 일관성 보존 목적.
-->

## What

<!-- 무엇을 변경했는가 (변경 범위·신규/수정/삭제). 코드/문서/마이그/CI 별 분리. -->

## Why

<!--
  왜 변경했는가 (사용자 요구·결함 해소·SSoT 동기·외부 의존 잠금).
  관련 issue/문서 인용:
  - issue: #
  - session-handoff §:
  - docs/decisions/...:
-->

## Impact

<!--
  변경 영향 범위.
  - BE 라우트:
  - FE 페이지:
  - DB 스키마/마이그:
  - 의존성 변경:
  - 보안 표면 (auth/RBAC/CORS/CSP/HSTS):
  - petshop 연동 계약 (schemaVersion / JSONB / HMAC):
-->

### 검증 (필수)

- [ ] `npm run typecheck` EXIT=0 (FE)
- [ ] `npm run typecheck:server` EXIT=0 (BE)
- [ ] `npm run lint:all` EXIT=0
- [ ] `npm test` PASS (vitest, 회귀 0)
- [ ] (UI 변경 시) Playwright MCP 또는 Chrome MCP 라이브 walk (`~/.claude/rules/uncompromising-rigor.md` §1 정합)
- [ ] (E2E 영향 시) `npx playwright test` PASS
- [ ] (마이그 변경 시) `prisma/migrations/manual/` SQL + runbook 갱신
- [ ] (petshop 계약 변경 시) `shared/types/connector-contract.ts` + petshop SSoT 동기 확인

### 결함 / 의제 (있으면)

<!--
  본 PR 에서 미해소한 발견 사항 (R-rigor §3 정합 — 모든 발견은 결함).
  사용자 명시 강등만 Low 인정.
  - High:
  - Medium:
  - Low (사용자 명시):
-->

---

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
