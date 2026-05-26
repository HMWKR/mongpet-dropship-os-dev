'use client';

/**
 * CategoryComparison — R16-1 (김하은). 4 카테고리 비교 누적 막대.
 *
 * BE `/api/analytics/category-comparison` categories[] 4개 (APPAREL/HARNESS/LEASH/ACCESSORY) 시각화.
 *
 * 운영자가 한 시야에:
 *   - 카테고리별 후보 수 (가로 막대 폭, 최대값 기준 정규화)
 *   - 승인 비율 (배지)
 *   - 평균 점수 (오른쪽 텍스트)
 *   - 평균 마진율 (오른쪽 텍스트)
 *
 * 4 카테고리는 항상 4행 노출 (0건도 0으로 표시 — kpi-dashboard.md §6 테스트 #3 정합).
 * 운영자가 데이터 부재 자체를 인지하도록 — 자기합리화 0 회피.
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import type { CategoryComparisonRow } from '@/types';

const CATEGORY_LABEL: Record<string, string> = {
  APPAREL: '의류',
  HARNESS: '하네스',
  LEASH: '리드줄',
  ACCESSORY: '액세서리',
};

/** 카테고리별 색상 — 4종 시각 분리. */
const CATEGORY_COLOR: Record<string, string> = {
  APPAREL: 'bg-indigo-500',
  HARNESS: 'bg-blue-500',
  LEASH: 'bg-purple-500',
  ACCESSORY: 'bg-pink-500',
};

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
  categories: CategoryComparisonRow[];
}

export function CategoryComparison({ categories }: Props) {
  if (categories.length === 0) {
    return (
      <p className="rounded-md border border-dashed bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
        카테고리 비교 데이터가 없습니다.
      </p>
    );
  }

  // 최대 후보 수 기준 정규화 (0 시 모든 막대 0% 폭).
  const maxCount = categories.reduce((m, c) => Math.max(m, c.candidateCount), 0);

  // sr-only table summary — 전체 카테고리 비교 풀텍스트.
  const tableSummary = categories
    .map(
      (row) =>
        `${CATEGORY_LABEL[row.code] ?? row.code} ${row.candidateCount.toLocaleString('ko-KR')}건 (승인율 ${formatRate(row.approveRate)})`,
    )
    .join(', ');

  return (
    <div
      role="img"
      aria-label="카테고리별 후보 수 비교 막대 그래프"
      className="flex flex-col gap-3"
    >
      <ul className="flex flex-col gap-3">
        {categories.map((row) => {
          const pct = maxCount > 0 ? (row.candidateCount / maxCount) * 100 : 0;
          const widthClass = widthClassFromPercent(pct);
          const color = CATEGORY_COLOR[row.code] ?? 'bg-slate-500';
          const label = CATEGORY_LABEL[row.code] ?? row.code;
          const ariaText = `${label} 후보 ${row.candidateCount.toLocaleString('ko-KR')}건, 승인 ${row.approvedCount.toLocaleString('ko-KR')}건, 승인율 ${formatRate(row.approveRate)}`;

          return (
            <li key={row.code} className="flex flex-col gap-1.5">
              {/* 라벨 + 카운트 */}
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-hidden />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">({row.code})</span>
                </div>
                <span className="tabular-nums text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {row.candidateCount.toLocaleString('ko-KR')}건
                </span>
              </div>
              {/* 막대 */}
              <div
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                aria-valuetext={ariaText}
                aria-label={`${label} 후보 수 막대`}
                className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
              >
                <div className={`h-full ${color} ${widthClass}`} />
              </div>
              {/* 보조 메트릭 — 승인율 / 평균 점수 / 평균 마진율 */}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  승인율{' '}
                  <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                    {formatRate(row.approveRate)}
                  </span>
                </span>
                <span>
                  평균 점수{' '}
                  <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                    {row.avgScore !== null ? row.avgScore.toFixed(1) : 'N/A'}
                  </span>
                </span>
                <span>
                  평균 마진율{' '}
                  <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                    {formatRate(row.avgMarginRate)}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {/*
        R31 #4 sr-only data table (윤지아 + 김하은, 2026-05-26):
          WCAG 1.3.1 Info and Relationships A — meter 카테고리별 청취 외 전체 표 비교.
          6 컬럼 — 카테고리 / 코드 / 후보 수 / 승인 수 / 승인율 / 평균 점수 / 평균 마진율 (7 컬럼).
      */}
      <table className="sr-only">
        <caption>카테고리별 후보 비교 데이터 표 — {tableSummary}</caption>
        <thead>
          <tr>
            <th scope="col">카테고리</th>
            <th scope="col">코드</th>
            <th scope="col">후보 수</th>
            <th scope="col">승인 수</th>
            <th scope="col">승인율</th>
            <th scope="col">평균 점수</th>
            <th scope="col">평균 마진율</th>
          </tr>
        </thead>
        <tbody>
          {categories.map((row) => (
            <tr key={row.code}>
              <th scope="row">{CATEGORY_LABEL[row.code] ?? row.code}</th>
              <td>{row.code}</td>
              <td>{row.candidateCount.toLocaleString('ko-KR')}건</td>
              <td>{row.approvedCount.toLocaleString('ko-KR')}건</td>
              <td>{formatRate(row.approveRate)}</td>
              <td>{row.avgScore !== null ? row.avgScore.toFixed(1) : 'N/A'}</td>
              <td>{formatRate(row.avgMarginRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
