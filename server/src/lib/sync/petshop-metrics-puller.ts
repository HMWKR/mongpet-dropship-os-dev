/**
 * Petshop Metrics Puller — R22-1 (송민호 BE, 2026-05-24).
 *
 * **운영 의도**:
 *   petshop Connector `GET /api/connector/metrics/products/:productId` 를 매 1시간 주기로 호출하여
 *   각 상품의 ad_spend / purchases / impressions / add_to_cart / clicks 를 회수,
 *   CIG OS 의 `CreativeMetric` 테이블에 metric_type 별로 영속한다.
 *
 *   본 함수는 hypothesis-validation 가설 8건 (R21-4) 측정의 전제 — 영속 없이는 SQL Q7/Q9/Q10 미작동.
 *
 * **선행 영속 조건**:
 *   - CreativeBrief.mongpetProductId NOT NULL (petshop 게시 상품 ID 영속 완료)
 *   - CreativeBrief 에 CreativeAsset 연결 + Asset 에 CreativePost (CreativeMetric 의 FK 대상) 존재
 *   - 본 puller 가 동작할 워크스페이스의 ConnectorCredential 또는 env (MONGPET_TOKEN/HMAC_SECRET) 영속
 *
 * **본 PR 의 범위 (skeleton)**:
 *   - 함수 본체 + 단일 실행 (`runMetricsPull`) 구현.
 *   - cron 등록은 sourcing-request-deadline-scheduler / candidate-ranking-scheduler 와 동일 패턴 —
 *     별도 PR (node-cron / Supabase Edge Function 결정 의제).
 *
 * **자기합리화 회피**:
 *   - "cron 라이브러리 결정 전엔 함수도 미작성" 차단 — 함수 본체는 본 PR 에서 작성하여
 *     수동 호출 + 단위 테스트 모두 가능. cron 등록만 후속 PR.
 *   - "petshop endpoint 미구현이면 puller 도 보류" 차단 — ConnectorError 502 분기로 skip 처리하되
 *     skipped 카운트를 결과에 누적하여 운영자가 미구현 상태를 추적 가능.
 *   - "단일 트랜잭션이 빠름" 차단 — product 별 개별 upsert + AuditLog 분리. 부분 실패 격리.
 *
 * **멱등성**:
 *   - 동일 (postId, metric_type, collectedAt) 조합으로 영속하지 않음 — collectedAt 은 cron 호출
 *     시각이라 매 호출마다 새 row 생성. 영속 정책: append-only timeseries (procedure §6 Q9 의
 *     PERCENTILE_CONT 등이 시계열을 전제로 함). 동일 시각 재실행은 cron 인프라가 멱등 보장 의제.
 */
import { Prisma } from '@prisma/client';
import { prismaSystem as prisma } from '../prisma.js';
import { createMongPetConnectorFromEnv, ConnectorError } from '../mongpet-connector.js';
import type { ProductMetricsSnapshot } from '../mongpet-connector.js';

export interface MetricsPullResult {
  workspaceId: string;
  /** 매핑된 (mongpetProductId, post) 페어 수. */
  briefsConsidered: number;
  /** petshop endpoint 호출 성공 수. */
  pulledOk: number;
  /** petshop 미구현/타임아웃/HMAC 실패 등으로 스킵된 수. */
  skipped: number;
  /** CreativeMetric.create 영속 수 (metric_type 별 누적). */
  persistedMetricCount: number;
  /** 실패 사유 (skipped 사유별 카운트). */
  skipReasons: Record<string, number>;
}

/** petshop 응답 → CreativeMetric.create 입력 매핑. */
function snapshotToMetricCreates(
  postId: string,
  snapshot: ProductMetricsSnapshot,
  source: string,
): Prisma.CreativeMetricCreateManyInput[] {
  const collectedAt = new Date();
  const rows: Prisma.CreativeMetricCreateManyInput[] = [];
  // null 값은 영속 안 함 (petshop 이 명시적으로 "측정 없음" 표시한 케이스는 0 과 구분).
  if (typeof snapshot.adSpend === 'number') {
    rows.push({ postId, metricType: 'ad_spend', value: snapshot.adSpend, source, collectedAt });
  }
  if (typeof snapshot.purchases === 'number') {
    rows.push({ postId, metricType: 'purchases', value: snapshot.purchases, source, collectedAt });
  }
  if (typeof snapshot.impressions === 'number') {
    rows.push({
      postId,
      metricType: 'impressions',
      value: snapshot.impressions,
      source,
      collectedAt,
    });
  }
  if (typeof snapshot.addToCart === 'number') {
    rows.push({ postId, metricType: 'add_to_cart', value: snapshot.addToCart, source, collectedAt });
  }
  if (typeof snapshot.clicks === 'number') {
    rows.push({ postId, metricType: 'clicks', value: snapshot.clicks, source, collectedAt });
  }
  return rows;
}

/**
 * 단일 워크스페이스 metrics pull — hypothesis Q7/Q9/Q10 측정 원천.
 *
 * @param workspaceId 대상 워크스페이스
 * @param from        측정 기간 시작 (ISO) — 예: 직전 1시간
 * @param to          측정 기간 종료 (ISO) — 예: 현재
 * @param source      CreativeMetric.source 값 — 기본 'petshop_metrics'
 *
 * 호출 시점 정책 (cron 등록 후):
 *   - 매 1시간 (00:05 / 01:05 / ...) — 1분 지연으로 petshop 측 metrics 집계 완료 보장.
 *   - 본 호출은 [now-1h, now] 윈도우로 from/to 전달.
 */
export async function pullWorkspaceMetrics(
  workspaceId: string,
  from: string,
  to: string,
  source = 'petshop_metrics',
): Promise<MetricsPullResult> {
  // 1) 워크스페이스 내 petshop 게시된 brief + post 매핑 식별.
  //    mongpetProductId NOT NULL + post 존재 = 광고/판매 데이터 회수 대상.
  const briefs = await prisma.creativeBrief.findMany({
    where: {
      workspaceId,
      mongpetProductId: { not: null },
    },
    select: {
      mongpetProductId: true,
      assets: {
        select: {
          posts: {
            where: { status: 'PUBLISHED' },
            select: { id: true },
          },
        },
      },
    },
  });

  // briefId(mongpetProductId) → primary post id 매핑 (광고 단위 영속이라 brief 당 1 post 충분).
  // 다중 post 가 있는 brief 는 첫 published post 만 — 추후 채널별 분리 영속 의제.
  const productToPostId = new Map<string, string>();
  for (const b of briefs) {
    if (!b.mongpetProductId) continue;
    const firstPost = b.assets.flatMap((a) => a.posts)[0];
    if (firstPost) productToPostId.set(b.mongpetProductId, firstPost.id);
  }

  const result: MetricsPullResult = {
    workspaceId,
    briefsConsidered: productToPostId.size,
    pulledOk: 0,
    skipped: 0,
    persistedMetricCount: 0,
    skipReasons: {},
  };

  if (productToPostId.size === 0) {
    return result;
  }

  // 2) 각 product 별 connector 호출 + metric_type 영속.
  const connector = createMongPetConnectorFromEnv();
  for (const [productId, postId] of productToPostId.entries()) {
    let snapshot: ProductMetricsSnapshot;
    try {
      snapshot = await connector.getProductMetrics(productId, from, to);
    } catch (err) {
      result.skipped += 1;
      const reason =
        err instanceof ConnectorError ? `${err.httpStatus}:${err.code}` : 'unknown_error';
      result.skipReasons[reason] = (result.skipReasons[reason] ?? 0) + 1;
      continue;
    }
    const rows = snapshotToMetricCreates(postId, snapshot, source);
    if (rows.length === 0) {
      // 모든 필드 null — petshop 이 "측정 없음" 표시. skip 카운트.
      result.skipped += 1;
      result.skipReasons['empty_snapshot'] = (result.skipReasons['empty_snapshot'] ?? 0) + 1;
      continue;
    }
    try {
      const persisted = await prisma.creativeMetric.createMany({ data: rows });
      result.pulledOk += 1;
      result.persistedMetricCount += persisted.count;
    } catch (err) {
      result.skipped += 1;
      result.skipReasons['persist_failed'] = (result.skipReasons['persist_failed'] ?? 0) + 1;
      // 부분 실패는 다음 회차 cron 에서 재시도 — 한 product 실패가 전체 pull 차단 안 함.
      // eslint-disable-next-line no-console -- cron skeleton 단계, 정식 로깅은 후속 PR
      console.error('[petshop-metrics-puller] persist failed', { productId, postId, err });
    }
  }

  // 3) AuditLog 영속 — sync 사실 + 결과 메트릭 추적 (운영자 dashboard 참조).
  try {
    await prisma.auditLog.create({
      data: {
        workspaceId,
        actorUserId: null,
        action: 'PETSHOP_METRICS_PULL',
        targetType: 'metrics',
        metadata: {
          briefsConsidered: result.briefsConsidered,
          pulledOk: result.pulledOk,
          skipped: result.skipped,
          persistedMetricCount: result.persistedMetricCount,
          skipReasons: result.skipReasons,
          source: 'metrics_puller',
          window: { from, to },
        } as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    // AuditLog 영속 실패는 결과에 영향 X — 메트릭 자체는 이미 영속됨.
    // eslint-disable-next-line no-console -- cron skeleton 단계
    console.error('[petshop-metrics-puller] auditlog failed', { workspaceId, err });
  }

  return result;
}

/**
 * 전 워크스페이스 metrics pull — cron 진입점.
 *
 * 호출 패턴: 매 1시간 cron 트리거 → 전 워크스페이스 순회.
 * 부분 실패 격리 — 한 워크스페이스 실패가 다른 워크스페이스 차단 안 함.
 */
export async function runMetricsPull(
  from: string,
  to: string,
  source = 'petshop_metrics',
): Promise<MetricsPullResult[]> {
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  const results: MetricsPullResult[] = [];
  for (const ws of workspaces) {
    try {
      const r = await pullWorkspaceMetrics(ws.id, from, to, source);
      results.push(r);
    } catch (err) {
      // eslint-disable-next-line no-console -- cron skeleton 단계
      console.error('[petshop-metrics-puller] workspace failed', { workspaceId: ws.id, err });
      results.push({
        workspaceId: ws.id,
        briefsConsidered: 0,
        pulledOk: 0,
        skipped: 0,
        persistedMetricCount: 0,
        skipReasons: { workspace_failed: 1 },
      });
    }
  }
  return results;
}
