'use client';

/**
 * 마진 시뮬레이션 패널 (P1-3, R11-3, 이서현).
 *
 * 후보 상세의 가격 패널 아래에 3개 시나리오(30% / 40% / 50%) 카드 + 채널 5종 셀렉터 + 부가세 토글.
 *
 * 시각 구조:
 *   1. 채널 셀렉터 + 부가세 토글 (헤더 한 줄)
 *   2. 3 시나리오 카드 (가로 그리드, 모바일 세로) — 현재 선택(targetMarginRate) 카드 강조
 *      각 카드:
 *        - 마진율 라벨 (30/40/50%)
 *        - 권장 판매가 (₩)
 *        - 실수령 (수수료 차감 후)
 *        - 실질 마진율 (실수령 기준)
 *   3. P1-7 placeholder — 경쟁 가격대(네이버쇼핑 최저~최고) 미구현 명시
 *
 * 채널/마진 룩업은 src/lib/channel-fees.ts SSoT — 본 컴포넌트는 표시 + 상태 관리만.
 *
 * Tailwind 표준 클래스만 사용 (arbitrary value 금지).
 */
import { useState, useMemo } from 'react';
import { Info } from 'lucide-react';
import {
  CHANNEL_FEES,
  CHANNEL_LABELS,
  getChannelFeeRate,
  simulateMargin,
  type ChannelCode,
} from '@/lib/channel-fees';

/**
 * 3 시나리오 마진율 — 사용자 명시 그대로(30/40/50%). 변경 시 사용자 확인 필요.
 */
const MARGIN_SCENARIOS = [0.3, 0.4, 0.5] as const;

interface Props {
  /** 후보 pricing — supplyPrice/shippingFee/targetMarginRate. */
  pricing: {
    supplyPrice: number;
    shippingFee: number;
    targetMarginRate: number;
  };
}

export function MarginSimulator({ pricing }: Props) {
  const [channel, setChannel] = useState<ChannelCode>('COUPANG');
  const [includeVat, setIncludeVat] = useState(false);

  // 의류 카테고리 가정 (후보 도메인 1차 카테고리, CLAUDE.md 18 lock #1). 향후 다른 카테고리 도래 시 prop 으로 받음.
  const channelFeeRate = useMemo(() => getChannelFeeRate(channel, 'apparel'), [channel]);

  /** 3 시나리오 동시 계산 — 운영자 비교 시각. */
  const scenarios = useMemo(
    () =>
      MARGIN_SCENARIOS.map((rate) => ({
        rate,
        result: simulateMargin({
          supplyPrice: pricing.supplyPrice,
          shippingFee: pricing.shippingFee,
          marginRate: rate,
          channelFeeRate,
          includeVat,
        }),
      })),
    [pricing.supplyPrice, pricing.shippingFee, channelFeeRate, includeVat],
  );

  /** 현재 후보가 선택한 마진율과 가장 가까운 시나리오 — 강조용. */
  const activeRate = useMemo(() => {
    const target = pricing.targetMarginRate;
    return MARGIN_SCENARIOS.reduce((closest, r) =>
      Math.abs(r - target) < Math.abs(closest - target) ? r : closest,
    );
  }, [pricing.targetMarginRate]);

  return (
    <section
      className="rounded-lg border bg-white dark:bg-slate-900 p-5"
      aria-label="마진 시뮬레이션"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">마진 시뮬레이션</h3>
        <div className="flex flex-wrap items-center gap-3">
          {/* 채널 셀렉터 */}
          <label htmlFor="channel-select" className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            채널
            <select
              id="channel-select"
              value={channel}
              onChange={(e) => setChannel(e.target.value as ChannelCode)}
              className="rounded-md border bg-white dark:bg-slate-900 px-2 py-1 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {(Object.keys(CHANNEL_FEES) as ChannelCode[]).map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]} ({formatPercent(getChannelFeeRate(c, 'apparel'))})
                </option>
              ))}
            </select>
          </label>
          {/* 부가세 토글 */}
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeVat}
              onChange={(e) => setIncludeVat(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
              aria-label="부가세 10% 포함 토글"
            />
            부가세(VAT 10%) 포함
          </label>
        </div>
      </div>

      {/* 채널 안내 한 줄 — 운영자가 수수료가 어디서 왔는지 즉시 확인 */}
      <p className="mb-3 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
        <span>
          <strong className="font-medium text-slate-700 dark:text-slate-200">{CHANNEL_LABELS[channel]}</strong> 의류 카테고리 수수료{' '}
          <span className="tabular-nums">{formatPercent(channelFeeRate)}</span> 적용. 권장 판매가 = (공급가+배송비)×(1+마진율) ÷
          (1-수수료율){includeVat ? ' × 1.10' : ''}.
        </span>
      </p>

      {/* 3 시나리오 카드 그리드 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {scenarios.map(({ rate, result }) => {
          const isActive = rate === activeRate;
          return (
            <ScenarioCard
              key={rate}
              marginRate={rate}
              result={result}
              isActive={isActive}
            />
          );
        })}
      </div>

      {/* P1-7 placeholder — 경쟁 가격대 미구현 명시 (자기합리화 금지 — 명시 placeholder) */}
      <div
        className="mt-4 rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3"
        role="note"
        aria-label="경쟁 가격대 영역 미구현 안내"
      >
        <p className="text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">경쟁 가격대 (네이버쇼핑 최저~최고)</span> — P1-7 미구현(트렌드
          어댑터 연동 대기). 다음 라운드(R12)에서 실측 데이터로 채워집니다.
        </p>
      </div>
    </section>
  );
}

interface ScenarioCardProps {
  marginRate: number;
  result: ReturnType<typeof simulateMargin>;
  isActive: boolean;
}

function ScenarioCard({ marginRate, result, isActive }: ScenarioCardProps) {
  const baseClass =
    'rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary';
  // 활성 카드는 primary 보더 + 약한 배경 강조. 비활성은 슬레이트.
  // primary on slate-50 ≈ 충분한 대비 + 라벨은 항상 slate-700+ (AA 충족).
  const toneClass = isActive
    ? 'border-primary bg-primary/5'
    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900';

  return (
    <article
      className={`${baseClass} ${toneClass}`}
      aria-label={`마진 ${Math.round(marginRate * 100)}% 시나리오${isActive ? ' (현재 선택)' : ''}`}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">마진 {Math.round(marginRate * 100)}%</span>
        {isActive && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-white">
            현재 선택
          </span>
        )}
      </div>
      <dl className="space-y-1.5 text-xs">
        <div className="flex justify-between">
          <dt className="text-slate-500 dark:text-slate-400">권장 판매가</dt>
          <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
            ₩{result.recommendedSalePrice.toLocaleString('ko-KR')}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500 dark:text-slate-400">실수령</dt>
          <dd className="tabular-nums text-slate-700 dark:text-slate-200">
            ₩{result.netProceeds.toLocaleString('ko-KR')}
          </dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1.5">
          <dt className="text-slate-500 dark:text-slate-400">실질 마진</dt>
          <dd className="tabular-nums font-medium text-slate-700 dark:text-slate-200">
            ₩{result.netMargin.toLocaleString('ko-KR')}{' '}
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              ({(result.effectiveMarginRate * 100).toFixed(1)}%)
            </span>
          </dd>
        </div>
        {result.vatApplied && (
          <p className="pt-1 text-[10px] leading-tight text-slate-500 dark:text-slate-400">
            * 부가세 10% 별도 — 사업자 납부 후 실수령 표시
          </p>
        )}
      </dl>
    </article>
  );
}

/** 소수 → 'N.NN%' 포맷. */
function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}
