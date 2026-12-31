import { usePages } from '../ui/usePages';
import { SongButton } from '../actions/SongButton';
import type { Track, Artwork } from '../domain/music';
import { useRef, useState } from 'react';
import { Ic } from '../ui/icons';

interface QueueProps {
  queue: Track[];
  index: number;
  playing: boolean;
  move(from: number, to: number): void;
  remove(i: number): void;
  select(i: number): void;
  name(song: Track): string;
  describe(song: Track): string;
  image(art?: Artwork): string;
}

// Drag on desktop, or use the same move actions from a keyboard or touchscreen.
export default function QueueList({
  queue,
  index,
  playing,
  move,
  remove,
  select,
  name,
  describe,
  image,
}: QueueProps) {
  const page = usePages(queue.length, 'Queue songs', 100, index);
  const drag = useRef<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const endDrag = () => {
    drag.current = null;
    setTarget(null);
  };
  function relocate(from: number, to: number, key?: 'up' | 'down') {
    if (from == null || from === to || !queue[to]) return;
    move(from, to);
    setAnnouncement(name(queue[from]) + ' moved to ' + (to + 1) + ' of ' + queue.length);
    if (key) {
      page.show(to);
      requestAnimationFrame(() => {
        const row = list.current?.querySelector<HTMLElement>('[data-index="' + to + '"]');
        const button = row?.querySelector<HTMLButtonElement>('.' + key);
        (button?.disabled ? row?.querySelector<HTMLButtonElement>('.row-main') : button)?.focus();
      });
    }
  }

  return (
    <>
      <span className="sr" role="status">
        {announcement}
      </span>
      {page.controls}
      <ol start={page.start + 1} className="queue-list" aria-label="Play queue" ref={list}>
        {queue.slice(page.start, page.end).map((song, offset) => {
          const i = page.start + offset;
          const title = name(song);
          const active = i === index;
          return (
            <li
              data-song
              data-index={i}
              key={i}
              className={'row q' + (active ? ' on' : '') + (target === i ? ' drop' : '')}
              aria-current={active ? 'true' : undefined}
              onDragOver={(event) => {
                if (drag.current == null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setTarget(i);
              }}
              onDrop={(event) => {
                if (drag.current == null) return;
                event.preventDefault();
                relocate(drag.current, i);
                endDrag();
              }}
            >
              <span
                className="grip"
                aria-hidden="true"
                draggable
                title="Drag to move"
                onDragStart={(event) => {
                  drag.current = i;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', title);
                  event.dataTransfer.setDragImage(
                    event.currentTarget.parentElement ?? event.currentTarget,
                    30,
                    25,
                  );
                }}
                onDragEnd={endDrag}
              />
              <button
                className="row-main"
                onClick={() => select(i)}
                aria-label={(active && playing ? 'Pause ' : 'Play ') + title + ', ' + describe(song)}
              >
                <img src={image(song.image)} alt="" draggable={false} />
                <span className="meta">
                  <b>{title}</b>
                  <small>{describe(song)}</small>
                </span>
              </button>
              <div className="row-acts">
                <button
                  className="up"
                  disabled={!i}
                  aria-label={'Move ' + title + ' up'}
                  onClick={() => relocate(i, i - 1, 'up')}
                >
                  <Ic.down s={16} />
                </button>
                <button
                  className="down"
                  disabled={i === queue.length - 1}
                  aria-label={'Move ' + title + ' down'}
                  onClick={() => relocate(i, i + 1, 'down')}
                >
                  <Ic.down s={16} />
                </button>
                <button aria-label={'Remove ' + title + ' from queue'} onClick={() => remove(i)}>
                  <Ic.x s={16} />
                </button>
                <SongButton song={song} queue={queue} index={i} />
              </div>
            </li>
          );
        })}
      </ol>
      {queue.length === 1 && <p className="empty">Use Play next on a song to add it here.</p>}
    </>
  );
}
