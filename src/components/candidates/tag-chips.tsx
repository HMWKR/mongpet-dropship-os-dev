'use client';

/**
 * TagChips — 후보 카드/목록에 표시되는 태그 칩 (R17-1, 김하은).
 *
 * 사용자 명시: "후보 카드에 태그 칩 표시 (1~3개)" — 4개 이상은 +N 배지로 압축.
 *
 * 시각 구조:
 *   - 칩 본문 indigo-50/indigo-700 + Tag 아이콘 (lucide-react).
 *   - 모바일 카드의 권리 배지 wrap 영역에 자연스럽게 누적 (gap-1 flex-wrap).
 *   - 4개 이상이면 처음 3개 + "+N" 배지 — 시각 공간 보호.
 *
 * 접근성:
 *   - role="list" + 각 칩 role="listitem".
 *   - aria-label 한국어 풀텍스트 ("태그: 핸드픽, 고마진").
 */
import { Tag } from 'lucide-react';

interface Props {
  tags: string[];
  /** 표시 상한 — 기본 3 (사용자 명시). */
  max?: number;
  /** 크기 — 'xs' (카드) / 'sm' (상세). */
  size?: 'xs' | 'sm';
}

export function TagChips({ tags, max = 3, size = 'xs' }: Props) {
  if (!tags || tags.length === 0) return null;

  const visible = tags.slice(0, max);
  const overflow = tags.length - visible.length;

  const sizeClass =
    size === 'sm'
      ? 'gap-1 px-2 py-0.5 text-xs'
      : 'gap-0.5 px-1.5 py-0.5 text-[10px]';
  const iconClass = size === 'sm' ? 'h-3 w-3' : 'h-2.5 w-2.5';

  return (
    <ul
      className="flex flex-wrap items-center gap-1"
      role="list"
      aria-label={`태그 ${tags.length}개`}
    >
      {visible.map((t) => (
        <li key={t} role="listitem">
          <span
            className={`inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 font-medium text-indigo-700 ${sizeClass}`}
            title={`태그: ${t}`}
          >
            <Tag className={iconClass} aria-hidden />
            {t}
          </span>
        </li>
      ))}
      {overflow > 0 && (
        <li role="listitem">
          <span
            className={`inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-medium text-slate-600 dark:text-slate-300 ${sizeClass}`}
            title={`추가 태그 ${overflow}개`}
          >
            +{overflow}
          </span>
        </li>
      )}
    </ul>
  );
}
