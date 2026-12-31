import { useEffect, useState } from 'react';

// Display only one page. Playback and edits still use absolute indexes in the full list.
export function usePages(length: number, label: string, size = 100, current = 0) {
  const [offset, setOffset] = useState(() => Math.floor(current / size));
  const count = Math.ceil(length / size);
  const page = Math.max(0, Math.min(offset, count - 1));
  const start = page * size;
  const end = Math.min(length, start + size);
  useEffect(() => setOffset(Math.floor(current / size)), [current, size]);
  const controls = count > 1 && (
    <div className="track-pages" role="group" aria-label={label}>
      <button className="chip" disabled={!page} onClick={() => setOffset(page - 1)}>
        Previous
      </button>
      <select aria-label={label + ' range'} value={page} onChange={(e) => setOffset(Number(e.target.value))}>
        {Array.from({ length: count }, (_, i) => (
          <option value={i} key={i}>
            {i * size + 1}–{Math.min(length, (i + 1) * size)} of {length}
          </option>
        ))}
      </select>
      <button className="chip" disabled={end === length} onClick={() => setOffset(page + 1)}>
        Next
      </button>
    </div>
  );
  return { start, end, controls, show: (i: number) => setOffset(Math.floor(i / size)) };
}
