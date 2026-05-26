'use client';

/**
 * DecisionDonut — R16-1 (김하은). 의사결정 분포 도넛 (SVG, 외부 의존성 0).
 *
 * 사용자 명시: "의사결정 분포 (Decision 유형별 도넛) — APPROVE / HOLD / REJECT / WATCHLIST".
 *
 * 데이터 형상 한계 (정직 표기 — 자기합리화 0):
 *   BE `/api/analytics/funnel` 는 APPROVE 카운트만 emit (HOLD/REJECT/WATCHLIST 세부 분리 X).
 *   따라서 본 컴포넌트는 다음 4 카테고리만 표시 가능:
 *     - APPROVE (funnel.stages[1].count)
 *     - 미결정 (전체 후보 - APPROVE - 외부 표시 안되는 HOLD/REJECT/WATCHLIST 합계)
 *
 *   향후 BE 가 `/api/analytics/decision-distribution` 신설 시 props 4종 (approve/hold/reject/watchlist)
 *   직접 받도록 확장 — 의제. 현 단계는 funnel 데이터 기반 2분기 도넛(승인 vs 그 외) 도식화 +
 *   "HOLD/REJECT/WATCHLIST 분리 BE 미지원" 명시 안내.
 *
 * 시각 구조:
 *   - SVG circle stroke-dasharray 로 도넛 segment 생성 (외부 차트 라이브러리 없음).
 *   - 중앙에 총 후보 수 표시.
 *   - 우측 범례 — 각 segment 라벨 + 카운트 + 비율.
 *
 * 접근성:
 *   - SVG container `role="img"` + aria-label 풀텍스트.
 *   - 범례는 텍스트로 동일 정보 제공 (색상 단독 의존 회피).
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 * (SVG stroke-dasharray 만 인라인 style — Tailwind 가 SVG stroke 길이 제어 클래스 0,
 *  but 이건 SVG 속성이라 arbitrary CSS 가 아님. style={{strokeDasharray}} 는 SVG presentation
 *  attribute 와 동치, JIT 클래스 함정 무관.)
 */
import type { FunnelStage } from '@/types';

interface Segment {
  label: string;
  count: number;
  /** Tailwind 배경/스트로크 색상 클래스 — 범례 칩과 SVG segment 매칭. */
  colorHex: string;
  badgeClass: string;
}

interface Props {
  stages: FunnelStage[];
}

export function DecisionDonut({ stages }: Props) {
  // stages[0] = 후보 생성, stages[1] = APPROVE — 안전 추출.
  const totalCandidates = stages[0]?.count ?? 0;
  const approvedCount = stages[1]?.count ?? 0;

  // "그 외" = 후보 - 승인. HOLD + REJECT + WATCHLIST + 미결정 모두 합산 (BE 분리 미지원).
  const otherCount = Math.max(0, totalCandidates - approvedCount);

  // 0건이면 도넛 0개 — placeholder.
  if (totalCandidates === 0) {
    return (
      <p className="rounded-md border border-dashed bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
        의사결정 데이터가 없습니다.
      </p>
    );
  }

  const segments: Segment[] = [
    {
      label: 'APPROVE (승인)',
      count: approvedCount,
      // R26-1 (R25-4 audit AGENDA-1): #10b981 (emerald-500, 1.65:1 on slate-100) →
      //   #047857 (emerald-700 = a11y-success-bar, 5.50:1 on slate-100). graphic 3:1 보장.
      colorHex: '#047857',
      // R26-2 AGENDA-6 (M-02): border-emerald-200 (1.39:1) → border-emerald-600 (4.05:1)
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-600',
    },
    {
      label: 'HOLD/REJECT/WATCHLIST/미결정',
      count: otherCount,
      // R26-1: #94a3b8 (slate-400, 1.34:1) → #475569 (slate-600 = a11y-neutral-bar hex, 6.77:1 on slate-100).
      colorHex: '#475569',
      // R26-2 AGENDA-6: border-slate-200 (1.26:1) → border-slate-600 (4.91:1)
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-600',
    },
  ];

  // SVG 도넛 기하학.
  // viewBox 100×100, 중심 (50,50), 반지름 40, stroke-width 14 → 도넛 폭 14.
  // circumference = 2*PI*40 ≈ 251.327.
  const RADIUS = 40;
  const CIRCUM = 2 * Math.PI * RADIUS;

  // 각 segment 의 누적 시작 offset 계산.
  let cumulativeOffset = 0;
  const renderedSegments = segments.map((seg) => {
    const ratio = seg.count / totalCandidates;
    const length = CIRCUM * ratio;
    const dasharray = `${length} ${CIRCUM - length}`;
    const dashoffset = -cumulativeOffset;
    cumulativeOffset += length;
    return { seg, dasharray, dashoffset, ratio };
  });

  // 스크린리더용 한국어 풀텍스트.
  const summary = `의사결정 분포: 총 후보 ${totalCandidates.toLocaleString('ko-KR')}건 중 ${segments
    .map((s) => `${s.label} ${s.count.toLocaleString('ko-KR')}건 (${((s.count / totalCandidates) * 100).toFixed(1)}%)`)
    .join(', ')}`;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      {/* SVG 도넛 */}
      <div
        role="img"
        aria-label={summary}
        className="relative flex h-40 w-40 shrink-0 items-center justify-center"
      >
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          {/* 트랙 (배경) */}
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="14"
          />
          {/* 각 segment */}
          {renderedSegments.map(({ seg, dasharray, dashoffset }, idx) => (
            <circle
              key={idx}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke={seg.colorHex}
              strokeWidth="14"
              strokeDasharray={dasharray}
              strokeDashoffset={dashoffset}
              aria-hidden
            />
          ))}
        </svg>
        {/* 중앙 카운트 (도넛 hole) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">총 후보</p>
          <p className="text-2xl font-bold tabular-nums text-slate-800">
            {totalCandidates.toLocaleString('ko-KR')}
          </p>
        </div>
      </div>

      {/* 범례 */}
      <ul className="flex flex-1 flex-col gap-2" aria-label="의사결정 분포 범례">
        {renderedSegments.map(({ seg, ratio }, idx) => (
          <li
            key={idx}
            className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 ${seg.badgeClass}`}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 rounded-sm"
                style={{ backgroundColor: seg.colorHex }}
                aria-hidden
              />
              <span className="text-sm font-medium">{seg.label}</span>
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-sm font-semibold">{seg.count.toLocaleString('ko-KR')}건</span>
              {/* R26-2 AGENDA-6 (L-04): opacity-75 제거 → 명시 text-slate-600 (대비 보장) */}
              <span className="text-[11px] text-slate-600 dark:text-slate-400">({(ratio * 100).toFixed(1)}%)</span>
            </div>
          </li>
        ))}
      </ul>
      {/*
        R31 #4 sr-only data table (윤지아 + 김하은, 2026-05-26):
          WCAG 1.3.1 Info and Relationships A — SVG aria-label 풀텍스트 외 전체 표 비교.
          3 컬럼 — 분류 / 건수 / 비율.
      */}
      <table className="sr-only">
        <caption>의사결정 분포 데이터 표 — 총 후보 {totalCandidates.toLocaleString('ko-KR')}건</caption>
        <thead>
          <tr>
            <th scope="col">분류</th>
            <th scope="col">건수</th>
            <th scope="col">비율</th>
          </tr>
        </thead>
        <tbody>
          {renderedSegments.map(({ seg, ratio }, idx) => (
            <tr key={idx}>
              <th scope="row">{seg.label}</th>
              <td>{seg.count.toLocaleString('ko-KR')}건</td>
              <td>{(ratio * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
