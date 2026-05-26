'use client';

/**
 * Ads Spy 광고 상세 — R24-1 NEW-11 (김하은, 송민호 R23-3 BE 와 1:1).
 *
 * 워크플로우:
 *   1) /ads-spy 카드에서 "상세 보기" 클릭 → 본 페이지 (URL ?id).
 *   2) 광고 메타 (채널/광고주/카피/이미지/메트릭/AI Score) 표시.
 *   3) Engagement Velocity 시계열 차트 (자체 SVG, 30일 default, 7/30/90 토글).
 *   4) "Creative Brief 영감으로 추가" 액션 → InspireModal (기존 R13-2 통합).
 *   5) 외부 랜딩 페이지 새 탭 이동.
 *
 * 권한 가드 (BE 정합):
 *   - OPERATOR 이상 (일상 영감 탐색 + 트렌드 모니터링).
 *   - VIEWER 진입 시 안내 + 대시보드 링크.
 *
 * 데이터 fetch 전략:
 *   - 광고 메타: BE 가 단건 GET /:id 미제공 → useExternalAdById 가 list 캐시 우선 + fallback list.
 *   - 시계열  : GET /api/admin/ads-spy/:id/engagement-history?days=N (송민호 R23-3 NEW-11).
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  ImageOff,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useExternalAdById } from '@/hooks/use-ads-spy';
import { canOperate } from '@/lib/auth';
import { safeExternalHref, safeImageSrc } from '@/lib/url';
import Image from 'next/image';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorView, LoadingView } from '@/components/ui/status-views';
import { AdScoreGauge } from '@/components/ads-spy/ad-score-gauge';
import { InspireModal } from '@/components/ads-spy/inspire-modal';
import { EngagementHistoryChart } from '@/components/ads-spy/engagement-history-chart';
import type { AdChannel } from '@/types';

const CHANNEL_BADGE_TONE: Record<AdChannel, string> = {
  FACEBOOK: 'bg-blue-50 text-blue-700 border border-blue-200',
  INSTAGRAM: 'bg-pink-50 text-pink-700 border border-pink-200',
  THREADS: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600',
  TIKTOK: 'bg-slate-900 text-white border border-slate-900',
  PINTEREST: 'bg-red-50 text-red-700 border border-red-200',
};

export default function AdsSpyDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const { data: me, isLoading: meLoading } = useMe();
  const canEnter = canOperate(me?.role);

  const adQuery = useExternalAdById(id, { enabled: canEnter });
  const [showInspire, setShowInspire] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // 권한 가드 — OPERATOR 미만 진입 시 안내
  if (!meLoading && !canEnter) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Ads Spy 상세"
          description="외부 광고 상세 — 영감 매핑 + Engagement Velocity 시계열."
        />
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">권한이 필요합니다</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              Ads Spy 상세는 OPERATOR 이상의 권한이 필요합니다.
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

  if (meLoading || adQuery.isLoading) return <LoadingView />;
  if (adQuery.isError) {
    return <ErrorView error={adQuery.error} onRetry={() => void adQuery.refetch()} />;
  }
  const ad = adQuery.data;
  if (!ad) {
    return (
      <div className="space-y-6">
        <PageHeader title="광고를 찾을 수 없습니다" />
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">광고 메타가 없습니다.</p>
          <p className="mt-1 text-xs text-amber-800">
            ID 가 잘못되었거나 페이지네이션 범위 밖일 수 있습니다. 목록에서 다시 진입해 주세요.
          </p>
          <Link
            href="/ads-spy"
            className="mt-3 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-amber-900 hover:underline"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden />
            Ads Spy 목록으로
          </Link>
        </div>
      </div>
    );
  }

  const { payload, metrics, source, advertiserName, aiScore, isActive } = ad;

  return (
    <div className="space-y-6">
      {/* 뒤로 가기 */}
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex min-h-11 items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        aria-label="이전 페이지로 돌아가기"
      >
        <ArrowLeft className="h-3 w-3" aria-hidden />
        뒤로
      </button>

      <PageHeader
        title={advertiserName ?? '광고주명 없음'}
        description={`${source} 광고 상세 — Engagement Velocity 시계열 + 영감 매핑.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${CHANNEL_BADGE_TONE[source]}`}
            >
              {source}
            </span>
            {metrics.isNewEntry && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                <Sparkles className="h-3 w-3" aria-hidden />
                NEW
              </span>
            )}
            {!isActive && (
              <span className="rounded bg-slate-700 px-2 py-0.5 text-[10px] font-medium text-white">
                비활성
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowInspire(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
              aria-label="이 광고를 영감으로 매핑"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              영감으로 매핑
            </button>
          </div>
        }
      />

      {/* 토스트 */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {toast}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 좌측 (2열 spans) — 이미지 + 시계열 */}
        <div className="space-y-6 lg:col-span-2">
          {/* 광고 이미지 + 카피 */}
          <section
            className="overflow-hidden rounded-lg border bg-white dark:bg-slate-900 shadow-sm"
            aria-label="광고 이미지 및 카피"
          >
            <AdHeroImage src={payload.imageUrl} alt={`${advertiserName} 광고 이미지`} />
            <div className="space-y-3 p-5">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">광고 카피</h3>
              <p className="whitespace-pre-line break-words rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {payload.copy || '카피 정보 없음'}
              </p>
              {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드 (javascript:/data: 차단). */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(() => {
                  const safe = safeExternalHref(payload.landingUrl);
                  return safe ? (
                    <a
                      href={safe}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      랜딩 페이지 열기
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-400" title="유효하지 않은 URL">
                      랜딩 (URL 무효)
                    </span>
                  );
                })()}
                {payload.ctaText && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-primary">
                    CTA: {payload.ctaText}
                  </span>
                )}
                {payload.videoUrl && (() => {
                  const safeVideo = safeExternalHref(payload.videoUrl);
                  return safeVideo ? (
                    <a
                      href={safeVideo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      비디오 보기
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  ) : null;
                })()}
              </div>
            </div>
          </section>

          {/* Engagement Velocity 시계열 차트 */}
          <EngagementHistoryChart adSnapshotId={ad.id} isNewEntry={metrics.isNewEntry} />
        </div>

        {/* 우측 사이드 — 메트릭 + AI Score + 카테고리 */}
        <div className="space-y-6">
          {/* AI Success Score */}
          <section
            className="rounded-lg border bg-white dark:bg-slate-900 p-5"
            aria-label="AI Success Score"
          >
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              AI Success Score
            </h3>
            <AdScoreGauge score={aiScore} variant="detailed" />
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              velocity 30 + engagement 25 + activeDays 20 + categoryFit 15 + newEntry 10 (총 100).
            </p>
          </section>

          {/* 메트릭 표 */}
          <section
            className="rounded-lg border bg-white dark:bg-slate-900 p-5"
            aria-label="광고 메트릭"
          >
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">메트릭</h3>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <Metric
                label="참여율"
                value={
                  typeof metrics.engagementRate === 'number'
                    ? `${(metrics.engagementRate * 100).toFixed(1)}%`
                    : '—'
                }
              />
              <Metric label="활성 일수" value={`${metrics.activeDays}일`} />
              <Metric
                label="Velocity Score"
                value={metrics.velocityScore.toFixed(2)}
                tone={metrics.velocityScore >= 0.7 ? 'positive' : undefined}
              />
              <Metric
                label="추정 노출"
                value={
                  typeof metrics.impressionsEstimate === 'number'
                    ? metrics.impressionsEstimate.toLocaleString('ko-KR')
                    : '—'
                }
              />
            </dl>
          </section>

          {/* 카테고리 */}
          {ad.categoryPath.length > 0 && (
            <section
              className="rounded-lg border bg-white dark:bg-slate-900 p-5"
              aria-label="카테고리 경로"
            >
              <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">카테고리</h3>
              <ul className="flex flex-wrap gap-1.5">
                {ad.categoryPath.map((cat, i) => (
                  <li
                    key={`${cat}-${i}`}
                    className="rounded-md bg-slate-100 dark:bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
                  >
                    {cat}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 추적 메타 */}
          <section
            className="rounded-lg border bg-white dark:bg-slate-900 p-5"
            aria-label="추적 메타"
          >
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">추적</h3>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between border-b border-slate-100 py-1">
                <dt className="text-slate-500 dark:text-slate-400">최초 발견</dt>
                <dd className="font-medium text-slate-700 dark:text-slate-200">
                  {formatDate(ad.firstSeenAt)}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 py-1">
                <dt className="text-slate-500 dark:text-slate-400">최근 발견</dt>
                <dd className="font-medium text-slate-700 dark:text-slate-200">
                  {formatDate(ad.lastSeenAt)}
                </dd>
              </div>
              <div className="flex justify-between py-1">
                <dt className="text-slate-500 dark:text-slate-400">외부 광고 ID</dt>
                <dd className="break-all font-mono text-[10px] text-slate-600 dark:text-slate-300">
                  {ad.externalAdId}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* 영감 매핑 모달 */}
      {showInspire && (
        <InspireModal
          ad={ad}
          onClose={() => setShowInspire(false)}
          onSuccess={() => {
            setToast(`영감 매핑 완료: ${advertiserName ?? source}`);
            window.setTimeout(() => setToast(null), 4000);
          }}
        />
      )}
    </div>
  );
}

// ─── 헬퍼 컴포넌트 ───────────────────────────────────────────────────────────

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'positive';
}) {
  return (
    <div className="rounded-md bg-slate-50 dark:bg-slate-800 px-2 py-1.5">
      <dt className="text-[10px] uppercase text-slate-500 dark:text-slate-400">{label}</dt>
      <dd
        className={`tabular-nums text-xs font-semibold ${
          tone === 'positive' ? 'text-emerald-700' : 'text-slate-800 dark:text-slate-100'
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/** ISO date → 'YYYY-MM-DD HH:MM' 한국식. */
function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${mo}-${da} ${hh}:${mm}`;
  } catch {
    return iso.slice(0, 16);
  }
}

/** Hero 이미지 — 큰 광고 이미지, onError fallback. */
function AdHeroImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex aspect-video w-full items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (이미지 없음)`}
      >
        <ImageOff className="h-10 w-10" aria-hidden />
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
        sizes="(max-width: 768px) 100vw, 60vw"
        priority
        className="object-cover"
      />
    </div>
  );
}
