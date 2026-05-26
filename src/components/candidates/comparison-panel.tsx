'use client';

/**
 * 후보 비교 패널 (P1-11, R11-3, 이서현).
 *
 * 2~3 후보를 side-by-side 로 8행 메타 비교 + "이 후보 승인" 빠른 액션.
 *
 * 레이아웃:
 *   - 모달 다이얼로그 (aria-modal=true, role=dialog) — 키보드 ESC 닫기 + 외부 클릭 방지(모달 무게)
 *   - 좌측 sticky 라벨 컬럼 (8행) + 우측 후보별 컬럼 (2~3)
 *   - 각 후보 컬럼 헤더에 X 버튼 (1개 제외 — 최소 1개 유지)
 *
 * 8 비교 행:
 *   1. 썸네일 (64×64)
 *   2. 상품명
 *   3. 카테고리
 *   4. 공급가
 *   5. 권장 판매가
 *   6. 기회 점수
 *   7. 권리 (이미지+상세설명)
 *   8. 공급자 (이름·평점·위치 — BE 미제공 시 "—")
 *
 * 권한: APPROVE 액션은 useCandidateDecision 사용 — 라이브 BE 호출 후 onApproved 통보.
 * 작업 결과는 부모 페이지가 React Query invalidate 로 캐시 갱신.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ImageOff, X, Check, Loader2 } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import { ImageRightsBadge } from '@/components/candidates/image-rights-badge';
import { StatusBadge } from '@/components/ui/status-badge';
import { useCandidateDecision } from '@/hooks/use-candidates';
import { toErrorMessage } from '@/lib/error-message';
import { canDecideCandidate } from '@/lib/auth';
import { useMe } from '@/hooks/use-auth';
import type {
  CandidateProduct,
  ImageRightsStatus,
  SourcingCandidate,
} from '@/types';

interface Props {
  candidates: SourcingCandidate[];
  /** 비교 패널 닫기 (전체 닫기 — 부모가 선택 상태도 같이 정리). */
  onClose: () => void;
  /** 후보 한 건 제거 — 부모의 선택 set 에서 제거. 최소 1개는 유지(0개 시 자동 onClose). */
  onRemove: (candidateId: string) => void;
}

/** 메인 이미지 — page.tsx 의 pickMainImageUrl 동일 우선순위. */
function pickMainImageUrl(product: CandidateProduct): string | undefined {
  if (product.mainImageUrl) return product.mainImageUrl;
  if (Array.isArray(product.imageUrls) && product.imageUrls.length > 0) return product.imageUrls[0];
  if (product.images?.mainImageUrl) return product.images.mainImageUrl;
  return undefined;
}

/** BE 미제공 가능성 있는 공급자 메타 — 안전 추출. */
interface SupplierMeta {
  name?: string;
  location?: string;
  rating?: number;
}
function getSupplier(product: CandidateProduct): SupplierMeta | undefined {
  const ext = product as unknown as { supplier?: SupplierMeta };
  return ext.supplier;
}

export function ComparisonPanel({ candidates, onClose, onRemove }: Props) {
  // ESC 키 + body scroll lock — 모달 표준 UX
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = original;
    };
  }, [onClose]);

  // 자동 닫기 — 0개 도달 시 부모가 의도하지 않은 빈 패널 노출 회피
  useEffect(() => {
    if (candidates.length === 0) onClose();
  }, [candidates.length, onClose]);

  if (candidates.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="comparison-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div className="flex h-full max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 id="comparison-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
            후보 비교 ({candidates.length}건)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="비교 패널 닫기"
            className="min-h-11 min-w-11 rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* 본문 — 좌측 라벨 sticky + 우측 후보 그리드 (가로 스크롤) */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 w-32 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  항목
                </th>
                {candidates.map((c) => (
                  <th
                    key={c.id}
                    scope="col"
                    className="min-w-[200px] px-3 py-2 text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/candidates/${c.id}`}
                        className="line-clamp-2 flex-1 break-words text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-primary hover:underline"
                      >
                        {c.product.title}
                      </Link>
                      {candidates.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemove(c.id)}
                          aria-label={`${c.product.title} 비교에서 제거`}
                          className="min-h-11 min-w-11 rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {/* 1. 썸네일 */}
              <CompareRow label="썸네일">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top">
                    <Thumbnail src={pickMainImageUrl(c.product)} alt={c.product.title} />
                  </td>
                ))}
              </CompareRow>

              {/* 2. 상품명 (헤더에 이미 있지만 행으로도 노출 — 사용자 명시 8행 정합) */}
              <CompareRow label="상품명">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top text-xs text-slate-700 dark:text-slate-200">
                    {c.product.title}
                  </td>
                ))}
              </CompareRow>

              {/* 3. 카테고리 */}
              <CompareRow label="카테고리">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top text-xs text-slate-600 dark:text-slate-300">
                    {(c.product.categoryPath ?? []).join(' / ') || '—'}
                  </td>
                ))}
              </CompareRow>

              {/* 4. 공급가 */}
              <CompareRow label="공급가">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top tabular-nums text-xs text-slate-700 dark:text-slate-200">
                    {c.pricing.supplyPrice.toLocaleString('ko-KR')}원
                  </td>
                ))}
              </CompareRow>

              {/* 5. 권장 판매가 */}
              <CompareRow label="권장 판매가">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top tabular-nums text-xs font-medium text-slate-800 dark:text-slate-100">
                    {c.pricing.recommendedSalePrice.toLocaleString('ko-KR')}원
                  </td>
                ))}
              </CompareRow>

              {/* 6. 점수 */}
              <CompareRow label="기회 점수">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top tabular-nums text-xs text-slate-700 dark:text-slate-200">
                    {c.score ? c.score.score.toFixed(1) : '—'}
                    {c.score && (
                      <span className="ml-1 text-[10px] text-slate-500 dark:text-slate-400">
                        ({String(c.score.confidence)})
                      </span>
                    )}
                  </td>
                ))}
              </CompareRow>

              {/* 7. 권리 (이미지 + 상세설명) */}
              <CompareRow label="권리">
                {candidates.map((c) => {
                  const imageRights: ImageRightsStatus =
                    c.product.imageRightsStatus ?? 'UNKNOWN';
                  const descRights: ImageRightsStatus =
                    c.product.descriptionRightsStatus ?? 'UNKNOWN';
                  return (
                    <td key={c.id} className="px-3 py-2 align-top">
                      <div className="flex flex-col gap-1">
                        <ImageRightsBadge status={imageRights} kind="image" variant="short" />
                        <ImageRightsBadge
                          status={descRights}
                          kind="description"
                          variant="short"
                        />
                      </div>
                    </td>
                  );
                })}
              </CompareRow>

              {/* 8. 공급자 */}
              <CompareRow label="공급자">
                {candidates.map((c) => {
                  const supplier = getSupplier(c.product);
                  if (!supplier?.name && !supplier?.location && supplier?.rating == null) {
                    return (
                      <td key={c.id} className="px-3 py-2 align-top text-xs text-slate-400">
                        BE 미제공
                      </td>
                    );
                  }
                  return (
                    <td key={c.id} className="px-3 py-2 align-top text-xs text-slate-700 dark:text-slate-200">
                      <div className="space-y-0.5">
                        <div className="font-medium">{supplier?.name ?? '—'}</div>
                        {supplier?.location && (
                          <div className="text-slate-500 dark:text-slate-400">{supplier.location}</div>
                        )}
                        {supplier?.rating != null && (
                          <div className="text-slate-500 dark:text-slate-400">평점 {supplier.rating.toFixed(1)}</div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </CompareRow>

              {/* 빠른 액션 — 상태 + 승인 버튼 */}
              <CompareRow label="액션">
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-2 align-top">
                    <div className="space-y-1.5">
                      <StatusBadge status={c.status} />
                      <QuickApproveButton candidateId={c.id} status={c.status} />
                    </div>
                  </td>
                ))}
              </CompareRow>
            </tbody>
          </table>
        </div>

        {/* 푸터 — 닫기만 명시 */}
        <div className="border-t bg-slate-50 dark:bg-slate-800 px-5 py-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

interface CompareRowProps {
  label: string;
  children: React.ReactNode;
}

function CompareRow({ label, children }: CompareRowProps) {
  return (
    <tr className="hover:bg-slate-50 dark:hover:bg-slate-800">
      <th
        scope="row"
        className="sticky left-0 z-10 w-32 bg-white dark:bg-slate-900 px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        {label}
      </th>
      {children}
    </tr>
  );
}

function Thumbnail({ src, alt }: { src: string | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className="flex h-16 w-16 items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-slate-400"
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
      className="h-16 w-16 rounded-md border bg-slate-50 dark:bg-slate-800 object-cover"
    />
  );
}

function QuickApproveButton({
  candidateId,
  status,
}: {
  candidateId: string;
  status: SourcingCandidate['status'];
}) {
  const { data: user } = useMe();
  const decision = useCandidateDecision(candidateId);
  const canDecide = canDecideCandidate(user?.role);
  // 이미 승인/거절/export 된 후보는 재승인 의미 없음 — NEW/REVIEWING/HOLD/WATCHLIST 만 허용.
  const isApprovable = ['NEW', 'REVIEWING', 'HOLD', 'WATCHLIST'].includes(status);
  const disabled = !canDecide || !isApprovable || decision.isPending;

  if (!canDecide) {
    return (
      <p className="text-[10px] text-slate-400" aria-label="결정 권한 없음">
        권한 없음
      </p>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => decision.mutate({ action: 'approve' })}
        disabled={disabled}
        className="inline-flex items-center gap-1 rounded-md bg-green-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-700 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {decision.isPending ? (
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
        ) : (
          <Check className="h-3 w-3" aria-hidden />
        )}
        승인
      </button>
      {decision.isError && (
        <p role="alert" className="text-[10px] leading-tight text-red-700">
          {toErrorMessage(decision.error)}
        </p>
      )}
      {decision.isSuccess && (
        <p role="status" aria-live="polite" className="text-[10px] text-green-700">
          승인됨
        </p>
      )}
    </div>
  );
}
