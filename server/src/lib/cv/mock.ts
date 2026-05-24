/**
 * Mock CV 어댑터 — URL 해시 기반 결정적 임베딩 + in-memory cosine similarity 검색.
 *
 * **R13-3 NEW-7 (2026-05-24, 이준혁)** — gap-analysis NEW-7 P1.
 *
 * 정책 (사용자 명세):
 *   - mockEmbed: URL hash 기반 결정적 512차원 벡터 (sha256 → 64바이트 stream → 8개 32비트 슬라이스 반복).
 *                테스트 재현성 (동일 URL → 동일 벡터) 보장.
 *   - mockSearch: workspace 의 ImageEmbedding 전수 cosine similarity 계산 (in-memory, N<1,000 기준).
 *   - 펫 의류 카테고리 일치 시 similarity +0.2 보정 (현실성 — 동일 카테고리 매치가 노이즈 매치보다 우선).
 *
 * ⚠️ 모든 결과는 `model: 'mock'` 으로 태깅. 실제 CLIP 임베딩으로 오인 금지 (금지사항 #5 정합).
 *
 * **결정적 벡터 생성 원리**:
 *   1. sha256(imageUrl) = 64 hex chars = 32 bytes
 *   2. 32 bytes 를 8개 4바이트(uint32) 슬라이스로 분해.
 *   3. 각 uint32 / 0xFFFFFFFF → [0, 1) 부동소수 → -0.5 → [-0.5, 0.5).
 *   4. 위 8개 값을 64회 반복 + 위치별 sin/cos 변조 → 512차원.
 *   5. L2-normalize → 단위 벡터 (cosine == dot product).
 */
import crypto from 'node:crypto';
import type {
  CvAdapterMode,
  EmbeddingModel,
  ImageEmbeddingAdapter,
  ImageSearchService,
  SearchInput,
  SearchResult,
} from './types.js';

/** CLIP ViT-B/32 차원 — mock 도 동일 차원으로 출발 (호환성). */
const MOCK_EMBEDDING_DIM = 512;

/**
 * 결정적 부동소수 벡터 생성 — sha256 기반.
 *
 * @param seed 시드 문자열 (보통 imageUrl)
 * @returns L2-normalized 512차원 단위 벡터
 *
 * 결정성 보장: 동일 seed → 동일 벡터 (sha256 결정적).
 * 차원: MOCK_EMBEDDING_DIM (512) — CLIP ViT-B/32 정합.
 */
export function mockEmbed(seed: string): number[] {
  // sha256 = 32 bytes hex 64 chars.
  const hash = crypto.createHash('sha256').update(seed).digest();

  // 32 bytes → 8개 uint32 슬라이스. 각 슬라이스를 [-0.5, 0.5) 정규화.
  const base: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const slice = hash.readUInt32BE(i * 4);
    base.push(slice / 0xffffffff - 0.5);
  }

  // 512 차원 채움 — 8개 base 값을 64회 반복 + 위치별 sin/cos 변조 (벡터 다양성 확보).
  const vec: number[] = [];
  for (let i = 0; i < MOCK_EMBEDDING_DIM; i += 1) {
    const baseValue = base[i % 8]!;
    // 위치별 위상 변조 — 각 차원이 결정적이지만 다른 값 갖도록.
    const modulation = Math.sin((i * Math.PI) / 32) * 0.1 + Math.cos((i * Math.PI) / 16) * 0.1;
    vec.push(baseValue + modulation);
  }

  // L2-normalize → 단위 벡터 (cosine == dot product).
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) {
    // 이론상 불가 (sin/cos 변조로 0 벡터 불가) — fail-safe.
    return new Array(MOCK_EMBEDDING_DIM).fill(0);
  }
  return vec.map((v) => v / norm);
}

/**
 * Cosine similarity — 두 단위 벡터의 dot product.
 *
 * @param a 단위 벡터 (L2-norm = 1)
 * @param b 단위 벡터 (L2-norm = 1)
 * @returns [-1, 1] 범위. 1 = 동일 방향, 0 = 직교, -1 = 반대.
 *
 * 정합 규약: 차원 불일치 시 0 반환 (silent fail — 호출자가 같은 모델 일관성 책임).
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i]! * b[i]!;
  }
  // 단위 벡터 가정 — 정규화 생략. 입력이 non-unit 이면 호출자 책임.
  // 안전 clamp: 부동소수 오차로 1.0000001 같은 값 방지.
  return Math.max(-1, Math.min(1, dot));
}

/**
 * Mock 이미지 임베딩 어댑터.
 *
 * embed/embedBatch 모두 결정적 — 동일 URL → 동일 벡터.
 */
export class MockImageEmbeddingAdapter implements ImageEmbeddingAdapter {
  readonly model: EmbeddingModel = 'mock';

  async embed(imageUrl: string): Promise<number[]> {
    const trimmed = imageUrl.trim();
    if (!trimmed) {
      // 빈 URL → 영벡터 (cosine 0). fail-safe.
      return new Array(MOCK_EMBEDDING_DIM).fill(0);
    }
    return mockEmbed(trimmed);
  }

  async embedBatch(imageUrls: string[]): Promise<number[][]> {
    // 순차 처리 — mock 은 외부 호출 없어 동기적이지만 인터페이스 정합 위해 Promise.all.
    return Promise.all(imageUrls.map((url) => this.embed(url)));
  }
}

/**
 * 임베딩 후보 (in-memory search 인풋) — Prisma `ImageEmbedding` 행을 normalize.
 *
 * 라우트 핸들러가 prisma.imageEmbedding.findMany() 후 본 형태로 변환하여 MockImageSearchService.search 호출.
 */
export interface EmbeddingRow {
  targetType: 'candidate' | 'external_ad' | 'market_match';
  targetId: string;
  imageUrl: string;
  embedding: readonly number[];
  /** 옵션 — 카테고리 일치 보정용. SearchInput.scope === 'all' 일 때 정확도 향상. */
  categoryPath?: readonly string[];
  /** 옵션 — UI 표시용 메타 (제목/제조사/광고주명 등). */
  metadata?: Record<string, unknown>;
}

/**
 * 펫 의류 카테고리 일치 보정 — 동일 카테고리 매치가 노이즈보다 우선되도록.
 *
 * 사용자 명세 (R13-3): "펫 의류 카테고리 일치 시 similarity +0.2 보정 (현실성)".
 *
 * 구현 정책:
 *   - 양쪽 categoryPath 모두 비어있지 않고 첫 요소(top-level 카테고리) 일치 → +0.2 보정.
 *   - 보정 후 clamp [0, 1] (1 초과 방지).
 *   - 한쪽이라도 비어있으면 보정 0 (silent CLEAR 회피).
 */
export function applyCategoryBoost(
  base: number,
  seedCategory: readonly string[] | undefined,
  candidateCategory: readonly string[] | undefined,
): number {
  if (!seedCategory || !candidateCategory) return base;
  if (seedCategory.length === 0 || candidateCategory.length === 0) return base;
  // 대소문자 무관 비교 — top-level 카테고리만 (예: 'DOG', 'CAT').
  const a = seedCategory[0]!.toUpperCase();
  const b = candidateCategory[0]!.toUpperCase();
  if (a === b) {
    return Math.min(1, base + 0.2);
  }
  return base;
}

/**
 * Mock Magic Search 서비스 — in-memory cosine similarity 계산.
 *
 * 사용 패턴 (라우트 핸들러):
 *   ```typescript
 *   const rows = await prisma.imageEmbedding.findMany({ where: { workspaceId } });
 *   const service = new MockImageSearchService(new MockImageEmbeddingAdapter(), rows);
 *   const results = await service.search({ imageUrl, topK: 10, threshold: 0.7 });
 *   ```
 *
 * 정합 규약:
 *   - workspace 격리는 호출자(라우트) 책임 — service 는 주어진 rows 내에서만 검색.
 *   - N < 1,000 까지는 in-memory 충분 (cosine 512차원 × 1,000 = 0.5M 곱셈, < 5ms).
 *   - 그 이상 N 은 pgvector 마이그레이션 권장 (`docs/integration/image-magic-search.md`).
 */
export class MockImageSearchService implements ImageSearchService {
  constructor(
    private readonly adapter: ImageEmbeddingAdapter,
    private readonly rows: readonly EmbeddingRow[],
    /** 시드 이미지의 카테고리 — categoryBoost 적용용 (옵션). */
    private readonly seedCategory?: readonly string[],
  ) {}

  async search(input: SearchInput): Promise<SearchResult[]> {
    const { imageUrl, imageBuffer, topK = 10, threshold = 0.7, scope = 'all' } = input;

    // 입력 검증 — XOR (둘 다 null 도 둘 다 set 도 invalid).
    if (!imageUrl && !imageBuffer) {
      // fail-safe: 빈 결과 반환 (라우트 단의 validation 에서 미리 차단되어야 정상 경로).
      return [];
    }
    if (imageUrl && imageBuffer) {
      // 둘 다 제공 시 imageUrl 우선 — mock 은 imageBuffer 처리 안 함.
    }

    // Mock 은 imageBuffer 미지원 — URL seed 가 없으면 buffer 의 sha256 을 URL 처럼 사용.
    let seedKey: string;
    if (imageUrl) {
      seedKey = imageUrl;
    } else if (imageBuffer) {
      seedKey = `buffer:${crypto.createHash('sha256').update(imageBuffer).digest('hex')}`;
    } else {
      return [];
    }

    const seedVector = await this.adapter.embed(seedKey);

    // scope 필터 — 'all' 이면 모든 행, 단일 타입 지정 시 매칭만.
    const filteredRows = this.rows.filter((row) => {
      if (scope === 'all') return true;
      if (scope === 'candidates') return row.targetType === 'candidate';
      if (scope === 'ads') return row.targetType === 'external_ad';
      if (scope === 'market_matches') return row.targetType === 'market_match';
      return false;
    });

    // 각 행 cosine + 카테고리 보정 → SearchResult 후보.
    const candidates: SearchResult[] = [];
    for (const row of filteredRows) {
      const baseCos = cosineSimilarity(seedVector, row.embedding);
      // Mock 은 [-1, 1] cosine 을 [0, 1] 로 매핑 (0 미만은 0 — 유사도 음수는 UI 의미 X).
      const normalized = Math.max(0, baseCos);
      const boosted = applyCategoryBoost(normalized, this.seedCategory, row.categoryPath);
      if (boosted >= threshold) {
        candidates.push({
          targetType: row.targetType,
          targetId: row.targetId,
          imageUrl: row.imageUrl,
          similarity: Math.round(boosted * 1000) / 1000, // 소수점 3자리
          metadata: row.metadata,
        });
      }
    }

    // similarity DESC 정렬 + topK 자르기.
    candidates.sort((a, b) => b.similarity - a.similarity);
    return candidates.slice(0, topK);
  }
}

/**
 * 어댑터 mode 식별자 — env `CV_ADAPTER_MODE` 또는 호출자 명시.
 * 향후 factory PR 에서 'live' 모드 시 ClipImageEmbeddingAdapter 반환.
 */
export function getCvAdapterMode(): CvAdapterMode {
  const raw = (process.env.CV_ADAPTER_MODE ?? 'mock').toLowerCase().trim();
  return raw === 'live' ? 'live' : 'mock';
}
