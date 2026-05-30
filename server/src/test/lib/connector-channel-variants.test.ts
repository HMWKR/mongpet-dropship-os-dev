/**
 * R23-NEW-5 Phase A1 — ChannelVariants 5축 타입 + Connector 직렬화 정합 단위테스트.
 *
 * 검증 축 (사용자 명세 5 케이스):
 *   ① 모든 채널 (3 채널) — coupang/smartstore/gmarket 변형 모두 채움 → 직렬화 + feeRate 정합.
 *   ② coupang 만 — 단일 채널 변형 → 다른 채널 키 직렬화 결과 미포함 (undefined skip).
 *   ③ smartstore + gmarket — 부분 채움 → 두 채널 키만 직렬화.
 *   ④ channelVariants 미설정 (회귀) — 기존 ExportPackageItem 호환성 확인. body 에 키 자체 미포함.
 *   ⑤ 잘못된 feeRate (음수 등) — 타입 레벨 거부 X (number 통과) + 런타임 검증 부재 (의제만 등재).
 *
 * 격리 전략:
 *   - MongPetConnectorClient 의 private request 메서드를 fetch mock 으로 가로채 직렬화된 body 검증.
 *   - 실 HTTP X — global fetch 를 vi.spyOn 으로 치환 + Response 객체 반환.
 *   - HMAC 서명 / 헤더 6종 정합은 connector-success.test.ts (E2E) 에서 별도 검증 — 본 파일은 body 직렬화만.
 *
 * **자기합리화 회피**: "직렬화는 JSON.stringify 가 알아서 함, 테스트 불요" 차단 — channelVariants 가
 * undefined 인 경우 키 자체가 body 에서 사라지는지 (vs null 로 유지되는지) 정합 회귀 가드 필수.
 * petshop 측 Zod 가 null/undefined 처리 차이로 reject 할 수 있음.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  MongPetConnectorClient,
  type ConnectorConfig,
} from '../../lib/mongpet-connector.js';
import {
  CHANNEL_FEE_RATES,
  type ChannelVariants,
  type ExportPackageItem,
  type ImportResult,
  type SalesChannelCode,
} from '@shared/types/connector-contract.js';

// ── 공용 fixture ────────────────────────────────────────────────────────────
const CFG: ConnectorConfig = {
  baseUrl: 'http://127.0.0.1:9999',
  sourceCode: 'mongpet-cig-os-test',
  bearerToken: 'test-bearer',
  hmacSecret: 'test-secret',
};

const SUCCESS_RESPONSE: ImportResult = {
  result: 'SUCCESS',
  jobId: 'job-test-1',
  mode: 'DRY_RUN',
  summary: { received: 1, accepted: 1, rejected: 0 },
  items: [
    { externalDecisionId: 'dec-1', status: 'VALIDATED', productDraftId: null },
  ],
};

/** 최소 ExportPackageItem — 필수 필드만, 본 테스트의 channelVariants 검증 외 영역은 noise 제거. */
function makeBaseItem(channelVariants?: ChannelVariants): ExportPackageItem {
  return {
    externalDecisionId: 'dec-1',
    source: { platform: 'DOMEGGOOK', supplierSkuCode: 'SKU-001' },
    product: {
      title: '겨울 패딩 강아지 옷',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      kind: 'APPAREL',
    },
    pricing: { supplyPrice: 10000, recommendedSalePrice: 19000 },
    ...(channelVariants !== undefined ? { channelVariants } : {}),
  };
}

/**
 * fetch mock helper — 호출 시 SUCCESS_RESPONSE 의 envelope 으로 응답 + 호출 인자 (body) 캡처.
 * connector 클라이언트가 호출하는 fetch 를 가로채고, body 의 직렬화 결과를 단언에 사용.
 */
function installFetchMock(): { calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
    return new Response(
      JSON.stringify({ success: true, data: SUCCESS_RESPONSE }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  return { calls };
}

// ── 테스트 본문 ─────────────────────────────────────────────────────────────
describe('R23-NEW-5 Phase A1 — channelVariants 직렬화 정합', () => {
  let client: MongPetConnectorClient;

  beforeEach(() => {
    client = new MongPetConnectorClient(CFG);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── ① 3 채널 모두 채움 ────────────────────────────────────────────────
  it('① channelVariants 3 채널 (coupang/smartstore/gmarket) 모두 — body 에 모든 키 포함 + feeRate 정합', async () => {
    const { calls } = installFetchMock();
    const variants: ChannelVariants = {
      coupang: {
        copy: '쿠팡 키워드 헤드라인',
        images: ['https://cdn.example.com/coupang/1.jpg'],
        utm: 'utm_source=coupang&utm_medium=cpc&utm_campaign=winter',
        pricing: { feeRate: CHANNEL_FEE_RATES.coupang }, // 0.078
        policy: { allowAds: true },
      },
      smartstore: {
        copy: '스마트스토어 검색어 SEO',
        images: ['https://cdn.example.com/smartstore/1.jpg'],
        utm: 'utm_source=smartstore&utm_medium=organic',
        pricing: { feeRate: CHANNEL_FEE_RATES.smartstore }, // 0.0585
        policy: { allowAds: true },
      },
      gmarket: {
        copy: 'G마켓 헤드라인',
        images: ['https://cdn.example.com/gmarket/1.jpg'],
        utm: 'utm_source=gmarket&utm_medium=cpc',
        pricing: { feeRate: CHANNEL_FEE_RATES.gmarket }, // 0.07
        policy: { allowAds: false }, // 광고 차단 정책 예시
      },
    };

    await client.dryRun([makeBaseItem(variants)]);

    expect(calls).toHaveLength(1);
    const sentBody = JSON.parse(String(calls[0].init.body));
    const item = sentBody.items[0];

    // 5 축 모두 직렬화 확인
    expect(item.channelVariants).toBeDefined();
    expect(item.channelVariants.coupang.copy).toBe('쿠팡 키워드 헤드라인');
    expect(item.channelVariants.coupang.pricing.feeRate).toBe(0.078);
    expect(item.channelVariants.smartstore.pricing.feeRate).toBe(0.0585);
    expect(item.channelVariants.gmarket.pricing.feeRate).toBe(0.07);
    expect(item.channelVariants.gmarket.policy.allowAds).toBe(false);
    // images 배열 + utm 문자열 형식 회귀
    expect(Array.isArray(item.channelVariants.coupang.images)).toBe(true);
    expect(item.channelVariants.smartstore.utm).toContain('utm_source=smartstore');
  });

  // ── ② coupang 만 채움 ─────────────────────────────────────────────────
  it('② channelVariants coupang 만 — 다른 채널 키는 직렬화 결과 미포함 (undefined skip)', async () => {
    const { calls } = installFetchMock();
    const variants: ChannelVariants = {
      coupang: {
        copy: '쿠팡 단독 카피',
        images: [],
        utm: 'utm_source=coupang',
        pricing: { feeRate: 0.078 },
        policy: { allowAds: true },
      },
    };

    await client.dryRun([makeBaseItem(variants)]);

    const sentBody = JSON.parse(String(calls[0].init.body));
    const item = sentBody.items[0];

    expect(item.channelVariants).toBeDefined();
    expect(item.channelVariants.coupang).toBeDefined();
    // 미설정 채널 키는 JSON 직렬화 결과에 *부재* (undefined → key skip)
    expect('smartstore' in item.channelVariants).toBe(false);
    expect('gmarket' in item.channelVariants).toBe(false);
    // images 빈 배열 허용 (메인 이미지 fallback 정합)
    expect(item.channelVariants.coupang.images).toEqual([]);
  });

  // ── ③ smartstore + gmarket 만 채움 ────────────────────────────────────
  it('③ channelVariants smartstore + gmarket — 두 키만 직렬화, coupang 부재', async () => {
    const { calls } = installFetchMock();
    const variants: ChannelVariants = {
      smartstore: {
        copy: '스마트스토어 검색 노출 최적화',
        images: ['https://cdn.example.com/ss/1.jpg', 'https://cdn.example.com/ss/2.jpg'],
        utm: 'utm_source=smartstore',
        pricing: { feeRate: 0.0585 },
        policy: { allowAds: true },
      },
      gmarket: {
        copy: 'G마켓 헤드라인',
        images: ['https://cdn.example.com/gm/1.jpg'],
        utm: 'utm_source=gmarket',
        pricing: { feeRate: 0.07 },
        policy: { allowAds: true },
      },
    };

    await client.createDrafts([makeBaseItem(variants)], 'idem-test-1');

    const sentBody = JSON.parse(String(calls[0].init.body));
    const item = sentBody.items[0];

    expect(item.channelVariants.smartstore).toBeDefined();
    expect(item.channelVariants.gmarket).toBeDefined();
    expect('coupang' in item.channelVariants).toBe(false);
    // 이미지 다수 + 단수 정합
    expect(item.channelVariants.smartstore.images).toHaveLength(2);
    expect(item.channelVariants.gmarket.images).toHaveLength(1);
  });

  // ── ④ channelVariants 미설정 (회귀) ──────────────────────────────────
  it('④ channelVariants 미설정 — body 에 키 자체 부재 (기존 ExportPackageItem 호환, 회귀 0)', async () => {
    const { calls } = installFetchMock();

    await client.dryRun([makeBaseItem(/* channelVariants 없음 */)]);

    const sentBody = JSON.parse(String(calls[0].init.body));
    const item = sentBody.items[0];

    // channelVariants 키 자체가 body 에서 사라져야 함 (undefined → JSON.stringify skip)
    expect('channelVariants' in item).toBe(false);
    // schemaVersion 은 R30 plan 옵션 C 적용으로 '2026-06-15' 신규 발번 (deprecated 30일 윈도우는 '2026-05-22' 도 수용).
    // 본 단언은 client 측이 보내는 현 권장 schemaVersion 검증 — MONGPET_SCHEMA_VERSION 변경 시 자동 동기.
    expect(sentBody.schemaVersion).toBe('2026-06-15');
  });

  // ── ⑤ 잘못된 feeRate (런타임 검증 부재 의제 등재) ───────────────────
  it('⑤ feeRate 음수 — 타입 통과 + 런타임 검증 부재 (의제: petshop 측 Zod 검증 위임)', async () => {
    const { calls } = installFetchMock();
    // 타입 레벨: number 통과 (TS 가 음수 거부 안 함). 런타임 검증은 본 turn 의제 X.
    const variants: ChannelVariants = {
      coupang: {
        copy: 'invalid feeRate test',
        images: [],
        utm: '',
        pricing: { feeRate: -0.1 }, // 음수 — 비정상
        policy: { allowAds: true },
      },
    };

    await client.dryRun([makeBaseItem(variants)]);

    const sentBody = JSON.parse(String(calls[0].init.body));
    const item = sentBody.items[0];

    // 본 클라이언트는 통과시킴 — petshop 측이 Zod 로 거부 (별 PR 의제: CIG OS 측 사전 검증 추가).
    expect(item.channelVariants.coupang.pricing.feeRate).toBe(-0.1);
    //
    // **의제 등재 (별 PR)**: ChannelVariantPayload.pricing.feeRate 의 Zod 검증
    //   - 범위: 0 ≤ feeRate < 1
    //   - 위치: server/src/lib/mongpet-connector.ts 의 dryRun/createDrafts 진입 시 검증
    //   - 또는 라우트 레벨 (server/src/routes/export.ts) 의 Zod schema
    //   - 본 turn 은 타입 SSoT 정착 우선 — 검증 게이트는 Phase A2 의 candidate-export 라우트와 함께.
  });

  // ── CHANNEL_FEE_RATES 상수 회귀 가드 ─────────────────────────────────
  it('CHANNEL_FEE_RATES 상수 — R22-1/R22-4 사용자 합의값 회귀 가드 (coupang 0.078 / smartstore 0.0585 / gmarket 0.07)', () => {
    expect(CHANNEL_FEE_RATES.coupang).toBe(0.078);
    expect(CHANNEL_FEE_RATES.smartstore).toBe(0.0585);
    expect(CHANNEL_FEE_RATES.gmarket).toBe(0.07);
    // SalesChannelCode 타입 정합 — 3 채널만 (다른 채널 코드 추가 시 별 PR 의제)
    const codes: SalesChannelCode[] = ['coupang', 'smartstore', 'gmarket'];
    expect(codes.length).toBe(3);
  });
});
