# 16. 외부 연동

## 외부 서비스 목록

| # | 서비스 | 용도 | 모드 | 연동 방식 |
|---|---|---|---|---|
| 1 | **petshop** (MongPet Select Production) | ProductDraft / read-only / metrics | live | HTTP API + HMAC-SHA256 6헤더 |
| 2 | **Supabase PostgreSQL** | CIG OS 전용 DB | live | Prisma 5.22 + Pooler 6543/5432 |
| 3 | **Supabase Storage** | rights-evidence 첨부 | live | Presigned URL (`storage/presign.ts`) |
| 4 | **도매꾹** (Domeggook) | 도매 SKU + 가격 + 재고 | mock → live | Open API (인증키, Private API 별도 신청) |
| 5 | **OWNERCLAN** | 도매 SKU | mock → live | JWT (sandbox/production, 30일 회전 cron) |
| 6 | **DropiSpy** | 외부 광고 인텔리전스 (Facebook/IG) | [추정 live] | HTTP API |
| 7 | **Minea** | 외부 광고 인텔리전스 (Pinterest/TikTok) | [추정 live] | HTTP API |
| 8 | **Naver Datalab** | 트렌드 신호 | mock → live | HTTP API (애플리케이션 등록, 일 1,000회 무료) |
| 9 | **Naver Shopping** | 시장 포화도 어댑터 | mock [추정] | HTTP API |
| 10 | **OpenAI** [추정 CLIP/임베딩 백엔드] | 이미지 임베딩 (CLIP 512차원) | [확인 필요] | SDK |
| 11 | **OpenAI** [추정] | Creative Asset 생성 / channel variants | [확인 필요] | SDK (`build-channel-variants-openai.ts`) |
| 12 | **Vercel** | Staging FE 배포 | live | CLI (`VERCEL_TOKEN`) |
| 13 | **GitHub Actions** | CI/CD | live | repository secrets/vars |
| 14 | **Slack** (옵션) | 배포 알림 | 게이트 (`SLACK_NOTIFY_ENABLED`) | Incoming Webhook |
| 15 | **Sentry / Amplitude** (옵션) | 에러 트래킹 / 행동 분석 | 미주입 | placeholder env |

## 1. petshop Connector (SSoT)

### 계약 (CLAUDE.md / shared/types/connector-contract.ts)

petshop `docs/integration/external-connector-contract.md` schemaVersion `2026-05-22 → 2026-06-15` 와 **1:1 정합**.

### Endpoint 매핑

| CIG OS (보내는 쪽) | petshop (받는 쪽) |
|---|---|
| `POST /api/export/mongpet/dry-run` | `POST /api/admin/import/product-drafts/dry-run` |
| `POST /api/export/mongpet/create-draft` | `POST /api/admin/import/product-drafts` |
| read-only pull | `GET /api/connector/products` |
| metrics pull | `GET /api/connector/products/metrics/*` |

### HMAC 6헤더

```
Authorization: Bearer <MONGPET_TOKEN>
X-MongPet-Source: mongpet-cig-os
X-MongPet-Idempotency-Key: <UUIDv4>
X-MongPet-Schema-Version: 2026-06-15
X-MongPet-Timestamp: 2026-05-27T10:00:00Z
X-MongPet-Signature: <hmac-sha256-hex>
```

canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` hex

### 불변 원칙 (PRD §18 lock #3·#7)

- **외부 승인 ≠ MongPet 게시** — CIG OS 는 ProductDraft 까지만, 게시 결정권은 petshop 운영자
- **petshop Production DB 직접 insert/update 금지** — Connector API 로만
- **schemaVersion drift 시 양 시스템 동시 배포** (deprecated `2026-05-22` 30일 윈도우, D+30=2026-07-15 차단 예정)

### 클라이언트 코드

- `server/src/lib/mongpet-connector.ts` — HMAC 6헤더 생성 + fetch + 재시도
- `server/src/utils/hmac.ts` [추정] — HMAC-SHA256 헬퍼

### Mock 환경

- `server/src/test/petshop-mock/index.ts` — petshop mock 서버 (HMAC 6헤더 1:1 재현)
- `npm run petshop:mock` — port 4099 listen
- E2E Connector 18 PASS ([검증됨] README) — mock 으로 전체 흐름 검증

### Live 전환

`MONGPET_BASE_URL=https://api.mongpet.net` env 한 줄 교체 — 클라이언트 코드 변경 0 ([검증됨] DEPLOY.md §5).

## 2. Supabase PostgreSQL (CIG OS 전용)

- 프로젝트: `uwnppsrqidflfzygrjqa`, region `ap-northeast-2`
- Pooler: 6543 (transaction, runtime), 5432 (session, migration)
- RLS 36 테이블 ENABLE ([검증됨] migration `enable_rls_36_tables_2026_05_23`)
- 마이그레이션 적용 채널: `supabase-mongpet` MCP `apply_migration` (R21-1 영속 정책)
- 별 프로젝트 — petshop 운영 DB 와 완전 분리

## 3. Supabase Storage (rights-evidence)

- Presigned URL 발급 → 클라이언트 직접 업로드 → URL 영속
- 코드: `server/src/lib/storage/presign.ts`
- 라우트: `POST /api/admin/rights-evidence/presign` (APPROVER)
- 본 업로드는 PUT presigned URL 로 클라이언트 직접 — BE multipart 미경유

## 4. 도매꾹 (Domeggook)

- Open API 키 발급 (자사몰/Private API 권한 1~2주 별도 신청)
- env: `WHOLESALE_DOMEGGOOK_API_KEY` + `WHOLESALE_DOMEGGOOK_API_BASE_URL`
- 어댑터: `server/src/lib/wholesale/domeggook.ts`
- R41 카테고리 코드 100% 정합 (`domeggook-r41-category-code.test.ts`, `domeggook-r41h-skip-ca.test.ts`)
- R41 cross-supplier SSoT (`r41-cross-supplier-ssot.test.ts`)
- Base URL default: `https://domeggook.com/ssl/api/`

## 5. OWNERCLAN

- JWT 인증 (ID/PW → POST /auth → 30일 토큰, 자동 갱신 cron 필요)
- sandbox(검증) → production(운영) 단계 전환
- env: `WHOLESALE_OWNERCLAN_USERNAME` / `PASSWORD` / `USER_TYPE=seller` / `SERVICE=ownerclan` / `AUTH_MODE=sandbox|production`
- 어댑터: `server/src/lib/wholesale/ownerclan.ts`
- R41 species 100% 정합 (`ownerclan-r41j-species.test.ts`, `ownerclan-r41j-category-key.test.ts`)
- 로그 마스킹 의무 (PW raw 출력 0)

## 6+7. Ads-Spy (DropiSpy + Minea)

- `server/src/lib/ads-spy/dropispy.ts` — Facebook/Instagram 광고 데이터
- `server/src/lib/ads-spy/minea.ts` — Pinterest/TikTok 광고 데이터
- `server/src/lib/ads-spy/score.ts` — engagement → AI Creative Score
- 라우트: `POST /api/admin/ads-spy/sync` (APPROVER) — 어댑터 호출 + ExternalAdSnapshot 영속
- R19-4 NEW-2 Hand-Picked 큐 (`?handPicked=true`)

## 8. Naver Datalab (Trend Signal)

- 애플리케이션 등록 → `NAVER_CLIENT_ID` + `NAVER_CLIENT_SECRET`
- `TREND_ADAPTER_MODE=live` + 두 토큰 모두 있으면 `NaverDatalabTrendAdapter` 자동 활성
- 그 외 `MockTrendAdapter` fallback
- 어댑터: `server/src/lib/trends/naver-datalab.ts`

## 9. Naver Shopping (Saturation)

- 어댑터: `server/src/lib/saturation/naver-shopping.ts`
- 시장 포화도 (검색 결과 수 / 가격 분산 / 판매자 수) 산출
- 현재 mock 사용 [추정]

## 10+11. OpenAI [추정 백엔드]

- `server/src/lib/cv/clip.ts` — CLIP 임베딩 512차원 (`AUTO_INDEX_EMBEDDINGS=true` 시 sourcing run 직후 자동)
- `server/src/lib/creative/build-channel-variants-openai.ts` — 채널 변형 자산 생성 [확인 필요 — OpenAI 외 다른 모델 가능성]
- 비용은 `CreativeCostLog` 모델에 자동 영속
- `/admin/image-search/index-all-candidates` 는 OWNER only (비용 보호)

## 12. Vercel (Staging)

- `.github/workflows/deploy-staging.yml`
- 1회 셋업: Vercel CLI 토큰 + `vercel link` + Vercel UI env 등록
- 자동 trigger: `main` push 마다 typecheck/lint/vitest/build/deploy/smoke/Lighthouse
- smoke 실패 시 previous deployment 자동 promote (다운타임 0)
- BE 호스팅 별도 [확인 필요]

## 13. GitHub Actions (CI)

- `.github/workflows/ci.yml` — lint:all + typecheck FE/BE + vitest + (옵션 `vars.E2E_ENABLED=true`) E2E
- `.github/workflows/deploy-staging.yml` — staging 자동 배포
- `.github/workflows/lighthouse-prod.yml` — production Lighthouse 임계 단언

## 14. Slack (옵션)

- `SLACK_WEBHOOK_URL` secret + `SLACK_NOTIFY_ENABLED=true` var
- Incoming Webhook URL 로 staging 배포 결과 push

## 15. Sentry / Amplitude (옵션, 미주입)

- `.env.production.example` §7 에 `PINO_LEVEL` / `SENTRY_DSN` / `AMPLITUDE_KEY` placeholder
- 본 라운드 미주입 — 별도 의제 (코드 grep 시 참조 0건일 가능성)

## 외부 어댑터 패턴 (Circuit Breaker)

`server/src/lib/wholesale/base-adapter.ts` ([검증됨]) — 모든 도매 어댑터 상속.

```
WHOLESALE_FAILOVER_THRESHOLD_FAILURES=3       # 5분 윈도우 내 실패 임계
WHOLESALE_FAILOVER_THRESHOLD_TIMEOUT_MS=300000 # 5분 윈도우
WHOLESALE_CIRCUIT_OPEN_DURATION_MINUTES=30    # OPEN 유지 30분
```

상태: CLOSED → 5분 3실패 → OPEN(30분) → HALF_OPEN(1요청) → CLOSED or OPEN.

## 결제 연동

❌ **사용 안 함** — CIG OS 는 결제 시스템 아님. 결제는 petshop 책임 (CLAUDE.md "위상" 절).

## 이메일 연동

❌ **현재 0** — 알림은 NotificationRule 모델에 EMAIL/SLACK/WEBHOOK 타입 정의되어 있으나 실 sender 구현 미확인 [확인 필요].

## AI API 연동

- OpenAI (CLIP 임베딩 + 채널 변형) [추정]
- 미래: 추가 모델 도입 가능 (Anthropic Claude / Stable Diffusion / Replicate 등) [의제]

## 분석 도구 연동

- 현재 0 (Sentry/Amplitude placeholder 만)
- AuditLog + SliSnapshot 모델로 내부 추적 (외부 분석 도구 대체)

## 관련 파일

- `server/src/lib/mongpet-connector.ts` — petshop 클라이언트
- `server/src/lib/wholesale/{base-adapter,mock,domeggook,ownerclan,multi-supplier,factory}.ts`
- `server/src/lib/ads-spy/{dropispy,minea,score,mock,types}.ts`
- `server/src/lib/cv/{clip,auto-index,watermark-auto-detect,factory,mock}.ts`
- `server/src/lib/creative/build-channel-variants-{openai,factory}.ts`
- `server/src/lib/trends/naver-datalab.ts`
- `server/src/lib/saturation/naver-shopping.ts`
- `server/src/lib/storage/presign.ts`
- `server/src/lib/sync/{price-sync-scheduler,petshop-metrics-puller}.ts`
- `server/src/lib/scheduler/{index,node-cron-adapter}.ts`
- `shared/types/connector-contract.ts` — petshop 계약 SSoT
- `docs/integration/external-connector-contract.md` — petshop 사본
- `docs/integration/migration-apply-runbook.md` — Supabase 마이그 적용
- `docs/integration/etl-scheduler-design.md` — Phase A node-cron / Phase B pg_cron
- `docs/DEPLOY.md` §5 — petshop 연동 절차
- `docs/blueprint/12_DATABASE_SCHEMA.md` — Supabase + RLS
- `docs/blueprint/13_API_STRUCTURE.md` — Connector endpoint
- `docs/blueprint/17_ENVIRONMENT_VARIABLES.md` — 외부 자격증명 env

## 확인 필요 사항

- [확인 필요] CLIP 백엔드의 정확한 API (OpenAI `text-embedding-3-*` vs HuggingFace vs 자체 호스팅).
- [확인 필요] Creative 자산 생성의 정확한 LLM (`build-channel-variants-openai.ts` 가 OpenAI API 호출인지 SDK인지).
- [확인 필요] NotificationRule 의 실제 sender 구현 — `EMAIL` 의 SMTP/SES, `SLACK` 의 webhook, `WEBHOOK` 의 generic POST.
- [확인 필요] DropiSpy/Minea 의 정확한 API 명세 및 rate limit.
- [확인 필요] Vercel staging 의 BE 호스팅 (Vercel Edge Functions 아니면 별 호스트 필요).
- [추정] live 도매 전환은 별도 사이클 — 현재 mock 모드 lock.
