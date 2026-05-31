'use client';

/**
 * 소싱 후보 목록 — FilterBar 16 필드 + 모바일 카드 + 데스크톱 9열 테이블 + 비교/CSV 통합.
 *
 * R11-3 (2026-05-24, 이서현) 추가:
 *   - 각 행/카드에 체크박스(aria-label) — 2~3개 선택 → "비교(N)" 버튼 활성
 *   - ComparisonPanel 모달 (P1-11)
 *   - "CSV 내보내기" 버튼 — 현재 필터 결과를 19컬럼 한국어 헤더 + UTF-8 BOM 파일로 다운로드 (P1-13)
 *
 * 체크박스 제약: 최대 3개 (사용자 명시 "2~3건"). 3개 도달 후 추가 클릭은 무시 + 시각 disabled.
 *
 * R11 모바일 카드뷰 보존 — md 미만은 CandidateCard, md 이상은 9열 테이블.
 * URL 동기화 — FilterBar 가 router.replace 로 ?keyword=...&imageRightsStatus=... 형태로 쿼리 갱신.
 */
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { Download, GitCompare, ImageOff } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import { useCandidates, useBulkDecision, type BulkDecisionAction } from '@/hooks/use-candidates';
import { BulkActionBar } from '@/components/candidates/bulk-action-bar';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { FilterBar } from '@/components/candidates/filter-bar';
import { ImageRightsBadge } from '@/components/candidates/image-rights-badge';
import { CandidateCard } from '@/components/candidates/candidate-card';
import { ComparisonPanel } from '@/components/candidates/comparison-panel';
import {
  buildCandidatesCsv,
  buildCsvFilename,
  downloadCsv,
} from '@/lib/csv-export';
import type {
  CandidateFilter,
  CandidateProduct,
  ImageRightsStatus,
  SourcingCandidate,
} from '@/types';

/** 비교 최대 개수 — 사용자 명시 "2~3건" 의 상한. */
const MAX_COMPARE = 3;

/** product 의 메인 이미지 URL — 신규 mainImageUrl 우선, 없으면 imageUrls[0], 없으면 legacy. */
function pickMainImageUrl(product: CandidateProduct): string | undefined {
  if (product.mainImageUrl) return product.mainImageUrl;
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) return product.imageUrls[0];
  if (product.images?.mainImageUrl) return product.images.mainImageUrl;
  return undefined;
}

function CandidatesInner() {
  const searchParams = useSearchParams();
  // D-Z-CIG-028 fix (2026-05-26, Z-5 HIGH) — sourcingRunId alias.
  //   이전: `?runId=` 만 처리 → 외부/내부 링크의 `?sourcingRunId=` 형식은 silent 무시 (전체 후보 redirect).
  //   fix : 양쪽 query 이름 모두 인식 (`runId` 우선, 없으면 `sourcingRunId`).
  const runId = searchParams.get('runId') ?? searchParams.get('sourcingRunId') ?? undefined;

  // 필터는 FilterBar 에서 URL ↔ 상태 동기화 — 부모는 onChange 로만 수신
  const [filter, setFilter] = useState<CandidateFilter>({ runId, page: 1, limit: 20 });

  const { data, isLoading, isError, error, refetch } = useCandidates(filter);

  // 선택된 후보 id Set (비교 대상)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showComparison, setShowComparison] = useState(false);

  // page 변경은 별도 — FilterBar 외부에서 페이지네이션 컴포넌트가 담당
  const onPageChange = (page: number) => setFilter((prev) => ({ ...prev, page }));

  /** 체크박스 토글 — 상한(MAX_COMPARE) 도달 시 비활성. */
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        // HBA O1-B — bulk 결정 위해 선택 무제한 (비교는 2~3건일 때만 활성).
        next.add(id);
      }
      return next;
    });
  };

  /** 선택 해제 — ComparisonPanel 내부 X 버튼이 호출. */
  const removeFromComparison = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  /** 비교 패널 닫기 + 선택 정리. */
  const closeComparison = () => {
    setShowComparison(false);
    setSelectedIds(new Set());
  };

  /** 현재 페이지에 노출된 items 중 선택된 후보 객체 배열. */
  const selectedCandidates: SourcingCandidate[] = useMemo(() => {
    if (!data?.items) return [];
    return data.items.filter((c) => selectedIds.has(c.id));
  }, [data?.items, selectedIds]);

  /** CSV 내보내기 — 현재 페이지의 data.items 만 export (전체 페이지는 추후 별 라운드). */
  const onExportCsv = () => {
    if (!data?.items || data.items.length === 0) return;
    const csv = buildCandidatesCsv(data.items);
    downloadCsv(csv, buildCsvFilename('candidates'));
  };

  const canCompare = selectedIds.size >= 2 && selectedIds.size <= MAX_COMPARE;

  // HBA O1-B — 일괄 결정 (승인/보류/거절).
  const bulkDecision = useBulkDecision();
  const [bulkResult, setBulkResult] = useState<{ applied: number; skipped: number } | null>(null);
  // 선택 후보 중 권리 불명확(이미지 or 상세설명 != CLEAR) 수 — bulk 승인 시 광고 부적격 주의 (현재 페이지 기준).
  const unclearSelectedCount = selectedCandidates.filter(
    (c) => c.product.imageRightsStatus !== 'CLEAR' || c.product.descriptionRightsStatus !== 'CLEAR',
  ).length;
  const handleBulkDecision = (action: BulkDecisionAction, reason?: string) => {
    if (selectedIds.size === 0) return;
    bulkDecision.mutate(
      { candidateIds: Array.from(selectedIds), action, reason },
      {
        onSuccess: (res) => {
          setBulkResult({ applied: res.applied, skipped: res.skipped });
          setSelectedIds(new Set());
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="소싱 후보"
        description={runId ? `실행 ${runId.slice(0, 8)}… 의 후보` : '전체 후보 검수 · 승인/보류/거절'}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canCompare}
              onClick={() => setShowComparison(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={`선택한 ${selectedIds.size}건 비교`}
            >
              <GitCompare className="h-3.5 w-3.5" aria-hidden />
              비교 ({selectedIds.size})
            </button>
            <button
              type="button"
              disabled={!data?.items || data.items.length === 0}
              onClick={onExportCsv}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="현재 필터 결과 CSV 내보내기"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              CSV 내보내기
            </button>
          </div>
        }
      />

      <FilterBar onChange={setFilter} runId={runId} resultCount={data?.total} />

      {/* 선택/비교 안내 + 일괄 결정 결과 (HBA O1-B) */}
      {selectedIds.size === 1 && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-700"
        >
          1건 더 선택하면 비교(2~3건) 가능 · 또는 아래 바에서 일괄 결정
        </p>
      )}
      {bulkResult && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
        >
          일괄 결정 완료: {bulkResult.applied}건 적용
          {bulkResult.skipped > 0 ? ` · ${bulkResult.skipped}건 스킵(타 워크스페이스/없음)` : ''}
        </p>
      )}

      {isLoading ? (
        <LoadingView />
      ) : isError ? (
        <ErrorView error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyView label="조건에 맞는 후보가 없습니다." />
      ) : (
        <>
          {/* 모바일(md 미만) — 카드 리스트 (R11 [High] MOBILE-TABLE-VERTICAL-TEXT-COLLAPSE 해소) */}
          <div className="space-y-3 md:hidden" aria-label="후보 목록 (모바일 카드)">
            {data.items.map((c) => {
              const isChecked = selectedIds.has(c.id);
              const reachedMax = selectedIds.size >= MAX_COMPARE && !isChecked;
              return (
                <div
                  key={c.id}
                  className={`flex items-start gap-2 ${isChecked ? 'rounded-lg ring-2 ring-primary/40' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={reachedMax}
                    onChange={() => toggleSelect(c.id)}
                    aria-label={`${c.product.title} 비교 선택`}
                    className="mt-3 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  <div className="flex-1">
                    <CandidateCard candidate={c} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 데스크톱(md 이상) — 9열 테이블 + 체크박스 컬럼 */}
          <div className="hidden overflow-x-auto rounded-lg border bg-white dark:bg-slate-900 md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">비교 선택</span>
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">이미지</th>
                  <th scope="col" className="px-3 py-2 font-medium">상품명</th>
                  <th scope="col" className="px-3 py-2 font-medium">권리</th>
                  <th scope="col" className="px-3 py-2 font-medium">카테고리</th>
                  <th scope="col" className="px-3 py-2 font-medium">공급가</th>
                  <th scope="col" className="px-3 py-2 font-medium">기회점수</th>
                  <th scope="col" className="px-3 py-2 font-medium">권장 판매가</th>
                  <th scope="col" className="px-3 py-2 font-medium">상태</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">동작</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((c) => {
                  const mainUrl = pickMainImageUrl(c.product);
                  const imageRights: ImageRightsStatus = c.product.imageRightsStatus ?? 'UNKNOWN';
                  const descRights: ImageRightsStatus = c.product.descriptionRightsStatus ?? 'UNKNOWN';
                  const categoryLabel = (c.product.categoryPath ?? []).join(' / ') || '—';
                  const isChecked = selectedIds.has(c.id);
                  const reachedMax = false; // HBA O1-B — 선택 무제한 (비교 cap 제거, bulk 결정용)
                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800 ${isChecked ? 'bg-primary/5' : ''}`}
                    >
                      {/* 0. 체크박스 */}
                      <td className="px-3 py-2" data-col="compareCheckbox">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={reachedMax}
                          onChange={() => toggleSelect(c.id)}
                          aria-label={`${c.product.title} 비교 선택`}
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                        />
                      </td>
                      {/* 1. 썸네일 */}
                      <td className="px-3 py-2" data-col="thumbnail">
                        <Thumbnail src={mainUrl} alt={c.product.title} />
                      </td>
                      {/* 2. 상품명 */}
                      <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-200" data-col="title">
                        <Link
                          href={`/candidates/${c.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {c.product.title}
                        </Link>
                      </td>
                      {/* 3. 권리 배지 (이미지 + 상세설명 가로 2개) */}
                      <td className="px-3 py-2" data-col="rights">
                        <div className="flex flex-col gap-1">
                          <ImageRightsBadge status={imageRights} kind="image" variant="short" />
                          <ImageRightsBadge status={descRights} kind="description" variant="short" />
                        </div>
                      </td>
                      {/* 4. 카테고리 */}
                      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300" data-col="category">
                        {categoryLabel}
                      </td>
                      {/* 5. 공급가 */}
                      <td
                        className="px-3 py-2 tabular-nums text-slate-600 dark:text-slate-300"
                        data-col="supplyPrice"
                      >
                        {c.pricing.supplyPrice.toLocaleString('ko-KR')}원
                      </td>
                      {/* 6. 기회점수 */}
                      <td className="px-3 py-2 tabular-nums" data-col="score">
                        {c.score ? c.score.score.toFixed(1) : '—'}
                      </td>
                      {/* 7. 권장 판매가 */}
                      <td className="px-3 py-2 tabular-nums" data-col="recommendedSalePrice">
                        {c.pricing.recommendedSalePrice.toLocaleString('ko-KR')}원
                      </td>
                      {/* 8. 상태 */}
                      <td className="px-3 py-2" data-col="status">
                        <StatusBadge status={c.status} />
                      </td>
                      {/* 9. 상세 */}
                      <td className="px-3 py-2 text-right" data-col="detail">
                        <Link
                          href={`/candidates/${c.id}`}
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          상세
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} totalPages={data.totalPages} onPageChange={onPageChange} />
        </>
      )}

      {/* HBA O1-B — 일괄 결정 바 (선택 ≥1 시 sticky 노출) */}
      <BulkActionBar
        selectedCount={selectedIds.size}
        unclearCount={unclearSelectedCount}
        pending={bulkDecision.isPending}
        onDecision={handleBulkDecision}
        onClear={() => setSelectedIds(new Set())}
      />

      {/* 비교 패널 — 2~3개 선택 + 사용자가 "비교" 버튼 클릭 시 노출 */}
      {showComparison && selectedCandidates.length >= 2 && (
        <ComparisonPanel
          candidates={selectedCandidates}
          onClose={closeComparison}
          onRemove={removeFromComparison}
        />
      )}
    </div>
  );
}

/**
 * 행 썸네일 — CR-fix W4-6 (정하린) — next/image + unoptimized (운영 도메인 미확정).
 *   CR-fix B6-1 (조현우) 정합 — safeImageSrc 가드.
 */
function Thumbnail({ src, alt }: { src: string | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className="flex h-12 w-12 items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (이미지 없음)`}
      >
        <ImageOff className="h-5 w-5" aria-hidden />
      </div>
    );
  }
  return (
    <Image
      src={safe}
      alt={alt}
      width={48}
      height={48}
      unoptimized
      onError={() => setFailed(true)}
      className="h-12 w-12 rounded-md border bg-slate-50 dark:bg-slate-800 object-cover"
    />
  );
}

export default function CandidatesPage() {
  return (
    <Suspense fallback={<LoadingView />}>
      <CandidatesInner />
    </Suspense>
  );
}
