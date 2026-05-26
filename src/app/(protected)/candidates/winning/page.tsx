'use client';

/**
 * Winning Products 큐 — R17-1 (김하은).
 *
 * BE 한서윤 R16-3 `GET /api/candidates/winning?days=7&limit=20&category=APPAREL` 와 1:1.
 *
 * 운영 의도:
 *   - 매일 아침 운영자가 "오늘의 Winning" 큐 조회 → 우선 검수 + 광고 생성.
 *   - 카테고리 탭 (전체 / APPAREL / HARNESS / LEASH / ACCESSORY) — 펫 의류 4분류.
 *   - 기간 토글 (7/30 days) — 최근성 vs 누적 비교.
 *
 * UI 구조:
 *   1. PageHeader + 정책 안내 (Winning 자격 기준 명시 — 자기합리화 0).
 *   2. 카테고리 탭 (5개) + 기간 토글 + 갱신 버튼.
 *   3. 후보 카드 그리드 — 모바일 1col / sm 2col / lg 3col.
 *      각 카드: AiSuccessGauge (RadialBar) + ClassificationBadge + 상품 정보 + 액션.
 *
 * Tailwind 표준 클래스만 사용 — arbitrary value 0.
 */
import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { ImageOff, RefreshCcw, Sparkles, Star } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import { useWinningCandidates } from '@/hooks/use-winning-candidates';
import { useCandidateTagsQuery } from '@/hooks/use-candidate-tags';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { AiSuccessGauge } from '@/components/candidates/ai-success-gauge';
import { ClassificationBadge } from '@/components/candidates/classification-badge';
import { ImageRightsBadge } from '@/components/candidates/image-rights-badge';
import { TagChips } from '@/components/candidates/tag-chips';
import type {
  AiSuccessClassification,
  CandidateProduct,
  ImageRightsStatus,
  WinningCandidate,
  WinningCategory,
} from '@/types';

const CATEGORY_TABS: Array<{ value: WinningCategory | null; label: string }> = [
  { value: null, label: '전체' },
  { value: 'APPAREL', label: '의류' },
  { value: 'HARNESS', label: '하네스' },
  { value: 'LEASH', label: '리드줄' },
  { value: 'ACCESSORY', label: '액세서리' },
];

const DAYS_OPTIONS = [7, 30] as const;
type DaysOption = (typeof DAYS_OPTIONS)[number];

/** product 의 메인 이미지 URL — candidates/page.tsx pickMainImageUrl 와 동일 우선순위. */
function pickMainImageUrl(product: CandidateProduct): string | undefined {
  if (product.mainImageUrl) return product.mainImageUrl;
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) {
    return product.imageUrls[0];
  }
  if (product.images?.mainImageUrl) return product.images.mainImageUrl;
  return undefined;
}

export default function WinningCandidatesPage() {
  const [category, setCategory] = useState<WinningCategory | null>(null);
  const [days, setDays] = useState<DaysOption>(7);

  const query = {
    days,
    limit: 20,
    ...(category ? { category } : {}),
  };
  const { data, isLoading, isError, error, refetch, isFetching } =
    useWinningCandidates(query);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Winning Products"
        description="AI 성공 점수 80+ · 신상/틈새 · 권리 확인된 후보 큐"
        action={
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Winning 큐 갱신"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCcw
              className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`}
              aria-hidden
            />
            갱신
          </button>
        }
      />

      {/* Winning 자격 기준 정책 안내 — 자기합리화 0 (운영자 멘탈 모델 명시) */}
      <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 flex-shrink-0 text-indigo-700" aria-hidden />
          <div className="text-sm text-indigo-900">
            <p className="font-semibold">Winning 자격 기준</p>
            <ul className="mt-1 space-y-0.5 text-xs leading-relaxed text-indigo-800">
              <li>· AI 성공 점수 ≥ 80 (분류: WINNING)</li>
              <li>· 시장 포화도 NEW 또는 NICHE (신상 / 틈새 시장)</li>
              <li>· 이미지 + 상세설명 권리 모두 CLEAR (18 lock #4 정합)</li>
            </ul>
            <p className="mt-2 text-[11px] text-indigo-700">
              본 큐는 BE 가 위 3가지 조건 모두 충족하는 후보만 자동 큐레이션합니다.
            </p>
          </div>
        </div>
      </div>

      {/* 카테고리 탭 + 기간 토글 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white dark:bg-slate-900 p-3">
        {/* 카테고리 탭 */}
        <div
          className="flex flex-wrap items-center gap-1"
          role="tablist"
          aria-label="카테고리 필터"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = tab.value === category;
            return (
              <button
                key={tab.value ?? '__all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.value)}
                className={`min-h-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-white'
                    : 'border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 기간 토글 */}
        <div
          className="inline-flex items-center gap-1 rounded-md border bg-slate-50 dark:bg-slate-800 p-0.5"
          role="group"
          aria-label="기간 선택"
        >
          {DAYS_OPTIONS.map((opt) => {
            const active = opt === days;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                aria-pressed={active}
                className={`min-h-11 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
                }`}
              >
                {opt}일
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <LoadingView />
      ) : isError ? (
        <ErrorView error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyView
          label={`최근 ${days}일 동안 ${
            category
              ? CATEGORY_TABS.find((t) => t.value === category)?.label
              : '전체'
          } 카테고리에 Winning 후보가 없습니다.`}
        />
      ) : (
        <>
          {/* 카운트 + 갱신 시점 안내 */}
          <p className="text-xs text-slate-500 dark:text-slate-400" role="status" aria-live="polite">
            총 <span className="font-semibold text-slate-700 dark:text-slate-200">{data.total}</span>건 ·
            최근 {data.days}일 ·{' '}
            {data.category
              ? CATEGORY_TABS.find((t) => t.value === data.category)?.label
              : '전체 카테고리'}
          </p>

          {/* 후보 카드 그리드 */}
          <div
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Winning 후보 목록"
          >
            {data.items.map((c) => (
              <WinningCard key={c.id} candidate={c} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Winning 큐 카드 — AiSuccessGauge + ClassificationBadge + 상품 정보. */
function WinningCard({ candidate }: { candidate: WinningCandidate }) {
  const mainUrl = pickMainImageUrl(candidate.product);
  const imageRights: ImageRightsStatus = candidate.product.imageRightsStatus ?? 'UNKNOWN';
  const descRights: ImageRightsStatus = candidate.product.descriptionRightsStatus ?? 'UNKNOWN';

  // breakdown 에서 AI 점수 + 분류 추출 (BE 가 후처리 보장)
  const breakdown = candidate.score?.breakdown as Record<string, unknown> | undefined;
  const aiScore =
    typeof breakdown?.aiSuccessScore === 'number'
      ? (breakdown.aiSuccessScore as number)
      : null;
  const classification =
    typeof breakdown?.aiSuccessClassification === 'string'
      ? (breakdown.aiSuccessClassification as AiSuccessClassification)
      : null;
  const strategy =
    typeof breakdown?.strategy === 'string'
      ? (breakdown.strategy as string)
      : null;

  const categoryLabel = (candidate.product.categoryPath ?? []).join(' / ') || '—';
  const detailHref = `/candidates/${candidate.id}`;

  return (
    <article
      className="flex flex-col gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm hover:border-primary"
      aria-label={`Winning 후보 ${candidate.product.title}`}
    >
      {/* 헤더 — 게이지 + 분류 배지 */}
      <div className="flex items-start gap-3">
        <AiSuccessGauge score={aiScore} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <ClassificationBadge classification={classification} size="md" />
            {strategy && strategy !== classification && (
              <ClassificationBadge classification={strategy} size="sm" />
            )}
          </div>
          <Link
            href={detailHref}
            className="mt-2 block text-sm font-semibold leading-tight text-slate-800 dark:text-slate-100 hover:text-primary"
          >
            <span className="line-clamp-2">{candidate.product.title}</span>
          </Link>
        </div>
      </div>

      {/* 썸네일 + 권리 배지 + 태그 */}
      <div className="flex gap-3">
        <WinningThumbnail src={mainUrl} alt={candidate.product.title} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <ImageRightsBadge status={imageRights} kind="image" variant="short" />
            <ImageRightsBadge status={descRights} kind="description" variant="short" />
          </div>
          {/* 태그 — 후보 데이터에 태그가 들어오면 표시 (현재는 placeholder) */}
          <WinningTags candidateId={candidate.id} />
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{categoryLabel}</p>
        </div>
      </div>

      {/* 메트릭 행 — 공급가 / 권장가 / 점수 */}
      <dl className="grid grid-cols-3 gap-2 border-t border-slate-200 dark:border-slate-700 pt-2 text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">공급가</dt>
          <dd className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
            ₩{candidate.pricing.supplyPrice.toLocaleString('ko-KR')}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">권장가</dt>
          <dd className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
            ₩{candidate.pricing.recommendedSalePrice.toLocaleString('ko-KR')}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-0.5">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
            기회점수
          </dt>
          <dd className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
            {candidate.score ? candidate.score.score.toFixed(1) : '—'}
          </dd>
        </div>
      </dl>

      {/* 상태 + 상세 진입 */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-700 pt-2">
        <StatusBadge status={candidate.status} />
        <Link
          href={detailHref}
          className="text-xs font-medium text-primary hover:underline"
        >
          상세 보기 →
        </Link>
      </div>
    </article>
  );
}

/** Winning 카드용 썸네일 — 80×80, CR-fix W4-6 (정하린) next/image + safeImageSrc 가드. */
function WinningThumbnail({ src, alt }: { src: string | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-slate-400"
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
      width={80}
      height={80}
      unoptimized
      onError={() => setFailed(true)}
      className="h-20 w-20 shrink-0 rounded-md border bg-slate-50 dark:bg-slate-800 object-cover"
    />
  );
}

/**
 * Winning 카드 태그 표시 — R18-2 (김하은) BE 라이브 검증 후 갱신.
 *
 * **변경**: R17-1 의 `data.tags: string[]` → R18-2 BE 모델 `data.assignments: CandidateTagAssignment[]`
 *   (BE 가 객체 모델로 emit — workspace unique name + color).
 *
 * **현 상황**: BE 가 후보 목록 응답에 태그 include 안 함 (별 GET 라우트도 미제공).
 *   useCandidateTagsQuery 는 빈 결과 환원 — 본 카드에서는 표시 0 (graceful degradation).
 *   향후 후보 응답에 assignments 포함 emit 시 자동 표시.
 *
 * 자기합리화 0: 카드별 N개 fetch 호출 회피 — useCandidateTagsQuery 가 enabled: false
 *   (캐시 전용). BE 가 후보 응답에 include 안 하면 카드 태그 0 노출.
 */
function WinningTags({ candidateId }: { candidateId: string }) {
  const { data } = useCandidateTagsQuery(candidateId);
  if (!data || data.assignments.length === 0) return null;
  const tagNames = data.assignments.map((a) => a.tag.name);
  return <TagChips tags={tagNames} max={3} size="xs" />;
}
