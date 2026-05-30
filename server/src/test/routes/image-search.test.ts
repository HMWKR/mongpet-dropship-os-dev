/**
 * Image Magic Search 라우트 통합테스트 — R13-3 NEW-7 (이준혁).
 *
 * 검증 범위:
 *   R13-3 기존 6 케이스:
 *     1. POST / — imageUrl 검색 (200, SEC-01 workspace 스코프)
 *     2. POST / — candidateId 모드 (workspace 외 후보 → 404)
 *     3. POST / — 입력 누락 (imageUrl/candidateId 둘 다 없음 → 400)
 *     4. POST /index-candidate/:id — 후보 인덱싱 (upsert N장)
 *     5. POST /index-all-candidates — OWNER only (OPERATOR → 403)
 *     6. 무인증 → 401
 *
 *   R15-2 신규 (500 회귀 가드 + multipart):
 *     7. POST / — prisma.imageEmbedding.findMany throw → 200 + 빈 결과 (fail-safe)
 *     8. POST /upload — multipart 단일 파일 jpeg → 200 + 결과 형상
 *     9. POST /upload — 파일 미첨부 → 400
 *    10. POST /upload — non-multipart JSON 요청 → 415
 *    11. POST /upload — MIME 비허용 (text/plain) → 415
 *    12. POST /upload — VIEWER → 403
 *    13. POST /upload — 무인증 → 401
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

const { prismaMock } = await vi.hoisted(async () => {
  const { createPrismaMock } = await import('../helpers/prisma-mock.js');
  return { prismaMock: createPrismaMock() };
});
vi.mock('../../lib/prisma.js', () => ({
  prisma: prismaMock,
  prismaSystem: prismaMock,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

import { buildTestApp, claimsA, claimsB, authHeader, WS_A } from '../helpers/build-app.js';

let app: FastifyInstance;
beforeEach(async () => {
  vi.clearAllMocks();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});

const CANDIDATE_ID = '99999999-9999-9999-9999-999999999999';
const BASE = '/api/admin/image-search';

describe('POST /api/admin/image-search — 이미지 검색', () => {
  it('imageUrl 입력 — 200 + workspace 스코프 호출', async () => {
    // workspace 의 임베딩 0건 (검색 결과 빈 배열).
    prismaMock.imageEmbedding.findMany.mockResolvedValue([]);

    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        imageUrl: 'https://example.test/pet-padding.jpg',
        topK: 5,
        threshold: 0.5,
        scope: 'all',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.imageEmbedding.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: WS_A }),
      }),
    );
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.results).toEqual([]);
    expect(body.data.seedImageUrl).toBe('https://example.test/pet-padding.jpg');
  });

  it('candidateId 모드 — 타 workspace 후보 → 404 (SEC-01)', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue(null);

    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsB), // workspace B 가 workspace A 후보 검색 시도
      payload: { candidateId: CANDIDATE_ID, topK: 10 },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    // findFirst 가 workspace 스코프로 호출되었음을 확인.
    const callArg = prismaMock.sourcingCandidate.findFirst.mock.calls[0]![0] as {
      where: { run: { workspaceId: string } };
    };
    expect(callArg.where.run.workspaceId).toBe(claimsB.workspaceId);
  });

  it('imageUrl/candidateId 둘 다 누락 → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { topK: 10 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('VIEWER → 403 (쓰기 권한 없음)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.VIEWER),
      payload: { imageUrl: 'https://example.test/x.jpg' },
    });
    expect(res.statusCode).toBe(403);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// R15-2 — 500 회귀 가드 (이준혁, 2026-05-24)
// ───────────────────────────────────────────────────────────────────────────

describe('POST /api/admin/image-search — R15-2 500 회귀 가드', () => {
  it('prisma.imageEmbedding.findMany throw → 200 + 빈 결과 (fail-safe)', async () => {
    // W3 라이브 walk 시나리오 재현 — DB connection / 테이블 미존재 / 권한 실패.
    // 이전(R13-3) 코드는 try/catch 없어 throw 가 errorHandler 까지 도달 → 500.
    // R15-2: fetchEmbeddingsSafe 가 warn 로그 + 빈 배열 fail-safe.
    prismaMock.imageEmbedding.findMany.mockRejectedValue(
      new Error('P2021: relation "public.image_embeddings" does not exist'),
    );

    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: {
        imageUrl: 'https://example.com/test.png',
        topK: 3,
        threshold: 0.7,
        scope: 'all',
      },
    });
    // R15-2 핵심 단언 — 500 이 아닌 200 + 빈 결과.
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.results).toEqual([]);
    expect(body.data.count).toBe(0);
    expect(body.data.seedImageUrl).toBe('https://example.com/test.png');
  });

  it('candidateId 모드 — sourcingCandidate.findFirst throw → 500 (fail-safe 안전 메시지)', async () => {
    // candidateId 분기는 후보가 *필수* 라 빈 결과 fail-safe 가 의미 없음.
    // 500 응답하되 일반화 메시지로 (스택/DB 구조 노출 0).
    prismaMock.sourcingCandidate.findFirst.mockRejectedValue(
      new Error('connection terminated'),
    );

    const res = await app.inject({
      method: 'POST',
      url: BASE,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { candidateId: CANDIDATE_ID, topK: 10 },
    });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    expect(res.json().error.message).toContain('일시 오류');
  });
});

describe('POST /api/admin/image-search/index-candidate/:id — 단건 인덱싱', () => {
  it('후보 이미지 3장 → upsert 3회 호출 + indexed=3', async () => {
    prismaMock.sourcingCandidate.findFirst.mockResolvedValue({
      id: CANDIDATE_ID,
      product: {
        title: '강아지 패딩',
        categoryPath: ['DOG', 'APPAREL', 'PADDING'],
        mainImageUrl: 'https://example.test/p1.jpg',
        imageUrls: ['https://example.test/p1.jpg', 'https://example.test/p2.jpg', 'https://example.test/p3.jpg'],
      },
    });
    prismaMock.imageEmbedding.upsert.mockResolvedValue({ id: 'emb-x' });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/index-candidate/${CANDIDATE_ID}`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.indexed).toBe(3);
    expect(body.data.candidateId).toBe(CANDIDATE_ID);
    expect(prismaMock.imageEmbedding.upsert).toHaveBeenCalledTimes(3);
  });
});

describe('POST /api/admin/image-search/index-all-candidates — 전수 인덱싱', () => {
  it('OPERATOR → 403 (OWNER only)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/index-all-candidates`,
      headers: authHeader(app, claimsA.OPERATOR),
    });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.sourcingCandidate.findMany).not.toHaveBeenCalled();
  });

  it('OWNER + 후보 2개 (이미지 2/0장) → indexed=2, processed=1, skipped=1', async () => {
    prismaMock.sourcingCandidate.findMany.mockResolvedValue([
      {
        id: 'cand-1',
        product: {
          mainImageUrl: 'https://example.test/c1-main.jpg',
          imageUrls: ['https://example.test/c1-main.jpg', 'https://example.test/c1-2.jpg'],
        },
      },
      // 이미지 없음 — skipped.
      { id: 'cand-2', product: { title: '이미지 없는 후보' } },
    ]);
    prismaMock.imageEmbedding.upsert.mockResolvedValue({ id: 'emb-x' });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/index-all-candidates`,
      headers: authHeader(app, claimsA.OWNER),
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.data.totalIndexed).toBe(2);
    expect(body.data.candidatesProcessed).toBe(1);
    expect(body.data.candidatesSkipped).toBe(1);
    expect(body.data.model).toBe('mock');
  });
});

describe('인증 가드', () => {
  it('무인증 POST / → 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: BASE,
      payload: { imageUrl: 'https://example.test/x.jpg' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ───────────────────────────────────────────────────────────────────────────
// R15-2 — POST /upload multipart 검증 (이준혁, 2026-05-24)
// ───────────────────────────────────────────────────────────────────────────

/**
 * multipart/form-data 본문을 수동 빌드 — fastify.inject 가 Node Buffer body 를 그대로 전달.
 * boundary 는 ASCII 안전. 파일은 Buffer 그대로 + filename/Content-Type 헤더 명시.
 *
 * 부가 field (topK/threshold/scope) 는 file 파트 뒤에 별도 part 로.
 */
function buildMultipartBody(opts: {
  filename: string;
  mimeType: string;
  fileBuffer: Buffer;
  fields?: Record<string, string>;
}): { body: Buffer; contentType: string } {
  const boundary = `----TestBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;
  const CRLF = '\r\n';
  const parts: Buffer[] = [];

  // 파일 파트.
  parts.push(
    Buffer.from(
      `--${boundary}${CRLF}` +
        `Content-Disposition: form-data; name="file"; filename="${opts.filename}"${CRLF}` +
        `Content-Type: ${opts.mimeType}${CRLF}${CRLF}`,
    ),
    opts.fileBuffer,
    Buffer.from(CRLF),
  );

  // field 파트.
  for (const [name, value] of Object.entries(opts.fields ?? {})) {
    parts.push(
      Buffer.from(
        `--${boundary}${CRLF}` +
          `Content-Disposition: form-data; name="${name}"${CRLF}${CRLF}` +
          value +
          CRLF,
      ),
    );
  }

  // 종료.
  parts.push(Buffer.from(`--${boundary}--${CRLF}`));

  return {
    body: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('POST /api/admin/image-search/upload — R15-2 multipart 업로드', () => {
  it('단일 jpeg 파일 + scope=all → 200 + 결과 형상', async () => {
    prismaMock.imageEmbedding.findMany.mockResolvedValue([]);

    // 작은 더미 jpeg (10 바이트, mime 만 검증).
    const dummy = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const { body, contentType } = buildMultipartBody({
      filename: 'pet.jpg',
      mimeType: 'image/jpeg',
      fileBuffer: dummy,
      fields: { topK: '5', threshold: '0.6', scope: 'all' },
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.uploadedFilename).toBe('pet.jpg');
    expect(json.data.uploadedMime).toBe('image/jpeg');
    expect(json.data.uploadedSize).toBe(dummy.length);
    expect(Array.isArray(json.data.results)).toBe(true);
    expect(json.data.count).toBe(0);
    // SEC-01 workspace 스코프 호출 확인.
    expect(prismaMock.imageEmbedding.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: WS_A }),
      }),
    );
  });

  it('non-multipart JSON 요청 → 415', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: authHeader(app, claimsA.OPERATOR),
      payload: { imageUrl: 'https://example.test/x.jpg' },
    });
    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('비허용 MIME (text/plain) → 415', async () => {
    const { body, contentType } = buildMultipartBody({
      filename: 'note.txt',
      mimeType: 'text/plain',
      fileBuffer: Buffer.from('hello world'),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });
    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('VIEWER → 403', async () => {
    const { body, contentType } = buildMultipartBody({
      filename: 'pet.png',
      mimeType: 'image/png',
      fileBuffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.VIEWER),
        'content-type': contentType,
      },
      payload: body,
    });
    expect(res.statusCode).toBe(403);
  });

  it('무인증 → 401', async () => {
    const { body, contentType } = buildMultipartBody({
      filename: 'pet.png',
      mimeType: 'image/png',
      fileBuffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: { 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('webp 허용 + DB throw 도 fail-safe (200)', async () => {
    // R15-2 핵심: multipart upload 경로도 prisma fail-safe 가 작동해야 500 회귀 방지.
    prismaMock.imageEmbedding.findMany.mockRejectedValue(new Error('DB connection lost'));

    const dummy = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 '); // 더미 webp 헤더
    const { body, contentType } = buildMultipartBody({
      filename: 'photo.webp',
      mimeType: 'image/webp',
      fileBuffer: dummy,
      fields: { scope: 'candidates' },
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.uploadedMime).toBe('image/webp');
    expect(json.data.results).toEqual([]);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// R16-4 — SVG XSS sanitization 통합 (이준혁, 2026-05-24)
// ───────────────────────────────────────────────────────────────────────────

describe('POST /api/admin/image-search/upload — R16-4 SVG XSS sanitization', () => {
  it('정상 SVG → 200 + 검색 정상 수행', async () => {
    prismaMock.imageEmbedding.findMany.mockResolvedValue([]);

    const safeSvg = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="10" y="10" width="80" height="80" fill="#ff0000"/></svg>`;
    const { body, contentType } = buildMultipartBody({
      filename: 'safe.svg',
      mimeType: 'image/svg+xml',
      fileBuffer: Buffer.from(safeSvg, 'utf-8'),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.success).toBe(true);
    expect(json.data.uploadedMime).toBe('image/svg+xml');
  });

  it('악성 SVG (script 태그) → 415 UNSUPPORTED_MEDIA_TYPE + 사유 노출', async () => {
    const evilSvg = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert('XSS')</script><rect width="100" height="100"/></svg>`;
    const { body, contentType } = buildMultipartBody({
      filename: 'evil-script.svg',
      mimeType: 'image/svg+xml',
      fileBuffer: Buffer.from(evilSvg, 'utf-8'),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(415);
    const json = res.json();
    expect(json.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(json.error.message).toContain('script');
    // 검색 호출 안 됨 — sanitize 단계에서 차단.
    expect(prismaMock.imageEmbedding.findMany).not.toHaveBeenCalled();
  });

  it('악성 SVG (onclick 이벤트 핸들러) → 415 거부', async () => {
    const evilSvg = `<svg xmlns="http://www.w3.org/2000/svg"><rect onclick="document.cookie='stolen'" width="100" height="100"/></svg>`;
    const { body, contentType } = buildMultipartBody({
      filename: 'evil-onclick.svg',
      mimeType: 'image/svg+xml',
      fileBuffer: Buffer.from(evilSvg, 'utf-8'),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('악성 SVG (foreignObject + javascript: URL) → 415 거부', async () => {
    const evilSvg = `<svg xmlns="http://www.w3.org/2000/svg">
      <foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><iframe src="evil.com"/></body></foreignObject>
      <a xlink:href="javascript:alert(1)"><rect/></a>
    </svg>`;
    const { body, contentType } = buildMultipartBody({
      filename: 'evil-foreign.svg',
      mimeType: 'image/svg+xml',
      fileBuffer: Buffer.from(evilSvg, 'utf-8'),
    });

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/upload`,
      headers: {
        ...authHeader(app, claimsA.OPERATOR),
        'content-type': contentType,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(415);
    const json = res.json();
    expect(json.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    // 첫 reason 이 foreignObject 또는 javascript 둘 중 하나일 수 있으나 어쨌든 검출.
    expect(json.error.message).toMatch(/foreignObject|javascript|이벤트/);
  });
});
