/**
 * 클라이언트 role 권한 판정 헬퍼.
 *
 * 옵션 C Phase 2 (2026-05-23, 이서현):
 *  - 인증 토큰은 HttpOnly cookie `cig_access` (BE auth-cookies.ts SSoT). JS 접근 0.
 *  - 기존 getToken/setToken/clearToken (localStorage cig_token) 헬퍼 제거 — cookie SSoT 로 표류 방지.
 *  - 인증 여부 판정은 useMe 결과 (200=인증, 401=미인증) 로만 수행.
 */
import type { UserRole } from '@/types';

// role 우선순위 (값이 작을수록 상위) — BE auth.ts ROLE_RANK 정합.
const ROLE_RANK: Record<UserRole, number> = {
  OWNER: 0,
  ADMIN: 1,
  OPERATOR: 2,
  VIEWER: 3,
};

/** role 이 allowed 중 하나인지. */
export function hasRole(role: UserRole | undefined, allowed: UserRole[]): boolean {
  if (!role) return false;
  return allowed.includes(role);
}

/** 소싱 후보 결정(approve/hold/reject/watchlist) 권한 — OWNER/ADMIN/OPERATOR. */
export function canDecideCandidate(role: UserRole | undefined): boolean {
  return hasRole(role, ['OWNER', 'ADMIN', 'OPERATOR']);
}

/** 콘텐츠 승인(approve/reject/request-revision) 권한 — OWNER/ADMIN. */
export function canApproveCreative(role: UserRole | undefined): boolean {
  return hasRole(role, ['OWNER', 'ADMIN']);
}

/** Operator 이상(생성·실행·발행) 권한 — OWNER/ADMIN/OPERATOR. */
export function canOperate(role: UserRole | undefined): boolean {
  return hasRole(role, ['OWNER', 'ADMIN', 'OPERATOR']);
}

/** role 비교 — a 가 b 이상 권한인지 (a 의 rank <= b 의 rank). */
export function isRoleAtLeast(role: UserRole | undefined, min: UserRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] <= ROLE_RANK[min];
}
