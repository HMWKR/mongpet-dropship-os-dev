/**
 * CV Factory 단위테스트 — R16-4 (이준혁, 2026-05-24).
 *
 * 검증 매트릭스:
 *   1. CV_ADAPTER_MODE=mock + HF_API_TOKEN 있음 → MockImageEmbeddingAdapter (mock 강제 우선)
 *   2. CV_ADAPTER_MODE 미설정 + HF_API_TOKEN 없음 → MockImageEmbeddingAdapter (기본 fallback)
 *   3. CV_ADAPTER_MODE=live + HF_API_TOKEN 없음 → throw (fail-fast)
 *   4. CV_ADAPTER_MODE=live + HF_API_TOKEN 있음 → ClipImageEmbeddingAdapter
 *   5. diagnoseAdapter — 각 분기별 진단 결과 정확성
 *   6. ClipImageEmbeddingAdapter 생성자 — 토큰 미주입 시 throw
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getImageEmbeddingAdapter, diagnoseAdapter } from '../../lib/cv/factory.js';
import { MockImageEmbeddingAdapter } from '../../lib/cv/mock.js';
import { ClipImageEmbeddingAdapter } from '../../lib/cv/clip.js';

describe('CV Factory — env 분기 (R16-4)', () => {
  let originalMode: string | undefined;
  let originalToken: string | undefined;

  beforeEach(() => {
    originalMode = process.env.CV_ADAPTER_MODE;
    originalToken = process.env.HF_API_TOKEN;
  });

  afterEach(() => {
    // env 복원 — 다른 테스트 격리.
    if (originalMode === undefined) delete process.env.CV_ADAPTER_MODE;
    else process.env.CV_ADAPTER_MODE = originalMode;
    if (originalToken === undefined) delete process.env.HF_API_TOKEN;
    else process.env.HF_API_TOKEN = originalToken;
  });

  it('CV_ADAPTER_MODE=mock + 토큰 있음 → Mock 어댑터 (mock 강제 우선)', () => {
    process.env.CV_ADAPTER_MODE = 'mock';
    process.env.HF_API_TOKEN = 'hf_xxx_dummy';
    const adapter = getImageEmbeddingAdapter();
    expect(adapter).toBeInstanceOf(MockImageEmbeddingAdapter);
    expect(adapter.model).toBe('mock');
  });

  it('미설정 + 토큰 없음 → Mock 어댑터 (default fallback)', () => {
    delete process.env.CV_ADAPTER_MODE;
    delete process.env.HF_API_TOKEN;
    const adapter = getImageEmbeddingAdapter();
    expect(adapter).toBeInstanceOf(MockImageEmbeddingAdapter);
  });

  it('CV_ADAPTER_MODE=live + 토큰 없음 → throw (fail-fast)', () => {
    process.env.CV_ADAPTER_MODE = 'live';
    delete process.env.HF_API_TOKEN;
    expect(() => getImageEmbeddingAdapter()).toThrow(/HF_API_TOKEN 미설정/);
  });

  it('미설정 + 토큰 있음 → CLIP 어댑터 (편의 활성)', () => {
    delete process.env.CV_ADAPTER_MODE;
    process.env.HF_API_TOKEN = 'hf_xxx_dummy';
    const adapter = getImageEmbeddingAdapter();
    expect(adapter).toBeInstanceOf(ClipImageEmbeddingAdapter);
    expect(adapter.model).toBe('clip-vit-b32');
  });

  it('CV_ADAPTER_MODE=live + 토큰 있음 → CLIP 어댑터', () => {
    process.env.CV_ADAPTER_MODE = 'live';
    process.env.HF_API_TOKEN = 'hf_xxx_dummy';
    const adapter = getImageEmbeddingAdapter({ modelType: 'clip-vit-l14' });
    expect(adapter).toBeInstanceOf(ClipImageEmbeddingAdapter);
    expect(adapter.model).toBe('clip-vit-l14');
  });
});

describe('diagnoseAdapter — 환경 진단', () => {
  let originalMode: string | undefined;
  let originalToken: string | undefined;

  beforeEach(() => {
    originalMode = process.env.CV_ADAPTER_MODE;
    originalToken = process.env.HF_API_TOKEN;
  });

  afterEach(() => {
    if (originalMode === undefined) delete process.env.CV_ADAPTER_MODE;
    else process.env.CV_ADAPTER_MODE = originalMode;
    if (originalToken === undefined) delete process.env.HF_API_TOKEN;
    else process.env.HF_API_TOKEN = originalToken;
  });

  it('mock 강제 → mode=mock', () => {
    process.env.CV_ADAPTER_MODE = 'mock';
    process.env.HF_API_TOKEN = 'hf_xxx';
    const diag = diagnoseAdapter();
    expect(diag.mode).toBe('mock');
    expect(diag.model).toBe('mock');
    expect(diag.reason).toContain('CV_ADAPTER_MODE=mock');
    expect(diag.hasHfToken).toBe(true);
  });

  it('live + 토큰 없음 → mock fallback (fail-safe 진단)', () => {
    process.env.CV_ADAPTER_MODE = 'live';
    delete process.env.HF_API_TOKEN;
    const diag = diagnoseAdapter();
    expect(diag.mode).toBe('mock');
    expect(diag.reason).toContain('fail-safe');
    expect(diag.hasHfToken).toBe(false);
  });

  it('토큰 있음 → live + CLIP', () => {
    delete process.env.CV_ADAPTER_MODE;
    process.env.HF_API_TOKEN = 'hf_xxx';
    const diag = diagnoseAdapter();
    expect(diag.mode).toBe('live');
    expect(diag.model).toBe('clip-vit-b32');
    expect(diag.hasHfToken).toBe(true);
  });

  it('기본 (전부 미설정) → mock', () => {
    delete process.env.CV_ADAPTER_MODE;
    delete process.env.HF_API_TOKEN;
    const diag = diagnoseAdapter();
    expect(diag.mode).toBe('mock');
    expect(diag.model).toBe('mock');
    expect(diag.hasHfToken).toBe(false);
  });
});

describe('ClipImageEmbeddingAdapter — 생성자 가드', () => {
  it('apiToken 옵션 명시 시 env 무관 생성 가능', () => {
    const adapter = new ClipImageEmbeddingAdapter('clip-vit-b32', { apiToken: 'test-token' });
    expect(adapter.model).toBe('clip-vit-b32');
  });

  it('apiToken 미주입 + HF_API_TOKEN 미설정 → throw', () => {
    const original = process.env.HF_API_TOKEN;
    delete process.env.HF_API_TOKEN;
    try {
      expect(() => new ClipImageEmbeddingAdapter('clip-vit-b32')).toThrow(/HF_API_TOKEN 미설정/);
    } finally {
      if (original !== undefined) process.env.HF_API_TOKEN = original;
    }
  });

  it('빈 문자열 토큰 → throw', () => {
    expect(() => new ClipImageEmbeddingAdapter('clip-vit-b32', { apiToken: '   ' })).toThrow(
      /HF_API_TOKEN 미설정/,
    );
  });

  it('clip-vit-l14 모델 지정 가능', () => {
    const adapter = new ClipImageEmbeddingAdapter('clip-vit-l14', { apiToken: 'test-token' });
    expect(adapter.model).toBe('clip-vit-l14');
  });
});
