'use client';

/**
 * TagEditor — 후보 상세 페이지 태그 편집기 (R18-2 BE 라이브 정합, 김하은).
 *
 * **R17-1 → R18-2 마이그레이션**:
 *   R17-1 — BE 미도래 가정 `tags: string[]` (이름 배열). graceful degradation.
 *   R18-2 — BE 송민호 R17-2 도래 — `CandidateTag { id, name, color }` 객체 모델.
 *           workspace unique name + color 시각 차별화 + assignment 조인.
 *
 * **운영 흐름**:
 *   1. 부모(후보 상세 페이지) 가 `assignments` (현재 부여된 태그) 제공 — 후보 응답에서 추출.
 *   2. 워크스페이스 풀 (useWorkspaceTags) — autocomplete + 신규 태그 생성 시 중복 차단.
 *   3. 입력창 + autocomplete — 기존 태그 선택 시 즉시 부여(POST), 신규 입력은 우선 풀 생성 후 부여.
 *   4. 부여된 태그 칩 X 버튼 — DELETE 1건 해제.
 *
 * **권한**: OPERATOR+ (canOperate). VIEWER 는 읽기 전용.
 *
 * **Tailwind 표준 클래스만** — color 동적 적용은 inline style (hex 컬러 — 사용자 정의값).
 *
 * 자기합리화 0:
 *   - "string[] 단순 모델 보존" 회피 — BE SSoT 가 객체 모델. FE 정합 필수.
 *   - "낙관적 업데이트로 즉각 반응" 회피 — 본 라운드는 정확성 우선. BE 응답 후 캐시 갱신.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Tag, X } from 'lucide-react';
import {
  useAssignCandidateTags,
  useCandidateTagsQuery,
  useCreateWorkspaceTag,
  useUnassignCandidateTag,
  useWorkspaceTags,
} from '@/hooks/use-candidate-tags';
import { useMe } from '@/hooks/use-auth';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import type { CandidateTag, CandidateTagAssignment } from '@/types';

const MAX_TAG_NAME_LENGTH = 50;

interface Props {
  candidateId: string;
  /**
   * 후보의 현재 부여 태그 (부모가 후보 응답에서 추출하여 전달).
   * 부모가 제공하지 않으면 부여 mutation 응답 캐시(useCandidateTagsQuery)에서 읽음.
   */
  initialAssignments?: CandidateTagAssignment[];
}

export function TagEditor({ candidateId, initialAssignments }: Props) {
  const { data: me } = useMe();
  const canEdit = canOperate(me?.role);

  // 캐시 hook — assignment 갱신 시 데이터 source.
  // 부모가 initialAssignments 제공 시 우선 사용, 그 외에는 캐시(부여 응답).
  const tagsQuery = useCandidateTagsQuery(candidateId);
  const cachedAssignments = tagsQuery.data?.assignments ?? null;

  // SSoT: 부모 props > 캐시 > 빈 배열
  const assignments = useMemo<CandidateTagAssignment[]>(() => {
    if (cachedAssignments && cachedAssignments.length >= 0) return cachedAssignments;
    return initialAssignments ?? [];
  }, [cachedAssignments, initialAssignments]);

  const [input, setInput] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 워크스페이스 풀 — autocomplete 소스
  const workspaceTagsQuery = useWorkspaceTags(input.trim() || undefined);

  // mutation hooks
  const assignMutation = useAssignCandidateTags(candidateId);
  const unassignMutation = useUnassignCandidateTag(candidateId);
  const createMutation = useCreateWorkspaceTag();

  // 부여된 태그 ID Set — 중복 부여 차단 + autocomplete 풀에서 이미 부여된 항목 제외
  const assignedTagIds = useMemo(
    () => new Set(assignments.map((a) => a.tagId)),
    [assignments],
  );

  // autocomplete 풀 — 워크스페이스 풀 중 (1) 이미 부여 안 됨 (2) input prefix 매칭
  const suggestions = useMemo<CandidateTag[]>(() => {
    const pool = workspaceTagsQuery.data?.items ?? [];
    if (input.trim().length === 0) return [];
    const lowered = input.trim().toLowerCase();
    return pool
      .filter(
        (t) =>
          t.name.toLowerCase().includes(lowered) && !assignedTagIds.has(t.id),
      )
      .slice(0, 8);
  }, [workspaceTagsQuery.data?.items, input, assignedTagIds]);

  // 정확 일치 신규 태그 — input 과 동일한 이름이 풀에 없으면 "신규 생성" 옵션 노출
  const exactMatchExists = useMemo(() => {
    const pool = workspaceTagsQuery.data?.items ?? [];
    return pool.some((t) => t.name === input.trim());
  }, [workspaceTagsQuery.data?.items, input]);

  const showCreateOption =
    input.trim().length > 0 &&
    input.trim().length <= MAX_TAG_NAME_LENGTH &&
    !exactMatchExists;

  // 기존 태그 부여 (단건)
  const handleAssign = (tagId: string) => {
    if (!canEdit) return;
    assignMutation.mutate(
      { tagIds: [tagId] },
      {
        onSuccess: () => {
          setSavedToast('태그 부여 완료');
          setInput('');
          inputRef.current?.focus();
          window.setTimeout(() => setSavedToast(null), 3000);
        },
      },
    );
  };

  // 신규 태그 생성 → 즉시 부여 (2단계 mutation chain)
  const handleCreateAndAssign = () => {
    if (!canEdit) return;
    const name = input.trim();
    if (name.length === 0 || name.length > MAX_TAG_NAME_LENGTH) return;
    createMutation.mutate(
      { name },
      {
        onSuccess: (created) => {
          assignMutation.mutate(
            { tagIds: [created.id] },
            {
              onSuccess: () => {
                setSavedToast(`'${created.name}' 생성 및 부여 완료`);
                setInput('');
                inputRef.current?.focus();
                window.setTimeout(() => setSavedToast(null), 3000);
              },
            },
          );
        },
      },
    );
  };

  // 부여 해제
  const handleUnassign = (tagId: string, tagName: string) => {
    if (!canEdit) return;
    unassignMutation.mutate(
      { tagId },
      {
        onSuccess: () => {
          setSavedToast(`'${tagName}' 해제 완료`);
          window.setTimeout(() => setSavedToast(null), 3000);
        },
      },
    );
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions.length > 0) {
        handleAssign(suggestions[0]!.id);
      } else if (showCreateOption) {
        handleCreateAndAssign();
      }
    }
  };

  // 부여 응답 후 input 클리어 (mutation onSuccess 에서 처리)
  useEffect(() => {
    if (assignMutation.isSuccess) {
      // 다음 mutation 트리거 전 자동 reset
      const timer = window.setTimeout(() => assignMutation.reset(), 100);
      return () => window.clearTimeout(timer);
    }
  }, [assignMutation]);

  const busy =
    assignMutation.isPending ||
    unassignMutation.isPending ||
    createMutation.isPending;

  const anyError =
    assignMutation.error ?? unassignMutation.error ?? createMutation.error;

  return (
    <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="후보 태그 편집">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Tag className="h-4 w-4 text-indigo-600" aria-hidden />
          태그
        </h3>
        {(busy || workspaceTagsQuery.isLoading) && (
          <Loader2 className="h-3 w-3 animate-spin text-slate-400" aria-hidden />
        )}
      </div>

      {!canEdit && (
        <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          편집 권한이 없습니다 (뷰어). 보기 전용입니다.
        </p>
      )}

      {/* 부여된 태그 칩 + X */}
      {assignments.length > 0 ? (
        <ul
          className="mb-3 flex flex-wrap items-center gap-1.5"
          role="list"
          aria-label={`현재 태그 ${assignments.length}개`}
        >
          {assignments.map((a) => (
            <li key={a.tagId} role="listitem">
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
                style={{
                  // BE 가 hex 컬러 #RRGGBB 보장 — 동적 inline style (Tailwind 동적 클래스 회피)
                  borderColor: a.tag.color,
                  color: a.tag.color,
                  // 배경은 동일 hex 의 alpha 10% (tailwind 표준에는 없는 동적값 — inline 필수)
                  backgroundColor: `${a.tag.color}1A`,
                }}
                title={`태그: ${a.tag.name}`}
              >
                <Tag className="h-3 w-3" aria-hidden />
                {a.tag.name}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleUnassign(a.tagId, a.tag.name)}
                    disabled={busy}
                    aria-label={`태그 '${a.tag.name}' 제거`}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-400 disabled:opacity-50"
                  >
                    <X className="h-2.5 w-2.5" aria-hidden />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          등록된 태그가 없습니다. 아래 입력창에서 검색·추가하세요.
        </p>
      )}

      {/* 입력 + autocomplete */}
      {canEdit && (
        <div className="relative">
          <label htmlFor="tag-input" className="sr-only">
            태그 검색 또는 신규 생성
          </label>
          <input
            id="tag-input"
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={busy}
            placeholder="태그 검색 또는 신규 입력 (Enter 로 추가)"
            maxLength={MAX_TAG_NAME_LENGTH}
            className="w-full min-h-11 rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            aria-describedby="tag-input-help"
            autoComplete="off"
          />
          <p id="tag-input-help" className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            1개 최대 {MAX_TAG_NAME_LENGTH}자 · 동일 이름 워크스페이스 내 중복 차단
          </p>

          {/* autocomplete + 신규 생성 옵션 */}
          {(suggestions.length > 0 || showCreateOption) && (
            <ul
              className="absolute left-0 right-0 z-10 mt-1 max-h-48 overflow-y-auto rounded-md border bg-white dark:bg-slate-900 shadow-lg"
              role="listbox"
              aria-label="태그 제안"
            >
              {suggestions.map((s) => (
                <li key={s.id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => handleAssign(s.id)}
                    disabled={busy}
                    className="flex min-h-11 w-full items-center gap-1.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                  >
                    <Tag
                      className="h-3 w-3"
                      style={{ color: s.color }}
                      aria-hidden
                    />
                    {s.name}
                    <span className="ml-auto text-[10px] text-slate-400">기존</span>
                  </button>
                </li>
              ))}
              {showCreateOption && (
                <li role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={handleCreateAndAssign}
                    disabled={busy}
                    className="flex min-h-11 w-full items-center gap-1.5 border-t bg-emerald-50 px-3 py-1.5 text-left text-xs text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Tag className="h-3 w-3" aria-hidden />
                    &apos;{input.trim()}&apos; 신규 생성 + 부여
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* 결과 메시지 */}
      {savedToast && (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 rounded-md bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700"
        >
          {savedToast}
        </p>
      )}
      {anyError && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700"
        >
          {toErrorMessage(anyError)}
        </p>
      )}
    </section>
  );
}
