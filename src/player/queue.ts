import type { Track } from '../domain/music';
import { reorder, sameTrack } from '../domain/tracks';

export interface PlayQueue {
  queue: Track[];
  qIndex: number;
}
type Action =
  | { type: 'select'; queue: Track[]; index: number }
  | { type: 'move'; from: number; to: number }
  | { type: 'remove'; index: number }
  | { type: 'insert'; song: Track; next: boolean }
  | { type: 'preview'; song: Track; seconds: number };

export const emptyQueue: PlayQueue = { queue: [], qIndex: -1 };
export function queueReducer(state: PlayQueue, action: Action): PlayQueue {
  const { queue, qIndex } = state;
  switch (action.type) {
    case 'select':
      if (!Number.isInteger(action.index) || !action.queue[action.index]) return state;
      return { queue: action.queue, qIndex: action.index };
    case 'move': {
      const next = reorder(queue, qIndex, action.from, action.to);
      return next.queue === queue ? state : { queue: next.queue, qIndex: next.index };
    }
    case 'remove': {
      if (!Number.isInteger(action.index) || !queue[action.index]) return state;
      const next = queue.filter((_, i) => i !== action.index);
      if (!next.length) return emptyQueue;
      return { queue: next, qIndex: action.index < qIndex ? qIndex - 1 : Math.min(qIndex, next.length - 1) };
    }
    case 'insert': {
      const next = queue.slice();
      next.splice(action.next ? qIndex + 1 : next.length, 0, action.song);
      return { queue: next, qIndex: Math.max(0, qIndex) };
    }
    case 'preview':
      if (!Number.isFinite(action.seconds) || action.seconds <= 0) return state;
      return {
        qIndex,
        queue: queue.map((item) =>
          sameTrack(item, action.song) ? { ...item, previewDuration: action.seconds } : item,
        ),
      };
  }
}
