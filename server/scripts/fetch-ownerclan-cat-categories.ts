/**
 * R41-J Phase 7 (송민호, 2026-05-27) — OWNERCLAN 고양이 카테고리 조회 스크립트.
 *
 * 사용법:
 *   tsx --env-file=.env server/scripts/fetch-ownerclan-cat-categories.ts
 *
 * 출력: ProductKindCode 10 ↔ OWNERCLAN CAT 카테고리 매핑 매트릭스
 */
import { pino } from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const PET_ROOT_KEY = '50000155';

interface OwnerclanCategory {
  key: string;
  fullName: string;
  name: string;
}

async function authenticate(): Promise<string> {
  const authUrl = process.env.WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION || process.env.WHOLESALE_OWNERCLAN_AUTH_URL_SANDBOX;
  const service = process.env.WHOLESALE_OWNERCLAN_SERVICE ?? 'ownerclan';
  const userType = process.env.WHOLESALE_OWNERCLAN_USER_TYPE ?? 'seller';
  const username = process.env.WHOLESALE_OWNERCLAN_USERNAME;
  const password = process.env.WHOLESALE_OWNERCLAN_PASSWORD;
  if (!authUrl || !username || !password) throw new Error('env 부재');
  const res = await fetch(authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ service, userType, username, password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`auth ${res.status}`);
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    const body = (await res.json()) as { token?: string; jwt?: string };
    return body.token ?? body.jwt ?? '';
  }
  return (await res.text()).trim();
}

async function main() {
  const apiUrl = `${(process.env.WHOLESALE_OWNERCLAN_API_BASE_URL ?? '').replace(/\/$/, '')}/v1/graphql`;
  const token = await authenticate();

  const query = `
    query($key: ID!, $first: Int!, $after: String) {
      category(key: $key) {
        descendants(first: $first, after: $after) {
          pageInfo { hasNextPage endCursor }
          edges { cursor node { key fullName name } }
        }
      }
    }
  `;

  const allPet: OwnerclanCategory[] = [];
  let after: string | null = null;
  let page = 0;
  while (page < 50) {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables: { key: PET_ROOT_KEY, first: 200, after } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      log.error(`HTTP ${res.status}`);
      process.exit(1);
    }
    const body = (await res.json()) as {
      data?: { category?: { descendants?: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; edges: Array<{ cursor: string; node: OwnerclanCategory }> } } };
      errors?: Array<{ message: string }>;
    };
    if (body.errors?.length) {
      log.error({ errors: body.errors }, 'GraphQL errors');
      process.exit(1);
    }
    const conn = body.data?.category?.descendants;
    if (!conn) break;
    allPet.push(...conn.edges.map((e) => e.node));
    page++;
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }

  log.info(`전체 펫 descendants: ${allPet.length}건 (page ${page})`);

  // CAT 키워드 매칭
  const catCategories = allPet.filter((c) => /고양이|냥이|캣|cat/i.test(c.fullName) || /고양이|냥이|캣|cat/i.test(c.name));
  log.info(`고양이 매칭 카테고리 ${catCategories.length}건:`);

  // R37 카테고리 매칭 패턴 정의
  const CAT_TARGETS: Record<string, RegExp[]> = {
    FOOD: [/사료/],
    TREAT: [/간식/],
    CARE: [/배변|미용|관리|위생/],
    HOUSE: [/하우스|쿠션|타워|스크래쳐|리빙/],
    HEALTH: [/건강|영양/],
    TOY: [/장난감|놀이/],
    APPAREL: [/의류|옷|패션/],
    HARNESS: [/하네스|가슴/],
    LEASH: [/리드|목줄|산책/],
    ACCESSORY: [/악세서리|머리|핀|리본/],
  };

  log.info('--- OWNERCLAN CAT 키 매핑 ---');
  const catMap: Record<string, string | null> = {};
  for (const [kind, patterns] of Object.entries(CAT_TARGETS)) {
    const matches = catCategories.filter((c) => patterns.some((re) => re.test(c.fullName) || re.test(c.name)));
    // 가장 짧은 fullName (=직계 카테고리) 선택
    const best = matches.sort((a, b) => a.fullName.length - b.fullName.length)[0];
    catMap[kind] = best?.key ?? null;
    log.info(`${kind}: ${matches.length}건 / 선택 = ${best ? `${best.key} ${best.fullName}` : '(부재)'}`);
  }

  log.info('--- CAT 매핑 매트릭스 (TypeScript const) ---');
  log.info('CAT 키 매핑 상수:');
  for (const [kind, key] of Object.entries(catMap)) {
    log.info(`  ${kind}: ${key ? `'${key}'` : 'null'},`);
  }

  process.exit(0);
}

main().catch((err) => {
  log.error({ err: err instanceof Error ? err.message : err }, '예외');
  process.exit(1);
});
