/**
 * R29 Phase D-2 — 임시 운영자 부트스트랩 (Chrome MCP 라이브 검증용, 1회성).
 *
 * 사용: cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev && npx tsx --env-file=.env server/scripts/bootstrap-d2-operator.ts
 *
 * 결과: workspace + user + role OWNER 생성. 출력에 평문 비번 노출 (test 계정 OK).
 * 멱등성: 같은 email 재실행 시 skip.
 */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword } from '../src/utils/password.js';

const EMAIL = 'd2live@mongpet.test';
const PASSWORD = 'Live1234!';
const NAME = 'Phase D-2 Live Tester';
const WORKSPACE_SLUG = 'd2-live';
const WORKSPACE_NAME = 'D-2 Live Workspace';

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (existing) {
    console.log(`[skip] User ${EMAIL} 이미 존재 (id=${existing.id})`);
    console.log(`로그인 정보: ${EMAIL} / ${PASSWORD}`);
    return;
  }

  const workspace = await prisma.workspace.upsert({
    where: { slug: WORKSPACE_SLUG },
    update: {},
    create: { name: WORKSPACE_NAME, slug: WORKSPACE_SLUG },
  });

  const user = await prisma.user.create({
    data: {
      email: EMAIL,
      name: NAME,
      passwordHash: hashPassword(PASSWORD),
      workspaceId: workspace.id,
      isActive: true,
    },
  });

  await prisma.role.create({
    data: { userId: user.id, type: 'OWNER', isActive: true },
  });

  console.log(`[ok] D-2 운영자 생성 완료`);
  console.log(`   user.id: ${user.id}`);
  console.log(`   workspace.id: ${workspace.id}`);
  console.log(`로그인 정보: ${EMAIL} / ${PASSWORD}`);
}

main()
  .catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
