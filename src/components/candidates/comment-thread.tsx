'use client';

/**
 * CommentThread — 후보 상세 페이지 댓글 스레드 UI (R18-2 P2-16, 김하은).
 *
 * **사용자 명시 (R18-2 D)**:
 *   - 후보 상세 페이지에 댓글 스레드 컴포넌트 추가
 *   - 댓글 목록 + 작성 form + 본인 댓글 수정/삭제 버튼
 *
 * **BE 컨트랙트** (server/src/routes/candidates.ts):
 *   - GET    /api/candidates/:id/comments               → 조회 (VIEWER 이상)
 *   - POST   /api/candidates/:id/comments { body }       → 작성 (OPERATOR+)
 *   - PATCH  /api/candidates/:id/comments/:cid { body }  → 본인 수정 (OPERATOR+ + 본인)
 *   - DELETE /api/candidates/:id/comments/:cid           → 본인 소프트 삭제
 *
 * **soft-deleted UX**: BE 가 body 를 "[삭제된 댓글]" 로 마스킹 emit. 스레드 컨텍스트 유지 위해
 *   행은 노출하되 회색 톤 + italic + 수정/삭제 버튼 비노출.
 *
 * **본인 검증 1차 가드**: me.id === comment.userId 일 때만 수정/삭제 버튼 가시 (BE 가드 2중 보호).
 *
 * **Tailwind 표준 클래스만**.
 *
 * 자기합리화 0:
 *   - "권한 차이 무관 단일 UI" 회피 — VIEWER 는 작성 form 비노출, OPERATOR+ 만 노출.
 *   - "본인 검증 FE 만으로 충분" 회피 — FE 는 UX 가드 + BE 403 안전망 보존.
 *   - 글자수 카운터 5000자 한도 명시 (BE 제한 정합).
 */
import { useState } from 'react';
import { Loader2, MessageSquare, Pencil, Trash2, X } from 'lucide-react';
import {
  useCandidateComments,
  useCreateComment,
  useDeleteComment,
  useUpdateComment,
} from '@/hooks/use-candidate-comments';
import { useMe } from '@/hooks/use-auth';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import type { CandidateComment } from '@/types';

const MAX_COMMENT_BODY = 5000;

interface Props {
  candidateId: string;
}

export function CommentThread({ candidateId }: Props) {
  const { data: me } = useMe();
  const canWrite = canOperate(me?.role);

  const commentsQuery = useCandidateComments(candidateId);
  const createMutation = useCreateComment(candidateId);

  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (body.length === 0 || body.length > MAX_COMMENT_BODY) return;
    createMutation.mutate(
      { body },
      {
        onSuccess: () => {
          setDraft('');
        },
      },
    );
  };

  const items = commentsQuery.data?.items ?? [];

  return (
    <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="후보 댓글 스레드">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <MessageSquare className="h-4 w-4 text-indigo-600" aria-hidden />
          댓글 {items.length > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">({items.length})</span>}
        </h3>
        {commentsQuery.isLoading && (
          <Loader2 className="h-3 w-3 animate-spin text-slate-400" aria-hidden />
        )}
      </div>

      {/* 작성 폼 (OPERATOR+ 만) */}
      {canWrite ? (
        <form onSubmit={handleSubmit} className="mb-4 space-y-2">
          <label htmlFor="comment-input" className="sr-only">
            새 댓글 작성
          </label>
          <textarea
            id="comment-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="검수 의견·메모를 작성하세요 (1~5000자)"
            rows={3}
            maxLength={MAX_COMMENT_BODY}
            disabled={createMutation.isPending}
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            aria-describedby="comment-input-help"
          />
          <div className="flex items-center justify-between gap-2">
            <p id="comment-input-help" className="text-[11px] text-slate-500 dark:text-slate-400">
              <span
                className={
                  draft.length > MAX_COMMENT_BODY * 0.9 ? 'text-amber-600' : ''
                }
              >
                {draft.length}
              </span>
              {' / '}
              {MAX_COMMENT_BODY}자
            </p>
            <button
              type="submit"
              disabled={
                draft.trim().length === 0 ||
                draft.length > MAX_COMMENT_BODY ||
                createMutation.isPending
              }
              className="min-h-11 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createMutation.isPending ? '작성 중…' : '댓글 작성'}
            </button>
          </div>
          {createMutation.isError && (
            <p
              role="alert"
              className="rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700"
            >
              {toErrorMessage(createMutation.error)}
            </p>
          )}
        </form>
      ) : (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          댓글 작성 권한이 없습니다 (뷰어). 읽기 전용입니다.
        </p>
      )}

      {/* 댓글 목록 */}
      {commentsQuery.isLoading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400" role="status" aria-live="polite">
          댓글 불러오는 중…
        </p>
      ) : commentsQuery.isError ? (
        <p
          role="alert"
          className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {toErrorMessage(commentsQuery.error)}
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          아직 댓글이 없습니다. {canWrite && '첫 댓글을 작성해보세요.'}
        </p>
      ) : (
        <ul className="space-y-3" aria-label="댓글 목록">
          {items.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              candidateId={candidateId}
              currentUserId={me?.id}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// ─── 댓글 1건 아이템 (수정/삭제 인라인 분기) ──────────────────────────────────

interface CommentItemProps {
  comment: CandidateComment;
  candidateId: string;
  currentUserId: string | undefined;
}

function CommentItem({ comment, candidateId, currentUserId }: CommentItemProps) {
  const isOwner = currentUserId === comment.userId;
  const isDeleted = comment.deletedAt !== null;

  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(comment.body);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const updateMutation = useUpdateComment(candidateId);
  const deleteMutation = useDeleteComment(candidateId);

  const handleEditSave = () => {
    const body = editDraft.trim();
    if (body.length === 0 || body.length > MAX_COMMENT_BODY) return;
    if (body === comment.body) {
      // 변경 없음 — 편집 모드만 종료
      setEditing(false);
      return;
    }
    updateMutation.mutate(
      { commentId: comment.id, body },
      {
        onSuccess: () => {
          setEditing(false);
        },
      },
    );
  };

  const handleEditCancel = () => {
    setEditDraft(comment.body);
    setEditing(false);
    updateMutation.reset();
  };

  const handleDeleteConfirm = () => {
    deleteMutation.mutate(
      { commentId: comment.id },
      {
        onSuccess: () => {
          setConfirmingDelete(false);
        },
      },
    );
  };

  return (
    <li
      className={`rounded-md border p-3 ${
        isDeleted ? 'border-slate-200 dark:border-slate-700 bg-slate-50' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {/* userId 그대로 표시 — 향후 user.name include 도래 시 갱신 의제 */}
            User {comment.userId.slice(0, 8)}
          </span>
          {' · '}
          <time dateTime={comment.createdAt}>
            {new Date(comment.createdAt).toLocaleString('ko-KR', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </time>
          {comment.updatedAt !== comment.createdAt && !isDeleted && (
            <span className="ml-1 text-slate-400">(수정됨)</span>
          )}
          {isDeleted && <span className="ml-1 text-slate-400">(삭제됨)</span>}
        </span>
        {/* 본인 + 미삭제 + 비편집 모드일 때만 액션 버튼 노출 */}
        {isOwner && !isDeleted && !editing && !confirmingDelete && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label="댓글 수정"
              className="min-h-11 min-w-11 rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <Pencil className="h-3 w-3" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label="댓글 삭제"
              className="min-h-11 min-w-11 rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-3 w-3" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {/* 본문 - 편집 모드 / 일반 모드 분기 */}
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            rows={3}
            maxLength={MAX_COMMENT_BODY}
            disabled={updateMutation.isPending}
            className="w-full min-h-11 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            aria-label="댓글 수정 본문"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleEditSave}
              disabled={
                editDraft.trim().length === 0 ||
                editDraft.length > MAX_COMMENT_BODY ||
                updateMutation.isPending
              }
              className="min-h-11 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {updateMutation.isPending ? '저장 중…' : '저장'}
            </button>
            <button
              type="button"
              onClick={handleEditCancel}
              disabled={updateMutation.isPending}
              className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              취소
            </button>
            <span className="ml-auto text-[10px] text-slate-400">
              {editDraft.length}/{MAX_COMMENT_BODY}자
            </span>
          </div>
          {updateMutation.isError && (
            <p
              role="alert"
              className="rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700"
            >
              {toErrorMessage(updateMutation.error)}
            </p>
          )}
        </div>
      ) : (
        <p
          className={`whitespace-pre-wrap text-sm ${
            isDeleted ? 'italic text-slate-400' : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          {comment.body}
        </p>
      )}

      {/* 삭제 확정 인라인 alertdialog */}
      {confirmingDelete && (
        <div
          role="alertdialog"
          aria-labelledby={`del-${comment.id}-title`}
          className="mt-2 rounded-md border border-red-200 bg-red-50 p-2.5"
        >
          <p
            id={`del-${comment.id}-title`}
            className="text-xs font-medium text-red-700"
          >
            이 댓글을 삭제하시겠습니까? (소프트 삭제 — 감사 추적 보존)
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={handleDeleteConfirm}
              disabled={deleteMutation.isPending}
              className="min-h-11 rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleteMutation.isPending ? '삭제 중…' : '삭제 확정'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleteMutation.isPending}
              className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <X className="inline h-2.5 w-2.5" aria-hidden /> 취소
            </button>
          </div>
          {deleteMutation.isError && (
            <p
              role="alert"
              className="mt-1.5 rounded-md bg-red-100 px-2 py-1 text-[11px] text-red-700"
            >
              {toErrorMessage(deleteMutation.error)}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
