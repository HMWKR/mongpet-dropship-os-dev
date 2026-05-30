# 06. 화면 구조

## 전체 화면 목록 (32개)

| # | URL 경로 | 페이지 파일 | 분류 | 목적 |
|---:|---|---|---|---|
| 1 | `/login` | `src/app/login/page.tsx` | 공개 | 로그인 |
| 2 | `/` | `src/app/(protected)/page.tsx` | 대시보드 | 8 카드 — RBAC hasRole 분기 |
| 3 | `/sourcing` | `src/app/(protected)/sourcing/page.tsx` | 워크플로우 | Sourcing run 목록 (R37 7 필터 + 6 정렬) |
| 4 | `/sourcing/[id]` | `src/app/(protected)/sourcing/[id]/page.tsx` | 워크플로우 | run 상세 (status·candidates·log) |
| 5 | `/sourcing-requests` | `src/app/(protected)/sourcing-requests/page.tsx` | 워크플로우 | Custom 소싱 요청 목록 (R14) |
| 6 | `/sourcing-requests/new` | `src/app/(protected)/sourcing-requests/new/page.tsx` | 워크플로우 | 요청 생성 폼 |
| 7 | `/sourcing-requests/[id]` | `src/app/(protected)/sourcing-requests/[id]/page.tsx` | 워크플로우 | 요청 상세 + 채택/거절 |
| 8 | `/candidates` | `src/app/(protected)/candidates/page.tsx` | 워크플로우 | 후보 16 필터 + 정렬 + CSV 19열 |
| 9 | `/candidates/[id]` | `src/app/(protected)/candidates/[id]/page.tsx` | 워크플로우 | 후보 상세 (20+ 컴포넌트) |
| 10 | `/candidates/winning` | `src/app/(protected)/candidates/winning/page.tsx` | 워크플로우 | Winning 큐 (Score 80+ + 신상/틈새 + CLEAR) |
| 11 | `/wholesale-directory` | `src/app/(protected)/wholesale-directory/page.tsx` | 워크플로우 | 800+ 도매 디렉토리 (셀러나우 벤치마크) |
| 12 | `/supplier-size-mappings` | `src/app/(protected)/supplier-size-mappings/page.tsx` | 워크플로우 | 사이즈 매핑 (R30 SupplierSizeMapping) |
| 13 | `/connector` | `src/app/(protected)/connector/page.tsx` | 워크플로우 | petshop dry-run / create-draft + Job 이력 |
| 14 | `/rights-review` | `src/app/(protected)/rights-review/page.tsx` | AI/Spy | 권리 검수 큐 (APPROVER 만) |
| 15 | `/ads-spy` | `src/app/(protected)/ads-spy/page.tsx` | AI/Spy | 외부 광고 목록 (Hand-Picked `?handPicked=true`) |
| 16 | `/ads-spy/[id]` | `src/app/(protected)/ads-spy/[id]/page.tsx` | AI/Spy | 광고 상세 + engagement history |
| 17 | `/image-search` | `src/app/(protected)/image-search/page.tsx` | AI/Spy | CLIP 이미지 검색 |
| 18 | `/creative` | `src/app/(protected)/creative/page.tsx` | 콘텐츠 | Brief 목록 + 생성 |
| 19 | `/creative/[id]` | `src/app/(protected)/creative/[id]/page.tsx` | 콘텐츠 | Brief 상세 + Asset preview |
| 20 | `/brand-guides` | `src/app/(protected)/brand-guides/page.tsx` | 콘텐츠 | 브랜드 가이드 목록 |
| 21 | `/brand-guides/new` | `src/app/(protected)/brand-guides/new/page.tsx` | 콘텐츠 | 가이드 생성 |
| 22 | `/brand-guides/[id]` | `src/app/(protected)/brand-guides/[id]/page.tsx` | 콘텐츠 | 가이드 상세 + 수정 |
| 23 | `/creative-experiments` | `src/app/(protected)/creative-experiments/page.tsx` | 콘텐츠 | A/B 실험 (CreativeExperiment) |
| 24 | `/approval` | `src/app/(protected)/approval/page.tsx` | 콘텐츠 | Approval Queue |
| 25 | `/posts` | `src/app/(protected)/posts/page.tsx` | 콘텐츠 | 발행 (schedule/publish + metrics) |
| 26 | `/analytics` | `src/app/(protected)/analytics/page.tsx` | 데이터/분석 | KPI dashboard |
| 27 | `/performance` | `src/app/(protected)/performance/page.tsx` | 운영 | 성과 overview + sync |
| 28 | `/notification-rules` | `src/app/(protected)/notification-rules/page.tsx` | 운영 | 알림 규칙 CRUD |
| 29 | `/ugc-consents` | `src/app/(protected)/ugc-consents/page.tsx` | 운영 | UGC 사용 동의 |
| 30 | `/channel-accounts` | `src/app/(protected)/channel-accounts/page.tsx` | 관리 (APPROVER) | SNS 채널 자격증명 |
| 31 | `/cost-logs` | `src/app/(protected)/cost-logs/page.tsx` | 관리 (APPROVER) | Creative 비용 로그 |
| 32 | `/audit-logs` | `src/app/(protected)/audit-logs/page.tsx` | 관리 (APPROVER) | 감사 로그 |

## 화면별 상세

### 1. `/login` — 로그인 (공개)

| 항목 | 내용 |
|---|---|
| 목적 | 운영자 인증 (4 등급 RBAC) |
| 주요 UI | 이메일·비밀번호 input + 로그인 버튼 |
| 사용자 행동 | 자격증명 입력 → POST /api/auth/login → cookie 설정 → / 이동 |
| 연결 기능 | `useLogin()` 훅 |
| 에러 처리 | 401 한국어 alert + rate-limit 10/min 안내 |

### 2. `/` — 대시보드

| 항목 | 내용 |
|---|---|
| 목적 | 5 모듈 진입점 + 오늘의 상태 |
| 주요 UI | 8 카드 — Sourcing Intelligence / Candidates / MongPet Connector / Creative Studio / Approval Queue / Posts·Export / Performance Loop / Audit Logs |
| 사용자 행동 | 카드 클릭 → 각 페이지 이동 |
| RBAC 분기 | OWNER/ADMIN: 8 카드 모두 / OPERATOR: 6 (Audit/Channel/Cost 제외 [추정]) / VIEWER: 6 (mutation 카드 제외 [추정]) |
| 연결 기능 | PageHeader + 카드별 도메인 훅 |

### 3. `/sourcing` — Sourcing 목록

| 항목 | 내용 |
|---|---|
| 목적 | run 시작 + 진행 모니터링 + 이력 |
| 주요 UI | `SourcingFilterBar` (7 필터 + 6 정렬) + 카테고리 그룹핑 + 페이지네이션 + 단건 삭제 인라인 확인 |
| 사용자 행동 | 신규 run 시작 / 필터 적용 / 카테고리 그룹 토글 / run 상세 |
| 연결 기능 | `use-sourcing` + `useSourcingRuns()` |
| R37 Phase B | `sortBy='category_asc'` 시 카테고리 그룹 헤더 |

### 4. `/sourcing/[id]` — Sourcing run 상세

| 항목 | 내용 |
|---|---|
| 목적 | run status / candidates / 로그 |
| 주요 UI | status badge / progress / 생성 후보 N건 링크 / metadata |
| 사용자 행동 | 후보 클릭 → /candidates/[id] |

### 5~7. `/sourcing-requests` 시리즈

Custom 도매 파트너 견적 요청 (CJ Dropshipping/AutoDS 벤치마크, R14). 목록·신규폼·상세.

### 8. `/candidates` — 후보 목록

| 항목 | 내용 |
|---|---|
| 목적 | 검수 결정의 핵심 작업장 |
| 주요 UI | `CandidateFilterBar` (16 필드) + 모바일 카드 / 데스크톱 9열 테이블 + 체크박스 (최대 3) → 비교 모달 + CSV (19열, UTF-8+BOM, ko-KR) |
| 사용자 행동 | 필터 / 정렬 / 비교 / Approve·Reject·Review / CSV download |
| 연결 기능 | `use-candidates`, `use-winning-candidates`, `use-candidate-tags` |

### 9. `/candidates/[id]` — 후보 상세

| 항목 | 내용 |
|---|---|
| 목적 | 결정 근거 데이터 종합 |
| 주요 UI (20+ 컴포넌트) | classification-badge, image-rights-badge, status-badge, ai-success-gauge, saturation-gauge, seasonality-indicator, supplier-meta-panel, margin-simulator, competition-price-chart, keyword-volume-chart, ranking-history-chart, watermark-overlay/panel, alternative-suppliers-modal, creative-finder-modal, channel-variants-editor, comment-thread, tag-chips/editor |
| 사용자 행동 | 결정 + 태그 + 코멘트 + 권리 증빙 + 대체 공급자 검색 + Creative 영감 검색 |

### 10. `/candidates/winning` — Winning 큐

| 목적 | AI 성공 점수 80+ + 신상/틈새 + 권리 CLEAR 후보 우선 처리 |
| 주요 UI | 후보 목록 (특수 필터 적용) — 일반 candidates 페이지와 동형 |
| 연결 | `use-winning-candidates` |

### 11. `/wholesale-directory` — 도매 디렉토리

| 목적 | 800+ 도매처 검색 + Custom Sourcing Request 진입 |
| 주요 UI | category/country 필터 + 디렉토리 항목 + 신규 추가 (OWNER) |
| 연결 | `use-wholesale-directory` |

### 12. `/supplier-size-mappings` — 사이즈 매핑

| 목적 | 도매처 사이즈 → 표준 사이즈 정합 (R30 R30 SupplierSizeMapping) |
| 주요 UI | 매핑 테이블 + size-chart-editor + CRUD |
| 연결 | `use-supplier-size-mappings` |

### 13. `/connector` — petshop Connector

| 목적 | dry-run 검증 → create-draft → Job 이력 모니터링 |
| 주요 UI | 후보 선택 → dry-run 버튼 → 결과 표시 → create-draft 버튼 → Job 이력 테이블 |
| 연결 | `use-connector` |
| 외부 | petshop /api/admin/import/product-drafts/{dry-run|} |

### 14. `/rights-review` — 권리 검수 큐 (APPROVER)

| 목적 | UNCLEAR/UNKNOWN 후보 일괄 권리 검토 |
| 주요 UI | `queue-list` + `batch-approve-modal` + `rights-evidence-list/form` |
| 연결 | `use-rights-review`, `use-rights-evidence` |

### 15. `/ads-spy` — 외부 광고

| 목적 | 외부 광고 인텔리전스 + Hand-Picked 큐 (`?handPicked=true`) |
| 주요 UI | 광고 목록 + `ad-score-gauge` + 필터 + `inspire-modal` |
| 연결 | `use-ads-spy` |

### 16. `/ads-spy/[id]` — 광고 상세

| 주요 UI | `engagement-history-chart` + AI Score + creative analysis |
| 연결 | `use-engagement-history` |

### 17. `/image-search` — CLIP 검색

| 목적 | 이미지 업로드 → 유사 후보·외부 광고 검색 |
| 주요 UI | `dropzone` (5MB) + 결과 그리드 |
| 연결 | `use-image-search` |

### 18. `/creative` — Brief 목록

| 주요 UI | Brief 목록 + 신규 작성 폼 + `creative-content-preview` |
| 연결 | `use-creative` |

### 19. `/creative/[id]` — Brief 상세

| 주요 UI | Brief detail + Asset 6종 preview + Guardrail 결과 + QA 실행 버튼 |
| 연결 | `use-creative`, `use-creative-finder` |

### 20~22. `/brand-guides` 시리즈

| 주요 UI | `brand-guide-form` (색상 팔레트, 폰트, 톤·매너) |
| 연결 | `use-brand-guides` |

### 23. `/creative-experiments` — A/B 실험

| 주요 UI | 실험 목록 + variants 비교 + status 토글 |
| 연결 | `use-creative-experiments` |

### 24. `/approval` — Approval Queue

| 목적 | QA 통과 자산 일반 승인 + override (APPROVER) |
| 주요 UI | 큐 리스트 + 승인/반려 버튼 + override 사유 입력 (APPROVER 만) |

### 25. `/posts` — 발행

| 주요 UI | post 목록 + schedule (DatePicker) + publish + metrics 미리보기 |
| 연결 | `use-creative-posts` |

### 26. `/analytics` — KPI 대시보드

| 주요 UI | `kpi-card` × N + `funnel-chart` + `decision-donut` + `category-comparison` + `hypothesis-card` + `time-series-placeholder` |
| 연결 | `use-analytics`, `use-hypothesis-validation` |
| RBAC | VIEWER+ 읽기 |

### 27. `/performance` — 성과

| 주요 UI | overview + sync 버튼 |
| 연결 | `use-performance` |

### 28. `/notification-rules` — 알림 규칙

| 주요 UI | `rule-form` (eventType, channel, address, enabled) |
| 연결 | `use-notification-rules` |

### 29. `/ugc-consents` — UGC 동의

| 주요 UI | 동의 목록 + 상태 변경 + 만료 표시 |
| 연결 | `use-ugc-consents` |

### 30. `/channel-accounts` — 채널 자격증명 (APPROVER)

| 주요 UI | 채널별 카드 (IG/Threads/TikTok/FB/PIN) + 연결/해제 + 토큰 만료 알림 |
| 연결 | `use-channel-accounts` |
| 보안 | credentials 마스킹 |

### 31. `/cost-logs` — 비용 로그 (APPROVER)

| 주요 UI | 자산별 비용 + 집계 + 기간 필터 |
| 연결 | `use-cost-logs` |

### 32. `/audit-logs` — 감사 로그 (APPROVER)

| 주요 UI | 시간순 목록 + 필터 (user/action/resource) + 단건 상세 (changes Json before/after) |
| 연결 | `use-audit-logs` |

## 공통 UI 요소 (32 페이지 모두)

| 요소 | 위치 | 책임 |
|---|---|---|
| `Sidebar` | 좌측 (md+ 항상 / mobile drawer) | 6 그룹 네비 + RBAC 필터 + accordion 영속 |
| `TopBar` | 상단 | theme-toggle / 로그아웃 / 워크스페이스 |
| `PageHeader` | main 상단 | 페이지 제목 + 설명 + 액션 영역 |
| `StatusBadge` | 각 list/detail | enum 색상 매핑 |
| `StatusViews` | 로딩/빈/에러 | R41 SSoT — 6 페이지 공유 |
| `Pagination` | list 하단 | 표준 페이지네이션 |
| `Dialog` (Radix) | 모달 | 비교/inspire/batch-approve/alternative-suppliers/creative-finder |
| `Toast` (sonner) | 우하단 | success/error/loading |

## 접근성 (a11y, R31~R41 라운드 강화)

- WCAG 2.1 AA 자동 점검 (`axe-core/playwright`)
- WCAG 2.5.5 Target Size: 30+ 엘리먼트 `min-h-11` (44px)
- Sidebar group accordion: mobile 만 button, desktop 은 정적 div (`aria-expanded` 의미 충돌 차단)
- `aria-current="page"` 활성 메뉴
- 키보드 네비 / 스크린리더 호환 / 색상 대비 7.32:1 (R41)

## 관련 파일

- `src/app/(protected)/layout.tsx` — ProtectedShell 통합
- `src/components/layout/sidebar.tsx` — 메뉴 구조 SSoT
- `src/components/layout/protected-shell.tsx` — Sidebar + TopBar + main
- `src/components/ui/page-header.tsx` — 페이지 헤더 표준
- `src/components/ui/status-views.tsx` — R41 SSoT
- 32 page.tsx (위 표)
- `docs/blueprint/07_UI_UX_WIREFRAMES.md` — 핵심 12 화면 ASCII
- `docs/blueprint/08_INFORMATION_ARCHITECTURE.md` — 메뉴 트리

## 확인 필요 사항

- [확인 필요] 대시보드 8 카드의 RBAC 분기 정확한 매트릭스 — `(protected)/page.tsx` 의 `hasRole()` 호출 확인.
- [확인 필요] 각 페이지의 페이지네이션 표준 (page/limit/cursor) — 일관성 확인.
- [확인 필요] `/creative-experiments` 의 mobile 뷰포트 대응 정도.
- [추정] 일부 페이지의 모바일 카드/데스크톱 테이블 분기는 candidates 만 확인 — 다른 페이지도 동형 추정.
