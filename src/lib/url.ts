/**
 * URL 안전 헬퍼 — XSS/SSRF 방지 (CR-fix B6-1, frontend-review 2026-05-26, 조현우).
 *
 * 문제:
 *   BE 응답 또는 운영자 수동 입력의 외부 URL (landingUrl / videoUrl / website /
 *   sourceUrl / externalUrl / matchUrl / fileUrl 등) 9+ 위치에서 `<a href={url}>` 직접 사용.
 *   scheme 검증 0건 → `javascript:` 또는 `data:` URL 주입 시 운영자 클릭으로 동일 출처 스크립트 실행 표면.
 *
 * 정책:
 *   - `http://` / `https://` 만 통과.
 *   - `mailto:` / `tel:` 은 외부 통신 컨텍스트라 차단 (의도적 사용처 별 PR 의제).
 *   - 그 외 모든 scheme (`javascript:` / `data:` / `vbscript:` / `file:` / blob: / about: 등) → undefined 반환.
 *   - URL 파싱 실패 (잘못된 형식, 빈 문자열, undefined) → undefined.
 *   - 호출자가 undefined fallback 처리 (예: 링크 비활성, placeholder).
 *
 * 사용:
 *   ```tsx
 *   const safe = safeExternalHref(payload.landingUrl);
 *   {safe ? (
 *     <a href={safe} target="_blank" rel="noopener noreferrer">방문</a>
 *   ) : (
 *     <span className="text-slate-400">유효하지 않은 URL</span>
 *   )}
 *   ```
 *
 * 또는 inline:
 *   ```tsx
 *   <a href={safeExternalHref(url) ?? '#'} onClick={(e) => !safeExternalHref(url) && e.preventDefault()}>
 *   ```
 *
 * 부수 효과:
 *   - URL 파싱 정상화 (trailing 공백 trim, 정규화).
 *   - 의도치 않은 protocol-relative URL (`//cdn.example.com`) 차단 — `new URL` 베이스 미주입 시 throw.
 *
 * 한계:
 *   - 도메인 화이트리스트는 별 정책 (`ALLOWED_EXTERNAL_HOSTS` env 또는 `images.remotePatterns` 분리).
 *   - data:image/* 차단으로 base64 이미지 src 사용 불가 (의도). `<img>` 의 src 는 별 헬퍼 의제.
 *   - SSRF 방어 표면 (private IP / localhost) 은 본 헬퍼 범위 외 — BE 측 책임.
 */
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function safeExternalHref(url: string | null | undefined): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (trimmed.length === 0) return undefined;
  try {
    // `new URL` 은 절대 URL 만 파싱 — relative 또는 protocol-relative 는 throw.
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return undefined;
    }
    // 정규화된 URL 문자열 반환 (input 의 trailing 공백 등 제거).
    return parsed.toString();
  } catch {
    // 잘못된 URL 형식 — relative, protocol-relative, malformed 등.
    return undefined;
  }
}

/**
 * 이미지 src 안전 헬퍼 — CR-fix W6-4 (조현우).
 *   `<img src>` 컨텍스트는 스크립트 실행 안 함 (브라우저 차단)이나, 외부 호스트 트래킹/IP 노출/SSRF 보조 표면.
 *   `data:image/*` 는 허용 (base64 인라인 placeholder), `data:text/html` 등 비-이미지 mime 은 차단.
 *   http/https 통과, 그 외 차단.
 */
const ALLOWED_DATA_MIME_PREFIXES = ['data:image/'];

export function safeImageSrc(src: string | null | undefined): string | undefined {
  if (!src || typeof src !== 'string') return undefined;
  const trimmed = src.trim();
  if (trimmed.length === 0) return undefined;

  // data:image/* 허용 (blur placeholder / svg placeholder 등 BE 측 영속 가능).
  if (trimmed.startsWith('data:')) {
    return ALLOWED_DATA_MIME_PREFIXES.some((p) => trimmed.startsWith(p)) ? trimmed : undefined;
  }

  // http/https 절대 URL 만 통과.
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}
