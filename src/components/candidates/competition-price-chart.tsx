'use client';

/**
 * CompetitionPriceChart — R17-3 P2-3 경쟁 가격 분포 시각화 (이서현).
 *
 * R11-4 P1-7 김태훈 CompetitionAdapter mock 데이터(`MarketProductMatch[]`)를 시각화한다.
 * 운영자가 후보 상세에서 "내 권장판매가가 시장에서 어느 위치인가" 즉시 인지 가능.
 *
 * 시각 구조:
 *   1. 통계 카드 4종 — 최저 / 중앙값 / 평균 / 최고 (가격 분포의 사분위)
 *   2. 5 bin 히스토그램 — Tailwind 표준 클래스(`h-N`)만 사용 (arbitrary value 금지)
 *      + 내 권장판매가 위치 화살표 마커 (어느 bin 에 속하는지)
 *   3. 경쟁 상품 리스트 — 마켓명 + 가격 + 유사도 + 외부 링크 (target=_blank + noopener noreferrer)
 *
 * 데이터 부재(BE 어댑터 미주입 / 신규 카테고리) — placeholder ("경쟁 상품 데이터 미수집").
 *
 * 자기합리화 0:
 *   - "권장가가 시장 중앙값보다 낮으니 가격 경쟁력 있음" 같은 임의 판단 금지 — 시각화만 제공,
 *     판단은 운영자.
 *   - matchUrl 미제공 시 외부 링크는 비활성(disabled span) — 사용자가 클릭해도 페이지 떠나지 않게.
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 절대 금지 — JIT 미생성 함정).
 * SaturationGauge / SeasonalityIndicator 패턴 정합.
 */
import { useMemo, useState } from 'react';
import Image from 'next/image';
import { ExternalLink, TrendingUp, ImageOff } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { MarketProductMatch } from '@/types';
import { safeExternalHref, safeImageSrc } from '@/lib/url';

/** 히스토그램 막대 높이 Tailwind 표준 클래스 — arbitrary value 회피 (JIT 미생성 함정 차단). */
const BAR_HEIGHT_CLASSES = [
  'h-2', // 0~10%
  'h-4', // 11~25%
  'h-6', // 26~40%
  'h-8', // 41~55%
  'h-10', // 56~70%
  'h-14', // 71~85%
  'h-20', // 86~100%
] as const;

/** count 비율 → BAR_HEIGHT_CLASSES 인덱스 (0~6, 길이 7). */
function ratioToBarClass(ratio: number): string {
  const idx = Math.max(0, Math.min(6, Math.round(ratio * 6)));
  return BAR_HEIGHT_CLASSES[idx]!;
}

/** 가격 통계 계산 — min/median/avg/max (KRW 정수). */
function computePriceStats(prices: number[]): {
  min: number;
  max: number;
  avg: number;
  median: number;
} {
  if (prices.length === 0) {
    return { min: 0, max: 0, avg: 0, median: 0 };
  }
  const sorted = [...prices].sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const avg = Math.round(sum / sorted.length);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
      : sorted[mid]!;
  return { min, max, avg, median };
}

/**
 * 5 bin 히스토그램 — [min, max] 범위를 5등분, 각 bin 에 속하는 경쟁 상품 수 카운트.
 * min === max (단일 가격) 인 경우는 한 bin 에 전부 몰림 — placeholder 처리.
 */
function buildHistogram(prices: number[]): {
  bins: Array<{ start: number; end: number; count: number }>;
  maxCount: number;
} {
  if (prices.length === 0) {
    return { bins: [], maxCount: 0 };
  }
  const { min, max } = computePriceStats(prices);
  if (min === max) {
    // 단일 가격 — 한 bin 으로 표시 (시각화는 1개 막대)
    return {
      bins: [{ start: min, end: max, count: prices.length }],
      maxCount: prices.length,
    };
  }
  const binSize = (max - min) / 5;
  const bins: Array<{ start: number; end: number; count: number }> = [];
  for (let i = 0; i < 5; i += 1) {
    const start = Math.round(min + binSize * i);
    const end = Math.round(min + binSize * (i + 1));
    bins.push({ start, end, count: 0 });
  }
  for (const price of prices) {
    let binIdx = Math.floor((price - min) / binSize);
    if (binIdx >= 5) binIdx = 4; // max 가격은 마지막 bin
    if (binIdx < 0) binIdx = 0;
    bins[binIdx]!.count += 1;
  }
  const maxCount = Math.max(...bins.map((b) => b.count));
  return { bins, maxCount };
}

/** 권장판매가가 어느 bin 인덱스에 속하는지 계산 (0~4). 범위 밖이면 -1. */
function findMyPriceBinIndex(
  myPrice: number,
  bins: Array<{ start: number; end: number; count: number }>,
): number {
  if (bins.length === 0) return -1;
  if (bins.length === 1) {
    // 단일 가격 bin — myPrice 가 그 가격이면 0, 아니면 -1
    return myPrice === bins[0]!.start ? 0 : -1;
  }
  for (let i = 0; i < bins.length; i += 1) {
    const bin = bins[i]!;
    if (myPrice >= bin.start && myPrice <= bin.end) return i;
  }
  return -1;
}

interface Props {
  /** 경쟁 상품 매칭 배열 — BE CompetitionAdapter mock 결과 (R11-4 김태훈). */
  matches: MarketProductMatch[];
  /** 후보의 권장판매가 (KRW). 히스토그램에 마커로 표시. */
  recommendedSalePrice: number;
}

export function CompetitionPriceChart({ matches, recommendedSalePrice }: Props) {
  // 가격이 유효한 매치만 (price > 0). 0 또는 음수는 노이즈.
  const validMatches = useMemo(
    () => matches.filter((m) => typeof m.price === 'number' && m.price > 0),
    [matches],
  );
  const prices = useMemo(() => validMatches.map((m) => m.price), [validMatches]);
  const stats = useMemo(() => computePriceStats(prices), [prices]);
  const histogram = useMemo(() => buildHistogram(prices), [prices]);
  const myBinIdx = useMemo(
    () => findMyPriceBinIndex(recommendedSalePrice, histogram.bins),
    [recommendedSalePrice, histogram.bins],
  );

  // 데이터 부재 placeholder — 자기합리화 0, 명시 안내
  if (validMatches.length === 0) {
    return (
      <section
        className="rounded-lg border bg-white dark:bg-slate-900 p-5"
        aria-label="경쟁 가격 분포 분석"
      >
        <div className="mb-3 flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">경쟁 가격 분포</h3>
        </div>
        <div
          className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3"
          role="note"
          aria-label="경쟁 상품 데이터 미수집"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">경쟁 상품 데이터 미수집</span> — BE
            CompetitionAdapter (R11-4 P1-7) 가 본 후보의 시장 매칭을 emit 하지 않았습니다. 어댑터
            라이브 활성화 후 가격 분포가 표시됩니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label={`경쟁 가격 분포 — 비슷한 경쟁 상품 ${validMatches.length}건`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" aria-hidden />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">경쟁 가격 분포</h3>
        </div>
        <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          비슷한 경쟁 상품 {validMatches.length}건
        </span>
      </div>

      {/* 통계 카드 4종 */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="최저" value={stats.min} tone="emerald" />
        <StatCard label="중앙값" value={stats.median} tone="slate" />
        <StatCard label="평균" value={stats.avg} tone="slate" />
        <StatCard label="최고" value={stats.max} tone="amber" />
      </div>

      {/* 히스토그램 — 5 bin */}
      <PriceHistogram
        histogram={histogram}
        myBinIdx={myBinIdx}
        recommendedSalePrice={recommendedSalePrice}
      />

      {/* 경쟁 상품 리스트 */}
      <CompetitionList matches={validMatches} myPrice={recommendedSalePrice} />
    </section>
  );
}

/** 통계 카드 — min(emerald 강조) / max(amber 주의) / 그 외 (slate 중립). */
function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'emerald' | 'amber' | 'slate';
}) {
  const toneClass =
    tone === 'emerald'
      ? 'border-emerald-200 bg-emerald-50'
      : tone === 'amber'
        ? 'border-amber-200 bg-amber-50'
        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800';
  const labelClass =
    tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'amber'
        ? 'text-amber-700'
        : 'text-slate-500 dark:text-slate-400';
  const valueClass =
    tone === 'emerald'
      ? 'text-emerald-900'
      : tone === 'amber'
        ? 'text-amber-900'
        : 'text-slate-800 dark:text-slate-100';
  return (
    <div className={`rounded-md border px-3 py-2 ${toneClass}`}>
      <p className={`text-[10px] font-medium uppercase tracking-wide ${labelClass}`}>{label}</p>
      <p className={`mt-0.5 text-sm font-bold tabular-nums ${valueClass}`}>
        ₩{value.toLocaleString('ko-KR')}
      </p>
    </div>
  );
}

/** 히스토그램 컴포넌트 — 5 bin 막대 + 내 가격 마커. */
function PriceHistogram({
  histogram,
  myBinIdx,
  recommendedSalePrice,
}: {
  histogram: { bins: Array<{ start: number; end: number; count: number }>; maxCount: number };
  myBinIdx: number;
  recommendedSalePrice: number;
}) {
  const { bins, maxCount } = histogram;
  // 단일 bin (모든 경쟁 상품이 동일 가격) 케이스
  if (bins.length <= 1) {
    return (
      <div
        className="mb-4 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3"
        role="note"
      >
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          경쟁 상품 가격이 단일 값입니다. 분포 히스토그램은 가격 다양성이 있을 때 활성화됩니다.
        </p>
      </div>
    );
  }
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-center justify-between">
        <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">가격 분포 (5 구간)</h4>
        {myBinIdx >= 0 && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-white"
            aria-label={`내 권장가 ₩${recommendedSalePrice.toLocaleString('ko-KR')} 는 ${myBinIdx + 1}번 구간`}
          >
            내 권장가: ₩{recommendedSalePrice.toLocaleString('ko-KR')}
          </span>
        )}
      </div>
      <div
        role="img"
        tabIndex={0}
        aria-label={`경쟁 가격 5 구간 히스토그램 — 권장판매가는 ${myBinIdx >= 0 ? `${myBinIdx + 1}번 구간` : '구간 밖'}`}
        className="rounded-md border bg-slate-50 dark:bg-slate-800 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ul className="flex h-24 items-end justify-between gap-1" aria-hidden>
          {bins.map((bin, i) => {
            const ratio = maxCount > 0 ? bin.count / maxCount : 0;
            const heightClass = bin.count > 0 ? ratioToBarClass(ratio) : 'h-1';
            const isMyBin = i === myBinIdx;
            const colorClass = isMyBin ? 'bg-primary' : 'bg-slate-300';
            return (
              <li key={i} className="flex flex-1 flex-col items-center gap-1">
                <Tooltip
                  content={`구간 ${i + 1}: ₩${bin.start.toLocaleString('ko-KR')}~₩${bin.end.toLocaleString('ko-KR')} — ${bin.count}건`}
                >
                  <span
                    tabIndex={0}
                    className={`w-full rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${heightClass} ${colorClass}`}
                    aria-label={`구간 ${i + 1} ${bin.count}건`}
                  />
                </Tooltip>
                <span
                  className={`text-[10px] tabular-nums ${isMyBin ? 'font-bold text-primary' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  {bin.count}
                </span>
              </li>
            );
          })}
        </ul>
        {/* 가격 범위 라벨 (양 끝) */}
        <div className="mt-2 flex justify-between text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
          <span>₩{bins[0]!.start.toLocaleString('ko-KR')}</span>
          <span>₩{bins[bins.length - 1]!.end.toLocaleString('ko-KR')}</span>
        </div>
      </div>

      {/* sr-only 가격 분포 표 — 스크린리더 접근 (WCAG 1.3.1 R26-2 AGENDA-3) */}
      <table className="sr-only">
        <caption>
          경쟁 상품 가격 분포 (5 구간 + 후보 권장가 ₩{recommendedSalePrice.toLocaleString('ko-KR')})
        </caption>
        <thead>
          <tr>
            <th scope="col">구간</th>
            <th scope="col">가격대</th>
            <th scope="col">상품 수</th>
            <th scope="col">권장가 구간</th>
          </tr>
        </thead>
        <tbody>
          {bins.map((bin, i) => (
            <tr key={i}>
              <td>{i + 1}번 구간</td>
              <td>
                ₩{bin.start.toLocaleString('ko-KR')} ~ ₩{bin.end.toLocaleString('ko-KR')}
              </td>
              <td>{bin.count}건</td>
              <td>{i === myBinIdx ? '권장가 포함' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* 범례 */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-primary" aria-hidden /> 내 권장가 구간
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-slate-300" aria-hidden /> 그 외 구간
        </span>
      </div>
      {myBinIdx < 0 && (
        <p className="mt-2 text-[11px] text-amber-700">
          권장판매가가 경쟁 상품 가격 범위(₩{bins[0]!.start.toLocaleString('ko-KR')} ~ ₩
          {bins[bins.length - 1]!.end.toLocaleString('ko-KR')}) 밖에 있습니다.
        </p>
      )}
    </div>
  );
}

/** 경쟁 상품 리스트 — similarity DESC 정렬 (BE 가 정렬해도 FE 도 보장). */
function CompetitionList({
  matches,
  myPrice,
}: {
  matches: MarketProductMatch[];
  myPrice: number;
}) {
  // similarity DESC 정렬 (BE 가 정렬해도 FE 도 보장 — 양쪽 정합)
  const sorted = useMemo(
    () => [...matches].sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0)),
    [matches],
  );
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">경쟁 상품 목록</h4>

      {/* sr-only 경쟁 상품 표 — 스크린리더 접근 (WCAG 1.3.1 R26-2 AGENDA-3) */}
      <table className="sr-only">
        <caption>경쟁 상품 {sorted.length}건 — 마켓 / 가격 / 유사도 (유사도 내림차순)</caption>
        <thead>
          <tr>
            <th scope="col">마켓</th>
            <th scope="col">상품명</th>
            <th scope="col">가격</th>
            <th scope="col">유사도</th>
            <th scope="col">권장가 대비</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((m) => {
            const similarity = typeof m.similarity === 'number' ? m.similarity : 0;
            const similarityPct = Math.round(similarity * 100);
            const priceDelta = myPrice > 0 ? m.price - myPrice : 0;
            const deltaPct = myPrice > 0 ? Math.round((priceDelta / myPrice) * 100) : 0;
            return (
              <tr key={`sr-${m.id}`}>
                <td>{m.marketName}</td>
                <td>{m.matchedTitle ?? '—'}</td>
                <td>₩{m.price.toLocaleString('ko-KR')}</td>
                <td>{similarityPct}%</td>
                <td>
                  {myPrice > 0 && priceDelta !== 0
                    ? `${deltaPct > 0 ? '+' : ''}${deltaPct}%`
                    : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="space-y-2">
        {sorted.map((m) => {
          const similarity = typeof m.similarity === 'number' ? m.similarity : 0;
          const similarityPct = Math.round(similarity * 100);
          const priceDelta = myPrice > 0 ? m.price - myPrice : 0;
          const deltaPct = myPrice > 0 ? Math.round((priceDelta / myPrice) * 100) : 0;
          return (
            <li
              key={m.id}
              className="flex items-center gap-3 rounded-md border border-slate-200 dark:border-slate-700 p-2.5 hover:border-slate-300 dark:hover:border-slate-600"
            >
              {/* 썸네일 — imageUrl 있으면 표시, 없으면 placeholder */}
              <MatchThumbnail imageUrl={m.imageUrl} marketName={m.marketName} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{m.marketName}</span>
                  {m.matchedTitle && (
                    <Tooltip content={m.matchedTitle}>
                      <span
                        tabIndex={0}
                        className="line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {m.matchedTitle}
                      </span>
                    </Tooltip>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    ₩{m.price.toLocaleString('ko-KR')}
                  </span>
                  {myPrice > 0 && priceDelta !== 0 && (
                    <Tooltip
                      content={`내 권장가 대비 ${priceDelta > 0 ? '+' : ''}${priceDelta.toLocaleString('ko-KR')}원`}
                    >
                      <span
                        tabIndex={0}
                        className={
                          priceDelta > 0
                            ? 'rounded-full bg-emerald-50 px-1.5 py-0.5 text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-emerald-950/30 dark:text-emerald-300'
                            : 'rounded-full bg-amber-50 px-1.5 py-0.5 text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-amber-950/30 dark:text-amber-300'
                        }
                      >
                        내 권장가 대비 {deltaPct > 0 ? '+' : ''}
                        {deltaPct}%
                      </span>
                    </Tooltip>
                  )}
                  <span className="text-slate-500 dark:text-slate-400">유사도 {similarityPct}%</span>
                </div>
              </div>
              <MatchExternalLink matchUrl={m.matchUrl} marketName={m.marketName} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 경쟁 상품 썸네일 — 외부 호스트 이미지 onError fallback (next/image 도메인 화이트리스트 회피). */
function MatchThumbnail({ imageUrl, marketName }: { imageUrl?: string; marketName: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(imageUrl);
  if (!safe || failed) {
    return (
      <div
        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-700"
        role="img"
        aria-label={`${marketName} 썸네일 없음`}
      >
        <ImageOff className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden />
      </div>
    );
  }
  return (
    <Image
      src={safe}
      alt={`${marketName} 상품 썸네일`}
      width={48}
      height={48}
      unoptimized
      onError={() => setFailed(true)}
      className="h-12 w-12 flex-shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 object-cover"
    />
  );
}

/** 외부 링크 — target=_blank + rel="noopener noreferrer" (Reverse Tabnabbing 차단). */
function MatchExternalLink({
  matchUrl,
  marketName,
}: {
  matchUrl?: string | null;
  marketName: string;
}) {
  // CR-fix B6-1 (조현우) — safeExternalHref scheme 가드.
  const safe = safeExternalHref(matchUrl);
  if (!safe) {
    return (
      <Tooltip content={matchUrl ? '유효하지 않은 URL' : '외부 링크 미제공'}>
        <span
          tabIndex={0}
          className="inline-flex min-h-11 flex-shrink-0 cursor-not-allowed items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="외부 링크 없음"
        >
          <ExternalLink className="h-3 w-3" aria-hidden />
          링크 없음
        </span>
      </Tooltip>
    );
  }
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 flex-shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-primary hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary"
      aria-label={`${marketName} 상품 외부 페이지 새 탭으로 열기`}
      title="새 탭으로 외부 페이지 열기"
    >
      <ExternalLink className="h-3 w-3" aria-hidden />
      페이지 보기
    </a>
  );
}
