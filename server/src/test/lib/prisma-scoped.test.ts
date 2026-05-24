/**
 * Prisma `$extends` workspace 스코프 PoC 단위 테스트 (임채원 2026-05-23).
 *
 * 검증 전략
 * ----
 * 실 Prisma `$extends` 는 내부 query 라우터 의존이라 실 DB 없이 호출이 어렵다.
 * 본 PoC 는 두 갈래로 검증:
 *  (1) **순수 헬퍼** (`isDirectWorkspaceModel` / `withScopedWhere` / `withScopedData`) —
 *      자동 주입 정책의 *결정* 부분. 단위 테스트로 다양한 케이스를 전수 검증.
 *  (2) **`$extends` 호출 시그니처** — `getWorkspaceScopedPrisma` 가 PrismaClient.$extends 를
 *      어떤 인자로 호출하는지 spy. query 후크 11개 ($allModels 의 메서드들) 가 모두 등록되는지 단언.
 *
 * 실 DB 기반 통합 테스트(`$extends` 결과가 실제로 SQL 에 workspaceId AND 를 넣는지)는
 * 적용 라운드에서 라우트 교체와 함께 진행한다 (옵션 A/B/C 결정 후).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  getWorkspaceScopedPrisma,
  isDirectWorkspaceModel,
  withScopedWhere,
  withScopedData,
  hasExplicitWorkspaceId,
  listDirectWorkspaceModels,
} from '../../lib/prisma-scoped.js';

const WS_A = '11111111-1111-1111-1111-111111111111';
const WS_B = '22222222-2222-2222-2222-222222222222';

describe('isDirectWorkspaceModel — 자동 스코프 대상 모델 판정', () => {
  it('직접 보유 모델(PascalCase) — true', () => {
    expect(isDirectWorkspaceModel('SourcingRun')).toBe(true);
    expect(isDirectWorkspaceModel('CreativeBrief')).toBe(true);
    expect(isDirectWorkspaceModel('CreativeBrandGuide')).toBe(true);
    expect(isDirectWorkspaceModel('AuditLog')).toBe(true);
    expect(isDirectWorkspaceModel('RuleSet')).toBe(true);
    expect(isDirectWorkspaceModel('ConnectorCredential')).toBe(true);
    expect(isDirectWorkspaceModel('NotificationRule')).toBe(true);
    expect(isDirectWorkspaceModel('ChannelAccount')).toBe(true);
    expect(isDirectWorkspaceModel('CreativeExperiment')).toBe(true);
    expect(isDirectWorkspaceModel('UgcUsageConsent')).toBe(true);
    expect(isDirectWorkspaceModel('CreativeCostLog')).toBe(true);
  });

  it('직접 보유 모델(camelCase delegate 표기) — true (정규화)', () => {
    expect(isDirectWorkspaceModel('sourcingRun')).toBe(true);
    expect(isDirectWorkspaceModel('creativeBrief')).toBe(true);
    expect(isDirectWorkspaceModel('auditLog')).toBe(true);
  });

  it('간접 모델 — false (라우트에서 명시 중첩 where 필요)', () => {
    // SourcingCandidate 는 run.workspaceId, CreativeAsset 은 brief.workspaceId 로 간접.
    expect(isDirectWorkspaceModel('SourcingCandidate')).toBe(false);
    expect(isDirectWorkspaceModel('CreativeAsset')).toBe(false);
    expect(isDirectWorkspaceModel('CreativePost')).toBe(false);
    expect(isDirectWorkspaceModel('CreativeMetric')).toBe(false);
    expect(isDirectWorkspaceModel('Decision')).toBe(false);
    expect(isDirectWorkspaceModel('ExportJob')).toBe(false);
    expect(isDirectWorkspaceModel('CreativeApproval')).toBe(false);
  });

  it('인증/구성 모델 — false (스코프 대상 외)', () => {
    expect(isDirectWorkspaceModel('User')).toBe(false);
    expect(isDirectWorkspaceModel('Workspace')).toBe(false);
    expect(isDirectWorkspaceModel('Role')).toBe(false);
    expect(isDirectWorkspaceModel('RefreshToken')).toBe(false);
  });

  it('undefined / 빈 문자열 / 알 수 없는 모델 — false', () => {
    expect(isDirectWorkspaceModel(undefined)).toBe(false);
    expect(isDirectWorkspaceModel('')).toBe(false);
    expect(isDirectWorkspaceModel('UnknownModel')).toBe(false);
  });
});

describe('hasExplicitWorkspaceId — 사용자 의도 우선 판정', () => {
  it('객체 where 에 workspaceId 있음 — true', () => {
    expect(hasExplicitWorkspaceId({ workspaceId: WS_A })).toBe(true);
    expect(hasExplicitWorkspaceId({ workspaceId: WS_A, status: 'NEW' })).toBe(true);
  });

  it('객체 where 에 workspaceId 없음 — false', () => {
    expect(hasExplicitWorkspaceId({ status: 'NEW' })).toBe(false);
    expect(hasExplicitWorkspaceId({})).toBe(false);
  });

  it('null / undefined / 원시값 — false', () => {
    expect(hasExplicitWorkspaceId(undefined)).toBe(false);
    expect(hasExplicitWorkspaceId(null)).toBe(false);
    expect(hasExplicitWorkspaceId('string')).toBe(false);
    expect(hasExplicitWorkspaceId(123)).toBe(false);
  });
});

describe('withScopedWhere — where 자동 AND', () => {
  it('undefined where → 새 객체 { workspaceId }', () => {
    expect(withScopedWhere(undefined, WS_A)).toEqual({ workspaceId: WS_A });
  });

  it('빈 객체 → workspaceId 만 채움', () => {
    expect(withScopedWhere({}, WS_A)).toEqual({ workspaceId: WS_A });
  });

  it('기존 조건 + workspaceId 추가 (다른 필드 보존)', () => {
    const where = { status: 'NEW', limit: 10 };
    expect(withScopedWhere(where, WS_A)).toEqual({
      status: 'NEW',
      limit: 10,
      workspaceId: WS_A,
    });
  });

  it('이미 workspaceId 있음 — 그대로 둠 (사용자 의도 우선, admin/diagnostic)', () => {
    const where = { workspaceId: WS_B, status: 'NEW' };
    const result = withScopedWhere(where, WS_A);
    expect(result).toBe(where); // 동일 참조 — 가공 0
    expect(result.workspaceId).toBe(WS_B); // 호출자 지정 우선
  });

  it('null where → 새 객체 { workspaceId }', () => {
    expect(withScopedWhere(null, WS_A)).toEqual({ workspaceId: WS_A });
  });
});

describe('withScopedData — data 자동 주입', () => {
  it('단일 객체 — workspaceId 자동 추가', () => {
    expect(withScopedData({ name: 'guide' }, WS_A)).toEqual({
      name: 'guide',
      workspaceId: WS_A,
    });
  });

  it('이미 workspaceId 있음 — 그대로 (사용자 지정 우선)', () => {
    const data = { name: 'guide', workspaceId: WS_B };
    expect(withScopedData(data, WS_A)).toEqual({ name: 'guide', workspaceId: WS_B });
  });

  it('배열 data (createMany) — 각 요소에 자동 주입', () => {
    const data = [{ name: 'g1' }, { name: 'g2', workspaceId: WS_B }, { name: 'g3' }];
    expect(withScopedData(data, WS_A)).toEqual([
      { name: 'g1', workspaceId: WS_A },
      { name: 'g2', workspaceId: WS_B }, // 사용자 지정 우선
      { name: 'g3', workspaceId: WS_A },
    ]);
  });

  it('null / 원시 data — 변경 0 (Prisma 가 거부할 케이스)', () => {
    expect(withScopedData(null, WS_A)).toBe(null);
    expect(withScopedData(undefined, WS_A)).toBe(undefined);
    expect(withScopedData('string', WS_A)).toBe('string');
  });
});

describe('getWorkspaceScopedPrisma — $extends 호출 시그니처', () => {
  it('PrismaClient.$extends 를 호출하여 확장 클라이언트 반환', () => {
    const extendedClient = { __extended: true } as unknown;
    const extendsMock = vi.fn().mockReturnValue(extendedClient);
    const prismaMock = { $extends: extendsMock } as never;

    const result = getWorkspaceScopedPrisma(prismaMock, WS_A);

    expect(extendsMock).toHaveBeenCalledTimes(1);
    expect(result).toBe(extendedClient);
  });

  it('확장 정의에 query.$allModels 가 포함되고 모든 read/write 후크가 등록됨', () => {
    const extendsMock = vi.fn().mockReturnValue({});
    const prismaMock = { $extends: extendsMock } as never;

    getWorkspaceScopedPrisma(prismaMock, WS_A);

    const definition = extendsMock.mock.calls[0]?.[0] as {
      name: string;
      query: { $allModels: Record<string, unknown> };
    };
    expect(definition.name).toBe('workspace-scope');
    const hooks = Object.keys(definition.query.$allModels);
    // read 7 + write 6 = 13 후크
    expect(hooks).toEqual(
      expect.arrayContaining([
        'findMany',
        'findFirst',
        'findFirstOrThrow',
        'findUnique',
        'findUniqueOrThrow',
        'count',
        'aggregate',
        'groupBy',
        'create',
        'createMany',
        'update',
        'updateMany',
        'upsert',
        'delete',
        'deleteMany',
      ]),
    );
  });

  it('빈 workspaceId 호출 — Error throw (호출자 실수 fail-fast)', () => {
    const prismaMock = { $extends: vi.fn() } as never;
    expect(() => getWorkspaceScopedPrisma(prismaMock, '')).toThrow(/workspaceId/);
    expect(() => getWorkspaceScopedPrisma(prismaMock, undefined as unknown as string)).toThrow(
      /workspaceId/,
    );
  });
});

describe('$extends query 후크 시뮬레이션 — 실제 args 변형 검증', () => {
  /**
   * 헬퍼 + 후크 정의를 직접 실행해 args 변형이 의도대로 일어나는지 검증.
   * 실 Prisma `$extends` 라우터를 우회하고 query 콜백만 동기적으로 호출.
   *
   * 패턴: extends 콜백 안의 query 후크는 `async ({ model, args, query }) => { ... return query(args2) }` 형태.
   * 본 테스트는 query 를 vi.fn() 으로 치환해 다음을 단언:
   *  - 자동 주입 모델일 때 args 가 변형되어 query 호출됨
   *  - 비대상 모델일 때 args 가 그대로 query 호출됨
   *  - 사용자 지정 workspaceId 가 우선됨
   */
  function captureHooks(workspaceId: string) {
    const extendsMock = vi.fn().mockReturnValue({});
    const prismaMock = { $extends: extendsMock } as never;
    getWorkspaceScopedPrisma(prismaMock, workspaceId);
    const def = extendsMock.mock.calls[0]?.[0] as {
      query: { $allModels: Record<string, (ctx: { model: string; args: unknown; query: (a: unknown) => unknown }) => unknown> };
    };
    return def.query.$allModels;
  }

  it('findMany — 직접 모델: where 자동 주입', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue([]);
    await hooks.findMany({ model: 'SourcingRun', args: { where: { status: 'NEW' } }, query: queryFn });
    expect(queryFn).toHaveBeenCalledWith({
      where: { status: 'NEW', workspaceId: WS_A },
    });
  });

  it('findMany — 간접 모델: args 그대로 (자동 주입 안 함, 라우트가 명시 책임)', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue([]);
    await hooks.findMany({ model: 'SourcingCandidate', args: { where: { status: 'NEW' } }, query: queryFn });
    expect(queryFn).toHaveBeenCalledWith({ where: { status: 'NEW' } });
  });

  it('findMany — args.where 없음: { workspaceId } 만 채움', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue([]);
    await hooks.findMany({ model: 'CreativeBrief', args: {}, query: queryFn });
    expect(queryFn).toHaveBeenCalledWith({ where: { workspaceId: WS_A } });
  });

  it('findFirst — 직접 모델: 동일 정책', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue(null);
    await hooks.findFirst({
      model: 'AuditLog',
      args: { where: { id: 'log-1' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({ where: { id: 'log-1', workspaceId: WS_A } });
  });

  it('findFirst — 사용자가 workspaceId 명시 → 그대로 (admin 의도)', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue(null);
    await hooks.findFirst({
      model: 'SourcingRun',
      args: { where: { workspaceId: WS_B, id: 'r-1' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({ where: { workspaceId: WS_B, id: 'r-1' } });
  });

  it('count — 직접 모델: where 자동 주입', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue(0);
    await hooks.count({ model: 'CreativeBrief', args: {}, query: queryFn });
    expect(queryFn).toHaveBeenCalledWith({ where: { workspaceId: WS_A } });
  });

  it('aggregate / groupBy — 직접 모델: where 자동 주입', async () => {
    const hooks = captureHooks(WS_A);
    const aggQ = vi.fn().mockResolvedValue({});
    const groupQ = vi.fn().mockResolvedValue([]);
    await hooks.aggregate({ model: 'CreativeCostLog', args: { _sum: { costUsd: true } }, query: aggQ });
    await hooks.groupBy({
      model: 'CreativeCostLog',
      args: { by: ['provider'], _sum: { costUsd: true } },
      query: groupQ,
    });
    expect(aggQ).toHaveBeenCalledWith({ _sum: { costUsd: true }, where: { workspaceId: WS_A } });
    expect(groupQ).toHaveBeenCalledWith({
      by: ['provider'],
      _sum: { costUsd: true },
      where: { workspaceId: WS_A },
    });
  });

  it('create — 직접 모델: data 에 workspaceId 자동 주입', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({});
    await hooks.create({
      model: 'CreativeBrandGuide',
      args: { data: { name: 'gA', guide: {} } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      data: { name: 'gA', guide: {}, workspaceId: WS_A },
    });
  });

  it('create — 사용자가 workspaceId 명시 → 그대로 (테스트 시드 등)', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({});
    await hooks.create({
      model: 'SourcingRun',
      args: { data: { workspaceId: WS_B, status: 'PENDING' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      data: { workspaceId: WS_B, status: 'PENDING' },
    });
  });

  it('createMany — 배열 data 의 각 요소에 자동 주입', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({ count: 2 });
    await hooks.createMany({
      model: 'NotificationRule',
      args: {
        data: [
          { event: 'EXPORT_FAIL', channel: 'slack' },
          { event: 'QA_FAIL', channel: 'slack' },
        ],
      },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      data: [
        { event: 'EXPORT_FAIL', channel: 'slack', workspaceId: WS_A },
        { event: 'QA_FAIL', channel: 'slack', workspaceId: WS_A },
      ],
    });
  });

  it('update — 직접 모델: where 자동 AND', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({});
    await hooks.update({
      model: 'CreativeBrief',
      args: { where: { id: 'brief-1' }, data: { status: 'APPROVED' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      where: { id: 'brief-1', workspaceId: WS_A },
      data: { status: 'APPROVED' },
    });
  });

  it('updateMany — 직접 모델: where 자동 AND', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({ count: 3 });
    await hooks.updateMany({
      model: 'CreativeBrandGuide',
      args: { where: { isActive: false }, data: { isActive: true } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      where: { isActive: false, workspaceId: WS_A },
      data: { isActive: true },
    });
  });

  it('delete — 직접 모델: where 자동 AND (cross-tenant 삭제 방어)', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({});
    await hooks.delete({
      model: 'CreativeBrandGuide',
      args: { where: { id: 'guide-1' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      where: { id: 'guide-1', workspaceId: WS_A },
    });
  });

  it('deleteMany — 직접 모델: where 자동 AND', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({ count: 0 });
    await hooks.deleteMany({
      model: 'CreativeExperiment',
      args: { where: { winnerAssetId: null } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({
      where: { winnerAssetId: null, workspaceId: WS_A },
    });
  });

  it('upsert — 직접 모델: where + create 모두 주입, update 는 그대로', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue({});
    await hooks.upsert({
      model: 'ConnectorCredential',
      args: {
        where: { workspaceId_channel: { workspaceId: WS_A, channel: 'MONGPET' } },
        create: { channel: 'MONGPET', baseUrl: 'x', sourceCode: 's', schemaVersion: 'v' },
        update: { isActive: true },
      },
      query: queryFn,
    });
    // where 이미 workspaceId 가 unique compound 안에 있어 — withScopedWhere 가 최상위 키만 보므로
    // unique key 객체는 그대로 두고 최상위에 workspaceId 키가 없으면 추가됨.
    const callArg = queryFn.mock.calls[0]?.[0] as { where: Record<string, unknown>; create: Record<string, unknown>; update: Record<string, unknown> };
    expect(callArg.where.workspaceId).toBe(WS_A);
    expect(callArg.create.workspaceId).toBe(WS_A);
    expect(callArg.update).toEqual({ isActive: true }); // update 는 변경 필드만, workspaceId 미주입
  });

  it('findUnique — 직접 모델 + 호출자 workspace 일치: 결과 그대로', async () => {
    const hooks = captureHooks(WS_A);
    const row = { id: 'guide-1', workspaceId: WS_A, name: 'guide A' };
    const queryFn = vi.fn().mockResolvedValue(row);
    const result = await hooks.findUnique({
      model: 'CreativeBrandGuide',
      args: { where: { id: 'guide-1' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({ where: { id: 'guide-1' } }); // unique where 가공 0
    expect(result).toEqual(row);
  });

  it('findUnique — 직접 모델 + 타 workspace row: null 반환 (cross-tenant 차단)', async () => {
    const hooks = captureHooks(WS_A);
    const row = { id: 'guide-1', workspaceId: WS_B, name: 'guide of B' };
    const queryFn = vi.fn().mockResolvedValue(row);
    const result = await hooks.findUnique({
      model: 'CreativeBrandGuide',
      args: { where: { id: 'guide-1' } },
      query: queryFn,
    });
    expect(result).toBeNull(); // post-filter 로 차단
  });

  it('findUnique — 미발견 (query=null) → null 그대로', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue(null);
    const result = await hooks.findUnique({
      model: 'CreativeBrief',
      args: { where: { id: 'missing' } },
      query: queryFn,
    });
    expect(result).toBeNull();
  });

  it('findUnique — 간접 모델: 본 후크 우회, query(args) 그대로 (post-filter 없음)', async () => {
    const hooks = captureHooks(WS_A);
    const row = { id: 'cand-1', runId: 'r-1' };
    const queryFn = vi.fn().mockResolvedValue(row);
    const result = await hooks.findUnique({
      model: 'SourcingCandidate',
      args: { where: { id: 'cand-1' } },
      query: queryFn,
    });
    expect(queryFn).toHaveBeenCalledWith({ where: { id: 'cand-1' } });
    expect(result).toEqual(row); // 간접 모델은 라우트가 명시 스코프 책임 — 후크 변형 0
  });

  it('findUniqueOrThrow — 타 workspace row: throw (cross-tenant 노출 차단)', async () => {
    const hooks = captureHooks(WS_A);
    const row = { id: 'guide-1', workspaceId: WS_B };
    const queryFn = vi.fn().mockResolvedValue(row);
    await expect(
      hooks.findUniqueOrThrow({
        model: 'CreativeBrandGuide',
        args: { where: { id: 'guide-1' } },
        query: queryFn,
      }),
    ).rejects.toThrow(/cross-tenant/);
  });

  it('findUniqueOrThrow — 호출자 일치: 결과 통과', async () => {
    const hooks = captureHooks(WS_A);
    const row = { id: 'guide-1', workspaceId: WS_A, name: 'g' };
    const queryFn = vi.fn().mockResolvedValue(row);
    const result = await hooks.findUniqueOrThrow({
      model: 'CreativeBrandGuide',
      args: { where: { id: 'guide-1' } },
      query: queryFn,
    });
    expect(result).toEqual(row);
  });

  it('비대상 모델은 args 변형 0 (간접 관계 라우트 영향 없음)', async () => {
    const hooks = captureHooks(WS_A);
    const queryFn = vi.fn().mockResolvedValue([]);
    const args = { where: { runId: 'r-1' } };
    await hooks.findMany({ model: 'SourcingCandidate', args, query: queryFn });
    expect(queryFn).toHaveBeenCalledWith(args);
    // findFirst / create / update / delete 도 동일
    await hooks.findFirst({ model: 'CreativeAsset', args: { where: { id: 'a-1' } }, query: queryFn });
    await hooks.create({ model: 'Decision', args: { data: { type: 'APPROVE' } }, query: queryFn });
    expect(queryFn).toHaveBeenNthCalledWith(2, { where: { id: 'a-1' } });
    expect(queryFn).toHaveBeenNthCalledWith(3, { data: { type: 'APPROVE' } });
  });
});

describe('listDirectWorkspaceModels — 자동 스코프 대상 11 모델', () => {
  it('11 모델 (audit Q5 후속 작업의 직접 보유 모델 목록)', () => {
    const models = listDirectWorkspaceModels();
    expect(models).toHaveLength(11);
    expect(models).toEqual(
      expect.arrayContaining([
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
      ]),
    );
  });

  it('User 는 제외 (인증 부트스트랩에서 workspaceId 미상 상태 정상)', () => {
    const models = listDirectWorkspaceModels();
    expect(models).not.toContain('user');
  });
});
