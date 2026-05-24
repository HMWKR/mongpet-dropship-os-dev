/**
 * R29 Phase D-4 — RBAC 라이브 권한 매트릭스 검증.
 *
 * 4 역할(OWNER/ADMIN/OPERATOR/VIEWER) × 5 라우트(VIEWER/OPERATOR/APPROVER/OWNER_ONLY 게이트)
 * 직접 BE 호출(http://localhost:4100)하여 응답 코드를 ground truth로 수집.
 *
 * 사용: cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev && npx tsx --env-file=.env server/scripts/verify-d4-rbac-matrix.ts
 */
const BE = 'http://localhost:4100';
const PASSWORD = 'Live1234!';

const USERS = [
  { role: 'OWNER', email: 'owner-d4@mongpet.test' },
  { role: 'ADMIN', email: 'admin-d4@mongpet.test' },
  { role: 'OPERATOR', email: 'operator-d4@mongpet.test' },
  { role: 'VIEWER', email: 'viewer-d4@mongpet.test' },
] as const;

// 5 라우트 × 게이트 종류. expected: 4 역할 (OWNER/ADMIN/OPERATOR/VIEWER) 순서의 기대 코드.
const ROUTES = [
  {
    name: 'GET /api/sourcing-runs (authenticate only — 4 역할 통과)',
    method: 'GET',
    path: '/api/sourcing-runs',
    gate: 'AUTH_ONLY',
    expected: { OWNER: 200, ADMIN: 200, OPERATOR: 200, VIEWER: 200 },
  },
  {
    name: 'GET /api/admin/ads-spy (VIEWER_ROLES — VIEWER role 차단)',
    method: 'GET',
    path: '/api/admin/ads-spy',
    gate: 'VIEWER_ROLES',
    expected: { OWNER: 200, ADMIN: 200, OPERATOR: 200, VIEWER: 403 },
  },
  {
    name: 'GET /api/admin/audit-logs (APPROVER_ROLES — OPERATOR/VIEWER 차단)',
    method: 'GET',
    path: '/api/admin/audit-logs',
    gate: 'APPROVER_ROLES',
    expected: { OWNER: 200, ADMIN: 200, OPERATOR: 403, VIEWER: 403 },
  },
  {
    name: 'POST /api/creative/briefs (OPERATOR_ROLES — VIEWER 차단)',
    method: 'POST',
    path: '/api/creative/briefs',
    gate: 'OPERATOR_ROLES',
    body: { /* 빈 body — 권한 통과 시 400 Zod 에러, 차단 시 403 */ },
    expected: { OWNER: 400, ADMIN: 400, OPERATOR: 400, VIEWER: 403 },
  },
  {
    name: 'POST /api/admin/image-search/index-all-candidates (OWNER only — ADMIN/OPERATOR/VIEWER 차단)',
    method: 'POST',
    path: '/api/admin/image-search/index-all-candidates',
    gate: 'OWNER_ONLY',
    body: {},
    // OWNER → 200/202/400 등 통과, 그 외 → 403
    expected: { OWNER: 'TRUSTED_PASS', ADMIN: 403, OPERATOR: 403, VIEWER: 403 },
  },
] as const;

async function login(email: string): Promise<string> {
  const res = await fetch(`${BE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login ${email} 실패: ${res.status} ${await res.text()}`);
  const data = await res.json() as { data?: { token?: string } };
  if (!data?.data?.token) throw new Error(`login ${email}: 응답에 token 없음`);
  return data.data.token;
}

async function call(token: string, method: string, path: string, body?: unknown): Promise<number> {
  const res = await fetch(`${BE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return res.status;
}

async function main() {
  const tokens: Record<string, string> = {};
  console.log('--- 1단계 4 역할 로그인 ---');
  for (const { role, email } of USERS) {
    tokens[role] = await login(email);
    console.log(`  ${role.padEnd(8)} 로그인 OK (token=${tokens[role].slice(0, 20)}...)`);
  }

  console.log('\n--- 2단계 RBAC 매트릭스 검증 ---');
  const results: Array<{ route: string; gate: string; OWNER: string; ADMIN: string; OPERATOR: string; VIEWER: string; pass: boolean }> = [];

  for (const route of ROUTES) {
    const row: Record<string, number> = {};
    for (const { role } of USERS) {
      row[role] = await call(tokens[role], route.method, route.path, (route as { body?: unknown }).body);
    }
    const pass = USERS.every(({ role }) => {
      const exp = (route.expected as Record<string, number | string>)[role];
      const actual = row[role];
      if (exp === 'TRUSTED_PASS') return actual !== 403; // 403만 아니면 통과 (200/400/500 등 모두 권한은 통과한 것)
      return actual === exp;
    });
    results.push({
      route: route.name,
      gate: route.gate,
      OWNER: `${row.OWNER} / expected ${(route.expected as Record<string, number | string>).OWNER}`,
      ADMIN: `${row.ADMIN} / expected ${(route.expected as Record<string, number | string>).ADMIN}`,
      OPERATOR: `${row.OPERATOR} / expected ${(route.expected as Record<string, number | string>).OPERATOR}`,
      VIEWER: `${row.VIEWER} / expected ${(route.expected as Record<string, number | string>).VIEWER}`,
      pass,
    });
    console.log(`  ${pass ? '[PASS]' : '[FAIL]'} ${route.name}`);
    console.log(`    OWNER=${row.OWNER}  ADMIN=${row.ADMIN}  OPERATOR=${row.OPERATOR}  VIEWER=${row.VIEWER}`);
    console.log(`    expected: O=${(route.expected as Record<string, number | string>).OWNER} A=${(route.expected as Record<string, number | string>).ADMIN} P=${(route.expected as Record<string, number | string>).OPERATOR} V=${(route.expected as Record<string, number | string>).VIEWER}`);
  }

  console.log('\n--- 3단계 최종 매트릭스 ---');
  const totalPass = results.filter((r) => r.pass).length;
  console.log(`  PASS: ${totalPass} / ${results.length}`);
  if (totalPass < results.length) {
    console.log(`  실패 라우트:`);
    results.filter((r) => !r.pass).forEach((r) => console.log(`    - ${r.route}`));
    process.exit(1);
  }
  console.log(`  ✅ RBAC 매트릭스 5/5 라우트 × 4 역할 = 20 조합 모두 기대 응답 일치.`);
}

main().catch((err) => { console.error('FAIL:', err); process.exit(1); });
