/**
 * Storage Presign 라이브러리 (R19-3 A, 송민호 2026-05-24).
 *
 * **벤치마크** (R18-4 이준혁 의제):
 *   RightsEvidence multipart 활성화 — FE 가 직접 S3/Supabase Storage 업로드 후 fileUrl 전달.
 *
 * **설계 결정** (선택지 분석):
 *   - **옵션 A (AWS SDK)**: aws-sdk v3 + S3 PutObjectCommand presigner. 별도 IAM 인프라 필요.
 *   - **옵션 B (Supabase Storage, 채택)**: 프로젝트에 이미 통합된 인프라. supabase-mongpet MCP 채널 활용 가능.
 *   - **MVP 단계**: 어댑터 인터페이스 + mock 구현 우선. 실 Supabase Storage signed URL 발급은 토큰 발급 후 별 PR.
 *     mock 구현이 fileKey 생성/만료/검증 로직을 *완전 모사* → FE 통합 즉시 가능 + 실 어댑터 swap 시 변경 0.
 *
 * **MIME 검증 정책** (사용자 명세 — 권한/만료/MIME 검증):
 *   - 허용 MIME: image/jpeg, image/png, image/webp, application/pdf (라이선스 계약서 PDF).
 *   - 그 외 MIME 은 400 거부 — silent fallback 회피.
 *
 * **만료 정책**:
 *   - 기본 600초 (10분) — FE 가 modal 안에서 업로드 완료할 수 있는 충분한 시간.
 *   - 최대 3600초 (1시간) — 운영자 대용량 업로드 케이스 보호.
 *
 * **fileKey 명명 규칙**:
 *   - `rights-evidence/<workspaceId>/<candidateId>/<uuid>-<sanitizedFileName>`
 *   - workspaceId/candidateId 디렉토리 분리 — Storage 단계 객체 격리 + 추후 prefix 권한 부여 의제.
 *   - uuid prefix — 동일 파일명 충돌 회피.
 *   - sanitizedFileName — 영문/숫자/_/. 외 문자 제거 (path traversal + URL encoding 함정 회피).
 *
 * **자기합리화 회피**:
 *   "AWS SDK 도입이 표준" 차단 — 본 프로젝트는 Supabase 이미 인프라 통합 + AWS 별 인프라 추가는 운영 비용.
 *   "MIME 검증 클라이언트만으로 충분" 차단 — FE 검증 우회 가능 → 서버측 검증 필수.
 */
import crypto from 'node:crypto';

/** 허용 MIME 타입 (이미지 + 라이선스 PDF). */
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

/** 만료 정책 — 기본 10분, 최대 1시간. */
export const DEFAULT_EXPIRES_IN_SECONDS = 600;
export const MAX_EXPIRES_IN_SECONDS = 3600;

/** Presign 결과 — FE 가 직접 PUT 호출할 수 있는 정보. */
export interface PresignResult {
  /** FE 가 PUT 호출할 업로드 URL (Supabase Storage signed URL 또는 S3 presigned URL). */
  uploadUrl: string;
  /** Storage 객체 키 (rights-evidence/<workspaceId>/<candidateId>/<uuid>-<filename>). */
  fileKey: string;
  /** 만료 시간 (초). */
  expiresIn: number;
  /** 업로드 완료 후 영속할 공개 URL (FE 가 fileUrl 로 BE 에 전달). */
  fileUrl: string;
}

/** Presign 입력. */
export interface PresignInput {
  workspaceId: string;
  candidateId: string;
  fileName: string;
  mimeType: string;
  expiresIn?: number;
}

/**
 * MIME 검증 — 허용 목록 외 거부.
 */
export function isAllowedMimeType(mimeType: string): mimeType is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * 파일명 sanitize — path traversal + URL encoding 함정 회피.
 *
 * - 영문/숫자/._- 만 허용. 그 외 (한글/공백/`/`/`..` 등) 는 `_` 로 치환.
 * - 빈 문자열은 'file' 로 대체.
 * - 최대 100자 (Storage 객체 키 길이 보호).
 */
export function sanitizeFileName(fileName: string): string {
  const sanitized = fileName.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
  return sanitized.length > 0 ? sanitized : 'file';
}

/**
 * fileKey 생성 — Storage 객체 키 규칙.
 *
 * 형식: `rights-evidence/<workspaceId>/<candidateId>/<uuid>-<sanitizedFileName>`
 */
export function buildFileKey(workspaceId: string, candidateId: string, fileName: string): string {
  const uuid = crypto.randomUUID();
  const safe = sanitizeFileName(fileName);
  return `rights-evidence/${workspaceId}/${candidateId}/${uuid}-${safe}`;
}

/**
 * Presign URL 생성 — MVP mock 어댑터.
 *
 * MVP 단계: HMAC-SHA256 으로 fileKey + mimeType + 만료시각 서명 → URL query parameter 로 첨부.
 *   실 Supabase Storage signed URL 발급은 토큰 발급 후 별 PR (인터페이스 동일, 본 함수 swap).
 *
 * 환경변수:
 *   - STORAGE_BASE_URL : Storage 호스트 (default `https://storage.mongpet.local/v1`).
 *   - STORAGE_PRESIGN_SECRET : HMAC 시크릿 (default dev fallback — production 부팅 검증 별 PR).
 */
export function presignUpload(input: PresignInput): PresignResult {
  const { workspaceId, candidateId, fileName, expiresIn = DEFAULT_EXPIRES_IN_SECONDS } = input;
  const baseUrl = process.env.STORAGE_BASE_URL ?? 'https://storage.mongpet.local/v1';
  const secret = process.env.STORAGE_PRESIGN_SECRET ?? 'dev-presign-secret-change-in-prod';

  const fileKey = buildFileKey(workspaceId, candidateId, fileName);
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;

  // HMAC 서명 — fileKey + mimeType + 만료시각.
  const canonical = `${fileKey}.${input.mimeType}.${expiresAt}`;
  const signature = crypto.createHmac('sha256', secret).update(canonical).digest('hex');

  // 업로드 URL — FE 가 PUT 호출 시 query param 으로 서명 검증.
  const uploadUrl = `${baseUrl}/object/upload/${encodeURIComponent(fileKey)}?expires=${expiresAt}&sig=${signature}`;
  // 공개 URL — 업로드 완료 후 FE 가 fileUrl 로 BE 에 전달.
  const fileUrl = `${baseUrl}/object/public/${encodeURIComponent(fileKey)}`;

  return {
    uploadUrl,
    fileKey,
    expiresIn,
    fileUrl,
  };
}
