'use client';

/**
 * ImageDropzone — R14-FE NEW-7 (김하은) → R16-1 multipart 활성화 (김하은, 이준혁 R15-2 BE 정합).
 *
 * 드래그&드롭 + 파일 input + Preview 썸네일.
 *
 * R16-1 변경: BE `POST /api/admin/image-search/upload` (multipart) 활성화 됨.
 *   - 본 컴포넌트는 file 상태 + Preview 만 책임. 실제 업로드는 page.tsx 의 useImageSearchUpload 훅.
 *   - 안내 문구는 multipart 활성 사실을 명시.
 *
 * MIME 정책 (BE 정합 — server/src/routes/image-search.ts UPLOAD_ALLOWED_MIME):
 *   - 허용 4종: image/jpeg, image/png, image/webp, image/svg+xml.
 *   - 기존(R14) 의 image/gif 는 BE 가 허용 4종에 미포함 → 본 R16-1 에서 제거 + svg+xml 추가.
 *   - 자기합리화 0: BE-FE 차이가 있을 때 BE 가 SSoT — FE 가 BE 거부 형식을 미리 차단해
 *     사용자 라운드트립 0.
 *
 * 접근성:
 *   - `<input type="file">` aria-label + 키보드 진입 가능 (label 클릭 = input click)
 *   - 드래그&드롭 영역에 `role="button"` + Enter/Space 키 핸들러
 *   - 파일 선택 시 alert role 로 변경 안내
 *
 * 파일 크기 제한: 5MB (UI 차단 + 안내 메시지). BE UPLOAD_MAX_BYTES 정합.
 */
import { useCallback, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ImageIcon, Upload, X } from 'lucide-react';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
// R16-1: BE UPLOAD_ALLOWED_MIME 정합 (jpeg/png/webp/svg+xml). gif 제거, svg+xml 추가.
const ACCEPTED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

interface Props {
  /** 파일이 선택되거나 제거될 때 호출. preview URL 도 함께 전달. */
  onChange: (file: File | null, previewUrl: string | null) => void;
  /** 외부에서 선택된 파일 유지 (controlled). */
  file: File | null;
  /** 외부에서 생성한 preview URL (controlled). 본 컴포넌트는 표시만. */
  previewUrl: string | null;
  /** disabled 시 상호작용 0. */
  disabled?: boolean;
}

export function ImageDropzone({ onChange, file, previewUrl, disabled = false }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const validateAndSet = useCallback(
    (next: File | null) => {
      setError(null);
      if (!next) {
        onChange(null, null);
        return;
      }
      if (!ACCEPTED_MIME.includes(next.type)) {
        setError(`지원하지 않는 형식입니다 (${next.type || '알 수 없음'}). jpg/png/webp/svg 만 가능.`);
        return;
      }
      if (next.size > MAX_FILE_SIZE_BYTES) {
        setError(
          `파일이 너무 큽니다 (${(next.size / (1024 * 1024)).toFixed(1)}MB). 최대 5MB.`,
        );
        return;
      }
      const url = URL.createObjectURL(next);
      onChange(next, url);
    },
    [onChange],
  );

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0] ?? null;
    validateAndSet(next);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const next = e.dataTransfer.files?.[0] ?? null;
    validateAndSet(next);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (disabled) return;
    setDragOver(true);
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
  };

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  const onRemove = () => {
    if (disabled) return;
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    onChange(null, null);
    if (inputRef.current) inputRef.current.value = '';
  };

  if (file && previewUrl) {
    return (
      <div className="space-y-2">
        <div className="relative overflow-hidden rounded-lg border bg-slate-50 dark:bg-slate-800">
          {/*
            CR-fix W4-6 정합 의제 (정하린): next/image 가 blob: URL 미지원이라 마이그레이션 불가.
            previewUrl = URL.createObjectURL(file) — Next.js Image 의 src 는 string + http(s) / 절대경로만 허용.
            `<img>` 유지 + eslint-disable 인용은 의도된 기술 제약 (file API blob preview).
          */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={`업로드 미리보기 — ${file.name}`}
            className="aspect-video w-full object-contain"
          />
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            aria-label="이미지 제거"
            className="absolute right-2 top-2 min-h-11 min-w-11 rounded-full bg-slate-900/70 p-1 text-white hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
          {file.name} ·{' '}
          {(file.size / 1024).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} KB
        </p>
        <p className="text-[11px] text-emerald-700">
          R16-1 활성화 — multipart 업로드 지원. 검색 버튼을 눌러 파일을 BE 에 송신하세요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        aria-label="이미지 파일 선택 또는 드래그 앤 드롭"
        aria-disabled={disabled}
        className={`flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-4 py-12 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 sm:min-h-0 sm:py-8 ${
          dragOver
            ? 'border-primary bg-primary/5'
            : disabled
              ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-400'
              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-primary hover:bg-primary/5'
        }`}
      >
        {dragOver ? (
          <ImageIcon className="h-10 w-10 text-primary sm:h-8 sm:w-8" aria-hidden />
        ) : (
          <Upload className="h-10 w-10 sm:h-8 sm:w-8" aria-hidden />
        )}
        <p className="text-base font-medium sm:text-sm">
          {dragOver ? '여기에 놓으세요' : '이미지 드래그 또는 탭하여 선택'}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-[11px]">jpg/png/webp/svg · 최대 5MB</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_MIME.join(',')}
        onChange={onFileChange}
        disabled={disabled}
        aria-label="이미지 파일 선택"
        className="sr-only"
      />
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
