/**
 * 워터마크 감지 어댑터 Factory — env 분기 라우팅.
 *
 * **R18-4 P2-6 (2026-05-24, 이준혁)** — 사용자 명세:
 *   "WATERMARK_DETECTION_ENABLED=true 시 후보 자동 검사".
 *
 * 정책:
 *   - `WATERMARK_DETECTOR_MODE=live` 명시 + 토큰/엔드포인트 설정 → 실 어댑터 (OpenCV/Tesseract/AWS/Hive).
 *   - 미설정 또는 'mock' → MockWatermarkDetector (결정적 30% 감지).
 *   - 'live' + 토큰 없음 → throw (fail-fast, env 설정 오류 조기 발견).
 *
 * `isWatermarkDetectionEnabled` — 자동 검사 활성화 분기:
 *   - sourcing.ts 의 createCandidateFromProduct 가 본 함수로 활성 여부 판단.
 *   - 기본값 false (env 미설정) — 회귀 안전. 'true' 정확 매칭만 활성 (cv/auto-index.ts 패턴 정합).
 *
 * 정합 패턴 (R16-4 CV factory / R11-4 WholesaleAdapter / R13-2 AdsSpyAdapter):
 *   - factory 단일 진입점 → 환경 분기 캡슐화.
 *   - 호출자(라우트/sourcing.ts) 는 어댑터 타입 미지 — 인터페이스만 사용.
 *
 * **자기합리화 회피**:
 *   "env 검증 미흡해도 mock 만 동작하니 OK" 차단 — live 분기 골격 부재는 향후 PR 통합 어려움.
 *   미리 분기 구조 마련 + 토큰 부재 시 fail-fast 가 정공법 (R16-4 CV factory 정합).
 */
import type { WatermarkDetector, WatermarkDetectorMode } from './watermark-types.js';
import { MockWatermarkDetector } from './watermark-mock.js';

/**
 * ENV `WATERMARK_DETECTION_ENABLED=true` 활성 여부.
 *
 * 정확히 'true' 문자열만 활성 — 'false'/'1'/'yes' 등은 비활성 (오인 회피).
 * cv/auto-index.ts `isAutoIndexEnabled` 패턴 정합.
 */
export function isWatermarkDetectionEnabled(): boolean {
  return process.env.WATERMARK_DETECTION_ENABLED === 'true';
}

/**
 * factory 전용 mode 파서 — 'mock' / 'live' / 미설정 3 분기.
 *
 * cv/mock.ts 의 getCvAdapterMode 는 미설정 → 'mock' default 라서 외부 토큰 활성 분기 불가.
 * factory 는 미설정을 별도 처리 (live 명시 시에만 실 어댑터).
 */
function parseDetectorMode(): 'mock' | 'live' | 'unset' {
  const raw = process.env.WATERMARK_DETECTOR_MODE?.toLowerCase().trim();
  if (raw === 'mock') return 'mock';
  if (raw === 'live') return 'live';
  return 'unset';
}

/**
 * 현재 환경에 적합한 WatermarkDetector 반환.
 *
 * 분기 흐름:
 *   1. WATERMARK_DETECTOR_MODE=mock → MockWatermarkDetector (강제 mock, 테스트 안정성).
 *   2. WATERMARK_DETECTOR_MODE=live + 외부 API 토큰/엔드포인트 없음 → throw (fail-fast).
 *   3. WATERMARK_DETECTOR_MODE=live + 토큰 있음 → 실 어댑터 (향후 PR — 본 PR 은 throw 보류 + mock fallback).
 *   4. 미설정 → MockWatermarkDetector (기본 mock — 회귀 안전).
 *
 * @returns WatermarkDetector
 *
 * 자기합리화 회피: "live 어댑터 골격 부재라 분기 무의미" 차단 — 분기 골격이 SSoT.
 *   향후 PR 에서 분기 흐름 3 만 실 어댑터 (HiveWatermarkDetector 등) 교체하면 호출자 변경 0.
 */
export function getWatermarkDetector(): WatermarkDetector {
  const mode = parseDetectorMode();

  // 1. mock 강제 또는 미설정 → mock.
  if (mode === 'mock' || mode === 'unset') {
    return new MockWatermarkDetector();
  }

  // 2. live 강제 — 본 PR 은 실 어댑터 미구현 → fail-fast.
  //    향후 PR: HF_API_TOKEN / HIVE_API_KEY / AWS_REGION 등 토큰 분기 후 실 어댑터 반환.
  //    fail-fast 가 silent mock fallback 보다 정공법 — 운영자가 env=live 설정 시 실 어댑터 기대.
  throw new Error(
    'WATERMARK_DETECTOR_MODE=live 어댑터는 본 PR 미구현 — ' +
      'OpenCV/Tesseract/AWS Rekognition/Hive Moderation 어댑터 통합 후 활성화',
  );
}

/**
 * 어댑터 활성 모드 진단 — 운영자 health check 용 (CV factory diagnoseAdapter 정합).
 */
export interface WatermarkDetectorDiagnostic {
  mode: WatermarkDetectorMode;
  model: string;
  reason: string;
  enabled: boolean;
}

export function diagnoseWatermarkDetector(): WatermarkDetectorDiagnostic {
  const mode = parseDetectorMode();
  const enabled = isWatermarkDetectionEnabled();

  if (mode === 'mock' || mode === 'unset') {
    return {
      mode: 'mock',
      model: 'mock',
      reason:
        mode === 'mock'
          ? 'WATERMARK_DETECTOR_MODE=mock 강제'
          : 'WATERMARK_DETECTOR_MODE 미설정 → mock 기본',
      enabled,
    };
  }

  // mode === 'live' — 본 PR 미구현.
  return {
    mode: 'live',
    model: 'unimplemented',
    reason: 'WATERMARK_DETECTOR_MODE=live 어댑터는 본 PR 미구현 (live 호출 시 throw)',
    enabled,
  };
}
