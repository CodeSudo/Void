import { useEffect, useState } from 'react';
import { doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { db } from '../platform/database';
import toast from 'react-hot-toast';

export interface NoteTarget {
  list: string;
  entry: string;
}
export function PlaylistNote({ uid, target, close }: { uid: string; target: NoteTarget; close(): void }) {
  const [original, remember] = useState<string>();
  const [text, write] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const ref = () => doc(db, 'users', uid, 'playlistNotes', target.list, 'entries', target.entry);
  useEffect(() => {
    let active = true;
    void getDocFromServer(ref())
      .then((snap) => {
        if (!active) return;
        const note = snap.data()?.note;
        const old = typeof note === 'string' ? note : '';
        remember(old);
        write(old);
      })
      .catch(() => {
        if (active) fail('Connect to load your note.');
      });
    return () => {
      active = false;
    };
  }, [uid, target.list, target.entry]);
  const save = async (next: string) => {
    if (busy || original === undefined) return;
    setBusy(true);
    try {
      const entry = ref();
      const ok = await runTransaction(db, async (tx) => {
        if (((await tx.get(entry)).data()?.note ?? '') !== original) return false;
        if (next) tx.set(entry, { note: next });
        else tx.delete(entry);
        return true;
      });
      if (!ok) return fail('Your note changed on another device. Reopen it to review the new text.');
      toast.success(next ? 'Private note saved' : 'Note removed');
      close();
    } catch {
      fail('Couldn’t save your note. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="playlist-note">
      <p className="hint">Only you can read this note, even on a collaborative playlist.</p>
      <textarea
        aria-label="Private playlist note"
        placeholder="Add a memory or reminder…"
        value={text}
        disabled={original === undefined || busy}
        maxLength={500}
        rows={5}
        onChange={(e) => write(e.target.value)}
      />
      <small>{text.length} / 500</small>
      {error && (
        <p role="alert" className="hint">
          {error}
        </p>
      )}
      <div className="acts">
        {original && (
          <button className="btn" disabled={busy} onClick={() => void save('')}>
            Delete note
          </button>
        )}
        <button
          className="btn pri"
          disabled={busy || original === undefined || !text.trim() || original === text.trim()}
          onClick={() => void save(text.trim())}
        >
          Save note
        </button>
      </div>
    </div>
  );
}
