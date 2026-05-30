import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * vitest 설정 — 라우트 통합 테스트(fastify.inject)가 server/src/routes/* 를 import 하면
 * 그 라우트들이 `@shared/types/connector-contract.js` 를 transitively import 한다.
 * server/tsconfig.json 의 `@shared/*` path alias 를 vitest 에도 동일하게 제공한다.
 *
 * R11-3 (2026-05-24, 이서현) — FE 단위테스트 영역 추가:
 *   - include 에 `src/**\/__tests__/**\/*.test.ts` 추가하여 FE 순수 함수 (channel-fees, csv-export 등)
 *     도 동일 vitest run 으로 회귀 보호.
 *   - `@/*` path alias 도 tsconfig 와 동일하게 vitest 에 등록.
 *
 * (라우트 통합 테스트는 alias 미사용/사용 둘 다 호환, 회귀 0.)
 */
export default defineConfig({
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // server/src/**/*.test.ts (기존 통합) + src/**/__tests__/**/*.test.ts (R11-3 FE 신규)
    include: [
      'server/src/**/*.test.ts',
      'src/**/__tests__/**/*.test.ts',
    ],
    environment: 'node',
    /**
     * P4-② 정정 (2026-05-30) — 인코딩 손상 주석 복구 + 테스트 어댑터 mock 강제.
     *
     * 배경: 도매 어댑터(도매꾹/오너클랜)를 mock 으로 강제하지 않으면 sourcing 통합테스트가
     *   실제 외부 API 를 호출하여 429(Too Many Requests) + 5s timeout 으로 flaky 실패한다
     *   (factory 기본값은 'mock' 이나 .env 의 WHOLESALE_ADAPTER_MODE=live 가 우선됨).
     *
     * fix: vitest `env` 로 외부 어댑터 모드를 'mock' 으로 명시 주입 → factory 들이 mock 어댑터 선택.
     *   - WHOLESALE_ADAPTER_MODE: 도매꾹/오너클랜 (sourcing 검색)
     *   - TREND_ADAPTER_MODE: 네이버 데이터랩 (enrichment trendSignal) — .env live 우선 차단
     *   (이전 R41-Z 주석은 인코딩 손상으로 의도 불명 — 본 정정으로 클린 복구.)
     */
    env: { WHOLESALE_ADAPTER_MODE: 'mock', TREND_ADAPTER_MODE: 'mock', NODE_ENV: 'test' },
  },
});
