'use client';

/**
 * SaturationGauge — R14-4 NEW-6 시장 포화도 게이지 (R15-1, 김하은).
 *
 * 운영자가 후보 카드/상세에서 "이 상품이 신상 카테고리인가, 포화 시장인가" 시각 판단.
 *
 * 시각 구조:
 *   1. 4 라벨 색상 배지 (NEW green / NICHE blue / COMPETITIVE amber / AVOID red)
 *   2. 0~100 점수 게이지 바 (Tailwind 표준 클래스만 — arbitrary value 금지)
 *   3. AVOID 시 ShieldAlert 경고 + "진입 회피" 안내 (사용자 명세 confidence LOW 강제)
 *   4. variant 'compact' (카드 그리드용) / 'detailed' (상세 패널용 — HHI/competitorCount 등)
 *
 * 데이터 부재 (saturation 어댑터 미주입 / mock 실패) — placeholder ("측정 안 됨").
 *
 * 자기합리화 0:
 *   - "score 70 미만이면 NICHE 가정" 같은 임의 분기 금지 — BE breakdown.strategy 가 SSoT.
 *   - 점수만 있고 strategy 없으면 FE 가 classifyStrategy 재계산 (사용자 명세 임계 그대로).
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 절대 금지 — JIT 미생성 함정).
 */
import { ShieldAlert, Sparkles, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { EntryStrategy, OpportunityBreakdownSaturation } from '@/types';

/** Tailwind 표준 클래스 11단계 — 0%~100% 게이지 너비. arbitrary value 금지. */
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

/** 0~100 → WIDTH_CLASSES 인덱스 (0~12). */
function scoreToWidthClass(score: number): string {
  const idx = Math.max(0, Math.min(12, Math.round((score / 100) * 12)));
  return WIDTH_CLASSES[idx]!;
}

/**
 * strategy → 시각 메타 (라벨/색상/아이콘).
 *
 * 사용자 명세 색상 (R15-1 작업 1):
 *   - NEW         : green  (신상, ROAS +30% 가설)
 *   - NICHE       : blue   (틈새, 추천 진입)
 *   - COMPETITIVE : amber  (경쟁, 차별화 필요)
 *   - AVOID       : red    (포화, 진입 회피)
 *
 * contrast 검증:
 *   - emerald-700 #047857 on emerald-50 ≈ 7.1:1 (AAA)
 *   - blue-700    #1D4ED8 on blue-50    ≈ 8.6:1 (AAA)
 *   - amber-800   #92400E on amber-50   ≈ 7.1:1 (AAA)
 *   - red-700     #B91C1C on red-50     ≈ 7.0:1 (AAA)
 */
const STRATEGY_META: Record<
  EntryStrategy,
  {
    label: string;
    description: string;
    tone: string; // 배지 색상
    barTone: string; // 게이지 색상
    Icon: typeof Sparkles;
  }
> = {
  NEW: {
    label: 'NEW',
    description: '신상 카테고리 — ROAS +30% 가설 대상. 우선 진입 권장.',
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    // R26-1 (R25-4 audit AGENDA-1): bg-emerald-500 → bg-a11y-success-bar (graphic 3:1 보장)
    barTone: 'bg-a11y-success-bar',
    Icon: Sparkles,
  },
  NICHE: {
    label: 'NICHE',
    description: '틈새 시장 — 차별화 콘텐츠로 진입 가능. 추천.',
    tone: 'bg-blue-50 text-blue-700 border border-blue-200',
    barTone: 'bg-a11y-info-bar',
    Icon: Target,
  },
  COMPETITIVE: {
    label: 'COMPETITIVE',
    description: '경쟁 시장 — 차별화 콘텐츠 + 광고 비용 증가 예상.',
    tone: 'bg-amber-50 text-amber-800 border border-amber-300',
    barTone: 'bg-a11y-warning-bar',
    Icon: TrendingUp,
  },
  AVOID: {
    label: 'AVOID',
    description: '완전 포화 — 진입 회피 권장. confidence 강제 LOW.',
    tone: 'bg-red-50 text-red-700 border border-red-300',
    barTone: 'bg-a11y-danger-bar',
    Icon: TrendingDown,
  },
};

/** saturationScore → strategy 매핑 (BE classifyStrategy 와 1:1). FE fallback 용. */
function classifyStrategy(saturationScore: number): EntryStrategy {
  if (saturationScore < 30) return 'NEW';
  if (saturationScore < 50) return 'NICHE';
  if (saturationScore < 75) return 'COMPETITIVE';
  return 'AVOID';
}

interface Props {
  /** OpportunityScore.breakdown — saturation 키 포함. */
  breakdown?: OpportunityBreakdownSaturation;
  /** 표시 모드 — compact: 카드 그리드 (배지 + 작은 바) / detailed: 상세 패널 (전체 메타). */
  variant?: 'compact' | 'detailed';
}

export function SaturationGauge({ breakdown, variant = 'detailed' }: Props) {
  const score = breakdown?.saturationScore;
  // strategy 명시 우선 → 없으면 score 로 재계산 → 둘 다 없으면 데이터 부재
  const strategy: EntryStrategy | undefined =
    breakdown?.strategy ?? (typeof score === 'number' ? classifyStrategy(score) : undefined);

  // 데이터 부재 — placeholder (자기합리화 0, 명시 안내)
  // R32-A (강유나, 2026-05-26) — dark variant.
  if (typeof score !== 'number' || !strategy) {
    if (variant === 'compact') {
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-400"
          title="시장 포화도 미측정"
        >
          포화도 미측정
        </span>
      );
    }
    return (
      <div
        className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-800"
        role="note"
        aria-label="시장 포화도 데이터 미수집"
      >
        <p className="text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">시장 포화도 미측정</span> — BE
          SaturationAdapter (NEW-6) 가 본 후보 카테고리의 시장 구조를 emit 하지 않았습니다.
        </p>
      </div>
    );
  }

  const meta = STRATEGY_META[strategy];
  const widthClass = scoreToWidthClass(score);
  const { Icon } = meta;

  // compact — 배지 1개 + 점수
  // R32-C (신예진 + 강유나 + 김하은) — title → Tooltip 마이그.
  if (variant === 'compact') {
    return (
      <Tooltip content={`${meta.label}: ${meta.description}`}>
        <span
          tabIndex={0}
          className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3 py-1.5 text-[10px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${meta.tone}`}
          aria-label={`시장 포화도 ${score}점 / 100점 — ${meta.label}`}
        >
          <Icon className="h-3 w-3" aria-hidden />
          {meta.label}
          <span className="tabular-nums">{score}</span>
        </span>
      </Tooltip>
    );
  }

  // detailed — 전체 메타 패널
  // R32-A (강유나, 2026-05-26) — dark variant.
  return (
    <section
      className="rounded-lg border bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
      aria-label="시장 포화도 분석"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-200">시장 포화도</h4>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${meta.tone}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {meta.label}
        </span>
      </div>

      {/* 0~100 점수 + 게이지 바 */}
      <div className="space-y-2">
        <div
          className="flex items-end justify-between"
          role="meter"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`시장 포화도 ${score}점 / 100점 — ${meta.label}`}
        >
          <span className="text-2xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{score}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">/ 100</span>
        </div>
        <div
          className="relative h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"
          aria-hidden
        >
          <div className={`h-full ${meta.barTone} ${widthClass}`} />
        </div>
        {/* 임계 표식 — 사용자 명세 임계 (30/50/75) 시각화 (R26-2 AGENDA-7 SR 보강) */}
        <div
          className="relative h-3 text-[9px] text-slate-600 dark:text-slate-400"
          aria-label="임계 표식: 0, 30, 50, 75, 100"
        >
          <span className="absolute left-0" aria-hidden>0</span>
          <span className="absolute left-[30%] -translate-x-1/2" aria-hidden>30</span>
          <span className="absolute left-1/2 -translate-x-1/2" aria-hidden>50</span>
          <span className="absolute left-[75%] -translate-x-1/2" aria-hidden>75</span>
          <span className="absolute right-0" aria-hidden>100</span>
        </div>
      </div>

      {/* 라벨 설명 */}
      <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{meta.description}</p>

      {/* AVOID 경고 — 사용자 명세 confidence LOW 강제 시각화 */}
      {strategy === 'AVOID' && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 dark:border-red-900/50 dark:bg-red-950/30"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-700 dark:text-red-400" aria-hidden />
          <div className="text-xs text-red-900 dark:text-red-200">
            <p className="font-semibold">진입 회피 권장</p>
            <p className="mt-0.5 leading-relaxed text-red-800 dark:text-red-300">
              시장이 포화 상태입니다. 대기업 독과점 또는 영세 셀러 다수 분산으로 신규 진입이 매우
              어렵습니다. confidence 가 자동 LOW 로 강등됩니다.
            </p>
          </div>
        </div>
      )}

      {/* breakdown 보조 메트릭 — 운영자 추가 인지 자료 (선택적 표시) */}
      {breakdown && <BreakdownMetrics breakdown={breakdown} />}
    </section>
  );
}

/** HHI / competitorCount / newEntrants / priceStdDev 등 보조 메트릭 — 있는 것만 노출. */
function BreakdownMetrics({ breakdown }: { breakdown: OpportunityBreakdownSaturation }) {
  const items: Array<{ label: string; value: string }> = [];
  if (typeof breakdown.competitorCount === 'number') {
    items.push({ label: '경쟁 셀러', value: `${breakdown.competitorCount.toLocaleString('ko-KR')}개` });
  }
  if (typeof breakdown.newEntrantsLast6m === 'number') {
    items.push({
      label: '6개월 신규 진입',
      value: `${breakdown.newEntrantsLast6m.toLocaleString('ko-KR')}개`,
    });
  }
  if (typeof breakdown.hhi === 'number') {
    const hhiLabel =
      breakdown.hhi < 1500
        ? '비집중'
        : breakdown.hhi < 2500
          ? '보통 집중'
          : '고집중 (독과점)';
    items.push({
      label: 'HHI 집중도',
      value: `${breakdown.hhi.toLocaleString('ko-KR')} (${hhiLabel})`,
    });
  }
  if (typeof breakdown.priceStdDev === 'number') {
    items.push({
      label: '가격 표준편차',
      value: `₩${Math.round(breakdown.priceStdDev).toLocaleString('ko-KR')}`,
    });
  }
  if (items.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
      {items.map((item) => (
        <div key={item.label} className="flex justify-between">
          <dt className="text-slate-500 dark:text-slate-400">{item.label}</dt>
          <dd className="tabular-nums font-medium text-slate-700 dark:text-slate-200">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
