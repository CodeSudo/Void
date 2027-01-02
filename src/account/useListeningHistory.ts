import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { isTrack, type Track } from '../domain/music';
import { historyKey, readList, writeSetting } from '../library/library';
import {
  historyWriter,
  historyDay,
  offlinePlays,
  cutoff,
  mergePlays,
  pagePlays,
  previousPlays,
  distinctPlays,
  type Listen,
} from '../library/playHistory';
import { holdPlay, forgetHeldPlay, heldPlays } from '../offline/deviceStore';
import { storePlay, removePlay } from './historyStorage';

function usePages(uid: string, enabled: boolean, day: number, older: boolean) {
  const [plays, setPlays] = useState<Listen[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (!enabled) return;
    const source = query(collection(db, 'users', uid, 'listeningHistory'), where('day', older ? '<' : '>=', day));
    const pages = new Map<string, Listen[]>();
    let dirty = true;
    return onSnapshot(
      source,
      { includeMetadataChanges: true },
      (snap) => {
        for (const { type, doc } of snap.docChanges()) {
          dirty = true;
          if (type === 'removed') pages.delete(doc.id);
          else pages.set(doc.id, pagePlays(doc.id, doc.data()));
        }
        if (snap.metadata.fromCache || !dirty) return;
        dirty = false;
        setPlays(Array.from(pages.values()).flat());
        setStatus('ready');
      },
      () => setStatus('error'),
    );
  }, [uid, enabled, day, older]);
  return { plays, status };
}

export function useListeningHistory(uid: string, online: boolean, legacy: Track[]) {
  const [day] = useState(() => historyDay(cutoff(Date.now())));
  const [all, loadAll] = useState(false);
  const recent = usePages(uid, online, day, false);
  const archive = usePages(uid, online && all, day, true);
  const writer = useRef(historyWriter(() => crypto.randomUUID()));
  const [pending, setPending] = useState<Listen[]>([]);
  const [failed, setFailed] = useState(false);
  const sending = useRef(new Set<string>());
  const sync = useCallback(
    async (entry: Listen) => {
      if (sending.current.has(entry.id)) return;
      sending.current.add(entry.id);
      try {
        await storePlay(db, uid, entry);
        await forgetHeldPlay(uid, entry.id).catch(() => {});
        setPending((rows) => rows.filter((row) => row.id !== entry.id));
      } catch {
        setFailed(true);
      } finally {
        sending.current.delete(entry.id);
      }
    },
    [uid],
  );
  useEffect(() => {
    let active = true;
    void heldPlays(uid)
      .then((entries) => {
        if (!active) return;
        const safe = entries.filter(
          (x) => x && isTrack(x.song) && Number.isFinite(x.at) && /^[\w-]+$/.test(x.id) && /^[\w-]+$/.test(x.page),
        );
        if (!safe.length) return;
        setPending((old) => mergePlays(old, safe));
        if (online) for (const entry of safe) void sync(entry);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid, online, sync]);

  function addToHistory(song: Track) {
    const entry = writer.current(song, Date.now());
    setPending((old) => [entry, ...old]);
    void holdPlay(uid, entry)
      .catch(() => {})
      .then(() => sync(entry));
  }

  const events = useMemo(
    () => mergePlays(previousPlays(legacy), archive.plays, recent.plays, pending),
    [legacy, archive.plays, recent.plays, pending],
  );
  const history = useMemo(() => distinctPlays(events), [events]);
  const cached = useRef<Track[]>();
  if (!cached.current) cached.current = readList(historyKey(uid), isTrack);
  useEffect(() => {
    if (recent.status === 'ready') {
      cached.current = history.slice(0, 30);
      writeSetting(historyKey(uid), JSON.stringify(cached.current));
    }
  }, [uid, history, recent.status]);
  const fallback = useMemo(() => offlinePlays(cached.current ?? [], pending), [pending]);
  const offline = recent.status === 'loading' && !online;
  const remove = async (entry: Listen) => {
    if (!online || pending.some((row) => row.id === entry.id)) return;
    try {
      await removePlay(db, uid, entry);
      toast.success('Play removed from history.');
    } catch {
      toast.error('Couldn’t remove this play. Please try again.');
    }
  };
  return {
    history: offline ? distinctPlays(fallback) : history,
    events: offline ? fallback : events,
    addToHistory,
    loadArchive: loadAll,
    remove,
    pending,
    syncing: online && (recent.status === 'loading' || (all && archive.status === 'loading')),
    error: recent.status === 'error' || archive.status === 'error' || (failed && pending.length > 0),
  };
}
