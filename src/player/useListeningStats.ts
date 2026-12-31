import { useRef, useEffect } from 'react';
import { doc, runTransaction, updateDoc, increment, deleteField } from 'firebase/firestore';
import { db } from '../platform/database';
import toast from 'react-hot-toast';
import type { Track } from '../domain/music';
import { statsUpdate, mergeStats, type Stats } from '../domain/userdata';
import { isYear, addYearPlay, countListen, type ListenCounter } from '../library/listening';

interface ListeningOptions {
  uid: string;
  currentSong: Track | null;
  isPlaying: boolean;
  buffering: boolean;
  playError: boolean;
  active: React.RefObject<boolean>;
  stats: Stats | null;
  setStats: React.Dispatch<React.SetStateAction<Stats | null>>;
  onPlay(): void;
  privateMode: boolean;
}

export function useListeningStats({
  uid,
  currentSong,
  isPlaying,
  buffering,
  playError,
  active,
  stats,
  setStats,
  onPlay,
  privateMode,
}: ListeningOptions) {
  const latestSong = useRef(currentSong);
  latestSong.current = currentSong;
  // Count playback while the player is running and ready. Flush partial minutes on pauses without counting another play.
  const listen = useRef<ListenCounter>({});
  const yearWrites = useRef(Promise.resolve());
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const recordListen = (event: ReturnType<typeof countListen>) => {
    if (!event) return;
    const { song, seconds, date, countPlay } = event;
    if (privateMode) {
      if (countPlay) onPlay();
      return;
    }
    const ref = doc(db, 'users', uid, 'years', String(date.getFullYear()));
    // Serialize this device's checkpoints. Transactions also preserve other devices' plays.
    yearWrites.current = yearWrites.current
      .then(() =>
        runTransaction(db, async (tx) => {
          const previous = (await tx.get(ref)).data();
          tx.set(ref, addYearPlay(isYear(previous) ? previous : undefined, song, seconds, date, countPlay));
        }),
      )
      .catch(() => {
        if (active.current) toast.error('Couldn’t sync your recap.', { id: 'recap-sync' });
      });
    const updates = countPlay
      ? statsUpdate(statsRef.current, song, seconds, { increment, deleteField }, date.getTime())
      : { 'stats.seconds': increment(seconds) };
    updateDoc(doc(db, 'users', uid), updates).catch(() => {});
    if (countPlay) onPlay();
    if (active.current)
      setStats((prev) =>
        countPlay || !prev
          ? mergeStats(prev, song, seconds, date.getTime())
          : { ...prev, seconds: prev.seconds + seconds },
      );
  };
  const flushListen = (end = false) => {
    const state = listen.current;
    if (state.song && state.started) recordListen(countListen(state, state.song, 0, state.started, true));
    if (end) listen.current = {};
  };
  useEffect(() => () => flushListen(true), [currentSong?.source, currentSong?.id]);
  useEffect(() => {
    if (!isPlaying || buffering || playError) {
      flushListen();
      return;
    }
    const timer = setInterval(() => {
      const date = new Date();
      const started = listen.current.started;
      if (started && started.getFullYear() !== date.getFullYear()) flushListen(true);
      recordListen(countListen(listen.current, latestSong.current, 1, date));
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, buffering, playError, currentSong?.id, currentSong?.source]);
  useEffect(() => {
    const save = () => flushListen();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, []);

  return { flushListen, yearWrites };
}
