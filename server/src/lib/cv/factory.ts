/**
 * CV 어댑터 Factory — env 분기 라우팅.
 *
 * **R16-4 (2026-05-24, 이준혁)** — 사용자 명세 작업 C: factory 분기 (env 토큰 있으면 CLIP, 없으면 mock).
 *
 * 정책 (사용자 명세):
 *   - `HF_API_TOKEN` 환경변수 있음 → ClipImageEmbeddingAdapter (실 호출, HuggingFace)
 *   - 없음 → MockImageEmbeddingAdapter (mock fallback, 결정적 sha256 벡터)
 *   - `CV_ADAPTER_MODE=live` 강제 + 토큰 없으면 fail-fast (env 설정 오류 조기 발견)
 *   - `CV_ADAPTER_MODE=mock` 강제 → 토큰 있어도 mock (테스트/개발 환경 안정성)
 *
 * 정합 패턴 (R11-4 WholesaleAdapter / R13-2 AdsSpyAdapter / R14-4 SaturationAdapter):
 *   - factory 단일 진입점 → 환경 분기 캡슐화.
 *   - 호출자(라우트/lib)는 어댑터 타입 미지 — 인터페이스만 사용.
 *   - 추가 어댑터 (fal.ai / Replicate / 자체 모델 서버) 도입 시 factory 만 수정.
 *
 * **자기합리화 회피**:
 *   "factory 없어도 라우트에서 직접 분기하면 됨" 차단 — 분기 로직이 라우트마다 중복되면 drift 발생.
 *   factory 캡슐화가 SSoT 정공법.
 */
import type { ImageEmbeddingAdapter } from './types.js';
import { MockImageEmbeddingAdapter } from './mock.js';
import { ClipImageEmbeddingAdapter } from './clip.js';

/**
 * factory 전용 mode 파서 — 'mock' / 'live' / 미설정 3 분기.
 *
 * mock.ts 의 getCvAdapterMode 는 미설정 → 'mock' default 라서 토큰 활성 분기 불가.
 * factory 는 미설정을 별도 처리 (토큰 존재로 활성 판단).
 */
function parseAdapterMode(): 'mock' | 'live' | 'unset' {
  const raw = process.env.CV_ADAPTER_MODE?.toLowerCase().trim();
  if (raw === 'mock') return 'mock';
  if (raw === 'live') return 'live';
  return 'unset';
}

/**
 * 현재 환경에 적합한 ImageEmbeddingAdapter 반환.
 *
 * 분기 흐름:
 *   1. CV_ADAPTER_MODE=live + HF_API_TOKEN 있음 → ClipImageEmbeddingAdapter
 *   2. CV_ADAPTER_MODE=live + HF_API_TOKEN 없음 → throw (fail-fast)
 *   3. CV_ADAPTER_MODE=mock (또는 미설정) → MockImageEmbeddingAdapter
 *   4. CV_ADAPTER_MODE 미설정 + HF_API_TOKEN 있음 → ClipImageEmbeddingAdapter (편의 활성)
 *
 * @param opts.modelType CLIP 모델 종류 (기본 clip-vit-b32 — 비용/속도 균형)
 * @returns ImageEmbeddingAdapter
 *
 * 자기합리화 회피: "토큰 있어도 운영자 의도 모르므로 mock 기본" 차단 — env 분기 신뢰가 정공법.
 *   토큰 발급은 의도적 작업 (HF 콘솔 접근 + 권한 부여) → 발급 자체가 활성화 의지 표명.
 *   단, CV_ADAPTER_MODE=mock 명시 시 강제 mock (테스트 환경 보호).
 */
export function getImageEmbeddingAdapter(opts?: {
  modelType?: 'clip-vit-b32' | 'clip-vit-l14';
}): ImageEmbeddingAdapter {
  const mode = parseAdapterMode();
  const token = process.env.HF_API_TOKEN;
  const hasToken = Boolean(token && token.trim().length > 0);
  const modelType = opts?.modelType ?? 'clip-vit-b32';

  // 1. mock 강제 — env 토큰 무관.
  if (mode === 'mock') {
    return new MockImageEmbeddingAdapter();
  }

  // 2. live 강제 + 토큰 없음 → fail-fast.
  if (mode === 'live' && !hasToken) {
    throw new Error(
      'CV_ADAPTER_MODE=live 이지만 HF_API_TOKEN 미설정 — ' +
        'https://huggingface.co/settings/tokens 에서 토큰 발급 후 env 설정 필요',
    );
  }

  // 3. 토큰 있음 → CLIP 어댑터 (mode 미설정 또는 live).
  if (hasToken) {
    return new ClipImageEmbeddingAdapter(modelType);
  }

  // 4. 그 외 (mode 미설정 + 토큰 없음) → mock fallback.
  return new MockImageEmbeddingAdapter();
}

/**
 * 어댑터 활성 모드 진단 — 운영자 health check 용.
 *
 * @returns 어댑터 mode / 모델 / 활성 사유
 */
export interface AdapterDiagnostic {
  mode: 'mock' | 'live';
  model: 'clip-vit-b32' | 'clip-vit-l14' | 'mock';
  reason: string;
  hasHfToken: boolean;
}

export function diagnoseAdapter(): AdapterDiagnostic {
  const mode = parseAdapterMode();
  const hasToken = Boolean(process.env.HF_API_TOKEN && process.env.HF_API_TOKEN.trim().length > 0);

  if (mode === 'mock') {
    return {
      mode: 'mock',
      model: 'mock',
      reason: 'CV_ADAPTER_MODE=mock 강제',
      hasHfToken: hasToken,
    };
  }

  if (mode === 'live' && !hasToken) {
    return {
      mode: 'mock',
      model: 'mock',
      reason: 'CV_ADAPTER_MODE=live 이지만 HF_API_TOKEN 미설정 — fail-safe mock fallback',
      hasHfToken: false,
    };
  }

  if (hasToken) {
    return {
      mode: 'live',
      model: 'clip-vit-b32',
      reason: 'HF_API_TOKEN 활성 → CLIP ViT-B/32',
      hasHfToken: true,
    };
  }

  return {
    mode: 'mock',
    model: 'mock',
    reason: 'CV_ADAPTER_MODE 미설정 + HF_API_TOKEN 미설정 → mock 기본',
    hasHfToken: false,
  };
}
