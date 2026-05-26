'use client';

/**
 * SupplierMetaPanel — R12 P1-14 공급자 검증 메타 (김하은).
 *
 * 후보 상세 사이드 컬럼에 배치 — 운영자가 공급자 신뢰도·배송 조건·MOQ 를 한눈에 확인.
 *
 * 표시 항목:
 *   1. 공급자명 + 위치 (한국/중국 이모지 또는 기타)
 *   2. 배송일 (예: "1~3일" 위탁, "5~14일" 사입)
 *   3. MOQ (위탁=1 / 사입=10+ 라벨)
 *   4. 검증 배지 (verified=true → ShieldCheck 그린, false → ShieldX 회색)
 *   5. 평점 (별 0~5, 소수 1자리)
 *
 * 데이터 미제공 (BE 미롤아웃·legacy) — 영역별 placeholder "—" 또는 미수집 안내.
 *
 * 접근성: 별 평점은 aria-label 로 숫자 명시 + 시각 별 아이콘.
 * Tailwind 표준 클래스만 사용 — 위치 이모지는 텍스트 (이모지 단독 의존 회피, 라벨 병기).
 */
import { Package, ShieldCheck, ShieldX, Star, Truck } from 'lucide-react';
import type { SupplierLocation, SupplierMeta } from '@/types';

/** 위치 → 깃발 이모지 + 라벨. 한국어 정합. */
const LOCATION_INFO: Record<SupplierLocation, { flag: string; label: string }> = {
  KR: { flag: '🇰🇷', label: '한국' },
  CN: { flag: '🇨🇳', label: '중국' },
  OTHER: { flag: '🌐', label: '기타' },
};

/** MOQ 분류 — UI 라벨. */
function classifyMoq(moq: number): { label: string; tone: string } {
  if (moq <= 1) {
    return { label: '위탁 (MOQ 1)', tone: 'text-emerald-700' };
  }
  if (moq >= 10) {
    return { label: `사입 (MOQ ${moq}+)`, tone: 'text-amber-700' };
  }
  return { label: `MOQ ${moq}`, tone: 'text-slate-600 dark:text-slate-300' };
}

/** 배송일 → 한국어 라벨. */
function formatShippingDays(days: number): string {
  if (days <= 3) return `${days}일 이내 (빠른 배송)`;
  if (days <= 7) return `${days}일`;
  return `${days}일 (해외 사입)`;
}

interface Props {
  supplier?: SupplierMeta;
}

export function SupplierMetaPanel({ supplier }: Props) {
  // 미제공 — 명시 안내 (자기합리화 0)
  if (!supplier) {
    return (
      <section
        className="rounded-lg border bg-white dark:bg-slate-900 p-5"
        aria-label="공급자 메타 — 데이터 미수집"
      >
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">공급자 검증</h3>
        <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3 text-xs text-slate-500 dark:text-slate-400">
          공급자 메타데이터가 제공되지 않았습니다. BE 가 wholesale-adapter 에서 supplier 정보를
          emit 하면 위치·배송일·MOQ·평점이 표시됩니다.
        </p>
      </section>
    );
  }

  const locationInfo = supplier.location ? LOCATION_INFO[supplier.location] : null;
  const moqInfo = typeof supplier.moq === 'number' ? classifyMoq(supplier.moq) : null;
  const ratingNum =
    typeof supplier.rating === 'number' && supplier.rating >= 0 && supplier.rating <= 5
      ? supplier.rating
      : null;

  return (
    <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="공급자 검증 메타">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">공급자 검증</h3>
        <VerifiedBadge verified={supplier.verified} />
      </div>

      <dl className="space-y-2 text-sm">
        {/* 공급자명 + 위치 */}
        <div className="flex items-start justify-between gap-2">
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">공급자</dt>
          <dd className="text-right text-slate-700 dark:text-slate-200">
            {supplier.name ? (
              <span className="font-medium">{supplier.name}</span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
            {locationInfo && (
              <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <span aria-hidden>{locationInfo.flag}</span>
                <span>{locationInfo.label}</span>
              </span>
            )}
          </dd>
        </div>

        {/* 배송일 */}
        <div className="flex items-start justify-between gap-2 border-t pt-2">
          <dt className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Truck className="h-3 w-3" aria-hidden /> 배송일
          </dt>
          <dd className="text-right text-slate-700 dark:text-slate-200">
            {typeof supplier.shippingDays === 'number' ? (
              <span className="tabular-nums">{formatShippingDays(supplier.shippingDays)}</span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </dd>
        </div>

        {/* MOQ */}
        <div className="flex items-start justify-between gap-2 border-t pt-2">
          <dt className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Package className="h-3 w-3" aria-hidden /> MOQ
          </dt>
          <dd className="text-right">
            {moqInfo ? (
              <span className={`font-medium ${moqInfo.tone}`}>{moqInfo.label}</span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </dd>
        </div>

        {/* 평점 */}
        <div className="flex items-start justify-between gap-2 border-t pt-2">
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">평점</dt>
          <dd className="text-right">
            {ratingNum !== null ? (
              <RatingStars rating={ratingNum} />
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** 검증 배지 — verified=true 그린, false 회색, undefined "—". */
function VerifiedBadge({ verified }: { verified?: boolean }) {
  if (verified === undefined) {
    return (
      <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] text-slate-500 dark:text-slate-400">
        미확인
      </span>
    );
  }
  if (verified) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
        title="검증된 공급자"
      >
        <ShieldCheck className="h-3 w-3" aria-hidden />
        검증됨
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] text-slate-500 dark:text-slate-400"
      title="미검증 공급자"
    >
      <ShieldX className="h-3 w-3" aria-hidden />
      미검증
    </span>
  );
}

/**
 * 평점 별 표시 — 0~5 (소수 1자리).
 *
 * 5개 별을 fill/half/empty 분기로 렌더. lucide-react 의 Star 는 fill 옵션 없으므로 색상으로 분기.
 * 시각 단독 의존 회피 — aria-label 에 숫자 명시 (예: "5점 만점에 4.5점").
 */
function RatingStars({ rating }: { rating: number }) {
  const stars = [1, 2, 3, 4, 5].map((i) => {
    if (rating >= i) return 'full';
    if (rating >= i - 0.5) return 'half';
    return 'empty';
  });
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`5점 만점에 ${rating.toFixed(1)}점`}
    >
      {stars.map((kind, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${
            kind === 'full'
              ? 'fill-amber-400 text-amber-400'
              : kind === 'half'
                ? 'fill-amber-200 text-amber-400'
                : 'text-slate-300'
          }`}
          aria-hidden
        />
      ))}
      <span className="ml-1 text-xs font-medium tabular-nums text-slate-700 dark:text-slate-200">
        {rating.toFixed(1)}
      </span>
    </span>
  );
}
