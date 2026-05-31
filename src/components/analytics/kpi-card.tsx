'use client';

/**
 * KpiCard — R16-1 (김하은). KPI 카드 1장.
 *
 * 5 KPI (kpi-dashboard.md §1-1):
 *   1. AI 피팅 시작률    (PRD §18 #9 — 1순위, 추가 강조 톤)
 *   2. 후보 → 승인 전환율
 *   3. 승인 → Export 전환율
 *   4. Export → petshop 게시 전환율
 *   5. Sourcing run 당 ROI (KRW/hour)
 *
 * 시각 분기 — kpi-dashboard.md §1-2 + §1-1 임계:
 *   - value === null     : neutral (slate-200) + "N/A" (표본 부족, 자기합리화 0 트렌드 생략 금지 정합)
 *   - value >= target    : success (emerald) + "목표 달성"
 *   - value >= alert     : warning (amber) + "목표 미달"
 *   - value <  alert     : danger (red) + "경보 임계 미달"
 *
 * 우선순위 강조 (`primary` prop):
 *   - PRD §18 #9 — AI 피팅 시작률만 primary=true. 카드 헤더에 별 표시 + 큰 폰트 + 별 보더.
 *   - 1순위 KPI 의 시각 강조가 운영자 시선 first paint 방향성을 결정.
 *
 * 접근성:
 *   - 카드 컨테이너 `role="region"` + `aria-label="<라벨> KPI 카드"`.
 *   - 게이지는 `role="meter"` + aria-valuenow / valuetext (한국어 풀텍스트 청취).
 *   - 색상 단독 의존 회피 — tier 라벨 텍스트 항상 병기 ("목표 달성"/"경보").
 *
 * Tailwind 표준 클래스만 — arbitrary value 0 (JIT 함정 회피).
 */
import { Star, Target, AlertTriangle, Minus, TrendingUp, TrendingDown } from 'lucide-react';
import type { KpiCard as KpiCardType } from '@/types';

type Tier = 'success' | 'warning' | 'danger' | 'neutral';

interface TierMeta {
  label: string;
  badgeClass: string;
  gaugeClass: string;
  Icon: typeof Star;
  iconClass: string;
}

const TIER_META: Record<Tier, TierMeta> = {
  success: {
    label: '목표 달성',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    // R26-1 (R25-4 audit AGENDA-1): bg-emerald-500 (1.65:1) → bg-a11y-success-bar (3:1+ 보장)
    gaugeClass: 'bg-a11y-success-bar',
    Icon: Target,
    iconClass: 'text-emerald-700',
  },
  warning: {
    label: '목표 미달',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    gaugeClass: 'bg-a11y-warning-bar',
    Icon: TrendingUp,
    iconClass: 'text-amber-700',
  },
  danger: {
    label: '경보 임계 미달',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    gaugeClass: 'bg-a11y-danger-bar',
    Icon: AlertTriangle,
    iconClass: 'text-red-700',
  },
  neutral: {
    label: '표본 부족',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    gaugeClass: 'bg-slate-400',
    Icon: Minus,
    iconClass: 'text-slate-600',
  },
};

/**
 * value 와 임계로 tier 분기. null → neutral (kpi-dashboard.md §1-2 트렌드 표시 N/A 명시).
 */
function classifyTier(value: number | null, target: number, alert: number): Tier {
  if (value === null) return 'neutral';
  if (value >= target) return 'success';
  if (value >= alert) return 'warning';
  return 'danger';
}

/**
 * KPI 값 포맷 — ID 별 분기.
 *
 * - sourcing_roi : KRW 통화 (locale 'ko-KR').
 * - 그 외 4종    : 비율(0~1) → 백분율 1자리 ("23.4%").
 * - null         : "N/A" (자기합리화 0 — 표본 부족 시 트렌드 생략 금지 정합).
 */
function formatValue(id: string, value: number | null): string {
  if (value === null) return 'N/A';
  if (id === 'sourcing_roi') {
    return `${Math.round(value).toLocaleString('ko-KR')} 원/h`;
  }
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * 게이지 폭 — Tailwind 표준 클래스 13단계로 양자화 (arbitrary value 회피).
 *
 * value 가 비율(0~1) 인 경우(KPI #1~#4): target 100% = full → 0~target 100%.
 * sourcing_roi 는 target 50,000 기준 0~150% 범위 → 100% cap.
 *
 * 인사이트 2026-05-24 SaturationGauge 의 13단계 클래스 패턴 그대로.
 */
const WIDTH_CLASSES = [
  'w-0',
  'w-1/12',
  'w-2/12',
  'w-3/12',
  'w-4/12',
  'w-5/12',
  'w-6/12',
  'w-7/12',
  'w-8/12',
  'w-9/12',
  'w-10/12',
  'w-11/12',
  'w-full',
] as const;

function widthClassFromPercent(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const idx = Math.round((clamped / 100) * 12);
  return WIDTH_CLASSES[idx]!;
}

function gaugePercent(id: string, value: number | null, target: number): number {
  if (value === null) return 0;
  if (id === 'sourcing_roi') {
    // target=50,000 기준 — 100% cap.
    return Math.min(100, (value / target) * 100);
  }
  // 비율 KPI: target 자체 위치를 100% 정렬 — 직관적으로 target 까지 채워지는 시각화.
  return Math.min(100, (value / target) * 100);
}

interface Props {
  kpi: KpiCardType;
  /** PRD §18 #9 1순위 강조 (AI 피팅 시작률 전용). */
  primary?: boolean;
}

export function KpiCard({ kpi, primary = false }: Props) {
  const { id, label, value, target, alert, meta } = kpi;
  const tier = classifyTier(value, target, alert);
  const meta_ = TIER_META[tier];
  const Icon = meta_.Icon;
  const pct = gaugePercent(id, value, target);
  const widthClass = widthClassFromPercent(pct);
  const formatted = formatValue(id, value);

  // 스크린리더용 한국어 풀텍스트 — aria-valuetext 가 보조 청취.
  const aria =
    value === null
      ? `${label} 표본 부족 — 데이터 N/A`
      : `${label} ${formatted}, ${meta_.label}, 목표 ${formatValue(id, target)}`;

  // 표시할 부가 카운트 (BE meta) — 비율 KPI 의 분자/분모 표시.
  const metaText = meta ? buildMetaText(id, meta) : null;

  return (
    <article
      role="region"
      aria-label={`${label} KPI 카드`}
      className={
        primary
          ? 'flex flex-col gap-3 rounded-lg border-2 border-primary bg-white p-5 shadow-sm dark:border-primary-400 dark:bg-slate-800'
          : 'flex flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800'
      }
    >
      {/* 헤더: 라벨 + (primary 시) 별표 + tier 배지 */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {primary && (
            <Star
              className="h-4 w-4 fill-amber-400 text-amber-400"
              aria-label="1순위 KPI"
            />
          )}
          <h3
            className={
              primary
                ? 'text-sm font-semibold text-slate-800 dark:text-slate-100'
                : 'text-sm font-medium text-slate-600 dark:text-slate-300'
            }
          >
            {label}
          </h3>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta_.badgeClass}`}
        >
          <Icon className={`h-3 w-3 ${meta_.iconClass}`} aria-hidden />
          {meta_.label}
        </span>
      </div>

      {/* 메인 값 */}
      <div>
        <p
          className={
            primary
              ? 'text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-50'
              : 'text-2xl font-bold tabular-nums text-slate-800 dark:text-slate-100'
          }
          aria-label={aria}
        >
          {formatted}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
          목표 <span className="font-medium text-slate-700 dark:text-slate-200">{formatValue(id, target)}</span>
          {value !== null && (
            <>
              {' · '}
              경보 <span className="font-medium text-slate-700 dark:text-slate-200">{formatValue(id, alert)}</span>
            </>
          )}
        </p>
        {/* HBA O1-D — vs 이전 기간 추세 (양쪽 표본 존재 시만 BE 가 trend 부여). */}
        {kpi.trend && (
          <p className="mt-1 flex items-center gap-1 text-[11px]">
            {kpi.trend.direction === 'UP' ? (
              <TrendingUp className="h-3 w-3 text-emerald-600" aria-hidden />
            ) : kpi.trend.direction === 'DOWN' ? (
              <TrendingDown className="h-3 w-3 text-red-600" aria-hidden />
            ) : (
              <Minus className="h-3 w-3 text-slate-400" aria-hidden />
            )}
            <span
              className={
                kpi.trend.direction === 'UP'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : kpi.trend.direction === 'DOWN'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400'
              }
            >
              {kpi.trend.direction === 'FLAT'
                ? '이전 기간과 보합'
                : `이전 기간 대비 ${
                    kpi.trend.deltaPercent !== undefined
                      ? `${kpi.trend.deltaPercent > 0 ? '+' : ''}${kpi.trend.deltaPercent.toFixed(1)}%`
                      : kpi.trend.delta > 0
                        ? '상승'
                        : '하락'
                  }`}
            </span>
          </p>
        )}
      </div>

      {/* 게이지 — value null 시도 트랙만 표시 (시각 일관성). */}
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={aria}
        aria-label={`${label} 게이지`}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"
      >
        <div className={`h-full ${meta_.gaugeClass} ${widthClass}`} />
      </div>

      {/* 보조 카운트 — BE meta (approve_rate 의 total/approved 등). */}
      {metaText && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{metaText}</p>
      )}
    </article>
  );
}

/**
 * BE meta 카운트 → 한국어 보조 텍스트.
 *
 * - approve_rate: { total, approved } → "후보 N건 중 M건 승인"
 * - export_rate : { approved, exported } → "승인 M건 중 K건 Export"
 * - publish_rate: { total, published } → "Export N건 중 P건 게시"
 * - 그 외       : null (보조 텍스트 미노출)
 */
function buildMetaText(id: string, meta: Record<string, number>): string | null {
  if (id === 'approve_rate' && 'total' in meta && 'approved' in meta) {
    return `후보 ${meta.total!.toLocaleString('ko-KR')}건 중 ${meta.approved!.toLocaleString('ko-KR')}건 승인`;
  }
  if (id === 'export_rate' && 'approved' in meta && 'exported' in meta) {
    return `승인 ${meta.approved!.toLocaleString('ko-KR')}건 중 ${meta.exported!.toLocaleString('ko-KR')}건 Export`;
  }
  if (id === 'publish_rate' && 'total' in meta && 'published' in meta) {
    return `Export ${meta.total!.toLocaleString('ko-KR')}건 중 ${meta.published!.toLocaleString('ko-KR')}건 게시`;
  }
  return null;
}
