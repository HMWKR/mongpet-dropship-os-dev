/**
 * 네이버 데이터랩 트렌드 어댑터 — 호출 골격 (실 호출 X, TODO).
 *
 * **R11-4 P1-6 (2026-05-24, 김태훈)** — gap-analysis §4-B P1-6.
 *
 * 본 파일은 *인터페이스 + 호출 골격* 만 제공한다. 실제 네이버 데이터랩 API 호출은
 * 다음 조건이 모두 충족된 후 별도 PR 에서 활성화:
 *   1. 네이버 개발자 센터에서 어플리케이션 등록 + Client ID/Secret 발급
 *   2. 네이버 데이터랩 API 검색어 트렌드 + 쇼핑인사이트 약관 검토
 *   3. 호출 제한 검증: 무료 1,000회/일 (네이버 데이터랩 공식 — 별도 PR 에서 재확인 필요)
 *   4. 환경변수 NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 안전 보관 (12-factor)
 *   5. 응답 캐싱 전략 (Redis TTL 24h 권장 — 동일 키워드 반복 호출 회피)
 *
 * **현 단계 동작**: fetchTrend 가 항상 null 반환 → 호출자가 mock fallback 또는 0.5 중립.
 *
 * **응답 매핑 의도** (네이버 데이터랩 검색어 트렌드 API v1):
 *   - POST https://openapi.naver.com/v1/datalab/search
 *   - request body: { startDate, endDate, timeUnit:"month", keywordGroups:[{groupName, keywords:[]}] }
 *   - response: { results: [{ title, keywords, data: [{period, ratio}] }] }
 *     → ratio 는 0~100 상대 점수 (그룹 내 최대를 100 으로 정규화) → /100 으로 [0,1] 매핑
 *   - 시즌성: 12개월 data 의 ratio 표준편차/평균 → 본 어댑터 가공 책임
 *   - 모멘텀: 최근 3개월 평균 / 직전 3개월 평균 → clamp [0, 1]
 */
import type { TrendAdapter, TrendResult, TrendSource } from './types.js';

/**
 * 실 monthly 데이터 기반 nextPeakMonth 계산 — mock.ts 의 computeNextPeakMonth 와 동형 패턴.
 *
 * 동작:
 *   - 지난 12개월 monthly entries 의 month("YYYY-MM") 에서 월 인덱스(0~11) 추출 + 최대 volume 매핑.
 *   - 현재 월의 다음 12개월(strictly after) 중 가장 큰 volume 월 선택.
 *   - 미래 연도 보정: 선택 인덱스 <= 현재 월 → 다음 해.
 *
 * 정합 규약:
 *   - 호출자 책임: seasonality >= 0.5 일 때만 호출. 그 외엔 undefined.
 *   - monthly 가 비거나 모든 volume 0 → undefined.
 */
function computeNaverNextPeakMonth(
  monthly: Array<{ month: string; volume: number }>,
  now: Date,
): string | undefined {
  if (monthly.length === 0) return undefined;
  const monthVolumes = new Map<number, number>();
  for (const m of monthly) {
    const idx = parseInt(m.month.slice(5, 7), 10) - 1;
    if (Number.isNaN(idx) || idx < 0 || idx > 11) continue;
    monthVolumes.set(idx, Math.max(monthVolumes.get(idx) ?? 0, m.volume));
  }
  const currentMonth = now.getUTCMonth();
  let bestIdx = -1;
  let bestVolume = -1;
  for (let offset = 1; offset <= 12; offset += 1) {
    const idx = (currentMonth + offset) % 12;
    const vol = monthVolumes.get(idx) ?? 0;
    if (vol > bestVolume) {
      bestVolume = vol;
      bestIdx = idx;
    }
  }
  if (bestIdx === -1 || bestVolume <= 0) return undefined;
  const year = now.getUTCFullYear() + (bestIdx <= currentMonth ? 1 : 0);
  const monthStr = String(bestIdx + 1).padStart(2, '0');
  return `${year}-${monthStr}-01`;
}

/**
 * 네이버 데이터랩 어댑터 — 현 단계 비활성 (실 API 호출 안 함).
 *
 * 다음 라운드 활성화 체크리스트 (`docs/integration/trend-competition-adapters.md` 참조):
 *   [ ] 환경변수 검증
 *   [ ] HTTPS POST 호출 + signature 헤더
 *   [ ] 응답 파싱 + clamp
 *   [ ] 에러 처리 (4xx/5xx/timeout) — 모두 null 반환 (fail-safe)
 *   [ ] 캐싱 (Redis or in-memory TTL)
 *   [ ] 호출 제한 모니터링 (1,000회/일)
 */
export class NaverDatalabTrendAdapter implements TrendAdapter {
  readonly source: TrendSource = 'naver-datalab';

  async fetchTrend(keyword: string, category?: string): Promise<TrendResult | null> {
    const clientId = process.env.NAVER_CLIENT_ID;
    const clientSecret = process.env.NAVER_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return null; // 환경변수 부재 — fail-safe
    }
    const trimmed = keyword.trim();
    if (!trimmed) {
      return null;
    }

    try {
      const now = new Date();
      const endDate = now.toISOString().slice(0, 10);
      const startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const response = await fetch('https://openapi.naver.com/v1/datalab/search', {
        method: 'POST',
        headers: {
          'X-Naver-Client-Id': clientId,
          'X-Naver-Client-Secret': clientSecret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate,
          endDate,
          timeUnit: 'month',
          keywordGroups: [{ groupName: trimmed, keywords: [trimmed] }],
        }),
      });

      if (!response.ok) {
        return null; // 4xx/5xx — fail-safe
      }

      const json = (await response.json()) as {
        results?: Array<{ data?: Array<{ period: string; ratio: number }> }>;
      };
      const data = json?.results?.[0]?.data ?? [];
      if (data.length === 0) return null;

      const monthly = data.map((d) => ({
        month: d.period.slice(0, 7),
        volume: d.ratio, // 0~100 상대 점수
      }));

      const ratios = monthly.map((m) => m.volume);
      const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
      const variance =
        ratios.reduce((acc, r) => acc + (r - mean) ** 2, 0) / ratios.length;
      const seasonality = Math.min(1, Math.sqrt(variance) / Math.max(1, mean));

      const recentAvg = ratios.slice(-3).reduce((a, b) => a + b, 0) / 3;
      const prevAvg = ratios.slice(-6, -3).reduce((a, b) => a + b, 0) / 3;
      const momentum = prevAvg > 0 ? Math.min(1, recentAvg / prevAvg / 2) : 0.5;

      const trendScore = Math.max(0, Math.min(1, recentAvg / 100));

      // category 는 향후 별 PR (네이버 쇼핑인사이트 API 통합 시) 활용 — 현재는 검색어 트렌드만.
      void category;

      const result: TrendResult = {
        keyword: trimmed,
        trendScore,
        momentum,
        monthly,
        seasonality,
        collectedAt: new Date(),
      };
      // R30 — seasonality 강할 때만 nextPeakMonth 채움 (mock.ts 와 동일 임계 0.5).
      if (seasonality >= 0.5) {
        const nextPeakMonth = computeNaverNextPeakMonth(monthly, now);
        if (nextPeakMonth) {
          result.nextPeakMonth = nextPeakMonth;
        }
      }
      return result;
    } catch {
      return null; // 네트워크/파싱 실패 — fail-safe (호출자가 mock fallback 또는 0.5 중립)
    }
  }
}
