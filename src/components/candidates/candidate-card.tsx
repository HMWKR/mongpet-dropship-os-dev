'use client';

/**
 * 후보 카드 — 모바일 뷰포트(<md) 전용 카드 리스트 아이템.
 *
 * R11 신설(2026-05-24, 김하은) — R10 시각 검증에서 발견된 [High] MOBILE-TABLE-VERTICAL-TEXT-COLLAPSE
 * 해소. 9열 테이블이 모바일에서 1글자 폭 세로 적층되는 문제를 해결하기 위해 md 미만 뷰포트에서는
 * 테이블 대신 본 카드 리스트로 변환. 데스크톱(md+)은 기존 테이블 유지.
 *
 * 정보 우선순위 (운영자 검수 흐름):
 *   1. 썸네일(64×64) + 상품명 — 시각 식별
 *   2. 권리 배지 2개 (이미지 + 카피) — 광고 가능 여부
 *   3. 카테고리 | 공급가 — 분류·가격 메타
 *   4. 기회점수 + 권장 판매가
 *   5. 상태 배지 + 상세 진입 링크
 *
 * 한국어 접근성 — aria-label, 의미적 article 컨테이너, 키보드 진입 가능 링크.
 * Tailwind 표준 클래스만 사용 (arbitrary value 금지).
 */
import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { ChevronRight, History, ImageOff, Layers } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import { ImageRightsBadge } from '@/components/candidates/image-rights-badge';
import { SaturationGauge } from '@/components/candidates/saturation-gauge';
import { TagChips } from '@/components/candidates/tag-chips';
import { useCandidateTagsQuery } from '@/hooks/use-candidate-tags';
import { StatusBadge } from '@/components/ui/status-badge';
import { Tooltip } from '@/components/ui/tooltip';
import type { CandidateProduct, ImageRightsStatus, SourcingCandidate } from '@/types';

/** 메인 이미지 URL 선정 — page.tsx pickMainImageUrl 과 동일 우선순위 (재정의 — 중복 import 회피). */
function pickMainImageUrl(product: CandidateProduct): string | undefined {
  if (product.mainImageUrl) return product.mainImageUrl;
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) return product.imageUrls[0];
  if (product.images?.mainImageUrl) return product.images.mainImageUrl;
  return undefined;
}

interface Props {
  candidate: SourcingCandidate;
}

export function CandidateCard({ candidate }: Props) {
  const mainUrl = pickMainImageUrl(candidate.product);
  const imageRights: ImageRightsStatus = candidate.product.imageRightsStatus ?? 'UNKNOWN';
  const descRights: ImageRightsStatus = candidate.product.descriptionRightsStatus ?? 'UNKNOWN';
  const categoryLabel = (candidate.product.categoryPath ?? []).join(' / ') || '—';
  const detailHref = `/candidates/${candidate.id}`;
  // R14-4 NEW-2 — alternativeSuppliers 개수 (그룹 내 다른 도매처 발견 시각화)
  const altSupplierCount = (candidate.product.alternativeSuppliers ?? []).length;
  // R14-4 NEW-6 — saturation compact 배지 (게이지 detailed 는 상세 페이지)
  const saturationBreakdown = candidate.score?.breakdown;
  // R18-2 — 후보 태그 (BE 라이브 정합, 객체 모델). 후보 목록 응답이 assignments include 안 함 →
  // 카드별 hook 호출하나 enabled: false (캐시 전용). BE 후속에서 후보 응답에 assignments 도래 시 자동 표시.
  const { data: tagsData } = useCandidateTagsQuery(candidate.id);
  const tags = (tagsData?.assignments ?? []).map((a) => a.tag.name);

  return (
    <article
      data-card="candidate"
      className="rounded-lg border bg-white p-3 shadow-sm hover:border-primary dark:border-slate-700 dark:bg-slate-800 dark:hover:border-primary-400"
      aria-label={`후보 ${candidate.product.title}`}
    >
      <div className="flex gap-3">
        {/* 1. 썸네일 — 64×64 (모바일 가독성 + 카드 폭에 어울리는 비율) */}
        <CardThumbnail src={mainUrl} alt={candidate.product.title} />

        {/* 2. 본문 영역 — flex-1 로 남은 폭 전부 */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {/* 상품명 + 상세 진입 화살표 */}
          <Link
            href={detailHref}
            className="flex items-start justify-between gap-2 text-sm font-medium text-slate-800 hover:text-primary"
          >
            <span className="line-clamp-2 flex-1 break-words">{candidate.product.title}</span>
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          </Link>

          {/* 권리 배지 + Saturation 배지 + Multi-supplier 배지 — 가로 wrap */}
          <div className="flex flex-wrap items-center gap-1">
            <ImageRightsBadge status={imageRights} kind="image" variant="short" />
            <ImageRightsBadge status={descRights} kind="description" variant="short" />
            {/* R14-4 NEW-6 — saturation compact 배지 (있을 때만) */}
            <SaturationGauge breakdown={saturationBreakdown} variant="compact" />
            {/* R14-4 NEW-2 — 다른 도매처 N건 발견 배지 (있을 때만)
                R31 #8 (신예진 + 강유나 + 김하은, 2026-05-26) — title 속성 → Tooltip 컴포넌트.
                  모바일 터치 0 노출 + 키보드 0 접근 결함 해소 (WCAG 1.4.13 Content on Hover or Focus AA).
                  tabIndex=0 으로 trigger 영역을 focusable 화 → 키보드 Tab 으로 진입 시 tooltip 노출. */}
            {altSupplierCount > 0 && (
              <Tooltip content={`동일/유사 상품을 판매하는 다른 도매처 ${altSupplierCount}건`}>
                <span
                  tabIndex={0}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-medium text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                  aria-label={`다른 도매처 ${altSupplierCount}건`}
                >
                  <Layers className="h-3 w-3" aria-hidden />
                  +{altSupplierCount}
                </span>
              </Tooltip>
            )}
            {/* R38-C (송민호 + 김하은 + 황지원, 2026-05-27) — F3 dedup 시각 배지.
                workspace 전역에서 같은 sourceProductId 의 candidate 가 본 페이지 외 영역에 영속할 때만 표시.
                amber 톤 (주의 신호) + History 아이콘 + "이전 sourcing N회 등장" Tooltip. */}
            {typeof candidate.prevSourcingCount === 'number' && candidate.prevSourcingCount > 0 && (
              <Tooltip
                content={`이전 sourcing 에서 ${candidate.prevSourcingCount}회 등장한 후보 (workspace 전역 중복)`}
              >
                <span
                  tabIndex={0}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[10px] font-medium text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
                  aria-label={`이전 sourcing ${candidate.prevSourcingCount}회 중복`}
                >
                  <History className="h-3 w-3" aria-hidden />
                  이전 {candidate.prevSourcingCount}회
                </span>
              </Tooltip>
            )}
          </div>

          {/* R17-1 — 태그 칩 (1~3개, BE 미도래 시 빈 렌더) */}
          {tags.length > 0 && <TagChips tags={tags} max={3} size="xs" />}

          {/* 메타 정보 — 카테고리 | 공급가 */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span className="truncate">{categoryLabel}</span>
            <span className="text-slate-300" aria-hidden>
              |
            </span>
            <span className="tabular-nums">
              공급 {candidate.pricing.supplyPrice.toLocaleString('ko-KR')}원
            </span>
          </div>

          {/* 점수 + 권장 판매가 */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="text-slate-500">점수</span>
            <span className="tabular-nums font-medium text-slate-700">
              {candidate.score ? candidate.score.score.toFixed(1) : '—'}
            </span>
            <span className="text-slate-300" aria-hidden>
              |
            </span>
            <span className="text-slate-500">권장</span>
            <span className="tabular-nums font-medium text-slate-700">
              {candidate.pricing.recommendedSalePrice.toLocaleString('ko-KR')}원
            </span>
          </div>

          {/* 상태 배지 + 상세 진입 텍스트 링크 (반복 — 화살표만으론 모바일 터치 영역 부족) */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <StatusBadge status={candidate.status} />
            <Link
              href={detailHref}
              className="text-xs font-medium text-primary hover:underline"
              aria-label={`${candidate.product.title} 상세 보기`}
            >
              상세 보기
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * 카드 썸네일 — page.tsx Thumbnail 의 모바일 버전 (64×64).
 *
 * CR-fix W4-6 (frontend-review 2026-05-26, 정하린):
 *   기존: `<img>` raw — next/image 의 width/height + lazy + blur 자동 최적화 0.
 *   변경: `next/image` Image 컴포넌트 + `unoptimized` (운영 도메인 미확정).
 *     - width/height 명시 → CLS 보장 (Lighthouse CLS 즉시 개선).
 *     - lazy 기본 (loading="lazy" 명시 X — next/image 가 자동).
 *     - 운영 도메인 확정 후 (NEXT_PUBLIC_IMAGE_DOMAINS env 설정 + next.config.js remotePatterns 갱신) 시점에
 *       `unoptimized` 제거 → 자동 WebP/AVIF/srcset 활성 (~150KB → ~30KB 추정).
 * CR-fix B6-1 (조현우) 정합 — `safeImageSrc` 가드 (data:image/* 만 허용, javascript: 등 차단).
 */
function CardThumbnail({ src, alt }: { src: string | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border bg-slate-100 text-slate-400"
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
      className="h-16 w-16 shrink-0 rounded-md border bg-slate-50 object-cover"
    />
  );
}
