'use client';

/**
 * EngagementHistoryChart — 광고 engagement velocity 시계열 차트 (R24-1 NEW-11, 김하은).
 *
 * BE 송민호 R23-3 `GET /api/admin/ads-spy/:id/engagement-history?days=N` 응답을
 * 자체 SVG `<polyline>` + `<circle>` 로 시각화. 외부 차트 라이브러리 0 — `ranking-history-chart` 패턴 정합.
 *
 * 시각 구조:
 *   - X축: 날짜 (좌=오래된 → 우=최신, BE date DESC 응답을 FE 가 reverse).
 *   - Y축: 0~1 (engagementRate · velocityScore 동일 척도 — 두 시리즈 동축 표시).
 *   - 두 시리즈: velocity (primary 톤) + engagement (emerald 톤) — 색상 단독 의존 회피 (legend 라벨 병기).
 *   - 그리드: 0/0.25/0.5/0.75/1 가이드 라인.
 *   - days 토글: 7 / 30 / 90 (운영자 인지 가능한 3분기).
 *
 * 추세 분류 (velocity 기준):
 *   - rising  : 마지막 N=min(7,일수/3) 일 평균 vs 앞 평균 > 0.05 (상승)
 *   - stable  : ±0.05 이내 (보합)
 *   - falling : < -0.05 (하락)
 *
 * isNewEntry: ad.metrics.isNewEntry 가 true 면 우상단 배지 노출 (외부 prop).
 *
 * 접근성:
 *   - `role="img"` + aria-label 풀텍스트.
 *   - sr-only `<table>` 으로 스크린리더 데이터 직접 청취 가능.
 *   - 색상 + 아이콘 + 라벨 병기 (색맹 안전).
 *
 * Tailwind 표준 클래스만 + SVG 좌표는 viewBox 기반 자동 스케일 (arbitrary value 0).
 */
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Sparkles } from 'lucide-react';
import { useEngagementHistory } from '@/hooks/use-engagement-history';
import type { AdEngagementHistoryRow } from '@/types';

// SVG viewBox 표준 — ranking-history-chart 와 동일 (시각 일관).
const VB_WIDTH = 600;
const VB_HEIGHT = 220;
const PAD_LEFT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PLOT_WIDTH = VB_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = VB_HEIGHT - PAD_TOP - PAD_BOTTOM;

const DAYS_OPTIONS = [7, 30, 90] as const;
type DaysOption = (typeof DAYS_OPTIONS)[number];

/** 추세 분류 — 마지막 구간 평균 vs 앞 구간 평균 차이 (0.05 임계). */
type VelocityTrend = 'rising' | 'stable' | 'falling';

const TREND_META: Record<
  VelocityTrend,
  { label: string; tone: string; Icon: typeof ArrowUp }
> = {
  rising: {
    label: '상승세',
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    Icon: ArrowUp,
  },
  stable: {
    label: '보합세',
    tone: 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
    Icon: ArrowRight,
  },
  falling: {
    label: '하락세',
    tone: 'bg-amber-50 text-amber-700 border border-amber-200',
    Icon: ArrowDown,
  },
};

interface PlotPoint {
  x: number;
  yVelocity: number | null;
  yEngagement: number | null;
  rawVelocity: number | null;
  rawEngagement: number | null;
  date: string;
}

/** items 를 (x, y0, y1) 좌표 배열로 — 오래된 → 최신 정렬. */
function computePlotPoints(items: AdEngagementHistoryRow[]): PlotPoint[] {
  if (items.length === 0) return [];
  // BE 응답은 date DESC — FE 차트는 ASC 로 reverse
  const ascending = items.slice().reverse();
  const n = ascending.length;

  return ascending.map((it, idx) => {
    const x = PAD_LEFT + (PLOT_WIDTH * idx) / Math.max(1, n - 1);
    const yVelocity =
      typeof it.velocityScore === 'number'
        ? PAD_TOP + PLOT_HEIGHT - PLOT_HEIGHT * Math.max(0, Math.min(1, it.velocityScore))
        : null;
    const yEngagement =
      typeof it.engagementRate === 'number'
        ? PAD_TOP + PLOT_HEIGHT - PLOT_HEIGHT * Math.max(0, Math.min(1, it.engagementRate))
        : null;
    return {
      x,
      yVelocity,
      yEngagement,
      rawVelocity: it.velocityScore,
      rawEngagement: it.engagementRate,
      date: it.date,
    };
  });
}

/** 추세 분류 — velocity 기준 마지막 1/3 구간 평균 vs 앞 2/3 평균. */
function classifyTrend(items: AdEngagementHistoryRow[]): VelocityTrend {
  if (items.length < 3) return 'stable';
  const ascending = items.slice().reverse();
  const velocities = ascending
    .map((it) => it.velocityScore)
    .filter((v): v is number => typeof v === 'number');
  if (velocities.length < 3) return 'stable';

  const splitIdx = Math.floor((velocities.length * 2) / 3);
  const earlyAvg =
    velocities.slice(0, splitIdx).reduce((a, b) => a + b, 0) / Math.max(1, splitIdx);
  const lateAvg =
    velocities.slice(splitIdx).reduce((a, b) => a + b, 0) /
    Math.max(1, velocities.length - splitIdx);

  const delta = lateAvg - earlyAvg;
  if (delta > 0.05) return 'rising';
  if (delta < -0.05) return 'falling';
  return 'stable';
}

interface Props {
  adSnapshotId: string;
  /** 광고 metrics 의 isNewEntry — true 시 우상단 NEW 배지. 외부 광고 카드 metric 우선. */
  isNewEntry?: boolean;
}

export function EngagementHistoryChart({ adSnapshotId, isNewEntry }: Props) {
  const [days, setDays] = useState<DaysOption>(30);
  const { data, isLoading, isError, error, refetch } = useEngagementHistory(
    adSnapshotId,
    days,
  );

  const points = useMemo(
    () => (data?.items ? computePlotPoints(data.items) : []),
    [data?.items],
  );

  const trend = useMemo(
    () => (data?.items ? classifyTrend(data.items) : 'stable'),
    [data?.items],
  );

  // polyline points 문자열 — null 인 점은 건너뛰기 (segment 분할).
  const velocitySegments = useMemo(
    () => buildPolylineSegments(points, 'yVelocity'),
    [points],
  );
  const engagementSegments = useMemo(
    () => buildPolylineSegments(points, 'yEngagement'),
    [points],
  );

  // 통계 — velocity / engagement 평균·최대
  const stats = useMemo(() => {
    if (points.length === 0) return null;
    const velocities = points
      .map((p) => p.rawVelocity)
      .filter((v): v is number => typeof v === 'number');
    const engagements = points
      .map((p) => p.rawEngagement)
      .filter((e): e is number => typeof e === 'number');
    return {
      velocityAvg:
        velocities.length > 0
          ? velocities.reduce((a, b) => a + b, 0) / velocities.length
          : null,
      velocityMax: velocities.length > 0 ? Math.max(...velocities) : null,
      engagementAvg:
        engagements.length > 0
          ? engagements.reduce((a, b) => a + b, 0) / engagements.length
          : null,
      engagementMax: engagements.length > 0 ? Math.max(...engagements) : null,
      count: points.length,
    };
  }, [points]);

  // Y축 가이드 — 5단계 (0 / 0.25 / 0.5 / 0.75 / 1).
  const yGuides = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((value) => {
      const y = PAD_TOP + PLOT_HEIGHT - PLOT_HEIGHT * value;
      return { value, y };
    });
  }, []);

  const trendMeta = TREND_META[trend];
  const TrendIcon = trendMeta.Icon;

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label="광고 Engagement Velocity 시계열"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Engagement Velocity 추이
          </h3>
          {isNewEntry && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white"
              aria-label="최근 7일 신규 진입 광고"
            >
              <Sparkles className="h-3 w-3" aria-hidden />
              NEW
            </span>
          )}
          {/* 추세 칩 (3분기) — 색상 + 아이콘 + 라벨 병기 */}
          {!isLoading && !isError && points.length > 0 && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${trendMeta.tone}`}
              role="status"
              aria-label={`Velocity 추세: ${trendMeta.label}`}
            >
              <TrendIcon className="h-3 w-3" aria-hidden />
              {trendMeta.label}
            </span>
          )}
        </div>

        {/* days 토글 */}
        <div
          className="inline-flex items-center gap-1 rounded-md border bg-slate-50 dark:bg-slate-800 p-0.5"
          role="group"
          aria-label="기간 선택"
        >
          {DAYS_OPTIONS.map((opt) => {
            const active = opt === days;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                aria-pressed={active}
                className={`inline-flex min-h-11 items-center justify-center rounded px-3 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
                }`}
              >
                {opt}일
              </button>
            );
          })}
        </div>
      </div>

      {/* 시리즈 legend — 두 색상 의미 명시 (색맹 안전) */}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 bg-primary"
            aria-hidden
          />
          Velocity
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 bg-emerald-600"
            aria-hidden
          />
          참여율 (Engagement Rate)
        </span>
      </div>

      {isLoading ? (
        <div
          className="flex h-40 items-center justify-center rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 text-sm text-slate-500 dark:text-slate-400"
          role="status"
          aria-live="polite"
        >
          시계열 불러오는 중…
        </div>
      ) : isError ? (
        <div
          className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed bg-red-50 text-sm text-red-700"
          role="alert"
        >
          <span>시계열 데이터를 가져올 수 없습니다.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="min-h-11 rounded-md border border-red-300 bg-white dark:bg-slate-900 px-2 py-0.5 text-xs text-red-700 hover:bg-red-100"
          >
            재시도
          </button>
          <span className="text-[11px] text-red-600">{error?.message}</span>
        </div>
      ) : points.length === 0 ? (
        <div
          className="flex h-40 flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 text-sm text-slate-500 dark:text-slate-400"
          role="note"
        >
          <span className="font-medium text-slate-600 dark:text-slate-300">시계열 데이터 없음</span>
          <span className="text-xs">
            cron / worker 가 engagement metric 을 push 하면 본 영역에 표시됩니다.
          </span>
        </div>
      ) : (
        <>
          <div
            role="img"
            aria-label={
              stats
                ? `최근 ${days}일 Engagement Velocity 시계열. ` +
                  `velocity 평균 ${formatScore(stats.velocityAvg)}, 최대 ${formatScore(stats.velocityMax)}. ` +
                  `참여율 평균 ${formatPct(stats.engagementAvg)}, 최대 ${formatPct(stats.engagementMax)}. ` +
                  `추세: ${trendMeta.label}.`
                : `최근 ${days}일 시계열`
            }
            className="w-full"
          >
            <svg
              viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
              className="h-56 w-full"
              aria-hidden
            >
              {/* Y축 가이드 라인 + 라벨 */}
              {yGuides.map((g) => (
                <g key={g.value}>
                  <line
                    x1={PAD_LEFT}
                    x2={VB_WIDTH - PAD_RIGHT}
                    y1={g.y}
                    y2={g.y}
                    className="stroke-slate-200"
                    strokeDasharray="2 4"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={g.y + 3}
                    textAnchor="end"
                    className="fill-slate-600 text-[10px]"
                  >
                    {g.value.toFixed(2)}
                  </text>
                </g>
              ))}

              {/* X축 base 라인 */}
              <line
                x1={PAD_LEFT}
                x2={VB_WIDTH - PAD_RIGHT}
                y1={PAD_TOP + PLOT_HEIGHT}
                y2={PAD_TOP + PLOT_HEIGHT}
                className="stroke-slate-300"
                strokeWidth={1}
              />

              {/* Velocity 시계열 (primary) */}
              {velocitySegments.map((seg, i) => (
                <polyline
                  key={`vel-${i}`}
                  points={seg}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="stroke-primary"
                />
              ))}

              {/* Engagement 시계열 (emerald) */}
              {engagementSegments.map((seg, i) => (
                <polyline
                  key={`eng-${i}`}
                  points={seg}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray="4 3"
                  className="stroke-emerald-600"
                />
              ))}

              {/* 데이터 점 (velocity primary) */}
              {points.map((p, i) =>
                p.yVelocity !== null ? (
                  <circle
                    key={`vel-pt-${p.date}-${i}`}
                    cx={p.x}
                    cy={p.yVelocity}
                    r={3}
                    className="fill-primary"
                  >
                    <title>
                      {formatDate(p.date)}: velocity {formatScore(p.rawVelocity)}
                    </title>
                  </circle>
                ) : null,
              )}

              {/* 데이터 점 (engagement emerald) */}
              {points.map((p, i) =>
                p.yEngagement !== null ? (
                  <circle
                    key={`eng-pt-${p.date}-${i}`}
                    cx={p.x}
                    cy={p.yEngagement}
                    r={2.5}
                    className="fill-emerald-600"
                  >
                    <title>
                      {formatDate(p.date)}: 참여율 {formatPct(p.rawEngagement)}
                    </title>
                  </circle>
                ) : null,
              )}
            </svg>
          </div>

          {/* 통계 요약 */}
          {stats && (
            <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200 dark:border-slate-700 pt-2 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Velocity 평균</dt>
                <dd className="font-semibold tabular-nums text-primary">
                  {formatScore(stats.velocityAvg)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Velocity 최대</dt>
                <dd className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {formatScore(stats.velocityMax)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">참여율 평균</dt>
                <dd className="font-semibold tabular-nums text-emerald-700">
                  {formatPct(stats.engagementAvg)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">참여율 최대</dt>
                <dd className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {formatPct(stats.engagementMax)}
                </dd>
              </div>
            </dl>
          )}

          {/* sr-only 데이터 표 — 스크린리더 접근 */}
          <table className="sr-only">
            <caption>최근 {days}일 Engagement Velocity 데이터</caption>
            <thead>
              <tr>
                <th scope="col">날짜</th>
                <th scope="col">Velocity</th>
                <th scope="col">참여율</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={`${p.date}-${i}`}>
                  <td>{formatDate(p.date)}</td>
                  <td>{formatScore(p.rawVelocity)}</td>
                  <td>{formatPct(p.rawEngagement)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/**
 * polyline 좌표를 null 구간 기준으로 segment 배열로 분할.
 *
 * null 인 데이터 점은 선이 끊기도록 — segment 별로 별도 polyline 렌더.
 */
function buildPolylineSegments(
  points: PlotPoint[],
  yField: 'yVelocity' | 'yEngagement',
): string[] {
  const segments: string[] = [];
  let current: string[] = [];
  for (const p of points) {
    const y = p[yField];
    if (y === null) {
      if (current.length > 1) segments.push(current.join(' '));
      current = [];
      continue;
    }
    current.push(`${p.x},${y}`);
  }
  if (current.length > 1) segments.push(current.join(' '));
  return segments;
}

/** ISO 8601 → 'M/D' (한국식 짧은 표기). */
function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  } catch {
    return iso.slice(0, 10);
  }
}

/** velocity score 0~1 → 'X.XX' (소수 2자리). null → '—'. */
function formatScore(value: number | null): string {
  if (typeof value !== 'number') return '—';
  return value.toFixed(2);
}

/** engagement rate 0~1 → 'X.X%' (소수 1자리). null → '—'. */
function formatPct(value: number | null): string {
  if (typeof value !== 'number') return '—';
  return `${(value * 100).toFixed(1)}%`;
}
