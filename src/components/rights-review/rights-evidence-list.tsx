'use client';

/**
 * Rights Evidence List — R19-4 (김하은, 이준혁 R18-4 BE 후속).
 *
 * 후보의 증빙 자료 목록 + 타입/uploader/timestamp 행.
 *
 * BE 미도래 시 graceful — query 가 404/501 일 때 빈 결과 환원.
 *
 * Tailwind 표준 클래스만 사용.
 */
import { ExternalLink, FileText } from 'lucide-react';
import { useRightsEvidenceList } from '@/hooks/use-rights-evidence';
import type { RightsEvidence, RightsEvidenceType } from '@/types';
import { safeExternalHref } from '@/lib/url';

const TYPE_LABELS: Record<RightsEvidenceType, { label: string; tone: string }> = {
  LICENSE_AGREEMENT: {
    label: '라이선스 계약서',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  SUPPLIER_PERMISSION: {
    label: '도매처 서면 허가',
    tone: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  OWN_PHOTO: {
    label: '자체 촬영',
    tone: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  OTHER: {
    label: '기타',
    tone: 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  },
};

interface Props {
  candidateId: string;
}

export function RightsEvidenceList({ candidateId }: Props) {
  const query = useRightsEvidenceList({ candidateId, page: 1, limit: 50 });

  if (query.isLoading) {
    return <p className="text-xs text-slate-400">증빙 목록 조회 중…</p>;
  }

  if (query.isError) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        증빙 목록을 불러오지 못했습니다 — BE 라우트 미도래 가능. (R18-4 이준혁 후속)
      </p>
    );
  }

  const items = query.data?.items ?? [];

  if (items.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3 py-3 text-center">
        <FileText className="mx-auto h-5 w-5 text-slate-400" aria-hidden />
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">아직 첨부된 증빙이 없습니다.</p>
        <p className="mt-0.5 text-[10px] text-slate-400">
          증빙 첨부 후 권리 클리어를 진행하면 분쟁 archive 가 보존됩니다.
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-2" aria-label="증빙 자료 목록">
      <li className="text-xs font-medium text-slate-600 dark:text-slate-300">
        첨부된 증빙 {items.length}건
      </li>
      {items.map((item) => (
        <EvidenceRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

function EvidenceRow({ item }: { item: RightsEvidence }) {
  const meta = TYPE_LABELS[item.type] ?? TYPE_LABELS.OTHER;
  const createdAt = new Date(item.createdAt).toLocaleString('ko-KR');

  return (
    <li className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.tone}`}
            >
              {meta.label}
            </span>
            <span className="text-[10px] text-slate-400">
              {createdAt}
            </span>
          </div>
          {item.notes && (
            <p className="mt-1 line-clamp-2 break-words text-[11px] text-slate-600 dark:text-slate-300">
              {item.notes}
            </p>
          )}
          <p className="mt-1 text-[10px] text-slate-400">
            업로더: {item.uploadedBy.slice(0, 8)}…
          </p>
        </div>
        {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드 (증빙 파일 URL 도 외부 입력 영역). */}
        {(() => {
          const safe = safeExternalHref(item.fileUrl);
          return safe ? (
            <a
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="증빙 파일 새 탭 열기"
            >
              파일
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          ) : (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] text-slate-400"
              title="유효하지 않은 URL"
            >
              파일 (URL 무효)
            </span>
          );
        })()}
      </div>
    </li>
  );
}
