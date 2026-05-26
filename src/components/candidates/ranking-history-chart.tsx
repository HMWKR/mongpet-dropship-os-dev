'use client';

/**
 * RankingHistoryChart — 후보 일간 순위 시계열 차트 (R17-1, 김하은).
 *
 * BE 송민호 R16-2 `/candidates/:id/ranking-history?days=N` 응답을 SVG `<polyline>` + `<circle>` 로 시각화.
 *
 * 사용자 명시 "자체 SVG 또는 동등" — recharts/chart.js 등 외부 의존성 0 (kpi-dashboard 패턴 정합).
 *
 * 시각 구조:
 *   - X축: 날짜 (좌=오래된 → 우=최신, BE date desc 응답을 FE 가 reverse).
 *   - Y축: rank (1=상단, 큰 숫자=하단) — 순위는 작을수록 좋으므로 Y축 반전.
 *   - 선: primary 톤 polyline + 데이터 점 circle (rank null 인 날짜는 건너뜀).
 *   - 그리드: Y축 가이드 라인 4단계 (1위/N/2N/3N/4N=최저).
 *   - days 토글: 7 / 30 / 90 (사용자 명시 그대로).
 *
 * 데이터 부재 (items.length === 0) — placeholder ("순위 데이터 없음. 일간 산정 누적 후 표시").
 *
 * 접근성:
 *   - `role="img"` + aria-label 풀텍스트 ("최근 30일 순위 시계열, 최고 N위, 최저 M위").
 *   - 데이터 표는 sr-only `<table>` 으로 스크린리더가 직접 청취 가능.
 *
 * Tailwind 표준 클래스만 + SVG 좌표는 viewBox 기반 자동 스케일 (arbitrary value 0).
 */
import { useMemo, useState } from 'react';
import { useRankingHistory } from '@/hooks/use-ranking-history';
import type { RankingHistoryItem } from '@/types';

// SVG viewBox 표준 — 차트 영역 padding 0, 외곽 padding 은 컨테이너로.
const VB_WIDTH = 600;
const VB_HEIGHT = 200;
const PAD_LEFT = 32;
const PAD_RIGHT = 8;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;
const PLOT_WIDTH = VB_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = VB_HEIGHT - PAD_TOP - PAD_BOTTOM;

const DAYS_OPTIONS = [7, 30, 90] as const;
type DaysOption = (typeof DAYS_OPTIONS)[number];

interface PlotPoint {
  x: number;
  y: number;
  rank: number;
  date: string;
}

/** items 을 (x, y) 좌표 배열로 — 오래된 → 최신 정렬. */
function computePlotPoints(
  items: RankingHistoryItem[],
  maxRank: number,
): PlotPoint[] {
  if (items.length === 0) return [];
  // BE 응답은 date desc — FE 는 시계열 차트라 asc 로 reverse
  const ascending = items.slice().reverse();
  // 유효 데이터 (rank not null) 만 점으로
  const valid = ascending.filter((it) => typeof it.rank === 'number');
  if (valid.length === 0) return [];

  // X축 — 인덱스 기반 균등 분할 (date 간격 무시 — 일별 누적이 표준)
  const n = ascending.length;
  return valid.map((it) => {
    const idx = ascending.indexOf(it);
    const x = PAD_LEFT + (PLOT_WIDTH * idx) / Math.max(1, n - 1);
    // Y축 반전: rank=1 → top (PAD_TOP), rank=maxRank → bottom (PAD_TOP + PLOT_HEIGHT)
    const rankClamped = Math.max(1, Math.min(maxRank, it.rank as number));
    const y =
      PAD_TOP + (PLOT_HEIGHT * (rankClamped - 1)) / Math.max(1, maxRank - 1);
    return { x, y, rank: rankClamped, date: it.date };
  });
}

interface Props {
  candidateId: string | undefined;
}

export function RankingHistoryChart({ candidateId }: Props) {
  const [days, setDays] = useState<DaysOption>(30);
  const { data, isLoading, isError, error, refetch } = useRankingHistory(
    candidateId,
    days,
  );

  // 최저 순위 (가장 큰 rank 값) — Y축 최하단 기준
  const maxRank = useMemo(() => {
    if (!data?.items || data.items.length === 0) return 20;
    const ranks = data.items
      .map((it) => it.rank)
      .filter((r): r is number => typeof r === 'number');
    if (ranks.length === 0) return 20;
    return Math.max(...ranks, 10); // 최소 10위까지는 보여줘 시각 압박 회피
  }, [data?.items]);

  const points = useMemo(
    () => (data?.items ? computePlotPoints(data.items, maxRank) : []),
    [data?.items, maxRank],
  );

  // polyline points 문자열
  const polylineStr = useMemo(
    () => points.map((p) => `${p.x},${p.y}`).join(' '),
    [points],
  );

  // 통계 — 최고 / 최저 / 평균 (aria-label 자료)
  const stats = useMemo(() => {
    if (points.length === 0) return null;
    const ranks = points.map((p) => p.rank);
    const best = Math.min(...ranks);
    const worst = Math.max(...ranks);
    const avg = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    return { best, worst, avg: Math.round(avg * 10) / 10, count: ranks.length };
  }, [points]);

  // Y축 가이드 — 4단계 (1, maxRank/4, maxRank/2, 3*maxRank/4, maxRank)
  const yGuides = useMemo(() => {
    const step = (maxRank - 1) / 4;
    return Array.from({ length: 5 }, (_, i) => {
      const rank = Math.round(1 + step * i);
      const y = PAD_TOP + (PLOT_HEIGHT * (rank - 1)) / Math.max(1, maxRank - 1);
      return { rank, y };
    });
  }, [maxRank]);

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label="후보 일간 순위 시계열"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">순위 추이</h3>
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

      {isLoading ? (
        <div
          className="flex h-40 items-center justify-center rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 text-sm text-slate-500 dark:text-slate-400"
          role="status"
          aria-live="polite"
        >
          순위 데이터 불러오는 중…
        </div>
      ) : isError ? (
        <div
          className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed bg-red-50 text-sm text-red-700"
          role="alert"
        >
          <span>순위 데이터를 가져올 수 없습니다.</span>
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
          <span className="font-medium text-slate-600 dark:text-slate-300">순위 데이터 없음</span>
          <span className="text-xs">
            BE 가 일간 순위를 산정하면 본 영역에 시계열이 표시됩니다.
          </span>
        </div>
      ) : (
        <>
          <div
            role="img"
            aria-label={
              stats
                ? `최근 ${days}일 순위 시계열. 최고 ${stats.best}위, 최저 ${stats.worst}위, 평균 ${stats.avg}위 (${stats.count}개 데이터)`
                : `최근 ${days}일 순위 시계열`
            }
            className="w-full"
          >
            <svg
              viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
              className="h-48 w-full"
              aria-hidden
            >
              {/* Y축 가이드 라인 + 라벨 */}
              {yGuides.map((g) => (
                <g key={g.rank}>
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
                    {g.rank}위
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

              {/* 시계열 polyline */}
              <polyline
                points={polylineStr}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-primary"
              />

              {/* 데이터 점 (circle) */}
              {points.map((p, i) => (
                <circle
                  key={`${p.date}-${i}`}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  className="fill-primary"
                >
                  <title>
                    {formatDate(p.date)}: {p.rank}위
                  </title>
                </circle>
              ))}
            </svg>
          </div>

          {/* 통계 요약 */}
          {stats && (
            <dl className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-200 dark:border-slate-700 pt-2 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">최고</dt>
                <dd className="font-semibold tabular-nums text-emerald-700">
                  {stats.best}위
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">평균</dt>
                <dd className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {stats.avg}위
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">최저</dt>
                <dd className="font-semibold tabular-nums text-amber-700">
                  {stats.worst}위
                </dd>
              </div>
            </dl>
          )}

          {/* sr-only 데이터 표 — 스크린리더 접근 */}
          <table className="sr-only">
            <caption>최근 {days}일 일간 순위 데이터</caption>
            <thead>
              <tr>
                <th scope="col">날짜</th>
                <th scope="col">순위</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={`${p.date}-${i}`}>
                  <td>{formatDate(p.date)}</td>
                  <td>{p.rank}위</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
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
