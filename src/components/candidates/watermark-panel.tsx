'use client';

/**
 * Watermark Panel — R19-4 (김하은, 이준혁 R18-4 BE 후속).
 *
 * 후보 상세 페이지 이미지 갤러리 옆 패널 — 감지 결과 요약 + 재검사 버튼.
 *
 * 구성:
 *   1. 요약 카드 — total/detected/ratio (감지 비율 색상 분기).
 *   2. 활성 이미지 워터마크 영역 목록 (4개 까지 노출, 5+ 는 +N).
 *   3. 재검사 버튼 — APPROVER 만 노출, 활성 이미지 URL 로 POST 호출.
 *   4. 18 lock #4 안내 — 감지 시 amber 톤 ("권리 UNCLEAR 자동 강등됨").
 *
 * **데이터 흐름** (image-gallery 와 본 패널 간 좌우 분리):
 *   - 부모(candidate detail)가 activeImageUrl 을 prop 으로 전달.
 *   - 본 패널은 activeImageUrl 에 해당하는 감지 결과만 표시 (results.find(r => r.imageUrl === activeImageUrl)).
 *   - overlay 자체는 ImageGallery 가 직접 렌더 (이미지 위 절대 위치).
 *
 * Tailwind 표준 클래스만 사용.
 */
import { useState } from 'react';
import { ShieldAlert, ShieldCheck, ScanSearch, Loader2 } from 'lucide-react';
import { useWatermarkDetect, useWatermarkDetections } from '@/hooks/use-watermark-detect';
import { toErrorMessage } from '@/lib/error-message';
import { Tooltip } from '@/components/ui/tooltip';
import type { WatermarkDetectionRegion, WatermarkDetectionResult } from '@/types';

interface Props {
  candidateId: string;
  /** 현재 활성(메인) 이미지 URL — 재검사 + 영역 목록 표시 대상. */
  activeImageUrl: string | undefined;
  /** APPROVER 여부 — 재검사 버튼 가시 가드. */
  canApprove: boolean;
}

export function WatermarkPanel({ candidateId, activeImageUrl, canApprove }: Props) {
  const listQuery = useWatermarkDetections(candidateId);
  const detect = useWatermarkDetect();
  const [toast, setToast] = useState<string | null>(null);

  if (listQuery.isLoading) {
    return (
      <section className="rounded-lg border bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          워터마크 감지 결과 조회 중…
        </div>
      </section>
    );
  }

  if (listQuery.isError) {
    return (
      <section className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          워터마크 감지 결과를 불러오지 못했습니다 — BE 라우트 미도래 가능. (R18-4 이준혁 후속)
        </p>
      </section>
    );
  }

  const data = listQuery.data;
  const summary = data?.summary ?? { total: 0, detected: 0, ratio: 0 };
  const activeResult: WatermarkDetectionResult | undefined =
    activeImageUrl !== undefined
      ? data?.results.find((r) => r.imageUrl === activeImageUrl)
      : undefined;
  const ratioPercent = Math.round(summary.ratio * 100);

  const onRecheck = () => {
    if (!activeImageUrl) return;
    detect.mutate(
      { imageUrl: activeImageUrl, candidateId },
      {
        onSuccess: (res) => {
          setToast(
            res.hasWatermark
              ? `워터마크 감지됨 (신뢰도 ${Math.round(res.confidence * 100)}%) — 권리 UNCLEAR 자동 강등`
              : `워터마크 미감지 (신뢰도 ${Math.round(res.confidence * 100)}%)`,
          );
          window.setTimeout(() => setToast(null), 5000);
        },
      },
    );
  };

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-4"
      aria-label="워터마크 감지 결과"
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">워터마크 감지</h3>
        {canApprove && activeImageUrl && (
          <button
            type="button"
            onClick={onRecheck}
            disabled={detect.isPending}
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="현재 이미지 워터마크 재검사"
          >
            {detect.isPending ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                재검사 중…
              </>
            ) : (
              <>
                <ScanSearch className="h-3 w-3" aria-hidden />
                재검사
              </>
            )}
          </button>
        )}
      </header>

      {/* 요약 */}
      <SummaryCard
        total={summary.total}
        detected={summary.detected}
        ratioPercent={ratioPercent}
      />

      {/* 활성 이미지 결과 */}
      {activeResult ? (
        <ActiveImageResult result={activeResult} />
      ) : (
        <p className="mt-3 text-xs text-slate-400">
          {activeImageUrl
            ? '현재 이미지는 아직 워터마크 검사를 받지 않았습니다.'
            : '활성 이미지가 없습니다.'}
        </p>
      )}

      {/* 18 lock #4 안내 — 감지된 경우 */}
      {summary.detected > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-700" aria-hidden />
          <div>
            <p className="font-medium text-amber-900">권리 자동 강등됨</p>
            <p className="mt-0.5 leading-relaxed">
              이미지 권리가 UNCLEAR 로 자동 강등되었습니다. 권리 검수 큐에서 증빙 첨부 후 클리어
              가능합니다. (18 lock #4)
            </p>
          </div>
        </div>
      )}

      {/* 재검사 토스트 + 에러 */}
      {toast && (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 rounded-md bg-slate-100 dark:bg-slate-700 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
        >
          {toast}
        </p>
      )}
      {detect.error && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700"
        >
          {toErrorMessage(detect.error)}
        </p>
      )}
    </section>
  );
}

// ─── 하위 컴포넌트 ───────────────────────────────────────────────────────────

function SummaryCard({
  total,
  detected,
  ratioPercent,
}: {
  total: number;
  detected: number;
  ratioPercent: number;
}) {
  // 감지 비율 임계 색상:
  //   - 0건 (감지 0%) : emerald (안전).
  //   - 1~30%        : amber (주의).
  //   - 31%+         : red (다수 감지).
  const ratioColor =
    detected === 0
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : ratioPercent <= 30
        ? 'text-amber-800 bg-amber-50 border-amber-200'
        : 'text-red-700 bg-red-50 border-red-200';

  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <Metric label="검사 이미지" value={String(total)} tone="neutral" />
      <Metric label="감지됨" value={String(detected)} tone={detected > 0 ? 'danger' : 'neutral'} />
      <div className={`rounded-md border px-2 py-1.5 ${ratioColor}`}>
        <dt className="text-[10px] uppercase tracking-wide">감지율</dt>
        <dd className="tabular-nums text-xs font-semibold">{ratioPercent}%</dd>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'neutral' | 'danger';
}) {
  const toneClass =
    tone === 'danger'
      ? 'border-red-200 bg-red-50 text-red-700'
      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200';
  return (
    <div className={`rounded-md border px-2 py-1.5 ${toneClass}`}>
      <dt className="text-[10px] uppercase tracking-wide">{label}</dt>
      <dd className="tabular-nums text-xs font-semibold">{value}</dd>
    </div>
  );
}

function ActiveImageResult({ result }: { result: WatermarkDetectionResult }) {
  const confidencePercent = Math.round(result.confidence * 100);
  // 신뢰도 임계: 70%+ 신뢰 가능 / 30~69% 운영자 재확인 / <30% 노이즈.
  const confidenceTone =
    confidencePercent >= 70
      ? 'text-emerald-700'
      : confidencePercent >= 30
        ? 'text-amber-700'
        : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="mt-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-700 dark:text-slate-200">현재 이미지 결과</p>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            result.hasWatermark
              ? 'border-red-300 bg-red-50 text-red-700'
              : 'border-emerald-300 bg-emerald-50 text-emerald-700'
          }`}
        >
          {result.hasWatermark ? (
            <>
              <ShieldAlert className="h-3 w-3" aria-hidden />
              감지됨
            </>
          ) : (
            <>
              <ShieldCheck className="h-3 w-3" aria-hidden />
              안전
            </>
          )}
        </span>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded bg-white dark:bg-slate-900 px-2 py-1">
          <dt className="text-slate-500 dark:text-slate-400">신뢰도</dt>
          <dd className={`font-semibold ${confidenceTone}`}>{confidencePercent}%</dd>
        </div>
        <div className="rounded bg-white dark:bg-slate-900 px-2 py-1">
          <dt className="text-slate-500 dark:text-slate-400">모델</dt>
          <dd className="break-words font-mono text-slate-700 dark:text-slate-200">{result.model}</dd>
        </div>
      </dl>

      {result.hasWatermark && result.detectedRegions.length > 0 && (
        <RegionList regions={result.detectedRegions} />
      )}
    </div>
  );
}

const MAX_VISIBLE_REGIONS = 4;

function RegionList({ regions }: { regions: WatermarkDetectionRegion[] }) {
  const visible = regions.slice(0, MAX_VISIBLE_REGIONS);
  const overflow = regions.length - visible.length;

  return (
    <div className="mt-2 border-t pt-2">
      <p className="mb-1 text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
        감지 영역 {regions.length}건
      </p>
      <ul className="space-y-1">
        {visible.map((region, idx) => (
          <li key={idx} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span
                className={`inline-block h-2 w-2 rounded-sm ${
                  region.type === 'TEXT'
                    ? 'bg-red-500'
                    : region.type === 'LOGO'
                      ? 'bg-orange-500'
                      : region.type === 'STAMP'
                        ? 'bg-purple-500'
                        : 'bg-slate-500'
                }`}
                aria-hidden
              />
              <span className="text-slate-700 dark:text-slate-200">{labelForType(region.type)}</span>
            </span>
            {region.text && (
              <Tooltip content={region.text}>
                <span
                  tabIndex={0}
                  className="ml-2 inline-flex min-h-11 max-w-[140px] items-center truncate text-slate-500 dark:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {region.text}
                </span>
              </Tooltip>
            )}
          </li>
        ))}
        {overflow > 0 && (
          <li className="text-[10px] text-slate-400">… 외 {overflow}건</li>
        )}
      </ul>
    </div>
  );
}

function labelForType(type: string): string {
  switch (type) {
    case 'TEXT':
      return '텍스트';
    case 'LOGO':
      return '로고';
    case 'STAMP':
      return '직인';
    default:
      return '기타';
  }
}
