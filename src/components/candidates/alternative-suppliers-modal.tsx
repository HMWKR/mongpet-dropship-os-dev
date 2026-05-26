'use client';

/**
 * AlternativeSuppliersModal — R14-4 NEW-2 다른 도매처 비교 모달 (R15-1, 김하은).
 *
 * 후보 카드/상세에서 "다른 도매처 N건 더보기" 클릭 시 노출.
 * primary + alternatives 모두 한 테이블에서 비교 — 운영자가 최저가/배송일/평점 동시 인지.
 *
 * 시각 구조:
 *   1. PriceStats 4 카드 (min/max/avg/median) — 가격 분포 인지
 *   2. 공급자 비교 테이블 — primary 강조 + alternatives 정렬 (supplyPrice ASC default)
 *   3. 각 행: 플랫폼 / 공급가 / 배송 / 평점 / 매칭 유사도 / 외부 링크
 *
 * A11Y:
 *   - role="dialog" aria-modal="true" + ESC + body scroll lock + sticky header
 *   - 외부 링크 target=_blank rel=noopener noreferrer (Reverse Tabnabbing 차단)
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useEffect } from 'react';
import { ExternalLink, Star, Truck, X } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { AlternativeSupplier, PriceStats } from '@/types';
import { safeExternalHref } from '@/lib/url';

interface Props {
  /** primary 공급자 정보 — 그룹 내 최저가, 시각 강조. */
  primary: {
    platform: string;
    supplyPrice: number;
    shippingFee?: number;
    shippingDays?: { min: number; max: number };
    supplierRating?: number;
    sourceUrl?: string;
    sourceSkuCode?: string;
  };
  /** 그룹 내 나머지 공급자 — primary 제외. */
  alternatives: AlternativeSupplier[];
  /** 그룹 내 가격 통계 — primary + alternatives 모두 포함. */
  priceStats?: PriceStats;
  /** 모달 닫기. */
  onClose: () => void;
}

/** 플랫폼 코드 → 한국어 라벨. */
const PLATFORM_LABEL: Record<string, string> = {
  DOMEGGOOK: '도매매',
  OWNERCLAN: '오너클랜',
  DIRECT: '직거래',
};

function getPlatformLabel(code: string): string {
  return PLATFORM_LABEL[code] ?? code;
}

export function AlternativeSuppliersModal({ primary, alternatives, priceStats, onClose }: Props) {
  // ESC 키 닫기 + body scroll lock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // alternatives 를 supplyPrice ASC 로 정렬 (BE 가 이미 정렬했을 수 있지만 FE 도 보장)
  const sortedAlternatives = [...alternatives].sort((a, b) => a.supplyPrice - b.supplyPrice);
  const totalSuppliers = 1 + alternatives.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alt-suppliers-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        {/* 헤더 (sticky) */}
        <div className="flex items-start justify-between border-b bg-slate-50 dark:bg-slate-800 px-5 py-3">
          <div>
            <h3 id="alt-suppliers-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
              공급자 비교 ({totalSuppliers}건)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              동일/유사 상품을 판매하는 도매처 비교 — 최저가 공급자가 primary 채택
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="min-h-11 min-w-11 rounded-md p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* 본문 (스크롤) */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* 가격 통계 */}
          {priceStats && <PriceStatsCards stats={priceStats} />}

          {/* 공급자 비교 테이블 */}
          <div className="mt-4 overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">플랫폼</th>
                  <th scope="col" className="px-3 py-2 font-medium">공급가</th>
                  <th scope="col" className="px-3 py-2 font-medium">배송</th>
                  <th scope="col" className="px-3 py-2 font-medium">평점</th>
                  <th scope="col" className="px-3 py-2 font-medium">매칭</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">외부 링크</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {/* primary 행 — 강조 */}
                <SupplierRow
                  platform={primary.platform}
                  supplyPrice={primary.supplyPrice}
                  shippingDays={primary.shippingDays}
                  supplierRating={primary.supplierRating}
                  sourceUrl={primary.sourceUrl}
                  matchSimilarity={1.0}
                  isPrimary
                />
                {sortedAlternatives.map((alt) => (
                  <SupplierRow
                    key={`${alt.platform}-${alt.sourceProductId}`}
                    platform={alt.platform}
                    supplyPrice={alt.supplyPrice}
                    shippingDays={alt.shippingDays}
                    supplierRating={alt.supplierRating}
                    sourceUrl={alt.sourceUrl}
                    matchSimilarity={alt.matchSimilarity}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {alternatives.length === 0 && (
            <p
              className="mt-3 rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 p-3 text-center text-xs text-slate-500 dark:text-slate-400"
              role="note"
            >
              현재 그룹에 다른 도매처가 없습니다. 본 상품은 한 도매처에서만 판매됩니다.
            </p>
          )}
        </div>

        {/* 푸터 */}
        <div className="flex justify-end gap-2 border-t bg-slate-50 dark:bg-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-4 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

/** PriceStats 4 카드 — min/max/avg/median. */
function PriceStatsCards({ stats }: { stats: PriceStats }) {
  const items = [
    { label: '최저', value: stats.min, tone: 'text-emerald-700' },
    { label: '중앙값', value: stats.median, tone: 'text-slate-700 dark:text-slate-200' },
    { label: '평균', value: stats.avg, tone: 'text-slate-700 dark:text-slate-200' },
    { label: '최고', value: stats.max, tone: 'text-amber-700' },
  ];
  return (
    <dl
      className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      aria-label="가격 통계 (그룹 내 모든 공급자)"
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-md border bg-slate-50 dark:bg-slate-800 p-3 text-center"
        >
          <dt className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">{item.label}</dt>
          <dd className={`mt-1 text-sm font-semibold tabular-nums ${item.tone}`}>
            ₩{item.value.toLocaleString('ko-KR')}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface SupplierRowProps {
  platform: string;
  supplyPrice: number;
  shippingDays?: { min: number; max: number };
  supplierRating?: number;
  sourceUrl?: string;
  matchSimilarity: number;
  isPrimary?: boolean;
}

function SupplierRow({
  platform,
  supplyPrice,
  shippingDays,
  supplierRating,
  sourceUrl,
  matchSimilarity,
  isPrimary,
}: SupplierRowProps) {
  return (
    <tr className={isPrimary ? 'bg-primary/5' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-700 dark:text-slate-200">{getPlatformLabel(platform)}</span>
          {isPrimary && (
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              최저가
            </span>
          )}
        </div>
      </td>
      <td className="px-3 py-2 tabular-nums">
        <span className={isPrimary ? 'font-bold text-emerald-700' : 'text-slate-700 dark:text-slate-200'}>
          ₩{supplyPrice.toLocaleString('ko-KR')}
        </span>
      </td>
      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {shippingDays ? (
          <span className="inline-flex items-center gap-1">
            <Truck className="h-3 w-3" aria-hidden />
            {shippingDays.min === shippingDays.max
              ? `${shippingDays.min}일`
              : `${shippingDays.min}~${shippingDays.max}일`}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs">
        {typeof supplierRating === 'number' ? (
          <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
            <span className="tabular-nums">{supplierRating.toFixed(1)}</span>
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs">
        <span
          className="tabular-nums text-slate-600 dark:text-slate-300"
          title="매칭 유사도 (1.0 = 완전 일치)"
        >
          {(matchSimilarity * 100).toFixed(0)}%
        </span>
      </td>
      <td className="px-3 py-2 text-right">
        {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드. */}
        {(() => {
          const safe = safeExternalHref(sourceUrl);
          return safe ? (
            <a
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              aria-label={`${getPlatformLabel(platform)} 도매 사이트에서 확인`}
            >
              확인
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          ) : sourceUrl ? (
            <Tooltip content="유효하지 않은 URL">
              <span
                tabIndex={0}
                className="inline-flex min-h-11 min-w-11 items-center justify-center text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="유효하지 않은 URL"
              >
                —
              </span>
            </Tooltip>
          ) : (
            <span className="text-slate-400" aria-label="외부 링크 미제공">—</span>
          );
        })()}
      </td>
    </tr>
  );
}
