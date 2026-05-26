'use client';

/**
 * ChannelVariantsEditor — R29 Step 2-B-2 (김하은 fe-ui-developer).
 *
 * 운영자가 후보 상세에서 3채널(coupang/smartstore/gmarket) × 5축(copy/images/utm/pricing/policy)
 * channelVariants 를 직접 편집. PATCH /api/candidates/:id/channel-variants 호출.
 *
 * BE SSoT: `server/src/lib/channel-variants/validate.ts` (8 에러 코드).
 * 본 컴포넌트의 클라이언트 사이드 검증은 *UX 가이드* 만 — 실 판정은 BE 응답.
 *
 * 자기합리화 회피:
 *   ① "한 카피 모든 채널 적용" 차단 — 채널별 알고리즘 정합 카피 차등이 ROAS 보호 (R23-NEW-5 합의).
 *   ② "feeRate 입력 시 자동 default" 차단 — 운영자 명시 입력 필수 (0.078/0.0585/0.07 권장값 안내만).
 */
import { useState } from 'react';
import {
  useCandidateChannelVariants,
  type ChannelVariants,
  type ChannelVariantPayload,
} from '@/hooks/use-candidates';
import { ApiError } from '@/lib/api';

const CHANNELS = ['coupang', 'smartstore', 'gmarket'] as const;
type ChannelKey = (typeof CHANNELS)[number];
const CHANNEL_LABELS: Record<ChannelKey, string> = {
  coupang: '쿠팡',
  smartstore: '스마트스토어',
  gmarket: 'G마켓',
};
const FEE_RATE_DEFAULTS: Record<ChannelKey, number> = {
  coupang: 0.078,
  smartstore: 0.0585,
  gmarket: 0.07,
};

/** 8 에러 코드 → 한국어 메시지 매핑. */
const ERROR_LABELS: Record<string, string> = {
  UNKNOWN_CHANNEL_KEY: '허용 안 된 채널 키',
  COPY_MISSING: '채널 payload 가 올바른 객체가 아닙니다',
  COPY_INVALID: '카피(copy)는 공백 아닌 문자열 필수',
  IMAGES_MISSING: '이미지(images)는 URL 문자열 배열 필수',
  UTM_MISSING: 'UTM 문자열 필수 (공백 불가)',
  PRICING_MISSING: 'pricing.feeRate (숫자) 필수',
  PRICING_FEE_RATE_OUT_OF_RANGE: 'feeRate 는 0 ~ 0.2 범위',
  POLICY_MISSING: 'policy.allowAds (boolean) 필수',
};

interface ChannelVariantError {
  code: string;
  message: string;
  channel?: string;
}

interface Props {
  candidateId: string;
  initial?: ChannelVariants;
  /**
   * R29 Phase 2.3 (이서현 fe-lead, 2026-05-24) — 저장 성공 시 부모 콜백.
   *
   * 부모가 `sonner` toast 등으로 사용자 피드백 강화 (내장 '저장됨' 한 줄 표시는 보존).
   * 미제공 시 컴포넌트 내장 표시만 — backward-compat.
   *
   * 자기합리화 회피: '컴포넌트 내장 표시 제거 + onSuccess 만 사용' 차단 —
   * 부모가 prop 미제공 시 사용자 피드백 0 가 되므로 보존적 병기.
   */
  onSuccess?: () => void;
}

function emptyPayload(ch: ChannelKey): ChannelVariantPayload {
  return {
    copy: '',
    images: [],
    utm: `utm_source=${ch}&utm_medium=organic`,
    pricing: { feeRate: FEE_RATE_DEFAULTS[ch] },
    policy: { allowAds: true },
  };
}

export function ChannelVariantsEditor({ candidateId, initial, onSuccess }: Props) {
  const [activeTab, setActiveTab] = useState<ChannelKey>('coupang');
  const [variants, setVariants] = useState<ChannelVariants>(initial ?? {});
  const mutation = useCandidateChannelVariants(candidateId);

  const current = variants[activeTab];
  const errors = (mutation.error instanceof ApiError && Array.isArray((mutation.error as unknown as { details?: unknown }).details)
    ? ((mutation.error as unknown as { details: ChannelVariantError[] }).details)
    : []) satisfies ChannelVariantError[];

  function update<K extends keyof ChannelVariantPayload>(field: K, value: ChannelVariantPayload[K]) {
    const base = current ?? emptyPayload(activeTab);
    setVariants({ ...variants, [activeTab]: { ...base, [field]: value } });
  }

  function toggleChannel(ch: ChannelKey, enabled: boolean) {
    if (enabled) {
      setVariants({ ...variants, [ch]: variants[ch] ?? emptyPayload(ch) });
    } else {
      const next = { ...variants };
      delete next[ch];
      setVariants(next);
    }
  }

  function save() {
    mutation.mutate(
      { channelVariants: variants },
      {
        // R29 Phase 2.3 — 저장 성공 시 부모 callback 호출 (sonner toast 등).
        // mutation.isSuccess 의 컴포넌트 내장 '저장됨' 표시는 보존 (병기).
        onSuccess: () => onSuccess?.(),
      },
    );
  }

  const enabledChannels = CHANNELS.filter((c) => variants[c] !== undefined);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">채널별 발행 메타 (3채널 × 5축)</h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          활성 채널 {enabledChannels.length} / 3
        </span>
      </div>

      {/* 채널 활성화 토글 */}
      <div className="mb-3 flex gap-2">
        {CHANNELS.map((ch) => (
          <label key={ch} className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={variants[ch] !== undefined}
              onChange={(e) => toggleChannel(ch, e.target.checked)}
            />
            {CHANNEL_LABELS[ch]}
          </label>
        ))}
      </div>

      {/* 활성 탭 */}
      <div className="mb-3 flex border-b border-slate-200 dark:border-slate-700">
        {CHANNELS.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setActiveTab(ch)}
            className={`min-h-11 px-3 py-1 text-sm ${
              activeTab === ch ? 'border-b-2 border-blue-600 font-semibold' : 'text-slate-500 dark:text-slate-400'
            }`}
            disabled={variants[ch] === undefined}
          >
            {CHANNEL_LABELS[ch]}
          </button>
        ))}
      </div>

      {/* 5축 form (활성 채널일 때만) */}
      {current ? (
        <div className="space-y-3">
          <Field label="① 카피 (copy)" hint="채널 알고리즘 정합 — 동일 카피 사용 시 ROAS −50% 추정">
            <textarea
              value={current.copy}
              onChange={(e) => update('copy', e.target.value)}
              className="w-full min-h-11 rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm"
              rows={2}
              placeholder={CHANNEL_LABELS[activeTab] + ' 카피'}
            />
          </Field>

          <Field label="② 이미지 (images)" hint="URL 1줄당 1장">
            <textarea
              value={current.images.join('\n')}
              onChange={(e) =>
                update(
                  'images',
                  e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                )
              }
              className="w-full min-h-11 rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm font-mono"
              rows={3}
              placeholder="https://cdn.example.com/a.jpg"
            />
          </Field>

          <Field label="③ UTM (utm)" hint="utm_source=...&utm_medium=...&utm_campaign=...">
            <input
              type="text"
              value={current.utm}
              onChange={(e) => update('utm', e.target.value)}
              className="w-full min-h-11 rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm font-mono"
            />
          </Field>

          <Field label="④ feeRate (pricing.feeRate)" hint={`권장값 ${FEE_RATE_DEFAULTS[activeTab]} — 0 ~ 0.2 범위`}>
            <input
              type="number"
              step="0.001"
              min={0}
              max={0.2}
              value={current.pricing.feeRate}
              onChange={(e) => update('pricing', { feeRate: Number(e.target.value) })}
              className="w-32 min-h-11 rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm"
            />
          </Field>

          <Field label="⑤ 광고 허용 (policy.allowAds)" hint="SKU Ad Eligibility Gate">
            <label className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                checked={current.policy.allowAds}
                onChange={(e) => update('policy', { allowAds: e.target.checked })}
              />
              광고 허용
            </label>
          </Field>
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">위 체크박스로 {CHANNEL_LABELS[activeTab]} 채널을 활성화하세요.</p>
      )}

      {/* 에러 표시 — 8 에러 코드 한국어 매핑 */}
      {errors.length > 0 && (
        <ul className="mt-3 space-y-1 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-900">
          {errors.map((e, i) => (
            <li key={i}>
              <span className="font-semibold">[{e.channel ?? '-'}]</span> {ERROR_LABELS[e.code] ?? e.code}: {e.message}
            </li>
          ))}
        </ul>
      )}
      {mutation.error && errors.length === 0 && (
        <p className="mt-3 text-sm text-red-700">{mutation.error.message}</p>
      )}
      {mutation.isSuccess && (
        <p className="mt-3 text-sm text-green-700">저장됨</p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={save}
          disabled={mutation.isPending}
          className="min-h-11 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {mutation.isPending ? '저장 중…' : '저장'}
        </button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label className="text-xs font-medium text-slate-700 dark:text-slate-200">{label}</label>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
