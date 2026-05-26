/**
 * 상태 배지 — 후보/실행/자산/Guard 상태를 색상별로 표시.
 */
type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

// CR-fix W2-1/S2-1 (강유나) — 시맨틱 토큰 ladder 활용 (tailwind.config primary/success/warning/danger 50/700).
//   기존 raw 등급 (green-100/amber-100/red-100 + green-700/amber-700/red-700) → 토큰 ladder.
//   시각 결과는 색상이 일치하나 향후 토큰 일괄 변경 시 한 곳만 수정.
//   배경 100 → 토큰 100 (DCFCE7/FEF3C7/FEE2E2) / 텍스트 700 (15803D/B45309/B91C1C — WCAG AA 4.5:1+).
// R31 #7 (강유나, 2026-05-26) — dark variant ladder. dark bg 900/30 + text 200 (slate-900 대비 4.5:1+).
const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  info: 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-200',
  success: 'bg-success-100 text-success-700 dark:bg-emerald-900/40 dark:text-emerald-200',
  warning: 'bg-warning-100 text-warning-700 dark:bg-amber-900/40 dark:text-amber-200',
  danger: 'bg-danger-100 text-danger-700 dark:bg-red-900/40 dark:text-red-200',
};

// 상태값 → (한국어 라벨, 색상). BE enum 정합.
const STATUS_MAP: Record<string, { label: string; tone: Tone }> = {
  // 공통 / 실행
  PENDING: { label: '대기', tone: 'neutral' },
  RUNNING: { label: '실행 중', tone: 'info' },
  SUCCEEDED: { label: '완료', tone: 'success' },
  FAILED: { label: '실패', tone: 'danger' },
  // 후보
  NEW: { label: '신규', tone: 'info' },
  REVIEWING: { label: '검토 중', tone: 'warning' },
  APPROVED: { label: '승인', tone: 'success' },
  HOLD: { label: '보류', tone: 'warning' },
  REJECTED: { label: '거절', tone: 'danger' },
  WATCHLIST: { label: '관심', tone: 'neutral' },
  EXPORTED: { label: 'Export 완료', tone: 'success' },
  // 자산
  DRAFT: { label: '초안', tone: 'neutral' },
  GENERATED: { label: '생성됨', tone: 'info' },
  QA_PASSED: { label: 'QA 통과', tone: 'success' },
  QA_FAILED: { label: 'QA 실패', tone: 'danger' },
  SCHEDULED: { label: '예약', tone: 'info' },
  PUBLISHED: { label: '발행됨', tone: 'success' },
  // Guard
  PASS: { label: 'PASS', tone: 'success' },
  WARN: { label: 'WARN', tone: 'warning' },
  FAIL: { label: 'FAIL', tone: 'danger' },
  // ExportJob
  CREATED: { label: '생성됨', tone: 'neutral' },
  DRY_RUN_OK: { label: 'dry-run 성공', tone: 'success' },
  DRY_RUN_FAILED: { label: 'dry-run 실패', tone: 'danger' },
  DRAFT_CREATED: { label: 'Draft 생성', tone: 'success' },
  // R14 NEW-1 — SourcingRequest 상태 (BE SourcingRequestStatus 1:1)
  // PENDING / FAILED 는 위에서 이미 매핑됨 (재정의 충돌 회피).
  QUOTED: { label: '견적 도착', tone: 'info' },
  ACCEPTED: { label: '채택', tone: 'success' },
  CONVERTED: { label: '후보 전환', tone: 'success' },
  REJECTED_ALL: { label: '전체 거절', tone: 'danger' },
  EXPIRED: { label: '기한 만료', tone: 'neutral' },
  CANCELLED: { label: '취소', tone: 'neutral' },
};

export function StatusBadge({ status }: { status: string }) {
  const entry = STATUS_MAP[status] ?? { label: status, tone: 'neutral' as Tone };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONE_CLASS[entry.tone]}`}
    >
      {entry.label}
    </span>
  );
}
