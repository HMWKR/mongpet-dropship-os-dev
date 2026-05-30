/**
 * MongPet CIG OS — Fastify API 서버 (포트 4100, petshop 4000과 분리).
 *
 * Module A Sourcing → Connector → Module B Creative → Guardrail → Performance.
 * 현재(Turn 2): Sourcing API. 이후 Turn에서 connector/creative/guardrail register 추가.
 */
import { pathToFileURL } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { authRoutes } from './routes/auth.js';
import { sourcingRoutes } from './routes/sourcing.js';
import { sourcingRequestsRoutes } from './routes/sourcing-requests.js';
import { candidatesRoutes } from './routes/candidates.js';
import { candidateTagsRoutes, candidateTagAssignmentRoutes } from './routes/candidate-tags.js';
import { connectorRoutes } from './routes/connector.js';
import { creativeRoutes } from './routes/creative.js';
import { creativePostsRoutes } from './routes/creative-posts.js';
import { brandGuidesRoutes } from './routes/creative-brand-guides.js';
import { supplierSizeMappingsRoutes } from './routes/supplier-size-mappings.js';
import { performanceRoutes } from './routes/performance.js';
import { analyticsRoutes } from './routes/analytics.js';
import { adminMetricsIngestRoutes } from './routes/admin-metrics-ingest.js';
import { auditLogsRoutes } from './routes/audit-logs.js';
import { rightsReviewRoutes } from './routes/rights-review.js';
import { notificationRulesRoutes } from './routes/notification-rules.js';
import { channelAccountsRoutes } from './routes/channel-accounts.js';
import { creativeExperimentsRoutes } from './routes/creative-experiments.js';
import { ugcUsageConsentsRoutes } from './routes/ugc-usage-consents.js';
import { creativeCostLogsRoutes } from './routes/creative-cost-logs.js';
import { adsSpyRoutes } from './routes/ads-spy.js';
import { imageSearchRoutes } from './routes/image-search.js';
// R18-4 P2-6/P2-7 (이준혁) — 워터마크 감지 + 라이선스 증빙 archive.
import { watermarkDetectRoutes } from './routes/watermark-detect.js';
import { rightsEvidenceRoutes } from './routes/rights-evidence.js';
// R19-3 P2 (송민호) — 800+ 도매 디렉토리 (셀러나우 벤치마크).
import { wholesaleDirectoryRoutes } from './routes/wholesale-directory.js';
// R23-3 NEW-9 (송민호) — AI Creative Finder (Minea 벤치마크).
import { creativeFinderRoutes } from './routes/creative-finder.js';
import { disconnectPrisma, prismaSystem as prisma } from './lib/prisma.js';
import { accessCookieName } from './lib/auth-cookies.js';
import { Prisma } from '@prisma/client';
import { fail } from './utils/response.js';

// SEC-04 — JWT 시크릿 dev fallback (production 에서는 사용 금지, 부팅 시 거부).
const DEV_JWT_SECRET_FALLBACK = 'dev-secret-change-in-prod-cig-os';

// SEC-05 — CORS 허용 origin 기본값(dev/test fallback).
//  - 3002: FE dev (next dev) — 일상 개발
//  - 3003: FE production build 측정 인프라 (next start -p 3003 + Lighthouse/Playwright perf 측정 인스턴스)
//          → runtime production 도메인 영향 0. production 부팅 시에는 CORS_ORIGINS env 로 운영 도메인 명시.
// production(NODE_ENV=production) 부팅 시 CORS_ORIGINS env 미설정이면 `buildCorsOriginChecker` 가 fail-fast 거부
// (SEC-04 JWT_SECRET 와 동형 fail-fast 패턴 — dev 편의 기본값이 production 으로 새는 것을 차단).
const DEFAULT_CORS_ORIGINS = 'http://localhost:3002,http://localhost:3003';

// SEC-06 — HSTS maxAge: 180일 (RFC 6797 권장 6개월, OWASP HSTS Cheatsheet 정합).
// preload 는 운영 도메인이 hstspreload.org 사전등록 동의 + apex 도메인 정책 결정이 필요한
// 비가역 정책이므로 false 로 명시(MVP 단계에서는 등록 보류). includeSubDomains 는 true 로
// 향후 *.mongpet.net 서브도메인까지 강제 — production 운영 도메인 단일이라 안전.
const HSTS_MAX_AGE_SECONDS = 15552000;

/**
 * SEC-04 — JWT_SECRET 검증. production 에서 미설정 또는 dev fallback 과 동일하면 부팅 거부.
 * dev/test 는 fallback 허용. 검증 통과 시 실제 사용할 secret 반환.
 */
function resolveJwtSecret(server: FastifyInstance): string {
  const secret = process.env.JWT_SECRET;
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && (!secret || secret === DEV_JWT_SECRET_FALLBACK)) {
    server.log.fatal(
      'JWT_SECRET 미설정 또는 기본값(dev fallback)입니다. production 부팅을 거부합니다. 안전한 시크릿을 환경변수로 설정하세요.',
    );
    process.exit(1);
  }
  return secret ?? DEV_JWT_SECRET_FALLBACK;
}

/**
 * SEC-05 — CORS allowlist 파싱. CORS_ORIGINS(쉼표구분).
 *  - dev/test: env 미설정 시 `DEFAULT_CORS_ORIGINS`(localhost:3002 + localhost:3003) fallback.
 *  - production: env 필수. 미설정 시 SEC-04 와 동형 fail-fast(process.exit(1)) — dev fallback 이
 *    production 으로 새어 들어가 임의 localhost 출처가 운영 origin 으로 둔갑하는 사고 차단.
 * origin 헤더가 없는 요청(동일 출처/서버간/curl 등)은 CORS 대상이 아니므로 허용,
 * allowlist 외 origin 은 `cb(null, false)` 로 거부(ACAO 헤더 미반영 → 브라우저 응답 판독 차단).
 */
function buildCorsOriginChecker(
  server: FastifyInstance,
): (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => void {
  const envRaw = process.env.CORS_ORIGINS;
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && (!envRaw || envRaw.trim().length === 0)) {
    server.log.fatal(
      'CORS_ORIGINS 미설정입니다. production 에서는 운영 콘솔 도메인을 명시해야 합니다(쉼표 구분). 부팅을 거부합니다.',
    );
    process.exit(1);
  }
  const raw = envRaw ?? DEFAULT_CORS_ORIGINS;
  const allowlist = raw
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  return (origin, cb) => {
    // origin 헤더가 없는 요청(동일 출처/서버간/curl)은 CORS 대상 아님 — 허용.
    if (!origin) {
      cb(null, true);
      return;
    }
    cb(null, allowlist.includes(origin));
  };
}

/**
 * 서버 인스턴스 구성 — 플러그인(helmet/cors/jwt/rate-limit) + content-type parser +
 * 에러/404 핸들러 + 전 라우트 register 까지 수행하고 `ready()` 까지 마친 인스턴스를 반환한다.
 * **listen 은 하지 않는다** (테스트는 fastify.inject 로 HTTP 레이어를 in-process 검증).
 * main() 과 통합테스트가 동일 구성을 공유 — drift 방지(테스트가 실서버와 다른 구성을 검증하는 위험 제거).
 */
export async function buildServer(): Promise<FastifyInstance> {
  const server = Fastify({
    // test 환경은 로거 비활성(통합테스트 stderr 노이즈 제거). dev=info, 그 외=warn.
    // SEC-03 의 서버측 에러 로깅은 운영(dev/prod)에서 유지되며, 테스트는 응답 body 단언으로 검증.
    logger:
      process.env.NODE_ENV === 'test'
        ? false
        : { level: process.env.NODE_ENV === 'development' ? 'info' : 'warn' },
  });

  const jwtSecret = resolveJwtSecret(server);

  // SEC-06 — helmet 옵션 명시화 (API 서버 특성 반영).
  //  - contentSecurityPolicy: false — CIG OS API 는 JSON 응답만 반환하는 API 서버다(HTML 페이지 0).
  //    CSP 는 브라우저가 HTML 렌더링 컨텍스트에서 강제하는 정책이라 API 응답에는 의미가 없고,
  //    helmet 기본 CSP(default-src 'self' 등) 는 향후 Swagger/docs UI 도입 시 인라인 script 차단으로
  //    깨진다. 도입 시 해당 라우트에만 라우트-level helmet 옵션으로 별도 정책을 켠다.
  //  - hsts: production 에서 6개월(15552000s) + includeSubDomains + preload=false.
  //    preload 등록은 비가역(제거에 수개월) 이므로 운영 도메인 정책 확정 후 별도 의제로.
  //    dev/test 는 HTTPS 가 아니므로 hsts 자체를 끈다(localhost http 에 hsts 헤더 무의미).
  //  - 그 외(X-Frame-Options=SAMEORIGIN, X-Content-Type-Options=nosniff, Referrer-Policy 등)는
  //    helmet 기본을 그대로 사용 — API 서버에도 안전한 기본값.
  const isProductionForHelmet = process.env.NODE_ENV === 'production';
  await server.register(helmet, {
    contentSecurityPolicy: false,
    hsts: isProductionForHelmet
      ? { maxAge: HSTS_MAX_AGE_SECONDS, includeSubDomains: true, preload: false }
      : false,
  });
  await server.register(cors, { origin: buildCorsOriginChecker(server), credentials: true });
  // @fastify/cookie — refresh token HttpOnly 쿠키 read/setCookie 지원.
  // 별도 secret 미지정(서명된 쿠키 미사용 — refresh 토큰 자체가 random 256 bit hex 라 서명 불요).
  await server.register(cookie);
  // SEC-옵션C Phase 1 (2026-05-23) — access token cookie 전환.
  //  - cookie 옵션: request.jwtVerify() 가 cookie 에서 access token 추출 가능.
  //  - extractToken: cookie 우선 → 없으면 Authorization Bearer (backwards-compat).
  //    cookie 가 fresh(매 login/refresh 시 갱신), 헤더 토큰은 stale 가능(localStorage 동기화 없음) —
  //    fresh 우선이 정합. FE 가 Phase 2 에서 헤더 제거 PR 머지하면 헤더 fallback 분기는 자연사.
  //  - signed: false — refresh 와 동일 정책. access token 자체가 JWT 서명을 자체 검증하므로
  //    cookie 서명까지 중첩하면 비용만 추가(보안 가치 0).
  await server.register(jwt, {
    secret: jwtSecret,
    cookie: { cookieName: accessCookieName(), signed: false },
    verify: {
      extractToken: (request) => {
        const cookieValue = request.cookies?.[accessCookieName()];
        if (cookieValue) return cookieValue;
        const header = request.headers.authorization;
        if (header && /^Bearer\s/i.test(header)) {
          const parts = header.split(' ');
          if (parts.length === 2) return parts[1];
        }
        // 둘 다 없으면 void 반환 → fastify-jwt 내부 BadRequestError → authenticate 가 401 매핑.
        return undefined;
      },
    },
  });
  // 글로벌 rate limit (일반 100req/min). login route는 자체 config로 10req/min.
  // test 환경은 auth-sweep 같은 전 라우트 일괄 스윕 테스트가 동일 IP 로 100+ 요청을 수행하므로
  // 임계를 크게 잡음 (10,000) — 운영(dev/prod)의 100/min 정책에는 영향 0.
  // R14 NEW-1 (송민호, 2026-05-24) — 라우트 수가 100 근접 후 auth-sweep 의 단일 시드 IP 한도 도달.
  //
  // **R18-3 (송민호, 2026-05-24)** — WALK-SUITE-RATE-LIMIT-CASCADE 해소.
  //   박지훈 R17-4 발견: playwright owner 16 FAIL 다수가 rate-limit 429 누적 — visual-walk spec 들이
  //   동일 IP (localhost) 로 16 tests × N seed 호출 = 100+ 요청 누적. dev 환경에서도 e2e 부하 흡수가
  //   필요하지만 NODE_ENV='development' 라 test 분기 미작동.
  //
  //   해결: 명시 ENV `RATE_LIMIT_MAX` 우선 — 운영자가 e2e 가동 시 `RATE_LIMIT_MAX=10000` 설정.
  //         NODE_ENV='test' 분기는 vitest 통합테스트 자동화 보존 (변경 0).
  //         미설정 시 운영(prod) 100/min 정책 유지 (회귀 0).
  //
  // **R20-4 (송민호, 2026-05-24)** — `RATE_LIMIT_MAX=0` 우회 옵션 추가 (E2E 부하 시나리오).
  //   값 0 → @fastify/rate-limit 미등록 (rate-limit 완전 비활성). e2e 가 동시 100+ tests × seed 호출
  //   누적 시 활용 — visual-walk + sourcing-walk 동시 가동 시 윈도우 폭주 회피.
  //   *자기합리화 회피* (사용자 명시): "운영(prod) 에서도 0 으로 끌 수 있음" 차단 —
  //   본 분기는 *명시 ENV* 일 때만 적용, 미설정 prod 는 100/min 유지. ENV 자체가 운영자 의도 명시.
  const envOverride = process.env.RATE_LIMIT_MAX;
  const isRateLimitDisabled = envOverride === '0';
  const rateLimitMax = envOverride && /^\d+$/.test(envOverride) && envOverride !== '0'
    ? parseInt(envOverride, 10)
    : process.env.NODE_ENV === 'test'
      ? 10000
      : 100;
  if (!isRateLimitDisabled) {
    await server.register(rateLimit, { max: rateLimitMax, timeWindow: '1 minute' });
  } else {
    server.log.warn(
      'RATE_LIMIT_MAX=0 — rate-limit 플러그인 미등록 (E2E 부하 우회). prod 환경에서는 위험 — env 미설정 권장.',
    );
  }

  // R15-2 (이준혁) — multipart 플러그인 등록. image-search/upload 라우트 활성화.
  // 파일 크기 5MB 전역 안전 상한 (라우트별 file({ limits }) 로 추가 제한 가능).
  // attachFieldsToBody=false — 라우트가 request.file() 으로 명시 스트림 처리 (메모리 효율).
  await server.register(multipart, {
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 1,
      fields: 10,
    },
  });

  // 빈 본문 허용 JSON 파서 (defense-in-depth) — Fastify 기본 파서는
  // `Content-Type: application/json` + 빈 본문을 FST_ERR_CTP_EMPTY_JSON_BODY(400)로
  // 거부한다. body가 선택적인 action 엔드포인트(qa/approve/reject/publish 등)에서
  // 클라이언트가 빈 본문 + json content-type을 보내도 핸들러까지 도달하도록 undefined 로 통과.
  // 비어있지 않은 본문은 기존과 동일하게 JSON.parse, 파싱 실패는 400 유지.
  //
  // **R22-1 (송민호, 2026-05-24)** — HMAC 서명 검증용 rawBody 보존.
  //   metrics ingest 라우트 (`POST /admin/metrics/ingest`) 가 HMAC 검증을 위해 raw body 필요.
  //   JSON.parse 후 재직렬화는 키 순서/공백 차이로 해시 불일치 위험 — petshop-mock 과 동형 패턴.
  //   다른 라우트는 request.rawBody 를 사용하지 않으므로 회귀 0.
  server.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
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

  // 전역 에러 핸들러 (SEC-03 정보 노출 차단) — 미처리 예외를 일반화 응답으로.
  // 스택/절대경로/소스라인/DB 제약명은 절대 클라이언트에 노출하지 않는다(서버 로그에만).
  // 라우트가 reply.status().send(fail())로 직접 응답하는 경우는 throw가 아니라 이 핸들러를
  // 거치지 않는다 — 기존 명시 에러 응답과 충돌 없음.
  server.setErrorHandler((error, request, reply) => {
    request.log.error(error); // 서버측 전체 로깅 (스택 포함)

    // Zod 검증 (방어적 — 라우트는 safeParse로 직접 처리하나 throw 경로 대비)
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      switch (error.code) {
        case 'P2025': // 레코드 없음 (update/delete 대상 부재)
          return reply.status(404).send(fail('NOT_FOUND', '대상을 찾을 수 없습니다'));
        case 'P2002': // unique 제약 위반
          return reply.status(409).send(fail('CONFLICT', '이미 존재하는 값입니다'));
        case 'P2003': // FK 제약 위반 (참조 대상 부재)
          return reply.status(400).send(fail('VALIDATION_ERROR', '참조하는 대상이 올바르지 않습니다'));
        default:
          return reply.status(500).send(fail('INTERNAL', '서버 오류가 발생했습니다'));
      }
    }
    if (error instanceof Prisma.PrismaClientValidationError) {
      // Prisma 인자 검증 실패 — 메시지에 모델/필드 구조가 담기므로 일반화
      return reply.status(400).send(fail('VALIDATION_ERROR', '요청이 올바르지 않습니다'));
    }

    // Fastify 내부 에러 (빈본문 parser 400, content-length, validation 등) — statusCode 보존
    const statusCode = typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (statusCode >= 400 && statusCode < 500) {
      // 4xx 클라이언트 에러 — code는 보존하되 message는 일반화(내부 구조 비노출)
      return reply.status(statusCode).send(fail(error.code ?? 'BAD_REQUEST', '요청이 올바르지 않습니다'));
    }
    // 그 외 5xx — 일반화
    return reply.status(500).send(fail('INTERNAL', '서버 오류가 발생했습니다'));
  });

  // 404 (라우트 없음) — 표준 envelope
  server.setNotFoundHandler((_request, reply) => {
    return reply.status(404).send(fail('NOT_FOUND', '요청한 경로를 찾을 수 없습니다'));
  });

  server.get('/health', async () => ({
    status: 'ok',
    service: 'mongpet-cig-os',
    timestamp: new Date().toISOString(),
  }));

  // R16-2 (송민호, 이준혁 R15-2 권고) — Health probe + 핵심 테이블 5종 마이그레이션 가드.
  //
  // /healthz 는 /health 와 달리 *실 DB 쿼리* 로 핵심 테이블 마이그레이션 여부를 검증한다.
  //   - prisma.<table>.count() 호출 → Prisma P2021 (테이블 미존재) fail-fast 감지
  //   - 핵심 테이블 5종: sourcing_candidates / external_ad_snapshots / image_embeddings /
  //                       sourcing_requests / opportunity_scores
  //     이 5종 미마이그 시 라우트 호출이 런타임에 P2021 throw → 운영자 즉시 인지 필요.
  //
  // 응답 정책:
  //   - 모든 probe 성공 → 200 + status='ok' + 각 table count
  //   - 1+ probe 실패 → 503 + status='degraded' + failures 목록 (어느 테이블 미마이그 명시)
  //   - 인증 없음 — liveness/readiness probe 는 외부 (orchestrator/uptime monitor) 호출 허용.
  //
  // **자기합리화 회피** (사용자 명세 명시):
  //   "/health 만으로 충분" 차단 — /health 는 프로세스 liveness 만 검증, /healthz 는 *DB 마이그레이션*
  //   까지 검증. 두 endpoint 의 책임 분리. CI/deploy hook 은 /healthz 로 마이그레이션 적용 확인 가능.
  server.get('/healthz', async (_request, reply) => {
    const probes: Array<{ table: string; ok: boolean; count?: number; error?: string }> = [];
    const tables = [
      { name: 'sourcing_candidates', delegate: () => prisma.sourcingCandidate.count() },
      { name: 'external_ad_snapshots', delegate: () => prisma.externalAdSnapshot.count() },
      { name: 'image_embeddings', delegate: () => prisma.imageEmbedding.count() },
      { name: 'sourcing_requests', delegate: () => prisma.sourcingRequest.count() },
      { name: 'opportunity_scores', delegate: () => prisma.opportunityScore.count() },
    ] as const;

    for (const { name, delegate } of tables) {
      try {
        const count = await delegate();
        probes.push({ table: name, ok: true, count });
      } catch (err) {
        // P2021 (테이블 미존재) / P1001 (DB 연결 실패) / 그 외 모두 degraded 처리.
        // 에러 메시지 그대로 노출은 SEC-03 정보 노출 위험 → 코드만 표면 (P2021 등).
        const code =
          err instanceof Prisma.PrismaClientKnownRequestError
            ? err.code
            : err instanceof Prisma.PrismaClientInitializationError
              ? 'P1001'
              : 'UNKNOWN';
        probes.push({ table: name, ok: false, error: code });
      }
    }

    // R24-2 (송민호, 2026-05-24) — /healthz 확장: 최근 cron job 상태 추가.
    //
    // **운영 의도**: 4 cron (price-sync / candidate-ranking / sourcing-deadline / petshop-metrics-pull)
    //   각각의 최근 1 회 실행 결과 (jobName / startedAt / durationMs / status / errorMessage) 노출.
    //   운영자가 /healthz 단일 호출로 DB 마이그레이션 + cron 가동 양쪽 인지 가능.
    //
    // **degraded 정책**: cron 자체는 /healthz 의 200/503 판정에 영향 0.
    //   ① DB 마이그레이션 가드는 *서비스 가용성 직결* — 미마이그 시 503.
    //   ② cron 최근 실패는 *추세 정보* — 단일 실패가 즉시 503 은 과민. 영속만 노출하고
    //      판정은 운영자/대시보드 의제. 본 PR 은 정보 노출까지.
    //
    // **자기합리화 회피** (사용자 명세 명시):
    //   "cron 실패 시 503 도 통합" 차단 — degraded 판정 트리거 다중화는 운영 의제 (별 PR).
    //   본 PR 은 영속/노출까지. /healthz 응답에 jobs 키 추가 (기존 probes 와 병렬, 회귀 0).
    const cronJobNames = [
      'price-sync-hourly',
      'candidate-ranking-daily',
      'sourcing-request-deadline',
      'petshop-metrics-pull-hourly',
    ];
    const jobs: Array<{
      name: string;
      lastRun: { startedAt: string; durationMs: number; status: string; errorMessage: string | null } | null;
    }> = [];
    for (const name of cronJobNames) {
      try {
        const recent = await prisma.sliSnapshot.findFirst({
          where: { jobName: name },
          orderBy: { startedAt: 'desc' },
          select: {
            startedAt: true,
            durationMs: true,
            status: true,
            errorMessage: true,
          },
        });
        jobs.push({
          name,
          lastRun: recent
            ? {
                startedAt: recent.startedAt.toISOString(),
                durationMs: recent.durationMs,
                status: recent.status,
                errorMessage: recent.errorMessage,
              }
            : null,
        });
      } catch {
        // SliSnapshot 테이블 미마이그 시 노출 skip (probes 의 마이그레이션 가드와 별 차원).
        jobs.push({ name, lastRun: null });
      }
    }

    const allOk = probes.every((p) => p.ok);
    const body = {
      status: allOk ? 'ok' : 'degraded',
      service: 'mongpet-cig-os',
      timestamp: new Date().toISOString(),
      probes,
      jobs,
    };
    return reply.status(allOk ? 200 : 503).send(body);
  });

  // 인증 (로그인/세션/계정 생성)
  await server.register(authRoutes, { prefix: '/api/auth' });

  // Module A Sourcing + Candidates (PRD §15.1)
  await server.register(sourcingRoutes, { prefix: '/api/sourcing-runs' });
  // R14 NEW-1 (송민호) — Custom Sourcing Request 운영자 → 도매 파트너 견적 요청 alt-channel.
  // CJ Dropshipping / AutoDS 벤치마크 — 도매 어댑터에 미입고 신상품을 직접 요청 → 24~48h 견적 → ROAS +20%.
  await server.register(sourcingRequestsRoutes, { prefix: '/api/sourcing-requests' });
  await server.register(candidatesRoutes, { prefix: '/api/candidates' });
  // R17-2 P2-15 (송민호) — Candidate Tags CRUD + assign/unassign.
  // - /api/candidate-tags                       : 워크스페이스 태그 CRUD (4 endpoints)
  // - /api/candidates/:id/tags                  : 후보에 태그 일괄 부여 + 해제 (2 endpoints)
  await server.register(candidateTagsRoutes, { prefix: '/api/candidate-tags' });
  await server.register(candidateTagAssignmentRoutes, { prefix: '/api/candidates' });
  await server.register(connectorRoutes, { prefix: '/api/export' });
  await server.register(creativeRoutes, { prefix: '/api/creative' });
  await server.register(creativePostsRoutes, { prefix: '/api/creative' });
  await server.register(brandGuidesRoutes, { prefix: '/api/creative/brand-guides' });
  // Stage 4-3 (R30 plan, 2026-05-25) — Supplier Size Mapping CRUD (petfit SIZE_AXIS 근본 fix).
  await server.register(supplierSizeMappingsRoutes, { prefix: '/api/supplier-size-mappings' });
  await server.register(performanceRoutes, { prefix: '/api/performance' });
  // Analytics (R15-4 P2-2, 이도윤) - KPI 대시보드 BE 라우트 3종 (kpi-summary/funnel/category-comparison).
  // VIEWER+ 읽기 허용. workspaceId SEC-01 격리. PRD §18 #9 AI 피팅 시작률 1순위 KPI 포함.
  await server.register(analyticsRoutes, { prefix: '/api/analytics' });
  // Admin Metrics Ingest (R22-1 — 송민호, 2026-05-24) — HMAC 서명 검증된 외부 push.
  //   POST /api/admin/metrics/ingest : 단일 또는 배치(max 100) CreativeMetric 영속.
  //   외부 시스템(쿠팡/네이버 광고 API, petshop) push 진입로 — JWT 미적용, HMAC 만 검증.
  //   hypothesis-validation (R21-4 NEW-3/NEW-6) 의 ad_spend / purchases 영속 전제.
  await server.register(adminMetricsIngestRoutes, { prefix: '/api/admin/metrics' });
  // 감사 로그 뷰어 (운영 의사결정 사후 검증 — APPROVER 전용 읽기)
  await server.register(auditLogsRoutes, { prefix: '/api/admin/audit-logs' });
  // 권리 검수 큐 (P1-9, R12 송민호) — UNCLEAR/UNKNOWN 후보 일괄 승격 + AuditLog 감사
  await server.register(rightsReviewRoutes, { prefix: '/api/admin/rights-review' });
  // 부가 자산 라우트 (PRD §14 스키마 모델, endpoint 신설)
  // - notification-rules: 운영 알림 규칙(Shared, OPERATOR CRUD)
  // - channel-accounts: 발행 채널 자격증명(Creative, APPROVER 쓰기 + credentials 마스킹)
  // - creative-experiments: A/B 실험(Creative, OPERATOR CRUD)
  // - ugc-usage-consents: UGC 사용 동의(18 lock #4, OPERATOR 쓰기 + APPROVER DELETE)
  // - creative-cost-logs: AI 생성 비용(시스템 자동 작성, APPROVER 읽기 + 집계)
  await server.register(notificationRulesRoutes, { prefix: '/api/notification-rules' });
  await server.register(channelAccountsRoutes, { prefix: '/api/channel-accounts' });
  await server.register(creativeExperimentsRoutes, { prefix: '/api/creative/experiments' });
  await server.register(ugcUsageConsentsRoutes, { prefix: '/api/ugc-usage-consents' });
  await server.register(creativeCostLogsRoutes, { prefix: '/api/creative/cost-logs' });
  // Ads Spy (R13-2 NEW-3, 김태훈) — 외부 광고 spy + 영감 매핑
  // - GET    /             : 광고 목록 (OPERATOR 이상)
  // - POST   /sync         : 어댑터 호출 + 영속 (APPROVER 전용 + AI Score 자동)
  // - POST   /:id/inspire  : 영감 매핑 (OPERATOR 이상)
  await server.register(adsSpyRoutes, { prefix: '/api/admin/ads-spy' });
  // Image Magic Search (R13-3 NEW-7, 이준혁) — 이미지 역검색 + cross-platform 동일 상품 매칭
  // - POST   /                          : 이미지 → 유사 결과 N개 (OPERATOR 이상)
  // - POST   /index-candidate/:id       : 단건 후보 인덱싱 (OPERATOR 이상)
  // - POST   /index-all-candidates      : 전수 인덱싱 (OWNER only — 비용/지연 보호)
  await server.register(imageSearchRoutes, { prefix: '/api/admin/image-search' });
  // R18-4 P2-6 (이준혁) — 워터마크 감지: 도매처 이미지의 워터마크/로고/저작권 텍스트 자동 감지.
  //   18 lock #4 자동 가드 — 감지 시 imageRightsStatus 'UNCLEAR' 강제.
  // - POST /                  : 단일 이미지 감지 (OPERATOR 이상)
  // - GET  /?candidateId=     : 후보의 모든 감지 결과 조회 (OPERATOR 이상)
  await server.register(watermarkDetectRoutes, { prefix: '/api/admin/watermark-detect' });
  // R18-4 P2-7 (이준혁) — 라이선스 증빙 archive (PicDefense / DMCA Defense Kit 벤치마크).
  //   권리 클리어 결정 시 운영자가 첨부하는 증빙 자료 — 분쟁 forensic.
  // - POST   /presign            : Storage Presigned URL 발급 (R19-3 송민호, APPROVER 전용)
  // - POST   /                   : 증빙 자료 첨부 (APPROVER 전용 — url JSON 모드, multipart 415)
  // - GET    /?candidateId=      : 후보별 증빙 목록 (OPERATOR 이상)
  // - DELETE /:id                : 소프트 삭제 (OWNER only, deletedAt 영속)
  await server.register(rightsEvidenceRoutes, { prefix: '/api/admin/rights-evidence' });
  // R19-3 P2 (송민호) — 800+ 도매 디렉토리 (셀러나우 벤치마크). 신규 도매처 검색 + Custom Sourcing Request 진입.
  // - GET  /?category=&country=  : 디렉토리 검색 (OPERATOR 이상, 전역+사설 양립)
  // - POST /                     : 항목 추가 (Owner only — 시드 무결성 보호)
  await server.register(wholesaleDirectoryRoutes, { prefix: '/api/wholesale-directory' });
  // R23-3 NEW-9 (송민호) — AI Creative Finder (Minea AI Creative Finder 벤치마크).
  //   POST /recommend : candidateId + channels? → 매칭 광고 N건 + AI 추천 카피/해시태그/근거 (OPERATOR 이상).
  await server.register(creativeFinderRoutes, { prefix: '/api/admin/creative-finder' });
  // Guardrail QA 는 creative.ts /assets/:id/qa 통합 (Turn 5).

  server.addHook('onClose', async () => {
    await disconnectPrisma();
  });

  // ready() 까지 마쳐 라우트 트리/플러그인 캡슐화를 확정 (inject 즉시 사용 가능).
  await server.ready();
  return server;
}

/** 프로세스 진입점 — 서버 구성 후 listen. (테스트는 buildServer 만 사용, listen 불필요.) */
async function main(): Promise<void> {
  const server = await buildServer();
  const port = Number(process.env.PORT ?? 4100);
  await server.listen({ port, host: '0.0.0.0' });
  server.log.info(`MongPet CIG OS API 서버 시작: http://localhost:${port}`);

  // R24-2 (송민호, 2026-05-24) — ETL Scheduler Phase A 활성화 (R23-2 한지민 SSoT 후속).
  //
  // **운영 의도**: SCHEDULER_ENABLED=true 일 때만 node-cron 어댑터 등록.
  //   - registerAllSchedulers 가 SCHEDULER_ENABLED 미설정 시 빈 배열 반환 (회귀 안전).
  //   - test 환경은 buildServer 만 사용하고 main() 미호출 — 본 분기에 도달 X (cron 자동 가동 0).
  //
  // **graceful shutdown**: SIGINT/SIGTERM 수신 시 4 cron 일괄 stop + listen close.
  //   - 진행 중 cron task 는 node-cron 의 stop() 후에도 await 완료 (라이브러리 동작).
  //   - fastify.close() 는 진행 중 HTTP 요청을 우아하게 마무리.
  //
  // 동적 import — test 환경이 main() 우회하므로 unused import 회피 (production 부팅 시점에만 로드).
  const { registerAllSchedulers, isSchedulerEnabled } = await import('./lib/scheduler/index.js');
  const { createNodeCronAdapter, registerGracefulShutdown } = await import(
    './lib/scheduler/node-cron-adapter.js'
  );

  if (isSchedulerEnabled()) {
    const handles = registerAllSchedulers({ adapter: createNodeCronAdapter() });
    server.log.info(`스케줄러 가동: ${handles.length} cron 등록`);
    registerGracefulShutdown(handles);
  } else {
    server.log.info('SCHEDULER_ENABLED 미설정 — cron 미가동 (회귀 안전 기본)');
  }
}

// import 시점이 아니라 직접 실행(`tsx server/src/index.ts` / 빌드 산출물 실행)일 때만 listen.
// 통합테스트가 이 모듈을 import 하여 buildServer 를 쓸 때 listen 이 돌지 않도록 가드.
// pathToFileURL 로 OS 무관(Windows 백슬래시 포함) 정규화 후 import.meta.url 과 비교.
const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main().catch((err) => {
    // 부팅 실패는 인스턴스 로거 이전 단계일 수 있으므로 console 로 출력 후 종료.
    // eslint-disable-next-line no-console -- logger 이전 단계 부팅 실패 출력 정당화
    console.error(err);
    process.exit(1);
  });
}
