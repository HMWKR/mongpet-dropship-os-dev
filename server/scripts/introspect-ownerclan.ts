/**
 * 오너클랜 GraphQL introspection — R29 Phase 2.7.11 (송민호, 2026-05-25).
 *
 * **목적**: 실 schema 회수 → ITEMS_QUERY / ITEM_QUERY / mapItemToProduct 영역 정합 갱신.
 *
 * **사용법**:
 *   tsx --env-file=.env server/scripts/introspect-ownerclan.ts
 *
 * **출력**: Item 타입 fields + Query 타입 fields (allItems/item 등) + 각 argument schema.
 */
import { pino } from 'pino';

const log = pino({ level: 'info' });

const AUTH_URL =
  process.env.WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION ?? 'https://auth.ownerclan.com/auth';
const GRAPHQL_URL = `${
  process.env.WHOLESALE_OWNERCLAN_API_BASE_URL ?? 'https://api.ownerclan.com'
}/v1/graphql`;

async function getJwt(): Promise<string> {
  const r = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service: process.env.WHOLESALE_OWNERCLAN_SERVICE ?? 'ownerclan',
      userType: process.env.WHOLESALE_OWNERCLAN_USER_TYPE ?? 'seller',
      username: process.env.WHOLESALE_OWNERCLAN_USERNAME,
      password: process.env.WHOLESALE_OWNERCLAN_PASSWORD,
    }),
  });
  if (!r.ok) throw new Error(`/auth HTTP ${r.status}`);
  return (await r.text()).trim();
}

async function gql(jwt: string, query: string): Promise<unknown> {
  const r = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ query }),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${body}`);
  return JSON.parse(body);
}

const INTROSPECT_ITEM = `
  query { __type(name: "Item") { fields { name description type { name kind ofType { name kind ofType { name } } } } } }
`;

const INTROSPECT_QUERY = `
  query { __type(name: "Query") { fields { name args { name type { name kind ofType { name kind } } } type { name kind ofType { name } } } } }
`;

async function main() {
  log.info('JWT 발급 시작...');
  const jwt = await getJwt();
  log.info('JWT 발급 PASS — introspection 시작');

  log.info('--- Query type fields (allItems/item 등 시그니처) ---');
  const queryRes = (await gql(jwt, INTROSPECT_QUERY)) as {
    data: {
      __type: {
        fields: Array<{
          name: string;
          args: Array<{ name: string; type: unknown }>;
          type: { name: string | null; kind: string; ofType: { name: string } | null };
        }>;
      };
    };
  };
  const queryFields = queryRes.data.__type.fields.filter(
    (f) => f.name.includes('item') || f.name.includes('Item'),
  );
  console.log(JSON.stringify(queryFields, null, 2));

  log.info('--- Item type fields (실 schema) ---');
  const itemRes = (await gql(jwt, INTROSPECT_ITEM)) as {
    data: {
      __type: {
        fields: Array<{
          name: string;
          description: string | null;
          type: { name: string | null; kind: string; ofType: { name: string | null; kind: string } | null };
        }>;
      };
    };
  };
  console.log(JSON.stringify(itemRes.data.__type.fields, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
