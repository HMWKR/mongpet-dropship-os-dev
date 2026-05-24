/**
 * csv-export 단위테스트 (R11-3, 이서현).
 *
 * 회귀 보호:
 *   - escapeCsvCell — RFC 4180 escape (콤마/큰따옴표/줄바꿈)
 *   - formatCsvDate — ISO → 'YYYY-MM-DD HH:mm'
 *   - candidateToRow — 19컬럼 raw 배열 생성
 *   - buildCandidatesCsv — BOM + CRLF + 헤더 19개
 *   - buildCsvFilename — 'candidates-YYYYMMDD-HHmm.csv' 패턴
 */
import { describe, it, expect } from 'vitest';
import {
  CSV_HEADERS,
  buildCandidatesCsv,
  buildCsvFilename,
  candidateToRow,
  escapeCsvCell,
  formatCsvDate,
} from '@/lib/csv-export';
import type { SourcingCandidate } from '@/types';

describe('CSV_HEADERS — 19컬럼 한국어 헤더', () => {
  it('정확히 19개', () => {
    expect(CSV_HEADERS).toHaveLength(19);
  });
  it('필수 컬럼 — 상품명/카테고리/공급가/권장 판매가/마진율(%)', () => {
    expect(CSV_HEADERS[0]).toBe('상품명');
    expect(CSV_HEADERS[1]).toBe('카테고리');
    expect(CSV_HEADERS[2]).toBe('공급가');
    expect(CSV_HEADERS[3]).toBe('권장 판매가');
    expect(CSV_HEADERS[4]).toBe('마진율(%)');
  });
  it('권리/상태/플랫폼/공급자 한국어', () => {
    expect(CSV_HEADERS[7]).toBe('이미지 권리');
    expect(CSV_HEADERS[8]).toBe('상세설명 권리');
    expect(CSV_HEADERS[9]).toBe('상태');
    expect(CSV_HEADERS[10]).toBe('플랫폼');
    expect(CSV_HEADERS[11]).toBe('공급자(이름)');
  });
  it('마지막 컬럼 생성일', () => {
    expect(CSV_HEADERS[18]).toBe('생성일');
  });
});

describe('escapeCsvCell', () => {
  it('단순 문자열 — escape 0', () => {
    expect(escapeCsvCell('강아지 패딩')).toBe('강아지 패딩');
  });
  it('null/undefined → 빈 문자열', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });
  it('숫자 → 문자열 변환', () => {
    expect(escapeCsvCell(15184)).toBe('15184');
    expect(escapeCsvCell(0)).toBe('0');
  });
  it('콤마 포함 — 큰따옴표로 wrap', () => {
    expect(escapeCsvCell('의류, 패딩')).toBe('"의류, 패딩"');
  });
  it('큰따옴표 포함 — 두 번 escape + wrap', () => {
    expect(escapeCsvCell('상품 "베스트"')).toBe('"상품 ""베스트"""');
  });
  it('줄바꿈 포함 — wrap', () => {
    expect(escapeCsvCell('첫줄\n둘째줄')).toBe('"첫줄\n둘째줄"');
    expect(escapeCsvCell('cr\r포함')).toBe('"cr\r포함"');
  });
});

describe('formatCsvDate', () => {
  it('ISO 문자열 → YYYY-MM-DD HH:mm (로컬 timezone 기반)', () => {
    // 2026-05-24T05:30:00.000Z (KST = UTC+9) → 2026-05-24 14:30 (KST 환경 가정)
    // CI 가 다른 TZ 일 수 있으므로 패턴만 검증
    const result = formatCsvDate('2026-05-24T05:30:00.000Z');
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });
  it('undefined/빈 문자열 → 빈 문자열', () => {
    expect(formatCsvDate(undefined)).toBe('');
    expect(formatCsvDate('')).toBe('');
  });
  it('잘못된 ISO → 빈 문자열', () => {
    expect(formatCsvDate('not-a-date')).toBe('');
  });
});

const MOCK_CANDIDATE: SourcingCandidate = {
  id: 'cand-1',
  runId: 'run-1',
  snapshotId: 'snap-1',
  status: 'NEW',
  product: {
    title: '강아지 패딩 점퍼',
    categoryPath: ['APPAREL', 'PADDING'],
    kind: 'APPAREL',
    platform: 'DOMEGGOOK',
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'UNCLEAR',
  },
  pricing: {
    supplyPrice: 10000,
    shippingFee: 2500,
    recommendedSalePrice: 18000,
    targetMarginRate: 0.4,
  },
  compliance: {
    kcNumber: 'KC-12345',
    material: '폴리에스터',
    manufacturer: '한국제조',
    countryOfOrigin: '대한민국',
  },
  score: {
    id: 'sc-1',
    candidateId: 'cand-1',
    score: 78.5,
    confidence: 'HIGH',
    marginRate: 0.42,
    breakdown: {},
  },
  createdAt: '2026-05-24T05:30:00.000Z',
  updatedAt: '2026-05-24T05:30:00.000Z',
};

describe('candidateToRow / 19 cells', () => {
  it('정확히 19개 셀', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row).toHaveLength(19);
  });

  it('상품명 / 카테고리 / 공급가 / 권장가 / 마진율 정확', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[0]).toBe('강아지 패딩 점퍼');
    expect(row[1]).toBe('APPAREL / PADDING');
    expect(row[2]).toBe('10000');
    expect(row[3]).toBe('18000');
    expect(row[4]).toBe('40.0'); // 0.4 × 100
  });

  it('기회점수 / 신뢰도', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[5]).toBe('78.5');
    expect(row[6]).toBe('HIGH');
  });

  it('권리 한국어 변환 — CLEAR=확인됨, UNCLEAR=불명확', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[7]).toBe('확인됨'); // 이미지 권리
    expect(row[8]).toBe('불명확'); // 상세설명 권리
  });

  it('상태 / 플랫폼 한국어 변환', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[9]).toBe('신규'); // NEW
    expect(row[10]).toBe('도매매'); // DOMEGGOOK
  });

  it('공급자 미제공 시 빈 셀', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[11]).toBe(''); // 공급자 이름
    expect(row[12]).toBe(''); // 공급자 위치
    expect(row[13]).toBe(''); // 배송일
    expect(row[14]).toBe(''); // MOQ
    expect(row[15]).toBe(''); // 검증여부
    expect(row[16]).toBe(''); // 평점
  });

  it('KC 인증 / 생성일', () => {
    const row = candidateToRow(MOCK_CANDIDATE);
    expect(row[17]).toBe('KC-12345');
    expect(row[18]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it('권리 미제공 시 UNKNOWN(미확인) fallback', () => {
    const c2: SourcingCandidate = {
      ...MOCK_CANDIDATE,
      product: { ...MOCK_CANDIDATE.product, imageRightsStatus: undefined, descriptionRightsStatus: undefined },
    };
    const row = candidateToRow(c2);
    expect(row[7]).toBe('미확인');
    expect(row[8]).toBe('미확인');
  });

  it('확장 supplier 메타가 들어오면 채워짐', () => {
    const c3: SourcingCandidate = {
      ...MOCK_CANDIDATE,
      product: {
        ...MOCK_CANDIDATE.product,
        // BE 향후 emit 가정
        ...({
          supplier: { name: '베스트도매', location: '서울 동대문', rating: 4.7 },
          shippingDays: 3,
          moq: 10,
          verified: true,
        } as unknown as Record<string, never>),
      },
    };
    const row = candidateToRow(c3);
    expect(row[11]).toBe('베스트도매');
    expect(row[12]).toBe('서울 동대문');
    expect(row[13]).toBe('3일');
    expect(row[14]).toBe('10');
    expect(row[15]).toBe('Y');
    expect(row[16]).toBe('4.7');
  });
});

describe('buildCandidatesCsv', () => {
  it('첫 문자는 UTF-8 BOM(\\uFEFF)', () => {
    const csv = buildCandidatesCsv([MOCK_CANDIDATE]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('헤더 19개 + 데이터 1행 = 2 줄(CRLF 구분)', () => {
    const csv = buildCandidatesCsv([MOCK_CANDIDATE]);
    const body = csv.slice(1); // BOM 제거
    const lines = body.split('\r\n');
    expect(lines).toHaveLength(2); // 헤더 + 1행
  });

  it('헤더 라인에 19컬럼 모두 포함', () => {
    const csv = buildCandidatesCsv([MOCK_CANDIDATE]);
    const headerLine = csv.slice(1).split('\r\n')[0];
    for (const header of CSV_HEADERS) {
      expect(headerLine).toContain(header);
    }
  });

  it('빈 배열 → BOM + 헤더만(데이터 0행)', () => {
    const csv = buildCandidatesCsv([]);
    const body = csv.slice(1);
    expect(body.split('\r\n')).toHaveLength(1);
  });

  it('여러 후보 — 줄 수 = 1(헤더) + N', () => {
    const csv = buildCandidatesCsv([MOCK_CANDIDATE, MOCK_CANDIDATE, MOCK_CANDIDATE]);
    const body = csv.slice(1);
    expect(body.split('\r\n')).toHaveLength(4); // 헤더 + 3
  });

  it('상품명에 콤마 포함 시 wrap', () => {
    const c2: SourcingCandidate = {
      ...MOCK_CANDIDATE,
      product: { ...MOCK_CANDIDATE.product, title: '강아지 패딩, 시즌2' },
    };
    const csv = buildCandidatesCsv([c2]);
    expect(csv).toContain('"강아지 패딩, 시즌2"');
  });
});

describe('buildCsvFilename', () => {
  it('default prefix = candidates', () => {
    const fn = buildCsvFilename();
    expect(fn).toMatch(/^candidates-\d{8}-\d{4}\.csv$/);
  });

  it('커스텀 prefix', () => {
    const fn = buildCsvFilename('export');
    expect(fn).toMatch(/^export-\d{8}-\d{4}\.csv$/);
  });
});
