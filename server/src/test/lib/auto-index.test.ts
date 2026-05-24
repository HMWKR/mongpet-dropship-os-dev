/**
 * 자동 ImageEmbedding 인덱싱 단위테스트 — R16-4 (이준혁, 2026-05-24).
 *
 * 검증 매트릭스 (3 케이스 사용자 명세):
 *   1. isAutoIndexEnabled — env 분기 정확성 (true 만 활성, false/미설정/기타 OFF)
 *   2. autoIndexCandidate — 후보의 이미지 N장 임베딩 + upsert N회
 *   3. autoIndexCandidate — 어댑터 throw 시 fail-safe (0 반환, logger.warn)
 *   추가:
 *   4. autoIndexCandidate — 이미지 0장 후보 → upsert 0회 + 0 반환
 *   5. queueBackgroundJob — setImmediate 동작 검증 (응답 지연 X)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isAutoIndexEnabled,
  autoIndexCandidate,
  queueBackgroundJob,
} from '../../lib/cv/auto-index.js';

describe('isAutoIndexEnabled — env 분기', () => {
  let originalEnv: string | undefined;
  beforeEach(() => {
    originalEnv = process.env.AUTO_INDEX_EMBEDDINGS;
  });
  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.AUTO_INDEX_EMBEDDINGS;
    } else {
      process.env.AUTO_INDEX_EMBEDDINGS = originalEnv;
    }
  });

  it('AUTO_INDEX_EMBEDDINGS=true → true (활성)', () => {
    process.env.AUTO_INDEX_EMBEDDINGS = 'true';
    expect(isAutoIndexEnabled()).toBe(true);
  });

  it('AUTO_INDEX_EMBEDDINGS=false → false (비활성)', () => {
    process.env.AUTO_INDEX_EMBEDDINGS = 'false';
    expect(isAutoIndexEnabled()).toBe(false);
  });

  it('AUTO_INDEX_EMBEDDINGS 미설정 → false (기본 회귀 안전)', () => {
    delete process.env.AUTO_INDEX_EMBEDDINGS;
    expect(isAutoIndexEnabled()).toBe(false);
  });

  it('AUTO_INDEX_EMBEDDINGS=1/yes/TRUE → false (정확 "true" 만)', () => {
    for (const value of ['1', 'yes', 'TRUE', 'True', 'on']) {
      process.env.AUTO_INDEX_EMBEDDINGS = value;
      expect(isAutoIndexEnabled()).toBe(false);
    }
  });
});

describe('autoIndexCandidate — 정상 경로', () => {
  it('이미지 3장 후보 → upsert 3회 호출 + indexed=3 반환', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ id: 'emb-x' });
    const mockPrisma = {
      imageEmbedding: { upsert: upsertMock },
    } as never;

    const indexed = await autoIndexCandidate({
      prisma: mockPrisma,
      workspaceId: '11111111-1111-1111-1111-111111111111',
      candidateId: 'cand-1',
      product: {
        mainImageUrl: 'https://example.test/p1.jpg',
        imageUrls: ['https://example.test/p1.jpg', 'https://example.test/p2.jpg', 'https://example.test/p3.jpg'],
      },
    });

    expect(indexed).toBe(3);
    expect(upsertMock).toHaveBeenCalledTimes(3);

    // 첫 호출의 where/data 형상 검증.
    const firstCall = upsertMock.mock.calls[0][0];
    expect(firstCall.where.targetType_targetId_imageUrl.targetType).toBe('candidate');
    expect(firstCall.where.targetType_targetId_imageUrl.targetId).toBe('cand-1');
    expect(firstCall.create.workspaceId).toBe('11111111-1111-1111-1111-111111111111');
    expect(firstCall.create.model).toBe('mock');
    expect(Array.isArray(firstCall.create.embedding)).toBe(true);
  });

  it('이미지 0장 후보 → upsert 0회 + 0 반환', async () => {
    const upsertMock = vi.fn();
    const mockPrisma = { imageEmbedding: { upsert: upsertMock } } as never;

    const indexed = await autoIndexCandidate({
      prisma: mockPrisma,
      workspaceId: 'ws-1',
      candidateId: 'cand-2',
      product: { title: '이미지 없는 후보' },
    });

    expect(indexed).toBe(0);
    expect(upsertMock).not.toHaveBeenCalled();
  });
});

describe('autoIndexCandidate — fail-safe', () => {
  it('upsert throw 시 → 0 반환 + logger.warn 호출 + sourcing 차단 X', async () => {
    const upsertMock = vi.fn().mockRejectedValue(new Error('DB connection lost'));
    const mockPrisma = { imageEmbedding: { upsert: upsertMock } } as never;
    const warnMock = vi.fn();
    const logger = { warn: warnMock };

    const indexed = await autoIndexCandidate({
      prisma: mockPrisma,
      workspaceId: 'ws-1',
      candidateId: 'cand-3',
      product: { mainImageUrl: 'https://example.test/p.jpg' },
      logger,
    });

    expect(indexed).toBe(0);
    // upsert 는 최소 1번은 시도됨 (첫 url 에서 throw).
    expect(upsertMock).toHaveBeenCalled();
    // logger.warn 호출됨 — 운영자 모니터링 시드.
    expect(warnMock).toHaveBeenCalled();
    const warnCallArgs = warnMock.mock.calls[0];
    // 첫 인자가 context 객체.
    expect(warnCallArgs[0]).toMatchObject({
      workspaceId: 'ws-1',
      candidateId: 'cand-3',
    });
  });

  it('logger 미주입 시에도 에러 흡수 (silent fail-safe)', async () => {
    const upsertMock = vi.fn().mockRejectedValue(new Error('DB throw'));
    const mockPrisma = { imageEmbedding: { upsert: upsertMock } } as never;

    // logger 옵션 없이 호출 — silent fail-safe.
    const indexed = await autoIndexCandidate({
      prisma: mockPrisma,
      workspaceId: 'ws-1',
      candidateId: 'cand-4',
      product: { mainImageUrl: 'https://example.test/p.jpg' },
    });

    expect(indexed).toBe(0);
  });
});

describe('queueBackgroundJob — setImmediate 비동기 실행', () => {
  it('queueBackgroundJob 호출 즉시 반환 (응답 지연 0) + fn 은 다음 tick 실행', async () => {
    let executed = false;
    queueBackgroundJob(async () => {
      executed = true;
    });
    // queueBackgroundJob 반환 직후에는 아직 실행 전 (microtask 가 아닌 macrotask).
    // 단언은 동기 시점에 — setImmediate 가 다음 tick 에 실행됨을 의미.
    expect(executed).toBe(false);

    // setImmediate 큐 비우기.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(executed).toBe(true);
  });

  it('queueBackgroundJob — fn throw 시에도 호출자 영향 X (silent catch)', async () => {
    // 호출자가 throw 영향을 받지 않아야 함 (sourcing run 응답이 이미 반환된 후).
    expect(() => {
      queueBackgroundJob(async () => {
        throw new Error('BG job 에러');
      });
    }).not.toThrow();

    // setImmediate 큐 비우기 — console.error 가 호출되지만 외부 영향 0.
    await new Promise<void>((resolve) => setImmediate(resolve));
  });
});
