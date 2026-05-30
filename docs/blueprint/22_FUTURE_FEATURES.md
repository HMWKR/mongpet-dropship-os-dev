# 22. 추후 확장 기능

## 개요

PRD §10 장기 비전 + CLAUDE.md "long-term" + thoughts + R28~R41 의제. 우선순위는 비즈니스 영향 × 기술 부채 비용 기준.

## P1 — 단기 (3개월 내, 운영 안정 후)

### 1. 실제 도매 API live 전환 (PRD §18 lock #5)
- 현재: `WHOLESALE_ADAPTER_MODE=mock`
- 의제: 도매꾹/OWNERCLAN 약관 · rate-limit · 호출량 검증 후 `live` 전환
- 작업: 키 발급 + sandbox 검증 (T-30 ~ T-7) + production 전환
- 위험: rate-limit 초과 / 약관 위반 / 비용 폭증 (Circuit Breaker 기 대응)

### 2. Instagram / Threads / TikTok 채널 자동 발행 API
- 현재: `/posts` 에서 수동 export (MVP)
- 의제: 채널 API 직접 publish (PRD §18 lock #6)
- 작업: ChannelAccount OAuth 흐름 + post API 통합

### 3. Hypothesis 검증 자동화
- 현재: `/analytics` 가설 카드 placeholder
- 의제: ad_spend / purchases / engagement → 통계 검증 (Mann-Whitney 등)
- R21-4 NEW-3/NEW-6 후속

### 4. AI Creative Generation 모델 다양화
- 현재: `build-channel-variants-openai.ts` 단일
- 의제: Anthropic Claude / Stable Diffusion / Replicate 등 백엔드 다양화
- factory 패턴 확장

### 5. 권리 증빙 OCR / DMCA 자동 응답
- 현재: 수동 업로드
- 의제: 라이선스 PDF OCR → 자동 추출 → DMCA Defense Kit 통합

### 6. RuleSet / RuleVersion UI
- 현재: 모델만 존재, 변경 UI 없음
- 의제: Guardrail 5종 정책을 OWNER/ADMIN 이 UI 에서 변경 + 버전 영속

## P2 — 중기 (6개월 내)

### 7. 외부 시장 데이터 확장
- 의제: 쿠팡 / 네이버 쇼핑 / 알리익스프레스 / Amazon 검색량 + 가격 통합
- 현재 Naver Datalab + Naver Shopping 만

### 8. 다국가 시장 (글로벌)
- 의제: SupplierSizeMapping 의 sizeSystem 활용 — US/EU/ASIA 라벨 자동 매핑
- 통화 / 언어 / 결제 / 배송 게이트 — petshop 측 의제

### 9. ML 기반 Opportunity Score 학습
- 현재: 정적 알고리즘 (`opportunity-score.ts`)
- 의제: 게시 후 매출 데이터로 score → 매출 회귀 모델 학습 → 모델 추론으로 교체
- algorithmVersion 영속 → A/B 테스트

### 10. ChannelAccount OAuth 자동 갱신
- 현재: 만료 알림 → 운영자 수동 갱신
- 의제: refresh_token 자동 회전 + 만료 7일 전 알림

### 11. petshop Connector 양방향 sync
- 현재: CIG OS → petshop (Draft) + petshop → CIG OS (read-only/metrics)
- 의제: petshop 게시 결정 → CIG OS 자동 알림 + 게시 차단 사유 회수

### 12. Multi-tenant SaaS 화
- 현재: 1 워크스페이스 가정 (모델만 multi-tenant)
- 의제: workspace 등록/플랜 변경/결제 + tenant isolation 강화

## P3 — 장기 (12개월+)

### 13. 범용 Sourcing Engine + Connector 구조 (PRD §18 #10)
- 의제: MongPet 외 외부 셀러도 사용 가능한 SaaS
- workspace 격리 + 워크스페이스별 도매 어댑터 + Connector 다중

### 14. Pet Apparel 특화 IP (AI 피팅 / 사이즈 추천)
- 의제: MongPet 의 AI 피팅 IP 자체를 외부 제공 (API)
- 사이즈 추천 모델 + 견종/묘종별 핏 데이터

### 15. Mobile native app
- 현재: 모바일 웹 반응형 (375×812)
- 의제: PWA → React Native (운영자 모바일 결재용)

### 16. 알림 채널 확장
- 현재: NotificationRule 에 EMAIL/SLACK/WEBHOOK 정의만
- 의제: Discord / Telegram / SMS + 실 sender 구현

## UI/UX 확장 아이디어

| 아이디어 | 우선 | 영향 |
|---|:-:|---|
| 전역 search bar (cmd+K) | P1 | 운영자 탐색 시간 단축 |
| Drag&drop 비교 | P2 | 후보 비교 UX 직관성 |
| 차트 인터랙티브 (zoom/tooltip 보강) | P2 | analytics 가독성 |
| 다국어 (EN/JA) | P3 | 글로벌 확장 |
| Dark mode 정밀화 | P2 | 야간 운영 가독 |
| 키보드 단축키 (Approve/Reject 빠른 결정) | P1 | 후보 검수 효율 |
| Sortable 컬럼 (모든 테이블) | P2 | 데이터 탐색 |
| Bulk actions (다건 결정) | P1 | 처리량 |
| 즐겨찾기 / Watchlist UI | P2 | WatchlistItem 모델 활용 |
| Notification toast inbox | P2 | 누적 알림 |

## 기술 구조 확장 아이디어

| 아이디어 | 우선 | 영향 |
|---|:-:|---|
| Sentry 통합 | P0 (실 운영 시) | 에러 가시화 |
| Amplitude/Mixpanel 통합 | P1 | 사용자 행동 분석 |
| GraphQL 도입 검토 | P3 | 현재 REST + Zod 정착 — 마이그 비용 高 |
| WebSocket 실시간 (sourcing run 진행) | P2 | 현재 polling |
| BullMQ 작업 큐 | P2 | CreativeGenerationJob 분산 처리 |
| Redis 캐시 | P2 | 자주 조회되는 wholesale-directory / brand-guides |
| pg_cron 활용 (Phase B) | P2 | node-cron → DB 측 스케줄러 |
| OpenTelemetry 트레이싱 | P2 | 분산 추적 |
| Vercel serverless BE (Edge runtime) | P3 | Fastify → Hono 마이그 비용 |
| 별 worker process (CV/CLIP) | P2 | 메인 BE 부하 분리 |
| pgvector → 전용 vector DB (Pinecone/Weaviate) | P3 | 규모 확장 시 |

## 관리자 기능 확장

| 기능 | 우선 |
|---|:-:|
| 사용자 초대 (이메일 링크) | P1 |
| 사용자 역할 변경 UI | P1 |
| 워크스페이스 설정 페이지 (브랜드 / 한도 / 알림) | P1 |
| 정산 / 비용 한도 | P2 |
| 운영자 활동 대시보드 (productivity) | P2 |
| 백업 / 복원 UI | P3 (Supabase PITR 활용) |

## 자동화 기능

| 기능 | 우선 |
|---|:-:|
| ETL Scheduler Phase B (pg_cron) | P2 |
| Auto-approve threshold (Score ≥ N + 권리 CLEAR + 마진 ≥ N%) | P2 |
| Auto-reject (Risk CRITICAL) | P1 |
| Notification rule trigger 확장 (event 종류 증가) | P2 |
| Cron 가동 모니터링 dashboard | P1 |
| SLI 알림 (degraded 시 Slack push) | P1 |

## 외부 서비스 연동 확장

| 서비스 | 우선 | 용도 |
|---|:-:|---|
| Sentry | P0 | 에러 트래킹 |
| Amplitude | P1 | 사용자 행동 |
| Slack (full 통합) | P1 | 알림 + 응답 |
| Discord | P2 | 커뮤니티 알림 |
| Zapier / n8n | P2 | low-code 자동화 |
| Notion API | P3 | 문서 동기화 |
| Linear / Jira | P3 | 작업 추적 |
| Stripe | (petshop 책임) | — |
| Google Analytics 4 | P2 | 외부 사이트 추적 |
| Facebook Ads Manager | P2 | 광고 데이터 직접 pull |
| TikTok Ads Manager | P2 | 동일 |

## 데이터 / 분석 확장

| 기능 | 우선 |
|---|:-:|
| Cohort 분석 (게시 코호트별 매출) | P2 |
| Forecasting (시계열 예측) | P3 |
| 자동 가설 생성 (LLM) | P3 |
| 인사이트 push (주간/월간 자동 리포트) | P2 |
| 카테고리/계절성/지역별 segment | P2 |

## 우선순위 종합

| 우선 | 항목 |
|:-:|---|
| **P0** | Sentry / Cookie 정합 자동 모니터링 / 사용자 초대 / Auto-reject (Risk CRITICAL) |
| **P1** | live 도매 / SNS API / Hypothesis 자동 / AI 모델 다양화 / 권리 OCR / RuleSet UI / 전역 search / 키보드 단축키 / Bulk actions / Amplitude / Slack 통합 |
| **P2** | 시장 데이터 확장 / 다국가 / ML 점수 / OAuth 자동갱신 / 양방향 sync / Drag&drop / 차트 인터랙티브 / Dark mode / Sortable / Watchlist UI / Notification inbox / BullMQ / Redis / pg_cron / OpenTelemetry / Cron 모니터링 / Auto-approve / Cohort |
| **P3** | Multi-tenant SaaS / 범용 Sourcing Engine / AI 피팅 IP API / Mobile native / 알림 채널 (Discord/Telegram/SMS) / GraphQL / Edge runtime / vector DB / Notion / Linear / Jira |

## 관련 파일

- `docs/cig-os-prd.md` §10 장기 비전, §18 lock
- `CLAUDE.md` "MVP 단계" + 금지사항
- `docs/decisions/` ADR/DDR (변경 결정 영속)
- `docs/strategy/` 전략 문서
- `docs/integration/etl-scheduler-design.md` — Phase A/B 어댑터
- `.thoughts/` — 라운드별 사고여정
- `docs/domain-knowledge/*` — 부서별 인사이트
- `docs/blueprint/21_MVP_SCOPE.md` — MVP 외 P2/P3 식별
- `docs/blueprint/23_IMPROVEMENTS.md` — 현재 부채 / 개선

## 확인 필요 사항

- [확인 필요] live 도매 전환 일정 (T-30 ~ T-7) 의 실 시점 — 본 문서 작성 시점 미확정.
- [확인 필요] SaaS 화 의제의 비즈니스 결정 — MongPet 내부 전용 유지 vs 외부 판매.
- [확인 필요] 도매 어댑터 신규 추가 (온채널 등) 의 우선순위 — PRD §18 #2 "온채널 후순위".
- [추정] P 등급은 비즈니스 영향 × 기술 부채 추정 — 실제 우선순위는 PO 결정.
