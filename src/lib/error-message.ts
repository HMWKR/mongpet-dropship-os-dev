/**
 * ApiError → 사용자용 한국어 메시지 변환. code 우선, 없으면 message fallback.
 */
import { ApiError } from '@/lib/api';

const CODE_MESSAGES: Record<string, string> = {
  // 401 계열 — code 로 자격증명 오류 vs 세션 만료 분리 (둘 다 status 401 이라 code 가 SSoT).
  INVALID_CREDENTIALS: '이메일 또는 비밀번호가 올바르지 않습니다.',
  UNAUTHORIZED: '세션이 만료되었습니다. 다시 로그인해 주세요.',
  FORBIDDEN: '이 작업을 수행할 권한이 없습니다.',
  VALIDATION_ERROR: '입력값을 다시 확인해 주세요.',
  NOT_FOUND: '요청한 데이터를 찾을 수 없습니다.',
  EMAIL_EXISTS: '이미 사용 중인 이메일입니다.',
  CONNECTOR_ERROR: 'petshop 연동 중 오류가 발생했습니다. 연결 설정을 확인해 주세요.',
  OVERRIDE_REASON_REQUIRED: 'override 사유를 입력해 주세요.',
  QA_FAILED: 'QA에 실패한 콘텐츠는 override로만 승인할 수 있습니다.',
  NOT_APPROVED: '승인된 콘텐츠만 발행할 수 있습니다.',
  INVALID_ASSET_TYPE: '지원하지 않는 콘텐츠 타입입니다.',
  PARSE_ERROR: '서버 응답을 처리하지 못했습니다.',
  // 소싱 run 삭제 가드 (server/src/routes/sourcing.ts DELETE /:id) — 정책 명시 한국어.
  RUN_IN_PROGRESS: '진행 중인 소싱 실행은 삭제할 수 없습니다. 완료 또는 취소 후 다시 시도하세요.',
  EXPORTED_CANDIDATES_EXIST:
    'MongPet Draft 로 export 된 후보가 있어 삭제할 수 없습니다. (감사 추적 보존 정책)',
  // R16-1 multipart 업로드 (server/src/routes/image-search.ts POST /upload) — Dropzone 활성화.
  UNSUPPORTED_MEDIA_TYPE:
    '지원하지 않는 파일 형식입니다. jpeg/png/webp/svg 만 업로드 가능합니다.',
  PAYLOAD_TOO_LARGE: '파일이 너무 큽니다. 최대 5MB 까지 업로드 가능합니다.',
  INTERNAL: '서버 처리 중 일시 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
};

export function toErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // code 우선 — 같은 401 이라도 INVALID_CREDENTIALS(로그인 실패) 와
    // UNAUTHORIZED(토큰 만료/없음) 를 구분해야 사용자 오해를 막는다.
    const byCode = CODE_MESSAGES[error.code];
    if (byCode) return byCode;
    // 매핑되지 않은 code 는 BE 가 준 한국어 message 를 우선 노출.
    if (error.message) return error.message;
    // message 도 없는 status 기반 fallback.
    if (error.status === 401) return '인증이 필요합니다. 다시 로그인해 주세요.';
    if (error.status === 403) return '이 작업을 수행할 권한이 없습니다.';
    return '요청 처리 중 오류가 발생했습니다.';
  }
  if (error instanceof Error) return error.message;
  return '알 수 없는 오류가 발생했습니다.';
}
