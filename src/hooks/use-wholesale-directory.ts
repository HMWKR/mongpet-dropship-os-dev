'use client';

/**
 * Wholesale Directory 훅 — R21-3 (김하은, 송민호 R19-3 P2 BE 라이브 정합).
 *
 * **BE 컨트랙트** (server/src/routes/wholesale-directory.ts):
 *   - GET  /api/wholesale-directory                — 검색 (OPERATOR 이상, 페이지네이션)
 *       query { category?, country?, page?, limit?, verifiedOnly? }
 *   - POST /api/admin/wholesale-directory          — 항목 추가 (OWNER only)
 *       body { name, categoryPath, countryCode, website, phone?, verified?, metadata? }
 *
 * **인사이트 (gap-analysis R12 / 김나현)**:
 *   셀러나우 벤치마크 — 국내/해외 도매 사이트 800+ archive. 어댑터로 잡히지 않는 신규 도매처를
 *   디렉토리 검색 → Custom Sourcing Request (R14 NEW-1) 발송 → 견적 → 후보 진입 alt-channel.
 *
 * **권한 분기**:
 *   - GET : OPERATOR 이상 — 전역(workspaceId null) + 워크스페이스 사설 양립 노출.
 *   - POST: OWNER only — 시드 무결성 보호 + 항상 JWT workspace 고정 (전역 추가 차단).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  Paginated,
  WholesaleDirectoryCreateInput,
  WholesaleDirectoryEntry,
  WholesaleDirectoryListQuery,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const wholesaleDirectoryKeys = {
  all: ['wholesale-directory'] as const,
  listRoot: () => [...wholesaleDirectoryKeys.all, 'list'] as const,
  list: (q: WholesaleDirectoryListQuery) =>
    [
      ...wholesaleDirectoryKeys.listRoot(),
      q.category ?? '',
      q.country ?? '',
      q.page ?? 1,
      q.limit ?? 20,
      q.verifiedOnly ?? false,
    ] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

function buildDirectoryQuery(q: WholesaleDirectoryListQuery): string {
  const params = new URLSearchParams();
  if (q.category && q.category.trim().length > 0) params.set('category', q.category.trim());
  if (q.country && q.country.length === 2) params.set('country', q.country);
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.verifiedOnly === true) params.set('verifiedOnly', 'true');
  return params.toString();
}

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/** 디렉토리 검색 — OPERATOR 이상. */
export function useWholesaleDirectory(
  query: WholesaleDirectoryListQuery,
  options?: { enabled?: boolean },
) {
  return useQuery<Paginated<WholesaleDirectoryEntry>, ApiError>({
    queryKey: wholesaleDirectoryKeys.list(query),
    queryFn: () =>
      api.get<Paginated<WholesaleDirectoryEntry>>(
        `/api/wholesale-directory?${buildDirectoryQuery(query)}`,
      ),
    enabled: options?.enabled ?? true,
    staleTime: 5 * 60 * 1000, // 5분 — 디렉토리 변경 빈도 낮음 (Owner 명시 추가만).
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/**
 * 디렉토리 항목 추가 — OWNER only.
 *
 * 성공 시 list root invalidate (모든 필터 조합 갱신).
 */
export function useCreateWholesaleDirectory() {
  const qc = useQueryClient();
  return useMutation<
    WholesaleDirectoryEntry,
    ApiError,
    WholesaleDirectoryCreateInput
  >({
    mutationFn: (body) =>
      api.post<WholesaleDirectoryEntry>(`/api/admin/wholesale-directory`, body),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: wholesaleDirectoryKeys.listRoot(),
        refetchType: 'active',
      });
    },
  });
}
