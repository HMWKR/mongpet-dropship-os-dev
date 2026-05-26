'use client';

/**
 * 소싱 요청 상세 — R14 NEW-1 (R15-1, 김하은).
 *
 * 운영자가 도매 파트너 견적을 검토 → 채택/거절.
 * 채택 시 BE 가 자동 Candidate 생성 (트랜잭션) → 상세 → /candidates/:id navigation.
 *
 * 시각 구조:
 *   1. PageHeader (제목 + status 배지)
 *   2. 요청 본문 카드 (description / categoryPath / 가격대 / MOQ / deadline)
 *   3. quotes 비교 카드 그리드 (각 quote — supplier/공급가/MOQ/배송일/notes/imageUrls/채택 버튼)
 *   4. 액션 영역 — 채택 모달 + 거절 모달 (APPROVER 만)
 *
 * RBAC:
 *   - 페이지 진입: 전체 (workspace 격리는 BE)
 *   - 채택/거절: APPROVER 만 (canApproveCreative)
 *
 * 종결 상태(CONVERTED/REJECTED_ALL/EXPIRED/CANCELLED)는 액션 차단.
 */
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Calendar, ExternalLink, Package, Tag, Truck } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import { useMe } from '@/hooks/use-auth';
import {
  useAcceptQuote,
  useRejectSourcingRequest,
  useSourcingRequest,
} from '@/hooks/use-sourcing-requests';
import { canApproveCreative } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { ErrorView, LoadingView } from '@/components/ui/status-views';
import type { SourcingRequest, SourcingRequestQuote } from '@/types';

// 종결 상태 — 액션 차단
const TERMINAL_STATUSES = new Set(['CONVERTED', 'REJECTED_ALL', 'EXPIRED', 'CANCELLED']);

export default function SourcingRequestDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { data: me } = useMe();
  const canApprove = canApproveCreative(me?.role);
  const { data: req, isLoading, isError, error, refetch } = useSourcingRequest(id);
  const acceptQuote = useAcceptQuote(id);
  const rejectRequest = useRejectSourcingRequest(id);

  const [acceptModalQuoteIndex, setAcceptModalQuoteIndex] = useState<number | null>(null);
  const [sourceProductUrl, setSourceProductUrl] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  if (isLoading) return <LoadingView />;
  if (isError) return <ErrorView error={error} onRetry={() => void refetch()} />;
  if (!req) return <ErrorView error={new Error('소싱 요청을 찾을 수 없습니다.')} />;

  const quotes = req.quotes ?? [];
  const isTerminal = TERMINAL_STATUSES.has(req.status);
  const canTakeAction = canApprove && !isTerminal;

  const onAcceptSubmit = () => {
    if (acceptModalQuoteIndex === null) return;
    if (!sourceProductUrl.trim()) return;
    acceptQuote.mutate(
      {
        quoteIndex: acceptModalQuoteIndex,
        sourceProductUrl: sourceProductUrl.trim(),
      },
      {
        onSuccess: (result) => {
          // Candidate 생성 완료 — 후보 상세로 이동
          router.push(`/candidates/${result.candidateId}`);
        },
      },
    );
  };

  const onRejectSubmit = () => {
    if (!rejectReason.trim() || rejectReason.trim().length < 1) return;
    rejectRequest.mutate(
      { reason: rejectReason.trim() },
      {
        onSuccess: () => {
          setShowRejectModal(false);
          setRejectReason('');
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/sourcing-requests"
          className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-primary"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden /> 소싱 요청 목록
        </Link>
        <PageHeader
          title={req.title}
          description={`작성: ${formatDateTime(req.createdAt)}`}
          action={<StatusBadge status={req.status} />}
        />
      </div>

      {/* 종결 상태 안내 */}
      {isTerminal && <TerminalStatusBanner req={req} />}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 좌측: 요청 본문 + 견적 카드 */}
        <div className="space-y-6 lg:col-span-2">
          {/* 요청 본문 */}
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="요청 본문">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">상세 설명</h3>
            <p className="whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">
              {req.description}
            </p>
          </section>

          {/* 견적 카드 그리드 */}
          <section aria-label="견적 비교">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                도매 파트너 견적 ({quotes.length}건)
              </h3>
            </div>
            {quotes.length === 0 ? (
              <div
                role="status"
                className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-6 text-center"
              >
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">아직 견적이 도착하지 않았습니다</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  도매 파트너가 견적을 회신하면 본 영역에 카드가 등장합니다.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {quotes.map((quote, idx) => (
                  <QuoteCard
                    key={`${quote.supplier}-${idx}`}
                    quote={quote}
                    index={idx}
                    canAccept={canTakeAction}
                    onAccept={() => {
                      setAcceptModalQuoteIndex(idx);
                      setSourceProductUrl('');
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* 우측: 메타 + 액션 */}
        <div className="space-y-4">
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">요청 정보</h3>
            <dl className="space-y-2 text-sm">
              <Row
                icon={<Tag className="h-3.5 w-3.5" aria-hidden />}
                label="카테고리"
                value={(req.categoryPath ?? []).join(' / ') || '—'}
              />
              <Row
                icon={<Package className="h-3.5 w-3.5" aria-hidden />}
                label="목표 가격"
                value={formatPriceRange(req.targetMinPrice, req.targetMaxPrice)}
              />
              {req.targetMoq !== null && (
                <Row
                  icon={<Truck className="h-3.5 w-3.5" aria-hidden />}
                  label="목표 MOQ"
                  value={`${req.targetMoq.toLocaleString('ko-KR')}개`}
                />
              )}
              <Row
                icon={<Calendar className="h-3.5 w-3.5" aria-hidden />}
                label="마감 기한"
                value={req.deadline ? formatDateTime(req.deadline) : '무기한'}
              />
            </dl>
          </section>

          {/* 결과 candidate 링크 (CONVERTED 시) */}
          {req.status === 'CONVERTED' && req.resultCandidateId && (
            <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <h4 className="text-sm font-semibold text-emerald-800">후보 생성 완료</h4>
              <p className="mt-1 text-xs text-emerald-700">
                채택된 견적으로 SourcingCandidate 가 자동 생성되었습니다.
              </p>
              <Link
                href={`/candidates/${req.resultCandidateId}`}
                className="mt-3 inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
              >
                후보 상세 보기
                <ExternalLink className="h-3 w-3" aria-hidden />
              </Link>
            </section>
          )}

          {/* 거절 액션 */}
          {canTakeAction && quotes.length > 0 && (
            <section className="rounded-lg border bg-white dark:bg-slate-900 p-4">
              <h4 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">전체 거절</h4>
              <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                모든 견적이 부적합 시 요청 자체를 종결합니다. 사유는 AuditLog 에 보존됩니다.
              </p>
              <button
                type="button"
                onClick={() => setShowRejectModal(true)}
                className="w-full rounded-md border border-red-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                전체 거절
              </button>
            </section>
          )}

          {!canApprove && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
              견적 채택/거절은 OWNER/ADMIN 권한이 필요합니다.
            </p>
          )}
        </div>
      </div>

      {/* 채택 모달 */}
      {acceptModalQuoteIndex !== null && (
        <AcceptQuoteModal
          quote={quotes[acceptModalQuoteIndex]!}
          quoteIndex={acceptModalQuoteIndex}
          sourceProductUrl={sourceProductUrl}
          setSourceProductUrl={setSourceProductUrl}
          isPending={acceptQuote.isPending}
          error={acceptQuote.error}
          onSubmit={onAcceptSubmit}
          onClose={() => {
            setAcceptModalQuoteIndex(null);
            setSourceProductUrl('');
            acceptQuote.reset();
          }}
        />
      )}

      {/* 거절 모달 */}
      {showRejectModal && (
        <RejectModal
          reason={rejectReason}
          setReason={setRejectReason}
          isPending={rejectRequest.isPending}
          error={rejectRequest.error}
          onSubmit={onRejectSubmit}
          onClose={() => {
            setShowRejectModal(false);
            setRejectReason('');
            rejectRequest.reset();
          }}
        />
      )}
    </div>
  );
}

// ─── 견적 카드 ────────────────────────────────────────────────────────────────

interface QuoteCardProps {
  quote: SourcingRequestQuote;
  index: number;
  canAccept: boolean;
  onAccept: () => void;
}

function QuoteCard({ quote, index, canAccept, onAccept }: QuoteCardProps) {
  const imageUrls = quote.imageUrls ?? [];
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm"
      aria-label={`견적 ${index + 1}: ${quote.supplier}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{quote.supplier}</h4>
        <span className="text-[10px] text-slate-400">#{index + 1}</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">공급가</dt>
          <dd className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
            ₩{quote.supplyPrice.toLocaleString('ko-KR')}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">MOQ</dt>
          <dd className="tabular-nums text-slate-700 dark:text-slate-200">
            {quote.moq.toLocaleString('ko-KR')}개
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">배송</dt>
          <dd className="text-slate-700 dark:text-slate-200">{quote.shippingDays}영업일</dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">회신</dt>
          <dd className="text-slate-700 dark:text-slate-200">{formatDateTime(quote.quotedAt)}</dd>
        </div>
      </dl>

      {quote.notes && (
        <p className="line-clamp-3 rounded-md bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300">
          {quote.notes}
        </p>
      )}

      {imageUrls.length > 0 && (
        <div
          className="grid grid-cols-3 gap-1.5"
          aria-label={`견적 ${index + 1} 참고 이미지 ${imageUrls.length}장`}
        >
          {imageUrls.slice(0, 3).map((url, i) => (
            <QuoteImage key={`${url}-${i}`} src={url} alt={`참고 이미지 ${i + 1}`} />
          ))}
        </div>
      )}

      {canAccept && (
        <button
          type="button"
          onClick={onAccept}
          className="min-h-11 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
          aria-label={`견적 ${index + 1} (${quote.supplier}) 채택`}
        >
          채택
        </button>
      )}
    </article>
  );
}

function QuoteImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex aspect-square items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-[10px] text-slate-400"
        role="img"
        aria-label={`${alt} (불러오기 실패)`}
      >
        실패
      </div>
    );
  }
  return (
    <div className="relative aspect-square w-full rounded-md border bg-slate-50 dark:bg-slate-800">
      <Image
        src={safe}
        alt={alt}
        fill
        unoptimized
        onError={() => setFailed(true)}
        sizes="(max-width: 768px) 25vw, 12vw"
        className="object-cover rounded-md"
      />
    </div>
  );
}

// ─── 채택 모달 ────────────────────────────────────────────────────────────────

interface AcceptQuoteModalProps {
  quote: SourcingRequestQuote;
  quoteIndex: number;
  sourceProductUrl: string;
  setSourceProductUrl: (v: string) => void;
  isPending: boolean;
  error: Error | null;
  onSubmit: () => void;
  onClose: () => void;
}

function AcceptQuoteModal({
  quote,
  quoteIndex,
  sourceProductUrl,
  setSourceProductUrl,
  isPending,
  error,
  onSubmit,
  onClose,
}: AcceptQuoteModalProps) {
  const urlValid =
    sourceProductUrl.trim().length > 0 && /^https?:\/\//.test(sourceProductUrl.trim());
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accept-quote-title"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        <div className="border-b px-5 py-3">
          <h3 id="accept-quote-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
            견적 채택
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            #{quoteIndex + 1} · {quote.supplier} · ₩{quote.supplyPrice.toLocaleString('ko-KR')}
          </p>
        </div>
        <div className="px-5 py-4">
          <div
            role="status"
            className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
          >
            <p className="font-semibold">채택 시 자동 처리</p>
            <p className="mt-0.5 leading-relaxed">
              SourcingCandidate 가 자동 생성되어 후보 검수 단계로 진입합니다. OpportunityScore 도
              산출되며, 권리 메타는 UNKNOWN(운영자 별도 검증 필요) 으로 시작합니다.
            </p>
          </div>

          <label htmlFor="source-product-url" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            원본 도매처 URL <span className="text-red-500" aria-hidden>*</span>
          </label>
          <input
            id="source-product-url"
            type="url"
            value={sourceProductUrl}
            onChange={(e) => setSourceProductUrl(e.target.value)}
            placeholder="https://..."
            required
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            도매 파트너가 알려준 원본 상품 페이지 URL. candidate.product.sourceUrl 에 영속됩니다.
          </p>

          {error && (
            <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {toErrorMessage(error)}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t bg-slate-50 dark:bg-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-4 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={!urlValid || isPending}
            className="min-h-11 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? '채택 중…' : '채택 확정'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 거절 모달 ────────────────────────────────────────────────────────────────

interface RejectModalProps {
  reason: string;
  setReason: (v: string) => void;
  isPending: boolean;
  error: Error | null;
  onSubmit: () => void;
  onClose: () => void;
}

function RejectModal({ reason, setReason, isPending, error, onSubmit, onClose }: RejectModalProps) {
  const valid = reason.trim().length > 0;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reject-title"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        <div className="border-b px-5 py-3">
          <h3 id="reject-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
            소싱 요청 전체 거절
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            모든 견적이 부적합 시 요청을 종결합니다. AuditLog 에 사유가 보존됩니다.
          </p>
        </div>
        <div className="px-5 py-4">
          <label htmlFor="reject-reason" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            거절 사유 <span className="text-red-500" aria-hidden>*</span>
          </label>
          <textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 1000))}
            maxLength={1000}
            rows={4}
            placeholder="예: 모든 견적이 목표 가격대를 초과함."
            required
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-red-400 focus:outline-none focus:ring-1 focus:ring-red-400"
          />
          <p className="mt-1 text-right text-[11px] text-slate-500 dark:text-slate-400 tabular-nums" aria-live="polite">
            {reason.length}/1000
          </p>
          {error && (
            <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {toErrorMessage(error)}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t bg-slate-50 dark:bg-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-4 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={!valid || isPending}
            className="min-h-11 rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? '거절 중…' : '전체 거절 확정'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 보조 컴포넌트 ────────────────────────────────────────────────────────────

function TerminalStatusBanner({ req }: { req: SourcingRequest }) {
  const messages: Record<string, string> = {
    CONVERTED: '본 요청은 후보로 전환되었습니다. 추가 액션 불가.',
    REJECTED_ALL: '본 요청은 운영자에 의해 거절되었습니다. 새 요청을 작성해야 합니다.',
    EXPIRED: '마감 기한이 지나 자동 만료되었습니다.',
    CANCELLED: '본 요청은 취소되었습니다.',
  };
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300"
    >
      {messages[req.status] ?? '종결 상태 — 액션 불가'}
    </div>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-2 border-b py-1.5 last:border-b-0">
      <dt className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </dt>
      <dd className="text-right text-sm text-slate-700 dark:text-slate-200">{value}</dd>
    </div>
  );
}

function formatPriceRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return '미설정';
  if (min !== null && max !== null) {
    return `₩${min.toLocaleString('ko-KR')} ~ ₩${max.toLocaleString('ko-KR')}`;
  }
  if (min !== null) return `₩${min.toLocaleString('ko-KR')}+`;
  return `~ ₩${max!.toLocaleString('ko-KR')}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
