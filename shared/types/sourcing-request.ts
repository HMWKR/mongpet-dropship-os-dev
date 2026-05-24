/**
 * Custom Sourcing Request 공유 타입 (SSoT) — BE(server) + FE(src) 양쪽에서 import.
 *
 * **R14 NEW-1 (2026-05-24, 송민호)** — gap-analysis-r13 NEW-1 P1 (CJ Dropshipping / AutoDS 벤치마크).
 *
 * 운영자가 외부 도매에 없는 신상품을 도매 파트너에 직접 요청 → 24~48h 견적 → ROAS +20%.
 *
 * 본 파일은 다음 두 SSoT 의 정합 통로:
 *   ① prisma schema (SourcingRequest 모델 + SourcingRequestStatus enum) — DB 영속.
 *   ② server/src/routes/sourcing-requests.ts (Zod 스키마) — 라우트 입력 검증.
 *   ③ FE 운영자 콘솔 — 본 타입 import 로 form/카드/리스트 UI 타입 안정성.
 *
 * 변경 시 prisma schema 동시 갱신 필수 — drift 차단.
 */

// ─── Enum (prisma SourcingRequestStatus 정합) ───────────────────────────────
//
// **상태 전이**:
//   PENDING ──── (quote 추가) ───────────→ QUOTED
//   PENDING ──── (운영자 취소) ──────────→ CANCELLED
//   PENDING ──── (deadline 초과 + cron) → EXPIRED
//   QUOTED  ──── (운영자 채택) ──────────→ ACCEPTED → (candidate 트랜잭션) → CONVERTED
//   QUOTED  ──── (모든 견적 거절) ───────→ REJECTED_ALL
//   QUOTED  ──── (운영자 취소) ──────────→ CANCELLED
//   QUOTED  ──── (deadline 초과) ────────→ EXPIRED (cron 자동)
//
// CONVERTED / REJECTED_ALL / EXPIRED / CANCELLED 는 *종결 상태* (수정 불가).
export type SourcingRequestStatus =
  | 'PENDING'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'CONVERTED'
  | 'REJECTED_ALL'
  | 'EXPIRED'
  | 'CANCELLED';

// ─── 첨부 (attachments JSONB 배열 요소) ──────────────────────────────────────
//
// type:
//   - 'image'      : 참고 이미지 (도매 파트너에게 형태/디자인 전달)
//   - 'reference'  : 경쟁사 URL / 인기 검색 결과 URL (운영자 시장 조사 자료)
//   - 'spec'       : 사이즈/소재 스펙 문서 URL
export interface SourcingRequestAttachment {
  type: 'image' | 'reference' | 'spec';
  url: string;
  /** 선택 — 운영자 캡션 (예: "강아지 한복 도련 참고"). */
  caption?: string;
}

// ─── 도매 파트너 견적 (quotes JSONB 배열 요소) ─────────────────────────────
//
// 견적은 도매 파트너가 운영자에게 회신하는 핵심 정보. supplier 식별자 + 가격 + MOQ + 배송.
// imageUrls 는 견적용 실 제품 사진 (운영자가 시각 확인). notes 는 자유 메모.
export interface SourcingRequestQuote {
  /** 도매 파트너 식별자 — 자유 텍스트 (예: "도매처A", "Yiwu Workshop B"). */
  supplier: string;
  /** 견적 공급가 (원, 정수). */
  supplyPrice: number;
  /** 도매 파트너의 MOQ (운영자 targetMoq 와 비교). */
  moq: number;
  /** 배송 영업일 (예: 5 = 5영업일). */
  shippingDays: number;
  /** 견적 시 제공된 실 제품 이미지 URL 배열 — 운영자 시각 확인 채널. */
  imageUrls?: string[];
  /** 도매 파트너 메모 (소재/색상 옵션 등 자유). */
  notes?: string;
  /** 견적 회신 시각 (ISO string). */
  quotedAt: string;
}

// ─── SourcingRequest 본체 (DB 영속 ↔ FE 표시) ──────────────────────────────
//
// DB 의 SourcingRequest 모델과 1:1 매핑. JSONB 필드(attachments/quotes/selectedQuote)는
// 본 파일의 상세 타입(SourcingRequestAttachment[], SourcingRequestQuote[])으로 좁힘.
export interface SourcingRequest {
  id: string;
  workspaceId: string;
  requesterId: string;
  title: string;
  description: string;
  attachments: SourcingRequestAttachment[];
  categoryPath: string[];
  targetMinPrice: number | null;
  targetMaxPrice: number | null;
  targetMoq: number | null;
  /** ISO string (DB Timestamptz 직렬화). null 이면 무기한. */
  deadline: string | null;
  status: SourcingRequestStatus;
  quotes: SourcingRequestQuote[];
  /** ACCEPTED/CONVERTED 상태에서만 영속. */
  selectedQuote: SourcingRequestQuote | null;
  /** CONVERTED 상태에서 영속 — 자동 생성된 SourcingCandidate.id. */
  resultCandidateId: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── 입력 페이로드 (라우트 body Zod 검증과 정합) ────────────────────────────

/** POST /sourcing-requests body */
export interface CreateSourcingRequestPayload {
  title: string;
  description: string;
  attachments?: SourcingRequestAttachment[];
  categoryPath?: string[];
  targetMinPrice?: number;
  targetMaxPrice?: number;
  targetMoq?: number;
  /** ISO date string — 미설정 시 무기한. */
  deadline?: string;
}

/** PATCH /sourcing-requests/:id body — PENDING 상태만 수정 가능. */
export type UpdateSourcingRequestPayload = Partial<CreateSourcingRequestPayload>;

/** POST /sourcing-requests/:id/quote body */
export interface AddQuotePayload {
  supplier: string;
  supplyPrice: number;
  moq: number;
  shippingDays: number;
  imageUrls?: string[];
  notes?: string;
}

/** POST /sourcing-requests/:id/accept-quote body */
export interface AcceptQuotePayload {
  /** quotes 배열 인덱스 (0-base). */
  quoteIndex: number;
  /** 채택 시 도매 파트너가 알려준 원본 도매처 URL (candidate.product.sourceUrl 영속). */
  sourceProductUrl: string;
}

/** POST /sourcing-requests/:id/reject body */
export interface RejectRequestPayload {
  reason: string;
}

// ─── 알림 이벤트 명 (NotificationRule.event 표준 식별자) ────────────────────
//
// 운영자 알림 룰에서 본 식별자로 매핑.
export const SOURCING_REQUEST_EVENTS = {
  NEW_QUOTE_RECEIVED: 'NEW_QUOTE_RECEIVED',
  REQUEST_DEADLINE_NEAR: 'REQUEST_DEADLINE_NEAR',
  REQUEST_CONVERTED: 'REQUEST_CONVERTED',
} as const;

export type SourcingRequestEvent =
  (typeof SOURCING_REQUEST_EVENTS)[keyof typeof SOURCING_REQUEST_EVENTS];
