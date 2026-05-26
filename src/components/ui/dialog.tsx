'use client';

/**
 * AppDialog — Radix Dialog 기반 표준 모달 SSoT.
 *
 * 신설 사유 (frontend-review MEGA-1, 2026-05-26):
 *   - 기존 `candidates/[id]/page.tsx:530` Radix Dialog 도입 OK, 그러나 다른 모달들은
 *     raw `<div role="dialog">` 로 회귀 영속 (size-chart-editor EditModal /
 *     supplier-size-mappings DeleteConfirm / inspire-modal / creative-finder-modal /
 *     alternative-suppliers-modal 등 5+).
 *   - 결과 결함 다발: Esc 닫기 0 (WCAG 2.1.2), focus trap 0 (WCAG 2.4.3),
 *     body scroll lock 0, 외부 클릭 닫기 0, aria-describedby 누락 등.
 *
 * 본 컴포넌트가 SSoT:
 *   - Radix Dialog 가 Esc / focus trap / portal / overlay / Title 의 aria-labelledby /
 *     Description 의 aria-describedby 모두 자동 제공.
 *   - `tone="alert"` 시 role="alertdialog" 자동 — 파괴적 액션 (DeleteConfirm 등) 의미 명시.
 *   - 향후 모든 신규 모달이 본 컴포넌트만 사용 (raw div 모달 lint 차단 의제).
 *
 * 의존성: `@radix-ui/react-dialog@^1.1.15` (이미 설치).
 *   `@radix-ui/react-alert-dialog` 별 패키지 추가 회피 — Dialog 의 modal=true + tone 분기로 동등 효과.
 *
 * 사용 예:
 *   <AppDialog
 *     open={isOpen}
 *     onOpenChange={setIsOpen}
 *     title="매핑 삭제 확인"
 *     description="이 매핑을 삭제하면 ..."
 *     tone="alert"
 *     size="md"
 *   >
 *     <div className="flex justify-end gap-2">
 *       <Button onClick={() => setIsOpen(false)}>취소</Button>
 *       <Button variant="danger" onClick={onConfirm}>삭제</Button>
 *     </div>
 *   </AppDialog>
 */
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl';
export type DialogTone = 'default' | 'alert';

interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 모달 헤더 제목 — Radix Dialog.Title (aria-labelledby 자동 연결). */
  title: string;
  /** 본문 보조 설명 — Radix Dialog.Description (aria-describedby 자동 연결). */
  description?: string;
  /** 본문 영역 children. 폼/표/액션 모두 자유. */
  children: ReactNode;
  /** 모달 크기 — sm 384 / md 448 / lg 640 / xl 896 px max-width. */
  size?: DialogSize;
  /** 'alert' 시 role="alertdialog" + 외부 클릭 닫기 차단 (파괴적 액션). */
  tone?: DialogTone;
  /** title 시각 숨김 (SR 만 청취). */
  hideTitle?: boolean;
  /** 닫기 X 버튼 노출 여부 — default true, alert tone 은 false 권장. */
  showCloseButton?: boolean;
}

const SIZE_CLASS: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  size = 'md',
  tone = 'default',
  hideTitle = false,
  showCloseButton = true,
}: AppDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* Overlay — Radix 가 body scroll lock 자동 (modal=true).
            R31 #6/#7 (강유나) — z-modal(60) 토큰 정합 + dark 변형 0 (overlay 본래 검정). */}
        <Dialog.Overlay className="fixed inset-0 z-modal bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out" />
        <Dialog.Content
          // tone='alert' 일 때 role='alertdialog' — 파괴적 액션 의미 명시.
          // Radix Dialog 는 기본 role='dialog' — Content 의 role prop 으로 override 가능.
          role={tone === 'alert' ? 'alertdialog' : 'dialog'}
          // tone='alert' 외부 클릭 닫기 차단 (실수 방지).
          onPointerDownOutside={tone === 'alert' ? (e) => e.preventDefault() : undefined}
          className={[
            'fixed left-1/2 top-1/2 z-modal w-[95vw] -translate-x-1/2 -translate-y-1/2',
            'max-h-[95vh] overflow-y-auto rounded-lg bg-white p-6 shadow-2xl',
            // R31 #7 (강유나, 2026-05-26) — dark variant. slate-900 bg + slate-700 border.
            'dark:border dark:border-slate-700 dark:bg-slate-900',
            'focus-visible:outline-none',
            'space-y-4',
            SIZE_CLASS[size],
          ].join(' ')}
        >
          <div className="flex items-start justify-between gap-4">
            {hideTitle ? (
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
            ) : (
              <Dialog.Title
                className={
                  tone === 'alert'
                    ? 'text-lg font-semibold text-red-700 dark:text-red-400'
                    : 'text-lg font-semibold text-slate-900 dark:text-slate-100'
                }
              >
                {title}
              </Dialog.Title>
            )}
            {showCloseButton && (
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="모달 닫기"
                  className="min-h-11 min-w-11 rounded p-1 text-slate-500 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </Dialog.Close>
            )}
          </div>
          {description && (
            <Dialog.Description className="text-sm text-slate-600 dark:text-slate-400">
              {description}
            </Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
