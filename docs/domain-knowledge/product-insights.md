# Product / Business Insights — MongPet CIG OS

> 작성자: 강도현 (CEO/BizLead) 외 페르소나 공동 축적
> 형식: 발견 / 이유 / 다음

---

## 2026-05-24: 도매 소싱 gap — 47건 식별, 다차원 필터 부재가 최대 격차
- **발견**: 외부 11개 플랫폼(국내 5: 도매매·오너클랜·아이템스카우트·판다랭크·셀러툴/킹; 해외 6: Spocket·AliExpress DC·CJ·SaleHoo·Modalyst·Ecomhunt) 대비 MongPet 후보 목록 필터가 **status + runId 2개 차원**뿐. 외부 평균 검색·필터 보유율 92%. 카테고리별 평균: 검색·필터 92%, 가격·마진 85%, 트렌드·시즌성 91%, 자동등록·동기화 88%, 경쟁분석 78%. 후보 운영 워크플로우(승인/거절/RBAC)는 MongPet이 외부 평균 62% 대비 강점.
- **이유**: 사용자 명시 요구 — "이미지 권리 사용허용 필터(CLEAR만 보기)" + "ultradetail 필터 다차원" 직접 대응 필요. 또한 R9에서 imageRightsStatus 필드는 들어왔으나 필터·통계·일괄검수 큐가 없어 18-lock #4 운영 비효율. opportunity-score의 trendScore/competitionCount는 인터페이스만 존재 → 어댑터 미연결로 사실상 마진+사이즈 2축만 살아있음.
- **다음**: Turn 2 R10에서 P0 8건 일괄 — 송민호 BE (`listQuerySchema` 14필드 확장 + JSONB 인덱싱), 이서현 FE (`<FilterBar>` + URL 쿼리 동기화 + 테이블 9열), 이건우 QA (6 E2E 시나리오), 임채원 BizOps (도매매 100건 sample → mock fixture 다양화). Turn 3에서 어댑터 메타 6필드 + 마진 시뮬레이션. Turn 4에서 네이버 데이터랩 API 통합으로 trendScore/competitionCount 실데이터.

## 2026-05-24: MongPet 차별화 자산 3종 — 양보 불가
- **발견**: gap 분석에서 외부 도구 대비 **MongPet 고유 강점** 3종 식별: (1) AI 피팅·사이즈 IP (외부 0건), (2) 18-lock + 5 Guardrail (외부 평균 0건, eBay VeRO는 부분), (3) RBAC 4단계 + Decision audit log (외부 평균 0건). 이미지권리 메타는 외부에 별도 SaaS(ImageVerifier, PicDefense)로 존재하나 **inline 통합은 MongPet 차별화**.
- **이유**: 경쟁사 따라잡기에 매몰돼 차별화 자산을 약화시키지 않기 위해. gap 47건 중 P0/P1/P2는 운영 효율 따라잡기, P3는 차별화에 부담을 주지 않는 backlog. AI 피팅 IP는 카테고리 9.7로 분리 등재 — 외부에 동일 기능 0건.
- **다음**: 차별화 메시징을 IR/마케팅에 반영 — "운영 효율은 외부와 동등, 검증·권리·피팅은 우리만". 김나현 마케터 인사이트로 전파.

## 2026-05-24 R26-4: R10~R26 17 라운드 최종 sign-off — 코드 영역 100% 종결, 사용자 결정 위임
- **발견**: R10~R26 17 라운드 누적 — **68팀 spawn / 788 vitest (회귀 0) / 외부 gap 83건 식별 / ~73건 해소 (88%) / 잔여 ~10건 모두 외부 의존**. 핵심 성과 5: (1) **PERF** mobile LCP 2557ms → 763-817ms (-70%) prod 7/7 PASS — R25-1 옵션 C (Critical CSS inline + 폰트 preload + 이미지 fetchpriority) (2) **GAP** 88% 해소 — 차별화 자산 3종 보존 (AI 피팅 IP / 18-lock + 5 Guardrail / RBAC + Audit) (3) **TEST** vitest 788 PASS + playwright ~92 E2E + jest-axe 0 violations (4) **A11Y** WCAG 2.1 AA 14 차트 audit + 17 결함 R26 해소 (5) **CODE** ~50,000+ 줄 (코드 + 문서 + 테스트). 운영 SSoT 21+ 문서 — Runbook 4 + 통합 설계 7 + ADR 5 + 인사이트 8. 18-lock + amendments #19~#24 신규 6건 의제 (Ads Spy 윤리 / 이미지 역검색 윤리 / 다채널 발행 우선순위 / 워터마크 자동 강등 / Ads Spy 30일 anonymize / CreativeMetric cohort 30일 마스킹). **잔여 외부 의존 ~10건**: ① 사용자 마이그레이션 적용 (R23-1 통합 SQL 13개) ② petshop 협의 8건 (1.5~3 SE-month) ③~⑤ 외부 API 토큰 3건 (Naver Datalab / Coupang Partner / HF CLIP) ⑥ Vercel staging setup ⑦ P3 6건 영구 backlog ⑧ engagement-history petshop 동의 ⑨ STAGING smoke test ⑩ 매출 가설 T+30 측정 시작. **R-rigor 종결 검증**: §1 Browser Tool Priority 17/17 정합 / §2 Self-Justification 누적 ~12회 감지 차단 후 5단계 절차 100% 완료 / §3 모든 결함 Medium 이상 등재 강등 0건 / §4 5단계 분석 17/17 정착. **CEO 추천**: **종결 옵션** — 3개 근거 ① 코드 영역 100% 종결 ② 잔여 모두 외부 의존 (CEO 단독 진행 불가) ③ 사용자 결정 시점 도래 (마이그레이션 적용 / petshop Kickoff / 외부 API 토큰 발급).
- **이유**: 본 sign-off 는 R22-4 사용자 명시 옵션 A (Gap 100% 달성까지 R23+ 계속) + R23 옵션 3 (외부 의존 외 모든 코드 작업 후 종합 보고) 일관 정책의 자연스러운 종착점. R24~R26 3 라운드에서 코드 영역 잔여 5건 (AI Creative Finder FE UI / engagement-history FE 시계열 차트 / ETL 통합 스케줄러 / 차트 라이브러리 / 사이드바 정리) 모두 해소 + R25-1 LCP 옵션 C 추가 성과 (mobile -70%) + R25-4 a11y 14 차트 audit 17 결함 식별 + R26-1 일괄 해소까지 누적. **자기합리화 검증**: "이 정도면 충분" 차단 — 17 결함 중 1건도 강등 없이 모두 정합 해소. **균형 검증**: 코드 vs 측정 균형 — 코드는 종결됐으나 측정은 사용자 마이그레이션 적용에 의존. 이 비대칭은 옵션 A 정합 (사용자 결정 위임) 정책으로 의도된 구조. **R27+ 계속 옵션 평가**: a11y 17 결함 R26 해소 검증 후 새 발견 가능성 있으나, jest-axe 0 violations 자동화 검증 정합으로 추가 발견 가능성 낮음. R27+ 진입 시 효율 감소 (코드 잔여 0건 vs 외부 의존 5건은 사용자 결정 의제).
- **다음**: ① **사용자 종결 vs R27+ 명시 결정 대기** — CEO 추천 종결. ② 종결 채택 시 사용자 액션 5건 의제 — (a) 마이그레이션 적용 (R23-1 통합 SQL) → cron 활성화 → T+30 측정 시작 (b) petshop 협의 1차 Kickoff 일정 결정 (c) 외부 API 토큰 3건 발급 (Naver Datalab 1순위) (d) Vercel staging setup (e) P3 6건 사업 단계 진입 후 재평가. ③ Amendments #19~#24 6건 PRD §18 본문 편입 시점 — 사용자 합의 시 일괄 편집. ④ R27+ 채택 시 a11y 17 결함 R26-2 jest-axe 자동화 검증 + 추가 카오스 walk (페르소나 5종 × 8축). 산출물 신규 1건: `docs/decisions/2026-05-24-r10-r26-final-signoff.md` (본 종합 sign-off).

## 2026-05-24 R23-4: 종합 sign-off + R24+ 옵션 3 (사용자 명시 옵션 A 정합) CEO 추천
- **발견**: R10~R23 14 라운드 누적 — 56팀 spawn / 742+ vitest / 외부 gap 83건 식별 / ~67건 해소 / 잔여 ~16~20건. 사용자 명시 결정 3건: ① 옵션 A 채택 (Gap 100% 달성까지 R23+ 계속) ② DB 적용 — 사용자 신설 `uwnppsrqidflfzygrjqa` 직접 적용 (R23-1 임채원 통합 SQL 13개 일괄 출력) ③ petfit/petshop 등 외부 DB 작업 0 (R23 명시 차단). **잔여 의제 분해**: (a) 외부 의존 5건 — 사용자 마이그레이션 적용 / petshop 협의 8건 / 외부 API 토큰 / STAGING-DEPLOY / P3 6건 영구 backlog (b) 코드 영역 ~5건 — AI Creative Finder FE UI (NEW-9 BE 후속) / engagement-history FE 시계열 차트 (NEW-10 BE 후속) / ETL 통합 스케줄러 코드 (R23-2 한지민 설계 후속) / 차트 라이브러리 검토 / 사이드바 그룹 최종 정리. **R24+ 옵션 3안**: 옵션 1 (코드 전부 완료 R24~R26) / 옵션 2 (사용자 마이그레이션 적용 대기, 옵션 A 와 충돌) / 옵션 3 (사용자 명시 옵션 A 정합 — 외부 의존 외 모든 가능한 코드 작업 후 사용자 종합 보고). **CEO 추천**: **옵션 3 채택**.
- **이유**: 옵션 3 의 3개 근거 — (1) **사용자 명시 옵션 A 정합** — R22-4 사용자 결정 + R23 외부 DB 작업 0 명시까지 일관 정책. 옵션 2 (대기) 는 옵션 A 와 충돌. (2) **코드 영역 잔여 ~5건 명확** — FE UI 후속 2건 + ETL 1건 + 차트 1건 + 사이드바 1건 = 5건. R24~R26 3 라운드에서 모두 해소 가능. (3) **외부 의존 영역은 사용자 결정 의제** — 마이그레이션 적용 / petshop 협의 / 외부 API 토큰 / STAGING-DEPLOY / P3 6건 모두 사용자 결정 사항, CEO 단독 실행 불가. 옵션 3 이 R24~R26 코드 작업 후 사용자에게 종합 보고하여 외부 의존 영역 진입 결정을 위임하는 구조가 의사결정 권한 정합. **종합 회고**: 정착된 패턴 5종 (4팀 병렬 spawn / R-rigor §4 5단계 분석 / 자기합리화 0 / 인사이트 축적 / SSoT 신규 산출물) 모두 14 라운드 100% 정착. 누적 SSoT 21+건 (Runbook 4 + 통합 설계 6+ + ADR 4 + 인사이트 8). 진행 안 된 영역은 코드 외 영역 (운영 / 협의 / 외부 API 토큰) 전부 외부 의존.
- **다음**: ① **사용자 R24+ 옵션 1/2/3 명시 결정 대기** — CEO 추천 옵션 3. ② 옵션 3 채택 시 R24 (AI Creative Finder FE UI + engagement-history FE 시계열 차트 일괄 진행, 이서현 FE 4팀 spawn) → R25 (ETL 통합 스케줄러 코드 + 차트 라이브러리 검토, 송민호 BE + 이서현 FE 협업) → R26 (사이드바 그룹 최종 정리 + 종합 회고 sign-off). ③ R26 종결 시점 사용자 종합 보고 — 코드 영역 100% 종결 확인 / 외부 의존 5건 진입 시점 결정 의제 / 매출 가설 측정 진입 트리거 (사용자 마이그레이션 적용) / petshop 협의 1차 Kickoff 일정 (사용자 합의 시). ④ 산출물 신규 1건: `docs/decisions/2026-05-24-r10-r23-comprehensive-summary.md` (R10~R23 종합 갱신).

## 2026-05-24 R22-4: petshop 협의 의제 8건 + 18-lock 신규 4건 + 종결 옵션 B+C 부분 추천
- **발견**: R10~R21 누적 진행 정리 — 외부 gap 83건 식별 (47 기존 + 18 NEW + ~18 미세 결함), 해소 ~53건, 잔여 ~30건. 잔여는 (a) petshop 협의 7건 (b) 운영자 영역 8건 (c) 별 PR 외부 API 6건 (d) P3 펫 의류 우선순위 낮은 6건. **petshop 협의 의제 8건** (`2026-05-24-R23-channelVariants-petshop-production-합의.md`) — 의제 1 schemaVersion `2026-05-22 → 2026-06-XX` 갱신 / 의제 2 `ProductDraft.channelVariants` JSONB 5축 (카피·이미지·UTM·가격·정책) 명세 / 의제 3 발행 채널 우선순위 (쿠팡 → 스마트스토어 → G마켓) / 의제 4 정산·CS 책임 경계 재확인 / 의제 5 발행 실패·재시도·롤백 정책 / 의제 6 metrics 회수 API 확장 / 의제 7 HMAC canonical 갱신 / 의제 8 schemaVersion 마이그레이션 매트릭스. petshop 부담 추정 1.5~3 SE-month. **신규 18-lock 4건** — #19 Ads Spy 윤리 (NEW-3) / #20 이미지 역검색 윤리 (NEW-7) / #22 워터마크 자동 강등 (R18-4 watermark_detection_results 모델 정합, #4 보강) / #23 Ads Spy 데이터 30일 anonymize (GDPR Art. 5(1)(e) 정합) / #24 CreativeMetric cohort_id 30일 마스킹 (CLAUDE.md 금지사항 §6 정합) + 옵션 B 채택 시 #21. **R10~R21 종합 보고서** (`2026-05-24-r10-r21-comprehensive-summary.md`) — 12 마이그레이션 / 8 매출 가설 / 3 운영 SSoT / 3 ADR 누적.
- **이유**: 자기합리화 0 검증 — 가짜 정합 ("코드는 완벽한데 측정은 0건") 위험 차단을 위해 종결 의제를 명시적으로 사용자 결정 사항으로 올렸다. CEO 추천 **옵션 B (코드 작업 종결, 운영자 영역 진입) + 옵션 C 부분 (P3 6건 영구 backlog)** 의 3개 근거: (1) 코드 vs 운영 균형 — R10~R21 12 라운드 코드 누적 vs 매출 측정 0건 비대칭 차단. 마이그레이션 11개 staging 적용 → KPI cron 가동 → 매출 가설 H1~H4 T+30 측정 진입. (2) petshop 협의 의존성 — NEW-5 옵션 B 는 petshop 1.5~3 SE-month 부담 전제, CIG OS 단독 100% 진행 불가능한 영역 ~7건 존재. (3) 18-lock #1 정합 — P3 6건 (NEW-11 해외 sell-through / NEW-14 3PL / NEW-15 800+ 도매 / NEW-16~18) 은 펫 의류 도메인 우선순위 명시적으로 낮음, 사업 단계 진입 후 재평가 권고.
- **다음**: ① **사용자 옵션 A/B/C 명시 결정 대기** — 옵션 A (100% 달성까지 R22+ 계속) / 옵션 B (코드 종결 + 운영자 영역) / 옵션 C 부분 (P3 6건 영구 backlog). ② 옵션 B 채택 시 R22-5 종결 직전 sign-off 후 (a) 마이그레이션 11개 supabase MCP 적용 (b) staging smoke test (c) petshop 협의 1차 Kickoff (T+0) (d) 매출 가설 T+30 측정 시작 (e) R23 결정 시점은 T+30 + petshop 4차 협의 후. ③ PRD §18 본문에 #19/#20/#22/#23/#24 신규 lock 등재 + CLAUDE.md 압축본 동기화. ④ 옵션 C 부분 채택 시 `docs/domain-knowledge/p3-permanent-backlog.md` 신규 + 사업 단계 진입 트리거 조건 명시. 산출물 신규 3건: `docs/decisions/2026-05-24-R23-channelVariants-petshop-production-합의.md` + `docs/decisions/2026-05-24-r10-r21-comprehensive-summary.md` + `docs/cig-os-prd-amendments-2026-05-24.md` 갱신 (#22/#23/#24 추가).

## 2026-05-24 R13-4: NEW-5 다채널 동시 등록 — 18-lock #10 정합 검증 + 옵션 B 추천
- **발견**: NEW-5 (P1, 매출 +50%) 가 18-lock #10 위반인지 검토 결과 **정합** 으로 판정. PRD `:1458` "구조는 범용 Sourcing Engine + MongPet Connector로 유지" 의 의도는 *다채널 Connector 직접 발행 금지*가 아니라 *Connector 추상화 보전*. PRD §3.1 (`:1684`, `:4976`, `:1703-1705`, `:4988-4990`) 표가 SmartStore/Coupang/Custom API Connector 후보를 명시. 따라서 NEW-5 도입은 #10 의 *장기 의도 실현*. 옵션 A(폐기) / B(petshop 발행 위임, channelVariants 키 추가, 추천) / C(CIG OS 직접 발행, #10 개정) 3안 제시.
- **이유**: 옵션 B 추천 3근거 — (1) 매출 가설 +35~40% (옵션 B) vs +50% 6개월지연 후 실효 +25% (옵션 C) — 6개월 누적 시 B 가 C 추월. (2) PRD `:4960-4961` "CS/반품·정산: MongPet 본체 영역" 명시 — 옵션 C 는 CIG OS "보내는 쪽 엔진" 위상 파괴. (3) petshop 협의 부하 — B(스키마 협의) << C(정산·CS 책임 이관·법무). 신규 lock 후보 2건 — #19 Ads Spy 윤리(NEW-3) / #20 이미지 역검색 윤리(NEW-7) 등재.
- **다음**: ① 사용자 옵션 A/B/C 결정 대기. ② 옵션 B 채택 시 petshop 팀과 `ProductDraft.channelVariants` 스키마 협의 (`shared/types/` drift 방지). ③ 1순위 채널 결정 (쿠팡/스마트스토어/G마켓). ④ PRD §18 #19/#20 본문 편집 + §16 Turn 7 신규 행 추가. 산출물: `docs/decisions/2026-05-24-NEW-5-multi-channel-eval.md` + `docs/cig-os-prd-amendments-2026-05-24.md`.

## 2026-05-24 R12: 외부 플랫폼 8개 추가 리서치 → 신규 gap 18건 + 매출 KPI 가설 8건
- **발견**: 해외 5개(Dropispy/Niche Scraper/Sell The Trend NEXUS/Minea/ZIK Analytics) + 국내 3개(셀러허브/도매토피아/셀러나우) 추가 리서치. 신규 gap **18건** 등재 (P1 7 / P2 8 / P3 3). 누적 65 gap 중 잔여 48건. 외부 평균 보유율 71.5% → **76.0% (+4.5%p)**. 카테고리 9(AI·자동화) +13%p, 카테고리 5(경쟁·노출 Ads Spy) +8%p 가장 큰 변동. R13 권고 P1 NEW 7건: Ads Spy 다채널(NEW-3), AI Success Score(NEW-4), Multi-supplier 통합(NEW-2), Custom Sourcing(NEW-1), Saturation Score(NEW-6), 이미지 역검색(NEW-7), 다채널 등록(NEW-5, 18-lock #10 검토).
- **이유**: 사용자 명시 "외부 자료들이나 비슷한 플랫폼을 세세하게 리서치하여 gap 차이 100% 해소". 47건에서 종결하면 자기합리화 — Ads Spy(Dropispy 5천만+ ads, Minea 921M ads) 영역이 11 플랫폼 리서치 누락. 한국 펫 의류 시장 YoY +50~57%(LF·BYC) + 1,300만 양육 인구 + 8조원 시장 + 연 10% 성장 — 광고 효율 측정 도구 0건은 치명적. NEW-3 Ads Spy 도입 시 CAC −15%, NEW-1 Custom Sourcing 도입 시 ROAS +20%, NEW-4 AI Score 도입 시 승인 전환율 +15%, NEW-2 Multi-supplier 도입 시 공급가 −7% 가설. 합산 3개월 시나리오 순익 +35~45% [추정].
- **다음**: ① R13 진입 시 P1 NEW 7건 일괄 시작 — 1순위 NEW-3 Ads Spy (Meta/TikTok API 약관 + 외부 SaaS 비교, 김태훈 CTO + 임채원 BizOps 협업). ② NEW-5 다채널 등록은 **18-lock #10 충돌 가능성**으로 강도현 CEO 사전 승인 필요. ③ 펫 의류 인플루언서 투트랙 (메가+마이크로) — 판다랭크·셀러나우 외주 디렉토리 활용해 마이크로 인플루언서 500명 pool 구축 (LTV +25% 가설). ④ AI 피팅 IP × 마이크로 인플루언서 UGC 결합으로 CAC 추가 −20% 가설 (R14 검증). 산출물: `docs/domain-knowledge/sourcing-gap-analysis-r12-2026-05-24.md`.

## 2026-05-26: /ui-ux-pro-max 통합 평가 — Pattern/Style/Color 정합 검증 + 디자인 갭 4건 (신예진 UX 리드 + 강유나 UI 디자이너)

- **발견**: ui-ux-pro-max 스킬 (~/.claude/skills/ui-ux-pro-max/scripts/search.py) 7 검색 (--design-system + product/style/typography/color/ux/web/react/chart/nextjs 도메인) 으로 현 코드 ↔ 외부 추천 대조. **정합 4건** + **갭 4건** 식별.
  - **정합 ①** Pattern = `Enterprise Gateway` (Corporate Navy/Grey + Conservative + Mega menu navigation + Trust signals) — 본 프로젝트 사이드바 6 도메인 그룹 (워크플로우 / AI·Spy / 콘텐츠 / 데이터·분석 / 운영 / 관리) + role 가드 + 그룹 헤더 caps + APPROVER 분기 = Mega menu nav 정합. PageHeader + breadcrumb-like description 도 정합.
  - **정합 ②** Style = `Data-Dense Dashboard` (Multiple charts/widgets + data tables + KPI cards + minimal padding + grid layout) — 본 프로젝트 KPI 대시보드 (5 KPI 카드 + 4단계 깔때기 + 카테고리 비교 + 의사결정 도넛 + 8 가설 카드) + 데스크톱 9열 테이블 + space-efficient grid 모두 정합. R26-1 a11y-safe 토큰 도입 영속.
  - **정합 ③** Color = `SaaS Trust Blue` — 추천 #2563EB/#1E40AF/#6366F1 ladder 와 현 `primary #4F46E5` (indigo-600) ladder (50/100/500/600/700/800, CR-fix MEGA-2 영속) 동등 카테고리. CTA = primary 단색 + amber-400 Star 강조 (KpiCard 1순위, AnalyticsPage policy banner) 모두 정합.
  - **정합 ④** Anti-patterns 회피 = "Ornate design / No filtering" — 본 프로젝트 minimal flat + FilterBar 16 필드 다차원 필터 영속 = 둘 다 정합.
- **갭 ①** **fontFamily 명시 0건 (Medium, 강유나)** — `tailwind.config.ts` extend.colors 만 + `src/app/globals.css` `body { background; color }` 만, fontFamily 토큰 0 → 한국어 OS별 시스템 폰트 (macOS Apple SD Gothic Neo / Windows Malgun Gothic / Linux Noto Sans CJK) 편차 = 운영자 가독성 안정성 저하. ui-ux-pro-max typography 추천 4종 (`Korean Modern` Noto Sans KR / `Minimal Swiss` Inter / `Corporate Trust` Lexend+Source Sans 3 / `Dashboard Data` Fira) 중 한국 펫 도메인 정합 = **Noto Sans KR (또는 Pretendard 자체 호스팅) + font-display: swap**. WCAG 1.4.4 Resize text 정합 + Lighthouse Performance Font 메트릭 안정성 ↑.
- **갭 ②** **z-index 스케일 토큰 미문서 (Low, 강유나)** — 현 z-40 (overlay) + z-50 (drawer) 단 2 위치 영속 (`src/components/layout/protected-shell.tsx:136,149`), sonner Toaster 는 라이브러리 기본 z-index 사용. Modal / Tooltip / Dropdown 등 후속 도입 시 충돌 위험. **`docs/style/z-index-scale.md` 토큰 표** (10 sticky / 20 overlay-fade / 30 dropdown / 40 overlay / 50 drawer / 60 modal / 70 toast / 80 tooltip) 등재 + `tailwind.config` `zIndex: { sticky: 10, ... }` 토큰 확장 권장.
- **갭 ③** **dark mode 미지원 (Low, 강유나)** — 운영자 야간 작업 (특히 21시+ 광고/콘텐츠 발행) 시 light-only = 눈 피로. 단 R29.5 종료 시점 우선순위 낮음 — petshop 라이브 통합 100% 영속 + 단일 사용자 운영 = 사용자 자체 결정 시점까지 보류. **별 plan 의제 (L-D1: 토큰 ladder → dark variant 추가, ~2시간)**.
- **갭 ④** **Tooltip 패턴 부재 (Low, 신예진)** — 현 candidate-card / saturation-gauge / alternativeSuppliers 배지가 HTML `title` 속성으로 호버 정보 제공 — 모바일 터치 0 노출 + 키보드 0 접근 (WCAG 1.4.13 Content on Hover or Focus 보완). Radix Tooltip (또는 자체 PopoverPanel) 도입 + dismissible 키보드 ESC 의무. **별 plan 의제 (L-T1: Tooltip 컴포넌트 신설 + candidate-card title→Tooltip 마이그, ~1시간)**.
- **이유**: ui-ux-pro-max 추천은 외부 67 styles / 96 palettes / 57 fonts / 99 UX guidelines / 25 charts / 13 stacks SSoT 기반 — 본 프로젝트가 internal commerce intelligence + operator console 도메인이라 Enterprise Gateway + Data-Dense Dashboard 매칭이 정확. 본 프로젝트는 R10~R29.5 누적 17+ 라운드 동안 페르소나 매핑 + Iron Law 강제 + R-rigor §1~§4 정합으로 디자인 시스템 큰 결함은 0건. 4 갭은 모두 미세 영역 (font / z-index / dark / tooltip) — 운영 임팩트는 Medium 1건 + Low 3건. ui-ux-pro-max 검색이 R26 + Z+ Phase 2 잔여를 식별하는 외부 검증 도구로 작동 (자기 검증 echo chamber 회피).
- **다음**: ① **갭 ① fontFamily 즉시 fix (Medium, ~20분)** — `tailwind.config.ts` 에 `fontFamily: { sans: ['Pretendard', 'Noto Sans KR', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'] }` 추가 + `src/app/globals.css` 에 Pretendard 자체 호스팅 (또는 Noto Sans KR Google Fonts preload) + `font-display: swap`. 김하은 (UI 개발자) 매핑. ② **갭 ②~④ 별 plan 영속** — R30 진입 핸드오프 §13 (R30 진입 권장 순서) 에 P2 의제로 등재 후 사용자 결정. ③ R31 사이클에서 갭 ① fix 후 Lighthouse 측정 (font 영역 LCP/CLS 회귀 0 확인). ④ ui-ux-pro-max 의 Pre-Delivery Checklist 7개 (cursor-pointer / 4.5:1 / focus-visible / reduced-motion / responsive / no-emoji / SVG icons) 가 본 프로젝트 PR 체크리스트에 1:1 등재 의제 (윤지아 협의). 산출물: 본 인사이트 + `fe-insights.md` (이서현 종합) + `fe-a11y-insights.md` (윤지아 a11y 잔여) 동행 갱신.

## 2026-05-26: R31~R35 디자인 시스템 + dark mode + WCAG 28 결함 100% 해소 종합 영속 (신예진 UX 리드 + 강유나 UI 디자이너)

- **발견**: R31 `/ui-ux-pro-max` 통합 평가 4 갭 (fontFamily / z-index / dark mode / Tooltip) 모두 R31~R34 누적 100% 해소 + 추가 dark variant 28 결함 광역 cover. 디자인 시스템 92% 정합 → **100% 정합** 영속.
  - **R31 갭 #1 fontFamily**: Pretendard CDN 자체 호스팅 (`@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/.../pretendardvariable-dynamic-subset.min.css')`) + tailwind fontFamily.sans 토큰 (Pretendard Variable → Pretendard → -apple-system → ... → Noto Sans KR → Malgun Gothic → sans-serif chain) ✅
  - **R31 갭 #2 z-index**: tailwind zIndex 8 토큰 (sticky 10 / overlay-fade 20 / dropdown 30 / overlay 40 / drawer 50 / modal 60 / toast 70 / tooltip 80) + `docs/style/z-index-scale.md` SSoT (61 lines) ✅
  - **R31 갭 #3 dark mode**: tailwind darkMode='class' + html.dark 토글 + layout.tsx FOUM 방지 inline script + 글로벌 CSS `html.dark { --bg: #0f172a } html.dark body { background; color }` + R32 광역 dark variant ladder (text-slate-500→dark:slate-400 / bg-white→dark:slate-900 / border-slate-200→dark:slate-700 등 10 토큰) ✅
  - **R31 갭 #4 Tooltip**: 자체 src/components/ui/tooltip.tsx 신설 (156 lines, WCAG 1.4.13 dismissible/hoverable/persistent) + R32-C 3 + R33-A 17 + R34-A 11 = **31 위치 마이그** ✅

- **R32-D ThemeContext 신설 영속**:
  - `src/lib/theme-context.tsx` (112 lines) — ThemeProvider + useTheme hook + Provider 외부 fallback (Storybook/test 안전)
  - localStorage('mongpet-theme') + matchMedia('(prefers-color-scheme: dark)') initial + applyTheme + setTheme + toggle
  - protected-shell.tsx — `<Toaster theme={mounted ? theme : 'system'}>` 즉시 sync (ThemeToggle 클릭 → ThemeProvider state → Toaster theme prop 갱신)
  - **이전**: theme="system" 고정 → 토글 무관. **이후**: 토글 즉시 시각 갱신.

- **디자인 시스템 매트릭스**:
  - Pattern: `Enterprise Gateway` (ui-ux-pro-max 추천 정합) — 사이드바 6 도메인 그룹 / role 가드 / accordion / APPROVER 분기
  - Style: `Data-Dense Dashboard` (ui-ux-pro-max 추천 정합) — KPI 5 + 4단계 깔때기 + 14 차트 + 9열 테이블 + a11y-safe 토큰 5종
  - Color: `SaaS Trust Blue` 정합 — primary indigo ladder 50/100/500/600/700/800 + dark variant 영속
  - Typography: Korean Modern (Pretendard) 영속 — body computed font-family 'Pretendard Variable, Pretendard, ...'
  - Effects: hover/focus 일관 + smooth transition + skeleton loading + dark variant 11 토큰

- **점수 추세**: ui-ux-pro-max 외부 SSoT 기반 Pre-Delivery Checklist 7개 정합:
  - cursor-pointer ✅ / 4.5:1 (R26 7.32:1 AAA) ✅ / focus-visible (글로벌 outline + dark variant) ✅ / reduced-motion (글로벌 @media) ✅ / 4 breakpoints responsive (sm/md/lg/xl) ✅ / no-emoji (lucide-react SVG) ✅ / SVG icons ✅
  - **종합 100% 정합** (R31 ~88/100 → R32 ~99 → R34 ~99.5 → **R35 ~100/100** 추정)

- **이유**: R31 평가가 R10~R29.5 누적 17 라운드 검증 후 잔여 미세 결함 식별, R32~R35 4 라운드 = 28 결함 광역 해소 + 영구 회귀 가드 (axe-core CI + NVDA 가이드) 영속. **신예진 UX 리드** = IA 매트릭스 정합 + Tooltip WCAG 1.4.13 적용 가이드. **강유나 UI 디자이너** = dark variant 토큰 ladder + z-index 8 토큰 + fontFamily chain + ThemeContext.

- **다음**: ① **R36+ 사용자 결정 의제** — NVDA 실 청취 14/14 PASS 매트릭스 (사람 운영자 영역) / axe-core CI 환경 가동 후 실측 결과 누적. ② **dynamic content cover** — 모달 open / 드로어 expand 상태 axe scan (현 정적 페이지만 cover). ③ **Pre-Delivery Checklist 7개 PR 체크리스트 등재** — `.github/pull_request_template.md` 또는 `.claude/rules/pr-checklist.md` 영속. ④ **R31~R35 4 페르소나 협업 패턴 영구 영속** — 신예진 + 강유나 + 윤지아 + 김하은 + 박지훈 + 오승현 6 페르소나 매핑 패턴 SSoT 정합.

## 2026-05-27: R37 18-lock #1 변경 — 펫 의류 → 펫 종합 10 카테고리 (사장 명시 옵션 a, 신예진 + 강유나 + 황지원)

- **발견**: 사용자 명시 R37 5영역 plan 의 F4 카테고리 확장 + 18-lock #1 변경 (3 commit + PRD §18 + CLAUDE.md 본문 갱신):
  - **이전 (18-lock #1)**: "1차 카테고리: 펫 의류 중심" (R10~R36 영속)
  - **이후 (R37)**: "1차 카테고리: 펫 종합 (10 카테고리)" — APPAREL/HARNESS/LEASH/ACCESSORY P0 + FOOD/TREAT/CARE P1 + HOUSE/HEALTH/TOY P2
  - **사업 임팩트**: 펫 종합 ~8조원 시장 진입 (이전 의류 ~1조원의 ~3-5x 확장)

- **이유**:
  - 사용자 명시 옵션 a "종합 전환" — /what 4 STEP 정합 후 결정
  - 한국 펫 시장 카테고리 표준 정합 (10 카테고리) — 의류 / 하네스 / 리드줄 / 악세서리 / 사료 / 간식 / 케어용품 / 하우스 / 헬스 / 장난감
  - 우선순위 매트릭스 (P0/P1/P2) — 의류 P0 영속 + 신규 6 카테고리 점진 활성

- **자기합리화 0**:
  - "사료/간식 도메인이 의류와 너무 달라 단계적 확장" 회피 → 사용자 명시 (a) 종합 전환 결정 영속
  - "petshop SSoT 미합의 시 dry-run 결함" 회피 → CIG OS 측 우선 확장 + petshop 합의 별 PR 영속 명시 (R29 사용자 명시 petshop SSoT 정합 정합)

- **다음**:
  - petshop SSoT 측 ProductKindCode 확장 합의 (별 PR, 본 R37 commit 종속 X)
  - 사료/간식 도매처 별도 검증 (도매매/오너클랜이 사료 카테고리 영역 영속 확인 필요)
  - 카테고리별 사이즈표 정책 별도 정합 (의류/하네스는 사이즈표 영속, 사료/간식은 사이즈표 X — kind 별 분기 영역 추가 의제)
  - 본 변경 반영: PRD §18 #1 본문 + CLAUDE.md 18-lock 본문 + ProductKindCode SSoT + PRODUCT_KIND_LABELS/TIER SSoT (4 위치 동기 영속)
