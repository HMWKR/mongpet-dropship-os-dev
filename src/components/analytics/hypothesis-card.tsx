'use client';

/**
 * HypothesisCard — R22-2 (김하은). R12 매출 가설 1건 진행 상태 카드.
 *
 * BE 응답 (server/src/routes/analytics.ts L594-610) 형상:
 *   - status 3분기 (READY_TO_MEASURE / INSUFFICIENT_SAMPLE / PENDING_INFRA)
 *   - treatment/control count + sampleThreshold(=100) + sampleSufficient booleans
 *   - acceptThreshold (effect size 검증 완료 기준), partialThreshold (부분 적중)
 *   - firstEvalAt (T+30 또는 T+90), measurementStart (IMMEDIATE / T_PLUS_30)
 *
 * 정직 표기 (자기합리화 0):
 *   - 사용자 명세 "현재값 vs 목표값 / p-value + 통계적 유의성" 은 BE 가 아직 emit 하지 않는 정보.
 *     -> 본 카드는 *표본 수집 진행도* (treatment/control count / threshold 100) 만 시각화.
 *     -> "1차 평가 시점 이후 측정값 표시 예정" 명시. R23-1 이도윤 T+30 1차 측정 시 BE 응답 확장 의제.
 *   - "p-value 가 BE 미도래라 카드에서 생략" 의 미달 인정 — 카드 풋터에 "통계 검정 임계: n>=100 + p<0.05" 인용
 *     + 현재 표본 수만 진행 표기. BE 가 actualValue/pValue 도래 시 본 카드에 추가 의제.
 *
 * 상태 배지 3색 (사용자 명세 정합):
 *   - READY_TO_MEASURE    = blue   (즉시 측정 가능 — 표본 충분 + IMMEDIATE)
 *   - INSUFFICIENT_SAMPLE = amber  (표본 부족 — 누적 가속 조치 필요)
 *   - PENDING_INFRA       = slate  (인프라/시간 누적 대기 — T+30 누적 후 측정)
 *
 * 색상 단독 의존 회피 — 아이콘 + 한국어 라벨 + 카운트 3중 시각화 (색맹 안전).
 *
 * 접근성:
 *   - 카드 컨테이너 `role="region"` + `aria-label="<가설 ID> 진행 카드"`.
 *   - 진행률 게이지 `role="progressbar"` + aria-valuenow / valuetext (한국어 풀텍스트).
 *
 * Tailwind 표준 클래스만 — arbitrary value 0 (JIT 함정 회피, 인사이트 2026-05-24 정합).
 */
import { CheckCircle2, AlertTriangle, Clock, Calendar } from 'lucide-react';
import type { HypothesisValidationResponse, HypothesisStatus } from '@/types';

interface StatusMeta {
  label: string;
  badgeClass: string;
  gaugeClass: string;
  Icon: typeof CheckCircle2;
  iconClass: string;
}

const STATUS_META: Record<HypothesisStatus, StatusMeta> = {
  READY_TO_MEASURE: {
    label: '즉시 측정 가능',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    // R26-1 (R25-4 audit AGENDA-1): bg-blue-500 (2.21:1) → bg-a11y-info-bar (6.92:1 on slate-100)
    gaugeClass: 'bg-a11y-info-bar',
    Icon: CheckCircle2,
    iconClass: 'text-blue-700',
  },
  INSUFFICIENT_SAMPLE: {
    label: '표본 부족',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    gaugeClass: 'bg-a11y-warning-bar',
    Icon: AlertTriangle,
    iconClass: 'text-amber-700',
  },
  PENDING_INFRA: {
    label: '인프라/시간 대기',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
    gaugeClass: 'bg-a11y-neutral-bar',
    Icon: Clock,
    iconClass: 'text-slate-600',
  },
};

/**
 * 게이지 폭 — Tailwind 표준 클래스 13단계 양자화 (arbitrary value 회피).
 * KpiCard 와 동일 패턴 (인사이트 2026-05-24 SaturationGauge 13단계 정합).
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

/**
 * 표본 수집 진행도 계산.
 *
 * treatment/control 각 0~100% (threshold=100 기준) → 평균값 0~100%.
 * 둘 다 100+ 이면 100% (cap).
 */
function calcSampleProgress(
  treatmentCount: number,
  controlCount: number,
  threshold: number,
): number {
  const tPct = Math.min(100, (treatmentCount / threshold) * 100);
  const cPct = Math.min(100, (controlCount / threshold) * 100);
  return (tPct + cPct) / 2;
}

interface Props {
  data: HypothesisValidationResponse;
}

export function HypothesisCard({ data }: Props) {
  const {
    hypothesisId,
    hypothesis,
    target,
    treatment,
    control,
    sampleThreshold,
    sampleSufficient,
    firstEvalAt,
    measurementStart,
    acceptThreshold,
    partialThreshold,
    status,
  } = data;

  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  const progress = calcSampleProgress(
    treatment.count,
    control.count,
    sampleThreshold,
  );
  const widthClass = widthClassFromPercent(progress);

  // 스크린리더용 한국어 풀텍스트
  const ariaProgress = `표본 수집 진행 ${Math.round(progress)}%, treatment ${treatment.count}건 control ${control.count}건, 임계 ${sampleThreshold}건`;

  // effect size 백분율 표기
  const acceptPct = (acceptThreshold * 100).toFixed(1);
  const partialPct = (partialThreshold * 100).toFixed(1);

  return (
    <article
      role="region"
      aria-label={`${hypothesisId} 가설 진행 카드`}
      className="flex flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800"
    >
      {/* 헤더: 가설 ID + 상태 배지 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            {hypothesisId}
          </p>
          <h4 className="mt-0.5 text-sm font-semibold leading-tight text-slate-800 dark:text-slate-100">
            {hypothesis}
          </h4>
        </div>
        <span
          className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
        >
          <Icon className={`h-3 w-3 ${meta.iconClass}`} aria-hidden />
          {meta.label}
        </span>
      </div>

      {/* 목표 (treatment vs control 설명) */}
      <div className="rounded-md bg-slate-50 p-2.5 dark:bg-slate-900/50">
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">목표</p>
        <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100">{target}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-700 dark:text-slate-200">실험군:</span>{' '}
          {treatment.description}
        </p>
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-700 dark:text-slate-200">대조군:</span>{' '}
          {control.description}
        </p>
      </div>

      {/* 표본 수집 진행 + 게이지 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            표본 수집 ({sampleThreshold}건 임계)
          </span>
          <span className="tabular-nums text-slate-500 dark:text-slate-400">
            {Math.round(progress)}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          aria-valuetext={ariaProgress}
          aria-label={`${hypothesisId} 표본 수집 진행`}
          className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"
        >
          <div className={`h-full ${meta.gaugeClass} ${widthClass}`} />
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="tabular-nums text-slate-500 dark:text-slate-400">
            <span
              className={
                sampleSufficient.treatment
                  ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-400'
              }
            >
              treatment {treatment.count.toLocaleString('ko-KR')}
            </span>
            {' / '}
            <span
              className={
                sampleSufficient.control
                  ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-400'
              }
            >
              control {control.count.toLocaleString('ko-KR')}
            </span>
          </span>
        </div>
      </div>

      {/* effect size 임계 + 1차 평가 시점 (footer) */}
      <div className="border-t pt-2.5 dark:border-slate-700">
        <div className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Calendar
            className="mt-0.5 h-3 w-3 flex-shrink-0 text-slate-600 dark:text-slate-400"
            aria-hidden
          />
          <div className="flex-1">
            <p>
              1차 평가{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {firstEvalAt}
              </span>
              {measurementStart === 'T_PLUS_30' && (
                <span className="ml-1 text-slate-600 dark:text-slate-300">
                  (도입 후 T+30 누적 후 측정 시작)
                </span>
              )}
            </p>
            <p className="mt-0.5 leading-relaxed">
              검증 완료 임계{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {acceptPct}%
              </span>
              {' · '}
              부분 적중{' '}
              <span className="font-medium text-slate-600 dark:text-slate-300">{partialPct}%</span>
            </p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-600 dark:text-slate-300">
              통계 검정 임계: n ≥ {sampleThreshold} + p &lt; 0.05 (Welch t-test).
              측정값은 1차 평가 시점 이후 BE 응답 확장 시 표시 — R23-1 의제.
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
