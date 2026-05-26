'use client';

/**
 * Watermark Overlay — R19-4 (김하은, 이준혁 R18-4 BE 후속).
 *
 * 이미지 위에 워터마크 감지 영역을 dual-stroke 박스 + 타입 라벨로 표시.
 *
 * 좌표 시스템:
 *   - BE 가 0~1 정규화 좌표 emit (x/y/width/height).
 *   - FE 가 `style={{ left: x*100+'%', top: y*100+'%', width: width*100+'%', height: height*100+'%' }}`
 *     로 컨테이너 크기에 무관 정확 위치.
 *
 * R26-2 AGENDA-4 (H-03) WCAG 1.4.11 / 1.3.1 / 4.1.2 보강:
 *   - **dual-stroke**: 내부 흰색 1px ring + 외부 컬러 2px border — 임의 사용자 이미지 배경 위에서도
 *     대비 3:1 확보 (사용자 이미지가 흰색이면 흰 ring 사라지지만 컬러 border 가, 컬러 이미지면
 *     컬러 border 가 묻혀도 흰 ring 이 경계 확보).
 *   - **region aria-label**: 각 region 에 풀텍스트 라벨 + role="img" — 스크린리더가 영역별
 *     정보 (type / text / confidence) 직접 청취. 기존 container 단일 aria-label 만으로는
 *     N건의 개별 정보 손실 (WCAG 1.3.1).
 *
 * 타입별 색상 (Tailwind 표준 클래스만):
 *   - TEXT  : 빨강 (red-600 border + red-500/20 bg + ring-white) — 가장 흔한 워터마크.
 *   - LOGO  : 주황 (orange-600 border + orange-500/20 bg + ring-white).
 *   - STAMP : 자주색 (purple-600 border + purple-500/20 bg + ring-white).
 *   - OTHER : 회색 (slate-600 border + slate-500/20 bg + ring-white).
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 * style 속성으로 동적 좌표만 inline (Tailwind 동적 좌표 클래스 무한 다양 회피).
 */
import type { WatermarkDetectionRegion } from '@/types';

const REGION_COLORS: Record<
  string,
  { border: string; bg: string; label: string; abbrev: string }
> = {
  TEXT: {
    // border-2 + ring-1 dual stroke: 흰색 inner ring + 컬러 outer border (WCAG 1.4.11 H-03)
    border: 'border-red-600 ring-1 ring-inset ring-white',
    bg: 'bg-red-500/20',
    label: '텍스트 워터마크',
    abbrev: '텍스트',
  },
  LOGO: {
    border: 'border-orange-600 ring-1 ring-inset ring-white',
    bg: 'bg-orange-500/20',
    label: '로고 워터마크',
    abbrev: '로고',
  },
  STAMP: {
    border: 'border-purple-600 ring-1 ring-inset ring-white',
    bg: 'bg-purple-500/20',
    label: '직인/도장',
    abbrev: '직인',
  },
  OTHER: {
    border: 'border-slate-600 ring-1 ring-inset ring-white',
    bg: 'bg-slate-500/20',
    label: '기타 워터마크',
    abbrev: '기타',
  },
};

function getRegionColor(type: string) {
  return REGION_COLORS[type] ?? REGION_COLORS.OTHER;
}

interface Props {
  regions: WatermarkDetectionRegion[];
  /** overlay 라벨 표시 여부 — default true. 썸네일 같은 작은 영역에선 false. */
  showLabel?: boolean;
  /**
   * BE WatermarkDetectionResult.confidence 0~1 (result-level — region 공통).
   * 호출부에서 결과 단위 신뢰도를 전달하면 각 region aria-label 에 포함.
   * 미전달 시 '미측정' 표기.
   */
  confidence?: number;
}

export function WatermarkOverlay({ regions, showLabel = true, confidence }: Props) {
  if (regions.length === 0) return null;

  // 신뢰도 0~1 → 백분율 텍스트 (result-level, region 공통)
  const confidencePct =
    typeof confidence === 'number'
      ? `${Math.round(confidence * 100)}%`
      : '미측정';

  return (
    <div
      className="pointer-events-none absolute inset-0"
      role="img"
      aria-label={`워터마크 ${regions.length}건 감지 (신뢰도 ${confidencePct})`}
    >
      {regions.map((region, idx) => {
        const colors = getRegionColor(region.type);
        // WCAG 1.3.1 + 4.1.2 — 각 region 의 의미 단위 정보 (type / text / confidence) SR 청취
        const regionAriaLabel = `워터마크 감지 영역 ${idx + 1}: ${colors.label}${
          region.text ? ` "${region.text}"` : ''
        } (신뢰도 ${confidencePct})`;
        return (
          // R33-A (신예진 + 강유나 + 김하은) — title 제거.
          //   `aria-label` 영속 (regionAriaLabel) — SR 청취 영역 보존.
          //   시각 hover 보조는 외부 패널 (watermark-panel) 의 region.text 표시로 cover.
          <div
            key={`${region.type}-${region.x}-${region.y}-${idx}`}
            role="img"
            aria-label={regionAriaLabel}
            className={`absolute border-2 ${colors.border} ${colors.bg}`}
            style={{
              left: `${region.x * 100}%`,
              top: `${region.y * 100}%`,
              width: `${region.width * 100}%`,
              height: `${region.height * 100}%`,
            }}
          >
            {showLabel && (
              <span
                className={`absolute -top-5 left-0 inline-block whitespace-nowrap rounded-sm border ${colors.border} bg-white dark:bg-slate-900 px-1 text-[10px] font-semibold text-slate-800 dark:text-slate-100 shadow-sm`}
                aria-hidden
              >
                {colors.abbrev}
                {region.text ? `: ${region.text}` : ''}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
