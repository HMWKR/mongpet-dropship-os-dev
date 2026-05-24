/**
 * 워터마크 감지 어댑터 공용 타입 — R18-4 P2-6 (이준혁, 2026-05-24).
 *
 * **벤치마크** (사용자 명세):
 *   - Image Copyright Checker (도매 이미지 워터마크 자동 감지 SaaS)
 *   - PicDefense (DMCA Defense Kit 의 사전 검수 — 광고 게재 전 워터마크 표면 차단)
 *
 * **펫 의류 도메인 적용**:
 *   - 도매매/오너클랜 상품 이미지에 도매처 로고 + 저작권 텍스트("© 도매매 2026") 박혀 있음.
 *   - 운영자 검수 전 자동 감지 → candidate.product.imageRightsStatus 'UNCLEAR' 강제 (18 lock #4).
 *
 * **인터페이스 SSoT 패턴**: WholesaleAdapter / TrendAdapter / CompetitionAdapter / ImageEmbeddingAdapter
 *   정합 — readonly model 식별자 + 단일 detect 메서드 + null/Error 정책 + Mode enum.
 *   향후 실 어댑터 (OpenCV/Tesseract/AWS Rekognition/Hive Moderation) 가 동일 인터페이스 구현 →
 *   라우트/auto-detect 통합 로직 무수정 재사용.
 *
 * ⚠️ 실 모델 호출은 토큰 발급 + 약관 + 호출 제한 별도 검증 필요.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터 (opencv-hough/tesseract-ocr/aws-rekognition/hive-moderation)
 *   는 인터페이스 + 호출 골격 (TODO 표식) 만 마련.
 */

/** 감지 모델 식별자 — WatermarkDetectionResult.model 컬럼 매핑. */
export type WatermarkModel =
  | 'mock'
  | 'opencv-hough'
  | 'tesseract-ocr'
  | 'aws-rekognition'
  | 'hive-moderation';

/** 어댑터 동작 모드 — env `WATERMARK_DETECTOR_MODE` 로 라우팅. */
export type WatermarkDetectorMode = 'mock' | 'live';

/**
 * 검출된 영역 — UI overlay 표시용 좌표 + 타입.
 *
 * 정합 규약:
 *   - x/y/width/height: 픽셀 좌표 (이미지 좌상단 origin). 어댑터별 절대값 또는 정규화 [0,1] 선택.
 *     본 인터페이스는 *절대 픽셀* 권장 (운영자 UI 가 원본 이미지 위에 직접 overlay).
 *   - type: 'TEXT' / 'LOGO' / 'STAMP' — 검출 카테고리.
 *   - text: OCR 결과 텍스트 (TEXT 타입 한정, 옵션).
 */
export interface DetectedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'TEXT' | 'LOGO' | 'STAMP';
  text?: string;
}

/**
 * 워터마크 감지 결과 단일.
 *
 * 정합 규약:
 *   - hasWatermark: boolean — 1+ 영역 감지 시 true.
 *   - confidence ∈ [0, 1] — 모델 신뢰도. 0.7+ 신뢰 가능, 0.3~0.7 운영자 재확인, < 0.3 노이즈.
 *     hasWatermark=false 시 confidence 는 "워터마크 *없음* 의 신뢰도" — 운영자가 confidence 낮으면 재검사.
 *   - detectedRegions: DetectedRegion[] — 빈 배열 가능 (hasWatermark=false 일 때 권장 빈 배열).
 *   - model: WatermarkModel — 어떤 모델이 검출했는지 추적 (감사 + 모델 교체 시 회귀 분석).
 */
export interface WatermarkDetectionResult {
  hasWatermark: boolean;
  confidence: number;
  detectedRegions: DetectedRegion[];
  model: WatermarkModel;
}

/**
 * 워터마크 감지 어댑터 인터페이스 — 이미지 URL → 감지 결과.
 *
 * 정합 규약:
 *   - readonly model — 어댑터 식별자 (Result.model 영속용).
 *   - detect: 단일 이미지 감지.
 *   - detectBatch: 배치 효율화 (외부 API rate-limit 회피).
 *
 * fail-safe: 외부 API 실패 시 throw — 호출자가 try/catch 후 hasWatermark=false + confidence=0
 *           안전한 fallback 반환 권장 (light 검수: 분쟁 위험 낮음으로 추정 X — 운영자 재확인 표식).
 */
export interface WatermarkDetector {
  readonly model: WatermarkModel;

  /**
   * 단일 이미지 워터마크 감지.
   *
   * @param imageUrl 이미지 URL (HTTPS 권장). data: URI 일부 어댑터 지원.
   * @returns 감지 결과 (hasWatermark / confidence / detectedRegions / model)
   */
  detect(imageUrl: string): Promise<WatermarkDetectionResult>;

  /**
   * 배치 감지 — 효율적 호출 (외부 API rate-limit 회피).
   *
   * @param imageUrls 이미지 URL 배열
   * @returns 감지 결과 배열 (입력 순서와 1:1 매칭, 실패 인덱스는 안전 fallback 또는 throw)
   */
  detectBatch(imageUrls: string[]): Promise<WatermarkDetectionResult[]>;
}
