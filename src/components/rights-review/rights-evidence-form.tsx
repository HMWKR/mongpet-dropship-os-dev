'use client';

/**
 * Rights Evidence Form — R19-4 / R21-3 (김하은, 이준혁 R18-4 + 송민호 R20-4 BE 라이브).
 *
 * 권리 검수 큐 모달 안에 통합되는 증빙 첨부 폼.
 *
 * **두 모드** (R21-3 부터 둘 다 라이브):
 *   1. **URL 모드** (default): 외부 URL 또는 운영자가 별도로 업로드한 Storage URL 직접 입력.
 *   2. **파일 업로드 모드** (R20-4 BE 활성): file picker → presigned URL → Storage PUT → fileUrl 자동.
 *
 * **유효성**:
 *   - type 필수 — 라디오 4종 (LICENSE_AGREEMENT/SUPPLIER_PERMISSION/OWN_PHOTO/OTHER) default LICENSE_AGREEMENT.
 *   - fileUrl 필수 + URL 형식 (RFC 1738) 1차 차단 + max 1000자.
 *   - notes 옵셔널 max 2000자.
 *
 * **부모와의 협업**:
 *   - 부모(BatchApproveModal)가 candidateId 전달.
 *   - 첨부 성공 시 onAttached() 콜백 → 부모가 list invalidate 또는 모달 상태 갱신.
 *
 * **R21-3 변경**:
 *   - useRightsEvidencePresignedUrl 시그니처 갱신 `{ fileName, mimeType, candidateId }`.
 *   - 응답 `{ uploadUrl, fileKey, expiresIn, headers? }` — PUT 시 headers 명시 적용.
 *   - fileUrl 도출 우선순위: presigned.fileUrl (BE 백워드 컴팻) > fileKey (Storage 경로).
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useRef, useState, type FormEvent } from 'react';
import { FileUp, Loader2, Plus, Upload } from 'lucide-react';
import {
  useCreateRightsEvidence,
  useRightsEvidencePresignedUrl,
} from '@/hooks/use-rights-evidence';
import { toErrorMessage } from '@/lib/error-message';
import type { RightsEvidenceType } from '@/types';

const TYPE_OPTIONS: ReadonlyArray<{
  value: RightsEvidenceType;
  label: string;
  description: string;
}> = [
  {
    value: 'LICENSE_AGREEMENT',
    label: '라이선스 계약서',
    description: '도매처와 체결한 공식 라이선스 계약서 (PDF/스캔). 가장 강력한 증빙.',
  },
  {
    value: 'SUPPLIER_PERMISSION',
    label: '도매처 서면 허가',
    description: '도매처가 이메일/메신저 캡처 등 서면으로 사용 허가 명시.',
  },
  {
    value: 'OWN_PHOTO',
    label: '자체 촬영 자산',
    description: '운영자/MongPet 이 직접 촬영한 이미지 — 저작권 자체 보유.',
  },
  {
    value: 'OTHER',
    label: '기타',
    description: '퍼블릭 도메인 / CC0 / 라이센스 구매 영수증 등.',
  },
];

const MAX_NOTES_LENGTH = 2000;
const MAX_URL_LENGTH = 1000;
// 5MB — BE multipart 한도 정합 (server/src/index.ts fastify-multipart fileSize).
const MAX_FILE_SIZE = 5 * 1024 * 1024;

interface Props {
  candidateId: string;
  /** 첨부 성공 시 콜백 (목록 새로고침 / 토스트 등). */
  onAttached?: () => void;
}

export function RightsEvidenceForm({ candidateId, onAttached }: Props) {
  const [type, setType] = useState<RightsEvidenceType>('LICENSE_AGREEMENT');
  const [fileUrl, setFileUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadHint, setUploadHint] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const create = useCreateRightsEvidence();
  const presign = useRightsEvidencePresignedUrl();
  const isPending = create.isPending || presign.isPending;
  const apiError = create.error;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedUrl = fileUrl.trim();
    if (trimmedUrl.length === 0) {
      setFormError('증빙 파일 URL 을 입력하세요.');
      return;
    }
    if (trimmedUrl.length > MAX_URL_LENGTH) {
      setFormError(`URL 은 ${MAX_URL_LENGTH}자 이하여야 합니다.`);
      return;
    }
    if (!/^https?:\/\//.test(trimmedUrl)) {
      setFormError('URL 은 http:// 또는 https:// 로 시작해야 합니다.');
      return;
    }

    create.mutate(
      {
        candidateId,
        type,
        fileUrl: trimmedUrl,
        notes: notes.trim() || undefined,
      },
      {
        onSuccess: () => {
          // 폼 초기화
          setFileUrl('');
          setNotes('');
          setUploadHint(null);
          onAttached?.();
        },
      },
    );
  };

  /**
   * 파일 선택 → presigned URL (R19-3) → S3 PUT → publicUrl 자동 채움.
   *
   * BE 미도래 시 presign 이 404 throw → onError 에서 URL 모드 fallback 안내.
   */
  const onFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setUploadHint(null);

    if (file.size > MAX_FILE_SIZE) {
      setFormError('파일 크기는 5MB 이하여야 합니다.');
      e.target.value = '';
      return;
    }

    try {
      // R21-3 시그니처 갱신 (R20-4 BE 정합) — { fileName, mimeType, candidateId, expiresIn? }
      const presigned = await presign.mutateAsync({
        candidateId,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
      });
      // Storage PUT — presigned URL 로 직접 업로드 (multipart 아님, body 가 파일 바이너리).
      // BE 가 명시한 headers 우선 적용 (어댑터별 토큰/ACL 등 포함 가능).
      const putHeaders: Record<string, string> = {
        ...(presigned.headers ?? {}),
        // BE headers 에 Content-Type 미포함 시 file.type 으로 fallback (보장)
        ...(presigned.headers?.['Content-Type']
          ? {}
          : file.type
          ? { 'Content-Type': file.type }
          : {}),
      };
      const putResp = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        body: file,
        headers: putHeaders,
      });
      if (!putResp.ok) {
        setFormError(`파일 업로드 실패 (HTTP ${putResp.status}). URL 직접 입력 모드를 사용하세요.`);
        return;
      }
      // fileUrl 도출 — BE 가 백워드 컴팻으로 fileUrl 도 emit (R20-4). 없으면 fileKey 사용.
      const resolvedUrl = presigned.fileUrl ?? presigned.fileKey;
      setFileUrl(resolvedUrl);
      setUploadHint(
        `파일 업로드 완료 — ${file.name} (${formatBytes(file.size)}) · 만료 ${presigned.expiresIn}초`,
      );
    } catch (err) {
      // 403/400/415/500 등 — 한국어 안내 fallback.
      setUploadHint(
        '파일 업로드 중 오류가 발생했습니다. URL 직접 입력 모드를 사용하거나 다시 시도해 주세요.',
      );
      void err;
    } finally {
      e.target.value = '';
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
      <div className="flex items-center gap-2">
        <FileUp className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden />
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">증빙 자료 첨부</h4>
      </div>

      {/* 타입 선택 — 라디오 4종 */}
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-slate-600 dark:text-slate-300">증빙 종류</legend>
        {TYPE_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-start gap-2 rounded-md border bg-white dark:bg-slate-900 p-2 ${
              type === opt.value ? 'border-primary' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <input
              type="radio"
              name="evidence-type"
              value={opt.value}
              checked={type === opt.value}
              onChange={() => setType(opt.value)}
              className="mt-0.5 h-3.5 w-3.5 text-primary focus:ring-primary"
            />
            <div className="flex-1">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-100">{opt.label}</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">{opt.description}</p>
            </div>
          </label>
        ))}
      </fieldset>

      {/* fileUrl + 파일 업로드 버튼 */}
      <div>
        <label htmlFor="evidence-file-url" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          증빙 파일 URL <span className="text-red-600">*</span>
        </label>
        <div className="flex gap-2">
          <input
            id="evidence-file-url"
            type="url"
            value={fileUrl}
            onChange={(e) => setFileUrl(e.target.value)}
            placeholder="https://s3.amazonaws.com/... 또는 외부 URL"
            maxLength={MAX_URL_LENGTH}
            required
            className="min-w-0 flex-1 min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isPending}
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="파일 직접 업로드 (presigned URL)"
            title="파일 직접 업로드 (R20-4 활성)"
          >
            {presign.isPending ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            ) : (
              <Upload className="h-3 w-3" aria-hidden />
            )}
            업로드
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/*,application/pdf"
          onChange={onFilePicked}
        />
        {uploadHint && (
          <p
            role="status"
            aria-live="polite"
            className="mt-1 text-[10px] text-slate-500 dark:text-slate-400"
          >
            {uploadHint}
          </p>
        )}
      </div>

      {/* notes */}
      <div>
        <label htmlFor="evidence-notes" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          메모 <span className="text-[10px] text-slate-400">(선택, 최대 {MAX_NOTES_LENGTH}자)</span>
        </label>
        <textarea
          id="evidence-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="예: 도매처 김 부장 2026-05-20 이메일 캡처"
          maxLength={MAX_NOTES_LENGTH}
          rows={2}
          className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <p className="mt-0.5 text-right text-[10px] text-slate-400">
          {notes.length} / {MAX_NOTES_LENGTH}
        </p>
      </div>

      {/* 에러 */}
      {formError && (
        <p role="alert" className="rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700">
          {formError}
        </p>
      )}
      {apiError && (
        <p role="alert" className="rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700">
          {toErrorMessage(apiError)}
        </p>
      )}

      {/* 제출 */}
      <button
        type="submit"
        disabled={isPending}
        className="inline-flex w-full min-h-11 items-center justify-center gap-1.5 rounded-md bg-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
      >
        {create.isPending ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            첨부 중…
          </>
        ) : (
          <>
            <Plus className="h-3 w-3" aria-hidden />
            증빙 첨부
          </>
        )}
      </button>
    </form>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
