/**
 * R41-J Phase 4 (송민호, 2026-05-27) — OWNERCLAN category(50000155) descendants → 펫 카테고리 전체 수집.
 *
 * 사용법:
 *   tsx --env-file=.env server/scripts/fetch-ownerclan-pet-categories.ts
 *
 * 보안: JWT token 출력 0건 (메타만)
 */
import { pino } from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const PET_ROOT_KEY = '50000155'; // 생활/건강 > 반려동물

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
  log.info(`[OWNERCLAN] JWT 발급 (length=${token.length})`);

  // category(key) descendants(first: 200) — 펫 카테고리 전체 조회
  const query = `
    query($key: ID!, $first: Int!, $after: String) {
      category(key: $key) {
        key
        fullName
        name
        descendants(first: $first, after: $after) {
          pageInfo { hasNextPage endCursor }
          edges {
            cursor
            node { key fullName name }
          }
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
      data?: {
        category?: {
          key: string;
          fullName: string;
          descendants?: {
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
            edges: Array<{ cursor: string; node: OwnerclanCategory }>;
          };
        };
      };
      errors?: Array<{ message: string }>;
    };
    if (body.errors?.length) {
      log.error({ errors: body.errors }, 'GraphQL errors');
      process.exit(1);
    }
    if (page === 0 && body.data?.category) {
      log.info(`[OWNERCLAN] 펫 root key=${PET_ROOT_KEY} fullName=${body.data.category.fullName}`);
    }
    const conn = body.data?.category?.descendants;
    if (!conn) {
      log.warn('descendants 부재');
      break;
    }
    allPet.push(...conn.edges.map((e) => e.node));
    page++;
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }

  log.info(`[OWNERCLAN] 펫 descendants 전체 수집 ${allPet.length}건 (page ${page})`);

  log.info('--- 펫 카테고리 트리 (depth ≤ 3) ---');
  for (const c of allPet) {
    const depth = c.fullName.split(/\s*>\s*/).length;
    if (depth <= 3) {
      log.info(`  d${depth} key=${c.key} | ${c.fullName}`);
    }
  }

  // R37 10 카테고리 ↔ OWNERCLAN 매핑 매트릭스
  log.info('--- R37 10 카테고리 매칭 ---');
  const targets: Record<string, RegExp> = {
    FOOD: /사료/,
    TREAT: /간식/,
    CARE: /미용|목욕|관리|배변|위생/,
    HOUSE: /하우스|집|리빙|쿠션|매트/,
    HEALTH: /건강|영양|약품|보조/,
    TOY: /장난감|놀이/,
    APPAREL: /의류|옷|패션/,
    HARNESS: /하네스|가슴/,
    LEASH: /리드|목줄|산책/,
    ACCESSORY: /악세서리|장신|머리|핀|리본/,
  };
  for (const [kind, re] of Object.entries(targets)) {
    const matches = allPet.filter((c) => re.test(c.fullName) || re.test(c.name));
    log.info(`${kind} (${matches.length}건):`);
    for (const m of matches.slice(0, 3)) {
      log.info(`  key=${m.key} | ${m.fullName}`);
    }
  }

  log.info('[OWNERCLAN] 펫 카테고리 수집 완료 ✓');
  process.exit(0);
}

main().catch((err) => {
  log.error({ err: err instanceof Error ? err.message : err }, '예외');
  process.exit(1);
});
