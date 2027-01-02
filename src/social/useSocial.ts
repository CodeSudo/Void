import { useEffect, useState, useRef } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../platform/database';
import type { Player } from '../player/usePlayer';
import { broadcast, clearBroadcast, settingsRef, socialSettings, noSharing } from './storage';
import { readProfile, type Profile, fromProfileHash } from './taste';
import { useOnline } from '../platform/pwa';

export function useSocial(uid: string, player: Player, privateMode: boolean) {
  const [settings, setSettings] = useState(noSharing);
  const [problem, setProblem] = useState(false);
  const [lookup, search] = useState('');
  const online = useOnline();
  const song = player.currentSong;
  const playing = player.isPlaying && !privateMode && !player.ad && settings.enabled && online;
  useEffect(() => {
    if (!online) return;
    return onSnapshot(
      settingsRef(db, uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        setSettings(socialSettings(snap.data()));
        setProblem(false);
      },
      () => {
        setProblem(true);
        setSettings(noSharing);
      },
    );
  }, [uid, online]);
  useEffect(() => {
    if (!playing || !song) return;
    const writer = crypto.randomUUID();
    let stopped = false;
    const share = () => {
      if (stopped) return;
      void broadcast(db, uid, writer, song).catch(() => {
        if (!stopped) setProblem(true);
      });
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      void clearBroadcast(db, uid, writer).catch(() => {});
    };
    share();
    const timer = setInterval(share, 35000);
    window.addEventListener('pagehide', stop);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [uid, playing, song]);
  return { uid, settings, online, privateMode, problem, lookup, search };
}
export type Social = ReturnType<typeof useSocial>;

export function useProfile(uid: string) {
  const [result, set] = useState<{ uid: string; profile: Profile | null; error?: boolean }>();
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, 'profiles', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        set({ uid, profile: readProfile(uid, snap.data()) });
      },
      () => set({ uid, profile: null, error: true }),
    );
  }, [uid]);
  return result?.uid === uid ? result : undefined;
}
export function useProfileLinks(search: Social['search'], navigate: () => void) {
  const open = useRef(navigate);
  open.current = navigate;
  useEffect(() => {
    const receive = () => {
      const handle = fromProfileHash(location.hash);
      if (!handle) return;
      history.replaceState(null, '', location.pathname + location.search);
      search(handle);
      open.current();
    };
    receive();
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, [search]);
}
