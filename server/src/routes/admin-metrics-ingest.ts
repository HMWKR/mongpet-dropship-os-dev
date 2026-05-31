/**
 * Admin Metrics Ingest — R22-1 (송민호 BE, 2026-05-24).
 *
 * **위상**: 외부 시스템(쿠팡/네이버 광고 API, petshop) 이 CreativeMetric 데이터를 push 하기 위한 라우트.
 *
 *   POST /admin/metrics/ingest            : 단일 또는 배치(max 100) ingest
 *
 * **인증**: HMAC-SHA256 서명 검증 (CIG OS Connector 클라이언트 → petshop 호출 시 사용하는
 *           서명 알고리즘과 동일 — 방향만 반대). authenticate JWT 미들웨어 미사용 — 외부 시스템은
 *           User 컨텍스트 없이 호출.
 *
 *   canonical = `{ts}.{POST}.{path}.{sha256(rawBody)}` hex
 *   헤더 6종: Authorization Bearer / X-MongPet-Source / X-MongPet-Schema-Version /
 *            X-MongPet-Timestamp / X-MongPet-Signature / [X-MongPet-Idempotency-Key 선택]
 *
 * **자기합리화 회피**:
 *   - "JWT 로 충분" 차단 — 외부 시스템은 User 없이 호출. HMAC + Bearer 토큰 조합이 정합.
 *   - "Bearer 만 있어도 충분" 차단 — Bearer 단독은 토큰 노출 시 replay 위험. timestamp + HMAC
 *     로 replay window 5분 제한 + body integrity 보장.
 *   - "post.workspaceId 검증 생략" 차단 (R-HBA P0-E 해소, 2026-05-31, 김동현+조현우) —
 *     persistMetric 이 post 의 brief.workspaceId(4-hop) 를 조회하여 INGEST_ALLOWED_WORKSPACES
 *     env 화이트리스트와 대조. 비허용 workspace 대상 metric 은 WORKSPACE_NOT_ALLOWED 로 차단(create 0).
 *     production 에서 화이트리스트 미설정 시 503 INGEST_WHITELIST_MISSING fail-close,
 *     dev/test 미설정 시 unrestricted(null) — 기존 동작 보존.
 *
 * **에러 응답**:
 *   - 헤더 누락/형식 오류 → 401 AUTH_REQUIRED
 *   - 서명 불일치 / timestamp skew → 401 INVALID_SIGNATURE
 *   - body 검증 실패 → 400 VALIDATION_ERROR
 *   - postId 미존재 → 404 NOT_FOUND
 *   - 정상 → 201 + { persisted, skipped, rejected, errors[] }
 */
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendCreated, fail } from '../utils/response.js';
import { MONGPET_SCHEMA_VERSION, SUPPORTED_SCHEMA_VERSIONS } from '@shared/types/connector-contract.js';

// ─── Ingest body schema ─────────────────────────────────────────────────────

const METRIC_TYPES = [
  'impressions',
  'clicks',
  'add_to_cart',
  'purchases',
  'ad_spend',
  'fitting_starts',
  'saves',
  'shares',
] as const;
type MetricType = (typeof METRIC_TYPES)[number];

const SOURCE_CODES = ['coupang_ads', 'naver_ads', 'petshop_metrics', 'manual'] as const;
type SourceCode = (typeof SOURCE_CODES)[number];

const metricItemSchema = z.object({
  postId: z.string().uuid(),
  metricType: z.enum(METRIC_TYPES),
  value: z.number().finite().nonnegative(),
  source: z.enum(SOURCE_CODES),
  /** 외부 시스템 측정 시각 (ISO). 미제공 시 서버 수신 시각. */
  collectedAt: z.string().datetime().optional(),
});

const ingestBodySchema = z.union([
  // 단일 모드
  metricItemSchema.extend({
    /** 배치/단일 구분 — 명시 안 하면 단일. */
    items: z.never().optional(),
  }),
  // 배치 모드 — 최대 100건
  z.object({
    items: z.array(metricItemSchema).min(1).max(100),
  }),
]);

// ─── HMAC 검증 ──────────────────────────────────────────────────────────────

/** SEC-04 와 동일 fail-fast — production 부팅 시 INGEST_HMAC_SECRET 필수. */
function resolveIngestHmacSecret(): string | null {
  const secret = process.env.INGEST_HMAC_SECRET;
  if (process.env.NODE_ENV === 'production' && !secret) {
    // 부팅 시 검증은 server bootstrap 에서 별도 호출 권고 — 본 함수는 런타임 검증.
    // production 환경에서 secret 미설정이면 ingest 라우트 자체가 503 반환.
    return null;
  }
  return secret ?? 'dev-ingest-secret-change-in-prod-cig-os';
}

function resolveIngestBearerToken(): string | null {
  const token = process.env.INGEST_BEARER_TOKEN;
  if (process.env.NODE_ENV === 'production' && !token) {
    return null;
  }
  return token ?? 'dev-ingest-bearer-change-in-prod-cig-os';
}

/** workspace UUID 형식 검증 정규식 (화이트리스트 파싱용). */
const INGEST_WORKSPACE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * INGEST_ALLOWED_WORKSPACES 화이트리스트 resolve (R-HBA P0-E, 2026-05-31).
 *
 * comma 구분 UUID 목록 파싱. 미설정/공백/유효 UUID 0건 → null(unrestricted).
 * production + null 조합은 호출부(handler)에서 503 fail-close 로 차단한다.
 * 런타임 resolve — 테스트의 vi.stubEnv 반영을 보장한다.
 */
function resolveAllowedIngestWorkspaces(): Set<string> | null {
  const raw = process.env.INGEST_ALLOWED_WORKSPACES?.trim();
  if (!raw) return null;
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => INGEST_WORKSPACE_UUID_RE.test(s));
  return ids.length > 0 ? new Set(ids) : null;
}

/** timing-safe hex 비교 — petshop-mock 의 safeHexEqual 과 동일 알고리즘. */
function safeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

interface HmacAuthError {
  status: number;
  code: string;
  message: string;
}

/** 외부 호출 HMAC 검증 — petshop-mock 의 verifyAuth 와 동형 (방향 반대). */
function verifyIngestHmac(
  request: FastifyRequest,
  method: 'POST',
  path: string,
  hmacSecret: string,
  bearerToken: string,
  maxSkewSeconds = 300,
): HmacAuthError | null {
  const h = request.headers;
  const authz = (h.authorization ?? '') as string;
  const schemaVer = (h['x-mongpet-schema-version'] ?? '') as string;
  const ts = (h['x-mongpet-timestamp'] ?? '') as string;
  const sig = (h['x-mongpet-signature'] ?? '') as string;

  if (!authz.startsWith('Bearer ') || authz.slice(7) !== bearerToken) {
    return { status: 401, code: 'AUTH_REQUIRED', message: '인증이 필요합니다' };
  }
  // R30 plan steady-booping-sutton 옵션 C 적용 (2026-05-25):
  //   SUPPORTED_SCHEMA_VERSIONS 배열 검증 (deprecated 30일 윈도우 병행).
  //   '2026-05-22' (deprecated) / '2026-06-15' (현 권장) 양쪽 모두 수용 — petshop 측 갱신 합의 시점까지.
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(schemaVer as (typeof SUPPORTED_SCHEMA_VERSIONS)[number])) {
    return {
      status: 400,
      code: 'SCHEMA_VERSION_UNSUPPORTED',
      message: `지원하지 않는 스키마 버전입니다 (supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}, current: ${MONGPET_SCHEMA_VERSION})`,
    };
  }
  if (!ts || !sig) {
    return { status: 401, code: 'AUTH_REQUIRED', message: 'timestamp/signature 누락' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkewSeconds) {
    return { status: 401, code: 'INVALID_SIGNATURE', message: '서명 시각이 허용 범위를 벗어났습니다' };
  }
  const rawBody = (request as unknown as { rawBody?: string }).rawBody ?? '';
  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const canonical = `${ts}.${method.toUpperCase()}.${path}.${bodyHash}`;
  const expected = crypto.createHmac('sha256', hmacSecret).update(canonical).digest('hex');
  if (!safeHexEqual(expected, sig)) {
    return { status: 401, code: 'INVALID_SIGNATURE', message: '서명이 일치하지 않습니다' };
  }
  return null;
}

// ─── Ingest 처리 ────────────────────────────────────────────────────────────

interface IngestItemResult {
  postId: string;
  metricType: MetricType;
  status: 'PERSISTED' | 'POST_NOT_FOUND' | 'WORKSPACE_NOT_ALLOWED' | 'PERSIST_FAILED';
  error?: string;
}

/** 단일 metric item 영속 (postId 검증 + create). */
async function persistMetric(
  item: z.infer<typeof metricItemSchema>,
  allowedWorkspaces: Set<string> | null,
): Promise<IngestItemResult> {
  // R-HBA P0-E (2026-05-31) — postId 존재 검증 + workspace 화이트리스트 대조.
  // post → asset → brief → workspaceId 는 모두 required 관계(스키마 검증됨, 2026-05-31).
  const post = await prisma.creativePost.findFirst({
    where: { id: item.postId },
    select: { id: true, asset: { select: { brief: { select: { workspaceId: true } } } } },
  });
  if (!post) {
    return { postId: item.postId, metricType: item.metricType, status: 'POST_NOT_FOUND' };
  }
  // 허용되지 않은 workspace 대상 metric 차단 — cross-tenant 오염 방지 (create 0).
  if (allowedWorkspaces !== null && !allowedWorkspaces.has(post.asset.brief.workspaceId)) {
    return { postId: item.postId, metricType: item.metricType, status: 'WORKSPACE_NOT_ALLOWED' };
  }
  try {
    await prisma.creativeMetric.create({
      data: {
        postId: item.postId,
        metricType: item.metricType,
        value: item.value,
        source: item.source as SourceCode,
        collectedAt: item.collectedAt ? new Date(item.collectedAt) : new Date(),
      },
    });
    return { postId: item.postId, metricType: item.metricType, status: 'PERSISTED' };
  } catch (err) {
    return {
      postId: item.postId,
      metricType: item.metricType,
      status: 'PERSIST_FAILED',
      error: err instanceof Prisma.PrismaClientKnownRequestError ? err.code : 'UNKNOWN',
    };
  }
}

// ─── 라우트 등록 ────────────────────────────────────────────────────────────

export async function adminMetricsIngestRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /admin/metrics/ingest — HMAC 검증 후 단일/배치 영속.
  fastify.post('/ingest', async (request, reply) => {
    const hmacSecret = resolveIngestHmacSecret();
    const bearerToken = resolveIngestBearerToken();
    if (!hmacSecret || !bearerToken) {
      // production 에서 시크릿/토큰 미설정 → 503 명시 (운영자 환경 누락 인지).
      return reply
        .status(503)
        .send(fail('CONFIGURATION_MISSING', 'metrics ingest 환경 미설정'));
    }

    // R-HBA P0-E — workspace 화이트리스트 resolve. production + 미설정 → 503 fail-close.
    const allowedWorkspaces = resolveAllowedIngestWorkspaces();
    if (process.env.NODE_ENV === 'production' && allowedWorkspaces === null) {
      return reply
        .status(503)
        .send(fail('INGEST_WHITELIST_MISSING', 'metrics ingest 워크스페이스 화이트리스트 미설정'));
    }

    // 1) HMAC + 헤더 검증.
    const authErr = verifyIngestHmac(
      request,
      'POST',
      '/api/admin/metrics/ingest',
      hmacSecret,
      bearerToken,
    );
    if (authErr) {
      return reply.status(authErr.status).send(fail(authErr.code, authErr.message));
    }

    // 2) body 검증.
    const parsed = ingestBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', '요청 본문이 올바르지 않습니다'));
    }

    // 3) 단일 vs 배치 분기.
    const items =
      'items' in parsed.data && Array.isArray(parsed.data.items)
        ? parsed.data.items
        : [parsed.data as z.infer<typeof metricItemSchema>];

    // 4) 각 item 영속 + 결과 누적.
    const results: IngestItemResult[] = [];
    for (const item of items) {
      const r = await persistMetric(item, allowedWorkspaces);
      results.push(r);
    }

    const persisted = results.filter((r) => r.status === 'PERSISTED').length;
    const skipped = results.filter((r) => r.status === 'POST_NOT_FOUND').length;
    const rejected = results.filter((r) => r.status === 'WORKSPACE_NOT_ALLOWED').length;
    const errors = results.filter((r) => r.status === 'PERSIST_FAILED');

    return sendCreated(reply, {
      received: items.length,
      persisted,
      skipped,
      rejected,
      errors: errors.map((e) => ({ postId: e.postId, metricType: e.metricType, code: e.error })),
      items: results,
    });
  });
}

// ─── 외부에서도 테스트 가능하게 export ────────────────────────────────────────
export {
  resolveIngestHmacSecret,
  resolveIngestBearerToken,
  resolveAllowedIngestWorkspaces,
  verifyIngestHmac,
  safeHexEqual,
  ingestBodySchema,
};
