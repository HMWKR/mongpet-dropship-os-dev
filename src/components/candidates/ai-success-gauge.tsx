'use client';

/**
 * AiSuccessGauge — Winning Products 큐 카드용 RadialBar 게이지 (R17-1, 김하은).
 *
 * 사용자 명시 "RadialBar 또는 자체 SVG" — 외부 차트 라이브러리(recharts/chart.js) 도입 0,
 * 자체 SVG `<circle stroke-dasharray>` 패턴으로 도넛 게이지 표현.
 *
 * 시각 구조:
 *   - 원형 게이지 (외경 64×64, radius 28, stroke 8) — 0~100 점수를 호 길이로.
 *   - 중앙 텍스트 큰 폰트 점수 + 작은 폰트 '점'.
 *   - 점수 임계 색상 — score ≥ 80 emerald (Winning) / 60-79 amber (Promising) / < 60 slate (보통).
 *
 * 접근성:
 *   - role="meter" + aria-valuenow / aria-valuemin / aria-valuemax / aria-valuetext (한국어).
 *
 * Tailwind 표준 클래스만 사용 — SVG attribute(strokeDasharray/strokeDashoffset) 는 inline style 회피하고
 * 직접 SVG 속성. circumference 는 const 상수.
 *
 * AnalyticsDecisionDonut 와 동일 패턴 (인사이트 2026-05-24).
 */

interface Props {
  /** 0~100 AI 성공 점수. null 시 '미산정' 표시. */
  score: number | null | undefined;
  /** 게이지 라벨 (스크린리더용). 기본 'AI 성공 점수'. */
  label?: string;
}

// SVG 도형 상수 — viewBox 64×64, center 32, radius 28
const VIEWBOX = 64;
const CENTER = 32;
const RADIUS = 28;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS; // ≈ 175.93

/** 점수 → stroke 색상 (R26-1 a11y-safe 토큰 — graphic 3:1 보장). */
function scoreToStroke(score: number): string {
  if (score >= 80) return 'stroke-a11y-success-bar';
  if (score >= 60) return 'stroke-a11y-warning-bar';
  if (score >= 40) return 'stroke-a11y-danger-bar';
  return 'stroke-a11y-neutral-bar';
}

/** 점수 → 텍스트 색상 (시각 일관). */
function scoreToText(score: number): string {
  if (score >= 80) return 'text-emerald-700';
  if (score >= 60) return 'text-amber-700';
  if (score >= 40) return 'text-orange-700';
  return 'text-slate-600';
}

export function AiSuccessGauge({ score, label = 'AI 성공 점수' }: Props) {
  // null/미산정 — placeholder
  // R32-A (강유나, 2026-05-26) — dark variant.
  if (typeof score !== 'number') {
    return (
      <div
        className="flex h-16 w-16 flex-col items-center justify-center rounded-full border border-dashed border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
        role="img"
        aria-label={`${label} 미산정`}
      >
        <span className="text-[10px] text-slate-500 dark:text-slate-400">미산정</span>
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(100, score));
  // 호 길이 = circumference × (clamped / 100). offset = circumference - 호 길이.
  const dashOffset = CIRCUMFERENCE - (CIRCUMFERENCE * clamped) / 100;
  const strokeClass = scoreToStroke(clamped);
  const textClass = scoreToText(clamped);
  // 점수 구간 한국어 단위 명시 (R26-2 AGENDA-7) — "87점 / 100점 — 우수" 형식
  const tierLabel =
    clamped >= 80 ? '우수' : clamped >= 60 ? '유망' : clamped >= 40 ? '보통' : '미흡';
  const ariaText = `${label} ${clamped}점 / 100점 — ${tierLabel}`;

  return (
    <div
      role="meter"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={ariaText}
      className="relative h-16 w-16"
    >
      <svg
        viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
        className="h-full w-full -rotate-90"
        aria-hidden
      >
        {/* 배경 트랙 — R32-A dark variant: dark:stroke-slate-700 */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          strokeWidth={8}
          className="stroke-slate-200 dark:stroke-slate-700"
        />
        {/* 게이지 호 */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          className={strokeClass}
        />
      </svg>
      {/* 중앙 텍스트 */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-lg font-bold tabular-nums ${textClass}`}>
          {clamped}
        </span>
        <span className="text-[9px] leading-none text-slate-600 dark:text-slate-400">점</span>
      </div>
    </div>
  );
}
