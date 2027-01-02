import { prepareCovers } from './artwork';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../platform/database';
import { readSetting, writeSetting } from '../library/library';
import { previewChanges, type LibraryCopy, type Change, type Pending } from './changes';
import { acknowledge, clearCopy, enqueueChange, pendingChanges, readCopy, saveCopy } from './deviceStore';
import { replay, EditConflict } from './replay';

const empty: LibraryCopy = { liked: [], followed: [], playlists: [] };

export function useDeviceLibrary(
  uid: string,
  online: boolean,
  live: LibraryCopy,
  profileReady: boolean,
  listsReady: boolean,
) {
  const key = 'void_cache_' + uid;
  const [enabled, setEnabled] = useState(() => readSetting(key) !== 'off');
  const [stored, setStored] = useState<LibraryCopy | null>(null);
  const [savedAt, setSavedAt] = useState(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const active = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(async () => {
    const list = await pendingChanges(uid);
    if (active.current) setPending(list);
  }, [uid]);

  useEffect(() => {
    active.current = true;
    let current = true;
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('void-library-' + uid);
      channel.current.onmessage = () => void refresh().catch(() => {});
    }
    Promise.all([readCopy(uid), refresh()])
      .then(([copy]) => {
        if (current && copy && readSetting(key) !== 'off') {
          setStored(copy);
          setSavedAt(copy.updated);
        }
      })
      .catch(() => {
        if (current) setError('Device storage is unavailable. Offline changes cannot be saved.');
      })
      .finally(() => {
        if (current) setLoaded(true);
      });
    return () => {
      active.current = false;
      current = false;
      channel.current?.close();
      channel.current = null;
    };
  }, [uid, key, refresh]);

  useEffect(() => {
    if (online && enabled && stored) return prepareCovers(stored);
  }, [online, enabled, stored]);

  // Never let an empty startup snapshot erase yesterday's library.
  useEffect(() => {
    if (!enabled || !loaded || !profileReady || !listsReady || !online || pending.length) return;
    let current = true;
    const timer = setTimeout(() => {
      if (readSetting(key) === 'off') return;
      saveCopy(uid, live)
        .then(() => {
          if (current) {
            setStored(live);
            setSavedAt(Date.now());
            setError('');
          }
        })
        .catch(() => {
          if (current) setError('Couldn’t cache your library. Check free space in Settings.');
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [live, loaded, online, enabled, profileReady, listsReady, uid, key, pending.length]);

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== key) return;
      setEnabled(event.newValue !== 'off');
      if (event.newValue === 'off') {
        setStored(null);
        setSavedAt(0);
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key]);

  async function toggleCache(next: boolean) {
    if (!next && pending.length) return;
    if (!next) {
      await clearCopy(uid);
      setStored(null);
      setSavedAt(0);
    }
    writeSetting(key, next ? 'on' : 'off');
    setEnabled(next);
  }
  async function enqueue(change: Change) {
    if (!enabled || !loaded) throw Error('Offline library disabled');
    await enqueueChange(uid, change);
    await refresh();
    channel.current?.postMessage('changed');
  }

  const first = pending[0]?.key;
  useEffect(() => {
    if (!online || first === undefined || !loaded) {
      setSyncing(false);
      return;
    }
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setSyncing(true);
    setSyncError('');
    async function drain() {
      const changes = await pendingChanges(uid);
      for (const row of changes) {
        if (!current || navigator.onLine === false) return;
        await replay(db, uid, row.change);
        await acknowledge(row.key);
        channel.current?.postMessage('changed');
      }
    }
    const operation = navigator.locks ? navigator.locks.request('void-sync-' + uid, drain) : drain();
    operation
      .catch((e) => {
        if (!current) return;
        setSyncError(
          e instanceof EditConflict
            ? e.message
            : 'Changes are saved here. Void will retry syncing when connected.',
        );
        if (!(e instanceof EditConflict)) timer = setTimeout(() => setAttempt((n) => n + 1), 30000);
      })
      .finally(async () => {
        if (!current) return;
        setSyncing(false);
        try {
          await refresh();
        } catch {
          setSyncError('Couldn’t read pending changes.');
        }
      });
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [uid, online, first, loaded, attempt, refresh]);

  async function discardFirst() {
    if (first === undefined || syncing) return;
    await acknowledge(first);
    setSyncError('');
    await refresh();
    channel.current?.postMessage('changed');
  }

  const copy = enabled && stored ? stored : empty;
  const shown = useMemo(
    () =>
      previewChanges(
        {
          albums: profileReady ? live.albums : copy.albums,
          liked: profileReady ? live.liked : copy.liked,
          followed: profileReady ? live.followed : copy.followed,
          playlists: listsReady || live.playlists.length ? live.playlists : copy.playlists,
        },
        pending,
      ),
    [profileReady, listsReady, live, copy, pending],
  );
  return {
    shown,
    online,
    enabled,
    loaded,
    savedAt,
    error,
    toggleCache,
    pending,
    syncError,
    syncing,
    enqueue,
    discardFirst,
    retry: () => setAttempt((n) => n + 1),
    queueEdits: !online || pending.length > 0,
  };
}
