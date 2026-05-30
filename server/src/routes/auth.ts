/**
 * Auth API (PRD §15 / 18 lock #8) — 운영자 로그인·세션·계정 생성.
 *
 * 토큰 모델 (audit Q5 (b) refresh token 도입 — 2026-05-23):
 *  - **Access token** (15분): JWT, `Authorization: Bearer` 헤더로 송신. 클라이언트 JS 접근(메모리 보관).
 *  - **Refresh token** (30일): random 32 bytes hex, **HttpOnly Secure SameSite=Strict 쿠키**로만 송신.
 *    클라이언트 JS 접근 불가(XSS 차단). DB 에는 sha256 해시만 저장(평문 미저장). 회전·재사용 탐지 적용.
 *
 * 라우트:
 *  - POST /login: 자격증명 검증 → access token + refresh cookie 발급.
 *  - POST /refresh (인증 불요): refresh cookie → 회전 → 새 access + 새 refresh cookie.
 *  - POST /logout (authenticate): 현재 refresh 토큰 명시 revoke + cookie clear.
 *  - GET  /me: 현재 인증 사용자 재조회.
 *  - POST /register: 부트스트랩(User 0명 → 첫 OWNER, 무인증) / 이후 OWNER·ADMIN만.
 *
 * 비밀번호 평문/해시·refresh 평문은 응답 body 에 절대 포함하지 않는다.
 */
import type { FastifyInstance } from 'fastify';
import type { RoleType } from '@prisma/client';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { prismaSystem as prisma } from '../lib/prisma.js';
import { sendSuccess, sendCreated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllForUser,
  REFRESH_TOKEN_TTL_MS,
} from '../lib/refresh-token.js';
import {
  accessCookieName,
  accessCookieOptions,
  refreshCookieName,
  refreshCookieOptions,
  clearAccessCookie,
  clearRefreshCookie,
} from '../lib/auth-cookies.js';

// Access token 만료 — 15분 (audit Q5 (b) — refresh token 분리로 단축).
// 짧을수록 탈취 윈도우↓. 기존 12h 단일 토큰 → 15m access + 30d refresh 회전 모델.
const ACCESS_TOKEN_TTL = '15m';

// Access cookie 만료(ms) — 15분 = ACCESS_TOKEN_TTL 과 정합.
// cookie 만료가 JWT exp 보다 길면 cookie 는 살아있는데 토큰은 만료된 무효 상태가 됨 → 그대로 정합 유지.
const ACCESS_COOKIE_TTL_MS = 15 * 60 * 1000;

// role 우선순위 — 활성 role 중 최고 권한 선택 (값이 작을수록 상위)
const ROLE_RANK: Record<RoleType, number> = {
  OWNER: 0,
  ADMIN: 1,
  OPERATOR: 2,
  VIEWER: 3,
};

/** 활성 role 목록에서 최고 권한 1개 선택. 없으면 VIEWER. */
function pickHighestRole(roles: { type: RoleType }[]): RoleType {
  if (roles.length === 0) return 'VIEWER';
  return roles.reduce<RoleType>(
    (best, r) => (ROLE_RANK[r.type] < ROLE_RANK[best] ? r.type : best),
    'VIEWER',
  );
}

/** name → kebab-case slug + 랜덤 suffix (Workspace.slug unique 보장). */
function buildWorkspaceSlug(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const suffix = randomBytes(4).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).max(100),
  workspaceName: z.string().min(1).max(200).optional(),
  role: z.enum(['OWNER', 'ADMIN', 'OPERATOR', 'VIEWER']).optional(),
});

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /login — 로그인(rate limit 10/min). 이메일 존재 여부 비노출(동일 401 메시지).
  //   응답: { token, user } — refresh token 은 응답 body 가 아니라 HttpOnly cookie 로만 전송.
  fastify.post(
    '/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send(fail('VALIDATION_ERROR', '이메일/비밀번호 형식이 올바르지 않습니다'));
      }
      const { email, password } = parsed.data;

      const user = await prisma.user.findUnique({
        where: { email },
        include: { roles: { where: { isActive: true } } },
      });

      // user 없음 / 비활성 / 비밀번호 불일치 — 모두 동일 401 (계정 존재 여부 비노출)
      const invalid = () =>
        reply.status(401).send(fail('INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다'));
      if (!user || !user.isActive) return invalid();
      if (!verifyPassword(password, user.passwordHash)) return invalid();

      const role = pickHighestRole(user.roles);
      const token = fastify.jwt.sign(
        { userId: user.id, workspaceId: user.workspaceId, role },
        { expiresIn: ACCESS_TOKEN_TTL },
      );

      // Refresh 발급 + HttpOnly cookie 설정 (응답 body 비포함).
      const { token: refreshToken, expiresAt } = await issueRefreshToken(user.id);
      reply.setCookie(refreshCookieName(), refreshToken, refreshCookieOptions(expiresAt));

      // 옵션 C Phase 1 — access token 도 HttpOnly cookie 발급(`cig_access`, 15m).
      // body.token 은 backwards-compat 일시 유지(Phase 2 FE 헤더 제거 PR 머지 전까지).
      const accessExpiresAt = new Date(Date.now() + ACCESS_COOKIE_TTL_MS);
      reply.setCookie(accessCookieName(), token, accessCookieOptions(accessExpiresAt));

      return sendSuccess(reply, {
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role,
          workspaceId: user.workspaceId,
        },
      });
    },
  );

  // POST /refresh — refresh cookie 검증 → 회전 → 새 access + 새 refresh cookie.
  //   인증 미들웨어 불요(refresh 자체가 자격증명). access token 만료 후 FE 가 자동 호출.
  //   회전 실패(만료/revoked):
  //     - REVOKED(이미 회전된 토큰 재사용 = 탈취 의심) → user 의 전체 refresh 일괄 revoke + 401
  //     - EXPIRED / INVALID → 401 + cookie clear (정상 사용자는 재로그인)
  fastify.post('/refresh', async (request, reply) => {
    const oldToken = request.cookies[refreshCookieName()];
    if (!oldToken) {
      return reply.status(401).send(fail('UNAUTHORIZED', 'refresh 토큰이 없습니다'));
    }

    const result = await rotateRefreshToken(oldToken);
    if (!result.ok) {
      // 탈취 의심: 이미 회전된 토큰의 재사용 → 해당 user 전체 revoke (보안 fail-safe).
      if (result.reason === 'REVOKED') {
        await revokeAllForUser(result.userId);
      }
      // refresh 실패 시 access cookie 도 함께 clear — FE 가 stale access 로 보호 라우트 호출 시
      // 401 → /login 으로 자연 흐름. access 만 살아있으면 회전 불가 + access TTL 다 될 때까지
      // 좀비 세션이 됨.
      clearRefreshCookie(reply);
      clearAccessCookie(reply);
      return reply.status(401).send(fail('UNAUTHORIZED', '세션이 만료되었습니다. 다시 로그인하세요'));
    }

    // 새 access 발급 — user 의 현재 정보로 role 재계산(권한 변경 즉시 반영).
    const user = await prisma.user.findUnique({
      where: { id: result.userId },
      include: { roles: { where: { isActive: true } } },
    });
    if (!user || !user.isActive) {
      // user 가 사라지거나 비활성 — 발급한 refresh 도 일괄 정리.
      await revokeAllForUser(result.userId);
      clearRefreshCookie(reply);
      clearAccessCookie(reply);
      return reply.status(401).send(fail('UNAUTHORIZED', '세션이 만료되었습니다. 다시 로그인하세요'));
    }

    const role = pickHighestRole(user.roles);
    const accessToken = fastify.jwt.sign(
      { userId: user.id, workspaceId: user.workspaceId, role },
      { expiresIn: ACCESS_TOKEN_TTL },
    );

    // 새 refresh cookie 설정 (회전).
    reply.setCookie(refreshCookieName(), result.token, refreshCookieOptions(result.expiresAt));

    // 옵션 C Phase 1 — access cookie 도 회전(새 access TTL=15m).
    const accessExpiresAt = new Date(Date.now() + ACCESS_COOKIE_TTL_MS);
    reply.setCookie(accessCookieName(), accessToken, accessCookieOptions(accessExpiresAt));

    return sendSuccess(reply, {
      token: accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role,
        workspaceId: user.workspaceId,
      },
    });
  });

  // POST /logout — 현재 refresh 명시 revoke + cookie clear.
  //   인증 미들웨어로 access token 도 확인(이중 검증) — refresh cookie 없어도 200 (멱등).
  fastify.post('/logout', { preHandler: authenticate }, async (request, reply) => {
    const oldToken = request.cookies[refreshCookieName()];
    if (oldToken) {
      await revokeRefreshToken(oldToken);
    }
    clearRefreshCookie(reply);
    // 옵션 C Phase 1 — access cookie 도 clear (FE 가 cookie-only 인 Phase 2 이후 즉시 로그아웃 보장).
    clearAccessCookie(reply);
    return sendSuccess(reply, { loggedOut: true });
  });

  // GET /me — 현재 인증 사용자 (토큰 기반 재조회).
  fastify.get('/me', { preHandler: authenticate }, async (request, reply) => {
    const auth = request.authUser!;
    const user = await prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user) return reply.status(404).send(fail('NOT_FOUND', '사용자를 찾을 수 없습니다'));
    return sendSuccess(reply, {
      id: user.id,
      email: user.email,
      name: user.name,
      role: auth.role,
      workspaceId: user.workspaceId,
    });
  });

  // POST /register — 부트스트랩(User 0명 → 첫 OWNER) / 이후 OWNER·ADMIN.
  // preHandler를 정적으로 걸면 부트스트랩 시 토큰이 없어 막히므로, 핸들러 내부에서
  // User 수를 먼저 확인해 분기한다(부트스트랩만 무인증 허용).
  fastify.post('/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', '입력값이 올바르지 않습니다(비밀번호 8자 이상)'));
    }
    const { email, password, name, workspaceName, role } = parsed.data;

    const userCount = await prisma.user.count();
    const isBootstrap = userCount === 0;

    let workspaceId: string;
    let assignedRole: RoleType;

    if (isBootstrap) {
      // 부트스트랩: 인증 없이 첫 OWNER + Workspace 생성.
      assignedRole = 'OWNER';
    } else {
      // 이후: authenticate + requireRole(OWNER, ADMIN) 수동 적용.
      await authenticate(request, reply);
      if (reply.sent) return reply;
      await requireRole('OWNER', 'ADMIN')(request, reply);
      if (reply.sent) return reply;
      assignedRole = role ?? 'OPERATOR';
    }

    // email 중복 사전 확인(409). DB unique 제약은 최종 방어선.
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return reply.status(409).send(fail('EMAIL_EXISTS', '이미 사용 중인 이메일입니다'));

    const passwordHash = hashPassword(password);

    let created: { id: string; email: string; name: string; workspaceId: string };
    if (isBootstrap) {
      created = await prisma.$transaction(async (tx) => {
        const workspace = await tx.workspace.create({
          data: {
            name: workspaceName ?? 'MongPet CIG OS',
            slug: buildWorkspaceSlug(workspaceName ?? 'MongPet CIG OS'),
          },
        });
        return tx.user.create({
          data: {
            workspaceId: workspace.id,
            email,
            name,
            passwordHash,
            roles: { create: { type: 'OWNER' } },
          },
          select: { id: true, email: true, name: true, workspaceId: true },
        });
      });
    } else {
      workspaceId = request.authUser!.workspaceId;
      created = await prisma.user.create({
        data: {
          workspaceId,
          email,
          name,
          passwordHash,
          roles: { create: { type: assignedRole } },
        },
        select: { id: true, email: true, name: true, workspaceId: true },
      });
    }

    return sendCreated(reply, {
      id: created.id,
      email: created.email,
      name: created.name,
      role: assignedRole,
      workspaceId: created.workspaceId,
    });
  });
}

// 외부(테스트)에서 cookie 이름 참조 필요 시 사용.
// 권장: 신규 코드는 `lib/auth-cookies.js` 에서 직접 import (본 re-export 는 backwards-compat).
export { REFRESH_TOKEN_TTL_MS };
export { accessCookieName, refreshCookieName } from '../lib/auth-cookies.js';
