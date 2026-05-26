'use client';

/**
 * AdScoreGauge — R14-FE NEW-3 (김하은).
 *
 * AI Success Score 0~100 게이지 — `OpportunityScore` 의 ScoreGauge 와 시각 일관.
 *
 * 점수 산정 (BE `calculateAiScore`):
 *   velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10 (총 100).
 *
 * 색상 임계 (R26-1 a11y-safe 토큰 — graphic 3:1 보장):
 *   - >= 70 : bg-a11y-success-bar (emerald-700) — 유망 광고
 *   - 40-69 : bg-a11y-warning-bar (amber-700)   — 보통
 *   - < 40  : bg-a11y-danger-bar  (red-700)     — 약한 신호
 *
 * 접근성:
 *   - `role="meter"` + `aria-valuenow/min/max` + `aria-label` — 스크린리더가 숫자 직접 청취.
 *   - 시각 외 보조 신호로 `aria-valuetext` 한국어 안내 ("AI 점수 78점, 유망").
 *
 * `null` 점수 (BE sync 미호출 legacy) 시 '—' 표시 + dashed 게이지.
 */
import type { ReactNode } from 'react';

interface Props {
  /** 0~100 점수. null 시 미산정 안내. */
  score: number | null;
  /** 라벨 변형 — 'compact' 는 점수만, 'detailed' 는 점수+카테고리 라벨. */
  variant?: 'compact' | 'detailed';
  /** 게이지 위 라벨 — default 'AI Success Score'. */
  label?: ReactNode;
}

const TIER = (score: number): { color: string; label: string } => {
  if (score >= 70) return { color: 'bg-a11y-success-bar', label: '유망' };
  if (score >= 40) return { color: 'bg-a11y-warning-bar', label: '보통' };
  return { color: 'bg-a11y-danger-bar', label: '약함' };
};

export function AdScoreGauge({ score, variant = 'detailed', label = 'AI Success Score' }: Props) {
  // R32-A (강유나, 2026-05-26) — dark variant.
  if (score === null || score === undefined) {
    // R26-2 AGENDA-9 (L-03) — null 상태는 role=img + aria-label only.
    // role=meter aria-valuenow=0 은 진짜 0점과 SR 청취 시 구별 불가 (WCAG 4.1.2).
    return (
      <div
        className="rounded-md border border-dashed bg-slate-50 px-3 py-2 dark:border-slate-600 dark:bg-slate-800"
        role="img"
        aria-label="AI Success Score 미산정 — sync 미호출"
      >
        <div className="flex items-end justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
          <span className="text-base font-semibold tabular-nums text-slate-600 dark:text-slate-300" aria-hidden>—</span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" aria-hidden>
          <div className="h-full w-0 bg-slate-300 dark:bg-slate-600" />
        </div>
        <p className="mt-1 text-[10px] leading-tight text-slate-600 dark:text-slate-300">
          sync 미호출 — 점수 미산정
        </p>
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, score));
  const tier = TIER(pct);
  const rounded = Math.round(pct * 10) / 10;
  // R26-2 AGENDA-7 — 한국어 단위 명시 "X점 / 100점 — 라벨"
  const ariaValueText = `AI Success Score ${rounded}점 / 100점 — ${tier.label}`;

  if (variant === 'compact') {
    return (
      <div
        className="flex items-center gap-2"
        role="meter"
        aria-valuenow={rounded}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={ariaValueText}
        aria-label="AI Success Score"
      >
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
          <div className={`h-full ${tier.color}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{rounded}</span>
      </div>
    );
  }

  return (
    <div
      className="rounded-md border bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
      role="meter"
      aria-valuenow={rounded}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={ariaValueText}
      aria-label="AI Success Score"
    >
      <div className="flex items-end justify-between gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <span className="text-base font-semibold tabular-nums text-slate-800 dark:text-slate-100">{rounded}</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
        <div className={`h-full ${tier.color}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[10px] leading-tight text-slate-500 dark:text-slate-400">
        velocity 30 + engagement 25 + active 20 + category 15 + new 10 ·{' '}
        <span className="font-medium text-slate-700 dark:text-slate-200">{tier.label}</span>
      </p>
    </div>
  );
}
