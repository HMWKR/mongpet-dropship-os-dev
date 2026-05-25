/**
 * ExternalSourcingProject — CIG OS ↔ petshop 양 측 SSoT mirror (Phase F-7 / 본 라운드 J-6 정합)
 *
 * 본 파일은 **petshop 측 SSoT (`shared/types/external-sourcing.ts`) 의 1:1 mirror** 입니다.
 *
 * 동기화 정책:
 *   - petshop 측 변경 시 본 mirror 도 동시 갱신 의무 (양 측 합의 lock — L46).
 *   - 응답 필드명 (`rawToken` / `rawHmacSecret`) 평면 명명 영구 lock.
 *   - 변경 시 양 측 동시 commit (별 PR 또는 사장 명시).
 *
 * mirror 발급:
 *   - 2026-05-25 (Phase F-7 / I-3 종결 라운드)
 *   - petshop commit `1175ade` (F-7 추출) + `2a63e61` (J-7 admin _test) 반영
 *   - 사장 명시 lock "잔존 의제 안 나올때까지" + "전부 다 허락" 정합
 *
 * 향후 사용처:
 *   - CIG OS connector 측 BE 응답 type import
 *   - CIG OS admin/connector UI hook 응답 type
 *   - 현재 본 파일 import 사용처 0건 (향후 사용 대비 SSoT 보존)
 *
 * @see C:\Users\jusan\Desktop\petshop - 복사본\shared\types\external-sourcing.ts (원본 SSoT)
 * @see C:\Users\jusan\Desktop\petshop - 복사본\server\src\routes\admin\external-sourcing.ts (BE 응답 spec)
 */

/** 프로젝트 상태 (마이그 075 ExternalSourcingProjectStatus enum 정합). */
export type ExternalSourcingProjectStatus = 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

/** Scope 화이트리스트 (계약 §7.1, 4종 — import:dry-run / import:write / data:read / metrics:read). */
export type ExternalSourcingScope =
  | 'import:dry-run'
  | 'import:write'
  | 'data:read'
  | 'metrics:read';

/**
 * 프로젝트 목록 row + 상세 응답 공용 (보안 정합 — raw token/secret 절대 미노출).
 *
 * 향후 분리 의제 (Phase F-7+): 목록/상세 응답 schema 분리 시 별 type 정의.
 */
export interface ExternalSourcingProjectRow {
  id: string;
  sourceCode: string;
  name: string;
  status: ExternalSourcingProjectStatus;
  scopes: ExternalSourcingScope[];
  ipAllowlist: string[];
  allowedSchemaVersions: string[];
  rateLimitPerMinute: number;
  timestampSkewSec: number;
  callbackUrl: string | null;
  subscribedEvents: string[];
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 상세 응답 (현재 목록과 동일 schema — 분리 의제 Phase F-7+). */
export type ExternalSourcingProjectDetail = ExternalSourcingProjectRow;

/** 목록 응답. */
export interface ExternalSourcingListResponse {
  items: ExternalSourcingProjectRow[];
  total: number;
}

/** 생성 요청 body. */
export interface CreateExternalSourcingBody {
  name: string;
  sourceCode: string;
  scopes: ExternalSourcingScope[];
  ipAllowlist: string[];
  allowedSchemaVersions: string[];
  timestampSkewSec?: number;
  rateLimitPerMinute?: number;
  callbackUrl?: string | null;
  subscribedEvents?: string[];
}

/**
 * 생성 응답 — raw token + raw HMAC secret 1회만 노출. 이후 영구 소실.
 * BE 보안: 본 응답 헤더 `Cache-Control: no-store` (Phase J-5 적용).
 */
export interface CreateExternalSourcingResponse {
  project: ExternalSourcingProjectDetail;
  rawToken: string;
  rawHmacSecret: string;
}

/** 수정 요청 body — sourceCode 변경 불가 (계약 §1.5). */
export interface UpdateExternalSourcingBody {
  name?: string;
  scopes?: ExternalSourcingScope[];
  ipAllowlist?: string[];
  allowedSchemaVersions?: string[];
  timestampSkewSec?: number;
  rateLimitPerMinute?: number;
  callbackUrl?: string | null;
  subscribedEvents?: string[];
}

/**
 * 토큰 회전 응답 — 새 raw token + 새 raw HMAC secret 1회 노출.
 * Phase J-6-B 정합: token + HMAC 동시 회전 + 24h 유예 (외부 partner cutover 안전).
 */
export interface RotateTokenResponse {
  project: ExternalSourcingProjectDetail;
  rawToken: string;
  rawHmacSecret: string;
  notice: string;
}

/** 상태 변경 body. */
export interface ChangeStatusBody {
  status: ExternalSourcingProjectStatus;
  reason?: string;
}

/** 상태 변경 응답. */
export interface ChangeStatusResponse {
  project: ExternalSourcingProjectDetail;
}

/** REVOKED 영구 폐기 요청 body (F-3 정합 — irreversible). */
export interface RevokeBody {
  reason: string;
}

/** REVOKED 응답 (status_change_audit 정합). */
export type RevokeResponse = ChangeStatusResponse;

/** Audit 항목 — ProductImportJob 요약. */
export interface ExternalSourcingAuditItem {
  id: string;
  type: string;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  itemCount: number | null;
  errorMessage: string | null;
}

/** Audit 응답. */
export interface ExternalSourcingAuditResponse {
  items: ExternalSourcingAuditItem[];
  total: number;
}
