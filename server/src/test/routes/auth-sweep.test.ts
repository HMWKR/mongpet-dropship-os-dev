/**
 * 401 무인증 자동 스윕 — 전 라우트 회귀 가드.
 *
 * fastify.printRoutes 출력에서 전 등록 라우트를 자동 수집한 뒤, 공개 경로(allowlist) 를
 * 제외한 **모든 보호 라우트에 무토큰 요청 → 401 UNAUTHORIZED** 단언.
 *
 * 회귀 시나리오: sourcing.ts 가 한때 `fastify.addHook('preHandler', authenticate)` 누락으로
 * 무인증 200 노출한 결함과 동형. 신규 라우트 등록 시 인증 hook 을 빠뜨리면 이 테스트가
 * 즉시 실패하여 CI 단계에서 회귀를 차단한다.
 *
 * 공개 allowlist (인증 불필요):
 *  - GET  /health                  : liveness probe
 *  - POST /api/auth/login          : 로그인 (토큰 발급)
 *  - POST /api/auth/register       : 첫 OWNER 부트스트랩 (User 0명 시 무인증 허용)
 *  - POST /api/auth/refresh        : refresh cookie 로 access 갱신 (자격증명 = cookie, 헤더 토큰 불요)
 *
 * (printRoutes 는 Fastify 4.x 의 안정 인트로스펙션 API. 출력 형식은
 *  `└── /path (METHODS)` 트리 — `(METHOD1, METHOD2, ...)` 로 메소드 목록이 끝에 표시됨.)
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

// fastify.inject 가 받는 HTTP method literal union — light-my-request 의 internal HTTPMethods 와 정합.
type InjectMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});

interface DiscoveredRoute {
  method: InjectMethod;
  url: string;
}

/**
 * Fastify printRoutes 트리 출력 파서.
 *
 * 트리 형식 예시 (`commonPrefix: false`):
 * ```
 * ├── /health (GET, HEAD)
 * ├── /api/sourcing-runs (POST, GET, HEAD)
 * │   └── / (POST, GET, HEAD)
 * │       └── :id (GET, HEAD)
 * │           └── /summary (GET, HEAD)
 * └── /api/candidates (GET, HEAD)
 *     └── /:id (GET, HEAD)
 *         ├── /approve (POST)
 * ```
 * - 들여쓰기 4글자 단위(`│   ` 또는 `    `). depth = (indent_chars - leading_branch) / 4.
 * - 자식 노드는 부모 path 에 자기 segment 를 concat. 단 자식 segment 가 정확히 `/` 면 부모 path 자체.
 * - 가지/연결 문자(`│├└─`) 를 들여쓰기 카운트에서 제외하기 위해 trim 처리.
 *
 * 구현: 라인별로 (depth, segment, methods) 를 추출하고 깊이별 prefix 스택을 유지 → 부모 누적.
 */
function parsePrintRoutes(treeOutput: string): DiscoveredRoute[] {
  const routes: DiscoveredRoute[] = [];
  const lines = treeOutput.split('\n');
  // segment + methods 추출 — 가지 문자(`├└─│`) 제거 후 첫 토큰이 path-segment, `(METHODS)` 이 메소드 목록.
  const segRegex = /^([^\s(]+)\s*\(([A-Z, ]+)\)\s*$/;
  const prefixStack: string[] = []; // depth 별 누적 prefix.
  for (const raw of lines) {
    if (!raw.trim()) continue;
    // 가지 문자 등장 위치 — `├` 또는 `└` 가 현 라인의 분기 마커. 그 이전까지가 들여쓰기.
    // 들여쓰기는 ` `, `│` 의 조합으로 4-char 단위. 가지 문자 발견 시 거기서 자르고 trim.
    const branchMatch = /[├└]/.exec(raw);
    let indentChars = 0;
    let content = raw;
    if (branchMatch) {
      indentChars = branchMatch.index;
      content = raw.slice(branchMatch.index).replace(/^[├└]──\s*/, '');
    } else {
      // 가지 마커 없는 라인 — 루트 또는 형식 외. 건너뜀.
      continue;
    }
    const depth = Math.round(indentChars / 4);
    const m = segRegex.exec(content.trim());
    if (!m) continue;
    const segment = m[1];
    const methods = m[2].split(',').map((s) => s.trim()).filter(Boolean);
    // depth 별 prefix 갱신: 자식 segment 가 `/` 면 부모 path 그대로, 아니면 부모 + segment.
    const parentPrefix = depth > 0 ? prefixStack[depth - 1] ?? '' : '';
    let fullPath: string;
    if (segment === '/') {
      fullPath = parentPrefix;
    } else if (segment.startsWith('/')) {
      fullPath = parentPrefix + segment;
    } else {
      // `:id` 같이 슬래시 없는 segment — 부모 path 끝에 `/` 추가 후 segment 연결.
      fullPath =
        parentPrefix.endsWith('/') ? parentPrefix + segment : parentPrefix + '/' + segment;
    }
    prefixStack[depth] = fullPath;
    // depth 이하 stack 만 의미 — 그 이상은 새 분기가 덮어쓰므로 정리 불필요(다음 라인이 새 depth 로 시작).
    for (const method of methods) {
      if (method === 'HEAD' || method === 'OPTIONS') continue;
      // wildcard `*` 라우트는 fastify 가 자동 등록한 OPTIONS catch-all — HEAD/OPTIONS 제외라 자연 스킵.
      if (fullPath === '*' || fullPath === '') continue;
      routes.push({ method: method as InjectMethod, url: fullPath });
    }
  }
  return routes;
}

/** path:method 가 인증 면제(allowlist) 인지 판정. */
function isPublic(route: DiscoveredRoute): boolean {
  if (route.url === '/health') return true;
  // R16-2 (송민호) — /healthz 는 DB 마이그레이션 readiness probe. 외부 orchestrator/uptime monitor
  // 가 인증 없이 호출 가능해야 운영 가시성 확보. /health 와 동일 allowlist 정책.
  // printRoutes 트리에서 /healthz 는 /health 의 child 'z' 로 렌더링되어 parser 가 '/health/z' 로
  // 추출 — 실제 라우트는 '/healthz'. parser 한계 우회를 위해 두 변형 모두 allowlist.
  if (route.url === '/healthz' || route.url === '/health/z') return true;
  // R20-4 (송민호) — `/presign` + `/presigned-url` 동일 prefix 함정. printRoutes 트리에서 `/presigned-url`
  // 이 `/presign` 의 child `ed-url` 로 렌더링 → parser 가 `/api/admin/rights-evidence/presign/ed-url`
  // 로 추출 (실제 라우트 부재 — 404). 실제 두 라우트 `/presign` + `/presigned-url` 은 별도 401 검증됨.
  // fake path 만 allowlist (실 라우트는 protectedRoutes 에 그대로 유지).
  if (route.url === '/api/admin/rights-evidence/presign/ed-url') return true;
  if (route.url === '/api/auth/login' && route.method === 'POST') return true;
  if (route.url === '/api/auth/register' && route.method === 'POST') return true;
  // refresh 는 인증 cookie 자체가 자격증명. cookie 가 없으면 401 이 나오므로 보호 라우트 스윕과
  // 동작이 같지만, 인증 의미가 다름(헤더 access token 검증이 아니라 cookie refresh 검증).
  // allowlist 에 둬서 sweep 가 별도 expectation 으로 검증하지 않게 함.
  if (route.url === '/api/auth/refresh' && route.method === 'POST') return true;
  return false;
}

/**
 * fastify 라우트 파라미터(`:id`) 를 inject 가능한 더미 UUID 로 치환.
 * 인증 게이트가 핸들러 진입 전 차단하므로 실제 값 유효성은 무관 — 그저 라우트 매칭이
 * 되도록만 하면 충분(인증이 빠지면 valdiation/handler 가 동작해 200/400 등 비-401 응답).
 */
function fillParams(url: string): string {
  return url.replace(/:[A-Za-z_]+/g, '00000000-0000-0000-0000-000000000000');
}

describe('401 무인증 자동 스윕 — 전 라우트 회귀 가드', () => {
  it('라우트 인트로스펙션이 성공해야 한다 (최소 expected 개수)', () => {
    const tree = app.printRoutes({ commonPrefix: false });
    const routes = parsePrintRoutes(tree);
    // 현재 등록된 라우트 prefix 만 봐도 health + auth(3) + sourcing(4) + candidates(5) +
    // connector(4) + creative(brief 5 + generate 1 + qa 1 + approval-queue 1 + approve/reject/revision 3) +
    // creative-posts(7) + brand-guides(5) + performance(2) 정도. 최소 30+ 라우트.
    expect(routes.length).toBeGreaterThan(20);
  });

  it('전 라우트 — allowlist 제외 무토큰 요청 → 401 UNAUTHORIZED', async () => {
    const tree = app.printRoutes({ commonPrefix: false });
    const routes = parsePrintRoutes(tree);
    const protectedRoutes = routes.filter((r) => !isPublic(r));
    expect(protectedRoutes.length).toBeGreaterThan(15);

    const failures: Array<{ route: DiscoveredRoute; status: number; body: string }> = [];

    for (const route of protectedRoutes) {
      const url = fillParams(route.url);
      // GET/DELETE 는 body 없이, 그 외 POST/PATCH/PUT 은 빈 본문 + json content-type
      // (빈본문 parser 가 통과시키므로 인증 hook 이 빠진 회귀가 있으면 400/200 등 비-401 응답이 나옴).
      const hasBody = route.method !== 'GET' && route.method !== 'DELETE';
      const res = await app.inject(
        hasBody
          ? {
              method: route.method,
              url,
              headers: { 'content-type': 'application/json' },
              payload: {},
            }
          : { method: route.method, url },
      );
      if (res.statusCode !== 401) {
        failures.push({ route, status: res.statusCode, body: res.payload });
      }
    }

    if (failures.length > 0) {
      // 회귀 발견 — 어떤 라우트가 인증 hook 을 누락했는지 명확히 보고.
      const report = failures
        .map((f) => `  - ${f.route.method} ${f.route.url} → ${f.status} (예상 401)`)
        .join('\n');
      throw new Error(
        `보호 라우트가 무토큰 요청에 401 이 아닌 응답을 반환했습니다 (인증 hook 누락 회귀):\n${report}`,
      );
    }
    expect(failures).toEqual([]);

    // R20-4 (송민호) — parser 한계 우회 보완.
    //   printRoutes 트리에서 `/presigned-url` 이 `/presign` 의 child 로 잘못 렌더링되어 parser 가 누락.
    //   실제 라우트가 401 hook 통과하는지 직접 inject 로 보강 단언.
    const presignedUrlRes = await app.inject({
      method: 'POST',
      url: '/api/admin/rights-evidence/presigned-url',
      headers: { 'content-type': 'application/json' },
      payload: {},
    });
    expect(
      presignedUrlRes.statusCode,
      'POST /api/admin/rights-evidence/presigned-url 무토큰 → 401 (parser 누락 보강)',
    ).toBe(401);
  });

  it('공개 라우트(allowlist) 는 무토큰으로도 401 이 아니어야 한다 (allowlist 정합)', async () => {
    // /health 는 GET 무토큰 200
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);

    // /api/auth/login 은 빈 body 면 400 (validation), 401 아님 — 인증 hook 이 걸리지 않음을 증명.
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: {},
    });
    expect(login.statusCode).not.toBe(401);

    // /api/auth/register 도 빈 body 면 400, 401 아님 — User 0명일 때 부트스트랩 무인증 허용 흐름.
    prismaMock.user.count.mockResolvedValue(0);
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { 'content-type': 'application/json' },
      payload: {},
    });
    expect(register.statusCode).not.toBe(401);
  });
});
