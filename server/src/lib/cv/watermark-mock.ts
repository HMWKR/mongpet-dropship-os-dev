/**
 * Mock 워터마크 감지 어댑터 — URL hash 기반 결정적 30% 감지 시뮬레이션.
 *
 * **R18-4 P2-6 (2026-05-24, 이준혁)** — 사용자 명세:
 *   "mock: 고정 시뮬레이션 (이미지 URL hash 기반 30% 감지)".
 *
 * 정책 (사용자 명세 그대로):
 *   - mockDetect: sha256(imageUrl) 의 첫 8 hex → [0,1) 정규화 → < 0.3 시 hasWatermark=true.
 *   - 결정성 보장 — 동일 URL → 동일 결과 (테스트 재현성).
 *   - 30% 비율 — cv-mock.ts / saturation-mock.ts 등 결정적 mock 정합 패턴 (4번째 적용).
 *
 * 워터마크 감지 시:
 *   - confidence ∈ [0.7, 0.95] — hash 기반 결정적 분포 (운영자 신뢰 임계 0.7+ 의 범위).
 *   - detectedRegions: 1~3 영역 결정적 생성 (text 'TEXT' 위주, 일부 LOGO/STAMP 혼합).
 *
 * 워터마크 미감지 시:
 *   - confidence ∈ [0.85, 0.99] — "워터마크 없음" 신뢰도 높음.
 *   - detectedRegions: 빈 배열.
 *
 * 자기합리화 회피:
 *   "Math.random() 으로 30% 시뮬레이션" 차단 — 결정성 손실. sha256 슬라이스 패턴이 정공법.
 *   "30% 정확 분포 단언 어려움" 차단 — 표본 100건 통계 단언 (20~40 사이 분포) 으로 검증.
 */
import crypto from 'node:crypto';
import type {
  DetectedRegion,
  WatermarkDetectionResult,
  WatermarkDetector,
  WatermarkDetectorMode,
  WatermarkModel,
} from './watermark-types.js';

/** 사용자 명세 — 30% 감지율. */
const MOCK_DETECTION_RATE = 0.3;

/** 검출 시 confidence 분포 — [0.7, 0.95]. */
const DETECTED_CONFIDENCE_MIN = 0.7;
const DETECTED_CONFIDENCE_RANGE = 0.25;

/** 미검출 시 confidence 분포 — [0.85, 0.99]. */
const UNDETECTED_CONFIDENCE_MIN = 0.85;
const UNDETECTED_CONFIDENCE_RANGE = 0.14;

/**
 * 결정적 [0, 1) 부동소수 — sha256(seed) 첫 N bytes 슬라이스.
 *
 * @param seed 시드 문자열 (imageUrl 또는 imageUrl + suffix)
 * @param offset hash bytes 오프셋 (멀티 시드 산출 시 충돌 회피)
 * @returns [0, 1) 결정적 부동소수
 */
function deterministicFloat(seed: string, offset: number = 0): number {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const slice = hash.readUInt32BE(offset % 28); // 28 = 32 - 4 (uint32 safe range)
  return slice / 0xffffffff;
}

/**
 * 결정적 정수 [min, max) — hash 기반.
 */
function deterministicInt(seed: string, offset: number, min: number, max: number): number {
  const f = deterministicFloat(seed, offset);
  return Math.floor(min + f * (max - min));
}

/**
 * 결정적 워터마크 영역 생성 — hash 슬라이스 기반.
 *
 * 1~3개 영역, 텍스트 위주 (도매처 © 표시), 일부 LOGO/STAMP.
 */
function mockGenerateRegions(seed: string): DetectedRegion[] {
  const count = deterministicInt(seed, 4, 1, 4); // 1~3
  const regions: DetectedRegion[] = [];

  for (let i = 0; i < count; i += 1) {
    const baseSeed = `${seed}:region:${i}`;
    const typeIdx = deterministicInt(baseSeed, 0, 0, 10);
    // 60% TEXT, 25% LOGO, 15% STAMP — 도매 이미지 실제 분포 시뮬레이션.
    const type: 'TEXT' | 'LOGO' | 'STAMP' = typeIdx < 6 ? 'TEXT' : typeIdx < 9 ? 'LOGO' : 'STAMP';

    const region: DetectedRegion = {
      x: deterministicInt(baseSeed, 4, 0, 800),
      y: deterministicInt(baseSeed, 8, 0, 600),
      width: deterministicInt(baseSeed, 12, 40, 200),
      height: deterministicInt(baseSeed, 16, 20, 60),
      type,
    };
    if (type === 'TEXT') {
      // 도매처 워터마크 텍스트 mock 후보.
      const texts = [
        '© 도매매 2026',
        '오너클랜 © OWNERCLAN',
        '본 이미지 무단 사용 금지',
        '® DOMEGGOOK',
        '저작권 보호',
      ];
      const tIdx = deterministicInt(baseSeed, 20, 0, texts.length);
      region.text = texts[tIdx]!;
    }
    regions.push(region);
  }

  return regions;
}

/**
 * Mock 워터마크 감지 — 결정적 30% 감지 시뮬레이션.
 *
 * @param imageUrl 시드 URL
 * @returns WatermarkDetectionResult (model='mock')
 *
 * 결정성: 동일 URL → 동일 결과 (sha256).
 * 분포: 표본 ≥100 시 hasWatermark=true 가 약 30% (20~40 사이) — 단위테스트 검증.
 */
export function mockDetectWatermark(imageUrl: string): WatermarkDetectionResult {
  const trimmed = imageUrl.trim();
  if (!trimmed) {
    // 빈 URL — 안전 fallback (감지 안 함, confidence 0).
    return {
      hasWatermark: false,
      confidence: 0,
      detectedRegions: [],
      model: 'mock',
    };
  }

  // 30% 감지 — hash 슬라이스 < 0.3.
  const detectionRoll = deterministicFloat(trimmed, 0);
  const hasWatermark = detectionRoll < MOCK_DETECTION_RATE;

  if (hasWatermark) {
    const confidence =
      DETECTED_CONFIDENCE_MIN + deterministicFloat(trimmed, 16) * DETECTED_CONFIDENCE_RANGE;
    return {
      hasWatermark: true,
      confidence: Math.round(confidence * 1000) / 1000,
      detectedRegions: mockGenerateRegions(trimmed),
      model: 'mock',
    };
  }

  // 미감지 — "워터마크 없음" 신뢰도 분포 + 빈 영역.
  const confidence =
    UNDETECTED_CONFIDENCE_MIN + deterministicFloat(trimmed, 20) * UNDETECTED_CONFIDENCE_RANGE;
  return {
    hasWatermark: false,
    confidence: Math.round(confidence * 1000) / 1000,
    detectedRegions: [],
    model: 'mock',
  };
}

/**
 * Mock 워터마크 감지 어댑터 클래스.
 *
 * detect/detectBatch 모두 결정적 — 동일 URL → 동일 결과.
 */
export class MockWatermarkDetector implements WatermarkDetector {
  readonly model: WatermarkModel = 'mock';

  async detect(imageUrl: string): Promise<WatermarkDetectionResult> {
    return mockDetectWatermark(imageUrl);
  }

  async detectBatch(imageUrls: string[]): Promise<WatermarkDetectionResult[]> {
    // 순차 처리 — mock 은 외부 호출 없어 동기적이지만 인터페이스 정합 위해 Promise.all.
    return Promise.all(imageUrls.map((url) => this.detect(url)));
  }
}

/**
 * 어댑터 mode 식별자 — env `WATERMARK_DETECTOR_MODE` 또는 호출자 명시.
 * 향후 PR 에서 'live' 모드 시 OpenCV / Tesseract / AWS Rekognition 어댑터 반환.
 */
export function getWatermarkDetectorMode(): WatermarkDetectorMode {
  const raw = (process.env.WATERMARK_DETECTOR_MODE ?? 'mock').toLowerCase().trim();
  return raw === 'live' ? 'live' : 'mock';
}
