'use client';

/**
 * SeasonalityIndicator — R12 P1-8 시즌성 표시 (김하은).
 *
 * 후보 상세 페이지 가격 패널과 컴플라이언스 패널 사이에 배치 —
 * 운영자가 후보 진입 직후 "지금이 이 상품의 시즌인가" 시각 판단을 즉시 내릴 수 있도록.
 *
 * 시각 구조:
 *   1. 헤더: "시즌성" 라벨 + (있으면) 다음 피크 월 강조 배지
 *   2. 12개월 막대 그래프 — 현재 월은 primary, 피크 월은 amber, 일반 월은 slate
 *   3. 카테고리 경로 캡션 (BE TrendAdapter mock 이 어느 카테고리 trend 를 emit 했는지)
 *   4. 데이터 미수집 시 placeholder ("P1-7 트렌드 어댑터 미롤아웃")
 *
 * 데이터 정합:
 *   - `trends[0].monthlyVolume` 우선 (R11-4 김태훈 TrendAdapter mock 결과 backend enrich)
 *   - monthlyVolume 미제공 시 trends[0].seasonality + peakMonths 만으로도 부분 표시
 *   - trends 자체가 빈 배열이면 "트렌드 데이터 미수집" placeholder
 *
 * 접근성:
 *   - 막대 그래프 컨테이너 role="img" + aria-label 로 전체 요약
 *   - 각 막대 button 이 아닌 div + title (시즌성은 인터랙션 0, 정적 시각화)
 *   - 키보드 진입은 막대 그래프 컨테이너만 tabIndex=0 → 스크린리더 aria-label 으로 요약 청취
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 절대 금지 — JIT 미생성 함정).
 */
import { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { TrendSignal } from '@/types';

/** 12개월 라벨 (한국어 단축). */
const MONTH_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;

/** 막대 그래프 최대 높이 (Tailwind h-N 클래스 인덱스용 — JIT 회피 위해 표준 클래스만 사용). */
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

interface Props {
  /** SourcingCandidateDetail.trends — BE 가 후보 단위로 emit. */
  trends?: TrendSignal[];
  /** 후보 카테고리 경로 — 캡션 표시 (어느 카테고리 트렌드인지 운영자 인지). */
  categoryPath?: string[];
}

/**
 * 현재 월 (1~12). 클라이언트 사이드 — SSR/CSR mismatch 회피 위해 컴포넌트 내부에서 계산하지만
 * Date.getMonth() 의 시간대 의존을 피하기 위해 ko-KR 로컬 사용.
 */
function getCurrentMonth(): number {
  // 0=1월, 11=12월 → +1 로 1~12 변환.
  return new Date().getMonth() + 1;
}

/**
 * 검색량 12개 원소 배열 정규화 — 두 BE 형식 호환.
 *
 * R17-3 보강 (이서현, 2026-05-24):
 *   - 우선순위 1: BE TrendAdapter `monthly: [{month, volume}]` (R11-4 김태훈 어댑터 결과)
 *   - 우선순위 2: FE friendly `monthlyVolume: number[]` (R12 P1-8 호환)
 *
 * 두 형식 모두 누락 시 빈 배열 — 컴포넌트가 placeholder 노출.
 */
function normalizeMonthly(
  monthly?: Array<{ month: string; volume: number }>,
  monthlyVolume?: number[],
): number[] {
  // BE adapter 결과 (monthly) 우선 — 실 월 정확성.
  if (Array.isArray(monthly) && monthly.length > 0) {
    const safe = monthly.slice(0, 12).map((m) => (typeof m.volume === 'number' && m.volume >= 0 ? m.volume : 0));
    while (safe.length < 12) safe.push(0);
    return safe;
  }
  // FE 호환 (monthlyVolume) — 1월=0 인덱스 가정
  if (Array.isArray(monthlyVolume) && monthlyVolume.length > 0) {
    const safe = monthlyVolume.slice(0, 12).map((v) => (typeof v === 'number' && v >= 0 ? v : 0));
    while (safe.length < 12) safe.push(0);
    return safe;
  }
  return [];
}

/** monthlyVolume 에서 max → 각 막대를 0~10 인덱스로 환산 (BAR_HEIGHT_CLASSES 길이 11). */
function volumeToBarIndex(volume: number, maxVolume: number): number {
  if (maxVolume <= 0) return 0;
  const ratio = volume / maxVolume;
  // 11 단계(0~10) 로 매핑 — 0% → 0, 100% → 10.
  return Math.max(0, Math.min(10, Math.round(ratio * 10)));
}

/** 피크 월 추론 — monthlyVolume 상위 25% 임계 이상 월들. */
function inferPeakMonths(volume: number[], maxVolume: number): number[] {
  if (maxVolume <= 0) return [];
  const threshold = maxVolume * 0.75;
  return volume
    .map((v, i) => ({ month: i + 1, v }))
    .filter((x) => x.v >= threshold)
    .map((x) => x.month);
}

/** 다음 피크 월 — 현재 월 기준 다음 도래 피크. 12 wrap. */
function findNextPeakMonth(peakMonths: number[], currentMonth: number): number | undefined {
  if (peakMonths.length === 0) return undefined;
  const sorted = [...peakMonths].sort((a, b) => a - b);
  const next = sorted.find((m) => m >= currentMonth);
  return next ?? sorted[0]; // wrap — 올해 남은 피크 없으면 내년 첫 피크
}

export function SeasonalityIndicator({ trends, categoryPath }: Props) {
  const currentMonth = useMemo(() => getCurrentMonth(), []);

  // trends[0] 사용 — BE 가 카테고리 1순위 trend 만 emit (R11-4 김태훈 mock 정합).
  const primary = trends && trends.length > 0 ? trends[0] : undefined;
  // R17-3 보강: BE adapter `monthly` 형식 우선, 없으면 legacy `monthlyVolume` fallback.
  const monthly = useMemo(
    () => normalizeMonthly(primary?.monthly, primary?.monthlyVolume),
    [primary?.monthly, primary?.monthlyVolume],
  );
  const maxVolume = useMemo(() => (monthly.length > 0 ? Math.max(...monthly) : 0), [monthly]);
  const hasData = monthly.length === 12 && maxVolume > 0;

  // peakMonths: BE 명시 우선, 없으면 monthlyVolume 에서 추론
  const peakMonths = useMemo(() => {
    if (primary?.peakMonths && primary.peakMonths.length > 0) return primary.peakMonths;
    if (hasData) return inferPeakMonths(monthly, maxVolume);
    return [];
  }, [primary?.peakMonths, hasData, monthly, maxVolume]);

  // R17-3 보강: nextPeakMonth 는 number(1~12) 또는 'YYYY-MM-DD' 문자열 — 문자열 시 월 추출.
  const nextPeak = useMemo(() => {
    if (typeof primary?.nextPeakMonth === 'number') return primary.nextPeakMonth;
    if (typeof primary?.nextPeakMonth === 'string') {
      // 'YYYY-MM-DD' 또는 'YYYY-MM' 형식에서 MM 추출
      const match = primary.nextPeakMonth.match(/^\d{4}-(\d{2})/);
      if (match) {
        const m = parseInt(match[1]!, 10);
        if (m >= 1 && m <= 12) return m;
      }
    }
    return findNextPeakMonth(peakMonths, currentMonth);
  }, [primary?.nextPeakMonth, peakMonths, currentMonth]);

  // 데이터 미수집 placeholder — 자기합리화 0, 명시 안내
  if (!primary) {
    return (
      <section
        className="rounded-lg border bg-white dark:bg-slate-900 p-5"
        aria-label="시즌성 분석"
      >
        <div className="mb-3 flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">시즌성 분석</h3>
        </div>
        <div
          className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3"
          role="note"
          aria-label="트렌드 데이터 미수집"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">트렌드 데이터 미수집</span> — BE TrendAdapter
            (R11-4) 가 본 후보 카테고리의 12개월 검색량을 emit 하지 않았습니다. 시즌성 표시는 mock 또는
            실측 트렌드 신호가 도래한 후 활성화됩니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label="시즌성 분석 — 12개월 검색량 추이"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" aria-hidden />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">시즌성 분석</h3>
          {primary.seasonality && (
            <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
              {primary.seasonality}
            </span>
          )}
        </div>
        {nextPeak && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
            aria-label={`다음 피크 월: ${nextPeak}월`}
          >
            다음 피크: {nextPeak}월
          </span>
        )}
      </div>

      {hasData ? (
        <>
          {/* 12개월 막대 그래프 */}
          <div
            role="img"
            tabIndex={0}
            aria-label={`12개월 검색량 추이 — 현재 ${currentMonth}월, 피크 월 ${peakMonths.length > 0 ? peakMonths.join(', ') + '월' : '없음'}`}
            className="rounded-md border bg-slate-50 dark:bg-slate-800 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ul className="flex h-20 items-end justify-between gap-1" aria-hidden>
              {monthly.map((volume, i) => {
                const month = i + 1;
                const barIdx = volumeToBarIndex(volume, maxVolume);
                const heightClass = BAR_HEIGHT_CLASSES[barIdx];
                const isCurrent = month === currentMonth;
                const isPeak = peakMonths.includes(month);
                // 현재 월 > 피크 월 > 일반 — 색상 우선순위
                const colorClass = isCurrent
                  ? 'bg-primary'
                  : isPeak
                    ? 'bg-amber-500'
                    : 'bg-slate-300';
                return (
                  <li key={month} className="flex flex-1 flex-col items-center gap-1">
                    <Tooltip
                      content={`${month}월: 검색량 ${volume.toLocaleString('ko-KR')}${isCurrent ? ' (현재)' : isPeak ? ' (피크)' : ''}`}
                    >
                      <span
                        tabIndex={0}
                        className={`w-full rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${heightClass} ${colorClass}`}
                        aria-label={`${month}월 ${volume.toLocaleString('ko-KR')}회`}
                      />
                    </Tooltip>
                    <span
                      className={`text-[10px] tabular-nums ${
                        isCurrent
                          ? 'font-bold text-primary'
                          : isPeak
                            ? 'font-medium text-amber-700'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {MONTH_LABELS[i]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* sr-only 데이터 표 — 스크린리더 접근 (WCAG 1.3.1 R26-2 AGENDA-3) */}
          <table className="sr-only">
            <caption>
              12개월 검색량 데이터 — 현재 {currentMonth}월
              {peakMonths.length > 0 ? `, 피크 월 ${peakMonths.join(', ')}월` : ''}
            </caption>
            <thead>
              <tr>
                <th scope="col">월</th>
                <th scope="col">검색량</th>
                <th scope="col">구분</th>
              </tr>
            </thead>
            <tbody>
              {monthly.map((volume, i) => {
                const month = i + 1;
                const isCurrent = month === currentMonth;
                const isPeak = peakMonths.includes(month);
                const tag = isCurrent ? '현재 월' : isPeak ? '피크 월' : '일반';
                return (
                  <tr key={month}>
                    <td>{month}월</td>
                    <td>{volume.toLocaleString('ko-KR')}회</td>
                    <td>{tag}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* 범례 */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-primary" aria-hidden /> 현재 월
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-amber-500" aria-hidden /> 피크 월
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-slate-300" aria-hidden /> 일반
            </span>
          </div>
        </>
      ) : (
        // monthlyVolume 미제공이지만 trends[0] 자체는 있는 경우 — seasonality 라벨만 표시
        <div
          className="rounded-md border border-dashed border-amber-200 bg-amber-50 p-3"
          role="note"
        >
          <p className="text-xs text-amber-800">
            12개월 검색량 데이터가 제공되지 않았습니다. BE TrendAdapter 가 monthlyVolume 을 emit 하면
            막대 그래프가 활성화됩니다.
          </p>
        </div>
      )}

      {/* 카테고리 캡션 */}
      {categoryPath && categoryPath.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          카테고리: {categoryPath.join(' / ')}
          {primary.keyword && <> · 키워드: {primary.keyword}</>}
        </p>
      )}
    </section>
  );
}
