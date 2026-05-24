/**
 * CLIP 이미지 임베딩 어댑터 — HuggingFace Inference API 실 호출.
 *
 * **R16-4 (2026-05-24, 이준혁)** — gap-analysis R15-2 "다음" 항목 CLIP 활성화.
 *   사용자 명세 (R16-4 작업 C): HF Inference API 토큰 발급 절차 명시 + factory 분기 + 실 호출 코드.
 *
 * 활성화 체크리스트 (한서윤 의제, 별 PR):
 *   1. HF_API_TOKEN 환경변수 발급 — https://huggingface.co/settings/tokens (read 권한 충분).
 *   2. 약관 검토 — 펫 의류 이미지의 임베딩 산출 + 영속 권리 명시 (HF Inference API ToS).
 *   3. 비용 계획 — HF Inference API ≈ $0.0006/이미지 (배치 100장 = $0.06).
 *      펫 의류 N=1,000 임베딩 = $0.60 (초기). 후속 신규 후보당 +N장 (이미지 갤러리당 3~10장 평균).
 *   4. rate-limit — HF free tier 1,000 req/h, 유료 plan 별도 quota. 배치 호출로 효율화.
 *   5. 응답 캐싱 — 동일 imageUrl 재요청 회피 (Redis 또는 DB 의 ImageEmbedding 본체).
 *   6. 차원 검증 — 응답 벡터 길이 == 512 (B/32) 또는 768 (L/14) 인지 단언.
 *   7. L2-normalize — 응답이 unit vector 일 수도/아닐 수도. 어댑터가 항상 normalize.
 *
 * **API 형식** (HuggingFace Inference API CLIP ViT-B/32):
 *   - POST https://api-inference.huggingface.co/models/openai/clip-vit-base-patch32
 *   - headers: { Authorization: 'Bearer <HF_API_TOKEN>', 'Content-Type': 'application/json' }
 *   - body: { inputs: imageUrl }
 *   - response: { image_embeds: [[0.123, -0.456, ...]] } (512차원)
 *
 * **factory 분기 (사용자 명세)**:
 *   - env `HF_API_TOKEN` 있음 → ClipImageEmbeddingAdapter (실 호출)
 *   - 없음 → MockImageEmbeddingAdapter (mock fallback)
 *   - `CV_ADAPTER_MODE=live` 강제 + 토큰 없으면 fail-fast (env 의도 검증)
 */
import type { EmbeddingModel, ImageEmbeddingAdapter } from './types.js';

/** HuggingFace Inference API endpoint — 모델별 경로 매핑. */
const HF_API_BASE = 'https://api-inference.huggingface.co/models';
const HF_MODEL_ENDPOINTS: Record<'clip-vit-b32' | 'clip-vit-l14', string> = {
  'clip-vit-b32': `${HF_API_BASE}/openai/clip-vit-base-patch32`,
  'clip-vit-l14': `${HF_API_BASE}/openai/clip-vit-large-patch14`,
};

/** 모델별 차원 — 응답 검증용. */
const EXPECTED_DIMS: Record<'clip-vit-b32' | 'clip-vit-l14', number> = {
  'clip-vit-b32': 512,
  'clip-vit-l14': 768,
};

/** API 호출 timeout (밀리초) — 외부 의존 무한 대기 차단. */
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * L2-normalize — 벡터를 unit length 로.
 *
 * cosine similarity == dot product 단순화. norm 0 인 경우 (이론상 불가) zero vector 반환.
 */
function l2Normalize(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

/**
 * HuggingFace Inference API CLIP 어댑터.
 *
 * 정합 규약:
 *   - 생성자에서 env 토큰 검증 — 미설정 시 즉시 throw (factory 가 mock fallback 분기 책임).
 *   - embed(url) → HTTPS POST → 512/768차원 벡터 L2-normalize → 반환.
 *   - 4xx/5xx/timeout/응답 형식 오류 → throw (호출자가 mock fallback 또는 재시도).
 *   - embedBatch 는 HF API 의 batch 입력 지원 활용 — 단일 호출에 다중 URL.
 *
 * **자기합리화 회피**: "HF 응답이 unit vector 일 수도 있어서 normalize 생략" 차단 —
 *   응답 형식 변경 가능성 + 모델별 차이 → 어댑터가 *항상* normalize 가 정공법.
 */
export class ClipImageEmbeddingAdapter implements ImageEmbeddingAdapter {
  readonly model: EmbeddingModel;
  private readonly apiToken: string;
  private readonly endpoint: string;
  private readonly expectedDim: number;
  private readonly timeoutMs: number;

  constructor(
    modelType: 'clip-vit-b32' | 'clip-vit-l14' = 'clip-vit-b32',
    opts?: { apiToken?: string; timeoutMs?: number },
  ) {
    this.model = modelType;
    this.endpoint = HF_MODEL_ENDPOINTS[modelType];
    this.expectedDim = EXPECTED_DIMS[modelType];
    this.timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    // env 토큰 검증 — 명시 주입 우선, 없으면 process.env.
    const token = opts?.apiToken ?? process.env.HF_API_TOKEN;
    if (!token || token.trim().length === 0) {
      throw new Error(
        'HF_API_TOKEN 미설정 — CLIP 어댑터 활성 불가. ' +
          'https://huggingface.co/settings/tokens 에서 read 토큰 발급 후 env 설정 필요.',
      );
    }
    this.apiToken = token;
  }

  /**
   * 단일 이미지 URL → 임베딩 벡터.
   *
   * 정합 규약:
   *   - imageUrl 은 HF API 가 접근 가능한 공개 URL이어야 함 (HTTPS 권장).
   *   - data: URI 는 HF 가 base64 입력으로 처리 가능 (의제 — 별 PR 활성화).
   *   - 응답 형식 { image_embeds: [[...]] } 가정. 다른 형식 오면 throw.
   */
  async embed(imageUrl: string): Promise<number[]> {
    const trimmed = imageUrl.trim();
    if (!trimmed) {
      throw new Error('빈 imageUrl — CLIP embed 호출 불가');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ inputs: trimmed }),
        signal: controller.signal,
      });
    } catch (err) {
      // AbortError 또는 네트워크 에러 — 모두 throw (mock fallback 은 호출자 책임).
      throw new Error(
        `CLIP API 호출 실패: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      // 4xx (인증/요청 오류) + 5xx (서버 오류) 통합 throw — 호출자가 fallback 또는 재시도.
      // 응답 body 일부를 메시지에 포함 (디버깅용, 단 PII 노출 회피 — token 은 다른 헤더라 안전).
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `CLIP API 실패: ${response.status} ${response.statusText} ${errorText.slice(0, 200)}`,
      );
    }

    const json = (await response.json()) as unknown;
    const vector = this.extractEmbedding(json);
    return l2Normalize(vector);
  }

  /**
   * 배치 이미지 임베딩 — HF API 의 다중 입력 지원 활용.
   *
   * 응답 형식: { image_embeds: [[...], [...], ...] } 또는 그냥 `[[...], ...]`.
   * 입력 순서와 1:1 매칭 가정.
   *
   * 자기합리화 회피: "for-loop 단일 호출 반복" 차단 — N장 = N번 호출은 rate-limit 폭발.
   *   배치 호출이 정공법 (cost/latency 모두 효율).
   */
  async embedBatch(imageUrls: string[]): Promise<number[][]> {
    if (imageUrls.length === 0) return [];
    const trimmed = imageUrls.map((u) => u.trim()).filter((u) => u.length > 0);
    if (trimmed.length === 0) return [];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ inputs: trimmed }),
        signal: controller.signal,
      });
    } catch (err) {
      throw new Error(
        `CLIP API 배치 호출 실패: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `CLIP API 배치 실패: ${response.status} ${response.statusText} ${errorText.slice(0, 200)}`,
      );
    }

    const json = (await response.json()) as unknown;
    const vectors = this.extractEmbeddingBatch(json, trimmed.length);
    return vectors.map((v) => l2Normalize(v));
  }

  /**
   * 응답 JSON → 단일 벡터 추출 + 차원 검증.
   *
   * 응답 형식 우선순위:
   *   ① { image_embeds: [[...]] } (HF 표준 응답)
   *   ② [[...]] (배열 직접)
   *   ③ [...] (단일 차원 — 일부 변형)
   */
  private extractEmbedding(json: unknown): number[] {
    const j = json as { image_embeds?: unknown };
    let candidate: unknown;
    if (j.image_embeds !== undefined) {
      candidate = j.image_embeds;
    } else {
      candidate = json;
    }

    // 2D 배열 ([[...]]) 의 첫 번째 요소.
    if (Array.isArray(candidate) && Array.isArray(candidate[0])) {
      candidate = candidate[0];
    }

    if (!Array.isArray(candidate)) {
      throw new Error('CLIP API 응답 형식 오류 — 벡터 배열 아님');
    }
    const vec = candidate.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (vec.length !== this.expectedDim) {
      throw new Error(
        `CLIP 벡터 차원 불일치: expected ${this.expectedDim}, got ${vec.length} (model=${this.model})`,
      );
    }
    return vec;
  }

  /**
   * 응답 JSON → 다중 벡터 추출 + 입력 수 일치 검증.
   */
  private extractEmbeddingBatch(json: unknown, expectedCount: number): number[][] {
    const j = json as { image_embeds?: unknown };
    // R18-3 (송민호, 2026-05-24) — CLIP-PREFER-CONST-CV lint 결함 해소.
    //   본 변수는 삼항 평가 후 재할당 없음 → const 가 정합 (let → const).
    const candidate: unknown = j.image_embeds !== undefined ? j.image_embeds : json;

    if (!Array.isArray(candidate)) {
      throw new Error('CLIP API 배치 응답 형식 오류 — 배열 아님');
    }

    const vectors: number[][] = [];
    for (const item of candidate) {
      if (!Array.isArray(item)) {
        throw new Error('CLIP API 배치 응답 형식 오류 — 내부 항목이 배열 아님');
      }
      const vec = item.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (vec.length !== this.expectedDim) {
        throw new Error(
          `CLIP 배치 벡터 차원 불일치: expected ${this.expectedDim}, got ${vec.length}`,
        );
      }
      vectors.push(vec);
    }

    if (vectors.length !== expectedCount) {
      throw new Error(
        `CLIP 배치 응답 개수 불일치: expected ${expectedCount}, got ${vectors.length}`,
      );
    }
    return vectors;
  }
}
