/**
 * SupplierSizeMapping 훅 — Stage 4-3 FE (R30 plan, 2026-05-25, fe-lead).
 *
 * BE: server/src/routes/supplier-size-mappings.ts (POST/GET/PATCH/DELETE /api/supplier-size-mappings).
 *
 * 설계 메모:
 *  - 쓰기(POST/PATCH): OPERATOR_ROLES (VIEWER 차단).
 *  - 삭제(DELETE):     APPROVER_ROLES (자동 매핑 일관성 영향).
 *  - 읽기(GET):        authenticate (VIEWER 도 가능).
 *
 * 정밀 invalidate:
 *  - mutation onSuccess 시 sizeMappingKeys.lists() 무효화 (자동 매핑 자료 즉시 반영).
 *  - candidates 목록/상세 영역은 SupplierSizeMapping 변경 시 신규 candidate 만 영향 (기존 candidate 무관) — 무효화 X.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Paginated } from '@/types';
import type { SourcePlatformCode } from '@shared/types/connector-contract';

// ─── 타입 (BE Prisma SourcePlatform enum + 영역) ─────────────────────────────

// CR-fix MEGA-4/S5-3 (frontend-review 2026-05-26, fe-lead) — petshop SSoT 정합:
//   기존 별칭 `SupplierPlatform` 은 `SourcePlatformCode` 의 중복 정의 (3중: hooks/page/BE).
//   shared/types/connector-contract.ts 의 `SourcePlatformCode` 가 진짜 SSoT (BE Prisma SourcePlatform enum 1:1 mirror).
//   호환성 유지를 위해 본 파일은 `SourcePlatformCode` 를 `SupplierPlatform` 별칭으로 재export (점진 마이그레이션).
//   향후 라운드에서 외부 import 측 모두 `SourcePlatformCode` 직접 사용으로 전환 후 본 별칭 제거.
export type SupplierPlatform = SourcePlatformCode;

export interface SupplierSizeMapping {
  id: string;
  workspaceId: string;
  supplierPlatform: SourcePlatformCode;
  sizeLabel: string;
  chest: number;
  neck: number | null;
  back: number | null;
  weightKgMin: number | null;
  weightKgMax: number | null;
  unit: string;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSizeMappingInput {
  supplierPlatform: SourcePlatformCode;
  sizeLabel: string;
  chest: number;
  neck?: number | null;
  back?: number | null;
  weightKgMin?: number | null;
  weightKgMax?: number | null;
  unit?: string;
  notes?: string | null;
}

export type UpdateSizeMappingInput = Partial<CreateSizeMappingInput>;

export interface SizeMappingsQuery {
  page?: number;
  limit?: number;
  supplierPlatform?: SourcePlatformCode;
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const sizeMappingKeys = {
  root: ['supplier-size-mappings'] as const,
  lists: () => [...sizeMappingKeys.root, 'list'] as const,
  list: (q: SizeMappingsQuery) => [...sizeMappingKeys.lists(), q] as const,
  details: () => [...sizeMappingKeys.root, 'detail'] as const,
  detail: (id: string) => [...sizeMappingKeys.details(), id] as const,
};

// ─── Query ───────────────────────────────────────────────────────────────────

export function useSizeMappings(query: SizeMappingsQuery = {}) {
  return useQuery({
    queryKey: sizeMappingKeys.list(query),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.supplierPlatform) params.set('supplierPlatform', query.supplierPlatform);
      const qs = params.toString();
      const res = await api.get<Paginated<SupplierSizeMapping>>(
        `/api/supplier-size-mappings${qs ? `?${qs}` : ''}`,
      );
      return res;
    },
    // CR-fix S4-1 (정하린) — 변경 빈도 낮음 (운영자 수동 등록 후 수개월 유지).
    //   use-wholesale-directory.ts:71 + use-analytics.ts + use-ranking-history.ts 5분 패턴 정합.
    //   페이지 들락날락 시 BE 호출 -90% [추정].
    staleTime: 5 * 60_000,
  });
}

export function useSizeMapping(id: string | undefined) {
  return useQuery({
    queryKey: sizeMappingKeys.detail(id ?? ''),
    queryFn: () => api.get<SupplierSizeMapping>(`/api/supplier-size-mappings/${id}`),
    enabled: Boolean(id),
  });
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useCreateSizeMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSizeMappingInput) =>
      api.post<SupplierSizeMapping>('/api/supplier-size-mappings', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: sizeMappingKeys.lists() }),
  });
}

export function useUpdateSizeMapping(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSizeMappingInput) =>
      api.patch<SupplierSizeMapping>(`/api/supplier-size-mappings/${id}`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: sizeMappingKeys.lists() });
      qc.invalidateQueries({ queryKey: sizeMappingKeys.detail(id) });
    },
  });
}

export function useDeleteSizeMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string; deleted: true }>(`/api/supplier-size-mappings/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: sizeMappingKeys.lists() }),
  });
}

// 에러 가드 헬퍼.
export function isDuplicateError(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'DUPLICATE_MAPPING';
}
