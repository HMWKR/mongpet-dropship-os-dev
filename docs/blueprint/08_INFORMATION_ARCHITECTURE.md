# 08. 정보 아키텍처 (IA)

## 메뉴 구조 (sidebar.tsx SSoT, R25-2)

```
[MongPet CIG OS 운영자 콘솔]
│
├── 대시보드  (단독, 그룹 외부)
│
├─── 워크플로우 ────────────────────────  (전 사용자 가시)
│    ├── 소싱                  /sourcing
│    ├── 소싱 요청             /sourcing-requests
│    ├── 소싱 후보             /candidates
│    ├── 위닝 큐               /candidates/winning           ← R17-1 (R25-2 4번째 승격)
│    ├── 도매 디렉토리         /wholesale-directory          ← R21-3
│    ├── 사이즈 매핑           /supplier-size-mappings       ← CR-fix S1-3 워크플로우 이동
│    └── MongPet 연결          /connector                    ← Z-23 한국어 (구 'Connector')
│
├─── AI / Spy 도구 ──────────────────────  (가시 분기)
│    ├── 권리 검수 큐 🔒        /rights-review                ← APPROVER 만 (sidebar+페이지+BE 3중 가드)
│    ├── 광고 인사이트         /ads-spy                      ← Z-23 (구 'Ads Spy')
│    ├── 이미지 검색           /image-search                 ← R15-2 CLIP
│    └── 엄선 큐               /ads-spy?handPicked=true      ← R19-4 NEW-2 (Z-23 '엄선 큐')
│
├─── 콘텐츠 ────────────────────────────  (전 사용자 가시)
│    ├── 콘텐츠 제작           /creative                     ← Z-23 (구 'Creative')
│    ├── 브랜드 가이드         /brand-guides
│    ├── A/B 실험              /creative-experiments
│    ├── 승인 대기             /approval
│    └── 발행                  /posts
│
├─── 데이터 / 분석 ─────────────────────  (VIEWER+ 읽기)
│    └── KPI 대시보드          /analytics                    ← R16-1
│
├─── 운영 ─────────────────────────────  (전 사용자 가시)
│    ├── 성과                  /performance
│    ├── 알림 규칙             /notification-rules
│    └── UGC 동의              /ugc-consents
│
└─── 관리 🔒 ───────────────────────────  (APPROVER 만 그룹 전체)
     ├── 채널 계정             /channel-accounts             ← credentials 마스킹
     ├── 비용 로그             /cost-logs                    ← 집계
     └── 감사 로그             /audit-logs                   ← override 추적
```

> 🔒 = APPROVER 만 가시. 미가시 항목이 있는 그룹은 헤더도 숨김.

### 모바일 accordion (sidebar.tsx)

- md 미만: 그룹 헤더가 toggle 버튼 + ChevronDown
- **default expanded** — 첫 진입 발견성 ↑
- localStorage `mongpet-sidebar-collapsed-groups` 영속 (collapse 한 그룹만 저장)
- prototype pollution 차단 (PROTO_KEYS 화이트리스트, CR-fix W6-3)
- 데스크톱(md+): 정적 div(heading), 항상 expanded — aria-expanded 의미 충돌 차단 (CR-fix W3-5)

## 페이지 간 관계 (DAG)

```
[/login] (공개)
   ↓
[/] 대시보드 ← 모든 보호 페이지 진입점
   │
   ├── 일일 운영 사이클 (Master Loop)
   │
   ├─ Sourcing 도메인
   │    /sourcing ─run시작─▶ /sourcing/[id] ─완료─▶ /candidates 자동 갱신
   │    /sourcing-requests ─신규─▶ /sourcing-requests/new
   │                        ─상세─▶ /sourcing-requests/[id] ─채택─▶ Candidate 생성
   │    /candidates ─클릭─▶ /candidates/[id]
   │                 ─CSV─▶ download (FE 처리, 19열)
   │                 ─비교─▶ Dialog (최대 3건)
   │    /candidates/winning ← /candidates 와 동형, 특수 필터
   │
   ├─ Connector 도메인
   │    /candidates (APPROVED 선택) ─▶ /connector
   │       ─dry-run─▶ petshop /api/admin/import/product-drafts/dry-run
   │       ─create-draft─▶ petshop ProductDraft 생성
   │       ─petshop 운영자─▶ (외부) 게시 결정
   │
   ├─ Creative 도메인
   │    /candidates (APPROVED) ─▶ /creative ─신규 Brief─▶ /creative/[id]
   │       ─generate─▶ Asset 6종 + Guardrail 자동 QA
   │       ─QA결과─▶ /approval (승인 대기 큐)
   │       ─승인─▶ /posts (발행 큐)
   │       ─schedule/publish─▶ ChannelAccount 사용
   │    /brand-guides ←참조 Brief
   │    /creative-experiments ←참조 Brief A/B
   │
   ├─ Performance 도메인
   │    /posts ─게시─▶ ChannelAccount API
   │       ─(cron sync)─▶ /performance
   │                    ─집계─▶ /analytics (KPI dashboard)
   │
   ├─ Ads-Spy 도메인 (역방향 영감)
   │    /ads-spy ─클릭─▶ /ads-spy/[id]
   │       ─영감 매핑─▶ AdInspiration
   │       ─참조─▶ /creative (Brief 작성 시)
   │
   ├─ AI/Spy 부가
   │    /image-search ─CLIP 검색─▶ 후보 cross-match
   │    /rights-review ─증빙 첨부─▶ /candidates 권리 status 갱신
   │
   ├─ 관리 (APPROVER)
   │    /channel-accounts ←참조 /posts (자격증명)
   │    /cost-logs ←참조 Creative 비용
   │    /audit-logs ←참조 모든 mutation (자동 기록)
   │
   └─ 보조 운영
        /wholesale-directory ─신규 도매처─▶ Custom Sourcing Request
        /supplier-size-mappings ←참조 SourcingCandidate sizeChart
        /notification-rules ←Event 트리거
        /ugc-consents ←Creative UGC 사용
```

## 콘텐츠 구조

### 1차 콘텐츠 분류 (5 모듈)

PRD §1.1 핵심 모듈 5 — 사이드바 그룹과 1:1 정합 ([검증됨]):

| 모듈 | 사이드바 그룹 | 핵심 페이지 |
|---|---|---|
| **Sourcing Intelligence** | 워크플로우 | sourcing, sourcing-requests, candidates, candidates/winning, wholesale-directory, supplier-size-mappings |
| **Creative Growth Studio** | 콘텐츠 | creative, brand-guides, creative-experiments, approval, posts |
| **Guardrail Center** | (AI/Spy + 콘텐츠 분산) | rights-review, ugc-consents + Brief 내부 QA |
| **MongPet Connector** | 워크플로우 | connector |
| **Performance Loop** | 데이터/분석 + 운영 | analytics, performance, notification-rules + ads-spy |

### 2차 분류 (정보 종류)

| 종류 | 페이지 | 데이터 |
|---|---|---|
| **운영 작업장** | sourcing, candidates, approval, posts, rights-review, connector | mutation 빈번 |
| **참조 자료** | brand-guides, wholesale-directory, supplier-size-mappings, channel-accounts | 변경 빈도 낮음 |
| **분석/모니터링** | analytics, performance, ads-spy, audit-logs, cost-logs | 읽기 위주 |
| **보조 도구** | image-search, creative-experiments, notification-rules, ugc-consents | 도메인 보조 |

## 데이터가 표시되는 위치

| 데이터 종류 | 1차 위치 | 2차 위치 | 3차 위치 |
|---|---|---|---|
| 후보 (SourcingCandidate) | /candidates | /candidates/[id] | /sourcing/[id] |
| Winning 후보 | /candidates/winning | (필터 변형 동일) | — |
| 후보 점수 (OpportunityScore) | /candidates 카드/테이블 | /candidates/[id] gauge | /analytics |
| 후보 시계열 (CandidateRankingHistory) | /candidates/[id] chart | — | — |
| 권리 상태 (imageRightsStatus) | /candidates 배지 | /candidates/[id] panel | /rights-review queue |
| 워터마크 (WatermarkDetectionResult) | /candidates/[id] overlay | /rights-review | — |
| 태그 (CandidateTag) | /candidates 칩 | /candidates/[id] editor | (필터에서) |
| 코멘트 (CandidateComment) | /candidates/[id] thread | — | — |
| Brief (CreativeBrief) | /creative | /creative/[id] | — |
| Asset (CreativeAsset) | /creative/[id] preview | /approval queue | /posts |
| Guardrail (GuardResult) | /creative/[id] panel | /approval (warning 표시) | /audit-logs |
| Post (CreativePost) | /posts | (자산 상세) | /performance metrics |
| Channel (ChannelAccount) | /channel-accounts | /posts (선택지) | — |
| 외부 광고 (ExternalAdSnapshot) | /ads-spy 그리드 | /ads-spy/[id] | (Brief 영감) |
| 트렌드 (TrendSignal) | /analytics | /candidates score 분해 | — |
| Export job (ExportJob) | /connector 이력 | — | /audit-logs |
| Audit (AuditLog) | /audit-logs | (각 페이지 결정 표시 hover) | — |
| Cost (CreativeCostLog) | /cost-logs | /creative/[id] | /analytics |
| Performance (CreativeMetric) | /performance | /posts/[id] metrics | /analytics |
| Notification (NotificationRule) | /notification-rules | (event 발생 시 외부 push) | — |
| UGC (UgcUsageConsent) | /ugc-consents | (자산 사용 시 참조) | — |

## 사용자가 정보를 탐색하는 방식

### 1) 메뉴 네비 (Sidebar)
- 6 그룹 → 항목 → 페이지 진입
- 모바일: accordion 토글 + localStorage 영속

### 2) URL 직접 입력
- `/candidates?status=NEW&category=APPAREL&score=70-100&sort=score_desc`
- query string 으로 필터·정렬·검색 영속 (다른 사용자와 URL 공유 가능)

### 3) 페이지 내 필터/검색
- candidates 16 필터 / sourcing 7 필터 / ads-spy 플랫폼·점수 필터

### 4) 상세 진입 (drill-down)
- 목록 → 항목 클릭 → 상세 → 관련 항목 모달
- 후보 → 비교 모달 / 대체 공급자 / Creative Finder

### 5) 역방향 탐색
- AuditLog 에서 user 클릭 → 그 user 의 활동 / resourceId 클릭 → 원본 페이지
- AdInspiration 에서 source 클릭 → /ads-spy/[id]

### 6) 검색 (전역 검색은 없음 [확인 필요])
- 페이지별 query 입력 (candidate filter bar 의 "Search" 등)
- 전역 search bar 미확인

## 정보 우선순위 (대시보드 8 카드 — 진입점 순서)

PRD §1.1 5 모듈 + 운영 카드 3종 ([추정 — 대시보드 직접 확인 필요]):

| 우선 | 카드 | 신호 |
|:-:|---|---|
| 1 | Sourcing | 신규/진행 run + 알림 |
| 2 | Candidates | PENDING / REVIEW 큐 |
| 3 | Connector | QUEUED / FAILED |
| 4 | Creative | Brief / Asset 생성 진행 |
| 5 | Approval Queue | 승인 대기 + override 알림 |
| 6 | Posts/Export | 예약/발행 진행 |
| 7 | Performance | KPI 트렌드 (AI 피팅 1순위) |
| 8 | Audit Logs | (APPROVER) 최근 활동 |

## 정보 밀도

| 페이지 | 밀도 (1~10) | 비고 |
|---|:-:|---|
| 대시보드 | 6 | 8 카드 — 진입점 |
| /candidates | 9 | 16 필터 + 9열 테이블 + CSV 19열 |
| /candidates/[id] | 10 | 20+ 컴포넌트 — 결정 근거 종합 |
| /analytics | 8 | KPI 4 + 퍼널 + 도넛 + 카테고리 + 가설 |
| /sourcing | 7 | 필터 7 + 테이블 + 카테고리 그룹 |
| /creative | 6 | Brief 목록 + 신규 폼 |
| /creative/[id] | 9 | Asset 6 × Guardrail 5 |
| /approval | 7 | 큐 + Guardrail 결과 |
| /posts | 7 | 목록 + metrics |
| /audit-logs | 8 | 무한 스크롤 + JSON diff |
| /login | 2 | 미니멀 |

> 운영자 콘솔 특성상 정보 밀도 ≥ 미니멀 우선.

## 한국어 메뉴 SSoT (R36 / Z-23)

라벨 변경 이력 ([검증됨] sidebar.tsx 주석):

| 구 라벨 | 신 라벨 (R36/Z-23) | 이유 |
|---|---|---|
| Connector | MongPet 연결 | 브랜드명 + 한국어 |
| Winning 큐 | 위닝 큐 | 영어+한국어 mix 해소 (D-Z-CIG-008) |
| Ads Spy | 광고 인사이트 | 한국어 |
| Hand-Picked | 엄선 큐 | 한국어 |
| Creative | 콘텐츠 제작 | 한국어 |

## 관련 파일

- `src/components/layout/sidebar.tsx` — GROUPS 배열 SSoT (94~191)
- `src/app/(protected)/page.tsx` — 대시보드 8 카드 매핑
- `src/components/layout/protected-shell.tsx` — Sidebar + TopBar + main
- `src/lib/auth.ts` — `hasRole()` (APPROVER 필터)
- `docs/blueprint/04_CORE_FEATURES.md` — 5 모듈 × 32 페이지
- `docs/blueprint/06_SCREEN_STRUCTURE.md` — 32 화면 표
- `docs/blueprint/07_UI_UX_WIREFRAMES.md` — 핵심 12 화면 ASCII
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — RBAC 매트릭스

## 확인 필요 사항

- [확인 필요] 대시보드 8 카드의 정확한 RBAC 분기 — `(protected)/page.tsx` `hasRole()` 호출 grep.
- [확인 필요] 전역 search bar 존재 여부 — TopBar 또는 cmd+K 패턴 미확인.
- [확인 필요] /audit-logs 의 user 클릭 시 활동 필터 자동 적용 여부.
- [추정] 정보 밀도 점수는 페이지 컴포넌트 수 기반 추정.
