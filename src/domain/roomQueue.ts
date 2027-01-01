import { isRecord, type Track } from './music';
import { sameTrack, trackKey } from './tracks';
import { songRef, validRef, type SongRef } from './invites';

export const reactions = { heart: 'Love', fire: 'Fire', dance: 'Dance', encore: 'Encore' } as const;
export type Reaction = keyof typeof reactions;
export const requestLimit = 30;
export const participantLimit = 100;
export const previewSize = 3;

export type RequestEntry = {
  uid: string;
  song: SongRef;
  at: number;
  votes: number;
  voted: boolean;
};
export type RoomQueue = {
  accepting: boolean;
  upcoming: SongRef[];
  requests: RequestEntry[];
  counts: Record<Reaction, number>;
  mine?: Reaction;
};

// Project a bounded, public preview. Never serialize the player's queue or media addresses.
export function preview(queue: Track[], index: number): SongRef[] {
  if (!queue[index]) return [];
  return queue
    .slice(index + 1, index + 1 + previewSize)
    .map(songRef)
    .filter(validRef);
}
export function emptyBoard(upcoming: SongRef[]) {
  return { accepting: true, upcoming, requests: {}, votes: {}, reactions: {} };
}

function timestamp(input: unknown) {
  const ms = isRecord(input) && typeof input.toMillis === 'function' ? input.toMillis() : input;
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null;
}
export function isBoard(value: unknown): value is {
  accepting: boolean;
  upcoming: unknown[];
  requests: Record<string, unknown>;
  votes: Record<string, unknown>;
  reactions: Record<string, unknown>;
} {
  return (
    isRecord(value) &&
    typeof value.accepting === 'boolean' &&
    Array.isArray(value.upcoming) &&
    isRecord(value.requests) &&
    isRecord(value.votes) &&
    isRecord(value.reactions)
  );
}

export function readBoard(raw: unknown, uid: string, playing: SongRef): RoomQueue | null {
  if (!isBoard(raw)) return null;
  const requests = new Map<string, RequestEntry>();
  for (const [who, item] of Object.entries(raw.requests)) {
    if (!validRef(item)) continue;
    const at = timestamp(item.at);
    if (at !== null) requests.set(who, { uid: who, song: songRef(item), at, votes: 0, voted: false });
  }
  // Votes point to one submission, so withdrawing and requesting again never revives old votes.
  for (const [voter, vote] of Object.entries(raw.votes)) {
    if (!isRecord(vote) || typeof vote.target !== 'string') continue;
    const item = requests.get(vote.target);
    if (item && timestamp(vote.at) === item.at) {
      item.votes++;
      if (voter === uid) item.voted = true;
    }
  }
  const counts = { heart: 0, fire: 0, dance: 0, encore: 0 };
  let mine: Reaction | undefined;
  for (const [who, entry] of Object.entries(raw.reactions)) {
    if (
      !isRecord(entry) ||
      entry.track !== trackKey(playing) ||
      typeof entry.code !== 'string' ||
      !Object.hasOwn(counts, entry.code)
    )
      continue;
    const code = entry.code as Reaction;
    counts[code]++;
    if (who === uid) mine = code;
  }
  return {
    accepting: raw.accepting,
    upcoming: raw.upcoming.slice(0, previewSize).filter(validRef).map(songRef),
    requests: [...requests.values()].sort(
      (a, b) => b.votes - a.votes || a.at - b.at || a.uid.localeCompare(b.uid),
    ),
    counts,
    mine,
  };
}

export function requestIssue(board: RoomQueue, uid: string, song: SongRef) {
  if (!board.accepting) return 'The host paused requests.';
  if (!validRef(song)) return 'This recording can’t be shared.';
  if (board.requests.some((entry) => sameTrack(entry.song, song)))
    return 'Already requested. Vote for it in Room controls.';
  if (board.requests.some((entry) => entry.uid === uid))
    return 'Withdraw your current request before suggesting another song.';
  if (board.upcoming.some((item) => sameTrack(item, song))) return 'This song is already up next.';
  if (board.requests.length >= requestLimit)
    return 'The request list is full. Try again when the host clears a spot.';
  return '';
}

export function currentRequest(board: RoomQueue, expected: RequestEntry) {
  return board.requests.find(
    (entry) => entry.uid === expected.uid && entry.at === expected.at && sameTrack(entry.song, expected.song),
  );
}
