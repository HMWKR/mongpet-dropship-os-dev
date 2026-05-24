/**
 * SVG XSS Sanitizer 단위테스트 — R16-4 (이준혁, 2026-05-24).
 *
 * 검증 매트릭스:
 *   1. 정상 SVG (script/foreignObject/onclick/javascript: 없음) → safe=true
 *   2. <script> 태그 검출 → safe=false + 사유
 *   3. <foreignObject> 태그 검출 → safe=false
 *   4. on* 이벤트 핸들러 검출 → safe=false
 *   5. javascript: URL 검출 → safe=false
 *   6. 대소문자 우회 시도 (SCRIPT/Script/sCripT) 모두 검출
 *   7. data:text/html URI 검출 → safe=false
 *   8. 다중 위협 동시 검출 → reasons 누적
 *   9. 빈 SVG → safe=true (fail-safe)
 *  10. UTF-8 디코딩 (Buffer 입력)
 */
import { describe, it, expect } from 'vitest';
import { scanSvgForXss, sanitizeSvgBuffer } from '../../lib/security/svg-sanitize.js';

describe('scanSvgForXss — 정상 SVG', () => {
  it('정상 SVG (단순 도형) → safe=true', () => {
    const svg = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <rect x="10" y="10" width="80" height="80" fill="#ff0000"/>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('정상 SVG (path/text 포함) → safe=true', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/>
      <text x="50" y="50">강아지</text>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(true);
  });
});

describe('scanSvgForXss — 악성 SVG 4 케이스 (사용자 명세 R16-4)', () => {
  it('악성 케이스 1: <script> 태그 → safe=false + script 사유', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">
      <script>alert('XSS')</script>
      <rect width="100" height="100"/>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('script'))).toBe(true);
  });

  it('악성 케이스 2: <foreignObject> 태그 → safe=false', () => {
    // foreignObject 는 SVG 내부 임의 HTML 임베드 표면 — iframe/object 등 XSS 우회 벡터.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">
      <foreignObject width="100" height="100">
        <body xmlns="http://www.w3.org/1999/xhtml"><iframe src="evil.com"/></body>
      </foreignObject>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('foreignObject'))).toBe(true);
  });

  it('악성 케이스 3: onclick/onload 이벤트 핸들러 → safe=false', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert('XSS')">
      <rect onclick="document.cookie='stolen'" width="100" height="100"/>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('이벤트 핸들러') || r.includes('on*'))).toBe(true);
  });

  it('악성 케이스 4: javascript: URL → safe=false', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">
      <a xlink:href="javascript:alert('XSS')">
        <rect width="100" height="100"/>
      </a>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('javascript'))).toBe(true);
  });
});

describe('scanSvgForXss — 우회 시도 방어', () => {
  it('대소문자 우회 (SCRIPT/Script/sCripT) 모두 검출', () => {
    for (const variant of ['<SCRIPT>alert(1)</SCRIPT>', '<Script>x</Script>', '<sCripT>y</sCripT>']) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg">${variant}</svg>`;
      const result = scanSvgForXss(svg);
      expect(result.safe).toBe(false);
    }
  });

  it('공백/속성 우회 (<script type="text/javascript">) 검출', () => {
    const svg = `<svg><script type="text/javascript" defer>alert(1)</script></svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
  });

  it('vbscript: URL 검출 (IE 잔재 defense-in-depth)', () => {
    const svg = `<svg><a href="vbscript:msgbox('x')"><rect/></a></svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('vbscript'))).toBe(true);
  });

  it('data:text/html URI 검출', () => {
    const svg = `<svg><a href="data:text/html,<script>alert(1)</script>"><rect/></a></svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('data:text/html'))).toBe(true);
  });

  it('다중 위협 동시 → reasons 누적 (≥ 2건)', () => {
    const svg = `<svg onclick="evil()">
      <script>x</script>
      <a href="javascript:alert(1)"><rect/></a>
    </svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.length).toBeGreaterThanOrEqual(3);
  });
});

describe('scanSvgForXss — edge case', () => {
  it('빈 문자열 → safe=true (fail-safe)', () => {
    const result = scanSvgForXss('');
    expect(result.safe).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('script 닫힘 태그 단독도 검출 (페어 가드)', () => {
    // 열림 태그가 우회되어도 닫힘 태그는 잡힘.
    const svg = `<svg>some content</script></svg>`;
    const result = scanSvgForXss(svg);
    expect(result.safe).toBe(false);
    expect(result.reasons.some((r) => r.includes('script 닫힘'))).toBe(true);
  });
});

describe('sanitizeSvgBuffer — Buffer → string UTF-8 디코딩', () => {
  it('정상 SVG Buffer → safe=true', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>`;
    const buf = Buffer.from(svg, 'utf-8');
    const result = sanitizeSvgBuffer(buf);
    expect(result.safe).toBe(true);
  });

  it('악성 SVG Buffer → safe=false', () => {
    const svg = `<svg><script>alert(1)</script></svg>`;
    const buf = Buffer.from(svg, 'utf-8');
    const result = sanitizeSvgBuffer(buf);
    expect(result.safe).toBe(false);
  });

  it('UTF-8 한글 콘텐츠 포함 SVG → safe=true', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text>강아지 패딩</text></svg>`;
    const buf = Buffer.from(svg, 'utf-8');
    const result = sanitizeSvgBuffer(buf);
    expect(result.safe).toBe(true);
  });
});
