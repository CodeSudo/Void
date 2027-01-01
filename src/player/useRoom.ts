import { useRoomQueue, roomRef as ref } from './useRoomQueue';
import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { parseBroadcast, positionAt, roomLifetime, type Broadcast } from '../domain/room';
import { songRef, roomId } from '../domain/invites';
import { trackKey, sameTrack, playableTime, unavailable } from '../domain/tracks';
import type { Track } from '../domain/music';
import { readSong } from '../catalog/readSong';
import type { Player } from './usePlayer';

export type Room = { role: 'host' | 'guest'; id: string };
const path = 'listeningRooms';
const publishState = (uid: string, player: Player, song: Track) => ({
  ownerUid: uid,
  ...songRef(song),
  position: Math.max(0, player.playbackSnapshot().position),
  speed: player.speed,
  playing: player.isPlaying && !player.buffering && !player.ad,
  updatedAt: serverTimestamp(),
});

function align(player: Player, song: Track, state: Broadcast, force = false) {
  if (player.ad) return;
  const same = sameTrack(player.currentSong, song);
  const target = positionAt(state, same && player.duration ? player.duration : playableTime(song));
  if (state.speed !== player.speed) player.applySpeed(state.speed);
  if (!same || (!state.playing && player.buffering)) {
    if (state.playing) player.playSong([song], 0, { resumeAt: target, fromRoom: true });
    else player.loadPaused([song], 0, target);
    return;
  }
  if (force || Math.abs(player.progress - target) > (state.playing ? 1.5 : 0.3)) player.seekTo(target, true);
  if (!state.playing || !player.isPlaying || force) player.requestPlayback(state.playing, true);
}

export function useRoom(
  uid: string,
  player: Player,
  room: Room | null,
  setRoom: (next: Room | null) => void,
  privateMode: boolean,
) {
  const shared = useRoomQueue(uid, room, player);
  const [visible, show] = useState(false);
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const mounted = useRef(false);
  const latest = useRef(player);
  latest.current = player;
  const remote = useRef<{ event: Broadcast; song: Track } | null>(null);
  const previousSpeed = useRef(1);
  const host = room?.role === 'host' ? room.id : '';
  const guest = room?.role === 'guest' ? room.id : '';
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const receive = () => {
      const id = roomId(location.hash);
      if (!id) return;
      history.replaceState(null, '', location.pathname + location.search);
      if (privateMode || room) {
        toast('End your current session before opening another invitation.');
        return;
      }
      setInvite(id);
      show(true);
    };
    receive();
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, [room, privateMode]);

  function close() {
    show(false);
    setInvite('');
  }
  function leave() {
    if (guest) {
      latest.current.requestPlayback(false, true);
    }
    setRoom(null);
    close();
    setProblem('');
  }
  async function create() {
    if (!player.currentSong || privateMode || room || busy) return;
    setBusy(true);
    try {
      const link = await addDoc(collection(db, path), publishState(uid, player, player.currentSong));
      if (!mounted.current || !latest.current.currentSong) {
        await deleteDoc(link);
        return;
      }
      setRoom({ role: 'host', id: link.id });
    } catch {
      if (mounted.current) toast.error('Couldn’t start a listening room. Try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function join() {
    if (!invite || room || privateMode) return;
    previousSpeed.current = player.speed;
    player.requestPlayback(false);
    setRoom({ role: 'guest', id: invite });
    close();
  }

  // Send transitions immediately, including seeks while paused. A heartbeat corrects drift.
  useEffect(() => {
    if (!host) return;
    const link = ref(host);
    let live = true;
    const send = () => {
      if (!live) return;
      const current = latest.current;
      if (!current.currentSong) {
        leave();
        return;
      }
      updateDoc(link, publishState(uid, current, current.currentSong)).catch(() => {
        if (live) {
          leave();
          toast.error('Room updates stopped. Please start a new room.');
        }
      });
    };
    send();
    const timer = setInterval(send, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [
    host,
    player.currentSong?.source,
    player.currentSong?.id,
    player.isPlaying,
    player.buffering,
    player.speed,
    player.seekVersion,
    !!player.ad,
  ]);
  useEffect(() => {
    if (!host) return;
    return () => {
      deleteDoc(ref(host)).catch(() => {
        if (mounted.current) toast.error('Couldn’t close the room immediately. Its link will expire.');
      });
    };
  }, [host]);

  useEffect(() => {
    if (!guest) return;
    let live = true;
    let request: AbortController | undefined;
    let last: Broadcast | null = null;
    let lastSignal = Date.now();
    let loading = '';
    function end() {
      if (!live) return;
      live = false;
      leave();
      toast('The listening room ended or is unavailable.');
    }
    const timeout = setInterval(() => {
      if (Date.now() - lastSignal >= roomLifetime) end();
    }, 5000);
    const stop = onSnapshot(
      ref(guest),
      async (snap) => {
        if (!live) return;
        const data = snap.data();
        const event = parseBroadcast(data);
        if (!event) {
          end();
          return;
        }
        shared.receive(guest, data);
        // Votes and reactions do not extend room lifetime or issue player commands.
        if (last && last.updatedAt === event.updatedAt && sameTrack(last, event)) return;
        last = event;
        lastSignal = Date.now();
        if (remote.current && sameTrack(remote.current.song, event)) {
          remote.current.event = event;
          align(latest.current, remote.current.song, event);
          return;
        }
        const key = trackKey(event);
        if (loading === key) return;
        loading = key;
        remote.current = null;
        latest.current.requestPlayback(false, true);
        request?.abort();
        const controller = new AbortController();
        request = controller;
        const timer = setTimeout(() => controller.abort(), 13000);
        try {
          const song = await readSong(event, controller.signal);
          if (!live || request !== controller) return;
          if (!song || unavailable(song)) throw Error('unavailable');
          setProblem('');
          remote.current = { event: last, song };
          align(latest.current, song, last);
        } catch {
          if (live && request === controller) setProblem('This track is unavailable here. Waiting for the host.');
        } finally {
          clearTimeout(timer);
          if (request === controller) loading = '';
        }
      },
      end,
    );
    return () => {
      live = false;
      stop();
      request?.abort();
      clearInterval(timeout);
      remote.current = null;
      if (mounted.current) {
        latest.current.applySpeed(previousSpeed.current);
        setProblem('');
      }
    };
  }, [guest, shared.receive]);
  function sync() {
    const current = remote.current;
    if (current) align(latest.current, current.song, current.event, true);
    else toast('Waiting for a playable track from the host.');
  }
  return {
    room,
    shared,
    open: () => show(true),
    visible,
    invite,
    busy,
    problem,
    create,
    join,
    leave,
    close,
    sync,
  };
}
export type RoomControls = ReturnType<typeof useRoom>;
