'use client';

/**
 * KeywordVolumeChart — R17-3 P2-9 키워드 검색량 그래프 + 모멘텀/시즌성 게이지 (이서현).
 *
 * R11-4 P1-6 김태훈 TrendAdapter mock 데이터(`TrendResult`) + R12 김하은 `SeasonalityIndicator`
 * 보강 분리. 후보 상세 페이지에서 운영자가 "이 키워드가 지금 뜨는 키워드인가, 시즌이 맞나"
 * 시각 판단을 즉시 가능.
 *
 * 시각 구조:
 *   1. 키워드별 헤더 + 모멘텀 화살표 (TrendingUp/Minus/TrendingDown)
 *   2. 12개월 검색량 차트 — 실 월 라벨(YYYY-MM) + 현재 월 강조
 *   3. 시즌성 점수 게이지 (0~1, Tailwind w-N/12 표준 클래스 — arbitrary value 금지)
 *   4. 다음 피크 월 카운트다운 (현재 일자 기준 D-day 표시)
 *
 * 데이터 부재(BE 어댑터 미주입) — placeholder ("트렌드 데이터 미수집").
 *
 * SeasonalityIndicator 와의 분리:
 *   - SeasonalityIndicator (R12 P1-8): 단순 12개월 막대 + 다음 피크 (월만)
 *   - KeywordVolumeChart    (R17-3 P2-9): 키워드별 분리 + 모멘텀 + 시즌성 게이지 + D-day
 *
 * 두 컴포넌트는 같은 trends 배열을 받지만 표시 차원이 다름 — 운영자가 두 시각을 모두 확보.
 *
 * 자기합리화 0:
 *   - 모멘텀 임계 (0.6/0.4) 는 BE TrendAdapter mock 의 일반적 분포에 맞춰 결정 — 미래 BE 갱신 시
 *     사용자 명시 변경.
 *   - momentum 미제공 시 화살표 0 노출 (Minus 도 아님 — 정보 부재가 곧 결함).
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 절대 금지 — JIT 미생성 함정).
 */
import { useMemo } from 'react';
import { Activity, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { TrendSignal } from '@/types';

/** 막대 그래프 높이 Tailwind 표준 클래스 11단계 — JIT 회피. */
const BAR_HEIGHT_CLASSES = [
  'h-1', // 0~5%
  'h-2', // 6~15%
  'h-3', // 16~25%
  'h-4', // 26~35%
  'h-5', // 36~45%
  'h-6', // 46~55%
  'h-8', // 56~65%
  'h-10', // 66~75%
  'h-12', // 76~85%
  'h-14', // 86~95%
  'h-16', // 96~100%
] as const;

/** 시즌성 게이지 13단계 Tailwind 표준 클래스 — SaturationGauge 와 동일 패턴. */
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

/** volume → BAR_HEIGHT_CLASSES 인덱스 (0~10). */
function volumeToBarIndex(volume: number, maxVolume: number): number {
  if (maxVolume <= 0) return 0;
  const ratio = volume / maxVolume;
  return Math.max(0, Math.min(10, Math.round(ratio * 10)));
}

/** seasonality 0~1 → WIDTH_CLASSES 인덱스 (0~12). */
function seasonalityToWidthClass(score: number): string {
  const idx = Math.max(0, Math.min(12, Math.round(score * 12)));
  return WIDTH_CLASSES[idx]!;
}

/**
 * 모멘텀 → 라벨 + 아이콘 + 색상.
 *
 * BE TrendResult.momentum 일반 분포: 0.3~0.9 (mock 결정적 산출).
 *   - 0.6+ : rising  (상승)
 *   - 0.4~0.6 : stable (보합)
 *   - 미만 : falling (하락)
 */
function classifyMomentum(momentum: number): {
  label: string;
  Icon: typeof TrendingUp;
  tone: string;
  description: string;
} {
  if (momentum >= 0.6) {
    return {
      label: '상승',
      Icon: TrendingUp,
      tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      description: '최근 4주 검색량이 상승 추세 — 진입 적기 가능.',
    };
  }
  if (momentum >= 0.4) {
    return {
      label: '보합',
      Icon: Minus,
      tone: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
      description: '검색량 안정 — 시즌성 점수와 함께 판단 권장.',
    };
  }
  return {
    label: '하락',
    Icon: TrendingDown,
    tone: 'bg-red-50 text-red-700 border-red-200',
    description: '검색량 하락 추세 — 다른 키워드/카테고리 검토.',
  };
}

/**
 * 다음 피크 D-day 계산 — number(1~12) 또는 'YYYY-MM-DD' 문자열 입력 호환.
 *
 * 반환:
 *   - days: 현재 일자 기준 남은 일수 (정수). 음수면 wrap (내년).
 *   - label: 'D-{n}' 또는 'D+{n}' (이미 지난 경우)
 *   - targetDate: 시각화용 ISO date string
 */
function computePeakCountdown(
  nextPeakMonth: number | string | undefined,
  now: Date = new Date(),
): { days: number; label: string; targetDate: string } | null {
  if (nextPeakMonth === undefined || nextPeakMonth === null) return null;

  let target: Date;
  if (typeof nextPeakMonth === 'string') {
    // 'YYYY-MM-DD' 형식 (BE TrendResult.nextPeakMonth)
    const parsed = new Date(`${nextPeakMonth}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    target = parsed;
  } else if (typeof nextPeakMonth === 'number' && nextPeakMonth >= 1 && nextPeakMonth <= 12) {
    // number(1~12) — 올해 / 내년 자동 분기 (현재 월 이전이면 내년)
    const year =
      nextPeakMonth > now.getUTCMonth() + 1 ? now.getUTCFullYear() : now.getUTCFullYear() + 1;
    target = new Date(Date.UTC(year, nextPeakMonth - 1, 1));
  } else {
    return null;
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const diffMs = target.getTime() - now.getTime();
  const days = Math.round(diffMs / msPerDay);
  const label = days >= 0 ? `D-${days}` : `D+${Math.abs(days)}`;
  const yyyy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(target.getUTCDate()).padStart(2, '0');
  return { days, label, targetDate: `${yyyy}-${mm}-${dd}` };
}

/**
 * monthly 정규화 — BE adapter `[{month, volume}]` 또는 FE friendly `monthlyVolume: number[]` 호환.
 * 결과: 시간순 12개월 배열 (구버전 보존), 라벨은 'YYYY-MM' 또는 fallback '1'~'12'.
 */
function normalizeMonthly(
  monthly?: Array<{ month: string; volume: number }>,
  monthlyVolume?: number[],
  now: Date = new Date(),
): Array<{ label: string; volume: number; isCurrent: boolean }> {
  if (Array.isArray(monthly) && monthly.length > 0) {
    const currentLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    return monthly.slice(0, 12).map((m) => ({
      label: m.month,
      volume: typeof m.volume === 'number' && m.volume >= 0 ? m.volume : 0,
      isCurrent: m.month === currentLabel,
    }));
  }
  if (Array.isArray(monthlyVolume) && monthlyVolume.length > 0) {
    const currentMonth1Based = now.getUTCMonth() + 1;
    const safe = monthlyVolume.slice(0, 12).map((v, i) => ({
      // 1~12 라벨 (실 월 매핑 — 인덱스 0 = 1월)
      label: String(i + 1),
      volume: typeof v === 'number' && v >= 0 ? v : 0,
      isCurrent: i + 1 === currentMonth1Based,
    }));
    while (safe.length < 12) {
      safe.push({ label: String(safe.length + 1), volume: 0, isCurrent: false });
    }
    return safe;
  }
  return [];
}

interface Props {
  /** SourcingCandidateDetail.trends — BE TrendAdapter mock 결과 (R11-4). */
  trends?: TrendSignal[];
}

export function KeywordVolumeChart({ trends }: Props) {
  // 후보 단위 trends 가 0 건이면 placeholder
  const validTrends = useMemo(() => trends?.filter((t) => t.keyword) ?? [], [trends]);

  if (validTrends.length === 0) {
    return (
      <section
        className="rounded-lg border bg-white dark:bg-slate-900 p-5"
        aria-label="키워드 검색량 분석"
      >
        <div className="mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">키워드 검색량 추이</h3>
        </div>
        <div
          className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3"
          role="note"
          aria-label="트렌드 데이터 미수집"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">키워드 트렌드 데이터 미수집</span> — BE
            TrendAdapter (R11-4 P1-6) 가 본 후보의 키워드별 검색량을 emit 하지 않았습니다. 어댑터
            라이브 활성화 후 12개월 차트 + 모멘텀 + 시즌성이 표시됩니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label="키워드 검색량 분석 — 12개월 추이 + 모멘텀 + 시즌성"
    >
      <div className="mb-4 flex items-center gap-2">
        <Activity className="h-4 w-4 text-primary" aria-hidden />
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">키워드 검색량 추이</h3>
        <span className="ml-auto rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {validTrends.length}개 키워드
        </span>
      </div>
      <div className="space-y-4">
        {validTrends.map((trend) => (
          <KeywordRow key={trend.id} trend={trend} />
        ))}
      </div>
    </section>
  );
}

/** 단일 키워드 행 — 차트 + 모멘텀 + 시즌성 게이지 + 카운트다운. */
function KeywordRow({ trend }: { trend: TrendSignal }) {
  const monthly = useMemo(
    () => normalizeMonthly(trend.monthly, trend.monthlyVolume),
    [trend.monthly, trend.monthlyVolume],
  );
  const maxVolume = useMemo(
    () => (monthly.length > 0 ? Math.max(...monthly.map((m) => m.volume)) : 0),
    [monthly],
  );
  const hasData = monthly.length > 0 && maxVolume > 0;
  const momentumInfo = typeof trend.momentum === 'number' ? classifyMomentum(trend.momentum) : null;
  const seasonalityScore =
    typeof trend.seasonalityScore === 'number'
      ? trend.seasonalityScore
      : undefined;
  const countdown = useMemo(() => computePeakCountdown(trend.nextPeakMonth), [trend.nextPeakMonth]);

  return (
    <article className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
      {/* 키워드 헤더 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{trend.keyword}</h4>
        {momentumInfo && (
          <Tooltip content={momentumInfo.description}>
            <span
              tabIndex={0}
              className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${momentumInfo.tone}`}
              aria-label={`모멘텀 ${momentumInfo.label}`}
            >
              <momentumInfo.Icon className="h-3 w-3" aria-hidden />
              {momentumInfo.label}
            </span>
          </Tooltip>
        )}
        {typeof trend.score === 'number' && (
          <Tooltip content="BE TrendAdapter trendScore (정규화 0~1)">
            <span
              tabIndex={0}
              className="inline-flex min-h-11 items-center rounded-full bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px] tabular-nums text-slate-600 dark:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              점수 {(trend.score * 100).toFixed(0)}
            </span>
          </Tooltip>
        )}
        {trend.seasonality && (
          <span className="rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            {trend.seasonality}
          </span>
        )}
        {countdown && (
          <Tooltip content={`다음 피크 진입: ${countdown.targetDate}`}>
            <span
              tabIndex={0}
              className={`ml-auto inline-flex min-h-11 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                countdown.days < 0
                  ? 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  : countdown.days <= 60
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-blue-50 text-blue-700'
              }`}
              aria-label={`다음 피크 ${countdown.targetDate} (${countdown.label})`}
            >
              다음 피크 {countdown.label}
            </span>
          </Tooltip>
        )}
      </div>

      {/* 12개월 검색량 차트 */}
      {hasData ? (
        <VolumeChart monthly={monthly} maxVolume={maxVolume} keyword={trend.keyword ?? '키워드 미지정'} />
      ) : (
        <p className="rounded-md border border-dashed border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
          이 키워드의 월별 검색량이 제공되지 않았습니다. BE TrendAdapter `monthly` 또는
          `monthlyVolume` 필드 emit 후 활성화됩니다.
        </p>
      )}

      {/* 시즌성 게이지 */}
      {typeof seasonalityScore === 'number' && (
        <SeasonalityGauge score={seasonalityScore} />
      )}
    </article>
  );
}

/** 12개월 검색량 막대 그래프 — 현재 월 강조 (primary), 그 외 slate-500 (4.76:1 대비). */
function VolumeChart({
  monthly,
  maxVolume,
  keyword,
}: {
  monthly: Array<{ label: string; volume: number; isCurrent: boolean }>;
  maxVolume: number;
  keyword: string;
}) {
  return (
    <>
      <div
        role="img"
        tabIndex={0}
        aria-label={`12개월 검색량 — 최대 ${maxVolume.toLocaleString('ko-KR')}회`}
        className="rounded-md border bg-white dark:bg-slate-900 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ul className="flex h-20 items-end justify-between gap-1" aria-hidden>
          {monthly.map((m, i) => {
            const barIdx = volumeToBarIndex(m.volume, maxVolume);
            const heightClass = BAR_HEIGHT_CLASSES[barIdx];
            const colorClass = m.isCurrent ? 'bg-primary' : 'bg-slate-500';
            return (
              <li key={`${m.label}-${i}`} className="flex flex-1 flex-col items-center gap-1">
                <Tooltip
                  content={`${m.label}: ${m.volume.toLocaleString('ko-KR')}회${m.isCurrent ? ' (현재)' : ''}`}
                >
                  <span
                    tabIndex={0}
                    className={`w-full rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${heightClass} ${colorClass}`}
                    aria-label={`${m.label} ${m.volume.toLocaleString('ko-KR')}회`}
                  />
                </Tooltip>
                <span
                  className={`text-[9px] tabular-nums ${
                    m.isCurrent ? 'font-bold text-primary' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {/* YYYY-MM 형식이면 MM 만 표시 */}
                  {m.label.includes('-') ? m.label.slice(-2) : m.label}
                </span>
              </li>
            );
          })}
        </ul>
        {/* 범례 */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-primary" aria-hidden /> 현재 월
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-slate-500" aria-hidden /> 지난 월
          </span>
        </div>
      </div>

      {/* sr-only 데이터 표 — 스크린리더 접근 (WCAG 1.3.1 R26-2 AGENDA-3) */}
      <table className="sr-only">
        <caption>{keyword} 12개월 검색량 데이터</caption>
        <thead>
          <tr>
            <th scope="col">월</th>
            <th scope="col">검색량</th>
            <th scope="col">현재 월</th>
          </tr>
        </thead>
        <tbody>
          {monthly.map((m, i) => (
            <tr key={`sr-${m.label}-${i}`}>
              <td>{m.label}</td>
              <td>{m.volume.toLocaleString('ko-KR')}회</td>
              <td>{m.isCurrent ? '예' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** 시즌성 점수 게이지 0~1 — 0~0.3 평탄 / 0.3~0.7 약 / 0.7~1 강. */
function SeasonalityGauge({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(1, score));
  const widthClass = seasonalityToWidthClass(clamped);
  const label = clamped >= 0.7 ? '강한 계절성' : clamped >= 0.3 ? '약한 계절성' : '평탄';
  // R26-1 (R25-4 audit AGENDA-1/5): a11y-safe 토큰 — graphic 3:1 보장.
  // bg-slate-200 트랙 위 fill 은 -700 shade hex 와 동치이지만 토큰 통일로 SSoT 정합.
  const tone =
    clamped >= 0.7
      ? 'bg-a11y-warning-bar'
      : clamped >= 0.3
        ? 'bg-a11y-info-bar'
        : 'bg-a11y-neutral-bar';
  const pct = Math.round(clamped * 100);
  return (
    <div className="mt-3">
      <div
        className="mb-1 flex items-end justify-between"
        role="meter"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`시즌성 점수 ${pct}점 / 100점 — ${label}`}
      >
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">시즌성 점수</span>
        <span className="text-xs tabular-nums text-slate-700 dark:text-slate-200">
          {pct} / 100 · {label}
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden>
        <div className={`h-full ${tone} ${widthClass}`} />
      </div>
    </div>
  );
}
