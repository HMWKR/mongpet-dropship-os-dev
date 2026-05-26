/**
 * R41-J Phase 3 (송민호, 2026-05-27) — OWNERCLAN allCategories 영영 → 펫 카테고리 영영.
 *
 * 사용법:
 *   tsx --env-file=.env server/scripts/fetch-ownerclan-categories.ts
 *
 * 보안:
 *   - JWT token 영영 0건 (메타만)
 *   - 결과 = key/fullName/name 만 영영
 *
 * 출력:
 *   - 전체 카테고리 영영 / 트리 깊이
 *   - 펫 키워드 매칭 카테고리 매트릭스 (반려/강아지/고양이/펫)
 */
import { pino } from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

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

async function fetchCategoriesPage(
  token: string,
  apiUrl: string,
  after: string | null,
): Promise<{ items: OwnerclanCategory[]; hasNext: boolean; endCursor: string | null }> {
  const query = `
    query($after: String) {
      allCategories(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        edges {
          cursor
          node { key fullName name }
        }
      }
    }
  `;
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables: { after } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`allCategories HTTP ${res.status}`);
  const body = (await res.json()) as {
    data?: {
      allCategories?: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        edges: Array<{ cursor: string; node: OwnerclanCategory }>;
      };
    };
    errors?: Array<{ message: string }>;
  };
  if (body.errors?.length) throw new Error(`GraphQL errors: ${body.errors.map((e) => e.message).join(', ')}`);
  const conn = body.data?.allCategories;
  if (!conn) throw new Error('allCategories 응답 부재');
  return {
    items: conn.edges.map((e) => e.node),
    hasNext: conn.pageInfo.hasNextPage,
    endCursor: conn.pageInfo.endCursor,
  };
}

async function main() {
  const apiUrl = `${(process.env.WHOLESALE_OWNERCLAN_API_BASE_URL ?? '').replace(/\/$/, '')}/v1/graphql`;

  log.info('[OWNERCLAN] JWT 영영...');
  const token = await authenticate();
  log.info(`[OWNERCLAN] JWT 영영 (length=${token.length})`);

  log.info('[OWNERCLAN] allCategories 영영 영영 (page 100건씩)...');
  const all: OwnerclanCategory[] = [];
  let after: string | null = null;
  let pageCount = 0;
  while (pageCount < 20) {
    const page = await fetchCategoriesPage(token, apiUrl, after);
    all.push(...page.items);
    pageCount++;
    if (!page.hasNext) break;
    after = page.endCursor;
  }

  log.info(`[OWNERCLAN] 전체 영영 ${all.length}건 (page ${pageCount})`);

  // 펫 카테고리 매칭
  const petKeywords = ['반려', '강아지', '고양이', '애완', '펫', '댕댕이', '냥이'];
  const petCategories = all.filter((c) => {
    const text = `${c.fullName} ${c.name}`;
    return petKeywords.some((kw) => text.includes(kw));
  });

  log.info(`[OWNERCLAN] 펫 매칭 영영 ${petCategories.length}건`);

  // depth 영영 (fullName 영영 영영 영영 영영, "A > B > C" 영영)
  log.info('--- 펫 카테고리 영영 (depth 1-2 영영) ---');
  const seen = new Set<string>();
  for (const c of petCategories) {
    const depth = c.fullName.split(/\s*>\s*/).length;
    if (depth <= 3) {
      const top2 = c.fullName.split(/\s*>\s*/).slice(0, 2).join(' > ');
      if (seen.has(top2)) continue;
      seen.add(top2);
      log.info(`  d${depth} key=${c.key} | ${c.fullName}`);
    }
  }

  // CAT HEALTH 영영 영영 영영 영영
  const catHealthMatches = all.filter((c) => {
    const text = `${c.fullName} ${c.name}`;
    return /고양이|냥이|cat/i.test(text) && /건강|관리|영양|용품/i.test(text);
  });
  log.info(`--- CAT HEALTH 영영 매칭 ${catHealthMatches.length}건 ---`);
  for (const c of catHealthMatches.slice(0, 10)) {
    log.info(`  key=${c.key} | ${c.fullName}`);
  }

  log.info('[OWNERCLAN] allCategories 영영 ✓');
  process.exit(0);
}

main().catch((err) => {
  log.error({ err: err instanceof Error ? err.message : err }, '예외');
  process.exit(1);
});
