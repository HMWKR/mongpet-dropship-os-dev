/**
 * Prisma Client 싱글톤 — CIG OS DB (uwnppsrqidflfzygrjqa).
 * petshop과 별개 DB. Connector API로만 연결(직접 결합 0).
 */
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

/**
 * 시스템(BYPASSRLS) 커넥션 — DATABASE_URL 이원화 (RLS cutover 대비).
 *
 * RLS 활성 후 앱 워크스페이스 라우트는 `cig_os_app`(NOBYPASSRLS) 롤로 접속하여 정책에 종속되지만,
 * **workspace 컨텍스트 이전·시스템 경로**(로그인/토큰 검증/RBAC 로드/bootstrap/cron 스케줄러/마이그)는
 * BYPASSRLS 롤(예: postgres)로 접속해야 한다 — 컨텍스트가 없으면 정책이 default-deny 로 차단되기 때문.
 * 본 클라이언트가 그 시스템 채널이다.
 *
 *  - `DATABASE_URL_SYSTEM` 설정 시: 그 URL(BYPASSRLS 롤)로 별도 PrismaClient.
 *  - 미설정(기본): `prisma`(basePrisma) 그대로 re-export → 단일 채널(현 동작 무변경, 안전).
 *
 * ⚠️ cutover 코디네이션 (`DATABASE_URL` 을 cig_os_app 으로 전환하는 시점):
 *   base `prisma` 가 곧 앱 롤이 되므로, 아래 시스템 경로는 `prisma` → `prismaSystem` import 로 교체 필수.
 *   (미교체 시 cron/로그인이 NOBYPASSRLS 앱 롤로 default-deny → 시스템 작업 차단.)
 *     • server/src/routes/auth.ts (로그인 — email 조회/JWT 발급/bootstrap workspace 생성)
 *     • server/src/lib/refresh-token.ts (토큰 발급/회전 — client 인자에 prismaSystem 주입)
 *     • server/src/lib/sync/price-sync-scheduler.ts
 *     • server/src/lib/candidate-ranking-scheduler.ts
 *     • server/src/lib/sourcing-request-deadline-scheduler.ts
 *     • server/src/lib/sync/petshop-metrics-puller.ts
 *     • server/src/lib/wholesale-directory-seed.ts
 *   (위 cron/시드 목록 = be-insights 2026-05-30 발견 2 의 BYPASS 경로 인벤토리.)
 */
const SYSTEM_DB_URL = process.env.DATABASE_URL_SYSTEM;
export const prismaSystem: PrismaClient = SYSTEM_DB_URL
  ? new PrismaClient({
      datasourceUrl: SYSTEM_DB_URL,
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    })
  : prisma;

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
  if (prismaSystem !== prisma) {
    await prismaSystem.$disconnect();
  }
}
