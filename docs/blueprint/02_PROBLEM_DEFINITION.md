# 02. 문제 정의

## 해결하려는 문제

MongPet 은 자체 쇼핑몰(**petshop / MongPet Select Production**)을 운영하지만, 다음 4 영역에서 수작업·시행착오·법적 리스크가 누적되고 있다:

1. **소싱 의사결정의 데이터 부재** — 도매매/OWNERCLAN 등에 SKU 가 수십만 건 있는데, 운영자가 일일이 마진·트렌드·경쟁·권리·사이즈 정합을 검토하는 시간이 게시 속도를 결정. 그 결과 "팔릴 만한" 후보의 발견이 운영자 경험에 의존.
2. **콘텐츠 생산의 병목** — 한 상품당 carousel · feed-ad · 카드뉴스 · Threads · blog · motion-reel 등 자산을 6+ 변형 만들어야 하는데, 디자이너/마케터 손에 의존해 채널 확장이 지연.
3. **법적·정책적 위험의 비가시화** — AI 피팅 이미지가 "사람이 실제 입은 사진"으로 오해될 위험 / 도매 이미지 권리 불명확 / SKU 가 광고 가능 카테고리인지 / UGC 사용 동의 누락 — 이 5종 위험을 사람이 매번 점검하기 어렵다.
4. **petshop 운영과 외부 소싱 운영의 결합 위험** — 외부 소싱 도구가 petshop DB 에 직접 쓰면, 외부의 미검증 SKU 가 즉시 사용자에게 노출되거나, petshop 의 게시·재고·정산 책임이 외부 도구의 버그까지 떠안게 된다.

## 사용자가 겪는 불편함

| 페르소나 | 현행 불편 |
|---|---|
| 사장(Owner) | 소싱·콘텐츠·발행·성과를 흩어진 시트·채팅·관리도구로 추적 — 어느 SKU 가 어디까지 진행됐는지 한눈에 보이지 않음 |
| 운영자(Operator) | 후보 1건 검수에 마진/이미지권리/사이즈/경쟁 시세를 4~5 도구로 분산 확인 → 시간당 처리량 한계 |
| 디자이너/마케터 | 6+ 변형 자산을 매번 수동 생성. 브랜드 가이드와 어긋난 자산이 검수에서 반려되며 재작업 |
| petshop 운영자 | 외부 도구가 직접 게시하면 사후 정산·반품·CS 의 비용을 떠안음. "보내는 쪽"이 통제권을 가져야 함 |
| 법무/CS | AI 표시 누락·권리 불명확 이미지·과장 광고·UGC 무단 사용으로 사후 대응 비용 발생 |

## 기존 방식의 한계

| 기존 방식 | 한계 |
|---|---|
| Excel + 카카오톡 + 도매 사이트 직접 | 협업 추적 불가, 결정 근거(점수·리스크) 없음, Audit Log 0 |
| 디자이너 수작업 자산 생성 | 스케일 불가, 브랜드 가이드 일관성 인력에 의존 |
| 외부 도구 → petshop DB 직접 쓰기 [추정 일반 패턴] | petshop 데이터 무결성 위험, 게시 결정권 외부 위임 |
| 광고 정책 / 권리 / UGC 동의 사람이 매번 점검 | 누락 빈번, 사후 적발 비용 큼 |
| 게시 후 성과 데이터 수동 집계 | 소싱·콘텐츠 점수 업데이트 지연, 학습 루프 끊김 |

## 이 프로젝트의 해결 방식

CIG OS 는 위 4 영역을 **"보내는 쪽" 엔진**으로 통합한다. petshop 과의 결합은 **HTTP API + ProductDraft + read-only + 집계 metrics** 만 — DB 직접 결합 0. (CLAUDE.md "위상" 절)

### 1) 소싱 자동화

- 도매 어댑터(`server/src/lib/wholesale/`) 가 mock/live 모드로 SKU 수집
- Opportunity Score (`server/src/lib/scoring/`) 가 트렌드/수요/경쟁/마진 종합 점수 산출
- Risk Signal 자동 감지(IP/Claim/Compliance/Market)
- 사람은 큐에서 Approve/Reject/Review 결정만

### 2) Creative 자동화

- Brief → Prompt → Asset 생성 → Compliance Check 파이프라인
- Brand Guide / Channel Account / Channel Variants 기반 변형 자동 생성
- Creative Cost Log 로 자산별 비용 추적
- Creative Experiment 로 A/B 테스트

### 3) Guardrail Center (5종)

- **Product Truth Check** — 도매 원본 vs 게시 콘텐츠 사실 정합
- **AI Disclosure** — AI 생성 이미지 표시 의무 (`/ai-disclosure` 라벨)
- **Claim Risk** — 효능·과장 광고 문구 감지
- **SKU Ad Eligibility** — 플랫폼별 광고 가능 SKU 판정
- **UGC Consent** — UGC 사용 동의 영속 추적

### 4) petshop 게이트

- `POST /api/export/mongpet/dry-run` → petshop 측 dry-run 검증
- `POST /api/export/mongpet/create-draft` → ProductDraft 생성 (게시 X)
- petshop 운영자가 ProductDraft 를 검토 후 직접 게시
- **불변 원칙**: 외부 승인 ≠ MongPet 게시 (PRD §18 결정 #3·#7)

### 5) Performance Loop

- `GET /api/connector/products/*/metrics` 로 게시 후 metrics read-only pull
- CandidateRankingHistory / SliSnapshot 에 시계열 영속
- Hypothesis 검증 훅(`use-hypothesis-validation.ts`)으로 가설 → 측정 → 학습 추적

## 문제 해결 기준

| KPI | 목표 (PRD §18 / [추정]) |
|---|---|
| 1순위 — AI 피팅 시작률 | PRD §18-9 명시 1순위 |
| 후보 검수 처리량 | 운영자 1인 시간당 검수 후보 수 [확인 필요 — 측정 지표 미수립] |
| Creative 자산 생성 단가 | CreativeCostLog 합산 / 자산 수 [추정] |
| Guardrail 자동 차단 정밀도 | False Positive < N% [확인 필요] |
| petshop 게시 → 매출 전환 | 게시 SKU 대비 매출 발생 SKU 비율 [추정] |
| AI 보장제 반품률 | PRD ref < 5% [추정] |

## 비-목표 (이 프로젝트가 풀지 않는 것)

CLAUDE.md "위상" + "금지사항" 절에 명시:

- **고객 개인정보 저장 금지** — 회원/주문/결제는 petshop 책임. CIG OS 는 집계 metrics 만 보관.
- **petshop 운영 DB 직접 insert/update 금지** — Connector API 로만.
- **외부 승인 즉시 게시 금지** — ProductDraft 까지만.
- **AI 표시 없는 AI 착용 이미지 게시 금지**.
- **권리 불명확 SKU 광고 금지** (SKU Ad Eligibility Gate).
- **실제 도매 API live 자동 전환 금지** — 약관/호출제한 별도 검증 후 사람이 mode 전환.

## 관련 파일

- `docs/cig-os-prd.md` — PRD 원본 (§1 위상, §18 결정 lock)
- `CLAUDE.md` — 핵심 모듈 5 + 금지사항 + 18 결정 lock
- `docs/blueprint/03_TARGET_USERS.md` — 페르소나 상세
- `docs/blueprint/04_CORE_FEATURES.md` — 모듈별 기능
- `docs/blueprint/16_EXTERNAL_INTEGRATIONS.md` — petshop·도매·ads-spy·SNS 연동 계약
- `docs/blueprint/21_MVP_SCOPE.md` — MVP 6 Turn 범위

## 확인 필요 사항

- [확인 필요] 후보 처리량·Creative 단가·Guardrail 정밀도의 **정량 KPI 임계**가 PRD 또는 비즈니스 문서에 정의돼 있는지. 본 문서에는 "AI 피팅 시작률 1순위" 외 정량 임계 미확인.
- [확인 필요] AI 보장제 반품률 < 5% 는 글로벌 PO 페르소나(`.claude/agents/po.md`)에 등장하지만 PRD 명시 여부 미검증.
- [추정] 사장 페르소나의 일일 모니터링 빈도·디바이스(데스크톱 vs 모바일) — UI 가 모바일 뷰포트(375×812) 까지 대응되어 있는 점으로 보아 모바일 모니터링 가정.
