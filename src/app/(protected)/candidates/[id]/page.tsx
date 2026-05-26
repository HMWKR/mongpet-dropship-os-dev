'use client';

/**
 * 후보 상세 — 상품/가격/컴플라이언스 + 기회점수·리스크 시각화 + 결정 액션.
 *
 * 결정 버튼(approve/hold/reject/watchlist)은 OWNER/ADMIN/OPERATOR 만 활성(VIEWER 비활성).
 *
 * 2026-05-24 확장 (이서현, "진짜 실제 상품을 검증해야" 사용자 요구):
 *   1) 이미지 갤러리 — 메인 이미지 + 썸네일 (클릭 시 메인 교체). 이미지 0 시 placeholder.
 *   2) 원본 도매 상세페이지 외부 링크 — target=_blank + rel=noopener noreferrer (Reverse Tabnabbing 차단).
 *   3) 이미지/카피 권리 메타 배지 — 18 lock #4 (권리 불명확 SKU 광고 금지) 시각화.
 *      UNCLEAR/UNKNOWN 시 amber 정책 패널 + "광고 게시 전 권리 확인 필요" 명시.
 *
 * BE 컨트랙트 (송민호 병행 작업):
 *   - product.imageUrls: string[]          — 메인+상세 통합 (legacy `images.{mainImageUrl,detailImageUrls}` 도 fallback)
 *   - product.sourceUrl: string            — 원본 상세페이지 URL
 *   - product.imageRightsStatus            — 'CLEAR' | 'UNCLEAR' | 'UNKNOWN' (미제공 시 UNKNOWN 가정)
 *
 * 외부 호스트 이미지는 next/image 도메인 화이트리스트 의제와 분리 — `<img onError fallback>` 패턴
 * (`components/creative/creative-content-preview.tsx` 와 동일) 으로 보안 표면 0 + 회귀 0.
 */
import Link from 'next/link';
import Image from 'next/image';
import { safeImageSrc } from '@/lib/url';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  Database,
  ExternalLink,
  ImageOff,
  Loader2,
  Search as SearchIcon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
// R29 Phase 2.4 (이서현 fe-lead, 2026-05-24) — 신규 라이브러리 3종:
//   - react-markdown + rehype-sanitize: product.description markdown 렌더 (XSS 보호)
//   - @radix-ui/react-dialog: 이미지 확대 modal (접근성 표준 — focus trap / Esc / overlay)
//   - sonner: ChannelVariantsEditor 저장 성공 toast
// CR-fix W4-5 (정하린) — react-markdown + rehype-sanitize 는 gzip ~60-80KB 의 무거운 의존성.
//   product.description 이 존재하는 후보에서만 렌더 → next/dynamic 분리로 초기 페인트 페이로드 감소.
//   ssr: true 유지 (description 은 SEO/SR 인덱싱 영역 가능성, RSC streaming 보존).
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';

const ReactMarkdown = dynamic(() => import('react-markdown'), {
  ssr: true,
  loading: () => <div className="h-24 animate-pulse rounded bg-slate-50 dark:bg-slate-800" />,
});
// rehypeSanitize 는 plugin 객체라 dynamic 직접 분리 불가 — ReactMarkdown 과 함께 dynamic chunk 에 포함되어 자연스럽게 lazy.
//   사용 측에서 정적 import 유지 (plugin reference 만 전달).
import rehypeSanitize from 'rehype-sanitize';
import { useMe } from '@/hooks/use-auth';
import { useCandidate, useCandidateDecision, useCandidateWatchlist } from '@/hooks/use-candidates';
import { useIndexCandidate } from '@/hooks/use-image-search';
import { canDecideCandidate, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { safeExternalHref } from '@/lib/url';
// CR-fix W4-1 (frontend-review 2026-05-26, 정하린 + 이서현):
//   /candidates/[id] 가 13+ 무거운 컴포넌트를 정적 import → initial JS 비대화.
//   조건부/모달성 컴포넌트는 next/dynamic 으로 lazy 분리 (ssr: false — 모달은 client 한정).
//   효과 [추정 → Lighthouse 측정 후 승급]:
//     - LCP -400~700ms (초기 페인트 페이로드 감소).
//     - INP 향상 (모달 hydration 지연).
//
// dynamic 분리 대상 (모달성 또는 조건부):
//   - SizeChartEditor (Stage 4-4 사이즈표 편집 — 사용자 클릭 후 모달)
//   - ChannelVariantsEditor (OPERATOR+ 만, 매 후보 클릭 X)
//   - AlternativeSuppliersModal (상품군 다중 공급자만 표시)
//   - CreativeFinderModal (사용자 명시 클릭)
//   - WatermarkPanel / WatermarkOverlay (조건부 — 워터마크 감지 시만)
//
// 정적 유지 (초기 페인트 영역):
//   - PageHeader / StatusBadge / ErrorView / LoadingView (모든 페이지 사용)
//   - MarginSimulator / SeasonalityIndicator / CompetitionPriceChart / KeywordVolumeChart (above-fold)
//   - SupplierMetaPanel / SaturationGauge (above-fold)
//   - RankingHistoryChart / TagEditor / CommentThread (페이지 본문)
const SizeChartEditor = dynamic(
  () => import('@/components/candidate/size-chart-editor').then((m) => ({ default: m.SizeChartEditor })),
  { ssr: false, loading: () => <div className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-700" /> },
);
const ChannelVariantsEditor = dynamic(
  () => import('@/components/candidates/channel-variants-editor').then((m) => ({ default: m.ChannelVariantsEditor })),
  { ssr: false, loading: () => <div className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-700" /> },
);
const AlternativeSuppliersModal = dynamic(
  () => import('@/components/candidates/alternative-suppliers-modal').then((m) => ({ default: m.AlternativeSuppliersModal })),
  { ssr: false },
);
const CreativeFinderModal = dynamic(
  () => import('@/components/candidates/creative-finder-modal').then((m) => ({ default: m.CreativeFinderModal })),
  { ssr: false },
);
const WatermarkPanel = dynamic(
  () => import('@/components/candidates/watermark-panel').then((m) => ({ default: m.WatermarkPanel })),
  { ssr: false, loading: () => <div className="h-20 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-700" /> },
);
const WatermarkOverlay = dynamic(
  () => import('@/components/candidates/watermark-overlay').then((m) => ({ default: m.WatermarkOverlay })),
  { ssr: false },
);
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorView, LoadingView } from '@/components/ui/status-views';
import { MarginSimulator } from '@/components/candidates/margin-simulator';
import { SeasonalityIndicator } from '@/components/candidates/seasonality-indicator';
import { CompetitionPriceChart } from '@/components/candidates/competition-price-chart';
import { KeywordVolumeChart } from '@/components/candidates/keyword-volume-chart';
import { SupplierMetaPanel } from '@/components/candidates/supplier-meta-panel';
import { SaturationGauge } from '@/components/candidates/saturation-gauge';
import { RankingHistoryChart } from '@/components/candidates/ranking-history-chart';
import { TagEditor } from '@/components/candidates/tag-editor';
import { CommentThread } from '@/components/candidates/comment-thread';
import { useWatermarkDetections } from '@/hooks/use-watermark-detect';
import { canApproveCreative } from '@/lib/auth';
import type { CandidateProduct, ImageRightsStatus } from '@/types';

export default function CandidateDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { data: user } = useMe();
  const { data: candidate, isLoading, isError, error, refetch } = useCandidate(id);
  const decision = useCandidateDecision(id);
  const watchlist = useCandidateWatchlist(id);
  const [reason, setReason] = useState('');
  // R15-1 NEW-2 — 다른 도매처 비교 모달
  const [showAltSuppliers, setShowAltSuppliers] = useState(false);
  // R24-1 NEW-9 — AI Creative Finder 모달 (송민호 R23-3 BE 와 통합).
  const [showCreativeFinder, setShowCreativeFinder] = useState(false);
  const [creativeFinderToast, setCreativeFinderToast] = useState<string | null>(null);
  // R29 Phase 2.4 — 이미지 확대 modal (Radix Dialog) state. null=닫힘, URL=확대 표시.
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const canDecide = canDecideCandidate(user?.role);
  const canSearch = canOperate(user?.role);
  const canApprove = canApproveCreative(user?.role);
  const busy = decision.isPending || watchlist.isPending;
  const actionError = decision.error ?? watchlist.error;

  // R14 NEW-7 — 이미지 검색 인덱싱 (image-search 페이지 진입 전 사전 작업)
  const indexCandidate = useIndexCandidate();

  // R19-4 — 활성(메인) 이미지 URL 을 상위 state 로 lift — ImageGallery 와 WatermarkPanel/Overlay 가
  // 같은 메인 이미지를 공유. 두 컴포넌트 모두 같은 activeImageUrl 의존 → 다른 이미지 선택 시 둘 다 동기.
  const [activeImageUrl, setActiveImageUrl] = useState<string | undefined>(undefined);

  // R19-4 — 활성 이미지의 워터마크 감지 영역 (overlay 표시용).
  // useWatermarkDetections 는 candidateId 의 모든 감지 결과를 한 번 fetch — 메인 이미지 변경 시
  // 다시 fetch 0 (results.find 만).
  const watermarkQuery = useWatermarkDetections(id, { enabled: Boolean(id) });

  if (isLoading) return <LoadingView />;
  if (isError) return <ErrorView error={error} onRetry={() => void refetch()} />;
  if (!candidate) return <ErrorView error={new Error('후보를 찾을 수 없습니다.')} />;

  const { product, pricing, compliance, score } = candidate;

  // R19-4 — 활성 이미지의 워터마크 감지 영역 추출.
  const activeWatermarkResult = activeImageUrl
    ? watermarkQuery.data?.results.find((r) => r.imageUrl === activeImageUrl)
    : undefined;
  const activeRegions =
    activeWatermarkResult?.hasWatermark && activeWatermarkResult.detectedRegions
      ? activeWatermarkResult.detectedRegions
      : [];
  // R15-1 결함 해소 (CANDIDATES-DETAIL-PAGEERROR-SLICE) — BE 응답에서 risks/trends/marketMatches 가
  // undefined 로 도래하는 race(특히 마이그레이션 직후 / mock fixture)에서 다음과 같은 호출이
  // crash 했다:
  //   - risks.length  → TypeError: Cannot read properties of undefined (reading 'length')
  //   - trends[0]      / trends.length  → 동일
  //   - SeasonalityIndicator 가 trends.slice() 패턴 의존 (volume.slice(0,12))
  // BE 가 항상 빈 배열을 보장해야 하나, FE 도 fail-safe 로 `?? []` 정규화. 자기합리화 0:
  // "BE 가 보장하니 FE 는 안전" 회피 — 타입은 array 지만 런타임 undefined 가 도래할 수 있음.
  const risks = candidate.risks ?? [];
  const trends = candidate.trends ?? [];
  // R17-3 P2-3 — marketMatches 도 fail-safe (BE race / 빈 어댑터 응답 대비).
  const marketMatches = candidate.marketMatches ?? [];
  const rightsStatus: ImageRightsStatus = product.imageRightsStatus ?? 'UNKNOWN';
  // R14-4 NEW-2 — alternativeSuppliers / priceStats 도 fail-safe 정규화.
  const alternativeSuppliers = product.alternativeSuppliers ?? [];
  const priceStats = product.priceStats;
  // R14-4 NEW-6 — saturation 메타 (OpportunityScore.breakdown 에 영속).
  const saturationScore =
    typeof score?.breakdown?.saturationScore === 'number'
      ? score.breakdown.saturationScore
      : undefined;
  const strategy = score?.breakdown?.strategy;

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.title}
        description={product.categoryPath?.join(' / ')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* D-Z-CIG-046 fix (2026-05-26, Z-4 HIGH) — platform 배지.
                이전: candidate 상세에 어느 플랫폼인지 표시 부재 → 운영자 식별 불가.
                fix : product.platform 배지 — DOMEGGOOK amber / OWNERCLAN emerald / DOMEME blue. */}
            {product.platform && <PlatformBadge platform={product.platform} />}
            <ImageRightsBadge status={rightsStatus} />
            <StatusBadge status={candidate.status} />
            {/* R24-1 NEW-9 — AI 크리에이티브 추천 진입점. OPERATOR 이상만. */}
            {canSearch && id && (
              <button
                type="button"
                onClick={() => setShowCreativeFinder(true)}
                aria-label="AI 크리에이티브 추천 모달 열기"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                AI 크리에이티브 추천
              </button>
            )}
          </div>
        }
      />

      {/* R24-1 NEW-9 — Creative Finder 매핑 성공 토스트 */}
      {creativeFinderToast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {creativeFinderToast}
        </div>
      )}

      {/* 18 lock #4 — 권리 불명확/미확인 안내 (UNCLEAR/UNKNOWN 만 노출, CLEAR 는 침묵) */}
      {rightsStatus !== 'CLEAR' && <RightsPolicyPanel status={rightsStatus} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* 이미지 갤러리 — 메인 + 썸네일 + 유사 상품 찾기 액션 */}
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="상품 이미지 갤러리">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">상품 이미지</h3>
              {canSearch && id && (
                <ImageSearchActions
                  candidateId={id}
                  hasImages={
                    Array.isArray(product.imageUrls) && product.imageUrls.length > 0
                  }
                  indexMutation={indexCandidate}
                />
              )}
            </div>
            <ImageGallery
              product={product}
              activeImageUrl={activeImageUrl}
              onActiveImageChange={setActiveImageUrl}
              watermarkRegions={activeRegions}
              onZoom={setZoomedImageUrl}
            />
          </section>

          {/*
            R29 Phase 2.4 (이서현 fe-lead, 2026-05-24) — 상품 설명 (markdown).
            product.description 영속 시에만 렌더. react-markdown + rehype-sanitize XSS 보호.
            mock fixture / 실 어댑터 description 부재 시 미렌더 — placeholder 0 (자기합리화 회피: 빈 데이터 강조 X).
          */}
          {product.description && (
            <section className="rounded-lg border bg-white dark:bg-slate-900 p-5" aria-label="상품 설명">
              <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">상품 설명</h3>
              <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 [&_a]:text-primary [&_a]:underline [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-medium [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:rounded [&_code]:bg-slate-100 dark:bg-slate-700 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs">
                <ReactMarkdown rehypePlugins={[rehypeSanitize]}>
                  {product.description}
                </ReactMarkdown>
              </div>
            </section>
          )}

          {/* 가격 */}
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">가격 / 마진</h3>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <Row label="공급가">{pricing.supplyPrice.toLocaleString('ko-KR')}원</Row>
              <Row label="배송비">{pricing.shippingFee.toLocaleString('ko-KR')}원</Row>
              <Row label="권장 판매가">{pricing.recommendedSalePrice.toLocaleString('ko-KR')}원</Row>
              <Row label="목표 마진율">{(pricing.targetMarginRate * 100).toFixed(0)}%</Row>
            </dl>
          </section>

          {/* 마진 시뮬레이션 — R11-3 P1-3 (이서현). 채널 5종 × 마진 3시나리오 × 부가세 토글. */}
          <MarginSimulator
            pricing={{
              supplyPrice: pricing.supplyPrice,
              shippingFee: pricing.shippingFee,
              targetMarginRate: pricing.targetMarginRate,
            }}
          />

          {/* 시즌성 — R12 P1-8 (김하은). 12개월 막대 + 다음 피크 월.
              R17-3 보강: BE adapter `monthly` 형식 호환. */}
          <SeasonalityIndicator trends={trends} categoryPath={product.categoryPath} />

          {/* R17-3 P2-3 — 경쟁 가격 분포 차트 (이서현). 5 bin 히스토그램 + min/median/avg/max
              + 내 권장가 마커 + 경쟁 상품 리스트(마켓명/가격/유사도/외부링크). */}
          <CompetitionPriceChart
            matches={marketMatches}
            recommendedSalePrice={pricing.recommendedSalePrice}
          />

          {/* R17-3 P2-9 — 키워드 검색량 그래프 (이서현). 키워드별 12개월 + 모멘텀 + 시즌성 점수
              + 다음 피크 D-day 카운트다운. SeasonalityIndicator 와 차원 분리(키워드별 vs 후보별 단일). */}
          <KeywordVolumeChart trends={trends} />

          {/* R17-1 P2-10 — 순위 시계열 차트 (김하은). BE 송민호 R16-2 GET /candidates/:id/ranking-history.
              days 토글 7/30/90, 자체 SVG polyline (외부 차트 라이브러리 0).
              R18-2 결함 해소: 본 위치에 한 번만 렌더 (이전 중복 라인 202 제거). */}
          {id && <RankingHistoryChart candidateId={id} />}

          {/* 옵션 */}
          {product.options && product.options.length > 0 && (
            <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">옵션</h3>
              <div className="flex flex-wrap gap-2">
                {product.options.map((o, i) => (
                  <span key={i} className="rounded-md border bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs text-slate-600 dark:text-slate-300">
                    {[o.color, o.size].filter(Boolean).join(' / ') || `옵션 ${i + 1}`}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/*
            R29 Phase 2.4 (이서현 fe-lead, 2026-05-24) — 채널별 발행 메타 편집 (3채널 × 5축).
            OPERATOR_ROLES (canOperate) 이상만 노출. VIEWER 비노출.
            BE PATCH /api/candidates/:id/channel-variants (R29 Step 2-B-1) 와 1:1 정합.
            저장 성공 시 sonner toast — 컴포넌트 내장 '저장됨' 표시 병기.
            initial 미설정 = ChannelVariants 빈 객체 시작 (BE 응답에 channelVariants 미포함 — Phase 2.5 별 plan 의제).
          */}
          {canOperate(user?.role) && id && (
            <section aria-label="채널별 발행 메타 편집">
              <ChannelVariantsEditor
                candidateId={id}
                onSuccess={() =>
                  toast.success('채널별 발행 메타 저장됨', {
                    description: '3채널 × 5축 변형이 영속됐습니다.',
                  })
                }
              />
            </section>
          )}

          {/*
            Stage 4-4 (R30 plan, 2026-05-25, fe-lead) — 사이즈표 수동 오버라이드.
            VIEWER 도 read-only 표시 가능, 편집은 OPERATOR+ 만.
            petfit pipeline:494-499 SIZE_AXIS_INSUFFICIENT BLOCKER 근본 fix 의 운영자 입력 영역.
          */}
          {id && (
            <SizeChartEditor
              candidateId={id}
              sizeChart={product.sizeChart}
              supplierPlatform={product.platform}
              canEdit={canOperate(user?.role)}
            />
          )}

          {/* 컴플라이언스 */}
          {compliance && (
            <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">컴플라이언스</h3>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <Row label="KC 인증">{compliance.kcNumber ?? '없음'}</Row>
                <Row label="소재">{compliance.material ?? '—'}</Row>
                <Row label="제조사">{compliance.manufacturer ?? '—'}</Row>
                <Row label="원산지">{compliance.countryOfOrigin ?? '—'}</Row>
              </dl>
            </section>
          )}

          {/* R18-2 P2-16 — 댓글 스레드 (김하은). BE 송민호 후속.
              GET/POST/PATCH/DELETE /candidates/:id/comments — 본인 댓글 수정/삭제 + soft delete. */}
          {id && <CommentThread candidateId={id} />}

          {/* 리스크 */}
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">리스크 신호</h3>
            {risks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">탐지된 리스크가 없습니다.</p>
            ) : (
              <ul className="space-y-2">
                {risks.map((r) => (
                  <li key={r.id} className="flex items-start gap-2 text-sm">
                    <StatusBadge status={r.severity?.toUpperCase() === 'HIGH' ? 'FAIL' : 'WARN'} />
                    <span className="text-slate-600 dark:text-slate-300">
                      <span className="font-medium">{r.type}</span> — {r.message}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 사이드: 원본 링크 + 점수 + 결정 */}
        <div className="space-y-6">
          {/* 원본 도매 상세페이지 외부 링크 — sourceUrl 없으면 안내. */}
          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">원본 도매 페이지</h3>
            <SourceLink sourceUrl={product.sourceUrl} />
          </section>

          {/* R17-1 — 태그 편집 (김하은). multi-select chip + autocomplete + 워크스페이스 풀. */}
          {id && <TagEditor candidateId={id} />}

          {/* 공급자 검증 메타 — R12 P1-14 (김하은). 위치/배송일/MOQ/검증/평점. */}
          <SupplierMetaPanel supplier={product.supplier} />

          {/* R19-4 — 워터마크 감지 결과 패널 (이준혁 R18-4 BE 후속).
              활성 이미지의 감지 결과 + 재검사 버튼 (APPROVER만). 18 lock #4 정합. */}
          {id && (
            <WatermarkPanel
              candidateId={id}
              activeImageUrl={activeImageUrl}
              canApprove={canApprove}
            />
          )}

          {/* R14-4 NEW-2 — 다른 도매처 비교 버튼 (alternativeSuppliers 1건 이상일 때만) */}
          {alternativeSuppliers.length > 0 && (
            <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-emerald-800">
                    다른 도매처 {alternativeSuppliers.length}건 발견
                  </h4>
                  <p className="mt-1 text-xs text-emerald-700">
                    동일/유사 상품이 다른 도매처에서도 판매됩니다. 가격·배송·평점을 비교하세요.
                  </p>
                  {priceStats && (
                    <p className="mt-1 text-[11px] tabular-nums text-emerald-600">
                      최저 ₩{priceStats.min.toLocaleString('ko-KR')} · 최고 ₩
                      {priceStats.max.toLocaleString('ko-KR')} (중앙값 ₩
                      {priceStats.median.toLocaleString('ko-KR')})
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAltSuppliers(true)}
                  className="min-h-11 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-1"
                  aria-label={`다른 도매처 ${alternativeSuppliers.length}건 비교`}
                >
                  비교
                </button>
              </div>
            </section>
          )}

          {/* R14-4 NEW-6 — 시장 포화도 게이지 (detailed variant) */}
          <SaturationGauge breakdown={score?.breakdown} variant="detailed" />

          {/* R18-2 결함 해소: TagEditor 중복 렌더 제거 (사이드 컬럼 상단 라인 233 한 곳에만 유지). */}

          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">기회 점수</h3>
            {score ? (
              <ScoreGauge score={score.score} confidence={String(score.confidence)} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">점수가 없습니다.</p>
            )}
            {/* AVOID 시 confidence LOW 강제 안내 — saturation gauge 와 일관 */}
            {strategy === 'AVOID' && score && (
              <p
                role="status"
                aria-live="polite"
                className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-[11px] text-red-700"
              >
                포화 시장으로 confidence 가 강제 LOW 입니다. (시장 포화도 점수 {saturationScore})
              </p>
            )}
          </section>

          <section className="rounded-lg border bg-white dark:bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">결정</h3>
            {!canDecide && (
              <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                결정 권한이 없습니다 (뷰어). 보기 전용입니다.
              </p>
            )}
            <label htmlFor="decision-reason" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              결정 사유 (선택)
            </label>
            <textarea
              id="decision-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={!canDecide}
              placeholder="예: 마진 우수, KC 인증 확인됨"
              rows={2}
              className="mb-3 w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            />
            {actionError && (
              <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                {toErrorMessage(actionError)}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <DecisionButton
                label="승인"
                tone="success"
                disabled={!canDecide || busy}
                onClick={() => decision.mutate({ action: 'approve', reason: reason || undefined })}
              />
              <DecisionButton
                label="보류"
                tone="warning"
                disabled={!canDecide || busy}
                onClick={() => decision.mutate({ action: 'hold', reason: reason || undefined })}
              />
              <DecisionButton
                label="거절"
                tone="danger"
                disabled={!canDecide || busy}
                onClick={() => decision.mutate({ action: 'reject', reason: reason || undefined })}
              />
              <DecisionButton
                label="관심 등록"
                tone="neutral"
                disabled={!canDecide || busy}
                onClick={() => watchlist.mutate({ reason: reason || undefined })}
              />
            </div>
            {busy && (
              <p
                role="status"
                aria-live="polite"
                className="mt-3 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"
              >
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> 처리 중…
              </p>
            )}
          </section>
        </div>
      </div>

      {/* R14-4 NEW-2 — 다른 도매처 비교 모달 */}
      {showAltSuppliers && (
        <AlternativeSuppliersModal
          primary={{
            platform: product.platform ?? product.cheapestPlatform ?? 'DOMEGGOOK',
            supplyPrice: pricing.supplyPrice,
            shippingFee: pricing.shippingFee,
            shippingDays: product.supplier?.shippingDays
              ? { min: product.supplier.shippingDays, max: product.supplier.shippingDays }
              : undefined,
            supplierRating: product.supplier?.rating,
            sourceUrl: product.sourceUrl,
          }}
          alternatives={alternativeSuppliers}
          priceStats={priceStats}
          onClose={() => setShowAltSuppliers(false)}
        />
      )}

      {/* R24-1 NEW-9 — AI Creative Finder 모달 (송민호 R23-3 BE) */}
      {showCreativeFinder && id && (
        <CreativeFinderModal
          candidateId={id}
          onClose={() => setShowCreativeFinder(false)}
          onInspireSuccess={(advertiserName) => {
            setCreativeFinderToast(
              `Creative Brief 영감 매핑 완료: ${advertiserName}`,
            );
            window.setTimeout(() => setCreativeFinderToast(null), 4000);
          }}
        />
      )}

      {/*
        R29 Phase 2.4 (이서현 fe-lead, 2026-05-24) — 이미지 확대 modal (Radix Dialog).
        ImageGallery 메인 이미지 클릭 시 열림. Radix Dialog 가 focus trap / Esc / overlay click 자동.
        외부 호스트 이미지는 <img> + next.config domains 화이트리스트 회피 (기존 GalleryImage 패턴 정합).
      */}
      <Dialog.Root
        open={zoomedImageUrl !== null}
        onOpenChange={(open) => {
          if (!open) setZoomedImageUrl(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-50 max-h-[95vh] max-w-[95vw] -translate-x-1/2 -translate-y-1/2 focus:outline-none"
          >
            <Dialog.Title className="sr-only">이미지 확대 보기</Dialog.Title>
            <Dialog.Description className="sr-only">
              메인 상품 이미지를 확대하여 표시합니다. 닫기 버튼 또는 Esc 키로 닫을 수 있습니다.
            </Dialog.Description>
            {zoomedImageUrl && (
              <div className="relative">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="이미지 확대 모달 닫기"
                    className="absolute -top-12 right-0 inline-flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    <X className="h-4 w-4" aria-hidden /> 닫기
                  </button>
                </Dialog.Close>
                {(() => {
                  const safe = safeImageSrc(zoomedImageUrl);
                  return safe ? (
                    <Image
                      src={safe}
                      alt="상품 이미지 확대 보기"
                      width={1200}
                      height={1200}
                      unoptimized
                      className="max-h-[95vh] max-w-[95vw] rounded-md object-contain shadow-2xl h-auto w-auto"
                      priority
                    />
                  ) : null;
                })()}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

// ─── 이미지 갤러리 ────────────────────────────────────────────────────────────

/**
 * 상품 이미지 평탄화 — 신규 `imageUrls` 우선, 없으면 legacy `images.{main,detail}` 결합.
 * 중복 제거(동일 URL 한 번만), 빈 문자열/falsy 제거.
 */
function flattenImageUrls(product: CandidateProduct): string[] {
  const fromNew = Array.isArray(product.imageUrls) ? product.imageUrls : [];
  const legacy = product.images;
  const fromLegacy: string[] = [];
  if (legacy?.mainImageUrl) fromLegacy.push(legacy.mainImageUrl);
  if (Array.isArray(legacy?.detailImageUrls)) fromLegacy.push(...legacy.detailImageUrls);
  const merged = [...fromNew, ...fromLegacy].filter(
    (u): u is string => typeof u === 'string' && u.length > 0,
  );
  return Array.from(new Set(merged));
}

/**
 * R19-4 — ImageGallery 가 activeImageUrl 을 부모 lift state 로 갱신.
 *
 * 부모(CandidateDetailPage)가 activeImageUrl 을 state 로 두고, 본 컴포넌트가 변경 시 onActiveImageChange
 * 호출. 메인 이미지 위에 워터마크 overlay (watermarkRegions) 가 절대 위치로 표시.
 */
function ImageGallery({
  product,
  activeImageUrl,
  onActiveImageChange,
  watermarkRegions,
  onZoom,
}: {
  product: CandidateProduct;
  activeImageUrl: string | undefined;
  onActiveImageChange: (url: string | undefined) => void;
  watermarkRegions: import('@/types').WatermarkDetectionRegion[];
  /**
   * R29 Phase 2.4 — 메인 이미지 클릭 시 부모가 확대 modal 열기.
   * 부모에서 setZoomedImageUrl 전달. 미제공 시 메인 이미지 클릭 비활성 (backward-compat).
   */
  onZoom?: (url: string) => void;
}) {
  const urls = useMemo(() => flattenImageUrls(product), [product]);
  // 부모 state 로 lift 한 activeImageUrl 이 urls 안에 있는지 검증 + 인덱스 환원.
  const activeIndex = useMemo(() => {
    if (!activeImageUrl) return 0;
    const idx = urls.indexOf(activeImageUrl);
    return idx >= 0 ? idx : 0;
  }, [activeImageUrl, urls]);
  const safeIndex = Math.min(activeIndex, Math.max(0, urls.length - 1));
  const activeUrl = urls[safeIndex];

  // urls 변경 시 부모 state 동기 (mount + product 변경 시).
  useEffect(() => {
    if (urls.length > 0 && activeUrl !== activeImageUrl) {
      onActiveImageChange(activeUrl);
    } else if (urls.length === 0 && activeImageUrl !== undefined) {
      onActiveImageChange(undefined);
    }
  }, [activeUrl, activeImageUrl, urls.length, onActiveImageChange]);

  if (urls.length === 0) {
    return (
      <div
        className="flex aspect-video w-full items-center justify-center rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 text-sm text-slate-500 dark:text-slate-400"
        role="img"
        aria-label="상품 이미지 없음"
      >
        <div className="flex flex-col items-center gap-2">
          <ImageOff className="h-8 w-8 text-slate-400" aria-hidden />
          <span>등록된 이미지가 없습니다</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 메인 이미지 + 워터마크 overlay (R29 Phase 2.4 — 클릭 시 확대 modal) */}
      <div className="relative">
        {onZoom ? (
          <button
            type="button"
            onClick={() => onZoom(activeUrl)}
            aria-label={`${product.title} 메인 이미지 확대 보기`}
            className="group relative block w-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <GalleryImage
              key={activeUrl}
              src={activeUrl}
              alt={`${product.title} 메인 이미지 ${safeIndex + 1}/${urls.length}`}
              className="aspect-video w-full rounded-md border bg-slate-50 dark:bg-slate-800 object-contain"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
            >
              <ZoomIn className="h-3 w-3" />
              확대
            </span>
          </button>
        ) : (
          <GalleryImage
            key={activeUrl}
            src={activeUrl}
            alt={`${product.title} 메인 이미지 ${safeIndex + 1}/${urls.length}`}
            className="aspect-video w-full rounded-md border bg-slate-50 dark:bg-slate-800 object-contain"
          />
        )}
        {/* R19-4 — 워터마크 overlay (감지 결과 있을 때만 노출) */}
        {watermarkRegions.length > 0 && <WatermarkOverlay regions={watermarkRegions} />}
      </div>

      {/* 썸네일 그리드 (2개 이상일 때만) */}
      {urls.length > 1 && (
        <ul
          className="grid grid-cols-4 gap-2 sm:grid-cols-6"
          aria-label="썸네일 목록"
        >
          {urls.map((u, i) => {
            const isActive = i === safeIndex;
            return (
              <li key={u}>
                <button
                  type="button"
                  onClick={() => onActiveImageChange(u)}
                  aria-label={`이미지 ${i + 1} 보기`}
                  aria-pressed={isActive}
                  className={`block aspect-square w-full overflow-hidden rounded-md border transition-all focus:outline-none focus:ring-2 focus:ring-primary ${
                    isActive ? 'border-primary ring-2 ring-primary' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                  }`}
                >
                  <GalleryImage
                    src={u}
                    alt={`썸네일 ${i + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * CR-fix W4-6 (frontend-review 2026-05-26, 정하린):
 *   기존 `<img>` raw → next/image + unoptimized + fill (className 가 임의 크기라 fill 필요).
 *   부모 컨테이너가 position: relative + 명시 크기 필요 — 호출자 책임.
 *   호출자가 `relative aspect-square` 등 부여한 className 안에서 `fill` 동작.
 * CR-fix B6-1 (조현우) 정합 — safeImageSrc 가드 ('javascript:', 'data:text/*' 차단).
 */
function GalleryImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400 ${className}`}
        role="img"
        aria-label={`${alt} (불러오기 실패)`}
      >
        <ImageOff className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    <div className={`relative ${className}`}>
      <Image
        src={safe}
        alt={alt}
        fill
        unoptimized
        onError={() => setFailed(true)}
        sizes="(max-width: 768px) 100vw, 50vw"
        className="object-contain"
      />
    </div>
  );
}

// ─── 원본 도매 페이지 외부 링크 ───────────────────────────────────────────────

function SourceLink({ sourceUrl }: { sourceUrl?: string }) {
  // CR-fix B6-1 (조현우) — safeExternalHref scheme 가드.
  const safe = safeExternalHref(sourceUrl);
  if (!safe) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        원본 페이지 URL 이 제공되지 않았거나 유효하지 않습니다. 운영자가 도매 사이트에서 직접 검색 필요.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <a
        href={safe}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      >
        도매 사이트에서 확인
        <ExternalLink className="h-4 w-4" aria-hidden />
      </a>
      <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
        새 탭으로 외부 도매 사이트가 열립니다. 실물 이미지·상세 설명을 확인하세요.
      </p>
    </div>
  );
}

// ─── 권리 메타 — 18 lock #4 시각화 ────────────────────────────────────────────

const RIGHTS_BADGE: Record<ImageRightsStatus, { label: string; tone: string; Icon: typeof ShieldCheck }> = {
  CLEAR: {
    label: '권리 확인됨',
    // emerald-700 #047857 on emerald-50 = 7.1:1 (WCAG AAA)
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    Icon: ShieldCheck,
  },
  UNCLEAR: {
    label: '권리 불명확',
    // amber-800 #92400E on amber-50 = 7.1:1
    tone: 'bg-amber-50 text-amber-800 border border-amber-300',
    Icon: ShieldAlert,
  },
  UNKNOWN: {
    label: '권리 미확인',
    tone: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
    Icon: ShieldAlert,
  },
};

function ImageRightsBadge({ status }: { status: ImageRightsStatus }) {
  const entry = RIGHTS_BADGE[status];
  const { Icon } = entry;
  // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
  return (
    <Tooltip content={`이미지/카피 권리: ${entry.label}`}>
      <span
        tabIndex={0}
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${entry.tone}`}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {entry.label}
      </span>
    </Tooltip>
  );
}

/**
 * D-Z-CIG-046 (Z-4 HIGH, 2026-05-26) — 도매 플랫폼 시각 배지.
 *
 * **운영 시맨틱**:
 *   - 운영자가 후보 상세에서 어느 도매처(도매매/오너클랜/도매꾹) SKU 인지 즉시 식별.
 *   - 플랫폼별 색상 분리 — DOMEME(도매매) blue / OWNERCLAN(오너클랜) emerald / DOMEGGOOK(도매꾹) amber.
 *
 * **fail-safe**: 알 수 없는 platform 코드는 slate 중립색.
 */
const PLATFORM_BADGE: Record<string, { label: string; tone: string }> = {
  DOMEME: { label: '도매매', tone: 'bg-blue-50 text-blue-800 border border-blue-300' },
  OWNERCLAN: { label: '오너클랜', tone: 'bg-emerald-50 text-emerald-800 border border-emerald-300' },
  DOMEGGOOK: { label: '도매꾹', tone: 'bg-amber-50 text-amber-800 border border-amber-300' },
};

function PlatformBadge({ platform }: { platform: string }) {
  const entry = PLATFORM_BADGE[platform] ?? {
    label: platform,
    tone: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
  };
  // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
  return (
    <Tooltip content={`도매 플랫폼: ${entry.label}`}>
      <span
        tabIndex={0}
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${entry.tone}`}
      >
        {entry.label}
      </span>
    </Tooltip>
  );
}

/**
 * 권리 불명확/미확인 정책 패널 — 18 lock #4 ("권리 불명확 SKU 광고 금지") 안내.
 *
 * - UNCLEAR: 운영자 검증 필요 (도매처 약관 재확인).
 * - UNKNOWN: BE 미제공 (legacy 데이터 또는 송민호 BE 미롤아웃) — 정보 부재가 곧 위험.
 *
 * 색상은 amber (위협 아닌 "주의 정책") — ugc-consents 페이지와 시각 언어 통일.
 */
function RightsPolicyPanel({ status }: { status: Exclude<ImageRightsStatus, 'CLEAR'> }) {
  const detail =
    status === 'UNCLEAR'
      ? '이미지/카피 사용 권리가 명확히 확인되지 않았습니다. SkuAdEligibility Gate 가 광고 게시를 차단합니다.'
      : '권리 메타데이터가 제공되지 않았습니다. 광고로 활용하려면 도매처 약관·계약을 별도로 검증해야 합니다.';
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
    >
      <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
      <div className="text-sm text-amber-900">
        <p className="font-semibold">광고 게시 전 권리 확인 필요</p>
        <p className="mt-1 text-xs leading-relaxed text-amber-800">{detail}</p>
        <p className="mt-1 text-[11px] text-amber-700">
          정책 근거: MongPet 18 lock #4 — 권리 불명확 SKU 광고 금지.
        </p>
      </div>
    </div>
  );
}

function ScoreGauge({ score, confidence }: { score: number; confidence: string }) {
  const pct = Math.max(0, Math.min(100, score));
  const color = pct >= 70 ? 'bg-success' : pct >= 40 ? 'bg-warning' : 'bg-danger';
  return (
    <div>
      <div className="flex items-end justify-between">
        <span className="text-3xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{score.toFixed(1)}</span>
        <span className="text-xs text-slate-500 dark:text-slate-400">신뢰도 {confidence}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// success/warning 은 흰 텍스트 대비 4.5:1 충족을 위해 더 진한 shade 사용
// (success #16A34A=3.30:1, warning #D97706=3.19:1 미달 → green-700 #15803D, amber-700 #B45309 = 4.5:1+).
// 전역 토큰(tailwind.config) 은 다른 사용처 회귀 방지를 위해 유지하고 버튼 클래스에서만 진하게.
const TONE_BTN: Record<string, string> = {
  success: 'bg-green-700 text-white hover:bg-green-800',
  warning: 'bg-amber-700 text-white hover:bg-amber-800',
  danger: 'bg-danger text-white hover:opacity-90',
  neutral: 'border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
};

function DecisionButton({
  label,
  tone,
  disabled,
  onClick,
}: {
  label: string;
  tone: keyof typeof TONE_BTN;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-11 rounded-md px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${TONE_BTN[tone]}`}
    >
      {label}
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between border-b py-1.5">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700 dark:text-slate-200">{children}</dd>
    </div>
  );
}

// ─── 이미지 검색 액션 (R14 NEW-7 통합) ─────────────────────────────────────────

/**
 * 후보 상세 → 이미지 검색 진입 액션 2종.
 *
 * 1. "이 후보 인덱싱" — POST /index-candidate/:id (이미지가 있을 때만 활성).
 *    인덱싱 후에야 본 후보가 다른 검색의 결과 후보로 등장 가능.
 * 2. "유사 상품 찾기" — /image-search?candidateId=<id> 로 navigation.
 *    image-search 페이지가 query 를 읽어 자동 mode='candidate' + candidateId 세팅하지는 않음 —
 *    현 구현은 사용자가 페이지에서 candidate 모드 선택 + ID 직접 입력. UX 개선 의제.
 */
function ImageSearchActions({
  candidateId,
  hasImages,
  indexMutation,
}: {
  candidateId: string;
  hasImages: boolean;
  indexMutation: ReturnType<typeof useIndexCandidate>;
}) {
  const [toast, setToast] = useState<string | null>(null);
  const onIndex = () => {
    indexMutation.mutate(
      { candidateId },
      {
        onSuccess: (data) => {
          setToast(`인덱싱 완료: ${data.indexed}개 이미지`);
          window.setTimeout(() => setToast(null), 4000);
        },
      },
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* R34-A (신예진 + 강유나 + 김하은) — title → Tooltip. button 자체가 focusable 영속. */}
      <Tooltip content={hasImages ? '이미지 임베딩 인덱싱' : '이미지가 없어 인덱싱 불가'}>
        <button
          type="button"
          onClick={onIndex}
          disabled={!hasImages || indexMutation.isPending}
          aria-label="이 후보의 이미지 임베딩 인덱싱"
          className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Database className="h-3 w-3" aria-hidden />
          {indexMutation.isPending ? '인덱싱 중…' : '이 후보 인덱싱'}
        </button>
      </Tooltip>
      <Link
        href={`/image-search?candidateId=${encodeURIComponent(candidateId)}`}
        aria-label="이 후보와 유사한 상품 찾기"
        className="inline-flex min-h-11 items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
      >
        <SearchIcon className="h-3 w-3" aria-hidden />
        유사 상품 찾기
      </Link>
      {toast && (
        <span
          role="status"
          aria-live="polite"
          className="ml-2 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700"
        >
          {toast}
        </span>
      )}
      {indexMutation.error && (
        <span
          role="alert"
          className="ml-2 rounded-md bg-red-50 px-2 py-0.5 text-[11px] text-red-700"
        >
          {toErrorMessage(indexMutation.error)}
        </span>
      )}
    </div>
  );
}
