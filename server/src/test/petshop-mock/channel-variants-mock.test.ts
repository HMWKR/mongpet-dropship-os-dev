/**
 * petshop mock channelVariants 검증 — R26 Phase A3 단위 테스트 (임채원 DB 엔지니어).
 *
 * 목적: NEW-5 옵션 B 다채널 메타데이터(`channelVariants`)의 검증 룰을 실 petshop 미가동 상태에서도
 *      회귀 가드. mock 측 검증 룰이 향후 petshop 실 응답(별 PR 합의) 과 1:1 정합되도록 룰 표면 고정.
 *
 * 검증 케이스 (5 + 1):
 *   1. 3 채널 (coupang/smartstore/gmarket) 모두 5축 유효 → VALIDATED + channelVariantsValid=true
 *   2. coupang 단일 채널 + 5축 유효 → VALIDATED + channelVariantsValid=true
 *   3. 잘못된 채널 키 'naverpay' → REJECTED + errors[]에 UNKNOWN_CHANNEL_KEY + 채널 명시
 *   4. coupang 필수 필드 (copy) 누락 → REJECTED + errors[]에 COPY_MISSING
 *   5. channelVariants 미설정 (회귀 가드) → VALIDATED + channelVariantsValid 키 omit
 *   6. (추가) feeRate 범위 초과 (0.25) → REJECTED + PRICING_FEE_RATE_OUT_OF_RANGE
 *   7. (추가) createDraft 통과 시 in-memory store 영속 시뮬 확인 (COMMIT 경로)
 *
 * 자기합리화 회피:
 *   - "통과/실패 양분 단언만으로 충분" 차단 → errors[].code 까지 단언 (운영자 알림 분기 정합).
 *   - "channelVariants 미설정 시 mock 동작은 prior turn 정합 가정" 차단 → 명시적 omit 단언으로 회귀 가드.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildPetshopMock, getDraftChannelVariantsStore } from './index.js';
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

// ─── 헬퍼 — petshop-mock.test.ts 와 동일 구조 (DRY 우선 — 회귀 시 동시 갱신) ───
function makeHeaders(opts: {
  method: 'POST';
  path: string;
  body: unknown;
  idempotencyKey?: string;
}): { headers: Record<string, string>; rawBody: string } {
  const rawBody = JSON.stringify(opts.body);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto
    .createHmac('sha256', SECRET)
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
  return { headers, rawBody };
}

/** baseline item — channelVariants 외 필드 정합. */
function baseItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    externalDecisionId: 'cand-cv-1',
    source: { platform: 'DOMEGGOOK', supplierSkuCode: 'SKU-CV-001' },
    product: {
      title: '겨울 강아지 코트 (다채널)',
      categoryPath: ['DOG', 'APPAREL', 'WINTER'],
      kind: 'APPAREL',
    },
    pricing: { supplyPrice: 8000, recommendedSalePrice: 19900 },
    ...overrides,
  };
}

/**
 * 5축 유효 채널 payload — Phase A1 송민호 SSoT (`shared/types/connector-contract.ts` ChannelVariantPayload) 정합.
 * feeRate 는 채널별 Phase A1/A2 검증 통과값 (CHANNEL_FEE_RATES SSoT 일치).
 */
function validChannelPayload(channel: 'coupang' | 'smartstore' | 'gmarket') {
  const feeRateByChannel: Record<typeof channel, number> = {
    coupang: 0.078, // 의류 차등 — Phase A1/A2 검증 통과값
    smartstore: 0.0585, // 의류 차등 — Phase A1/A2 검증 통과값
    gmarket: 0.07, // default — Phase A1/A2 검증 통과값
  };
  return {
    copy: `${channel} 전용 카피 — 겨울 강아지 코트 / AI 피팅 표시`,
    images: [
      `https://cdn.mongpet.test/${channel}/thumb.jpg`,
      `https://cdn.mongpet.test/${channel}/d1.jpg`,
    ],
    utm: `utm_source=${channel}&utm_medium=cpc&utm_campaign=r26-launch&utm_content=cv-1`,
    pricing: { feeRate: feeRateByChannel[channel] },
    policy: { allowAds: true },
  };
}

describe('petshop mock channelVariants 검증 (R26 Phase A3)', () => {
  // ─── ① 3 채널 모두 + 5축 유효 ──────────────────────────────────────
  it('① coupang/smartstore/gmarket 3 채널 + 5축 유효 → VALIDATED + channelVariantsValid=true', async () => {
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-3ch',
          channelVariants: {
            coupang: validChannelPayload('coupang'),
            smartstore: validChannelPayload('smartstore'),
            gmarket: validChannelPayload('gmarket'),
          },
        }),
      ],
    };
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
    const json = res.json() as {
      success: boolean;
      data: { items: Array<{ status: string; channelVariantsValid?: boolean; errors?: unknown[] }> };
    };
    expect(json.success).toBe(true);
    expect(json.data.items[0].status).toBe('VALIDATED');
    expect(json.data.items[0].channelVariantsValid).toBe(true);
    expect(json.data.items[0].errors).toEqual([]);
  });

  // ─── ② coupang 단일 채널 + 5축 유효 ─────────────────────────────────
  it('② coupang 단일 채널 + 5축 유효 → VALIDATED + channelVariantsValid=true', async () => {
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-coupang-only',
          channelVariants: { coupang: validChannelPayload('coupang') },
        }),
      ],
    };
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
    const json = res.json() as {
      data: { items: Array<{ status: string; channelVariantsValid?: boolean }> };
    };
    expect(json.data.items[0].status).toBe('VALIDATED');
    expect(json.data.items[0].channelVariantsValid).toBe(true);
  });

  // ─── ③ 잘못된 채널 키 ─────────────────────────────────────────────
  it('③ 잘못된 채널 키 "naverpay" → REJECTED + UNKNOWN_CHANNEL_KEY', async () => {
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-bad-key',
          channelVariants: {
            naverpay: validChannelPayload('coupang'), // 5축 자체는 유효하나 키가 화이트리스트 외
          },
        }),
      ],
    };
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
    expect(res.statusCode).toBe(200); // 200 — base 통과, item 단위 REJECTED
    const json = res.json() as {
      data: {
        result: string;
        items: Array<{
          status: string;
          channelVariantsValid?: boolean;
          errors?: Array<{ code: string; message: string }>;
        }>;
      };
    };
    expect(json.data.items[0].status).toBe('REJECTED');
    expect(json.data.items[0].channelVariantsValid).toBe(false);
    expect(json.data.items[0].errors?.[0]?.code).toBe('UNKNOWN_CHANNEL_KEY');
    expect(json.data.items[0].errors?.[0]?.message).toContain('naverpay');
    expect(json.data.result).toBe('FAILED'); // 1/1 REJECTED → FAILED
  });

  // ─── ④ 필수 필드 누락 (copy 없음) ─────────────────────────────────
  it('④ coupang.copy 누락 → REJECTED + COPY_INVALID (Phase A1 SSoT — copy 는 string 비공백 필수)', async () => {
    const payload = validChannelPayload('coupang') as Record<string, unknown>;
    delete payload.copy;
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-no-copy',
          channelVariants: { coupang: payload },
        }),
      ],
    };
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
    const json = res.json() as {
      data: {
        items: Array<{
          status: string;
          channelVariantsValid?: boolean;
          errors?: Array<{ code: string; message: string }>;
        }>;
      };
    };
    expect(json.data.items[0].status).toBe('REJECTED');
    expect(json.data.items[0].channelVariantsValid).toBe(false);
    // copy 가 undefined → typeof !== 'string' → COPY_INVALID 분기 (Phase A1 SSoT 정합).
    const codes = (json.data.items[0].errors ?? []).map((e) => e.code);
    expect(codes).toContain('COPY_INVALID');
  });

  // ─── ⑤ channelVariants 미설정 — 회귀 가드 ─────────────────────────
  it('⑤ channelVariants 미설정 → VALIDATED + channelVariantsValid 키 omit (회귀)', async () => {
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [baseItem({ externalDecisionId: 'cand-no-cv' })], // channelVariants 키 자체 없음
    };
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
    const json = res.json() as {
      data: { items: Array<Record<string, unknown>> };
    };
    expect(json.data.items[0].status).toBe('VALIDATED');
    // channelVariantsValid 키 자체가 응답에 없어야 함 — 명시적 omit 단언.
    expect(Object.keys(json.data.items[0])).not.toContain('channelVariantsValid');
  });

  // ─── ⑥ feeRate 범위 초과 — 사용자 명세 SSoT ────────────────────────
  it('⑥ pricing.feeRate 0.25 (범위 초과) → REJECTED + PRICING_FEE_RATE_OUT_OF_RANGE', async () => {
    const payload = validChannelPayload('coupang') as Record<string, unknown>;
    payload.pricing = { feeRate: 0.25, suggestedPriceKrw: 19900 }; // 20% 초과
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-bad-fee',
          channelVariants: { coupang: payload },
        }),
      ],
    };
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
    const json = res.json() as {
      data: {
        items: Array<{
          status: string;
          channelVariantsValid?: boolean;
          errors?: Array<{ code: string; message: string }>;
        }>;
      };
    };
    expect(json.data.items[0].status).toBe('REJECTED');
    const codes = (json.data.items[0].errors ?? []).map((e) => e.code);
    expect(codes).toContain('PRICING_FEE_RATE_OUT_OF_RANGE');
  });

  // ─── ⑦ createDraft 통과 시 in-memory 영속 시뮬 ─────────────────────
  it('⑦ createDraft + 3 채널 유효 → channelVariants in-memory store 영속', async () => {
    const channelVariants = {
      coupang: validChannelPayload('coupang'),
      smartstore: validChannelPayload('smartstore'),
    };
    const body = {
      schemaVersion: MONGPET_SCHEMA_VERSION,
      items: [
        baseItem({
          externalDecisionId: 'cand-commit-cv',
          channelVariants,
        }),
      ],
    };
    const { headers, rawBody } = makeHeaders({
      method: 'POST',
      path: '/api/admin/import/product-drafts',
      body,
      idempotencyKey: 'idem-cv-commit-1',
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/import/product-drafts',
      headers,
      payload: rawBody,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json() as {
      data: {
        items: Array<{
          status: string;
          productDraftId: string | null;
          channelVariantsValid?: boolean;
        }>;
      };
    };
    expect(json.data.items[0].status).toBe('DRAFTED');
    expect(json.data.items[0].channelVariantsValid).toBe(true);
    const productDraftId = json.data.items[0].productDraftId;
    expect(productDraftId).toBeTruthy();

    // in-memory store 영속 확인.
    const store = getDraftChannelVariantsStore(app);
    expect(store.has(productDraftId as string)).toBe(true);
    expect(store.get(productDraftId as string)).toEqual(channelVariants);
  });
});
