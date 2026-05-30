/**
 * petshop Mock 서버 — CIG OS Connector 성공경로 E2E 검증 전용.
 *
 * 목적: 실제 petshop(MongPet Select) 4000 미가동/토큰 미발급 상태에서도
 *      Connector(dry-run/create-draft)의 HMAC 서명·계약 정합·idempotency 흐름을
 *      종단 간 검증한다. 이 mock 은 **production petshop 계약(schemaVersion 2026-05-22)** 을
 *      1:1 재현하므로, 향후 실 petshop 토큰 발급 시 클라이언트 코드 변경 0 으로 교체 가능하다.
 *
 * 검증 항목 (계약 §1.2 / §1.3):
 *   - 6 헤더 존재(Authorization Bearer / X-MongPet-Source / X-MongPet-Schema-Version /
 *     X-MongPet-Timestamp / X-MongPet-Signature / [X-MongPet-Idempotency-Key on commit])
 *   - HMAC-SHA256 canonical = `{ts}.{METHOD}.{path}.{sha256(rawBody)}` 일치 (timingSafeEqual)
 *   - schemaVersion === '2026-05-22' (body + header 일치)
 *   - ImportRequest 본문 Zod 검증 (items 1+)
 *
 * 응답:
 *   - dry-run 성공  → 200 + ImportResult(mode=DRY_RUN, items[].status='VALIDATED')
 *   - create-draft 성공 → 200 + ImportResult(mode=COMMIT, items[].status='DRAFTED', productDraftId)
 *   - 서명/시각 mismatch → 401 'INVALID_SIGNATURE'
 *   - 헤더 누락 → 401 'AUTH_REQUIRED'
 *   - schemaVersion mismatch → 400 'SCHEMA_VERSION_UNSUPPORTED' (계약 SSoT external-connector-contract.md §7.3 정합)
 *   - body 검증 실패 → 400 'VALIDATION_ERROR'
 *
 * idempotency: 동일 X-MongPet-Idempotency-Key 재요청 시 동일 응답 반환(in-memory Map).
 *
 * ─── R26 Phase A3 — channelVariants 확장 (임채원 DB 엔지니어) ───
 *
 * 목적: NEW-5 옵션 B (다채널 메타데이터 위임) 의 ProductDraft.channelVariants 검증을
 *      실 petshop 미가동 상태에서도 회귀 가능하게 mock 측에서 정합 시뮬레이션한다.
 *
 * 검증 룰 (사용자 명시 — petshop 실 응답 정합, 별 PR 합의 후 확정):
 *   - 채널 키 화이트리스트: 'coupang' / 'smartstore' / 'gmarket' 만 허용
 *     - 다른 키 (예: 'naverpay' / 'eleven_st' 등) 등장 시 REJECTED + UNKNOWN_CHANNEL_KEY
 *   - 각 채널 payload 의 5축 필수 (R26 Phase A1 송민호 SSoT 정합 갱신 — 2026-05-24):
 *     ① copy   — string (비공백) 필수. 채널 헤드라인 / 검색어 SEO 텍스트.
 *     ② images — string[] 필수 (배열). 빈 배열 허용 (메인 이미지 fallback). 각 항목은 URL 문자열.
 *     ③ utm    — string (비공백) 필수. UTM 쿼리 결합 문자열 (utm_source=…&utm_medium=…&utm_campaign=…).
 *     ④ pricing — { feeRate: number ∈ [0, 0.2] } 필수. feeRate 범위 강제.
 *     ⑤ policy — { allowAds: boolean } 필수. SKU Ad Eligibility Gate 채널 분기.
 *   - feeRate 0.078 (COUPANG) / 0.0585 (NAVER/smartstore) / 0.07 (GMARKET) 통과 — Phase A1/A2 정합
 *   - 위반 1건 이상이면 해당 item.status='REJECTED' + errors[]에 채널·코드·메시지 누적
 *
 * 응답 확장 (channelVariants 있을 때만):
 *   - 통과: items[].channelVariantsValid = true (VALIDATED/DRAFTED 유지)
 *   - 위반: items[].channelVariantsValid = false + status='REJECTED' + errors[]
 *   - channelVariants 미설정: channelVariantsValid 키 자체 omit (회귀 동작 정합)
 *
 * 비고: petshop 실 응답 (별 PR 예정) 의 schemaVersion 갱신 의제는 본 mock 이 SSoT 가
 *      *아니다* — petshop schema 변경 합의 후 본 mock 도 동기 갱신. 현 시점은
 *      schemaVersion '2026-05-22' 유지 + channelVariants 검증 룰만 mock 우선 적용.
 */
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MONGPET_SCHEMA_VERSION, SUPPORTED_SCHEMA_VERSIONS, type ImportResult } from '@shared/types/connector-contract.js';

export interface PetshopMockConfig {
  /** HMAC 서명 시크릿 — CIG OS Connector 클라이언트가 동일 값을 사용해야 함. */
  hmacSecret: string;
  /** Bearer 토큰 (Authorization 헤더 단순 매칭, scope 없음). */
  bearerToken: string;
  /** 허용 source code (X-MongPet-Source 검증). 기본 'mongpet-cig-os'. */
  sourceCode?: string;
  /** 타임스탬프 허용 skew(초). 기본 300초(5분) — 계약 §1.3 권장값. */
  maxSkewSeconds?: number;
  /** 로깅 활성화. 기본 false(테스트 stderr 노이즈 제거). */
  enableLogger?: boolean;
}

/** HMAC 서명 재계산 (클라이언트 signRequest 와 동일 알고리즘). */
function recomputeSignature(params: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  rawBody: string;
}): string {
  const bodyHash = crypto.createHash('sha256').update(params.rawBody).digest('hex');
  const canonical = `${params.timestamp}.${params.method.toUpperCase()}.${params.path}.${bodyHash}`;
  return crypto.createHmac('sha256', params.secret).update(canonical).digest('hex');
}

/** timingSafeEqual — 두 hex 문자열 비교 (길이 다르면 false). */
function safeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

const itemSchema = z
  .object({
    externalDecisionId: z.string().min(1),
    source: z.object({
      platform: z.string(),
      supplierSkuCode: z.string(),
    }),
    product: z.object({
      title: z.string().min(1),
      categoryPath: z.array(z.string()),
      kind: z.string(),
    }),
    pricing: z.object({
      supplyPrice: z.number(),
      recommendedSalePrice: z.number(),
    }),
  })
  .passthrough(); // 추가 필드(images/options/sizeChart/compliance/sourcingDecision/channelVariants) 허용

const importRequestSchema = z.object({
  schemaVersion: z.string(),
  items: z.array(itemSchema).min(1).max(100),
});

// ─── R26 Phase A3 → R29 Step 2-B-1 — channelVariants 검증 ─────────────────
//
// **R29 갱신 (송민호)**: 기존 mock inline 검증 로직을 `server/src/lib/channel-variants/validate.ts`
// SSoT 로 추출. mock + production 라우트 (`PATCH /api/candidates/:id/channel-variants`) 양쪽이
// 같은 검증 함수 사용 → drift 0 보장.
//
// 화이트리스트: petshop 실 응답 정합 (별 PR 합의 후 확정). NEW-5 ADR 옵션 B 1순위 3 채널.
// 다른 키 (naverpay/eleven_st/kakao_gift 등) 등장 시 REJECT — 다음 schemaVersion bump 까지 차단.
import { validateChannelVariants } from '../../lib/channel-variants/validate.js';


/**
 * petshop Mock 서버 인스턴스 구성. **listen 안 함** — 호출측에서 `await app.listen(...)`.
 * 테스트는 이 인스턴스에 `app.inject` 또는 같은 프로세스에서 listen 후 fetch.
 */
export async function buildPetshopMock(cfg: PetshopMockConfig): Promise<FastifyInstance> {
  const sourceCode = cfg.sourceCode ?? 'mongpet-cig-os';
  const maxSkew = cfg.maxSkewSeconds ?? 300;

  const app = Fastify({ logger: cfg.enableLogger ?? false });

  // raw body 보존 — HMAC 재계산에 필수(JSON.stringify 라운드트립 시 키 순서·공백 차이로 해시 불일치).
  // contentTypeParser 로 string 보존 → done(null, parsed). request.rawBody 에도 보관.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const raw = (body as string) ?? '';
    (req as unknown as { rawBody: string }).rawBody = raw;
    if (raw === '') {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      (err as Error & { statusCode?: number }).statusCode = 400;
      done(err as Error, undefined);
    }
  });

  // idempotency 캐시(in-memory) — 동일 key 재요청 시 첫 응답 그대로 반환.
  const idempotencyCache = new Map<string, ImportResult>();

  // R26 Phase A3 — ProductDraft channelVariants in-memory 영속 시뮬레이션 (commit 경로).
  // 실 petshop 의 ProductDraft.channelVariants JSONB 컬럼 정합 — 회귀 가드 용도.
  // 키: productDraftId, 값: 통과한 channelVariants 객체.
  const draftChannelVariantsStore = new Map<string, unknown>();

  /** 공통 HMAC + 헤더 검증. 통과 시 null, 실패 시 { status, code, message }. */
  function verifyAuth(
    request: import('fastify').FastifyRequest,
    method: 'POST',
    path: string,
    requireIdempotency: boolean,
  ): { status: number; code: string; message: string } | null {
    const h = request.headers;
    const authz = (h.authorization ?? '') as string;
    const source = (h['x-mongpet-source'] ?? '') as string;
    const schemaVer = (h['x-mongpet-schema-version'] ?? '') as string;
    const ts = (h['x-mongpet-timestamp'] ?? '') as string;
    const sig = (h['x-mongpet-signature'] ?? '') as string;
    const idem = (h['x-mongpet-idempotency-key'] ?? '') as string;

    if (!authz.startsWith('Bearer ') || authz.slice(7) !== cfg.bearerToken) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'invalid bearer token' };
    }
    if (source !== sourceCode) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'invalid source code' };
    }
    // F6 (R30 code-review max, 2026-05-26) — SUPPORTED_SCHEMA_VERSIONS 배열 검증 (deprecated 30일 윈도우 정합).
    //   admin-metrics-ingest.ts 와 동일 패턴 — CIG OS 양방향 (inbound ingest / outbound mock) 비대칭 차단.
    // CR-fix #8 (2026-05-26) — 에러 코드 SSoT 정합:
    //   계약 SSoT (docs/integration/external-connector-contract.md §7.3 / dropship-os-sync-package-2026-05-24-R23.md) 가
    //   `SCHEMA_VERSION_UNSUPPORTED` 로 명시. admin-metrics-ingest.ts (CR 직전 변경) 도 본 코드 사용.
    //   mock 만 legacy `SCHEMA_VERSION_MISMATCH` 잔존 → contract surface 비대칭 → 정렬.
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(schemaVer as (typeof SUPPORTED_SCHEMA_VERSIONS)[number])) {
      return {
        status: 400,
        code: 'SCHEMA_VERSION_UNSUPPORTED',
        message: `unsupported (supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}, current: ${MONGPET_SCHEMA_VERSION}, got: ${schemaVer})`,
      };
    }
    if (!ts || !sig) {
      return { status: 401, code: 'AUTH_REQUIRED', message: 'missing timestamp or signature' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkew) {
      return { status: 401, code: 'INVALID_SIGNATURE', message: 'timestamp skew too large' };
    }
    if (requireIdempotency && !idem) {
      return { status: 400, code: 'IDEMPOTENCY_REQUIRED', message: 'X-MongPet-Idempotency-Key required' };
    }

    const rawBody = (request as unknown as { rawBody?: string }).rawBody ?? '';
    const expected = recomputeSignature({
      secret: cfg.hmacSecret,
      timestamp: ts,
      method,
      path,
      rawBody,
    });
    if (!safeHexEqual(expected, sig)) {
      return { status: 401, code: 'INVALID_SIGNATURE', message: 'HMAC mismatch' };
    }
    return null;
  }

  /**
   * ImportResult 빌더 — mode 별로 status / draftId 결정 + R26 channelVariants 검증 통합.
   *
   * channelVariants 정책:
   *   - item.channelVariants 미설정 → 검증 skip, channelVariantsValid 키 omit (회귀 가드).
   *   - 통과 → status='VALIDATED'/'DRAFTED' 유지 + channelVariantsValid=true + commit 시 store 영속.
   *   - 위반 → status='REJECTED' + channelVariantsValid=false + errors[]에 채널·코드 누적.
   *
   * 자기합리화 회피: "VALIDATED 가 곧 channelVariantsValid 동의어" 차단 — 두 개념 분리.
   *   VALIDATED 는 base ImportRequest item 정합 (R10 baseline), channelVariantsValid 는 R26 다채널 메타.
   */
  function buildResult(
    mode: 'DRY_RUN' | 'COMMIT',
    items: Array<{ externalDecisionId: string; channelVariants?: unknown }>,
  ): ImportResult {
    const jobId = `mockjob_${crypto.randomBytes(8).toString('hex')}`;
    let rejectedCount = 0;
    const resultItems = items.map((it) => {
      const hasChannelVariants = it.channelVariants !== undefined && it.channelVariants !== null;
      // base item.errors[]에 누적 — ImportItemError stage/code/severity/message 4축 SSoT.
      const baseErrors: Array<{
        stage: string;
        code: string;
        severity: 'BLOCKER' | 'WARNING' | 'INFO';
        message: string;
      }> = [];
      let channelVariantsValid: boolean | undefined = undefined;
      const productDraftIdSeed = crypto.randomBytes(6).toString('hex');

      if (hasChannelVariants) {
        const v = validateChannelVariants(it.channelVariants);
        channelVariantsValid = v.valid;
        for (const err of v.errors) {
          baseErrors.push({
            stage: 'CHANNEL_VARIANTS_VALIDATION',
            code: err.code,
            severity: 'BLOCKER',
            message: err.channel ? `[${err.channel}] ${err.message}` : err.message,
          });
        }
      }

      // status 결정 — channelVariants 위반 시 REJECTED, 통과 또는 미설정 시 mode 기본값.
      let status: 'VALIDATED' | 'DRAFTED' | 'REJECTED';
      let productDraftId: string | null;
      if (channelVariantsValid === false) {
        status = 'REJECTED';
        productDraftId = null;
        rejectedCount += 1;
      } else {
        status = mode === 'DRY_RUN' ? 'VALIDATED' : 'DRAFTED';
        productDraftId = mode === 'COMMIT' ? `draft_${productDraftIdSeed}` : null;
        // commit + channelVariants 통과 시 in-memory 영속 (실 petshop ProductDraft 시뮬).
        if (mode === 'COMMIT' && productDraftId && channelVariantsValid === true) {
          draftChannelVariantsStore.set(productDraftId, it.channelVariants);
        }
      }

      // channelVariantsValid 는 channelVariants 가 명시된 경우에만 노출 — 회귀 가드.
      const itemOut: ImportResult['items'][number] & { channelVariantsValid?: boolean } = {
        externalDecisionId: it.externalDecisionId,
        status,
        productDraftId,
        duplicateOfProductId: null,
        errors: baseErrors,
      };
      if (channelVariantsValid !== undefined) {
        itemOut.channelVariantsValid = channelVariantsValid;
      }
      return itemOut;
    });

    return {
      result: rejectedCount === 0 ? 'SUCCESS' : rejectedCount === items.length ? 'FAILED' : 'PARTIAL_SUCCESS',
      jobId,
      mode,
      summary: {
        received: items.length,
        accepted: items.length - rejectedCount,
        rejected: rejectedCount,
      },
      items: resultItems,
    };
  }

  // ─── POST /api/admin/import/product-drafts/dry-run ──────────────────────────
  app.post('/api/admin/import/product-drafts/dry-run', async (request, reply) => {
    const authErr = verifyAuth(request, 'POST', '/api/admin/import/product-drafts/dry-run', false);
    if (authErr) {
      return reply.status(authErr.status).send({
        success: false,
        error: { code: authErr.code, message: authErr.message },
      });
    }
    const parsed = importRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'invalid ImportRequest' },
      });
    }
    // F6 정합 — body schemaVersion 도 SUPPORTED 배열 검증.
    // CR-fix #8 (2026-05-26) — code 'SCHEMA_VERSION_UNSUPPORTED' (계약 SSoT 정합, 헤더 검증과 통일).
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(parsed.data.schemaVersion as (typeof SUPPORTED_SCHEMA_VERSIONS)[number])) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'SCHEMA_VERSION_UNSUPPORTED',
          message: `body schemaVersion ${parsed.data.schemaVersion} not in [${SUPPORTED_SCHEMA_VERSIONS.join(', ')}]`,
        },
      });
    }
    // R26 — passthrough 통과한 channelVariants 를 buildResult 에 직접 전달.
    const itemsWithChannelVariants = parsed.data.items.map((it) => ({
      externalDecisionId: it.externalDecisionId,
      channelVariants: (it as unknown as Record<string, unknown>).channelVariants,
    }));
    const result = buildResult('DRY_RUN', itemsWithChannelVariants);
    return reply.status(200).send({ success: true, data: result });
  });

  // ─── POST /api/admin/import/product-drafts (commit) ─────────────────────────
  app.post('/api/admin/import/product-drafts', async (request, reply) => {
    const authErr = verifyAuth(request, 'POST', '/api/admin/import/product-drafts', true);
    if (authErr) {
      return reply.status(authErr.status).send({
        success: false,
        error: { code: authErr.code, message: authErr.message },
      });
    }
    const idem = request.headers['x-mongpet-idempotency-key'] as string;
    // idempotency 재요청 → 캐시된 동일 응답.
    const cached = idempotencyCache.get(idem);
    if (cached) {
      return reply.status(200).send({ success: true, data: cached });
    }

    const parsed = importRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'invalid ImportRequest' },
      });
    }
    // F6 정합 — body schemaVersion 도 SUPPORTED 배열 검증.
    // CR-fix #8 (2026-05-26) — code 'SCHEMA_VERSION_UNSUPPORTED' (계약 SSoT 정합, 헤더 검증과 통일).
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(parsed.data.schemaVersion as (typeof SUPPORTED_SCHEMA_VERSIONS)[number])) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'SCHEMA_VERSION_UNSUPPORTED',
          message: `body schemaVersion ${parsed.data.schemaVersion} not in [${SUPPORTED_SCHEMA_VERSIONS.join(', ')}]`,
        },
      });
    }
    // R26 — passthrough 통과한 channelVariants 를 buildResult 에 직접 전달.
    // commit 경로 — 통과한 channelVariants 는 draftChannelVariantsStore 에 영속 시뮬.
    const itemsWithChannelVariants = parsed.data.items.map((it) => ({
      externalDecisionId: it.externalDecisionId,
      channelVariants: (it as unknown as Record<string, unknown>).channelVariants,
    }));
    const result = buildResult('COMMIT', itemsWithChannelVariants);
    idempotencyCache.set(idem, result);
    return reply.status(200).send({ success: true, data: result });
  });

  // R26 — 테스트가 ProductDraft channelVariants 영속 시뮬레이션을 검증할 수 있도록 store 노출.
  // 라이프사이클: buildPetshopMock 인스턴스별 1 store. app.close() 시 GC 정합.
  (app as unknown as { _draftChannelVariantsStore: Map<string, unknown> })._draftChannelVariantsStore =
    draftChannelVariantsStore;

  await app.ready();
  return app;
}

/**
 * 테스트 헬퍼 — buildPetshopMock 인스턴스에서 channelVariants 영속 store 접근.
 * commit 경로 통과 시 productDraftId 키로 영속된 channelVariants 확인 용도.
 */
export function getDraftChannelVariantsStore(app: FastifyInstance): Map<string, unknown> {
  const store = (app as unknown as { _draftChannelVariantsStore?: Map<string, unknown> })
    ._draftChannelVariantsStore;
  if (!store) {
    throw new Error('petshop-mock: _draftChannelVariantsStore not initialized — buildPetshopMock 미경유');
  }
  return store;
}

/**
 * 테스트 외부에서도 사용 가능한 manual run 헬퍼 (개발자가 curl 로 점검할 때).
 * dev 시 `tsx server/src/test/petshop-mock/run.ts` 로 기동.
 */
export async function startPetshopMockStandalone(opts: {
  port: number;
  hmacSecret: string;
  bearerToken: string;
}): Promise<FastifyInstance> {
  const app = await buildPetshopMock({
    hmacSecret: opts.hmacSecret,
    bearerToken: opts.bearerToken,
    enableLogger: true,
  });
  await app.listen({ port: opts.port, host: '127.0.0.1' });
  return app;
}
