'use client';

/**
 * Watermark Detection 훅 — R19-4 (김하은, 이준혁 R18-4 BE 후속).
 *
 * **BE 컨트랙트** (server/src/routes/watermark-detect.ts):
 *   - GET  /api/admin/watermark-detect?candidateId=
 *     → { candidateId, results: WatermarkDetectionResult[], summary: { total, detected, ratio } }
 *   - POST /api/admin/watermark-detect
 *       body { imageUrl, candidateId? }
 *     → { hasWatermark, confidence, detectedRegions, model, candidateId, rightsAction: 'REVIEW'|'OK' }
 *
 * **권한** (BE 정합):
 *   - GET/POST 모두 OPERATOR 이상 (VIEWER 차단). 페이지 컴포넌트가 1차 가드.
 *
 * **정밀 invalidate** (PERF-02 정합):
 *   - POST 성공 시 (a) 같은 후보의 GET 결과 (b) candidate detail (imageRightsStatus 강등 가능)
 *     둘 invalidate. 다른 후보 detail/list 영향 0.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { candidateKeys } from '@/hooks/use-candidates';
import type {
  WatermarkDetectInput,
  WatermarkDetectResponse,
  WatermarkDetectionListResponse,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const watermarkKeys = {
  all: ['watermark-detect'] as const,
  byCandidate: (candidateId: string) =>
    [...watermarkKeys.all, 'candidate', candidateId] as const,
};

// ─── 쿼리 ────────────────────────────────────────────────────────────────────

/**
 * 후보의 워터마크 감지 결과 전체 조회.
 *
 * `enabled` 옵션 — 후보 ID 없거나 VIEWER 권한 시 호출 0.
 * 빈 결과 (감지 시도 0건) 도 정상 응답 — UI 가 placeholder 처리.
 */
export function useWatermarkDetections(
  candidateId: string | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery<WatermarkDetectionListResponse, ApiError>({
    queryKey: watermarkKeys.byCandidate(candidateId ?? ''),
    queryFn: () =>
      api.get<WatermarkDetectionListResponse>(
        `/api/admin/watermark-detect?candidateId=${encodeURIComponent(candidateId ?? '')}`,
      ),
    enabled: Boolean(candidateId) && (options?.enabled ?? true),
  });
}

// ─── 뮤테이션 ────────────────────────────────────────────────────────────────

/**
 * 단일 이미지 워터마크 감지 — APPROVER 등급 (BE 는 OPERATOR 허용이지만 UI 는 비용 보호).
 *
 * candidateId 명시 시:
 *   - BE 가 결과를 DB 영속 (WatermarkDetectionResult upsert).
 *   - hasWatermark=true 면 candidate.product.imageRightsStatus 자동 'UNCLEAR' 강제.
 *
 * 미명시 시 진단만 반환 (영속 0) — 외부 이미지 임시 검사 시나리오.
 */
export function useWatermarkDetect() {
  const qc = useQueryClient();
  return useMutation<WatermarkDetectResponse, ApiError, WatermarkDetectInput>({
    mutationFn: (body) =>
      api.post<WatermarkDetectResponse>(`/api/admin/watermark-detect`, body),
    onSuccess: (data) => {
      // candidateId 명시된 경우만 cache invalidate (진단만 시나리오는 영향 0).
      if (data.candidateId) {
        void qc.invalidateQueries({
          queryKey: watermarkKeys.byCandidate(data.candidateId),
        });
        // imageRightsStatus 자동 강등 가능 → candidate detail stale.
        void qc.invalidateQueries({
          queryKey: candidateKeys.detail(data.candidateId),
        });
        // 후보 목록의 권리 필터 결과도 변할 수 있어 list 도 invalidate.
        void qc.invalidateQueries({
          queryKey: candidateKeys.lists(),
          refetchType: 'active',
        });
      }
    },
  });
}
