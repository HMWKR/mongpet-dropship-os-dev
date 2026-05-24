/**
 * 트렌드 어댑터 factory — env 기반 mock/live 분기.
 *
 * **활성화 룰** (`TREND_ADAPTER_MODE` env 우선):
 *   - `live` + NAVER_CLIENT_ID + NAVER_CLIENT_SECRET 모두 있으면 → NaverDatalabTrendAdapter
 *   - 그 외 (mock / 토큰 부재 / env 미설정) → MockTrendAdapter
 *
 * **fail-safe**: live 모드인데 토큰 누락 시 → mock 폴백 (throw 안 함, 운영 영향 0).
 */
import type { TrendAdapter } from './types.js';
import { MockTrendAdapter } from './mock.js';
import { NaverDatalabTrendAdapter } from './naver-datalab.js';

export function getTrendAdapter(): TrendAdapter {
  const mode = (process.env.TREND_ADAPTER_MODE ?? 'mock').toLowerCase();
  if (
    mode === 'live' &&
    process.env.NAVER_CLIENT_ID &&
    process.env.NAVER_CLIENT_SECRET
  ) {
    return new NaverDatalabTrendAdapter();
  }
  return new MockTrendAdapter();
}
