/**
 * Prisma `$extends` 횡단 workspace 스코프 PoC (임채원 2026-05-23).
 *
 * 목적
 * ----
 * SEC-01 수정 이후, 각 라우트는 명시적으로 `where: { workspaceId: authUser.workspaceId }` 를
 * 작성해야 cross-tenant 노출을 막을 수 있다. 그러나 신규 라우트/모델이 추가될 때 누락 위험이
 * 라우트 코드 검토에만 의존한다. 본 PoC 는 Prisma 5.22 `$extends({ query })` 로 workspace 스코프
 * 누락을 *런타임 단에서* 자동 방어한다. (감사 권고 + 송민호 후속 의제 — checkpoint.md 본일자)
 *
 * 적용 범위 (직접 보유 — 11 모델)
 * ----
 * workspaceId 컬럼을 *직접* 가진 모델만 자동 주입 대상. 간접 관계(예: SourcingCandidate.run.workspaceId)
 * 는 본 PoC 의 자동 주입 범위가 아니다 — 라우트가 `where: { run: { workspaceId } }` 같은
 * 중첩 필터를 명시해야 한다. 본 파일 하단 `// INDIRECT_MODELS` 주석에 한계 정직 보고.
 *
 * - User 는 인증 자체(register/login/me)가 workspaceId 없이 동작해야 하므로 의도적으로 제외.
 *   (auth.ts 의 부트스트랩 register 가 workspaceId 미상 상태에서 user.count 를 호출하는 등.)
 *
 * 자동 주입 정책 (사용자 의도 우선)
 * ----
 * - **read 류** (findMany/findFirst/findUnique/count/aggregate/groupBy):
 *   args.where 에 `workspaceId` 키가 *이미 있으면* 그대로 둔다(admin/diagnostic 의도 존중).
 *   없으면 `{ ...where, workspaceId }` 로 주입.
 *
 * - **create**: args.data 에 `workspaceId` 없으면 주입. 있으면 그대로(테스트 등에서 명시 가능,
 *   다만 정합성은 호출자 책임 — SEC-02 는 라우트 레벨에서 별도 강제 — body 의 workspaceId 를
 *   라우트가 받지 않거나 무시하는 패턴).
 *
 * - **createMany**: data 가 배열이면 각 요소에 workspaceId 주입(미설정인 요소만).
 *
 * - **update/updateMany/delete/deleteMany**: where 에 workspaceId 자동 AND. 사용자 지정 우선.
 *
 * - **upsert**: where + create + update 셋 모두 정책 적용.
 *
 * 사용
 * ----
 *   const scoped = getWorkspaceScopedPrisma(prisma, authUser.workspaceId);
 *   await scoped.sourcingRun.findMany({});  // → where.workspaceId 자동 주입
 *
 * 본 라운드는 PoC + 단위 테스트만. 실 라우트 교체는 별도 작업(checkpoint 다음 액션).
 */
import { PrismaClient } from '@prisma/client';

/**
 * 자동 workspace 스코프 적용 대상 — schema.prisma 에서 `workspaceId String` 을 *직접* 보유한 모델.
 * (User 제외 — 인증 부트스트랩에서 workspaceId 미상 상태가 정상.)
 *
 * `Prisma.ModelName` 같은 enum 대신 명시 배열 — schema 변경 시 본 목록 갱신이 의도적 단계임을 명문화.
 * 신규 workspaceId 보유 모델 추가 시 본 배열에 추가 + 인사이트 lint 룰로 PR 체크리스트.
 */
const DIRECT_WORKSPACE_MODELS = [
  'ruleSet',
  'connectorCredential',
  'notificationRule',
  'sourcingRun',
  'auditLog',
  'creativeBrandGuide',
  'creativeBrief',
  'channelAccount',
  'creativeExperiment',
  'ugcUsageConsent',
  'creativeCostLog',
] as const;

export type DirectWorkspaceModel = (typeof DIRECT_WORKSPACE_MODELS)[number];

// 간접 모델(참고용 — 자동 주입 *불가*, 라우트가 중첩 where 명시 필수):
// INDIRECT_MODELS:
//   - SourcingCandidate (via run.workspaceId)
//   - WholesaleSkuSnapshot (via run.workspaceId)
//   - OpportunityScore (via candidate.run.workspaceId)
//   - RiskSignal / MarketProductMatch / TrendSignal (via candidate.run.workspaceId)
//   - Decision (via candidate.run.workspaceId)
//   - ExportJob (via candidate.run.workspaceId)
//   - WatchlistItem (via candidate.run.workspaceId)
//   - CreativePrompt (via brief.workspaceId)
//   - CreativeAsset (via brief.workspaceId)
//   - CreativeComplianceCheck / ProductTruthCheck / SkuAdEligibility / CreativeApproval (via asset.brief.workspaceId)
//   - CreativePost (via asset.brief.workspaceId)
//   - CreativeMetric (via post.asset.brief.workspaceId)
//   - GuardResult / OverrideLog (다형 targetType+targetId — workspace 추론 불가)
//   - User / Role / Workspace (인증/구성 자체 — 스코프 대상 외)

/**
 * model 이름이 자동 스코프 대상인지 판정 (PascalCase / camelCase 양쪽 허용).
 * Prisma `$extends({ query: { $allModels: { ... } } })` 콜백의 `model` 은 PascalCase("SourcingRun") 라
 * 첫 글자 lower 변환으로 정규화 후 비교.
 *
 * @internal 단위 테스트에서 직접 검증.
 */
export function isDirectWorkspaceModel(model: string | undefined): model is DirectWorkspaceModel {
  if (!model) return false;
  // camelCase delegate 이름 비교. Prisma 의 model 키는 PascalCase("SourcingRun") 라
  // 첫 글자 lower 변환으로 정규화.
  const camel = model.charAt(0).toLowerCase() + model.slice(1);
  return (DIRECT_WORKSPACE_MODELS as readonly string[]).includes(camel);
}

/**
 * where 가 객체일 때만 workspaceId 키 존재 여부를 안전 판정.
 *
 * @internal 단위 테스트에서 직접 검증.
 */
export function hasExplicitWorkspaceId(where: unknown): boolean {
  if (!where || typeof where !== 'object') return false;
  return 'workspaceId' in (where as Record<string, unknown>);
}

/**
 * where 에 workspaceId 자동 AND (사용자 지정 우선).
 * - undefined where → `{ workspaceId }` 생성
 * - 객체 where 에 workspaceId 없음 → spread + workspaceId
 * - 이미 workspaceId 있음 → 그대로 (admin/diagnostic 의도)
 */
/**
 * where 에 workspaceId 자동 AND. 사용자 지정 우선.
 *
 * @internal 단위 테스트에서 직접 검증.
 */
export function withScopedWhere(where: unknown, workspaceId: string): Record<string, unknown> {
  if (!where || typeof where !== 'object') {
    return { workspaceId };
  }
  const obj = where as Record<string, unknown>;
  if ('workspaceId' in obj) return obj;
  return { ...obj, workspaceId };
}

/**
 * data 에 workspaceId 자동 주입 (사용자 지정 우선).
 * 객체 data 배열 data 둘 다 지원.
 */
/**
 * data 에 workspaceId 자동 주입. 사용자 지정 우선. 배열 data 도 지원.
 *
 * @internal 단위 테스트에서 직접 검증.
 */
export function withScopedData<T>(data: T, workspaceId: string): T {
  if (Array.isArray(data)) {
    return data.map((row) => {
      if (row && typeof row === 'object' && !('workspaceId' in (row as Record<string, unknown>))) {
        return { ...(row as Record<string, unknown>), workspaceId };
      }
      return row;
    }) as unknown as T;
  }
  if (data && typeof data === 'object' && !('workspaceId' in (data as Record<string, unknown>))) {
    return { ...(data as Record<string, unknown>), workspaceId } as unknown as T;
  }
  return data;
}

/**
 * Prisma `$extends({ query })` 로 workspace 스코프 자동 주입 클라이언트 생성.
 *
 * @param prisma 기존 PrismaClient 싱글톤 (또는 mock)
 * @param workspaceId 호출자 JWT 의 workspaceId (라우트에서 `authUser.workspaceId`)
 * @returns 동일 PrismaClient 인터페이스의 확장 클라이언트
 */
export function getWorkspaceScopedPrisma(
  prisma: PrismaClient,
  workspaceId: string,
): ReturnType<PrismaClient['$extends']> {
  if (!workspaceId || typeof workspaceId !== 'string') {
    // 빈 workspaceId 로 스코프하면 모든 쿼리가 비현실 조건이 되어 빈 결과 — 호출자 실수 fail-fast.
    throw new Error('getWorkspaceScopedPrisma: workspaceId 는 비어있을 수 없습니다 (호출자 실수).');
  }

  /**
   * 헬퍼 — `args` 의 `where` 를 자동 주입 후 query 콜백 호출.
   * Prisma `$extends` 의 query 후크는 모델별 정확 타입을 요구하나 본 PoC 는 동적 분기라
   * `as never` 캐스팅으로 통과 (런타임 동작은 정합 — 단위 테스트로 검증).
   */
  const scopeWhere = (args: unknown): unknown => {
    const where = withScopedWhere((args as { where?: unknown })?.where, workspaceId);
    return { ...(args as Record<string, unknown>), where };
  };
  const scopeData = (args: unknown): unknown => {
    const a = args as { data?: unknown };
    return { ...(a as Record<string, unknown>), data: withScopedData(a.data, workspaceId) };
  };

  return prisma.$extends({
    name: 'workspace-scope',
    query: {
      $allModels: {
        // ───────── READ ─────────
        async findMany({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async findFirst({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async findFirstOrThrow({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async findUnique({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          // findUnique 의 where 는 unique 필드 한정 — workspaceId 를 강제 AND 하면 Prisma 가 거부.
          // 대안: 결과를 받은 후 post-filter 로 타 workspace row 노출 차단.
          const result = (await query(args)) as { workspaceId?: string } | null;
          if (result && result.workspaceId && result.workspaceId !== workspaceId) {
            return null as never;
          }
          return result as never;
        },
        async findUniqueOrThrow({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          // findUniqueOrThrow 는 미발견 시 throw — post-filter 로 타 workspace 결과를 throw 로 변환.
          const result = (await query(args)) as { workspaceId?: string } | null;
          if (result && result.workspaceId && result.workspaceId !== workspaceId) {
            throw new Error(
              `prisma-scoped: ${String(model)} (workspace ${result.workspaceId}) 가 호출자 workspace ${workspaceId} 와 불일치 — cross-tenant 노출 차단`,
            );
          }
          return result as never;
        },
        async count({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async aggregate({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async groupBy({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },

        // ───────── WRITE ─────────
        async create({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeData(args) as never);
        },
        async createMany({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeData(args) as never);
        },
        async update({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async updateMany({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async upsert({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          const a = args as { where?: unknown; create?: unknown; update?: unknown };
          return query({
            ...(a as Record<string, unknown>),
            where: withScopedWhere(a.where, workspaceId),
            create: withScopedData(a.create, workspaceId),
            // update 는 변경 필드만 — workspaceId 변경 금지 의도라 주입 안 함.
          } as never);
        },
        async delete({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
        async deleteMany({ model, args, query }) {
          if (!isDirectWorkspaceModel(model as string)) return query(args);
          return query(scopeWhere(args) as never);
        },
      },
    },
  });
}

/** 테스트/디버깅용 — 본 모듈이 자동 주입하는 직접 모델 목록 노출. */
export function listDirectWorkspaceModels(): readonly DirectWorkspaceModel[] {
  return DIRECT_WORKSPACE_MODELS;
}
