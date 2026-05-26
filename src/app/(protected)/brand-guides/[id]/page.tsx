'use client';

/**
 * 브랜드 가이드 상세 — 조회 + 수정(OPERATOR+) + 삭제(APPROVER, OWNER/ADMIN).
 *
 * 권한 가드:
 *  - 조회: 모든 인증 사용자 (BE workspace 스코프).
 *  - 수정: canOperate(OWNER/ADMIN/OPERATOR) — 폼은 readOnly={!canOperate} 로 비활성.
 *  - 삭제: canApproveCreative(OWNER/ADMIN) — VIEWER/OPERATOR 는 삭제 버튼 미표시.
 *
 * 삭제 UX:
 *  - 인라인 확인(2단계) — 1) 삭제 버튼 클릭 → 확인 패널 노출 / 2) "삭제 확정" 클릭 → mutation.
 *  - window.confirm 대신 인라인 — A11Y(스크린리더 일관) + 테스트 가능성(playwright role=alertdialog 선택자) + 모바일 UX.
 *  - 삭제 성공 시 목록으로 router.push.
 */
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ChevronLeft, Loader2, Trash2 } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useBrandGuide, useDeleteBrandGuide } from '@/hooks/use-brand-guides';
import { canApproveCreative, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorView, LoadingView } from '@/components/ui/status-views';
import { BrandGuideForm } from '@/components/creative/brand-guide-form';

export default function BrandGuideDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { data: user } = useMe();
  const { data: guide, isLoading, isError, error, refetch } = useBrandGuide(id);
  const del = useDeleteBrandGuide();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const canEdit = canOperate(user?.role);
  const canDelete = canApproveCreative(user?.role);

  if (isLoading) return <LoadingView />;
  if (isError) return <ErrorView error={error} onRetry={() => void refetch()} />;
  if (!guide) return <ErrorView error={new Error('브랜드 가이드를 찾을 수 없습니다.')} />;

  const handleDelete = () => {
    del.mutate(
      { id: guide.id },
      {
        onSuccess: () => {
          // 삭제 후 목록으로 — onSuccess 가 캐시 정리 + 무효화 처리.
          router.push('/brand-guides');
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <Link
        href="/brand-guides"
        className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-primary"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        목록으로
      </Link>

      <PageHeader
        title={guide.name}
        description={`마지막 수정 ${new Date(guide.updatedAt).toLocaleString('ko-KR')} · ${guide.isActive ? '활성' : '비활성'}`}
      />

      {!canEdit && (
        <p
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          조회 전용입니다(뷰어). 수정/삭제는 운영자 이상 권한이 필요합니다.
        </p>
      )}

      <BrandGuideForm mode={{ kind: 'update', guide }} readOnly={!canEdit} />

      {canDelete && (
        <section
          aria-labelledby="danger-zone-heading"
          className="rounded-lg border border-red-200 bg-red-50 p-5"
        >
          <h3 id="danger-zone-heading" className="mb-1 text-sm font-semibold text-red-700">
            위험 구역
          </h3>
          <p className="mb-3 text-xs text-red-700">
            삭제 시 이 가이드를 참조하던 brief 들은 brandGuideId 가 NULL 로 변경되며 brief 자체는 보존됩니다.
          </p>
          {!confirmingDelete ? (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={del.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-red-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              삭제
            </button>
          ) : (
            <div
              role="alertdialog"
              aria-labelledby="confirm-delete-heading"
              className="rounded-md border border-red-300 bg-white dark:bg-slate-900 p-3"
            >
              <p id="confirm-delete-heading" className="mb-3 text-sm font-medium text-red-800">
                정말 &quot;{guide.name}&quot; 을(를) 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={del.isPending}
                  className="flex min-h-11 items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {del.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                  삭제 확정
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={del.isPending}
                  className="min-h-11 rounded-md border px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  취소
                </button>
              </div>
              {del.isError && (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  {toErrorMessage(del.error)}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
