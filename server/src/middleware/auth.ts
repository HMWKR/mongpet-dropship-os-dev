/**
 * 인증/RBAC 미들웨어 — CIG OS 운영자 (Owner/Admin/Operator/Viewer).
 *
 * JWT(@fastify/jwt) 검증 → request.authUser. requireRole 로 RBAC.
 * 소싱 승인·콘텐츠 승인·override 등 의사결정 행위는 인증 필수 (userId 위조 방지).
 * 로그인(JWT 발급)은 auth route(Turn 5)에서. 본 미들웨어는 검증 측.
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { RoleType } from '@prisma/client';
import { fail } from '../utils/response.js';
import { bindWorkspaceToAls } from '../lib/prisma-rls.js';

export interface JwtUser {
  userId: string;
  workspaceId: string;
  role: RoleType;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: JwtUser;
  }
}

/** JWT 검증 → request.authUser. 실패 시 401. */
export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    await request.jwtVerify();
    request.authUser = request.user as JwtUser;
    // RLS 키스톤 — authUser.workspaceId 를 ALS 에 바인딩(env off 시 no-op). 이후 rlsPrisma
    // 쿼리에 set_config('app.workspace_id') 자동 주입(prisma-rls.ts $extends). 미바인딩 시 앱 롤
    // 전 라우트 default-deny 이므로 본 호출이 통합 키스톤이다.
    bindWorkspaceToAls(request);
  } catch {
    return reply.status(401).send(fail('UNAUTHORIZED', '인증이 필요합니다'));
  }
}

/** RBAC — 지정 role 만 통과 (authenticate 이후 체인). */
export function requireRole(...roles: RoleType[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.authUser || !roles.includes(request.authUser.role)) {
      return reply.status(403).send(fail('FORBIDDEN', '이 작업에 필요한 권한이 없습니다'));
    }
  };
}
