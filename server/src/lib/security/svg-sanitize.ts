/**
 * SVG XSS Sanitizer — multipart upload (image/svg+xml) 안전 검증.
 *
 * **R16-4 (2026-05-24, 이준혁)** — SVG 업로드 보안 가드.
 *
 * 배경: R15-2 multipart upload 라우트가 `image/svg+xml` MIME 허용.
 *   SVG 는 XML 기반이라 JS 실행 표면 다수 — script/foreignObject/event handler/javascript: URL.
 *   운영자 환경(브라우저) 에서 SVG 가 미리보기로 렌더링되면 stored XSS 위협.
 *
 * 정책 (사용자 명세 — R16-4):
 *   - <script> 태그 (대소문자 무관) 제거 또는 거부.
 *   - <foreignObject> 태그 (HTML 임베드 표면) 제거 또는 거부.
 *   - on* 이벤트 핸들러 속성 (onclick/onload/onerror/onmouseover 등) 제거.
 *   - javascript: / data:text/html / vbscript: URL 제거.
 *   - sanitize 실패 (위협 검출) → 415 UNSUPPORTED_MEDIA_TYPE 응답.
 *
 * 구현 결정 — isomorphic-dompurify 미사용:
 *   ① JSDOM 의존 (~20MB cold start) 회피.
 *   ② vitest 환경 추가 표면 회피.
 *   ③ SVG XSS 안전 화이트리스트는 명확 — 정규식 + 케이스 무관 매칭으로 충분.
 *   ④ 자기합리화 회피: "정규식은 HTML 파싱에 부적합" 차단 — 본 함수는 *위협 감지* 가 목적.
 *      sanitize 결과 신뢰 X — `safe=false` 시 415 거부가 정공법 (DOMPurify 도 거부 모드 권장).
 *
 * **자기합리화 회피**: "운영자가 직접 업로드하니 신뢰 가능" 차단 — 운영자가 도매처 SVG 를
 *   1차 검증 없이 업로드할 위험 + 향후 FE Dropzone 일반 사용자 노출 시 stored XSS.
 *   Defense-in-depth — MIME 검증 (4종) + SVG sanitize 가드 + CSP (FE) 3중 방어.
 */

/**
 * SVG XSS 위협 감지 — 위협이 있으면 reasons 배열 반환.
 *
 * @param svg SVG 파일 바이너리 (UTF-8 디코딩 후 검사)
 * @returns { safe: boolean, reasons: string[] } — safe=true 면 reasons 빈 배열.
 *
 * 검증 정책 (사용자 명세):
 *   - script/foreignObject 태그 검출 (열림 태그만 — 닫힘 태그 단독은 무해)
 *   - on* 이벤트 핸들러 속성 검출 (대소문자 무관)
 *   - javascript:/vbscript:/data:text/html 스킴 URL 검출
 *
 * 검출 시 reasons 에 사람이 읽을 수 있는 사유 누적 (응답 메시지 시드).
 */
export interface SvgScanResult {
  safe: boolean;
  reasons: string[];
}

export function scanSvgForXss(svgContent: string): SvgScanResult {
  const reasons: string[] = [];
  if (!svgContent || svgContent.length === 0) {
    // 빈 SVG — 위협 0 이지만 검증 의미 없음. fail-safe true 반환 (호출자가 빈 파일 별도 가드).
    return { safe: true, reasons: [] };
  }

  // ─── 1. <script> 태그 검출 ────────────────────────────────────────────────
  // 케이스 무관 + 공백/속성/탭/개행 모두 허용.
  // 정규식 — < 다음 공백 0+ → script → 공백/탭/개행/속성/태그종료 중 하나.
  // 자기합리화 회피: "<script>" 만 검사하면 우회 가능 — `<script\n type="...">` 도 매치 필요.
  if (/<\s*script\b[^>]*>/i.test(svgContent)) {
    reasons.push('script 태그 검출');
  }
  // 닫는 태그 단독도 검출 (열림 태그가 어떤 우회로 회피되어도 닫힘 태그는 잡힘 — 페어 가드).
  if (/<\s*\/\s*script\s*>/i.test(svgContent)) {
    reasons.push('script 닫힘 태그 검출');
  }

  // ─── 2. <foreignObject> 태그 검출 (HTML 임베드 표면) ─────────────────────
  // SVG 내부에서 임의 HTML 렌더링 가능 → XSS 벡터 다수 (iframe/object/embed 등).
  if (/<\s*foreignObject\b[^>]*>/i.test(svgContent)) {
    reasons.push('foreignObject 태그 검출');
  }

  // ─── 3. on* 이벤트 핸들러 속성 검출 ──────────────────────────────────────
  // 대표 핸들러 화이트리스트가 아니라 *블랙리스트 패턴* — on + 영문 + = 형식 전 매칭.
  // 자기합리화 회피: "onclick 만 검사" 차단 — onload/onerror/onmouseover/onkeydown/onfocus 등 50+.
  //   정규식 \son[a-zA-Z]+\s*= 패턴이 정공법.
  if (/\son[a-zA-Z][a-zA-Z0-9]*\s*=/i.test(svgContent)) {
    reasons.push('이벤트 핸들러 속성 검출 (on*)');
  }

  // ─── 4. javascript: URL 검출 ──────────────────────────────────────────────
  // href/xlink:href 속성에 javascript: 스킴 사용 시 클릭 시 JS 실행.
  // 정규식 — 공백/탭 허용 (`java script:` 같은 분리 우회는 브라우저가 거부하지만 방어적으로 \s* 허용).
  if (/javascript\s*:/i.test(svgContent)) {
    reasons.push('javascript: 스킴 URL 검출');
  }

  // ─── 5. vbscript: URL 검출 (IE 잔재 — defense-in-depth) ─────────────────
  if (/vbscript\s*:/i.test(svgContent)) {
    reasons.push('vbscript: 스킴 URL 검출');
  }

  // ─── 6. data:text/html URL 검출 (HTML 임베드 표면) ───────────────────────
  if (/data\s*:\s*text\s*\/\s*html/i.test(svgContent)) {
    reasons.push('data:text/html URI 검출');
  }

  return {
    safe: reasons.length === 0,
    reasons,
  };
}

/**
 * SVG 파일 Buffer → UTF-8 디코딩 + XSS 위협 스캔 통합 헬퍼.
 *
 * @param buf SVG 파일 바이너리
 * @returns SvgScanResult
 *
 * 사용 패턴 (image-search.ts upload 라우트):
 *   ```typescript
 *   if (mp.mimetype === 'image/svg+xml') {
 *     const scan = sanitizeSvgBuffer(buf);
 *     if (!scan.safe) {
 *       return reply.status(415).send(fail('UNSUPPORTED_MEDIA_TYPE', ...));
 *     }
 *   }
 *   ```
 *
 * 자기합리화 회피: "Buffer → string 디코딩 비용" 차단 — 5MB 상한 + UTF-8 검증으로 안전.
 *   SVG 는 텍스트 형식이라 디코딩 부담 무시 가능.
 */
export function sanitizeSvgBuffer(buf: Buffer): SvgScanResult {
  // UTF-8 디코딩 — SVG 는 XML 기반이라 표준 UTF-8.
  // Buffer.toString('utf-8') 은 invalid byte 를 replacement char 로 치환 — 검사 영향 0.
  const text = buf.toString('utf-8');
  return scanSvgForXss(text);
}
