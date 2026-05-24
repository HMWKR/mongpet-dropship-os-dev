/**
 * 비밀번호 해싱 유틸 — Node crypto scrypt (네이티브 빌드 의존성 0, Windows 안전).
 *
 * 저장 형식: `scrypt$N$r$p$<saltHex>$<hashHex>`. 검증은 timingSafeEqual (타이밍 공격 방지).
 * bcrypt/argon2 네이티브 모듈 대신 표준 crypto 사용 — 장기적으로 빌드 안정성·이식성 우선.
 */
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

// scrypt 파라미터 (OWASP 권장 최소: N=2^15=32768, r=8, p=1). keylen 64.
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const SALT_BYTES = 16;
// scrypt 가드용 maxmem 배수 — 메모리 요구량(128·N·r)의 2배 여유.
// Node 기본 maxmem(32MiB)는 128·32768·8 = 32MiB와 같아 "approximately >" 가드에서
// throw(ERR_CRYPTO_INVALID_SCRYPT_PARAMS: memory limit exceeded) 되므로 명시 상향 필수.
const SCRYPT_MAXMEM_FACTOR = 2;

/** 주어진 N, r 에 대한 scrypt maxmem (= 128·N·r·factor). */
function scryptMaxmem(N: number, r: number): number {
  return 128 * N * r * SCRYPT_MAXMEM_FACTOR;
}

/** 평문 비밀번호 → 저장용 해시 문자열. */
export function hashPassword(plain: string): string {
  const salt = randomBytes(SALT_BYTES);
  const hash = scryptSync(plain, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: scryptMaxmem(SCRYPT_N, SCRYPT_R),
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** 평문 ↔ 저장 해시 검증. 형식 불일치/오류 시 false. */
export function verifyPassword(plain: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = scryptSync(plain, salt, expected.length, { N, r, p, maxmem: scryptMaxmem(N, r) });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
