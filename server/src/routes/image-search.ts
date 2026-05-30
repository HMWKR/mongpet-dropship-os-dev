/**
 * Image Magic Search API — R13-3 NEW-7 (2026-05-24, 이준혁).
 *
 * 운영자가 이미지 한 장 업로드/URL → 동일/유사 도매상품·광고·시장매치 검색.
 * 펫 의류 도매매↔오너클랜 cross-platform 동일 상품 매칭 + 광고 spy 매칭.
 *
 * **라우트 4종**:
 *   - POST /admin/image-search                       — 이미지 → 유사 결과 N개 (JSON imageUrl/candidateId, 운영자 일상)
 *   - POST /admin/image-search/upload                — multipart 파일 업로드 → 검색 (R15-2 이준혁, Dropzone 활성화)
 *   - POST /admin/image-search/index-candidate/:id   — 후보 1개의 모든 이미지를 임베딩 후 저장
 *   - POST /admin/image-search/index-all-candidates  — workspace 전수 인덱싱 (OWNER only, 배치)
 *
 * **보안 정책** (notification-rules.ts 와 동일 패턴):
 *   - 전 라우트 authenticate.
 *   - 일반 검색/단건 인덱싱/multipart upload: requireRole(OPERATOR_ROLES) — VIEWER 차단.
 *   - 전수 인덱싱: requireRole('OWNER') only — 비용/지연 큰 작업 보호.
 *   - SEC-01: 모든 prisma 호출에 workspace 스코프 (request.authUser!.workspaceId).
 *
 * **R15-2 — 500 회귀 해소 (이준혁, 2026-05-24)**:
 *   - W3 라이브 walk 발견: POST /api/admin/image-search 500 INTERNAL.
 *   - 가설: prisma DB connection / 테이블 미존재 / embedding JSONB 파싱 실패 가능 경로 미보호.
 *   - 해결: prisma fetch + service.search 호출을 try/catch 로 감싸 graceful degradation
 *           (DB 실패 → 빈 결과 반환 + warn 로그, 외부 fetch/계산 실패 → 500 안전 메시지).
 *   - 자기합리화 회피: "Mock 어댑터라 throw 안 함" 추정 차단 — prisma client 자체 connection
 *     실패는 어댑터와 무관. 모든 외부 의존 호출 fail-safe.
 *
 * **자기합리화 회피**: "pgvector 없으면 의미 없으니 P2" 차단. JSON Float[] 으로 출발 + Mock 완비.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  MockImageEmbeddingAdapter,
  MockImageSearchService,
  type EmbeddingRow,
} from '../lib/cv/mock.js';
import type { SearchInput, SearchResult } from '../lib/cv/types.js';
import { sanitizeSvgBuffer } from '../lib/security/svg-sanitize.js';

const OPERATOR_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// ─────────────────────────────────────────────────────────────────────────────
// Multipart upload 정책 (R15-2 — 이준혁)
// ─────────────────────────────────────────────────────────────────────────────

/** 최대 파일 크기 — FE Dropzone 정책 정합 (5MB). */
const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** 허용 MIME 4종 — FE 와 정합 (jpeg/png/webp/svg). gif 는 광고 spy 영역 의제 (별 PR). */
const UPLOAD_ALLOWED_MIME = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
]);

// ─────────────────────────────────────────────────────────────────────────────
// Zod 스키마
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /admin/image-search — 검색 입력.
 *
 * imageUrl XOR candidateId — 둘 중 하나는 필수.
 *   - imageUrl: 외부 URL (운영자 업로드 후 또는 직접 URL 입력)
 *   - candidateId: 기존 후보의 mainImageUrl 을 시드로 검색 (re-search)
 */
const searchBodySchema = z.object({
  imageUrl: z.string().url().max(1000).optional(),
  candidateId: z.string().uuid().optional(),
  topK: z.coerce.number().int().positive().max(100).default(10),
  threshold: z.coerce.number().min(0).max(1).default(0.7),
  scope: z.enum(['candidates', 'ads', 'market_matches', 'all']).default('all'),
});

/**
 * POST /admin/image-search/upload — multipart 필드 옵션 검증 (file 외 부가 옵션).
 *
 * busboy 가 form field 를 string 으로 넘기므로 z.coerce 사용.
 * file 자체는 별도 multipart stream — 본 스키마는 부가 옵션만.
 */
const uploadOptionsSchema = z.object({
  topK: z.coerce.number().int().positive().max(100).default(10),
  threshold: z.coerce.number().min(0).max(1).default(0.7),
  scope: z.enum(['candidates', 'ads', 'market_matches', 'all']).default('all'),
});

const indexCandidateParam = z.object({ id: z.string().uuid() });

// ─────────────────────────────────────────────────────────────────────────────
// 헬퍼 — Candidate JSONB 형상 (sourcing.ts 와 정합)
// ─────────────────────────────────────────────────────────────────────────────

interface CandidateProductImagesJson {
  title?: string;
  categoryPath?: string[];
  mainImageUrl?: string;
  imageUrls?: string[];
  images?: { mainImageUrl?: string; detailImageUrls?: string[] };
}

/** Candidate.product JSONB 에서 모든 이미지 URL 추출 (중복 제거). */
function extractImageUrls(product: unknown): string[] {
  const p = (product ?? {}) as CandidateProductImagesJson;
  const urls: string[] = [];
  if (p.mainImageUrl) urls.push(p.mainImageUrl);
  if (Array.isArray(p.imageUrls)) urls.push(...p.imageUrls.filter((u): u is string => typeof u === 'string'));
  if (p.images?.mainImageUrl) urls.push(p.images.mainImageUrl);
  if (Array.isArray(p.images?.detailImageUrls)) {
    urls.push(...p.images.detailImageUrls.filter((u): u is string => typeof u === 'string'));
  }
  // 중복 제거 + 빈 문자열 제거.
  return Array.from(new Set(urls.filter((u) => u && u.length > 0)));
}

/** Candidate.product JSONB 에서 categoryPath 추출. */
function extractCategoryPath(product: unknown): string[] | undefined {
  const p = (product ?? {}) as CandidateProductImagesJson;
  if (Array.isArray(p.categoryPath)) {
    return p.categoryPath.filter((c): c is string => typeof c === 'string');
  }
  return undefined;
}

/**
 * Prisma ImageEmbedding 행 → EmbeddingRow 변환 (in-memory cosine 입력).
 *
 * R15-2 (이준혁): 라우트 500 회귀 가드 — `embedding` JSONB 가 unknown 으로 들어와도
 *   Array.isArray + number 필터로 안전 변환. 차원 0 행은 자연스럽게 cosine 0 처리됨.
 */
function rowsToEmbeddingRows(rawRows: readonly unknown[]): EmbeddingRow[] {
  return rawRows.map((row) => {
    const r = row as {
      targetType?: string;
      targetId?: string;
      imageUrl?: string;
      embedding?: unknown;
    };
    const targetType =
      r.targetType === 'candidate' || r.targetType === 'external_ad' || r.targetType === 'market_match'
        ? r.targetType
        : 'candidate'; // fallback — DB 가 검증된 enum 이라 실 도달 X.
    const embedding = Array.isArray(r.embedding)
      ? r.embedding.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      : [];
    return {
      targetType,
      targetId: r.targetId ?? '',
      imageUrl: r.imageUrl ?? '',
      embedding,
    };
  });
}

/**
 * workspace 의 ImageEmbedding 안전 fetch — DB 실패는 fail-safe 빈 배열 + warn 로그.
 *
 * R15-2 (이준혁): 500 회귀 가드의 핵심 — prisma connection / 테이블 미존재 / 권한 실패가
 *   500 으로 새어나가지 않도록 호출자(라우트) 가 try/catch 책임을 맡지 않고 본 헬퍼가 흡수.
 *   운영자는 빈 결과 + UI 안내 ("아직 인덱싱 안 됨") 를 보게 됨 — 500 보다 정보 가치 큼.
 */
async function fetchEmbeddingsSafe(
  fastify: FastifyInstance,
  workspaceId: string,
  scope: 'candidates' | 'ads' | 'market_matches' | 'all',
): Promise<unknown[]> {
  const dbScopeFilter: { targetType?: string } = {};
  if (scope === 'candidates') dbScopeFilter.targetType = 'candidate';
  else if (scope === 'ads') dbScopeFilter.targetType = 'external_ad';
  else if (scope === 'market_matches') dbScopeFilter.targetType = 'market_match';
  // scope === 'all' → 필터 없음.

  try {
    return await prisma.imageEmbedding.findMany({
      where: { workspaceId, ...dbScopeFilter },
    });
  } catch (err) {
    // R15-2: P2021 (테이블 없음) / P1001 (connection) / 권한 실패 모두 흡수.
    // 운영자에게는 200 + 빈 결과로 응답 (인덱싱 사전 작업 필요 안내). 서버 로그에는 원본 에러.
    fastify.log.warn(
      { err, workspaceId, scope },
      'image-search: imageEmbedding.findMany 실패 (fail-safe 빈 결과 반환)',
    );
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 라우트 등록
// ─────────────────────────────────────────────────────────────────────────────

export async function imageSearchRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  /**
   * POST /admin/image-search — 이미지 → 유사 결과 검색.
   *
   * 흐름:
   *   1. body 검증 (imageUrl XOR candidateId 중 하나 필수).
   *   2. seed 이미지 URL 결정 (직접 imageUrl 또는 candidate.mainImageUrl).
   *   3. workspace 의 ImageEmbedding 전수 fetch (scope 필터 적용, fail-safe).
   *   4. MockImageSearchService 로 cosine + topK + threshold + 카테고리 보정.
   *   5. SearchResult[] 반환.
   *
   * R15-2 (이준혁): try/catch 로 service.search 호출 보호 (어댑터 throw → 500 안전 메시지).
   */
  fastify.post('/', { preHandler: requireRole(...OPERATOR_ROLES) }, async (request, reply) => {
    const b = searchBodySchema.safeParse(request.body);
    if (!b.success) {
      return reply.status(400).send(fail('VALIDATION_ERROR', 'image-search 입력 형식 오류'));
    }
    const { imageUrl, candidateId, topK, threshold, scope } = b.data;

    // imageUrl XOR candidateId — 둘 다 없으면 400.
    if (!imageUrl && !candidateId) {
      return reply
        .status(400)
        .send(fail('VALIDATION_ERROR', 'imageUrl 또는 candidateId 중 하나는 필수'));
    }

    const workspaceId = request.authUser!.workspaceId;

    // seed 이미지 + 카테고리 결정.
    let seedImageUrl: string;
    let seedCategory: string[] | undefined;

    if (imageUrl) {
      seedImageUrl = imageUrl;
      // 외부 URL — 카테고리 모름. 카테고리 보정 비활성.
      seedCategory = undefined;
    } else {
      // candidateId 모드 — workspace 검증 + mainImageUrl 추출.
      let candidate: { product: unknown } | null;
      try {
        candidate = await prisma.sourcingCandidate.findFirst({
          where: { id: candidateId!, run: { workspaceId } },
          select: { product: true },
        });
      } catch (err) {
        fastify.log.warn(
          { err, candidateId, workspaceId },
          'image-search: sourcingCandidate.findFirst 실패',
        );
        return reply
          .status(500)
          .send(fail('INTERNAL', '후보 조회 중 일시 오류가 발생했습니다'));
      }
      if (!candidate) {
        return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));
      }
      const urls = extractImageUrls(candidate.product);
      if (urls.length === 0) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '후보에 이미지가 없어 검색할 수 없습니다'));
      }
      seedImageUrl = urls[0]!;
      seedCategory = extractCategoryPath(candidate.product);
    }

    // workspace 의 ImageEmbedding fail-safe fetch (R15-2).
    const rawRows = await fetchEmbeddingsSafe(fastify, workspaceId, scope);
    const rows = rowsToEmbeddingRows(rawRows);

    // 어댑터 + 서비스 호출 — fail-safe try/catch (R15-2).
    try {
      const adapter = new MockImageEmbeddingAdapter();
      const service = new MockImageSearchService(adapter, rows, seedCategory);

      const input: SearchInput = {
        imageUrl: seedImageUrl,
        topK,
        threshold,
        scope,
      };
      const results = await service.search(input);
      return sendSuccess(reply, { results, seedImageUrl, count: results.length } as {
        results: SearchResult[];
        seedImageUrl: string;
        count: number;
      });
    } catch (err) {
      fastify.log.error({ err, workspaceId }, 'image-search: service.search 실패');
      return reply
        .status(500)
        .send(fail('INTERNAL', '이미지 검색 중 일시 오류가 발생했습니다'));
    }
  });

  /**
   * POST /admin/image-search/upload — multipart 파일 업로드 → 검색 (R15-2 이준혁).
   *
   * Dropzone (FE) 활성화 경로. 파일 크기/MIME 제한:
   *   - 최대 5MB (UPLOAD_MAX_BYTES, FE 정합).
   *   - 허용 MIME 4종: image/jpeg, image/png, image/webp, image/svg+xml.
   *   - 위 정책 위반 시 413 (크기) / 415 (MIME) — 운영자에게 명확한 재시도 가이드.
   *
   * 흐름:
   *   1. request.isMultipart() 검증 (415 if false).
   *   2. request.file() 으로 첫 파일 추출 (multiple 미지원 — 단일 시드 이미지).
   *   3. MIME + 크기 검증 → 415/413.
   *   4. Buffer → SHA-256 seedKey (mock 어댑터의 imageBuffer 경로) → cosine 검색.
   *   5. SearchResult[] 반환 (POST / 와 동일 형상).
   *
   * 자기합리화 회피: "FE 가 base64 로 URL 변환해서 보내면 되니 multipart 별도 PR" 차단.
   *   base64 8KB+ URI 는 BE z.string().url() 검증 통과해도 prisma JSONB 영속 무의미 +
   *   네트워크 비용 33% 증가. multipart 가 정공법.
   */
  fastify.post(
    '/upload',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      // 1. multipart 검증.
      if (!request.isMultipart()) {
        return reply
          .status(415)
          .send(
            fail(
              'UNSUPPORTED_MEDIA_TYPE',
              'multipart/form-data 가 아닙니다 (Content-Type 확인)',
            ),
          );
      }

      const workspaceId = request.authUser!.workspaceId;

      // 2. 첫 파일 추출. 부가 field (topK/threshold/scope) 는 file.fields 에서.
      let mp;
      try {
        mp = await request.file({ limits: { fileSize: UPLOAD_MAX_BYTES, files: 1 } });
      } catch (err) {
        fastify.log.warn({ err }, 'image-search/upload: request.file() 실패');
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '파일 파싱 실패 (multipart 형식 확인)'));
      }

      if (!mp) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '파일이 첨부되지 않았습니다 (필드명 권장: "file")'));
      }

      // 3. MIME 검증 — 허용 4종 외 415.
      if (!UPLOAD_ALLOWED_MIME.has(mp.mimetype)) {
        return reply
          .status(415)
          .send(
            fail(
              'UNSUPPORTED_MEDIA_TYPE',
              `허용되지 않은 형식입니다 (${mp.mimetype}). jpeg/png/webp/svg 만 가능`,
            ),
          );
      }

      // 4. 파일 Buffer 로 수집 — fileSize 초과 시 fastify-multipart 가 file truncated 표식.
      let buf: Buffer;
      try {
        buf = await mp.toBuffer();
      } catch (err) {
        fastify.log.warn({ err }, 'image-search/upload: toBuffer 실패');
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '파일 읽기 실패'));
      }

      // R15-2: busboy 의 file.truncated 가 true 면 fileSize 초과 — 413.
      // mp.file (stream) 의 truncated 속성 확인.
      const stream = mp.file as unknown as { truncated?: boolean };
      if (stream.truncated === true || buf.length > UPLOAD_MAX_BYTES) {
        return reply
          .status(413)
          .send(
            fail(
              'PAYLOAD_TOO_LARGE',
              `파일이 너무 큽니다 (${(buf.length / (1024 * 1024)).toFixed(2)}MB). 최대 5MB`,
            ),
          );
      }

      if (buf.length === 0) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', '빈 파일입니다'));
      }

      // ─── R16-4 (이준혁) SVG XSS sanitization ─────────────────────────────
      // image/svg+xml 은 XML 기반이라 script/foreignObject/event handler/javascript: URL 등
      // XSS 표면 다수. 본 가드는 *위협 검출 → 415 거부* 정책 (sanitize 결과를 신뢰 X).
      // 자기합리화 회피: "운영자 신뢰" 차단 — 도매처 SVG 가 1차 검증 없이 흘러올 위험.
      //
      // 거부 응답은 415 UNSUPPORTED_MEDIA_TYPE (사용자 명세 — "sanitize 실패 시 415").
      // 거부 사유는 응답 메시지에 sanitize.reasons 첫 번째 사유 노출 (운영자 재시도 가이드).
      if (mp.mimetype === 'image/svg+xml') {
        const scan = sanitizeSvgBuffer(buf);
        if (!scan.safe) {
          fastify.log.warn(
            { workspaceId, filename: mp.filename, reasons: scan.reasons },
            'image-search/upload: SVG XSS 위협 검출 → 415 거부',
          );
          return reply
            .status(415)
            .send(
              fail(
                'UNSUPPORTED_MEDIA_TYPE',
                `안전하지 않은 SVG 콘텐츠가 포함되어 거부되었습니다 (${scan.reasons[0]})`,
              ),
            );
        }
      }

      // 5. 부가 field 검증 — multipart fields 에서 추출 후 zod.
      const rawFields: Record<string, string | undefined> = {};
      for (const [name, entry] of Object.entries(mp.fields)) {
        if (!entry) continue;
        // fastify-multipart 가 field 는 MultipartValue 로, file 은 MultipartFile 로 반환.
        // 파일 필드는 type==='file' — 옵션 string 만 추출.
        if (Array.isArray(entry)) continue; // multiple 미지원
        if ((entry as { type?: string }).type === 'field') {
          const v = (entry as { value?: unknown }).value;
          if (typeof v === 'string') rawFields[name] = v;
        }
      }
      const opts = uploadOptionsSchema.safeParse(rawFields);
      if (!opts.success) {
        return reply
          .status(400)
          .send(fail('VALIDATION_ERROR', 'upload 옵션 형식 오류'));
      }
      const { topK, threshold, scope } = opts.data;

      // 6. workspace embeddings fail-safe fetch.
      const rawRows = await fetchEmbeddingsSafe(fastify, workspaceId, scope);
      const rows = rowsToEmbeddingRows(rawRows);

      // 7. 어댑터 + 서비스 호출 — imageBuffer 경로 (mock 은 buffer sha256 을 seedKey 로).
      try {
        const adapter = new MockImageEmbeddingAdapter();
        const service = new MockImageSearchService(adapter, rows, undefined);

        const input: SearchInput = {
          imageBuffer: buf,
          topK,
          threshold,
          scope,
        };
        const results = await service.search(input);
        return sendSuccess(reply, {
          results,
          uploadedFilename: mp.filename,
          uploadedMime: mp.mimetype,
          uploadedSize: buf.length,
          count: results.length,
        } as {
          results: SearchResult[];
          uploadedFilename: string;
          uploadedMime: string;
          uploadedSize: number;
          count: number;
        });
      } catch (err) {
        fastify.log.error({ err, workspaceId }, 'image-search/upload: service.search 실패');
        return reply
          .status(500)
          .send(fail('INTERNAL', '이미지 검색 중 일시 오류가 발생했습니다'));
      }
    },
  );

  /**
   * POST /admin/image-search/index-candidate/:id — 후보의 모든 이미지 임베딩 후 저장.
   *
   * 흐름:
   *   1. workspace 검증 + Candidate fetch.
   *   2. product JSONB 에서 이미지 URL 전수 추출.
   *   3. 각 URL 임베딩 (mock 어댑터).
   *   4. upsert (target_type='candidate', target_id, image_url) — 멱등성.
   *   5. 저장 count 반환.
   */
  fastify.post(
    '/index-candidate/:id',
    { preHandler: requireRole(...OPERATOR_ROLES) },
    async (request, reply) => {
      const p = indexCandidateParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

      const candidate = await prisma.sourcingCandidate.findFirst({
        where: { id: p.data.id, run: { workspaceId: request.authUser!.workspaceId } },
        select: { id: true, product: true },
      });
      if (!candidate) return reply.status(404).send(fail('NOT_FOUND', '후보를 찾을 수 없습니다'));

      const urls = extractImageUrls(candidate.product);
      if (urls.length === 0) {
        return sendCreated(reply, { indexed: 0, candidateId: candidate.id });
      }

      const adapter = new MockImageEmbeddingAdapter();
      const vectors = await adapter.embedBatch(urls);
      const workspaceId = request.authUser!.workspaceId;

      // 멱등 upsert — 동일 (targetType, targetId, imageUrl) 재실행 안전.
      let indexed = 0;
      for (let i = 0; i < urls.length; i += 1) {
        const url = urls[i]!;
        const vec = vectors[i]!;
        await prisma.imageEmbedding.upsert({
          where: {
            targetType_targetId_imageUrl: {
              targetType: 'candidate',
              targetId: candidate.id,
              imageUrl: url,
            },
          },
          create: {
            workspaceId,
            targetType: 'candidate',
            targetId: candidate.id,
            imageUrl: url,
            embedding: vec as unknown as Prisma.InputJsonValue,
            model: adapter.model,
          },
          update: {
            embedding: vec as unknown as Prisma.InputJsonValue,
            model: adapter.model,
          },
        });
        indexed += 1;
      }

      return sendCreated(reply, { indexed, candidateId: candidate.id });
    },
  );

  /**
   * POST /admin/image-search/index-all-candidates — workspace 전수 인덱싱 (OWNER only).
   *
   * 비용/지연 큰 작업 — 백그라운드 batch 권장 (실 환경은 BullMQ 워커 분리 의제, 별 PR).
   * 본 PR 은 동기 처리 — 후보 수 < 1,000 까지는 수십 초 내 완료 가능 (mock 어댑터 빠름).
   *
   * 자기합리화 회피: "백그라운드 큐 없으니 P2" 차단. 동기로 출발 + 응답에 indexed/skipped 명시.
   */
  fastify.post(
    '/index-all-candidates',
    { preHandler: requireRole('OWNER') },
    async (request, reply) => {
      const workspaceId = request.authUser!.workspaceId;

      // workspace 전 후보 조회 (이미지가 있는 것만 필요 — 후처리로 필터).
      const candidates = await prisma.sourcingCandidate.findMany({
        where: { run: { workspaceId } },
        select: { id: true, product: true },
      });

      const adapter = new MockImageEmbeddingAdapter();
      let totalIndexed = 0;
      let candidatesProcessed = 0;
      let candidatesSkipped = 0;

      for (const candidate of candidates) {
        const urls = extractImageUrls(candidate.product);
        if (urls.length === 0) {
          candidatesSkipped += 1;
          continue;
        }
        const vectors = await adapter.embedBatch(urls);
        for (let i = 0; i < urls.length; i += 1) {
          await prisma.imageEmbedding.upsert({
            where: {
              targetType_targetId_imageUrl: {
                targetType: 'candidate',
                targetId: candidate.id,
                imageUrl: urls[i]!,
              },
            },
            create: {
              workspaceId,
              targetType: 'candidate',
              targetId: candidate.id,
              imageUrl: urls[i]!,
              embedding: vectors[i] as unknown as Prisma.InputJsonValue,
              model: adapter.model,
            },
            update: {
              embedding: vectors[i] as unknown as Prisma.InputJsonValue,
              model: adapter.model,
            },
          });
          totalIndexed += 1;
        }
        candidatesProcessed += 1;
      }

      return sendCreated(reply, {
        totalIndexed,
        candidatesProcessed,
        candidatesSkipped,
        model: adapter.model,
      });
    },
  );
}
