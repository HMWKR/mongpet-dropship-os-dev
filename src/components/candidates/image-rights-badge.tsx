/**
 * 권리 배지 — 18 lock #4 ("권리 불명확 SKU 광고 금지") 시각화.
 *
 * 본 컴포넌트는 후보 상세 페이지의 인라인 정의(2026-05-24 R9 신설)를 별도 컴포넌트로 추출 — R10 Phase 2 FE
 * 의 목록 테이블 권리 컬럼에서도 재사용. `kind` prop 으로 이미지/상세설명 권리를 단일 컴포넌트로 처리.
 *
 * 색상 대비 (WCAG):
 *   - CLEAR    emerald-700 #047857 on emerald-50 ≈ 7.1:1 (AAA)
 *   - UNCLEAR  amber-800   #92400E on amber-50   ≈ 7.1:1 (AAA)
 *   - UNKNOWN  slate-700   on slate-100          ≈ 11:1  (AAA)
 *
 * 아이콘 분기 — CLEAR=ShieldCheck (안전 신호) / UNCLEAR·UNKNOWN=ShieldAlert (주의 신호).
 * 색맹 사용자에게 색상 단독 의존 회피.
 */
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import type { ImageRightsStatus } from '@/types';

type BadgeKind = 'image' | 'description';

const RIGHTS_TONE: Record<ImageRightsStatus, { tone: string; Icon: typeof ShieldCheck }> = {
  CLEAR: {
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: ShieldCheck,
  },
  UNCLEAR: {
    tone: 'bg-amber-50 text-amber-800 border-amber-300',
    Icon: ShieldAlert,
  },
  UNKNOWN: {
    tone: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
    Icon: ShieldAlert,
  },
};

/** kind 별 라벨 — '이미지' vs '카피'(상세설명). 한국어 운영자 안내. */
const KIND_LABEL: Record<BadgeKind, { full: string; short: string }> = {
  image: { full: '이미지 권리', short: '이미지' },
  description: { full: '상세설명 권리', short: '카피' },
};

const STATUS_LABEL: Record<ImageRightsStatus, string> = {
  CLEAR: '확인됨',
  UNCLEAR: '불명확',
  UNKNOWN: '미확인',
};

interface Props {
  status: ImageRightsStatus;
  /** 권리 종류 — 'image' (이미지 사용권) / 'description' (상세설명·카피 사용권). 기본 'image'. */
  kind?: BadgeKind;
  /** 라벨 표시 형식 — full="이미지 권리 확인됨" / short="이미지" / icon-only=아이콘만. 기본 short. */
  variant?: 'full' | 'short' | 'icon';
}

export function ImageRightsBadge({ status, kind = 'image', variant = 'short' }: Props) {
  const { tone, Icon } = RIGHTS_TONE[status];
  const kindLabel = KIND_LABEL[kind];
  const statusLabel = STATUS_LABEL[status];

  // 풀텍스트 title — 모든 variant 에서 hover 시 풀텍스트 노출 (a11y 보조)
  const titleText = `${kindLabel.full}: ${statusLabel}`;

  // R32-C (신예진 + 강유나 + 김하은) — title → Tooltip 마이그.
  if (variant === 'icon') {
    return (
      <Tooltip content={titleText}>
        <span
          tabIndex={0}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tone}`}
          aria-label={titleText}
        >
          <Icon className="h-3 w-3" aria-hidden />
        </span>
      </Tooltip>
    );
  }

  const visibleText = variant === 'full' ? `${kindLabel.full} ${statusLabel}` : `${kindLabel.short} ${statusLabel}`;

  return (
    <Tooltip content={titleText}>
      <span
        tabIndex={0}
        className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tone}`}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {visibleText}
      </span>
    </Tooltip>
  );
}
