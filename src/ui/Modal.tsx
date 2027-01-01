import { createPortal } from 'react-dom';
import { useLayoutEffect, useRef } from 'react';

const FOCUSABLE = 'a[href],button,input,select,textarea,summary,audio[controls],[tabindex]';
const DIALOG = '[role="dialog"][aria-modal="true"]';

// Shared by the player and popups that may open in front of it.
export function useDialogFocus(box: React.RefObject<HTMLElement>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const root = box.current;
    if (!root || !open) return;
    const opener = document.activeElement;
    const controls = () =>
      [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) =>
          el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length && !el.closest('[inert]'),
      );
    const topmost = () => [...document.querySelectorAll(DIALOG)].at(-1) === root;
    const focusFirst = () =>
      (root.querySelector<HTMLElement>('[data-autofocus]') || controls()[0] || root).focus({
        preventScroll: true,
      });
    if (topmost()) focusFirst();
    const onFocus = (event: FocusEvent) => {
      if (topmost() && event.target instanceof Node && !root.contains(event.target)) focusFirst();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!topmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = controls();
      const index = document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1;
      if (index < 0 || (event.shiftKey ? index === 0 : index === items.length - 1)) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKey);
      // React may restore the previous selection at the end of the commit.
      queueMicrotask(() => {
        const top = [...document.querySelectorAll(DIALOG)].at(-1);
        if (top && !top.contains(opener)) return;
        const target = opener?.isConnected ? opener : document.getElementById('main');
        if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      });
    };
  }, [box, open]);
}

interface Props {
  titleId: string;
  onClose(): void;
  as?: 'div' | 'form';
  children: React.ReactNode;
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
}
export default function Modal({ titleId, onClose, as, children, onSubmit }: Props) {
  const box = useRef<HTMLElement | null>(null);
  const props = {
    ref: (element: HTMLElement | null) => {
      box.current = element;
    },
    className: 'modal-box',
    role: 'dialog',
    'aria-modal': true,
    'aria-labelledby': titleId,
    tabIndex: -1,
  };
  useDialogFocus(box, true, onClose);
  // An animated page creates a containing block for fixed children.
  // Keep the overlay above the dock and sized to the viewport, even on long pages.
  return createPortal(
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {as === 'form' ? (
        <form {...props} onSubmit={onSubmit}>
          {children}
        </form>
      ) : (
        <div {...props}>{children}</div>
      )}
    </div>,
    document.body,
  );
}
