/**
 * Refresh Token 관리 — 회전(rotation) + 재사용 탐지 + DB store.
 *
 * 설계 (장기적 정합):
 * - **평문 미저장**: DB 에는 sha256(token) 해시(64 hex)만 저장. DB 유출 시 원본 token 재구성 불가.
 * - **회전(rotation)**: refresh 사용 시 새 토큰 발급 + 이전 토큰 revoke + replacedById 체이닝.
 *   동일 refresh 가 이미 회전(=revoked) 된 후 재사용되면 **탈취로 간주** → 해당 user 의
 *   전체 활성 refresh 일괄 revoke (보안 fail-fast).
 * - **만료**: 30일 (운영자 콘솔 장기 세션 — 매번 재로그인 부담 회피). 만료된 토큰은 401.
 * - **revoke**: logout 명시적 revoke + 회전 시 자동 revoke + 탈취 감지 시 일괄 revoke.
 *
 * 토큰 자체는 crypto.randomBytes(32) → 64자 hex. 추측 불가능한 엔트로피(256 bit) 보장.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { prismaSystem as defaultPrisma } from './prisma.js';

// Refresh token TTL — 30일 (audit Q5 (b) 도입 결정 정합).
// 짧을수록 탈취 윈도우↓, 길수록 사용자 편의↑. 30일은 운영자 콘솔의 표준 균형점.
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// 토큰 엔트로피 — 32 bytes (256 bit). hex 인코딩으로 64자 문자열.
// 평문 길이는 클라이언트 cookie 에만 쓰이고 DB 에는 해시(64 hex)만 저장.
const TOKEN_BYTES = 32;

/** 평문 refresh 토큰을 sha256 해시(hex)로 변환 — DB 조회/저장 통일. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** 두 hex 해시를 타이밍 안전 비교 (DB 조회는 unique 인덱스라 직접 lookup 이지만, 보조 검증용). */
export function compareTokenHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

/** 새 refresh 토큰 1건 발급 + DB 영속. 반환은 평문 토큰(클라이언트 cookie 용) + 만료. */
export async function issueRefreshToken(
  userId: string,
  options?: { client?: PrismaClient | typeof defaultPrisma },
): Promise<{ token: string; expiresAt: Date }> {
  const client = options?.client ?? defaultPrisma;
  const token = randomBytes(TOKEN_BYTES).toString('hex');
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await client.refreshToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return { token, expiresAt };
}

/**
 * refresh 회전 — 평문 token 으로 DB 조회 → 검증 → 새 토큰 발급 + 이전 revoke + 체이닝.
 *
 * 반환:
 *  - `{ ok: true, userId, token, expiresAt }` — 정상 회전
 *  - `{ ok: false, reason: 'INVALID' }` — DB 에 없음 (위조/오타)
 *  - `{ ok: false, reason: 'EXPIRED' }` — 만료
 *  - `{ ok: false, reason: 'REVOKED', userId }` — 이미 회전/철회된 토큰의 재사용 (탈취 의심).
 *    호출자는 userId 의 전체 refresh 일괄 revoke 를 수행.
 */
export type RotateResult =
  | { ok: true; userId: string; token: string; expiresAt: Date }
  | { ok: false; reason: 'INVALID' }
  | { ok: false; reason: 'EXPIRED' }
  | { ok: false; reason: 'REVOKED'; userId: string };

export async function rotateRefreshToken(
  oldToken: string,
  options?: { client?: PrismaClient | typeof defaultPrisma },
): Promise<RotateResult> {
  const client = options?.client ?? defaultPrisma;
  const oldHash = hashRefreshToken(oldToken);

  const record = await client.refreshToken.findUnique({ where: { tokenHash: oldHash } });
  if (!record) return { ok: false, reason: 'INVALID' };

  // 이미 revoked — 재사용 의심(탈취 감지). 호출자가 일괄 revoke 결정.
  if (record.revokedAt !== null) {
    return { ok: false, reason: 'REVOKED', userId: record.userId };
  }
  // 만료 — 단순 만료, 일괄 revoke 까지는 안 함 (정상 사용자가 30일 후 재로그인).
  if (record.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: 'EXPIRED' };
  }

  // 새 토큰 + 이전 revoke + 체이닝을 단일 트랜잭션 (race 시에도 일관).
  const newToken = randomBytes(TOKEN_BYTES).toString('hex');
  const newHash = hashRefreshToken(newToken);
  const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  const created = await client.$transaction(async (tx) => {
    const inserted = await tx.refreshToken.create({
      data: {
        userId: record.userId,
        tokenHash: newHash,
        expiresAt: newExpiresAt,
      },
    });
    await tx.refreshToken.update({
      where: { id: record.id },
      data: {
        revokedAt: new Date(),
        replacedById: inserted.id,
        lastUsedAt: new Date(),
      },
    });
    return inserted;
  });

  return { ok: true, userId: created.userId, token: newToken, expiresAt: newExpiresAt };
}

/** 단일 refresh 토큰 명시 revoke (logout 흐름). 존재하지 않으면 silent (이미 정리됨). */
export async function revokeRefreshToken(
  token: string,
  options?: { client?: PrismaClient | typeof defaultPrisma },
): Promise<void> {
  const client = options?.client ?? defaultPrisma;
  const tokenHash = hashRefreshToken(token);
  await client.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** 특정 user 의 모든 활성 refresh 토큰 일괄 revoke (탈취 감지 / 비밀번호 변경 등). */
export async function revokeAllForUser(
  userId: string,
  options?: { client?: PrismaClient | typeof defaultPrisma },
): Promise<number> {
  const client = options?.client ?? defaultPrisma;
  const result = await client.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}
