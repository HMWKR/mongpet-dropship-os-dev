'use client';

/**
 * Image Magic Search 페이지 — R14-FE NEW-7 (김하은, 이준혁 R13-3 BE 와 1:1).
 *
 * R16-1 (김하은) — multipart 업로드 활성화 (이준혁 R15-2 BE 완성).
 *
 * 워크플로우:
 *   1) OPERATOR 이상 진입 (VIEWER 안내 + 대시보드 링크).
 *   2) 입력 모드 3분기:
 *      - URL 직접 입력 (BE body.imageUrl 송신)
 *      - 후보 ID 입력 (BE 가 candidate.product 에서 mainImageUrl 추출 → seed)
 *      - 파일 드래그&드롭 (R16-1 활성: multipart 업로드 → POST /upload)
 *   3) 검색 옵션: topK (5~50), threshold (0.5~0.95), scope (all/candidates/ads/market_matches)
 *   4) 결과 카드 그리드: similarity 점수 + 썸네일 + targetType 배지 + 상세 링크
 *   5) "후보로 등재" 빠른 액션 — targetType==='candidate' 시 후보 상세로 이동
 *
 * 18 lock #5 (AI 표시) 정합 — "Mock CLIP 512차원" 명시. 실 모델 미적용.
 *
 * 자동 검색 X — 사용자 "검색" 버튼 트리거. URL 입력 후 즉시 fetch 발화 회피
 * (BE 비용 + 입력 중간 호출 방지).
 *
 * 두 mutation 통합 (useImageSearch + useImageSearchUpload):
 *   - file 모드일 때만 upload mutation 사용. 그 외는 기존 search mutation.
 *   - 두 mutation 모두 `pending/error/data` 시그니처가 동일하여 ResultsPanel 한 곳에서 표시.
 *   - 결과 형상 정합: ImageSearchUploadResponse 도 results + count + (seedImageUrl 대신 uploadedFilename).
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { safeImageSrc } from '@/lib/url';
import {
  ExternalLink,
  ImageOff,
  Link2,
  Search as SearchIcon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useImageSearch, useImageSearchUpload } from '@/hooks/use-image-search';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import { Tooltip } from '@/components/ui/tooltip';
import { ImageDropzone } from '@/components/image-search/dropzone';
import type {
  ImageSearchResultRow,
  ImageSearchScope,
  ImageSearchTargetType,
} from '@/types';

type InputMode = 'url' | 'candidate' | 'file';

const SCOPE_OPTIONS: ReadonlyArray<{ value: ImageSearchScope; label: string; description: string }> = [
  { value: 'all', label: '전체', description: '후보 + 광고 + 시장 매치 모두 검색' },
  { value: 'candidates', label: '후보만', description: '도매상품 cross-platform 동일 상품' },
  { value: 'ads', label: '광고만', description: 'Ads Spy 큐 이미지 매칭' },
  { value: 'market_matches', label: '시장 매치만', description: '네이버/쿠팡 등 경쟁 상품' },
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function ImageSearchPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canEnter = canOperate(me?.role);
  const searchParams = useSearchParams();

  // 후보 상세에서 ?candidateId=xxx 로 진입 시 mode='candidate' + 자동 채움 (R14 NEW-7 integration)
  const initialCandidateId = searchParams.get('candidateId') ?? '';
  const [mode, setMode] = useState<InputMode>(initialCandidateId ? 'candidate' : 'url');
  const [imageUrl, setImageUrl] = useState('');
  const [candidateId, setCandidateId] = useState(initialCandidateId);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);

  const [topK, setTopK] = useState(10);
  const [threshold, setThreshold] = useState(0.7);
  const [scope, setScope] = useState<ImageSearchScope>('all');
  const [formError, setFormError] = useState<string | null>(null);

  const search = useImageSearch();
  const upload = useImageSearchUpload();

  // 두 mutation 중 활성된 것의 상태를 통합 표면.
  // file 모드 진입 시 upload 가 활성, 그 외 모드는 search 가 활성.
  const isPending = search.isPending || upload.isPending;
  const apiError = search.error ?? upload.error;
  // results / seedImageUrl 은 마지막 성공한 mutation 의 data 에서 도출.
  // file 모드 후 다른 모드로 전환할 수 있으므로 시각 일관성을 위해 search.data 우선,
  // upload.data 도 함께 사용 (양쪽 다 표시되도록 OR 분기).
  const searchResults = search.data?.results;
  const uploadResults = upload.data?.results;
  const results: ImageSearchResultRow[] = uploadResults ?? searchResults ?? [];
  // upload 시 seedImageUrl 대신 업로드된 파일의 Preview URL 을 시드 자리에 표시.
  const seedImageUrl = upload.data
    ? filePreview // 업로드 모드: 사용자가 본 파일의 Preview
    : (search.data?.seedImageUrl ?? null);
  const uploadedMeta = upload.data
    ? {
        filename: upload.data.uploadedFilename,
        size: upload.data.uploadedSize,
        mime: upload.data.uploadedMime,
      }
    : null;

  // file preview revoke 정리 (메모리 누수 차단)
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (mode === 'url') {
      const trimmed = imageUrl.trim();
      if (trimmed.length === 0) {
        setFormError('이미지 URL 을 입력하세요.');
        return;
      }
      // BE z.string().url() — 기본 URL 형식 검증 (방어적 1차 차단)
      try {
        const u = new URL(trimmed);
        if (!u.protocol.startsWith('http')) {
          setFormError('http/https URL 만 지원합니다.');
          return;
        }
      } catch {
        setFormError('올바른 URL 형식이 아닙니다.');
        return;
      }
      search.mutate({ imageUrl: trimmed, topK, threshold, scope });
    } else if (mode === 'candidate') {
      const trimmed = candidateId.trim();
      if (!UUID_PATTERN.test(trimmed)) {
        setFormError('후보 ID 는 UUID 형식이어야 합니다.');
        return;
      }
      search.mutate({ candidateId: trimmed, topK, threshold, scope });
    } else {
      // R16-1 file 모드 활성화 — useImageSearchUpload (multipart) 호출.
      if (!file) {
        setFormError('파일을 선택하세요.');
        return;
      }
      // 5MB / MIME 검증은 Dropzone 에서 1차 차단 — 여기는 fail-safe (Dropzone 우회 가능성 0 이지만 방어적).
      // BE 도 415/413 으로 2차 차단.
      upload.mutate({ file, topK, threshold, scope });
    }
  };

  const onFileChange = (next: File | null, preview: string | null) => {
    if (filePreview && filePreview !== preview) URL.revokeObjectURL(filePreview);
    setFile(next);
    setFilePreview(preview);
  };

  // 권한 가드
  if (!meLoading && !canEnter) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="이미지 검색"
          description="이미지 한 장 → 유사한 도매 후보 · 광고 · 시장 매치 찾기."
        />
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">권한이 필요합니다</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              이미지 검색은 OPERATOR 이상의 권한이 필요합니다.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex min-h-11 items-center text-xs font-medium text-amber-900 hover:underline"
            >
              대시보드로 이동
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="이미지 검색 (Magic Search)"
        description="이미지 → 유사한 도매 후보 · 광고 · 시장 매치 찾기. cosine similarity + 카테고리 보정."
      />

      {/* 정책 안내 */}
      <div
        role="note"
        aria-label="이미지 검색 안내"
        className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4"
      >
        <Sparkles className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden />
        <div className="text-sm text-slate-700 dark:text-slate-200">
          <p className="font-semibold">Mock CLIP 512차원 임베딩 (현 단계)</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            현 단계는 Mock 모델 — URL hash 기반 결정적 임베딩. 펫 의류 카테고리 일치 시 similarity
            +0.2 보정. 실 CLIP ViT-B/32 또는 ViT-L/14 모델은 별 PR 의제. 검색 전 후보 인덱싱
            (`/index-candidate/:id`) 필요 — 후보 상세 페이지의 "이 후보 인덱싱" 버튼 활용.
          </p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-lg border bg-white dark:bg-slate-900 p-4">
        {/* 입력 모드 탭 */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="입력 모드">
          {(
            [
              { value: 'url', label: 'URL 입력' },
              { value: 'candidate', label: '후보 ID' },
              { value: 'file', label: '파일 드롭' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={mode === tab.value}
              onClick={() => {
                setMode(tab.value);
                setFormError(null);
              }}
              className={`min-h-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                mode === tab.value
                  ? 'bg-primary text-white'
                  : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 입력 본문 */}
        {mode === 'url' && (
          <div>
            <label htmlFor="search-image-url" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              이미지 URL <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Link2
                className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400"
                aria-hidden
              />
              <input
                id="search-image-url"
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://example.com/product/main.jpg"
                required
                aria-required="true"
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 py-2 pl-8 pr-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              http/https 만 지원. data: URI 와 직접 업로드는 미지원.
            </p>
          </div>
        )}

        {mode === 'candidate' && (
          <div>
            <label
              htmlFor="search-candidate-id"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              후보 ID (UUID) <span className="text-red-600">*</span>
            </label>
            <input
              id="search-candidate-id"
              type="text"
              value={candidateId}
              onChange={(e) => setCandidateId(e.target.value)}
              placeholder="예: 8400e29b-41d4-a716-4466-554400000000"
              required
              aria-required="true"
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              BE 가 후보 product.mainImageUrl 을 시드로 사용. 후보 상세 페이지 URL 에서 복사.
            </p>
          </div>
        )}

        {mode === 'file' && (
          <ImageDropzone
            file={file}
            previewUrl={filePreview}
            onChange={onFileChange}
            disabled={search.isPending}
          />
        )}

        {/* 검색 옵션 */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="search-topk" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              결과 수 (topK):{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">{topK}</span>
            </label>
            <input
              id="search-topk"
              type="range"
              min={5}
              max={50}
              step={5}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-full accent-primary"
              aria-valuemin={5}
              aria-valuemax={50}
              aria-valuenow={topK}
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>5</span>
              <span>50</span>
            </div>
          </div>

          <div>
            <label
              htmlFor="search-threshold"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              최소 유사도 (threshold):{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                {threshold.toFixed(2)}
              </span>
            </label>
            <input
              id="search-threshold"
              type="range"
              min={0.5}
              max={0.95}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-primary"
              aria-valuemin={0.5}
              aria-valuemax={0.95}
              aria-valuenow={threshold}
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>0.50</span>
              <span>0.95</span>
            </div>
          </div>

          <div>
            <label htmlFor="search-scope" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              검색 범위 (scope)
            </label>
            <select
              id="search-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as ImageSearchScope)}
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {SCOPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              {SCOPE_OPTIONS.find((o) => o.value === scope)?.description}
            </p>
          </div>
        </div>

        {/* 에러 */}
        {formError && (
          <p role="alert" className="text-xs text-red-700">
            {formError}
          </p>
        )}
        {apiError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            {toErrorMessage(apiError)}
          </p>
        )}

        {/* 검색 버튼 — file 모드는 파일 없으면 disabled */}
        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={isPending || (mode === 'file' && !file)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:bg-slate-300"
          >
            <SearchIcon className="h-4 w-4" aria-hidden />
            {isPending ? '검색 중…' : '검색'}
          </button>
        </div>
      </form>

      {/* 결과 */}
      {isPending ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border bg-white dark:bg-slate-900 px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
        >
          이미지 임베딩 + cosine 계산 중…
        </div>
      ) : search.isSuccess || upload.isSuccess ? (
        <ResultsPanel
          seedImageUrl={seedImageUrl}
          results={results}
          threshold={threshold}
          uploadedMeta={uploadedMeta}
        />
      ) : null}
    </div>
  );
}

// ─── 결과 패널 ───────────────────────────────────────────────────────────────

interface ResultsPanelProps {
  seedImageUrl: string | null;
  results: ImageSearchResultRow[];
  threshold: number;
  /** R16-1 — 업로드 모드에서만 set. filename/size/mime 표시용. */
  uploadedMeta?: { filename: string; size: number; mime: string } | null;
}

function ResultsPanel({
  seedImageUrl,
  results,
  threshold,
  uploadedMeta,
}: ResultsPanelProps) {
  if (results.length === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-lg border border-dashed bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400"
      >
        <Sparkles className="mx-auto mb-2 h-6 w-6 text-slate-400" aria-hidden />
        threshold {threshold.toFixed(2)} 이상 매치가 없습니다. threshold 를 낮추거나 인덱스가
        부족한지 확인하세요 (후보 인덱싱 필요).
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {seedImageUrl && (
        <div className="flex items-center gap-3 rounded-md border bg-white dark:bg-slate-900 p-3">
          <SeedThumbnail src={seedImageUrl} />
          <div className="flex-1">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {uploadedMeta ? '업로드된 파일 (시드)' : '시드 이미지'}
            </p>
            {uploadedMeta ? (
              <p className="text-[11px] text-slate-400">
                {uploadedMeta.filename} · {uploadedMeta.mime} ·{' '}
                {(uploadedMeta.size / 1024).toLocaleString('ko-KR', {
                  maximumFractionDigits: 1,
                })}{' '}
                KB
              </p>
            ) : (
              // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
              <Tooltip content={seedImageUrl ?? ''}>
                <p
                  tabIndex={0}
                  className="break-all text-[11px] text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {seedImageUrl}
                </p>
              </Tooltip>
            )}
          </div>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            결과 {results.length.toLocaleString('ko-KR')}건
          </span>
        </div>
      )}

      {/*
        R21-3 — 모바일 1열, 태블릿 2열, 데스크톱 3열 (사용자 명세 정합).
        모바일에서는 카드 한 장이 한 시야에 들어와 운영자가 매치 검수에 집중.
      */}
      <ul
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        aria-label="이미지 검색 결과 그리드"
      >
        {results.map((r) => (
          <ResultCard key={`${r.targetType}-${r.targetId}-${r.imageUrl}`} result={r} />
        ))}
      </ul>
    </div>
  );
}

const TARGET_LABEL: Record<ImageSearchTargetType, string> = {
  candidate: '후보',
  external_ad: '광고',
  market_match: '시장 매치',
};

const TARGET_TONE: Record<ImageSearchTargetType, string> = {
  candidate: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  external_ad: 'bg-blue-50 text-blue-700 border border-blue-200',
  market_match: 'bg-purple-50 text-purple-700 border border-purple-200',
};

function ResultCard({ result }: { result: ImageSearchResultRow }) {
  const { targetType, targetId, imageUrl, similarity } = result;
  const pct = Math.round(similarity * 1000) / 10; // 소수 1자리 백분율
  const tier = similarity >= 0.85 ? 'success' : similarity >= 0.7 ? 'warning' : 'neutral';
  const barColor =
    tier === 'success' ? 'bg-success' : tier === 'warning' ? 'bg-warning' : 'bg-slate-400';

  // 후보 상세는 내부 라우트 / 광고와 시장매치는 현 단계 외부 링크 없어 비활성
  const detailHref = targetType === 'candidate' ? `/candidates/${targetId}` : null;

  return (
    <li className="flex flex-col overflow-hidden rounded-lg border bg-white dark:bg-slate-900 shadow-sm">
      <ResultThumbnail src={imageUrl} alt={`${TARGET_LABEL[targetType]} 매치 이미지`} />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TARGET_TONE[targetType]}`}
          >
            {TARGET_LABEL[targetType]}
          </span>
          <span
            className="tabular-nums text-sm font-semibold text-slate-800 dark:text-slate-100"
            aria-label={`유사도 ${pct}퍼센트`}
          >
            {pct.toFixed(1)}%
          </span>
        </div>

        <div
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="cosine similarity"
          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"
        >
          <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>

        {/* R34-A (신예진 + 강유나 + 김하은) — title → Tooltip. */}
        <Tooltip content={targetId}>
          <p
            tabIndex={0}
            className="break-all text-[11px] text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            ID: {targetId.slice(0, 8)}…
          </p>
        </Tooltip>

        <div className="mt-auto flex items-center gap-1.5">
          {detailHref ? (
            <Link
              href={detailHref}
              className="inline-flex min-h-11 items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-medium text-white hover:opacity-90"
            >
              후보 상세
              <ExternalLink className="h-3 w-3" aria-hidden />
            </Link>
          ) : (
            <span className="text-[11px] italic text-slate-400">
              상세 페이지 미제공 ({TARGET_LABEL[targetType]})
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

function SeedThumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label="시드 이미지 (불러오기 실패)"
      >
        <ImageOff className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    <Image
      src={safe}
      alt="시드 이미지"
      width={64}
      height={64}
      unoptimized
      onError={() => setFailed(true)}
      className="h-16 w-16 shrink-0 rounded-md border bg-slate-50 dark:bg-slate-800 object-cover"
    />
  );
}

function ResultThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex aspect-square w-full items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (불러오기 실패)`}
      >
        <ImageOff className="h-8 w-8" aria-hidden />
      </div>
    );
  }
  return (
    <div className="relative aspect-square w-full bg-slate-50 dark:bg-slate-800">
      <Image
        src={safe}
        alt={alt}
        fill
        unoptimized
        onError={() => setFailed(true)}
        sizes="(max-width: 768px) 50vw, 25vw"
        className="object-cover"
      />
    </div>
  );
}
