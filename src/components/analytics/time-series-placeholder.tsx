'use client';

/**
 * TimeSeriesPlaceholder — R16-1 (김하은).
 *
 * 사용자 명시 "시계열 차트 3개 (일/주/월)" — Recharts 또는 동등.
 *
 * BE 현황 (kpi-dashboard.md §2-2 시계열 차트 ID — chart-fitting-revenue/conversion-funnel/category-roas):
 *   현 시점 BE `/api/analytics/{kpi-summary, funnel, category-comparison}` 3개는 모두
 *   **단일 시점 스냅샷**만 emit — 일/주/월 시계열 emit 미지원.
 *   kpi-dashboard.md §2-2 (granularity 정책) + §4 Q1~Q6 SQL 은 시계열용이지만 라우트로 표면화는 안 됨.
 *
 * 결정 (자기합리화 0 — 정직 표기):
 *   - 시계열 차트는 BE 구현 후 활성화. 현 단계는 placeholder 3 슬롯 (일/주/월) 시각 흔적 보존.
 *   - "기능 자체 제거" 회피 — 운영자가 향후 도래 영역 인지하도록 명시.
 *   - 각 슬롯은 KPI 카드 #1 (AI 피팅 시작률), #2~#4 (전환 깔때기), 카테고리별 ROAS 의제 명시.
 *
 * 후속 권고 (이도윤 R17+ 의제):
 *   - BE 시계열 API: GET /api/analytics/timeseries?metric=fitting_start_rate&granularity=day
 *   - granularity 정책 (kpi-dashboard.md §2-2): 30일↓=day / 180일↓=week / >180일=month.
 *   - timezone: 영속 UTC, 표시 Asia/Seoul (kpi-dashboard.md §2-3).
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import { LineChart } from 'lucide-react';

interface Slot {
  /** 'day'/'week'/'month' 한국어 라벨. */
  label: string;
  /** kpi-dashboard.md §2-1 chart ID. */
  chartId: string;
  /** 차트 의제 설명 — 운영자가 향후 도래 영역 인지. */
  description: string;
}

const SLOTS: Slot[] = [
  {
    label: '일별 시계열',
    chartId: 'chart-fitting-revenue',
    description:
      '피팅률 × 매출 (PRD §18 #9). 30일 이하 기간에서 day 단위 집계 (kpi-dashboard.md §2-2).',
  },
  {
    label: '주별 시계열',
    chartId: 'chart-conversion-funnel',
    description:
      '4단계 전환 깔때기. 30일 < 기간 ≤ 180일에서 week 단위 (ISO 8601 월요일 시작).',
  },
  {
    label: '월별 시계열',
    chartId: 'chart-category-roas',
    description:
      '카테고리별 매출 누적. 180일 초과 기간에서 month 단위.',
  },
];

export function TimeSeriesPlaceholder() {
  return (
    <div
      role="note"
      aria-label="시계열 차트 BE 미구현 안내"
      className="space-y-3"
    >
      {/* Z-21 fix (2026-05-26) — D-Z-CIG-010/035 dev 메타 운영자 노출 제거. 운영자 친화 한국어.
          R31 #7 (강유나, 2026-05-26) — dark variant. */}
      <p className="text-[11px] text-amber-700 dark:text-amber-400">
        시계열 차트(일/주/월)는 데이터 누적 후 자동 활성화됩니다.
      </p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {SLOTS.map((slot) => (
          <li
            key={slot.chartId}
            className="flex flex-col gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-600 dark:bg-slate-800"
          >
            <div className="flex items-center gap-2">
              <LineChart className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
              <h4 className="text-sm font-medium text-slate-700 dark:text-slate-200">{slot.label}</h4>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{slot.description}</p>
            <p className="mt-auto text-[10px] uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {slot.chartId}
            </p>
            <p className="text-[11px] italic text-slate-600 dark:text-slate-400">데이터 누적 후 활성</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
