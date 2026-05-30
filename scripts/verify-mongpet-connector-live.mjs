/**
 * MongPet Connector 라이브 검증 (1회성) — 2026-05-25 사장 mongpet_TOKEN 발급 후 라이브 검증
 *
 * .env 로드 → connector 코드 사용 (raw 값 Claude 직접 참조 0) → /api/admin/import/schema 호출
 * → 200 PASS 시 HMAC 6단계 인증 정합 검증 완료
 *
 * 사용:
 *   node scripts/verify-mongpet-connector-live.mjs
 */
// Node 20+ --env-file=.env 플래그 사용 (dotenv 의존성 불요)
import crypto from 'node:crypto';

const baseUrl = process.env.MONGPET_BASE_URL;
const sourceCode = process.env.MONGPET_SOURCE_CODE;
const bearerToken = process.env.MONGPET_TOKEN;
const hmacSecret = process.env.MONGPET_HMAC_SECRET;
const schemaVersion = process.env.MONGPET_SCHEMA_VERSION || '2026-06-15';

if (!baseUrl || !sourceCode || !bearerToken || !hmacSecret) {
  console.error('❌ env 누락 — MONGPET_BASE_URL / SOURCE_CODE / TOKEN / HMAC_SECRET 필요');
  process.exit(1);
}

const timestamp = Math.floor(Date.now() / 1000).toString();
const method = 'GET';
const path = '/api/admin/import/schema';
const rawBody = '';
const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
const canonical = `${timestamp}.${method}.${path}.${bodyHash}`;
const signature = crypto.createHmac('sha256', hmacSecret).update(canonical).digest('hex');

console.log('── 라이브 호출 ──');
console.log('  URL:    ', `${baseUrl}${path}`);
console.log('  Source: ', sourceCode);
console.log('  Schema: ', schemaVersion);
console.log('  TS:     ', timestamp);
console.log('  Token:  ', bearerToken.substring(0, 12) + '...' + bearerToken.slice(-4));
console.log('  Sig:    ', signature.substring(0, 12) + '...' + signature.slice(-4));
console.log('');

const res = await fetch(`${baseUrl}${path}`, {
  method,
  headers: {
    Authorization: `Bearer ${bearerToken}`,
    'X-MongPet-Source': sourceCode,
    'X-MongPet-Schema-Version': schemaVersion,
    'X-MongPet-Timestamp': timestamp,
    'X-MongPet-Signature': signature,
  },
});

console.log('── 응답 ──');
console.log('  HTTP:   ', res.status);
const json = await res.json().catch(() => null);
if (json) {
  if (json.success) {
    console.log('  ✅ success: true');
    console.log('  schemaVersion:    ', json.data?.schemaVersion);
    console.log('  supportedVersions:', JSON.stringify(json.data?.supportedVersions));
  } else {
    console.log('  ❌ error:', JSON.stringify(json.error || json, null, 2));
  }
} else {
  console.log('  (JSON parse 실패)');
}

process.exit(res.status === 200 && json?.success ? 0 : 1);
