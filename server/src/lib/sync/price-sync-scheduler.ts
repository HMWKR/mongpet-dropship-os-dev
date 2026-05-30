/**
 * 자동 가격 동기화 스케줄러 — 골격 (BullMQ/cron 미연결, 인터페이스만).
 *
 * **R11-4 P1-5 (2026-05-24, 김태훈)** — gap-analysis §4-B P1-5.
 *   - 도매처(도매매/오너클랜) 가격 변동 감지 → snapshot 갱신 → NotificationRule 발화.
 *   - 변동 폭 ±5% 이상 시만 알림 (잡음 회피).
 *   - 매시간 active WatchlistItem 후보의 snapshot 재조회.
 *
 * **본 PR 의 범위**:
 *   - 실 큐 (BullMQ + Redis) 연결 X — 인터페이스 + 단위 함수만.
 *   - 다음 PR 에서 Bull 통합 (별도 R12+).
 *
 * **fail-safe 정책**:
 *   - 어댑터 호출 실패는 silent skip + 로그 (전체 sync 중단 X).
 *   - NotificationRule 발화 실패는 sync 결과에 영향 X (별도 retry queue 의제).
 */
import crypto from 'node:crypto';
import type { WholesaleAdapter } from '../wholesale/types.js';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import { prismaSystem as prisma } from '../prisma.js';
import { getWholesaleAdapter } from '../wholesale/factory.js';

/**
 * 가격 sync 단일 작업 결과 — 후보별 변동 감지 표식.
 */
export interface PriceSyncJobResult {
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  /** 변동 감지 여부 — false 면 알림 발화 안 함. */
  changed: boolean;
  /** 직전 sync 시 priceHistoryHash (null = 최초 sync). */
  previousHash: string | null;
  /** 현재 sync 의 priceHistoryHash. */
  currentHash: string;
  /** 직전 공급가 (KRW) — null = 최초 sync. */
  previousSupplyPrice: number | null;
  /** 현재 공급가 (KRW). */
  currentSupplyPrice: number;
  /** 가격 변동 비율 — (current - previous) / previous. 최초 sync 는 null. */
  changeRate: number | null;
  /** 알림 발화 여부 — changeRate >= 임계 (default 0.05) 일 때만 true. */
  notified: boolean;
  /** 어댑터 호출 실패 시 채움. 실패해도 sync 전체는 계속. */
  error?: string;
}

/**
 * 단일 candidate 의 sync 결정 로직 (순수 함수 — 단위 테스트 가능).
 *
 * @param previousHash 직전 priceHistoryHash (snapshot 영속 값)
 * @param previousSupplyPrice 직전 공급가
 * @param currentSupplyPrice 현재 공급가 (어댑터 응답)
 * @param threshold 알림 발화 임계 (default 0.05 = ±5%)
 * @returns 변동 + 발화 판정
 */
export function evaluatePriceChange(
  previousHash: string | null,
  previousSupplyPrice: number | null,
  currentSupplyPrice: number,
  threshold: number = 0.05,
): { changed: boolean; changeRate: number | null; notified: boolean; currentHash: string } {
  // 현재 해시 — sourceProductId 별 가격 이력 배열 sha256 (mock 은 단순 currentPrice 해시).
  // 실 구현은 직전 N일 가격 배열을 누적 보관 후 sha256.
  const currentHash = crypto
    .createHash('sha256')
    .update(`pricehist-${currentSupplyPrice}`)
    .digest('hex');

  // 최초 sync — 변동 X, 발화 X (이전 baseline 없음).
  if (previousHash === null || previousSupplyPrice === null) {
    return { changed: false, changeRate: null, notified: false, currentHash };
  }

  const changed = currentHash !== previousHash;
  if (!changed) {
    return { changed: false, changeRate: 0, notified: false, currentHash };
  }

  const changeRate =
    previousSupplyPrice > 0
      ? (currentSupplyPrice - previousSupplyPrice) / previousSupplyPrice
      : 0;

  // 잡음 회피 — |changeRate| < threshold 면 변동은 인지하되 알림 발화 X.
  const notified = Math.abs(changeRate) >= threshold;

  return { changed: true, changeRate, notified, currentHash };
}

/**
 * sync 입력 — 후보 한 건의 영속 상태 (DB 쿼리 결과 형태).
 *
 * sourcing.ts/candidates.ts 의 Snapshot/Candidate include 패턴 호환:
 *   candidate.snapshot.platform, candidate.snapshot.sourceProductId,
 *   candidate.snapshot.product.priceHistoryHash, candidate.snapshot.pricing.supplyPrice.
 */
export interface PriceSyncCandidateInput {
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  previousHash: string | null;
  previousSupplyPrice: number | null;
}

/**
 * 단일 candidate sync 실행 — 어댑터 호출 + 변동 평가.
 *
 * @param input 영속된 직전 상태
 * @param adapter 도매처 어댑터 (factory 가 mock/live 결정)
 * @returns sync 결과 (changed + notified 플래그)
 */
export async function syncCandidatePrice(
  input: PriceSyncCandidateInput,
  adapter: WholesaleAdapter,
  threshold: number = 0.05,
): Promise<PriceSyncJobResult> {
  try {
    const product = await adapter.getProduct(input.sourceProductId);
    if (!product) {
      // 도매처에서 상품 사라짐 — 별도 의제 (delisting 이벤트, 향후 PR).
      return {
        candidateId: input.candidateId,
        sourceProductId: input.sourceProductId,
        platform: input.platform,
        changed: false,
        previousHash: input.previousHash,
        currentHash: input.previousHash ?? '',
        previousSupplyPrice: input.previousSupplyPrice,
        currentSupplyPrice: input.previousSupplyPrice ?? 0,
        changeRate: null,
        notified: false,
        error: 'PRODUCT_NOT_FOUND',
      };
    }

    const evaluation = evaluatePriceChange(
      input.previousHash,
      input.previousSupplyPrice,
      product.supplyPrice,
      threshold,
    );

    return {
      candidateId: input.candidateId,
      sourceProductId: input.sourceProductId,
      platform: input.platform,
      changed: evaluation.changed,
      previousHash: input.previousHash,
      currentHash: evaluation.currentHash,
      previousSupplyPrice: input.previousSupplyPrice,
      currentSupplyPrice: product.supplyPrice,
      changeRate: evaluation.changeRate,
      notified: evaluation.notified,
    };
  } catch (err) {
    // fail-safe — 어댑터 throw 시 sync 결과만 error 표식, 전체 중단 X.
    return {
      candidateId: input.candidateId,
      sourceProductId: input.sourceProductId,
      platform: input.platform,
      changed: false,
      previousHash: input.previousHash,
      currentHash: input.previousHash ?? '',
      previousSupplyPrice: input.previousSupplyPrice,
      currentSupplyPrice: input.previousSupplyPrice ?? 0,
      changeRate: null,
      notified: false,
      error: err instanceof Error ? err.message : 'ADAPTER_ERROR',
    };
  }
}

/**
 * 다중 candidate 일괄 sync — 향후 cron worker 가 호출.
 *
 * 호출 정책:
 *   - 매시간 1회 (cron `0 * * * *`) — WatchlistItem 활성 candidate 만.
 *   - 일괄 한도 default 100건/cycle — 도매처 rate limit 보호.
 *   - 변동 감지 시 NotificationRule.event = 'PRICE_CHANGED' 발화 (이 함수 외부 책임).
 *
 * @returns 후보별 결과 배열 — 호출자가 changed+notified 표식으로 알림 처리
 */
export async function syncBatchPrices(
  candidates: PriceSyncCandidateInput[],
  adapterFor: (platform: SourcePlatformCode) => WholesaleAdapter,
  threshold: number = 0.05,
): Promise<PriceSyncJobResult[]> {
  const results: PriceSyncJobResult[] = [];
  for (const c of candidates) {
    const adapter = adapterFor(c.platform);
    const r = await syncCandidatePrice(c, adapter, threshold);
    results.push(r);
  }
  return results;
}

/**
 * 알림 페이로드 — NotificationRule 발화 시 channel 별 worker 가 소비할 형태.
 *
 * **본 PR 의 범위**: 페이로드 형태만 정의. 실 발화는 별도 PR (Slack/Email worker).
 */
export interface PriceChangedNotificationPayload {
  event: 'PRICE_CHANGED';
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  previousSupplyPrice: number;
  currentSupplyPrice: number;
  changeRate: number; // 비율 — UI 에 % 변환 표시
  changedAt: string;  // ISO timestamp
}

/**
 * 결과 → 알림 페이로드 변환 — notified=true 인 것만.
 */
export function buildNotificationPayloads(
  results: PriceSyncJobResult[],
  changedAt: Date = new Date(),
): PriceChangedNotificationPayload[] {
  return results
    .filter((r) => r.notified && r.previousSupplyPrice !== null && r.changeRate !== null)
    .map((r) => ({
      event: 'PRICE_CHANGED' as const,
      candidateId: r.candidateId,
      sourceProductId: r.sourceProductId,
      platform: r.platform,
      previousSupplyPrice: r.previousSupplyPrice!,
      currentSupplyPrice: r.currentSupplyPrice,
      changeRate: r.changeRate!,
      changedAt: changedAt.toISOString(),
    }));
}

// ─── cron 진입점 (P4-① 실가동 — scheduler/index.ts price-sync-hourly task) ─────────

/** price-sync 1 cycle 당 워크스페이스별 처리 한도 (도매처 rate limit 보호 — 주석 default 100/cycle). */
const PRICE_SYNC_BATCH_LIMIT = 100;
/** 가격 변동 알림 발화 임계 (±5% — R11-4 잡음 회피 정책). */
const PRICE_CHANGE_THRESHOLD = 0.05;

/** 워크스페이스 1건 price-sync 집계 결과 (운영 모니터링 + SliSnapshot 추세). */
export interface HourlyPriceSyncResult {
  workspaceId: string;
  /** 조회된 watchlist 활성 candidate 수. */
  scanned: number;
  /** 동기화 성공(영속 완료) 수. */
  synced: number;
  /** 가격 변동 감지 수. */
  changed: number;
  /** 알림 발화 대상(임계 초과) 수. */
  notified: number;
  /** P4-④ 도매처 단종(PRODUCT_NOT_FOUND) 감지 수. */
  delisted: number;
  /** 어댑터/영속 실패 수 (fail-safe — 전체 중단 X). */
  failed: number;
  /** 생성된 가격변동 알림 payload 수 (active PRICE_CHANGED NotificationRule 존재 시). */
  notificationPayloads: number;
  /** P4-④ 신규 단종 알림 payload 수 (active PRODUCT_DELISTED NotificationRule 존재 시). */
  delistingPayloads: number;
}

/**
 * P4-④ 도매처 단종 알림 payload — PRODUCT_DELISTED NotificationRule worker 소비 형태.
 * "사라진 상품 계속 판매" 차단 — petshop 이 본 신호로 해당 export 상품 비활성화.
 */
export interface ProductDelistedNotificationPayload {
  event: 'PRODUCT_DELISTED';
  candidateId: string;
  sourceProductId: string;
  platform: SourcePlatformCode;
  delistedAt: string; // ISO timestamp
}

/**
 * 매시간 price-sync cron 진입점 (P4-① — 도메인 적합성 감사 §4 #1 / §6.3 P0 신선도 fix).
 *
 * 전 워크스페이스의 **watchlist 활성 candidate** 가격을 도매처에서 재조회 → 변동 감지 →
 * sync 추적 컬럼(priceHistoryHash/lastSyncedSupplyPrice/lastPriceSyncedAt) 갱신 + 변동 시
 * pricing.supplyPrice 신선도 전파 + 임계 초과 시 PRICE_CHANGED 알림 payload 생성.
 *
 * 격리 (candidate-ranking-scheduler 패턴 정합): 워크스페이스별 개별 처리 + per-ws try/catch →
 *   한 워크스페이스 실패가 다른 워크스페이스를 차단하지 않음(자기합리화 회피 — 일괄 트랜잭션 금지).
 * fail-safe: 어댑터/영속 실패는 해당 candidate 만 failed 집계, 전체 cron 은 계속.
 * cron task 가 throw 하면 node-cron 어댑터가 SliSnapshot(FAILED, price-sync-hourly) 자동 영속.
 *
 * @param now 기준 시각 (테스트 주입). 기본 현재.
 * @returns 워크스페이스별 집계 결과 배열.
 */
export async function runHourlyPriceSync(now: Date = new Date()): Promise<HourlyPriceSyncResult[]> {
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  const results: HourlyPriceSyncResult[] = [];
  for (const ws of workspaces) {
    try {
      results.push(await syncWorkspacePrices(ws.id, now));
    } catch (err) {
      // 워크스페이스 단위 실패 격리 — 다음 워크스페이스로 진행.
      // eslint-disable-next-line no-console -- cron 운영 로그
      console.error('[price-sync] workspace failed', { workspaceId: ws.id, err });
      results.push({
        workspaceId: ws.id,
        scanned: 0,
        synced: 0,
        changed: 0,
        notified: 0,
        delisted: 0,
        failed: 1,
        notificationPayloads: 0,
        delistingPayloads: 0,
      });
    }
  }
  return results;
}

/**
 * 워크스페이스 1건 price-sync — watchlist 활성 candidate 조회 → 동기화 → 영속 → 알림 payload.
 */
async function syncWorkspacePrices(
  workspaceId: string,
  now: Date,
): Promise<HourlyPriceSyncResult> {
  // watchlist 활성 candidate 조회 (run.workspaceId 격리 — candidate 직접 workspaceId 없음).
  //   오래된 것(last_price_synced_at NULLS FIRST) 우선 → batch 한도 내 신선도 균등 보장.
  const candidates = await prisma.sourcingCandidate.findMany({
    where: { run: { workspaceId }, watchlistItem: { isNot: null } },
    select: {
      id: true,
      pricing: true,
      priceHistoryHash: true,
      lastSyncedSupplyPrice: true,
      delistedAt: true,
      snapshot: { select: { sourceProductId: true, platform: true } },
    },
    orderBy: { lastPriceSyncedAt: { sort: 'asc', nulls: 'first' } },
    take: PRICE_SYNC_BATCH_LIMIT,
  });

  if (candidates.length === 0) {
    return { workspaceId, scanned: 0, synced: 0, changed: 0, notified: 0, delisted: 0, failed: 0, notificationPayloads: 0, delistingPayloads: 0 };
  }

  const candById = new Map(candidates.map((c) => [c.id, c]));

  // PriceSyncCandidateInput 매핑 — previousSupplyPrice 우선순위: 추적 컬럼 → pricing.supplyPrice.
  const inputs: PriceSyncCandidateInput[] = candidates.map((c) => {
    const pricing = (c.pricing ?? {}) as { supplyPrice?: number };
    return {
      candidateId: c.id,
      sourceProductId: c.snapshot.sourceProductId,
      platform: c.snapshot.platform as unknown as SourcePlatformCode,
      previousHash: c.priceHistoryHash,
      previousSupplyPrice: c.lastSyncedSupplyPrice ?? pricing.supplyPrice ?? null,
    };
  });

  const syncResults = await syncBatchPrices(
    inputs,
    (platform) => getWholesaleAdapter(platform),
    PRICE_CHANGE_THRESHOLD,
  );

  let synced = 0;
  let changed = 0;
  let notified = 0;
  let delisted = 0;
  let failed = 0;
  /** P4-④ 이번 cycle 에 **새로** 단종 감지된 결과만 (멱등 — 기존 delistedAt 있으면 재알림 X). */
  const newlyDelisted: PriceSyncJobResult[] = [];

  for (const r of syncResults) {
    // P4-④ 도매처 단종 — PRODUCT_NOT_FOUND 는 일시 장애(ADAPTER_ERROR)와 구분하여 delisting 처리.
    if (r.error === 'PRODUCT_NOT_FOUND') {
      delisted += 1;
      const cand = candById.get(r.candidateId);
      if (cand?.delistedAt) continue; // 이미 단종 표식 — 멱등(재알림 X).
      try {
        await prisma.sourcingCandidate.update({
          where: { id: r.candidateId },
          data: { delistedAt: now, lastPriceSyncedAt: now },
        });
        newlyDelisted.push(r);
      } catch (persistErr) {
        // eslint-disable-next-line no-console -- cron 운영 로그
        console.error('[price-sync] delisting persist failed', { candidateId: r.candidateId, persistErr });
        delisted -= 1;
        failed += 1;
      }
      continue;
    }
    if (r.error) {
      failed += 1; // 일시 어댑터 실패(rate limit 등) — 추적 미갱신(다음 tick 재시도).
      continue;
    }
    if (r.changed) changed += 1;
    if (r.notified) notified += 1;

    // 영속: sync 추적 갱신 + (변동 시) pricing.supplyPrice 신선도 전파.
    const data: Record<string, unknown> = {
      priceHistoryHash: r.currentHash,
      lastSyncedSupplyPrice: r.currentSupplyPrice,
      lastPriceSyncedAt: now,
    };
    if (r.changed) {
      const cand = candById.get(r.candidateId);
      const prevPricing = (cand?.pricing ?? {}) as Record<string, unknown>;
      data.pricing = { ...prevPricing, supplyPrice: r.currentSupplyPrice };
    }
    try {
      await prisma.sourcingCandidate.update({ where: { id: r.candidateId }, data });
      synced += 1;
    } catch (persistErr) {
      // eslint-disable-next-line no-console -- cron 운영 로그
      console.error('[price-sync] persist failed', { candidateId: r.candidateId, persistErr });
      failed += 1;
    }
  }

  // 알림 payload 생성 — active NotificationRule 존재 시 (실 발화 worker 는 별 PR, 현재는 집계/감사).
  let notificationPayloads = 0;
  let delistingPayloads = 0;

  // 가격변동 (notified=true) — PRICE_CHANGED rule.
  const pricePayloads = buildNotificationPayloads(syncResults, now);
  if (pricePayloads.length > 0) {
    const rules = await prisma.notificationRule.findMany({
      where: { workspaceId, event: 'PRICE_CHANGED', isActive: true },
      select: { id: true },
    });
    notificationPayloads = rules.length > 0 ? pricePayloads.length : 0;
  }

  // P4-④ 신규 단종 — PRODUCT_DELISTED rule.
  if (newlyDelisted.length > 0) {
    const delistPayloads: ProductDelistedNotificationPayload[] = newlyDelisted.map((r) => ({
      event: 'PRODUCT_DELISTED' as const,
      candidateId: r.candidateId,
      sourceProductId: r.sourceProductId,
      platform: r.platform,
      delistedAt: now.toISOString(),
    }));
    const rules = await prisma.notificationRule.findMany({
      where: { workspaceId, event: 'PRODUCT_DELISTED', isActive: true },
      select: { id: true },
    });
    delistingPayloads = rules.length > 0 ? delistPayloads.length : 0;
  }

  return {
    workspaceId,
    scanned: candidates.length,
    synced,
    changed,
    notified,
    delisted,
    failed,
    notificationPayloads,
    delistingPayloads,
  };
}
