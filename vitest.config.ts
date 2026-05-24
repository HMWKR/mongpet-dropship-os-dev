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
  },
});
