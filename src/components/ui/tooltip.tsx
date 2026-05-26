'use client';

/**
 * Tooltip — 호버/포커스 시 노출되는 보조 설명 컴포넌트.
 *
 * R31 #8 (신예진 + 강유나 + 김하은, 2026-05-26):
 *   HTML `title` 속성 대체 — 모바일 터치 0 노출 + 키보드 0 접근 결함 해소.
 *   WCAG 1.4.13 Content on Hover or Focus AA 정합 3 요건:
 *     - dismissible : Escape 키로 즉시 dismiss 가능
 *     - hoverable   : tooltip 자체에 hover 시 유지 (200ms grace)
 *     - persistent  : 사용자 dismiss 전까지 자동 사라지지 않음 (timeout 없음)
 *
 * 사용 예:
 *   <Tooltip content="동일/유사 상품 N건">
 *     <span>+5</span>
 *   </Tooltip>
 *
 * 책임 분리:
 *  - trigger (children) — focus/hover 가능 element. wrapper 가 onFocus/onBlur/onMouseEnter/onMouseLeave 부착.
 *  - panel — `role="tooltip"` + `id` (aria-describedby 매핑). z-tooltip 토큰 (80).
 *  - dismiss — Escape 키 글로벌 리스너 (open 동안만).
 *
 * 접근성:
 *  - trigger 에 `aria-describedby={panelId}` 자동 부착 (cloneElement).
 *  - panel `role="tooltip"` — SR 가 보조 설명으로 인지.
 *  - 색상 단독 의존 회피 — 텍스트 본문 자체가 정보.
 *
 * SSR 안전:
 *  - panel 은 inline DOM (portal 0). z-tooltip 으로 부모 stacking 충돌 회피.
 *  - mount 전에는 panel 미렌더 (hydration 안전).
 *
 * Tailwind 표준 클래스만 — arbitrary value 0.
 */
import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

interface Props {
  /** tooltip 내용. 텍스트 또는 ReactNode. */
  content: ReactNode;
  /** trigger element. focusable 권장 (button / a / [tabindex]). */
  children: ReactElement;
  /** tooltip panel 위치. 기본 'top'. */
  side?: 'top' | 'bottom';
  /** trigger 와 panel 사이 간격 (Tailwind class). 기본 'mb-1' / 'mt-1'. */
  className?: string;
}

export function Tooltip({ content, children, side = 'top', className }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    // WCAG 1.4.13 hoverable — 200ms grace.
    //   trigger 에서 떠나도 사용자가 즉시 panel 위로 이동 가능.
    closeTimeoutRef.current = setTimeout(() => setOpen(false), 200);
  }, [cancelClose]);

  const handleOpen = useCallback(() => {
    cancelClose();
    setOpen(true);
  }, [cancelClose]);

  // Escape 키 dismiss (WCAG 1.4.13 dismissible)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  // children 에 aria-describedby 자동 부착 (단일 valid element 가정).
  const onlyChild = Children.only(children);
  if (!isValidElement(onlyChild)) {
    // dev only — 잘못된 사용 시 panel 만 렌더.
    return <>{children}</>;
  }

  // React 19 ReactElement.props 타입이 unknown 으로 변경 — 명시 타입으로 캐스팅.
  //   trigger element 가 div/span/button/a 등 HTML 요소라 가정. 본 핸들러 4종만 가능.
  type ChildHandlers = {
    onMouseEnter?: (e: React.MouseEvent<HTMLElement>) => void;
    onMouseLeave?: (e: React.MouseEvent<HTMLElement>) => void;
    onFocus?: (e: React.FocusEvent<HTMLElement>) => void;
    onBlur?: (e: React.FocusEvent<HTMLElement>) => void;
  };
  const childProps = onlyChild.props as ChildHandlers;

  const trigger = cloneElement(onlyChild, {
    'aria-describedby': open ? panelId : undefined,
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      handleOpen();
      childProps.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      scheduleClose();
      childProps.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      handleOpen();
      childProps.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      scheduleClose();
      childProps.onBlur?.(e);
    },
  } as React.HTMLAttributes<HTMLElement>);

  // tooltip 패널 — side 별 위치 + dark variant.
  // Tailwind 표준 클래스만 사용 (arbitrary 0). 위치는 absolute + parent relative.
  const panelPosClass = side === 'top'
    ? 'bottom-full left-1/2 mb-1 -translate-x-1/2'
    : 'top-full left-1/2 mt-1 -translate-x-1/2';

  return (
    <span className="relative inline-flex">
      {trigger}
      {open && (
        <span
          role="tooltip"
          id={panelId}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          className={`pointer-events-auto absolute z-tooltip whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow-md dark:bg-slate-700 ${panelPosClass} ${className ?? ''}`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
