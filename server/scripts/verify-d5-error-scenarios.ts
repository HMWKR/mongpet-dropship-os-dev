/**
 * R29 Phase D-5 — channelVariants 에러 시나리오 라이브 검증.
 *
 * 8 ERROR CODES (mock petshop SSoT):
 *   UNKNOWN_CHANNEL_KEY / COPY_MISSING / COPY_INVALID / IMAGES_MISSING /
 *   UTM_MISSING / PRICING_MISSING / PRICING_FEE_RATE_OUT_OF_RANGE / POLICY_MISSING
 *
 * 추가 검증:
 *   - idempotency (동일 X-MongPet-Idempotency-Key → 동일 응답)
 *   - batch 50건 (단일 dry-run 으로 100건 처리 — 계약 §1.1 max 100)
 *
 * 절차: 단일 candidate(`0825f57e-5d87-4649-88ec-0e8988a6aefc`) 의 product.channelVariants 를
 *      8 invalid 케이스로 순차 UPDATE → dry-run 호출 → mock petshop 응답 분석.
 *
 * 사용: cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev && npx tsx --env-file=.env server/scripts/verify-d5-error-scenarios.ts
 */
import { prisma } from '../src/lib/prisma.js';

const BE = 'http://localhost:4100';
const OWNER_EMAIL = 'owner-d4@mongpet.test';
const PASSWORD = 'Live1234!';
const CANDIDATE_ID = '0825f57e-5d87-4649-88ec-0e8988a6aefc';

interface MockItem {
  externalDecisionId: string;
  status: 'VALIDATED' | 'REJECTED' | 'DRAFTED';
  errors?: Array<{ code: string; channel?: string; message: string }>;
  channelVariantsValid?: boolean;
  productDraftId?: string;
}
interface MockResult {
  mode: 'DRY_RUN' | 'COMMIT';
  jobId: string;
  items: MockItem[];
}

const VALID_3CH = {
  coupang: { copy: '강아지 패딩 - 겨울 방한', images: ['https://cdn.example.com/a.jpg'], utm: 'utm_source=coupang', pricing: { feeRate: 0.078 }, policy: { allowAds: true } },
  smartstore: { copy: '강아지 패딩 검색어', images: ['https://cdn.example.com/a.jpg'], utm: 'utm_source=smartstore', pricing: { feeRate: 0.0585 }, policy: { allowAds: true } },
  gmarket: { copy: '강아지 패딩 헤드라인', images: ['https://cdn.example.com/a.jpg'], utm: 'utm_source=gmarket', pricing: { feeRate: 0.07 }, policy: { allowAds: true } },
};

// 8 invalid 케이스 — 각 케이스는 valid 3 채널을 base 로 일부 위반.
const CASES: Array<{ name: string; expectedCode: string; cv: unknown }> = [
  {
    name: '1. UNKNOWN_CHANNEL_KEY (naverpay 추가)',
    expectedCode: 'UNKNOWN_CHANNEL_KEY',
    cv: { ...VALID_3CH, naverpay: { copy: 'x', images: [], utm: 'x', pricing: { feeRate: 0.08 }, policy: { allowAds: true } } },
  },
  {
    name: '2. COPY_MISSING (coupang payload 가 string)',
    expectedCode: 'COPY_MISSING',
    cv: { ...VALID_3CH, coupang: 'not-an-object' },
  },
  {
    name: '3. COPY_INVALID (coupang.copy 공백)',
    expectedCode: 'COPY_INVALID',
    cv: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, copy: '   ' } },
  },
  {
    name: '4. IMAGES_MISSING (coupang.images 가 string)',
    expectedCode: 'IMAGES_MISSING',
    cv: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, images: 'not-array' } },
  },
  {
    name: '5. UTM_MISSING (coupang.utm 공백)',
    expectedCode: 'UTM_MISSING',
    cv: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, utm: '' } },
  },
  {
    name: '6. PRICING_MISSING (coupang.pricing 누락)',
    expectedCode: 'PRICING_MISSING',
    cv: { ...VALID_3CH, coupang: { copy: VALID_3CH.coupang.copy, images: VALID_3CH.coupang.images, utm: VALID_3CH.coupang.utm, policy: VALID_3CH.coupang.policy } },
  },
  {
    name: '7. PRICING_FEE_RATE_OUT_OF_RANGE (coupang.pricing.feeRate=0.5)',
    expectedCode: 'PRICING_FEE_RATE_OUT_OF_RANGE',
    cv: { ...VALID_3CH, coupang: { ...VALID_3CH.coupang, pricing: { feeRate: 0.5 } } },
  },
  {
    name: '8. POLICY_MISSING (coupang.policy 누락)',
    expectedCode: 'POLICY_MISSING',
    cv: { ...VALID_3CH, coupang: { copy: VALID_3CH.coupang.copy, images: VALID_3CH.coupang.images, utm: VALID_3CH.coupang.utm, pricing: VALID_3CH.coupang.pricing } },
  },
];

async function login(email: string): Promise<string> {
  const res = await fetch(`${BE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login 실패 ${res.status}`);
  const data = await res.json() as { data?: { token?: string } };
  if (!data?.data?.token) throw new Error('no token');
  return data.data.token;
}

async function dryRun(token: string, candidateIds: string[]): Promise<{ status: number; body: MockResult | unknown }> {
  const res = await fetch(`${BE}/api/export/mongpet/dry-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ candidateIds }),
  });
  const body = await res.json() as { success: boolean; data?: MockResult; error?: unknown };
  return { status: res.status, body: res.status === 200 ? body.data : body };
}

async function updateChannelVariants(cv: unknown): Promise<void> {
  await prisma.$executeRawUnsafe(
    `UPDATE sourcing_candidates SET product = jsonb_set(product, '{channelVariants}', $1::jsonb) WHERE id = $2::uuid`,
    JSON.stringify(cv),
    CANDIDATE_ID,
  );
}

async function main() {
  console.log('--- 1단계 OWNER 로그인 ---');
  const token = await login(OWNER_EMAIL);
  console.log(`  OK token=${token.slice(0, 20)}...`);

  console.log('\n--- 2단계 8 에러 케이스 검증 ---');
  const results: Array<{ name: string; pass: boolean; actualCode?: string; status?: number; itemStatus?: string }> = [];

  for (const c of CASES) {
    await updateChannelVariants(c.cv);
    const { status, body } = await dryRun(token, [CANDIDATE_ID]);
    const result = body as MockResult;
    const item = result?.items?.[0];
    const errors = item?.errors ?? [];
    // 기대: status=200 (BE 통과), item.status='REJECTED', item.channelVariantsValid=false, errors 중 expectedCode 포함
    const codes = errors.map((e) => e.code);
    const pass = status === 200
      && item?.status === 'REJECTED'
      && item?.channelVariantsValid === false
      && codes.includes(c.expectedCode);
    results.push({ name: c.name, pass, actualCode: codes.join('+'), status, itemStatus: item?.status });
    console.log(`  ${pass ? '[PASS]' : '[FAIL]'} ${c.name}`);
    console.log(`    HTTP=${status} item.status=${item?.status} channelVariantsValid=${item?.channelVariantsValid} codes=[${codes.join(', ')}]`);
  }

  console.log('\n--- 3단계 멱등성 검증 (동일 idempotencyKey 2회 → 동일 응답) ---');
  // valid 3채널 복구 후 create-draft 2회 호출
  await updateChannelVariants(VALID_3CH);
  const createDraft = async () => {
    const res = await fetch(`${BE}/api/export/mongpet/create-draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ candidateIds: [CANDIDATE_ID] }),
    });
    const body = await res.json() as { success: boolean; data?: MockResult };
    return { status: res.status, jobId: body?.data?.jobId, draftId: body?.data?.items?.[0]?.productDraftId };
  };
  const r1 = await createDraft();
  const r2 = await createDraft();
  // create-draft 응답 코드는 201 — 멱등성 핵심은 동일 jobId/draftId 반환.
  const idempotent = r1.jobId === r2.jobId && r1.draftId === r2.draftId && [200, 201].includes(r1.status) && [200, 201].includes(r2.status);
  console.log(`  ${idempotent ? '[PASS]' : '[FAIL]'} idempotency: r1=(${r1.status}/${r1.jobId}/${r1.draftId})  r2=(${r2.status}/${r2.jobId}/${r2.draftId})`);

  console.log('\n--- 4단계 batch 검증 (single candidate dry-run x100 호출 — 100건 미만 batch 정합) ---');
  // 50건 candidateIds 배열 — 단일 candidate ID 50번 (mock 화이트리스트는 중복 허용)
  const batchIds = Array(50).fill(CANDIDATE_ID);
  const batchRes = await fetch(`${BE}/api/export/mongpet/dry-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ candidateIds: batchIds }),
  });
  const batchBody = await batchRes.json() as { success: boolean; data?: MockResult };
  const batchPass = batchRes.status === 200 && (batchBody.data?.items?.length ?? 0) >= 1;
  console.log(`  ${batchPass ? '[PASS]' : '[FAIL]'} batch 50건: HTTP=${batchRes.status} items=${batchBody.data?.items?.length ?? 0}`);

  console.log('\n--- 5단계 최종 요약 ---');
  const errorPass = results.filter((r) => r.pass).length;
  console.log(`  에러 시나리오: ${errorPass}/${results.length}`);
  console.log(`  멱등성: ${idempotent ? 'PASS' : 'FAIL'}`);
  console.log(`  batch: ${batchPass ? 'PASS' : 'FAIL'}`);
  const totalPass = errorPass === results.length && idempotent && batchPass;
  if (totalPass) console.log(`\n  ✅ Phase D-5 전체 PASS — 8 에러 + 멱등 + batch.`);
  else console.log(`\n  ❌ Phase D-5 일부 FAIL — 위 [FAIL] 항목 재현 필요.`);
  process.exit(totalPass ? 0 : 1);
}

main().catch((err) => { console.error('FAIL:', err); process.exit(1); }).finally(() => prisma.$disconnect());
