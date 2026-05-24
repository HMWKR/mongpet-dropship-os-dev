/**
 * 라우트 통합테스트용 앱 빌더 + JWT 토큰 헬퍼.
 *
 * 실서버와 동일한 buildServer() 구성(플러그인/parser/에러핸들러/전 라우트)을 그대로 쓴다 —
 * 테스트가 실제 가동 구성과 다른 인스턴스를 검증하는 drift 를 방지한다(listen 만 빠짐).
 * fastify.inject 로 in-process HTTP 호출 → 실 서버·실 포트 불필요.
 *
 * ⚠️ 이 모듈을 import 하기 전에, 각 테스트 파일에서 반드시 `vi.mock('../../lib/prisma.js', ...)` 가
 *    선언되어 있어야 한다(vi.mock 호이스팅). 그래야 라우트가 실 DB 가 아닌 mock prisma 를 쓴다.
 */
import type { FastifyInstance } from 'fastify';
import type { RoleType } from '@prisma/client';
import { buildServer } from '../../index.js';

export type TestRole = RoleType; // 'OWNER' | 'ADMIN' | 'OPERATOR' | 'VIEWER'

export interface TokenClaims {
  userId: string;
  workspaceId: string;
  role: TestRole;
}

/** buildServer() 로 테스트 앱 생성 (listen 안 함). afterEach 에서 app.close() 권장. */
export async function buildTestApp(): Promise<FastifyInstance> {
  return buildServer();
}

/**
 * 앱의 실제 jwt 데코레이터로 토큰 서명 — resolveJwtSecret 와 동일 secret 보장.
 * (별도 secret 하드코딩 시 검증과 서명이 어긋날 수 있어, 앱 인스턴스로 직접 sign.)
 */
export function signToken(app: FastifyInstance, claims: TokenClaims): string {
  return app.jwt.sign(claims);
}

/** Authorization 헤더 한 줄 생성 헬퍼. */
export function authHeader(app: FastifyInstance, claims: TokenClaims): { authorization: string } {
  return { authorization: `Bearer ${signToken(app, claims)}` };
}

// ─── 자주 쓰는 페르소나 (workspace A / B) ────────────────────────────────────
export const WS_A = '11111111-1111-1111-1111-111111111111';
export const WS_B = '22222222-2222-2222-2222-222222222222';

const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

/** workspace A 의 각 role 토큰 클레임. */
export const claimsA: Record<TestRole, TokenClaims> = {
  OWNER: { userId: USER_A, workspaceId: WS_A, role: 'OWNER' },
  ADMIN: { userId: USER_A, workspaceId: WS_A, role: 'ADMIN' },
  OPERATOR: { userId: USER_A, workspaceId: WS_A, role: 'OPERATOR' },
  VIEWER: { userId: USER_A, workspaceId: WS_A, role: 'VIEWER' },
};

/** workspace B 의 OWNER 토큰 클레임 (격리 테스트용). */
export const claimsB: TokenClaims = { userId: USER_B, workspaceId: WS_B, role: 'OWNER' };
