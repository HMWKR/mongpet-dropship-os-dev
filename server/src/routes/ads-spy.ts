/**
 * Ads Spy 라우트 — 외부 광고 spy + 영감 매핑 (R13-2 NEW-3, 김태훈, 2026-05-24).
 *
 * **gap-analysis-r12 §3 NEW-3** — Dropispy/Minea/Ecomhunt 벤치마크 → MongPet 자체 광고 spy 큐.
 *
 * 라우트 3종:
 *   1. GET  /admin/ads-spy?source=&newOnly=&keyword=&category=&page=&limit=
 *      — 광고 목록 (페이지네이션, OPERATOR 이상)
 *   2. POST /admin/ads-spy/sync
 *      — 어댑터 호출하여 ExternalAdSnapshot 갱신 (APPROVER 전용, AI Score 자동 계산)
 *   3. POST /admin/ads-spy/:id/inspire
 *      — body { targetType, targetId, reason?, similarity? } → AdInspiration 생성 (OPERATOR 이상)
 *
 * 보안 정책:
 *   - 전 라우트 authenticate.
 *   - GET 큐 조회 : OPERATOR 이상 (일상 영감 탐색).
 *   - POST sync   : APPROVER 전용 (외부 API 호출 + 비용 발생 행위 — 운영 등급 분리).
 *   - POST inspire: OPERATOR 이상 (영감 매핑은 일상 콘텐츠 기획 작업).
 *   - SEC-01     : 모든 조회·갱신은 호출자 workspace 한정.
 *
 * sync 동작:
 *   - 현 단계는 MockAdsSpyAdapter 만 동작 (Dropispy/Minea 는 빈 배열 stub).
 *   - upsert by (source, externalAdId) — 동일 광고 갱신 멱등성.
 *   - 각 광고에 calculateAiScore() 자동 적용 → aiScore 컬럼 영속.
 *
 * 인사이트 (`docs/domain-knowledge/ai-insights.md`):
 *   - 어댑터 인터페이스 SSoT 재사용 (trends/competition 정합).
 *   - velocity DESC 정렬 + new-entry 30% mock 분포.
 *   - AI Score 가중치 100점 합 — 단위 테스트 강제.
 */
import type { FastifyInstance } from 'fastify';
import type { AdSource, Prisma } from '@prisma/client';
import { z } from 'zod';
import { rlsPrisma as prisma } from '../lib/prisma-rls.js';
import { sendSuccess, sendCreated, sendPaginated, fail } from '../utils/response.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { MockAdsSpyAdapter } from '../lib/ads-spy/mock.js';
import { calculateAiScore } from '../lib/ads-spy/score.js';
import type { AdsSpyAdapter } from '../lib/ads-spy/types.js';

const APPROVER_ROLES = ['OWNER', 'ADMIN'] as const;
const VIEWER_ROLES = ['OWNER', 'ADMIN', 'OPERATOR'] as const;

// 영감 매핑 대상 타입 — 다형 참조 (FK 없음, application 무결성).
const TARGET_TYPES = ['candidate', 'creative_asset', 'creative_brief'] as const;

// AdSource enum 정합 — Prisma 와 정확히 일치.
const AD_CHANNEL_ENUM = ['FACEBOOK', 'INSTAGRAM', 'THREADS', 'TIKTOK', 'PINTEREST'] as const;

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  source: z.enum(AD_CHANNEL_ENUM).optional(),
  keyword: z.string().min(1).max(200).optional(),
  category: z.string().min(1).max(100).optional(),
  newOnly: z.coerce.boolean().optional(),
  minDaysActive: z.coerce.number().int().min(0).max(365).optional(),
  /**
   * **R15-3 (2026-05-24, 송민호)** — minAiScore 서버측 필터.
   *
   * R14-2 (김하은 FE) 가 클라이언트 측 필터로 만든 부분을 서버측으로 전환.
   *   - 운영자가 슬라이더 60+ 로 설정 시 BE 가 DB 단계에서 거름 → 페이지네이션 total/items 정확.
   *   - 클라이언트 필터는 *현재 페이지 내* 만 거르므로 페이지 경계가 어긋남 (실제 60+ 광고가 다음 페이지에).
   *   - 서버측 전환으로 운영자가 "60+ 광고 N건" 정확 카운트 + 페이지 1 부터 정확.
   *
   * 검증 범위 [0, 100] — aiScore 컬럼의 calculateAiScore() 산출 범위 정합 (score.ts 가중치 합 100).
   */
  minAiScore: z.coerce.number().int().min(0).max(100).optional(),
});

const syncBody = z.object({
  source: z.enum(AD_CHANNEL_ENUM).optional(),
  category: z.string().min(1).max(100).optional(),
  keyword: z.string().min(1).max(200).optional(),
  newOnly: z.boolean().optional(),
  minDaysActive: z.number().int().min(0).max(365).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

const inspireBody = z.object({
  targetType: z.enum(TARGET_TYPES),
  targetId: z.string().uuid(),
  /** 매핑 사유 (운영자 메모 또는 AI 추론 근거) — 선택. */
  reason: z.string().min(1).max(2000).optional(),
  /** 유사도 0~1 — 수동 등록 시 default 1.0. */
  similarity: z.number().min(0).max(1).optional(),
});

const idParam = z.object({ id: z.string().uuid() });

/**
 * **R23-3 NEW-10 (송민호, 2026-05-24)** — 새 광고 진입 감지 (Dropispy `new this week` 벤치마크).
 *
 * gap-analysis-r12 §9-B NEW-9 — `firstSeenAt >= now - days` 시간순 정렬 큐.
 * days max 30 (사용자 명세 default 7) — 1개월 이상은 *진입* 의미 희석.
 * minAiScore: 옵셔널 — 운영자가 영감 가치 있는 광고만 (default unfiltered).
 */
const newEntriesQuerySchema = z.object({
  days: z.coerce.number().int().positive().max(30).default(7),
  minAiScore: z.coerce.number().int().min(0).max(100).optional(),
  source: z.enum(AD_CHANNEL_ENUM).optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

/**
 * **R23-3 NEW-11 (송민호, 2026-05-24)** — engagement velocity 시계열 ingest body.
 *
 * gap-analysis-r12 §9-B NEW-13 — Niche Scraper 의 `engagement velocity` 벤치마크.
 *   - date: ISO date string (시각 X — UTC 일자).
 *   - impressions/engagementRate/velocityScore: 부분 ingest 허용 (모든 필드 optional).
 *   - upsert by (adSnapshotId, date) — 동일 날짜 재호출 시 멱등 갱신.
 */
const engagementHistoryIngestBody = z.object({
  // 'YYYY-MM-DD' 또는 ISO datetime — Date 변환 시 동작.
  date: z.string().min(1).max(50),
  impressions: z.number().int().nonnegative().optional(),
  engagementRate: z.number().min(0).max(1).optional(),
  velocityScore: z.number().min(0).max(1).optional(),
});

const engagementHistoryQuerySchema = z.object({
  days: z.coerce.number().int().positive().max(365).default(30),
});

/**
 * 어댑터 팩토리 — 현 단계는 항상 Mock.
 *
 * 향후 PR 에서 env `ADS_SPY_ADAPTER_MODE=live` 분기 + Dropispy/Minea factory 추가.
 */
function getAdsSpyAdapter(): AdsSpyAdapter {
  return new MockAdsSpyAdapter();
}

export async function adsSpyRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // ─── GET / — 광고 목록 (OPERATOR 이상) ──────────────────────────────────────
  fastify.get('/', { preHandler: requireRole(...VIEWER_ROLES) }, async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { page, limit, source, keyword, category, newOnly, minDaysActive, minAiScore } = q.data;

    // SEC-01: 호출자 workspace 한정.
    const where: Prisma.ExternalAdSnapshotWhereInput = {
      workspaceId: request.authUser!.workspaceId,
      ...(source !== undefined ? { source: source as AdSource } : {}),
      // metrics.isNewEntry 는 JSONB path — Prisma path query.
      ...(newOnly === true ? { metrics: { path: ['isNewEntry'], equals: true } } : {}),
      // metrics.activeDays 는 JSONB path — gte 비교 (Prisma JSON 필터).
      ...(typeof minDaysActive === 'number'
        ? { metrics: { path: ['activeDays'], gte: minDaysActive } }
        : {}),
      // keyword: advertiserName contains.
      ...(keyword !== undefined ? { advertiserName: { contains: keyword, mode: 'insensitive' } } : {}),
      // category: categoryPath array 에 has (PG text[] contains).
      ...(category !== undefined ? { categoryPath: { has: category.toUpperCase() } } : {}),
      // **R15-3 (송민호)** — minAiScore: aiScore 컬럼 직접 비교 (JSONB path 아님 — schema 의 ai_score Int? 정합).
      // 미설정 시 키 누락 (where 에 aiScore 조건 0) — 회귀 안전 (모든 광고 반환).
      ...(typeof minAiScore === 'number' ? { aiScore: { gte: minAiScore } } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.externalAdSnapshot.findMany({
        where,
        orderBy: [{ isActive: 'desc' }, { firstSeenAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.externalAdSnapshot.count({ where }),
    ]);
    return sendPaginated(reply, items, total, page, limit);
  });

  // ─── POST /sync — 어댑터 호출 + 영속 (APPROVER 전용) ─────────────────────────
  fastify.post('/sync', { preHandler: requireRole(...APPROVER_ROLES) }, async (request, reply) => {
    const b = syncBody.safeParse(request.body ?? {});
    if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));

    const adapter = getAdsSpyAdapter();
    const ads = await adapter.fetchAds(b.data);
    if (ads.length === 0) {
      return sendSuccess(reply, { synced: 0, items: [] });
    }

    const workspaceId = request.authUser!.workspaceId;
    const results: Array<{ id: string; source: AdSource; externalAdId: string; aiScore: number }> = [];

    // 각 광고 upsert (source, externalAdId) — 멱등성.
    // 일괄 트랜잭션으로 묶지 않음 — 부분 실패 허용 (한 광고 실패가 전체 sync 차단 회피).
    for (const ad of ads) {
      const aiScore = calculateAiScore(ad);
      const payload = {
        copy: ad.copy,
        imageUrl: ad.imageUrl,
        videoUrl: ad.videoUrl ?? null,
        ctaText: ad.ctaText,
        landingUrl: ad.landingUrl,
      };
      const metrics = ad.metrics;

      try {
        const saved = await prisma.externalAdSnapshot.upsert({
          where: {
            source_externalAdId: {
              source: ad.source as AdSource,
              externalAdId: ad.externalAdId,
            },
          },
          create: {
            workspaceId,
            source: ad.source as AdSource,
            externalAdId: ad.externalAdId,
            advertiserName: ad.advertiserName,
            payload: payload as Prisma.InputJsonValue,
            metrics: metrics as unknown as Prisma.InputJsonValue,
            aiScore,
            categoryPath: ad.categoryPath,
            isActive: true,
            firstSeenAt: ad.firstSeen,
            lastSeenAt: ad.lastSeen,
          },
          update: {
            advertiserName: ad.advertiserName,
            payload: payload as Prisma.InputJsonValue,
            metrics: metrics as unknown as Prisma.InputJsonValue,
            aiScore,
            categoryPath: ad.categoryPath,
            lastSeenAt: ad.lastSeen,
          },
        });
        results.push({
          id: saved.id,
          source: saved.source,
          externalAdId: saved.externalAdId,
          aiScore: saved.aiScore ?? 0,
        });
      } catch (err) {
        // 개별 실패는 로깅만 — sync 자체는 계속 (다른 광고 영향 X).
        request.log.warn({ err, externalAdId: ad.externalAdId }, 'ads-spy upsert failed');
      }
    }

    return sendSuccess(reply, { synced: results.length, items: results });
  });

  // ─── POST /:id/inspire — 영감 매핑 (OPERATOR 이상) ────────────────────────────
  fastify.post(
    '/:id/inspire',
    { preHandler: requireRole(...VIEWER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));

      const b = inspireBody.safeParse(request.body);
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));

      // SEC-01: 광고 스냅샷이 본 workspace 소속인지 확인.
      const snapshot = await prisma.externalAdSnapshot.findFirst({
        where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
      });
      if (!snapshot) return reply.status(404).send(fail('NOT_FOUND', '광고 스냅샷 없음'));

      const created = await prisma.adInspiration.create({
        data: {
          adSnapshotId: snapshot.id,
          targetType: b.data.targetType,
          targetId: b.data.targetId,
          similarity: b.data.similarity ?? 1.0,
          reason: b.data.reason ?? null,
        },
      });
      return sendCreated(reply, created);
    },
  );

  // ─── GET /new-entries — 새 광고 진입 감지 (R23-3 NEW-10, 송민호) ──────────────
  //
  // **gap-analysis-r12 §9-B NEW-9** — Dropispy `new this week` 벤치마크.
  //   firstSeenAt >= now - days 후보를 시간순(firstSeenAt DESC) 반환.
  //
  // 운영자 활용: ① 시즌 트렌드 신호 (한복/할로윈 신규 광고 폭증) ② 경쟁사 신상 push ROAS 추적.
  //
  // 자기합리화 회피: "기존 GET /?newOnly=true 로 충분" 차단 — newOnly 는 *광고 metric* 의
  // isNewEntry 플래그 (어댑터가 30% 분포 mock). new-entries 는 *DB 영속 시점* firstSeenAt 기준
  // — sync 가 늦게 적재한 광고도 진입 (last 7d) 으로 정확 인식. 두 개념 분리.
  //
  // RBAC: OPERATOR 이상 — 일상 트렌드 모니터링 작업 (sync 처럼 외부 호출 행위 X).
  fastify.get('/new-entries', { preHandler: requireRole(...VIEWER_ROLES) }, async (request, reply) => {
    const q = newEntriesQuerySchema.safeParse(request.query);
    if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
    const { days, minAiScore, source, limit } = q.data;

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const where: Prisma.ExternalAdSnapshotWhereInput = {
      workspaceId: request.authUser!.workspaceId, // SEC-01
      firstSeenAt: { gte: cutoff },
      isActive: true,
      ...(source !== undefined ? { source: source as AdSource } : {}),
      ...(typeof minAiScore === 'number' ? { aiScore: { gte: minAiScore } } : {}),
    };

    const items = await prisma.externalAdSnapshot.findMany({
      where,
      orderBy: [{ firstSeenAt: 'desc' }],
      take: limit,
    });

    return sendSuccess(reply, { items, count: items.length, days, cutoff: cutoff.toISOString() });
  });

  // ─── POST /:id/engagement-history — engagement velocity ingest (R23-3 NEW-11) ──
  //
  // **gap-analysis-r12 §9-B NEW-13** — Niche Scraper `engagement velocity` 벤치마크.
  //   외부 cron / worker 가 3시간마다 광고 metric 을 push → 시계열 영속.
  //   upsert by (adSnapshotId, date) — 동일 날짜 재호출 시 멱등 갱신.
  //
  // RBAC: APPROVER 전용 — 시계열 영속은 *데이터 정합* 책임 등급. cron 시스템도 APPROVER 토큰 사용.
  // 자기합리화 회피: "OPERATOR 가 ingest 해도 무관" 차단 — 운영자가 수동 ingest 시 잘못된 metric
  // 영속 시 차트 왜곡. APPROVER 등급으로 정합 책임 분리.
  fastify.post(
    '/:id/engagement-history',
    { preHandler: requireRole(...APPROVER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const b = engagementHistoryIngestBody.safeParse(request.body);
      if (!b.success) return reply.status(400).send(fail('VALIDATION_ERROR', '본문 오류'));

      // date 파싱 — 'YYYY-MM-DD' 또는 ISO. 잘못된 형식이면 NaN → 400.
      const dateObj = new Date(b.data.date);
      if (Number.isNaN(dateObj.getTime())) {
        return reply.status(400).send(fail('VALIDATION_ERROR', 'date 형식이 올바르지 않습니다'));
      }
      // UTC 일자 정규화 — 시각 정보 제거 (column type DATE 정합).
      const normalizedDate = new Date(
        Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth(), dateObj.getUTCDate()),
      );

      // SEC-01: 광고 스냅샷이 본 workspace 소속인지 확인.
      const snapshot = await prisma.externalAdSnapshot.findFirst({
        where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
        select: { id: true },
      });
      if (!snapshot) return reply.status(404).send(fail('NOT_FOUND', '광고 스냅샷 없음'));

      // upsert by (adSnapshotId, date) — 멱등 갱신.
      const upserted = await prisma.adEngagementHistory.upsert({
        where: {
          adSnapshotId_date: {
            adSnapshotId: snapshot.id,
            date: normalizedDate,
          },
        },
        create: {
          adSnapshotId: snapshot.id,
          date: normalizedDate,
          impressions: b.data.impressions ?? null,
          engagementRate: b.data.engagementRate ?? null,
          velocityScore: b.data.velocityScore ?? null,
        },
        update: {
          // 부분 갱신 — 명시된 필드만 갱신, 명시 안 된 필드는 기존값 유지.
          ...(b.data.impressions !== undefined ? { impressions: b.data.impressions } : {}),
          ...(b.data.engagementRate !== undefined ? { engagementRate: b.data.engagementRate } : {}),
          ...(b.data.velocityScore !== undefined ? { velocityScore: b.data.velocityScore } : {}),
          collectedAt: new Date(),
        },
      });

      return sendCreated(reply, upserted);
    },
  );

  // ─── GET /:id/engagement-history — 시계열 조회 (R23-3 NEW-11) ──────────────────
  //
  // 최근 days(default 30) 일 시계열 → FE 라인 차트.
  // OPERATOR 이상 — 일상 트렌드 모니터링.
  fastify.get(
    '/:id/engagement-history',
    { preHandler: requireRole(...VIEWER_ROLES) },
    async (request, reply) => {
      const p = idParam.safeParse(request.params);
      if (!p.success) return reply.status(400).send(fail('VALIDATION_ERROR', '잘못된 ID'));
      const q = engagementHistoryQuerySchema.safeParse(request.query);
      if (!q.success) return reply.status(400).send(fail('VALIDATION_ERROR', '쿼리 오류'));
      const { days } = q.data;

      // SEC-01: 광고 스냅샷이 본 workspace 소속인지 확인.
      const snapshot = await prisma.externalAdSnapshot.findFirst({
        where: { id: p.data.id, workspaceId: request.authUser!.workspaceId },
        select: { id: true },
      });
      if (!snapshot) return reply.status(404).send(fail('NOT_FOUND', '광고 스냅샷 없음'));

      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      // UTC 일자 정규화 (시각 제거).
      const cutoffDate = new Date(
        Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), cutoff.getUTCDate()),
      );

      const items = await prisma.adEngagementHistory.findMany({
        where: {
          adSnapshotId: snapshot.id,
          date: { gte: cutoffDate },
        },
        orderBy: { date: 'desc' },
      });

      return sendSuccess(reply, {
        adSnapshotId: snapshot.id,
        days,
        items,
        count: items.length,
      });
    },
  );
}
