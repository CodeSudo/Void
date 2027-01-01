import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteField, doc, FieldPath, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { songRef, validRef, type SongRef } from '../domain/invites';
import { roomEdit, RoomIssue, type RoomEdit } from '../domain/roomEdits';
import { isBoard, preview, readBoard, type RequestEntry, type RoomQueue } from '../domain/roomQueue';
import { unavailable } from '../domain/tracks';
import type { Track } from '../domain/music';
import { readSong } from '../catalog/readSong';
import type { Room } from './useRoom';
import type { Player } from './usePlayer';

export const roomRef = (id: string) => doc(db, 'listeningRooms', id);
type State = { id: string; playing: SongRef; board: RoomQueue | null };

export function useRoomQueue(uid: string, room: Room | null, player: Player) {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState('');
  const pending = useRef<AbortController>();
  const latest = useRef(player);
  latest.current = player;
  const host = room?.role === 'host' ? room.id : '';
  const current = state?.id === room?.id ? state : undefined;
  const board = current?.board;
  const upcoming = useMemo(
    () => (host ? preview(player.queue, player.qIndex) : []),
    [host, player.queue, player.qIndex],
  );

  // Reuse the guest's playback subscription. A host normally only writes heartbeats.
  const receive = useCallback(
    (id: string, data: unknown) => {
      if (!validRef(data)) return;
      setState({ id, playing: songRef(data), board: readBoard(data.social, uid, data) });
    },
    [uid],
  );
  useEffect(() => {
    setState(undefined);
    setBusy(false);
    setWarning('');
    const stop = host
      ? onSnapshot(
          roomRef(host),
          { includeMetadataChanges: true },
          (snap) => {
            if (!snap.metadata.hasPendingWrites) receive(host, snap.data());
          },
          () => setWarning('The shared queue lost its connection. Reopen the room to reconnect.'),
        )
      : undefined;
    return () => {
      stop?.();
      pending.current?.abort();
      pending.current = undefined;
    };
  }, [room?.id, host, receive]);

  // Only send a new preview when the next three identities change. A heartbeat
  // always leaves the shared fields intact, including concurrent guest edits.
  const previewKey = JSON.stringify(upcoming);
  const published = board ? JSON.stringify(board.upcoming) : '';
  useEffect(() => {
    if (!host || !published || previewKey === published) return;
    let active = true;
    const ref = roomRef(host);
    runTransaction(db, async (tx) => {
      const raw = (await tx.get(ref)).data()?.social;
      if (active && isBoard(raw) && JSON.stringify(readPreview(raw.upcoming)) !== previewKey)
        tx.update(ref, { 'social.upcoming': upcoming });
    }).catch(() => {
      if (active) setWarning('Couldn’t update Up next. Check your connection.');
    });
    return () => {
      active = false;
    };
  }, [host, published, previewKey, upcoming]);

  async function perform(edit: RoomEdit, queue?: 'next' | 'end') {
    if (!room || pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setBusy(true);
    setWarning('');
    const live = () => pending.current === ctrl;
    try {
      let song: Track | null = null;
      if (queue && edit.type === 'remove') {
        if (!host) return;
        // Re-resolve the exact ID with the host's own catalog access. Keep the
        // request available if lookup fails, times out or the host leaves.
        const timer = setTimeout(() => ctrl.abort(), 12000);
        try {
          song = await readSong(edit.entry.song, ctrl.signal);
        } catch {
          throw new RoomIssue('Couldn’t load that recording. Try again.');
        } finally {
          clearTimeout(timer);
        }
        if (!live()) return;
        if (!song || unavailable(song)) throw new RoomIssue('This recording is unavailable to you.');
      }
      const ref = roomRef(room.id);
      await runTransaction(db, async (tx) => {
        const snapshot = await tx.get(ref);
        if (!live() || ctrl.signal.aborted) throw new RoomIssue('The room action was cancelled.');
        const change = roomEdit(snapshot.data(), uid, edit, serverTimestamp());
        tx.update(ref, new FieldPath(...change.field), change.value ?? deleteField());
      });
      if (!live()) return;
      if (song && queue) latest.current.enqueue([song], queue === 'next');
      if (edit.type === 'request') toast.success('Requested in the room');
    } catch (err) {
      if (live()) {
        const message =
          err instanceof RoomIssue
            ? err.message
            : edit.type === 'enable'
              ? 'Couldn’t enable sharing. Check the connection and room permissions.'
              : 'Couldn’t update the room. Check your connection and try again.';
        setWarning(message);
        if (edit.type === 'request') toast.error(message);
      }
    } finally {
      if (live()) {
        pending.current = undefined;
        setBusy(false);
      }
    }
  }
  return {
    uid,
    board,
    playing: current?.playing,
    warning,
    busy,
    receive,
    perform,
    enable: () => perform({ type: 'enable', upcoming }),
    request: (song: Track) => perform({ type: 'request', song: songRef(song) }),
    accept: (entry: RequestEntry, where: 'next' | 'end') => perform({ type: 'remove', entry }, where),
  };
}
function readPreview(items: unknown[]) {
  return items.filter(validRef).map(songRef);
}
export type SharedQueue = ReturnType<typeof useRoomQueue>;
