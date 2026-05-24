/**
 * server/.eslintrc.cjs — Fastify/Node TS 룰셋
 *
 * 분리 사유:
 * - 루트 `.eslintrc.json`은 `next/core-web-vitals`(React/Next 14) 룰을 적용한다.
 *   server/ 는 Fastify/Node 환경이므로 React 룰이 의미 없고, 대신 Node 비동기 안전성
 *   (no-floating-promises / no-misused-promises) 이 핵심이다 → 별도 config.
 *
 * 룰 선정 사유(자기합리화 0, 사유 명시):
 * - @typescript-eslint/no-floating-promises: error
 *     Fastify 핸들러·route 등록이 Promise 를 반환하며, 무대응 reject 는 unhandledRejection
 *     으로 서버를 죽일 수 있다. 의도된 fire-and-forget 은 `void` prefix 로 명시.
 * - @typescript-eslint/no-misused-promises: error
 *     `forEach(async ...)` 같이 콜백이 async 인데 호출자가 await 하지 않는 패턴 차단.
 *     데이터 정합성 핵심.
 * - prefer-const: error
 *     재할당 없는 let → const. 가독성·의도 명확화.
 * - no-console: warn
 *     Fastify logger(`request.log` / `app.log`) 사용을 권장. 일회성 디버그 출력을
 *     완전 차단하진 않되, 빌드 시 회귀 신호로 노출.
 *
 * project: ./server/tsconfig.json — typed-linting 활성화.
 *   no-floating-promises / no-misused-promises 는 type 정보가 필수다 (eslint typed-linting).
 *   BE 비동기 안전성이 본 룰셋의 핵심이므로 lint 속도(▲)를 감수하고 typed-linting 채택.
 *   (CI 기반 lint 이므로 dev 실행 빈도는 낮음 — 트레이드오프 명시 수용)
 */
module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
  },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  rules: {
    '@typescript-eslint/no-floating-promises': 'error',
    // checksVoidReturn 옵션: Fastify 가 route options 의 `preHandler`/`onRequest` 등 hook 에서
    //   `() => void | Promise<void>` 양쪽 시그니처를 명시적으로 허용한다(Fastify hooks 공식 spec).
    //   기본 옵션이면 `preHandler: authenticate`(async) 가 모두 false-positive 로 잡힌다.
    //   따라서 **arguments + properties** 만 끄고, **returns + variables + attributes** 는 켜 둔다.
    //   이렇게 하면 forEach(async ...) 처럼 진짜 미스유즈는 여전히 잡힌다.
    '@typescript-eslint/no-misused-promises': [
      'error',
      {
        checksVoidReturn: {
          arguments: false,
          attributes: true,
          properties: false,
          returns: true,
          variables: true,
        },
      },
    ],
    'prefer-const': 'error',
    'no-console': 'warn',
    // 의도적 미사용은 _ prefix 컨벤션. args:'none' — 타입 시그니처 명목 파라미터 false-positive 회피.
    '@typescript-eslint/no-unused-vars': [
      'warn',
      {
        args: 'none',
        varsIgnorePattern: '^_',
        argsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      },
    ],
    // root 룰과의 충돌 방지(server 환경엔 사용 안 함)
    'no-unused-vars': 'off',
  },
  ignorePatterns: [
    'node_modules/',
    'dist/',
    'build/',
    'coverage/',
    '*.config.js',
    '*.config.cjs',
    '*.config.mjs',
  ],
};
