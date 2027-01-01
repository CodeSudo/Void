import { isRecord } from './music';
import { validRef, songRef, type SongRef } from './invites';
import { trackKey } from './tracks';
import {
  currentRequest,
  emptyBoard,
  isBoard,
  participantLimit,
  readBoard,
  requestIssue,
  type Reaction,
  type RequestEntry,
} from './roomQueue';

export type RoomEdit =
  | { type: 'enable'; upcoming: SongRef[] }
  | { type: 'disable' }
  | { type: 'accepting'; value: boolean }
  | { type: 'request'; song: SongRef }
  | { type: 'remove'; entry: RequestEntry }
  | { type: 'vote'; entry: RequestEntry }
  | { type: 'react'; code: Reaction; track: string };

export class RoomIssue extends Error {}

// Run on each transaction attempt against the latest document. A change touches
// only the chosen field, independently of the host's playback heartbeat.
export function roomEdit(
  data: unknown,
  uid: string,
  edit: RoomEdit,
  stamp: unknown,
): { field: string[]; value?: unknown } {
  if (!validRef(data)) throw new RoomIssue('This room has ended.');
  const host = data.ownerUid === uid;
  if (!host && (edit.type === 'enable' || edit.type === 'disable' || edit.type === 'accepting'))
    throw new RoomIssue('Only the host can change room settings.');
  const raw = data.social;
  if (edit.type === 'enable') {
    if (raw) throw new RoomIssue('The queue is already shared.');
    return { field: ['social'], value: emptyBoard(edit.upcoming.map(songRef)) };
  }
  const board = readBoard(raw, uid, data);
  if (!board || !isBoard(raw)) throw new RoomIssue('The shared queue is closed.');
  switch (edit.type) {
    case 'disable':
      return { field: ['social'] };
    case 'accepting':
      return { field: ['social', 'accepting'], value: edit.value };
    case 'request': {
      const issue = requestIssue(board, uid, edit.song);
      if (issue) throw new RoomIssue(issue);
      return { field: ['social', 'requests', uid], value: { ...songRef(edit.song), at: stamp } };
    }
    case 'remove': {
      if (!host && edit.entry.uid !== uid) throw new RoomIssue('Only the host can remove another request.');
      if (!currentRequest(board, edit.entry)) throw new RoomIssue('This request has changed.');
      return { field: ['social', 'requests', edit.entry.uid] };
    }
    case 'vote': {
      const entry = currentRequest(board, edit.entry);
      const target = raw.requests[edit.entry.uid];
      if (!entry || !isRecord(target)) throw new RoomIssue('This request has changed.');
      const field = ['social', 'votes', uid];
      if (entry.voted) return { field };
      if (!Object.hasOwn(raw.votes, uid) && Object.keys(raw.votes).length >= participantLimit)
        throw new RoomIssue('This room has reached its voter limit.');
      return { field, value: { target: entry.uid, at: target.at } };
    }
    case 'react': {
      if (edit.track !== trackKey(data)) throw new RoomIssue('The host changed the song.');
      const field = ['social', 'reactions', uid];
      if (board.mine === edit.code) return { field };
      if (!Object.hasOwn(raw.reactions, uid) && Object.keys(raw.reactions).length >= participantLimit)
        throw new RoomIssue('This room has reached its reaction limit.');
      return { field, value: { track: edit.track, code: edit.code } };
    }
  }
}
