/**
 * Analytics 훅 — R16-1 (김하은, 이도윤 R15-4 BE 와 1:1).
 *
 * BE 계약 (server/src/routes/analytics.ts):
 *   - GET  /api/analytics/kpi-summary          → KpiSummaryResponse
 *   - GET  /api/analytics/funnel               → FunnelResponse
 *   - GET  /api/analytics/category-comparison  → CategoryComparisonResponse
 *
 * 공통 쿼리: from / to (ISO 8601 datetime). 미설정 시 BE default 30일 전 ~ 현재.
 *
 * 권한 (BE 정합 — kpi-dashboard.md §5-4):
 *   - 전 라우트 VIEWER 도 200 — 분석 화면 읽기 허용 정책 (운영 의사결정 지원).
 *   - 결정 액션은 별도 라우트 OPERATOR+ 유지 (본 훅과 무관).
 *
 * queryKey 격리:
 *   - 기간(from/to) 조합별 별 캐시 — 운영자가 다른 기간으로 전환 후 돌아와도 즉시 표시.
 *   - default(undefined/undefined) 도 자체 key — 사용자가 명시 기간 지정 안 한 경우.
 *
 * staleTime 5분 — 분석 데이터는 실시간성보다 비용 효율 우위. 운영자가 강제 갱신은 refetch 호출.
 */
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type {
  AnalyticsPeriodQuery,
  CategoryComparisonResponse,
  FunnelResponse,
  Granularity,
  KpiSummaryResponse,
  TimeseriesMetric,
  TimeseriesResponse,
} from '@/types';

// ─── queryKey 팩토리 ─────────────────────────────────────────────────────────

export const analyticsKeys = {
  all: ['analytics'] as const,
  kpiSummary: (q: AnalyticsPeriodQuery) =>
    [...analyticsKeys.all, 'kpi-summary', q.from ?? null, q.to ?? null] as const,
  funnel: (q: AnalyticsPeriodQuery) =>
    [...analyticsKeys.all, 'funnel', q.from ?? null, q.to ?? null] as const,
  categoryComparison: (q: AnalyticsPeriodQuery) =>
    [
      ...analyticsKeys.all,
      'category-comparison',
      q.from ?? null,
      q.to ?? null,
    ] as const,
  timeseries: (metric: TimeseriesMetric, granularity: Granularity, q: AnalyticsPeriodQuery) =>
    [
      ...analyticsKeys.all,
      'timeseries',
      metric,
      granularity,
      q.from ?? null,
      q.to ?? null,
    ] as const,
};

// ─── 쿼리스트링 빌더 ─────────────────────────────────────────────────────────

/**
 * AnalyticsPeriodQuery → URLSearchParams. 빈 값은 송신 0 (BE default 적용).
 */
function buildPeriodQuery(q: AnalyticsPeriodQuery): string {
  const params = new URLSearchParams();
  if (q.from) params.set('from', q.from);
  if (q.to) params.set('to', q.to);
  return params.toString();
}

function withQuery(path: string, q: AnalyticsPeriodQuery): string {
  const qs = buildPeriodQuery(q);
  return qs ? `${path}?${qs}` : path;
}

// ─── 쿼리 훅 ─────────────────────────────────────────────────────────────────

/**
 * 5 KPI 카드 요약.
 *
 * 응답 `kpis[]` 5개 행 (fitting_start_rate / approve_rate / export_rate / publish_rate / sourcing_roi).
 * value null 가능 (분모 0 — 표본 부족). FE 가 'N/A' + 'neutral' 톤 표시.
 */
export function useKpiSummary(query: AnalyticsPeriodQuery = {}) {
  return useQuery<KpiSummaryResponse, ApiError>({
    queryKey: analyticsKeys.kpiSummary(query),
    queryFn: () =>
      api.get<KpiSummaryResponse>(withQuery('/api/analytics/kpi-summary', query)),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * 4단계 깔때기 (후보 → APPROVE → Export → 게시).
 *
 * 각 단계 count + 직전 단계 대비 비율. 분모 0 시 rate=null.
 */
export function useFunnel(query: AnalyticsPeriodQuery = {}) {
  return useQuery<FunnelResponse, ApiError>({
    queryKey: analyticsKeys.funnel(query),
    queryFn: () => api.get<FunnelResponse>(withQuery('/api/analytics/funnel', query)),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * 4 카테고리 비교 (APPAREL/HARNESS/LEASH/ACCESSORY).
 *
 * 0건 카테고리도 응답에 포함 (kpi-dashboard.md §6 테스트 #3 명세) — 운영자가
 * 데이터 부재 자체를 인지하도록.
 */
export function useCategoryComparison(query: AnalyticsPeriodQuery = {}) {
  return useQuery<CategoryComparisonResponse, ApiError>({
    queryKey: analyticsKeys.categoryComparison(query),
    queryFn: () =>
      api.get<CategoryComparisonResponse>(
        withQuery('/api/analytics/category-comparison', query),
      ),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * 시계열 집계 (HBA O1-C) — metric × granularity 별 버킷 시리즈.
 *
 * buildPeriodQuery 는 from/to 만 처리하므로 metric/granularity 는 별도로 직렬화한다.
 * queryKey 에 metric/granularity 포함 → 차트별 독립 캐시.
 */
export function useTimeseries(
  metric: TimeseriesMetric,
  granularity: Granularity,
  query: AnalyticsPeriodQuery = {},
) {
  return useQuery<TimeseriesResponse, ApiError>({
    queryKey: analyticsKeys.timeseries(metric, granularity, query),
    queryFn: () => {
      const params = new URLSearchParams();
      params.set('metric', metric);
      params.set('granularity', granularity);
      if (query.from) params.set('from', query.from);
      if (query.to) params.set('to', query.to);
      return api.get<TimeseriesResponse>(`/api/analytics/timeseries?${params.toString()}`);
    },
    staleTime: 5 * 60 * 1000,
  });
}
