# 12. 데이터베이스 스키마

## DB 사용 여부

✅ **사용** — PostgreSQL via Supabase 전용 프로젝트 (`uwnppsrqidflfzygrjqa`, region `ap-northeast-2`).
Prisma 5.22.0 + Pooler 6543 (runtime) / 5432 (migration).

## DB 관련 파일

- `prisma/schema.prisma` — **51 모델 / 1363줄** ([검증됨] `wc -l`, `grep -c '^model '`)
- `prisma/migrations/` — **13 timestamped** + **2 manual** + **2 combined** = 17 SQL
- `server/src/lib/prisma.ts` — Prisma client 싱글톤
- `server/src/lib/prisma-scoped.ts` — `workspaceId` 격리 helper
- `.env*.example` — `DATABASE_URL` (6543 pgbouncer) / `DIRECT_URL` (5432)

⚠️ **R21-1 영속 정책**: `prisma validate` / `prisma db pull` / `prisma migrate dev` 절대 금지 (R19-3 schema 1360→797줄 자동 손실 사고).

## 51 모델 — 그룹별 카탈로그

### 그룹 A. Shared / Infrastructure (12)

| # | 모델 | 핵심 역할 | 핵심 필드 |
|---:|---|---|---|
| 1 | `Workspace` | 멀티 테넌시 루트 | `id (uuid)`, `name`, `plan`, `createdAt`, `settings (Json)` |
| 2 | `User` | 운영자 계정 | `id`, `workspaceId`, `email (unique)`, `passwordHash`, `role`, `lastLoginAt` |
| 3 | `RefreshToken` (R6) | 30일 회전 토큰 | `id`, `userId`, `token (hashed)`, `expiresAt`, `revokedAt?`, `status` |
| 4 | `Role` | RBAC 역할 | `id`, `workspaceId`, `name (Owner/Admin/Operator/Viewer)`, `description` |
| 5 | `Permission` | 권한 정의 | `id`, `name`, `resource`, `action` |
| 6 | `RuleSet` | Guardrail 룰셋 | `id`, `workspaceId`, `ruleType`, `active` |
| 7 | `RuleVersion` | 룰 버전 | `id`, `ruleSetId`, `versionNumber`, `rules (Json)`, `activatedAt` |
| 8 | `GuardResult` | Guardrail 결과 | `id`, `workspaceId`, `targetId`, `targetType`, `passedChecks (Json)`, `failedChecks (Json)`, `timestamp` |
| 9 | `OverrideLog` | 운영자 override 기록 | `id`, `workspaceId`, `userId`, `targetType`, `targetId`, `reason`, `timestamp` |
| 10 | `ConnectorCredential` | petshop·SNS 자격증명 | `id`, `workspaceId`, `connectorType`, `credentialEncrypted`, `expiresAt` |
| 11 | `NotificationRule` | 알림 규칙 | `id`, `workspaceId`, `eventType`, `notificationChannel`, `targetAddress`, `enabled` |
| 12 | `SliSnapshot` (R7) | 운영 SLI 영속 | `id`, `workspaceId?`, `jobName`, `startedAt`, `durationMs`, `status`, `errorMessage?` |

### 그룹 B. Sourcing baseline (11)

| # | 모델 | 핵심 역할 | 핵심 필드 |
|---:|---|---|---|
| 13 | `SourcingRun` | 소싱 실행 단위 | `id`, `workspaceId`, `status (PENDING/RUNNING/COMPLETED/FAILED/CANCELLED)`, `startTime`, `endTime`, `createdAt` |
| 14 | `WholesaleSkuSnapshot` | 도매 SKU 스냅샷 | `id`, `workspaceId`, `sourcingRunId`, `wholesaleSkuId`, `sku`, `title`, `price`, `imageUrl`, `wholesaleSource` |
| 15 | `SourcingCandidate` | 후보 핵심 엔티티 | `id`, `workspaceId`, `sourcingRunId`, `wholesaleSkuId`, `status`, `selectedDecision`, `deletedAt?` |
| 16 | `OpportunityScore` | 종합 점수 | `id`, `candidateId`, `score (0-100)`, `algorithmVersion`, `components (Json)` |
| 17 | `RiskSignal` | 리스크 신호 | `id`, `candidateId`, `riskType (IP/CLAIM/COMPLIANCE/MARKET)`, `severity`, `evidence (Json)` |
| 18 | `MarketProductMatch` | 시장 상품 매칭 | `id`, `workspaceId`, `candidateId`, `similarProductId`, `matchScore` |
| 19 | `TrendSignal` | 트렌드 신호 | `id`, `workspaceId`, `category`, `strength (0-1)`, `expiresAt`, `metadata (Json)` |
| 20 | `Decision` | 결정 기록 | `id`, `candidateId`, `decisionType (APPROVE/REJECT/REVIEW)`, `decidedBy (userId)`, `rationale` |
| 21 | `ExportJob` | export 작업 | `id`, `workspaceId`, `status (QUEUED/RUNNING/COMPLETED/FAILED)`, `exportFormat` |
| 22 | `WatchlistItem` | 관심 SKU | `id`, `workspaceId`, `wholesaleSkuId`, `addedAt`, `removedAt?` |
| 23 | `AuditLog` | 감사 로그 (override/정책 변경) | `id`, `workspaceId`, `userId`, `action`, `resourceType`, `resourceId`, `changes (Json)`, `ipAddress`, `timestamp` |

### 그룹 C. Creative baseline (15)

| # | 모델 | 핵심 역할 | 핵심 필드 |
|---:|---|---|---|
| 24 | `CreativeBrandGuide` | 브랜드 가이드 | `id`, `workspaceId`, `brandName`, `colorPalette (Json)`, `fontFamily`, `tonOfVoice (Json)` |
| 25 | `CreativeBrief` | Brief (전제 자료) | `id`, `workspaceId`, `candidateId`, `briefStatus`, `content (Json: tone/style/constraints)` |
| 26 | `CreativePrompt` | 프롬프트 | `id`, `workspaceId`, `briefId`, `promptText`, `model` |
| 27 | `CreativeAsset` | 생성 자산 | `id`, `workspaceId`, `briefId`, `assetType (CAROUSEL/FEED_AD/FITTING_CARD/THREADS/BLOG/MOTION_REEL)`, `url`, `status` |
| 28 | `CreativeComplianceCheck` | AI Disclosure / Claim Risk | `id`, `workspaceId`, `assetId`, `passed`, `violations (Json)` |
| 29 | `ProductTruthCheck` | Product Truth | `id`, `candidateId`, `claimId`, `verified`, `evidence (Json)` |
| 30 | `SkuAdEligibility` | 광고 가능 판정 | `id`, `candidateId`, `platformName`, `eligible`, `reason (Json)` |
| 31 | `CreativeApproval` | 자산 승인 | `id`, `workspaceId`, `assetId`, `approvedBy`, `approvedAt`, `feedback` |
| 32 | `ChannelAccount` | SNS 채널 자격증명 | `id`, `workspaceId`, `channelType (IG/TIKTOK/FB/PIN/THREADS)`, `accountHandle`, `credentials (encrypted Json)` |
| 33 | `CreativePost` | 발행 단위 | `id`, `workspaceId`, `assetId`, `channelId`, `publishedAt?`, `status`, `scheduledFor?` |
| 34 | `CreativeMetric` | 발행 후 metrics | `id`, `workspaceId`, `postId`, `metricDate`, `impressions`, `clicks`, `conversions`, `engagement` |
| 35 | `CreativeExperiment` | A/B 실험 | `id`, `workspaceId`, `briefId`, `status`, `startDate`, `endDate`, `variants (Json)` |
| 36 | `UgcUsageConsent` | UGC 동의 | `id`, `candidateId`, `creatorId`, `consentStatus`, `grantedAt`, `contentUsageScope (Json)` |
| 37 | `CreativeCostLog` | 생성 비용 | `id`, `workspaceId`, `assetId`, `costType (GENERATION/APPROVAL/PUBLICATION)`, `amount`, `currency` |
| 38 | `CreativeGenerationJob` | 생성 작업 큐 | `id`, `workspaceId`, `briefId`, `status`, `progress` [추정] |

### 그룹 D. R10~R20 신규 (12)

| # | 모델 | 핵심 역할 | 핵심 필드 |
|---:|---|---|---|
| 39 | `WholesaleDirectoryEntry` (R10) | 800+ 도매 디렉토리 | `id`, `workspaceId?`, `supplierName`, `supplierType (DOMEGGOOK/OWNERCLAN/DIRECT/OTHER)`, `contactInfo (Json)`, `verifiedAt` |
| 40 | `ExternalAdSnapshot` (R13) | 외부 광고 스냅샷 | `id`, `workspaceId`, `adId`, `platform`, `adImageUrl`, `adText`, `creativeScore`, `engagementMetrics (Json)`, `capturedAt` |
| 41 | `AdInspiration` (R13) | 영감 매핑 | `id`, `workspaceId`, `sourceAdId (FK ExternalAdSnapshot)`, `title`, `applicability (Json)`, `savedAt` |
| 42 | `AdEngagementHistory` (R13) | engagement 시계열 | `id`, `adSnapshotId`, `engagementDate`, `metric`, `value`, `source` |
| 43 | `ImageEmbedding` (R11) | CLIP 임베딩 | `id`, `assetId? / candidateId?`, `embedding (vector(512))`, `model (CLIP/RESNET)`, `generatedAt` |
| 44 | `SourcingRequest` (R14) | Custom 소싱 요청 | `id`, `workspaceId`, `requestedBy (userId)`, `category`, `keywords`, `status`, `completedAt?` |
| 45 | `CandidateRankingHistory` (R15) | 후보 점수 시계열 | `id`, `candidateId`, `rankSnapshot (Json: rank/score/components)`, `rankedAt`, `batchId` |
| 46 | `CandidateTag` (R17) | 태그 | `id`, `workspaceId`, `tagName`, `category` |
| 47 | `CandidateTagAssignment` (R17) | 태그 부여 | `id`, `candidateId`, `tagId`, `assignedBy`, `assignedAt`, `reason` |
| 48 | `CandidateComment` (R17) | 후보 코멘트 | `id`, `candidateId`, `authorId`, `commentText`, `deletedAt?` |
| 49 | `WatermarkDetectionResult` (R18) | 워터마크 감지 | `id`, `candidateId`, `hasWatermark`, `confidence`, `detectionMethod`, `reviewedBy?` |
| 50 | `RightsEvidence` (R18) | 권리 증빙 | `id`, `candidateId`, `evidenceType`, `url`, `verifiedAt`, `verificationStatus` |

### 그룹 E. R30 추가 (1)

| # | 모델 | 핵심 역할 | 핵심 필드 |
|---:|---|---|---|
| 51 | `SupplierSizeMapping` (R30 manual SQL) | 공급자 사이즈 정합 | `id`, `supplierName`, `supplierSku`, `standardSize`, `sizeSystem (US/EU/ASIA/CUSTOM)` |

**확인 합계**: 12 + 11 + 15 + 12 + 1 = **51** ([검증됨]).

---

## 핵심 관계 (relationship)

```
Workspace 1─N User 1─N RefreshToken
        │
        ├─ N SourcingRun 1─N WholesaleSkuSnapshot
        │                  1─N SourcingCandidate
        │                       ├─ 1─N OpportunityScore
        │                       ├─ 1─N RiskSignal
        │                       ├─ 1─N MarketProductMatch
        │                       ├─ 1─N CandidateRankingHistory
        │                       ├─ N─N CandidateTag (via CandidateTagAssignment)
        │                       ├─ 1─N CandidateComment
        │                       ├─ 1─N WatermarkDetectionResult
        │                       ├─ 1─N RightsEvidence
        │                       ├─ 1─N Decision
        │                       └─ 1─N UgcUsageConsent
        │
        ├─ N CreativeBrief 1─N CreativePrompt
        │                  1─N CreativeAsset
        │                       ├─ 1─N CreativeComplianceCheck
        │                       ├─ 1─N CreativeApproval
        │                       ├─ 1─N CreativeCostLog
        │                       ├─ 1─N ImageEmbedding
        │                       └─ 1─N CreativePost 1─N CreativeMetric
        │                                            N─1 ChannelAccount
        │
        ├─ N ExportJob (→ petshop)
        ├─ N ExternalAdSnapshot 1─N AdInspiration
        │                       1─N AdEngagementHistory
        ├─ N TrendSignal
        ├─ N CandidateTag
        ├─ N WholesaleDirectoryEntry
        ├─ N SourcingRequest
        ├─ N NotificationRule
        ├─ N AuditLog
        ├─ N OverrideLog
        ├─ N RuleSet 1─N RuleVersion
        └─ N SliSnapshot

SupplierSizeMapping — 글로벌(workspace 무관) [추정 — manual SQL 확인 필요]
```

## 제약조건 / 인덱스

| 분류 | 정책 |
|---|---|
| Primary Key | 모든 모델 `id @id @default(uuid()) @db.Uuid` ([검증됨] CLAUDE.md 컨벤션) |
| Timestamp | `@db.Timestamptz()` ([검증됨] CLAUDE.md 컨벤션) |
| Naming | snake_case `@map` 컬럼 매핑 |
| Unique | `User.email` unique. `CandidateTagAssignment(candidateId, tagId)` unique [추정] |
| Foreign Key | 대부분 `onDelete: Restrict` [추정 — Prisma 기본]. `deletedAt?` 가 있는 모델은 soft delete |
| Soft Delete | `SourcingCandidate.deletedAt`, `CandidateComment.deletedAt`, `RightsEvidence (DELETE)` |
| Index 명시 | `candidate_filter_indexes` (R23 마이그) — status / category / score 복합 인덱스 |
| Index 명시 | `supplier_meta_indexes` (R23 마이그) — wholesaleSource / sku |
| Index 명시 | `image_embeddings_magic_search` — pgvector HNSW [추정] |
| Index 명시 | `ads_spy_ai_score_index` — creativeScore desc |
| RLS | **36 테이블 ENABLE** ([검증됨] `enable_rls_36_tables_2026_05_23`). Prisma `postgres` 역할 BYPASSRLS, anon/authenticated 차단 |

## 예상 SQL 구조 (요약 ERD)

```sql
-- Workspace 격리 패턴 (모든 도메인 테이블)
ALTER TABLE sourcing_candidates ADD COLUMN workspace_id UUID NOT NULL;
ALTER TABLE sourcing_candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON sourcing_candidates
  USING (workspace_id = current_setting('app.current_workspace_id')::uuid);

-- 핵심 인덱스 (R23 마이그)
CREATE INDEX sourcing_candidates_workspace_status_idx
  ON sourcing_candidates (workspace_id, status);
CREATE INDEX sourcing_candidates_workspace_category_idx
  ON sourcing_candidates (workspace_id, category);

-- pgvector ImageEmbedding (R11)
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE image_embeddings ADD COLUMN embedding vector(512);
CREATE INDEX image_embeddings_hnsw_idx
  ON image_embeddings USING hnsw (embedding vector_cosine_ops);

-- Soft delete 패턴
ALTER TABLE candidate_comments ADD COLUMN deleted_at TIMESTAMPTZ;
CREATE INDEX candidate_comments_active_idx
  ON candidate_comments (candidate_id)
  WHERE deleted_at IS NULL;
```

> 위는 [추정] 예시. 정확한 SQL 은 `prisma/migrations/<timestamp>_*/migration.sql` 참조.

## 마이그레이션 구조

```
prisma/migrations/
├── 20260524120000_candidate_filter_indexes/migration.sql
├── 20260524130000_supplier_meta_indexes/migration.sql
├── 20260524140000_ads_spy/migration.sql
├── 20260524180000_image_embeddings_magic_search/migration.sql
├── 20260524190000_sourcing_requests/migration.sql
├── 20260524200000_candidate_ranking_history/migration.sql
├── 20260524210000_candidate_tags_and_comments/migration.sql
├── 20260524220000_trend_signal_columns/migration.sql
├── 20260524220500_watermark_and_rights_evidence/migration.sql
├── 20260524230000_wholesale_directory/migration.sql
├── 20260524240000_ads_spy_ai_score_index/migration.sql
├── 20260524250000_ad_engagement_history/migration.sql
├── 20260524260000_sli_snapshots/migration.sql
├── manual/
│   ├── 2026-05-23-add-refresh-token.sql
│   └── 2026-05-25-add-supplier-size-mappings.sql
├── _combined_R23_apply_all.sql           ← R23 통합 적용
└── _combined_R23_rollback.sql            ← R23 롤백 (DESTRUCTIVE)
```

### 적용 채널 (R21-1 영속 정책)

- **유일 채널**: `supabase-mongpet` MCP `apply_migration` 호출
- **수동 SQL**: `prisma/migrations/<timestamp>_<name>/migration.sql` 신규 작성
- **Prisma Migrate 미사용**: `migration_lock.toml` 생성 X (prisma 가 자동 인지하지 못하게 격리)
- **상세**: `docs/integration/migration-apply-runbook.md`

### 금지 명령어

```bash
npx prisma validate          # ✗ 금지 — schema 자동 손실 가설 트리거
npx prisma db pull            # ✗ 금지
npx prisma migrate dev        # ✗ 금지
npx prisma migrate reset      # ✗ 절대 금지 — DROP DATABASE 수준
```

### 허용 명령어

```bash
npx prisma generate           # ✓ 허용 — schema → client 단방향
npx prisma format             # ✓ 허용 — 포맷 정렬
npx prisma db push            # ✓ dev 전용 (production X)
npx prisma migrate deploy     # ✓ production 적용 (또는 apply_migration MCP)
```

## RLS (Row-Level Security)

- ✅ **36 테이블 ENABLE** ([검증됨] migration `enable_rls_36_tables_2026_05_23`)
- Prisma 가 사용하는 `postgres` 역할은 BYPASSRLS — 어플리케이션 측에서 `workspaceId` 격리는 `prisma-scoped.ts` 가 책임
- anon/authenticated 역할은 RLS 강제 (Supabase Auth 미사용이라 직접 접근 0이지만 defense-in-depth)
- 신규 14 모델(R6/R7/R10~R20 + R30) 의 RLS ENABLE 여부 [확인 필요]

## /healthz 가 검증하는 핵심 5 테이블 ([검증됨] `server/src/index.ts:313`)

```typescript
{ name: 'sourcing_candidates',     delegate: () => prisma.sourcingCandidate.count() },
{ name: 'external_ad_snapshots',   delegate: () => prisma.externalAdSnapshot.count() },
{ name: 'image_embeddings',        delegate: () => prisma.imageEmbedding.count() },
{ name: 'sourcing_requests',       delegate: () => prisma.sourcingRequest.count() },
{ name: 'opportunity_scores',      delegate: () => prisma.opportunityScore.count() },
```

5 테이블 중 1+ 미마이그 시 503 + `degraded` 응답.

## 관련 파일

- `prisma/schema.prisma` — SSoT 51 모델 / 1363줄
- `prisma/migrations/` — 17 SQL
- `server/src/lib/prisma.ts` — client 싱글톤
- `server/src/lib/prisma-scoped.ts` — workspaceId 격리
- `server/src/index.ts:311-400` — `/healthz` 핵심 5 테이블 가드 + cron 4종 SliSnapshot 조회
- `docs/integration/migration-apply-runbook.md` — 적용 절차 SSoT
- `.claude/rules/prisma-validate-prohibition.md` — R21-1 영속 정책
- `docs/blueprint/16_EXTERNAL_INTEGRATIONS.md` — petshop·Supabase 연동
- `docs/blueprint/19_DEPLOYMENT.md` — `prisma migrate deploy` 정책

## 확인 필요 사항

- [확인 필요] R6 (RefreshToken), R7 (SliSnapshot), R10~R20 신규 12, R30 SupplierSizeMapping 의 RLS ENABLE 여부.
- [확인 필요] `CreativeGenerationJob` 모델의 정확한 필드.
- [확인 필요] `SupplierSizeMapping` 의 workspaceId 존재 여부.
- [확인 필요] `AdEngagementHistory.source` enum 의 정확한 값.
- [확인 필요] `ImageEmbedding` 의 `assetId` vs `candidateId` FK.
- [추정] 모든 모델의 `createdAt`/`updatedAt` 존재 — CLAUDE.md 컨벤션 기반.
- [추정] FK 정책 `onDelete: Restrict`.
