/**
 * CSV/Excel export — 후보 목록 19컬럼 한국어 헤더 + UTF-8 BOM (이서현, R11-3 P1-13).
 *
 * 사용 흐름:
 *   1. 후보 목록 페이지에서 현재 필터로 fetch된 candidates 배열을 본 모듈의 buildCandidatesCsv 에 전달
 *   2. downloadCsv 가 BOM 포함 Blob 을 생성해 `<a download>` trigger → 사용자 다운로드
 *
 * BOM (﻿):
 *   - Excel(특히 한글 Windows) 은 BOM 없이 UTF-8 CSV 를 cp949 로 오인 → 한글 깨짐.
 *   - 첫 바이트에 BOM 을 두면 UTF-8 강제 인식.
 *
 * 19컬럼 (사용자 명시 컨텍스트):
 *   1. 상품명                — product.title
 *   2. 카테고리              — categoryPath.join(' / ')
 *   3. 공급가                — pricing.supplyPrice
 *   4. 권장 판매가           — pricing.recommendedSalePrice
 *   5. 마진율(%)             — pricing.targetMarginRate * 100
 *   6. 기회점수              — score?.score
 *   7. 신뢰도                — score?.confidence
 *   8. 이미지 권리           — product.imageRightsStatus (한국어 변환)
 *   9. 상세설명 권리         — product.descriptionRightsStatus (한국어 변환)
 *   10. 상태                — status (한국어 변환)
 *   11. 플랫폼              — product.platform (한국어 변환)
 *   12. 공급자(이름)         — product.supplier?.name (BE 미제공 시 빈값)
 *   13. 공급자 위치          — product.supplier?.location (BE 미제공 시 빈값)
 *   14. 배송일               — product.shippingDays (BE 미제공 시 빈값)
 *   15. MOQ                  — product.moq (BE 미제공 시 빈값)
 *   16. 검증 여부            — product.verified ? 'Y' : 'N' (BE 미제공 시 빈값)
 *   17. 평점                 — product.supplier?.rating (BE 미제공 시 빈값)
 *   18. KC 인증              — compliance.kcNumber (없으면 빈값)
 *   19. 생성일               — createdAt (YYYY-MM-DD HH:mm)
 *
 * **BE 미제공 필드 정책**: 컬럼 자체는 19컬럼 그대로 유지(스키마 호환), 값은 빈 문자열.
 * 운영자가 엑셀에서 빈 컬럼을 보고 "BE 가 아직 emit 안 함" 인지 가능 + 향후 BE 추가 시 자동 채워짐.
 *
 * 단위테스트: src/lib/__tests__/csv-export.test.ts (vitest).
 */
import type { SourcingCandidate, ImageRightsStatus, CandidateStatus } from '@/types';

/** CSV 컬럼 한국어 헤더 — 19개. 운영자 엑셀에서 그대로 노출. */
export const CSV_HEADERS = [
  '상품명',
  '카테고리',
  '공급가',
  '권장 판매가',
  '마진율(%)',
  '기회점수',
  '신뢰도',
  '이미지 권리',
  '상세설명 권리',
  '상태',
  '플랫폼',
  '공급자(이름)',
  '공급자 위치',
  '배송일',
  'MOQ',
  '검증 여부',
  '평점',
  'KC 인증',
  '생성일',
] as const;

const RIGHTS_LABEL: Record<ImageRightsStatus, string> = {
  CLEAR: '확인됨',
  UNCLEAR: '불명확',
  UNKNOWN: '미확인',
};

const STATUS_LABEL: Record<CandidateStatus, string> = {
  NEW: '신규',
  REVIEWING: '검토중',
  APPROVED: '승인',
  HOLD: '보류',
  REJECTED: '거절',
  WATCHLIST: '관심',
  EXPORTED: 'export됨',
};

const PLATFORM_LABEL: Record<string, string> = {
  DOMEGGOOK: '도매매',
  OWNERCLAN: '오너클랜',
};

/**
 * BE 가 향후 emit 할 수 있는 후보 product 확장 필드 — 현재는 미제공 가능성 [추정].
 * CSV 만의 관심사라 별도 type 로 정의 (CandidateProduct 글로벌 type 오염 회피).
 */
interface ExtendedProduct {
  supplier?: { name?: string; location?: string; rating?: number };
  shippingDays?: number;
  moq?: number;
  verified?: boolean;
}

/**
 * 단일 셀 값 → CSV 안전 문자열로 escape.
 *
 * 규칙 (RFC 4180):
 *   - null/undefined → 빈 문자열
 *   - 콤마(,) / 큰따옴표(") / 줄바꿈(\n, \r) 포함 시 큰따옴표로 감싸기
 *   - 내부 큰따옴표는 두 번 escape ("" 로 변환)
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** 날짜 → 'YYYY-MM-DD HH:mm' (Asia/Seoul 가정). 잘못된 입력은 빈 문자열. */
export function formatCsvDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

/** 후보 하나 → 19컬럼 raw 배열 (escape 전). */
export function candidateToRow(candidate: SourcingCandidate): string[] {
  const { product, pricing, compliance, score, status, createdAt } = candidate;
  const ext = product as unknown as ExtendedProduct;

  const imageRights = product.imageRightsStatus ?? 'UNKNOWN';
  const descRights = product.descriptionRightsStatus ?? 'UNKNOWN';
  const platformLabel = product.platform ? PLATFORM_LABEL[product.platform] ?? product.platform : '';

  return [
    product.title ?? '',
    (product.categoryPath ?? []).join(' / '),
    String(pricing.supplyPrice ?? ''),
    String(pricing.recommendedSalePrice ?? ''),
    pricing.targetMarginRate != null ? (pricing.targetMarginRate * 100).toFixed(1) : '',
    score?.score != null ? score.score.toFixed(1) : '',
    score?.confidence != null ? String(score.confidence) : '',
    RIGHTS_LABEL[imageRights],
    RIGHTS_LABEL[descRights],
    STATUS_LABEL[status] ?? status,
    platformLabel,
    ext.supplier?.name ?? '',
    ext.supplier?.location ?? '',
    ext.shippingDays != null ? `${ext.shippingDays}일` : '',
    ext.moq != null ? String(ext.moq) : '',
    typeof ext.verified === 'boolean' ? (ext.verified ? 'Y' : 'N') : '',
    ext.supplier?.rating != null ? ext.supplier.rating.toFixed(1) : '',
    compliance?.kcNumber ?? '',
    formatCsvDate(createdAt),
  ];
}

/**
 * 후보 배열 → 전체 CSV 문자열 (BOM 포함).
 *
 * 각 행은 CRLF(\r\n) 로 구분 — Excel/Windows 표준 (LF 만 쓰면 일부 Excel 버전이 한 줄로 인식).
 */
export function buildCandidatesCsv(candidates: SourcingCandidate[]): string {
  const headerLine = CSV_HEADERS.map(escapeCsvCell).join(',');
  const dataLines = candidates.map((c) => candidateToRow(c).map(escapeCsvCell).join(','));
  // BOM (﻿) — Excel 한글 인식. 한 번만 prepend.
  return '﻿' + [headerLine, ...dataLines].join('\r\n');
}

/**
 * 브라우저 다운로드 trigger.
 *
 * MIME — `text/csv;charset=utf-8` 로 충분. `application/vnd.ms-excel` 은 Excel 강제 연결이지만
 * 사용자가 LibreOffice/Numbers 등 다른 도구를 선호할 수 있으므로 표준 text/csv 가 정합.
 * 파일명은 호출자가 명시 — 보통 `candidates-YYYYMMDD-HHmm.csv` 패턴.
 *
 * 서버 환경(SSR) 에서 호출 시 즉시 return — runtime guard.
 */
export function downloadCsv(content: string, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // revoke — IE/구버전 브라우저 호환 위해 약간의 지연 후 (즉시 revoke 시 일부 브라우저에서 다운로드 실패).
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

/** 다운로드 파일명 helper — 현재 시각 기반 'candidates-20260524-1530.csv'. */
export function buildCsvFilename(prefix: string = 'candidates'): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  return `${prefix}-${yyyy}${mm}${dd}-${hh}${mi}.csv`;
}
