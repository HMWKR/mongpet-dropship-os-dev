'use client';

/**
 * UgcUsageConsent 훅 — BE /api/ugc-usage-consents CRUD.
 *
 * 18 lock #4 (권리 불명확 SKU 광고 금지) 의 핵심 검증 자산:
 *  - 등록(POST) / 수정(PATCH): OPERATOR_ROLES — 운영자가 동의서 접수·갱신.
 *  - 삭제(DELETE): APPROVER_ROLES — 동의 기록은 **법적 증빙**. brand-guide DELETE 와 동일 등급.
 *    근거: 우리가 "권리를 가졌다"는 증거 자체를 OPERATOR 가 임의 삭제하면 추후 권리 분쟁 시 방어 불가.
 *  - PERF-02 정밀 invalidate.
 *
 * 만료 검증 — UI/광고 게이트 친화 헬퍼 `isConsentValid(consent)` 제공.
 * SkuAdEligibility Gate 가 광고 게시 직전 expiresAt 미만/null=무기한 검증 + consent 범위 매칭.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Paginated } from '@/types';

// ─── 타입 (BE 와 1:1) ────────────────────────────────────────────────────────

export interface UgcUsageConsent {
  id: string;
  workspaceId: string;
  /** 동의 출처/범위/만료 메타 JSONB. 운영 컨벤션: { source, scope, contact, signature, ... }. */
  consent: Record<string, unknown>;
  /** 자산 식별자(광고 자산 ID 또는 외부 URL 등 자유 VARCHAR). */
  assetRef: string | null;
  grantedAt: string;
  /** null = 무기한. */
  expiresAt: string | null;
}

export interface CreateUgcConsentInput {
  consent?: Record<string, unknown>;
  assetRef?: string | null;
  /** ISO datetime. 미설정 시 BE default(now()). */
  grantedAt?: string;
  /** ISO datetime 또는 null(무기한). */
  expiresAt?: string | null;
}

export type UpdateUgcConsentInput = Partial<CreateUgcConsentInput>;

export interface UgcConsentListQuery {
  page?: number;
  limit?: number;
  /** assetRef 정확 일치 필터. */
  assetRef?: string;
  /** true: 만료 안 됨(expiresAt > now OR NULL) / false: 만료됨 / undefined: 전체. */
  onlyValid?: boolean;
}

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const ugcConsentKeys = {
  all: ['ugc-consents'] as const,
  listRoot: () => [...ugcConsentKeys.all, 'list'] as const,
  list: (q: UgcConsentListQuery) =>
    [
      ...ugcConsentKeys.listRoot(),
      q.page ?? 1,
      q.limit ?? 20,
      q.assetRef ?? null,
      q.onlyValid ?? null,
    ] as const,
  detailRoot: () => [...ugcConsentKeys.all, 'detail'] as const,
  detail: (id: string) => [...ugcConsentKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useUgcConsents(query: UgcConsentListQuery = {}) {
  const qs = buildQuery(query);
  return useQuery<Paginated<UgcUsageConsent>, ApiError>({
    queryKey: ugcConsentKeys.list(query),
    queryFn: () => api.get<Paginated<UgcUsageConsent>>(`/api/ugc-usage-consents?${qs}`),
  });
}

export function useUgcConsent(id: string | undefined) {
  return useQuery<UgcUsageConsent, ApiError>({
    queryKey: ugcConsentKeys.detail(id ?? ''),
    queryFn: () => api.get<UgcUsageConsent>(`/api/ugc-usage-consents/${id}`),
    enabled: Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

export function useCreateUgcConsent() {
  const qc = useQueryClient();
  return useMutation<UgcUsageConsent, ApiError, CreateUgcConsentInput>({
    mutationFn: (body) => api.post<UgcUsageConsent>('/api/ugc-usage-consents', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ugcConsentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useUpdateUgcConsent() {
  const qc = useQueryClient();
  return useMutation<UgcUsageConsent, ApiError, { id: string; body: UpdateUgcConsentInput }>({
    mutationFn: ({ id, body }) => api.patch<UgcUsageConsent>(`/api/ugc-usage-consents/${id}`, body),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ugcConsentKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: ugcConsentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

/** DELETE — BE 가 APPROVER_ROLES(OWNER/ADMIN) 만 허용. 페이지 액션이 role 가드 책임. */
export function useDeleteUgcConsent() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.delete<{ deleted: boolean }>(`/api/ugc-usage-consents/${id}`),
    onSuccess: (_data, vars) => {
      qc.removeQueries({ queryKey: ugcConsentKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: ugcConsentKeys.listRoot(), refetchType: 'active' });
    },
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function buildQuery(q: UgcConsentListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(q.page ?? 1));
  params.set('limit', String(q.limit ?? 20));
  if (q.assetRef) params.set('assetRef', q.assetRef);
  if (q.onlyValid !== undefined) params.set('onlyValid', String(q.onlyValid));
  return params.toString();
}

/**
 * 동의 유효 여부 — BE `?onlyValid=true` 와 동일 시맨틱.
 * - expiresAt null/undefined → 무기한 → 유효(true).
 * - expiresAt > now → 유효(true).
 * - expiresAt <= now → 만료(false).
 *
 * 광고 게시 직전(SkuAdEligibility) 검증 + UI 만료 배지 표시에 재사용.
 */
export function isConsentValid(consent: Pick<UgcUsageConsent, 'expiresAt'>): boolean {
  if (!consent.expiresAt) return true;
  return new Date(consent.expiresAt).getTime() > Date.now();
}
