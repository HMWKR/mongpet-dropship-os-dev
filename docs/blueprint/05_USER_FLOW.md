# 05. 사용자 흐름

## 전체 사용자 흐름 (Master Loop)

```
[로그인]
   ↓
[대시보드 8 카드 — RBAC 가시 분기]
   ↓
┌──────────────────── 일일 운영 사이클 ────────────────────┐
│                                                          │
│  ① 소싱 (Sourcing Intelligence)                          │
│     /sourcing → run 시작                                 │
│         → mock/live 도매 어댑터 (도매꾹/OWNERCLAN)       │
│         → SKU 수집 + Opportunity Score + Risk Signal     │
│         → 자동 워터마크 감지 + CLIP 임베딩               │
│                                                          │
│  ② 후보 검수 (Candidates)                                 │
│     /candidates → 16 필터 + 정렬                         │
│         → 후보 상세 (margin/competition/saturation)      │
│         → 비교 모달 (최대 3건)                           │
│         → Approve / Reject / Review 결정                 │
│                                                          │
│  ③ 권리 검수 (Rights Review, APPROVER 만)                │
│     /rights-review → UNCLEAR/UNKNOWN 큐                   │
│         → 권리 증빙 첨부 → 일괄 승격                     │
│                                                          │
│  ④ 콘텐츠 생성 (Creative)                                 │
│     /creative → Brief 작성 → generate                    │
│         → Asset (6종) + Guardrail 5종 자동 QA            │
│                                                          │
│  ⑤ 승인 큐 (Approval Queue)                              │
│     /approval → 자산 검수                                 │
│         → 일반 승인 OR override (APPROVER + Audit Log)   │
│                                                          │
│  ⑥ 발행 (Posts)                                          │
│     /posts → schedule / publish                          │
│         → ChannelAccount 사용 (IG/Threads/TikTok 등)     │
│                                                          │
│  ⑦ Connector (petshop 전송)                              │
│     /connector → dry-run → create-draft                  │
│         → petshop ProductDraft 생성 (게시 X)             │
│         → petshop 운영자가 직접 게시 결정                │
│                                                          │
│  ⑧ 성과 (Performance Loop)                                │
│     /performance → metrics sync                          │
│         → petshop /metrics + SNS API → Cron pull         │
│     /analytics → KPI dashboard (AI 피팅 시작률 1순위)    │
│         → 가설 검증 → 소싱·콘텐츠 점수 재학습            │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

## 주요 사용 시나리오

### 시나리오 1. 사장 일일 모니터링 (OWNER, 30분)

```
1. /login → cookie 자동
2. / 대시보드: 오늘의 신규 후보·승인 대기·발행 알림 카드 확인
3. /analytics: AI 피팅 시작률 / 매출 전환 / 카테고리별 ROAS
4. /audit-logs: 어제 OPERATOR 결정 5건 sample 검수
5. /approval: override 대기 1~2건 처리 + Audit Log
6. /channel-accounts: 자격증명 만료 알림 (있을 시 갱신)
```

### 시나리오 2. 운영자 후보 검수 (OPERATOR, 2시간)

```
1. /login
2. /sourcing: 오늘 새로 들어온 run 확인
3. /candidates: 16 필터 (status=NEW, category=APPAREL, score≥70)
4. 후보 카드 클릭 → 후보 상세
   ├─ supplier-meta-panel (도매처/원가/배송)
   ├─ margin-simulator (판가/수수료 시뮬레이션)
   ├─ competition-price-chart (경쟁 시세)
   ├─ saturation-gauge (시장 포화도)
   ├─ ai-success-gauge (AI 성공 점수)
   ├─ image-rights-badge (권리 status)
   ├─ ranking-history-chart (점수 시계열)
   └─ alternative-suppliers-modal (대체 공급자)
5. 비교 모달 (최대 3건) → 우열 판정
6. Approve / Reject / Review 결정 + Audit Log 자동
7. /candidates/winning: 오늘의 Winning 큐 우선 처리
```

### 시나리오 3. 콘텐츠 생성 → 발행 (OPERATOR, 1시간)

```
1. /creative: 승인된 후보 선택 → Brief 작성 (tone/style/constraints)
2. POST /api/creative/generate → Asset 6종 (carousel/feed-ad/fitting-card/threads/blog/motion-reel)
3. /creative/[id]: 생성 결과 미리보기
4. POST /api/creative/assets/:id/qa → Guardrail 5종 자동
   ├─ Product Truth (도매 원본 vs 콘텐츠)
   ├─ AI Disclosure (AI 표시 의무)
   ├─ Claim Risk (효능 과장)
   ├─ SKU Ad Eligibility (광고 가능 SKU)
   └─ UGC Consent (UGC 사용 동의)
5. /approval: QA 통과 자산 일반 승인 (실패 시 OPERATOR 차단 → APPROVER 검토)
6. /channel-accounts: IG/Threads/TikTok 채널 선택
7. /posts: schedule (예약) 또는 publish (즉시)
8. 발행 후 /performance: metrics sync 자동 cron
```

### 시나리오 4. petshop 게이트 (OPERATOR, 30분)

```
1. /candidates: APPROVED 후보 N개 선택
2. /connector: dry-run 실행 → petshop 측 검증 응답 (validation/conflict)
3. dry-run 통과 → create-draft 실행
4. petshop 측 ProductDraft 생성 (게시 X)
5. petshop 운영자 별도 콘솔에서 검토 → 게시 결정
6. /connector: ExportJob 이력 확인 (성공/실패)
```

### 시나리오 5. 권리 검수 (APPROVER, 30분)

```
1. /rights-review: UNCLEAR/UNKNOWN 후보 큐
2. 후보 상세 → watermark-overlay 시각 확인
3. rights-evidence-form: 증빙 자료 업로드 (Storage Presigned URL)
4. 일괄 승격 (batch-approve-modal) → AuditLog 자동
5. /candidates: 권리 status CLEAR 전환된 후보 광고 가능
```

### 시나리오 6. 외부 협업자 읽기 (VIEWER, 자유)

```
1. /login (VIEWER 계정)
2. /analytics: KPI dashboard 모니터링
3. /candidates: 후보 목록 (read only — 결정 버튼 비활성)
4. /audit-logs: 운영자 결정 근거 확인
5. /rights-review: 권리 status 확인 (mutation 차단)
```

## 화면 이동 흐름 (도메인별)

### Sourcing → Candidates → Decision
```
/sourcing → (new run 클릭) → run 진행 polling
         → 완료 → /sourcing/[id] (run 상세)
         → 후보 N건 생성 → /candidates 자동 갱신
         → 후보 카드 클릭 → /candidates/[id]
         → Approve/Reject/Review → /candidates 목록 status 갱신
```

### Sourcing Request (Custom) — R14
```
/sourcing-requests → /sourcing-requests/new (form)
         → POST /api/sourcing-requests
         → 도매 파트너 견적 요청 (24~48h)
         → /sourcing-requests/[id]
         → APPROVER 채택/거절 → SourcingCandidate 자동 생성 [추정]
```

### Creative → Approval → Posts
```
/creative (Brief 목록) → 신규 Brief 작성
         → /creative/[id] (Brief 상세)
         → POST /api/creative/generate → Asset 생성
         → /approval (승인 대기 큐)
         → 일반 승인 OR override
         → /posts (발행 큐)
         → schedule 또는 publish
         → ChannelAccount 자격증명 사용
```

### Performance Loop
```
[cron] petshop /metrics pull (R23-2 SCHEDULER_ENABLED)
       → CreativeMetric / SliSnapshot 영속
/performance (overview)
/analytics (KPI dashboard)
       ├─ funnel-chart (sourcing→approved→export→post→sale)
       ├─ decision-donut (APPROVE/REJECT/REVIEW)
       ├─ category-comparison (카테고리별 ROAS)
       └─ hypothesis-card (가설 → 측정 → 학습)
```

### Ads-Spy → Inspiration → Creative
```
/ads-spy (외부 광고 목록)
       → 광고 클릭 → /ads-spy/[id]
       → ad-score-gauge + engagement-history-chart
       → inspire-modal → AdInspiration 매핑
       → /creative (Brief 작성 시 AdInspiration 참조)
       → /ads-spy?handPicked=true (엄선 큐, AdScore 90+)
```

### Image Search (CLIP)
```
/image-search → dropzone (이미지 업로드 5MB)
       → POST /api/admin/image-search → CLIP 코사인 유사 N건
       → 후보 cross-platform 매칭 결과 → 후보 상세 prefetch
```

## 성공 흐름

| 단계 | 성공 신호 |
|---|---|
| 로그인 | cookie 설정 + 대시보드 진입 |
| Sourcing run | 138ms 응답 (비동기) + polling 으로 RUNNING → COMPLETED + 후보 N건 |
| 후보 결정 | toast.success('승인되었습니다') + queryClient invalidate + 목록 갱신 |
| Creative 생성 | Asset URL 반환 + Guardrail 5종 PASS |
| Approval | 자산 status APPROVED + CreativeApproval 영속 |
| Connector dry-run | petshop 측 200 OK + ExportJob 상태 COMPLETED |
| Connector create-draft | petshop ProductDraft 생성됨 응답 + Job log |
| Post publish | ChannelAccount 통해 발행 + publishedAt 시각 영속 |
| Performance sync | CreativeMetric 갱신 + 대시보드 차트 반영 |

## 실패 흐름

| 단계 | 실패 시나리오 | 시스템 반응 |
|---|---|---|
| 로그인 | 자격증명 오류 | 401 + 한국어 alert ("이메일 또는 비밀번호가 올바르지 않습니다") + silent refresh 비발동 |
| 로그인 | rate-limit 10/min 초과 | 429 + 알림 + 1분 대기 안내 |
| Sourcing run | 도매 어댑터 Circuit Breaker OPEN | run status FAILED + 30분 OPEN 알림 |
| 후보 결정 | RBAC 거부 (VIEWER 가 시도) | 버튼 자체 비활성 (FE 가드) + BE 403 (defense-in-depth) |
| Creative 생성 | OpenAI rate-limit/timeout | retry 3회 후 실패 → CreativeGenerationJob status FAILED + 사용자 알림 |
| Approval override | OPERATOR 가 시도 | 403 + "권한이 없습니다" + Audit Log 미기록 |
| Connector dry-run | HMAC 서명 mismatch | petshop 401 + 한국어 alert + graceful (재시도 안 함) |
| Connector dry-run | petshop 502/timeout | ExportJob FAILED + 운영자 수동 재시도 |
| Connector schemaVersion drift | petshop 측 422 | 한국어 alert + 양 시스템 동시 배포 안내 |
| Post publish | ChannelAccount 토큰 만료 | 401 → post status FAILED + 채널 재연결 안내 |
| Watermark 감지 | OpenAI/CV API 실패 | imageRightsStatus UNKNOWN 유지 + 운영자 수동 검토 |
| Cookie 정합 깨짐 (DEPLOY §3.5) | FE/BE NODE_ENV 어긋남 | 보호 라우트 100% /login redirect (인증 자체 불가) |
| /healthz degraded | 5 테이블 중 1+ 미마이그 | 503 응답 + jobs 상태 함께 → 운영자 즉시 인지 |

## 예외 흐름

### 401 silent refresh (정상 만료)
```
fetch /api/candidates → 401
  → mutex acquireRefresh() (동시 다중 401 → 1회만 실행)
  → POST /api/auth/refresh → 200
  → 원 요청 재시도 1회 → 200 → 정상
```

### REVOKED refresh token (탈취 감지)
```
fetch → 401 → POST /api/auth/refresh
  → BE refresh-token.ts: refresh 가 REVOKED 상태 발견
  → 해당 사용자의 모든 RefreshToken 일괄 revoke (탈취 의심)
  → FE bailToLogin('/login') hard navigation
  → 사용자 재로그인 강제 (전 디바이스 세션 무효화)
```

### 부분 배포 cookie 어긋남
```
production FE build + dev BE runtime
  → middleware __Host-cig_access 기대 vs BE cig_access 발급
  → middleware: cookie 부재 판정
  → 모든 보호 라우트 /login redirect (인증 자체 불가)
  → 운영자 즉시 인지 → BE NODE_ENV=production 수정 후 재배포
```

### 도매 어댑터 Circuit Breaker
```
도매 API 5분 윈도우 내 3회 실패
  → Circuit OPEN (30분)
  → 30분 동안 모든 호출 즉시 차단 + fallback (mock or 대체 어댑터)
  → 30분 후 HALF_OPEN (1요청 시도)
  → 성공 → CLOSED (정상)
  → 실패 → OPEN 30분 재시작
```

## 사용자 행동별 시스템 반응

| 사용자 행동 | 시스템 반응 |
|---|---|
| 후보 결정 클릭 | optimistic UI 업데이트 → mutation → invalidate → toast |
| 비교 모달 후보 추가 (4번째) | 최대 3건 제한 알림 + 추가 차단 |
| CSV export 클릭 | 19열 UTF-8+BOM (ko-KR) 다운로드 |
| Sidebar 그룹 collapse (mobile) | localStorage `mongpet-sidebar-collapsed-groups` 영속 |
| Theme 토글 | localStorage + class toggle 즉시 |
| 새 sourcing run 폼 제출 | 138ms 응답 → polling 시작 → 진행률 표시 |
| Notification rule 추가 | rule-form 검증 → POST → 큐 표시 |
| 권리 증빙 업로드 | presigned URL 발급 → 직접 PUT → URL 영속 |
| 401 발생 | (사용자 인지 0) silent refresh → 재시도 |
| 403 발생 | 한국어 alert + 페이지 그대로 유지 |
| 5xx 발생 | sonner toast.error + graceful (페이지 깨지지 않음) |
| 네트워크 끊김 | React Query retry (default 3회) + offline 안내 [추정] |

## 관련 파일

- `src/app/(protected)/page.tsx` — 대시보드 8 카드
- `src/app/(protected)/sourcing/page.tsx` — Sourcing run 목록
- `src/app/(protected)/candidates/page.tsx` — 후보 16 필터
- `src/app/(protected)/connector/page.tsx` — petshop Connector
- `src/app/(protected)/creative/page.tsx` — Brief CRUD
- `src/app/(protected)/approval/page.tsx` — Approval Queue
- `src/app/(protected)/posts/page.tsx` — Posts
- `src/app/(protected)/analytics/page.tsx` — KPI dashboard
- `src/components/layout/sidebar.tsx` — 6 그룹 메뉴 흐름
- `src/lib/api.ts:124` — 401 silent refresh
- `server/src/lib/wholesale/base-adapter.ts` — Circuit Breaker
- `docs/blueprint/04_CORE_FEATURES.md` — 기능별 페이지 매핑
- `docs/blueprint/06_SCREEN_STRUCTURE.md` — 32 화면 표
- `docs/blueprint/07_UI_UX_WIREFRAMES.md` — 핵심 12 화면 ASCII

## 확인 필요 사항

- [확인 필요] SourcingRequest 채택 시 SourcingCandidate 자동 생성 여부 — 라우트 코드 확인.
- [확인 필요] React Query retry 정책 정확 횟수.
- [확인 필요] Sourcing run polling 의 정확한 interval (refetchInterval).
- [확인 필요] 네트워크 끊김 시 offline UI/큐잉 패턴 — 현재 단순 retry 추정.
- [추정] OWNER 일일 모니터링 시간 30분 — UX 페르소나 가정.
