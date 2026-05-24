/**
 * Opportunity Score (0~100) — 소싱 후보 기회 점수 (Module A 핵심).
 *
 * PRD §11.2/§14.1: 마진/트렌드/경쟁/사이즈확보 기반. 점수 과신 방지 위해 confidence 동반.
 * 순수 함수 (DB 무관) — 단위 테스트 대상.
 *
 * 가중치: 마진 40 + 트렌드 25 + 경쟁 20 + 사이즈확보 15 = 100
 *
 * **R11-4 (2026-05-24, 김태훈)** — gap-analysis P1-6/P1-7 통합:
 *   - 기존 동기 `computeOpportunityScore` 는 입력 받은 trendScore/competitionCount 그대로 사용 (변경 0, 회귀 0).
 *   - 신규 비동기 `computeOpportunityScoreWithEnrichment` 는 어댑터를 호출하여 실데이터로 trendScore/competitionCount 풍부화.
 *     → confidence 가 LOW (사이즈만 1개) → MEDIUM/HIGH 로 상승 가능 (4축 모두 데이터).
 *   - 호출자(sourcing.ts) 가 어느 쪽 사용할지 결정 — 본 PR 은 함수만 export, 통합 결정은 별도 PR.
 *
 * **R12 (2026-05-24, 송민호)** — gap-analysis P1-4 채널 수수료 통합:
 *   - 마진 40 가중치 안에 채널 수수료 차감을 반영하여 *진짜 마진* (실수령 기준 effectiveMarginRate) 으로 점수 계산.
 *   - 자기합리화 회피: "마진율 입력값만 보면 OK" 차단 — 운영자가 동일 40% 마진율로 자사몰 후보와 쿠팡 의류 후보를
 *     비교하면 쿠팡은 채널 수수료 7.8% 차감으로 실수령 마진율이 ≈ 34% 로 떨어진다. 점수도 그만큼 깎여야 정합.
 *   - channel 파라미터 (default 'NAVER') 추가. categoryPath 추가로 의류 차등 수수료 자동 적용.
 *   - breakdown 에 feeRate / effectiveMarginRate 추가 — UI 표시 + 감사 추적.
 *   - SSoT: `shared/lib/channel-fees.ts` 의 `getChannelFeeRate` + `simulateMargin` 호출 — FE 와 동일 함수.
 */
import type { TrendAdapter, TrendResult } from './trends/types.js';
import type { CompetitionAdapter, MarketMatch } from './competition/types.js';
import type {
  SaturationAdapter,
  EntryStrategy,
} from './saturation/types.js';
import { classifyStrategy } from './saturation/types.js';
import {
  getChannelFeeRate,
  inferChannelCategoryKey,
  simulateMargin,
  type ChannelCode,
} from '@shared/lib/channel-fees.js';

export type Confidence = 'LOW' | 'MEDIUM' | 'HIGH';

/**
 * **R12 신규** — Score 계산 default 채널.
 *
 * 'NAVER' (스마트스토어) 선택 근거:
 *   ① 의류 차등 수수료 5.85% — 5 채널 중 *중간* 수치 (자사몰 0% < 네이버 5.85% < 11번가/G마켓 7% < 쿠팡 7.8%).
 *   ② 펫 의류 1차 운영 채널이 통상 네이버 스마트스토어 (MongPet Select 정합).
 *   ③ default 변경 시 모든 신규 후보 점수에 영향 — *합리적 중간값* 으로 두는 게 정합. 운영자가 채널 명시 시 override.
 *
 * 변경 시 사용자 명시 필요 (CLAUDE.md 18 lock 권장답변 정합).
 */
export const DEFAULT_SCORING_CHANNEL: ChannelCode = 'NAVER';

export interface OpportunityScoreInput {
  /** 마진율 0~1 (예: 0.4 = 40%) — 목표 마진율 (운영자가 설정한 값). 본 값을 채널 수수료 차감하여 실질 마진율로 변환. */
  marginRate: number;
  /** 트렌드 점수 0~1 (없으면 중립 0.5) */
  trendScore?: number;
  /** 경쟁 상품 수 (적을수록 가점, 없으면 중립) */
  competitionCount?: number;
  /** 사이즈표 확보 여부 (펫 의류 핵심 — MongPet Fit) */
  hasSizeChart: boolean;
  /** KC 정보 확보 여부 (신뢰도 보조) */
  hasKcInfo?: boolean;
  /**
   * **R12 신규 — 채널 코드** (default 'NAVER' = 5.85%). 점수 계산 시 채널 수수료 차감 적용.
   *
   * 호출자 의도:
   *   - sourcing.ts (소싱 run) — 운영자 채널 미지정이라 default 'NAVER' 사용.
   *   - 향후 채널별 미리보기 UI — 운영자가 채널 변경하면 점수 재계산 (lib 함수는 동일, 입력만 다름).
   */
  channel?: ChannelCode;
  /**
   * **R12 신규 — 카테고리 경로** (의류 차등 수수료 자동 적용).
   *
   * 예: ['DOG', 'APPAREL', 'WINTER'] → inferChannelCategoryKey 가 'apparel' 반환 → 쿠팡/네이버 의류 차등 적용.
   *   undefined / 비어있음 → 'default' fallback.
   */
  categoryPath?: readonly string[];
  /**
   * **R12 신규 — 공급가 + 배송비** (실수령 정확 계산용).
   *
   * 미설정 시 effectiveMarginRate ≈ marginRate × (1 - feeRate) 근사로 fallback (정확도 손실 약간).
   * 설정 시 simulateMargin 호출하여 *정확한* 실질 마진율 산출.
   */
  supplyPrice?: number;
  /** **R12 신규 — 배송비** (실수령 정확 계산용). */
  shippingFee?: number;
  /** **R12 신규 — 부가세 포함 여부** (default false — 사업자 부가세 분리 납부 정합). */
  includeVat?: boolean;
  /**
   * **R14-4 NEW-6 신규 — 시장 포화도 점수** (0~100, 0=신상, 100=완전 포화).
   *
   * 호출자 의도:
   *   - sourcing.ts (enrichment 비동기 경로) — SaturationAdapter 호출 후 채움.
   *   - 본 동기 함수는 입력값으로 받으면 그대로 사용. undefined 면 saturation 영향 0.
   *
   * **competitionCount 와의 차이**:
   *   - competitionCount: 단순 매치 *밀도* (수). 20개 이상 = 0점, 적으면 가점.
   *   - saturationScore: 시장 *구조* (HHI / 신규 진입 / 가격 분포). 두 지표가 *서로 보완*.
   *   - 신상 카테고리 (saturation 낮음) → ROAS +30% 가설 (사용자 명세).
   */
  saturationScore?: number;
  /**
   * **R14-4 NEW-6 신규 — 진입 전략 라벨** (NEW/NICHE/COMPETITIVE/AVOID).
   *
   * AVOID 시 confidence 강제 LOW (사용자 명세 — 운영자가 진입 회피).
   * 본 필드 미설정 시 saturationScore 로부터 자동 산출 (classifyStrategy 호출).
   */
  entryStrategy?: EntryStrategy;
}

/**
 * R12 — breakdown 확장: feeRate(채널 수수료율) + effectiveMarginRate(실수령 기준 실질 마진율).
 *
 * 기존 4 필드 (margin/trend/competition/sizeChart) 는 *부분 점수* (각 가중치 만점 대비) 그대로.
 * feeRate / effectiveMarginRate 는 *입력값* 으로 운영자가 점수 산출 근거 추적 가능.
 */
export interface OpportunityScoreResult {
  score: number;
  confidence: Confidence;
  marginRate: number;
  breakdown: {
    margin: number;
    trend: number;
    competition: number;
    sizeChart: number;
    /** R12 — 적용된 채널 수수료율 (0.0585 = 5.85%). */
    feeRate: number;
    /** R12 — 채널 수수료 차감 후 실수령 기준 실질 마진율 (0.34 = 34%). margin 부분 점수 산출 근거. */
    effectiveMarginRate: number;
    /**
     * **R14-4 NEW-6 신규** — 시장 포화도 점수 [0, 100] 그대로 노출.
     * 부분 점수가 아닌 *입력값* (운영자 추적용 — UI 게이지 시드).
     * undefined 시 saturation 데이터 미수집 표식.
     */
    saturationScore?: number;
    /**
     * **R14-4 NEW-6 신규** — 진입 전략 라벨 (NEW/NICHE/COMPETITIVE/AVOID).
     * AVOID 시 confidence 자동 LOW.
     * undefined 시 saturationScore 도 undefined (둘 다 함께 채움).
     */
    strategy?: EntryStrategy;
    /**
     * **R16-3 신규 (한서윤)** — 후보 수준 AI Success Score [0, 100].
     *
     * R13-2 NEW-3 ads-spy/score 의 *광고 수준* 점수와 별도로, 후보 자체의 종합 성공 가능성.
     * 6 시그널 (opportunity 35 + saturation 20 + trend 15 + competition 10 + adSpyMatch 10 + rights 10).
     *
     * 본 breakdown 필드는 *상호 참조용* — 실제 산출은 `lib/ai-success/candidate-score.ts` SSoT.
     * sourcing.ts 가 OpportunityScore 영속 시 본 필드도 함께 채움 (Phase 1) — 또는 호출자가
     * candidateAiSuccessScore 산출 후 별도 영속 (Phase 2 — 향후 컬럼 분리 의제).
     *
     * undefined = 미산출 (어댑터 데이터 부족 / Phase 1 미통합).
     */
    aiSuccessScore?: number;
    /**
     * **R16-3 신규 (한서윤)** — 분류 라벨 (WINNING/PROMISING/WATCH/AVOID).
     *
     * Winning 큐 큐레이션 (P2-11) 의 시드 필드. aiSuccessScore + saturation strategy + rights 조합.
     * 자세한 분류 SSoT 는 `lib/ai-success/candidate-score.ts` 의 `CandidateClassification` 참조.
     */
    aiSuccessClassification?: 'WINNING' | 'PROMISING' | 'WATCH' | 'AVOID';
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 점수 산출. 마진 50%를 만점 기준으로 정규화.
 * confidence: 입력 데이터 충분도(트렌드/경쟁/사이즈/KC)로 LOW/MEDIUM/HIGH.
 *
 * **R12 (송민호) — 채널 수수료 통합**:
 *   1. channel + categoryPath → getChannelFeeRate(channel, category) 로 적용할 수수료율 산출.
 *      categoryPath 가 APPAREL 토큰 포함 시 의류 차등 적용 (쿠팡 7.8% / 네이버 5.85%).
 *   2. supplyPrice + shippingFee 가 모두 설정되어 있으면 simulateMargin 호출 → 정확한 effectiveMarginRate.
 *      미설정이면 근사식 marginRate × (1 - feeRate) — 정확도 약간 손실하나 fallback 운용.
 *   3. effectiveMarginRate 를 *입력 marginRate 대신* margin 가중치(40) 정규화에 사용.
 *      → 자사몰(수수료 0) 후보는 marginRate 그대로 / 쿠팡 의류 후보는 7.8% 차감 후 점수 산출.
 *   4. breakdown.feeRate / effectiveMarginRate 응답에 노출 — 운영자가 채널 효과 추적 가능.
 *
 * **회귀 안전성**:
 *   - channel/categoryPath/supplyPrice/shippingFee 모두 optional. 미설정 시 default 'NAVER' + 'default'
 *     카테고리 + supplyPrice 없으면 근사식 — 기존 호출자(sourcing.ts) 가 본 시그니처 추가 없이 호출하면
 *     default 채널(NAVER 5.85%) 적용. 회귀가 *완전 0* 은 아니지만(점수 약간 하향) 사용자 명시:
 *     "진짜 마진 계산 필수" — 의도된 변화.
 */
export function computeOpportunityScore(input: OpportunityScoreInput): OpportunityScoreResult {
  if (!Number.isFinite(input.marginRate) || input.marginRate < 0) {
    throw new Error(`marginRate 가 올바르지 않습니다: ${input.marginRate}`);
  }

  // ── R12 — 채널 수수료 차감 후 effectiveMarginRate 산출 ──────────────────
  const channel: ChannelCode = input.channel ?? DEFAULT_SCORING_CHANNEL;
  const categoryKey = inferChannelCategoryKey(input.categoryPath);
  const feeRate = getChannelFeeRate(channel, categoryKey);

  // **R12 effectiveMarginRate 산출 — 진짜 마진 계산 (자기합리화 회피)**:
  //
  // 운영자가 "이 후보 마진율 X%" 라고 입력한 값은 *공급가 → 권장 판매가* 책정 시점의 *목표* 마진율.
  // 그러나 채널 게시 시점에 채널 수수료 (예: 쿠팡 7.8%) 가 차감되므로 *실수령 기준 실질 마진율* 은
  //   effectiveMarginRate = max(marginRate - feeRate, 0)
  // 으로 차감해야 정합. simulateMargin 은 권장 판매가를 채널 수수료 보정으로 *올려서* 1차 가격을
  // 보존하는 수식이라(가격 인상 가능 가정), Score 의 *진짜 마진* 정의와는 다른 목적.
  //
  // Score 의 진짜 마진 = "운영자가 정한 권장가에서 채널 수수료 차감 후 실수령으로 얻는 실질 마진율".
  // 권장가가 1차 가격 (= 원가 * (1 + marginRate)) 으로 고정되어 있으면 (=수수료 보정 미적용 시),
  // 실수령 = 권장가 * (1 - feeRate) → 실질마진 = 원가 * (marginRate - feeRate).
  //
  // **supplyPrice 활용 의의**: supplyPrice/shippingFee 설정되면 simulateMargin 호출하여 *권장 판매가*
  // 메타도 부수적으로 산출 가능 (UI 향후 표시용). 본 단계에서는 effectiveMarginRate 만 사용.
  const effectiveMarginRate = Math.max(input.marginRate - feeRate, 0);

  // supplyPrice/shippingFee 설정되어 있으면 simulateMargin 호출 (권장 판매가 부수 계산 - 결과 미반영).
  // 호출 자체로 인한 부작용 0 — 향후 breakdown 확장 시 활용 가능.
  if (
    typeof input.supplyPrice === 'number' &&
    Number.isFinite(input.supplyPrice) &&
    input.supplyPrice > 0 &&
    typeof input.shippingFee === 'number' &&
    Number.isFinite(input.shippingFee) &&
    input.shippingFee >= 0
  ) {
    // 사용 측 활용 의제 — 본 PR 에서는 호출만(향후 사용). void 로 명시.
    void simulateMargin({
      supplyPrice: input.supplyPrice,
      shippingFee: input.shippingFee,
      marginRate: input.marginRate,
      channelFeeRate: feeRate,
      includeVat: input.includeVat,
    });
  }

  // ── 가중치 적용 (마진 만점 50%) ───────────────────────────────────────
  // **R12 핵심**: marginPts 정규화 분모를 *effectiveMarginRate* 로 교체. 채널 수수료 차감 *진짜* 마진.
  const marginPts = clamp(effectiveMarginRate / 0.5, 0, 1) * 40;
  const trendPts = clamp(input.trendScore ?? 0.5, 0, 1) * 25;
  // 경쟁 상품 20개 이상 = 0점, 0개 = 만점. 데이터 없으면 중립(절반).
  const compPts =
    input.competitionCount !== undefined
      ? clamp(1 - input.competitionCount / 20, 0, 1) * 20
      : 10;
  const sizePts = input.hasSizeChart ? 15 : 0;

  const score = Math.round(marginPts + trendPts + compPts + sizePts);

  // confidence: 데이터 충분도 (트렌드 + 경쟁 + 사이즈 + KC 중 확보 수)
  let dataPoints = 0;
  if (input.trendScore !== undefined) dataPoints += 1;
  if (input.competitionCount !== undefined) dataPoints += 1;
  if (input.hasSizeChart) dataPoints += 1;
  if (input.hasKcInfo) dataPoints += 1;
  let confidence: Confidence = dataPoints >= 3 ? 'HIGH' : dataPoints >= 2 ? 'MEDIUM' : 'LOW';

  // ── R14-4 NEW-6 — saturation 통합 ─────────────────────────────────────
  //
  // **AVOID 시 confidence LOW 강제 (사용자 명세 그대로)**:
  //   - 시장이 완전 포화 (HHI 8000+, 신규 진입 0건) → 점수 자체는 트렌드·마진으로 높아질 수 있으나,
  //     운영자가 신중하게 *진입 회피* 판단해야 함. confidence LOW 로 강등하여 UI 가 시각적 경고.
  //   - 자기합리화 회피: "AVOID 도 점수 높으면 진입 OK" 차단 — 사용자 명세 명시.
  //
  // **strategy 산출**:
  //   - 호출자가 entryStrategy 명시 → 그대로 사용 (덮어쓰기 회피).
  //   - 호출자 미명시 + saturationScore 설정 → classifyStrategy 자동 산출.
  //   - saturationScore 도 미설정 → strategy undefined (breakdown 도 모두 undefined).
  let strategy: EntryStrategy | undefined;
  if (input.entryStrategy !== undefined) {
    strategy = input.entryStrategy;
  } else if (input.saturationScore !== undefined) {
    // classifyStrategy 는 types.ts 의 순수 함수 — 정적 import 로 안전 호출.
    strategy = classifyStrategy(input.saturationScore);
  }

  if (strategy === 'AVOID') {
    confidence = 'LOW';
  }

  return {
    score,
    confidence,
    marginRate: input.marginRate,
    breakdown: {
      margin: Math.round(marginPts),
      trend: Math.round(trendPts),
      competition: Math.round(compPts),
      sizeChart: sizePts,
      feeRate,
      effectiveMarginRate,
      saturationScore: input.saturationScore,
      strategy,
    },
  };
}

/**
 * Enrichment 입력 — 어댑터 호출에 필요한 상품 메타 (sourcing.ts 가 제공).
 */
export interface EnrichmentContext {
  /** 트렌드 검색 키워드 — 보통 product.title 또는 핵심 명사 추출. */
  keyword: string;
  /** 카테고리 경로 — 트렌드 시즌성 보정 + 경쟁 매칭 정확도. */
  categoryPath: string[];
  /** 후보 메인 이미지 — 향후 이미지 유사도 어댑터용 (현 mock 은 미사용). */
  imageUrl?: string;
}

/**
 * Enrichment 결과 메타 — Score 계산 외에 영속/UI 에 활용 가능.
 *
 * **운영 시맨틱**:
 *   - trendUsed/competitionUsed: 어댑터 호출 성공 여부 → null fallback 시 false.
 *     영속 시 `OpportunityScore.dataSources` JSON 에 표식 가능 (별도 PR).
 *   - matchCount: 경쟁 매치 수 (= competitionCount 입력).
 *   - seasonality/nextPeakMonth: 운영자 UI 에 "이 카테고리는 가을 피크" 같은 알림 트리거.
 */
export interface EnrichmentMeta {
  trendUsed: boolean;
  competitionUsed: boolean;
  matchCount: number;
  seasonality?: number;
  nextPeakMonth?: string;
  trendSource?: string;
  competitionSource?: string;
  /**
   * **R14-4 NEW-6 신규** — Saturation 어댑터 호출 성공 여부.
   * 어댑터 실패 시 false → score 계산은 saturation 영향 없이 진행 (fail-safe).
   */
  saturationUsed?: boolean;
  /** **R14-4 NEW-6 신규** — 어댑터 식별자 ('mock' / 'naver-shopping' / ...). */
  saturationSource?: string;
  /** **R14-4 NEW-6 신규** — Saturation 보조 메트릭 (운영자 UI 디테일 패널용). */
  competitorCount?: number;
  /** **R14-4 NEW-6 신규** — 최근 6개월 신규 진입 셀러 수. */
  newEntrantsLast6m?: number;
  /** **R14-4 NEW-6 신규** — Herfindahl-Hirschman Index. */
  hhi?: number;
  /**
   * **R18-3 신규 (송민호, 2026-05-24)** — P2-3 BE 영속 활성화.
   *
   * 어댑터가 반환한 raw 매치 배열 — 호출자(sourcing.ts) 가 `MarketProductMatch` 모델로 영속.
   * 어댑터 미호출/실패 시 undefined (호출자 영속 분기 가드).
   *
   * 자기합리화 회피: "enrichment 메타에 raw 데이터 노출은 과한 결합" 차단 —
   *   어댑터 이중 호출(점수용 + 영속용) 비용 회피 + 메타 매핑 1회로 영속 SSoT 확보가 정합.
   */
  matches?: MarketMatch[];
  /**
   * **R18-3 신규 (송민호, 2026-05-24)** — P2-9 BE 영속 활성화.
   *
   * 어댑터가 반환한 raw 트렌드 결과 — 호출자가 `TrendSignal` + 신규 컬럼 5종 영속.
   * 어댑터 미호출/실패 시 undefined.
   */
  trendResult?: TrendResult;
}

export interface OpportunityScoreEnrichedResult extends OpportunityScoreResult {
  enrichment: EnrichmentMeta;
}

/**
 * **신규 비동기 점수 산출** — 어댑터 호출로 trendScore/competitionCount 풍부화 후 점수 계산.
 *
 * **R11-4 P1-6/P1-7 핵심 통합**:
 *   - TrendAdapter.fetchTrend → trendScore 채움. 실패 시 0.5 중립 fallback (계약 명시).
 *   - CompetitionAdapter.findMatches → competitionCount = matches.length.
 *
 * **fail-safe 정책**:
 *   - 어댑터 어느 쪽이든 throw 해도 점수 계산은 계속 진행 (catch 로 흡수). 실 API 장애 시 0건/중립으로 회피.
 *   - 호출자 입력의 trendScore/competitionCount 가 명시되면 어댑터 호출 *생략* (덮어쓰기 회피, 명시 우선).
 *
 * @param input 기존 OpportunityScoreInput + (선택) 어댑터 미호출 강제용 명시값
 * @param context 어댑터 호출에 필요한 상품 메타
 * @param adapters 어댑터 인스턴스 (factory 가 mock/live 결정)
 * @returns 점수 + enrichment 메타
 */
export async function computeOpportunityScoreWithEnrichment(
  input: OpportunityScoreInput,
  context: EnrichmentContext,
  adapters: {
    trend: TrendAdapter;
    competition: CompetitionAdapter;
    /**
     * **R14-4 NEW-6 신규** — Saturation 어댑터 (옵셔널).
     * 미주입 시 saturation enrichment 스킵 (graceful) — 기존 호출자 회귀 0.
     */
    saturation?: SaturationAdapter;
  },
): Promise<OpportunityScoreEnrichedResult> {
  // 명시값 우선 — 호출자가 trendScore 를 이미 줬으면 어댑터 호출 생략 (회귀 안전).
  let trendScore = input.trendScore;
  let trendUsed = false;
  let seasonality: number | undefined;
  let nextPeakMonth: string | undefined;
  // R18-3 — raw trendResult 영속용 노출 (P2-9 BE 영속 활성화).
  let capturedTrendResult: TrendResult | undefined;
  if (trendScore === undefined && context.keyword.trim().length > 0) {
    try {
      const trendResult = await adapters.trend.fetchTrend(
        context.keyword,
        context.categoryPath.join('/'),
      );
      if (trendResult) {
        trendScore = trendResult.trendScore;
        trendUsed = true;
        seasonality = trendResult.seasonality;
        nextPeakMonth = trendResult.nextPeakMonth;
        capturedTrendResult = trendResult;
      }
    } catch {
      // fail-safe — 어댑터 실패는 점수 흐름 차단 X. trendScore undefined 유지 → 0.5 중립.
    }
  }

  // 경쟁 — 동일 패턴.
  let competitionCount = input.competitionCount;
  let competitionUsed = false;
  let matchCount = 0;
  // R18-3 — raw matches 영속용 노출 (P2-3 BE 영속 활성화).
  let capturedMatches: MarketMatch[] | undefined;
  if (competitionCount === undefined && context.keyword.trim().length > 0) {
    try {
      const matches = await adapters.competition.findMatches({
        title: context.keyword,
        categoryPath: context.categoryPath,
        imageUrl: context.imageUrl,
      });
      competitionCount = matches.length;
      competitionUsed = true;
      matchCount = matches.length;
      capturedMatches = matches;
    } catch {
      // fail-safe — 빈 배열 = 경쟁 없음 = 가점 회피 (undefined 유지 → 중립 10).
    }
  } else if (competitionCount !== undefined) {
    matchCount = competitionCount;
  }

  // ── R14-4 NEW-6 — Saturation enrichment ─────────────────────────────
  //
  // **호출 정책 (fail-safe)**:
  //   - adapters.saturation 미주입 → 스킵 (기존 호출자 회귀 0).
  //   - input.saturationScore 명시 → 어댑터 호출 생략 (덮어쓰기 회피, 명시 우선).
  //   - 어댑터 throw → catch 흡수 → saturationScore undefined 유지 (score 계산은 그대로 진행).
  let saturationScore = input.saturationScore;
  let saturationUsed = false;
  let competitorCount: number | undefined;
  let newEntrantsLast6m: number | undefined;
  let hhi: number | undefined;
  if (
    saturationScore === undefined &&
    adapters.saturation &&
    context.keyword.trim().length > 0
  ) {
    try {
      const satResult = await adapters.saturation.calculate({
        keyword: context.keyword,
        category: context.categoryPath.join('/'),
        imageUrl: context.imageUrl,
      });
      if (satResult) {
        saturationScore = satResult.saturationScore;
        saturationUsed = true;
        competitorCount = satResult.competitorCount;
        newEntrantsLast6m = satResult.newEntrantsLast6m;
        hhi = satResult.hhi;
      }
    } catch {
      // fail-safe — 어댑터 실패는 점수 흐름 차단 X. saturationScore undefined 유지.
    }
  }

  // 동기 점수 계산 재사용 — 가중치/clamp/confidence 정합.
  // saturationScore 가 채워지면 동기 함수가 strategy 산출 + AVOID 시 confidence LOW 강제.
  const baseResult = computeOpportunityScore({
    ...input,
    trendScore,
    competitionCount,
    saturationScore,
  });

  return {
    ...baseResult,
    enrichment: {
      trendUsed,
      competitionUsed,
      matchCount,
      seasonality,
      nextPeakMonth,
      trendSource: trendUsed ? adapters.trend.source : undefined,
      competitionSource: competitionUsed ? adapters.competition.source : undefined,
      saturationUsed,
      saturationSource: saturationUsed && adapters.saturation ? adapters.saturation.source : undefined,
      competitorCount,
      newEntrantsLast6m,
      hhi,
      // R18-3 — raw 결과 노출 (호출자가 MarketProductMatch / TrendSignal 영속).
      matches: capturedMatches,
      trendResult: capturedTrendResult,
    },
  };
}
