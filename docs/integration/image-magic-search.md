# 이미지 Magic Search 설계 문서

> **R13-3 NEW-7 (2026-05-24, 이준혁)** — gap-analysis R12-Research NEW-7 P1.
> 벤치마크: Minea (역이미지 광고 spy) · ImageVerifier (CLIP 동일 상품 매칭).
> 펫 의류 특화: 도매매↔오너클랜 cross-platform 동일 상품 매칭 + 광고 spy 이미지 매칭 → 협상력 +10%.

## 1. 데이터 흐름

```
[운영자 UI]
   ↓ 이미지 업로드 또는 URL 입력
[POST /api/admin/image-search]
   ↓ seed 이미지 → ImageEmbeddingAdapter.embed() → 512차원 벡터
[ImageSearchService.search]
   ↓ workspace 의 ImageEmbedding 전수 fetch (scope 필터)
   ↓ in-memory cosine similarity 계산 (또는 별 PR pgvector SQL)
   ↓ 카테고리 일치 보정 +0.2 (펫 의류 도메인 가중)
   ↓ topK + threshold 필터 + DESC 정렬
[SearchResult[]]
   ↓ targetType / targetId / imageUrl / similarity / metadata
[운영자 UI 렌더]
   ↓ 도매매 후보 / 광고 spy / 시장 매치 그리드 표시
```

### 인덱싱 흐름 (운영자가 후보 추가 시)

```
[승인된 후보 또는 신규 SourcingRun 후보]
   ↓ POST /api/admin/image-search/index-candidate/:id
[Candidate.product.imageUrls 전수 추출]
   ↓ ImageEmbeddingAdapter.embedBatch()
[N×512 벡터]
   ↓ ImageEmbedding upsert (workspace_id, target_type, target_id, image_url)
[DB 영속]
```

전수 인덱싱 (OWNER only): `POST /api/admin/image-search/index-all-candidates` — workspace 의 모든 후보를 한 번에 인덱싱. 본 PR 은 동기 처리 (mock 어댑터 빠름), 별 PR 은 BullMQ 워커로 분리.

---

## 2. pgvector 활성화 절차 (별 PR 의제)

### 2-A. Supabase 호환성 확인

Supabase Free/Pro 플랜 모두 `pgvector` 지원 (2024+ 기본 활성화 가능). 다만 *수동 활성화 필요*:

1. Supabase 대시보드 → Database → **Extensions** → `vector` 검색 → Enable.
2. 또는 SQL:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```

> 본 마이그레이션(`20260524180000_image_embeddings_magic_search/migration.sql`)은 JSONB Float[] 으로 출발하므로 pgvector 미활성 환경에서도 안전. 활성화는 *후속 별 PR*.

### 2-B. JSONB → vector(512) 마이그레이션

```sql
-- 1단계: 컬럼 타입 변환 (in-place — 데이터 보존).
ALTER TABLE image_embeddings
  ALTER COLUMN embedding TYPE vector(512)
  USING embedding::text::vector;

-- 2단계: cosine similarity 인덱스 (ivfflat — 근사 NN).
CREATE INDEX IF NOT EXISTS image_embeddings_embedding_idx
  ON image_embeddings
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- lists 파라미터:
--   - N=1,000  → lists = 30
--   - N=10,000 → lists = 100 (default 권장)
--   - N=100,000+ → lists = sqrt(N) (Postgres 공식 권장)
```

### 2-C. ImageSearchService 전환

본 PR 의 `MockImageSearchService` 는 in-memory cosine. 별 PR 에서 `PgVectorImageSearchService` 신설:

```typescript
// 별 PR 의 의제 인터페이스 (현 PR 미구현)
async search(input: SearchInput): Promise<SearchResult[]> {
  const seedVec = await this.adapter.embed(input.imageUrl!);
  // pgvector 의 <=> 연산자(cosine distance) 사용 — distance ASC = similarity DESC.
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT id, target_type, target_id, image_url, 1 - (embedding <=> ${seedVec}::vector) AS similarity
    FROM image_embeddings
    WHERE workspace_id = ${workspaceId}::uuid
      AND ($scope = 'all' OR target_type = ${dbScope})
    ORDER BY embedding <=> ${seedVec}::vector
    LIMIT ${topK}
  `;
  return rows.filter(r => r.similarity >= threshold);
}
```

호출자(라우트)는 인터페이스 변경 0 — service 의 swap 만으로 전환.

---

## 3. 모델 선택 (CLIP B/32 vs L/14 vs Multilingual)

| 모델 | 차원 | 정확도 | 비용 | 권장 시나리오 |
|---|---|---|---|---|
| **CLIP ViT-B/32** | 512 | 표준 | 저 | MVP — 펫 의류 1차 매칭. 빠른 응답·낮은 비용. |
| **CLIP ViT-L/14** | 768 | 고 | 중 | 미세 매칭 — 패턴/원단 디테일 구분 필요 시. 차원 증가로 storage·인덱스 비용 증가. |
| **CLIP Multilingual** | 512 | 표준+한국어 | 저 | 한국어 텍스트-이미지 동시 검색 (도매매 상품명 + 이미지 매칭). |

**1차 선택**: `clip-vit-b32` (mock 출발 → 실 호출 별 PR). 픽셀 디테일 보다 *카테고리·외형·색상* 매칭이 1차 가치.

**2차 옵션** (별 PR): `clip-vit-l14` 로 업그레이드 시 `vector(768)` 마이그레이션 필요 (DB 차원 변경 + 기존 임베딩 재계산).

---

## 4. 비용 추정

### 4-A. HuggingFace Inference API

- CLIP ViT-B/32 endpoint: `https://api-inference.huggingface.co/models/openai/clip-vit-base-patch32`
- 비용: 약 **$0.0006/이미지** (PRO 플랜 추정 — 2026-05 시점, 별 PR 활성화 시 재확인 필수).
- 초기 N=1,000 임베딩 = **$0.60** (회수 가능).
- 신규 후보당 +N장 (이미지 갤러리당 3~10장 평균) → 일 100건 신규 = $0.18~$0.60/일.

### 4-B. fal.ai

- CLIP image embedding endpoint: `https://fal.run/fal-ai/clip-text-encoder` (이미지는 별 endpoint).
- 비용: GPU 시간 기반 — $0.00012/sec ≈ 임베딩 단가는 HF 와 유사.

### 4-C. 자체 모델 서버

- ONNX runtime + CLIP ViT-B/32 컨테이너 → AWS t3.medium ≈ $30/월 + 호출당 변동비 0.
- N=10,000+ 임베딩 시 자체 서버가 ROI 우위 (별 PR 의제).

---

## 5. Mock → Live 전환 체크리스트

본 PR 단계는 `CV_ADAPTER_MODE=mock` 만 동작. 다음 라운드 활성화 절차:

- [ ] **공급자 토큰 발급** — HF_API_TOKEN 또는 FAL_API_KEY (env 설정).
- [ ] **약관 검토** — 펫 의류 이미지 임베딩 산출 + 영속 권리 명시.
- [ ] **비용 시뮬레이션** — 일/월 예상 호출량 × 단가 → 예산 승인.
- [ ] **`server/src/lib/cv/clip.ts`** 의 TODO 블록 활성화 (HF endpoint fetch 코드).
- [ ] **`getCvAdapterMode()` factory 분기 추가** — `live` 모드 시 `ClipImageEmbeddingAdapter` 반환.
- [ ] **응답 캐싱** — 동일 imageUrl 재요청 회피 (DB 의 ImageEmbedding 본체로 자연스럽게 캐싱).
- [ ] **rate-limit 백오프** — 4xx/5xx 시 재시도 + mock fallback.
- [ ] **차원 검증** — 응답 벡터 길이 단언 (512 == clip-vit-b32, 768 == clip-vit-l14).
- [ ] **통합 테스트** — 실 호출 회로 + 비용 회수 안전망 (예산 초과 시 자동 차단).

---

## 6. 보안 / SEC 정책

| 정책 | 적용 |
|---|---|
| **SEC-01 workspace 격리** | 모든 prisma 호출에 `workspaceId` 스코프. ImageEmbedding 의 workspaceId 컬럼이 SSoT. |
| **SEC-02 body 위조 차단** | request.authUser.workspaceId 만 사용 (body.workspaceId 무시). |
| **SEC-03 에러 일반화** | Prisma 예외 전역 setErrorHandler. CLIP API 실패는 mock fallback. |
| **RBAC** | 일반 검색/단건 인덱싱: OPERATOR 이상. 전수 인덱싱: OWNER only (비용·지연 보호). |

---

## 7. 별 PR 의제 (후속 라운드 권고)

1. **CLIP 실 어댑터 활성화** — 한서윤 생성AI 엔지니어 담당 권고. HF_API_TOKEN + clip-vit-b32 fetch.
2. **pgvector 마이그레이션** — Supabase 활성화 + `vector(512)` 컬럼 변환 + ivfflat 인덱스.
3. **BullMQ 워커 분리** — `index-all-candidates` 동기 → 비동기 큐.
4. **광고 spy 자동 인덱싱** — `ExternalAdSnapshot` 신규 행 생성 시 자동 임베딩.
5. **시장 매치 자동 인덱싱** — `MarketProductMatch.imageUrl` 신규 시 자동 임베딩.
6. **multipart 업로드 지원** — 운영자 PC 의 직접 이미지 파일 업로드 (현재는 URL 만).
7. **유사 이미지 그룹핑** — N=10,000+ 임베딩 시 cluster 분석 + "동일 상품군" 자동 추출.
