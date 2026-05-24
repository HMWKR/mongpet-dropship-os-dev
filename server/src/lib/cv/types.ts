/**
 * CV (Computer Vision) 어댑터 공용 타입 — 이미지 임베딩 + Magic Search 인터페이스 SSoT.
 *
 * **R13-3 NEW-7 (2026-05-24, 이준혁)** — gap-analysis R12-Research NEW-7 P1 "이미지 Magic Search".
 *
 * 본 파일은 어댑터 구현 분리(mock/clip-vit-b32/clip-vit-l14)에 앞서 데이터 모델 SSoT.
 * 다른 어댑터(예: HF Inference API · fal.ai · Replicate · 자체 모델 서버)도 본 인터페이스 그대로 구현.
 *
 * 펫 의류 도메인 적용:
 *   - 운영자가 도매매에서 본 후드 이미지 → ImageEmbeddingAdapter.embed(imageUrl) → 512차원 벡터.
 *   - 워크스페이스에 이미 임베딩된 후보·광고·시장매치 벡터들과 cosine similarity 매칭.
 *   - 동일 도매상품 cross-platform 탐지 + 광고 spy 이미지 매칭 → 협상력 +10%.
 *
 * ⚠️ 실 모델(CLIP) 호출은 토큰 발급 + 약관 + 호출 제한 별도 검증 필요.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터(clip-vit-b32/l14)는 인터페이스 + 호출 골격(TODO 표식)만 마련.
 */

/** 임베딩 모델 식별자 — ImageEmbedding.model 컬럼 매핑. */
export type EmbeddingModel = 'clip-vit-b32' | 'clip-vit-l14' | 'mock';

/** 어댑터 동작 모드 — env `CV_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type CvAdapterMode = 'mock' | 'live';

/**
 * 이미지 임베딩 어댑터 인터페이스 — URL → 벡터.
 *
 * 정합 규약:
 *   - 반환 벡터 길이는 모델별 고정 (clip-vit-b32 = 512, clip-vit-l14 = 768).
 *     호출자가 모델 식별자로 차원 사전 인지 가능 (수동 검증) — interface 차원에서는 강제 X.
 *   - L2-normalized 권장 (cosine similarity 단순화 — dot product 가 cosine 과 같음).
 *   - 모든 어댑터는 throw 대신 빈 배열/null 반환 또는 명시적 Error throw — 호출자가 분기.
 */
export interface ImageEmbeddingAdapter {
  readonly model: EmbeddingModel;

  /**
   * 단일 이미지 URL → 임베딩 벡터.
   *
   * @param imageUrl 이미지 URL (HTTPS 권장). data: URI 도 일부 어댑터 지원.
   * @returns 부동소수 벡터 (모델별 차원 — 512 or 768)
   *
   * fail-safe: 외부 API 실패 시 throw — 호출자가 try/catch 후 빈 배열 반환 권장.
   *           본 인터페이스는 throw 정책을 강제하지 않음(어댑터 구현체 자유).
   */
  embed(imageUrl: string): Promise<number[]>;

  /**
   * 배치 이미지 임베딩 — 효율적 호출 (외부 API rate-limit 회피).
   *
   * @param imageUrls 이미지 URL 배열
   * @returns 벡터 배열 (입력 순서와 1:1 매칭, 실패 인덱스는 빈 배열 또는 throw)
   */
  embedBatch(imageUrls: string[]): Promise<number[][]>;
}

/**
 * Magic Search 입력 — 이미지 → 유사 대상 검색.
 *
 * 정합 규약:
 *   - imageUrl XOR imageBuffer 중 하나는 반드시 — 둘 다 null 이면 어댑터가 throw.
 *   - imageBuffer 제공 시 어댑터가 임시 업로드 또는 직접 추론.
 *   - topK 미설정 → default 10. threshold 미설정 → default 0.7 (강한 유사도만).
 *   - scope 미설정 → 'all' (workspace 전 임베딩 대상).
 */
export interface SearchInput {
  /** 검색 시드 이미지 URL (외부 접근 가능 HTTPS 권장). */
  imageUrl?: string;
  /** 검색 시드 이미지 바이너리 (multipart 업로드). imageUrl 과 XOR. */
  imageBuffer?: Buffer;
  /** 반환 상위 N개. default 10. */
  topK?: number;
  /** 최소 유사도 임계. [0, 1] 범위. default 0.7. */
  threshold?: number;
  /** 검색 범위 — 'all' 또는 단일 타입. default 'all'. */
  scope?: 'candidates' | 'ads' | 'market_matches' | 'all';
}

/**
 * Magic Search 결과 단일 행.
 *
 * 정합 규약:
 *   - similarity ∈ [0, 1] (1 = 완전 동일 이미지, 실 CLIP 은 0.95+ 가 동일).
 *   - similarity DESC 정렬 권장 (가장 유사한 매치 우선).
 *   - metadata 는 어댑터·target 별 자유 (예: candidate 의 경우 product.title / pricing, ad 의 경우 advertiserName).
 */
export interface SearchResult {
  /** 대상 타입 — ImageEmbedding.targetType 그대로 매핑. */
  targetType: 'candidate' | 'external_ad' | 'market_match';
  /** 대상 ID (UUID). */
  targetId: string;
  /** 매칭된 이미지 URL — 운영자 UI 표시 + 클릭 가능. */
  imageUrl: string;
  /** cosine similarity [0, 1] — 1 에 가까울수록 동일 이미지. */
  similarity: number;
  /** 어댑터 자유 메타 (대상 타입별 핵심 정보 요약). */
  metadata?: Record<string, unknown>;
}

/**
 * Magic Search 서비스 인터페이스 — 이미지 입력 → 유사 후보 N개.
 *
 * 사용 패턴:
 *   ```typescript
 *   const service: ImageSearchService = getImageSearchService();
 *   const results = await service.search({ imageUrl: '...', topK: 10, threshold: 0.7 });
 *   ```
 *
 * 정합 규약:
 *   - workspace 격리는 서비스 구현체 책임 (SEC-01).
 *   - throw 안 함. 외부 어댑터 실패는 빈 배열 반환 (fail-safe).
 *   - topK 보다 결과 적을 수 있음 (threshold 필터 후 부족 시).
 */
export interface ImageSearchService {
  /**
   * 이미지 → 유사 대상 N개 검색.
   *
   * @param input 검색 입력 (imageUrl 또는 imageBuffer 필수)
   * @returns SearchResult 배열 (similarity DESC 정렬, threshold 통과만)
   */
  search(input: SearchInput): Promise<SearchResult[]>;
}
