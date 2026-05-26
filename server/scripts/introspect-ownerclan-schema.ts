/**
 * R41-J Phase 2 (송민호, 2026-05-27) — OWNERCLAN GraphQL schema introspection.
 *
 * 사용법:
 *   tsx --env-file=.env server/scripts/introspect-ownerclan-schema.ts
 *
 * 보안:
 *   - JWT token 영영 0건 영영 (stdout)
 *   - 응답 영영 메타 통계만 영영 (type name + field name 영영 영영)
 *
 * 출력 영영:
 *   - Query 영영 영영 (allItems / item / categories 영영)
 *   - Type 영영 영영 (Item / Category / Vendor 영영)
 *   - Category 영영 영영 영영 영영 (펫/반려동물 영영 영영 매트릭스)
 */
import { pino } from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

interface AuthResponse {
  token?: string;
  jwt?: string;
  expiresAt?: number;
}

interface IntrospectionField {
  name: string;
  description?: string | null;
  type?: { name?: string | null; kind?: string; ofType?: { name?: string | null } };
  args?: Array<{ name: string; type: { name?: string | null; kind?: string } }>;
}

interface IntrospectionType {
  name: string;
  kind: string;
  description?: string | null;
  fields?: IntrospectionField[];
}

async function main() {
  const authUrl = process.env.WHOLESALE_OWNERCLAN_AUTH_URL_PRODUCTION || process.env.WHOLESALE_OWNERCLAN_AUTH_URL_SANDBOX;
  const apiUrl = `${(process.env.WHOLESALE_OWNERCLAN_API_BASE_URL ?? '').replace(/\/$/, '')}/v1/graphql`;
  const service = process.env.WHOLESALE_OWNERCLAN_SERVICE ?? 'ownerclan';
  const userType = process.env.WHOLESALE_OWNERCLAN_USER_TYPE ?? 'seller';
  const username = process.env.WHOLESALE_OWNERCLAN_USERNAME;
  const password = process.env.WHOLESALE_OWNERCLAN_PASSWORD;

  if (!authUrl || !username || !password) {
    log.error('환경 변수 부재 — .env WHOLESALE_OWNERCLAN_* 확인 영영');
    process.exit(2);
  }

  log.info('[OWNERCLAN] JWT 영영 영영...');
  const authRes = await fetch(authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ service, userType, username, password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!authRes.ok) {
    log.error(`[OWNERCLAN] auth HTTP ${authRes.status} ${authRes.statusText}`);
    process.exit(1);
  }

  const contentType = authRes.headers.get('content-type') ?? '';
  let token: string;
  if (contentType.includes('application/json')) {
    const body = (await authRes.json()) as AuthResponse;
    token = body.token ?? body.jwt ?? '';
  } else {
    token = (await authRes.text()).trim();
  }

  if (!token) {
    log.error('[OWNERCLAN] JWT 영영 영영 영영');
    process.exit(1);
  }

  log.info(`[OWNERCLAN] JWT 영영 영영 (length=${token.length})`);

  // ─── Introspection ───
  log.info('[OWNERCLAN] schema introspection 호출...');
  const introspectionQuery = `
    {
      __schema {
        queryType { name }
        types {
          name
          kind
          description
          fields {
            name
            description
            type { name kind ofType { name } }
            args { name type { name kind } }
          }
        }
      }
    }
  `;
  const schemaRes = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query: introspectionQuery }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!schemaRes.ok) {
    log.error(`[OWNERCLAN] introspection HTTP ${schemaRes.status} ${schemaRes.statusText}`);
    process.exit(1);
  }

  const schemaBody = (await schemaRes.json()) as {
    data?: { __schema?: { queryType?: { name?: string }; types?: IntrospectionType[] } };
    errors?: Array<{ message: string }>;
  };

  if (schemaBody.errors && schemaBody.errors.length > 0) {
    log.error({ errors: schemaBody.errors }, '[OWNERCLAN] introspection GraphQL errors');
    process.exit(1);
  }

  const schema = schemaBody.data?.__schema;
  if (!schema) {
    log.error('[OWNERCLAN] introspection 응답 영영 영영');
    process.exit(1);
  }

  const queryTypeName = schema.queryType?.name ?? 'Query';
  const types = schema.types ?? [];
  const userTypes = types.filter((t) => !t.name.startsWith('__') && t.kind === 'OBJECT');

  log.info(
    {
      queryTypeName,
      totalTypes: types.length,
      userTypes: userTypes.length,
    },
    '[OWNERCLAN] schema 영영 영영',
  );

  // Query 영영 영영 영영
  const queryType = types.find((t) => t.name === queryTypeName);
  if (queryType?.fields) {
    log.info('--- Query 영영 영영 ---');
    for (const f of queryType.fields) {
      const argList = f.args?.map((a) => `${a.name}: ${a.type.name ?? a.type.kind}`).join(', ') ?? '';
      const retType = f.type?.name ?? f.type?.ofType?.name ?? f.type?.kind ?? '?';
      log.info(`  ${f.name}(${argList}): ${retType}`);
    }
  }

  // Category 영영 영영 영영 영영
  const categoryTypes = types.filter((t) => /category|cat/i.test(t.name) && t.kind === 'OBJECT' && !t.name.startsWith('__'));
  if (categoryTypes.length > 0) {
    log.info('--- Category 영영 영영 ---');
    for (const t of categoryTypes) {
      log.info(`  Type: ${t.name} (${t.fields?.length ?? 0} fields)`);
      for (const f of t.fields ?? []) {
        const retType = f.type?.name ?? f.type?.ofType?.name ?? f.type?.kind ?? '?';
        log.info(`    ${f.name}: ${retType}`);
      }
    }
  }

  // Item type 영영 영영
  const itemType = types.find((t) => t.name === 'Item');
  if (itemType?.fields) {
    log.info(`--- Item type 영영 (${itemType.fields.length} fields) ---`);
    for (const f of itemType.fields) {
      const retType = f.type?.name ?? f.type?.ofType?.name ?? f.type?.kind ?? '?';
      log.info(`    ${f.name}: ${retType}`);
    }
  }

  log.info('[OWNERCLAN] introspection 영영 ✓');
  process.exit(0);
}

main().catch((err) => {
  log.error({ err: err instanceof Error ? err.message : err }, '예외');
  process.exit(1);
});
