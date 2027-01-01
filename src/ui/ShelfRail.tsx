import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Ic } from './icons';

// Retain native scrolling and snapping for touch, and provide page controls for
// shelves that are wider than their viewport. No controls for a short shelf.
export function ShelfRail({ title, children }: { title: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ back: false, forward: false });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    function measure() {
      if (!el) return;
      const back = el.scrollLeft > 2,
        forward = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
      setEdges((old) => (old.back === back && old.forward === forward ? old : { back, forward }));
    }
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    const changes = new MutationObserver(measure);
    changes.observe(el, { childList: true });
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer?.disconnect();
      changes.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, []);
  const scroll = (direction: number) => {
    const el = track.current;
    if (!el) return;
    const first = el.children[0],
      second = el.children[1];
    const step = second
      ? second.getBoundingClientRect().left - first.getBoundingClientRect().left
      : el.clientWidth;
    if (step <= 0) return;
    el.scrollBy({
      left: direction * step * Math.max(1, Math.floor(el.clientWidth / step)),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };
  return (
    <div className="shelf-rail">
      <div className="scroller" role="group" aria-label={title} ref={track}>
        {children}
      </div>
      {(edges.back || edges.forward) && (
        <div className="shelf-step">
          <button aria-label={'Previous items in ' + title} disabled={!edges.back} onClick={() => scroll(-1)}>
            <Ic.back s={18} />
          </button>
          <button aria-label={'Next items in ' + title} disabled={!edges.forward} onClick={() => scroll(1)}>
            <Ic.back s={18} />
          </button>
        </div>
      )}
    </div>
  );
}
