import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Ic } from './icons';

type Props = {
  length: number;
  label: string;
  repairs?: boolean;
  children(index: number): ReactNode;
};

export function TrackList(props: Props) {
  if (props.length <= 80)
    return <div className="rows one">{Array.from({ length: props.length }, (_, i) => props.children(i))}</div>;
  return <WindowedList {...props} />;
}

const buffer = 6;

// Use the page's scroll area so the album header, tools and rows scroll together.
// A CSS step includes the inter-row gap and scales with the user's font size.
function WindowedList({ length, label, repairs, children }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLFormElement>(null);
  const jump = useRef<(index: number) => void>(() => {});
  const [focused, setFocused] = useState<number>();
  const [range, setRange] = useState({ first: 0, end: 12 });
  const [target, setTarget] = useState<number>();

  useLayoutEffect(() => {
    const rows = list.current!;
    const controls = bar.current!;
    const main = rows.closest('main')!;
    const header = main.querySelector<HTMLElement>('.top');
    const shell = main.closest('.shell');
    const bounds = () => {
      const rect = rows.getBoundingClientRect();
      const inset =
        (header?.offsetHeight ?? 0) + (main.querySelector<HTMLElement>('.selection-bar')?.offsetHeight ?? 0);
      const viewport = main.getBoundingClientRect();
      const bottom = Array.from(shell?.querySelectorAll<HTMLElement>('.dock,.bnav,.file-dock') ?? [])
        .filter((node) => node.offsetHeight)
        .reduce((edge, node) => Math.min(edge, node.getBoundingClientRect().top), viewport.bottom);
      const offset = viewport.top - rect.top + inset + controls.offsetHeight;
      return {
        offset,
        step: rect.height / length,
        height: bottom - viewport.top - inset - controls.offsetHeight,
        inset,
      };
    };
    let frame = 0;
    function measure() {
      frame = 0;
      const { offset, step, height, inset } = bounds();
      if (controls.style.top !== inset + 'px') controls.style.top = inset + 'px';
      if (step <= 0) return;
      const first = Math.max(0, Math.min(length - 1, Math.floor((offset + 1) / step)));
      const end = Math.min(length, Math.max(first + 1, Math.ceil((offset + height) / step)));
      setRange((last) => (last.first === first && last.end === end ? last : { first, end }));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    jump.current = (index) => {
      const { offset, step } = bounds();
      main.scrollTop += index * step - offset;
      if (frame) cancelAnimationFrame(frame);
      measure();
      setTarget(index);
    };
    const observer = new ResizeObserver(schedule);
    for (const element of [main, header, controls, rows, main.querySelector('.page')]) {
      if (element) observer.observe(element);
    }
    const changes = new MutationObserver(schedule);
    if (shell) changes.observe(shell, { childList: true });
    changes.observe(main, { childList: true });
    main.addEventListener('scroll', schedule, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      changes.disconnect();
      main.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
    };
  }, [length, repairs]);

  useLayoutEffect(() => {
    if (target === undefined) return;
    const item = list.current?.querySelector('[aria-posinset="' + (target + 1) + '"]');
    item
      ?.querySelector<HTMLElement>('.row-main:enabled, .row-acts button:enabled')
      ?.focus({ preventScroll: true });
    setTarget(undefined);
  }, [target]);

  const start = Math.max(0, range.first - buffer);
  const end = Math.min(length, range.end + buffer);
  const indices = Array.from({ length: end - start }, (_, i) => start + i);
  // Keep a focused control mounted across wheel / touch scrolling.
  if (focused !== undefined && focused < length) {
    if (focused < start) indices.unshift(focused);
    else if (focused >= end) indices.push(focused);
  }

  return (
    <>
      <form
        ref={bar}
        className="song-jump"
        aria-label={label}
        onSubmit={(event) => {
          event.preventDefault();
          const field = event.currentTarget.querySelector('input')!;
          jump.current(field.valueAsNumber - 1);
          field.value = '';
        }}
      >
        <button
          className="jump-top"
          type="button"
          title="Back to top"
          aria-label="Back to top"
          onClick={() => {
            const main = list.current?.closest('main');
            main?.scrollTo({ top: 0 });
            main?.focus({ preventScroll: true });
          }}
        >
          <Ic.down s={18} />
        </button>
        <span>
          {range.first + 1}
          <span className="range-end">–{range.end}</span> of {length}
        </span>
        <input
          required
          type="number"
          min="1"
          max={length}
          inputMode="numeric"
          aria-label="Song number"
          placeholder="#"
        />
        <button className="chip" type="submit">
          Jump
        </button>
      </form>
      <div
        ref={list}
        role="list"
        aria-label={label}
        className={'track-window' + (repairs ? ' with-repairs' : '')}
        style={{ '--count': length }}
      >
        {indices.map((i) => (
          <div
            className="track-slot"
            role="listitem"
            aria-setsize={length}
            aria-posinset={i + 1}
            key={i}
            style={{ '--index': i }}
            onFocusCapture={() => setFocused(i)}
            onBlurCapture={() => setFocused(undefined)}
          >
            {children(i)}
          </div>
        ))}
      </div>
    </>
  );
}
