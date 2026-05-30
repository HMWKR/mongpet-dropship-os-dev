# PROJECT_PAGES — MongPet CIG OS 32 페이지별 상세 기능

> `PROJECT-ALL/` 3부작 중 ③. 32 페이지 각각의 URL·목적·화면 구성·세부 기능(버튼/입력/필터/모달/액션)·API·훅·권한·상태.
> 정체성은 [①](./PROJECT_WHAT.md), 기능 카탈로그는 [②](./PROJECT_FEATURES.md). 와이어프레임은 `docs/blueprint/07_UI_UX_WIREFRAMES.md`.

**권한 표기**: 🌐 전체 / 👤 OPERATOR+ / 🔒 APPROVER(OWNER·ADMIN) / 👑 OWNER / 👁 VIEWER 읽기.
**상태 표기**: 모든 데이터 페이지는 loading/empty/error 3종 (`status-views.tsx` SSoT).

---

## 공개 / 대시보드

### 1. `/login` — 로그인 🌐
- **목적**: 운영자 인증 (4 등급 RBAC)
- **화면**: 중앙 카드 (로고 + 이메일/비밀번호 input + 로그인 버튼)
- **세부 기능**:
  - 이메일 입력 (react-hook-form + Zod)
  - 비밀번호 입력 (마스킹)
  - [로그인] 버튼 → `POST /api/auth/login` → cookie 설정 → `/` 이동
- **API**: `POST /api/auth/login` | **훅**: use-auth (useLogin)
- **에러**: 401 한국어 alert("이메일 또는 비밀번호가 올바르지 않습니다") / rate-limit 10/min 429

### 2. `/` — 대시보드 🌐
- **목적**: 5 모듈 진입점 + 오늘의 상태
- **화면**: 8 모듈 카드 그리드 (sm 2열 / lg 3열)
- **세부 기능** ([검증됨] `(protected)/page.tsx`):
  - Sourcing Intelligence → `/sourcing`
  - 소싱 후보 → `/candidates`
  - MongPet Connector → `/connector`
  - Creative Studio → `/creative`
  - Approval Queue → `/approval`
  - 발행·Export → `/posts`
  - Performance Loop → `/performance`
  - 감사 로그 → `/audit-logs` 🔒 (OWNER/ADMIN 만 카드 노출)
- **훅**: useMe (role 가드) | **가드**: `hasRole(me.role, requireRoles)`

---

## 워크플로우 그룹

### 3. `/sourcing` — 소싱 run 목록 👤
- **목적**: run 시작 + 진행 모니터링 + 이력
- **화면**: SourcingFilterBar + run 테이블 + 페이지네이션
- **세부 기능**:
  - [+ 신규 run] 버튼 → 도매 어댑터 호출 (138ms 응답 → polling)
  - 필터 7종: Status / Source / Category / Species / Date / Search 등
  - 정렬 6종 (최신순 / 카테고리 등 — `category_asc` 시 그룹 헤더)
  - run 행 클릭 → `/sourcing/[id]`
  - 단건 삭제 (인라인 확인, APPROVER)
- **API**: `POST/GET/DELETE /api/sourcing-runs` | **훅**: use-sourcing

### 4. `/sourcing/[id]` — 소싱 run 상세 👤
- **목적**: run status / candidates / 로그
- **화면**: status badge + progress + 생성 후보 N건 링크 + metadata
- **세부 기능**: 후보 클릭 → `/candidates/[id]` / run 진행률 polling
- **API**: `GET /api/sourcing-runs/:id` | **훅**: use-sourcing

### 5. `/sourcing-requests` — 소싱 요청 목록 👤
- **목적**: 도매 미입고 신상품 견적 요청 (CJ Dropshipping/AutoDS 벤치마크, R14)
- **화면**: 요청 목록 테이블 + [+ 신규] 버튼
- **세부 기능**: 요청 행 클릭 → `[id]` / 신규 → `/new`
- **API**: `GET /api/sourcing-requests` | **훅**: use-sourcing-requests

### 6. `/sourcing-requests/new` — 소싱 요청 생성 👤
- **화면**: 요청 폼 (카테고리 / 키워드 / 선호 공급자 / 마감)
- **세부 기능**: [요청 제출] → `POST` → 24~48h 견적
- **API**: `POST /api/sourcing-requests`

### 7. `/sourcing-requests/[id]` — 소싱 요청 상세 👤(채택 🔒)
- **세부 기능**: 요청 상세 + APPROVER 채택/거절 → SourcingCandidate 생성 [추정]
- **API**: `GET/PATCH /api/sourcing-requests/:id`

### 8. `/candidates` — 후보 목록 👤(읽기 👁)
- **목적**: 검수 결정의 핵심 작업장
- **화면**: 16 필터바 + (모바일 카드 / 데스크톱 9열 테이블) + 체크박스 + CSV
- **세부 기능**:
  - **16 필터**: Status / Category / Species / Source / Score(범위) / Risk / Rights / Tag / Watermark / Margin(범위) / Saturation(범위) / AI-Score(범위) / Run / Date / Query / 정렬
  - 후보 행/카드 클릭 → `/candidates/[id]`
  - 체크박스 선택 (최대 3) → [비교] 버튼 → 비교 모달
  - **결정 버튼**: [✅ Approve] [❌ Reject] [⏸ Review] (인라인, VIEWER 비활성)
  - [CSV] → 19열 UTF-8+BOM (ko-KR) 다운로드
- **API**: `GET /api/candidates` / `PATCH /api/candidates/:id` | **훅**: use-candidates

### 9. `/candidates/[id]` — 후보 상세 👤
- **목적**: 결정 근거 데이터 종합 (밀도 최고)
- **화면**: 헤더(이미지+워터마크 오버레이+점수+결정버튼) + 탭/패널 20+
- **세부 기능**:
  - **헤더**: 상품 이미지 (watermark-overlay), Opportunity Score 바, [Approve/Reject/Review]
  - **supplier-meta-panel**: 도매처/SKU/재고/배송
  - **margin-simulator**: 판가/수수료/배송 입력 → 순익 실시간 계산
  - **competition-price-chart**: 경쟁 시세 분포 + median
  - **saturation-gauge**: 시장 포화도
  - **ai-success-gauge**: AI 성공 점수
  - **keyword-volume-chart / seasonality-indicator**: 키워드·계절성
  - **ranking-history-chart**: 점수 시계열
  - **image-rights-badge / classification-badge**: 권리·카테고리·species 배지
  - **tag-chips + tag-editor**: 태그 부여/해제
  - **comment-thread**: 코멘트 작성/조회
  - **alternative-suppliers-modal**: [대체 공급자 검색] 버튼
  - **creative-finder-modal**: [Creative Finder 영감] 버튼
  - **channel-variants-editor**: petshop 채널 변형
  - **size-chart-editor**: 사이즈 차트
- **API**: `GET /api/candidates/:id` + tags/comments/ranking-history | **훅**: use-candidates, use-candidate-tags, use-candidate-comments, use-ranking-history

### 10. `/candidates/winning` — Winning 큐 👤
- **목적**: AI 성공 80+ + 신상/틈새 + 권리 CLEAR 우선 처리
- **화면**: 후보 목록 (특수 필터 적용, 8번과 동형)
- **API**: `GET /api/candidates?winning` [추정] | **훅**: use-winning-candidates

### 11. `/wholesale-directory` — 도매 디렉토리 👤(추가 👑)
- **목적**: 800+ 도매처 검색 + Custom Sourcing Request 진입 (셀러나우 벤치마크)
- **세부 기능**: category/country 필터 + 디렉토리 항목 + [+ 추가] (OWNER)
- **API**: `GET/POST /api/wholesale-directory` | **훅**: use-wholesale-directory

### 12. `/supplier-size-mappings` — 사이즈 매핑 👤(쓰기 🔒)
- **목적**: 도매처 사이즈 → 표준 사이즈 정합 (R30)
- **세부 기능**: 매핑 테이블 + size-chart-editor + CRUD
- **API**: `/api/supplier-size-mappings` | **훅**: use-supplier-size-mappings

### 13. `/connector` — MongPet 연결 👤
- **목적**: petshop dry-run → create-draft → Job 이력
- **화면**: 연결 상태 + 1단계 Dry-run + 2단계 Create Draft + Job 이력 테이블
- **세부 기능**:
  - **연결 상태**: petshop 정상 여부 + schemaVersion + HMAC 정합
  - [🔍 Dry-Run 실행] → petshop 검증 → 통과/실패 목록 (권리/카테고리/스키마 사유)
  - [✅ ProductDraft 생성] → 통과 후보만 petshop 전송 (게시 X 경고)
  - Job 이력: Job ID / 후보수 / 타입 / 상태 / 결과
- **API**: `POST /api/export/mongpet/{dry-run,create-draft}` / `GET /api/export/jobs` | **훅**: use-connector

---

## AI / Spy 도구 그룹

### 14. `/rights-review` — 권리 검수 큐 🔒
- **목적**: UNCLEAR/UNKNOWN 후보 일괄 권리 검토
- **화면**: queue-list + 선택 체크박스 + 후보 증빙 패널
- **세부 기능**:
  - 큐 리스트: 후보 / 워터마크 / 증빙 수 / [상세] [↑승격]
  - [✅ 선택 N건 일괄 승격] → batch-approve-modal → AuditLog
  - rights-evidence-list / rights-evidence-form: 증빙 업로드 (Storage Presigned URL)
  - watermark-overlay: 워터마크 위치 시각 확인
- **API**: `/api/admin/rights-review` + `/api/admin/rights-evidence(+presign)` | **훅**: use-rights-review, use-rights-evidence

### 15. `/ads-spy` — 광고 인사이트 👤
- **목적**: 외부 광고 인텔리전스 (DropiSpy/Minea) + 엄선 큐
- **화면**: 플랫폼·점수 필터 + 광고 그리드 (ad-score-gauge)
- **세부 기능**:
  - 플랫폼 필터 (FB/IG/TikTok/PIN) + Score 필터 + Date
  - `?handPicked=true` → 엄선 큐 (AdScore 90+ + isNewEntry)
  - 광고 카드 클릭 → `/ads-spy/[id]`
  - [✨ 영감 매핑] → inspire-modal → AdInspiration
  - [POST sync] (APPROVER) → 어댑터 호출 + 영속 + AI Score
- **API**: `GET /api/admin/ads-spy` + `POST /sync` `/:id/inspire` | **훅**: use-ads-spy

### 16. `/ads-spy/[id]` — 광고 상세 👤
- **세부 기능**: engagement-history-chart + AI Score + creative 분석
- **API**: `GET /api/admin/ads-spy/:id` + engagement | **훅**: use-engagement-history

### 17. `/image-search` — 이미지 검색 👤(전수 인덱싱 👑)
- **목적**: 이미지 → CLIP 유사 후보·외부 광고 (pgvector 512차원)
- **세부 기능**:
  - dropzone (이미지 업로드 5MB multipart) → 유사 결과 N건
  - [단건 인덱싱] / [전수 인덱싱] (OWNER — 비용 보호)
- **API**: `POST /api/admin/image-search(+index-candidate/index-all)` | **훅**: use-image-search

---

## 콘텐츠 그룹

### 18. `/creative` — 콘텐츠 제작 👤
- **목적**: Brief 작성 + 생성
- **화면**: Brief 목록 테이블 + 신규 Brief 폼
- **세부 기능**:
  - Brief 목록: ID / 후보 / 상태 / 자산 수 / 생성
  - 신규 Brief 폼: 후보 선택 / Brand Guide 선택 / Tone / Style / 채널(체크박스) / 제약 → [🎨 생성 시작]
  - Brief 행 클릭 → `/creative/[id]`
- **API**: `GET/POST /api/creative/briefs` + `generate` | **훅**: use-creative

### 19. `/creative/[id]` — Brief 상세 + 자산 👤
- **화면**: Brief 메타 + 6 자산 preview + Guardrail 결과 패널
- **세부 기능**:
  - 6 자산 카드 (carousel/feed-ad/fitting-card/threads/blog/motion-reel) — 각 [편집] [QA]
  - **Guardrail 5종 결과**: Product Truth / AI Disclosure / Claim Risk / SKU Ad Eligibility / UGC Consent (PASS/WARN/FAIL)
  - creative-content-preview: 자산 미리보기
  - [✨ Creative Finder 영감] / [📋 승인 큐로 전송]
- **API**: `POST /api/creative/generate` + `/assets/:id/qa` | **훅**: use-creative, use-creative-finder

### 20. `/brand-guides` — 브랜드 가이드 목록 👤
- **세부 기능**: 가이드 목록 + [+ 신규] → `/new`, 행 클릭 → `/[id]`
- **API**: `GET /api/creative/brand-guides` | **훅**: use-brand-guides

### 21. `/brand-guides/new` — 가이드 생성 👤
- **세부 기능**: brand-guide-form (색상 팔레트 / 폰트 / 톤·매너) → [저장]
- **API**: `POST /api/creative/brand-guides`

### 22. `/brand-guides/[id]` — 가이드 상세/수정 👤
- **세부 기능**: brand-guide-form (수정) + [삭제]
- **API**: `GET/PATCH/DELETE /api/creative/brand-guides/:id`

### 23. `/creative-experiments` — A/B 실험 👤
- **세부 기능**: 실험 목록 + variants 비교 + status 토글 (DRAFT/RUNNING/COMPLETED)
- **API**: `/api/creative/experiments` | **훅**: use-creative-experiments

### 24. `/approval` — 승인 대기 👤(override 🔒)
- **목적**: QA 통과 자산 일반 승인 + override
- **화면**: 큐 리스트 (자산/Brief/타입/상태/Guardrail/결정)
- **세부 기능**:
  - 일반 승인: [✅] [❌] [✏] (QA 통과 자산, OPERATOR)
  - **override**: QA 실패(❌) 자산은 APPROVER 만 [🔄 override] + 사유 입력 → AuditLog
- **API**: `/api/creative/approval-queue` [추정] + `assets/:id/approve`

### 25. `/posts` — 발행 👤
- **목적**: 승인 자산 schedule/publish + metrics
- **세부 기능**:
  - post 목록: ID / 자산 / 채널 / 상태(SCHEDULED/PUBLISHED/FAILED) / 예약·발행 / 조회수
  - [schedule] (DatePicker 예약) / [publish] (즉시)
  - post metrics 미리보기 (Impressions/Clicks/Conversions/ENG + 시계열)
- **API**: `/api/creative/posts(+schedule/publish/metrics)` | **훅**: use-creative-posts

---

## 데이터 / 분석 그룹

### 26. `/analytics` — KPI 대시보드 👁(VIEWER+ 읽기)
- **목적**: 성과 종합 모니터링
- **화면**: KPI 카드 4 + 퍼널 + 카테고리 비교 + 결정 도넛 + 가설 카드
- **세부 기능**:
  - **KPI 카드**: AI 피팅 시작률(1순위) / 게시 SKU / 매출 전환 / 반품률 (트렌드 화살표)
  - **funnel-chart**: Sourcing→Candidates→Approved→Post (전환율)
  - **category-comparison**: 카테고리별 비중
  - **decision-donut**: APPROVE/REJECT/REVIEW 분포
  - **hypothesis-card**: 가설 검증 진행률 + [상세 분석]
- **API**: `/api/analytics/{kpi-summary,funnel,category-comparison,hypothesis}` | **훅**: use-analytics, use-hypothesis-validation

---

## 운영 그룹

### 27. `/performance` — 성과 👤
- **세부 기능**: overview + [sync] 버튼 (petshop metrics pull 수동 트리거)
- **API**: `GET /api/performance` | **훅**: use-performance

### 28. `/notification-rules` — 알림 규칙 👤
- **세부 기능**: rule-form (eventType / channel(EMAIL/SLACK/WEBHOOK) / address / enabled) + CRUD
- **API**: `/api/notification-rules` | **훅**: use-notification-rules

### 29. `/ugc-consents` — UGC 동의 👤
- **세부 기능**: 동의 목록 + 상태 변경(PENDING/GRANTED/DENIED/REVOKED) + 만료 표시
- **API**: `/api/ugc-usage-consents` | **훅**: use-ugc-consents

---

## 관리 그룹 🔒 (APPROVER 만)

### 30. `/channel-accounts` — 채널 계정 🔒
- **목적**: SNS 채널 자격증명 관리
- **세부 기능**: 채널별 카드(IG/Threads/TikTok/FB/PIN) + [연결] [해제] + 토큰 만료 알림 + **credentials 마스킹**
- **API**: `/api/channel-accounts` | **훅**: use-channel-accounts

### 31. `/cost-logs` — 비용 로그 🔒
- **세부 기능**: 자산별 비용(GENERATION/APPROVAL/PUBLICATION) + 집계 + 기간 필터
- **API**: `GET /api/creative/cost-logs` | **훅**: use-cost-logs

### 32. `/audit-logs` — 감사 로그 🔒
- **목적**: 운영 의사결정·연동 이벤트 추적
- **세부 기능**:
  - 시간순 목록: 시각 / User / Action / Resource / [상세]
  - 필터: User / Action / Resource / 기간
  - 단건 상세: changes Json (before/after) + reason(override) + IP + timestamp
  - [CSV] export
- **API**: `GET /api/admin/audit-logs(/:id)` | **훅**: use-audit-logs

---

## 페이지 ↔ 파이프라인 매핑

| 파이프라인 단계 | 페이지 |
|---|---|
| ① 소싱 | 3, 4, 5, 6, 7, 11, 12 |
| ② 후보 검수 | 8, 9, 10 |
| ③ 권리 검수 | 14, 17(보조), 29 |
| ④ 크리에이티브 | 18, 19, 20, 21, 22, 23, 15·16(영감) |
| ⑤ 승인 | 24 |
| ⑥ 발행 | 25, 30 |
| ⑦ 커넥터 | 13 |
| ⑧ 성과 루프 | 26, 27, 31(비용) |
| 공통/감사 | 1, 2, 28, 32 |

---

## 권한별 접근 요약

| 그룹 | OWNER 👑 | ADMIN 🔒 | OPERATOR 👤 | VIEWER 👁 |
|---|:-:|:-:|:-:|:-:|
| 대시보드/워크플로우/콘텐츠/운영 페이지 진입 | ✅ | ✅ | ✅ | ✅(읽기) |
| 후보 결정 / Brief / 발행 | ✅ | ✅ | ✅ | ❌ |
| Approval override | ✅ | ✅ | ❌ | ❌ |
| 권리 검수 큐 (14) | ✅ | ✅ | ❌ | ❌ |
| 관리 그룹 (30/31/32) | ✅ | ✅ | ❌ | ❌ |
| Wholesale 추가(11) / 전수 인덱싱(17) / Evidence 삭제(14) | ✅ | ❌ | ❌ | ❌ |

> 정확 매트릭스: `docs/blueprint/14_AUTH_AND_PERMISSIONS.md`.

---

## 관련 파일

- `PROJECT-ALL/PROJECT_WHAT.md` — ① 정체성·파이프라인·UI/UX
- `PROJECT-ALL/PROJECT_FEATURES.md` — ② 5 모듈 기능 카탈로그
- `src/app/(protected)/**/page.tsx` — 32 페이지 실제 파일
- `src/components/**` — 페이지별 컴포넌트 (~50)
- `src/hooks/use-*.ts` — 30 훅
- `docs/blueprint/06_SCREEN_STRUCTURE.md` — 화면 구조표
- `docs/blueprint/07_UI_UX_WIREFRAMES.md` — 15 화면 ASCII
- `docs/blueprint/14_AUTH_AND_PERMISSIONS.md` — 권한 매트릭스
- `docs/blueprint/05_USER_FLOW.md` — 사용자 흐름

## 확인 필요 사항

- [확인 필요] 9번 후보 상세의 정확한 탭/패널 배치 — 본 문서는 컴포넌트 존재 기반 재구성 (실제 레이아웃 차이 가능).
- [확인 필요] 7번 소싱 요청 채택 시 후보 자동 생성 여부.
- [확인 필요] 24번 approval-queue / 26번 hypothesis 의 정확한 endpoint path.
- [확인 필요] 각 페이지의 정확한 RBAC (특히 OPERATOR 의 brand-guides 쓰기 / notification-rules CRUD / size-mappings 쓰기) — 라우트 `checkRole` 교차.
- [추정] 페이지별 세부 버튼·필터는 06/07 블루프린트 + 컴포넌트 Glob 기반 — 일부 실제 UI 와 차이 가능. 정밀 검증은 라이브 walk (playwright) 권장.
