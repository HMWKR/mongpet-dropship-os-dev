/**
 * Prisma Client 싱글톤 — CIG OS DB (uwnppsrqidflfzygrjqa).
 * petshop과 별개 DB. Connector API로만 연결(직접 결합 0).
 */
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
