/**
 * Image Magic Search 훅 — R14-FE NEW-7 (김하은, 이준혁 R13-3 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/image-search.ts):
 *   - POST /api/admin/image-search
 *       body { imageUrl?, candidateId?, topK?, threshold?, scope? }  (imageUrl XOR candidateId)
 *     → `{ results: ImageSearchResultRow[], seedImageUrl, count }`
 *   - POST /api/admin/image-search/index-candidate/:id
 *     → `{ indexed: number, candidateId }` (해당 후보 이미지 전수 임베딩)
 *   - POST /api/admin/image-search/index-all-candidates
 *     → `{ totalIndexed, candidatesProcessed, candidatesSkipped, model }` (OWNER only)
 *
 * 권한 (BE 정합):
 *   - 검색 / index-candidate : OPERATOR 이상.
 *   - index-all-candidates   : OWNER 만 (비용/지연 큰 배치).
 *
 * 검색은 query 가 아닌 mutation 으로 노출 — (a) 사용자 트리거 시점 명확 (b) 매번 다른 입력
 * (이미지 변경) 이라 캐시 의미 약함 (c) 외부 호출 비용 발생. 결과는 컴포넌트 로컬 state 보관.
 */
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  ImageIndexCandidateResult,
  ImageSearchInput,
  ImageSearchResponse,
  ImageSearchScope,
  ImageSearchUploadResponse,
} from '@/types';

/**
 * R16-1 — multipart 업로드 BE 호출용 base URL.
 *
 * api.ts 의 `request()` 는 JSON body 전용이라 multipart 업로드는 raw fetch 로 직접.
 * cookie 자동 송신을 위해 credentials:'include' 명시 + Content-Type 헤더는 브라우저가
 * boundary 자동 설정 (수동 지정 금지 — 잘못된 boundary 로 BE 400).
 */
// CR-fix B6-2 (frontend-review 2026-05-26, 조현우) — lib/api.ts 정합 fallback 통일 (relative URL → next.config rewrites).
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/**
 * 이미지 → 유사 대상 N개 검색. 매 호출 마다 BE 임베딩 + cosine.
 *
 * 호출 측 패턴:
 *   ```ts
 *   const search = useImageSearch();
 *   const onSubmit = () => search.mutate({ imageUrl, topK: 10, threshold: 0.7 });
 *   ```
 *
 * 결과(`search.data`)는 다음 mutation 호출 전까지 보존 — 컴포넌트가 reset 호출 시점 명시.
 */
export function useImageSearch() {
  return useMutation<ImageSearchResponse, ApiError, ImageSearchInput>({
    mutationFn: (body) => api.post<ImageSearchResponse>(`/api/admin/image-search`, body),
  });
}

/**
 * 후보 1개 인덱싱 — 후보의 모든 이미지를 임베딩 후 DB 저장.
 *
 * "유사 상품 찾기" 사전 작업 — 임베딩 없는 후보는 검색 결과에 등장 안 함.
 * 본 mutation 은 멱등 (BE upsert).
 */
export function useIndexCandidate() {
  return useMutation<ImageIndexCandidateResult, ApiError, { candidateId: string }>({
    mutationFn: ({ candidateId }) =>
      api.post<ImageIndexCandidateResult>(
        `/api/admin/image-search/index-candidate/${candidateId}`,
        {},
      ),
  });
}

// ─── R16-1 — multipart 파일 업로드 검색 ───────────────────────────────────────

/**
 * 이미지 파일 업로드 → 검색 (multipart/form-data). R15-2 이준혁 BE 활성화 (R16-1 김하은).
 *
 * BE 계약 (server/src/routes/image-search.ts):
 *   - POST /api/admin/image-search/upload
 *       multipart/form-data:
 *         file (필수, 단일) — image/jpeg, image/png, image/webp, image/svg+xml. 최대 5MB.
 *         topK (옵션) — coerce number, default 10
 *         threshold (옵션) — coerce number, default 0.7
 *         scope (옵션) — enum, default 'all'
 *     → ImageSearchUploadResponse (results + uploadedFilename/mime/size + count)
 *
 * BE 에러 코드 (error-message.ts 와 동일 패턴):
 *   - 415 UNSUPPORTED_MEDIA_TYPE : MIME 4종 외
 *   - 413 PAYLOAD_TOO_LARGE      : 5MB 초과
 *   - 400 VALIDATION_ERROR       : 빈 파일 / 잘못된 부가 필드
 *   - 401 UNAUTHORIZED / 403 FORBIDDEN : 인증/권한 (BE requireRole OPERATOR+)
 *   - 500 INTERNAL               : 검색 서비스 실패 (fail-safe — UI 가 toErrorMessage)
 *
 * raw fetch 사용 사유:
 *   - api.ts 의 request() 는 JSON body 전용 (`Content-Type: application/json` + JSON.stringify).
 *   - multipart 는 boundary 가 동적이라 브라우저가 Content-Type 을 자동 설정해야 함 —
 *     수동 지정 시 boundary 누락으로 BE 400.
 *   - 응답 언래핑 + ApiError 변환은 같은 패턴으로 직접 처리 (cookie 자동 송신은 credentials).
 *   - silent refresh 미적용 — 업로드는 단발 사용자 트리거라 401 도래 시 단순 에러 표시로 충분
 *     (refresh 흐름은 api.ts 의 다음 useQuery 가 자동 트리거).
 */
export function useImageSearchUpload() {
  return useMutation<
    ImageSearchUploadResponse,
    ApiError,
    {
      file: File;
      topK?: number;
      threshold?: number;
      scope?: ImageSearchScope;
    }
  >({
    mutationFn: async ({ file, topK, threshold, scope }) => {
      const fd = new FormData();
      fd.append('file', file, file.name);
      if (topK !== undefined) fd.append('topK', String(topK));
      if (threshold !== undefined) fd.append('threshold', String(threshold));
      if (scope !== undefined) fd.append('scope', scope);

      const res = await fetch(`${API_BASE}/api/admin/image-search/upload`, {
        method: 'POST',
        body: fd,
        // Content-Type 미설정 — 브라우저가 multipart/form-data; boundary=... 자동 설정.
        credentials: 'include',
      });

      const json = await res.json().catch(() => ({
        success: false,
        error: { code: 'PARSE_ERROR', message: '응답 파싱 실패' },
      }));

      if (!res.ok || !json.success) {
        throw new ApiError(
          res.status,
          json.error?.code ?? 'UNKNOWN',
          json.error?.message ?? '파일 업로드 검색 실패',
        );
      }
      return json.data as ImageSearchUploadResponse;
    },
  });
}
