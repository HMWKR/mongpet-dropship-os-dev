'use client';

/**
 * Ads Spy 페이지 — R14-FE NEW-3 (김하은, 김태훈 R13-2 BE 와 1:1).
 *
 * 워크플로우:
 *   1) OPERATOR 이상 진입 (VIEWER 안내 + 대시보드 링크).
 *   2) 채널 칩 5종 (FB/IG/Threads/TT/PT) + keyword/newOnly/minDaysActive/minAiScore 필터.
 *   3) 광고 카드 그리드 (sm:1 / md:2 / lg:3 열):
 *      - 광고 이미지 + 채널 배지 + advertiserName
 *      - 광고 카피 (line-clamp-3)
 *      - 메트릭: engagementRate · activeDays · velocityScore · isNewEntry 배지
 *      - AI Success Score 게이지 (OpportunityScore 시각 일관)
 *      - 랜딩페이지 외부 링크 + "Creative Brief 영감으로 추가" 버튼
 *   4) "전체 sync" 버튼 (APPROVER) — 어댑터 호출 후 list invalidate.
 *   5) 페이지네이션 (20개 한 페이지).
 *
 * minAiScore 는 BE 미지원 (현 BE schema 는 source/keyword/category/newOnly/minDaysActive 만).
 * FE 클라이언트 측 필터로 적용 — 현재 페이지 결과만 필터링 (페이지 간 누락 가능 명시).
 *
 * 18 lock #5 (AI 표시) 정합 — AI Score 라벨에 "AI" prefix 명시.
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
// useMemo / useState — 필터/페이지/모달 상태 + 클라이언트 필터링
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  ImageOff,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import {
  useAdsSpy,
  useAdsSpyNewEntries,
  useAdsSpySync,
} from '@/hooks/use-ads-spy';
import { canApproveCreative, canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { safeExternalHref, safeImageSrc } from '@/lib/url';
import Image from 'next/image';
import { PageHeader } from '@/components/ui/page-header';
import { Tooltip } from '@/components/ui/tooltip';
import { Pagination } from '@/components/ui/pagination';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import { AdScoreGauge } from '@/components/ads-spy/ad-score-gauge';
import { InspireModal } from '@/components/ads-spy/inspire-modal';
import type { AdChannel, AdsSpyListQuery, ExternalAdSnapshot } from '@/types';

const CHANNELS: ReadonlyArray<{ value: AdChannel; label: string }> = [
  { value: 'FACEBOOK', label: 'Facebook' },
  { value: 'INSTAGRAM', label: 'Instagram' },
  { value: 'THREADS', label: 'Threads' },
  { value: 'TIKTOK', label: 'TikTok' },
  { value: 'PINTEREST', label: 'Pinterest' },
];

const MIN_ACTIVE_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: '전체' },
  { value: 7, label: '7일+' },
  { value: 14, label: '14일+' },
  { value: 30, label: '30일+' },
];

const MIN_AI_SCORE_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: '전체' },
  { value: 40, label: '40+ 보통' },
  { value: 70, label: '70+ 유망' },
];

/**
 * R21-3 — Engagement Velocity 정렬 옵션 (김태훈 R13-2 ExternalAdSnapshot.metrics.velocityScore 활용).
 *
 * BE 가 sortBy 미지원 (orderBy isActive DESC, firstSeenAt DESC 고정) — FE 클라이언트 측 정렬.
 * 현 페이지 결과 내에서만 재정렬 — 페이지 간 정렬 누락 가능 (BE 통합 의제 R22+).
 */
type SortBy = 'default' | 'velocity_desc' | 'velocity_asc' | 'ai_score_desc';

const SORT_OPTIONS: ReadonlyArray<{ value: SortBy; label: string }> = [
  { value: 'default', label: '기본 (활성/최신)' },
  { value: 'velocity_desc', label: 'Velocity 높은 순' },
  { value: 'velocity_asc', label: 'Velocity 낮은 순' },
  { value: 'ai_score_desc', label: 'AI Score 높은 순' },
];

/**
 * Velocity 분류 — BE mock 어댑터 분포(0.3~0.9) 기반 3분기.
 *   - rising  : >= 0.65 (상승세, emerald + ArrowUp)
 *   - stable  : 0.45 ~ 0.65 (보합, slate + ArrowRight)
 *   - falling : < 0.45 (하락세, amber + ArrowDown)
 */
type VelocityTrend = 'rising' | 'stable' | 'falling';

function classifyVelocity(score: number): VelocityTrend {
  if (score >= 0.65) return 'rising';
  if (score >= 0.45) return 'stable';
  return 'falling';
}

const VELOCITY_META: Record<
  VelocityTrend,
  { label: string; tone: string; Icon: typeof ArrowUp }
> = {
  rising: {
    label: '상승',
    tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    Icon: ArrowUp,
  },
  stable: {
    label: '보합',
    tone: 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
    Icon: ArrowRight,
  },
  falling: {
    label: '하락',
    tone: 'bg-amber-50 text-amber-700 border border-amber-200',
    Icon: ArrowDown,
  },
};

/**
 * R19-4 NEW-2 Hand-Picked 큐 임계 — AI Score 90+ + isNewEntry true (둘 다 만족).
 *   - 90+ : 광고 spy 큐레이션 상위 ("이미 검증된 winning ad pattern").
 *   - isNewEntry : 최근 7일 신규 등록만 (트렌드 시그널 동반).
 * BE 가 두 필터를 동시 송신할 수 있도록 newOnly=true + 클라이언트 minAiScore=90 자동 적용.
 */
const HAND_PICKED_MIN_AI_SCORE = 90;

export default function AdsSpyPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canEnter = canOperate(me?.role);
  const canSync = canApproveCreative(me?.role);

  const router = useRouter();
  const searchParams = useSearchParams();
  // R19-4 — Hand-Picked 모드: URL ?handPicked=true 진입 시 자동 활성화.
  // 사이드바 "Hand-Picked" 클릭 또는 deep link 모두 같은 페이지 / 같은 컴포넌트 재사용.
  const handPickedMode = searchParams.get('handPicked') === 'true';

  const [source, setSource] = useState<AdChannel | ''>('');
  const [keyword, setKeyword] = useState('');
  const [newOnly, setNewOnly] = useState(false);
  const [minDaysActive, setMinDaysActive] = useState(0);
  const [minAiScore, setMinAiScore] = useState(0);
  // R21-3 — Engagement Velocity 정렬 (FE 클라이언트 측, BE 미지원).
  const [sortBy, setSortBy] = useState<SortBy>('default');
  const [page, setPage] = useState(1);
  const [inspireTarget, setInspireTarget] = useState<ExternalAdSnapshot | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // R19-4 — Hand-Picked 모드 진입/이탈 시 필터 자동 적용/복원.
  //   진입 시: newOnly=true + minAiScore=90 강제 (사용자 명세 임계).
  //   이탈 시: 사용자가 적용했던 필터 보존을 위해 자동 reset 안 함 (운영자가 명시 변경).
  useEffect(() => {
    if (handPickedMode) {
      setNewOnly(true);
      setMinAiScore(HAND_PICKED_MIN_AI_SCORE);
      setPage(1);
    }
  }, [handPickedMode]);

  const query: AdsSpyListQuery = {
    source: source || undefined,
    keyword: keyword.trim() || undefined,
    newOnly: newOnly || undefined,
    minDaysActive: minDaysActive > 0 ? minDaysActive : undefined,
    page,
    limit: 20,
  };

  const listQuery = useAdsSpy(query, { enabled: canEnter });
  const sync = useAdsSpySync();

  /**
   * R24-1 NEW-10 — 새 광고 진입 큐 (송민호 R23-3 BE).
   *
   * 최근 7일 신규 광고 카운트 표시. 클릭 시 newOnly=true 필터 자동 적용 (필터 토글 패턴).
   * BE GET /api/admin/ads-spy/new-entries?days=7 정합.
   */
  const newEntriesQuery = useAdsSpyNewEntries(
    { days: 7, limit: 100 },
    { enabled: canEnter },
  );
  const newEntriesCount = newEntriesQuery.data?.count ?? 0;

  /**
   * FE 클라이언트 측 minAiScore 필터 + R21-3 velocity 정렬.
   *
   * BE 가 sortBy 미지원 — 현 페이지 결과 내에서만 정렬. 페이지 간 누락 가능 안내.
   * newOnly 체크박스와 sortBy 는 별도 차원 — 동시 적용 가능.
   */
  const filteredItems = useMemo(() => {
    if (!listQuery.data) return [];
    let items = listQuery.data.items;
    if (minAiScore > 0) {
      items = items.filter(
        (ad) => typeof ad.aiScore === 'number' && ad.aiScore >= minAiScore,
      );
    }
    // sortBy != 'default' 일 때만 재정렬 (mutate 안 하고 새 배열).
    if (sortBy !== 'default') {
      items = [...items].sort((a, b) => {
        if (sortBy === 'velocity_desc') {
          return (b.metrics.velocityScore ?? 0) - (a.metrics.velocityScore ?? 0);
        }
        if (sortBy === 'velocity_asc') {
          return (a.metrics.velocityScore ?? 0) - (b.metrics.velocityScore ?? 0);
        }
        // ai_score_desc — null 은 후순위
        const aScore = typeof a.aiScore === 'number' ? a.aiScore : -1;
        const bScore = typeof b.aiScore === 'number' ? b.aiScore : -1;
        return bScore - aScore;
      });
    }
    return items;
  }, [listQuery.data, minAiScore, sortBy]);

  const onSync = () => {
    sync.mutate(
      {
        source: source || undefined,
        keyword: keyword.trim() || undefined,
        newOnly: newOnly || undefined,
        minDaysActive: minDaysActive > 0 ? minDaysActive : undefined,
        limit: 100,
      },
      {
        onSuccess: (data) => {
          setToast(`sync 완료: ${data.synced.toLocaleString('ko-KR')}건 갱신`);
          setPage(1);
          window.setTimeout(() => setToast(null), 4000);
        },
      },
    );
  };

  // 권한 가드 — OPERATOR 미만 (VIEWER 등) 진입 시 안내
  if (!meLoading && !canEnter) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Ads Spy"
          description="외부 광고 spy 큐 — 영감 매핑 + AI Success Score."
        />
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">권한이 필요합니다</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              Ads Spy 큐는 OPERATOR 이상의 권한이 필요합니다.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex items-center text-xs font-medium text-amber-900 hover:underline"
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
        title={handPickedMode ? 'Hand-Picked' : 'Ads Spy'}
        description={
          handPickedMode
            ? `AI Score ${HAND_PICKED_MIN_AI_SCORE}+ × 신규 진입 (최근 7일) — 광고 spy 큐레이션 우선 검수 큐.`
            : '외부 광고 spy 큐 (FB/IG/Threads/TikTok/Pinterest) — Creative Brief 영감 + 트렌드 신호.'
        }
        action={
          canSync ? (
            <button
              type="button"
              onClick={onSync}
              disabled={sync.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:bg-slate-300"
              aria-label="전체 sync 실행"
            >
              <RefreshCw
                className={`h-4 w-4 ${sync.isPending ? 'animate-spin' : ''}`}
                aria-hidden
              />
              {sync.isPending ? 'sync 중…' : '전체 sync'}
            </button>
          ) : null
        }
      />

      {/* R19-4 NEW-2 — 두 모드 토글 탭 (전체 Ads Spy vs Hand-Picked). */}
      <div
        role="tablist"
        aria-label="Ads Spy 모드"
        className="inline-flex items-center gap-1 rounded-lg border bg-white dark:bg-slate-900 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!handPickedMode}
          onClick={() => router.push('/ads-spy')}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            !handPickedMode
              ? 'bg-primary text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Radar className="h-4 w-4" aria-hidden />
          전체 큐
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={handPickedMode}
          onClick={() => router.push('/ads-spy?handPicked=true')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            handPickedMode
              ? 'bg-amber-500 text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Star className={`h-4 w-4 ${handPickedMode ? 'fill-current' : ''}`} aria-hidden />
          Hand-Picked
        </button>
      </div>

      {/* Hand-Picked 모드 정책 안내 */}
      {handPickedMode && (
        <div
          role="note"
          aria-label="Hand-Picked 큐 정책"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <Star
            className="mt-0.5 h-5 w-5 flex-shrink-0 fill-amber-400 text-amber-500"
            aria-hidden
          />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">큐레이션 기준</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              <span className="font-medium">AI Score {HAND_PICKED_MIN_AI_SCORE}+</span> 와{' '}
              <span className="font-medium">isNewEntry true</span> (최근 7일 신규) 두 조건을 동시
              만족하는 광고만 표시합니다. 트렌드 시그널 + 검증된 winning ad pattern 결합 큐 —
              Winning 후보 매핑 우선 작업.
            </p>
            <p className="mt-1 text-[11px] text-amber-700">
              현재 페이지 내 클라이언트 측 필터 (BE schema 미지원). 페이지 간 누락 가능 — 어댑터
              결과가 누적되면 BE 통합 의제.
            </p>
          </div>
        </div>
      )}

      {/* 정책 안내 */}
      <div
        role="note"
        aria-label="Ads Spy 안내"
        className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4"
      >
        <TrendingUp className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden />
        <div className="text-sm text-slate-700 dark:text-slate-200">
          <p className="font-semibold">광고 spy + AI Success Score</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            외부 광고를 자체 큐에 영속하여 영감을 매핑합니다. AI 점수는 velocity 30 + engagement
            25 + activeDays 20 + categoryFit 15 + newEntry 10 (총 100) 으로 산정됩니다. 현 단계는
            mock 어댑터 — 실 Dropispy/Minea/Ecomhunt 어댑터는 별 PR 의제.
          </p>
        </div>
      </div>

      {/*
       * R24-1 NEW-10 — 새 광고 진입 알림 배지 (송민호 R23-3 BE).
       * 최근 7일 신규 진입 N건 — 클릭 시 newOnly=true 필터 자동 적용 (전체 큐 모드 한정).
       * Hand-Picked 모드는 이미 newOnly + minAiScore 90+ 강제라 본 배지 중복 노출 회피.
       */}
      {!handPickedMode && !newEntriesQuery.isLoading && newEntriesCount > 0 && (
        <button
          type="button"
          onClick={() => {
            setNewOnly(true);
            setPage(1);
          }}
          aria-pressed={newOnly}
          aria-label={`최근 7일 신규 광고 ${newEntriesCount}건 필터 적용`}
          className={`flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
            newOnly
              ? 'border-emerald-400 bg-emerald-50 hover:bg-emerald-100'
              : 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50'
          }`}
        >
          <Sparkles
            className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600"
            aria-hidden
          />
          <div className="flex-1 text-sm text-emerald-900">
            <p className="font-semibold">
              최근 7일 신규{' '}
              <span className="tabular-nums">
                {newEntriesCount.toLocaleString('ko-KR')}
              </span>
              건
              {newOnly && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                  필터 활성
                </span>
              )}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-800">
              {newOnly
                ? '신규 진입 광고만 표시 중입니다. 다시 클릭하거나 아래 필터에서 해제할 수 있습니다.'
                : 'Dropispy `new this week` 벤치마크 — 클릭하면 신규 진입 광고만 필터링됩니다.'}
            </p>
          </div>
        </button>
      )}

      {/* sync 결과 토스트 */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {toast}
        </div>
      )}
      {sync.error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          sync 실패: {toErrorMessage(sync.error)}
        </div>
      )}

      {/* 필터 영역 */}
      <div className="space-y-3 rounded-lg border bg-white dark:bg-slate-900 p-3">
        {/* 채널 칩 */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="채널 필터">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">채널</span>
          <button
            type="button"
            onClick={() => {
              setSource('');
              setPage(1);
            }}
            aria-pressed={source === ''}
            className={`min-h-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              source === ''
                ? 'bg-primary text-white'
                : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            전체
          </button>
          {CHANNELS.map((ch) => (
            <button
              key={ch.value}
              type="button"
              onClick={() => {
                setSource(ch.value);
                setPage(1);
              }}
              aria-pressed={source === ch.value}
              className={`min-h-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                source === ch.value
                  ? 'bg-primary text-white'
                  : 'border bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {/* 키워드 */}
          <div>
            <label
              htmlFor="ads-spy-keyword"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              키워드
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400"
                aria-hidden
              />
              <input
                id="ads-spy-keyword"
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="광고주 / 카피"
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 py-1.5 pl-8 pr-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          {/* newOnly 체크박스 */}
          <div className="flex items-end">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
              <input
                type="checkbox"
                checked={newOnly}
                onChange={(e) => {
                  setNewOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
              />
              최근 7일 신규만
            </label>
          </div>

          {/* minDaysActive 슬라이더 */}
          <div>
            <label
              htmlFor="ads-spy-min-days"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              최소 활성 기간:{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {MIN_ACTIVE_OPTIONS.find((o) => o.value === minDaysActive)?.label ?? '전체'}
              </span>
            </label>
            <select
              id="ads-spy-min-days"
              value={minDaysActive}
              onChange={(e) => {
                setMinDaysActive(Number(e.target.value));
                setPage(1);
              }}
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {MIN_ACTIVE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {/* minAiScore */}
          <div>
            <label
              htmlFor="ads-spy-min-score"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              최소 AI Score:{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {MIN_AI_SCORE_OPTIONS.find((o) => o.value === minAiScore)?.label ?? '전체'}
              </span>
            </label>
            <select
              id="ads-spy-min-score"
              value={minAiScore}
              onChange={(e) => {
                setMinAiScore(Number(e.target.value));
                // BE 미지원 — 페이지 유지 (현 페이지 내 클라이언트 필터)
              }}
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {MIN_AI_SCORE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {minAiScore > 0 && (
              <p className="mt-1 text-[10px] text-amber-700">
                * 현재 페이지 내 필터 (BE 미지원). 페이지 간 누락 가능.
              </p>
            )}
          </div>

          {/* R21-3 — Velocity 정렬 */}
          <div>
            <label
              htmlFor="ads-spy-sort"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              정렬
            </label>
            <select
              id="ads-spy-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {sortBy !== 'default' && (
              <p className="mt-1 text-[10px] text-amber-700">
                * 현재 페이지 내 정렬 (BE 미지원).
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 결과 영역 */}
      {meLoading || listQuery.isLoading ? (
        <LoadingView />
      ) : listQuery.isError ? (
        <ErrorView error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : !listQuery.data || listQuery.data.items.length === 0 ? (
        <EmptyView
          label={
            canSync
              ? '광고가 없습니다. 우상단 "전체 sync" 를 눌러 어댑터 호출을 시작하세요.'
              : '광고가 없습니다. OWNER/ADMIN 이 sync 실행 후 다시 확인해 주세요.'
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyView label="현재 필터에 매칭되는 광고가 없습니다." />
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            전체 {listQuery.data.total.toLocaleString('ko-KR')}건 · 표시{' '}
            {filteredItems.length.toLocaleString('ko-KR')}건
          </p>
          <div
            className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
            role="list"
            aria-label="Ads Spy 카드 그리드"
          >
            {filteredItems.map((ad) => (
              <AdCard key={ad.id} ad={ad} onInspire={() => setInspireTarget(ad)} />
            ))}
          </div>
          <Pagination
            page={listQuery.data.page}
            totalPages={listQuery.data.totalPages}
            onPageChange={setPage}
          />
        </>
      )}

      {/* 영감 매핑 모달 */}
      {inspireTarget && (
        <InspireModal
          ad={inspireTarget}
          onClose={() => setInspireTarget(null)}
          onSuccess={() => {
            setToast(`영감 매핑 완료: ${inspireTarget.advertiserName}`);
            window.setTimeout(() => setToast(null), 4000);
          }}
        />
      )}
    </div>
  );
}

// ─── 광고 카드 ───────────────────────────────────────────────────────────────

interface AdCardProps {
  ad: ExternalAdSnapshot;
  onInspire: () => void;
}

const CHANNEL_BADGE_TONE: Record<AdChannel, string> = {
  FACEBOOK: 'bg-blue-50 text-blue-700 border border-blue-200',
  INSTAGRAM: 'bg-pink-50 text-pink-700 border border-pink-200',
  THREADS: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600',
  TIKTOK: 'bg-slate-900 text-white border border-slate-900',
  PINTEREST: 'bg-red-50 text-red-700 border border-red-200',
};

function AdCard({ ad, onInspire }: AdCardProps) {
  const { payload, metrics, source, advertiserName, aiScore, isActive } = ad;

  return (
    <article
      role="listitem"
      className="flex flex-col overflow-hidden rounded-lg border bg-white dark:bg-slate-900 shadow-sm transition-colors hover:border-primary/40"
    >
      {/* 이미지 + 채널 배지 */}
      <div className="relative">
        <AdThumbnail src={payload.imageUrl} alt={`${advertiserName} 광고 이미지`} />
        <span
          className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${CHANNEL_BADGE_TONE[source]}`}
        >
          {source}
        </span>
        {metrics.isNewEntry && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
            <Sparkles className="h-3 w-3" aria-hidden />
            NEW
          </span>
        )}
        {!isActive && (
          <span className="absolute bottom-2 right-2 rounded bg-slate-700/80 px-2 py-0.5 text-[10px] font-medium text-white">
            비활성
          </span>
        )}
      </div>

      {/* 본문 */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{advertiserName}</p>
          <p className="mt-1 line-clamp-3 break-words text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {payload.copy}
          </p>
        </div>

        {/* 메트릭 */}
        <dl className="grid grid-cols-3 gap-2 text-[11px]">
          <Metric
            label="참여율"
            value={
              typeof metrics.engagementRate === 'number'
                ? `${(metrics.engagementRate * 100).toFixed(1)}%`
                : '—'
            }
          />
          <Metric label="활성" value={`${metrics.activeDays}일`} />
          <Metric
            label="velocity"
            value={metrics.velocityScore.toFixed(2)}
            tone={metrics.velocityScore >= 0.7 ? 'positive' : undefined}
          />
        </dl>

        {/* R21-3 — Velocity 트렌드 칩 (Engagement Velocity 시각화) */}
        <VelocityChip score={metrics.velocityScore} />

        {/* AI Score */}
        <AdScoreGauge score={aiScore} variant="detailed" />

        {/* 액션 */}
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
          {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드 (javascript:/data: 차단). */}
          {(() => {
            const safe = safeExternalHref(payload.landingUrl);
            return safe ? (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                랜딩 보기
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-400 cursor-not-allowed"
                title="유효하지 않은 URL"
              >
                랜딩 (URL 무효)
              </span>
            );
          })()}
          {/* R24-1 NEW-11 — 광고 상세 (Engagement Velocity 시계열 + 영감 매핑) */}
          <Link
            href={`/ads-spy/${ad.id}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label={`${advertiserName} 광고 상세 페이지 (Engagement Velocity 시계열)`}
          >
            상세
          </Link>
          <button
            type="button"
            onClick={onInspire}
            className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
            aria-label={`${advertiserName} 광고를 Creative Brief 영감으로 추가`}
          >
            <Sparkles className="h-3 w-3" aria-hidden />
            영감으로 추가
          </button>
        </div>
      </div>
    </article>
  );
}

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

/**
 * R21-3 — Engagement Velocity 트렌드 칩.
 *
 * 3분기 (rising / stable / falling) — 아이콘 + 색상 + 라벨 + score 표시.
 * 색상 단독 의존 회피 — 아이콘과 한국어 라벨 항상 병기 (색맹 안전).
 */
function VelocityChip({ score }: { score: number }) {
  const trend = classifyVelocity(score);
  const meta = VELOCITY_META[trend];
  const { Icon } = meta;
  // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
  return (
    <Tooltip content={`Velocity ${score.toFixed(2)} — ${meta.label}세`}>
      <span
        tabIndex={0}
        className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${meta.tone}`}
        role="status"
        aria-label={`Engagement Velocity ${meta.label} (${score.toFixed(2)})`}
      >
        <Icon className="h-3 w-3" aria-hidden />
        Velocity {meta.label}
        <span className="tabular-nums text-slate-500 dark:text-slate-400">· {score.toFixed(2)}</span>
      </span>
    </Tooltip>
  );
}

/**
 * 외부 호스트 이미지 — next/image 도메인 화이트리스트 회피, onError fallback
 * (creative-content-preview.tsx · queue-list.tsx 패턴 정합).
 */
function AdThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (failed || !safe) {
    return (
      <div
        className="flex aspect-video w-full items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400"
        role="img"
        aria-label={`${alt} (불러오기 실패)`}
      >
        <ImageOff className="h-8 w-8" aria-hidden />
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
        sizes="(max-width: 768px) 100vw, 33vw"
        className="object-cover"
      />
    </div>
  );
}
