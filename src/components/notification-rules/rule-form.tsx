'use client';

/**
 * RuleForm — R12 P1-12 알림 규칙 폼 (김하은).
 *
 * 사용자 명시 5 이벤트 + 3 채널 + 테스트 발화 + 활성 토글.
 *
 * 5 이벤트 (사용자 명시 그대로 — 임의 추가/제거 금지):
 *   - PRICE_CHANGED   : 후보 공급가 변동 (도매 sync 후)
 *   - STOCK_LOW       : 재고 부족 임계 (BE 정책)
 *   - NEW_CANDIDATE   : 신규 후보 enqueue (소싱 run 완료)
 *   - RIGHTS_APPROVED : 권리 검수 큐 승격 (P1-9 정합)
 *   - EXPORT_FAILED   : MongPet Connector dry-run/create-draft 실패
 *
 * 3 채널 (사용자 명시 그대로):
 *   - SLACK   : webhookUrl
 *   - EMAIL   : to (수신자 배열)
 *   - WEBHOOK : url + headers
 *
 * 테스트 발화 (현재 비활성 placeholder — backend 발화는 별 PR):
 *   - 버튼 클릭 시 토스트 시뮬레이션. 실제 BE 발화는 별도 의제.
 *
 * 인라인 폼 — 모달 아닌 페이지 내부 패널 (notification-rules/page.tsx 기존 패턴 정합).
 */
import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { toErrorMessage } from '@/lib/error-message';
import {
  useCreateNotificationRule,
  useUpdateNotificationRule,
  type CreateNotificationRuleInput,
  type NotificationRule,
} from '@/hooks/use-notification-rules';

/** 5 이벤트 (사용자 명시) — value 는 BE event code, label 은 운영자 안내. */
const EVENT_OPTIONS: Array<{ value: string; label: string; description: string }> = [
  {
    value: 'PRICE_CHANGED',
    label: '가격 변동',
    description: '후보의 공급가가 도매 sync 에서 변경됨',
  },
  {
    value: 'STOCK_LOW',
    label: '재고 부족',
    description: '재고 수량이 BE 정책 임계 미만으로 떨어짐',
  },
  {
    value: 'NEW_CANDIDATE',
    label: '신규 후보',
    description: '소싱 실행 완료 후 신규 후보가 큐에 추가됨',
  },
  {
    value: 'RIGHTS_APPROVED',
    label: '권리 클리어 승격',
    description: '권리 검수 큐에서 후보가 CLEAR 로 승격됨',
  },
  {
    value: 'EXPORT_FAILED',
    label: 'Export 실패',
    description: 'MongPet Connector dry-run 또는 create-draft 실패',
  },
];

/** 3 채널 (사용자 명시) — value 는 BE channel code. */
const CHANNEL_OPTIONS: Array<{ value: string; label: string; placeholder: string }> = [
  {
    value: 'SLACK',
    label: '슬랙 (Slack)',
    placeholder: '{"webhookUrl": "https://hooks.slack.com/services/..."}',
  },
  {
    value: 'EMAIL',
    label: '이메일',
    placeholder: '{"to": ["ops@example.com"]}',
  },
  {
    value: 'WEBHOOK',
    label: '웹훅 (Webhook)',
    placeholder:
      '{"url": "https://api.example.com/notify", "headers": {"Authorization": "Bearer ..."}}',
  },
];

interface Props {
  initial?: NotificationRule;
  onClose: () => void;
}

export function RuleForm({ initial, onClose }: Props) {
  const isEdit = Boolean(initial);
  const [event, setEvent] = useState(initial?.event ?? EVENT_OPTIONS[0].value);
  const [channel, setChannel] = useState(initial?.channel ?? CHANNEL_OPTIONS[0].value);
  const [configText, setConfigText] = useState(
    initial?.config ? JSON.stringify(initial.config, null, 2) : '{}',
  );
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [testToast, setTestToast] = useState<string | null>(null);

  const create = useCreateNotificationRule();
  const update = useUpdateNotificationRule();
  const isPending = create.isPending || update.isPending;
  const apiError = create.error ?? update.error;

  // 채널별 placeholder
  const currentChannelOption =
    CHANNEL_OPTIONS.find((c) => c.value === channel) ?? CHANNEL_OPTIONS[0];

  const parseConfig = (): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(configText || '{}') as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setFormError('설정은 JSON 객체(예: {"webhookUrl": "..."}) 여야 합니다.');
        return null;
      }
      return parsed as Record<string, unknown>;
    } catch {
      setFormError('설정의 JSON 형식이 올바르지 않습니다.');
      return null;
    }
  };

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError(null);
    const config = parseConfig();
    if (!config) return;

    const body: CreateNotificationRuleInput = {
      event,
      channel,
      config,
      isActive,
    };
    if (isEdit && initial) {
      update.mutate({ id: initial.id, body }, { onSuccess: () => onClose() });
    } else {
      create.mutate(body, { onSuccess: () => onClose() });
    }
  };

  /**
   * 테스트 발화 — 현재 비활성 (BE 미구현).
   *
   * 의도: 운영자가 룰 생성 직후 채널 연결 정합성을 확인할 수 있도록 시뮬레이션 토스트 표시.
   * 실제 BE 발화 (예: POST /api/notification-rules/:id/test) 는 별 PR 의제.
   */
  const onTestFire = () => {
    setFormError(null);
    const config = parseConfig();
    if (!config) return;
    const eventLabel = EVENT_OPTIONS.find((e) => e.value === event)?.label ?? event;
    const channelLabel = CHANNEL_OPTIONS.find((c) => c.value === channel)?.label ?? channel;
    setTestToast(
      `[테스트 시뮬레이션] ${eventLabel} 이벤트 발생 시 ${channelLabel} 채널로 알림이 전송됩니다. (실제 발화는 BE 별 PR 의제 — 현재는 UI 시뮬레이션)`,
    );
    // 5초 후 자동 닫힘
    window.setTimeout(() => setTestToast(null), 5000);
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-label={isEdit ? '알림 규칙 수정' : '알림 규칙 신규'}
      className="space-y-3 rounded-lg border border-primary/40 bg-indigo-50/30 p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {/* 이벤트 select */}
        <div className="flex flex-col gap-1">
          <label htmlFor="nr-event" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            이벤트
          </label>
          <select
            id="nr-event"
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          >
            {EVENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.value})
              </option>
            ))}
          </select>
          <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
            {EVENT_OPTIONS.find((e) => e.value === event)?.description}
          </p>
        </div>

        {/* 채널 select */}
        <div className="flex flex-col gap-1">
          <label htmlFor="nr-channel" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            채널
          </label>
          <select
            id="nr-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
          >
            {CHANNEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 설정 JSON */}
      <div className="flex flex-col gap-1">
        <label htmlFor="nr-config" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          채널 설정 (JSON 객체)
        </label>
        <textarea
          id="nr-config"
          value={configText}
          onChange={(e) => setConfigText(e.target.value)}
          rows={5}
          className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-xs focus:border-primary focus:outline-none"
          placeholder={currentChannelOption.placeholder}
          spellCheck={false}
        />
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          예시: <span className="font-mono">{currentChannelOption.placeholder}</span>
        </p>
      </div>

      {/* 활성 토글 */}
      <div className="flex items-center gap-2">
        <input
          id="nr-active"
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
        />
        <label htmlFor="nr-active" className="text-sm text-slate-700 dark:text-slate-200">
          활성 (체크 해제 시 알림 전송 중단)
        </label>
      </div>

      {/* 에러 */}
      {formError && (
        <p role="alert" className="text-xs text-red-700">
          {formError}
        </p>
      )}
      {apiError && (
        <p role="alert" className="text-xs text-red-700">
          {toErrorMessage(apiError)}
        </p>
      )}

      {/* 테스트 발화 토스트 (시뮬레이션) */}
      {testToast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800"
        >
          {testToast}
        </div>
      )}

      {/* 버튼 */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-11 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:bg-slate-300"
        >
          {isPending ? '저장 중…' : isEdit ? '수정' : '추가'}
        </button>
        <button
          type="button"
          onClick={onTestFire}
          disabled={isPending}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-blue-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed"
          title="현재 비활성 — 백엔드 발화는 별 PR 의제. UI 시뮬레이션 토스트만 표시."
        >
          <Send className="h-3.5 w-3.5" aria-hidden />
          테스트 발화 (시뮬레이션)
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          취소
        </button>
      </div>

      {/* 백엔드 미구현 명시 — 자기합리화 0 */}
      <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-600 dark:text-slate-300">백엔드 발화는 별 PR 의제</span> — 현재는 룰 CRUD
        만 활성. 실제 SLACK/EMAIL/WEBHOOK 전송은 BE notifier 서비스 도입 후 활성화됩니다.
      </p>
    </form>
  );
}
