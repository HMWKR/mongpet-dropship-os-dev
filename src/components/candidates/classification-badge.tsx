'use client';

/**
 * ClassificationBadge — Winning 큐 카드용 4분류 배지 (R17-1, 김하은).
 *
 * 사용자 명시 4분류: NEW / NICHE / COMPETITIVE / AVOID.
 *
 * 두 차원이 의미적으로 중복되지만 (saturation strategy 와 동일 명칭):
 *   - SaturationGauge   : 시장 포화도 점수 0~100 → 4 라벨 (시장 구조 차원).
 *   - ClassificationBadge: Winning 큐 entry 의 분류 (운영 액션 차원, BE breakdown.aiSuccessClassification).
 *
 * 운영자 멘탈 모델 통일 — 같은 4 라벨이 다른 컨텍스트에서 같은 시각 의미를 가지도록 색상 동일.
 *
 * 색상 (SaturationGauge 와 1:1 정합, WCAG AAA):
 *   - NEW         emerald-700 #047857 on emerald-50 (AAA)
 *   - NICHE       blue-700    #1D4ED8 on blue-50    (AAA)
 *   - COMPETITIVE amber-800   #92400E on amber-50   (AAA)
 *   - AVOID       red-700     #B91C1C on red-50     (AAA)
 *
 * 색상 단독 의존 회피 — 라벨 텍스트 + 아이콘 항상 병기 (색맹 사용자 안전).
 */
import { Sparkles, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { AiSuccessClassification, EntryStrategy } from '@/types';

/** 분류 종류 — Winning 분류 4종 + saturation strategy 4종 (의미 동일, 같은 시각 매핑). */
type Classification = AiSuccessClassification | EntryStrategy;

const CLASSIFICATION_META: Record<
  Classification,
  { label: string; tone: string; Icon: typeof Sparkles; description: string }
> = {
  // Winning 분류 (AI 성공 점수 기반)
  WINNING: {
    label: 'WINNING',
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    Icon: Sparkles,
    description: 'AI 성공 점수 ≥ 80 — 우선 검수 + 광고 생성 권장',
  },
  PROMISING: {
    label: 'PROMISING',
    tone: 'bg-blue-50 text-blue-700 border border-blue-200',
    Icon: Target,
    description: 'AI 성공 점수 60~79 — 유망, 검토 대상',
  },
  // 4 라벨 (saturation strategy 와 동일 — 의미 통일)
  NEW: {
    label: 'NEW',
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    Icon: Sparkles,
    description: '신상 카테고리 — ROAS +30% 가설 대상',
  },
  NICHE: {
    label: 'NICHE',
    tone: 'bg-blue-50 text-blue-700 border border-blue-200',
    Icon: Target,
    description: '틈새 시장 — 차별화 콘텐츠로 진입 가능',
  },
  COMPETITIVE: {
    label: 'COMPETITIVE',
    tone: 'bg-amber-50 text-amber-800 border border-amber-300',
    Icon: TrendingUp,
    description: '경쟁 시장 — 차별화 콘텐츠 필요',
  },
  AVOID: {
    label: 'AVOID',
    tone: 'bg-red-50 text-red-700 border border-red-300',
    Icon: TrendingDown,
    description: '완전 포화 — 진입 회피 권장',
  },
};

interface Props {
  classification: Classification | string | null | undefined;
  /** 크기 — 카드(sm) / 상세(md). */
  size?: 'sm' | 'md';
}

export function ClassificationBadge({ classification, size = 'sm' }: Props) {
  if (!classification) {
    return (
      <span
        className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] text-slate-500 dark:text-slate-400"
        title="분류 미산정"
      >
        미분류
      </span>
    );
  }

  // 알려진 분류 코드만 매핑, 미상은 neutral
  // R32-C (신예진 + 강유나 + 김하은) — title → Tooltip 마이그.
  const meta = CLASSIFICATION_META[classification as Classification];
  if (!meta) {
    return (
      <Tooltip content={`분류: ${classification}`}>
        <span
          tabIndex={0}
          className="inline-flex min-h-11 items-center rounded-full bg-slate-100 dark:bg-slate-700 px-3 py-1.5 text-[10px] text-slate-500 dark:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {classification}
        </span>
      </Tooltip>
    );
  }

  const { Icon } = meta;
  const sizeClass =
    size === 'md'
      ? 'min-h-11 gap-1.5 px-3 py-1.5 text-xs'
      : 'min-h-11 gap-1 px-3 py-1.5 text-[10px]';

  return (
    <Tooltip content={meta.description}>
      <span
        tabIndex={0}
        className={`inline-flex items-center rounded-full font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${meta.tone} ${sizeClass}`}
        aria-label={`분류 ${meta.label}: ${meta.description}`}
      >
        <Icon className={size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'} aria-hidden />
        {meta.label}
      </span>
    </Tooltip>
  );
}
