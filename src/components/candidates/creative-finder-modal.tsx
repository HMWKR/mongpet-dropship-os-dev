'use client';

/**
 * CreativeFinderModal — AI 크리에이티브 추천 모달 (R24-1 NEW-9, 김하은).
 *
 * BE 송민호 R23-3 `POST /api/admin/creative-finder/recommend` 와 1:1.
 *
 * 워크플로우:
 *   1) 후보 상세 페이지 "AI 크리에이티브 추천" 버튼 → 본 모달 진입.
 *   2) 자동으로 useCreativeFinderRecommend.mutate({ candidateId }) 호출 (mount 시).
 *   3) 응답 표시:
 *      - matchedAds (최대 5건) — 썸네일 + 채널 배지 + similarity + aiScore
 *      - suggestedCopy — 복사 버튼 (navigator.clipboard)
 *      - suggestedHashtags — 칩 (개별 클릭 시 클립보드)
 *      - rationale — 추천 근거 안내
 *   4) "Creative Brief 영감으로 매핑" 버튼 — 매핑할 광고 선택 후 inspire 호출 (R13-2 통합).
 *
 * 권한 가드:
 *   - 본 모달 진입 자체가 OPERATOR 이상 (호출 측 페이지가 가드).
 *   - inspire 매핑도 OPERATOR 이상 (BE 정합).
 *
 * 접근성 (InspireModal 패턴 정합):
 *   - role="dialog" aria-modal="true" + ESC 닫기 + body scroll lock.
 *   - 첫 진입 시 close 버튼 focus (textarea 가 없음).
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { safeImageSrc } from '@/lib/url';
import {
  AlertCircle,
  Check,
  Copy,
  Hash,
  ImageOff,
  Loader2,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { useCreativeFinderRecommend } from '@/hooks/use-creative-finder';
import { useInspireAd } from '@/hooks/use-ads-spy';
import { toErrorMessage } from '@/lib/error-message';
import { Tooltip } from '@/components/ui/tooltip';
import type { AdChannel, CreativeFinderMatchedAd } from '@/types';

interface Props {
  /** 추천 대상 후보 ID (UUID). */
  candidateId: string;
  /** 모달 닫기. */
  onClose: () => void;
  /** 매핑 성공 콜백 (토스트 등). */
  onInspireSuccess?: (advertiserName: string) => void;
}

const CHANNEL_BADGE_TONE: Record<AdChannel, string> = {
  FACEBOOK: 'bg-blue-50 text-blue-700 border border-blue-200',
  INSTAGRAM: 'bg-pink-50 text-pink-700 border border-pink-200',
  THREADS: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600',
  TIKTOK: 'bg-slate-900 text-white border border-slate-900',
  PINTEREST: 'bg-red-50 text-red-700 border border-red-200',
};

export function CreativeFinderModal({
  candidateId,
  onClose,
  onInspireSuccess,
}: Props) {
  const recommend = useCreativeFinderRecommend();
  const inspire = useInspireAd();

  // 영감 매핑 — 운영자가 매핑할 광고 1건 선택 후 mutation 호출.
  // (매핑 대상은 candidate — 현 후보 상세 페이지에서 진입이라 candidate ID 고정.)
  const [inspiringAdId, setInspiringAdId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');
  const [copiedHashtag, setCopiedHashtag] = useState<string | null>(null);

  // mount 시 자동 호출 — 모달 진입 = 추천 의도 (운영자가 추가 액션 0).
  useEffect(() => {
    if (recommend.isIdle && !recommend.isSuccess && !recommend.isError) {
      recommend.mutate({ candidateId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 마운트 1회만
  }, [candidateId]);

  // ESC 닫기 + body scroll lock (InspireModal 패턴 정합)
  useEffect(() => {
    const isBusy = recommend.isPending || inspire.isPending;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, recommend.isPending, inspire.isPending]);

  const handleCopyCopy = async () => {
    const copy = recommend.data?.suggestedCopy;
    if (!copy) return;
    try {
      await navigator.clipboard.writeText(copy);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      // clipboard 미지원/거부 시 무시 — 사용자가 직접 선택 복사 가능
    }
  };

  const handleCopyHashtag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      setCopiedHashtag(tag);
      window.setTimeout(() => setCopiedHashtag(null), 1500);
    } catch {
      // 무시
    }
  };

  const handleInspire = (ad: CreativeFinderMatchedAd) => {
    setInspiringAdId(ad.adSnapshotId);
    inspire.mutate(
      {
        adSnapshotId: ad.adSnapshotId,
        body: {
          targetType: 'candidate',
          targetId: candidateId,
          reason: `AI Creative Finder 추천 (similarity ${ad.similarity.toFixed(3)}, aiScore ${ad.aiScore})`,
          similarity: ad.similarity,
        },
      },
      {
        onSuccess: () => {
          onInspireSuccess?.(ad.advertiserName ?? ad.source);
          setInspiringAdId(null);
        },
        onError: () => {
          setInspiringAdId(null);
        },
      },
    );
  };

  const headingId = 'creative-finder-modal-heading';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        {/* 헤더 */}
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" aria-hidden />
            <div>
              <h3 id={headingId} className="text-base font-semibold text-slate-800 dark:text-slate-100">
                AI 크리에이티브 추천
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                매칭된 광고 + AI 추천 카피/해시태그 — Creative Brief 영감 단계.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={recommend.isPending || inspire.isPending}
            aria-label="모달 닫기"
            className="min-h-11 min-w-11 rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 disabled:cursor-not-allowed"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* 본문 (스크롤) */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {recommend.isPending ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400"
            >
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
              <span>AI 매칭 및 추천 생성 중…</span>
            </div>
          ) : recommend.isError ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-md border border-red-200 bg-red-50 p-6 text-sm text-red-700"
            >
              <AlertCircle className="h-5 w-5" aria-hidden />
              <p className="font-medium">추천을 가져올 수 없습니다.</p>
              <p className="text-xs text-red-600">{toErrorMessage(recommend.error)}</p>
              <button
                type="button"
                onClick={() => recommend.mutate({ candidateId })}
                className="min-h-11 rounded-md border border-red-300 bg-white dark:bg-slate-900 px-3 py-1 text-xs text-red-700 hover:bg-red-100"
              >
                재시도
              </button>
            </div>
          ) : recommend.isSuccess && recommend.data ? (
            <div className="space-y-5">
              {/* 매칭 광고 */}
              <section aria-label="매칭된 광고">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    매칭된 광고 {recommend.data.matchedAds.length}건
                  </h4>
                  {recommend.data.matchedAds.length === 0 && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      현재 워크스페이스에 매칭 가능한 광고가 없습니다.
                    </span>
                  )}
                </div>
                {recommend.data.matchedAds.length > 0 ? (
                  <ul className="grid gap-3 sm:grid-cols-2" role="list">
                    {recommend.data.matchedAds.map((ad) => (
                      <li
                        key={ad.adSnapshotId}
                        className="overflow-hidden rounded-lg border bg-white dark:bg-slate-900 shadow-sm"
                      >
                        <div className="relative">
                          <ModalAdThumbnail
                            src={ad.imageUrl}
                            alt={`${ad.advertiserName ?? ad.source} 광고`}
                          />
                          <span
                            className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${CHANNEL_BADGE_TONE[ad.source]}`}
                          >
                            {ad.source}
                          </span>
                        </div>
                        <div className="space-y-2 p-3">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {ad.advertiserName ?? '광고주명 없음'}
                          </p>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                            {ad.copy || '카피 정보 없음'}
                          </p>
                          {/* similarity + aiScore 메트릭 */}
                          <div className="flex items-center gap-2 text-[10px]">
                            <Tooltip content={`후보 ↔ 광고 유사도 ${ad.similarity.toFixed(3)}`}>
                              <span
                                tabIndex={0}
                                className="inline-flex min-h-11 items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              >
                                <Target className="h-3 w-3" aria-hidden />
                                유사도 {(ad.similarity * 100).toFixed(1)}%
                              </span>
                            </Tooltip>
                            <Tooltip content={`AI Success Score ${ad.aiScore}/100`}>
                              <span
                                tabIndex={0}
                                className="inline-flex min-h-11 items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-700 px-2 py-1 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              >
                                AI {ad.aiScore}
                              </span>
                            </Tooltip>
                          </div>
                          {/* 영감 매핑 버튼 */}
                          <button
                            type="button"
                            onClick={() => handleInspire(ad)}
                            disabled={inspire.isPending}
                            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-primary bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
                            aria-label={`이 광고를 Creative Brief 영감으로 매핑`}
                          >
                            {inspiringAdId === ad.adSnapshotId &&
                            inspire.isPending ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                                매핑 중…
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-3 w-3" aria-hidden />
                                Creative Brief 영감으로 매핑
                              </>
                            )}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>

              {/* AI 추천 카피 */}
              <section aria-label="AI 추천 카피">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-200">AI 추천 카피</h4>
                  <button
                    type="button"
                    onClick={handleCopyCopy}
                    className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    aria-label="추천 카피를 클립보드에 복사"
                  >
                    {copyState === 'copied' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" aria-hidden />
                        복사됨
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden />
                        복사
                      </>
                    )}
                  </button>
                </div>
                <p className="rounded-md border border-primary/20 bg-primary/5 p-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                  {recommend.data.suggestedCopy}
                </p>
              </section>

              {/* 추천 해시태그 */}
              <section aria-label="추천 해시태그">
                <h4 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  추천 해시태그
                </h4>
                {recommend.data.suggestedHashtags.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5" role="list">
                    {recommend.data.suggestedHashtags.map((tag) => {
                      const isCopied = copiedHashtag === tag;
                      return (
                        <li key={tag}>
                          <button
                            type="button"
                            onClick={() => void handleCopyHashtag(tag)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              isCopied
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                            aria-label={`해시태그 ${tag} 복사`}
                            title="클릭하여 복사"
                          >
                            {isCopied ? (
                              <Check className="h-3 w-3" aria-hidden />
                            ) : (
                              <Hash className="h-3 w-3 text-slate-400" aria-hidden />
                            )}
                            {tag.startsWith('#') ? tag.slice(1) : tag}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">추천 해시태그가 없습니다.</p>
                )}
              </section>

              {/* 추천 근거 */}
              <section aria-label="추천 근거">
                <h4 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  추천 근거 (Rationale)
                </h4>
                <p className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {recommend.data.rationale}
                </p>
              </section>

              {/* inspire 에러 — 매핑 시도 후 실패 */}
              {inspire.error && (
                <p
                  role="alert"
                  className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  영감 매핑 실패: {toErrorMessage(inspire.error)}
                </p>
              )}
            </div>
          ) : null}
        </div>

        {/* 푸터 */}
        <div className="border-t px-5 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              * 현 단계는 mock 어댑터 — 실 LLM(OpenAI/Claude) 어댑터는 별 PR 의제.
            </p>
            <button
              type="button"
              onClick={onClose}
              disabled={recommend.isPending || inspire.isPending}
              className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 외부 호스트 이미지 — next/image 도메인 화이트리스트 회피, onError fallback.
 * AdsSpyPage 의 AdThumbnail 과 동일 패턴.
 */
function ModalAdThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex aspect-video w-full items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (이미지 없음)`}
      >
        <ImageOff className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    <div className="relative aspect-video w-full bg-slate-50 dark:bg-slate-800">
      <Image
        src={safe}
        alt={alt}
        fill
        unoptimized
        onError={() => setFailed(true)}
        sizes="(max-width: 768px) 100vw, 50vw"
        className="object-cover"
      />
    </div>
  );
}
