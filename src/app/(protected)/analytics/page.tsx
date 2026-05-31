'use client';

/**
 * /analytics — KPI 대시보드 (R16-1 김하은, 이도윤 R15-4 BE 와 1:1).
 *
 * 화면 구조 (kpi-dashboard.md §0 Executive Summary 정합):
 *   1. PageHeader + 기간 선택기 (from/to)
 *   2. PRD §18 #9 안내 (AI 피팅 시작률 1순위 강조)
 *   3. 5 KPI 카드 그리드 — #1(피팅률)은 primary, #2~#5는 일반
 *   4. 시계열 차트 3개 — 일(피팅률)/주(깔때기)/월(구매) (BE /timeseries inline SVG, HBA O1-C)
 *   5. 4단계 깔때기 + 의사결정 도넛 (2-col)
 *   6. 카테고리 비교 (PRODUCT_KIND_LABELS 10종 SSoT)
 *
 * 권한 (BE 정합 — kpi-dashboard.md §5-4):
 *   - VIEWER 도 200 — 분석 화면은 운영 의사결정 지원. 결정 액션과 분리.
 *   - 본 페이지는 별도 권한 게이트 없음 (보호 라우트 그룹의 인증 가드만).
 *
 * 기간 선택:
 *   - default: BE 30일 전 ~ 현재 (from/to undefined 시 BE 가 적용).
 *   - 사용자가 from/to 입력 시 ISO 8601 datetime 변환 → 3 useQuery 가 자동 재호출.
 *
 * 자기합리화 0:
 *   - 시계열 차트는 BE /timeseries(HBA O1-C) inline SVG — 빈 버킷 시 차트가 자체 빈 상태 표기.
 *   - 의사결정 도넛은 BE 가 HOLD/REJECT/WATCHLIST 분리 emit 안하므로 2분기(승인 vs 그 외) 한계 명시.
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Star,
  RefreshCcw,
  BookOpen,
  CalendarClock,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { KpiCard } from '@/components/analytics/kpi-card';
import { FunnelChart } from '@/components/analytics/funnel-chart';
import { CategoryComparison } from '@/components/analytics/category-comparison';
import { DecisionDonut } from '@/components/analytics/decision-donut';
import { TimeSeriesChart, type ChartSeries } from '@/components/analytics/time-series-chart';
import { HypothesisCard } from '@/components/analytics/hypothesis-card';
import {
  useKpiSummary,
  useFunnel,
  useCategoryComparison,
  useTimeseries,
} from '@/hooks/use-analytics';
import {
  useHypothesisValidation,
  HYPOTHESIS_IDS_ORDER,
} from '@/hooks/use-hypothesis-validation';
import { toErrorMessage } from '@/lib/error-message';
import type { AnalyticsPeriodQuery } from '@/types';

/**
 * 'YYYY-MM-DD' (input type="date" 값) → ISO 8601 datetime (UTC 자정).
 * 빈 문자열은 undefined 반환 (BE default 적용).
 */
function dateToIso(d: string): string | undefined {
  if (!d) return undefined;
  // 한국 표준시 자정 = UTC 15:00 전날. BE 는 UTC 그대로 비교 — 사용자 의도(달력 일자)와 정합되도록
  // T00:00:00.000Z 로 단순 변환 (분석 표시 시간대는 Asia/Seoul, 영속은 UTC).
  return `${d}T00:00:00.000Z`;
}

/**
 * R18-2 ANALYTICS-PERIOD-TOGGLE — 기간 칩 옵션 (김하은, 2026-05-24).
 *
 * 운영 의도: 7/30/90일 빠른 진입 — 매번 datepicker 클릭하지 않고 한 번에 토글.
 *
 * BE 정합: server/src/routes/analytics.ts 의 `periodQuerySchema` 는 `from/to` ISO 8601 수신.
 *   → FE 에서 days 토글을 `to=now`, `from=now - days*24h` 로 변환 송신. BE 변경 0.
 *
 * 자기합리화 0: "BE 가 days 파라미터를 받게 하자" 회피 — 본 작업은 FE 의제, BE 변경 없이
 *   현 라우트로 정합. 사용자 명시 "days 파라미터 받음" 은 R15-4 이도윤 BE 가 period 수신
 *   (from/to) 이라 days 가 그 의미 — FE 가 days → from/to 변환만 추가.
 */
const PERIOD_DAYS_OPTIONS = [7, 30, 90] as const;
type PeriodDays = (typeof PERIOD_DAYS_OPTIONS)[number] | 'custom';

/** days → { from, to } ISO 8601 변환. now 기준 days * 24h 전 ~ now. */
function daysToPeriod(days: 7 | 30 | 90): { from: string; to: string } {
  const now = new Date();
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from: from.toISOString(), to: now.toISOString() };
}

export default function AnalyticsPage() {
  // 기간 토글 — 기본 30일 (BE default 와 동일, 사용자 첫 진입 시 친숙한 폭).
  const [periodDays, setPeriodDays] = useState<PeriodDays>(30);
  // custom 모드일 때만 사용 — datepicker 값
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const periodQuery: AnalyticsPeriodQuery = useMemo(() => {
    if (periodDays === 'custom') {
      return {
        from: dateToIso(fromDate),
        to: dateToIso(toDate),
      };
    }
    // 칩 선택 시 days → from/to 변환 (BE 가 from/to 만 수신, days 미지원)
    return daysToPeriod(periodDays);
  }, [periodDays, fromDate, toDate]);

  const kpi = useKpiSummary(periodQuery);
  const funnel = useFunnel(periodQuery);
  const category = useCategoryComparison(periodQuery);
  // HBA O1-C 시계열 3 — 일(피팅률) / 주(깔때기) / 월(구매).
  const tsFitting = useTimeseries('fitting_revenue', 'day', periodQuery);
  const tsFunnel = useTimeseries('conversion_funnel', 'week', periodQuery);
  const tsRoas = useTimeseries('category_roas', 'month', periodQuery);
  // R22-2 가설 8건 진행 — 기간 쿼리 무관 (BE 라우트가 from/to 미수신).
  const hypothesis = useHypothesisValidation();

  const isLoading =
    kpi.isPending ||
    funnel.isPending ||
    category.isPending ||
    hypothesis.isPending;
  const anyError =
    kpi.error || funnel.error || category.error || hypothesis.errors[0];

  const refetchAll = () => {
    void kpi.refetch();
    void funnel.refetch();
    void category.refetch();
    void tsFitting.refetch();
    void tsFunnel.refetch();
    void tsRoas.refetch();
    hypothesis.refetchAll();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="KPI 대시보드"
        description="Performance Loop — 5 KPI · 4단계 깔때기 · 카테고리 비교 · 의사결정 분포."
        action={
          <button
            type="button"
            onClick={refetchAll}
            disabled={isLoading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:opacity-50"
            aria-label="모든 KPI 갱신"
          >
            <RefreshCcw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden
            />
            갱신
          </button>
        }
      />

      {/* PRD §18 #9 정책 안내 */}
      <div
        role="note"
        aria-label="AI 피팅 시작률 1순위 정책"
        className="flex items-start gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4"
      >
        <Star
          className="mt-0.5 h-5 w-5 flex-shrink-0 fill-amber-400 text-amber-400"
          aria-hidden
        />
        <div className="text-sm text-indigo-900">
          <p className="font-semibold">AI 피팅 시작률은 1순위 KPI (PRD §18 권장답변 #9)</p>
          <p className="mt-1 text-xs leading-relaxed text-indigo-800">
            MongPet 의 핵심 차별화는 AI 피팅 IP — 콘텐츠가 사용자에게 피팅 시작을 유도하는 비율이
            가장 중요한 성과 지표. 25% 이상 GREEN, 15~25% YELLOW, 15% 미만 RED
            (kpi-dashboard.md §1-1).
          </p>
        </div>
      </div>

      {/* 기간 토글 + 직접 입력 (R18-2 신규 — 김하은) */}
      <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
        {/* 기간 칩 7/30/90/직접 입력 — 운영자 빠른 진입 */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="기간 선택"
        >
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">기간:</span>
          {PERIOD_DAYS_OPTIONS.map((opt) => {
            const active = periodDays === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setPeriodDays(opt)}
                aria-pressed={active}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                최근 {opt}일
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPeriodDays('custom')}
            aria-pressed={periodDays === 'custom'}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              periodDays === 'custom'
                ? 'bg-primary text-white'
                : 'border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            직접 입력
          </button>
        </div>

        {/* custom 모드일 때만 datepicker 노출 */}
        {periodDays === 'custom' && (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="analytics-from"
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                시작일 (Asia/Seoul 기준)
              </label>
              <input
                id="analytics-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                max={toDate || undefined}
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex-1">
              <label
                htmlFor="analytics-to"
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                종료일
              </label>
              <input
                id="analytics-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                min={fromDate || undefined}
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <p className="text-[11px] text-slate-400 sm:max-w-xs">
              미입력 시 BE default — 최근 30일. 영속은 UTC, 표시는 Asia/Seoul.
            </p>
          </div>
        )}
      </div>

      {/* 에러 패널 (3 쿼리 중 하나라도 실패 시) */}
      {anyError && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
          <span>{toErrorMessage(anyError)}</span>
        </p>
      )}

      {/* 5 KPI 카드 */}
      <section aria-labelledby="kpi-section-heading" className="space-y-3">
        <h3
          id="kpi-section-heading"
          className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          5 KPI 카드
        </h3>
        {kpi.isPending ? (
          <KpiSkeletonGrid />
        ) : kpi.data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kpi.data.kpis.map((card) => (
              <KpiCard
                key={card.id}
                kpi={card}
                primary={card.id === 'fitting_start_rate'}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            KPI 데이터를 불러올 수 없습니다.
          </p>
        )}
      </section>

      {/* 시계열 3 차트 (HBA O1-C) — 일(피팅률) / 주(깔때기) / 월(구매) */}
      <section aria-labelledby="ts-section-heading" className="space-y-3">
        <h3
          id="ts-section-heading"
          className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          시계열 (일 / 주 / 월)
        </h3>
        <div className="grid gap-4 lg:grid-cols-3">
          <TimeSeriesCard
            title="AI 피팅 시작률 추세 (일)"
            query={tsFitting}
            series={[{ key: 'fittingStartRate', label: 'AI 피팅 시작률', color: '#6366f1' }]}
            format={(v) => `${(v * 100).toFixed(1)}%`}
          />
          <TimeSeriesCard
            title="전환 깔때기 추세 (주)"
            query={tsFunnel}
            series={[
              { key: 'candidates', label: '후보', color: '#3b82f6' },
              { key: 'approved', label: '승인', color: '#22c55e' },
              { key: 'exported', label: 'Export', color: '#a855f7' },
            ]}
          />
          <TimeSeriesCard
            title="구매 추세 (월)"
            query={tsRoas}
            series={[{ key: 'purchases', label: '구매 수', color: '#ec4899' }]}
            note="per-category ROAS 는 후속 — 광고비↔카테고리 매핑 확립 후 (현 MVP 는 전체 구매 추세)."
          />
        </div>
      </section>

      {/* 깔때기 + 의사결정 도넛 */}
      <section aria-labelledby="funnel-section-heading" className="space-y-3">
        <h3
          id="funnel-section-heading"
          className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          전환 깔때기 + 의사결정 분포
        </h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
            <h4 className="mb-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              4단계 깔때기 (후보 → 승인 → Export → 게시)
            </h4>
            {funnel.isPending ? (
              <p className="text-sm text-slate-400" role="status" aria-live="polite">
                불러오는 중…
              </p>
            ) : funnel.data ? (
              <FunnelChart stages={funnel.data.stages} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">데이터 없음.</p>
            )}
          </div>
          <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
            <h4 className="mb-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              의사결정 분포 (APPROVE 비율)
            </h4>
            {funnel.isPending ? (
              <p className="text-sm text-slate-400" role="status" aria-live="polite">
                불러오는 중…
              </p>
            ) : funnel.data ? (
              <>
                <DecisionDonut stages={funnel.data.stages} />
                <p className="mt-3 text-[11px] text-slate-400">
                  HOLD / REJECT / WATCHLIST 세부 분리는 BE 별도 라우트
                  (`/analytics/decision-distribution`) 미구현 — R17+ 의제.
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">데이터 없음.</p>
            )}
          </div>
        </div>
      </section>

      {/* 4 카테고리 비교 */}
      <section aria-labelledby="category-section-heading" className="space-y-3">
        <h3
          id="category-section-heading"
          className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          카테고리별 비교 (카테고리 10종)
        </h3>
        <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
          {category.isPending ? (
            <p className="text-sm text-slate-400" role="status" aria-live="polite">
              불러오는 중…
            </p>
          ) : category.data ? (
            <CategoryComparison categories={category.data.categories} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">데이터 없음.</p>
          )}
        </div>
      </section>

      {/* R22-2 가설 8건 진행 — R12 매출 가설 측정 진행 상태 (이도윤 R21-4 BE 정합) */}
      <section
        aria-labelledby="hypothesis-section-heading"
        className="space-y-3"
      >
        <h3
          id="hypothesis-section-heading"
          className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          {/* Z-21 fix (2026-05-26) — dev 메타(R12 + docs path) 제거, 운영자 친화 한국어. */}
          가설 진행 (매출 가설 8건 측정 상태)
        </h3>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          상태 3색 — <span className="font-medium text-blue-700">즉시 측정 가능</span>{' '}
          / <span className="font-medium text-amber-700">표본 부족</span> /{' '}
          <span className="font-medium text-slate-600 dark:text-slate-300">인프라/시간 대기</span>.
        </p>

        {hypothesis.isPending ? (
          <HypothesisSkeletonGrid />
        ) : hypothesis.hasError && hypothesis.successCount === 0 ? (
          <p className="rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            가설 진행 데이터를 불러올 수 없습니다.
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {hypothesis.results.map((q, idx) => {
                const id = HYPOTHESIS_IDS_ORDER[idx]!;
                if (q.data) {
                  return <HypothesisCard key={id} data={q.data} />;
                }
                if (q.error) {
                  return (
                    <article
                      key={id}
                      role="region"
                      aria-label={`${id} 가설 진행 카드 (오류)`}
                      className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-4"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
                        {id}
                      </p>
                      <p className="text-xs leading-relaxed text-red-700">
                        진행 상태 조회 실패 — {toErrorMessage(q.error)}
                      </p>
                    </article>
                  );
                }
                return (
                  <div
                    key={id}
                    className="h-48 animate-pulse rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm"
                  />
                );
              })}
            </div>
            {/* 부분 실패 안내 — 일부만 실패 시 명시 */}
            {hypothesis.hasError && hypothesis.successCount > 0 && (
              <p
                role="alert"
                className="text-xs text-amber-700"
              >
                일부 가설 진행 조회 실패 — 성공 {hypothesis.successCount} / 8 건.
                네트워크/BE 상태 확인 권고.
              </p>
            )}
          </>
        )}

        {/* KPI 운영 Runbook 안내 — 주간 KPI 리뷰 (월요일 09:00 KST) */}
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
          <div className="flex items-start gap-3">
            <BookOpen
              className="mt-0.5 h-5 w-5 flex-shrink-0 text-indigo-600"
              aria-hidden
            />
            <div className="flex-1 text-sm">
              <p className="font-semibold text-indigo-900">
                KPI 운영 Runbook
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-indigo-800">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                <span>
                  주간 KPI 리뷰 — 매주{' '}
                  <span className="font-semibold">월요일 09:00 KST</span>{' '}
                  (45분 정기 세션)
                </span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-indigo-800">
                5 KPI 점검 + RED 원인 분석 + 카테고리 비교 + 가설 8건 진척도
                + 액션 아이템 확정. 회의록 템플릿 / 임계 알림 / 이상치 대응 6단계는 Runbook 참조.
              </p>
              {/* docs/operations/kpi-operating-runbook.md 는 저장소 내부 SSoT — 외부 노출 0,
                  운영자가 사내 GitLab/저장소 뷰에서 직접 접근. target=_blank 로 새 탭 분기. */}
              <a
                href="https://github.com/mongpet/cig-os/blob/main/docs/operations/kpi-operating-runbook.md"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 underline decoration-indigo-400 underline-offset-2 hover:text-indigo-900 hover:decoration-indigo-600"
              >
                docs/operations/kpi-operating-runbook.md 열기
                <span aria-hidden>↗</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

// ─── 시계열 카드 (HBA O1-C) ─────────────────────────────────────────────────

/** 시계열 1 카드 — 제목 + 로딩/에러/빈 상태 + TimeSeriesChart. */
function TimeSeriesCard({
  title,
  query,
  series,
  format,
  note,
}: {
  title: string;
  query: ReturnType<typeof useTimeseries>;
  series: ChartSeries[];
  format?: (v: number) => string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border bg-white dark:bg-slate-900 p-4">
      <h4 className="mb-3 text-sm font-medium text-slate-700 dark:text-slate-200">{title}</h4>
      {query.isPending ? (
        <p className="text-sm text-slate-400" role="status" aria-live="polite">
          불러오는 중…
        </p>
      ) : query.data ? (
        <TimeSeriesChart
          buckets={query.data.buckets}
          granularity={query.data.granularity}
          series={series}
          format={format}
        />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">데이터 없음.</p>
      )}
      {note && <p className="mt-2 text-[11px] text-slate-400">{note}</p>}
    </div>
  );
}

// ─── 로딩 스켈레톤 ──────────────────────────────────────────────────────────

/** KPI 카드 5장의 시각적 일관 skeleton — Tailwind 표준 클래스만. */
function KpiSkeletonGrid() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="KPI 데이터 불러오는 중"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-16 animate-pulse rounded-full bg-slate-200" />
          </div>
          <div className="h-8 w-32 animate-pulse rounded bg-slate-200" />
          <div className="h-2 w-full animate-pulse rounded-full bg-slate-100 dark:bg-slate-700" />
        </div>
      ))}
    </div>
  );
}

/**
 * R22-2 가설 8건 skeleton — 카드 8장의 시각적 일관 placeholder.
 *
 * lg:grid-cols-3 / xl:grid-cols-4 — 운영자 데스크톱 폭에서 최대한 한 시야 정합.
 */
function HypothesisSkeletonGrid() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="가설 진행 데이터 불러오는 중"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-16 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-20 animate-pulse rounded-full bg-slate-200" />
          </div>
          <div className="h-12 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-700" />
          <div className="h-2 w-full animate-pulse rounded-full bg-slate-100 dark:bg-slate-700" />
          <div className="h-3 w-3/4 animate-pulse rounded bg-slate-200" />
        </div>
      ))}
    </div>
  );
}
