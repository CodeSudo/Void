import type { PlaybackSnapshot } from '../domain/music';
import type { RemoteSession } from '../library/listening';
import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../platform/database';
import { readSession, sessionData } from '../library/listening';
import { readSetting, writeSetting } from '../library/library';

interface HandoffOptions extends Omit<PlaybackSnapshot, 'volume' | 'position'> {
  uid: string;
  suspended: boolean;
  snapshot(): PlaybackSnapshot;
  pause(): void;
  resume(session: RemoteSession): void;
}

const newId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const deviceName = () => (/iPhone|Android|Mobile/i.test(navigator.userAgent) ? 'Phone' : 'Browser');

// A new playback start takes ownership. A late heartbeat can never reclaim it.
export function useHandoff({
  uid,
  suspended,
  queue,
  qIndex,
  isPlaying,
  repeatMode,
  isShuffle,
  snapshot,
  pause,
  resume,
}: HandoffOptions) {
  const [writer] = useState(newId);
  const [preferred, setEnabled] = useState(() => readSetting('void_sync_' + uid) !== 'off');
  const enabled = preferred && !suspended;
  const [remote, setRemote] = useState<RemoteSession | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const owner = useRef(false);
  const generation = useRef(0);
  const taking = useRef(false);
  const deferred = useRef<ReturnType<typeof setTimeout>>();
  const started = useRef(false);
  const latest = useRef({ snapshot, pause, resume });
  latest.current = { snapshot, pause, resume };
  const ref = () => doc(db, 'users', uid, 'sessions', 'current');

  useEffect(() => {
    if (!enabled) {
      owner.current = false;
      setRemote(null);
      return;
    }
    let active = true;
    const unsub = onSnapshot(
      ref(),
      (snap) => {
        if (!active || snap.metadata?.hasPendingWrites) return;
        setError(false);
        const data = snap.exists() ? snap.data() : null;
        const other = readSession(data, writer);
        if (data?.writer === writer) owner.current = true;
        if (other && owner.current && !taking.current) {
          owner.current = false;
          if (latest.current.snapshot().isPlaying && other.playing) latest.current.pause();
        }
        setRemote(other);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
      generation.current++;
      taking.current = false;
      clearTimeout(deferred.current);
      unsub();
    };
  }, [enabled, uid, writer, retry]);

  // Save queue edits, explicit pauses and seeks. While playing, checkpoint every 20s.
  const publish = async (claim = false, paused = false) => {
    clearTimeout(deferred.current);
    if (!enabled || (!claim && !owner.current && !taking.current)) return;
    const version = ++generation.current;
    const data = sessionData(latest.current.snapshot(), writer, deviceName(), serverTimestamp());
    if (data && paused) data.playing = false;
    const acquire = !!data?.playing && (claim || taking.current);
    taking.current = acquire;
    if (acquire) setRemote(null);
    try {
      // A transaction requires connectivity. An offline start must not be replayed over a newer device.
      const saved = await runTransaction(db, async (tx) => {
        const target = ref();
        const current = await tx.get(target);
        if (version !== generation.current) return false;
        if (!acquire && current.data()?.writer !== writer) return false;
        if (data) tx.set(target, data);
        else tx.delete(target);
        return true;
      });
      if (generation.current !== version) return;
      owner.current = saved && !!data;
      setError(false);
    } catch {
      if (generation.current === version) setError(true);
    } finally {
      if (generation.current === version) taking.current = false;
    }
  };
  const send = useRef(publish);
  send.current = publish;
  const schedule = () => {
    if (!enabled) return;
    clearTimeout(deferred.current);
    deferred.current = setTimeout(() => send.current(), 400);
  };
  useEffect(() => {
    const claim = enabled && isPlaying && !started.current;
    started.current = enabled && isPlaying;
    if (!enabled) return;
    if (claim) {
      send.current(true);
      return;
    }
    if (owner.current || taking.current) schedule();
    return () => clearTimeout(deferred.current);
  }, [queue, qIndex, isPlaying, repeatMode, isShuffle, enabled, retry]);

  useEffect(() => {
    if (!enabled || !isPlaying) return;
    const timer = setInterval(() => send.current(), 20000);
    const hidden = () => {
      if (document.hidden) send.current();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [enabled, isPlaying]);

  return {
    enabled,
    error,
    remote,
    schedule,
    publish,
    toggle() {
      writeSetting('void_sync_' + uid, enabled ? 'off' : 'on');
      setEnabled(!enabled);
    },
    retry() {
      started.current = false;
      setRetry((n) => n + 1);
    },
    take() {
      if (!remote) return;
      latest.current.resume(remote);
      // The playing state might already be true when switching queues.
      started.current = false;
      setRemote(null);
    },
  };
}
