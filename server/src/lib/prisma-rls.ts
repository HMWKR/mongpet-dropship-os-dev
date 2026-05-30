/**
 * Layer-1 RLS 세션변수 인프라 — PostgreSQL Row Level Security 키스톤.
 *
 * 목적
 * ----
 * `docs/security/rls-rollout-plan.md` §2 계층1. 테넌트(workspace) 격리를 앱레이어 nested-where
 * 단일 의존(코드 검토 의존)에서 **DB 레벨 강제(defense-in-depth)** 로 격상하기 위한 키스톤이다.
 * Layer-2 정책(CREATE POLICY)은 `current_setting('app.workspace_id')` 세션변수를 읽는데, 그 변수를
 * 요청별로 **안전하게** 설정하는 단계가 본 모듈이다. 정책만 있고 본 인프라가 없으면 모든 격리가
 * 무력(세션변수 NULL → 정책 USING 절이 항상 거짓 → 빈 결과)이다.
 *
 * 왜 set_config(LOCAL) 인가 (연결 풀링 누수 차단 + 동일 커넥션 보장)
 * ----
 * Prisma 는 요청-커넥션 1:1 을 보장하지 않는다(풀 재사용). 따라서 `SET app.workspace_id`(세션 영속)
 * 는 **위험**하다 — 다음 요청이 동일 물리 커넥션을 재사용하면 이전 요청의 workspaceId 가 누수되어
 * 크로스테넌트 유출이 발생한다. 정석은 **트랜잭션 스코프 변수(LOCAL)** — 트랜잭션이 끝나면(COMMIT/
 * ROLLBACK) 변수가 자동 해제되어 누수가 원천 차단된다.
 *
 * ⚠️ Prisma 5 한계 — interactive `$transaction(async (tx) => ...)` 안에서 `tx.$executeRaw(SET LOCAL)`
 * 로 변수를 설정한 뒤 클로저 밖의 `query(args)`(확장이 받은 원본 query 함수)를 호출하면, 그 query 는
 * **트랜잭션 tx 가 아닌 별도 커넥션**에서 실행된다 → SET LOCAL 이 적용된 커넥션과 query 커넥션이
 * 달라 변수가 무력화된다(정책 USING 절이 항상 NULL→거짓 → 빈 결과 또는 격리 누수). 본 모듈은 따라서
 * **array-form `$transaction([...])`** 을 사용한다 — 배열에 담긴 `$executeRaw`(set_config) 와
 * `query(args)` 두 작업이 **단일 트랜잭션 = 동일 커넥션**에서 순차 실행됨이 Prisma 5 에서 보장된다.
 * `set_config(name, value, is_local := true)` 는 `SET LOCAL` 등가로 트랜잭션 스코프(종료 시 자동 해제
 * → 풀 누수 차단). 이 패턴이 set_config 와 query 의 동일 커넥션 적용을 보장하는 근거다.
 *
 * SQL injection 차단 (파라미터 바인딩 + 2중 방어)
 * ----
 * `set_config` 는 함수 인자라 **파라미터 바인딩**이 가능하다 — `$executeRaw\`...set_config('app.workspace_id', ${ws}, true)\``
 * 태그드 템플릿이 ws 를 바인딩 파라미터로 전달하여 injection 면을 원천 차단한다(문자열 보간 폐기).
 * 추가로 보간 시절의 UUID 정규식 검증을 **defense-in-depth** 로 유지한다 — workspaceId 는 JWT
 * payload 에서 오므로 정상 경로에서는 항상 UUID 이나, 토큰 변조/내부 버그로 비정형 값이 들어오면
 * 게이트로 거른다. 검증 실패 시 throw 하여 fail-close(쿼리 자체를 거부).
 *
 * 알려진 한계 (M-2 — withWorkspaceTx 헬퍼로 완화, 브랜치 라이브 검증 필요)
 * ----
 * 라우트가 이미 interactive `$transaction(async (tx) => ...)` 를 열고 그 안에서 `tx.op()` 를 호출하면,
 * 그 tx 작업은 **본 `$extends` 확장을 우회**한다(확장의 query 훅은 최상위 클라이언트 호출에만 걸림).
 * 즉 중첩 트랜잭션 내부 tx.op 는 SET LOCAL 주입을 받지 못한다.
 * **완화**: 아래 `withWorkspaceTx(client, fn)` 헬퍼는 트랜잭션의 *첫 구문* 으로 set_config 를 주입하여
 * fn(tx) 의 모든 tx.op 가 동일 트랜잭션(=동일 커넥션)에서 컨텍스트를 갖게 한다. cutover 시 앱 라우트의
 * interactive 트랜잭션(candidates/sourcing-requests/supplier-size-mappings)을 본 헬퍼로 교체한다.
 * 헬퍼 적용 후에도 실제 격리는 브랜치 라이브에서 최종 확인(본 PR 범위 아님).
 *
 * BYPASS 경로 (cron / 시스템)
 * ----
 * cron/스케줄러/시드 등 시스템 경로는 `prisma` 싱글톤을 직접 import 하며 ALS(AsyncLocalStorage)
 * store 를 설정하지 않는다(요청 컨텍스트 부재). ALS store 가 없으면 본 확장은 SET LOCAL 을
 * **건너뛰고** 그냥 `query(args)` 를 실행한다 → 이 경로는 BYPASSRLS 롤(Layer-3)로 동작해야 한다.
 * `current_setting('app.workspace_id', true)` 의 2번째 인자 true(미설정 시 NULL) 정합 — 정책이
 * 적용된 테이블이라도 BYPASSRLS 롤이면 정책을 우회한다.
 *
 * ENV 게이트 (기본 OFF — 무변경 안전)
 * ----
 * `RLS_SESSION_VAR === '1'` 일 때만 확장이 활성화된다. **기본 off** 이면 원본 `prisma` 싱글톤을
 * 그대로 re-export → 트랜잭션 래핑 0, 성능/행위 영향 0(기존 코드와 완전 동일). 이는 Layer-2 정책 +
 * Layer-3 롤이 staging 에서 검증되기 전까지 production 동작을 절대 바꾸지 않기 위한 안전장치다.
 * 정책/롤이 미적용인 상태에서 확장만 켜도 SET LOCAL 은 무해(정책 없는 테이블엔 영향 0)하지만,
 * 단계 롤아웃 원칙상 인프라/정책/롤은 각 staging 게이트 통과 후 동시 활성이 정석이다.
 *
 * 통합 (index.ts 직접 수정 X — 주석 안내만, 사장 검토 영역)
 * ----
 * 본 모듈은 `bindWorkspaceToAls(request)` preHandler 헬퍼를 export 한다. index.ts 통합은
 * 본 파일 하단 INTEGRATION GUIDE 주석을 참조 — 직접 수정하지 않는다(런북 §3 careful 원칙).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma, PrismaClient } from '@prisma/client';
import { prisma as basePrisma } from './prisma.js';

/** ALS store — 요청별 workspaceId 바인딩. cron/시스템 경로는 store 부재(BYPASS). */
interface RlsStore {
  workspaceId: string;
}

/**
 * 요청 단위 workspaceId 컨텍스트.
 * Fastify preHandler 에서 `workspaceAls.run({ workspaceId }, ...)` 또는
 * `bindWorkspaceToAls(request)` 로 바인딩한다. cron/시스템은 바인딩하지 않으므로
 * `getStore()` 가 undefined → SET LOCAL 건너뜀(BYPASS 롤 경로).
 */
export const workspaceAls = new AsyncLocalStorage<RlsStore>();

/**
 * UUID v1~v5 형식 검증 정규식.
 * `SET LOCAL` 문자열 보간 전 필수 — 비정형 값(토큰 변조/내부 버그)으로 인한 SQL injection 차단.
 * 36자 8-4-4-4-12 hex + variant/version nibble 검증.
 */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 본 모듈이 ENV 게이트로 활성화되었는지 — `RLS_SESSION_VAR === '1'`. */
export function isRlsSessionVarEnabled(): boolean {
  return process.env.RLS_SESSION_VAR === '1';
}

/**
 * workspaceId 가 안전한 UUID 인지 검증(보간 전 fail-close 게이트).
 * @internal 단위 테스트에서 직접 검증.
 */
export function isValidWorkspaceUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

/**
 * RLS 세션변수 자동 주입 PrismaClient 생성.
 *
 * 모든 모델 쿼리를 **array-form `$transaction([...])`** 으로 감싸 `set_config('app.workspace_id', <uuid>, true)`
 * (= SET LOCAL 등가, 트랜잭션 스코프)와 원본 `query(args)` 를 **단일 트랜잭션 = 동일 커넥션**에서
 * 순차 실행한다. interactive form(`async (tx) => ...`) 은 query 가 tx 와 다른 커넥션에서 실행되어
 * set_config 가 무력화되므로 사용하지 않는다(파일 상단 "왜 set_config(LOCAL) 인가" 절 참조).
 * ALS store 가 없으면(cron/시스템) set_config 를 건너뛰고 원본 query 를 실행(BYPASS 롤 경로).
 *
 * @param prisma 기존 PrismaClient 싱글톤 (또는 테스트 mock)
 * @returns `$extends` 확장 클라이언트 (런타임 PrismaClient 인터페이스 호환)
 */
export function createRlsScopedPrisma(prisma: PrismaClient): ReturnType<PrismaClient['$extends']> {
  return prisma.$extends({
    name: 'rls-session-var',
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const store = workspaceAls.getStore();
          // BYPASS 경로 — ALS store 부재(cron/시스템/마이그). SET LOCAL 미주입 → BYPASSRLS 롤 동작.
          if (!store) {
            return query(args);
          }
          const ws = store.workspaceId;
          // defense-in-depth UUID 검증 — 실패 시 fail-close(쿼리 거부). set_config 파라미터
          // 바인딩이 1차 injection 차단이나, 비정형 workspaceId 자체를 게이트로 거른다.
          if (!isValidWorkspaceUuid(ws)) {
            throw new Error(
              'prisma-rls: ALS workspaceId 가 UUID 형식이 아닙니다 — set_config 주입 거부(SQL injection 차단).',
            );
          }
          // array-form $transaction — set_config 와 query 를 단일 트랜잭션(=동일 커넥션)에서
          // 순차 실행하여 트랜잭션 스코프 변수가 query 커넥션에 반드시 적용되도록 보장한다.
          // set_config(name, value, is_local := true) = SET LOCAL 등가(트랜잭션 종료 시 자동 해제
          // → 풀 누수 차단). ws 는 ${ws} 바인딩 파라미터로 전달 → injection 면 원천 차단.
          const [, result] = await prisma.$transaction([
            prisma.$executeRaw`SELECT set_config('app.workspace_id', ${ws}, true)`,
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}

/**
 * RLS 클라이언트 (ENV 게이트).
 *  - `RLS_SESSION_VAR === '1'` → 세션변수 주입 확장 클라이언트.
 *  - 기본(off) → 원본 prisma 싱글톤 그대로(무변경, 성능/행위 영향 0).
 *
 * 라우트/시스템 코드는 본 export 를 import 하면 ENV 에 따라 자동 분기된다. off 일 때 타입은
 * 원본 PrismaClient 와 호환되도록 `as unknown as PrismaClient` 로 통일(확장 클라이언트의
 * `$extends` 반환 타입과 원본 PrismaClient 의 교집합 사용을 위해 — 런타임은 정합).
 */
export const rlsPrisma: PrismaClient = isRlsSessionVarEnabled()
  ? (createRlsScopedPrisma(basePrisma) as unknown as PrismaClient)
  : basePrisma;

/**
 * Fastify preHandler 헬퍼 — `request.authUser.workspaceId` 를 ALS 에 바인딩.
 *
 * `authenticate` 미들웨어 이후 체인에 등록하면, 이후 핸들러가 `rlsPrisma` 로 수행하는 모든 쿼리에
 * SET LOCAL 이 자동 주입된다. ENV off 이거나 authUser 부재(미인증/시스템)면 no-op(바인딩 안 함 →
 * BYPASS 경로).
 *
 * **주의**: AsyncLocalStorage 컨텍스트는 동기 호출 스택을 따라 전파되므로, Fastify preHandler 가
 * `als.run()` 으로 다음 핸들러 체인을 감싸야 한다. Fastify 의 preHandler 는 done 콜백/Promise
 * 모델이라 단순 `als.enterWith()` 가 더 적합(체인 전체에 컨텍스트 유지). enterWith 는
 * "현재 실행부터 끝까지" store 를 설정 — 요청 핸들러 완료까지 유지된다.
 *
 * @param request Fastify 요청 (authUser 바인딩 후)
 */
export function bindWorkspaceToAls(request: { authUser?: { workspaceId?: string } }): void {
  if (!isRlsSessionVarEnabled()) return;
  const workspaceId = request.authUser?.workspaceId;
  if (!workspaceId) return; // 미인증/시스템 경로 — 바인딩 안 함(BYPASS).
  workspaceAls.enterWith({ workspaceId });
}

/**
 * Interactive 트랜잭션용 RLS 헬퍼 — M-2 한계 완화.
 *
 * 라우트가 `created.id` 참조 등으로 interactive `$transaction(async (tx) => ...)` 가 필요할 때,
 * 본 헬퍼로 감싸면 트랜잭션의 *첫 구문* 으로 `set_config('app.workspace_id', <uuid>, true)` 를
 * 주입한다. 이후 `fn(tx)` 의 모든 `tx.op` 는 동일 트랜잭션(=동일 커넥션)에서 실행되므로 SET LOCAL 이
 * 적용된다 — `$extends` 자동 래핑이 우회되는 M-2 경로를 명시적으로 보완한다.
 *
 * ENV off(`RLS_SESSION_VAR !== '1'`) 또는 ALS store 부재(시스템/cron)면 set_config 를 건너뛴다
 * (BYPASS 경로, 동작 무변경 — 평범한 interactive 트랜잭션과 동일).
 *
 * 사용(cutover 시): `prisma.$transaction(async (tx) => ...)` →
 *   `await withWorkspaceTx(rlsPrisma, async (tx) => { ... tx.op ... })` 로 교체.
 *   대상(M-2 앱 라우트): candidates / sourcing-requests / supplier-size-mappings.
 */
export async function withWorkspaceTx<T>(
  client: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return client.$transaction(async (tx) => {
    const store = workspaceAls.getStore();
    if (isRlsSessionVarEnabled() && store && isValidWorkspaceUuid(store.workspaceId)) {
      await tx.$executeRaw`SELECT set_config('app.workspace_id', ${store.workspaceId}, true)`;
    }
    return fn(tx);
  });
}

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * INTEGRATION GUIDE (index.ts — 직접 수정 X, 사장 검토 영역)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 1) preHandler 등록 위치
 *    `authenticate` 미들웨어가 `request.authUser` 를 바인딩한 *직후*, requireRole/핸들러 *이전* 에
 *    `bindWorkspaceToAls(request)` 를 호출해야 한다. 라우트별로 authenticate 를 preHandler 로
 *    쓰는 현 구조에서는 두 가지 통합 지점이 있다:
 *
 *    (A) 전역 preHandler 훅 (index.ts buildServer 내):
 *        server.addHook('preHandler', async (request) => {
 *          // 전역 훅은 라우트 preHandler 보다 *먼저* 실행되므로 authUser 가 아직 없을 수 있음 →
 *          // (B) 패턴(authenticate 내부 바인딩)이 더 안전.
 *          bindWorkspaceToAls(request);
 *        });
 *
 *    (B) authenticate 미들웨어 내부에서 바인딩 (middleware/auth.ts) — **권장**:
 *        await request.jwtVerify();
 *        request.authUser = request.user as JwtUser;
 *        bindWorkspaceToAls(request);   // ← authUser 바인딩 직후
 *        → 모든 보호 라우트가 authenticate 를 거치므로 단일 지점 정합.
 *
 * 2) prisma import 교체
 *    RLS 적용 대상 라우트는 `import { prisma } from './lib/prisma.js'` 를
 *    `import { rlsPrisma as prisma } from './lib/prisma-rls.js'` 로 교체한다.
 *    ENV off 면 rlsPrisma === basePrisma 라 동작 무변경. **cron/시스템 코드는 교체 금지**
 *    (BYPASS 경로 유지 — 원본 prisma 싱글톤 직접 사용).
 *
 * 3) 활성화 순서 (staging 게이트 후만)
 *    Layer-2 정책 + Layer-3 롤이 staging 에서 검증된 후 `RLS_SESSION_VAR=1` 설정 + 앱 롤 전환을
 *    *동시에* 적용한다. 인프라만 먼저 켜도 무해하나, 단계 롤아웃 원칙상 동시 활성이 정석.
 * ═══════════════════════════════════════════════════════════════════════════
 */
