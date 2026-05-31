'use client';

/**
 * TimeSeriesChart — HBA O1-C (이서현 fe-lead, 2026-05-31). 의존성 0 inline SVG 시계열.
 *
 * Recharts 등 신규 라이브러리 도입 0 — 순수 <svg> polyline. BE /api/analytics/timeseries 버킷 시각화.
 *   - 다중 시리즈 line + 정점 circle + 가로 gridline + x축 라벨(Asia/Seoul) + 범례
 *   - 전역 최대값 정규화 (동일 단위 시리즈 비교 — 깔때기 candidates/approved/exported)
 *   - null 값은 연속 구간 분할(gap) — 표본부족 정직 표기
 *   - a11y: role="img" + aria-label + sr-only data table (category-comparison 패턴 정합)
 *   - 다크모드 토큰 + Tailwind 표준 클래스만 (arbitrary value 0). 데이터 구동 색상만 inline 속성.
 *   - 빈 버킷 → "데이터 누적 후 활성" 빈 상태 (placeholder 카피 정합).
 *
 * 시간대 (kpi-dashboard.md §2-3): 영속 UTC, 표시 Asia/Seoul.
 */
import type { TimeseriesBucket, Granularity } from '@/types';

export interface ChartSeries {
  /** bucket.values 의 키. */
  key: string;
  /** 범례/표 라벨. */
  label: string;
  /** stroke hex (데이터 구동 — Tailwind arbitrary 아님). */
  color: string;
}

interface Props {
  buckets: TimeseriesBucket[];
  granularity: Granularity;
  series: ChartSeries[];
  /** 값 포맷 (기본 ko-KR 정수). 예: 비율 → '12.3%'. */
  format?: (v: number) => string;
}

const VIEW_W = 600;
const VIEW_H = 220;
const PAD_L = 10;
const PAD_R = 10;
const PAD_T = 12;
const PAD_B = 28;
const PLOT_W = VIEW_W - PAD_L - PAD_R;
const PLOT_H = VIEW_H - PAD_T - PAD_B;
const GRID_LINES = 4;
const MAX_X_TICKS = 6;

const defaultFormat = (v: number): string => v.toLocaleString('ko-KR');

/** ISO → Asia/Seoul 짧은 라벨 (day/week: MM/DD, month: YY/MM). */
function bucketLabel(iso: string, g: Granularity): string {
  const d = new Date(iso);
  if (g === 'month') {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: '2-digit',
      month: '2-digit',
    }).format(d);
  }
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function TimeSeriesChart({ buckets, granularity, series, format = defaultFormat }: Props) {
  if (buckets.length === 0) {
    return (
      <p
        role="note"
        className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[11px] text-slate-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400"
      >
        데이터 누적 후 자동 활성화됩니다.
      </p>
    );
  }

  const n = buckets.length;
  // 전역 최대값 (동일 단위 시리즈 비교). 0 방지 최소 1.
  let maxVal = 0;
  for (const b of buckets) {
    for (const s of series) {
      const v = b.values[s.key];
      if (typeof v === 'number' && v > maxVal) maxVal = v;
    }
  }
  const denom = maxVal > 0 ? maxVal : 1;

  const xAt = (i: number): number =>
    n === 1 ? PAD_L + PLOT_W / 2 : PAD_L + (i / (n - 1)) * PLOT_W;
  const yAt = (v: number): number => PAD_T + (1 - v / denom) * PLOT_H;

  // x 틱 — 최대 MAX_X_TICKS 개 균등 + 마지막 보장.
  const tickStep = Math.max(1, Math.ceil(n / MAX_X_TICKS));
  const tickIdx: number[] = [];
  for (let i = 0; i < n; i += tickStep) tickIdx.push(i);
  if (tickIdx[tickIdx.length - 1] !== n - 1) tickIdx.push(n - 1);

  // 시리즈별 polyline 구간 (null 은 gap → 연속 구간 분할).
  const seriesPaths = series.map((s) => {
    const segments: string[] = [];
    let current: string[] = [];
    buckets.forEach((b, i) => {
      const v = b.values[s.key];
      if (typeof v === 'number') {
        current.push(`${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`);
      } else if (current.length > 0) {
        segments.push(current.join(' '));
        current = [];
      }
    });
    if (current.length > 0) segments.push(current.join(' '));
    return { series: s, segments };
  });

  const ariaLabel = `${series.map((s) => s.label).join(', ')} 시계열 추세 (${n}개 구간)`;

  return (
    <div className="flex flex-col gap-2">
      {/* 범례 */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-hidden>
        {series.map((s) => (
          <li
            key={s.key}
            className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300"
          >
            <span
              className="inline-block h-2 w-3 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            {s.label}
          </li>
        ))}
      </ul>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="h-44 w-full text-slate-300 dark:text-slate-600"
        role="img"
        aria-label={ariaLabel}
        preserveAspectRatio="none"
      >
        {/* 가로 gridline */}
        {Array.from({ length: GRID_LINES + 1 }).map((_, g) => {
          const y = PAD_T + (g / GRID_LINES) * PLOT_H;
          return (
            <line
              key={g}
              x1={PAD_L}
              y1={y.toFixed(1)}
              x2={VIEW_W - PAD_R}
              y2={y.toFixed(1)}
              stroke="currentColor"
              strokeWidth={0.5}
              strokeDasharray={g === GRID_LINES ? '0' : '2 3'}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}

        {/* 시리즈 polyline + 정점 */}
        {seriesPaths.map(({ series: s, segments }) => (
          <g key={s.key}>
            {segments.map((pts, si) => (
              <polyline
                key={si}
                points={pts}
                fill="none"
                stroke={s.color}
                strokeWidth={1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {buckets.map((b, i) => {
              const v = b.values[s.key];
              if (typeof v !== 'number') return null;
              return (
                <circle key={i} cx={xAt(i).toFixed(1)} cy={yAt(v).toFixed(1)} r={1.8} fill={s.color}>
                  <title>{`${bucketLabel(b.bucketStart, granularity)} · ${s.label} ${format(v)}`}</title>
                </circle>
              );
            })}
          </g>
        ))}

        {/* x축 라벨 */}
        {tickIdx.map((i) => (
          <text
            key={i}
            x={xAt(i).toFixed(1)}
            y={VIEW_H - 8}
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400"
            fontSize={9}
          >
            {bucketLabel(buckets[i]!.bucketStart, granularity)}
          </text>
        ))}
      </svg>

      {/* sr-only data table — WCAG 1.3.1 (category-comparison 패턴 정합). */}
      <table className="sr-only">
        <caption>{series.map((s) => s.label).join(' / ')} 시계열 데이터 표</caption>
        <thead>
          <tr>
            <th scope="col">구간</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.bucketStart}>
              <th scope="row">{bucketLabel(b.bucketStart, granularity)}</th>
              {series.map((s) => {
                const v = b.values[s.key];
                return <td key={s.key}>{typeof v === 'number' ? format(v) : 'N/A'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
