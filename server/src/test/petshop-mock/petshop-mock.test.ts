/**
 * petshop Mock 서버 단위 테스트 — HMAC 검증 로직 자체의 정합 보장.
 *
 * 이 mock 이 production petshop 계약(§1.3 canonical)을 정확히 구현하지 않으면
 * Connector E2E 가 우연히 통과(false positive)할 수 있다. 따라서 mock 자체에
 * fastify.inject 로 직접 케이스를 던져 6 헤더 + 서명 + schemaVersion 검증을 고정한다.
 *
 * 검증 케이스:
 *   1. 정확한 HMAC + 헤더 → 200 (dry-run / commit 둘 다)
 *   2. 서명 mismatch → 401 INVALID_SIGNATURE
 *   3. 토큰 mismatch → 401 AUTH_REQUIRED
 *   4. 헤더 누락(source) → 401
 *   5. schemaVersion mismatch (header) → 400 SCHEMA_VERSION_UNSUPPORTED
 *   6. schemaVersion mismatch (body) → 400 SCHEMA_VERSION_UNSUPPORTED
 *   7. body 검증 실패 (items 없음) → 400 VALIDATION_ERROR
 *   8. timestamp skew > 300s → 401 INVALID_SIGNATURE
 *   9. commit 시 idempotency 재요청 → 동일 응답 캐시
 *  10. commit 시 idempotency 누락 → 400 IDEMPOTENCY_REQUIRED
 *
 * 이 테스트는 prisma mock·CIG OS BE 와 무관(독립 fastify 인스턴스만 사용) — pollution 0.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildPetshopMock } from './index.js';
import { MONGPET_SCHEMA_VERSION } from '@shared/types/connector-contract.js';

const SECRET = 'test-hmac-secret';
const TOKEN = 'test-bearer-token';
const SOURCE = 'mongpet-cig-os';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildPetshopMock({ hmacSecret: SECRET, bearerToken: TOKEN });
});
afterAll(async () => {
  await app.close();
});

// 서명은 makeHeaders() 내부에서 직접 생성한다(이전 sign() 헬퍼는 dead — 2026-05-23 제거).

function validItem() {
  return {
    externalDecisionId: 'cand-1',
    source: { platform: 'DOMEGGOOK', supplierSkuCode: 'SKU-001' },
    product: { title: '겨울 강아지 코트', categoryPath: ['DOG', 'APPAREL', 'WINTER'], kind: 'APPAREL' },
    pricing: { supplyPrice: 8000, recommendedSalePrice: 19900 },
  };
}

function makeHeaders(opts: {
  method: 'POST';
  path: string;
  body: unknown;
  overrides?: Partial<Record<string, string>>;
  omit?: string[];
  idempotencyKey?: string;
  signWith?: { secret?: string; tsOffset?: number };
}): { headers: Record<string, string>; rawBody: string } {
  const rawBody = JSON.stringify(opts.body);
  const ts = String(Math.floor(Date.now() / 1000) + (opts.signWith?.tsOffset ?? 0));
  const sig = crypto
    .createHmac('sha256', opts.signWith?.secret ?? SECRET)
    .update(`${ts}.POST.${opts.path}.${crypto.createHash('sha256').update(rawBody).digest('hex')}`)
    .digest('hex');

  const headers: Record<string, string> = {
    authorization: `Bearer ${TOKEN}`,
    'x-mongpet-source': SOURCE,
    'x-mongpet-schema-version': MONGPET_SCHEMA_VERSION,
    'x-mongpet-timestamp': ts,
    'x-mongpet-signature': sig,
    'content-type': 'application/json',
  };
  if (opts.idempotencyKey) headers['x-mongpet-idempotency-key'] = opts.idempotencyKey;
  Object.assign(headers, opts.overrides ?? {});
  for (const k of opts.omit ?? []) delete headers[k];
  return { headers, rawBody };
}

describe('petshop mock — dry-run 성공 경로', () => {
  it('정확한 HMAC + 헤더 → 200 + ImportResult(mode=DRY_RUN, status=VALIDATED)', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.mode).toBe('DRY_RUN');
    expect(json.data.result).toBe('SUCCESS');
    expect(json.data.items[0].status).toBe('VALIDATED');
    expect(json.data.items[0].externalDecisionId).toBe('cand-1');
    // dry-run 은 productDraftId 미생성
    expect(json.data.items[0].productDraftId).toBeNull();
  });
});

describe('petshop mock — HMAC/헤더 실패 케이스', () => {
  it('서명 mismatch (잘못된 secret) → 401 INVALID_SIGNATURE', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
      signWith: { secret: 'WRONG-SECRET' },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_SIGNATURE');
  });

  it('Bearer 토큰 mismatch → 401 AUTH_REQUIRED', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
      overrides: { authorization: 'Bearer wrong' },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('AUTH_REQUIRED');
  });

  it('X-MongPet-Source 누락 → 401 AUTH_REQUIRED', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
      omit: ['x-mongpet-source'],
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('AUTH_REQUIRED');
  });

  it('schemaVersion 헤더 mismatch → 400 SCHEMA_VERSION_UNSUPPORTED', async () => {
    // CR-fix #8 (2026-05-26) — 계약 SSoT 코드 정렬 (petshop-mock 갱신 정합).
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
      overrides: { 'x-mongpet-schema-version': '2099-12-31' },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SCHEMA_VERSION_UNSUPPORTED');
  });

  it('schemaVersion body mismatch → 400 SCHEMA_VERSION_UNSUPPORTED', async () => {
    // CR-fix #8 (2026-05-26) — 계약 SSoT 코드 정렬 (petshop-mock 갱신 정합).
    // 헤더는 올바르지만 body 의 schemaVersion 이 다른 경우.
    // 서명은 실제 rawBody 로 계산하므로 정상이고, 헤더 검증 통과 후 body 단계에서 거부.
    const body = { schemaVersion: '2099-12-31', items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SCHEMA_VERSION_UNSUPPORTED');
  });

  it('items 없음 → 400 VALIDATION_ERROR', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('timestamp skew > 300s → 401 INVALID_SIGNATURE', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
      signWith: { tsOffset: -3600 }, // 1시간 전
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_SIGNATURE');
  });
});

describe('petshop mock — create-draft (commit) 성공 + idempotency', () => {
  it('정확한 HMAC + idempotency-key → 200 + ImportResult(mode=COMMIT, status=DRAFTED, productDraftId)', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body,
      idempotencyKey: 'idem-key-1',
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.data.mode).toBe('COMMIT');
    expect(json.data.items[0].status).toBe('DRAFTED');
    expect(json.data.items[0].productDraftId).toMatch(/^draft_/);
  });

  it('동일 idempotency-key 재요청 → 캐시된 동일 응답', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const sharedKey = 'idem-shared-7';

    const { headers: h1, rawBody: b1 } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body,
      idempotencyKey: sharedKey,
    });
    const r1 = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts',
      headers: h1,
      payload: b1,
    });
    expect(r1.statusCode).toBe(200);
    const draftId1 = r1.json().data.items[0].productDraftId;

    // 새 timestamp 로 다시 서명(서명 자체는 valid 해야 mock 이 통과시킴).
    const { headers: h2, rawBody: b2 } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body,
      idempotencyKey: sharedKey,
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts',
      headers: h2,
      payload: b2,
    });
    expect(r2.statusCode).toBe(200);
    // 캐시 적중 — 두 번째 응답도 첫 번째와 동일 productDraftId.
    expect(r2.json().data.items[0].productDraftId).toBe(draftId1);
    expect(r2.json().data.jobId).toBe(r1.json().data.jobId);
  });

  it('idempotency-key 누락 (commit) → 400 IDEMPOTENCY_REQUIRED', async () => {
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [validItem()] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body,
      // idempotencyKey 의도적 누락
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('IDEMPOTENCY_REQUIRED');
  });
});

// ─── R26 Phase A4 — petshop mock channelVariants 검증 단위 테스트 ───────────
//
// 목적: petshop mock 의 validateChannelVariants 5축 검증이 정확히 작동하는지 단위 단언.
//   - e2e (connector-channel-variants.test.ts) 가 종단 시나리오를 다룬다면, 본 단위 테스트는
//     mock 자체의 룰 정합을 직접 검증 — false positive (e2e 가 우연히 통과) 방지.
//
// 자기합리화 회피: "validateChannelVariants 는 internal 함수, e2e 만으로 충분" 차단 —
//   mock 의 검증 룰이 잘못되면 e2e 가 의도와 다른 결과를 통과시킬 수 있음.
//   따라서 mock 단의 OK / unknown key / missing field 3 케이스 단언 의무.
describe('petshop mock — channelVariants 5축 검증 (Phase A4)', () => {
  /**
   * mock 의 5축 통과값 — Phase A1 송민호 SSoT (`shared/types/connector-contract.ts` ChannelVariantPayload) 정합.
   * copy/utm 은 string, images 는 string[], pricing 은 { feeRate }, policy 는 { allowAds }.
   */
  const fullCoupang = {
    copy: '쿠팡 키워드 헤드라인 — 겨울 강아지 코트',
    images: ['https://cdn.mongpet/coupang/thumb.jpg'],
    utm: 'utm_source=coupang&utm_medium=cpc&utm_campaign=apparel-winter',
    pricing: { feeRate: 0.078 },
    policy: { allowAds: true },
  };
  const fullSmartstore = {
    copy: '스마트스토어 검색 키워드 — 강아지 겨울옷',
    images: ['https://cdn.mongpet/naver/thumb.jpg'],
    utm: 'utm_source=smartstore&utm_medium=cpc&utm_campaign=apparel-winter',
    pricing: { feeRate: 0.0585 },
    policy: { allowAds: true },
  };
  const fullGmarket = {
    copy: 'G마켓 헤드라인 — 강아지 겨울 코트',
    images: ['https://cdn.mongpet/gmarket/thumb.jpg'],
    utm: 'utm_source=gmarket&utm_medium=cpc&utm_campaign=apparel-winter',
    pricing: { feeRate: 0.07 },
    policy: { allowAds: true },
  };

  it('① 3 채널 + 유효 — VALIDATED + channelVariantsValid=true + errors 비어있음', async () => {
    const itemWithVariants = {
      ...validItem(),
      channelVariants: {
        coupang: fullCoupang,
        smartstore: fullSmartstore,
        gmarket: fullGmarket,
      },
    };
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [itemWithVariants] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.data.result).toBe('SUCCESS');
    expect(json.data.items[0].status).toBe('VALIDATED');
    expect(json.data.items[0].channelVariantsValid).toBe(true);
    expect(json.data.items[0].errors).toEqual([]);
  });

  it('② 잘못된 채널 키 (naverpay) — REJECTED + channelVariantsValid=false + UNKNOWN_CHANNEL_KEY', async () => {
    const itemWithBadKey = {
      ...validItem(),
      // 화이트리스트 외 키 — 페이로드 자체는 5축 유효해도 거부.
      channelVariants: { naverpay: fullCoupang },
    };
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [itemWithBadKey] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    // mock 의 buildResult — 모든 item rejected 이면 'FAILED'.
    expect(json.data.result).toBe('FAILED');
    expect(json.data.summary).toEqual({ received: 1, accepted: 0, rejected: 1 });
    const item = json.data.items[0];
    expect(item.status).toBe('REJECTED');
    expect(item.channelVariantsValid).toBe(false);
    expect(item.productDraftId).toBeNull();
    const errs = item.errors as Array<{ code: string; stage: string; message: string }>;
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0].stage).toBe('CHANNEL_VARIANTS_VALIDATION');
    expect(errs.some((e) => e.code === 'UNKNOWN_CHANNEL_KEY')).toBe(true);
    expect(errs.some((e) => e.message.includes('naverpay'))).toBe(true);
  });

  it('③ 5축 중 하나 누락 (images 배열) — REJECTED + IMAGES_MISSING (다른 4축 PASS 분리 단언)', async () => {
    // copy/utm/pricing/policy 는 유효, images 만 누락 — 5축 분리 검증의 정합 단언.
    // Phase A1 SSoT 정합 — copy/utm string, images string[] (누락), pricing { feeRate }, policy { allowAds }.
    const partialCoupang = {
      copy: '쿠팡 헤드라인 — 겨울 강아지 코트',
      // images 누락 (string[] 부재)
      utm: 'utm_source=coupang&utm_medium=cpc',
      pricing: { feeRate: 0.078 },
      policy: { allowAds: true },
    };
    const itemWithMissingField = {
      ...validItem(),
      channelVariants: { coupang: partialCoupang },
    };
    const body = { schemaVersion: MONGPET_SCHEMA_VERSION, items: [itemWithMissingField] };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts/dry-run',
      body,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts/dry-run',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const item = res.json().data.items[0];
    expect(item.status).toBe('REJECTED');
    expect(item.channelVariantsValid).toBe(false);
    const errs = item.errors as Array<{ code: string; message: string }>;
    // IMAGES_MISSING 만 단일 위반 — 다른 4축 (copy/utm/pricing/policy) 은 PASS.
    expect(errs.some((e) => e.code === 'IMAGES_MISSING')).toBe(true);
    expect(errs.some((e) => e.code === 'COPY_MISSING' || e.code === 'COPY_INVALID')).toBe(false);
    expect(errs.some((e) => e.code === 'UTM_MISSING')).toBe(false);
    expect(errs.some((e) => e.code === 'PRICING_MISSING')).toBe(false);
    expect(errs.some((e) => e.code === 'POLICY_MISSING')).toBe(false);
  });
});
