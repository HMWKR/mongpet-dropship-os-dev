'use client';

/**
 * 권리 검수 큐 페이지 — R12 P1-9 (김하은).
 *
 * 워크플로우:
 *   1) APPROVER (OWNER/ADMIN) 만 페이지 진입 가능. Operator/Viewer 는 권한 안내 + 대시보드 링크.
 *   2) 상태 칩 (UNCLEAR / UNKNOWN / 둘 다) 으로 1차 필터.
 *   3) 카드 리스트 + 다중 선택 체크박스 → 상단 "선택 일괄 승격" 버튼 → BatchApproveModal.
 *   4) 단건 카드의 "권리 클리어" 버튼 → 같은 모달 single 모드.
 *   5) 페이지네이션 + 빈/에러/로딩 뷰.
 *
 * 18 lock #4 정책 안내 — 페이지 상단 amber 패널 (운영자가 정책 의도를 즉시 인지).
 *
 * BE 계약 (송민호 R12-BE 가 병렬 신설, use-rights-review.ts 참고):
 *   GET /admin/rights-review · POST /:candidateId/approve-rights · POST /batch-approve
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import { useState } from 'react';
import { CheckSquare, ShieldAlert, ShieldCheck, Square } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useRightsReview } from '@/hooks/use-rights-review';
import { canApproveCreative } from '@/lib/auth';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { QueueList } from '@/components/rights-review/queue-list';
import { BatchApproveModal } from '@/components/rights-review/batch-approve-modal';
import type { RightsReviewItem } from '@/types';

type StatusFilter = 'UNCLEAR' | 'UNKNOWN' | 'ALL';

type ModalState =
  | { kind: 'closed' }
  | { kind: 'single'; candidateId: string; candidateTitle: string }
  | { kind: 'batch'; candidateIds: string[] };

export default function RightsReviewPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canApprove = canApproveCreative(me?.role);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('UNCLEAR');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<ModalState>({ kind: 'closed' });

  // BE 호출은 APPROVER 만 — Operator/Viewer 에서 호출 0 (헛 401 차단).
  const queueQuery = useRightsReview(
    {
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      page,
      limit: 20,
    },
    { enabled: canApprove },
  );

  // 권한 없음 — 안내 (페이지 자체는 사이드바에서 노출 안 됨, 직접 URL 진입 케이스 가드)
  if (!meLoading && !canApprove) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="권리 검수 큐"
          description="이미지/카피 권리 메타가 UNCLEAR 또는 UNKNOWN 인 후보의 검수·승격."
        />
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">권한이 필요합니다</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              권리 검수 큐는 OWNER 또는 ADMIN 권한이 있어야 진입할 수 있습니다. 권리 메타 승격은
              AuditLog 에 보존되며 광고 게이트의 신뢰 경계에 직접 영향을 미칩니다.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex items-center text-xs font-medium text-amber-900 hover:underline"
            >
              대시보드로 이동
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 다중 선택 토글
  const toggleSelect = (candidateId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(candidateId)) next.delete(candidateId);
      else next.add(candidateId);
      return next;
    });
  };

  // 현재 페이지 전체 선택/해제
  const toggleSelectAll = () => {
    if (!queueQuery.data) return;
    const allIds = queueQuery.data.items.map((i) => i.candidateId);
    setSelectedIds((prev) => {
      const allSelected = allIds.every((id) => prev.has(id));
      if (allSelected) {
        // 모두 선택된 상태 → 해제
        const next = new Set(prev);
        for (const id of allIds) next.delete(id);
        return next;
      } else {
        // 일부 또는 0 선택 → 모두 추가
        return new Set([...Array.from(prev), ...allIds]);
      }
    });
  };

  // 모달 핸들러
  const openSingle = (item: RightsReviewItem) =>
    setModal({
      kind: 'single',
      candidateId: item.candidateId,
      candidateTitle: item.product.title,
    });

  const openBatch = () => {
    if (selectedIds.size === 0) return;
    setModal({ kind: 'batch', candidateIds: Array.from(selectedIds) });
  };

  const closeModal = () => setModal({ kind: 'closed' });
  const onModalSuccess = () => {
    setSelectedIds(new Set());
    // 페이지 1로 자동 이동 — 큐에서 제거된 후보로 인해 현재 페이지가 비어질 수 있음
    setPage(1);
  };

  // 현재 페이지의 모든 항목이 선택되었는지
  const allCurrentSelected =
    !!queueQuery.data &&
    queueQuery.data.items.length > 0 &&
    queueQuery.data.items.every((i) => selectedIds.has(i.candidateId));

  return (
    <div className="space-y-6">
      <PageHeader
        title="권리 검수 큐"
        description="이미지/카피 권리 메타가 UNCLEAR 또는 UNKNOWN 인 후보의 검수·승격. 18 lock #4 정합."
        action={
          selectedIds.size > 0 ? (
            <button
              type="button"
              onClick={openBatch}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-1"
              aria-label={`선택한 ${selectedIds.size}건 일괄 승격`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden />
              선택 일괄 승격 ({selectedIds.size})
            </button>
          ) : null
        }
      />

      {/* 18 lock #4 정책 패널 */}
      <div
        role="note"
        aria-label="권리 검수 정책 안내"
        className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
        <div className="text-sm text-amber-900">
          <p className="font-semibold">광고 게시 전 권리 확인 필요</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-800">
            권리가 UNCLEAR 또는 UNKNOWN 인 후보는 SkuAdEligibility Gate 가 광고 게시를 차단합니다.
            도매처 약관·라이선스를 검증한 후 이 큐에서 CLEAR 로 승격하세요. 모든 승격은 AuditLog 에
            기록됩니다.
          </p>
          <p className="mt-1 text-[11px] text-amber-700">
            정책 근거: MongPet 18 lock #4 — 권리 불명확 SKU 광고 금지.
          </p>
        </div>
      </div>

      {/* 상태 필터 칩 */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-white dark:bg-slate-900 px-3 py-2"
        role="group"
        aria-label="권리 상태 필터"
      >
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">상태</span>
        {(
          [
            { value: 'UNCLEAR', label: '불명확 (UNCLEAR)' },
            { value: 'UNKNOWN', label: '미확인 (UNKNOWN)' },
            { value: 'ALL', label: '둘 다' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => {
              setStatusFilter(opt.value);
              setPage(1);
            }}
            aria-pressed={statusFilter === opt.value}
            className={`min-h-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === opt.value
                ? 'bg-primary text-white'
                : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* 결과 영역 */}
      {meLoading || queueQuery.isLoading ? (
        <LoadingView />
      ) : queueQuery.isError ? (
        <ErrorView error={queueQuery.error} onRetry={() => void queueQuery.refetch()} />
      ) : !queueQuery.data || queueQuery.data.items.length === 0 ? (
        <EmptyView label="검수 대상 후보가 없습니다. 모든 권리 메타가 CLEAR 입니다." />
      ) : (
        <>
          {/* 전체 선택 토글 */}
          <div className="flex items-center justify-between border-b pb-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={toggleSelectAll}
              aria-pressed={allCurrentSelected}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {allCurrentSelected ? (
                <CheckSquare className="h-3.5 w-3.5 text-primary" aria-hidden />
              ) : (
                <Square className="h-3.5 w-3.5" aria-hidden />
              )}
              {allCurrentSelected ? '현재 페이지 모두 해제' : '현재 페이지 모두 선택'}
            </button>
            <span aria-live="polite">
              선택 {selectedIds.size}건 · 전체 {queueQuery.data.total.toLocaleString('ko-KR')}건
            </span>
          </div>

          <QueueList
            items={queueQuery.data.items}
            selectedIds={selectedIds}
            onToggle={toggleSelect}
            onApproveSingle={openSingle}
          />

          <Pagination
            page={queueQuery.data.page}
            totalPages={queueQuery.data.totalPages}
            onPageChange={setPage}
          />
        </>
      )}

      {/* 모달 */}
      {modal.kind !== 'closed' && (
        <BatchApproveModal mode={modal} onClose={closeModal} onSuccess={onModalSuccess} />
      )}
    </div>
  );
}
