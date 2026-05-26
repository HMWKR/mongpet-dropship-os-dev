'use client';

/**
 * QueueList — R12 P1-9 권리 검수 큐 리스트 (김하은).
 *
 * 큐 카드 리스트 + 다중 선택 체크박스 + 단건 액션 버튼.
 *
 * 정보 우선순위 (운영자 검수 흐름):
 *   1. 체크박스 (다중 선택)
 *   2. 썸네일 (시각 식별)
 *   3. 상품명 + 카테고리
 *   4. 권리 배지 2개 (이미지/카피) + unclearTarget 강조
 *   5. 단건 액션 "권리 클리어"
 *
 * 체크박스 정책:
 *   - 부모(page) 가 selectedIds: Set<string> 관리 → onToggle(id)
 *   - 일괄 승격은 부모가 트리거 (상단 액션 바)
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useState } from 'react';
import Image from 'next/image';
import { ImageOff, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ImageRightsBadge } from '@/components/candidates/image-rights-badge';
import { Tooltip } from '@/components/ui/tooltip';
import { safeImageSrc } from '@/lib/url';
import type { CandidateProduct, RightsReviewItem } from '@/types';

/** 메인 이미지 선정 — candidate-card.tsx pickMainImageUrl 정합. */
function pickMainImageUrl(product: CandidateProduct): string | undefined {
  if (product.mainImageUrl) return product.mainImageUrl;
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) return product.imageUrls[0];
  if (product.images?.mainImageUrl) return product.images.mainImageUrl;
  return undefined;
}

interface Props {
  items: RightsReviewItem[];
  selectedIds: Set<string>;
  onToggle: (candidateId: string) => void;
  onApproveSingle: (item: RightsReviewItem) => void;
}

export function QueueList({ items, selectedIds, onToggle, onApproveSingle }: Props) {
  return (
    <ul className="space-y-3" aria-label="권리 검수 큐 목록">
      {items.map((item) => (
        <QueueCard
          key={item.id}
          item={item}
          isSelected={selectedIds.has(item.candidateId)}
          onToggle={() => onToggle(item.candidateId)}
          onApprove={() => onApproveSingle(item)}
        />
      ))}
    </ul>
  );
}

interface CardProps {
  item: RightsReviewItem;
  isSelected: boolean;
  onToggle: () => void;
  onApprove: () => void;
}

function QueueCard({ item, isSelected, onToggle, onApprove }: CardProps) {
  const { product, candidateId, imageRightsStatus, descriptionRightsStatus, unclearTarget, enqueuedAt } = item;
  const mainUrl = pickMainImageUrl(product);
  const categoryLabel = (product.categoryPath ?? []).join(' / ') || '—';

  return (
    <li
      className={`rounded-lg border bg-white dark:bg-slate-900 p-3 shadow-sm transition-colors ${
        isSelected ? 'border-primary ring-2 ring-primary/40' : 'hover:border-primary/40'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* 체크박스 */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggle}
          aria-label={`${product.title} 일괄 선택`}
          className="mt-3 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
        />

        {/* 썸네일 */}
        <QueueThumbnail src={mainUrl} alt={product.title} />

        {/* 본문 */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="line-clamp-2 break-words text-sm font-medium text-slate-800 dark:text-slate-100">
                {product.title}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{categoryLabel}</p>
            </div>
            {/* 단건 "권리 클리어" 액션 */}
            <button
              type="button"
              onClick={onApprove}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-1"
              aria-label={`${product.title} 권리 클리어`}
            >
              <ShieldCheck className="h-3 w-3" aria-hidden />
              권리 클리어
            </button>
          </div>

          {/* 권리 배지 2개 + unclearTarget 강조 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <ImageRightsBadge status={imageRightsStatus} kind="image" variant="short" />
            <ImageRightsBadge status={descriptionRightsStatus} kind="description" variant="short" />
            <UnclearTargetBadge target={unclearTarget} />
          </div>

          {/* 메타 */}
          <p className="text-[11px] text-slate-400">
            큐 진입: {new Date(enqueuedAt).toLocaleString('ko-KR')} · 후보 ID: {candidateId.slice(0, 8)}…
          </p>
        </div>
      </div>
    </li>
  );
}

/** 어느 권리(image/description/both) 가 UNCLEAR/UNKNOWN 인지 시각 강조. */
function UnclearTargetBadge({ target }: { target: 'image' | 'description' | 'both' }) {
  const label =
    target === 'both'
      ? '이미지+카피 모두 검수 필요'
      : target === 'image'
        ? '이미지 검수 필요'
        : '카피 검수 필요';
  return (
    <Tooltip content={label}>
      <span
        tabIndex={0}
        className="inline-flex min-h-11 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200"
      >
        <ShieldAlert className="h-3 w-3" aria-hidden />
        {label}
      </span>
    </Tooltip>
  );
}

/** 검수 큐 카드 썸네일 — candidate-card CardThumbnail 정합 (next/image + safeImageSrc). */
function QueueThumbnail({ src, alt }: { src: string | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (이미지 없음)`}
      >
        <ImageOff className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    <Image
      src={safe}
      alt={alt}
      width={64}
      height={64}
      unoptimized
      onError={() => setFailed(true)}
      className="h-16 w-16 shrink-0 rounded-md border bg-slate-50 dark:bg-slate-800 object-cover"
    />
  );
}
