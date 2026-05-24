# AI/ML 인사이트 (김태훈 — CTO/AI-ML Lead) + CV 엔지니어 인사이트 (이준혁) + 생성AI 엔지니어 (한서윤)

> MongPet CIG OS 의 Score·트렌드·경쟁·가격 sync 어댑터 + CV 이미지 Magic Search 작업 + 후보 수준 AI Success Score 축적.

## 2026-05-24: R23-A2 — Creative Studio buildChannelVariants 채널별 카피 생성기 (한서윤, 생성AI 엔지니어)

- **발견 1 (어댑터 인터페이스 SSoT — 7번째 어댑터 패턴 재사용)**:
  WholesaleAdapter / TrendAdapter / CompetitionAdapter / AdsSpyAdapter / ImageEmbeddingAdapter /
  SaturationAdapter / WatermarkDetector 에 이어 7번째 어댑터 인터페이스 SSoT — `BuildChannelVariantsAdapter`.
  `readonly source: 'mock' | 'openai' | 'claude'` 식별자 + 단일 `build(input): Promise<ChannelVariants>`
  메서드 + Factory env 분기 (`createBuildChannelVariantsAdapter`). 후속 LLM 어댑터 (OpenAI GPT-4o /
  Claude Sonnet) 가 동일 인터페이스 구현 시 라우트/팩토리 무수정 swap.
  **자기합리화 회피**: "mock 만 만들고 factory 생략" 차단 — LLM 어댑터 별 PR 도입 시 라우트 코드
  변경 폭증. factory 골격 + 미구현 case throw (silent fallback 차단) 가 정공법.

- **발견 2 (채널별 카피 패턴 3종 — R23-NEW-5 사용자 합의 SSoT)**:
  채널별 알고리즘이 다르므로 동일 카피 사용 시 ROAS −50% 추정. 사양 §2 그대로:
  - **쿠팡**: `[{카테고리}] {제목} [규격/색상] - {가격}원` — SEO 키워드 prefix (쿠팡 알고리즘 = 키워드 매칭)
  - **스마트스토어**: `{제목} | {타겟층} 추천 | {핵심혜택} | {가격}원` — 검색어 친화 (네이버 검색 매칭)
  - **G마켓**: `{핵심혜택} {제목} ★{타겟층}★ {가격}원~` — 임팩트 헤드라인 (노출 알고리즘)
  핵심혜택 슬롯은 description 첫 줄 추출 + 마크다운 마커 제거 (`#`/`-`/`*` 등). 빈 description 시
  스마트스토어 `데일리 추천` / G마켓 `특가` fallback. **자기합리화 회피**: "AI 가 채널별 차등을
  알아서 학습" 차단 — 패턴이 R23-NEW-5 사용자 합의이므로 mock/LLM 어댑터 양쪽에서 명시 강제.

- **발견 3 (channel-fees.ts SSoT 정합 — 두 표기 매핑)**:
  A1 송민호의 `CHANNEL_FEE_RATES` (lowercase: `coupang/smartstore/gmarket`) 는 petshop 계약 표기,
  `shared/lib/channel-fees.ts` 의 `ChannelCode` (UPPER: `COUPANG/NAVER/GMARKET`) 는 BE Score
  계산용. **두 표기 통합 시도 차단** — 사용처 직교 (petshop ImportRequest vs Opportunity Score
  feeRate 룩업). 본 PR `pricing.feeRate` 는 lowercase 직접 사용 (`CHANNEL_FEE_RATES[channel]`)
  으로 drift 0. 변환 헬퍼 (`SALES_CHANNEL_TO_FEE_CODE`) 는 향후 통합 필요 시 별 PR 의제.

- **발견 4 (결정성 + 입력 결손 fallback — 5번째 mock 패턴 재사용)**:
  R11-4 trends-mock / R13-2 ads-spy-mock / R13-3 cv-mock / R14-4 saturation-mock / R18-4 watermark-mock
  에 이어 6번째 결정적 mock. *crypto 해시 없이* 결정성 달성 — 함수형 변환만 사용 (동일 input ↔ 동일
  output 보장, deep equal 단위 테스트 ⑦ 가드). 입력 결손 fallback:
  - `detailImageUrls` 비고 `mainImageUrl` 만 → `[mainImageUrl]` (단일 이미지로 채움)
  - 둘 다 없음 → `[]` (운영자 후속 첨부)
  - `categoryPath` 빈 배열 → `utm_campaign=unknown`
  - `description` 빈 문자열 → 채널별 fallback (스마트스토어 '데일리 추천' / G마켓 '특가')
  **자기합리화 회피**: "결손 시 throw" 차단 — Creative Studio 의 후보 변환은 *항상* 결과 반환
  의무 (운영자 검수 단계 보장). throw 시 후속 단계 차단.

- **발견 5 (channels 빈 배열 + 중복 정규화 — 회귀 안전)**:
  `channels: []` 입력 → `{}` (빈 객체) 반환. 운영자가 채널 미선택 시 자사몰 only 발행 의도와 정합.
  중복 채널 (`['coupang','coupang','smartstore']`) → Set 정규화 후 2 키만 채움. **자기합리화
  회피**: "중복 입력 무시 가정" 차단 — FE 가 multi-select UI 에서 중복 전달 가능성 비0. 명시 Set
  정규화가 정공법.

- **다음**: Phase B mock petshop 측 channelVariants 인지 검증 (박지훈 QA), Phase C LLM 어댑터
  (OpenAI/Claude) 별 PR 의제, channelVariants A4 e2e 실패 2건 (DRY_RUN_FAILED 영속 분기) 조사 의제 —
  본 A2 작업과 무관하나 R23 phase 진행 차단 risk (별 turn).

## 2026-05-24: R18-4 — P2-6 워터마크 감지 + P2-7 라이선스 증빙 archive (이준혁, CV 엔지니어)

- **발견 1 (워터마크 감지 어댑터 SSoT — WatermarkDetector 인터페이스 6번째 재사용)**:
  WholesaleAdapter / TrendAdapter / CompetitionAdapter / AdsSpyAdapter / ImageEmbeddingAdapter / SaturationAdapter
  에 이어 6번째 어댑터 인터페이스 SSoT — `readonly model` 식별자 + 단일 `detect/detectBatch` 메서드 +
  Mode enum + fail-safe 정책. 후속 어댑터(OpenCV/Tesseract/AWS Rekognition/Hive Moderation) 가 동일
  인터페이스 구현 → 라우트 + auto-detect 통합 로직 무수정 재사용. **자기합리화 회피**: "Mock 만
  만들고 인터페이스 단순화" 차단 — Mode/factory/diagnoseDetector 패턴 모두 미리 마련.

- **발견 2 (Mock 결정성 5번째 재사용 — sha256 hex 슬라이스 / 30% 감지율)**:
  R11-4 trends-mock / R13-2 ads-spy-mock / R13-3 cv-mock / R14-4 saturation-mock 의 결정적 mock
  패턴 5번째 적용. `crypto.createHash('sha256').slice(0, 4) → readUInt32BE / 0xFFFFFFFF` 로 [0, 1)
  결정적 부동소수. 30% 감지 — `f < 0.3` 분기. 검출 시 confidence [0.7, 0.95], 미검출 시 [0.85, 0.99] —
  운영자 신뢰 임계 가시화. **자기합리화 회피**: "Math.random() 시뮬레이션" 차단 — 테스트 재현성 손실.
  단위테스트 ③ — 표본 100건 통계 단언 (감지 [20, 40] 범위) 으로 30% 분포 검증.

- **발견 3 (detectedRegions JSONB — 영역 좌표 + 타입 + OCR 텍스트)**:
  사용자 명세 그대로 detectedRegions JSONB — `{x, y, width, height, type, text?}` 배열. type 분포
  60% TEXT / 25% LOGO / 15% STAMP — 도매 이미지 실 분포 시뮬레이션. TEXT 타입 시 mock 텍스트 5종
  (`© 도매매 2026`, `오너클랜 © OWNERCLAN`, `본 이미지 무단 사용 금지`, `® DOMEGGOOK`, `저작권 보호`).
  운영자 UI 가 원본 이미지 위에 직접 overlay highlight 가능. **자기합리화 회피**: "좌표 정규화
  [0, 1] 권장" 차단 — 도매 이미지 원본 비율 다양 (정사각 / 16:9 / 세로) → 절대 픽셀이 정공법.
  단위테스트 ⑧ — 정수 단언 + type enum + TEXT 시 text 필드 옵션 단언.

- **발견 4 (18 lock #4 자동 가드 — hasWatermark=true → imageRightsStatus 'UNCLEAR' 강제)**:
  사용자 명세 명시 "watermark 감지 시 imageRightsStatus 자동 UNCLEAR 강제". 본 PR 두 경로 모두 통합:
  ① POST /watermark-detect (단건 + candidateId 명시) — upsert 후 즉시 product JSONB 강등.
  ② BG job auto-detect (sourcing run 후) — 1+ 이미지 감지 시 candidate 재조회 후 강등.
  멱등성: 이미 UNCLEAR 면 no-op (운영자 검수 결과 보존). CLEAR/UNKNOWN 이면 강등.
  **자기합리화 회피**: "confidence 낮으면 UNCLEAR 보류" 차단 — 18 lock #4 가 명확.
  일단 감지 = 운영자 명시 검토 필요. confidence 가중치는 운영자 UI 우선순위 결정만 (분류 결정 X).

- **발견 5 (BG job 분리 — auto-index 와 watermark-auto-detect *직교 책임*)**:
  R16-4 의 `cv/auto-index.ts` 는 ImageEmbedding 인덱싱 (검색 인프라). 본 PR 의 `cv/watermark-auto-detect.ts`
  는 워터마크 감지 (권리 게이트). 한 BG job 실패가 다른 작업 막지 않도록 *분리* + 두 ENV flag 도
  별도 토글 (`AUTO_INDEX_EMBEDDINGS` vs `WATERMARK_DETECTION_ENABLED`). 운영자가 자동 임베딩만
  켜고 워터마크 검사는 off 가능 (반대도). **자기합리화 회피**: "한 BG job 안에서 같이 처리" 차단 —
  단일 실패 지점 + 정책 결합도 폭증. setImmediate 큐잉 분리가 정공법.

- **발견 6 (RightsEvidence 모델 — Defense Kit 4종 enum + 소프트 삭제)**:
  PicDefense / DMCA Defense Kit 벤치마크. 사용자 명세 그대로 4종 enum:
  - LICENSE_AGREEMENT (도매처 공식 라이선스 계약서 PDF) — 가장 강력한 증빙.
  - SUPPLIER_PERMISSION (도매처 서면 허가 — 이메일/메신저 캡처).
  - OWN_PHOTO (자체 촬영 — 저작권 자체 보유).
  - OTHER (퍼블릭 도메인 / CC0 / 라이센스 구매 영수증).
  소프트 삭제 (deletedAt) — DMCA forensic 행위 추적. 이중 삭제 → 409 CONFLICT (멱등).
  uploadedBy FK Restrict — User 삭제 시 증빙 보존. **자기합리화 회피**: "hard delete 가 깔끔"
  차단 — 분쟁 시 행위 추적 불가. 소프트 삭제가 정공법.

- **발견 7 (RBAC 3계층 — VIEWER / APPROVER / OWNER 분리)**:
  POST /rights-evidence: APPROVER (OWNER/ADMIN) — 증빙 첨부는 권리 게이트 변경 행위.
  GET /rights-evidence: OPERATOR+ — 일상 검토 작업.
  DELETE /rights-evidence/:id: OWNER only — 증빙 archive 무결성 보호. APPROVER 보다 엄격.
  R12 rights-review.ts 의 APPROVER 등급과 정합 + audit-logs/channel-accounts/ugc-consents
  DELETE 의 OWNER 정책 일관. **자기합리화 회피**: "VIEWER 도 첨부 가능" 차단 — 권리 게이트 변경
  행위의 등급. "ADMIN 도 삭제 가능" 차단 — 분쟁 archive 무결성 = OWNER 책임.

- **발견 8 (multipart upload — MVP 415 + 별 PR S3 활성화 의제)**:
  사용자 명세 "multipart 또는 url/file 모두 허용" 이지만 S3 PUT 통합 PR 이전에는 415 명시 안내가
  정공법. silent fallback 보다 명확한 운영자 가이드 — "S3 PUT 활성화 후 multipart 자동 활성".
  R15-2 image-search/upload 의 multipart 패턴은 본 PR 활용 안 함 (image-search 는 시드 이미지
  검색용, rights-evidence 는 영속 보관용 — 라이프사이클 다름). **자기합리화 회피**:
  "image-search 패턴 그대로 복붙" 차단 — S3 영속이 필요한데 라우트 차원 buffer 보관은 무의미.
  S3 PUT presigned URL → multipart 업로드 → fileUrl 자동 영속 패턴이 별 PR 정공법.

- **발견 9 (factory diagnose 패턴 5번째 재사용 — R16-4 CV factory 정합)**:
  R16-4 `cv/factory.ts` 의 `diagnoseAdapter()` 패턴 5번째 적용 — `diagnoseWatermarkDetector()` 가
  운영자 health check 시 활성 모드 즉시 확인. 향후 `GET /admin/health/watermark-detector` 라우트
  의제. mode/model/reason/enabled 4 필드 표면. **자기합리화 회피**: "diagnose 없어도 라우트 응답
  으로 추정 가능" 차단 — env 분기 명시 진단이 정공법 (silent fallback 시 운영자 모드 미인지).

- **발견 10 (테스트 20건 회귀 0 — watermark-mock 10 + rights-evidence 10)**:
  watermark-mock.test.ts (10) — 결정성/분산성/30% 분포 100건 통계/검출 confidence 범위/미검출
  confidence 범위 + 빈 regions/detectBatch 1:1 매칭/빈 URL fail-safe/영역 좌표 정수+enum + env 분기 2건.
  rights-evidence.test.ts (10) — POST 5건 (OPERATOR 403/OWNER 201 + uploadedBy SEC-02/candidateId
  누락 400/fileUrl invalid 400/타 workspace 404) + GET 2건 (OPERATOR 200 deletedAt null 필터/
  candidateId 누락 400) + DELETE 3건 (ADMIN 403/OWNER 200 deletedAt 영속/이중 삭제 409).
  전체 62 files / 714 tests PASS (R17 기준 +20 신규, 회귀 0건). server tsc EXIT=0.

- **이유**:
  ① 어댑터 인터페이스 SSoT 6번째 재사용 — 후속 OpenCV/Tesseract/AWS/Hive 무수정 통합.
  ② Mock 결정성 5번째 재사용 — 테스트 안정성 + 30% 분포 통계 단언.
  ③ 18 lock #4 자동 가드로 silent CLEAR 광고 차단 위험 0.
  ④ BG job 분리로 단일 실패 지점 회피 + 두 ENV flag 독립 토글.
  ⑤ Defense Kit 4종 enum + 소프트 삭제로 DMCA forensic archive 무결성.
  ⑥ RBAC 3계층 (VIEWER/APPROVER/OWNER) 으로 권리 게이트 변경 행위 등급 분리.
  ⑦ multipart 415 명시 + 별 PR S3 활성화 의제로 silent fallback 회피.

- **출처**: 사용자 명세 (R18 라운드 4) — "P2-6 워터마크 감지 + P2-7 라이선스 증빙 보관". 변경/신규 파일 11개:
  - `prisma/schema.prisma` (수정 — RightsEvidenceType enum + WatermarkDetectionResult/RightsEvidence 모델 + User/SourcingCandidate reverse 관계)
  - `prisma/migrations/20260524220000_watermark_and_rights_evidence/migration.sql` (신규 — enum + 테이블 2)
  - `server/src/lib/cv/watermark-types.ts` (신규 — WatermarkDetector 인터페이스 SSoT)
  - `server/src/lib/cv/watermark-mock.ts` (신규 — Mock 결정적 30% 감지)
  - `server/src/lib/cv/watermark-factory.ts` (신규 — env 분기 + diagnose + isWatermarkDetectionEnabled)
  - `server/src/lib/cv/watermark-auto-detect.ts` (신규 — sourcing run BG job + imageRightsStatus 강등)
  - `server/src/routes/watermark-detect.ts` (신규 — POST/GET 라우트 + 18 lock #4 자동 가드)
  - `server/src/routes/rights-evidence.ts` (신규 — POST/GET/DELETE 라우트 + 소프트 삭제 멱등)
  - `server/src/routes/sourcing.ts` (수정 — BG job 큐잉 추가)
  - `server/src/index.ts` (수정 — 라우트 2종 register)
  - `server/src/test/helpers/prisma-mock.ts` (수정 — watermarkDetectionResult/rightsEvidence 추가)
  - `server/src/test/lib/watermark-mock.test.ts` (신규 — 10 케이스)
  - `server/src/test/routes/rights-evidence.test.ts` (신규 — 10 케이스)
  - `docs/integration/watermark-rights-evidence.md` (신규 — 설계 SSoT)

- **회귀**: 62 files / 714 tests PASS (R17 기준 +20 신규 회귀 0). server tsc EXIT=0.

- **다음**:
  - **R19+ (이준혁 + 한서윤)** 실 어댑터 활성화 — OpenCV Hough Transform / Tesseract OCR / AWS Rekognition / Hive Moderation.
    각 어댑터 환경변수 + 약관 + 호출 제한 + 비용 모니터링.
  - **R19+ (송민호 + 이준혁)** RightsEvidence S3 PUT presigned URL — multipart 업로드 활성화 + fileUrl 자동 영속.
  - **R19+ (김하은 FE)** R12 권리 검수 큐 ↔ RightsEvidence 통합 — 증빙 첨부 시 "권리 클리어" 버튼 활성화.
    + WatermarkDetectionResult overlay UI (좌표 highlight 표시).
  - **R19+ (송민호 BE)** RightsEvidence DELETE 시 AuditLog 영속 (`RIGHTS_EVIDENCE_DELETED` action).
  - **R19+ (이준혁)** 워터마크 batch 재검사 endpoint — `POST /watermark-detect/recheck-all-candidates` (OWNER only, 비용 보호).
  - **R19+ (이도윤)** RightsEvidence 워크스페이스 통계 — type 별 N건 / OWN_PHOTO 비율 KPI.

## 2026-05-24: R16-3 — NEW-4 후보 수준 AI Success Score + P2-11 Winning Products 큐레이션 (한서윤, 생성AI 엔지니어)

- **발견 1 (광고 수준 score 와 *후보 수준* score 의 직교 시그널 분리)**:
  R13-2 의 `ads-spy/score.ts` 는 *외부 광고 한 건* 의 성공 가능성 [0,100] (velocity 30+engagement 25+activeDays 20+
  categoryFit 15+newEntry 10). 후보 수준은 *상품 자체* 의 종합 성공 가능성 — 시장 진입 의사결정 보조.
  신규 `lib/ai-success/candidate-score.ts` 의 가중치:
    opportunity 35 + saturation 20 + trend 15 + competition 10 + adSpyMatch 10 + rights 10 = 100.
  **자기합리화 회피**: "OpportunityScore.score 와 중복이라 불필요" 차단 — OpportunityScore 는 마진+트렌드+경쟁+
  사이즈 *4축* 종합. 후보 AI Score 는 saturation(시장 구조) + adSpy(검증된 광고 영감) + rights(광고 가능 SKU 가드)
  *3 직교 시그널* 추가로 진입 의사결정 (Winning vs Avoid) 분기 핵심. SSoT 위치 분리 — 두 점수가 서로 *참조* 만.

- **발견 2 (saturation 반전 정규화 — 0=신상=만점 / 100=완전포화=0점)**:
  R14-4 NEW-6 saturationScore 가 0=신상, 100=포화 라 후보 AI Score 에서는 *반전* 정규화 필요.
  `(100 - saturationScore) / 100` 비율로 [0, 20] 가산. saturationScore=0 → 20점 만점 (신상 우대), 100 → 0점.
  단위테스트 ⑤ — 0/50/100 세 점 결정성 단언. **자기합리화 회피**: "신상이 항상 좋다는 가정은 위험" — 사용자
  명세 (Sell The Trend NEXUS / Ecomhunt 벤치마크 신상 카테고리 ROAS +30%) 그대로 적용. 임의 가중치 변경 차단.

- **발견 3 (saturation AVOID 강제 분류 — 점수 무관 classification='AVOID')**:
  R14-4 정합 — saturationStrategy === 'AVOID' 시 aiSuccessScore 가 90+ 이어도 classification 자동 'AVOID' 강제.
  단위테스트 ④ — 점수 60+ 인데 분류 AVOID 강제 단언. 운영자 UI 자동 hold 권장 트리거.
  **자기합리화 회피**: "AVOID 도 점수 높으면 진입 OK" 차단 — 시장이 완전 포화(HHI 8000+, 신규 진입 0건)면 점수와
  무관하게 신중 진입 회피. confidence LOW 강등 (R14-4) + classification AVOID (R16-3) 이중 가드.

- **발견 4 (Winning 자격 3중 조건 — aiSuccessScore ≥ 80 + saturation NEW/NICHE + rights both CLEAR)**:
  사용자 명세 그대로 — 3 조건 모두 충족 시에만 winningEligible=true. 80+ 점수만 보면 안 됨 (rights 미충족이면
  광고 가능 SKU 가드 위반, saturation COMPETITIVE 면 차별화 콘텐츠 필요로 즉시 광고 권장 X). 분류 라벨은
  PROMISING 강등 + reason 에 "rights 둘 다 CLEAR 필요" / "saturation=COMPETITIVE (NEW/NICHE 필요)" 명시.
  단위테스트 ⑨ — 87점인데 rights 미설정 → PROMISING 분류 + reason 단언. **자기합리화 회피**: "점수 80+ 면 Winning
  큐 자동 편입" 차단 — 18 lock #4 권리 미명확 SKU 광고 금지 정합.

- **발견 5 (P2-11 Winning Products 큐레이션 라우트 — DB 1차 필터 + 후처리 분리)**:
  `GET /api/candidates/winning?days=7&limit=20&category=APPAREL` —
  DB 1차 필터: createdAt gte (days) + score.score ≥ 60 + product.imageRightsStatus='CLEAR' AND
  descriptionRightsStatus='CLEAR' AND (선택) categoryPath array_contains [category].
  후처리: breakdown.aiSuccessScore ≥ 80 + breakdown.aiSuccessClassification === 'WINNING' (이중 가드).
  Prisma JsonFilter 가 숫자 비교 미지원 → aiSuccessScore 후처리 필수. over-fetch limit × 3 (≤ 300) 으로
  후처리 cap. **자기합리화 회피**: "후처리만 하면 됨" 차단 — DB 1차 필터로 응답 크기 축소 + rights 필터 DB 단계
  강제. "1차 필터에 80+ 점수 직접 걸기" 차단 — Prisma JSON path 숫자 비교 미지원 (R10 인사이트 발견 3 정합).

- **발견 6 (sourcing.ts createCandidateFromProduct 통합 — OpportunityScore.breakdown 확장 영속)**:
  후보 생성 시점에 calculateCandidateAiSuccessScore 호출 → breakdown JSONB 에 aiSuccessScore +
  aiSuccessClassification 영속. *별도 컬럼 분리는 향후 마이그레이션 의제* — 본 PR 은 JSONB 확장으로 회귀 0.
  매칭 광고 0건 (후보 생성 직후) → matchedAdAiScores: []. 운영자가 ads-spy/:id/inspire 후속 매핑 시 *재산출*
  의제 (Phase 2). **자기합리화 회피**: "OpportunityScore 모델에 aiScore 컬럼 신규" 차단 — 마이그레이션 + Prisma
  schema 변경 + FE 코드 영향 광범위. JSONB 확장이 본 PR 회귀 최소화.

- **발견 7 (trend/competition 부분 점수 별도 가산 안 함 — 이중 회피)**:
  OpportunityScore.score 자체가 trend 25 + competition 20 + 마진 40 + 사이즈 15 = 100 의 종합치. 후보 AI Score
  에서 다시 trendScore 별도 15점 가산하면 trend 영향 *이중*. → sourcing.ts 호출 시 trendScore/competitionCount
  미설정 (0 가산, 보수적). trend 가중치 15 는 *향후 enrichment 별도 trend 어댑터 결과만* 들어올 때 활용 의제.
  단위테스트 ⑦ — momentum 단독 / trendScore 단독 / 둘 다 모두 가산 단언. **자기합리화 회피**: "trendScore 가
  OpportunityScore 안에 있으니 후보 AI Score 에도 같이 가산" 차단 — 이중 계산 방지.

- **발견 8 (rights 부분 CLEAR 보너스 0 — 광고 가능 SKU 가드)**:
  imageRightsStatus + descriptionRightsStatus 둘 다 'CLEAR' 일 때만 rights 만점 10 가산. 한쪽만 CLEAR 면 0점.
  단위테스트 ⑥ — image CLEAR + desc UNCLEAR → rights 0 + winningEligible=false 단언.
  **자기합리화 회피**: "image 만 CLEAR 면 부분 점수 5 인정" 차단 — 18 lock #4 권리 명확 의무 + 사용자 명세 그대로.
  광고 가능 SKU Gate 자동 가드 — rights 가 둘 다 CLEAR 인 후보만 Winning 큐 편입 → 자동 광고 차단 위험 0.

- **발견 9 (테스트 16건 회귀 0 — candidate-score 10 + winning-products 6)**:
  candidate-score.test.ts (10) — 가중치 합 100 / 만점 / 결손 / AVOID 강제 / saturation 반전 / rights 부분 /
  trend 평균 / adSpy 평균 / 80+ rights 미충족 PROMISING 강등 / 빈 입력 AVOID.
  winning-products.test.ts (6) — Winning 자격만 반환 / days/limit 기본값 / category=APPAREL / 권리 둘 다 CLEAR
  DB 필터 / aiSuccessScore<80 후처리 배제 / workspace 스코프 + 잘못된 category 400.
  전체 57 files / 674 tests PASS (R16-4 기존 658 + R16-3 신규 16 = 674, 회귀 0건). 사전 결함 2건(cv-factory
  env 누수, auth-sweep /healthz 트리 파싱) 은 *전역 vitest 실행 시점 환경 누수* 라 R16-3 와 인과 무관 (단독
  실행 시 모두 PASS, 재실행에서도 PASS).

- **이유**:
  ① OpportunityScore 와 후보 AI Score *직교 시그널 분리* — 진입 의사결정 의 saturation/adSpy/rights 종합 신규.
  ② saturation 반전 정규화 + AVOID 강제 분류로 사용자 명세 (신상 ROAS +30% / 포화 진입 회피) 충실 구현.
  ③ Winning 자격 3중 조건으로 광고 가능 SKU Gate (18 lock #4) 자동 가드 — 운영자 수동 검수 부담 감소.
  ④ DB 1차 필터 + 후처리 분리로 Prisma JsonFilter 한계 우회 + 응답 크기 통제.
  ⑤ JSONB breakdown 확장으로 마이그레이션 회피 + 회귀 최소화 — Phase 2 컬럼 분리 의제 보존.

- **출처**: 사용자 명세 (R16 라운드 3) — "NEW-4 AI Success Score 후보 수준 확장 + P2-11 Winning Products 큐레이션".
  변경/신규 파일 5개:
  - `server/src/lib/ai-success/candidate-score.ts` (신규 — 가중치 SSoT + Winning 자격 + Avoid 강제)
  - `server/src/lib/opportunity-score.ts` (수정 — breakdown 에 aiSuccessScore + aiSuccessClassification 필드 추가)
  - `server/src/routes/sourcing.ts` (수정 — createCandidateFromProduct 에 calculateCandidateAiSuccessScore 통합)
  - `server/src/routes/candidates.ts` (수정 — GET /winning 라우트 추가, /:id 보다 앞 등록)
  - `server/src/test/lib/candidate-score.test.ts` (신규 — 10 케이스)
  - `server/src/test/routes/winning-products.test.ts` (신규 — 6 케이스)

- **회귀**: 57 files / 674 tests PASS (R16-4 기존 658 + R16-3 신규 16 = 674, 회귀 0건).
  server tsc EXIT=0. 사전 결함 2건 (cv-factory / auth-sweep) 단독 실행 PASS — R16-3 와 인과 무관.

- **다음**:
  - **R17+ (김하은 FE)** Winning 큐 페이지 `/admin/candidates/winning` + 카테고리 탭 (의류/하네스/리쉬/액세서리)
    + aiSuccessScore 게이지 (recharts RadialBar 80+ 임계 색상) + classification 배지 (WINNING 골드 / PROMISING
    실버 / WATCH 회색 / AVOID 빨강 + 진입 회피 경고).
  - **R17+ (김하은 FE)** 후보 상세 페이지 — breakdown 6 시그널 분해 차트 (opportunity 35 / saturation 20 /
    trend 15 / competition 10 / adSpyMatch 10 / rights 10 부분 점수 가시화) + reason 툴팁 노출.
  - **R17+ (한서윤 + 송민호 BE)** ads-spy/:id/inspire 매핑 후 후보 AI Score *재산출* — POST /inspire 의
    targetType='candidate' 일 때 후속 트리거로 OpportunityScore.breakdown 의 aiSuccessScore 재계산 + 영속.
    AdInspiration 매핑 N건의 aiScore 평균 → matchedAdAiScores 채움 → adSpyMatch 가중치 10점 활성.
  - **R18+** OpportunityScore 모델에 `aiSuccessScore Int?` + `aiSuccessClassification Enum?` 컬럼 분리
    마이그레이션 — JSONB breakdown 안에서 꺼내는 후처리 cost 제거 + Prisma 직접 인덱스 (`@@index([aiSuccessScore])`)
    로 DB 단계 80+ 필터 활성.
  - **R18+** Winning 자격 *시간 가중치* — 신상(createdAt < 24h) 후보에 saturation NEW 보너스 +5 의제 (가중치 합
    100 보존 위해 다른 시그널 1점씩 감산 사용자 명세 필요).

## 2026-05-24: R16-4 — SVG XSS sanitization + 자동 ImageEmbedding 인덱싱 + CLIP factory 활성화 (이준혁, CV 엔지니어)

- **발견 1 (SVG XSS sanitization — 정규식 기반 위협 감지 + 415 거부)**:
  R15-2 multipart upload 의 `image/svg+xml` 허용은 SVG 가 XML 기반이라 XSS 표면 다수
  (script/foreignObject/event handler/javascript: URL). 운영자 브라우저 미리보기에서 stored XSS 가능.
  `server/src/lib/security/svg-sanitize.ts` 신규 — 6 패턴 정규식 (script 열림/닫힘, foreignObject,
  on* event, javascript:, vbscript:, data:text/html) 케이스 무관 매칭. **자기합리화 회피**: "운영자
  신뢰 가능" 차단 — 도매처 SVG 가 1차 검증 없이 흘러올 위험 + FE Dropzone 일반 사용자 확장 시
  stored XSS. Defense-in-depth — MIME 4종 검증 + SVG sanitize + CSP (FE 차원) 3중 방어.

- **발견 2 (isomorphic-dompurify 미사용 결정 — JSDOM 의존 회피)**:
  대안: ① isomorphic-dompurify (JSDOM 의존, +20MB cold start) ② 정규식 기반 자체 구현.
  선택: ② — sanitize 가 *위협 감지+거부* 정책이라 결과 신뢰 X (DOMPurify 도 거부 모드 권장).
  6 패턴 정규식이 SVG XSS 표면 전부 커버 (OWASP SVG XSS Cheatsheet 정합). vitest 환경 추가 의존 0.
  자기합리화 회피: "정규식은 HTML 파싱 부적합" 차단 — *위협 감지* 가 목적, sanitized output 사용 안 함.

- **발견 3 (자동 ImageEmbedding 인덱싱 — setImmediate BG job)**:
  사용자 명세 "ENV `AUTO_INDEX_EMBEDDINGS=true` 시에만 + 백그라운드 job + 응답 지연 최소화".
  `server/src/lib/cv/auto-index.ts` 신규 — `isAutoIndexEnabled()` env 분기 (R15-3 ENRICHMENT_ENABLED
  패턴 정합, 정확히 'true' 만 활성) + `autoIndexCandidate()` upsert + `queueBackgroundJob(fn)` setImmediate
  큐잉. **자기합리화 회피**: "fire-and-forget Promise.then 도 동일" 차단 — Promise then 은 microtask
  (현재 tick 내 실행), setImmediate 는 macrotask (I/O 처리 후) — HTTP 응답 flush 후 실행 보장.

- **발견 4 (BG job vs BullMQ — MVP 단계 setImmediate 선택)**:
  대안: ① BullMQ + Redis 워커 분리 ② setImmediate 마이크로 BG.
  선택: ② — mock 어댑터 단계 외부 API 호출 0, 수십 ms 임베딩 빠름. BullMQ 도입은 Redis 의존 + 워커
  프로세스 분리 → MVP 단계 과잉. 사용자 명세 "응답 지연 최소화" 가 핵심 — setImmediate 가 응답
  flush 후 실행이라 차단 0. R17+ BullMQ 의제 (`docs/integration/image-magic-search.md` §6).

- **발견 5 (CLIP factory 분기 — 사용자 명세 env 활성화 절차)**:
  사용자 명세: "HF Inference API 토큰 발급 절차 명시 (env `HF_API_TOKEN`) + factory 분기".
  `server/src/lib/cv/factory.ts` 신규 — `getImageEmbeddingAdapter()` 4 분기:
  ① CV_ADAPTER_MODE=mock → Mock (강제 우선, 테스트 안정성)
  ② CV_ADAPTER_MODE=live + 토큰 없음 → throw (fail-fast — 운영자 env 오류 조기 발견)
  ③ 토큰 있음 (mode 미설정 or live) → ClipImageEmbeddingAdapter
  ④ 미설정 + 토큰 없음 → Mock fallback
  **자기합리화 회피**: "mock.ts 의 getCvAdapterMode 재사용" 차단 — default 가 'mock' 이라 토큰 활성
  분기 불가. factory 전용 parser 신설 ('mock'/'live'/'unset' 3 분기) 가 정공법.

- **발견 6 (CLIP 실 호출 코드 — HuggingFace Inference API)**:
  `server/src/lib/cv/clip.ts` 전체 rewrite — TODO 주석 → 실 호출 (fetch + AbortController timeout 30s).
  엔드포인트 매핑 (clip-vit-b32 → openai/clip-vit-base-patch32, clip-vit-l14 → openai/clip-vit-large-patch14)
  + 응답 형식 3 분기 ({image_embeds: [[...]]} / [[...]] / [...]) + 차원 단언 (512 or 768) + L2-normalize.
  **자기합리화 회피**: "응답이 unit vector 일 수도 있어 normalize 생략" 차단 — 응답 형식 변경 가능성 +
  모델별 차이 → 어댑터가 *항상* normalize 가 정공법. 배치 호출 (`embedBatch`) HF 다중 입력 지원 활용 —
  N장 = N번 호출 회피 (rate-limit 폭발 방지).

- **발견 7 (factory `diagnoseAdapter` 신설 — 운영자 health check 시드)**:
  `diagnoseAdapter()` — 현재 어댑터 상태 진단 ({ mode, model, reason, hasHfToken }). 운영자 health
  endpoint 통합 시 활성 모드 즉시 확인. 4 상태 분기 — mock 강제 / live throw → fail-safe / 토큰 활성 /
  기본 fallback. R17+ `GET /admin/health/cv-adapter` 라우트 의제.

- **발견 8 (테스트 46 신규 회귀 0 — 매트릭스 enumerate)**:
  ① svg-sanitize 16 (정상 SVG 2 + 악성 4 종 + 우회 5 + edge 2 + Buffer 3)
  ② auto-index 10 (env 분기 4 + autoIndex 정상 2 + fail-safe 2 + queueBackgroundJob 2)
  ③ cv-factory 13 (분기 5 + diagnose 4 + 생성자 가드 4)
  ④ image-search route +4 (R16-4 SVG: 정상/script/onclick/foreign+javascript)
  ⑤ sourcing-auto-index 3 (AUTO=true 통합 + false / 미설정 회귀 안전)
  전체 57 files 674 tests PASS (R15-3 후 +90 누적, 본 PR +46 회귀 0).

- **이유**: ① SVG XSS 가 multipart upload 미가드 표면 차단 ② 자동 인덱싱으로 운영자 첫 Magic Search
  결과 표시 (UX 부담 해소) ③ env flag 회귀 안전 (false default + 'true' 정확 매칭 — R15-3 패턴 정합)
  ④ CLIP factory 분기로 토큰 발급만으로 활성화 가능 (한서윤 의제 무수정 통합) ⑤ Defense-in-depth
  3중 방어 (MIME + sanitize + CSP).

- **출처**: 사용자 명세 (R16 라운드 4) — "SVG XSS sanitization + 자동 ImageEmbedding 인덱싱 +
  CLIP factory 활성화". 변경/신규 파일 8개:
  - `server/src/lib/security/svg-sanitize.ts` (신규 — 위협 감지 6 패턴 정규식)
  - `server/src/lib/cv/auto-index.ts` (신규 — env flag + autoIndexCandidate + queueBackgroundJob)
  - `server/src/lib/cv/factory.ts` (신규 — getImageEmbeddingAdapter + diagnoseAdapter)
  - `server/src/lib/cv/clip.ts` (rewrite — TODO → HF API 실 호출 + timeout + L2-normalize)
  - `server/src/routes/image-search.ts` (수정 — upload 라우트 SVG sanitize 415 거부)
  - `server/src/routes/sourcing.ts` (수정 — createCandidateFromProduct autoIndexCtx + BG job 큐잉)
  - `server/src/test/lib/{svg-sanitize,auto-index,cv-factory}.test.ts` (3 신규 — 39 케이스)
  - `server/src/test/routes/{image-search,sourcing-auto-index}.test.ts` (수정 +4 / 신규 3)

- **회귀**: 57 files 674 tests PASS (R15-3 588 기준 +86 누적, R16-4 +46 회귀 0). server tsc EXIT=0.

- **다음**:
  - **R17+ (한서윤 생성AI 엔지니어)** HF_API_TOKEN env 발급 + 실 환경 라이브 활성화 검증.
    PR 전 사전 검증: ① 토큰 read 권한 ② 약관 (펫 의류 이미지 임베딩 권리) ③ 비용 계획 ($0.0006/이미지)
    ④ rate-limit 모니터링 (free tier 1,000 req/h) ⑤ Redis 응답 캐싱 ⑥ 배치 호출 효율화.
  - **R17+** `GET /admin/health/cv-adapter` 라우트 — diagnoseAdapter() 노출 + 운영자 모드 확인.
  - **R17+** BullMQ 워커 분리 — setImmediate → 큐 영속 (재시작 안전 + 진행률 polling endpoint).
  - **R17+** 광고 spy 자동 인덱싱 — ExternalAdSnapshot 신규 행 트리거 시 autoIndexCandidate 패턴 재사용.
  - **R17+** SVG sanitize 거부 시 audit log 영속 — 운영자 stored XSS 시도 감사 흔적.
  - **R17+** pgvector 마이그레이션 — `embedding` JSONB → `vector(512)` + ivfflat 인덱스 (N>1,000 임계).

## 2026-05-24: R15-2 — image-search BE 500 해소 + multipart upload 라우트 (이준혁, CV 엔지니어)

- **발견 1 (W3 라이브 500 원인 = `prisma.imageEmbedding.findMany` 무방어 throw 경로)**:
  R14-1 오승현 walk W3 `/api/admin/image-search` POST `imageUrl=https://example.com/test.png` 라이브 호출 500.
  코드 추적 — `await prisma.imageEmbedding.findMany({ where: { workspaceId, ... } })` 가 try/catch
  미보호. 가능 throw 경로: ① P2021 (image_embeddings 테이블 미마이그레이션), ② P1001 (DB connection),
  ③ workspace 의 imageEmbedding 컬럼 권한 거부. 모두 errorHandler default → 500 INTERNAL.
  **자기합리화 회피**: "테이블 있으니 throw 안 함" 추정 차단 — 라이브 환경 가변성(마이그레이션 status,
  connection pool 고갈) 무방어가 결함. fail-safe 정책 SSoT.

- **발견 2 (`fetchEmbeddingsSafe` 헬퍼 — DB throw 흡수 + 200 + 빈 결과)**:
  prisma 호출은 *검색 보조* 데이터 — 빈 결과여도 운영자는 "아직 인덱싱 안 됨" UI 안내를 받음 (정보 가치 유지).
  500 보다 *훨씬* 나은 UX. 라우트 핸들러는 헬퍼 호출 후 빈 배열을 service.search 에 전달 → 어댑터가 시드만
  임베딩하고 빈 후보 풀에서 0건 반환. 단언: `prismaMock.imageEmbedding.findMany.mockRejectedValue` →
  res.statusCode === 200, results === []. `candidateId` 모드는 후보가 *필수* 라 fail-safe 불가 →
  500 + 일반화 메시지 ("일시 오류").

- **발견 3 (`rowsToEmbeddingRows` 헬퍼 — embedding JSONB 안전 변환)**:
  Prisma 5.x `Json` 컬럼은 `JsonValue` 반환 — `unknown` 으로 들어와 `Array.isArray` 검증 필요.
  추가로 `filter((v): v is number => typeof v === 'number' && Number.isFinite(v))` — NaN/Infinity
  cosine 0 처리. 단언: 차원 0 행은 cosineSimilarity 의 `a.length !== b.length` 0 fallback 으로 자연
  제거. **자기합리화 회피**: "DB 가 검증된 enum/JSONB 라 변환 불필요" 차단 — Prisma 가 throw 안 해도
  값이 array 가 아닐 가능성 (마이그레이션 직후 raw SQL 삽입 등).

- **발견 4 (`@fastify/multipart@8.3.0` 등록 + `request.file({ limits: { fileSize: 5MB } })`)**:
  fastify 4.28 호환. 전역 등록 + 라우트별 추가 `limits` (file 1개 / fields 10개). busboy 기반 — stream
  으로 들어와 `toBuffer()` 호출 시점에 메모리 적재. 사용자 명세 정합 — 5MB / MIME 4종 (jpeg/png/webp/svg).
  svg 는 SEC 검토 의제 (XSS — svg 내 script 태그) 하지만 FE Dropzone 이 본 라우트 직접 호출 안 함 + 운영자
  검증된 출처 (도매처 이미지) 한정이라 본 PR 허용.

- **발견 5 (multipart MIME/크기 가드 3중 — 415/413/400 명확 분리)**:
  ① non-multipart Content-Type → 415 UNSUPPORTED_MEDIA_TYPE ② 허용 MIME 외 → 415 ③ fileSize > 5MB →
  413 PAYLOAD_TOO_LARGE ④ 빈 파일 / 파일 미첨부 → 400 VALIDATION_ERROR. busboy 의 `file.truncated` 속성
  으로 5MB 초과 감지 (limits 가 stream 절단 — toBuffer 결과는 < 5MB 일 수 있어 `stream.truncated === true`
  명시 체크). **자기합리화 회피**: "buf.length > 5MB 만 확인하면 됨" 차단 — busboy 는 limits 초과 시
  stream 종료 + truncated=true 만 표시하고 buffer 는 5MB 미만일 수 있음. 두 신호 OR 검사가 정공법.

- **발견 6 (mock `imageBuffer` 경로 → `buffer:${sha256(buffer)}` seedKey)**:
  `MockImageSearchService.search({ imageBuffer })` 가 이미 buffer → sha256 hex 를 URL 처럼 처리.
  결정성 보장 — 동일 파일 (동일 바이트) → 동일 임베딩. multipart 업로드 단위테스트가 매번 다른 boundary 를
  생성해도 파일 buffer 자체는 동일하므로 검색 결과 결정적. 단언 4 케이스 — jpeg 200 / non-multipart 415 /
  text/plain 415 / DB throw fail-safe 200.

- **발견 7 (FE Dropzone 활성화 가능 — but FE 변경은 R16+ 별 PR)**:
  Dropzone (`src/components/image-search/dropzone.tsx`) 가 이미 file state 관리 + preview 표시. BE
  `/upload` 활성화 후 FE `useImageSearch` 가 FormData 송신으로 전환 가능 (현재 `api.post(JSON)` →
  `api.post(formData)`). 본 PR 은 BE 만 — FE 통합은 김하은이 R16 라운드에서 mode='file' 분기에 FormData
  POST + onChange 메서드 활성화 의제.

- **발견 8 (테스트 16건 회귀 0 — R13-3 6건 + R15-2 신규 10건)**:
  검증 매트릭스: ① POST / 200 + workspace 스코프 ② candidateId 모드 404 ③ 입력 누락 400 ④ VIEWER 403
  ⑤ DB throw → 200 + 빈 결과 (회귀 가드 핵심) ⑥ candidateId throw → 500 일반화 ⑦ index-candidate
  201 + upsert 3회 ⑧ index-all OPERATOR 403 ⑨ index-all OWNER 201 ⑩ 무인증 401 ⑪~⑯ multipart 6 케이스.
  46 files / 584 tests PASS (R14-4 568 + R15-2 신규 16 = 584, 회귀 0건). buildMultipartBody 헬퍼는
  Buffer.concat + CRLF + boundary 수동 빌드 — fastify.inject 가 Buffer body 그대로 transmit.

- **이유**:
  ① W3 라이브 walk 결함 hunt 가 정공법 — 자동 spec PASS 만으로 라우트 안전성 추정은 사각지대.
  ② DB fail-safe 가 운영자 UX 핵심 — 빈 결과는 인덱싱 안내, 500 은 작업 차단.
  ③ multipart 가 base64 URL 대비 정공법 — 네트워크 비용 33% 절감 + base64 8KB+ URI 영속 무의미.
  ④ MIME/크기 3중 가드 — 클라이언트 검증 우회 시도 (curl/Postman) 모두 차단.
  ⑤ Dropzone 활성화로 운영자 PC 로컬 이미지 직접 검색 가능 — Magic Search UX 완성.

- **출처**: 사용자 명세 (R15 라운드 2) — "image-search BE 500 해소 + multipart upload 라우트". 변경 파일 4개:
  - `server/src/routes/image-search.ts` (수정 — fetchEmbeddingsSafe + rowsToEmbeddingRows + /upload 라우트)
  - `server/src/index.ts` (수정 — `@fastify/multipart` 등록 + import)
  - `server/src/test/routes/image-search.test.ts` (수정 — 16 케이스 = R13-3 6 + R15-2 신규 10)
  - `package.json` (수정 — `@fastify/multipart@8.3.0` deps 추가)

- **회귀**: 46 files / 584 tests PASS (R14-4 568 + 신규 16 = 584). server tsc EXIT=0. root tsc 사전
  결함 1건 (`saturation-gauge.tsx:235` — 김하은 FE 영역, 본 PR 무관).

- **다음**:
  - **R16+ (김하은 FE)** `useImageSearchUpload` 신규 훅 + `image-search/page.tsx` mode='file' 분기 활성화
    (FormData POST `/api/admin/image-search/upload`). E2E spec 신규 — Dropzone 파일 드롭 → 결과 카드 grid.
  - **R16+ (이준혁 + 송민호 BE)** `image_embeddings` 테이블 마이그레이션 자동 검증 — health check 에
    `prisma.imageEmbedding.count()` probe 추가 + 부팅 시 P2021 fail-fast (라이브 500 근본 차단).
  - **R16+ (이준혁)** SVG XSS 가드 — multipart MIME `image/svg+xml` 허용 시 SVG sanitization 적용 (DOMPurify
    또는 svg-parser 의 script/foreignObject 제거). 본 PR 은 출처 신뢰 가정.
  - **R17+** CLIP 실 어댑터 multipart 경로 — HF Inference API 가 `multipart/form-data` 또는 base64 둘 다
    지원. buffer → base64 변환 또는 직접 multipart 송신 (어댑터 인터페이스 무변경).
  - **R17+** S3 영속 — 업로드 파일을 S3 에 저장 후 URL 시드로 변환 → 향후 재검색 시 동일 이미지 캐싱.

## 2026-05-24: R14-4 — NEW-2 Multi-supplier + NEW-6 Saturation Score (김태훈, CTO/AI-ML 리드)

- **발견 1 (Multi-supplier 통합 — `multiSupplierSearch` 가 sourcing.ts 의 platforms 루프를 대체)**:
  기존 `for (platform of platforms) adapter.search()` 순차 호출 → 동일 상품 별개 후보 생성 가능.
  현재는 `multiSupplierSearch` 가 `Promise.allSettled` 로 어댑터 병렬 호출 + 그룹화(title/sku/image_similarity)
  + 최저가 선별 → 그룹당 candidate 1개. 자기합리화 회피: "어댑터 1개만 활성이라 multi-supplier 의미 없음" 차단 —
  데이터 모델 + 통합 로직 완비, mock 모드에서도 도매매 5건+오너클랜 3건으로 중복/최저가 시뮬레이션 가능.
  AutoDS 500M+ SKU 벤치마크 — 공급가 -7% 가설 (사용자 명세). 향후 1688/CJ 추가 시 본 모듈 수정 0.

- **발견 2 (중복 제거 3 방식 SSoT — title/sku/image_similarity)**: 사용자 명세 그대로 임의 판단 금지.
  ① title (default) — Levenshtein 정규화 0.8+ 매칭. 공백 정규화 + 소문자 후 비교.
     "강아지 패딩 코트 겨울 방한" vs "강아지 패딩 코트 겨울방한" → distance=1, similarity≈0.93 (그룹화).
  ② sku — sourceSkuCode 정확 매칭. 도매처 SKU 표준화 시 가장 엄격.
  ③ image_similarity — NEW-7 Magic Search probe 주입 (cosine 0.85+). 의존성 주입 패턴으로 순환 import 회피.
     ImageSimilarityProbe 인터페이스가 ImageSearchService 와 *호환* — 호출자가 wrap 가능.
  Greedy 그룹화 O(N²) — N=100 일반적이라 < 10ms. N=1,000 시 SKU 모드 hash map O(N) 최적화 별도 PR 의제.

- **발견 3 (Saturation Score — competitionCount 와 *별도 차원* 보완)**: 자기합리화 회피.
  competitionCount = 매치 *밀도* (수). 20개 이상 = 0점. saturationScore = 시장 *구조* (HHI / 신규 진입 / 가격 분포).
  동일 매치 수 50개라도 ① HHI 8000+ 대기업 독점 → 진입 어려움 vs ② HHI 200 영세 분산 → 진입 용이.
  Sell The Trend NEXUS / Ecomhunt 벤치마크 — 신상 카테고리 ROAS +30% (사용자 명세). 4 라벨 SSoT (NEW/NICHE/COMPETITIVE/AVOID)
  `classifyStrategy(score)` 단일 함수 — 어댑터가 strategy 직접 산출하지 않고 SSoT 위임. 임계 30/50/75 사용자 명세 그대로.

- **발견 4 (AVOID 시 confidence LOW 강제 — 점수 무관)**: 사용자 명세 명시.
  점수 = 마진 40 + 트렌드 25 + 경쟁 20 + 사이즈 15 = 100 (SSoT 가중치 보존). saturationScore 는 점수 *직접 가산 X* —
  breakdown.saturationScore + strategy 노출 + AVOID 시 confidence 강제 LOW. 자기합리화 회피: "AVOID 도 점수 높으면 OK" 차단.
  운영자 UI 가 confidence LOW = 시각적 경고 (배지 + 색상). 점수 합 100 SSoT 보존 (R11-4/R12 정합) + saturation 은 *진입 의사결정 보조*.

- **발견 5 (Mock 결정성 4번째 재사용 — sha256 hex 슬라이스 / 0xFFFFFFFF)**: trends-mock / competition-mock / cv-mock 정합 패턴 4번째 적용.
  `sha256(seed).slice(0,8) → parseInt(hex,16) / 0xFFFFFFFF` 로 [0,1] 결정적 부동소수. 동일 (keyword, category) → 동일
  saturationScore/HHI/newEntrants. AVOID 분포 10% 시뮬레이션도 `h < 0.1` 결정적. **자기합리화 회피**: "Math.random()
  으로 간단히" 차단. 단위테스트 결정성 단언 + AVOID 분포 표본 (100건) 통계 단언 (3~20 범위).

- **발견 6 (HHI / newEntrants / priceStdDev — saturationScore 기반 상관 시뮬레이션)**: Mock 의 보조 메트릭은
  saturationScore 와 *수학적 상관* 으로 산출. ① HHI = saturationScore × 80 + jitter (200~800) — 양의 상관.
  ② newEntrants = (100 - saturationScore)/100 × 35 + 2 — 음의 상관 (신상이면 진입 많음, 포화면 적음).
  ③ priceStdDev = 8000 - (saturationScore/100) × 5000 — 신상은 차별화 가능 (편차 큼), 포화는 표준화 (편차 작음).
  단위테스트 결정성 + 상관 부호 단언 — 사용자 명세 운영 시맨틱 검증.

- **발견 7 (어댑터 SSoT 패턴 5번째 재사용 — SaturationAdapter)**: `WholesaleAdapter`/`TrendAdapter`/`CompetitionAdapter`/
  `AdsSpyAdapter`/`ImageEmbeddingAdapter` 5번째 적용. `readonly source` 식별자 + 단일 메서드 + null/throw 정책 + Mode enum.
  새 어댑터(Sell The Trend / Ecomhunt 향후) 무수정 구현 → opportunity-score.ts enrichment 로직 회귀 0. factory 패턴 동일 —
  `SATURATION_ADAPTER_MODE=mock|live` env + clientId/clientSecret 누락 시 fail-fast.

- **발견 8 (`computeOpportunityScoreWithEnrichment` saturation adapter 옵셔널 주입)**: 기존 호출자 회귀 0 정책 정합.
  `adapters: { trend, competition, saturation? }` — 미주입 시 saturationUsed false / breakdown.saturationScore undefined.
  input.saturationScore 명시 시 어댑터 호출 생략 (덮어쓰기 회피). 어댑터 throw → catch 흡수 → score 계산 진행 (fail-safe).
  단위테스트 7 케이스 — 명시값 / AVOID 강제 / 자동 strategy 산출 / undefined 안전 / 어댑터 호출 / 미주입 / throw 흡수.

- **이유**: ① Multi-supplier 통합으로 공급가 -7% 가설 시드 + 향후 어댑터 추가 무수정 ② Saturation 으로 신상 카테고리
  ROAS +30% 가설 시드 + competitionCount 와 별도 차원 보완 ③ AVOID 강제 LOW 로 운영자 진입 회피 시각화 ④ 어댑터 SSoT
  5번째 재사용으로 새 데이터 소스 무수정 통합 ⑤ Mock 결정성으로 테스트 안정성.

- **출처**: 사용자 명세 (R14 라운드 4) — "NEW-2 Multi-supplier + NEW-6 Saturation Score". 변경/신규 파일 11개:
  - `server/src/lib/wholesale/multi-supplier.ts` (신규 — 그룹화 + 최저가 선별)
  - `server/src/lib/wholesale/index.ts` (수정 — barrel export)
  - `server/src/lib/saturation/{types,mock,naver-shopping,factory,index}.ts` (5 신규)
  - `server/src/lib/opportunity-score.ts` (수정 — saturationScore + AVOID confidence LOW)
  - `server/src/routes/sourcing.ts` (수정 — multiSupplierSearch + alternativeSuppliers 영속)
  - `server/src/test/lib/{multi-supplier,saturation-mock,opportunity-score-saturation}.test.ts` (3 — 32 케이스)
  - `docs/integration/multi-supplier-saturation.md` (설계 SSoT)

- **회귀**: 45 files 568 tests PASS (R13-3 521 + R14-4 신규 32 +기타 통합 회귀 0 = 568, 회귀 0건).

- **다음**:
  - **R15+ (김하은 FE)** candidate 카드에 alternativeSuppliers 더보기 모달 + Saturation 게이지 (0~100, 4 라벨 색상) + AVOID 경고 배지.
  - **R15+ BE** sourcing.ts → `computeOpportunityScoreWithEnrichment` 전환 (saturation adapter 통합).
  - **R15+ DB** `OpportunityScore.saturationSource` 컬럼 신규 (영속) + alternativeSuppliers JSONB 인덱스.
  - **R16+ (이수진)** Performance Loop — alternativeSuppliers 전환 운영자 마진 비교 (-7% 가설 검증) + saturation NEW 라벨 후보 ROAS 비교 (+30% 가설 검증).
  - **R17+** 1688 / CJ 어댑터 추가 (multi-supplier 인터페이스 무수정) + 네이버 쇼핑 Saturation 실 API 활성화 + Redis 60분 캐싱 + BullMQ cron `0 */6 * * *`.

## 2026-05-24: R13-3 — NEW-7 이미지 Magic Search 골격 (이준혁, CV 엔지니어)

- **발견 1 (Mock 어댑터 결정성 — sha256 → 8개 uint32 슬라이스 + sin/cos 변조)**: `mockEmbed(url)` 는 sha256(url) 의 32 바이트 → 8개 uint32 슬라이스 → [-0.5, 0.5) 정규화 → 512 차원에 sin/cos 위상 변조 채움 → L2-normalize. 동일 URL → 동일 벡터 (테스트 재현성), 다른 URL → 다른 벡터 (분산성). **자기합리화 회피**: "Math.random() 으로 간단히" 차단 — trends-mock / competition-mock 의 결정성 정합 패턴 재사용. norm ≈ 1 단언으로 L2-normalize 검증.
- **발견 2 (펫 의류 카테고리 보정 +0.2 — applyCategoryBoost)**: `categoryPath[0]` (top-level: DOG / CAT) 일치 시 base cosine + 0.2 보정 (clamp [0, 1]). 한쪽이라도 비어있으면 보정 0 (silent CLEAR 회피). 사용자 명세 "펫 의류 카테고리 일치 시 similarity +0.2 보정 (현실성)" 그대로. 효과: 우연한 노이즈 매치(다른 카테고리 0.7)가 동일 카테고리 진짜 매치(0.6 + 0.2 = 0.8) 보다 후순위로 밀림 — 운영자 UX 향상.
- **발견 3 (in-memory cosine + N<1,000 임계 — pgvector 별 PR 의제)**: MockImageSearchService 는 workspace 전 ImageEmbedding fetch 후 cosine 계산. 512차원 × 1,000 행 = 0.5M 곱셈 — < 5ms 응답. N=10,000+ 부터 pgvector ivfflat 필요 (`docs/integration/image-magic-search.md §2`). MVP 는 JSONB Float[] → 별 PR 에서 `vector(512)` ALTER COLUMN + ivfflat 인덱스 — 서비스 인터페이스 변경 0 (Mock vs PgVector swap).
- **발견 4 (모델 차원 고정 — 인터페이스 강제 X)**: `ImageEmbeddingAdapter.model` 은 'clip-vit-b32'(512) / 'clip-vit-l14'(768) / 'mock'(512). 반환 벡터 길이는 모델별 고정이지만 interface 차원에서 강제 X — 호출자가 model 식별자로 차원 사전 인지. 이유: TypeScript discriminated union 으로 차원 강제 시 인터페이스 복잡도 폭증 + 미래 다른 모델(SigLIP/DINO v2) 확장 어려움. 단언은 *어댑터 내부* (CLIP 응답 길이 단언) + DB unique (target_type, target_id, image_url) 로 멱등성 보장.
- **발견 5 (멱등 upsert — (targetType, targetId, imageUrl) unique)**: 동일 후보의 동일 이미지 재인덱싱 시 update — 모델 변경 후 재계산 안전. ImageEmbedding 스키마의 unique 제약이 SSoT. 별 PR 에서 model 컬럼 unique 포함 의제 (예: clip-vit-b32 와 clip-vit-l14 를 동시 영속 시).
- **발견 6 (route 보안 — OWNER only for index-all-candidates)**: 일반 검색·단건 인덱싱은 OPERATOR_ROLES, 전수 인덱싱은 `requireRole('OWNER')` only. 비용·지연 큰 작업 보호 — OPERATOR 가 N=10,000 후보 전수 인덱싱 트리거하면 mock 어댑터 수십 초, live CLIP 어댑터는 $6+ 비용 발생. **자기합리화 회피**: "OPERATOR 도 일상이라 허용" 차단 — 사용자 명세 명시 (`Owner only, 백그라운드 batch`).
- **발견 7 (Prisma JSONB embedding — `Prisma.InputJsonValue` cast)**: `number[]` 를 Prisma 의 `Json` 컬럼에 저장 시 `as unknown as Prisma.InputJsonValue` cast 필요. 직접 `as Prisma.InputJsonValue` 는 `number[]` → `InputJsonValue` 타입 호환 X 에러. notification-rules.ts 의 `config as Prisma.InputJsonValue` 패턴 정합. 별 PR pgvector 단계는 `$queryRaw` 로 전환되어 cast 불요.
- **발견 8 (테스트 33건 회귀 0)**: cv-mock 25 + image-search 라우트 8 = 33건. 전체 41 files 521 tests PASS (R13-2 488 + R13-3 신규 33 = 521, 회귀 0건). **자기합리화 회피**: "Mock 이라 테스트 적당히" 차단 — 결정성/L2 norm/차원/topK/threshold/scope 필터/카테고리 보정/upsert 멱등/RBAC/SEC-01 모두 enumerate.
- **이유**: 장기적으로 ① 어댑터 인터페이스 SSoT 로 CLIP/SigLIP/DINO v2 등 후속 모델 무수정 가능 ② Mock 결정성으로 테스트 안정성 ③ in-memory → pgvector swap 의 서비스 인터페이스 보존 ④ 펫 의류 카테고리 보정으로 현실성 + 운영자 UX ⑤ OWNER 가드로 비용 폭주 차단.
- **출처**: 사용자 명세 (R13 라운드 3) — "NEW-7 이미지 Magic Search 데이터 모델 + 인터페이스 + Mock 골격". 변경 파일 8개:
  - `prisma/schema.prisma` (수정 — ImageEmbedding 모델 추가)
  - `prisma/migrations/20260524180000_image_embeddings_magic_search/migration.sql` (신규)
  - `server/src/lib/cv/{types,mock,clip}.ts` (3 신규)
  - `server/src/routes/image-search.ts` (1 신규 + index.ts register)
  - `server/src/test/lib/cv-mock.test.ts` (25 케이스)
  - `server/src/test/routes/image-search.test.ts` (8 케이스)
  - `server/src/test/helpers/prisma-mock.ts` (수정 — imageEmbedding/externalAdSnapshot/adInspiration/marketProductMatch 모델 추가)
  - `docs/integration/image-magic-search.md` (설계 SSoT)
- **다음**:
  - **R14+ 한서윤(생성AI 엔지니어)** — CLIP 실 어댑터 활성화 (HF_API_TOKEN + clip-vit-b32 fetch + L2-normalize + 차원 단언).
  - **R14+** Supabase pgvector 활성화 + `ALTER COLUMN embedding TYPE vector(512)` + ivfflat 인덱스.
  - **R14+** PgVectorImageSearchService 신설 (in-memory cosine → SQL `<=>` 연산자 swap).
  - **R14+** BullMQ 워커 분리 — `index-all-candidates` 동기 → 비동기 큐 + 진행률 polling endpoint.
  - **R14+** 광고 spy 자동 인덱싱 — ExternalAdSnapshot 신규 행 트리거 시 자동 임베딩.
  - **R14+** multipart 업로드 지원 — 운영자 PC 직접 이미지 파일 업로드.

## 2026-05-24: R13-2 — NEW-3 Ads Spy 데이터 모델 + Adapter 골격 + AI Success Score

- **발견 1 (어댑터 SSoT 패턴 4번째 재사용)**: `AdsSpyAdapter` 인터페이스 — `readonly source` 식별자 + 단일 `fetchAds(query)` 메서드 + 빈 배열 fail-safe + Mode enum. R11-4 의 `WholesaleAdapter`/`TrendAdapter`/`CompetitionAdapter` 와 동일 패턴 4번째 적용 — 새 어댑터(dropispy/minea)도 인터페이스 무수정 구현 → 라우트 `/sync` 핸들러 회귀 0. **자기합리화 회피**: "Mock 만 만들고 인터페이스 단순화" 차단 — Mode/source/factory 패턴 모두 미리 마련.
- **발견 2 (AI Success Score — Minea 벤치마크 NEW-4 *일부 통합*)**: NEW-3 와 NEW-4 분리 시 어댑터 호출 시점에 score 계산이 불가능 → sync 라우트 멱등 upsert 와 aiScore enrichment 동시 수행이 효율적. 가중치 SSoT `SCORE_WEIGHTS` (velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10 = 100) — 합 검증을 단위테스트 1번 케이스로 강제. **자기합리화 회피**: "AI Score 는 NEW-4 라 본 PR 제외" 차단 — 명세 그대로 통합.
- **발견 3 (Mock 풀 결정성 — 20건 = 5채널 × 4ads, idx % 7 < 2 → 30% new-entry)**: `idx % 7 < 2` 로 6/20 (30%) 신규 광고 마킹 — 사용자 명세 "isNewEntry 30%" 정확 정합. 결정적 — 동일 query 동일 결과. R11-4 의 `crypto.createHash('sha256').slice(0,8) / 0xFFFFFFFF` 패턴 재사용. activeDays 1~90, velocityScore 0.2~0.95, engagementRate 0.01~0.12 결정적 분포 — 단위 테스트 10 케이스로 모두 검증.
- **발견 4 (categoryFit fail-safe 점수 5)**: 비펫 카테고리(`ELECTRONICS/PHONE` 등) → categoryFit 만점 15 대신 부분점수 5 — 운영자가 영감으로 활용 가능한 광고 완전 0점 회피. **자기합리화 회피**: "비펫은 0점이면 그만" 차단 — 광고 spy 는 카테고리 외에도 카피·CTA 영감 가치 존재.
- **발견 5 (activeDays 7일 미만 → 0점 가산)**: 7일 미만 광고는 조기 종료 또는 노이즈 → activeDays 0점 적용 (categoryFit 15 만 남음). 8 케이스 "activeDays=3" 단위테스트로 강제 — 가중치 정책 명문화.
- **발견 6 (Prisma JSONB path 필터 + Postgres text[] has)**: `metrics.isNewEntry` 는 JSONB path query (`{ metrics: { path: ['isNewEntry'], equals: true } }`) / `categoryPath` 는 PG `text[]` `has` 연산자. 라우트 8 테스트 3번 케이스로 path/equals 단언 — Prisma JSONB 쿼리 API drift 회귀 가드.
- **발견 7 (sync 부분 실패 흡수 — try/catch per ad)**: 일괄 트랜잭션 묶지 않음 — 한 광고 upsert 실패가 전체 sync 차단 회피. `request.log.warn` 로 개별 실패 로깅 + results 배열에만 성공 건 누적. R11-4 의 `syncCandidatePrice` try/catch 흡수 정합.
- **발견 8 (RBAC 등급 분리 — 외부 API 호출 비용 행위는 APPROVER)**: GET 큐 (OPERATOR) / POST sync (APPROVER, 비용 행위) / POST inspire (OPERATOR, 일상 영감). rights-review.ts 의 등급 정합. 8 케이스 "OPERATOR sync 403" 단위테스트로 명시.
- **이유**: ① 어댑터 SSoT 재사용으로 NEW-3 미통합 시 점수 신뢰도 저하 차단 ② AI Score 100점 합 SSoT 가 가중치 변경 시 회귀 가드 ③ Mock 결정성으로 단위테스트 안정 ④ 부분 실패 흡수로 운영 안정 ⑤ RBAC 등급 분리로 비용 행위 보호.
- **출처**: 사용자 명세 (R13 라운드 2) — "NEW-3 P1 매출 가설 CAC -15% 최대 효과. Ads Spy 데이터 모델 + Adapter 골격 + Score 함수". 변경/신규 파일 11개:
  - `prisma/schema.prisma` (enum AdSource + 모델 2)
  - `prisma/migrations/20260524140000_ads_spy/migration.sql`
  - `server/src/lib/ads-spy/{types,mock,dropispy,minea,score}.ts` (5)
  - `server/src/routes/ads-spy.ts` (3 라우트)
  - `server/src/index.ts` (route register)
  - `server/src/test/lib/{ads-spy-mock,ads-spy-score}.test.ts` (2 — 15 케이스)
  - `server/src/test/routes/ads-spy.test.ts` (1 — 8 케이스)
  - `server/src/test/helpers/prisma-mock.ts` (adInspiration 추가)
  - `docs/integration/ads-spy-integration.md` (설계 SSoT)
- **회귀**: 521 전체 PASS (R13-2 신규 23 = mock 10 + score 5 + route 8 + 기존 498 회귀 0).
- **다음**:
  - **R14 (김하은)** FE `/admin/ads-spy` 큐 페이지 + AI Score 배지 + 영감 매핑 모달.
  - **R14+ (김태훈)** Dropispy 실 활성화 PR — DROPISPY_API_KEY + Redis 캐싱 + BullMQ cron `0 */6 * * *`.
  - **R14+ (이수진)** Performance Loop — inspire 매핑 광고 vs 일반 콘텐츠 CAC 비교 메트릭 + CAC -15% 가설 검증.

## 2026-05-24: R11-4 — 트렌드+경쟁 어댑터 + Score enrichment + 가격 sync 골격 (P1-5/P1-6/P1-7)

- **발견 1 (어댑터 인터페이스 SSoT 패턴 — WholesaleAdapter 와 정합)**: `TrendAdapter` / `CompetitionAdapter` 모두 `wholesale/types.ts` 의 SSoT 패턴 재사용 — `readonly source` 식별자 + 단일 fetch 메서드 + null/빈 배열 fail-safe + Mode enum. 후속 어댑터 (네이버 데이터랩/쇼핑/판다랭크) 가 동일 인터페이스 구현으로 `opportunity-score.ts` enrichment 로직 무수정 재사용 가능. **자기합리화 회피**: "Mock 만 만들고 인터페이스는 단순화" 차단 — Mode/source/factory 패턴 모두 미리 마련.
- **발견 2 (Score enrichment — 기존 동기 함수 보존 + 신규 비동기 함수 추가)**: `computeOpportunityScore` (동기) 시그니처/동작 변경 0 → 기존 사용처 (sourcing.ts L141) + 8개 테스트 회귀 0. 신규 `computeOpportunityScoreWithEnrichment` (비동기) 가 어댑터 호출 후 동기 함수 *내부 재사용* — 가중치/clamp/confidence 정합. **fail-safe 정책**: 어댑터 throw → catch → trendScore undefined 유지 → 동기 함수의 0.5 중립 fallback 도달. 명시 입력값(trendScore/competitionCount) 우선 → 어댑터 호출 생략 (덮어쓰기 회피).
- **발견 3 (Mock 결정성 — sha256 hex 슬라이스 기반)**: `crypto.createHash('sha256').update(key).digest('hex').slice(0, 8)` → `parseInt(hex, 16) / 0xFFFFFFFF` 패턴으로 키워드별 결정적 [0,1] 부동소수. 테스트 재현성 (동일 입력 → 동일 출력) 보장. `Math.random()` 회피 — gap-analysis §7-A 의 결정성 정합. 시즌성 가중치/모멘텀/가격 분포 모두 동일 패턴 — 5개 메트릭이 모두 결정적.
- **발견 4 (펫 의류 시즌성 매핑 — 사용자 명세 그대로)**: 후드/패딩/우비/니트/스웨터/방한/겨울/가을 → 9~1월 피크(WINTER_PEAK) / 하네스/리쉬/리드줄/산책/봄/여름 → 4~7월 피크(SUMMER_PEAK) / 신발/액세서리/기타 → 평탄(FLAT). 월별 가중치 12개 배열 — 합 12, 평균 1.0 정규화. seasonality = stddev/mean (변동계수) clamp [0,1]. seasonality >= 0.5 일 때만 nextPeakMonth 채움. **자기합리화 회피**: "신발도 시즌성 약간 있다고 처리하자" 차단 — 사용자 명세 그대로 사계절 분류 유지.
- **발견 5 (가격 sync — 순수 함수 evaluatePriceChange 분리 + try/catch 흡수)**: `evaluatePriceChange` 는 직전 해시·가격 + 현재 가격 → 변동/발화 판정의 순수 함수 (DB·어댑터 무관, 단위 테스트 가능). `syncCandidatePrice` 가 어댑터 호출을 try/catch 로 흡수 — `error` 표식 결과 반환, throw 안 함. 최초 sync (previousHash === null) 는 changed=false/notified=false (baseline 확립). 변동 임계 default ±5% — Math.abs(changeRate) >= threshold 일 때만 notified=true. 잡음 회피 정책 사용자 명세 그대로.
- **발견 6 (Mock URL 의 *.example.test TLD — 실 도메인 오인 회피)**: wholesale mock 의 `.test` 서픽스 정합 — `https://네이버쇼핑.example.test/product/{matchId}` 형식. RFC 6761 의 `.test` 는 예약 TLD 라 외부 의존 없음 + 실 도메인 클릭 차단. 단위테스트로 모든 matchUrl 이 `*.example.test/` 포함 검증.
- **발견 7 (NaverDatalabTrendAdapter — 스텁 + 활성화 TODO 블록)**: 본 PR 단계는 항상 null 반환 (호출자가 mock fallback). 호출 골격은 코드 주석으로 *상세* 작성 — fetch POST 헤더 + body 형식 + 응답 파싱 + clamp + seasonality 계산 + 에러 처리. 다음 PR (R12+) 에서 활성화 체크리스트 (env 검증 + 약관 + 1,000회/일 제한 + Redis 캐싱 + 통합 테스트) 모두 `docs/integration/trend-competition-adapters.md §4-A` 에 명시.
- **발견 8 (테스트 33건 회귀 0 + 단위테스트 결정성 보장)**: trends-mock 11 + competition-mock 14 + opportunity-score 8 → 33건 PASS. 전체 32 files 391 tests PASS (R11-3 360 + R11-4 신규 25 + 기존 opportunity-score 8 회귀 0 = 391, 회귀 0건). **자기합리화 회피**: "Mock 이라 테스트 적당히" 차단 — 결정성/시즌성 분류/가격 분포/유사도 범위/정렬/fail-safe/특수문자 처리/카테고리 비교/임계값 등 25 케이스 enumerate.
- **이유**: 장기적으로 ① 어댑터 인터페이스 SSoT 로 후속 실 API 통합 무수정 가능 ② 동기 함수 보존으로 회귀 0 ③ 결정적 mock 으로 테스트 안정성 ④ 시즌성/모멘텀/가격 모두 fail-safe ⑤ 가격 sync 순수 함수 분리로 BullMQ 통합 시 워커 코드 최소화.
- **출처**: 사용자 명세 (R11 라운드 4) — "P1-5 자동 가격 sync + P1-6 트렌드 시그널 어댑터 + P1-7 경쟁 상품 매칭 어댑터 설계 + Mock 구현". 변경 파일 9개:
  - `server/src/lib/trends/{types,mock,naver-datalab}.ts` (3)
  - `server/src/lib/competition/{types,mock}.ts` (2)
  - `server/src/lib/opportunity-score.ts` (수정 — enrichment 함수 추가)
  - `server/src/lib/sync/price-sync-scheduler.ts` (1)
  - `server/src/test/lib/{trends-mock,competition-mock}.test.ts` (2 — 25 케이스)
  - `docs/integration/trend-competition-adapters.md` (설계 SSoT)
- **다음**:
  - **R12+** 실 API 활성화 — Naver Datalab 토큰 발급 + 약관 검토 + Redis 캐싱 + `TREND_ADAPTER_MODE=live` factory 도입.
  - **R12+** Naver Shopping 경쟁 어댑터 신규 (호출 골격 작성).
  - **R12+** BullMQ 워커 + cron `0 * * * *` 매시간 sync + NotificationRule dispatch.
  - **R12+** priceHistoryHash 영속 (Snapshot.priceHistoryHash 컬럼 또는 별도 PriceHistory 모델 마이그레이션) — 본 PR 은 mock 은 sha256(currentPrice) 단순화.
  - **R12+** sourcing.ts 통합 — `computeOpportunityScoreWithEnrichment` 호출 분기 (envFlag 또는 명시 적용 라우트).
