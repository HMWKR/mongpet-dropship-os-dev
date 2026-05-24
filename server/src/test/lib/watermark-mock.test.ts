/**
 * Mock 워터마크 감지 어댑터 단위 테스트 — R18-4 P2-6 (이준혁).
 *
 * 검증 범위 (8 케이스 — 사용자 명세 그대로):
 *   ① mockDetectWatermark 결정성 — 동일 URL → 동일 결과 (sha256 기반).
 *   ② 다른 URL → 다른 결과 (분산성).
 *   ③ 30% 감지 분포 — 표본 100건 통계 단언 (20~40 사이).
 *   ④ 검출 시 confidence ∈ [0.7, 0.95] 범위.
 *   ⑤ 미검출 시 confidence ∈ [0.85, 0.99] 범위 + detectedRegions 빈 배열.
 *   ⑥ detectBatch — 입력 순서와 1:1 매칭 + 동일 결과.
 *   ⑦ 빈 URL → fail-safe (hasWatermark=false, confidence=0, regions=[]).
 *   ⑧ detectedRegions 영역 좌표/타입 유효성 (x/y/width/height 정수 + type enum).
 */
import { describe, it, expect } from 'vitest';
import {
  MockWatermarkDetector,
  mockDetectWatermark,
  getWatermarkDetectorMode,
} from '../../lib/cv/watermark-mock.js';

describe('mockDetectWatermark — 결정적 30% 감지 시뮬레이션', () => {
  it('① 동일 URL → 동일 결과 (결정성)', () => {
    const r1 = mockDetectWatermark('https://example.test/pet-padding.jpg');
    const r2 = mockDetectWatermark('https://example.test/pet-padding.jpg');
    expect(r1).toEqual(r2);
  });

  it('② 다른 URL → 다른 결과 (분산성)', () => {
    // 결정성 mock 이라 1개 차이로도 hash 가 충분히 다름.
    const r1 = mockDetectWatermark('https://example.test/padding-a.jpg');
    const r2 = mockDetectWatermark('https://example.test/padding-b.jpg');
    // 적어도 confidence 또는 hasWatermark 또는 regions 길이 중 하나는 달라야 함.
    const allEqual =
      r1.hasWatermark === r2.hasWatermark &&
      r1.confidence === r2.confidence &&
      r1.detectedRegions.length === r2.detectedRegions.length;
    expect(allEqual).toBe(false);
  });

  it('③ 30% 감지 분포 — 표본 100건 → 20~40 hasWatermark=true', () => {
    let detected = 0;
    for (let i = 0; i < 100; i += 1) {
      const r = mockDetectWatermark(`https://example.test/sample-${i}.jpg`);
      if (r.hasWatermark) detected += 1;
    }
    // 사용자 명세 "30% 감지" — 통계적 범위 [20, 40] 단언.
    expect(detected).toBeGreaterThanOrEqual(20);
    expect(detected).toBeLessThanOrEqual(40);
  });

  it('④ 검출 시 confidence ∈ [0.7, 0.95] 범위', () => {
    // 결정성 mock 에서 hasWatermark=true 인 케이스를 찾아서 단언.
    let detectedCount = 0;
    for (let i = 0; i < 50; i += 1) {
      const r = mockDetectWatermark(`https://example.test/wm-${i}.jpg`);
      if (r.hasWatermark) {
        expect(r.confidence).toBeGreaterThanOrEqual(0.7);
        expect(r.confidence).toBeLessThanOrEqual(0.95);
        expect(r.detectedRegions.length).toBeGreaterThan(0);
        detectedCount += 1;
      }
    }
    // 적어도 1건은 감지되어야 통계적 의미 — 50건 표본에서 약 15건 기대.
    expect(detectedCount).toBeGreaterThan(0);
  });

  it('⑤ 미검출 시 confidence ∈ [0.85, 0.99] 범위 + detectedRegions 빈 배열', () => {
    let undetectedCount = 0;
    for (let i = 0; i < 50; i += 1) {
      const r = mockDetectWatermark(`https://example.test/clean-${i}.jpg`);
      if (!r.hasWatermark) {
        expect(r.confidence).toBeGreaterThanOrEqual(0.85);
        expect(r.confidence).toBeLessThanOrEqual(0.99);
        expect(r.detectedRegions).toEqual([]);
        undetectedCount += 1;
      }
    }
    // 미검출이 다수 (약 70%) — 적어도 30건 이상 기대.
    expect(undetectedCount).toBeGreaterThan(20);
  });
});

describe('MockWatermarkDetector — 어댑터 클래스', () => {
  it('⑥ detectBatch — 입력 순서와 1:1 매칭 + 동일 결과', async () => {
    const detector = new MockWatermarkDetector();
    const urls = [
      'https://example.test/a.jpg',
      'https://example.test/b.jpg',
      'https://example.test/c.jpg',
    ];

    const batch = await detector.detectBatch(urls);
    expect(batch).toHaveLength(3);

    // 개별 호출과 결과 일치 단언.
    for (let i = 0; i < urls.length; i += 1) {
      const single = await detector.detect(urls[i]!);
      expect(batch[i]).toEqual(single);
    }

    // model 단언.
    expect(detector.model).toBe('mock');
    batch.forEach((r) => expect(r.model).toBe('mock'));
  });

  it('⑦ 빈 URL → fail-safe (hasWatermark=false, confidence=0, regions=[])', () => {
    const r = mockDetectWatermark('');
    expect(r.hasWatermark).toBe(false);
    expect(r.confidence).toBe(0);
    expect(r.detectedRegions).toEqual([]);
    expect(r.model).toBe('mock');
  });
});

describe('detectedRegions — 영역 좌표/타입 유효성', () => {
  it('⑧ 감지된 region 은 x/y/width/height 정수 + type enum (TEXT|LOGO|STAMP)', () => {
    // 감지된 케이스를 1건 이상 찾아서 영역 검증.
    let foundDetected = false;
    for (let i = 0; i < 50; i += 1) {
      const r = mockDetectWatermark(`https://example.test/wm-regions-${i}.jpg`);
      if (r.hasWatermark && r.detectedRegions.length > 0) {
        foundDetected = true;
        for (const region of r.detectedRegions) {
          // 좌표 정수 단언 (mock 은 deterministicInt 사용).
          expect(Number.isInteger(region.x)).toBe(true);
          expect(Number.isInteger(region.y)).toBe(true);
          expect(Number.isInteger(region.width)).toBe(true);
          expect(Number.isInteger(region.height)).toBe(true);

          // type enum 단언.
          expect(['TEXT', 'LOGO', 'STAMP']).toContain(region.type);

          // TEXT 타입은 text 필드 권장 (도매처 © 표시 mock).
          if (region.type === 'TEXT') {
            expect(typeof region.text === 'string' || region.text === undefined).toBe(true);
          }

          // 좌표 양수 (mock 시뮬레이션 범위 0~800/600).
          expect(region.x).toBeGreaterThanOrEqual(0);
          expect(region.y).toBeGreaterThanOrEqual(0);
          expect(region.width).toBeGreaterThan(0);
          expect(region.height).toBeGreaterThan(0);
        }
      }
    }
    expect(foundDetected).toBe(true);
  });
});

describe('getWatermarkDetectorMode — env 분기 (보조)', () => {
  it('미설정 → mock default', () => {
    const original = process.env.WATERMARK_DETECTOR_MODE;
    delete process.env.WATERMARK_DETECTOR_MODE;
    try {
      expect(getWatermarkDetectorMode()).toBe('mock');
    } finally {
      if (original !== undefined) process.env.WATERMARK_DETECTOR_MODE = original;
    }
  });

  it("'live' 명시 → live", () => {
    const original = process.env.WATERMARK_DETECTOR_MODE;
    process.env.WATERMARK_DETECTOR_MODE = 'live';
    try {
      expect(getWatermarkDetectorMode()).toBe('live');
    } finally {
      if (original !== undefined) process.env.WATERMARK_DETECTOR_MODE = original;
      else delete process.env.WATERMARK_DETECTOR_MODE;
    }
  });
});
