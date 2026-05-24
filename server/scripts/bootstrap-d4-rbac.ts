/**
 * R29 Phase D-4 — RBAC 4 역할 운영자 부트스트랩 (1회성).
 *
 * 사용: cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev && npx tsx --env-file=.env server/scripts/bootstrap-d4-rbac.ts
 *
 * 결과: 동일 workspace 안에 OWNER/ADMIN/OPERATOR/VIEWER 4 user 생성 (d2-live workspace 재사용).
 */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword } from '../src/utils/password.js';
import type { RoleType } from '@prisma/client';

const WORKSPACE_SLUG = 'd2-live';

const USERS: Array<{ email: string; role: RoleType; name: string }> = [
  { email: 'owner-d4@mongpet.test', role: 'OWNER', name: 'D-4 Owner' },
  { email: 'admin-d4@mongpet.test', role: 'ADMIN', name: 'D-4 Admin' },
  { email: 'operator-d4@mongpet.test', role: 'OPERATOR', name: 'D-4 Operator' },
  { email: 'viewer-d4@mongpet.test', role: 'VIEWER', name: 'D-4 Viewer' },
];
const PASSWORD = 'Live1234!';

async function main() {
  const workspace = await prisma.workspace.findUnique({ where: { slug: WORKSPACE_SLUG } });
  if (!workspace) {
    console.error(`Workspace ${WORKSPACE_SLUG} 없음 — bootstrap-d2-operator.ts 먼저 실행`);
    process.exit(1);
  }

  for (const { email, role, name } of USERS) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`[skip] ${email} 이미 존재 (role=${role})`);
      continue;
    }
    const user = await prisma.user.create({
      data: {
        email, name,
        passwordHash: hashPassword(PASSWORD),
        workspaceId: workspace.id,
        isActive: true,
      },
    });
    await prisma.role.create({ data: { userId: user.id, type: role, isActive: true } });
    console.log(`[ok] ${email} (role=${role}) 생성 완료 / id=${user.id}`);
  }

  console.log(`\n--- D-4 RBAC 부트스트랩 완료 ---`);
  for (const { email, role } of USERS) {
    console.log(`  ${role.padEnd(8)}: ${email} / ${PASSWORD}`);
  }
}

main().catch((err) => { console.error('FAIL:', err); process.exit(1); }).finally(() => prisma.$disconnect());
