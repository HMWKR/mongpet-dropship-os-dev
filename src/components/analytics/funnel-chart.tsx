'use client';

/**
 * FunnelChart — R16-1 (김하은). 4단계 깔때기 차트.
 *
 * BE `/api/analytics/funnel` 의 stages[] 4개 (후보 → APPROVE → Export → 게시) 시각화.
 *
 * 구조 — 시계열 차트 #2 "4단계 깔때기" (kpi-dashboard.md §2-1):
 *   각 단계: 라벨 + count + 직전 단계 대비 비율 + 가로 막대.
 *   - 막대 폭: 첫 단계 = 전체(100%), 나머지는 첫 단계 대비 비율(절대값).
 *   - rate (직전 단계 대비) 는 막대 옆 보조 텍스트.
 *
 * 시각 분기:
 *   - 첫 단계 = primary (기준점, 강조)
 *   - 그 외   = 슬레이트 톤 (count 만 강조, 일관 폭 비교)
 *
 * 접근성:
 *   - 차트 컨테이너 `role="img"` + aria-label (전체 요약).
 *   - 각 단계 `role="listitem"` 내부 막대 `role="meter"` + 한국어 valuetext.
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import type { FunnelStage } from '@/types';

const WIDTH_CLASSES = [
  'w-0',
  'w-1/12',
  'w-2/12',
  'w-3/12',
  'w-4/12',
  'w-5/12',
  'w-6/12',
  'w-7/12',
  'w-8/12',
  'w-9/12',
  'w-10/12',
  'w-11/12',
  'w-full',
] as const;

function widthClassFromPercent(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const idx = Math.round((clamped / 100) * 12);
  return WIDTH_CLASSES[idx]!;
}

function formatRate(rate: number | null): string {
  if (rate === null) return 'N/A';
  return `${(rate * 100).toFixed(1)}%`;
}

interface Props {
  stages: FunnelStage[];
}

export function FunnelChart({ stages }: Props) {
  if (stages.length === 0) {
    return (
      <p className="rounded-md border border-dashed bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
        분석 기간 내 후보 데이터가 없습니다.
      </p>
    );
  }

  // 첫 단계 = 100% 기준. count=0 시 모든 단계 0% 폭 (분모 0 회피).
  const base = stages[0]?.count ?? 0;
  const summary = stages
    .map((s) => `${s.name} ${s.count.toLocaleString('ko-KR')}건`)
    .join(', ');

  return (
    <div
      role="img"
      aria-label={`후보 단계별 깔때기: ${summary}`}
      className="flex flex-col gap-3"
    >
      <ul className="flex flex-col gap-3">
        {stages.map((stage, idx) => {
          const pct = base > 0 ? (stage.count / base) * 100 : 0;
          const widthClass = widthClassFromPercent(pct);
          const isFirst = idx === 0;
          // R26-1 (R25-4 audit M-10): bg-slate-500 (2.94:1 on slate-100, graphic 3:1 boundary fail)
          //   → bg-a11y-neutral-bar (slate-600 hex #475569, 6.77:1 on slate-100). 3:1+ 보장.
          const barColor = isFirst ? 'bg-primary' : 'bg-a11y-neutral-bar';
          const ariaText = `${stage.name} ${stage.count.toLocaleString('ko-KR')}건, 직전 단계 대비 ${formatRate(stage.rate)}`;

          return (
            <li
              key={stage.name}
              role="listitem"
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{stage.name}</span>
                <span className="tabular-nums text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {stage.count.toLocaleString('ko-KR')}건
                </span>
              </div>
              <div
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                aria-valuetext={ariaText}
                aria-label={`${stage.name} 깔때기 막대`}
                className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
              >
                <div className={`h-full ${barColor} ${widthClass}`} />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isFirst ? (
                  <span className="text-slate-600 dark:text-slate-300">기준 단계</span>
                ) : (
                  <>
                    직전 단계 대비{' '}
                    <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                      {formatRate(stage.rate)}
                    </span>
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {/*
        R31 #4 sr-only data table (윤지아 + 김하은, 2026-05-26):
          WCAG 1.3.1 Info and Relationships A — role=meter 단계별 청취 외 전체 표 비교.
          ranking-history-chart.tsx L294~L310 패턴 1:1 정합.
          시각 미노출 (`sr-only`), SR 전용. 4 컬럼 — 단계명 / 후보 수 / 기준 대비 % / 직전 단계 대비.
      */}
      <table className="sr-only">
        <caption>후보 단계별 깔때기 데이터 표 — {summary}</caption>
        <thead>
          <tr>
            <th scope="col">단계</th>
            <th scope="col">후보 수</th>
            <th scope="col">기준 단계 대비</th>
            <th scope="col">직전 단계 대비</th>
          </tr>
        </thead>
        <tbody>
          {stages.map((stage, idx) => {
            const basePct = base > 0 ? (stage.count / base) * 100 : 0;
            return (
              <tr key={stage.name}>
                <th scope="row">{stage.name}</th>
                <td>{stage.count.toLocaleString('ko-KR')}건</td>
                <td>{basePct.toFixed(1)}%</td>
                <td>{idx === 0 ? '기준 단계' : formatRate(stage.rate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
