'use client';

/**
 * Brand Guides 훅 — BE /api/creative/brand-guides CRUD.
 *
 * 설계 메모:
 *  - BE 스키마(`server/src/routes/creative-brand-guides.ts`)는 `name + guide(JSONB) + isActive` 만 받는다.
 *    UI 폼은 평탄(tone/voiceGuidelines/prohibitedKeywords/hashtagPool/brandKeywords) 이지만
 *    훅 입력 타입은 BE 와 1:1 — 평탄 → nested 변환은 페이지 폼이 책임진다 (관심사 분리).
 *  - PERF-02 정합: queryKey 팩토리(`brandGuideKeys`) + mutation 성공 시 영향 prefix 만 invalidate.
 *    상세 단건만 변경되면 list root + 단건만 무효화하여 다른 페이지의 쿼리 fan-out 을 막는다.
 *  - briefs.brandGuideId 는 SetNull 관계 — 삭제 시 BE 가 brief 의 brandGuideId 를 NULL 로 만든다.
 *    따라서 `creativeKeys.briefsRoot()` / `creativeKeys.briefDetailRoot()` 도 함께 무효화하여
 *    brief 목록·상세의 brandGuideId 표시가 stale 하지 않도록 보장.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { creativeKeys } from '@/hooks/use-creative';
import type { Paginated } from '@/types';

// ─── 타입 (BE 와 1:1) ────────────────────────────────────────────────────────

/** BE 응답 — `guide` 는 자유 JSONB. UI 가 본 훅 외부에서 표준 5필드를 해석. */
export interface BrandGuide {
  id: string;
  workspaceId: string;
  name: string;
  /** tone/voiceGuidelines/prohibitedKeywords/hashtagPool/brandKeywords 등 자유 키 (BE 는 z.record(unknown)). */
  guide: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** POST 입력. workspaceId 는 BE 가 JWT 로 고정(SEC-02) — body 에서 무시되므로 보내지 않는다. */
export interface CreateBrandGuideInput {
  name: string;
  guide?: Record<string, unknown>;
  isActive?: boolean;
}

/** PATCH 입력 — 부분 갱신. */
export type UpdateBrandGuideInput = Partial<CreateBrandGuideInput>;

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const brandGuideKeys = {
  all: ['brand-guides'] as const,
  listRoot: () => [...brandGuideKeys.all, 'list'] as const,
  list: (page: number, limit: number, isActive?: boolean) =>
    [...brandGuideKeys.listRoot(), page, limit, isActive ?? null] as const,
  detailRoot: () => [...brandGuideKeys.all, 'detail'] as const,
  detail: (id: string) => [...brandGuideKeys.detailRoot(), id] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

export function useBrandGuides(page = 1, limit = 20, isActive?: boolean) {
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (isActive !== undefined) qs.set('isActive', String(isActive));
  return useQuery<Paginated<BrandGuide>, ApiError>({
    queryKey: brandGuideKeys.list(page, limit, isActive),
    queryFn: () => api.get<Paginated<BrandGuide>>(`/api/creative/brand-guides?${qs.toString()}`),
  });
}

export function useBrandGuide(id: string | undefined) {
  return useQuery<BrandGuide, ApiError>({
    queryKey: brandGuideKeys.detail(id ?? ''),
    queryFn: () => api.get<BrandGuide>(`/api/creative/brand-guides/${id}`),
    enabled: Boolean(id),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

export function useCreateBrandGuide() {
  const qc = useQueryClient();
  return useMutation<BrandGuide, ApiError, CreateBrandGuideInput>({
    mutationFn: (body) => api.post<BrandGuide>('/api/creative/brand-guides', body),
    onSuccess: () => {
      // 신규 생성 → 목록만 영향 (단건/타 도메인 무관).
      void qc.invalidateQueries({ queryKey: brandGuideKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useUpdateBrandGuide() {
  const qc = useQueryClient();
  return useMutation<BrandGuide, ApiError, { id: string; body: UpdateBrandGuideInput }>({
    mutationFn: ({ id, body }) => api.patch<BrandGuide>(`/api/creative/brand-guides/${id}`, body),
    onSuccess: (_data, vars) => {
      // 수정 → 단건 상세 + 목록(이름·활성 노출 변동 가능) 무효화.
      void qc.invalidateQueries({ queryKey: brandGuideKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: brandGuideKeys.listRoot(), refetchType: 'active' });
    },
  });
}

export function useDeleteBrandGuide() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, ApiError, { id: string }>({
    mutationFn: ({ id }) => api.delete<{ deleted: boolean }>(`/api/creative/brand-guides/${id}`),
    onSuccess: (_data, vars) => {
      // 삭제 → 단건 상세 캐시 제거 + 목록 갱신.
      qc.removeQueries({ queryKey: brandGuideKeys.detail(vars.id) });
      void qc.invalidateQueries({ queryKey: brandGuideKeys.listRoot(), refetchType: 'active' });
      // briefs.brandGuideId 는 SetNull — brief 목록·상세 표시가 stale 해질 수 있어 함께 무효화.
      void qc.invalidateQueries({ queryKey: creativeKeys.briefsRoot(), refetchType: 'active' });
      void qc.invalidateQueries({ queryKey: creativeKeys.briefDetailRoot() });
    },
  });
}

// ─── guide JSONB 표준 5필드 어댑터 (FE 평탄 ↔ BE nested) ──────────────────────

/**
 * 폼에서 다루는 표준 5필드 — BE 는 자유 JSONB 라 검증하지 않음.
 * FE 에서 합의된 키 5개를 명시하여 (a) 폼 ↔ 저장 ↔ 표시 일관성 (b) 다른 화면(향후 brief 생성)에서 재사용성 확보.
 */
export interface BrandGuideShape {
  tone: string;
  voiceGuidelines: string;
  prohibitedKeywords: string[];
  hashtagPool: string[];
  brandKeywords: string[];
}

/** BE `guide` JSONB → 폼 표준 5필드. 누락 키는 빈 값으로 보정 (방어적). */
export function parseGuideShape(guide: Record<string, unknown> | null | undefined): BrandGuideShape {
  const g = guide ?? {};
  const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
  const asStringArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return {
    tone: asString(g.tone),
    voiceGuidelines: asString(g.voiceGuidelines),
    prohibitedKeywords: asStringArray(g.prohibitedKeywords),
    hashtagPool: asStringArray(g.hashtagPool),
    brandKeywords: asStringArray(g.brandKeywords),
  };
}

/** 폼 표준 5필드 → BE `guide` JSONB. 빈 배열·빈 문자열도 보존(명시적 빈 상태 표현). */
export function serializeGuideShape(shape: BrandGuideShape): Record<string, unknown> {
  return {
    tone: shape.tone,
    voiceGuidelines: shape.voiceGuidelines,
    prohibitedKeywords: shape.prohibitedKeywords,
    hashtagPool: shape.hashtagPool,
    brandKeywords: shape.brandKeywords,
  };
}

/** 쉼표 구분 입력 → 배열 (공백 트림 + 빈 토큰 제거). */
export function parseCommaList(input: string): string[] {
  return input
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** 배열 → 쉼표 구분 출력 (UI 편집용 역직렬화). */
export function formatCommaList(items: string[]): string {
  return items.join(', ');
}
