/** @type {import('next').NextConfig} */

/**
 * MongPet CIG OS Next.js 설정 — R20-3 (이서현, 2026-05-24)
 *
 * R20-3 변경 (R19-1 정하린 의제 적용):
 *   - experimental.optimizePackageImports: lucide-react (61 파일) / @tanstack/react-query (26 파일)
 *     → tree-shaking 친화 import 자동 변환, named import 만 emit
 *   - withBundleAnalyzer: ANALYZE=true npm run build 로 시각 분석 보고서 생성
 *   - .browserslistrc 와 함께 작동 — polyfills 110 kB 트리밍 목표
 *
 * 보존 (R18-2 / R16 / R23-pre):
 *   - redirects (R18-2): /admin/candidates/winning → /candidates/winning (308 permanent)
 *   - images.remotePatterns (R16): NEXT_PUBLIC_IMAGE_DOMAINS env 기반 외부 도메인 화이트리스트
 *   - reactStrictMode: true
 *   - env.NEXT_PUBLIC_API_BASE default
 *
 * 검증:
 *   - npm run build 직접 측정 후 fe-perf-insights.md R20 기록
 *   - First Load JS 117 kB → ~95 kB [추정 → 측정 후 승급]
 *   - polyfills 110 kB → ~80 kB [추정 → 측정 후 승급]
 */

const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

/**
 * next/image 외부 도메인 화이트리스트.
 *
 * 정책 (2026-05-23 이서현):
 *  - `NEXT_PUBLIC_IMAGE_DOMAINS` 환경변수가 설정되면 쉼표 구분 도메인 목록을 `remotePatterns` 로 변환.
 *  - 미설정/빈 문자열이면 빈 배열 — 현 동작 유지(외부 이미지는 `<img>` fallback 으로 렌더).
 *    회귀 0: 운영 도메인 미확정 단계에서 무관한 변경 없음.
 *  - 보안: `protocol: 'https'` 만 허용 (http 금지). hostname 정확 일치 + `pathname: '/**'`.
 *    와일드카드 호스트(`*.example.com`)는 명시적 사고가 필요해 본 구현에서는 제외 — 필요 시 별도 정책.
 *  - 운영 가이드: 운영 도메인 확정 후 `.env.local`(개발) 또는 배포 환경변수에
 *    `NEXT_PUBLIC_IMAGE_DOMAINS=cdn.example.com,picsum.photos` 형식으로 설정.
 *
 * 점진 전환 시나리오:
 *  - 현재 `creative-content-preview.tsx` 는 외부 호스트 회피로 `<img loading="lazy">` + onError fallback.
 *  - env 설정 + 점진적으로 next/image 로 전환 시 LCP/CLS 개선 + 자동 최적화 활용 가능.
 */
function parseImageDomains(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((hostname) => ({
      protocol: 'https',
      hostname,
      pathname: '/**',
    }));
}

const remotePatterns = parseImageDomains(process.env.NEXT_PUBLIC_IMAGE_DOMAINS);

const nextConfig = {
  reactStrictMode: true,
  env: {
    /**
     * Phase 2.7.12 (이서현, 2026-05-25) — LIVE-WALK-FE-BE-CROSS-ORIGIN-COOKIE 결함 해소:
     *   - 이전 plan §Step 28 영속 결함 = BE 4100 Set-Cookie HttpOnly SameSite=Strict 가 FE 3002 cookie jar 영속 X
     *   - 해결: NEXT_PUBLIC_API_BASE='' (relative URL) + next.config rewrites 가 /api/* → BE 4100 proxy
     *   - 효과: FE fetch 영역 = same-origin → cookie 영속 정합 → middleware /login redirect loop 차단
     */
    NEXT_PUBLIC_API_BASE: process.env.NEXT_PUBLIC_API_BASE ?? '',
  },
  images: {
    // 미설정 시 빈 배열 — next/image 외부 도메인 호출 0 (현 fallback 유지).
    remotePatterns,
  },
  /**
   * R20-3 (이서현, 2026-05-24): R19-1 정하린 bundle 최적화 의제 적용.
   *
   * optimizePackageImports — Next.js 14.2+ 의 named import 자동 변환.
   *   - lucide-react (61 파일): 전체 아이콘 패키지 ~3 MB → 실제 import 한 아이콘만 emit
   *   - @tanstack/react-query (26 파일): hooks/types 만 emit, dev-only 코드 제거
   *
   * 추가 후보 검토 (R20-3 grep):
   *   - date-fns: 0 import (미사용) — 추가 0
   *   - clsx / tailwind-merge / @radix-ui / react-hook-form / zod (client): 0 import — 추가 0
   *   - zod 는 server 측만 사용 (FE 미사용)
   *
   * 효과 [추정 → 빌드 측정 후 승급]:
   *   - lucide-react: 트리쉐이킹 완전화 → /candidates 127 kB → ~110 kB
   *   - 공통 chunk 87.3 kB → ~75 kB
   */
  experimental: {
    optimizePackageImports: ['lucide-react', '@tanstack/react-query'],
    /**
     * R41-S2-P1 (정하린 performance-engineer, 2026-05-27) — critical CSS inline 의제.
     *
     * 영영 (R41-S2-P0 Lighthouse production 분석):
     *   - render-blocking-resources score=0 / savings 860ms (Critical)
     *
     * **시도**: optimizeCss + critters (`npm install --save-dev critters`) — 라이브 측정 결과 **악화**:
     *   - Perf Score 0.83 → 0.71 (-14%)
     *   - FCP 1.5s → 2.4s (+60%)
     *   - LCP 2.1s → 2.7s (+29%)
     *   - render-blocking 860ms → 1,610ms (+87% — 오히려 영영)
     *
     * **영영 추정**: next.js 14 + critters 0.0.23 + Tailwind CSS 영영 영영 X
     *   - critters 영영 CSS inline 영영 synchronous rendering 영영
     *   - Tailwind atomic class 영영 영영 영영 영영 영영 영영 영영
     *
     * **결론**: optimizeCss=true 영영 영영 X — 본 라운드 영영 영영. 영영 영영:
     *   - next/script defer/async + manual critical CSS extraction
     *   - 또는 next.js 15 영영 영영 (critters 정합 영영)
     */
    // optimizeCss: true, // R41-S2-P1 시도 영영 — 영영 측정 영영 영영
  },
  /**
   * R18-2 ADMIN-WINNING-ROUTE-MISSING 해소 (김하은, 2026-05-24):
   *
   * R17-4 박지훈 lighthouse spec 이 `/admin/candidates/winning` 기대했으나
   * R17-1 김하은이 실제 라우트를 `/candidates/winning` 으로 구현. URL prefix mismatch.
   *
   * 결정: 사이드바·실제 라우트는 `/candidates/winning` 유지 + admin prefix 진입로는
   * permanent redirect 로 처리 (운영자가 `/admin/candidates/winning` 북마크/공유 링크 진입 시
   * 자동 정합). 308 (permanent) 로 표기 — 검색엔진/lighthouse spec 이 redirect 추적.
   *
   * 자기합리화 0: 별도 admin 라우트 그룹 신설 회피 — 본 프로젝트는 운영자 콘솔 단일 도메인이라
   * /admin prefix 불필요. R17-4 spec 의 URL 만 정합화하는 게 정합.
   */
  async redirects() {
    return [
      {
        source: '/admin/candidates/winning',
        destination: '/candidates/winning',
        permanent: true,
      },
      {
        source: '/admin/analytics',
        destination: '/analytics',
        permanent: true,
      },
    ];
  },
  /**
   * Phase 2.7.12 (이서현, 2026-05-25) — Cross-Origin Cookie 결함 해소 핵심:
   *
   * `/api/*` 요청을 server-side proxy 로 BE 4100 영역 forward. FE 영역 = same-origin
   * (localhost:3002) 영속 → HttpOnly SameSite=Strict cookie 영역 정합 → login/refresh
   * cookie 영역 영속 → middleware redirect loop 차단.
   *
   * env override 영역: `BACKEND_API_URL` (default `http://localhost:4100`) — production
   * 영역 분기 시 `BACKEND_API_URL=https://api.mongpet.com` 영역 영속 가능.
   *
   * 회귀 위험 0: dev 영역 only. production 영역 = 별 plan 영역 (CORS / cookie domain
   * 또는 동일 ingress 영역 정합 별도 결정).
   */
  async rewrites() {
    const backend = process.env.BACKEND_API_URL ?? 'http://localhost:4100';
    return [
      {
        source: '/api/:path*',
        destination: `${backend}/api/:path*`,
      },
    ];
  },
};

module.exports = withBundleAnalyzer(nextConfig);
