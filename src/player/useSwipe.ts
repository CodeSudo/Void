import { useRef, type HTMLAttributes } from 'react';
import { swipeDirection } from './mini';

// Only attach to the artwork and dock title. Scrolling the queue, dragging the
// desktop grip and adjusting the volume or seek sliders keep their own gestures.
export function useSwipe(previous: () => void, next: () => void, expand: () => void): HTMLAttributes<HTMLElement> {
  const start = useRef<{ id: number; x: number; y: number; time: number }>();
  const suppress = useRef(0);
  return {
    onPointerDown(e) {
      start.current = undefined;
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      suppress.current = 0;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
      // Touch pointers have implicit capture on the initial hit target.
    },
    onPointerCancel() {
      start.current = undefined;
    },
    onPointerUp(e) {
      const from = start.current;
      start.current = undefined;
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x,
        dy = e.clientY - from.y;
      if (Math.hypot(dx, dy) > 12) suppress.current = Date.now() + 500;
      const action = swipeDirection(dx, dy, e.timeStamp - from.time);
      if (action) ({ previous, next, expand })[action]();
    },
    onClickCapture(e) {
      if (e.detail > 0 && Date.now() < suppress.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
