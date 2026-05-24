'use client';

/**
 * Rights Evidence 훅 — R19-4 / R21-3 (김하은, 이준혁 R18-4 + 송민호 R20-4 BE 라이브).
 *
 * **BE 컨트랙트** (server/src/routes/rights-evidence.ts):
 *   - POST   /api/admin/rights-evidence              — 증빙 첨부 (APPROVER, URL JSON 모드)
 *       body { candidateId, type, fileUrl, notes? }
 *   - GET    /api/admin/rights-evidence?candidateId= — 증빙 목록 (OPERATOR 이상, 페이지네이션)
 *   - DELETE /api/admin/rights-evidence/:id          — 소프트 삭제 (OWNER only)
 *   - POST   /api/admin/rights-evidence/presigned-url — Presigned URL 발급 (APPROVER, R20-4 라이브)
 *       body { candidateId, fileName, mimeType, expiresIn? }
 *       → { uploadUrl, fileKey, expiresIn, headers? }
 *
 * **권한 분기**:
 *   - GET 조회   : OPERATOR 이상 (일상 검토).
 *   - POST 첨부  : APPROVER (OWNER/ADMIN) — 권리 게이트 변경 행위.
 *   - DELETE 삭제: OWNER only — 분쟁 archive 무결성 보호.
 *   - POST presigned-url : APPROVER — Storage URL 발급도 게이트 직접 영향.
 *
 * **R21-3 시그니처 갱신** (R20-4 BE 정합):
 *   body { filename, contentType, size } → { fileName, mimeType, candidateId, expiresIn? }
 *   응답 { uploadUrl, publicUrl, expiresIn } → { uploadUrl, fileKey, expiresIn, headers? }
 *
 * **정밀 invalidate**:
 *   - POST/DELETE 성공 시 같은 후보의 GET 결과만 invalidate.
 *   - candidate detail/list 도 함께 (권리 클리어 액션 활성화 게이트 영향).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { candidateKeys } from '@/hooks/use-candidates';
import type {
  Paginated,
  RightsEvidence,
  RightsEvidenceCreateInput,
  RightsEvidenceListQuery,
  RightsEvidencePresignedUrlInput,
  RightsEvidencePresignedUrlResponse,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const rightsEvidenceKeys = {
  all: ['rights-evidence'] as const,
  listRoot: () => [...rightsEvidenceKeys.all, 'list'] as const,
  list: (q: RightsEvidenceListQuery) =>
    [
      ...rightsEvidenceKeys.listRoot(),
      q.candidateId,
      q.page ?? 1,
      q.limit ?? 20,
      q.includeDeleted ?? false,
      q.type ?? null,
    ] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

function buildRightsEvidenceQuery(q: RightsEvidenceListQuery): string {
  const params = new URLSearchParams();
  params.set('candidateId', q.candidateId);
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.includeDeleted === true) params.set('includeDeleted', 'true');
  if (q.type) params.set('type', q.type);
  return params.toString();
}

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * 후보의 증빙 목록 — OPERATOR 이상.
 *
 * default: deletedAt = null 만 (활성 증빙). includeDeleted=true 시 soft-deleted 포함 (forensic).
 */
export function useRightsEvidenceList(
  query: RightsEvidenceListQuery,
  options?: { enabled?: boolean },
) {
  return useQuery<Paginated<RightsEvidence>, ApiError>({
    queryKey: rightsEvidenceKeys.list(query),
    queryFn: () =>
      api.get<Paginated<RightsEvidence>>(
        `/api/admin/rights-evidence?${buildRightsEvidenceQuery(query)}`,
      ),
    enabled: Boolean(query.candidateId) && (options?.enabled ?? true),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/**
 * 증빙 자료 첨부 — APPROVER 전용.
 *
 * 성공 시 (a) 같은 후보의 list invalidate (b) candidate detail/list 도 invalidate
 * (권리 클리어 액션 활성화 게이트 영향).
 */
export function useCreateRightsEvidence() {
  const qc = useQueryClient();
  return useMutation<RightsEvidence, ApiError, RightsEvidenceCreateInput>({
    mutationFn: (body) =>
      api.post<RightsEvidence>(`/api/admin/rights-evidence`, body),
    onSuccess: (created) => {
      void qc.invalidateQueries({
        queryKey: rightsEvidenceKeys.listRoot(),
        refetchType: 'active',
      });
      void qc.invalidateQueries({
        queryKey: candidateKeys.detail(created.candidateId),
      });
      void qc.invalidateQueries({
        queryKey: candidateKeys.lists(),
        refetchType: 'active',
      });
    },
  });
}

/** 증빙 소프트 삭제 — OWNER only. */
export function useDeleteRightsEvidence() {
  const qc = useQueryClient();
  return useMutation<
    { deleted: boolean; id: string; deletedAt: string },
    ApiError,
    { id: string; candidateId: string }
  >({
    mutationFn: ({ id }) =>
      api.delete<{ deleted: boolean; id: string; deletedAt: string }>(
        `/api/admin/rights-evidence/${id}`,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: rightsEvidenceKeys.listRoot(),
        refetchType: 'active',
      });
    },
  });
}

/**
 * R20-4 송민호 BE — Presigned URL 발급 (라이브 활성).
 *
 * **흐름** (RightsEvidenceForm 통합):
 *   1) FE 가 파일 선택 → 본 mutation 호출 `{ candidateId, fileName, mimeType, expiresIn? }`.
 *   2) BE 가 SEC-01 + MIME 검증 후 `{ uploadUrl, fileKey, expiresIn, headers? }` emit.
 *   3) FE 가 uploadUrl 로 직접 PUT (headers 명시 포함) → Storage 영속.
 *   4) FE 가 fileKey (또는 BE 백워드 컴팻 fileUrl) 로 POST /rights-evidence 호출.
 *
 * **R21-3 시그니처 갱신**:
 *   body { filename, contentType, size } → { fileName, mimeType, candidateId, expiresIn? }
 *
 * **에러 정책**: BE 가 404/403/400/415/500 등 정상 응답 — retry false 유지
 * (presign 발급은 단발 작업, 재시도 시 같은 결과).
 */
export function useRightsEvidencePresignedUrl() {
  return useMutation<
    RightsEvidencePresignedUrlResponse,
    ApiError,
    RightsEvidencePresignedUrlInput
  >({
    mutationFn: (body) =>
      api.post<RightsEvidencePresignedUrlResponse>(
        `/api/admin/rights-evidence/presigned-url`,
        body,
      ),
    retry: false,
  });
}
