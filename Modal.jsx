import { useLayoutEffect, useRef } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
const DIALOG = '[role="dialog"][aria-modal="true"]';

// Shared by the player and popups that may open in front of it.
export function useDialogFocus(box, open, onClose) {
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const root = box.current;
    if (!root || !open) return;
    const opener = document.activeElement;
    const controls = () => [...root.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length && !el.closest('[inert]'));
    const topmost = () => [...document.querySelectorAll(DIALOG)].at(-1) === root;
    const focusFirst = () => (root.querySelector('[data-autofocus]') || controls()[0] || root).focus({ preventScroll: true });
    if (topmost()) focusFirst();
    const onFocus = event => {
      if (topmost() && !root.contains(event.target)) focusFirst();
    };
    const onKey = event => {
      if (!topmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = controls();
      const index = items.indexOf(document.activeElement);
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
        target?.focus({ preventScroll: true });
      });
    };
  }, [box, open]);
}

export default function Modal({ titleId, onClose, as: Tag = 'div', children, ...rest }) {
  const box = useRef(null);
  useDialogFocus(box, true, onClose);
  return (
    <div className="modal" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <Tag ref={box} className="modal-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} {...rest}>{children}</Tag>
    </div>
  );
}
